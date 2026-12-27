// world-watch.mjs and its checks, one by one: limits on both sides, what must not be mistaken for progress, what must never be
// printed. Made-up data only; no socket, no port, no key. (The night of the freeze as a whole: world-watch-freeze.test.mjs.)
import './fixtures/no-network.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { backupCheck, blameCheck, certCheck, channelCheck, clockCheck, countRefusals, diskCheck, fundsCheck, hidden, identityCheck, ingestCheck, jobCheck, judgesCheck, keeperChecks, meant, netError, overallOf, parsePs, processCheck, refusalsCheck,
  residentsCheck, serviceCheck, settlingCheck, spentPerDay, turnsCheck } from '../world-watch-checks.mjs';
import { RPC_READS, createReader, loadWorld, logGrowth, parseArgs, publicName, readState, readWallets, watch } from '../world-watch.mjs';
import { decide, settle } from '../alert.mjs';
import { fromHealth } from '../production/status-view.mjs';
import { seasonPda } from '../../../permutation-gateway/client/src/frontier/addresses.mjs';
import { DEVNET_GENESIS_HASH, GENESIS, PROGRAM, SEASON, answer, chainFetch, freezeWorld, heraldFetch, operatorDay } from './fixtures/freeze-world.mjs';

const NOW = GENESIS + 100 * 600 + 30; // turn 100
const DEVNET = path.resolve(import.meta.dirname, '..');
const season = { genesisTs: GENESIS, bellSecs: 600, statusName: 'Running', programId: PROGRAM, seasonAddress: SEASON };
const level = (checks, key) => checks.find((c) => c.key === key)?.level;
const WALLET = (c) => `FakeFunder${c}${'1'.repeat(32)}`;
const args = (...more) => parseArgs(['--world', '4', '--state', '/made-up/state.json', ...more]);
const quietIo = (over = {}) => ({ now: () => NOW, free: () => 1e12, sleep: async () => {}, gapMs: 0, env: {}, cert: async () => ({ validTo: (NOW + 60 * 86400) * 1000, authorized: true }), ...over });
const PAGE = '<!doctype html>\n<html lang="ja"><title>made up</title></html>';
const healthy = () => freezeWorld({ lateFrom: Infinity, stopAt: Infinity });

test('whose fault is it that turns are late? The herald is blamed only when it shows clearly more than the chain does', () => {
  const says = (chain, herald) => { const r = blameCheck({ chainNexts: chain === null ? [] : [100 - chain, 99], heraldNexts: herald === null ? [] : [100 - herald, 99], clock: 100 }); assert.equal(r.key, 'turns.cause'); return `${r.level} ${/画面用のサーバー/.test(r.ja) ? 'herald' : /キーパー/.test(r.ja) ? 'keeper' : 'nobody'}${r.herald ? ' marked' : ''}`; };
  // a keeper that died in a healthy world: after 25 minutes both show the same few turns (or one more, when a turn began in between)
  for (const [c, h] of [[3, 3], [4, 4], [5, 5], [5, 6], [2, 3]]) assert.equal(says(c, h), 'WARN keeper', `chain ${c}, herald ${h}`);
  assert.deepEqual([says(6, 7), says(11, 12), says(12, 12), says(40, 41)], ['WARN keeper', 'WARN keeper', 'FAIL keeper', 'FAIL keeper']);
  for (const [c, h] of [[1, 12], [5, 7], [2, 30], [1, 2], [3, null]]) assert.equal(says(c, h), 'WARN herald marked', `chain ${c}, herald ${h}`);
  assert.equal(says(8, 30), 'WARN keeper', 'both are late: without the keeper no turn is settled at all');
  assert.equal(says(null, 12), 'WARN nobody');
});

test('the world files: right program, season address and loopback herald; another cluster or season is refused', () => {
  for (const [n, port] of [['4', 41240], ['3', 41140]]) {
    const w = loadWorld(n);
    assert.equal(w.world, Number(n));
    assert.equal(w.herald, `http://127.0.0.1:${port}`);
    assert.equal(w.seasonAddress, seasonPda(w.program, w.world)[0], `world ${n}: the season address is the PDA of its program and season id`);
    assert.ok(w.funds.length && w.processes.length && w.units.length);
    const text = fs.readFileSync(new URL(`../worlds/world-${n}.json`, import.meta.url), 'utf8');
    assert.doesNotMatch(text, /\/Users\/|\/home\/|trycloudflare|https?:/, 'no path, host or URL of the operator in a public file');
  }
  const files = (world, profile) => (f) => JSON.stringify(f.endsWith('p.json') ? { cluster: 'devnet', programId: PROGRAM, operator: { seasonId: 4 }, services: { herald: { listen: '127.0.0.1:5' } }, ...profile } : { schema: 'wylls-watch-world-v1', world: 4, label: 'W', profile: 'p.json', ...world });
  assert.equal(loadWorld('/x/w.json', files({}, {})).herald, 'http://127.0.0.1:5');
  for (const [w, p, why] of [[{}, { cluster: 'mainnet-beta' }, /devnet only/], [{}, { operator: { seasonId: 3 } }, /profile says season 3/], [{}, { services: { herald: { listen: '10.0.0.1:5' } } }, /loopback/], [{ schema: 'x' }, {}, /is not a/], [{}, { programId: 'nope' }, /program id/]]) assert.throws(() => loadWorld('/x/w.json', files(w, p)), why);
  assert.throws(() => loadWorld('99'), /cannot read world-99\.json/);
});

test('arguments: the world and the state file must be named; a URL is not a host; typos are refused', () => {
  assert.throws(() => parseArgs(['--state', '/x']), /--world is required/);
  assert.throws(() => parseArgs(['--world', '4']), /--state is required/);
  for (const h of ['https://a.example', 'a.example/path', 'localhost', 'a..example', '-a.example', 'a.example:443']) assert.throws(() => args('--public-host', h), /host name only/, h);
  assert.equal(args('--public-host', 'play.example').publicHost, 'play.example');
  assert.throws(() => args('--wallet', 'x'), /unknown argument/);
  assert.throws(() => args('--wallets'), /needs a value/);
  assert.throws(() => args('--wallets', '--json'), /needs a value/);
  assert.deepEqual(args('--disk', '/var/lib:15:5').disk, { path: '/var/lib', warnGiB: 15, failGiB: 5 });
  assert.throws(() => args('--disk', 'relative'), /absolute path/);
  assert.deepEqual(args('--log', 'keeper=/a', '--log', 'gateway=/b=c').logs, { keeper: '/a', gateway: '/b=c' });
});

test('turns: every limit on both sides', () => {
  const at = (posted, behind) => turnsCheck({ season, nexts: { '0,0': 100 - behind, '1,0': 99 }, posted: [98, 100 - posted], lookedBack: 16, prev: { advancedAt: NOW - 60, next: { '1,0': 98 }, settled: 5, samples: [] }, now: NOW }).checks;
  for (const [lag, want] of [[2, 'OK'], [4, 'OK'], [5, 'WARN'], [6, 'WARN'], [7, 'FAIL'], [40, 'FAIL']]) assert.equal(level(at(lag, 1), 'turns.posted'), want, `slowest region ${lag} late`);
  for (const [lag, want] of [[1, 'OK'], [5, 'OK'], [6, 'WARN'], [11, 'WARN'], [12, 'FAIL']]) assert.equal(level(at(2, lag), 'turns.behind'), want, `furthest province ${lag} behind`);
  const stall = (min, behind = 3) => level(turnsCheck({ season, nexts: { '0,0': 100 - behind }, prev: { advancedAt: NOW - min * 60, next: { '0,0': 100 - behind }, settled: 1, samples: [] }, now: NOW }).checks, 'turns.advance');
  assert.deepEqual([14, 15, 24, 25].map((m) => stall(m)), ['OK', 'WARN', 'WARN', 'FAIL']);
  assert.equal(stall(300, 2), 'OK', 'nobody is behind: nothing is due, so nothing stands still');
});

test('turns: only a settled turn is progress. New land, a province that could not be read, and the first look are not', () => {
  const stuck = { '0,0': 60, '1,0': 70 };
  const first = turnsCheck({ season, nexts: stuck, now: NOW }).rec;
  const later = (nexts, min) => turnsCheck({ season, nexts, prev: { ...first, next: { ...first.next } }, now: NOW + min * 60 });
  assert.equal(level(later(stuck, 30).checks, 'turns.advance'), 'FAIL');
  assert.equal(level(later({ ...stuck, '2,0': 65 }, 30).checks, 'turns.advance'), 'FAIL', 'a province that opened is not a settled turn');
  assert.equal(level(later({ '0,0': 60 }, 30).checks, 'turns.advance'), 'FAIL', 'a province that did not answer is not a settled turn');
  // … and when the missing one comes back unchanged, that is not progress either
  const gap = later({ '0,0': 60 }, 10).rec;
  assert.equal(level(turnsCheck({ season, nexts: stuck, prev: gap, now: NOW + 40 * 60 }).checks, 'turns.advance'), 'FAIL');
  assert.equal(level(later({ '0,0': 61, '1,0': 70 }, 30).checks, 'turns.advance'), 'OK');
  const blind = turnsCheck({ season, nexts: {}, prev: first, now: NOW + 600 });
  assert.deepEqual(blind.checks.map((c) => `${c.level} ${c.key}`), ['FAIL turns.read'], 'nothing readable is not "all is well"');
  assert.equal(blind.rec, first, 'and the memory of the last look stays');
});

test('turns: our clock counts, not the herald\'s; a young or a stopped world is not late', () => {
  const frozenHerald = { ...season, latestUnix: GENESIS + 600 };
  assert.equal(level(turnsCheck({ season: frozenHerald, nexts: { '0,0': 1 }, now: NOW }).checks, 'turns.behind'), 'FAIL');
  const young = (turn, posted, nexts = {}) => turnsCheck({ season, nexts, posted, lookedBack: Math.min(16, turn + 1), now: GENESIS + turn * 600 + 1 }).checks;
  assert.deepEqual(young(3, [null, null]).map((c) => c.level), ['OK']);
  assert.equal(level(young(3, [null, null], { '0,0': 0 }), 'turns.posted'), 'OK');
  assert.equal(level(young(4, [null, null], { '0,0': 0 }), 'turns.posted'), 'WARN', '50 minutes old and nothing posted yet');
  assert.equal(level(young(6, [null, 4], { '0,0': 4 }), 'turns.posted'), 'FAIL', 'one region has never been posted');
  assert.deepEqual(turnsCheck({ season: { ...season, statusName: 'Announced' }, nexts: {}, now: NOW }).checks.map((c) => c.level), ['OK']);
  assert.deepEqual(turnsCheck({ season, nexts: {}, now: GENESIS - 5 }).checks.map((c) => c.level), ['OK']);
  assert.equal(level(turnsCheck({ season: { statusName: 'Running' }, nexts: {}, now: NOW }).checks, 'turns.advance'), 'WARN');
});

test('turns: catching up = late, and at least twice as fast as the clock for 45 minutes. The province furthest behind decides', () => {
  /** At turn 100 the furthest province stands at `low`, the other at `far`; `min` minutes ago the furthest one stood at `was`. `ago` = minutes since anything was settled (0: just now). */
  const look = ({ low = 40, far = 60, was = low - 12, min = 60, ago = 0, samples = [[NOW - min * 60, 20, was]], ...more } = {}) => turnsCheck({ season, nexts: { '0,0': low, '1,0': far }, prev: { advancedAt: NOW - ago * 60, next: { '0,0': low, '1,0': ago ? far : far - 1 }, settled: 50, samples }, now: NOW, ...more });
  const said = (o) => { const r = look(o), c = r.checks[1]; assert.equal(r.catching, c.key === 'turns.catchup'); return `${c.level} ${c.key}`; }, YES = 'WARN turns.catchup', NO = 'FAIL turns.behind';
  assert.deepEqual([{}, { was: 29 }, { min: 45 }, { min: 44 }, { was: 40 }].map(said), [YES, NO, YES, NO, NO], '12 an hour, 11, seen for 45 minutes, for 44, a province that stands still while the other goes on');
  assert.deepEqual([said({ low: 94, far: 98 }), said({ low: 95, far: 98 })], [YES, 'OK turns.behind'], 'not late: nothing to make up');
  // a pause is told by turns.advance, and from 25 minutes on nothing is quiet any more
  assert.deepEqual([said({ ago: 24 }), said({ ago: 25 })], [YES, NO]); assert.equal(look({ ago: 24 }).checks[0].level, 'WARN');
  assert.match(look().checks[1].detail, /^catching up: the furthest province is 60 turns behind and settles 12 an hour \(the clock asks 6\): about 10 h to go;/); assert.match(look().checks[1].ja, /残り60ターンで、1時間に約12ターンずつ.*あと約10時間です$/);
  const soon = look({ low: 94, far: 98, was: 50 }).checks[1]; assert.match(soon.ja, /1時間以内に終わります$/); assert.match(soon.detail, /done within the hour/);
  // after a stop the pace is counted from the look before it went on, or it would look slower than it is; a short pause belongs to it
  const steps = [[NOW - 3600, 20, 28], [NOW - 300, 20, 39]];
  const goesOn = (ago) => turnsCheck({ season, nexts: { '0,0': 40, '1,0': 60 }, prev: { advancedAt: NOW - ago * 60, next: { '0,0': 39, '1,0': 59 }, settled: 20, samples: steps }, now: NOW }).rec.samples.map((x) => [NOW - x[0], x[2]]);
  assert.deepEqual([goesOn(25), goesOn(24)], [[[300, 39], [0, 40]], [[3600, 28], [300, 39], [0, 40]]]);
  // a province that was not read this time stands where it stood: it may be the one that hangs
  const blind = turnsCheck({ season, nexts: { '1,0': 60 }, prev: { advancedAt: NOW, next: { '0,0': 40, '1,0': 59 }, settled: 50, samples: [[NOW - 3600, 20, 40]] }, now: NOW });
  assert.deepEqual([blind.catching, blind.rec.samples.at(-1)[2]], [false, 40]);
  // the memory of an older version of this program; a world file with limits of its own that do not speak of it
  assert.equal(said({ samples: [[NOW - 3600, 20]] }), NO); assert.equal(said({ limits: { posted: { warn: 5, fail: 7 }, behind: { warn: 6, fail: 12 }, stallMin: { warn: 15, fail: 25 } } }), NO);
  // turns go up again: for three quarters of an hour nobody can say whether that is enough (alert.mjs waits for it); then it is said in words
  const behind = (o) => { const c2 = look(o).checks[1]; assert.equal(c2.key, 'turns.behind'); return [c2.tooSoon ?? false, c2.ja.split('。')[1] ?? '', /(turns go up, but [^(;]*(?:\([^)]*\))?)$/.exec(c2.detail)?.[1] ?? '']; };
  assert.deepEqual([behind({ min: 44 }), behind({ min: 45, was: 40 })], [[true, '', ''], [false, 'ターンは進んでいますが、遅れは縮んでいません', 'turns go up, but the lag does not get smaller']]);
  assert.deepEqual([behind({ was: 34 }), behind({ was: 33 }), behind({ was: 29 })].map((c3) => c3.slice(1)), [['ターンは進んでいますが、遅れは縮んでいません', 'turns go up, but the lag does not get smaller'], ['ターンは進んでいますが、遅れは少しずつしか縮んでいません（この速さでは、追いつくまで約3日）', 'turns go up, but the lag gets smaller only slowly (at this pace it takes about 3 days)'], ['ターンは進んでいますが、遅れは少しずつしか縮んでいません（この速さでは、追いつくまで約12時間）', 'turns go up, but the lag gets smaller only slowly (at this pace it takes about 12 h)']]);
  assert.deepEqual([behind({ ago: 25, min: 44 }), behind({ ago: 25 })], [[false, '', ''], [false, '', '']], 'it stands still: turns.advance says it');
  const still = (nexts, o) => turnsCheck({ season, nexts, prev: { advancedAt: NOW - 300, next: { '0,0': 40, '1,0': 60 }, settled: 20, samples: [[NOW - 600, 20, 40]], ...o }, now: NOW }).checks[1].tooSoon;
  assert.equal(still({ '0,0': 40, '1,0': 60 }, { samples: [[NOW - 600, 19, 39]] }), true, 'five minutes without a turn, ten minutes after it began again');
  assert.deepEqual([still({ '0,0': 40, '1,0': 60 }), still({ '0,0': 41, '1,0': 60 }), look({ low: 94, far: 98, min: 10 }).checks[1].tooSoon, look({ low: 90, far: 98, min: 10 }).checks[1].tooSoon], [undefined, true, undefined, undefined], 'nothing went up yet; it did; not late; only a little late');
  // nobody looked for hours (the machine slept): the turns went up meanwhile, and how fast is known only after three quarters of an hour again
  const slept = (nexts) => turnsCheck({ season, nexts, prev: { advancedAt: NOW - 3 * 3600, next: { '0,0': 40, '1,0': 60 }, settled: 20, samples: [[NOW - 3 * 3600, 20, 40]] }, now: NOW }).checks[1];
  assert.deepEqual([slept({ '0,0': 70, '1,0': 80 }), slept({ '0,0': 40, '1,0': 60 })].map((c4) => [c4.key, c4.tooSoon]), [['turns.behind', true], ['turns.behind', undefined]]);
  // the seeds of the newest turns may then come late too: a warning at most. What the herald says of itself ("behind") is known
  const seeds = (o) => level(look({ posted: [98, 90], lookedBack: 16, ...o }).checks, 'turns.posted'); assert.deepEqual([seeds({}), seeds({ was: 29 })], ['WARN', 'FAIL']);
  const own = (state, known) => settlingCheck({ settling: { state, lagTurns: 60 } }, known).level; assert.deepEqual([own('behind', true), own('behind', false), own('stopped', true)], ['OK', 'WARN', 'FAIL']);
});

test('the herald\'s own words: another world is a FAIL, a failing chain read is one after 15 minutes, a settling state can only make it worse', () => {
  const id = (s) => identityCheck({ season: { ...season, ...s }, program: PROGRAM, seasonAddress: SEASON, label: 'World 4' }).level;
  assert.deepEqual([id({}), id({ programId: 'other' }), id({ seasonAddress: 'other' })], ['OK', 'FAIL', 'FAIL']);
  const ingest = (g, alarms = {}) => ingestCheck({ ingest: g, alarms }, NOW).level;
  assert.equal(ingest({ state: 'ok', failures: 0 }), 'OK');
  assert.equal(ingest({ state: 'failing', failures: 3, sinceMs: (NOW - 14 * 60) * 1000 }), 'WARN');
  assert.equal(ingest({ state: 'failing', failures: 9, sinceMs: (NOW - 15 * 60) * 1000 }), 'FAIL');
  assert.equal(ingest({ state: 'stopped' }), 'FAIL');
  assert.equal(ingest({ state: 'ok', failures: 0 }, { rewrites: 1 }), 'WARN');
  assert.equal(ingestCheck(null, NOW).level, 'WARN', 'no status at all');
  // was it read at all? (An alarm counter that went up once stays up for as long as that herald runs: the page answers all the same)
  assert.deepEqual([null, {}, { ingest: { state: 'ok' }, alarms: { rewrites: 1 } }, { ingest: { state: 'stopped' } }].map((s) => ingestCheck(s, NOW).unread), [true, true, undefined, undefined]);
  // `/h/status` `settling` and `keeper` as frontier-node/crates/herald/src/settling.rs writes them
  const own = (state) => settlingCheck({ settling: { state, turn: 90, settledThrough: 80, lagTurns: 9, lateProvinces: 60 } });
  assert.deepEqual(['ok', 'behind', 'stopped', 'something new'].map((s) => own(s).level), ['OK', 'WARN', 'FAIL', 'WARN']);
  assert.match(own('stopped').detail, /says: stopped, the middle province 9 turns behind/);
  assert.deepEqual([settlingCheck({}), settlingCheck({ settling: null })], [null, null], 'a herald that does not say it, or a world not begun: the lag is counted from the provinces');
});

test('the keeper\'s own report: silent is a FAIL, its money by its word AND by the days left, unpaid writes are said', () => {
  const funding = { level: 'ok', unpaidWrites: 0, unpaidSince: null, daysLeft: 12.5, solPerDay: 1.03, basis: 'measured', solUsable: 6.3, solShort: 0, sol: { funders: 4, delay: 2.4, reveal: 0.9 }, wallets: { funders: 4, delay: 32, delayCanPay: 32, reveal: 150, revealCanPay: 150 } };
  const look = (f = {}, k = {}) => Object.fromEntries(keeperChecks({ keeper: { report: 'fresh', ageSecs: 5, funding: { ...funding, ...f }, settling: {}, ...k } }).map((c) => [c.key, c]));
  assert.deepEqual([keeperChecks({}), keeperChecks(null)], [[], []], 'a herald without it: nothing is said');
  assert.deepEqual([look({}, { report: 'silent', ageSecs: 1200 })['keeper.report'].level, look({}, { report: 'none' })['keeper.report'].level], ['FAIL', 'WARN']);
  assert.match(look({}, { report: 'silent', ageSecs: 1200 })['keeper.report'].detail, /nothing for 20 min/);
  const money = (f) => look(f)['funds.pools'];
  assert.deepEqual([money({}), money({ level: 'low', daysLeft: 9 }), money({ level: 'critical' }), money({ level: 'empty' }), money({ level: null })].map((c) => c.level), ['OK', 'WARN', 'FAIL', 'FAIL', 'WARN']);
  assert.deepEqual([money({ daysLeft: 6.9 }), money({ daysLeft: 1.9 }), money({ daysLeft: null })].map((c) => c.level), ['WARN', 'FAIL', 'OK'], 'the same days as for the wallets read here');
  // the night of 12-21: the pools full, the funders dry
  assert.match(money({ level: 'empty', unpaidWrites: 312, daysLeft: 0, solShort: 7.5, wallets: { ...funding.wallets, revealCanPay: 0 } }).detail, /^the keeper's own count: empty, 0\.0 days left, 312 writes NOT paid for; wallets that can pay: delay 32\/32, reveal 0\/150; 7\.5 SOL short$/);
  const said = money({ level: 'empty', unpaidWrites: 312, daysLeft: 0, solShort: 7.5, wallets: { ...funding.wallets, revealCanPay: 0 } });
  for (const t of [said.ja, said.en]) assert.doesNotMatch(t, /SOL|7\.5/);
  assert.match(said.en, /312 writes NOT paid for; wallets that can pay: delay 32\/32, reveal 0\/150; more has to be sent$/); assert.match(said.ja, /書けなかった処理が312件あります。足りない分の補充が必要です$/);
});

test('the keeper\'s own report: what keeps it from working is said with its cause', () => {
  // `stuck` and `lost` as frontier-node/crates/herald/src/settling.rs hands them on: always there, with nulls inside while nothing is wrong
  const none = { stuck: { by: null, secs: null }, lost: { ordinary: 0, wide: 0, lastAt: null } };
  const look = (k) => Object.fromEntries(keeperChecks({ keeper: { report: 'fresh', ageSecs: 5, funding: { level: 'ok', daysLeft: 12 }, ...k } }, undefined, NOW).map((c) => [c.key, c]));
  assert.deepEqual([look(none)['keeper.report'].level, look({})['keeper.report'].level], ['OK', 'OK'], 'an older herald says nothing about it');
  // a full disk: not one transaction goes out until somebody makes room, so that is told at once; a node may come back by itself
  const stuck = (by, secs) => look({ ...none, stuck: { by, secs } })['keeper.report'];
  assert.deepEqual([stuck('journal', 0), stuck('node', 120), stuck('node', 900), stuck('pass', 899), stuck('write', 3600), stuck(null, 120)].map((c) => c.level), ['FAIL', 'WARN', 'FAIL', 'WARN', 'FAIL', 'WARN']);
  assert.match(stuck('journal', 420).detail, /^the keeper has got nothing done for 7 min: .*\(is the disk full\?\)$/); assert.match(stuck('journal', 420).ja, /7分.*ディスク/);
  assert.match(stuck(null, 120).detail, /for 2 min: the cause has a name that this watch does not know/);
  // a record in the history that it does not know: it waits for a newer program, however long, so that is told at once too
  assert.equal(stuck('feed', 0).level, 'FAIL'); assert.match(stuck('feed', 60).detail, /a record that this keeper does not know.*newer/); assert.match(stuck('feed', 60).ja, /新しい版/);
  // a stand-in may use words that the real one does not have: once the herald's own file is in this tree, every name read here must stand in it
  const rs = new URL('../../../frontier-node/crates/herald/src/settling.rs', import.meta.url);
  if (!fs.existsSync(rs)) return; const code = fs.readFileSync(rs, 'utf8');
  for (const w of ['report', 'ageSecs', 'stuck', 'by', 'journal', 'node', 'write', 'pass', 'secs', 'lost', 'ordinary', 'wide', 'lastAt', 'daysLeft', 'unpaidWrites', 'solShort', 'delayCanPay', 'revealCanPay']) assert.ok(code.includes(`"${w}"`), w);
  // and the other way round: a cause that the herald hands on and this watch cannot name
  for (const [, by] of (/word\(stuck, "by", &\[([^\]]*)\]/.exec(code)?.[1] ?? '').matchAll(/"(\w+)"/g)) assert.doesNotMatch(stuck(by, 120).detail, /this watch does not know/, by);
});

test('marches that the keeper lost are told for a day after they were found: a long stop, or a restart of the keeper, does not hide them', async () => {
  const H = 3600, D = 24 * H, clock = { now: NOW }; let state = null;
  /** One look, `at` seconds after NOW. `k` = [ordinary, wide, when the last window closed], 'silent', 'old' (a herald that does not say it) or 'dead' (no herald). */
  const look = async (at, k) => {
    clock.now = NOW + at;
    const keeper = { report: k === 'silent' ? 'silent' : 'fresh', ageSecs: 5, funding: { level: 'ok', daysLeft: 12 }, ...(Array.isArray(k) ? { lost: { ordinary: k[0], wide: k[1], lastAt: k[2] === null ? null : NOW + k[2] } } : {}) };
    const r = await watch(args('--no-rpc'), loadWorld('4'), state, quietIo({ now: () => clock.now, fetch: k === 'dead' ? async () => answer(502, '') : heraldFetch(healthy(), clock, { status: { keeper } }) }));
    state = JSON.parse(JSON.stringify(r.state)); return r.report.checks.find((c) => c.key === 'keeper.marches');
  };
  const levels = async (...list) => { state = null; const out = []; for (const [at, k] of list) out.push((await look(at, k))?.level); return out; };
  assert.deepEqual(await levels([0, [0, 0, null]], [300, [1, 0, 200]], [D, [1, 0, 200]], [D + 400, [1, 0, 200]]), ['OK', 'WARN', 'WARN', 'OK']);
  // the keeper stood still for three days: it finds the losses when it runs again, and their windows closed long ago
  assert.deepEqual(await levels([0, [0, 0, null]], [300, [30, 10, -2 * D]], [23 * H, [30, 10, -2 * D]], [D + 400, [30, 10, -2 * D]]), ['OK', 'WARN', 'WARN', 'OK']);
  // found at night; before anybody could be told, the keeper starts again and counts from nothing. Or it dies, or the herald does
  assert.deepEqual(await levels([0, [3, 0, -60]], [3 * H, [0, 0, null]], [9 * H, 'silent'], [10 * H, 'dead'], [11 * H, 'old'], [12 * H, [0, 0, null]], [D + 60, [0, 0, null]]), ['WARN', 'WARN', 'WARN', undefined, 'WARN', 'WARN', 'OK']);
  // the same number again after a restart is a new loss; what one day brings is added up
  state = null; await look(0, [1, 0, -60]); await look(20 * H, [1, 0, 19 * H]); const c = await look(30 * H, [3, 1, 29 * H]);
  assert.equal(c.level, 'WARN'); assert.match(c.detail, /^5 marches lost troops, because the keeper did not reveal them in time \(1 of them lost all\); the last window closed at 2026-\d\d-\d\d \d\d:\d\d:\d\d JST$/); assert.match(c.ja, /5件/);
  assert.deepEqual(await levels([0, 'old'], [300, 'silent']), [undefined, undefined], 'nothing is known: nothing is said');
});

test('money: planning number first, then the measured one; a top-up is not spending; one dry wallet is a failure', () => {
  const spec = { key: 'keeper', label: 'k', ja: 'k', minSol: 1, minEach: 0.1, solPerDay: 2 };
  const f = (sols, samples = [], wallets = sols.map(() => 'w')) => fundsCheck({ spec, wallets, sols, seen: { who: wallets.join(' '), samples }, now: NOW }).check;
  assert.deepEqual([[20], [13.9], [3.9], [0.9]].map((s) => f(s).level), ['OK', 'WARN', 'FAIL', 'FAIL'], '10 days, 6.95 days, 1.95 days, under the minimum');
  assert.match(f([13.9]).detail, /about 7\.0 days left at 2\.00 SOL a day \(planning number/);
  assert.equal(f([50, 0.05]).level, 'FAIL', 'the others are full, but its share of the regions stops');
  assert.match(f([50, 0.05]).detail, /1 of them UNDER 0\.1 SOL/);
  // 8 hours of readings, 1 SOL an hour, a top-up of 10 in the middle
  const h = Array.from({ length: 9 }, (_, i) => [NOW - (8 - i) * 3600, 30 - i + (i >= 4 ? 10 : 0)]);
  assert.ok(Math.abs(spentPerDay(h, NOW).perDay - 21) < 0.01, 'seven falling hours of eight');
  assert.equal(f([32], h.slice(0, -1)).level, 'FAIL', '32 SOL are 1.5 days at that rate, whatever was planned');
  assert.equal(spentPerDay(h.slice(-4), NOW), null, 'three hours are not enough to judge');
  // after a refill the keeper fills its pools at once, 9 SOL in one go: a payment made once is not what a day costs
  const filled = Array.from({ length: 11 }, (_, i) => [NOW - (10 - i) * 3600, i < 2 ? 0.05 : i === 2 ? 20 : 11 - (i - 3) * 0.08]), after = f([10.36], filled.slice(0, -1));
  assert.equal(after.level, 'WARN', after.detail); assert.match(after.detail, /about 5\.2 days left at 2\.00 SOL a day .*without one payment of 9\.00 SOL/); assert.doesNotMatch(after.ja + after.en, /SOL/);
  // but money that goes in several such steps, or steadily, is what a day costs
  const steps = Array.from({ length: 11 }, (_, i) => [NOW - (10 - i) * 3600, 30 - Math.floor(i / 3) * 4]); assert.ok(spentPerDay(steps, NOW).perDay > 25);
  // what a person is sent (`ja`, `en`) says how long it lasts, never how much is there: a channel may be read by strangers
  const said = (...a) => { const c = f(...a); for (const t of [c.ja, c.en]) assert.doesNotMatch(t, /SOL/); return `${c.ja} | ${c.en}`; };
  assert.equal(said([13.9]), 'kの残り: あと約7.0日分 | k: about 7.0 days left');
  assert.equal(said([50, 0.05]), 'kの残り: あと約25.0日分、2個のうち1個が空です | k: about 25.0 days left, 1 of 2 wallets empty');
  assert.equal(said([0.9]), 'kの残り: あと約0.5日分、決めてある最低額を下回りました | k: about 0.5 days left, below the fixed minimum');
  assert.equal(said([500]), 'kの残り: 足りています | k: enough');
  // whoever spends it says itself how long it lasts: this count may only warn. Its fixed minimum, and one empty wallet, stay a failure
  const counted = (sols) => fundsCheck({ spec, wallets: sols.map(() => 'w'), sols, counted: true, now: NOW }).check.level; assert.deepEqual([[20], [13.9], [3.9], [0.9], [50, 0.05]].map(counted), ['OK', 'WARN', 'WARN', 'FAIL', 'FAIL']);
  // the unread and the unlisted are holes in the watch: said, never "OK"
  assert.equal(fundsCheck({ spec, wallets: ['w'], sols: undefined, now: NOW }).check.level, 'WARN');
  assert.match(fundsCheck({ spec, wallets: undefined, sols: undefined, now: NOW }).check.detail, /nobody is told/);
});

test('money: another list of wallets starts the readings again: an address taken off or put on is not spending', async () => {
  const w = healthy(), clock = { now: NOW }, all = ['A', 'B', 'C', 'D'].map(WALLET);
  let list = all, state = null;
  const herald = heraldFetch(w, clock);
  // ten made-up SOL in each, nothing spent
  const io = () => quietIo({ now: () => clock.now, read: () => JSON.stringify({ keeper: list }), fetch: async (u, i) => (u.startsWith('http://127.') ? herald(u) : chainFetch(w, clock, { sol: () => [10, 10, 10, 10] })(u, i)) });
  const look = async () => { const r = await watch(args('--wallets', '/w.json'), loadWorld('4'), state, io()); state = r.state; clock.now += 3600; return r.report.checks.find((c) => c.key === 'funds.keeper'); };
  for (let i = 0; i < 12; i++) await look();
  assert.match((await look()).detail, /nothing spent lately/);
  list = all.slice(0, 3);
  const fewer = await look();
  assert.equal(fewer.level, 'OK', fewer.detail);
  assert.match(fewer.detail, /30\.000 SOL, about 15\.0 days left at 2\.00 SOL a day \(planning number until 6 h/);
  for (let i = 0; i < 7; i++) assert.equal((await look()).level, 'OK');
  // the same wallets in another order are the same purse
  list = [...list].reverse();
  assert.match((await look()).detail, /nothing spent lately/);
});

test('the wallets file: public addresses of known purses only, and a key in it is refused without being repeated', () => {
  assert.deepEqual(readWallets(JSON.stringify({ _note: 'x', keeper: [WALLET('A'), WALLET('A'), WALLET('B')] }), ['keeper']), { keeper: [WALLET('A'), WALLET('B')] });
  assert.throws(() => readWallets(JSON.stringify({ keper: [WALLET('A')] }), ['keeper', 'relay']), /it has: keeper, relay/);
  // the one template serves both worlds: a list that is empty names nothing, so it cannot be a mistake
  const template = fs.readFileSync(new URL('../production/env/watch-wallets.json.example', import.meta.url), 'utf8');
  for (const n of ['3', '4']) { const keys = loadWorld(n).funds.map((f) => f.key); assert.deepEqual(readWallets(template, keys), Object.fromEntries(keys.map((k) => [k, []])), `world ${n}`); }
  const secret = '5'.repeat(88);
  for (const bad of [{ keeper: [secret] }, { keeper: [Array(64).fill(7)] }, { keeper: secret }]) assert.throws(() => readWallets(JSON.stringify(bad), ['keeper']), (e) => /public addresses/.test(e.message) && !e.message.includes('55555'));
  assert.throws(() => readWallets(JSON.stringify({ keeper: 'ABCDEFGHJKLMN'.split('').map(WALLET) }), ['keeper']), /at most 12/);
  assert.throws(() => readWallets('{', ['keeper']), /not JSON/);
});

test('a mistake in the wallets file is a failure of its own: the turns are still watched', async () => {
  const w = healthy(), clock = { now: NOW };
  const r = await watch(args('--wallets', '/w.json', '--no-rpc'), loadWorld('4'), null, quietIo({ fetch: heraldFetch(w, clock), read: () => '{"keeper": "oops"}' }));
  assert.equal(level(r.report.checks, 'funds.list'), 'FAIL');
  assert.equal(level(r.report.checks, 'turns.behind'), 'OK');
});

test('the RPC: four reads only, devnet proved first, a second apart, one wait on a 429, no redirect', async () => {
  assert.deepEqual([...RPC_READS].sort(), ['getBalance', 'getGenesisHash', 'getProgramAccounts', 'getSlot']);
  const calls = [], waits = [];
  const clock = { now: NOW };
  const chain = chainFetch(healthy(), clock, { calls });
  const reader = (fetch, gapMs = 0) => createReader({ url: 'https://rpc.example.test/', fetch, sleep: async (ms) => { waits.push(ms); }, gapMs });
  const call = reader(chain);
  await assert.rejects(call('sendTransaction', []), /not one of the reads/);
  assert.deepEqual(calls, [], 'refused before anything is sent');
  await call('getSlot');
  assert.deepEqual(calls, ['getGenesisHash', 'getSlot']);
  // paced
  const slow = reader(chain, 1000);
  await slow('getSlot');
  assert.ok(waits.length === 1 && waits[0] > 900 && waits[0] <= 1000);
  // another chain
  await assert.rejects(reader(async () => answer(200, { result: '5eykt4UsFv8P8NJdTREpY1vzqKqZKvdpKuc147dw2N9d' }))('getSlot'), /does not serve devnet/);
  // one patient retry, then it says so
  let n = 0;
  waits.length = 0;
  await reader(async () => (n++ === 0 ? answer(429, '', { 'retry-after': '7' }) : answer(200, { result: DEVNET_GENESIS_HASH })))('getGenesisHash');
  assert.deepEqual(waits, [7000]);
  await assert.rejects(reader(async () => answer(429, ''))('getSlot'), /refused \(429\)/);
  let init;
  await assert.rejects(reader(async (_u, i) => { init = i; return answer(302, ''); })('getSlot'), /HTTP 302/);
  assert.equal(init.redirect, 'manual');
});

test('a herald that answers but whose land pages fail: that is unknown, not "stopped"; the stall clock goes on', async () => {
  const w = healthy(), clock = { now: NOW }, good = heraldFetch(w, clock);
  const look = async (prev, broken) => watch(args('--no-rpc'), loadWorld('4'), prev, quietIo({ now: () => clock.now, fetch: async (url) => (broken?.test(new URL(url).pathname) ? answer(500, { error: 'x' }) : good(url)) }));
  const first = await look(null);
  for (const [name, re] of [['provinces', /^\/h\/province\//], ['world', /^\/h\/world$/], ['rings', /^\/h\/world\/ring\//]]) {
    const { report, state } = await look(first.state, re);
    assert.deepEqual(report.checks.filter((c) => c.key.startsWith('turns.') && c.level !== 'OK').map((c) => `${c.level} ${c.key}`), ['FAIL turns.read'], name);
    assert.equal(state.turns.advancedAt, first.state.turns.advancedAt, name);
  }
  // seed pages that fail are not "no seed": the regions that did answer are judged alone
  const seeds = (await look(first.state, /^\/h\/bell\//)).report.checks.filter((c) => c.key.startsWith('turns.'));
  assert.deepEqual(seeds.map((c) => `${c.level} ${c.key}`), ['OK turns.advance', 'OK turns.behind', 'WARN turns.read']);
  const some = (await look(first.state, /^\/h\/bell\/\d+\/region\/3$/)).report.checks;
  assert.deepEqual([some.find((c) => c.key === 'turns.posted').level, some.find((c) => c.key === 'turns.read').detail], ['OK', '1 of the herald\'s land and seed pages gave no answer this time']);
});

test('a dedicated RPC that fails: the public one answers and it says so; the secret URL and header are in no report and no state', async () => {
  const w = healthy(), clock = { now: NOW };
  const herald = heraldFetch(w, clock), chain = chainFetch(w, clock);
  const URL_ = 'https://devnet.provider.example/v2/SECRET-KEY-IN-PATH', HEADER = 'x-token: SECRET-HEADER';
  const seen = [];
  const fetch = async (url, init) => { const h = new URL(url).host; if (h.startsWith('127.')) return herald(url); seen.push([h, init.headers['x-token']]); if (h === 'devnet.provider.example') throw new TypeError(`fetch failed for ${url} SECRET-HEADER`); return chain(url, init); };
  const io = quietIo({ fetch, env: { MY_RPC: URL_ }, read: (f) => (f === '/hdr' ? `${HEADER}\n` : JSON.stringify({ keeper: [WALLET('A')] })) });
  const o = args('--wallets', '/w.json', '--rpc-url-env', 'MY_RPC', '--rpc-header-file', '/hdr', '--rpc-fallback-public');
  const r = await watch(o, loadWorld('4'), null, io);
  assert.equal(level(r.report.checks, 'rpc.answer'), 'WARN');
  assert.match(r.report.checks.find((c) => c.key === 'funds.keeper').detail, /SOL/);
  assert.deepEqual(seen[0], ['devnet.provider.example', 'SECRET-HEADER']);
  assert.ok(seen.slice(1).every(([h, x]) => h === 'api.devnet.solana.com' && x === undefined), 'the header goes to its own provider only');
  assert.doesNotMatch(JSON.stringify(r), /SECRET/);
  // without the permission to fall back, nothing else is asked
  seen.length = 0;
  const alone = await watch(args('--wallets', '/w.json', '--rpc-url-env', 'MY_RPC'), loadWorld('4'), null, io);
  assert.ok(seen.every(([h]) => h === 'devnet.provider.example'));
  assert.doesNotMatch(JSON.stringify(alone), /SECRET/);
  // and never mainnet
  const main = await watch(o, loadWorld('4'), null, { ...io, env: { MY_RPC: 'https://mainnet.provider.example/x' } });
  assert.ok(!seen.some(([h]) => h.startsWith('mainnet')));
  assert.match(main.report.checks.find((c) => c.key === 'rpc.answer').detail, /not an https devnet address/);
});

test('what a stranger sees: page, the right world behind it, the MCP, the certificate', async () => {
  const w = healthy(), clock = { now: NOW };
  const herald = heraldFetch(w, clock);
  const run = async (outside, { cert, more = [] } = {}) => (await watch(args('--no-rpc', '--public-host', 'play.example.test', '--mcp-host', 'mcp.example.test', ...more), loadWorld('4'), null,
    quietIo({ ...(cert ? { cert: async () => cert } : {}), fetch: async (url) => { const u = new URL(url); if (u.host.startsWith('127.')) return herald(url); return outside(u); } }))).report.checks;
  const good = async (u) => (u.host === 'mcp.example.test' ? answer(405, '') : u.pathname === '/h/season' ? answer(200, season) : u.pathname === '/' ? answer(302, '', { location: '/frontier/frontier/' }) : u.pathname === '/frontier/frontier/' ? answer(200, PAGE) : answer(404, ''));
  const pub = (checks) => Object.fromEntries(checks.filter((c) => c.key.startsWith('public')).map((c) => [c.key, c.level]));
  assert.deepEqual(pub(await run(good)), { 'public.page': 'OK', 'public.world': 'OK', 'public.cert': 'OK', 'public.mcp': 'OK', 'public.mcp-cert': 'OK' });
  // (2026-12-25: both quick tunnels were gone and their names no longer resolved)
  const gone = await run(async () => { throw Object.assign(new TypeError('fetch failed'), { cause: { code: 'ENOTFOUND' } }); });
  assert.equal(level(gone, 'public.page'), 'FAIL');
  assert.match(gone.find((c) => c.key === 'public.page').ja, /トンネルかドメインが消えています/);
  assert.equal(level(await run(async (u) => (u.pathname === '/h/season' ? answer(200, { ...season, programId: 'WORLD-3' }) : good(u))), 'public.world'), 'FAIL');
  assert.equal(level(await run(async (u) => (u.host === 'mcp.example.test' ? answer(530, '') : good(u))), 'public.mcp'), 'FAIL', 'a dead tunnel answers 530');
  // (the herald sends `/` on to /frontier/frontier/, server.rs home(): `good` does the same, and the watch asks what players open)
  for (const [a, why] of [[answer(302, ''), 'a redirect is not the page'], [answer(200, '{"error":"x"}'), 'an answer that is no page'], [answer(200, ''), 'an empty one'], [answer(404, 'NoWebClient'), 'a herald without the game']]) assert.equal(level(await run(async (u) => (u.pathname === '/frontier/frontier/' ? a : good(u))), 'public.page'), 'FAIL', why);
  const cert = (days, over = {}) => certCheck({ host: 'h', now: NOW, cert: { validTo: (NOW + days * 86400) * 1000, authorized: true, ...over } }).level;
  assert.deepEqual([cert(15), cert(13), cert(2), cert(60, { authorized: false, reason: 'CERT_HAS_EXPIRED' })], ['OK', 'WARN', 'FAIL', 'FAIL']);
  assert.equal(certCheck({ host: 'h', now: NOW, cert: { error: 'timeout' } }).level, 'FAIL');
});

test('the door is closed on purpose, a file says so: whether strangers get in is no question then, and what only players need may be off', async () => {
  const w4 = loadWorld('4'), clock = { now: NOW }, herald = heraldFetch(healthy(), clock), asked = [];
  const runs = (...keys) => w4.processes.map((p, i) => (keys.includes(p.key) ? ` ${pid + i} 01:00:00 /x/${p.all.join(' ')}\n` : '')).join(''), CORE = ['herald', 'keeper', 'judges'], ALL = [...CORE, 'gateway', 'residents', 'tunnel']; let pid = 100;
  const down = () => { throw Object.assign(new TypeError('fetch failed'), { cause: { code: 'ENOTFOUND' } }); }, refused = () => { throw Object.assign(new TypeError('fetch failed'), { cause: { code: 'ECONNREFUSED' } }); };
  /** One look. `mark` = [when it was made, its text], null (none) or an error's code; `on` = what runs; `page` = does the public page open? */
  const look = async ({ mark = [NOW - 7200, 'World 4 is repaired\n'], on = CORE, page = false, mcp = refused, prev = null, first = 100, host = null, more = ['--public-host', 'play.example.test', '--mcp-env', '/mcp.env', '--supervisor', '/sup.json'] } = {}) => {
    asked.length = 0; pid = first; const file = (get) => { if (Array.isArray(mark)) return get(mark); throw Object.assign(new Error('x'), { code: mark ?? 'ENOENT' }); };
    const r = await watch(args('--no-rpc', '--ps', 'ps', '--door-closed', '/mark', ...more), w4, prev, quietIo({ now: () => clock.now, mtime: () => file((m) => m[0]),
      read: (f) => (f === '/mark' ? file((m) => m[1]) : f === '/public-host' && host !== null ? host : f === 'ps' ? runs(...on) : f === '/mcp.env' ? 'WYLLS_MCP_PUBLIC_PORT=41246\nWYLLS_MCP_PUBLIC_ORIGIN=https://mcp.example.test\n' : (() => { throw Object.assign(new Error('x'), { code: 'ENOENT' }); })()),
      fetch: async (url) => { const u = new URL(url); if (u.port === '41246') return mcp(); if (u.host.startsWith('127.')) { if (u.pathname.startsWith('/gw/') && !on.includes('gateway')) return answer(502, ''); return herald(url); } asked.push(u.host); if (!page) return down(); return u.pathname === '/public/mcp' ? answer(405, '') : u.pathname === '/h/season' ? answer(200, season) : answer(200, PAGE); } }));
    const mine = r.report.checks.filter((c) => /^(public|process|gateway|residents|mcp)\b/.test(c.key)); return { state: JSON.parse(JSON.stringify(r.state)), checks: r.report.checks, by: (k) => r.report.checks.find((c) => c.key === k), bad: mine.filter((c) => c.level !== 'OK').map((c) => `${c.level} ${c.key}`), meant: mine.filter((c) => c.meant).map((c) => c.key).sort() };
  };
  const OFF = ['gateway.answer', 'mcp.answer', 'process.gateway', 'process.residents', 'process.tunnel', 'public.mcp', 'public.page', 'residents.act'];
  const open = await look({ mark: null }); assert.deepEqual(open.bad, ['FAIL gateway.answer', 'FAIL public.page', 'FAIL mcp.answer', 'FAIL process.gateway', 'FAIL process.residents', 'FAIL process.tunnel', 'FAIL residents.act'], 'nobody said so: all of it is missed'); assert.deepEqual(open.meant, []);
  const shut = await look(); assert.deepEqual([shut.bad, shut.meant], [[], OFF]);
  assert.match(shut.by('public.page').detail, /^the door is closed on purpose since 2026-\d\d-\d\d \d\d:\d\d:\d\d JST: World 4 is repaired$/); assert.match(shut.by('public.page').ja, /わざと閉めてあります.*World 4 is repaired/); assert.match(shut.by('process.tunnel').ja, /公開用のトンネルは止まっています/);
  // no address was ever given (this Mac, before the server), an empty mark
  const bare = await look({ mark: [NOW, ''], more: [] }); assert.deepEqual([bare.bad, asked], [[], []]); assert.match(bare.by('public.page').detail, / JST$/);
  // the address stands in a file that the tunnel writes (a Mac): not written yet, or empty, is no trouble while the door is closed
  const HOSTS = ['--public-host-file', '/public-host']; for (const [host, bad] of [[null, 'FAIL public.page'], ['', 'FAIL public.page']]) { const o = { more: HOSTS, host }; assert.deepEqual([(await look(o)).bad, (await look({ ...o, mark: null, on: ALL })).bad], [[], [bad]], `${host}`); assert.deepEqual(asked, []); assert.ok((await look(o)).meant.includes('public.page')); }
  const known = await look({ more: HOSTS, host: '127.0.0.1,play.example.test\n' }); assert.deepEqual([known.bad, asked], [[], ['play.example.test']], 'an address that is there is asked: that is how a forgotten mark is found');
  // what the world needs is missed as always, and what runs is looked at as always
  assert.deepEqual((await look({ on: ['herald', 'judges'] })).bad, ['FAIL process.keeper']);
  const up = await look({ on: ALL, mcp: () => answer(502, '') }); assert.deepEqual([up.bad, up.meant], [['FAIL mcp.answer', 'WARN residents.act'], ['public.page', 'residents.act']], 'but what is wrong with the residents can wait'); assert.equal(up.by('gateway.chain').level, 'OK');
  // whatever was told before is not "over" because of the mark, and not "unknown" for ever: it is meant
  const well = await look({ mark: null, on: ALL, page: true, mcp: () => answer(405, '') }); assert.deepEqual(well.checks.map((c) => c.key).filter((k) => !shut.checks.some((c) => c.key === k) && !meant(k, shut.checks)), []); assert.ok(meant('public.cert', shut.checks) && !meant('turns.behind', shut.checks) && !meant('public.cert', open.checks));
  // it ran, it was stopped, it is started again (another number): that is no "restart"
  const rested = await look({ prev: well.state }); assert.deepEqual((await look({ mark: null, on: ALL, page: true, mcp: () => answer(405, ''), first: 200, prev: rested.state })).bad.filter((x) => /tunnel|gateway/.test(x)), []);
  assert.deepEqual((await look({ mark: 'EACCES' })).bad.filter((x) => x.includes('door')), ['WARN public.door'], 'a mark that cannot be read does not count, and that is said');
});

test('a mark "closed on purpose" that was forgotten: the page opened after it was made, so it is said, and it hides nothing any more', async () => {
  const clock = { now: NOW }, herald = heraldFetch(healthy(), clock); let state = null, door;
  /** `at` minutes after NOW: does the page open (null: something answers, but it is not the game)? `made` = the minute in which the mark was made (null: there is none). */
  const look = async (at, page, made = 0) => { clock.now = NOW + at * 60; const r = await watch(args('--no-rpc', '--public-host', 'play.example.test', '--mcp-host', 'mcp.example.test', '--door-closed', '/mark'), loadWorld('4'), state, quietIo({ now: () => clock.now, mtime: () => { if (made === null) throw Object.assign(new Error('x'), { code: 'ENOENT' }); return NOW + made * 60; }, read: () => '',
    fetch: async (url) => { const u = new URL(url); if (u.host.startsWith('127.')) return herald(url); if (page === false) throw Object.assign(new TypeError('fetch failed'), { cause: { code: 'ENOTFOUND' } }); if (page === null) return answer(200, '{"closed":true}'); return u.host === 'mcp.example.test' ? answer(405, '') : u.pathname === '/h/season' ? answer(200, season) : answer(200, PAGE); } })); state = JSON.parse(JSON.stringify(r.state)); door = r.report.checks.filter((c) => c.key.startsWith('public.')); return door.filter((c) => c.level !== 'OK').map((c) => `${c.level} ${c.key}`); };
  // the mark first, then the tunnel: half an hour for it
  assert.deepEqual([await look(0, true), await look(29, true), await look(30, false), await look(600, false)], [[], [], [], []]); assert.deepEqual(await look(601, null), [], 'an answer that is not the game is no open door');
  // it opens, and the mark is still there; then the page is lost, and that is told as for everybody else
  assert.deepEqual(await look(605, true), ['WARN public.door']); assert.deepEqual(door.filter((c) => c.meant), [], 'from this look on everything is asked again');
  const LOST = ['FAIL public.page', 'FAIL public.mcp', 'WARN public.door']; assert.deepEqual([await look(610, false), await look(615, false), await look(620, true)], [LOST, LOST, ['WARN public.door']]);
  // made anew it counts again; taken away nothing is left of it
  assert.deepEqual([await look(625, false, 623), await look(700, false, 623)], [[], []]); assert.deepEqual([await look(705, true, null), await look(710, false, null)], [[], ['FAIL public.page', 'FAIL public.mcp']]);
});

test('on a server the door is closed with the tunnel: switched off (disable) is meant, stopped is not; and what runs but is switched off is said', async () => {
  const w4 = loadWorld('4'), unit = (Id, o = {}) => Object.entries({ Id, LoadState: 'loaded', ActiveState: 'active', SubState: 'running', Result: 'success', NRestarts: '0', UnitFileState: 'enabled', ...o }).map(([k, v]) => `${k}=${v}`).join('\n'), OFF = { ActiveState: 'inactive', SubState: 'dead', UnitFileState: 'disabled' };
  const herald = heraldFetch(healthy(), { now: NOW }), look = async (states, elsewhere = false) => { const r = await watch(args('--no-rpc', '--units', 'units', '--public-host', 'play.example.test'), w4, null, quietIo({ read: () => w4.units.map((u) => unit(u.unit, states[u.key])).join('\n\n'),
    fetch: async (url) => { const u = new URL(url); if (u.host.startsWith('127.')) return herald(url); if (!elsewhere) throw Object.assign(new TypeError('fetch failed'), { cause: { code: 'ECONNRESET' } }); return u.pathname === '/h/season' ? answer(200, season) : answer(200, PAGE); } })); return { by: (k) => r.report.checks.find((c) => c.key === k), bad: r.report.checks.filter((c) => /^(service|public|gateway)\b/.test(c.key) && c.level !== 'OK').map((c) => `${c.level} ${c.key}`) }; };
  const shut = await look({ tunnel: OFF }); assert.deepEqual(shut.bad, []); assert.match(shut.by('public.page').detail, /closed on purpose: wylls-tunnel\.service is switched off/); assert.match(shut.by('public.page').ja, /トンネル/);
  assert.deepEqual((await look({ tunnel: { ...OFF, UnitFileState: 'enabled' } })).bad, ['FAIL public.page', 'FAIL service.tunnel'], 'stopped, but it comes back at the next restart: not closed on purpose');
  assert.deepEqual((await look({ tunnel: { ...OFF, ActiveState: 'failed', Result: 'exit-code' } })).bad, ['FAIL public.page', 'FAIL service.tunnel'], 'it crashed'); assert.deepEqual((await look({ tunnel: { ...OFF, Result: 'exit-code' } })).bad, ['FAIL public.page', 'FAIL service.tunnel'], 'it crashed when it was told to stop');
  // behind a closed door: the residents may rest too, a crash is a crash, and the world's own programs are missed
  assert.deepEqual((await look({ tunnel: OFF, residents: OFF, mcp: { ...OFF, UnitFileState: 'enabled' }, gateway: { ActiveState: 'failed', Result: 'exit-code' } })).bad, ['FAIL service.gateway']); assert.deepEqual((await look({ tunnel: OFF, keeper: OFF })).bad, ['FAIL service.keeper']);
  const twin = await look({ tunnel: OFF }, true); assert.deepEqual(twin.bad, ['WARN public.door']); assert.match(twin.by('public.door').detail, /another machine serves it/); assert.equal(twin.by('public.page').level, 'OK');
  const next = await look({ tunnel: { UnitFileState: 'disabled' } }); assert.deepEqual(next.bad, ['FAIL public.page', 'WARN service.tunnel']); assert.match(next.by('service.tunnel').detail, /systemctl enable wylls-tunnel\.service/);
});

test('a gateway that is up but stuck: an answer of a day that is over, no way to the chain, or the blockhash of five minutes ago', async () => {
  const clock = { now: NOW }, herald = heraldFetch(healthy(), clock);
  const look = async (over = {}, prev = null) => { const r = await watch(args('--no-rpc'), loadWorld('4'), prev, quietIo({ now: () => clock.now, fetch: async (url) => { const p = new URL(url).pathname; return over[p] ? over[p]() : herald(url); } })); const by = (k) => r.report.checks.find((c) => c.key === k); return { answer: by('gateway.answer'), chain: by('gateway.chain'), state: r.state }; };
  const JOIN = '/gw/f/sponsor/join', RELAY = '/gw/f/relay', day = (now) => ({ on: true, available: true, ...operatorDay(now) });
  const well = await look(); assert.deepEqual([well.answer.level, well.chain.level], ['OK', 'OK']);
  // a day that ended three days ago is no answer of today, with and without the hour of its end; the first seconds after midnight are
  for (const body of [day(NOW - 3 * 86400), { ...day(NOW - 3 * 86400), resetsAt: undefined }]) { const { answer: a } = await look({ [JOIN]: () => answer(200, body) }); assert.equal(a.level, 'FAIL'); assert.match(a.detail, /2026-12-18.*is over/); assert.match(a.ja, /終わった日/); }
  clock.now = operatorDay(NOW).resetsAt + 20; assert.equal((await look({ [JOIN]: () => answer(200, day(NOW)) })).answer.level, 'OK'); clock.now = NOW;
  // free starts used up: a person reads until when, not a number of seconds
  assert.match((await look({ [JOIN]: () => answer(200, { ...day(NOW), available: false }) })).answer.detail, /used up until 2026-12-22 00:00:00 JST/);
  // the chain behind it
  const refused = () => { throw Object.assign(new TypeError('x'), { name: 'TimeoutError' }); };
  for (const [r, why] of [[() => answer(502, { error: 'fetch failed' }), /HTTP 502/], [refused, /no answer in 15 s/], [() => answer(200, { feePayer: 'x' }), /no blockhash/]]) { const { answer: a, chain } = await look({ [RELAY]: r }); assert.deepEqual([a.level, chain.level], ['OK', 'FAIL']); assert.match(chain.detail, why); assert.match(chain.detail, /no order/); }
  const old = await (await herald(`http://127.0.0.1${RELAY}`)).json(), same = { [RELAY]: () => answer(200, old) };
  const first = await look(same); assert.equal(first.chain.level, 'OK', 'one look cannot tell');
  clock.now += 30; assert.equal((await look(same, first.state)).chain.level, 'OK', 'nor two at once, by hand');
  clock.now += 270; const second = await look(same, first.state); assert.equal(second.chain.level, 'FAIL'); assert.match(second.chain.detail, /same blockhash as 5 min ago/);
  clock.now += 300; const third = await look(same, second.state); assert.match(third.chain.detail, /same blockhash as 10 min ago/);
  assert.equal((await look({}, third.state)).chain.level, 'OK');
  // no door, no question behind it
  assert.equal((await look({ [JOIN]: () => answer(502, 'x') })).chain, undefined);
});

test('the MCP server is asked on this machine too: on a Mac nothing else says that it has died', async () => {
  const herald = heraldFetch(healthy(), { now: NOW }), asked = [];
  const look = async (text, mcp = () => answer(405, '')) => { asked.length = 0; const { report } = await watch(args('--no-rpc', '--mcp-env', '/mcp.env'), loadWorld('4'), null, quietIo({ read: () => text, fetch: async (url) => { const u = new URL(url); if (u.pathname === '/public/mcp') { asked.push(u.host); return u.port ? mcp() : answer(405, ''); } return herald(url); } })); return { by: (k) => report.checks.find((c) => c.key === k), checks: report.checks }; };
  const env = (origin, port = 'WYLLS_MCP_PUBLIC_PORT=41246\n') => `${port}WYLLS_MCP_PUBLIC_ORIGIN=${origin}\n`, open = env('https://mcp.example.test');
  assert.deepEqual([(await look(open)).by('mcp.answer').level, asked], ['OK', ['127.0.0.1:41246', 'mcp.example.test']]);
  // dead, or another program has its port: said once, and not a second time by way of the public address
  const refused = () => { throw Object.assign(new TypeError('fetch failed'), { cause: { code: 'ECONNREFUSED' } }); };
  for (const [mcp, why] of [[refused, /nothing listens there/], [() => answer(200, PAGE), /not the one expected/], [() => answer(502, ''), /HTTP 502/]]) {
    const r = await look(open, mcp); assert.equal(r.by('mcp.answer').level, 'FAIL'); assert.match(r.by('mcp.answer').detail, why); assert.match(r.by('mcp.answer').ja, /AI/); assert.deepEqual([r.by('public.mcp'), asked], [undefined, ['127.0.0.1:41246']]);
    assert.ok(hidden('public.mcp', r.checks) && hidden('public.mcp-cert', r.checks), 'a public address that was dead before is not "over" now');
  }
  // the settings of a Mac name no public address (mcp.example.invalid): the server itself is asked, no name is looked up, nothing is wrong
  const alone = await look(env('https://mcp.example.invalid')); assert.deepEqual([alone.by('mcp.answer').level, alone.by('public.mcp'), asked], ['OK', undefined, ['127.0.0.1:41246']]); assert.match(alone.by('mcp.answer').detail, /no public address/);
  // no port in the file: none is guessed
  const plain = await look(env('https://mcp.example.test', '')); assert.deepEqual([plain.by('mcp.answer'), plain.by('public.mcp').level, asked], [undefined, 'OK', ['mcp.example.test']]);
  // one lost answer is no alarm
  const report = (await look(open, refused)); const once = decide({ blind: false, checks: report.checks.filter((c) => c.key.startsWith('mcp')) }, {}, NOW); assert.deepEqual(once.items, []);
  assert.deepEqual(decide({ blind: false, checks: report.checks.filter((c) => c.key.startsWith('mcp')) }, once.mem, NOW + 300).items.map((i) => [i.kind, i.key]), [['fail', 'mcp.answer']]);
});

test('the public address from a file (a quick tunnel changes its name): read every run; empty or missing is a FAIL, not a skip', async () => {
  const w = healthy(), clock = { now: NOW };
  const herald = heraldFetch(w, clock);
  const run = async (read) => { const asked = []; const r = await watch(args('--no-rpc', '--public-host-file', '/host', '--mcp-env', '/mcp.env'), loadWorld('4'), null, quietIo({ read, fetch: async (url) => { const u = new URL(url); if (u.host.startsWith('127.')) return herald(url); asked.push(u.host); return u.pathname === '/public/mcp' ? answer(405, '') : u.pathname === '/h/season' ? answer(200, season) : answer(200, PAGE); } })); return { asked, checks: r.report.checks }; };
  const ok = await run((f) => (f === '/host' ? 'https://quick.example.test/\n' : 'A=1\nWYLLS_MCP_PUBLIC_ORIGIN=https://mcp.example.test\n'));
  assert.deepEqual([...new Set(ok.asked)].sort(), ['mcp.example.test', 'quick.example.test']);
  assert.equal(level(ok.checks, 'public.page'), 'OK');
  const missing = await run(() => { throw Object.assign(new Error('no'), { code: 'ENOENT' }); });
  assert.deepEqual([level(missing.checks, 'public.page'), level(missing.checks, 'public.mcp')], ['FAIL', 'FAIL']);
  assert.equal(level((await run(() => '\n')).checks, 'public.page'), 'FAIL');
  // the running worlds' own files hold the herald's list: this machine first, then the public name
  const list4 = await run((f) => (f === '/host' ? '127.0.0.1,quick.example.test\n' : ''));
  assert.deepEqual([[...new Set(list4.asked)], level(list4.checks, 'public.page')], [['quick.example.test'], 'OK']);
  assert.deepEqual(['a.example', 'https://a.example:8443/x', 'localhost, a.example b.example', '127.0.0.1', '127.0.0.1,localhost', '[::1]', ''].map(publicName), ['a.example', 'a.example', 'a.example', '', '', '', '']);
  for (const list of [ok.checks, missing.checks]) assert.equal(new Set(list.map((c) => c.key)).size, list.length, 'one line per key');
});

test('a service that dies again and again and always comes back: said from the third time in a day, forgotten a day after the last', () => {
  const unit = { key: 'keeper', unit: 'wylls-keeper.service', ja: 'k' }; let rec = null;
  const look = (n, now) => { const r = serviceCheck({ spec: unit, units: [{ Id: unit.unit, LoadState: 'loaded', ActiveState: 'active', SubState: 'running', Result: 'success', NRestarts: String(n) }], prev: rec, now }); rec = r.rec; return r.check; };
  assert.equal(look(7, NOW).level, 'OK', 'what it did before the first look has no time');
  // one death every 40 minutes: too seldom to be dying again and again, and it always comes back
  assert.deepEqual([8, 9, 10].map((n, i) => look(n, NOW + (i + 1) * 2400).level), ['OK', 'OK', 'WARN']);
  const c = look(12, NOW + 4 * 2400); assert.match(c.detail, /wylls-keeper\.service active, but it died and was started again 5 times in 24 h/); assert.match(c.ja, /24時間に5回/);
  assert.equal(look(12, NOW + 12 * 3600).level, 'WARN'); assert.equal(look(12, NOW + 26 * 3600).level, 'OK');
  // a person starts it anew: the count begins at 0 again, and that is no death
  assert.deepEqual([look(0, NOW + 27 * 3600).level, look(1, NOW + 28 * 3600).level, rec.at.length], ['OK', 'OK', 1]);
});

test('a wrong clock of this machine is said first of all: every "minutes late" below it is counted with that clock', async () => {
  assert.deepEqual([[0, 0], [59, 0], [60, 1], [-60, 1], [299, 1], [300, 2], [-3600, 2]].map(([d]) => ['OK', 'WARN', 'FAIL'].indexOf(clockCheck({ own: NOW + d, outside: NOW }).level)), [0, 0, 1, 1, 1, 2, 2]);
  assert.equal(clockCheck({ own: NOW, outside: null }), null, 'nobody said the time');
  const w = healthy(), look = async (off) => { const clock = { now: NOW }, chain = chainFetch(w, clock, { sol: () => [9, 9, 9, 9] }), herald = heraldFetch(w, clock);
    return (await watch(args('--wallets', '/w.json'), loadWorld('4'), null, quietIo({ now: () => NOW + off, read: () => JSON.stringify({ keeper: [WALLET('A')] }), fetch: async (u, i) => { if (u.startsWith('http://127.')) return herald(u); const a = await chain(u, i); a.headers.set('date', new Date(NOW * 1000).toUTCString()); return a; } }))).report.checks; };
  assert.equal(level(await look(2), 'clock'), 'OK');
  const ahead = await look(3600); assert.deepEqual([ahead[0].key, ahead[0].level], ['clock', 'FAIL']); assert.match(ahead[0].detail, /60 min ahead/); assert.match(ahead[0].ja, /60分進んでいます/);
  assert.match((await look(-3600))[0].ja, /60分遅れています/);
});

test('the herald answers with a page that is not JSON, or refuses every read: that is said, not "HTTP 200"; no late turn is no cause to look for', async () => {
  const w = healthy(), clock = { now: NOW }, herald = heraldFetch(w, clock), io = (season) => quietIo({ fetch: async (u, i) => (!u.startsWith('http://127.') ? chainFetch(w, clock)(u, i) : season && u.endsWith('/h/season') ? answer(200, PAGE) : herald(u)) });
  const r = (await watch(args(), loadWorld('4'), null, io(true))).report.checks; assert.match(r.find((c) => c.key === 'herald.answer').detail, /does not answer: its answer is not the one expected/);
  assert.equal(level((await watch(args(), loadWorld('4'), null, io(false))).report.checks, 'turns.cause'), 'OK');
  // (a damaged archive: the herald stays up for the page alone and refuses every read. Its own word for it is what one looks for in its log)
  const refusing = quietIo({ fetch: async (u, i) => (!u.startsWith('http://127.') ? chainFetch(w, clock)(u, i) : new URL(u).pathname.startsWith('/h/') ? answer(503, { ok: false, code: 'ArchiveRefused' }) : herald(u)) });
  const down = (await watch(args(), loadWorld('4'), null, refusing)).report.checks.find((c) => c.key === 'herald.answer');
  assert.equal(down.level, 'FAIL'); assert.match(down.detail, /does not answer: HTTP 503 \(ArchiveRefused\)$/); assert.match(down.ja, /HTTP 503（ArchiveRefused）$/);
});

test('the players\' door: a dead gateway is a FAIL; free starts off or used up are said', async () => {
  const w = healthy(), clock = { now: NOW };
  const herald = heraldFetch(w, clock);
  const door = async (r) => (await watch(args('--no-rpc'), loadWorld('4'), null, quietIo({ fetch: async (url) => (new URL(url).pathname === '/gw/f/sponsor/join' ? r() : herald(url)) }))).report.checks.find((c) => c.key === 'gateway.answer');
  assert.equal((await door(() => answer(200, { on: true, available: true }))).level, 'OK');
  assert.equal((await door(() => answer(502, 'Bad gateway'))).level, 'FAIL');
  assert.equal((await door(() => { throw Object.assign(new TypeError('x'), { cause: { code: 'ECONNREFUSED' } }); })).level, 'FAIL');
  assert.equal((await door(() => answer(200, { on: false }))).level, 'WARN');
  assert.match((await door(() => answer(200, { on: true, available: false, resetsAt: '2026-12-21T15:00:00Z' }))).detail, /used up until 2026-12-21/);
});

test('refused RPC calls: the summed lines count by their number, a rate decides, a rotated log starts again', () => {
  assert.equal(countRefusals('fclient rpc: getAccountInfo throttled (429) x7 since the last line; it alone waits 500 ms\nServer responded with 429 Too Many Requests.  Retrying after 500ms delay...\nrpc: HTTP 429\nport 4290\nok\n'), 9);
  assert.equal(countRefusals('settled 0,3 bell 429\n429 provinces\n{"code": 4290}\n'), 0, 'turn 429 is a turn like any other');
  const r = (n, s) => refusalsCheck({ counts: { gateway: n }, seconds: s }).level;
  assert.deepEqual([r(9, 300), r(10, 300), r(9999, null)], ['OK', 'WARN', 'OK'], '108 and 120 an hour; a first look has no rate yet');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ww-log-'));
  try {
    const f = path.join(dir, 'a.log');
    fs.writeFileSync(f, 'old 429\n');
    const a = logGrowth(f, null);
    assert.equal(a.text, '', 'the past is not counted');
    fs.appendFileSync(f, 'new 429\n');
    const b = logGrowth(f, a.rec);
    assert.equal(b.text, 'new 429\n');
    fs.writeFileSync(f, 'cut\n');
    assert.equal(logGrowth(f, b.rec).text, 'cut\n');
    fs.renameSync(f, `${f}.1`); fs.writeFileSync(f, 'fresh file, longer than before\n');
    assert.equal(logGrowth(f, b.rec).text, 'fresh file, longer than before\n');
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test('refused RPC calls on a server: root hands over the words only; a journal that could not be read is said, not counted as none', async () => {
  const look = async (text) => (await watch(args('--no-rpc', '--refusals', 'refusals.txt'), loadWorld('4'), null, quietIo({ fetch: heraldFetch(healthy(), { now: NOW }), read: (f) => { if (f !== 'refusals.txt') throw Object.assign(new Error('x'), { code: 'ENOENT' }); if (text === null) throw Object.assign(new Error('x'), { code: 'ENOENT' }); return text; } }))).report.checks.filter((c) => c.key.startsWith('rpc.refusals')).map((c) => `${c.level} ${c.key} ${c.detail}`);
  assert.match((await look('seconds 300\nherald\ngateway\nkeeper\n'))[0], /^OK rpc\.refusals 0 RPC calls refused/);
  assert.match((await look('seconds 300\nherald\nherald (429) x4\nherald (429) x4\ngateway\ngateway 429 Too Many\nkeeper\n'))[0], /^OK rpc\.refusals 108 .*: herald 96, gateway 12 /);
  assert.match((await look('seconds 300\nherald\nherald (429) x10\n'))[0], /^WARN rpc\.refusals 120 /);
  assert.match((await look('herald\ngateway\n'))[0], /^WARN rpc\.refusals\.read the journal could not be read/);
  assert.match((await look(null))[0], /^WARN rpc\.refusals\.read cannot read refusals\.txt/);
});

test('the residents: quiet for hours is not "running"; a pause at the daily limit is not quiet', () => {
  const s = (fleet, over = {}) => ({ schema: 'wylls-ai-supervisor-health-v1', updatedAt: new Date(NOW * 1000).toISOString(), operatorDay: 'd1', operatorDayEndsAt: 'midnight', residents: [], fleet: { totalResidents: 6, running: 6, pausedCap: 0, haltedFatal: 0, fleetCapHit: null, totalSendsToday: 10, ...fleet }, ...over });
  const r = (summary, prev = null) => residentsCheck({ summary, prev, now: NOW }).check.level;
  const off = (stopped, disabled, ago = 0) => r({ schema: 'wylls-ai-supervisor-health-v1', updatedAt: new Date((NOW - ago) * 1000).toISOString(), operatorDay: 'd', fleet: { totalResidents: 3, running: 0, pausedCap: 0, haltedFatal: 0, stopped, disabled, totalSendsToday: 0 } });
  assert.deepEqual([off(3, 0), off(2, 1), off(1, 1), off(0, 3), off(3, 0, 3600)], ['WARN', 'WARN', 'FAIL', 'FAIL', 'FAIL'], 'halted on purpose is said, not alarmed; a supervisor that is gone is');
  const quiet = (min) => ({ day: 'd1', sends: 10, movedAt: NOW - min * 60 });
  assert.deepEqual([r(s({}), quiet(119)), r(s({}), quiet(120)), r(s({}), quiet(240)), r(s({ totalSendsToday: 11 }), quiet(900))], ['OK', 'WARN', 'FAIL', 'OK']);
  // midnight sets the counter back to 0: that is not an order
  assert.equal(r(s({ totalSendsToday: 0 }, { operatorDay: 'd2' }), quiet(240)), 'FAIL');
  assert.equal(r(s({ fleetCapHit: 'sends' }), quiet(900)), 'OK');
  assert.equal(r(s({ running: 0, pausedCap: 6 }), quiet(900)), 'OK');
  assert.equal(r(s({ running: 0 })), 'FAIL');
  assert.equal(r(s({ haltedFatal: 1 })), 'FAIL');
  // HALT in the folder of one alone: a person's wish as well. The report names it, nobody is told; all of them stopped that way is as the one file for all
  const one = residentsCheck({ summary: s({ running: 5, haltedOperator: 1 }, { residents: [{ id: 'n-0', state: 'running' }, { id: 'n-4', state: 'halted_operator', lastReason: 'halted-by-operator' }] }), now: NOW }).check;
  assert.equal(one.level, 'OK'); assert.match(one.detail, /^5\/6 running, 10 orders today, 1 halted on purpose \(n-4\); last order/);
  assert.deepEqual([{ haltedOperator: 6 }, { haltedOperator: 4, disabled: 2 }, { haltedOperator: 1, stopped: 5 }, { haltedOperator: 5 }].map((f) => r(s({ running: 0, ...f }), quiet(900))), ['WARN', 'WARN', 'WARN', 'FAIL']);
  // who, and why: from "one gave up" alone nobody knows where to look
  const gone = (...why) => { const { check: c } = residentsCheck({ summary: s({ haltedFatal: why.length }, { residents: [{ id: 'n-0', state: 'running', lastReason: 'exit_1' }, ...why.map((lastReason, i) => ({ id: `n-${i + 1}`, state: 'halted_fatal', lastReason }))] }), now: NOW }); assert.equal(c.level, 'FAIL'); return c; };
  assert.match(gone('max-turns').detail, /1 gave up .*\(n-1: max-turns\)/); assert.match(gone('max-turns').ja, /AI住民1人が停止し、人の手が必要です（n-1: .*判断の回数を使い切りました。起動し直しても動きません）/); assert.doesNotMatch(gone('max-turns').ja, /n-0/);
  assert.match(gone('exit_1', 'max-turns').ja, /AI住民2人.*（n-1: exit_1, n-2: .*使い切/); assert.doesNotMatch(gone('exit_1').ja, /使い切/); assert.match(gone(null).ja, /（n-1: \?）/); assert.match(gone('x'.repeat(500)).ja, /（n-1: x{80}）/);
  assert.equal(residentsCheck({ summary: s({ haltedFatal: 1 }), now: NOW }).check.ja, 'AI住民1人が停止し、人の手が必要です', 'a file that names nobody');
  assert.equal(r(s({}, { updatedAt: new Date((NOW - 660) * 1000).toISOString() })), 'FAIL');
  assert.equal(r(null), 'FAIL');
  assert.equal(r({ schema: 'other' }), 'FAIL');
});

test('AI residents that stopped for good: an alarm while players can come in, a quiet line of its own while the door is closed', async () => {
  const fleet = (haltedFatal, more = {}) => JSON.stringify({ schema: 'wylls-ai-supervisor-health-v1', updatedAt: new Date(NOW * 1000).toISOString(), operatorDay: 'd1', operatorDayEndsAt: 'midnight', fleet: { totalResidents: 6, running: 6 - haltedFatal, pausedCap: 0, haltedFatal, disabled: 0, stopped: 0, totalSendsToday: 9, ...more }, residents: haltedFatal ? [{ id: 'n-4', state: 'halted_fatal', lastReason: 'max-turns' }] : [] });
  const herald = heraldFetch(healthy(), { now: NOW }), look = async (file, shut, prev = null) => (await watch(args('--no-rpc', '--supervisor', '/s.json', '--door-closed', '/mark'), loadWorld('4'), prev, quietIo({ fetch: herald, mtime: () => { if (shut) return NOW - 7200; throw Object.assign(new Error('x'), { code: 'ENOENT' }); }, read: (f) => (f === '/mark' ? 'repaired' : file) }))).report.checks.find((c) => c.key === 'residents.act');
  const open = await look(fleet(1), false), shut = await look(fleet(1), true); assert.deepEqual([open.level, open.meant, shut.level, shut.meant], ['FAIL', undefined, 'WARN', true]);
  // the same words, and until when it can wait
  for (const l of ['detail', 'ja']) assert.ok(shut[l].startsWith(open[l]) && shut[l].length > open[l].length, shut[l]); assert.match(shut.detail, /before the door opens/); assert.match(shut.ja, /入口を開ける前に/); assert.equal(shut.en, undefined);
  // whatever it is: no file, nobody acts, no order for hours, all halted; and what is well stays well
  for (const [file, prev] of [['', null], [fleet(0, { running: 0 }), null], [fleet(0), { at: NOW - 300, residents: { day: 'd1', sends: 9, movedAt: NOW - 300 * 60 } }]]) assert.deepEqual([(await look(file, false, prev)).level, (await look(file, true, prev)).level], ['FAIL', 'WARN'], file);
  const halted = fleet(0, { running: 0, stopped: 6 }), rest = await look(halted, true); assert.deepEqual([rest.level, rest.meant, rest.ja], ['WARN', true, (await look(halted, false)).ja], 'halted on purpose: nothing to put right');
  const well = await look(fleet(0), true); assert.deepEqual([well.level, well.meant], ['OK', undefined]);
});

test('the wallet that pays the players\' fees is dry: an alarm while players can come in, a quiet line of its own while the door is closed; the keeper\'s own are missed as always', async () => {
  const w = healthy(), clock = { now: NOW }, herald = heraldFetch(w, clock), [K, R] = ['A', 'B'].map(WALLET);
  /** One look. `sol` = what is in the keeper's wallet and in this one. */
  const look = async (shut, sol, file = { keeper: [K], relay: [R] }) => { const r = await watch(args('--wallets', '/w.json', '--door-closed', '/mark'), loadWorld('4'), null, quietIo({ mtime: () => { if (shut) return NOW - 7200; throw Object.assign(new Error('x'), { code: 'ENOENT' }); }, read: (f) => (f === '/mark' ? 'repaired' : JSON.stringify(file)),
    fetch: async (u, i) => { if (u.startsWith('http://127.')) return herald(u); const q = JSON.parse(i.body); return q.method === 'getBalance' ? answer(200, { jsonrpc: '2.0', id: 1, result: { value: sol[[K, R].indexOf(q.params[0])] * 1e9 } }) : chainFetch(w, clock)(u, i); } })); return (k) => r.report.checks.find((c) => c.key === k); };
  const open = (await look(false, [40, 0.1]))('funds.relay'), shut = (await look(true, [40, 0.1]))('funds.relay'); assert.deepEqual([open.level, open.meant, shut.level, shut.meant], ['FAIL', undefined, 'WARN', true]);
  // the same words, and until when it can wait; also in the text that leaves this machine, which names no amount
  for (const l of ['detail', 'ja', 'en']) assert.ok(shut[l].startsWith(open[l]) && shut[l].length > open[l].length, `${l}: ${shut[l]}`); assert.match(shut.en, /before the door opens/); assert.match(shut.ja, /入口を開ける前に/); assert.doesNotMatch(shut.en + shut.ja, /SOL/);
  assert.equal((await look(true, [0.05, 9]))('funds.keeper').level, 'FAIL', 'the turns need that one'); const well = (await look(true, [40, 9]))('funds.relay'); assert.deepEqual([well.level, well.meant], ['OK', undefined]);
  const none = await Promise.all([false, true].map(async (s) => (await look(s, [40], { keeper: [K] }))('funds.relay'))); assert.deepEqual(none.map((c) => [c.level, c.ja]), Array(2).fill(['WARN', none[0].ja]), 'not listed: a hole in the watch, said as always');
});

test('a program that is left out here by choice (--without) is not missed, and what was told of it before is dropped without a word', async () => {
  const w4 = loadWorld('4'), herald = heraldFetch(healthy(), { now: NOW }), KEYS = ['process.residents', 'service.residents', 'residents.act'];
  const unit = (Id) => Object.entries({ Id, LoadState: 'loaded', ActiveState: 'active', SubState: 'running', Result: 'success', NRestarts: '0' }).map(([k, v]) => `${k}=${v}`).join('\n');
  /** One look: all runs, the residents' supervisor only when it has a number (`pid`). */
  const look = async (more, { pid = null, prev = null } = {}) => { const files = { '/mark': 'repaired', ps: w4.processes.map((p, i) => (p.key !== 'residents' ? ` ${100 + i} 01:00:00 /x/${p.all.join(' ')}\n` : pid ? ` ${pid} 01:00:00 /x/${p.all.join(' ')}\n` : '')).join(''), units: w4.units.filter((u) => u.key !== 'residents' || pid).map((u) => unit(u.unit)).join('\n\n'), fleet: '{}' };
    const r = await watch(args('--no-rpc', '--ps', 'ps', '--units', 'units', ...more), w4, prev, quietIo({ fetch: herald, read: (f) => files[f], mtime: () => NOW - 7200 })), by = (k) => r.report.checks.find((c) => c.key === k);
    return { state: JSON.parse(JSON.stringify(r.state)), checks: r.report.checks, by, levels: KEYS.map((k) => by(k)?.level), others: r.report.checks.filter((c) => /^(process|service|gateway|residents)\./.test(c.key) && !KEYS.includes(c.key) && c.level !== 'OK').map((c) => c.key) }; };
  const FLEET = ['--supervisor', 'fleet'], LEFT = ['--without', 'residents'];
  assert.deepEqual((await look(FLEET)).levels, ['FAIL', 'FAIL', 'FAIL'], 'nobody said so: it is missed');
  // left out: whether or not its file is still named; and behind a closed door also when it runs all the same
  for (const [more, o] of [[[...FLEET, ...LEFT], {}], [LEFT, {}], [[...FLEET, ...LEFT, '--door-closed', '/mark'], { pid: 200 }]]) { const r = await look(more, o); assert.deepEqual([r.levels, r.others], [['OK', 'OK', 'OK'], []]); assert.deepEqual(KEYS.map((k) => /before the door opens/.test(r.by(k).detail) && /入口を開ける前に/.test(r.by(k).ja)), [!!o.pid, !!o.pid, false]); for (const k of KEYS) { assert.equal(r.by(k).meant, true, k); assert.match(r.by(k).detail, /by choice \(--without\)/); assert.match(r.by(k).ja, /見張りから外してあります/); }
    const told = { open: Object.fromEntries(KEYS.map((k) => [k, { since: NOW - 7200, runs: 9, told: NOW - 7200, gone: 0, detail: 'd', ja: 'j' }])), warned: {} }, d = decide({ checks: r.checks }, told, NOW); assert.deepEqual([d.items.filter((i) => KEYS.includes(i.key)), KEYS.filter((k) => d.mem.open[k])], [[], []], 'taken out is not mended'); }
  // somebody has started it again, and the watch still runs with the old settings: nobody would hear that it stops. That is told, once, and is gone when it is put back
  const again = await look(LEFT, { pid: 200 }), noon = Date.UTC(2026, 11, 26, 3) / 1000, heard = []; let mem = null; assert.deepEqual([again.levels, again.others], [['WARN', 'WARN', 'OK'], []]);
  for (const k of KEYS.slice(0, 2)) { assert.match(again.by(k).detail, /runs, but it is left out here \(--without\): when it stops, nobody is told\. Put it back/); assert.match(again.by(k).ja, /動いていますが、見張りから外したままです。止まっても、だれにも知らせが来ません/); }
  for (const [i, r] of [...Array(5).fill(again), ...Array(3).fill(await look([], { pid: 200 }))].entries()) { const d = decide({ checks: r.checks }, mem, noon + i * 300); mem = settle(d.mem, d.items, noon + i * 300); heard.push(...d.items.filter((x) => KEYS.includes(x.key)).map((x) => `${i} ${x.kind} ${x.key}`)); } assert.deepEqual(heard, ['2 warn process.residents', '2 warn service.residents']);
  // on a server: installed, left out, and not running. That is as it should be
  { const units = `${unit('wylls-herald.service')}\n\n${unit('wylls-ai-supervisor.service').replace('ActiveState=active', 'ActiveState=inactive').replace('SubState=running', 'SubState=dead')}`, r = await watch(args('--no-rpc', '--units', 'units', ...LEFT), w4, null, quietIo({ fetch: herald, read: () => units })), c = r.report.checks.find((x) => x.key === 'service.residents'); assert.deepEqual([c.level, c.meant], ['OK', true]); assert.doesNotMatch(c.detail, /It runs/); }
  // it comes back, under another number: that is no "restart"
  const ran = await look([], { pid: 200 }), out = await look(LEFT, { prev: ran.state }); assert.equal((await look([], { pid: 300, prev: ran.state })).by('process.residents').level, 'WARN'); assert.equal((await look([], { pid: 300, prev: out.state })).by('process.residents').level, 'OK');
  // several of them; a name that this world does not have would only seem to be left out
  assert.deepEqual(args(...LEFT, '--without', 'tunnel').without, ['residents', 'tunnel']); assert.throws(() => args('--without'), /needs a value/); await assert.rejects(look(['--without', 'resident']), /--without resident: World 4 has no such program \(it has: herald, .*residents/);
});

test('an AI resident that waits for its next start for two hours is told, although the others act', () => {
  let sends = 0, now = NOW, prev = null;
  /** One look, five minutes after the last. `n4` = [its state, how it ended last]. */
  const look = (n4, fleet = {}) => { now += 300; const r = residentsCheck({ prev, now, summary: { schema: 'wylls-ai-supervisor-health-v1', updatedAt: new Date(now * 1000).toISOString(), operatorDay: 'd1', fleet: { totalResidents: 6, running: 5, pausedCap: 0, haltedFatal: 0, totalSendsToday: sends += 1, ...fleet }, residents: [{ id: 'n-0', state: 'running', lastReason: 'exit_1' }, { id: 'n-4', state: n4[0], lastReason: n4[1] ?? null }] } }); prev = JSON.parse(JSON.stringify(r.rec)); return r.check; };
  const looks = (n, ...a) => Array.from({ length: n }, () => look(...a).level), WAITS = ['backing_off', 'RateLimited'], RUNS = ['running', 'RateLimited'];
  // between two starts it runs for a moment: that is no end of it. Two looks in a row are
  assert.deepEqual([...new Set([...looks(12, WAITS), ...looks(1, RUNS), ...looks(11, WAITS)])], ['OK']);
  const c = look(WAITS); assert.equal(c.level, 'WARN'); assert.match(c.detail, /5\/6 running, .*; 1 has not run for 2 h \(n-4: RateLimited\)$/); assert.match(c.ja, /AI住民1人が、2時間前から動いていません（n-4: RateLimited）/); assert.doesNotMatch(c.detail + c.ja, /n-0/);
  assert.deepEqual([looks(1, RUNS), looks(1, WAITS), looks(2, RUNS), looks(1, WAITS)], [['OK'], ['WARN'], ['OK', 'OK'], ['OK']]);
  // it has sent all it may today, or a person switched it off: that is meant so
  prev = null; assert.deepEqual([...new Set([...looks(40, ['backing_off', 'DailyCapReached']), ...looks(40, ['disabled'], { disabled: 1 })])], ['OK']);
  // two short waits hours apart are no long one; and what is worse goes first
  assert.deepEqual([...looks(3, WAITS), ...looks(30, RUNS), ...looks(3, WAITS)].filter((l) => l !== 'OK'), []); looks(30, WAITS); assert.equal(look(WAITS, { haltedFatal: 1 }).level, 'FAIL');
  looks(49, WAITS, { totalSendsToday: 7 }); const none = look(WAITS, { totalSendsToday: 7 }); assert.equal(none.level, 'FAIL', 'no order of anybody for four hours'); assert.match(none.detail, /last order \d+ min ago/);
});

test('what is started again for ever (the keeper): who hears of it when it dies again and again, and that it is over', () => {
  const unit = fs.readFileSync(path.join(DEVNET, 'production/systemd/wylls-keeper.service'), 'utf8'), [sec, steps, most] = ['RestartSec', 'RestartSteps', 'RestartMaxDelaySec'].map((k) => Number(new RegExp(`^${k}=(\\d+)$`, 'm').exec(unit)[1]));
  /** The pause before its k-th start (systemd.service(5), RestartSteps=). */
  const pause = (k) => (k <= 1 ? sec : k > steps ? most : sec * (most / sec) ** ((k - 1) / steps)), spec = { key: 'keeper', unit: 'wylls-keeper.service', ja: 'k' };
  /** It dies in minute 10 and lives `lives` seconds after each start, until `mended` (seconds; `byHand`: a person starts it then). Looks every 5 minutes → 'minute kind' of all that is told. `n`: how often it had died before */
  const told = (lives, { mended = Infinity, byHand = false, hours = 5, from = Date.UTC(2026, 11, 26, 0) / 1000, n = 0, say = [] } = {}) => {
    const was = [[0, 'active', n]]; let rec = null, mem = null; const out = [];
    for (let t = 610; t < hours * 3600;) {
      was.push([t, 'activating', n]); const next = t + pause(n + 1);
      if (byHand && next > mended) { was.push([mended, 'active', 0]); break; }
      was.push([next, 'active', ++n]); if (next > mended) break; t = next + lives;
    }
    for (let s = 0; s <= hours * 3600; s += 300) {
      const [, state, count] = was.findLast(([since]) => since <= s), up = state === 'active';
      const r = serviceCheck({ spec, units: [{ Id: spec.unit, LoadState: 'loaded', ActiveState: state, SubState: up ? 'running' : 'auto-restart', Result: up ? 'success' : 'exit-code', NRestarts: String(count) }], prev: rec, now: from + s }); rec = JSON.parse(JSON.stringify(r.rec));
      const d = decide({ checks: [r.check] }, mem, from + s); mem = settle(d.mem, d.items, from + s); for (const i of d.items) { out.push(`${s / 60} ${i.kind}`); say.push(i); }
    }
    return out;
  }, night = Date.UTC(2026, 11, 26, 14) / 1000, words = [];
  assert.deepEqual(told(2, { say: words }), ['20 fail']); assert.match(words[0].detail, /^wylls-keeper\.service dies again and again: \d+ times within an hour/); assert.match(words[0].ja, /^kが、落ちては起動し直すことを繰り返しています（1時間に\d+回）$/);
  // one word, whatever its rhythm, by day and by night; no "over" in between
  for (const lives of [40, 180, 300, 600]) for (const from of [undefined, night]) { const l = told(lives, { from }); assert.equal(l.filter((x) => !x.endsWith('warn')).length, 1, `${lives} s: ${l}`); const m = parseInt(l.find((x) => x.endsWith('fail')), 10); assert.ok(m <= 70, `${lives} s: ${l}`); }
  // … also when only every second look sees a death: over 45 minutes after the last one, not a day later
  for (const lives of [40, 300, 600]) { const l = told(lives, { mended: 7200, from: night }); assert.deepEqual(l.map((x) => x.split(' ')[1]), ['fail', 'over'], `${lives} s: ${l}`); const m = parseInt(l[1], 10); assert.ok(m >= 150 && m <= 185, `${lives} s: ${l}`); }
  // four deaths within an hour begin it; from then on the pauses are longer, and one that lives for a quarter of an hour dies three times an hour or less. It goes on all the same: never "over"
  for (const lives of [840, 900, 960, 1020, 1080]) for (const from of [undefined, night]) { const l = told(lives, { from, hours: 14 }).filter((x) => !x.endsWith('warn')); assert.deepEqual(l.map((x) => x.split(' ')[1]), ['fail', 'still', 'still'], `${lives} s: ${l}`); }
  // every 20 minutes: most turns are settled in between. A warning, by day
  assert.deepEqual([told(1200).map((x) => x.split(' ')[1]), told(1200, { from: night })], [['warn'], []]);
  // a hiccup of a minute, and one death after a good year, when the pause is the longest: nobody is woken
  assert.deepEqual([told(2, { mended: 650, from: night }), told(2, { mended: 611, n: 40, from: night }), told(2, { mended: 611, n: 40 })], [[], [], []]);
  // it comes back by itself: over once nothing has died for 45 minutes. A person has started it: over at the second look
  const self = told(2, { mended: 7200 }), hand = told(2, { mended: 7200, byHand: true }); assert.deepEqual([self, hand].map((l) => l.map((x) => x.split(' ')[1])), [['fail', 'over'], ['fail', 'over']]);
  assert.ok(parseInt(self[1], 10) <= 185, self[1]); assert.equal(hand[1], '125 over');
  // stopped by a person in the middle of it: it is not running, that is all
  const one = (o, prev) => serviceCheck({ spec, units: [{ Id: spec.unit, LoadState: 'loaded', ActiveState: 'active', SubState: 'running', Result: 'success', NRestarts: '9', ...o }], prev, now: NOW }), loop = { n: 9, at: Array(9).fill(NOW - 60), loop: 3 };
  assert.match(one({}, loop).check.detail, /again and again/); assert.match(one({ ActiveState: 'inactive', SubState: 'dead' }, loop).check.detail, /is inactive\/dead/); assert.equal(one({ ActiveState: 'inactive', SubState: 'dead' }, loop).rec.loop, 0);
  // the number is the one of the hour before its last death; and a single death, seen while it waits for its next start, is no alarm
  assert.match(one({}, { n: 9, at: [4000, 3000, 2000, 600].map((s) => NOW - s), loop: 2 }).check.ja, /1時間に4回/);
  const w = one({ ActiveState: 'activating', SubState: 'auto-restart', Result: 'exit-code' }, { n: 9, at: [], loop: 0 }).check; assert.deepEqual([w.level, /died \(exit-code\); systemd starts it again/.test(w.detail)], ['WARN', true]);
});

test('on a Mac only the process number shows it: another one at look after look is an alarm; a person who starts a program a few times is not', async () => {
  const spec = { key: 'keeper', label: 'keeper', ja: 'k', all: ['frontier-keeper'] };
  /** One pid a look (0: none) → 'look kind' of what is told, at night. */
  const told = (pids) => { let rec = null, mem = null; const out = []; pids.forEach((pid, i) => { const now = Date.UTC(2026, 11, 26, 14) / 1000 + i * 300, r = processCheck({ spec, procs: pid ? [{ pid, cmd: '/x/frontier-keeper' }] : [], prev: rec, now }); rec = r.rec && JSON.parse(JSON.stringify(r.rec)); const d = decide({ checks: [r.check] }, mem, now); mem = settle(d.mem, d.items, now); for (const k of d.items) out.push(`${i} ${k.kind} ${/again and again/.test(k.detail) ? 'again' : 'other'}`); }); return out; };
  const n = (from, k, step = 1) => Array.from({ length: k }, (_, i) => from + i * step), same = (pid, k) => Array(k).fill(pid);
  assert.deepEqual(told([...same(5, 3), ...n(10, 20)]), ['7 fail again']);
  assert.deepEqual(told([...same(5, 3), ...n(10, 20), ...same(99, 15)]), ['7 fail again', '33 over again'], 'over once nothing has died for 45 minutes');
  assert.deepEqual(told([5, 5, 6, 6, 7, 7, 8, 8, 9, 9, 9, 9, 9]), [], 'four times in 40 minutes, but it ran at every second look');
  assert.deepEqual(told([5, 5, 0, 6, 0, 0, 7, 0, 0, 0]), ['4 fail other']); assert.deepEqual(told([5, 5, 0, 5, 5]), []);
  // the number is a limit of the world like every other, and the watch hands it on
  const w4 = loadWorld('4'), ps = (pid) => w4.processes.map((p, i) => ` ${p.key === 'keeper' ? pid : 100 + i} 01:00:00 /x/${p.all.join(' ')}\n`).join(''), at = async (limits, pid, prev) => { const r = await watch(args('--no-rpc', '--ps', 'ps'), { ...w4, limits: { ...w4.limits, ...limits } }, prev, quietIo({ fetch: async () => { throw new Error('off'); }, read: () => ps(pid) })); return [r.state, r.report.checks.find((c) => c.key === 'process.keeper')]; };
  for (const [limits, level] of [[{}, 'WARN'], [{ diesAnHour: { fail: 1 } }, 'FAIL'], [{ restartMin: 0 }, 'OK']]) { const [first] = await at(limits, 5, null), [, c] = await at(limits, 6, first); assert.equal(c.level, level, JSON.stringify(limits)); }
  // it never came back: then it is not running, and the word for that is another one
  const gone = processCheck({ spec, procs: [], prev: { pid: 5, since: NOW - 6000, at: Array(5).fill(NOW - 2700), loop: 4 }, now: NOW }); assert.match(gone.check.detail, /is not running/); assert.equal(gone.rec.loop, 0);
});

test('processes and services: gone, twice, restarted, crashed for good', () => {
  const spec = { key: 'keeper', label: 'keeper', ja: 'k', all: ['world4/', 'frontier-keeper'], not: ['--dry'] };
  const ps = parsePs('  12 01:00 /x/world4/bin/frontier-keeper --config a\n  13 02:00 /x/bin/frontier-keeper --config a\n 14 1-02:00:00 /x/world4/bin/frontier-keeper --dry\n');
  const p = (procs, prev = null, now = NOW) => processCheck({ spec, procs, prev, now });
  assert.deepEqual([p(ps).check.level, p(ps).rec.pid], ['OK', 12], 'world 3\'s keeper and the dry one are not it');
  assert.equal(p([]).check.level, 'FAIL');
  assert.equal(p([...ps, { pid: 15, cmd: '/x/world4/bin/frontier-keeper' }]).check.level, 'WARN');
  const again = p(ps, { pid: 11, since: null });
  assert.equal(again.check.level, 'WARN');
  assert.equal(p(ps, again.rec, NOW + 31 * 60).check.level, 'OK', 'a restart is news for half an hour');
  const unit = { key: 'herald', unit: 'wylls-herald.service', ja: 'h' };
  const u = (o) => serviceCheck({ spec: unit, units: [{ Id: 'wylls-herald.service', LoadState: 'loaded', ActiveState: 'active', SubState: 'running', Result: 'success', NRestarts: '0', ...o }], now: NOW }).check.level;
  assert.deepEqual([u({}), u({ NRestarts: '3' }), u({ ActiveState: 'activating' }), u({ ActiveState: 'failed', Result: 'start-limit-hit' }), u({ LoadState: 'not-found', ActiveState: 'inactive' })], ['OK', 'OK', 'FAIL', 'FAIL', 'FAIL']);
  assert.equal(serviceCheck({ spec: unit, units: [] }).check.level, 'FAIL');
});

test('what a timer starts: between two runs it is "inactive", and that is well. How the last run ended is what counts, also while the next one runs', () => {
  const spec = { key: 'backup', unit: 'wylls-backup.service', label: 'the backup', ja: '控え' };
  const u = (o) => [{ Id: 'wylls-backup.service', LoadState: 'loaded', ActiveState: 'inactive', SubState: 'dead', Result: 'success', ExecMainExitTimestampMonotonic: '9000000', ...o }];
  const good = u({}), failed = u({ ActiveState: 'failed', SubState: 'failed', Result: 'exit-code' }), runs = u({ ActiveState: 'activating', SubState: 'start', ExecMainExitTimestampMonotonic: '0' }), booted = u({ ExecMainExitTimestampMonotonic: '0' });
  /** One look after another → their levels. */
  const looks = (...list) => { let prev = null; return list.map((units) => { const r = jobCheck({ spec, units, prev }); prev = r.rec; return r.check.level; }); };
  assert.deepEqual(looks(good, runs, good), ['OK', 'OK', 'OK'], 'a good backup is no alarm (serviceCheck would call it one)');
  assert.deepEqual(looks(good, failed, failed, runs, failed), ['OK', 'FAIL', 'FAIL', 'FAIL', 'FAIL'], 'the next try, still running, is not a repair');
  assert.deepEqual(looks(failed, runs, good, runs), ['FAIL', 'FAIL', 'OK', 'OK'], 'one that ended well is');
  assert.deepEqual(looks(failed, booted, runs, good), ['FAIL', 'FAIL', 'FAIL', 'OK'], 'a restart of the machine makes systemd forget it, not us');
  assert.deepEqual(looks(booted, runs), ['OK', 'OK'], 'nothing known is not a failure: the age of the newest backup is watched too');
  assert.deepEqual(looks(u({ ActiveState: 'failed', Result: 'timeout' }), []), ['FAIL', 'FAIL']);
  assert.equal(jobCheck({ spec, units: u({ LoadState: 'not-found' }) }).check.level, 'FAIL');
  assert.match(jobCheck({ spec, units: failed }).check.detail, /the backup: its last run FAILED \(wylls-backup\.service, exit-code\)/);
});

test('a server\'s units: the watch says so when it is not told how the jobs ended, and tells of a failed unit that the world file does not name', async () => {
  const w4 = loadWorld('4'), unit = (Id, o = {}) => Object.entries({ Id, LoadState: 'loaded', ActiveState: 'active', SubState: 'running', Result: 'success', NRestarts: '0', ...o }).map(([k, v]) => `${k}=${v}`).join('\n');
  const all = w4.units.map((x) => unit(x.unit)).join('\n\n'), stray = unit('wylls-else.service', { ActiveState: 'failed', SubState: 'failed', Result: 'exit-code' });
  const look = async (files, prev = null) => { const o = args('--no-rpc', ...Object.keys(files).flatMap((k) => [`--${k}`, k])); const r = await watch(o, w4, prev, quietIo({ fetch: heraldFetch(healthy(), { now: NOW }), read: (f) => { if (files[f] == null) throw Object.assign(new Error('x'), { code: 'ENOENT' }); return files[f]; } })); return { state: r.state, bad: r.report.checks.filter((c) => /^(service|job)\./.test(c.key) && c.level !== 'OK').map((c) => `${c.level} ${c.key}`) }; };
  const job = (o) => unit('wylls-backup.service', { ActiveState: 'inactive', SubState: 'dead', ExecMainExitTimestampMonotonic: '9', ...o });
  assert.deepEqual((await look({ units: all, jobs: job({}) })).bad, []);
  assert.deepEqual((await look({ units: all })).bad, ['WARN job.list']);
  assert.deepEqual((await look({ units: all, jobs: null })).bad, ['FAIL job.list']);
  assert.deepEqual((await look({ units: `${all}\n\n${stray}`, jobs: job({}) })).bad, ['FAIL service.else']);
  assert.deepEqual((await look({ units: `${all}\n\n${stray.replaceAll('failed', 'inactive')}`, jobs: job({}) })).bad, [], 'one that is not used here is not missing');
  const lost = await look({ units: all, jobs: job({ ActiveState: 'failed', Result: 'exit-code' }) });
  assert.deepEqual([lost.bad, (await look({ units: all, jobs: job({ ActiveState: 'activating' }) }, lost.state)).bad], [['FAIL job.backup'], ['FAIL job.backup']], 'remembered from one run to the next');
});

test('what a look leaves out because one source is broken is known to be left out: a trouble that was told is not "over" because nobody can see it', async () => {
  const w4 = loadWorld('4'), clock = { now: NOW }, own = { settling: { state: 'ok', lagTurns: 1 }, keeper: { report: 'fresh', ageSecs: 5, funding: { level: 'ok', daysLeft: 12 }, stuck: { by: null, secs: null }, lost: { ordinary: 0, wide: 0, lastAt: null } } };
  const herald = heraldFetch(healthy(), clock, { status: own }), chain = chainFetch(healthy(), clock, { sol: () => Array(4).fill(30) });
  const unit = (Id, o = {}) => Object.entries({ Id, LoadState: 'loaded', ActiveState: 'active', SubState: 'running', Result: 'success', NRestarts: '0', ...o }).map(([k, v]) => `${k}=${v}`).join('\n');
  const files = {
    wallets: JSON.stringify({ keeper: [WALLET('A')] }), 'public-host-file': '127.0.0.1,play.example.test', 'mcp-env': 'WYLLS_MCP_PUBLIC_PORT=41246\nWYLLS_MCP_PUBLIC_ORIGIN=https://mcp.example.test\n',
    ps: w4.processes.map((p, i) => ` ${100 + i} 01:00:00 /x/${p.all.join(' ')}`).join('\n'), units: w4.units.map((u) => unit(u.unit)).join('\n\n'), jobs: unit('wylls-backup.service', { ActiveState: 'inactive', SubState: 'dead', ExecMainExitTimestampMonotonic: '9' }),
    refusals: 'seconds 3600\nkeeper\n', supervisor: JSON.stringify({ schema: 'wylls-ai-supervisor-health-v1', updatedAt: new Date(NOW * 1000).toISOString(), operatorDay: 'd1', fleet: { totalResidents: 6, running: 6, totalSendsToday: 10 } }),
    'alert-state': JSON.stringify({ at: NOW, channel: 'discord', outside: 'set', heartbeat: 'ok' }), judges: '', backups: '',
  };
  const dead = () => { throw Object.assign(new TypeError('fetch failed'), { cause: { code: 'ECONNREFUSED' } }); }, none = () => { throw Object.assign(new Error('x'), { code: 'EACCES' }); };
  /** One look at everything there is to watch. `no` = the file that cannot be read; `url` = [what is asked, the answer in its place]. */
  const look = async ({ no = null, url = null } = {}) => (await watch(args(...Object.keys(files).flatMap((k) => [`--${k}`, k])), w4, null, quietIo({
    read: (f) => (f === no ? none() : files[f]), mtime: () => (no === 'judges' ? none() : NOW - 60), newest: () => (no === 'backups' ? none() : NOW - 60), free: () => (no === 'disk' ? none() : 1e12),
    fetch: async (u, init) => {
      const { host, pathname } = new URL(u);
      if (url?.[0].test(`${host}${pathname}`)) return url[1]();
      if (pathname === '/public/mcp') return answer(405, '');
      if (host.startsWith('127.') || pathname === '/h/season') return herald(`http://127.0.0.1${pathname}`);
      return host === 'play.example.test' ? answer(200, PAGE) : chain(u, init).then((r) => { r.headers.set('date', new Date(NOW * 1000).toUTCString()); return r; });
    } }))).report.checks;
  const well = await look(); assert.deepEqual(well.filter((c) => c.level !== 'OK').map((c) => `${c.key}: ${c.detail}`), ['funds.relay'].map((k) => `${k}: ${well.find((c) => c.key === k).detail}`), 'everything is watched, and all of it is well (no address was given for the relay\'s wallet)');
  const broken = { herald: { url: [/^127.*\/h\//, dead] }, 'another world': { url: [/^127.*\/h\/season$/, () => answer(200, { ...season, seasonAddress: WALLET('Z') })] }, 'the herald\'s status': { url: [/^127.*\/h\/status$/, dead] }, 'the land': { url: [/^127.*\/h\/(world|province)/, dead] },
    'a silent keeper': { url: [/^127.*\/h\/status$/, () => answer(200, { ingest: { state: 'ok' }, settling: own.settling, keeper: { report: 'silent', ageSecs: 900 } })] }, gateway: { url: [/\/gw\//, dead] }, RPC: { url: [/solana/, dead] },
    'the public page': { url: [/^play/, dead] }, 'the MCP server': { url: [/^127.*\/public\/mcp/, dead] }, 'the public MCP': { url: [/^mcp/, dead] }, ...Object.fromEntries([...Object.keys(files), 'disk'].map((f) => [`the file of ${f}`, { no: f }])) };
  const gone = [];
  for (const [what, how] of Object.entries(broken)) {
    const c = await look(how); assert.ok(c.some((x) => x.level !== 'OK' && well.find((y) => y.key === x.key)?.level !== x.level), `${what}: it is said`);
    gone.push(...well.map((x) => x.key).filter((k) => !c.some((x) => x.key === k) && !hidden(k, c)).map((k) => `${what}: ${k}`));
  }
  assert.deepEqual(gone, [], 'these lines are gone, and nothing says that they are unknown');
});

test('judges, disk, channel: age, free space, and whether anybody is told', () => {
  assert.deepEqual([10, 15, 30].map((m) => judgesCheck({ mtime: NOW - m * 60, now: NOW }).level), ['OK', 'WARN', 'FAIL']);
  assert.equal(judgesCheck({ mtime: null, now: NOW }).level, 'FAIL');
  assert.deepEqual([15, 14.9, 4.9].map((g) => diskCheck({ bytes: g * 2 ** 30 }).level), ['OK', 'WARN', 'FAIL']);
  assert.deepEqual([null, 1, 3.1, 12.1].map((h) => backupCheck({ mtime: h === null ? null : NOW - h * 3600, now: NOW }).level), ['WARN', 'OK', 'WARN', 'FAIL']);
  assert.equal(args('--backups', '/var/lib/x').backups, '/var/lib/x');
  const told = (a, lastLook) => channelCheck(a, lastLook).level;
  assert.deepEqual([null, { channel: 'none' }, { channel: 'slack', lastError: null }, { channel: 'slack', lastError: 'HTTP 404' }].map((a) => told(a)), ['WARN', 'WARN', 'OK', 'FAIL']);
  // alert.mjs runs after every look: a state from before the last one means that it no longer gets to its end
  assert.deepEqual([told({ channel: 'slack', at: NOW }, NOW), told({ channel: 'slack', at: NOW - 1 }, NOW), told(null, NOW), told({ channel: 'none', at: NOW + 2 }, NOW)], ['OK', 'FAIL', 'FAIL', 'WARN']);
});

test('one state file per world, and the report is what status-view.mjs reads', async () => {
  const w4 = loadWorld('4');
  const r = await watch(args('--no-rpc'), w4, null, quietIo({ fetch: heraldFetch(healthy(), { now: NOW }) }));
  const file = JSON.stringify(r.state);
  assert.equal(readState('/s', w4, () => file).at, NOW);
  assert.throws(() => readState('/s', loadWorld('3'), () => file), /belongs to world 4/);
  assert.equal(readState('/s', w4, () => file.slice(0, 40)), null, 'half a file: start again');
  assert.equal(readState('/s', w4, () => { throw Object.assign(new Error('x'), { code: 'ENOENT' }); }), null);
  const seen = fromHealth(r.report, { nowMs: NOW * 1000 + 5000, maxAgeS: 600 });
  assert.equal(seen.level, r.report.overall.level);
  assert.deepEqual(seen.alerts.map((a) => a.key), r.report.checks.filter((c) => c.level !== 'OK').map((c) => c.key));
  assert.ok(r.report.checks.every((c) => c.ja && c.detail && !/undefined|NaN|null/.test(c.ja + c.detail)), JSON.stringify(r.report.checks));
  assert.deepEqual(overallOf([{ level: 'OK' }, { level: 'WARN' }]), { level: 'WARN', n: { OK: 1, WARN: 1, FAIL: 0 } });
});

test('an error is said in words, never with its message: that may repeat a secret address', () => {
  const e = (over) => netError(Object.assign(new TypeError('Failed to parse URL from https://x/SECRET'), over), 8);
  assert.equal(e({ cause: { code: 'ENOTFOUND' } }).why, 'dns');
  assert.equal(e({ cause: { code: 'CERT_HAS_EXPIRED' } }).why, 'cert');
  assert.equal(e({ name: 'TimeoutError' }).why, 'timeout');
  assert.doesNotMatch(JSON.stringify([e({}), e({ cause: { code: 'EPIPE' } })]), /SECRET/);
});
