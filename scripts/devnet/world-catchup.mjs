#!/usr/bin/env node
// world-catchup: a world that stood still is being repaired. How far is it, and will it get there?
//
//   node scripts/devnet/world-catchup.mjs --world 4 --before [--en]                                        before it begins: may it?
//   node scripts/devnet/world-catchup.mjs --world 4 [--file <the keeper's journal>.health.json] [--en]     then, as often as you like
//
// For a person, at any time, on the machine that runs the world: how many turns are still missing, how many were settled in the last hour,
// how much SOL is left and how much it takes; and one sentence at the end: it goes well, it is too slow, or the money ends before the turns
// do. (Who is told when nobody looks: world-watch.mjs and alert.mjs.)
//
// --before asks whether the watch's messages will mean what production/mac/README.md says of them ("While the world catches up"): somebody is
// told, the closed door is marked, the herald hears the keeper, and nothing else is broken that would ring on through the repair. It reads what the watch
// wrote last (WATCH_DIR, as in world-watch-loop.sh), and nothing else. exit 0: it may begin. 1: ask again in five minutes. 2: not yet
//
// Without it, it only reads: one GET of the herald on this machine (`/h/status`), and the keeper's own report if you name it. It starts nothing, sends
// nothing, asks no RPC and needs no key. All numbers are the herald's and the keeper's own (frontier-node: fclient settling.rs, herald
// settling.rs, keeper health.rs); both must be of the version that the repair needs (WORLD4-DEPLOY-RUNBOOK §10.1).
//   --file   the report that the keeper writes beside its journal, for a herald that was started without --keeper-health
//   exit 0: it goes well, or it is done. 1: nothing can be said yet. 2: look at it now
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { readReport } from './alert.mjs';
import { hidden } from './world-watch-checks.mjs';
import { loadWorld } from './world-watch.mjs';

/** Turns an hour by the clock (a turn is 600 seconds in every world): only what goes faster catches up. */
const CLOCK = 6;
/** More hours to go than this is too slow. In the stand-in worlds a repair of more than 1,000 turns took less than one day; and each further day takes more SOL. */
const SLOW_H = 48;
/** The keeper's report is older than this many seconds: it is silent (as the herald says it). So is a herald that read nothing new for so long. */
const SILENT_S = 900;

const num = (x) => (Number.isFinite(x) ? x : null);
const down = (x) => (Math.floor(x * 10 + 1e-6) / 10).toFixed(1), up = (x) => (Math.ceil(x * 10 - 1e-6) / 10).toFixed(1);
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
/** Unix seconds → the parts of that time in Japan. */
const jst = (s) => { const d = new Date((s + 9 * 3600) * 1000); return { month: d.getUTCMonth(), day: d.getUTCDate(), hour: d.getUTCHours(), min: String(d.getUTCMinutes()).padStart(2, '0') }; };

/** The keeper's own file → the shape and the names that the herald gives it on in; null when it is not such a report. */
function fromFile(text, now) {
  let v; try { v = JSON.parse(text); } catch { return null; }
  if (v?.v !== 1 || num(v.at) === null) return null;
  const names = (o) => (o && typeof o === 'object' ? Object.fromEntries(Object.entries(o).map(([k, x]) => [k.replace(/_([a-z])/g, (_, c) => c.toUpperCase()), names(x)])) : o);
  const age = Math.max(0, Math.round(now - v.at));
  return { report: age > SILENT_S ? 'silent' : 'fresh', ageSecs: age, funding: names(v.funding), settling: names(v.settling) };
}

/** Seconds since the herald last knew everything that its node knows; when the node is dead all else in its answer looks as it did then. */
const unread = (status, now) => Math.max(num(status?.unreadSecs) ?? 0, now - (num(status?.settling?.asOf) ?? now));

/** What both say → the numbers. The herald knows the turns from the chain, also when the keeper is dead; the money only the keeper knows. */
function read({ status: said, own }, now) {
  // (while it still reads what it missed there is no `settling`, and it is not frozen)
  const still = said?.settling ? unread(said, now) : 0, frozen = still > SILENT_S ? still : null, status = frozen ? null : said;
  const k = own ?? status?.keeper ?? null, fresh = k?.report === 'fresh', s = status?.settling ?? (fresh ? k.settling : null), f = (fresh && k.funding) || {};
  if (!s || num(s.lagTurns) === null) return { k, frozen, turns: false };
  // whether it moves and how fast: by the keeper's own watch, which begins when it starts. The herald's last hour may be one of standing still
  const own_ = fresh && k.settling?.state ? k.settling : s, missing = Math.max(0, s.lagTurns - 1), pace = num(own_.turnsPerHour);
  const left = num(f.solUsable), behind = num(f.turnsBehind) ?? 0, each = behind > 0 && num(f.solTurnsBehind) > 0 ? f.solTurnsBehind / behind : null, days = num(f.daysLeft) ?? 0;
  const hours = missing > 0 && pace > CLOCK ? missing / (pace - CLOCK) : null;
  // a keeper that has just started has not read the world: it counts no turn behind, and its days are those of a world that keeps up
  const money = left === null ? 'none' : s.state !== 'ok' && each === null ? 'early' : 'known';
  return { k, turns: true, turn: s.turn, through: s.settledThrough, missing, late: num(s.lateProvinces) ?? 0, slowest: num(s.worst?.settledThrough) === null ? missing : Math.max(missing, s.turn - s.worst.settledThrough - 2),
    ok: s.state === 'ok', stopped: own_.state === 'stopped', pace, hours, left, each, days, money, level: f.level ?? null,
    // turns that the money pays for: without any of it coming back, or (the keeper's own sum) with what comes back on the way
    pays: left === null ? null : each === null ? days * 144 : left / each, paysBack: left === null ? null : days > 0 ? behind + days * 144 : 0 };
}

/** → {code, ja, en}: the last sentence. */
function sentence(x, { status, badFile, asked }, now) {
  const say = (code, ja, en) => ({ code, ja, en });
  const LOG = ['キーパーの記録（ログ）を見てください。', "Look at the keeper's log."], FUNDER = ['キーパーの補充用の財布（funder）', "the keeper's funder wallets"];
  if (badFile) return say(1, '--file のファイルは、キーパーの報告として読めません。場所を確かめてください（キーパーの記録ファイルの隣の ….health.json）。', "The file of --file cannot be read as the keeper's report. It lies beside the keeper's journal: ….health.json");
  if (x.k?.report === 'silent') { const m = Math.round((x.k.ageSecs ?? 0) / 60); return say(2, `キーパーが${m}分間、何も報告していません。動いているか見てください。`, `The keeper has said nothing for ${m} minutes. Look whether it runs.`); }
  if (!x.turns) {
    if (x.frozen) { const m = Math.round(x.frozen / 60); return say(2, `画面用サーバー（ヘラルド）が${m}分間、チェーンの新しいところまで読めていません。RPCが動いているか、キーパーと同じRPCを使っているかを見てください。いまの進み具合は分かりません。`, `The herald has read nothing new for ${m} minutes. Look whether the RPC answers, and whether it is the same RPC as the keeper's. How the turns stand now is not known.`); }
    if (!asked) return say(2, '画面用サーバー（ヘラルド）から返事がありません。動いているか見てください。', 'The herald does not answer. Look whether it runs.');
    if (status && 'settling' in status) return say(1, '画面用サーバー（ヘラルド）は、動き始めたばかりで、まだ世界を読み込んでいるところです。あとでもう一度見てください。', 'The herald has just started and is still reading the world. Look again later.');
    return say(1, '画面用サーバー（ヘラルド）が古い版で、ターンの進み具合を答えません。修理の前に新しい版へ替えます（WORLD4-DEPLOY-RUNBOOK §10.1）。', 'The herald is an older one and does not say how the turns stand. A newer one takes its place before the repair (WORLD4-DEPLOY-RUNBOOK §10.1).');
  }
  if (x.ok && x.money === 'known' && ['empty', 'critical'].includes(x.level)) return say(2, `追いつきましたが、お金がほとんど残っていません。${FUNDER[0]}へ足してください（いくら要るかは frontier-keeper の --check-funding が言います）。`, `It has caught up, but the money is almost gone. Add SOL to ${FUNDER[1]} (frontier-keeper --check-funding says how much).`);
  if (x.ok && !x.late) return say(0, '追いつきました。キーパーは動かしたままにしてください。決着のために預けた分のSOLは、これから2日ほどで戻ります。', 'It is done. Let the keeper run on: the SOL that the turns hold as a deposit comes back in the next two days.');
  if (x.ok) return say(1, `ほぼ追いつきました。あと${x.late}か所の土地が遅れています。30分後にもう一度見て、減っていなければ、${LOG[0]}`, `Almost. ${x.late} provinces are still behind. Look again in 30 minutes; if they are not fewer then: ${LOG[1]}`);
  const NO_REPORT = () => say(1, 'まだ判断できません。キーパーの報告が届いていないので、お金は分かりません。画面用サーバー（ヘラルド）を --keeper-health 付きで動かすか、--file でその報告を渡してください。', "Nothing can be said yet: the keeper's report is not there, so the money is not known. Start the herald with --keeper-health, or name the report with --file.");
  const enough = (turns) => Math.max(x.pays, x.paysBack) >= turns, need = x.each && x.each * x.toDo;
  const ends = () => { const n = Math.floor(x.pays), more = need && need > x.left ? up(need - x.left) : null;
    return say(2, `追いつく前にお金がなくなります。いまの残りで払えるのは約${n}ターン分です。${more ? `${x.hours ? 'あと約' : '少なくともあと'}${more} SOLを、` : ''}${FUNDER[0]}へ足してください。`,
      `The money ends before the turns do. What is left pays for about ${n} turns. ${more ? `Add ${x.hours ? 'about' : 'at least'} ${more} SOL` : 'Add SOL'} to ${FUNDER[1]}.`); };
  if (x.level === 'empty') return say(2, `お金が足りず、書けない処理が待っています。${FUNDER[0]}へ足してください（いくら要るかは frontier-keeper の --check-funding が言います）。`, `Writes are waiting that no wallet can pay for. Add SOL to ${FUNDER[1]} (frontier-keeper --check-funding says how much).`);
  if (x.money === 'known' && !enough(x.missing)) return ends();
  if (x.stopped) return say(2, `止まっています。この30分、1ターンも決着していません。${LOG[0]}`, `It stands still. No turn was settled in the last 30 minutes. ${LOG[1]}`);
  const slow = x.pace !== null && (x.hours === null || x.hours > SLOW_H);
  if (!slow && x.money === 'none') return NO_REPORT();
  if (!slow && x.money === 'early') return say(1, 'まだ分かりません。キーパーは動き始めたばかりで、まだ世界を読んでいます。お金で終わりまで行けるかは、そのあとで分かります。30分後にもう一度見てください。', 'Too early to say. The keeper has just started and is still reading the world; whether the money lasts is known after that. Look again in 30 minutes.');
  if (x.pace === null) return say(1, 'まだ分かりません。速さは、キーパーが動き始めて1時間たつと分かります。いま残っているターンの分のお金は足ります。', 'Too early to say. The pace is known when the keeper has run for an hour. For the turns that are missing now the money is enough.');
  if (x.hours === null) return say(2, `遅すぎます。時計より速くないので、このままでは追いつきません。${LOG[0]}`, `It is too slow. It is no faster than the clock and will never get there. ${LOG[1]}`);
  if (x.hours > SLOW_H) { const d = (x.hours / 24).toFixed(1); return say(2, `遅すぎます。この速さではあと約${d}日かかります。${LOG[0]}`, `It is too slow. At this pace it takes about ${d} more days. ${LOG[1]}`); }
  if (!enough(x.toDo)) return ends();
  const h = Math.round(x.hours), t = jst(now + x.hours * 3600 + 1800);
  return h < 1 ? say(0, '順調です。1時間以内に追いつく見込みです。', 'It goes well. It should be done within the hour.')
    : say(0, `順調です。あと約${h}時間、${t.month + 1}月${t.day}日 ${t.hour}時ごろに追いつく見込みです。`, `It goes well. It should take about ${h} hour${h > 1 ? 's' : ''}: until ${t.day} ${MONTHS[t.month]}, about ${t.hour}:00 in Japan.`);
}

/** The lines above it. */
function table(x, label, now) {
  const t = jst(now), ja = [`${label} の追いつき具合（${t.month + 1}月${t.day}日 ${t.hour}:${t.min}）`], en = [`${label}, catching up (${t.day} ${MONTHS[t.month]}, ${t.hour}:${t.min} in Japan)`];
  if (!x.turns) return { ja, en };
  const more = x.slowest > x.missing + 2;
  ja.push(`ターン  残り${x.missing}ターン。いまは${x.turn}ターン目で、${x.through}ターン目まで決着しています${more ? `（一番遅れている土地は残り${x.slowest}ターン）` : ''}`);
  en.push(`turns   ${x.missing} are missing. The clock is in turn ${x.turn}, settled through ${x.through}${more ? ` (the province furthest behind: ${x.slowest} missing)` : ''}`);
  ja.push(x.pace === null ? '速さ    まだ分かりません' : `速さ    この1時間で${x.pace}ターン（時計は1時間に${CLOCK}ターン進みます）`);
  en.push(x.pace === null ? 'pace    not known yet' : `pace    ${x.pace} turns in the last hour (the clock makes ${CLOCK})`);
  if (x.left === null) { ja.push('お金    分かりません'); en.push('money   not known'); return { ja, en }; }
  if (x.money === 'early') { ja.push(`お金    残り${down(x.left)} SOL。いくら要るかはまだ分かりません`); en.push(`money   ${down(x.left)} SOL left. How much it takes is not known yet`); return { ja, en }; }
  if (x.ok || x.each === null) { const d = x.days.toFixed(1); ja.push(`お金    残り${down(x.left)} SOL、あと約${d}日分`); en.push(`money   ${down(x.left)} SOL left: about ${d} days`); return { ja, en }; }
  const need = up(x.each * x.toDo), all = x.toDo > x.missing, back = x.pays < x.toDo && x.paysBack >= x.toDo;
  ja.push(`お金    残り${down(x.left)} SOL。${all ? '追いつくまでに' : 'いま残っているターンだけで'}約${need} SOL要ります（そのうち預けた分は48時間後に戻ります${back ? '。この2日に預けた分が間に合うように戻るので足ります' : ''}）`);
  en.push(`money   ${down(x.left)} SOL left. ${all ? 'Until it is done it takes' : 'The turns that are missing now take'} about ${need} SOL (what of it is a deposit comes back after 48 hours${back ? '; what the last two days hold comes back in time, so it is enough' : ''})`);
  return { ja, en };
}

/** What the repair itself puts right: it may be broken before it begins. (That nobody can read the turns is no part of it, and it fills the keeper's wallets only.) */
const PART_OF_IT = /^(turns\.(?!read$)|funds\.(keeper|pools)$|keeper\.|(process|service)\.keeper$)/;
/** What only players miss: with the door marked as closed the watch does not ask for it, or says that it can wait (the wallet that pays their fees). */
const FOR_PLAYERS = /^((public|gateway|mcp)\.|funds\.relay$|(process|service)\.(tunnel|gateway|residents|mcp)$)/;
/** May it begin? `text` = the watch's last report, `mark` = when the door was marked as closed (null: it is not), `dir` = where both lie; `label`, `world` = the world that is meant. → {code, lines: [[true | false | null: not known yet, ja, en]], ja, en} */
function mayBegin({ text, mark, dir, label, world }, now) {
  const r = readReport(text, now), lines = [], say = (fine, ja, en) => lines.push([fine, ja, en]), at = (key) => r.checks.find((c) => c.key === key);
  const STEP = (n) => [`README.md の手順${n}`, `README.md, step ${n}`];
  // (WATCH_DIR may be the folder of another world's watch: what that one saw says nothing about this world. Nothing readable there: it says so itself)
  if ((r.world ?? (r.blind ? world : null)) !== world) { const other = r.label && r.label !== label ? r.label : null; say(false, `見張りの結果（${dir}）は、${label} のものではありません${other ? `（${other} のものです）` : ''}。WATCH_DIR を確かめてください`, `the watch's report in ${dir} is not of ${label}${other ? `, but of ${other}` : ''}: look at WATCH_DIR`); }
  else if (r.blind) say(false, `${r.checks[0].ja}。watch の仕事を動かしてください（${STEP(4)[0]}）`, `${r.checks[0].detail}. Start the job watch (${STEP(4)[1]})`);
  else {
    const min = Math.max(0, Math.round((now - r.at) / 60)), door = at('public.page'), told = r.checks.filter((c) => c.key.startsWith('alert.') && c.level !== 'OK');
    say(true, `見張りは動いています（最後に見たのは${min}分前）`, `the watch runs (it looked ${min} min ago)`);
    if (!at('alert.channel')) told.push({ key: 'alert.channel', ja: '知らせる先があるかどうか、見張りの結果に出ていません', detail: 'the report does not say whether anybody is told' });
    if (!told.length) say(true, '知らせる先は決まっています', 'somebody is told'); for (const c of told) say(false, `${c.ja}（${STEP(2)[0]}） [${c.key}]`, `${c.detail} (${STEP(2)[1]}) [${c.key}]`);
    // (the page opens: then what players miss is broken, and no mark would help. Nobody asks for the page, and nothing is missed: no mark is needed)
    const missed = door?.meant || door?.level === 'OK' ? [] : r.checks.filter((c) => c.level === 'FAIL' && FOR_PLAYERS.test(c.key));
    if (door?.meant) say(true, '入口は閉めてあると、見張りに伝わっています', 'the watch knows that the door is closed on purpose');
    else if (!missed.length) say(true, '入口のことで鳴る物はありません（閉めた印は要りません）', 'nothing about the door would ring (no mark is needed)');
    else if (mark !== null && mark > r.at) say(null, '入口を閉めた印はありますが、見張りがまだ見ていません', 'the door is marked as closed, but the watch has not looked since');
    else {
      const old = at('public.door'), why = mark === null ? ['入口を閉めた印がありません', 'nothing says that the door is closed on purpose'] : old ? [old.ja, old.detail] : ['入口を閉めた印はありますが、見張りがそれを見ていません（古い版の見張りかもしれません）', 'the door is marked as closed, but the watch takes no notice of it (is it an older one?)'];
      const keys = missed.map((c) => `[${c.key}]`).join(' '), cmd = `echo "${label} is repaired" > ${path.join(dir, 'door-closed')}`;
      say(false, `${why[0]}。このままだと、順調でも「まだ直っていません」が6時間おきに届き、「直りました」は来ません ${keys}。閉めてあるなら、印を置いてください: ${cmd}`, `${why[1]}. As it is, a repair that goes well is told every six hours as not fixed, and never as over ${keys}. Is it closed? Then make the mark: ${cmd}`);
    }
    // (its page was read, and has no word about the keeper: then it is known, whatever else that page complains of)
    const page = at('herald.ingest');
    if (at('keeper.report')) say(true, '画面用サーバー（ヘラルド）は、キーパーの報告を読む設定です', "the herald is told where the keeper's report lies");
    else if (page ? page.unread : hidden('keeper.report', r.checks)) say(null, '画面用サーバー（ヘラルド）の状態のページが、見張りに答えませんでした。キーパーの報告を読む設定かどうかは、まだ分かりません', "the herald's status page gave the watch no answer: whether the herald is told where the keeper's report lies is not known yet");
    else say(false, '画面用サーバー（ヘラルド）に、キーパーの報告を読む設定（--keeper-health）がありません。このままだと、お金が足りなくなっても分かりません', "the herald is not told where the keeper's report lies (--keeper-health): nobody would see that the money ends");
    for (const c of r.checks) if (c.level === 'FAIL' && !PART_OF_IT.test(c.key) && !c.key.startsWith('alert.') && !missed.includes(c)) say(false, `修理とは別の異常が残っています。6時間おきに鳴り、「直りました」も来なくなります: ${c.ja}${c.key === 'residents.act' ? '。まだ動かせないなら、設定から外してください（"residents": null）' : ''} [${c.key}]`,
      `something else is broken. It would ring every six hours, and "over" would not come: ${c.detail}${c.key === 'residents.act' ? '. Cannot they act yet? Leave them out of the settings ("residents": null)' : ''} [${c.key}]`);
    for (const c of r.checks) if (c.level === 'WARN' && !PART_OF_IT.test(c.key) && !c.key.startsWith('alert.') && !(missed.length && c.key === 'public.door')) say(true, `急がない知らせが、1日に1回届きます: ${c.ja} [${c.key}]`, `told once a day, no hurry: ${c.detail} [${c.key}]`);
  }
  if (lines.some(([fine]) => fine === false)) return { code: 2, lines, ja: 'まだ始めないでください。× の所を直し、5分たってから、もう一度これを動かしてください。', en: 'Do not begin yet. Put right what is marked NO, wait five minutes, and ask again.' };
  if (lines.some(([fine]) => fine === null)) return { code: 1, lines, ja: 'あと5分待って、もう一度これを動かしてください。', en: 'Wait five minutes, and ask again.' };
  return { code: 0, lines, ja: '始められます。このあと届く知らせは、README.md の「While the world catches up」のとおりに読めます。', en: 'It can begin. What the watch tells from now on means what README.md says ("While the world catches up").' };
}

export function parseArgs(argv) {
  const o = { world: null, file: null, en: false, before: false }, refuse = (m) => { throw new Error(`${m}\nusage: node scripts/devnet/world-catchup.mjs --world 4 [--before | --file <the keeper's journal>.health.json] [--en]`); };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--en' || a === '--before') o[a.slice(2)] = true;
    else if (a === '--world' || a === '--file') { const v = argv[++i]; if (v === undefined || v.startsWith('--')) refuse(`${a} needs a value`); o[a.slice(2)] = v; }
    else refuse(`unknown argument ${a}`);
  }
  if (!o.world) refuse('--world is required: name the world');
  if (o.before && o.file) refuse('--before reads the watch\'s report only: --file has no meaning there');
  return o;
}

export async function main(argv, { fetch = globalThis.fetch, read: readFile = (f) => fs.readFileSync(f, 'utf8'), mtime = (f) => fs.statSync(f).mtimeMs / 1000, now = () => Date.now() / 1000, print = console.log, env = process.env } = {}) {
  const o = parseArgs(argv), world = loadWorld(o.world), at = now(), got = { status: null, asked: false, own: null, badFile: false };
  if (o.before) {
    const dir = env.WATCH_DIR || path.join(env.HOME || os.homedir(), '.wylls-watch', `world-${world.world}`), or = (f) => { try { return f(); } catch { return null; } }, t = jst(at);
    const r = mayBegin({ text: or(() => readFile(path.join(dir, 'report.json'))), mark: or(() => mtime(path.join(dir, 'door-closed'))), dir, label: world.label, world: world.world }, at);
    print(o.en ? `${world.label}, before its repair begins (${t.day} ${MONTHS[t.month]}, ${t.hour}:${t.min} in Japan)` : `${world.label} を直し始める前の確認（${t.month + 1}月${t.day}日 ${t.hour}:${t.min}）`);
    for (const [fine, ja, en] of r.lines) print(o.en ? `${fine === null ? '?' : fine ? 'ok' : 'NO'} ${en}` : `${fine === null ? '？' : fine ? '○' : '×'} ${ja}`);
    print(`→ ${o.en ? r.en : r.ja}`);
    return r.code;
  }
  try { const r = await fetch(`${world.herald}/h/status`, { signal: AbortSignal.timeout(10_000), redirect: 'error' }); if (r.ok) { got.status = await r.json(); got.asked = true; } } catch { /* it does not answer: that is said below */ }
  if (o.file) { try { got.own = fromFile(readFile(o.file), at); } catch { /* the same */ } got.badFile = !got.own; }
  const x = read(got, at);
  // the turns still to pay for: those that are missing, and those that fall due until it is done
  x.toDo = x.missing + (x.hours !== null && x.hours <= SLOW_H ? x.hours * CLOCK : 0);
  const head = table(x, world.label, at), end = sentence(x, got, at), l = o.en ? 'en' : 'ja';
  for (const line of head[l]) print(line);
  print(`→ ${end[l]}`);
  return end.code;
}

if (process.argv[1] && import.meta.url === pathToFileURL(fs.realpathSync(process.argv[1])).href) {
  main(process.argv.slice(2)).then((code) => { process.exitCode = code; }, (e) => { console.error(`world-catchup: ${e.message}`); process.exitCode = 2; });
}
