// The tools around the matches: who plays in which table, how far a set is from the owner's targets, a damaged set, a match
// played again, a match that hangs, what a checkout is — on small stand-ins, without the game's engine, a thread or git.
import test from 'node:test';
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { appendFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { gzipSync } from 'node:zlib';
import { differs, everyone, playAgain, sampleOf } from '../lib/again.mjs';
import { describe, engineDigest, engineFiles, harnessDigest, MODULES, plansDigest } from '../lib/describe.mjs';
import { hungRecord, pageJobs, runJobs, withBeat } from '../lib/jobs.mjs';
import { metricSet } from '../lib/metrics.mjs';
import { createPlan, playAny } from '../lib/openings.mjs';
import { byGroup, groupOf, isPerson, PLAN_NAMES, playedBy } from '../lib/players.mjs';
import { pairUp } from '../lib/pairs.mjs';
import { base, canonical, check, pairKey } from '../lib/record.mjs';
import { compareText, otherChanges, summarize, targetsOne, targetsTwo } from '../lib/report.mjs';
import { compare, estimate, means, MIN_SEEDS, tally, widening } from '../lib/stats.mjs';
import { appendPartial, MATCHES, openSet, PARTIAL, readPartial, readSet, writeSet, writeSums } from '../lib/store.mjs';
import { moved, off, standing, targetsOf, winsByPlayer, winsOf } from '../lib/targets.mjs';

const TREE = { commit: 'a'.repeat(40), dirty: false, engine: 'b'.repeat(64), harness: 'c'.repeat(64), plans: 'd'.repeat(64) };
const rec = (style, seat, seed, x = {}) => ({ ...base({ kind: 'scripted', tree: playedBy(TREE, style), style, seat, seed }), result: 'lost', timeout: false, T: 70, winners: [(seat + 1) % 6], paths: ['science'], shared: false, rank: 3, ranks: null,
  quiet: { of: 70, unchanged: 28, longest: 7, from: 3, thirds: [15, 12, 8], silent: 20, silentLongest: 4, silentFrom: 9 }, lead: { since: 40, sole: 66, changes: 3, behind: 50, margin: 0.4, mine: 0.2 }, first: {}, events: { marches: [1, 2, 3, 4, 5, 6], taken: [0, 1, 0, 0, 0, 0] },
  orders: { applied: {}, refused: {} }, prompts: { kinds: {}, repeats: [], watch: 9, pactAfterLastBell: 0, errors: 0 }, stuck: { turns: 0, longest: 0, from: null }, social: { pacts: 1, says: 2, betrayals: [], exiled: null, personas: null }, frozen: 0, errors: [], ms: 9, ...x });
const won = (seat, T = 60, x = {}) => ({ result: 'won', winners: [seat], rank: 1, T, ...x });
const SEATS = [0, 1, 2, 3, 4, 5], range = n => Array.from({ length: n }, (_, i) => i + 1);
const set = (style, seeds, f = () => ({})) => seeds.flatMap(seed => SEATS.map(seat => rec(style, seat, seed, f(seat, seed))));
const dirOf = t => { const d = mkdtempSync(join(tmpdir(), 'playtest-')); t.after(() => rmSync(d, { recursive: true, force: true })); return d; };
const valueOf = (list, key) => { const { cells, stats } = metricSet(list); return stats.find(s => s.key === key).from(means(tally(list, cells))); };

// ---- who is counted where
test('an opening and an honest explorer have a table of their own and count in no rate over all styles', () => {
  assert.deepEqual(['afk', 'builder', 'guided', 'warrior', 'opening-castles', 'explorer-learner'].map(groupOf), ['control', 'style', 'style', 'style', 'opening', 'explorer']);
  assert.deepEqual(['scientist', 'explorer-learner', 'opening-castles', 'afk', 'builder'].sort(byGroup), ['builder', 'scientist', 'afk', 'opening-castles', 'explorer-learner']);
  assert.equal(PLAN_NAMES.some(isPerson), false); assert.equal(playedBy(TREE, 'opening-castles').harness, TREE.plans); assert.equal(playedBy(TREE, 'builder').harness, TREE.harness);
  const styles = [...set('builder', [1, 2]), ...set('afk', [1, 2])], all = [...styles, ...set('opening-castles', [1, 2], s => won(s, 33))];
  assert.equal(valueOf(all, 'win'), 0); assert.equal(valueOf(all, 'win.seat3'), 0); assert.equal(valueOf(all, 'win.opening-castles'), 1); assert.equal(valueOf(all, 'path.science'), 1);
  // … and the tables of the styles are the ones they had without the openings
  const from = text => text.slice(text.indexOf('## Every measure')), meta = { commit: TREE.commit, plays: 'p' };
  assert.equal(from(summarize(all, meta, { rounds: 20 }).text), from(summarize(styles, meta, { rounds: 20 }).text));
  const only = summarize(set('opening-castles', [1, 2], s => won(s, 33)), meta, { rounds: 20 }).text;
  assert.match(only, /opening-castles \| 100\.0 % \(12 of 12\) \| T33 \(Aster, seed 1\) \| T33 \| 12 \|/); assert.doesNotMatch(only, /undefined|NaN|null/);
});
test('the win rate of a nation is that of the player who rules it', () => {
  const list = set('builder', [1, 2], s => (s === 2 ? won(s) : {}));
  assert.deepEqual(SEATS.map(n => valueOf(list, `win.seat${n}`)), [0, 0, 1, 0, 0, 0]);
});
test('a match without a result is counted as one, and is no lost match; an error and a stall are counted too', () => {
  const none = { result: 'none', T: null, winners: [], paths: [], timeout: null }, list = [...set('builder', [1], s => (s < 2 ? won(s) : {})), rec('builder', 0, 2, none), rec('builder', 1, 2, { errors: ['x'] }), rec('builder', 2, 2, { frozen: 3 })];
  assert.equal(valueOf(list, 'win'), 2 / 8, 'six, and the two that ended'); assert.equal(valueOf(list, 'noResult'), 3 / 9);
});
test('what the page suggested and what led nowhere: measured for matches on the page only', () => {
  assert.equal(metricSet(set('builder', [1])).stats.some(s => s.key === 'nowhere'), false);
  const page = { turns: 70, watchOnly: 8, noPrompt: 2, stuckTurns: 30, deadPresses: 5, presses: 100 }, list = set('guided', [1], () => ({ page }));
  assert.deepEqual(['nowhere', 'nowhereAll', 'deadPress'].map(k => +valueOf(list, k).toFixed(9)), [0.5, +(30 / 70).toFixed(9), 0.05]);
});

// ---- the owner's targets
test('how far a value is from a target, and what a change did to that', () => {
  assert.deepEqual([0.084, 0.15, 0.25, 0.3, null].map(v => { const p = standing(v, [0.15, 0.25]); return p && [p.at, +p.by.toFixed(3)]; }), [['below', 0.066], ['inside', 0], ['inside', 0], ['above', 0.05], null]);
  assert.deepEqual([standing(0.434, [null, 0.3]).at, standing(0, [null, 0.3]).at], ['above', 'inside']);
  const at = (value, lo, hi) => off({ value, lo, hi }, [0.15, 0.25]);
  assert.deepEqual([at(0.084, 0.07, 0.1), at(0.2, 0.18, 0.22), at(0.2, 0.12, 0.28), at(0.2, null, null), at(null, null, null)], ['6.6 below', 'inside', 'inside (its range is not)', 'inside (too few seeds to be sure)', 'not measured']);
  const go = (a, b, sure = true) => moved({ a, b, lo: sure ? b - a - 0.001 : -1, hi: sure ? b - a + 0.001 : 1 }, [0.15, 0.25]);
  assert.deepEqual([go(0.08, 0.2), go(0.08, 0.12), go(0.12, 0.08), go(0.2, 0.3), go(0.08, 0.3), go(0.16, 0.2), go(0.08, 0.08), go(null, 0.2)], ['reached', 'nearer', 'farther', 'left', 'went past it', 'inside on both sides', 'as far as before', 'not measured']);
  assert.equal(go(0.08, 0.2, false), 'reached, but the change itself is not shown');
});
test('the targets are the owner\'s: newcomers 15 to 25 %, every way of playing 10 to 60 %, quiet turns 30 % or less', () => {
  const of = Object.fromEntries(targetsOf([...set('newcomer', [1]), ...set('scientist', [1]), ...set('afk', [1]), ...set('opening-castles', [1])]).map(t => [t.key, t.words]));
  assert.deepEqual(of, { 'win.newcomer': '15 to 25 %', 'win.scientist': '10 to 60 %', 'win.opening-castles': '10 to 60 %', unchanged: '30 % or less' });
  assert.equal(targetsOf(set('guided', [1]))[0].words, '15 to 25 %');
});
test('the earliest and the middle win: before the clock, by the player who won it', () => {
  const list = [...set('opening-marker', [3], s => (s < 4 ? won(s, [40, 26, 25, 61][s]) : s === 4 ? won(s, 75, { timeout: true, paths: [] }) : {}))];
  assert.deepEqual(winsOf(list), { n: 6, won: 5, early: 3, first: { T: 25, nation: 'Cinder', seed: 3, style: 'opening-marker' }, middle: 33 });
  assert.deepEqual(winsOf(set('afk', [1])), { n: 6, won: 0, early: 0, first: null, middle: null });
  assert.deepEqual(winsByPlayer([...set('scientist', [1]), ...set('afk', [1]), ...list]).map(w => w.style), ['scientist', 'opening-marker']);
});
test('every comparison begins with the targets and the quickest wins of both sides', () => {
  const seeds = range(6), a = [...set('newcomer', seeds), ...set('opening-castles', seeds, s => won(s, 33 + s))], b = [...set('newcomer', seeds, s => (s === 0 ? won(s) : {})), ...set('opening-castles', seeds, s => (s < 3 ? won(s, 64) : {}))];
  const { cells, stats } = metricSet(a), o = { rounds: 60 }, found = compare(a, b, cells, stats, o), top = targetsTwo(a, b, { na: estimate(a, cells, stats, o), nb: estimate(b, cells, stats, o), found }), text = compareText([], { a: TREE, b: TREE, pairs: a.length, dropped: 0, same: 0, top });
  assert.match(text, /\| wins of newcomer \| 15 to 25 % \| 0\.0 \(.*\) \| 16\.7 \(.*\) \| 15\.0 below \| inside.* \| reached/);
  assert.match(text, /\| wins of opening-castles \| 10 to 60 % \| 100\.0 .* \| 50\.0 .* \| 40\.0 above \| inside.* \| reached/);
  assert.match(text, /\| turns on which nothing of the player's changed \| 30 % or less \| 40\.0 .* \| 10\.0 above \| 10\.0 above \| as far as before \|/);
  assert.match(text, /\| the earliest win of any player \| no target set \| T33, opening-castles \(Aster, seed 1\) \| T60, newcomer \(Aster, seed 1\) \|/);
  assert.match(text, /\| opening-castles \| 100\.0 % \(36 of 36\) → 50\.0 % \(18 of 36\) \| T33 \(Aster, seed 1\) → T64 \(Aster, seed 1\) \| T35\.5 → T64 \| 36 → 0 \|/);
  assert.match(text, /suggestions that led nowhere \| no target set \| only matches on the page say this/); assert.ok(text.indexOf('owner\'s targets') < text.indexOf('## Better')); assert.doesNotMatch(text, /undefined|NaN|null/);
  const page = n => () => ({ page: { turns: 70, watchOnly: 0, noPrompt: 0, stuckTurns: n, deadPresses: 0, presses: 1 } }), g = set('guided', seeds, page(49)), n = estimate(g, ...Object.values(metricSet(g)), o);
  assert.match(targetsOne(g, n), /suggestions that led nowhere \| no target set \| 70\.0 \| 70\.0 – 70\.0 \|/);
});

test('a player that only one side has is named; a set of plans alone, and one played at two commits, say so', () => {
  const x = only => compareText([], { a: TREE, b: TREE, pairs: 6, dropped: 6, same: 6, only });
  assert.match(x({ a: [], b: ['opening-castles', 'opening-marker'] }), /only one side played them: opening-castles, opening-marker \(only in B\)\./); assert.doesNotMatch(x({ a: [], b: [] }), /only one side played/); assert.doesNotMatch(x(), /only one side played/);
  const plans = summarize(set('opening-castles', [1, 2, 3]), {}, { rounds: 20 }).text; assert.match(plans, /18 of the matches are openings and honest explorers \(1 plan × 6 seats × 3 seeds\)/); assert.doesNotMatch(plans, /0 styles|0 seeds|: 0 matches/);
  assert.match(summarize(set('builder', [1]), { commits: { ['a'.repeat(40)]: 4, ['b'.repeat(40)]: 2 } }, { rounds: 20 }).text, /more than one commit: 4 matches at `aaaaaaaaaaaa`, 2 matches at `bbbbbbbbbbbb`/);
});

// ---- ranges over few seeds, and the summaries of older sets
test('a range over few seeds is wider than the resampling says; an older set keeps the arithmetic it was written with', () => {
  assert.deepEqual([5, 8, 20, 200].map(n => widening(n).toFixed(2)), ['1.58', '1.29', '1.10', '1.01']);
  const list = set('builder', range(6), (s, seed) => (seed % 2 ? won(s) : {})), M = metricSet(list), at = tables => estimate(list, M.cells, M.stats, { rounds: 200, tables }).T, now = at(2), was = at(1);
  assert.ok(Math.abs((now.hi - now.lo) / (was.hi - was.lo) - widening(6)) < 1e-9); assert.equal(now.value, was.value);
  // (a share stays between 0 and 1)
  const w = estimate(list, M.cells, M.stats, { rounds: 200 })['win.builder']; assert.ok(w.lo >= 0 && w.hi <= 1);
  const most = set('builder', range(6), (s, seed) => (seed > 1 ? won(s) : {})), h = estimate(most, M.cells, M.stats, { rounds: 200 })['win.builder']; assert.ok(h.lo < 0.65); assert.equal(h.hi, 1, 'widened it would pass 1');
  // … and so does the difference of two of them, between −1 and 1 (here −1, −1, −⅔, −⅔, −⅔: widened it would pass −1)
  const n = [6, 6, 4, 4, 4], A = set('builder', range(5), s => won(s)), B = set('builder', range(5), (s, seed) => (s < 6 - n[seed - 1] ? won(s) : {})), D = metricSet(A), c = compare(A, B, D.cells, D.stats, { rounds: 400 })['win.builder'];
  assert.ok(Math.abs(c.diff + 0.8) < 1e-9); assert.equal(c.lo, -1); assert.ok(c.hi > -0.7 && c.hi < 0);
  const old = summarize(list, { tables: 1 }, { rounds: 20 }).text; assert.doesNotMatch(old, /targets/); assert.match(summarize(list, {}, { rounds: 20 }).text, /targets/);
});
test('two halves of one game are seldom called different, with few seeds too', () => {
  let shown = 0, of = 0, x = 20261226;
  const rnd = () => ((x = (x * 48271) % 2147483647) / 2147483647), cells = [{ key: 'v', of: r => r.T }], stats = [{ key: 'v', from: m => m.v }];
  for (let k = 0; k < 200; k++) { const [a, b] = [0, 1].map(() => range(5).flatMap(seed => { const v = rnd() + rnd() + rnd(); return [{ seed, T: v }]; })), c = compare(a, b, cells, stats, { rounds: 200, seed: k }).v; of++; if (c.lo > 0 || c.hi < 0) shown++; }
  assert.ok(shown / of < 0.1, `${shown} of ${of} (the plain range: about 17 in 100)`);
});

// ---- the plans, and the record of whoever sits in the seat
/** A stand-in for a world a plan can act in: troops at once, marches that never arrive. `calls`: what was ordered, turn by turn. */
function field(nation = 0) {
  const st = { T: 0, reserve: 0, hosts: [], marches: [], stores: [300, 200, 200, 100, 0, 50] }, calls = [], say = (...x) => calls.push([st.T, ...x]);
  const castles = [0, 1, 2, 3, 4, 5].map(n => ({ nation: n, holder: n, p: n * 2, q: 0, tile: 5 })), marker = { p: 3, q: 3, tile: 9 }, economy = { rules: { capacity: 200, maxOnRoad: 2 }, onRoad: 0, lack: [600, 450, 150] }, techs = [{ id: 0, cost: 54, pledged: 20 }, { id: 1, cost: 54, pledged: 30 }];
  const goal = () => ({ posted: 100, player: nation, castles, war: { rules: { departStamina: 54 } }, economy, science: { village: 20.5, techs }, exploration: { marker, legs: [{ p: 1, q: 1, tile: 4, last: false }, { ...marker, last: true }] } });
  const live = { goal, summary: () => ({ turn: 100 + st.T, goal: goal(), me: { village: [nation * 2, 0], tile: 7, stores: st.stores, reserve: [st.reserve], hosts: st.hosts, marches: st.marches } }),
    order: (name, d) => { say(name, d.item ?? d.n ?? d.troops ?? null); if (name === 'Train') { if (d.n > 500) return { ok: false }; st.reserve += d.n; } if (name === 'Muster') { st.reserve -= d.troops; st.hosts.push({ id: `h${st.hosts.length}`, troops: d.troops, state: 1, stamina: 100, province: [nation * 2, 0], tile: 7, readyBell: 102 }); } return { ok: true }; },
    relay: (m, path, body) => { say(path.split('/').at(-1), ...Object.values(body)); return Promise.resolve({ body: { ok: true } }); }, testPlay: { march: (host, to) => { say('march', host, to.p, to.q); st.marches.push({ host }); return { ok: true }; } } };
  return { st, calls, live, play: (plan, turns) => { for (st.T = 0; st.T < turns; st.T++) plan.look(live, live.summary()); return calls; } };
}
test('the castle opening: 500 spearmen on turn 0, three hosts to the three nearest rival castles on turn 2, nobody twice', () => {
  const w = field(0), plan = createPlan('opening-castles', { nation: 0, seed: 1 }), calls = w.play(plan, 4);
  assert.deepEqual(calls.filter(c => c[0] === 0), [[0, 'Train', 500], [0, 'Muster', 170], [0, 'Muster', 170], [0, 'Muster', 160], [0, 'Build', 0], [0, 'Build', 3]]);
  assert.deepEqual(calls.filter(c => c[1] === 'march'), [[2, 'march', 'h0', 2, 0], [2, 'march', 'h1', 4, 0], [2, 'march', 'h2', 6, 0]]); assert.deepEqual(plan.errors, []);
});
test('the science opening goes to the marker by the ruins on the way and gives every point at once', () => {
  const calls = field(1).play(createPlan('opening-science', { nation: 1, seed: 1 }), 3), of = T => calls.filter(c => c[0] === T);
  assert.deepEqual(of(0).slice(0, 2), [[0, 'Train', 100], [0, 'Muster', 100]]); assert.deepEqual(of(0).filter(c => c[1] === 'Build').map(c => c[2]), [5, 5, 2, 1, 5, 5]);
  assert.deepEqual(of(2)[0], [2, 'march', 'h0', 1, 1]); assert.deepEqual(of(1).filter(c => c[1] === 'research'), [[1, 'research', 1, 20], [1, 'research', 0, 20]]);
});
test('what a plan throws is kept in its record, and an unknown plan is refused', () => {
  const p = createPlan('explorer-project', { nation: 0, seed: 1 }), live = field(0).live; p.look({ ...live, order: () => { throw new Error('the world broke'); } }, live.summary()); assert.match(p.errors.join(), /the world broke/);
  assert.throws(() => createPlan('opening-nothing', { nation: 0, seed: 1 }), /no such plan/);
});
test('the record is that of the seat that was asked for, for a style and for a plan', async () => {
  const seen = [], X = { GP: { PACE: {}, game: async o => { seen.push([o.nation, o.worldSeed]); const w = field(o.nation); w.play({ look: o.onLook }, 3); return { result: o.nation === 4 ? 'won' : 'lost', turns: 33, pathWins: [{ path: 'territory' }], personaStats: { winners: [4], T: 33 }, acts: w.calls.length }; } }, pactworld: {}, mapchanges: {}, PE: { threatsOf: () => ({}), isNear: () => false } };
  const play = (style, seat) => playAny(X, TREE, { style, seat, seed: 7, watch: false }), [a, b, c] = [await play('builder', 3), await play('opening-castles', 4), await play('explorer-builder', 0)];
  assert.deepEqual(seen, [[3, 7], [4, 7], [0, 7]]); assert.deepEqual([a, b, c].map(r => [r.style, r.seat, r.nation, r.result, r.harness[0]]), [['builder', 3, 'Dunmar', 'lost', 'c'], ['opening-castles', 4, 'Ember', 'won', 'd'], ['explorer-builder', 0, 'Aster', 'lost', 'd']]);
  assert.deepEqual([a, b, c].flatMap(r => [...check(r), ...r.errors]), []);
});

// ---- a damaged set
test('a damaged set is told in words: a changed, a missing, an added file, cut or broken matches, no checksums', t => {
  const fresh = () => { const d = dirOf(t); writeSet(d, set('builder', [1]), { kind: 'scripted' }); return d; }, said = d => openSet(d).problems.join(' | ');
  assert.equal(said(fresh()), '');
  let d = fresh(); appendFileSync(join(d, 'set.json'), ' '); assert.match(said(d), /changed or missing files: set\.json/);
  d = fresh(); writeFileSync(join(d, 'more.txt'), 'x'); writeFileSync(join(d, '.hidden'), 'x'); assert.equal(said(d), 'files that do not belong to the set: more.txt');
  d = fresh(); rmSync(join(d, 'SHA256SUMS')); assert.match(said(d), /no SHA256SUMS/);
  d = fresh(); { const f = join(d, MATCHES), z = readFileSync(f); writeFileSync(f, z.subarray(0, z.length >> 1)); } assert.match(said(d), /changed or missing files: matches\.jsonl\.gz \| the matches cannot be read/); assert.equal(openSet(d).records, null);
  // one result turned round and the checksums made again: the digest of the plays knows
  d = fresh(); { const list = readSet(d).records.map((r, i) => (i ? r : { ...r, ...won(r.seat) })); writeFileSync(join(d, MATCHES), gzipSync(`${list.map(canonical).join('\n')}\n`)); writeSums(d); } assert.equal(said(d), 'the plays digest in set.json is not that of the records');
  // a record that is not whole is not read
  d = fresh(); { const list = readSet(d).records.map((r, i) => (i === 2 ? { ...r, winners: [] } : r)); writeFileSync(join(d, MATCHES), gzipSync(`${list.map(canonical).join('\n')}\n`)); } assert.throws(() => readSet(d), /record 3: winners/);
  assert.match(said(join(d, 'nowhere')), /there is no/);
});
test('a file manager\'s own file is no part of a set: neither written down nor missed', t => {
  const d = dirOf(t), said = () => openSet(d).problems.join(' | '); mkdirSync(join(d, 'turns')); writeFileSync(join(d, 'turns', '.DS_Store'), 'x'); writeFileSync(join(d, 'turns', 'a.jsonl'), '{}');
  writeSet(d, set('builder', [1]), { kind: 'scripted' }); assert.match(readFileSync(join(d, 'SHA256SUMS'), 'utf8'), /turns\/a\.jsonl/); assert.doesNotMatch(readFileSync(join(d, 'SHA256SUMS'), 'utf8'), /DS_Store/);
  // (a list from before that named it)
  appendFileSync(join(d, 'SHA256SUMS'), `${'0'.repeat(64)}  turns/.DS_Store\n`); assert.equal(said(), '');
});
test('an interrupted run can leave out what it wants to play again: from the file too, so nobody is in it twice', t => {
  const d = dirOf(t), hung = hungRecord(TREE, { style: 'builder', seat: 1, seed: 1 }, 9);
  for (const r of [rec('builder', 0, 1), hung, rec('builder', 2, 1)]) appendPartial(d, r);
  assert.deepEqual(readPartial(d).map(r => r.seat), [0, 1, 2]); assert.deepEqual(readPartial(d, r => !r.errors.length).map(r => r.seat), [0, 2]);
  appendPartial(d, rec('builder', 1, 1)); assert.deepEqual(readPartial(d).map(r => [r.seat, r.result]), [[0, 'lost'], [2, 'lost'], [1, 'lost']]); assert.equal(readFileSync(join(d, PARTIAL), 'utf8').split('\n').length, 4);
});
test('two sets whose openings were played by other code are told apart; a set without openings differs in nothing there', () => {
  assert.deepEqual(otherChanges({ harness: 'h', plans: 'p' }, { harness: 'h', plans: 'q' }), ['the openings and honest explorers']);
  assert.deepEqual(otherChanges({ harness: 'h' }, { harness: 'h', plans: 'q' }), []); assert.deepEqual(otherChanges({ plans: 'p' }, { harness: 'h', plans: 'p' }), []);
});

// ---- played again
test('a sample holds every player and every nation, whatever its size', () => {
  const list = ['a', 'b', 'c', 'd', 'e', 'f', 'g'].flatMap(s => set(s, range(20))), of = (n, f) => new Set(sampleOf(list, n).map(f)).size;
  assert.equal(everyone(list), 42); assert.equal(of(42, r => `${r.style}/${r.seat}`), 42);
  for (const n of [7, 42, 100]) assert.deepEqual([of(n, r => r.style), of(n, r => r.seat), of(n, pairKey)], [7, 6, n], String(n));
  assert.deepEqual(sampleOf([...list].reverse(), 9).map(pairKey), sampleOf(list, 9).map(pairKey), 'always the same ones'); assert.equal(sampleOf(list.slice(0, 3), 50).length, 3);
});
test('a match that is another one this time is told, and so is a watch that changes a match', async () => {
  const list = set('builder', [1, 2]), play = change => async (jobs, onRecord) => { for (const j of jobs) onRecord({ ...list.find(r => r.seat === j.seat && r.seed === j.seed), commit: null, harness: null, ms: 1, ...change(j) }, j); };
  assert.deepEqual(await playAgain(list, 12, play(() => ({}))), { n: 12, watched: 12, bare: 12, problems: [] });
  assert.deepEqual((await playAgain(list, 12, play(j => (j.watch && j.seat === 3 && j.seed === 2 ? { storesFull: 4 } : {})))).problems, ['another match this time: scripted/builder/-/3/2']);
  assert.deepEqual((await playAgain(list, 12, play(j => (!j.watch && j.seat === 1 && j.seed === 1 ? { T: 71 } : {})))).problems, ['the watch changes the match: scripted/builder/-/1/1']);
  assert.deepEqual((await playAgain(list, 12, play(j => (j.seat === 1 && j.seed === 1 && j.style === 'builder' ? { T: 71 } : {})))).problems, ['another match this time: scripted/builder/-/1/1'], 'both differ: the watch is not to blame');
  assert.match(differs(undefined, list[0], true), /nobody asked for/);
});

// ---- a match that hangs, a thread that stops
/** A stand-in for a thread: `play(job)` → a record, or nothing (it never answers), or throws (it stops). */
class Hand extends EventEmitter {
  constructor(play, all) { super(); this.play = play; all.push(this); setImmediate(() => this.emit('message', { ready: true })); }
  postMessage(job) { setImmediate(() => { if (this.gone) return; let r; try { r = this.play(job); } catch { this.emit('exit', 7); return; } if (r) this.emit('message', { record: r }); }); }
  terminate() { this.gone = true; return Promise.resolve(); }
}
const JOBS = range(5).map(seed => ({ style: 'builder', seat: 0, seed })), played = async (play, x = {}) => { const all = [], got = []; await runJobs({ jobs: JOBS, n: 2, limit: 40, open: () => new Hand(play, all), onRecord: r => got.push(r), hung: (j, s) => hungRecord(TREE, j, s), ...x }); return { all, got }; };
test('jobs are played by a few hands, each once, and every hand is let go', async () => {
  const { all, got } = await played(j => rec(j.style, j.seat, j.seed));
  assert.deepEqual(got.map(r => r.seed).sort(), [1, 2, 3, 4, 5]); assert.equal(all.length, 2); assert.ok(all.every(h => h.gone));
  await runJobs({ jobs: [], n: 2, open: () => assert.fail('no hand is needed'), onRecord: () => {}, hung: () => {} });
});
test('a match that never answers is written down as one that hangs, and the others are played all the same', async () => {
  const { all, got } = await played(j => (j.seed === 2 ? null : rec(j.style, j.seat, j.seed)), { n: 1 });
  assert.deepEqual(got.map(r => [r.seed, r.result]).sort(), [[1, 'lost'], [2, 'error'], [3, 'lost'], [4, 'lost'], [5, 'lost']]); assert.equal(all.length, 2, 'a fresh hand took the place of the one that hung'); assert.ok(all.every(h => h.gone));
  const h = got.find(r => r.seed === 2); assert.match(h.errors[0], /the match hangs/); assert.deepEqual(check(h), []); assert.equal(valueOf([h, ...got.filter(r => r !== h)], 'noResult'), 0.2);
  assert.equal(hungRecord(TREE, { style: 'opening-castles', seat: 1, seed: 1 }, 9).harness, TREE.plans);
});
test('whoever waits for a page gives up when it stops answering, not while it does, and hears where it was', async () => {
  const nap = ms => new Promise(r => setTimeout(r, ms));
  assert.equal(await withBeat(60, async beat => { for (let k = 0; k < 6; k++) { await nap(20); beat(`T${k}`); } return 'done'; }), 'done', 'longer than the limit in all, never between two answers');
  await assert.rejects(Promise.race([withBeat(30, beat => { beat('T7'); return new Promise(() => {}); }), nap(2000).then(() => 'still waiting')]), /last at T7: it hangs/);
  await assert.rejects(withBeat(1000, async () => { throw new Error('the page broke'); }), /the page broke/);
});
test('a thread that stops, one that is never ready and a record that cannot be written end the run with an error', async () => {
  await assert.rejects(played(j => { if (j.seed === 3) throw new Error('gone'); return rec(j.style, j.seat, j.seed); }), /a playing thread stopped \(7\) at .*"seed":3/);
  const all = []; await assert.rejects(runJobs({ jobs: JOBS, n: 1, limit: 30, open: () => { const h = new Hand(() => null, all); h.emit = () => false; return h; }, onRecord: () => {}, hung: () => {} }), /was not ready/); assert.ok(all[0].gone);
  await assert.rejects(played(j => rec(j.style, j.seat, j.seed), { onRecord: () => { throw new Error('the disk is full'); } }), /the disk is full/);
});

// ---- what a checkout is
/** A checkout with one engine module that reads another file and one that opens data beside itself. */
function checkout(t) {
  const d = dirOf(t), put = (f, text) => { mkdirSync(dirname(join(d, f)), { recursive: true }); writeFileSync(join(d, f), text); };
  for (const f of Object.values(MODULES)) put(f, 'export const x = 1;\n');
  put(MODULES.WAR, 'import { deep } from \'./deep.mjs\';\nexport const x = deep;\n'); put(join(dirname(MODULES.WAR), 'deep.mjs'), 'export const deep = new URL(\'./data.json\', import.meta.url);\n'); put(join(dirname(MODULES.WAR), 'data.json'), '{"a":1}');
  return { d, put, deep: join(dirname(MODULES.WAR), 'deep.mjs'), data: join(dirname(MODULES.WAR), 'data.json') };
}
test('a change of any file the engine reads is another engine; a file it does not read is not', t => {
  const { d, put, deep, data } = checkout(t), one = engineDigest(d), files = engineFiles(d);
  assert.ok(files.includes(deep) && files.includes(data)); assert.equal(files.length, Object.keys(MODULES).length + 2);
  put('permutation-gateway/screens/other.mjs', 'export {};'); assert.equal(engineDigest(d), one);
  for (const f of [MODULES.GP, MODULES.RULES, deep, data]) { const was = readFileSync(join(d, f), 'utf8'); put(f, `${was} `); assert.notEqual(engineDigest(d), one, f); put(f, was); }
  assert.equal(engineDigest(d), one);
});
test('a checkout is described with its commit, and local changes of the engine are told', t => {
  const { d, deep } = checkout(t), asked = [], say = status => describe(d, (at, args) => { asked.push([at, args]); return args[0] === 'status' ? status : 'e'.repeat(40); });
  assert.deepEqual([say('').dirty, say(` M ${deep}`).dirty, say(null).dirty, say('').commit], [false, true, null, 'e'.repeat(40)]);
  assert.ok(asked[0][0] === d && asked[0][1].includes(deep), 'git is asked about the engine\'s own files'); assert.equal(say('').engine, engineDigest(d)); assert.equal(say('').harness, harnessDigest()); assert.equal(say('').plans, plansDigest()); assert.notEqual(harnessDigest(), plansDigest());
  assert.throws(() => describe(dirOf(t), () => ''), /not a checkout of the game/);
});

test('the matches of a browser set: every nation in every world, or one nation a world in turn', () => {
  const devices = ['desktop', 'phone'], nations = [0, 1, 2, 3, 4, 5], all = pageJobs({ seeds: [1, 2], seats: nations, devices }).jobs;
  assert.equal(all.length, 24); assert.deepEqual(all[13], { device: 'phone', seat: 0, seed: 2 });
  const { jobs } = pageJobs({ seeds: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12], seats: nations, devices, rotate: true }), six = jobs.slice(0, 12);
  assert.equal(jobs.length, 24); assert.deepEqual(jobs.filter(j => j.device === 'phone').map(j => `${j.seed}:${j.seat}`).slice(4, 9), ['5:4', '6:5', '7:0', '8:1', '9:2']);
  // (a comparison takes twelve of them, and they hold worlds enough for a range)
  const set = six.map(j => ({ ...rec('guided', j.seat, j.seed), kind: 'browser', device: j.device })), p = pairUp(set, set);
  assert.equal(p.refused, undefined); assert.equal(p.a.length, 12); assert.ok(new Set(p.a.map(r => r.seed)).size >= MIN_SEEDS);
  assert.match(pageJobs({ seeds: [1, 2, 3, 4], seats: nations, devices, rotate: true }).refused, /4 worlds are no multiple of 6 nations/, 'a nation played more often than another');
});
