#!/usr/bin/env node
// alert: tell a PERSON what world-watch.mjs found. Run it right after every world-watch run (world-watch-loop.sh and
// wylls-status.service do).
//
//   node scripts/devnet/alert.mjs --from REPORT --state FILE [--env-file FILE] [--dry-run]
//   node scripts/devnet/alert.mjs --test [--env-file FILE]            one harmless message and one ping, to prove that both addresses work
//
// The channel is the operator's choice (Q-OPS-5). Without one this program sends nothing, and world-watch says so in every
// report (alert.channel WARN). Settings, from the environment or from --env-file (KEY=VALUE lines, mode 0600):
//   WYLLS_ALERT_FORMAT    discord | slack | ntfy | json     (json = the whole message as an object, for a relay of your own)
//   WYLLS_ALERT_URL       the channel's https address. It is a SECRET (whoever has it can write there): never printed
//   WYLLS_ALERT_TOKEN     optional, sent as `Authorization: Bearer …` (a protected ntfy topic, your own relay)
//   WYLLS_ALERT_LANG      ja (default) | en
//   WYLLS_HEARTBEAT_URL   an outside "dead man's switch". It is fetched after each run that leaves no FAIL untold.
//                         When this machine loses power or network, or the channel refuses our messages, or there is a FAIL and no
//                         channel, the pings stop and that service tells you. Nothing on this machine can do that part, so an empty
//                         one is a WARN in every report (alert.heartbeat). `none` = I do without it: no WARN
//
// When it speaks: a FAIL at once (what a network hiccup can cause: from the second run that sees it), again every 6 hours while
// it lasts, and once when it is over (OK, not merely WARN, two runs in a row); a WARN from the third run (many are gone by then,
// or have become a FAIL), at most once a day and only between 8:00 and 22:00 JST. What could not be delivered stays untold and is tried
// again on the next run; what was over by then is told as over, with how long it lasted. A missing or old report is itself a FAIL: the
// watch has stopped. "Over" (直りました) stands above a message only when nothing that was told is open any more.
// A world that is late is one trouble with several lines (turns.*): it is over once, when no turn is late. While it catches up, a note
// stands in its place (at once when it takes the place of an alarm, then every 6 hours, 8:00 to 22:00). When it stops catching up, that is
// an alarm like a new one. While the door is closed on purpose, what is wrong with the AI residents is a WARN of its own (world-watch.mjs): it wakes
// nobody, and it does not keep "over" from being said.
// Exit 0 = nothing left untold (or no channel), 1 = a message was not delivered, 2 = wrong settings.
import fs from 'node:fs';
import { pathToFileURL } from 'node:url';
import { healthAtMs } from './production/status-view.mjs';
import { hidden, meant, netError } from './world-watch-checks.mjs';
import { writeAtomic } from './world-watch.mjs';

export const ALERT_SCHEMA = 'wylls-alert-v1';
export const FORMATS = Object.freeze(['discord', 'slack', 'ntfy', 'json']);
const HOUR = 3600;
const REMIND_S = 6 * HOUR;
const WARN_EVERY_S = 24 * HOUR;
/** A report older than this means that the watch no longer runs (it runs every 5 minutes). */
export const STALE_S = 20 * 60;
/** What one lost packet or one restart can cause is told from the second run that sees it. */
const NEEDS_TWO = /^(public|gateway|mcp|herald\.answer|turns\.read|process|service|job|rpc)\b/;
const MAX_TEXT = 1800; // Discord takes 2000 characters
/** The note that stands in the place of "turns are late" while they are made up. */
const NOTE = 'turns.catchup';
/** Whose fault it is that turns are late. With `herald: true` it says: the herald's, not the keeper's (blameCheck). */
const CAUSE = 'turns.cause';
/** Looks (half an hour): what goes on for so long goes on. A keeper that settles one turn and stops again is told as well for less. */
const STEADY = 6;
/** Is this one of the lines that together say that the world is late or stands still? (turns.read is not: nobody can look.) */
const late = (key) => key.startsWith('turns.') && key !== 'turns.read';

/** The last JSON line of the report file → the report; anything unreadable or old → one FAIL that says so. `blind`: it says nothing about the rest. */
export function readReport(text, now) {
  const dead = (detail, ja) => ({ label: null, blind: true, checks: [{ level: 'FAIL', key: 'watch.run', detail, ja }] });
  let r = null;
  try { r = JSON.parse(String(text ?? '').trim().split('\n').pop()); } catch { /* below */ }
  if (!r || !Array.isArray(r.checks)) return dead('world-watch left no readable report: nobody is watching the world', '見張りの結果が読めません。今は誰も世界を見張っていません');
  const age = now - healthAtMs(r.at) / 1000;
  if (!(age <= STALE_S)) return { ...dead(`the last world-watch run is ${Number.isFinite(age) ? `${Math.round(age / 60)} min old` : 'of an unreadable time'}: the watch has stopped`, `見張りが止まっています${Number.isFinite(age) ? `（最後の確認は${Math.round(age / 60)}分前）` : ''}`), label: r.label ?? null, world: r.world };
  return { label: r.label ?? null, world: r.world, blind: false, at: now - age, checks: r.checks };
}

/** A check, or what is remembered of one → the two texts a person may get. How much is in a wallet stays on this machine: a channel may be read
 *  by strangers (an ntfy topic by everybody who knows its name). The checks have texts without it (`en`); this holds for one that forgot. */
const said = (c) => { const dry = (t) => String(t).replace(/\d[\d.,]*(?=\s*SOL\b)/g, '…'); return { detail: dry(c.en ?? c.detail), ja: dry(c.ja ?? c.en ?? c.detail) }; };

/**
 * What is new since the last message? `mem` = {open: {key: {since, runs, told, gone, end?, tried?, well?, due?, calmed?, detail, ja}}, warned:
 * {key: {at, runs}}}. → {items: [{kind: 'fail'|'still'|'over'|'warn'|'note', key, detail, ja, since, late?, more?, caught?, herald?}], mem}: the memory BEFORE
 * anything is told; settle() marks the items told once they were delivered, notTaken() the ones that a dead channel refused. `late` = an
 * "over" whose beginning was never told: how long it lasted (seconds). `more` = something else that was told is still open. `caught` = the
 * world was late and no longer is.
 * `well` = looks in which it was all right although it is not over (another line says that the world is still late); `due` = looks since turns go up
 * again: a word on whether that is enough is owed; `calmed` = the last thing a person heard was the note. `mem.waits` = since when nobody can say
 * whether the turns go up fast enough (null: it can be said).
 */
export function decide(report, mem, now) {
  const open = structuredClone(mem?.open ?? {}), warned = structuredClone(mem?.warned ?? {});
  const items = [];
  // (whether the channel works cannot be told through the channel: world-watch and the unit's own alert say it)
  const at = (level) => new Map(report.checks.filter((c) => c.level === level && c.key !== 'alert.channel').map((c) => [c.key, c]));
  const fails = at('FAIL'), warns = at('WARN'), oks = at('OK');
  const lateNow = [...fails.keys(), ...warns.keys()].some(late), tooSoon = report.checks.some((c) => c.tooSoon);
  // (the lines of a late world are told again together: when it is time for the first of them)
  const lateTold = Math.min(...[...fails.keys()].filter(late).map((k) => open[k]?.told ?? Infinity));
  const waits = tooSoon ? mem?.waits ?? now : null;
  for (const [key, c] of fails) {
    const e = open[key] = { since: now, runs: 0, told: null, ...open[key], gone: 0, ...said(c) };
    // it was all right again, and nobody was told so because the world was still late: this is a new trouble
    if (e.well >= STEADY) Object.assign(e, { since: now, runs: 0, told: null });
    delete e.well; e.runs += 1;
    // turns go up again, and within the hour it is known whether that is enough: one word then, none now. (Looks that are far
    // apart may never know it: the reminder waits an hour at most. So does what comes when the last alarm is long past: a repair in the night)
    if (tooSoon && late(key) && e.told !== null && (now - lateTold < REMIND_S + HOUR || now - waits < HOUR)) { e.due = (e.due ?? 0) + 1; continue; }
    if (e.due < STEADY) delete e.due;
    if (e.told === null ? e.runs >= (NEEDS_TWO.test(key) ? 2 : 1) : e.calmed || e.due || now - (late(key) ? lateTold : e.told) >= REMIND_S) items.push({ kind: e.told === null || e.calmed ? 'fail' : 'still', key, detail: e.detail, ja: e.ja, since: e.since });
  }
  // A blind report (the watch itself is dead) says nothing about the others: they stay open. So does one that a second failure
  // hides (turns are unknown while the herald is down): only a look that could see it can call it over. One may be luck: two.
  for (const [key, e] of Object.entries(open)) if (!fails.has(key) && (!report.blind || key === 'watch.run')) {
    // (closed on purpose: whoever did it needs no word. What is still broken when the door opens again is told anew)
    if (meant(key, report.checks)) { delete open[key]; continue; }
    if (oks.has(key)) e.well = (e.well ?? 0) + 1;
    // (no turn is late: then there is no cause either, whether or not the chain could be asked for one)
    const unknown = !oks.has(key) && hidden(key, report.checks) && !(key === 'turns.cause' && oks.has('turns.behind'));
    e.gone = warns.has(key) || unknown || (late(key) && lateNow) ? 0 : e.gone + 1;
    if (e.gone === 1) e.end = now;
    if (e.gone < 2) continue;
    if (e.told === null && !e.tried) delete open[key]; else items.push({ kind: 'over', key, ...said(e), since: e.since, ...(key === 'turns.behind' && oks.has(key) ? { caught: true } : {}), ...(e.told === null ? { late: (e.end ?? now) - e.since } : {}) });
  }
  const hour = new Date((now + 9 * HOUR) * 1000).getUTCHours();
  for (const [key, c] of warns) {
    const w = warned[key] = { at: null, runs: 0, ...warned[key] };
    w.runs += 1;
    // (one trouble: while it is told as a FAIL, or a note stands for it, a warning about another of its lines is no news.
    // But "the herald is late, not the keeper" is: it goes out with the alarm, which would send a person to the wrong place)
    const cause = key === CAUSE && c.herald === true, along = cause && items.some((i) => late(i.key) && (i.kind === 'fail' || i.kind === 'still'));
    if (late(key) && key !== NOTE && (warns.has(NOTE) || (!cause && [...fails.keys()].some(late)))) continue;
    // the note is the word that somebody waits for who has heard the alarm: it comes at any hour. (Told before, and nobody has started anything
    // since? Then it wavers, and must last an hour first)
    const note = key === NOTE, told = note ? Object.entries(open).filter(([k, e]) => late(k) && e.told !== null).map(([, e]) => e) : [], awaited = told.some((e) => !e.calmed);
    if (along || w.runs >= (note && w.at !== null && !told.some((e) => e.due) ? 12 : 3) && (awaited || (hour >= 8 && hour < 22 && (w.at === null || now - w.at >= (note ? REMIND_S : WARN_EVERY_S))))) items.push({ kind: note ? 'note' : 'warn', key, ...said(c), since: now, ...(cause ? { herald: true } : {}) });
  }
  // (a warning that comes and goes is still told once a day only)
  if (!report.blind) for (const [key, w] of Object.entries(warned)) if (!warns.has(key)) { if (w.at === null || now - w.at >= WARN_EVERY_S) delete warned[key]; else w.runs = 0; }
  // "over" and "nothing to do" are read as the end of it all: say so when they are not
  const has = (k, ...kinds) => items.some((i) => i.key === k && kinds.includes(i.kind));
  const known = Object.entries(open).filter(([k, e]) => (e.told !== null || has(k, 'fail')) && !has(k, 'over')).map(([k]) => k);
  for (const i of items) if (i.kind === 'over' ? known.length : i.kind === 'note' && !known.every(late)) i.more = true;
  return { items, mem: { open, warned, waits } };
}

/** The items were delivered at `now`: remember it. */
export function settle(mem, items, now) {
  const m = structuredClone(mem);
  if (items.some((i) => i.kind === 'note')) for (const [k, e] of Object.entries(m.open)) if (late(k)) e.calmed = true;
  for (const it of items) if (it.kind === 'over') delete m.open[it.key]; else if (it.kind === 'warn' || it.kind === 'note') m.warned[it.key].at = now; else { const e = m.open[it.key]; e.told = now; delete e.calmed; delete e.due; }
  return m;
}

/** A dead channel refused these: a trouble that is over before anybody could hear of it must still be told. */
export function notTaken(mem, items) {
  const m = structuredClone(mem);
  for (const it of items) if (it.kind === 'fail') m.open[it.key].tried = true;
  return m;
}

const WORDS = {
  ja: { fail: '対応が必要です', still: 'まだ直っていません', over: '直りました', caught: '追いつきました。前は: ', overMore: '一部だけ解決しました（まだ続いているものがあります）', warn: '早めに確認してください', note: 'お知らせ（何もしなくてかまいません）', noteMore: 'お知らせ（ほかに、対応が必要なものがあります）', time: (s) => (s < 2 * HOUR ? `${Math.round(s / 60)}分` : `${Math.round(s / HOUR)}時間`), since: (t) => `（${t}前から）`, late: (t) => `（${t}続きました。その間は知らせを送れませんでした）`, was: '解決: ', more: (n) => `…ほか${n}件`, next: '→ ' },
  en: { fail: 'NEEDS A PERSON NOW', still: 'STILL not fixed', over: 'over', caught: 'it has caught up. Before: ', overMore: 'partly over (something else still goes on)', warn: 'look at this soon', note: 'for your information (nothing to do)', noteMore: 'for your information (something else needs a person)', time: (s) => (s < 2 * HOUR ? `${Math.round(s / 60)} min` : `${Math.round(s / HOUR)} h`), since: (t) => ` (for ${t})`, late: (t) => ` (it lasted ${t}, and no message could be sent then)`, was: 'was: ', more: (n) => `… and ${n} more`, next: '-> ' },
};
/** What to look at first, by the check's key or its first word. */
const FIRST = {
  clock: { ja: 'まず、このマシンの時計を合わせてください（サーバーなら timedatectl）。合うまで、ほかの知らせは当てになりません', en: 'set this machine\'s clock first (on a server: timedatectl); until then the other lines cannot be trusted' },
  turns: { ja: 'まず、ターンを進める係（キーパー）の財布の残りと、その記録を見てください', en: 'first the keeper\'s wallets, then its log' },
  // (nobody is told to send SOL without a look: the keeper's own count can be wrong, and the keeper from before a repair would spend what comes in)
  funds: { ja: 'SOL を足す前に、残高を確かめてください（frontier-keeper の --check-funding が、足りるかどうかと、いくら足すかを言います）。足りているのに鳴ったとき、または世界を直しているときは、足さずに、担当に聞いてください', en: 'before you send SOL, look at what is there (frontier-keeper --check-funding says whether it is enough, and how much to add). If it is enough, or the world is being repaired, send nothing and ask whoever looks after it' },
  'funds.relay': { ja: 'この財布は、遊ぶ人の手数料を払います。キーパーの財布とは別で、frontier-keeper の計算には入りません。この財布の残りを見て、SOL を足してください', en: 'this wallet pays the players\' fees. It is not one of the keeper\'s, and frontier-keeper does not count it: look at what is in it, and add SOL' },
  'funds.list': { ja: '財布の一覧のファイル（--wallets）を直してください。公開アドレスだけを書きます', en: 'mend the list of the wallets (--wallets): public addresses only' },
  keeper: { ja: 'ターンを進める係（キーパー）の記録を見て、止まっていれば起動し直してください', en: 'read the keeper\'s log, and start it again if it stopped' },
  public: { ja: 'トンネルとドメインを確かめてください', en: 'check the tunnel and the domain' },
  gateway: { ja: '受付（ゲートウェイ）の記録を見てください', en: 'look at the gateway\'s log' },
  'gateway.chain': { ja: '受付（ゲートウェイ）の記録と、RPC（チェーンの窓口）の契約の残りを見てください', en: 'look at the gateway\'s log, and whether its RPC provider still serves it (limit used up?)' },
  mcp: { ja: 'AI用の接続口（MCP）の記録を見てから、起動し直してください', en: 'read the MCP server\'s log, then start it again' },
  residents: { ja: 'AI住民の見張り役の記録と、止まった住民の decisions.jsonl の終わりを見てください。原因を直したら、見張り役を起動し直してください（止まった住民は、それまで動きません）', en: 'read the log of the residents\' supervisor, and the end of that resident\'s decisions.jsonl. Put the cause right, then start the supervisor again: until then that resident stays off' },
  herald: { ja: '画面用サーバー（ヘラルド）の記録を見てください', en: 'look at the herald\'s log' },
  process: { ja: '止まった理由を記録で見て直してから、起動し直してください', en: 'read why it stopped in its log and put that right, then start it again' },
  service: { ja: 'journalctl で止まった理由を見て直してから、起動し直してください（systemctl restart）', en: 'read why it stopped with journalctl and put that right, then start it again (systemctl restart)' },
  job: { ja: 'journalctl で失敗した理由を見て、直したら systemctl start で一度動かしてください', en: 'read why it failed with journalctl, mend it, then run it once with systemctl start' },
  'job.backup': { ja: 'journalctl -u wylls-backup.service を見てください。送り先のパスワード切れか満杯がよくある理由です。直したら systemctl start wylls-backup.service', en: 'read journalctl -u wylls-backup.service: often the other side is full, or its password expired. Mended? systemctl start wylls-backup.service' },
  disk: { ja: '古い記録や不要なファイルを片づけてください', en: 'free some space' },
  watch: { ja: '見張りのタイマー（またはループ）を起動し直してください', en: 'start the watch timer (or loop) again' },
};
FIRST['turns.read'] = FIRST.herald;
/** … and when it is the herald that is late, not the keeper */
const LATE_HERALD = { ja: '画面用サーバー（ヘラルド）の記録を見てください。キーパーだけが専用のRPCを使っているなら、ヘラルドにも同じRPCを使わせてください（公開のRPCでは、キーパーに追いつけません）', en: 'look at the herald\'s log. If only the keeper has an RPC of its own, give the herald the same one: on the public RPC it cannot follow such a keeper' };
/** Items → {title, text, urgent}. The check's key is always there: the runbook and the log are searched by it. */
export function compose({ items, label, now, lang = 'ja' }) {
  const W = WORDS[lang], out = [], notKeeper = items.some((i) => i.herald);
  const first = (key) => (notKeeper && late(key) ? LATE_HERALD : FIRST[key] ?? FIRST[key.split('.')[0]]);
  for (const kind of ['fail', 'still', 'over', 'warn', 'note']) {
    const list = items.filter((i) => i.kind === kind);
    if (!list.length) continue;
    out.push(`■ ${W[list.some((i) => i.more) ? `${kind}More` : kind]}`);
    for (const i of list) out.push(`・${kind !== 'over' ? '' : i.caught ? W.caught : W.was}${lang === 'ja' ? i.ja : i.detail}${kind === 'still' ? W.since(W.time(now - i.since)) : i.late !== undefined ? W.late(W.time(i.late)) : ''} [${i.key}]`);
    if (kind === 'fail') for (const f of new Set(list.map((i) => first(i.key)))) if (f) out.push(`${W.next}${f[lang]}`);
  }
  const kept = [];
  let size = 0;
  for (const l of out) { size += l.length + 1; if (size > MAX_TEXT) break; kept.push(l); }
  if (kept.length < out.length) kept.push(W.more(out.length - kept.length));
  const has = (kind) => items.some((i) => i.kind === kind), urgent = has('fail') || has('still');
  return { title: `WYLLS ${label ?? 'watch'}: ${urgent ? 'FAIL' : has('warn') ? 'WARN' : !has('over') ? 'INFO' : items.some((i) => i.kind === 'over' && i.more) ? 'partly OK' : 'OK'}`, text: kept.join('\n'), urgent };
}

/** The channel, checked: https (http only to this machine), a known format. Never repeats the URL: it is a secret. */
export function channelOf(env) {
  const format = (env.WYLLS_ALERT_FORMAT ?? '').trim().toLowerCase(), url = (env.WYLLS_ALERT_URL ?? '').trim(), lang = (env.WYLLS_ALERT_LANG ?? '').trim() || 'ja';
  const check = (name, v) => { let u; try { u = new URL(v); } catch { throw new Error(`${name} is not a URL`); } if (u.protocol !== 'https:' && !(u.protocol === 'http:' && u.hostname === '127.0.0.1')) throw new Error(`${name} must be an https address`); return v; };
  if (!(lang in WORDS)) throw new Error('WYLLS_ALERT_LANG must be ja or en');
  const heartbeat = outsideOf(env) === 'set' ? check('WYLLS_HEARTBEAT_URL', env.WYLLS_HEARTBEAT_URL.trim()) : null;
  if (!format && !url || format === 'none') return { format: 'none', heartbeat, lang };
  if (!FORMATS.includes(format)) throw new Error(`WYLLS_ALERT_FORMAT must be one of ${FORMATS.join(', ')}`);
  return { format, url: check('WYLLS_ALERT_URL', url), token: (env.WYLLS_ALERT_TOKEN ?? '').trim() || null, heartbeat, lang };
}

/** Does somebody outside notice when this machine itself is gone? 'set', 'none' (a choice) or 'empty' (a hole). */
export const outsideOf = (env) => { const v = (env.WYLLS_HEARTBEAT_URL ?? '').trim(); return v === '' ? 'empty' : v.toLowerCase() === 'none' ? 'none' : 'set'; };

/** What these settings leave open, for the person who makes them: [{key, text}], [] when somebody is told in every case. */
export function holes(env) {
  const { format } = channelOf(env), out = [];
  if (format === 'none') out.push({ key: 'alert', text: 'nobody is told when the world stops: no channel is set (WYLLS_ALERT_FORMAT and WYLLS_ALERT_URL)' });
  if (outsideOf(env) === 'empty') out.push({ key: 'alert.heartbeat', text: 'nobody is told when this machine itself is gone (no power, no network, both programs dead): WYLLS_HEARTBEAT_URL is empty. Write none there if you do without it' });
  return out;
}
/** The same of a settings file, as lines. Nothing that stands in the file is repeated. */
export function fileHoles(file) {
  try { return holes(readEnvFile(file)).map((h) => `${file}: ${h.text}`); } catch (e) { return [e.code === 'ENOENT' ? `${file} is not there: nobody is told when the world stops, or when this machine does` : `${file}: ${e.code ?? e.message}`]; }
}

/** One POST. → null when it was taken, else why not (no URL in it). */
export async function deliver(ch, msg, items, fetch) {
  const body = { discord: () => JSON.stringify({ content: `**${msg.title}**\n${msg.text}`, allowed_mentions: { parse: [] } }), slack: () => JSON.stringify({ text: `*${msg.title}*\n${msg.text}` }), ntfy: () => msg.text, json: () => JSON.stringify({ schema: ALERT_SCHEMA, title: msg.title, text: msg.text, urgent: msg.urgent, items }) }[ch.format]();
  const headers = { 'content-type': ch.format === 'ntfy' ? 'text/plain; charset=utf-8' : 'application/json', ...(ch.token ? { authorization: `Bearer ${ch.token}` } : {}), ...(ch.format === 'ntfy' ? { title: msg.title.replace(/[^\x20-\x7e]/g, '?'), priority: msg.urgent ? 'urgent' : 'default' } : {}) };
  try {
    const r = await fetch(ch.url, { method: 'POST', redirect: 'manual', signal: AbortSignal.timeout(15_000), headers, body });
    await r.text?.().catch(() => {});
    return r.status >= 200 && r.status < 300 ? null : `HTTP ${r.status}`;
  } catch (e) { return netError(e, 15).en; }
}

/** One ping to the outside heartbeat. → 'ok', else why not (no URL in it). */
async function ping(url, fetch) {
  try { const r = await fetch(url, { redirect: 'manual', signal: AbortSignal.timeout(10_000) }); await r.text?.().catch(() => {}); return r.status < 300 ? 'ok' : `HTTP ${r.status}`; } catch (e) { return netError(e, 10).en; }
}

/** --test: a message to the channel, a ping to the outside heartbeat, and what is still open. → {code: 0 | 1 not taken | 2 no channel, lines,
 *  refused: why the channel did not take it, beat: 'ok' or why not}, null where there was nothing to ask */
export async function tryOut(env, { fetch = globalThis.fetch } = {}) {
  const ch = channelOf(env), lines = []; let refused = null, beat = null;
  let code = ch.format === 'none' ? 2 : 0;
  if (!code) {
    const why = refused = await deliver(ch, { title: 'WYLLS watch: test', text: ch.lang === 'ja' ? 'これは試しの知らせです。届いていれば設定は正しいです。' : 'This is a test. If you can read it, the channel works.', urgent: false }, [], fetch);
    lines.push(why ? `the test message was NOT taken (${why})` : `the ${ch.format} channel took the test message; look whether it arrived`);
    if (why) code = 1;
  }
  if (ch.heartbeat) { const how = beat = await ping(ch.heartbeat, fetch); lines.push(how === 'ok' ? 'the outside heartbeat took a ping; look whether that service shows it' : `the outside heartbeat did NOT take the ping (${how})`); if (how !== 'ok') code ||= 1; }
  return { code, lines: [...lines, ...holes(env).map((h) => `WARN ${h.text}`)], refused, beat };
}

/** One run: read, decide, send, remember. `io` = {fetch, now}. → {code, state, message} */
export async function run({ reportText, state, env, dryRun = false }, { fetch = globalThis.fetch, now = Math.floor(Date.now() / 1000) } = {}) {
  const ch = channelOf(env);
  const report = readReport(reportText, now);
  const { items, mem } = decide(report, state, now);
  const base = { schema: ALERT_SCHEMA, at: now, channel: ch.format, label: report.label ?? state?.label ?? null };
  const message = items.length ? compose({ items, label: base.label, now, lang: ch.lang }) : null;
  if (dryRun) return { code: 0, state: null, message };
  let error = null, told = mem;
  if (message && ch.format !== 'none') { error = await deliver(ch, message, items, fetch); told = error ? notTaken(mem, items) : settle(mem, items, now); }
  // an "over" that nobody will ever be told (no channel) must not wait for ever
  if (ch.format === 'none') told = settle(mem, items.filter((i) => i.kind === 'over'), now);
  let beat = null;
  const untold = error || (ch.format === 'none' && message?.urgent);
  if (ch.heartbeat && !untold) beat = await ping(ch.heartbeat, fetch);
  return { code: error ? 1 : 0, message, state: { ...base, lastError: error ?? (ch.format !== 'none' && !message ? state?.lastError ?? null : null), lastSentAt: message && !error && ch.format !== 'none' ? now : state?.lastSentAt ?? null, heartbeat: beat, outside: outsideOf(env), ...told } };
}

/** KEY=VALUE lines (no quotes, no expansion, as systemd's EnvironmentFile=). */
export const envOf = (text) => Object.fromEntries(String(text).split('\n').map((l) => /^([A-Z_]+)=(.*)$/.exec(l.trim())).filter(Boolean).map((m) => [m[1], m[2]]));
/** The settings file. Only its owner may read it. (production/ask-secrets.mjs asks for what stands in it.) */
export function readEnvFile(file) {
  if (fs.statSync(file).mode & 0o077) throw new Error('the alert settings file can be read by others: chmod 600 it');
  return envOf(fs.readFileSync(file, 'utf8'));
}

// (realpath: a server starts this through the link /opt/wylls/current, and import.meta.url is always the real path)
if (process.argv[1] && [process.argv[1], realPath(process.argv[1])].some((p) => import.meta.url === pathToFileURL(p).href)) {
  const o = {};
  try {
    for (let i = 2; i < process.argv.length; i++) {
      const a = process.argv[i];
      if (a === '--test' || a === '--dry-run') o[a.slice(2)] = true;
      else if (['--from', '--state', '--env-file'].includes(a) && process.argv[i + 1]) o[a.slice(2)] = process.argv[++i];
      else throw new Error(`unknown argument or missing value: ${a}`);
    }
    const env = o['env-file'] ? { ...process.env, ...readEnvFile(o['env-file']) } : process.env;
    if (o.test) {
      const { code, lines } = await tryOut(env);
      for (const l of lines) console.log(`alert: ${l}`);
      process.exitCode = code;
    } else {
      if (!o.from || !o.state) throw new Error('--from and --state are required (or --test)');
      const text = (f) => { try { return fs.readFileSync(f, 'utf8'); } catch { return null; } };
      let state = null; try { state = JSON.parse(text(o.state)); } catch { /* first run, or half a file */ }
      const r = await run({ reportText: text(o.from), state: state?.schema === ALERT_SCHEMA ? state : null, env, dryRun: o['dry-run'] });
      if (r.state) try { writeAtomic(o.state, `${JSON.stringify(r.state)}\n`); } catch (e) { throw new Error(`cannot remember what was told (${e.code ?? 'error'} on --state): the next run says it again`); }
      if (r.message && (o['dry-run'] || r.state.channel === 'none')) console.log(`alert: ${o['dry-run'] ? 'would send' : 'NO CHANNEL SET, nobody was told'}:\n${r.message.title}\n${r.message.text}`);
      else if (r.message) console.log(`alert: ${r.code ? `NOT delivered (${r.state.lastError}); tried again on the next run` : `sent by ${r.state.channel}`}: ${r.message.title}`);
      process.exitCode = r.code;
    }
  } catch (e) { console.error(`alert: ${e.message}`); process.exitCode = 2; }
}
function realPath(p) { try { return fs.realpathSync(p); } catch { return p; } }
