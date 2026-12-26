// The records of a playtest and the arithmetic over them: a whole record, sets on disk, pairs, ranges, verdicts.
import test from 'node:test';
import assert from 'node:assert/strict';
import { appendFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { decidingPath, metricSet, show } from '../lib/metrics.mjs';
import { pairUp } from '../lib/pairs.mjs';
import { base, canonical, check, NATION_NAMES, pairKey, playText, resultPart, sortRecords } from '../lib/record.mjs';
import { compareText, otherChanges, playersText, summarize } from '../lib/report.mjs';
import { compare, estimate, mean, means, MIN_SEEDS, quantile, tally, verdict } from '../lib/stats.mjs';
import { appendPartial, badSums, MATCHES, pageDigest, PARTIAL, playsDigest, readPartial, readSet, writeSet } from '../lib/store.mjs';

const TREE = { commit: 'a'.repeat(40), dirty: false, engine: 'b'.repeat(64), harness: 'c'.repeat(64) };
/** A whole record; `x` overrides. */
const rec = (style, seat, seed, x = {}) => ({ ...base({ kind: 'scripted', tree: TREE, style, seat, seed }), result: 'lost', timeout: false, T: 70, winners: [(seat + 1) % 6], paths: ['science'], shared: false, rank: 3, ranks: null,
  quiet: { of: 70, unchanged: 35, longest: 7, from: 3, thirds: [15, 12, 8], silent: 20, silentLongest: 4, silentFrom: 9 }, lead: { since: 40, sole: 66, changes: 3, behind: 50, margin: 0.4, mine: 0.2 }, first: { castle: 30 }, events: { marches: [1, 2, 3, 4, 5, 6], taken: [0, 1, 0, 0, 0, 0] },
  orders: { applied: { Build: 3 }, refused: { 'Build:QueueFull': 1 } }, prompts: { kinds: {}, repeats: [{ id: 'pact:4', from: 10, n: 14 }], watch: 9, pactAfterLastBell: 0, errors: 0 }, stuck: { turns: 0, longest: 0, from: null },
  social: { pacts: 1, says: 2, betrayals: [], exiled: null, personas: ['oathkeeper', 'opportunist', 'backstabber', 'avenger', 'expander', 'mediator'] }, frozen: 0, errors: [], ms: 9, ...x });
const won = seat => ({ result: 'won', winners: [seat], rank: 1 });
/** Every seat of the given seeds in one style; `f(seat, seed)` → overrides. */
const set = (style, seeds, f = () => ({})) => seeds.flatMap(seed => [0, 1, 2, 3, 4, 5].map(seat => rec(style, seat, seed, f(seat, seed))));
const dirOf = t => { const d = mkdtempSync(join(tmpdir(), 'playtest-')); t.after(() => rmSync(d, { recursive: true, force: true })); return d; };

test('a whole record has no problems; each broken field is named', () => {
  assert.deepEqual(check(rec('builder', 2, 5)), []);
  const wrong = (x, word) => { const p = check(rec('builder', 2, 5, x)); assert.equal(p.length > 0 && p.join(' ').includes(word), true, `${JSON.stringify(x)}: ${p}`); };
  wrong({ v: 2 }, 'v is 2'); wrong({ kind: 'dream' }, 'kind'); wrong({ style: '' }, 'style'); wrong({ seat: 6 }, 'seat'); wrong({ nation: 'Aster' }, 'seat'); wrong({ seed: 1.5 }, 'seed'); wrong({ commit: 'x' }, 'commit');
  wrong({ engine: null }, 'engine'); wrong({ result: 'maybe' }, 'result'); wrong({ errors: null }, 'errors'); wrong({ T: 0 }, 'T 0'); wrong({ winners: [] }, 'winners'); wrong({ winners: [2] }, 'disagree'); wrong({ ...won(2), winners: [3] }, 'disagree'); wrong({ paths: [] }, 'no path'); wrong({ paths: ['luck'] }, 'no path');
  assert.deepEqual(check(rec('builder', 2, 5, { timeout: true, paths: [] })), [], 'a time-up names no path');
  assert.deepEqual(check(rec('builder', 2, 5, { result: 'none', T: null, winners: [], paths: [] })), [], 'a match without a result is a record too');
  assert.deepEqual(check(null), ['not an object']);
});
test('two equal plays give one text whatever the key order and the time they took', () => {
  const r = rec('builder', 1, 1), turned = Object.fromEntries(Object.entries({ ...r, ms: 999 }).reverse());
  assert.equal(playText(r), playText(turned));
  assert.notEqual(playText(r), playText({ ...r, T: 71 }));
  assert.equal(canonical({ b: [1, undefined], a: undefined }), '{"b":[1,null]}');
  assert.equal(playsDigest([r, rec('builder', 0, 1)]), playsDigest([rec('builder', 0, 1), turned]), 'the order of finishing does not matter');
  assert.deepEqual(sortRecords([rec('b', 1, 2), rec('b', 0, 2), rec('a', 5, 9), rec('b', 3, 1)]).map(pairKey), ['scripted/a/-/5/9', 'scripted/b/-/3/1', 'scripted/b/-/0/2', 'scripted/b/-/1/2']);
});
test('the result of the game\'s own row: a win, a time-up, a match that threw', () => {
  assert.deepEqual(resultPart({ result: 'won', personaStats: { winners: [2, 4], T: 66 }, pathWins: [{ path: 'economy' }] }), { result: 'won', timeout: false, T: 66, winners: [2, 4], shared: true, paths: ['economy'], ranks: null, rank: 1 });
  const up = resultPart({ result: 'lost', rank: 4, turns: 75, personaStats: { winners: [1], timeout: true, T: 75 }, pathWins: [{ path: 'x' }], ranks: [{ nation: 1, rank: 1, path: 'science', frac: 0.93333, tiles: 9 }] });
  assert.deepEqual([up.timeout, up.paths, up.rank, up.ranks], [true, [], 4, [{ nation: 1, rank: 1, path: 'science', frac: 0.933, tiles: 9 }]]);
  assert.equal(resultPart(null).result, 'error'); assert.equal(resultPart({ result: 'none' }).result, 'none');
});

test('a set is written whole, read back, and a changed byte is found', t => {
  const d = dirOf(t), list = set('builder', [1, 2]), meta = writeSet(d, list, { kind: 'scripted' });
  const back = readSet(d);
  assert.equal(back.records.length, 12); assert.equal(back.meta.plays, playsDigest(list)); assert.equal(meta.matches, 12); assert.deepEqual(badSums(d), []);
  appendFileSync(join(d, 'set.json'), ' ');
  assert.deepEqual(badSums(d), ['set.json']);
  assert.throws(() => writeSet(d, [rec('builder', 0, 1, { T: -1 })], {}), /not whole.*T -1/s);
});
test('a summary is the same before and after its set was written: equal rows do not change places', t => {
  const d = dirOf(t), of = (seat, refused) => rec('builder', seat, 1, { orders: { applied: { Harvest: 3 }, refused } });
  // (as a match gives them: in the order the refusals came)
  const list = [of(1, { 'march:NotResident': 2, 'Train:Insufficient': 2, 'aid:OnRoad': 2 }), of(0, { 'caravan:OnRoad': 2, 'Build:QueueFull': 2 })], meta = writeSet(d, list, { kind: 'scripted' });
  const told = summarize(list, meta).text; assert.match(told, /march:NotResident/); assert.equal(told, summarize(readSet(d).records, meta).text);
});
test('an interrupted run is taken up again; only a torn LAST line is dropped', t => {
  const d = dirOf(t);
  assert.deepEqual(readPartial(d), []);
  appendPartial(d, rec('builder', 0, 1)); appendPartial(d, rec('builder', 1, 1)); appendFileSync(join(d, PARTIAL), '{"v":1,"ki');
  assert.equal(readPartial(d).length, 2);
  // (the torn line is gone from the file: the next match is not written on the end of it)
  appendPartial(d, rec('builder', 2, 1)); assert.equal(readPartial(d).length, 3); appendPartial(d, rec('builder', 3, 1)); assert.equal(readPartial(d).length, 4);
  // … and a whole line cut just before its line end is kept
  writeFileSync(join(d, PARTIAL), readFileSync(join(d, PARTIAL), 'utf8').trimEnd()); assert.equal(readPartial(d).length, 4); appendPartial(d, rec('builder', 4, 1)); assert.equal(readPartial(d).length, 5);
  writeFileSync(join(d, PARTIAL), `{"torn\n${readFileSync(join(d, PARTIAL), 'utf8')}`);
  assert.throws(() => readPartial(d));
  rmSync(join(d, PARTIAL)); assert.throws(() => readSet(d), new RegExp(MATCHES));
});

test('pairs: the same matches on both sides; an unbalanced, doubled or mixed set is refused', () => {
  const a = set('builder', [1, 2]), b = set('builder', [1, 2, 3], s => (s === 0 ? { T: 60 } : {}));
  const p = pairUp(a, b);
  assert.deepEqual([p.a.length, p.b.length, p.dropped, p.same], [12, 12, 6, 10]);
  assert.deepEqual(p.a.map(pairKey), p.b.map(pairKey));
  assert.match(pairUp(a.slice(1), b).refused, /not balanced over the seats: scripted\/builder\/- has 1 on seat 0, 2 on seat 1/);
  assert.match(pairUp([...a, a[0]], b).refused, /twice/);
  assert.match(pairUp(a, set('builder', [9])).refused, /no match in common/);
  assert.match(pairUp(a, [...b.slice(1), rec('builder', 0, 1, { engine: 'd'.repeat(64) })]).refused, /second set mixes/);
  // each style on every seat once, never two on the same seed and seat: balanced as a whole (how the Claude players sit)
  const latin = [0, 1].flatMap(c => [0, 1, 2, 3, 4, 5].map(s => rec(`c${c}`, s, 2 + ((s + c) % 6))));
  assert.equal(pairUp(latin, latin).a.length, 12);
  // the code's own name is no difference of play
  assert.equal(pairUp(a, a.map(r => ({ ...r, engine: 'e'.repeat(64), commit: 'f'.repeat(40) }))).same, 12);
});

test('means and quantiles', () => {
  assert.equal(mean([1, 2, 6]), 3); assert.equal(mean([]), null); assert.equal(quantile([3, 1, 2], 0.5), 2); assert.equal(quantile([1, 2], 0.5), 1.5); assert.equal(quantile([], 0.5), null);
  const t = tally(set('builder', [4, 2]), [{ key: 'T', of: r => r.T }, { key: 'none', of: () => null }]);
  assert.deepEqual(t.seeds, [2, 4]); assert.deepEqual(means(t), { T: 70, none: null });
});
test('a range covers the truth about as often as it says, and seeds are what is resampled', () => {
  // each seed has its own level, the same for its six seats: 40 seeds are 40 observations, not 240
  let hit = 0;
  const rounds = 60;
  for (let k = 0; k < rounds; k++) {
    let x = k * 7919 + 13; const rnd = () => ((x = (x * 48271) % 2147483647) / 2147483647);
    const list = Array.from({ length: 40 }, (_, i) => i + 1).flatMap(seed => { const w = rnd() < 0.3; return [0, 1, 2, 3, 4, 5].map(seat => rec('builder', seat, seed, w ? won(seat) : {})); });
    const e = estimate(list, [{ key: 'win', of: r => +(r.result === 'won') }], [{ key: 'win', from: m => m.win }], { rounds: 300, seed: k }).win;
    if (e.lo <= 0.3 && e.hi >= 0.3) hit++;
    assert.ok(e.hi - e.lo > 0.15, `a range over 40 seeds cannot be this narrow: ${e.lo}–${e.hi}`);
  }
  assert.ok(hit >= rounds * 0.85, `${hit} of ${rounds}`);
});
test('a comparison is paired: what both sides share does not widen the range', () => {
  const seeds = Array.from({ length: 30 }, (_, i) => i + 1), a = set('builder', seeds, (s, seed) => ({ T: 40 + seed })), b = set('builder', seeds, (s, seed) => ({ T: 40 + seed - 2 }));
  const cells = [{ key: 'T', of: r => r.T }], stats = [{ key: 'T', from: m => m.T }], c = compare(a, b, cells, stats, { rounds: 200 }).T;
  assert.deepEqual([c.diff, c.lo, c.hi].map(x => +x.toFixed(9)), [-2, -2, -2]);
  assert.throws(() => compare(a, set('builder', [1]), cells, stats), /same seeds/);
});
test('a few seeds give a value, never a range or a verdict', () => {
  const few = Array.from({ length: MIN_SEEDS - 1 }, (_, i) => i + 1), cells = [{ key: 'T', of: r => r.T }], stats = [{ key: 'T', good: 'down', from: m => m.T }];
  const at = seeds => compare(set('builder', seeds), set('builder', seeds, s => ({ T: 70 + s })), cells, stats, { rounds: 50 }).T;
  assert.deepEqual([at([1]).diff, at([1]).lo, verdict(at([1]), 'down')], [2.5, null, 'too few seeds']); assert.equal(verdict(at(few), 'down'), 'too few seeds'); assert.equal(verdict(at([...few, MIN_SEEDS]), 'down'), 'worse');
  // what counts are the seeds a measure rests on: one style played on one seed has no range in a set of many
  const mixed = [...set('builder', [1, 2, 3, 4, 5, 6]), ...set('newcomer', [1], () => won(0)).slice(0, 1)], M = metricSet(mixed), e = estimate(mixed, M.cells, M.stats, { rounds: 50 });
  assert.deepEqual([e['win.newcomer'].value, e['win.newcomer'].lo, e['win.newcomer'].seeds, e['win.builder'].lo, e['spread.style'].lo], [1, null, 1, 0, null]);
  assert.match(summarize(mixed, {}, { rounds: 50 }).text, /\| newcomer \|.*none \(1 seed\)/);
});
test('verdicts: better and worse only where a direction is set and the range leaves zero out', () => {
  assert.equal(verdict({ diff: -2, lo: -3, hi: -1 }, 'down'), 'better'); assert.equal(verdict({ diff: 2, lo: 1, hi: 3 }, 'down'), 'worse'); assert.equal(verdict({ diff: 2, lo: 1, hi: 3 }, 'up'), 'better');
  assert.equal(verdict({ diff: 2, lo: 1, hi: 3 }, null), 'changed'); assert.equal(verdict({ diff: 2, lo: -1, hi: 5 }, 'down'), 'no change shown'); assert.equal(verdict({ diff: 0, lo: 0, hi: 0 }, 'down'), 'identical'); assert.equal(verdict({ diff: null, lo: null, hi: null }, 'down'), 'not measured');
});

test('the measures: who is counted, and what a time-up is decided by', () => {
  const list = [...set('builder', [1], s => (s < 3 ? won(s) : {})), ...set('afk', [1])], { cells, stats } = metricSet(list), m = means(tally(list, cells)), v = k => stats.find(s => s.key === k).from(m);
  assert.equal(v('win'), 0.5, 'the control that never acts is left out'); assert.equal(v('win.afk'), 0); assert.equal(v('win.seat0'), 1); assert.equal(v('spread.seat'), 1); assert.equal(v('unchanged'), 0.5); assert.equal(v('repeat').toFixed(6), '0.200000');
  assert.equal(stats.some(s => s.key === 'spread.style'), false, 'one style has no gap');
  assert.equal(metricSet([...set('warrior', [1]), ...set('liar', [1])]).stats.some(s => s.key === 'spread.style'), true, 'any two players have one, scripted or not');
  assert.equal(decidingPath({ timeout: true, ranks: [{ rank: 2, path: 'science' }, { rank: 1, path: 'economy' }] }), 'economy'); assert.equal(decidingPath({ timeout: false, paths: ['territory'] }), 'territory');
  // a winner that never was ahead alone is a late lead; twenty turns ahead is an early one
  const late = r => { const s = metricSet([r]), q = means(tally([r], s.cells)); return [q.leadLate, q.leadEarly]; };
  assert.deepEqual(late(rec('builder', 0, 1, { lead: { sole: null, changes: 0, behind: null } })), [1, 0]); assert.deepEqual(late(rec('builder', 0, 1, { lead: { sole: 50, changes: 0, behind: null } })), [0, 1]); assert.deepEqual(late(rec('builder', 0, 1, { lead: { sole: 60, changes: 0, behind: null } })), [0, 0]);
  // (some go from nowhere to one step from a win: that is a near win too)
  const near = first => { const r = rec('builder', 0, 1, { first }), s = metricSet([r]); return means(tally([r], s.cells))['first.near']; };
  assert.deepEqual([near({ near: 40, check: 50 }), near({ near: 50, check: 40 }), near({ check: 33 }), near({})], [40, 40, 33, null]);
  assert.deepEqual([show(null, '%'), show(0.123, '%'), show(1.234, 'times'), show(1.25, 'turns')], ['–', '12.3', '1.23', '1.3']);
});
test('the tables name every style and nation, and the comparison says how many measures it looked at', () => {
  const list = set('builder', [1, 2]), text = summarize(list, { commit: TREE.commit, plays: 'p' }, { rounds: 50 }).text;
  assert.equal(summarize([...list].reverse(), { commit: TREE.commit, plays: 'p' }, { rounds: 50 }).text, text, 'the order of the records changes nothing');
  for (const w of [...NATION_NAMES, 'builder', 'Every measure', 'Build:QueueFull', 'pact:#']) assert.ok(text.includes(w), w);
  assert.doesNotMatch(text, /undefined|NaN/);
  const { cells, stats } = metricSet(list), c = compare(list, list, cells, stats, { rounds: 20 }), rows = stats.map(s => ({ ...s, ...c[s.key], says: verdict(c[s.key], s.good) })), said = compareText(rows, { a: TREE, b: TREE, pairs: 12, dropped: 0, same: 12 });
  assert.match(said, /The match engine is the same code on both sides\.\*\* So is the rest: it is one commit/); assert.match(said, new RegExp(`${rows.length} measures were looked at`)); assert.doesNotMatch(said, /undefined|NaN/); assert.match(said, /## Better: 0/);
});
test('the players\' own words are kept with their turn', () => {
  const player = { view: 'page', commands: 40, refused: [{ T: 3, line: 'march 1 to ember', code: 'Path' }], notes: [{ T: 12, kind: 'bored', text: 'nothing\n happens' }], answers: { fun: 2, again: 'no', stuck: 'the first march' }, quit: null };
  const text = playersText([{ ...rec('warrior', 0, 2), kind: 'claude', player }]);
  for (const w of ['warrior, Aster, seed 2, T12: nothing happens', 'would play again: 0 of 1', '2.00 on average', 'the first march', 'march: Path', '1 of 40']) assert.ok(text.includes(w), w);
});
test('the same engine is not called the same game: the page and the Match Port are other files', t => {
  const said = (a, b) => compareText([], { a: { ...TREE, ...a }, b: { ...TREE, ...b }, pairs: 1, dropped: 0, same: 0 });
  assert.match(said({}, { commit: 'd'.repeat(40) }), /The page and the Match Port are not part of that digest/); assert.match(said({ page: 'x' }, { page: 'y' }), /The built page is NOT/); assert.match(said({ page: 'x' }, { page: 'x' }), /engine and the page are the same code/);
  const d = dirOf(t); mkdirSync(join(d, 'a')); writeFileSync(join(d, 'a', 'x.js'), '1'); const one = pageDigest(d); assert.equal(pageDigest(d), one); writeFileSync(join(d, 'a', 'x.js'), '2'); assert.notEqual(pageDigest(d), one);
});
test('two sets played by different players are not compared in silence', () => {
  const a = { kind: 'browser', commit: 'a', engine: 'e1', harness: 'h', player: 'guided', code: 'c', pace: 'skip' };
  assert.deepEqual(otherChanges(a, { ...a, commit: 'b', engine: 'e2', matches: 9 }), [], 'another game is what a comparison is for');
  assert.deepEqual(otherChanges(a, { ...a, code: 'd', pace: 'real' }), ['the browser player', 'the pace']);
  assert.deepEqual(otherChanges({ chairs: ['x'] }, { chairs: ['x', 'y'] }), ['the chair of the Claude players']);
  const text = other => compareText([], { a: TREE, b: { ...TREE, engine: 'f'.repeat(64) }, pairs: 1, dropped: 0, same: 0, other });
  assert.match(text(['the pace']), /Not only the game may differ: the pace changed too/); assert.doesNotMatch(text([]), /Not only the game/);
});
