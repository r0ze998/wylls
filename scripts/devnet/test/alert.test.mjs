// alert.mjs: when a person is told, what the channel receives, what happens when it cannot be delivered, and that the channel's
// address and token are never written anywhere. Made-up data; the channel is a function (no socket, no port, no key).
import './fixtures/no-network.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { FORMATS, STALE_S, channelOf, compose, decide, fileHoles, holes, readEnvFile, readReport, run, tryOut } from '../alert.mjs';
import { heartbeatCheck, jst } from '../world-watch-checks.mjs';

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

// ---- a world that stood still and is brought up to date (WORLD4-DEPLOY-RUNBOOK §10): what a person hears of it
const T = { advance: 'turns.advance', behind: 'turns.behind', posted: 'turns.posted', cause: 'turns.cause' };
/** It stands still. It has just begun again (whether it is fast enough cannot be said yet). It catches up. It goes on, but too slowly. All is well. */
const STANDS = Object.values(T).map((k) => c('FAIL', k)), BEGINS = [c('OK', T.advance), { ...c('FAIL', T.behind), tooSoon: true }, c('OK', T.posted), c('FAIL', T.cause)];
const CATCHES = [c('OK', T.advance), c('WARN', 'turns.catchup'), c('OK', T.posted)], SLOW = [c('OK', T.advance), c('FAIL', T.behind), c('OK', T.posted), c('FAIL', T.cause)], WELL = Object.values(T).map((k) => c('OK', k));
const x = (n, look) => Array(n).fill(look);
/** → "look: heading [keys]" of every message; two headings in one message: joined by " / ". */
const heard = (r) => r.sent.map((s) => { const out = []; for (const l of JSON.parse(s.body).content.split('\n').slice(1)) { const key = /\[([a-z.-]+)\]$/.exec(l)?.[1]; if (l.startsWith('■ ')) out.push(l.slice(2)); else if (key) out.push(key.replace('turns.', '')); } return `${s.i}: ${out.join(' ')}`; });
const FAIL = '対応が必要です', STILL = 'まだ直っていません', OVER = '直りました', NOTE = 'お知らせ（何もしなくてかまいません）';

test('a repair: one note while it catches up, again every six hours by day, and "over" once, when no turn is late any more', async () => {
  // 10:00 in the morning until late in the evening. That turns go up again is no "over": the world is still late
  const day = await runs([...x(3, STANDS), ...x(10, BEGINS), ...x(170, CATCHES), ...x(3, WELL)], { from: NOON - 7200 });
  assert.deepEqual(heard(day), ['0: 対応が必要です advance behind posted cause', `15: ${NOTE} catchup`, `87: ${NOTE} catchup`, '184: 直りました advance behind posted cause']);
  assert.deepEqual(day.sent.map((s) => JSON.parse(s.body).content.split('\n')[0]), ['**WYLLS World 4: FAIL**', '**WYLLS World 4: INFO**', '**WYLLS World 4: INFO**', '**WYLLS World 4: OK**']);
  assert.match(day.sent.at(-1).body, /・解決: turns\.advance の説明 \[turns\.advance\]\\n・追いつきました。前は: turns\.behind の説明 \[turns\.behind\]/);
  // begun late in the evening: the first note takes the place of the alarm that a person has heard, so it comes at any hour; the next one in the morning
  const night = await runs([...x(3, STANDS), ...x(10, BEGINS), ...x(170, CATCHES), ...x(3, WELL)], { from: NIGHT - 5 * 3600 });
  assert.deepEqual(heard(night), ['0: 対応が必要です advance behind posted cause', `15: ${NOTE} catchup`, `120: ${NOTE} catchup`, '184: 直りました advance behind posted cause']);
  // nobody has heard an alarm (a watch that is new here, behind a dead channel): the note is no reason to wake anybody
  assert.deepEqual((await runs(x(70, CATCHES), { from: NIGHT })).sent.map((s) => s.i), [60]);
});

test('a repair: the reminder does not fall into its first hour; the word comes when it is known whether it is fast enough', async () => {
  // 72 looks after the alarm the reminder is due. The turns go up since look 65
  const until = [...x(65, STANDS), ...x(9, BEGINS)];
  assert.deepEqual(heard(await runs([...until, ...x(9, CATCHES)])).slice(1), [`76: ${NOTE} catchup`]);
  assert.deepEqual(heard(await runs([...until, ...x(80, SLOW)])).slice(1), [`74: ${STILL} behind cause`, `146: ${STILL} behind cause`], 'too slow: said as soon as it is known, then every six hours');
  // the same long before the reminder: whoever started it hears within the hour that this is not enough
  assert.deepEqual(heard(await runs([...x(3, STANDS), ...x(9, BEGINS), ...x(5, SLOW)])).slice(1), [`12: ${STILL} behind cause`]);
  // the lines of one trouble are told again together, however far apart they came
  const P = [c('FAIL', T.posted), c('OK', T.advance)], PA = [c('FAIL', T.posted), c('FAIL', T.advance)], D = c('FAIL', 'disk.free');
  assert.deepEqual(heard(await runs([...x(5, P), ...x(6, PA), ...x(68, [...PA, D])])), ['0: 対応が必要です posted', '5: 対応が必要です advance', '11: 対応が必要です disk.free', `72: ${STILL} posted advance`]);
  assert.deepEqual(heard(await runs([...x(4, [D]), ...x(74, [...PA, D])])).slice(2), [`72: ${STILL} disk.free`, `76: ${STILL} posted advance`]);
  // what nobody has heard yet does not wait for it
  assert.deepEqual(heard(await runs(x(9, BEGINS))), ['0: 対応が必要です behind cause']);
  // a watch that is new here looks at a slow world: one alarm, and one word when the pace is known
  assert.deepEqual(heard(await runs([SLOW, ...x(9, BEGINS), ...x(5, SLOW)])), ['0: 対応が必要です behind cause', `10: ${STILL} behind cause`]);
});

test('"nobody can say yet" puts the reminder off for an hour at most: with looks half an hour apart it could last for ever', async () => {
  const told = heard(await runs([...x(3, STANDS), ...x(170, BEGINS)])); assert.deepEqual(told, ['0: 対応が必要です advance behind posted cause', `84: ${STILL} behind cause`, `168: ${STILL} behind cause`]);
});

test('the herald is late, not the keeper: the alarm says so in the same message, at night too, and sends nobody to the keeper', async () => {
  const H = [c('OK', T.advance), c('FAIL', T.behind), c('OK', T.posted), { ...c('WARN', T.cause), herald: true }], LOG = /画面用サーバー（ヘラルド）の記録を見てください/, PURSE = /キーパー）の財布の残り/;
  for (const from of [NOON, NIGHT]) {
    const r = await runs(x(74, H), { from }); assert.deepEqual(heard(r), ['0: 対応が必要です behind 早めに確認してください cause', `72: ${STILL} behind 早めに確認してください cause`]);
    assert.match(r.sent[0].body, LOG); assert.match(r.sent[0].body, /ヘラルドにも同じRPC/, 'the usual reason: only the keeper has a fast one'); assert.doesNotMatch(r.sent[0].body, PURSE);
  }
  // known only after the alarm (the chain gave no answer at first): as every warning, from the third look, by day
  assert.deepEqual(heard(await runs([H.slice(0, 3), ...x(6, H)])), ['0: 対応が必要です behind', '3: 早めに確認してください cause']);
  assert.match((await runs([STANDS])).sent[0].body, PURSE);
  // the same line as a warning about the keeper (a few turns late on the chain too), or about nobody: it is no news beside the alarm, and the hint stays
  const K = await runs(x(74, [...H.slice(0, 3), c('WARN', T.cause)])); assert.deepEqual(heard(K), ['0: 対応が必要です behind', `72: ${STILL} behind`]);
  assert.match(K.sent[0].body, PURSE); assert.doesNotMatch(K.sent[0].body, LOG);
});

test('a resident that gave up: the alarm says where to look, and that it stays off until its supervisor is started again', async () => {
  const [m] = (await runs([[c('FAIL', 'residents.act')]])).sent; assert.match(m.body, /→ AI住民の見張り役の記録と、.*decisions\.jsonl.*原因を直したら、見張り役を起動し直してください/);
});

test('the same behind a closed door is one quiet message a day: what was told as an alarm is dropped, and the end of a repair is called the end', async () => {
  const LOUD = c('FAIL', 'residents.act'), QUIET = { ...c('WARN', 'residents.act'), meant: true };
  const go = (first, then) => runs([...x(2, [...STANDS, first]), ...x(10, [...BEGINS, then]), ...x(170, [...CATCHES, then]), ...x(3, [...WELL, then])], { from: NOON - 7200 });
  assert.deepEqual(heard(await go(LOUD, QUIET)), ['0: 対応が必要です advance behind posted cause residents.act', '4: 早めに確認してください residents.act', `14: ${NOTE} catchup`, `86: ${NOTE} catchup`, '183: 直りました advance behind posted cause']);
  // while players can come in it goes on as an alarm, and "over" does not stand above what is not over
  assert.deepEqual(heard(await go(LOUD, LOUD)).slice(1).map((t) => t.replace(/（.*?）/g, '')), ['14: お知らせ catchup', `72: ${STILL} residents.act`, '86: お知らせ catchup', `144: ${STILL} residents.act`, '183: 一部だけ解決しました advance behind posted cause']);
  // the door opens again and it still lies there: an alarm, at once
  assert.deepEqual(heard(await runs([...x(5, [QUIET]), [LOUD]], { from: NIGHT })), ['5: 対応が必要です residents.act']);
});

test('a repair that goes on for many hours: a look that cannot say yet (the Mac was asleep, the keeper was started again) wakes nobody; an hour later it is known', async () => {
  const go = [...x(3, STANDS), ...x(10, BEGINS), ...x(100, CATCHES)], first = ['0: 対応が必要です advance behind posted cause', `15: ${NOTE} catchup`]; // 9 hours after the alarm, in the night
  const from = NIGHT - 5 * 3600, told = async (...more) => heard(await runs([...go, ...more.flat()], { from })).slice(2);
  assert.deepEqual(heard(await runs(go, { from })), first);
  assert.deepEqual(await told(x(58, CATCHES)), [`120: ${NOTE} catchup`]);
  assert.deepEqual(await told(x(9, BEGINS), x(20, CATCHES), x(9, BEGINS), x(20, CATCHES)), [`124: ${NOTE} catchup`], 'the note of the morning alone, as if nothing had been');
  assert.deepEqual(await told(x(9, BEGINS), x(3, SLOW)), ['122: 対応が必要です behind cause'], 'it is not enough: said as soon as it is known');
  assert.deepEqual(await told(x(20, BEGINS)), ['125: 対応が必要です behind cause'], 'nobody can say for an hour: said then');
});

test('a repair that fails is an alarm like a new one, at any hour: it stops, it slows down, it stops before anybody was told that it goes well', async () => {
  const go = [...x(3, STANDS), ...x(10, BEGINS), ...x(30, CATCHES)], STOPS = [c('FAIL', T.advance), c('FAIL', T.behind), c('OK', T.posted), c('FAIL', T.cause)];
  for (const from of [NOON, NIGHT]) {
    assert.deepEqual(heard(await runs([...go, ...x(75, STOPS)], { from })).slice(2), ['43: 対応が必要です advance behind cause', `115: ${STILL} advance behind cause`]);
    assert.deepEqual(heard(await runs([...go, ...x(75, SLOW)], { from })).slice(2), ['43: 対応が必要です behind cause', `115: ${STILL} behind cause`]);
  }
  assert.deepEqual(heard(await runs([...x(3, STANDS), ...x(6, BEGINS), STOPS, STOPS])).slice(1), [`9: 対応が必要です advance ${STILL} behind cause`]);
  // a keeper that settles one turn now and then (a turn is no news for 25 minutes: five looks) has not begun again: only the reminder comes
  assert.deepEqual(heard(await runs([...x(3, STANDS), ...x(12, [...x(5, BEGINS), ...x(3, STOPS)]).flat()])), ['0: 対応が必要です advance behind posted cause', `72: ${STILL} advance behind cause`]);
  // somebody starts it once more: the word that it goes well comes as soon as the first time, and in the end it is over once
  assert.deepEqual(heard(await runs([...go, ...x(3, STOPS), ...x(10, BEGINS), ...x(15, CATCHES), ...x(3, WELL)])).slice(2), ['43: 対応が必要です advance behind cause', `58: ${NOTE} catchup`, '72: 直りました advance behind posted cause']);
  // the RPC gives no answer at the end, so nobody looked for the cause: no turn is late, so there is none
  // the herald's own line counts a little longer (from four turns late on, mine from six): the end waits for it, or there would be two
  const H = (level) => c(level, 'turns.herald'), end = [...x(2, [...WELL.slice(0, 3), H('WARN')]), ...x(3, [...WELL.slice(0, 3), H('OK')])];
  assert.deepEqual(heard(await runs([...x(3, [...STANDS, H('FAIL')]), ...x(3, [...BEGINS, H('OK')]), ...end])).slice(1), ['9: 直りました advance behind posted cause herald']);
  // the season is over: no turn is due any more, and nothing has caught up
  const ended = await runs([...x(3, STANDS), ...x(3, [c('OK', T.advance)])]); assert.deepEqual(heard(ended).slice(1), ['4: 直りました advance behind posted cause']); assert.doesNotMatch(ended.sent[1].body, /追いつきました/);
  const MUTE = [...WELL.slice(0, 3), c('WARN', 'rpc.answer')]; assert.deepEqual(heard(await runs([...x(3, STANDS), ...x(5, MUTE)], { from: NIGHT })).slice(1), ['4: 直りました advance behind posted cause']);
});

test('a repair: a warning about another line of the same trouble is no news; one that is left when the alarm is gone is', async () => {
  const LATE = c('WARN', T.posted), some = [c('OK', T.advance), c('WARN', 'turns.catchup'), LATE], left = [c('OK', T.advance), c('WARN', T.behind), LATE];
  assert.deepEqual(heard(await runs([...x(3, STANDS), ...x(10, BEGINS), ...x(12, some)])).slice(1), [`15: ${NOTE} catchup`]);
  assert.deepEqual(heard(await runs(x(6, [c('FAIL', T.advance), LATE]))), [`0: ${FAIL} advance`]);
  // of other things a warning is told as always
  assert.deepEqual(heard(await runs([...x(3, STANDS), ...x(10, BEGINS), ...x(12, [...some, c('WARN', 'disk.free')])])).slice(1), [`15: 早めに確認してください disk.free ${NOTE} catchup`]);
  // a few turns late for days, after a day with an alarm: not over, not a FAIL either, and not forgotten
  assert.deepEqual(heard(await runs([...x(3, STANDS), ...x(8, left)])).slice(1), ['5: 早めに確認してください behind posted']);
});

test('a repair that wavers around "fast enough": the note must last an hour before it is told again, and the alarm follows its six hours', async () => {
  const r = heard(await runs([...x(3, STANDS), ...x(25, [CATCHES, CATCHES, CATCHES, SLOW]).flat()]));
  assert.deepEqual(r, ['0: 対応が必要です advance behind posted cause', `5: ${NOTE} catchup`, '6: 対応が必要です behind cause', `78: ${STILL} behind cause`]);
});

test('"over" stands above a message only when nothing else is open; what is open beside a repair is not called "nothing to do"', async () => {
  const DRY = c('FAIL', 'funds.pools'), FULL = c('OK', 'funds.pools'), go = [...x(3, [...STANDS, FULL]), ...x(10, [...BEGINS, FULL]), ...x(5, [...CATCHES, FULL])];
  const r = await runs([...go, ...x(4, [...CATCHES, DRY]), ...x(4, [...CATCHES, FULL]), ...x(3, [...WELL, FULL])]);
  assert.deepEqual(heard(r).slice(2), ['18: 対応が必要です funds.pools', '23: 一部だけ解決しました（まだ続いているものがあります） funds.pools', '27: 直りました advance behind posted cause']);
  assert.match(r.sent[3].body, /^\{"content":"\*\*WYLLS World 4: partly OK\*\*/); assert.ok(!r.sent[3].body.includes(OVER));
  // the money ran short before the note
  assert.deepEqual(heard(await runs([...x(3, [...STANDS, DRY]), ...x(10, [...BEGINS, DRY]), ...x(5, [...CATCHES, DRY])])).slice(1), ['15: お知らせ（ほかに、対応が必要なものがあります） catchup']);
  // two troubles that have nothing to do with each other; and one that comes while the other goes
  const A = [c('FAIL', 'disk.free'), c('OK', 'clock')], B = [c('OK', 'disk.free'), c('FAIL', 'clock')], AB = [c('FAIL', 'disk.free'), c('FAIL', 'clock')], NONE = [c('OK', 'disk.free'), c('OK', 'clock')];
  assert.deepEqual(heard(await runs([AB, B, B, NONE, NONE])).map((t) => t.replace(/（.*）/, '')), [`0: ${FAIL} disk.free clock`, '2: 一部だけ解決しました disk.free', `4: ${OVER} clock`]);
  assert.deepEqual(heard(await runs([A, NONE, B])).map((t) => t.replace(/（.*）/, '')), [`0: ${FAIL} disk.free`, `2: ${FAIL} clock 一部だけ解決しました disk.free`]);
  // what nobody has heard of, and may be a hiccup, does not count
  assert.deepEqual(heard(await runs([A, NONE, [...NONE, c('FAIL', 'public.page')], NONE])), [`0: ${FAIL} disk.free`, `2: ${OVER} disk.free`]);
  // that nobody can look at the turns is a trouble of its own; what it hid for an hour is not a new one
  assert.deepEqual(heard(await runs([...x(3, STANDS), ...x(12, [c('FAIL', 'herald.answer')]), ...x(9, [...STANDS, c('OK', 'herald.answer')])])).slice(1).map((t) => t.replace(/（.*）/, '')), [`4: ${FAIL} herald.answer`, '16: 一部だけ解決しました herald.answer']);
  assert.deepEqual(heard(await runs([SLOW, ...x(2, [c('FAIL', 'turns.read')]), ...x(2, SLOW)])).slice(1).map((t) => t.replace(/（.*）/, '')), [`2: ${FAIL} read`, '4: 一部だけ解決しました read']);
  const en = (items) => { const m = compose({ items, label: 'World 4', now: NOON, lang: 'en' }); return [m.title, m.urgent, m.text]; }, it = (kind, key, o = {}) => ({ kind, key, detail: 'd', ja: 'j', since: NOON, ...o });
  assert.deepEqual(en([it('note', 'turns.catchup')]), ['WYLLS World 4: INFO', false, '■ for your information (nothing to do)\n・d [turns.catchup]']);
  assert.deepEqual(en([it('over', 'disk.free', { more: true })]), ['WYLLS World 4: partly OK', false, '■ partly over (something else still goes on)\n・was: d [disk.free]']);
  assert.deepEqual(en([it('note', 'turns.catchup', { more: true })])[2].split('\n')[0], '■ for your information (something else needs a person)');
});

test('closed on purpose: what was told about the door is dropped without a word, and told anew when it is broken after the opening', async () => {
  const shut = [{ ...c('OK', 'public.page'), meant: true }, { ...c('OK', 'process.tunnel'), meant: true }], bad = [c('FAIL', 'public.page'), c('FAIL', 'process.tunnel'), c('FAIL', 'turns.advance')], T = c('FAIL', 'turns.advance');
  const r = await runs([bad, bad, ...Array(80).fill([...shut, T]), [c('FAIL', 'public.cert'), c('OK', 'public.page'), T], [c('FAIL', 'public.cert'), c('OK', 'public.page'), T]]);
  assert.deepEqual(texts(r).map((t) => [t.split(':')[0], ...[...t.matchAll(/\[([a-z.]+)\]/g)].map((m) => m[1])]), [['0', 'turns.advance'], ['1', 'public.page', 'process.tunnel'], ['72', 'turns.advance'], ['83', 'public.cert']]);
  assert.deepEqual(Object.keys(r.state.open).sort(), ['public.cert', 'turns.advance']);
});

test('what a second failure hides is unknown, not fixed: "over" needs a look that could see it', () => {
  const okOf = (...keys) => keys.map((k) => c('OK', k));
  const cases = [
    ['turns.advance', [c('FAIL', 'herald.answer')], okOf('turns.advance')],
    ['turns.advance', [c('FAIL', 'turns.read')], okOf('turns.advance')],
    ['turns.posted', [c('WARN', 'turns.read'), ...okOf('turns.advance')], okOf('turns.advance', 'turns.posted')],
    ['gateway.answer', [c('FAIL', 'world.identity')], okOf('world.identity', 'gateway.answer')],
    ['funds.pools', [c('WARN', 'herald.ingest')], okOf('herald.ingest', 'funds.pools')],
    ['funds.pools', [c('FAIL', 'keeper.report')], okOf('keeper.report', 'funds.pools')], // (its wallets ran dry, then it died: a silent keeper says nothing about its money)
    ['gateway.chain', [c('FAIL', 'gateway.answer')], okOf('gateway.answer', 'gateway.chain')],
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

test('a stop that began and ended while nobody could be told is told afterwards; a hiccup is not', async () => {
  const F = [c('FAIL', 'turns.behind')], ok = [c('OK', 'turns.behind')], dead = (from, to) => (i) => (i >= from && i < to ? new TypeError('x') : { status: 204 });
  const long = [...Array(3).fill(ok), ...Array(16).fill(F), ...Array(30).fill(ok)]; // 80 minutes of trouble inside an outage of 3.5 hours
  const told = texts(await runs(long, { reply: dead(0, 42) })); assert.equal(told.length, 1); assert.match(told[0], /^42: ■ 直りました ・追いつきました。前は: turns\.behind の説明（80分続きました。その間は知らせを送れませんでした） \[turns\.behind\]$/);
  const en = await runs(long, { reply: dead(0, 42), env: { ...SECRET, WYLLS_ALERT_LANG: 'en' } }); assert.match(texts(en)[0], /it has caught up\. Before: turns\.behind detail \(it lasted 80 min, and no message could be sent then\)/);
  assert.equal((await runs([...Array(60).fill(ok)], { reply: dead(0, 42) })).sent.length, 0);
  assert.equal((await runs([[c('FAIL', 'public.page')], ...Array(9).fill([c('OK', 'public.page')])], { reply: dead(0, 4) })).sent.length, 0, 'nothing was held back: one look is a hiccup');
  assert.deepEqual(texts(await runs([F, F, ok, ok, ok])).map((t) => /送れませんでした/.test(t)), [false, false], 'told in time: nothing to add');
});

test('a FAIL comes with what to look at first, once per thing to look at', () => {
  const hints = (...keys) => compose({ items: decide({ checks: keys.map((k) => c('FAIL', k)) }, { open: Object.fromEntries(keys.map((k) => [k, { since: NOON, runs: 5, told: null, gone: 0 }])) }, NOON).items, label: 'World 4', now: NOON, lang: 'en' }).text.split('\n').filter((l) => l.startsWith('-> '));
  assert.deepEqual(hints('turns.advance', 'turns.behind'), ['-> first the keeper\'s wallets, then its log']);
  assert.deepEqual(hints('turns.read', 'herald.answer'), ['-> look at the herald\'s log']);
  assert.match(hints('clock', 'turns.behind')[0], /^-> set this machine\'s clock/);
  // money: the keeper's own count can be wrong, and before a repair the old keeper would spend what comes in. So nobody is told to send SOL without a look
  for (const [lang, re, never] of [['en', /^-> before you send SOL, look .*--check-funding.*send nothing and ask/, /^-> send/], ['ja', /^→ SOL を足す前に、残高を確かめてください.*--check-funding.*足さずに.*聞いてください/, /somebody|鍵を/]]) { const [l] = compose({ items: [{ kind: 'fail', key: 'funds.pools', detail: 'd', ja: 'j', since: NOON }], label: 'World 4', now: NOON, lang }).text.split('\n').filter((t) => /^(->|→) /.test(t)); assert.match(l, re); assert.doesNotMatch(l, never); }
  assert.deepEqual(hints('funds.keeper', 'keeper.report', 'something.new').length, 2);
  // the wallet that pays the players' fees is none of the keeper's: its program does not count it, and "it is enough" would be the wrong answer. And a list that cannot be read is no matter of money
  const advice = (key, lang) => compose({ items: [{ kind: 'fail', key, detail: 'd', ja: 'j', since: NOON }], label: 'World 4', now: NOON, lang }).text.split('\n').filter((t) => /^(->|→) /.test(t)).join();
  for (const [lang, re] of [['en', /players' fees.*not one of the keeper's.*add SOL/], ['ja', /遊ぶ人の手数料.*キーパーの財布とは別.*SOL を足して/]]) { assert.match(advice('funds.relay', lang), re); assert.doesNotMatch(advice('funds.relay', lang), /--check-funding|send nothing|足さずに/); assert.match(advice('funds.list', lang), /--wallets/); assert.doesNotMatch(advice('funds.list', lang), /SOL/); }
  assert.equal(hints('funds.pools', 'funds.relay').length, 2, 'both are dry: a word for each');
});

test('a check may have its own text for the person (`en`); an amount of SOL never leaves, whichever check forgets it', async () => {
  const F = [{ ...c('FAIL', 'funds.keeper', 'the wallet: 12.345 SOL', '財布は十分ではありません'), en: 'the wallet: about 2 days left' }];
  const go = async (list, lang) => (await runs(list, { env: { ...SECRET, WYLLS_ALERT_FORMAT: 'json', WYLLS_ALERT_LANG: lang } })).sent.map((s) => JSON.parse(s.body));
  for (const [lang, text] of [['en', /^・the wallet: about 2 days left \[/m], ['ja', /^・財布は十分ではありません \[/m]]) { const [m] = await go([F], lang); assert.match(m.text, text); assert.equal(m.items[0].detail, 'the wallet: about 2 days left'); }
  const old = [c('FAIL', 'funds.new', 'left: 12.345 SOL, 3 days', '残り1,234.5 SOL、3日分')];
  for (const lang of ['ja', 'en']) { const all = await go([old, [], []], lang); assert.equal(all.length, 2, 'the news and its end'); assert.doesNotMatch(JSON.stringify(all), /\d\s*SOL/); assert.match(JSON.stringify(all), /3 days|3日分/); }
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

test('settings with a hole say who would hear nothing: no channel, no outside heartbeat; "none" is a choice, empty is not', () => {
  const beat = { WYLLS_HEARTBEAT_URL: 'https://beat.example.test/SECRET' }, none = { WYLLS_HEARTBEAT_URL: ' None ' };
  assert.deepEqual(channelOf(none), channelOf({}), 'none is no address');
  const of = (env) => holes(env).map((h) => h.key);
  assert.deepEqual([{}, SECRET, beat, none, { ...SECRET, ...beat }, { ...SECRET, ...none }].map(of), [['alert', 'alert.heartbeat'], ['alert.heartbeat'], ['alert'], ['alert'], [], []]);
  assert.match(holes({})[0].text, /WYLLS_ALERT_URL/); assert.match(holes({})[1].text, /this machine itself.*WYLLS_HEARTBEAT_URL/);
  assert.throws(() => holes({ ...SECRET, WYLLS_ALERT_URL: 'http://a.example/SECRET' }), (e) => /https/.test(e.message) && !e.message.includes('SECRET'));
});

test('the settings file of a Mac: not there, readable by others, wrong or with a hole: each is said, and nothing in it is repeated', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'alert-holes-')), f = path.join(dir, 'alert.env');
  const look = (lines, mode = 0o600) => { fs.rmSync(f, { force: true }); if (lines) fs.writeFileSync(f, lines.join('\n'), { mode }); const r = fileHoles(f); assert.ok(!r.join().includes('SECRET')); return r; };
  const all = ['WYLLS_ALERT_FORMAT=slack', 'WYLLS_ALERT_URL=https://a.example/SECRET', 'WYLLS_HEARTBEAT_URL=https://b.example/SECRET'];
  try {
    assert.deepEqual(look(all), []);
    assert.match(look(null)[0], /alert\.env is not there/); assert.equal(look(null).length, 1);
    assert.match(look(all, 0o644)[0], /chmod 600/);
    assert.match(look(all.slice(0, 2))[0], /WYLLS_HEARTBEAT_URL/);
    assert.match(look([all[0], 'WYLLS_ALERT_URL=SECRET', all[2]])[0], /WYLLS_ALERT_URL is not a URL/);
    assert.equal(look(['# nothing yet']).length, 2);
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test('the trial by hand: one message, one ping, and what is still open is said; an address never is', async () => {
  const U = 'https://beat.example.test/SECRET';
  const go = async (env, post = 204, get = 200) => { const seen = []; const r = await tryOut(env, { fetch: async (_u, init) => { const how = init.method === 'POST' ? 'POST' : 'GET'; seen.push(how); return { status: how === 'POST' ? post : get }; } }); assert.ok(!JSON.stringify(r).includes('SECRET')); return `${r.code} ${seen.join(' ')}\n${r.lines.join('\n')}`; };
  const both = { ...SECRET, WYLLS_HEARTBEAT_URL: U };
  assert.match(await go(both), /^0 POST GET\n.*took the test message.*\n.*took a ping[^\n]*$/);
  assert.match(await go(both, 404), /^1 POST GET\n.*NOT taken \(HTTP 404\)/);
  assert.match(await go(both, 204, 404), /^1 POST GET\n.*\n.*did NOT take the ping \(HTTP 404\)/);
  assert.match(await go(SECRET), /^0 POST\n.*\nWARN .*WYLLS_HEARTBEAT_URL/);
  assert.match(await go({ ...SECRET, WYLLS_HEARTBEAT_URL: 'none' }), /^0 POST\n[^\n]*$/);
  assert.match(await go({}), /^2 \nWARN .*WYLLS_ALERT_URL.*\nWARN .*WYLLS_HEARTBEAT_URL/);
});

test('this machine itself: the memory says whether an outside heartbeat is set and how it went; the watch warns when nobody outside is told', async () => {
  const beat = (reply) => async (_u, init) => { if (init.method === 'POST') return { status: 200 }; if (reply instanceof Error) throw reply; return { status: reply }; };
  const look = async (url, reply = 200, checks = []) => { const env = { ...SECRET, ...(url === null ? {} : { WYLLS_HEARTBEAT_URL: url }) }; const { state } = await run({ reportText: report(NOON, ...checks), state: null, env }, { now: NOON, fetch: beat(reply) }); return { state, check: heartbeatCheck(state, NOON - 300) }; };
  const U = 'https://beat.example.test/SECRET';
  const seen = [];
  for (const [url, reply] of [[null], [''], ['none'], [U], [U, 404], [U, new TypeError(`cannot reach ${U}`)]]) { const r = await look(url, reply); seen.push(`${r.state.outside} ${r.check.level}`); assert.equal(r.check.key, 'alert.heartbeat'); assert.ok(!JSON.stringify(r).includes('SECRET')); }
  assert.deepEqual(seen, ['empty WARN', 'empty WARN', 'none OK', 'set OK', 'set WARN', 'set WARN']);
  assert.match((await look(U, 404)).check.detail, /HTTP 404/);
  // the pings that stop on purpose (a FAIL that could not be told) are no fault of the outside service
  const lost = await run({ reportText: report(NOON, c('FAIL', 'turns.advance')), state: null, env: { ...SECRET, WYLLS_HEARTBEAT_URL: U } }, { now: NOON, fetch: async () => ({ status: 500 }) });
  assert.deepEqual([lost.state.heartbeat, heartbeatCheck(lost.state, NOON - 300).level], [null, 'OK']);
  // nothing to say: alert.mjs never ran, did not get to its end (alert.channel says that), or is an older one
  for (const a of [null, {}, { channel: 'slack', at: NOON }, { channel: 'slack', at: NOON - 301, outside: 'empty' }]) assert.equal(heartbeatCheck(a, NOON - 300), null);
  // and it can be told, unlike a broken channel: once a day, by day
  assert.deepEqual((await runs(Array(5).fill([c('WARN', 'alert.heartbeat')]))).sent.map((s) => s.i), [2]);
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
