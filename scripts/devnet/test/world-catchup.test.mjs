// world-catchup.mjs: a world that is being repaired, and the one sentence that a person needs. Made-up reports only: no socket, no key.
import './fixtures/no-network.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { main } from '../world-catchup.mjs';

const NOW = Date.parse('2027-01-05T05:05:00Z') / 1000; // 14:05 in Japan
/** What one late turn costs in the keeper's own test (23.556791 SOL for 760): fees, archive, and the rent that comes back after 48 hours. */
const EACH = 23.556791 / 760;
/** `/h/status` of a world in which `missing` turns are over and not settled, with the money as the keeper counts it. */
function report({ missing = 612, pace = 58, usable = 30, turn = 870, state = missing > 2 ? 'behind' : 'ok', late = state === 'ok' ? 0 : 67, slowest = missing + 15, level = 'ok', days, keeper = {}, settling = {} } = {}) {
  const gap = missing * EACH, through = turn - 2 - missing;
  return { v: 1, live: true, settling: { state, turn, settledThrough: through, lagTurns: missing + 1, provinces: 67, lateProvinces: late, worst: { province: '(2,-1)', settledThrough: turn - 2 - slowest }, turnsPerHour: pace, lastSettledAt: NOW - 40, asOf: NOW - 5, ...settling },
    keeper: { report: 'fresh', ageSecs: 4, funding: { level, unpaidWrites: 0, unpaidSince: null, daysLeft: days ?? (usable < gap ? 0 : Math.round((usable - gap) / EACH / 14.4) / 10), solPerDay: 1.2, basis: 'measured', turnsBehind: missing, solTurnsBehind: gap, solUsable: usable, solShort: 0, sol: {}, wallets: {} },
      settling: { state, turn, settledThrough: through, lagTurns: missing + 1, lateProvinces: late, turnsPerHour: pace }, stuck: { by: null, secs: null }, lost: { ordinary: 0, wide: 0, lastAt: null }, ...keeper } };
}
/** One run → {code, out, said: its last line, asked: every request}. `status`: what the herald answers, or an Error, or a number (an HTTP error). */
async function look(status, more = [], files = {}) {
  const out = [], asked = [];
  const fetch = async (url, o = {}) => { asked.push(`${o.method ?? 'GET'} ${url}`); assert.equal(o.redirect, 'error'); assert.ok(o.signal, 'it does not wait for ever'); if (status instanceof Error) throw status; const ok = typeof status !== 'number'; return { ok, status: ok ? 200 : status, json: async () => (ok ? structuredClone(status) : {}) }; };
  const read = (f) => { if (!(f in files)) throw Object.assign(new Error('no such file'), { code: 'ENOENT' }); return files[f]; };
  const code = await main(['--world', '4', ...more], { fetch, read, now: () => NOW, print: (l) => out.push(l) });
  return { code, out: out.join('\n'), said: out.at(-1), asked };
}
const both = async (status, ja, en, code, more = [], files = {}) => {
  const j = await look(status, more, files), e = await look(status, [...more, '--en'], files);
  assert.match(j.said, ja, j.out); assert.match(e.said, en, e.out); assert.deepEqual([j.code, e.code], [code, code], j.out);
  assert.doesNotMatch(e.out, /[ぁ-んァ-ヶ一-龥]/, 'English is English'); assert.doesNotMatch(j.out + e.out, /NaN|undefined|null|Infinity/);
  return { ...j, en: e.out };
};

test('it goes well: what is missing, the pace, the money left against the money needed, and when it is over; one GET on this machine', async () => {
  const r = await both(report(), /^→ 順調です。.*約12時間.*1月6日 2時ごろ/, /^→ It goes well\. .*about 12 hours.*6 Jan, about 2:00/, 0);
  assert.deepEqual(r.asked, ['GET http://127.0.0.1:41240/h/status']);
  assert.match(r.out, /残り612ターン/); assert.match(r.out, /627ターン/, 'the land that is furthest behind'); assert.match(r.out, /1時間で58ターン/);
  // 612 turns, and the 71 that fall due in the 11.8 hours until then
  assert.match(r.out, /残り30\.0 SOL.*約21\.2 SOL/); assert.match(r.en, /30\.0 SOL left.*21\.2 SOL/);
  // (fees do not come back: less than half of what a repair takes does)
  const done = await both(report({ missing: 0, slowest: 0, days: 5.2 }), /預けた分のSOLは/, /as a deposit comes back/, 0);
  assert.match(r.out, /そのうち預けた分は48時間後に戻ります/); assert.match(r.en, /what of it is a deposit comes back/); for (const t of [r.out, r.en, done.out, done.en]) assert.doesNotMatch(t, /多く|most of/);
});

test('it is too slow: no faster than the clock, or more than two days to go', async () => {
  const rich = (pace) => report({ pace, usable: 500 });
  for (const pace of [9, 6, 5.5, 0]) await both(rich(pace), /^→ 遅すぎます。/, /^→ It is too slow\. /, 2);
  assert.match((await look(rich(6))).said, /追いつきません/); assert.match((await look(rich(9))).said, /約8\.5日/);
  // (612 turns: 19.0 an hour is 47 hours, 18.7 is 48.2)
  assert.equal((await look(rich(19))).code, 0); assert.equal((await look(rich(18.7))).code, 2);
  // with money for the turns that are missing, but not for all that would fall due in 8 days: more SOL would not help
  await both(report({ pace: 9, usable: 30 }), /^→ 遅すぎます。/, /^→ It is too slow\. /, 2);
});

test('the money ends before the turns do: for the turns that are missing, or for those that fall due on the way; and how much more it takes', async () => {
  const r = await both(report({ usable: 12, level: 'critical' }), /^→ 追いつく前にお金がなくなります。.*約387ターン分.*9\.2 SOL/, /^→ The money ends before the turns do\. .*about 387 turns.*9\.2 SOL/, 2);
  assert.match(r.out, /残り12\.0 SOL.*約21\.2 SOL/);
  // enough for the 612 (18.97 SOL), not for the 71 more
  await both(report({ usable: 19.5 }), /お金がなくなります/, /money ends/, 2); assert.equal((await look(report({ usable: 21.3 }))).code, 0);
  // …unless what the last two days hold comes back in time: the keeper has counted that
  const back = await both(report({ usable: 19.5, days: 3 }), /^→ 順調です。/, /^→ It goes well\. /, 0); assert.match(back.out, /間に合うように戻/); assert.match(back.en, /comes back in time/);
  // (the keeper gives the days with one place after the point: 78 turns more than the 612 are "0.5 days", 72 turns, and 77 fall due)
  assert.equal((await look(report({ pace: 53.7, usable: 690 * EACH }))).code, 0);
  // writes wait that no wallet can pay for: whatever the sum says
  await both(report({ usable: 40, level: 'empty' }), /^→ お金が足りず、書けない処理/, /^→ Writes are waiting that no wallet can pay for/, 2);
  // it is so also in the first hour, and when nothing moves any more
  for (const x of [{ pace: null }, { pace: 0, state: 'stopped' }]) await both(report({ usable: 12, ...x }), /お金がなくなります/, /money ends/, 2);
});

test('neither: it stands still, it is too early, the most of it is done, it is done', async () => {
  await both(report({ state: 'stopped', pace: 0 }), /^→ 止まっています。/, /^→ It stands still\. /, 2);
  const r = await both(report({ pace: null }), /^→ まだ分かりません。.*1時間/, /^→ Too early to say\. .*an hour/, 1); assert.match(r.said, /お金は.*足ります/);
  // the herald has watched for days, the keeper runs for 20 minutes: the last hour was mostly one of standing still
  for (const [state, pace] of [['behind', 12], ['stopped', 0]]) { const y = report({ state, pace }); Object.assign(y.keeper.settling, { state: 'behind', turnsPerHour: null }); await both(y, /^→ まだ分かりません。/, /^→ Too early to say\. /, 1); }
  const most = await both(report({ missing: 1, slowest: 30, late: 2, days: 4 }), /^→ ほぼ追いつきました。.*2か所/, /^→ Almost\. .*2 /, 1); assert.match(most.out, /残り30ターン/); assert.match(most.out, /あと約4\.0日分/);
  const done = await both(report({ missing: 0, slowest: 0, days: 5.2 }), /^→ 追いつきました。/, /^→ It is done\. /, 0); assert.match(done.out, /あと約5\.2日分/);
});

test('what it cannot know it says, and never that it goes well', async () => {
  const no = (r) => assert.doesNotMatch(r.out + r.en, /順調です|goes well/);
  no(await both(report({ keeper: { report: 'silent', ageSecs: 1500 } }), /^→ .*キーパー.*25分/, /^→ The keeper has said nothing for 25 minutes/, 2));
  no(await both(report({ keeper: { report: 'none', funding: undefined, settling: undefined } }), /^→ .*お金は分かりません.*--keeper-health/, /^→ .*money is not known.*--keeper-health/, 1));
  no(await both({ ...report(), settling: null, keeper: { report: 'none' } }, /^→ .*読み込んでいる/, /^→ .*still reading/, 1));
  const early = await look({ ...report(), settling: null }); assert.match(early.out, /残り612ターン/, 'the keeper has said it already'); assert.match(early.said, /^→ 順調です。/);
  // today's herald: neither of the two, and not a word about it
  const { settling: _s, keeper: _k, ...old } = report(); no(await both({ ...old, alarms: [], ingest: { state: 'ok' }, season: {} }, /^→ .*古い版/, /^→ .*older/, 1));
  no(await both(new Error('fetch failed http://127.0.0.1:41240/h/status'), /^→ .*返事がありません/, /^→ .*does not answer/, 2)); no(await both(503, /^→ .*返事がありません/, /^→ .*does not answer/, 2));
});

test('a herald that reads nothing new: its numbers stand still, the keeper looks fresh on that clock, and it is said', async () => {
  const r = await both({ ...report(), unreadSecs: 4 * 3600 }, /^→ .*240分間.*新しい.*キーパーと同じRPC/, /^→ .*nothing new for 240 minutes.*the same RPC as the keeper/, 2); assert.doesNotMatch(r.out + r.en, /順調です|goes well/);
  await both({ ...report({ missing: 0, slowest: 0, days: 5 }), unreadSecs: 1000 }, /^→ .*新しい/, /^→ .*nothing new/, 2);
  // a herald that does not know the field yet: the time up to which it knows everything
  await both(report({ settling: { asOf: NOW - 3600 } }), /^→ .*60分間/, /^→ .*60 minutes/, 2);
  assert.equal((await look({ ...report(), unreadSecs: 60 })).code, 0);
  // the keeper's own file has its own time: then its word counts
  const f = '/f'; const w = await look({ ...report({ missing: 700 }), unreadSecs: 7200 }, ['--file', f], { [f]: own() }); assert.equal(w.code, 0, w.out); assert.match(w.out, /残り612ターン/);
});

test('without the keeper\'s report: that it stands still or is too slow is known all the same', async () => {
  const none = (o) => report({ ...o, keeper: { report: 'none', funding: undefined, settling: undefined } });
  await both(none({ state: 'stopped', pace: 0 }), /^→ 止まっています。/, /^→ It stands still\. /, 2);
  for (const pace of [5, 9]) await both(none({ pace }), /^→ 遅すぎます。/, /^→ It is too slow\. /, 2);
  await both(none({ pace: null }), /お金は分かりません/, /money is not known/, 1);
});

test('a keeper that has just started counts no turn behind: the money is not judged by that', async () => {
  // its first reports: nothing read yet, 0 turns behind, the days of an ordinary world
  const early = (o) => { const r = report({ usable: 12, days: 4.6, ...o }); Object.assign(r.keeper.funding, { turnsBehind: 0, solTurnsBehind: 0 }); r.keeper.settling = { state: null, turn: null, settledThrough: null, lagTurns: null, lateProvinces: null, turnsPerHour: null }; return r; };
  const r = await both(early(), /^→ まだ分かりません。.*動き始めたばかり/, /^→ Too early to say\. .*just started/, 1); assert.match(r.out, /残り12\.0 SOL/); assert.doesNotMatch(r.out, /日分|足ります/);
  await both(early({ level: 'empty' }), /^→ お金が足りず/, /^→ Writes are waiting/, 2);
  await both(early({ state: 'stopped', pace: 0 }), /^→ 止まっています。/, /^→ It stands still\. /, 2);
});

test('it is done, but the money is gone: that is said, not that all is well', async () => {
  for (const [level, days] of [['empty', 0], ['critical', 0.4]]) await both(report({ missing: 0, slowest: 0, usable: 0.3, days, level }), /^→ 追いつきましたが、お金が/, /^→ It has caught up, but the money/, 2);
  await both(report({ missing: 1, slowest: 30, late: 2, usable: 0.3, days: 0, level: 'empty' }), /お金が/, /the money/, 2);
  assert.equal((await look(report({ missing: 0, slowest: 0, days: 5, level: 'low' }))).code, 0);
});

/** The keeper's own file: the same numbers, its own spelling. */
function own(o) { const { settling: s, keeper: { funding: f } } = report(o); return JSON.stringify({ v: 1, at: NOW - (o?.age ?? 3), turn: s.turn,
  funding: { level: f.level, unpaid_writes: 0, days_left: f.daysLeft, turns_behind: f.turnsBehind, sol_turns_behind: f.solTurnsBehind, sol_usable: f.solUsable, sol_short: 0 },
  settling: { state: s.state, turn: s.turn, settled_through: s.settledThrough, lag_turns: s.lagTurns, provinces: 67, late_provinces: s.lateProvinces, worst: { province: '(2,-1)', settled_through: s.worst.settledThrough }, turns_per_hour: s.turnsPerHour } }); }
test('with --file it reads the keeper\'s own file: for a herald that knows nothing of it', async () => {
  const f = '/made-up/keeper.journal.sqlite.health.json', at = ['--file', f], { settling: _s, keeper: _k, ...old } = report();
  const r = await both(old, /^→ 順調です。.*約12時間/, /^→ It goes well\. /, 0, at, { [f]: own() }); assert.match(r.out, /残り612ターン/); assert.match(r.out, /残り30\.0 SOL.*約21\.2 SOL/);
  await both(new Error('refused'), /お金がなくなります/, /money ends/, 2, at, { [f]: own({ usable: 12 }) });
  await both(old, /キーパー.*20分/, /nothing for 20 minutes/, 2, at, { [f]: own({ age: 1200 }) });
  // the chain knows the turns better than a keeper that may be dead: the herald's word goes first
  const h = report({ missing: 300 }); h.keeper = { report: 'none' }; const w = await look(h, at, { [f]: own() }); assert.match(w.out, /残り300ターン/); assert.match(w.out, /残り30\.0 SOL/, 'the money is the file\'s');
  for (const text of [undefined, '{"v":', '{"v":2}']) assert.match((await look(old, at, text === undefined ? {} : { [f]: text })).said, /^→ .*--file/);
});

test('--before: may it begin? What the watch saw last says whether its messages will mean what the guide says; nobody is asked, nothing is started', async () => {
  const jst = (s) => new Date((s + 9 * 3600) * 1000).toISOString().replace('T', ' ').replace(/\.\d+Z$/, ' JST'), DIR = '/Users/p/.wylls-watch/world-4', c = (level, key, more = {}) => ({ level, key, detail: `${key} in English`, ja: `${key} の説明`, ...more });
  // the world stands still, its wallets are empty, the old keeper was stopped and the new one has not run: that is what the repair is for
  const LATE = [c('FAIL', 'turns.advance'), c('FAIL', 'turns.behind'), c('FAIL', 'turns.herald'), c('FAIL', 'funds.keeper'), c('FAIL', 'process.keeper'), c('WARN', 'keeper.report'), c('OK', 'herald.answer')], TOLD = [c('OK', 'alert.channel'), c('OK', 'alert.heartbeat')], SHUT = c('OK', 'public.page', { meant: true });
  const ask = async (checks, { age = 120, mark = NOW - 3600, en = false, text = null, env = { HOME: '/Users/p' }, dir = DIR, world = 4 } = {}) => { const out = []; const code = await main(['--world', '4', '--before', ...(en ? ['--en'] : [])], { fetch: () => assert.fail('nobody is asked'), now: () => NOW, print: (l) => out.push(l), env,
    read: (f) => { assert.equal(f, `${dir}/report.json`); if (text === null && !checks) throw Object.assign(new Error('x'), { code: 'ENOENT' }); return text ?? JSON.stringify({ at: jst(NOW - age), world, label: `World ${world}`, checks }); }, mtime: (f) => { assert.equal(f, `${dir}/door-closed`); if (mark === null) throw Object.assign(new Error('x'), { code: 'ENOENT' }); return mark; } });
    return { code, out: out.join('\n'), said: out.at(-1), no: out.filter((l) => /^(×|NO) /.test(l)) }; };
  const all = async (checks, code, no, o = {}) => { for (const en of [false, true]) { const r = await ask(checks, { ...o, en }); assert.equal(r.code, code, r.out); assert.equal(r.no.length, no.length, r.out); no.forEach((re, i) => assert.match(r.no[i], re)); if (en) assert.doesNotMatch(r.out, /[ぁ-んァ-ヶ一-龥]/); assert.match(r.said, en ? [/^→ It can begin/, /^→ Wait five minutes/, /^→ Do not begin yet/][code] : [/^→ 始められます/, /^→ .*5分/, /^→ まだ始めないでください/][code]); } };
  await all([...LATE, ...TOLD, SHUT], 0, []); assert.doesNotMatch((await ask([...LATE, ...TOLD, SHUT])).out, /1日に1回/, 'what the repair puts right is not named');
  // the page opens (a server, a repair with players inside), or no address is given: no mark is needed. What is broken behind an open page no mark would mend
  await all([...LATE, ...TOLD, c('OK', 'public.page')], 0, [], { mark: null }); await all([...LATE, ...TOLD, c('WARN', 'public.page')], 0, [], { mark: null });
  await all([...LATE, ...TOLD, c('OK', 'public.page'), c('FAIL', 'mcp.answer')], 2, [/^(?!.*door-closed).*\[mcp\.answer\]/], { mark: null });
  // no mark, and all that only players miss is one line; a mark that no longer counts; one that the watch does not know; one that it has not seen yet
  await all([...LATE, ...TOLD, c('FAIL', 'public.page')], 2, [/door-closed/], { mark: null }); await all([...LATE, ...TOLD, c('WARN', 'public.page'), c('FAIL', 'process.tunnel'), c('FAIL', 'gateway.answer')], 2, [/\[process\.tunnel\] \[gateway\.answer\].*door-closed/], { mark: null });
  await all([...LATE, ...TOLD, c('FAIL', 'public.page'), c('WARN', 'public.door')], 2, [/public\.door.*door-closed/]); await all([...LATE, ...TOLD, c('FAIL', 'public.page')], 2, [/(older one|古い版).*door-closed/]);
  for (const more of [[], [c('WARN', 'public.door')]]) await all([...LATE, ...TOLD, c('FAIL', 'public.page'), ...more], 1, [], { mark: NOW - 30 });
  assert.match((await ask([...LATE, ...TOLD, c('FAIL', 'public.page')], { mark: null })).no[0], new RegExp(`echo "World 4 is repaired" > ${DIR}/door-closed`), 'the line to type');
  // nobody would be told: no channel, an empty heartbeat, a line that is missing
  await all([...LATE, c('WARN', 'alert.channel'), SHUT], 2, [/alert\.channel/]); await all([...LATE, c('OK', 'alert.channel'), c('WARN', 'alert.heartbeat'), SHUT], 2, [/alert\.heartbeat/]); await all([...LATE, SHUT], 2, [/alert\.channel/]);
  await all([...LATE, c('FAIL', 'alert.channel'), SHUT], 2, [/alert\.channel/]); assert.doesNotMatch((await ask([...LATE, TOLD[0], c('WARN', 'alert.heartbeat'), SHUT])).out, /1日に1回/, 'each is named once');
  // the herald is not told where the keeper's report lies: then nobody sees the money. (It does not answer at all: that is one trouble, not two)
  const DEAF = LATE.filter((x) => x.key !== 'keeper.report'); await all([...DEAF, ...TOLD, SHUT], 2, [/--keeper-health/]); await all([c('FAIL', 'herald.answer'), ...TOLD, SHUT], 2, [/herald\.answer/]);
  // its status page gave no answer at that look: ask again. It answers, and an alarm counter stands above zero, for good: then it is known what is missing
  await all([...DEAF, c('WARN', 'herald.ingest', { unread: true }), ...TOLD, SHUT], 1, []); assert.match((await ask([...DEAF, c('WARN', 'herald.ingest', { unread: true }), ...TOLD, SHUT])).out, /^？ .*状態のページが.*答えませんでした/m);
  for (const l of ['WARN', 'OK']) await all([...DEAF, c(l, 'herald.ingest'), ...TOLD, SHUT], 2, [/--keeper-health/]); await all([...DEAF, c('FAIL', 'herald.ingest'), ...TOLD, SHUT], 2, [/--keeper-health/, /herald\.ingest/]);
  // whatever else is broken rings on through the repair, and keeps "over" away. What is only a warning is named, and does not stop it
  await all([...LATE, ...TOLD, SHUT, c('FAIL', 'disk.free'), c('FAIL', 'turns.read')], 2, [/disk\.free/, /turns\.read/]); await all([...LATE, ...TOLD, c('OK', 'public.page'), c('FAIL', 'residents.act')], 2, [/residents\.act/]); assert.match((await ask([...LATE, ...TOLD, c('OK', 'public.page'), c('FAIL', 'residents.act')])).no[0], /"residents": null/);
  await all([...LATE, ...TOLD, SHUT, c('FAIL', 'gateway.answer')], 2, [/^(?!.*door-closed).*\[gateway\.answer\]/]); // (it runs behind the closed door, and is broken)
  // the money: the repair fills the keeper's wallets. The one that pays the players' fees is none of them: behind the closed door it waits, and before an open one it rings. A list that cannot be read is no part of it either
  await all([...LATE, c('FAIL', 'funds.pools'), ...TOLD, SHUT], 0, []); await all([...LATE, c('FAIL', 'funds.relay'), ...TOLD, c('OK', 'public.page')], 2, [/^(?!.*door-closed).*\[funds\.relay\]/], { mark: null }); await all([...LATE, c('FAIL', 'funds.list'), ...TOLD, SHUT], 2, [/funds\.list/]);
  await all([...LATE, c('FAIL', 'funds.relay'), ...TOLD, c('FAIL', 'public.page')], 2, [/\[funds\.relay\] \[public\.page\].*door-closed/], { mark: null }); const fees = await ask([...LATE, c('WARN', 'funds.relay', { meant: true }), ...TOLD, SHUT]); assert.equal(fees.code, 0); assert.match(fees.out, /1日に1回.*\[funds\.relay\]/);
  const quiet = await ask([...LATE, ...TOLD, SHUT, c('WARN', 'residents.act', { meant: true })]); assert.equal(quiet.code, 0); assert.match(quiet.out, /1日に1回.*\[residents\.act\]/);
  // no watch, half a report, an old one
  const JOB = /Start the job watch|watch の仕事を動かして/; await all(null, 2, [JOB]); await all([], 2, [JOB], { text: '{"at":' }); await all([...LATE, ...TOLD, SHUT], 2, [JOB], { age: 1500 });
  assert.equal((await ask([...LATE, ...TOLD, SHUT], { env: { HOME: '/Users/p', WATCH_DIR: '/elsewhere' }, dir: '/elsewhere' })).code, 0, 'the folder of world-watch-loop.sh');
  // the folder of another world's watch, where all is well: it says nothing about this one. An old report of it, or one that names no world, is no better
  const WELL = [c('OK', 'keeper.report'), c('OK', 'public.page'), ...TOLD]; await all(WELL, 0, []); for (const o of [{}, { age: 1500 }]) { await all(WELL, 2, [/World 3.*WATCH_DIR|WATCH_DIR.*World 3/], { ...o, world: 3 }); assert.doesNotMatch((await ask(WELL, { ...o, world: 3 })).out, /^○/m); }
  await all(WELL, 2, [/WATCH_DIR/], { text: JSON.stringify({ at: jst(NOW - 120), label: 'World 4', checks: WELL }) });
  await assert.rejects(main(['--world', '4', '--before', '--file', '/x'], { print: () => {} }), /--before.*--file|--file.*--before/);
});

test('the names are those of the herald and of the keeper (once their code is here), and wrong words are refused', async () => {
  const at = (f) => new URL(`../../../frontier-node/${f}`, import.meta.url), rs = at('crates/herald/src/settling.rs'), file = at('fixtures/keeper-health.json');
  if (fs.existsSync(rs)) for (const w of ['state', 'turn', 'lagTurns', 'lateProvinces', 'worst', 'settledThrough', 'turnsPerHour', 'report', 'ageSecs', 'funding', 'level', 'turnsBehind', 'solTurnsBehind', 'solUsable', 'daysLeft']) assert.ok(fs.readFileSync(rs, 'utf8').includes(`"${w}"`), w);
  if (fs.existsSync(file)) { const v = JSON.parse(fs.readFileSync(file, 'utf8')); v.at = NOW; const r = await look(503, ['--file', '/x'], { '/x': JSON.stringify(v) }), f = v.funding; assert.ok(r.out.includes(`残り${(Math.floor(f.sol_usable * 10) / 10).toFixed(1)} SOL、あと約${f.days_left.toFixed(1)}日分`), r.out); }
  const io = { fetch: async () => assert.fail('nothing is asked'), now: () => NOW, print: () => {} };
  for (const [argv, re] of [[[], /--world/], [['--world', '4', '--go'], /--go/], [['--world', '4', '--file'], /--file/], [['--world', '../x'], /cannot read/]]) await assert.rejects(main(argv, io), re);
});
