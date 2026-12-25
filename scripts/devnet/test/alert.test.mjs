// alert.mjs: when a person is told, what the channel receives, what happens when it cannot be delivered, and that the channel's
// address and token are never written anywhere. Made-up data; the channel is a function (no socket, no port, no key).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { FORMATS, STALE_S, channelOf, compose, decide, readEnvFile, readReport, run } from '../alert.mjs';
import { jst } from '../world-watch-checks.mjs';

const NOON = Date.UTC(2026, 11, 21, 3) / 1000; // 12:00 JST
const NIGHT = Date.UTC(2026, 11, 20, 18) / 1000; // 3:00 JST
const SECRET = { WYLLS_ALERT_FORMAT: 'discord', WYLLS_ALERT_URL: 'https://chat.example.test/api/webhooks/1/SECRET', WYLLS_ALERT_TOKEN: 'TOKEN-SECRET' };
const c = (level, key, detail = `${key} detail`, ja = `${key} の説明`) => ({ level, key, detail, ja });
const report = (now, ...checks) => JSON.stringify({ at: jst(now), label: 'World 4', checks });
/** Runs one after another, 5 minutes apart; → every message that left (parsed), and the last memory. */
async function runs(list, { env = SECRET, from = NOON, reply = () => ({ status: 204 }), state = null } = {}) {
  const sent = [], pings = [];
  let code = 0;
  for (const [i, checks] of list.entries()) {
    const now = from + i * 300;
    const r = await run({ reportText: typeof checks === 'string' ? checks : report(now, ...checks), state, env }, { now, fetch: async (url, init) => { if (init.method !== 'POST') { pings.push(i); return { status: 200 }; } const a = reply(i); if (a instanceof Error) throw a; if (a.status < 300) sent.push({ i, url, init, body: init.body }); return a; } });
    ({ state, code } = r);
  }
  return { sent, pings, state, code };
}
const texts = (r) => r.sent.map((s) => `${s.i}: ${JSON.parse(s.body).content.split('\n').slice(1).join(' ')}`);

test('a FAIL of the turns or the money is told at once, what a hiccup can cause from the second look', async () => {
  assert.equal((await runs([[c('FAIL', 'turns.advance')]])).sent.length, 1);
  for (const key of ['public.page', 'gateway.answer', 'herald.answer', 'turns.read', 'process.keeper', 'service.keeper', 'rpc.answer']) {
    assert.equal((await runs([[c('FAIL', key)]])).sent.length, 0, key);
    assert.equal((await runs([[c('FAIL', key)], [c('FAIL', key)]])).sent.length, 1, key);
    assert.equal((await runs([[c('FAIL', key)], [], [], [c('FAIL', key)]])).sent.length, 0, `${key}: two hiccups an hour apart are not an outage`);
  }
  assert.equal((await runs([[c('FAIL', 'turns.advance')]], { from: NIGHT })).sent.length, 1, 'a FAIL wakes people up');
});

test('once, then every 6 hours, then "over" after two good looks. WARN in between is not over', async () => {
  const F = [c('FAIL', 'turns.behind')], W = [c('WARN', 'turns.behind')], ok = [c('OK', 'turns.behind')];
  assert.deepEqual(texts(await runs([F, F, F, ok, F, ok, ok, ok])).map((t) => t.slice(0, 9)), ['0: ■ 対応が必', '6: ■ 直りまし']);
  const long = texts(await runs(Array(146).fill(F)));
  assert.deepEqual(long.map((t) => t.split(' ')[0] + (t.includes('まだ直っていません') ? 'still' : 'new')), ['0:new', '72:still', '144:still']);
  assert.match(long[1], /（6時間前から）/);
  assert.equal((await runs([F, W, W, W, W], { from: NIGHT })).sent.length, 1, 'nothing is over while it is still a warning');
});

test('a WARN: from the third look, once a day, never at night', async () => {
  const W = [c('WARN', 'funds.keeper')];
  assert.deepEqual((await runs([W, W, W, W, W])).sent.map((s) => s.i), [2]);
  assert.deepEqual((await runs(Array(295).fill(W))).sent.map((s) => s.i), [2, 290]);
  const night = await runs(Array(70).fill(W), { from: NIGHT });
  assert.deepEqual(night.sent.map((s) => s.i), [60], 'at 8:00');
  for (const level of ['WARN', 'FAIL']) assert.equal((await runs(Array(5).fill([c(level, 'alert.channel')]))).sent.length, 0, '"nobody can be told" cannot be told');
});

test('what a second failure hides is unknown, not fixed: "over" needs a look that could see it', () => {
  const okOf = (...keys) => keys.map((k) => c('OK', k));
  const cases = [
    ['turns.advance', [c('FAIL', 'herald.answer')], okOf('turns.advance')],
    ['turns.advance', [c('FAIL', 'turns.read')], okOf('turns.advance')],
    ['turns.posted', [c('WARN', 'turns.read'), ...okOf('turns.advance')], okOf('turns.advance', 'turns.posted')],
    ['gateway.answer', [c('FAIL', 'world.identity')], okOf('world.identity', 'gateway.answer')],
    ['funds.pools', [c('WARN', 'herald.ingest')], okOf('herald.ingest', 'funds.pools')],
    ['public.cert', [c('FAIL', 'public.page')], okOf('public.page', 'public.cert')],
    ['service.keeper', [c('FAIL', 'service.list')], okOf('service.keeper')],
  ];
  for (const [key, blind, good] of cases) {
    let mem = { open: { [key]: { since: NOON, runs: 9, told: NOON, gone: 0, detail: 'd', ja: 'j' } }, warned: {} };
    const look = (checks) => { const r = decide({ checks }, mem, NOON + 300); mem = r.mem; return r.items.filter((i) => i.key === key).map((i) => i.kind); };
    for (let i = 0; i < 5; i++) assert.deepEqual(look(blind), [], `${key}, unknown for the ${i + 1}th time`);
    assert.deepEqual([look(good), look(blind), look(good), look(good)], [[], [], [], ['over']], `${key}: two good looks in a row`);
  }
  // a line that exists only while something is wrong is over when it is gone
  let mem = { open: { 'herald.answer': { since: NOON, runs: 9, told: NOON, gone: 0, detail: 'd', ja: 'j' } }, warned: {} };
  const kinds = () => { const r = decide({ checks: okOf('world.identity', 'turns.advance') }, mem, NOON + 300); mem = r.mem; return r.items.map((i) => i.kind); };
  assert.deepEqual([kinds(), kinds()], [[], ['over']]);
});

test('a FAIL comes with what to look at first, once per thing to look at', () => {
  const hints = (...keys) => compose({ items: decide({ checks: keys.map((k) => c('FAIL', k)) }, { open: Object.fromEntries(keys.map((k) => [k, { since: NOON, runs: 5, told: null, gone: 0 }])) }, NOON).items, label: 'World 4', now: NOON, lang: 'en' }).text.split('\n').filter((l) => l.startsWith('-> '));
  assert.deepEqual(hints('turns.advance', 'turns.behind'), ['-> first the keeper\'s wallets, then its log']);
  assert.deepEqual(hints('turns.read', 'herald.answer'), ['-> look at the herald\'s log']);
  assert.deepEqual(hints('funds.keeper', 'keeper.report', 'something.new').length, 2);
});

test('each channel gets its own shape; nobody can be pinged by a text; a redirect is not followed', async () => {
  const send = async (format, extra = {}) => (await runs([[c('FAIL', 'turns.advance', '@everyone <script>')]], { env: { ...SECRET, WYLLS_ALERT_FORMAT: format, WYLLS_ALERT_LANG: 'en', ...extra } })).sent[0];
  const discord = await send('discord');
  assert.deepEqual(JSON.parse(discord.body).allowed_mentions, { parse: [] });
  assert.match(JSON.parse(discord.body).content, /^\*\*WYLLS World 4: FAIL\*\*\n■ NEEDS A PERSON NOW\n・@everyone <script> \[turns\.advance\]\n-> first the keeper's wallets/);
  assert.match(JSON.parse((await send('slack')).body).text, /World 4: FAIL/);
  const ntfy = await send('ntfy');
  assert.deepEqual([ntfy.init.headers.title, ntfy.init.headers.priority], ['WYLLS World 4: FAIL', 'urgent']);
  assert.ok(ntfy.body.startsWith('■ '));
  const json = JSON.parse((await send('json')).body);
  assert.deepEqual([json.schema, json.urgent, json.items[0].key, json.items[0].kind], ['wylls-alert-v1', true, 'turns.advance', 'fail']);
  for (const f of FORMATS) { const s = await send(f); assert.equal(s.init.headers.authorization, 'Bearer TOKEN-SECRET'); assert.equal(s.init.redirect, 'manual'); assert.equal(s.url, SECRET.WYLLS_ALERT_URL); }
  assert.equal((await send('slack', { WYLLS_ALERT_TOKEN: '' })).init.headers.authorization, undefined);
});

test('not delivered: kept, tried again, and the outside heartbeat stops so that somebody else speaks', async () => {
  const F = [c('FAIL', 'turns.advance')];
  const env = { ...SECRET, WYLLS_HEARTBEAT_URL: 'https://beat.example.test/SECRET' };
  for (const bad of [{ status: 404 }, { status: 302 }, Object.assign(new TypeError(`cannot reach ${SECRET.WYLLS_ALERT_URL}`), { cause: { code: 'ENOTFOUND' } })]) {
    const lost = await runs([F, F], { env, reply: () => bad });
    assert.equal(lost.code, 1);
    assert.deepEqual(lost.pings, [], 'no "all is well" while something is untold');
    assert.ok(lost.state.lastError);
    const later = await runs([F, F, F], { env, reply: (i) => (i < 2 ? bad : { status: 200 }) });
    assert.deepEqual([later.sent.map((s) => s.i), later.pings, later.state.lastError, later.code], [[2], [2], null, 0]);
  }
  assert.deepEqual((await runs([[], F, F], { env })).pings, [0, 1, 2], 'a problem that was told does not stop the heartbeat');
  // the heartbeat works without a channel too; a heartbeat that fails loses nothing
  assert.deepEqual((await runs([[]], { env: { WYLLS_HEARTBEAT_URL: env.WYLLS_HEARTBEAT_URL } })).pings, [0]);
});

test('no channel, only the outside heartbeat: it stops while a FAIL has nobody to go to, and not for a warning or a hiccup', async () => {
  const env = { WYLLS_HEARTBEAT_URL: 'https://beat.example.test/SECRET' }, F = [c('FAIL', 'turns.advance')];
  assert.deepEqual((await runs([[], F, F, [], []], { env })).pings, [0, 3, 4], 'silent from the FAIL on, back when it is gone');
  assert.deepEqual((await runs([[c('FAIL', 'public.page')], [], []], { env })).pings, [0, 1, 2], 'one lost packet is no alarm');
  assert.deepEqual((await runs([1, 2, 3, 4].map(() => [c('WARN', 'funds.keeper')]), { env })).pings, [0, 1, 2, 3]);
  // told while there was a channel, still broken 6 hours later, the channel gone
  const told = await runs([F], {});
  assert.deepEqual((await runs([F, F], { env, state: told.state, from: NOON + 6 * 3600 })).pings, []);
});

test('no channel: nothing is sent, nothing counts as told; the day a channel is set, what is open is told', async () => {
  const F = [c('FAIL', 'turns.advance')];
  const none = await runs([F, F], { env: {} });
  assert.deepEqual([none.sent.length, none.state.channel, none.code], [0, 'none', 0]);
  assert.equal((await runs([F], { state: none.state })).sent.length, 1);
  assert.deepEqual(Object.keys((await runs([F, [], []], { env: {} })).state.open), [], 'and what is over does not wait for ever');
});

test('a dead watch: no report, half a report, an old one. What was open stays open', async () => {
  for (const bad of ['', '{"at":', 'null', '[]', report(NOON - STALE_S - 60)]) assert.match(texts(await runs([bad]))[0], /\[watch\.run\]/, JSON.stringify(bad.slice(0, 20)));
  assert.equal(readReport(report(NOON - STALE_S), NOON).blind, false);
  assert.equal(readReport(`noise\n${report(NOON, c('OK', 'x'))}\n`, NOON).checks.length, 1, 'the last line counts');
  const r = await runs([[c('FAIL', 'turns.advance')], '', '', '', [c('FAIL', 'turns.advance')]]);
  assert.equal(r.sent.length, 2, 'the turns, then the watch; the turns were never called "over"');
  assert.equal(r.state.open['turns.advance'].since, NOON);
});

test('settings: https only, a known format, both or neither; the address is never repeated', async () => {
  assert.deepEqual(channelOf({}), { format: 'none', heartbeat: null, lang: 'ja' });
  for (const [env, why] of [[{ WYLLS_ALERT_FORMAT: 'discord' }, /URL is not a URL/], [{ WYLLS_ALERT_URL: 'https://a.example/SECRET' }, /FORMAT must be one of/], [{ WYLLS_ALERT_FORMAT: 'mail', WYLLS_ALERT_URL: 'https://a.example/SECRET' }, /one of discord/],
    [{ WYLLS_ALERT_FORMAT: 'slack', WYLLS_ALERT_URL: 'http://a.example/SECRET' }, /https/], [{ WYLLS_HEARTBEAT_URL: 'ftp://a/SECRET' }, /https/], [{ WYLLS_ALERT_LANG: 'fr' }, /ja or en/]]) {
    assert.throws(() => channelOf(env), (e) => why.test(e.message) && !e.message.includes('SECRET'));
  }
  const r = await runs([[c('FAIL', 'turns.advance')], [c('FAIL', 'turns.advance')]], { reply: () => new TypeError(`bad ${SECRET.WYLLS_ALERT_URL} TOKEN-SECRET`) });
  assert.doesNotMatch(JSON.stringify(r.state), /SECRET/);
});

test('the settings file: plain KEY=VALUE, and only its owner may read it', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'alert-env-'));
  try {
    const f = path.join(dir, 'alert.env');
    fs.writeFileSync(f, '# a comment\nWYLLS_ALERT_FORMAT=slack\n  WYLLS_ALERT_URL=https://a.example/x?y=$HOME=1\nnot a line\n', { mode: 0o600 });
    assert.deepEqual(readEnvFile(f), { WYLLS_ALERT_FORMAT: 'slack', WYLLS_ALERT_URL: 'https://a.example/x?y=$HOME=1' });
    fs.chmodSync(f, 0o640);
    assert.throws(() => readEnvFile(f), /chmod 600/);
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test('a very long list stays under the channel\'s limit and says how much is missing', () => {
  const items = decide({ checks: Array.from({ length: 60 }, (_, i) => c('FAIL', `turns.${i}`, 'x'.repeat(80), 'あ'.repeat(80))) }, null, NOON).items;
  const m = compose({ items, label: 'World 4', now: NOON });
  assert.ok(m.text.length <= 1850 && `**${m.title}**\n${m.text}`.length < 2000, String(m.text.length));
  assert.match(m.text, /…ほか\d+件$/);
});
