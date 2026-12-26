// The night world 4 stopped (2026-12-21), replayed on made-up data of the same shape (fixtures/freeze-world.mjs) through the
// real world-watch.mjs and alert.mjs, one look every 5 minutes, as they run in production. Nobody was told that night; here a
// person must be told BEFORE the last turn is settled. In process: no socket, no port, no key, no file of a live world.
import './fixtures/no-network.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadWorld, parseArgs, watch } from '../world-watch.mjs';
import { FORMATS, run as alertRun } from '../alert.mjs';
import { main as catchup } from '../world-catchup.mjs';
import { GENESIS, STOP_MINUTE, TROUBLE_MINUTE, answer, chainFetch, freezeWorld, heraldFetch, purse } from './fixtures/freeze-world.mjs';

const WORLD = loadWorld('4');
const FUNDER = (c) => `FakeFunder${c}${'1'.repeat(32)}`;
const WALLETS = JSON.stringify({ keeper: ['A', 'B', 'C', 'D'].map(FUNDER) }), FEES = FUNDER('E'); // FEES: the wallet that pays the players' fees, once a list names it
const CHANNEL = { WYLLS_ALERT_FORMAT: 'slack', WYLLS_ALERT_URL: 'https://hooks.example.test/T000/SECRET' };

/** Look every 5 minutes from `from` to `to`; → what a person was sent, the first minute of every not-OK check, and what the chain was asked. `/alert-state` is
 *  alert.mjs's memory, `/door-closed` the mark that a person made in minute `mark`. The public address leads nowhere. In FEES are `fees` SOL. */
async function replay(world, { from = 5, to, args = ['--no-rpc'], wallets = null, door = null, files = {}, env = CHANNEL, sol = purse, asleep = [0, 0], mark = Infinity, fees = 0 } = {}) {
  const clock = { now: 0 };
  let memory = null;
  const calls = [], herald = heraldFetch(world, clock), chain = chainFetch(world, clock, { sol, calls });
  const o = parseArgs(['--world', '4', '--state', '/made-up/state.json', ...args]);
  const marked = (x) => { if (clock.now >= GENESIS + mark * 60) return x; throw Object.assign(new Error('x'), { code: 'ENOENT' }); };
  const io = { now: () => clock.now, free: () => 1e12, sleep: async () => {}, gapMs: 0, env: {}, mtime: (f) => { assert.equal(f, '/door-closed'); return marked(GENESIS + mark * 60); }, read: (f) => { if (f === '/door-closed') return marked('World 4 is repaired\n'); if (f === '/alert-state') { if (memory) return JSON.stringify(memory); throw Object.assign(new Error('x'), { code: 'ENOENT' }); } if (files[f]) return files[f](Math.round((clock.now - GENESIS) / 60)); assert.equal(f, '/made-up/wallets.json'); return wallets; },
    fetch: async (url, init) => { const h = new URL(url).host; if (h === '127.0.0.1:41240') return door?.(clock.now, url) ?? herald(url); if (h === 'play.example.test') throw Object.assign(new TypeError('fetch failed'), { cause: { code: 'ENOTFOUND' } }); assert.equal(h, 'api.devnet.solana.com'); return JSON.parse(init.body).params?.[0] === FEES ? answer(200, { jsonrpc: '2.0', id: 1, result: { value: fees * 1e9 } }) : chain(url, init); } };
  const sent = [], first = {}, asked = [];
  let state = null, report = null;
  for (let m = from; m <= to; m += 5) if (m <= asleep[0] || m >= asleep[1]) {
    clock.now = GENESIS + m * 60;
    const r = await watch(o, WORLD, state, io);
    ({ state, report } = r); asked.push(...calls.splice(0).map((method) => [m, method]));
    for (const c of r.report.checks) if (c.level !== 'OK') first[`${c.level} ${c.key}`] ??= m;
    const a = await alertRun({ reportText: JSON.stringify(r.report), state: memory, env }, { now: clock.now, fetch: async (u, init) => { if (init.method === 'POST') sent.push({ minute: m, text: JSON.parse(init.body).text }); return answer(200, 'ok'); } });
    memory = a.state;
  }
  return { sent, first, asked, report, now: clock.now, mark: mark * 60 + GENESIS <= clock.now ? mark * 60 + GENESIS : null };
}
/** The messages that say that something is broken NOW. */
const alarms = (sent) => sent.filter((s) => s.text.includes('対応が必要です'));

test('the freeze: from the turns alone a person is told hours before the last turn, and the healthy hours stay silent', async () => {
  const { sent, first } = await replay(freezeWorld(), { to: STOP_MINUTE + 60 });
  const alarm = alarms(sent)[0];
  assert.ok(alarm, 'nobody was told');
  assert.ok(alarm.minute > TROUBLE_MINUTE, `a false alarm at minute ${alarm.minute}: the world was healthy until ${TROUBLE_MINUTE}`);
  assert.ok(alarm.minute <= STOP_MINUTE - 90, `told at minute ${alarm.minute}, the world stopped at ${STOP_MINUTE}`);
  assert.match(alarm.text, /World 4: FAIL/);
  assert.match(alarm.text, /ターン遅れ/);
  // and once it stands still, that is said in so many words, within half an hour
  assert.ok(first['FAIL turns.advance'] - STOP_MINUTE <= 30, `"no turn settled" at minute ${first['FAIL turns.advance']}`);
  assert.ok(sent.some((s) => s.text.includes('ターンが進んでいません')));
});

test('the freeze: with the wallets listed the empty purse is told many hours earlier (and the chain is asked whose fault it is)', async () => {
  const { sent, first, report, now } = await replay(freezeWorld(), { to: STOP_MINUTE + 60, args: ['--wallets', '/made-up/wallets.json'], wallets: WALLETS });
  assert.ok(first['FAIL funds.keeper'] <= 6 * 60 + 15, `minute ${first['FAIL funds.keeper']}: six hours of readings are enough`);
  assert.match(alarms(sent)[0].text, /ターンを進める係（キーパー）の財布の残り/);
  // how long it lasts, never how much is there: a channel may be read by strangers. Every message of the night, every format, both languages
  assert.match(report.checks.find((c) => c.key === 'funds.keeper').detail, /\d SOL/, 'the log on this machine keeps the numbers');
  const left = sent.map((s) => s.text);
  for (const f of FORMATS) for (const lang of ['ja', 'en']) await alertRun({ reportText: JSON.stringify(report), state: null, env: { ...CHANNEL, WYLLS_ALERT_FORMAT: f, WYLLS_ALERT_LANG: lang } }, { now, fetch: async (_u, init) => { left.push(init.body); return answer(200, 'ok'); } });
  assert.ok(left.length >= 2 + 2 * FORMATS.length && left.slice(-1)[0].includes('funds.keeper'));
  assert.deepEqual(left.filter((t) => /\d\s*SOL\b/.test(t)), []);
  // the numbers of the made-up purse, not of any real wallet
  assert.ok(Math.abs(purse(360).reduce((a, b) => a + b, 0) - 11.9) < 0.1);
  assert.ok(first['FAIL turns.cause'] > TROUBLE_MINUTE && first['FAIL turns.cause'] < STOP_MINUTE, 'the chain says: the keeper, not the herald');
});

test('a keeper that dies in a healthy world is told within half an hour', async () => {
  const { sent } = await replay(freezeWorld({ lateFrom: Infinity, stopAt: 300 }), { to: 360 });
  const alarm = alarms(sent)[0];
  assert.ok(alarm && alarm.minute > 300 && alarm.minute <= 330, `told at minute ${alarm?.minute}, the keeper died at 300`);
});

test('who is to be looked at: the keeper that died, or the herald that no longer follows the chain', async () => {
  const LOG = /画面用サーバー（ヘラルド）の記録を見てください/, PURSE = /キーパー）の財布の残り/, HERALD = /遅れているのは画面用のサーバーです/;
  const died = alarms((await replay(freezeWorld({ lateFrom: Infinity, stopAt: 300 }), { to: 420, ...RPC })).sent);
  assert.ok(died.length && died[0].minute <= 330); for (const { text } of died) { assert.match(text, PURSE); assert.doesNotMatch(text, HERALD); assert.doesNotMatch(text, LOG); }
  // the keeper works on; what the herald shows of the land and the seeds is of minute 300 for ever
  const world = freezeWorld({ lateFrom: Infinity, stopAt: Infinity }), old = heraldFetch(world, { now: GENESIS + 300 * 60 });
  const stuck = alarms((await replay(world, { to: 420, ...RPC, door: (now, url) => (now > GENESIS + 300 * 60 && /\/h\/(province|bell)\//.test(url) ? old(url) : null) })).sent);
  assert.ok(stuck.length && stuck[0].minute <= 330); assert.match(stuck[0].text, HERALD); assert.match(stuck[0].text, LOG); for (const { text } of stuck) assert.doesNotMatch(text, PURSE);
});

test('a healthy day: 288 looks, not one alarm', async () => {
  const { sent, first } = await replay(freezeWorld({ lateFrom: Infinity, stopAt: Infinity }), { to: 24 * 60 });
  assert.deepEqual(sent.filter((s) => !/funds\.|public\.page/.test(s.text)), []);
  assert.deepEqual(Object.keys(first).filter((k) => k.includes('turns')), []);
  // what is left is one honest reminder a day that nobody listed the wallets or the public address
  assert.equal(sent.length, 1);
});

test('it is told once, not every 5 minutes; again after 6 hours; and once more when the world runs again', async () => {
  const { sent } = await replay(freezeWorld({ lateFrom: Infinity, stopAt: 300, resumeAt: 800, minutes: 1000 }), { to: 900 });
  const stall = sent.filter((s) => s.text.includes('turns.advance'));
  assert.deepEqual(stall.map((s) => (s.text.includes('まだ直っていません') ? 'still' : s.text.includes('直りました') ? 'over' : 'new')), ['new', 'still', 'over']);
  assert.ok(stall[1].minute - stall[0].minute === 360);
  assert.ok(stall[2].minute >= 800 && stall[2].minute <= 830);
});

// ---- a world that stood still for five days and is being repaired (WORLD4-DEPLOY-RUNBOOK §10): it stays late for many hours, on purpose

/** The keeper that mends it starts at 18:00 in Japan, so the night lies in the middle. */
const MENDED = 5 * 1440 + 363;
const mend = (o = {}) => freezeWorld({ lateFrom: Infinity, stopAt: STOP_MINUTE, resumeAt: MENDED, repair: 58, minutes: MENDED + 1200, ...o });
/** `/h/status` as the herald and the keeper of the repair give it, by the minute: `days` = what the keeper counts of its money, `lag` = how many turns are missing. */
const status = (days, level = () => 'ok', lag = () => 600) => (now, url) => { if (!url.endsWith('/h/status')) return null; const m = (now - GENESIS) / 60;
  return answer(200, { v: 1, alarms: {}, ingest: { state: 'ok', failures: 0 }, settling: { state: m < MENDED ? 'stopped' : lag(m) > 6 ? 'behind' : 'ok', lagTurns: lag(m) }, keeper: { report: 'fresh', ageSecs: 5, funding: { level: level(m), daysLeft: days(m), unpaidWrites: 0, solShort: 0 }, stuck: { by: null, secs: null } } }); };
/** What was sent of the keys in `about`: [minutes since the repair began, kind, key]. */
const news = (sent, about = /^turns\./) => sent.flatMap(({ minute, text }) => { let kind = '?'; return text.split('\n').flatMap((l) => { const h = { '■ 対応が必要です': 'fail', '■ まだ直っていません': 'still', '■ 直りました': 'over', '■ 一部だけ解決しました': 'part', '■ 早めに確認してください': 'warn', '■ お知らせ': 'note' }[l.replace(/（.*$/, '')]; if (h) { kind = h; return []; } const key = /\[([a-z.-]+)\]$/.exec(l)?.[1]; return key && about.test(key) ? [[minute - MENDED, kind, key]] : []; }); });
const RPC = { args: ['--wallets', '/made-up/wallets.json'], wallets: WALLETS, sol: () => [9, 9, 9, 9] };

test('while it is repaired: a note within the hour, a silent night, and "over" once, when it keeps up', async () => {
  const { sent, report, asked } = await replay(mend(), { from: MENDED - 60, to: MENDED + 1100, ...RPC });
  const told = news(sent), after = told.filter(([m]) => m >= 0);
  assert.deepEqual(told.filter(([m, kind]) => m < 0 && kind === 'fail').map((x) => x[2]).sort(), ['turns.advance', 'turns.behind', 'turns.cause', 'turns.posted'], JSON.stringify(told));
  assert.deepEqual(after.filter(([, kind]) => kind === 'fail' || kind === 'still'), [], 'turns go up: nobody is woken for it');
  assert.deepEqual(after.map(([, kind, key]) => `${kind} ${key}`).sort(), ['note turns.catchup', 'over turns.advance', 'over turns.behind', 'over turns.cause', 'over turns.posted'], JSON.stringify(after));
  // it began at 18:00: the note comes before 19:15; at 8:00 in the morning it is already over. "Over" is one message, and the last one
  const notes = after.filter(([, kind]) => kind === 'note').map(([m]) => m), ends = [...new Set(after.filter(([, kind]) => kind === 'over').map(([m]) => m))];
  assert.ok(notes[0] >= 45 && notes[0] <= 75, JSON.stringify(notes)); assert.equal(ends.length, 1, JSON.stringify(after)); assert.ok(ends[0] > notes.at(-1) && ends[0] >= 12 * 60 && ends[0] <= 14 * 60, JSON.stringify(ends));
  assert.match(sent.find((s) => s.minute === MENDED + ends[0]).text, /■ 直りました\n・追いつきました。前は: .* \[turns\.behind\]/);
  // 670 turns late at the start, and 52 an hour faster than the clock
  assert.match(sent.find((s) => s.text.includes('turns.catchup')).text, /追いついている途中です.*残り6\d\dターン.*1時間に約5[4-9]ターン.*あと約13時間/);
  assert.equal(report.checks.find((c) => c.key === 'turns.behind').level, 'OK');
  // the same when the seeds of the newest turns are late for the first 70 minutes: known, and no news
  const slow = await replay(mend({ seedsAfter: 70 }), { from: MENDED - 60, to: MENDED + 300, ...RPC }); assert.equal(slow.first['WARN turns.posted'], MENDED + notes[0] - 10); assert.deepEqual(news(slow.sent).filter(([m]) => m >= 0), after.filter(([m]) => m <= 300));
  // nobody asks the chain whose fault it is: a big question, and the repair needs the RPC for itself
  assert.ok(asked.some(([m, method]) => m < MENDED && method === 'getProgramAccounts')); assert.deepEqual(asked.filter(([m, method]) => m > MENDED + 60 && method === 'getProgramAccounts'), []);
});

/** What the supervisor of the six AI villages writes. `gone(m)` of them have made all the decisions of their life, and stay off. */
const villages = (gone) => (m) => { const n = gone(m - MENDED); return JSON.stringify({ schema: 'wylls-ai-supervisor-health-v1', updatedAt: new Date((GENESIS + m * 60) * 1000).toISOString(), operatorDay: 'd', operatorDayEndsAt: 'midnight', fleet: { totalResidents: 6, running: 6 - n, pausedCap: 0, haltedFatal: n, disabled: 0, stopped: 0, totalSendsToday: Math.round(m / 10) }, residents: Array.from({ length: 6 }, (_, i) => ({ id: `n-${i}`, state: i < n ? 'halted_fatal' : 'running', lastReason: i < n ? 'max-turns' : null })) }); };
const lagOf = ({ frames }) => (m) => frames[m].clock - Math.min(...frames[m].next);
const MAC = { ...RPC, args: [...RPC.args, '--public-host', 'play.example.test', '--supervisor', '/villages.json', '--door-closed', '/door-closed', '--alert-state', '/alert-state'], door: status(() => 9, undefined, lagOf(mend())) };
/** `world-catchup.mjs --before`, asked after the last look of `r` → its exit code and what it says. */
const before = async (r, more = []) => { const out = [], code = await catchup(['--world', '4', '--before', ...more], { fetch: () => assert.fail('it asks nobody'), now: () => r.now + 60, print: (l) => out.push(l), env: { WATCH_DIR: '/w' }, read: (f) => { assert.equal(f, '/w/report.json'); return `${JSON.stringify(r.report)}\n`; }, mtime: (f) => { assert.equal(f, '/w/door-closed'); if (r.mark === null) throw Object.assign(new Error('x'), { code: 'ENOENT' }); return r.mark; } }); return { code, out: out.join('\n') }; };

test('while it is repaired AI villages stop for good, one after another: they keep neither the night nor "over" from what they should be; the door must be marked, and that is asked before the start', async () => {
  // one was off before the watch began, all six are at the end; the mark is made half an hour before the start, when the alarm about it has long been told
  const o = { from: MENDED - 60, to: MENDED + 1100, ...MAC, files: { '/villages.json': villages((m) => (m < 240 ? 1 : m < 480 ? 3 : 6)) }, env: { ...CHANNEL, WYLLS_HEARTBEAT_URL: 'none' } };
  const good = await replay(mend(), { ...o, mark: MENDED - 30 }), alone = await replay(mend(), { from: MENDED - 60, to: MENDED + 1100, ...RPC, door: MAC.door });
  assert.deepEqual(news(good.sent), news(alone.sent), 'of the turns a person hears the same, at the same minute');
  assert.deepEqual(news(good.sent, /./).filter(([m, kind]) => m >= 0 && (kind === 'fail' || kind === 'still')), [], 'nobody is woken');
  const rest = news(good.sent, /^(residents|public)\./), t = rest.map(([m, kind, key]) => `${m < -30 ? 'before' : m < 0 ? 'marked' : 'after'} ${kind} ${key}`); assert.deepEqual(t, ['before fail residents.act', 'before fail public.page', 'marked warn residents.act'], JSON.stringify(rest));
  assert.match(good.sent.find((s) => s.text.includes('追いつきました。前は')).text, /■ 直りました\n/); assert.doesNotMatch(good.sent.map((s) => s.text).join(), /一部だけ/);
  // without the mark the same repair is told as one that fails: every six hours, in the night too, and no "it is over"
  const bad = await replay(mend(), o), kinds = news(bad.sent, /./).filter(([m]) => m >= 0).map(([, kind, key]) => `${kind} ${key}`);
  assert.ok(kinds.includes('still public.page') && kinds.includes('still residents.act')); assert.ok(!kinds.some((k) => k.startsWith('over'))); assert.ok(kinds.includes('part turns.behind'));
  // so the tool is asked first. It reads what the watch wrote five minutes before the start
  const start = (more) => replay(mend(), { ...o, to: MENDED - 5, ...more });
  const yes = await before(await start({ mark: MENDED - 30 })); assert.equal(yes.code, 0, yes.out); assert.match(yes.out, /\n→ 始められます/);
  const no = await before(await start({})); assert.equal(no.code, 2, no.out); assert.match(no.out, /× 入口を閉めた印がありません.*door-closed/); assert.match(no.out, /× .*\[residents\.act\]/); assert.match(no.out, /\n→ まだ始めないでください/); assert.doesNotMatch(no.out, /× .*\[turns\./, 'that it stands still is what is repaired');
  // the villages are not in the settings: the mark is enough
  const { '/villages.json': _v, ...files } = o.files, left = { args: MAC.args.filter((a) => !/supervisor|villages/.test(a)), files }; assert.equal((await before(await start({ ...left, mark: MENDED - 30 }))).code, 0); const only = await before(await start(left)); assert.equal(only.code, 2); assert.equal(only.out.match(/^× /gm).length, 1, only.out);
});

test('while it is repaired the wallet that pays the players\' fees is dry: behind the marked door it wakes nobody and does not keep "over" away; and the tool names it before the start', async () => {
  const o = { from: MENDED - 60, to: MENDED + 1100, ...MAC, args: MAC.args.filter((a) => !/supervisor|villages/.test(a)), wallets: JSON.stringify({ ...JSON.parse(WALLETS), relay: [FEES] }), fees: 0.1, env: { ...CHANNEL, WYLLS_HEARTBEAT_URL: 'none' } };
  const { sent } = await replay(mend(), { ...o, mark: MENDED - 30 }), all = news(sent, /./);
  assert.deepEqual(all.filter(([m, kind]) => m >= 0 && (kind === 'fail' || kind === 'still')), [], 'nobody is woken'); assert.deepEqual(all.filter(([, , key]) => key === 'funds.relay').map(([m, kind]) => `${m < -30 ? 'before' : 'marked'} ${kind}`), ['before fail', 'marked warn']);
  assert.match(sent.find((s) => s.text.includes('追いつきました。前は')).text, /■ 直りました\n/); assert.doesNotMatch(sent.map((s) => s.text).join(), /一部だけ/);
  const start = (more) => replay(mend(), { ...o, to: MENDED - 5, ...more }); const yes = await before(await start({ mark: MENDED - 30 })); assert.equal(yes.code, 0, yes.out); assert.match(yes.out, /○ .*1日に1回.*入口を開ける前に.*\[funds\.relay\]/);
  const no = await before(await start({})); assert.equal(no.code, 2); assert.deepEqual(no.out.match(/^× .*$/gm).map((l) => /入口を閉めた印がありません.*\[funds\.relay\]/.test(l)), [true], no.out);
  // a herald without --keeper-health, one of whose alarm counters went up once: the tool says what is missing, at the first look and at every other
  const deaf = (now, url) => (url.endsWith('/h/status') ? answer(200, { v: 1, alarms: { rewrites: 1 }, ingest: { state: 'ok', failures: 0 }, settling: { state: 'stopped', lagTurns: 600 } }) : null), mute = await before(await start({ mark: MENDED - 30, door: deaf })); assert.equal(mute.code, 2, mute.out); assert.match(mute.out, /^× .*--keeper-health/m);
  const lost = await before(await start({ mark: MENDED - 30, door: (now, url) => (url.endsWith('/h/status') ? answer(503, 'x') : null) })); assert.equal(lost.code, 1, lost.out);
});

test('while it is repaired: the Mac sleeps for an hour and a half in the night, and nobody is woken when it looks again', async () => {
  const o = { from: MENDED - 60, to: MENDED + 1100, ...RPC }, late = async (more) => news((await replay(mend(), { ...o, ...more })).sent).filter(([m]) => m >= 120);
  assert.deepEqual(await late({ asleep: [MENDED + 480, MENDED + 570] }), await late({}));
});

test('while it is repaired: turns that stop going up are told within half an hour, in the night too', async () => {
  const { sent } = await replay(mend({ stopAgainAt: MENDED + 480 }), { from: MENDED - 60, to: MENDED + 600, ...RPC });
  const late = news(sent).filter(([m]) => m >= 480);
  assert.ok(late.length && late[0][0] <= 510 && late.some(([, kind, key]) => kind === 'fail' && key === 'turns.advance'), JSON.stringify(late));
  // it stops 20 minutes after it began, before anybody was told that it goes well
  const early = news((await replay(mend({ stopAgainAt: MENDED + 20 }), { from: MENDED - 60, to: MENDED + 120, ...RPC })).sent).filter(([m]) => m >= 0);
  assert.deepEqual(early.filter(([, kind]) => kind !== 'still').map(([, kind, key]) => `${kind} ${key}`), ['fail turns.advance', 'fail turns.posted'], JSON.stringify(early)); assert.ok(early[0][0] <= 50, JSON.stringify(early));
});

test('while it is repaired: one region that stands still is not hidden by the others; and what is hardly faster than the clock is no catching up', async () => {
  const { sent } = await replay(mend({ stuck: { region: 3, from: MENDED + 480 } }), { from: MENDED - 60, to: MENDED + 600, ...RPC });
  const late = news(sent).filter(([m]) => m >= 480);
  assert.ok(late.length && late[0][0] <= 480 + 75 && late[0][1] === 'fail' && late[0][2] === 'turns.behind', JSON.stringify(late));
  // the same soon after the first message: what a note stood for does not wait for the six hours of a reminder
  const soon = news((await replay(mend({ stuck: { region: 3, from: MENDED + 120 } }), { from: MENDED - 60, to: MENDED + 240, ...RPC })).sent).filter(([m]) => m >= 120);
  assert.ok(soon.length && soon[0][0] <= 120 + 75 && soon[0][1] === 'fail' && soon[0][2] === 'turns.behind', JSON.stringify(soon));
  // nine turns an hour: whoever started it hears within the hour that this is not enough, and then every six hours
  const { sent: all } = await replay(mend({ repair: 9 }), { from: MENDED - 60, to: MENDED + 800, ...RPC }), slow = news(all).filter(([m]) => m >= 0), word = slow.filter(([, kind, key]) => kind === 'still' && key === 'turns.behind').map(([m]) => m);
  assert.ok(word.length === 3 && word[0] >= 35 && word[0] <= 60 && word[1] - word[0] === 360 && word[2] - word[1] === 360, JSON.stringify(slow)); assert.ok(!slow.some((x) => x[2] === 'turns.catchup'));
  assert.match(all.find((s) => s.minute === MENDED + word[0]).text, /ターンは進んでいますが、遅れは少しずつしか縮んでいません（この速さでは、追いつくまで約\d+日）/);
});

test('while it is repaired the purse falls fast: no alarm as long as the keeper itself counts enough; at once when it does not', async () => {
  // 44 SOL, and two of them an hour: by the watch's own reckoning gone within a day
  const o = { ...RPC, from: MENDED - 60, to: MENDED + 700, sol: (m) => Array(4).fill((44 - Math.max(0, m - MENDED) / 30) / 4) };
  const money = (sent) => news(sent, /^funds\.(keeper|pools)$/).filter(([, kind]) => kind !== 'over');
  const calm = await replay(mend(), { ...o, door: status(() => 9) }); assert.deepEqual([money(calm.sent), calm.first['WARN funds.keeper']], [[], undefined]);
  // what the herald says of itself ("behind") is no second warning
  assert.deepEqual(news(calm.sent, /^turns\.herald$/).map(([, kind]) => kind), ['fail'], 'and what it said before is over with the rest, at the end');
  const short = money((await replay(mend(), { ...o, door: status((m) => (m < MENDED + 500 ? 9 : 0.4), (m) => (m < MENDED + 500 ? 'ok' : 'critical')) })).sent);
  assert.deepEqual(short, [[500, 'fail', 'funds.pools']]);
  // SOL is added two hours later: that is over, and is not called the end
  const filled = await replay(mend(), { ...o, door: status((m) => (m < MENDED + 500 || m >= MENDED + 620 ? 9 : 0.4), (m) => (m < MENDED + 500 || m >= MENDED + 620 ? 'ok' : 'critical')) });
  assert.deepEqual(news(filled.sent, /^funds\.pools$/).map(([m, kind]) => [m, kind]), [[500, 'fail'], [625, 'part']]);
});

test('a backup that is made but not sent away: told within ten minutes, again every 6 hours, "over" after one that was sent; a day of good ones says nothing', async () => {
  const show = (Id, o) => Object.entries({ Id, LoadState: 'loaded', ActiveState: 'active', SubState: 'running', Result: 'success', NRestarts: '0', ...o }).map(([k, v]) => `${k}=${v}`).join('\n');
  // systemd, as it is: the job starts every hour and runs for seven minutes; a failed one stays "failed" until its next start
  const jobs = (sends) => (m) => { const run = Math.floor(m / 60), busy = m % 60 < 7, ok = sends(busy ? run - 1 : run); return show('wylls-backup.service', busy ? { ActiveState: 'activating', SubState: 'start', ExecMainExitTimestampMonotonic: '0' } : { ActiveState: ok ? 'inactive' : 'failed', SubState: ok ? 'dead' : 'failed', Result: ok ? 'success' : 'exit-code', ExecMainExitTimestampMonotonic: '7' }); };
  const night = (to, sends) => replay(freezeWorld({ lateFrom: Infinity, stopAt: Infinity, minutes: to }), { to, args: ['--no-rpc', '--units', '/units', '--jobs', '/jobs'], files: { '/units': () => WORLD.units.map((u) => show(u.unit, {})).join('\n\n'), '/jobs': jobs(sends) } });
  const told = (sent) => sent.filter((s) => s.text.includes('[job.')).map((s) => [s.text.includes('まだ直っていません') ? 'still' : s.text.includes('直りました') ? 'over' : 'new', s.minute]);
  // the password of the other side expires in hour 5 and is renewed before hour 20
  const bad = told((await night(24 * 60, (run) => run < 5 || run >= 20)).sent);
  assert.deepEqual(bad.map(([kind]) => kind), ['new', 'still', 'still', 'over'], JSON.stringify(bad));
  assert.ok(bad[0][1] <= 5 * 60 + 7 + 10 && bad[3][1] <= 20 * 60 + 7 + 10, JSON.stringify(bad));
  assert.deepEqual(told((await night(24 * 60, () => true)).sent), [], 'a good backup is not an alarm');
});

test('nobody outside watches this machine: a person is told once a day until it is set, or until "none" says that it is meant so', async () => {
  const day = async (env) => (await replay(freezeWorld({ lateFrom: Infinity, stopAt: Infinity, minutes: 30 * 60 }), { to: 30 * 60, args: ['--no-rpc', '--alert-state', '/alert-state'], env })).sent.filter((s) => s.text.includes('alert.heartbeat'));
  const told = await day(CHANNEL);
  assert.deepEqual(told.map((s) => [s.minute <= 20, s.text.includes('早めに確認してください')]), [[true, true], [false, true]], JSON.stringify(told));
  assert.equal(told[1].minute - told[0].minute, 24 * 60);
  for (const url of ['none', 'https://beat.example.test/SECRET']) assert.deepEqual(await day({ ...CHANNEL, WYLLS_HEARTBEAT_URL: url }), [], url);
});

test('a gateway that lost the chain, behind a page that looks well: told on the second look, and once more when it is over', async () => {
  const { sent } = await replay(freezeWorld({ lateFrom: Infinity, stopAt: Infinity, minutes: 420 }), { to: 420, door: (now, url) => (url.endsWith('/gw/f/relay') && now >= GENESIS + 300 * 60 && now < GENESIS + 360 * 60 ? answer(502, { error: 'fetch failed' }) : null) });
  assert.deepEqual(sent.filter((s) => s.text.includes('gateway.chain')).map((s) => [s.minute, s.text.includes('直りました')]), [[305, false], [365, true]]);
});

test('a dead herald is told on the second look, a dead watch by the age of its last report', async () => {
  const { sent } = await replay(freezeWorld({ lateFrom: Infinity, stopAt: Infinity }), { to: 330, door: (now) => { if (now >= GENESIS + 300 * 60) throw Object.assign(new TypeError('fetch failed'), { cause: { code: 'ECONNREFUSED' } }); return null; } });
  assert.equal(alarms(sent)[0]?.minute, 305);
  assert.match(alarms(sent)[0].text, /画面用サーバーが答えません/);

  const old = JSON.stringify({ at: '2026-12-21 02:30:00 JST', label: 'World 4', checks: [] });
  const told = [];
  const r = await alertRun({ reportText: old, state: null, env: CHANNEL }, { now: Date.UTC(2026, 11, 20, 18, 30) / 1000, fetch: async (u, i) => { told.push(JSON.parse(i.body).text); return answer(200, 'ok'); } });
  assert.equal(r.code, 0);
  assert.match(told[0], /見張りが止まっています（最後の確認は60分前）/);
});
