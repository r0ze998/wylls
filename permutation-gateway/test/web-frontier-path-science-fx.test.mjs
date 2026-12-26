// path-science (WYL-16 path effects): the science path's effects trigger on the right game events and never change
// state. Keyless: hand-made goal records (screens/demoscience.mjs recordOf shape), a recording fake engine, pure calls.
import { test, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { setLang } from '../../permutation-server/web/lang.mjs';
import { scienceBeats, playBeat, librariesOf, libraryState, paintLibraries, capPct, sciFly, markCaps, SCI_FX_TEXT, LIBRARY_ITEM } from '../demo/src/pathfx-science.mjs';

afterEach(() => setLang('ja'));
const RULES = { need: 3, cost: 60, discountBpsPerNation: 2000, discountMaxNations: 3 };
/** A goal record: player 1, `mine` = per tech {pledged, known}, `by` = per tech the nations that know it (first = all of them at bell 50). */
function rec({ mine = [{}, {}, {}, {}], by = [[], [], [], []], posted = 40, player = 1, result = null, start = 41, costs = [60, 60, 60, 60] } = {}) {
  const techs = [0, 1, 2, 3].map(i => ({ id: i, key: ['agriculture', 'masonry', 'bronze', 'roads'][i], cost: costs[i], pledged: mine[i].pledged ?? 0, known: !!mine[i].known,
    knownBy: by[i], first: by[i].length ? { bell: 50, nations: by[i].slice() } : null }));
  const known = [0, 1, 2, 3, 4, 5].map(n => by.filter(b => b.includes(n)).length);
  return { posted, player, turn: 60, result, science: { rules: { ...RULES }, start, techs, known, at: known.map(() => [null, null, null, null]), village: 12, perHour: 6 } };
}
const deepFreeze = o => { if (o && typeof o === 'object') { Object.values(o).forEach(deepFreeze); Object.freeze(o); } return o; };
function fakeFx() {
  const calls = [];
  return { calls, play: (name, a) => calls.push({ name, a }), shake: (px, ms) => calls.push({ name: 'shake', a: { px, ms } }), sound: (n) => calls.push({ name: `sound:${n}` }) };
}
const HOME = { p: 0, q: 0, tile: 30 }, LIB = { p: 0, q: 0, tile: 31 };

test('no beats for the first record (a reload replays nothing), a player change or a world without science', () => {
  assert.deepEqual(scienceBeats(null, rec()), []);
  assert.deepEqual(scienceBeats(rec({ player: 2 }), rec({ mine: [{ pledged: 9 }, {}, {}, {}] })), []);
  assert.deepEqual(scienceBeats({ posted: 1, player: 1 }, { posted: 1, player: 1 }), []);
  assert.deepEqual(scienceBeats(rec({ posted: null }), rec({ posted: null, mine: [{ pledged: 9 }, {}, {}, {}] })), []);
});

test('a contribution is a give beat with the amount the record shows; the same record twice gives nothing', () => {
  const a = rec(), b = rec({ mine: [{}, { pledged: 14 }, {}, {}] });
  assert.deepEqual(scienceBeats(a, b), [{ kind: 'give', tech: 1, amount: 14 }]);
  assert.deepEqual(scienceBeats(b, b), []);
});

test('a tech learned: learned beat (first when no nation knew it before), k/need from the record', () => {
  const a = rec({ mine: [{ pledged: 50 }, {}, {}, {}] });
  const b = rec({ mine: [{ pledged: 60, known: true }, {}, {}, {}], by: [[1], [], [], []] });
  assert.deepEqual(scienceBeats(a, b), [{ kind: 'give', tech: 0, amount: 10 }, { kind: 'learned', tech: 0, first: true, k: 1, need: 3 }]);
  // learned after another nation: not first
  const c = rec({ mine: [{ pledged: 40 }, {}, {}, {}], by: [[4], [], [], []], costs: [48, 60, 60, 60] });
  const d = rec({ mine: [{ pledged: 48, known: true }, {}, {}, {}], by: [[4, 1], [], [], []], costs: [48, 60, 60, 60] });
  d.science.techs[0].first = { bell: 50, nations: [4] };
  assert.deepEqual(scienceBeats(c, d).filter(x => x.kind === 'learned'), [{ kind: 'learned', tech: 0, first: false, k: 1, need: 3 }]);
});

test('a rival learns: rival beat; first + not known to the player = the cap note', () => {
  const a = rec(), b = rec({ by: [[], [4], [], []], costs: [60, 48, 60, 60] });
  assert.deepEqual(scienceBeats(a, b), [{ kind: 'rival', tech: 1, nation: 4, first: true, cap: true }]);
  assert.equal(capPct(b.science.techs[1], b.science.rules), 20);
  assert.equal(capPct(b.science.techs[0], b.science.rules), 0);
  const c = rec({ by: [[], [4, 2], [], []], costs: [60, 36, 60, 60] });
  c.science.techs[1].first = { bell: 50, nations: [4] };
  assert.deepEqual(scienceBeats(b, c), [{ kind: 'rival', tech: 1, nation: 2, first: false, cap: false }]);
});

test('the path complete beat once the player reaches need', () => {
  const a = rec({ mine: [{ known: true }, { known: true }, { pledged: 50 }, {}], by: [[1], [1], [], []] });
  const b = rec({ mine: [{ known: true }, { known: true }, { pledged: 60, known: true }, {}], by: [[1], [1], [1], []] });
  const beats = scienceBeats(a, b);
  assert.deepEqual(beats.at(-1), { kind: 'complete', k: 3, need: 3 });
  assert.equal(scienceBeats(b, b).length, 0);
});

test('beats and the moments never change the records', () => {
  const a = deepFreeze(rec({ mine: [{ pledged: 50 }, {}, {}, {}] }));
  const b = deepFreeze(rec({ mine: [{ pledged: 60, known: true }, {}, {}, {}], by: [[1], [4], [], []], costs: [60, 48, 60, 60] }));
  const before = JSON.stringify([a, b]);
  const beats = scienceBeats(a, b);
  const fx = fakeFx();
  for (const x of beats) playBeat(fx, x, { home: HOME, libs: [LIB], doc: null, rules: b.science.rules, techs: b.science.techs });
  assert.equal(JSON.stringify([a, b]), before);
  assert.ok(fx.calls.length > 0);
});

test('learned plays the banner, the map pulse from home, every Library flares, a small shake; world first is larger', () => {
  setLang('en');
  const fx = fakeFx();
  playBeat(fx, { kind: 'learned', tech: 1, first: false, k: 1, need: 3 }, { home: HOME, libs: [LIB], doc: null });
  const names = fx.calls.map(c => c.name);
  for (const n of ['banner', 'flash', 'ripple', 'glow', 'pillar', 'shake']) assert.ok(names.includes(n), n);
  const band = fx.calls.find(c => c.name === 'banner').a;
  assert.equal(band.title, 'Masonry learned');
  assert.equal(band.sub, 'Your nation knows 1 of the 3 techs');
  assert.ok(fx.calls.find(c => c.name === 'shake').a.px <= 4);
  const fx2 = fakeFx();
  playBeat(fx2, { kind: 'learned', tech: 1, first: true, k: 1, need: 3 }, { home: HOME, libs: [LIB], doc: null });
  assert.equal(fx2.calls.find(c => c.name === 'banner').a.title, 'First in the world — Masonry');
  assert.ok(fx2.calls.some(c => c.name === 'burst' && c.a.kind === 'coin'));
  assert.ok(fx2.calls.filter(c => c.name === 'ripple').length > fx.calls.filter(c => c.name === 'ripple').length);
  setLang('ja');
  const fx3 = fakeFx();
  playBeat(fx3, { kind: 'learned', tech: 1, first: true, k: 1, need: 3 }, { home: HOME, libs: [], doc: null });
  assert.equal(fx3.calls.find(c => c.name === 'banner').a.title, '世界初 — 石工');
});

test('give: the village and its Libraries ripple; with no card on the page nothing flies (no target)', () => {
  const fx = fakeFx();
  playBeat(fx, { kind: 'give', tech: 0, amount: 12 }, { home: HOME, libs: [LIB], doc: null });
  assert.equal(fx.calls.filter(c => c.name === 'ripple').length, 2);
  assert.equal(fx.calls.filter(c => c.name === 'sciFly').length, 0);
});

test('complete: the chronicle moment (banner + seal + pillars), after the learned moment has played', () => {
  setLang('en');
  const fx = fakeFx();
  playBeat(fx, { kind: 'complete', k: 3, need: 3 }, { home: HOME, libs: [LIB, { p: 0, q: 0, tile: 32 }], doc: null });
  const band = fx.calls.find(c => c.name === 'banner').a;
  assert.equal(band.title, 'An age of learning');
  assert.ok(band.delay >= 2.8, 'waits for the learned banner');
  assert.equal(fx.calls.filter(c => c.name === 'pillar').length, 2);
  assert.ok(fx.calls.some(c => c.name === 'stamp'));
});

test('Library positions come from the board record: finished copies only, Library item only', () => {
  const work = { plots: [{ p: 0, q: 0, tile: 31, item: LIBRARY_ITEM, copies: ['100', '300'] }, { p: 0, q: 0, tile: 32, item: 0, copies: ['100'] }, { p: 0, q: 0, tile: 33, item: LIBRARY_ITEM, copies: ['900'] }] };
  assert.deepEqual(librariesOf(work, 200), [{ p: 0, q: 0, tile: 31, level: 1 }]);
  assert.deepEqual(librariesOf(work, 1000), [{ p: 0, q: 0, tile: 31, level: 2 }, { p: 0, q: 0, tile: 33, level: 1 }]);
  assert.deepEqual(librariesOf(null, 5), []);
});

test('Library tile state: active while research runs, off at the result; k capped at need', () => {
  assert.deepEqual(libraryState(rec({ by: [[1], [], [], []], mine: [{ known: true }, {}, {}, {}] })), { active: true, k: 1, need: 3 });
  assert.equal(libraryState(rec({ result: { state: 'won' } })).active, false);
  assert.equal(libraryState(rec({ start: null })).active, false);
  assert.equal(libraryState({}), null);
});

test('the painter: lamp pool + pips in every motion level, motes only in full motion; nothing at the far view', () => {
  const log = [];
  const ctx = new Proxy({}, { get: (o, k) => (k in o ? o[k] : typeof k === 'string' ? (...a) => log.push(k) : undefined), set: (o, k, v) => { o[k] = v; return true; } });
  const libs = [{ x: 0, y: 0, level: 1, seed: 0.3 }], state = { active: true, k: 2, need: 3 };
  const st = mode => ({ t: 1.2, zoom: 1, px: 1, mode, view: { x: 0, y: 0, zoom: 1 }, size: { width: 800, height: 600 } });
  assert.equal(paintLibraries(ctx, st('full'), libs, state, null), 1);
  const arcsFull = log.filter(k => k === 'arc').length;
  log.length = 0;
  assert.equal(paintLibraries(ctx, st('reduced'), libs, state, null), 1);
  const arcsReduced = log.filter(k => k === 'arc').length;
  assert.equal(arcsReduced, 3, 'the three tech pips');
  assert.ok(arcsFull > arcsReduced, 'motes in full motion');
  log.length = 0;
  assert.equal(paintLibraries(ctx, st('off'), libs, state, null), 1);
  assert.equal(log.filter(k => k === 'arc').length, 3, 'Effects off: the pips (information) stay, no motes');
  log.length = 0;
  assert.equal(paintLibraries(ctx, { ...st('full'), zoom: 0.2 }, libs, state, null), 0);
  assert.equal(paintLibraries(ctx, st('full'), [{ x: 5000, y: 0, level: 1, seed: 0 }], state, null), 0, 'out of view');
});

test('sciFly travels only in full motion and needs its target on the page', () => {
  assert.equal(sciFly({ p: 0, q: 0, tile: 30, to: null }, { mode: 'reduced' }), null);
  assert.equal(sciFly({ p: 0, q: 0, tile: 30, to: null }, { mode: 'full' }), null);
});

test('markCaps without a card does nothing; EN and JA words for every line', () => {
  assert.equal(markCaps(null, [], RULES), 0);
  for (const L of ['en', 'ja']) {
    const t = SCI_FX_TEXT[L];
    for (const k of ['learned', 'learnedSub', 'first', 'firstSub', 'give', 'cap', 'capNote', 'rival', 'completeSub']) assert.equal(typeof t[k], 'function', `${L}.${k}`);
    assert.ok(t.complete.length > 0);
  }
});
