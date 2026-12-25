// The night world 4 stopped (2026-12-21), replayed on made-up data of the same shape (fixtures/freeze-world.mjs) through the
// real world-watch.mjs and alert.mjs, one look every 5 minutes, as they run in production. Nobody was told that night; here a
// person must be told BEFORE the last turn is settled. In process: no socket, no port, no key, no file of a live world.
import './fixtures/no-network.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadWorld, parseArgs, watch } from '../world-watch.mjs';
import { FORMATS, run as alertRun } from '../alert.mjs';
import { GENESIS, STOP_MINUTE, TROUBLE_MINUTE, answer, chainFetch, freezeWorld, heraldFetch, purse } from './fixtures/freeze-world.mjs';

const WORLD = loadWorld('4');
const FUNDER = (c) => `FakeFunder${c}${'1'.repeat(32)}`;
const WALLETS = JSON.stringify({ keeper: ['A', 'B', 'C', 'D'].map(FUNDER) });
const CHANNEL = { WYLLS_ALERT_FORMAT: 'slack', WYLLS_ALERT_URL: 'https://hooks.example.test/T000/SECRET' };

/** Look every 5 minutes from `from` to `to`; → what a person was sent, and the first minute of every not-OK check. `/alert-state` is alert.mjs's memory. */
async function replay(world, { from = 5, to, args = ['--no-rpc'], wallets = null, door = null, files = {}, env = CHANNEL } = {}) {
  const clock = { now: 0 };
  let memory = null;
  const herald = heraldFetch(world, clock), chain = chainFetch(world, clock);
  const o = parseArgs(['--world', '4', '--state', '/made-up/state.json', ...args]);
  const io = { now: () => clock.now, free: () => 1e12, sleep: async () => {}, gapMs: 0, env: {}, read: (f) => { if (f === '/alert-state') { if (memory) return JSON.stringify(memory); throw Object.assign(new Error('x'), { code: 'ENOENT' }); } if (files[f]) return files[f](Math.round((clock.now - GENESIS) / 60)); assert.equal(f, '/made-up/wallets.json'); return wallets; },
    fetch: async (url, init) => { const h = new URL(url).host; if (h === '127.0.0.1:41240') return door?.(clock.now, url) ?? herald(url); assert.equal(h, 'api.devnet.solana.com'); return chain(url, init); } };
  const sent = [], first = {};
  let state = null, report = null;
  for (let m = from; m <= to; m += 5) {
    clock.now = GENESIS + m * 60;
    const r = await watch(o, WORLD, state, io);
    ({ state, report } = r);
    for (const c of r.report.checks) if (c.level !== 'OK') first[`${c.level} ${c.key}`] ??= m;
    const a = await alertRun({ reportText: JSON.stringify(r.report), state: memory, env }, { now: clock.now, fetch: async (u, init) => { if (init.method === 'POST') sent.push({ minute: m, text: JSON.parse(init.body).text }); return answer(200, 'ok'); } });
    memory = a.state;
  }
  return { sent, first, report, now: clock.now };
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
