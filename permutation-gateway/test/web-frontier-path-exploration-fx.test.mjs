// path-effects / EXPLORATION (owner r0ze 2026-12-07 23:41, inbox 2342 / 2345): the walletless demo's exploration effects
// (demo/src/pathexplore.mjs) — the marker's standard (tile design), the moments it plays on the exploration log's own
// entries, the holding counter's beats, the fog lifting / newly explored tiles — fire on the right game events, obey
// Effects off / reduced motion, and never change the world or the record they read.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as X from '../demo/src/pathexplore.mjs';
import { fx as pageFx } from '../../permutation-server/web/frontier/fx/engine.mjs';
import { installEffects } from '../../permutation-server/web/frontier/fx/effects.mjs';
import { forceMotion } from '../../permutation-server/web/frontier/fx/motion.mjs';
import { createBus } from '../../permutation-server/web/frontier/fx/bus.mjs';
import { hexKey, L3, L2 } from '../../permutation-server/web/frontier/map/survey.mjs';
import { NATION_FILL } from '../../permutation-server/web/frontier/palette.mjs';

const src = f => readFileSync(new URL(f, import.meta.url), 'utf8');
const AT = { p: 1, q: -2, tile: 37 };
const deepFreeze = o => { if (o && typeof o === 'object' && !Object.isFrozen(o)) { Object.freeze(o); for (const v of Object.values(o)) deepFreeze(v); } return o; };

test('the marker tile: a standard over the same cairn / pole / pennant, a survey ring, the hold as an arc only while held', () => {
  const none = X.markerStandardSvg(null), held = X.markerStandardSvg(3, 20, 65), done = X.markerStandardSvg(1, 65, 65);
  for (const s of [none, held, done]) {
    // (the recs1m3 test pins these paths in map/goalmarker.mjs: the launcher's copy of the same mark)
    assert.ok(s.includes('M4 24h16l-2-5H6zM7 19h10l-1.5-4h-7zM9 15h6l-1-3h-4z') && s.includes('M12.7 2h8l-2.2 2.6 2.2 2.6h-8z') && s.includes('M12 12V1.5'));
    assert.match(s, /stroke="#7fc4e8"[^>]*stroke-dasharray="3 2.4"/, 'the dashed sky-blue survey ring: not explored yet');
    assert.match(s, /aria-hidden="true"/);
  }
  assert.doesNotMatch(none, /data-dg-hold/, 'nobody holds it: no arc');
  assert.match(none, /fill="#d8d2c0"/, 'grey pennant');
  assert.match(held, new RegExp(`fill="${NATION_FILL[3]}"`), 'the holder\'s colour');
  assert.match(held, /data-dg-hold="31"/, '20 / 65 of the ring');
  assert.match(done, /data-dg-hold="100"/);
  assert.match(X.markerStandardSvg(2, 999, 65), /data-dg-hold="100"/, 'capped');
});

test('the moments come from the exploration log\'s own entries, once each, with own / against', () => {
  const log = deepFreeze([{ bell: 3, kind: 'posted', marker: AT }, { bell: 9, kind: 'expedition', nation: 3, ok: true }, { bell: 12, kind: 'planted', nation: 1 },
    { bell: 14, kind: 'contest', nation: 3 }, { bell: 15, kind: 'lost', nation: 1, by: 3, held: 3 }, { bell: 15, kind: 'planted', nation: 3 }, { bell: 80, kind: 'founded', nation: 3 }]);
  const all = X.exploreMoments(log, 0, 1);
  assert.deepEqual(all.map(m => [m.kind, m.nation, m.own, m.against]), [['planted', 1, true, false], ['contest', 3, false, true], ['lost', 1, true, false], ['planted', 3, false, false], ['founded', 3, false, false]], 'no posting, no expedition');
  assert.deepEqual(X.exploreMoments(log, 4, 1).map(m => m.kind), ['lost', 'planted', 'founded'], 'only after `from` (a moment is played once)');
  assert.equal(all[2].held, 3); assert.equal(all[2].by, 3);
  assert.deepEqual(X.exploreMoments(null, 0, 1), []);
});

test('the holding counter: tick / half / final only for the player\'s own hold, only when it grows', () => {
  assert.equal(X.holdBeat(10, 11, 65, true), 'tick');
  assert.equal(X.holdBeat(32, 33, 65, true), 'half');
  assert.equal(X.holdBeat(30, 40, 65, true), 'half', 'a skipped turn still crosses half');
  assert.equal(X.holdBeat(59, 60, 65, true), 'final');
  assert.equal(X.holdBeat(64, 65, 65, true), null, 'at the hold: the founding speaks');
  assert.equal(X.holdBeat(11, 11, 65, true), null);
  assert.equal(X.holdBeat(12, 11, 65, true), null);
  assert.equal(X.holdBeat(10, 11, 65, false), null, 'a rival\'s count: no beat');
});

test('the plans: the player\'s plant / loss / founding are big (banner + shake), a rival\'s a tag; EN + JA words, no "AI"', () => {
  const plan = (kind, own, extra = {}) => X.momentPlan({ kind, nation: own ? 1 : 3, own, against: !own, bell: 20, ...extra }, AT, 65, X.EXPLORE_TEXT.en);
  const what = p => p.map(x => x.play ?? 'shake');
  assert.deepEqual(what(plan('planted', true)), ['ripple', 'burst', 'dust', 'shake', 'banner']);
  assert.equal(plan('planted', true).find(x => x.play === 'banner').args.tone, 'win');
  assert.equal(plan('planted', true).find(x => x.play === 'banner').args.sub, 'Hold it for 65 turns');
  assert.deepEqual(what(plan('planted', false)), ['ripple', 'burst', 'tag']);
  assert.equal(plan('planted', false).find(x => x.play === 'tag').args.tone, 'ember', 'a rival planting on the player\'s hold: ember');
  const lost = plan('lost', true, { by: 3, held: 12 });
  assert.deepEqual(what(lost), ['ripple', 'burst', 'burst', 'shake', 'banner']);
  assert.deepEqual(lost.find(x => x.shake).shake.slice(0, 2), [6, 220]);
  assert.equal(lost.find(x => x.play === 'banner').args.tone, 'loss');
  assert.match(lost.find(x => x.play === 'banner').args.sub, /drove you off after 12 turns/);
  assert.deepEqual(what(plan('founded', true)), ['ripple', 'ripple', 'burst', 'shake', 'banner']);
  assert.deepEqual(what(plan('contest', false)), ['spark', 'tag']);
  for (const p of [plan('planted', true), plan('lost', false), plan('founded', false)]) for (const x of p) if (x.args) assert.ok([x.args.p, x.args.q, x.args.tile].every(Number.isInteger) || x.play === 'banner', 'on the marker\'s tile');
  assert.deepEqual(X.momentPlan(null, AT, 65), []); assert.deepEqual(X.momentPlan({ kind: 'planted' }, null, 65), []);
  // the counter's beats
  assert.deepEqual(what(X.beatPlan('tick', AT, 11, 65, 1)), ['ripple'], 'a quiet turn: one small ring, no words');
  const half = X.beatPlan('half', AT, 33, 65, 1, X.EXPLORE_TEXT.en).find(x => x.play === 'banner');
  assert.equal(half.args.title, 'Halfway: 33 / 65', 'halfway: a banner (the marker may be off screen)');
  assert.ok(half.args.delay >= 1.6, 'after the turn\'s own banner');
  assert.equal(X.beatPlan('final', AT, 60, 65, 1, X.EXPLORE_TEXT.en).find(x => x.play === 'banner').args.title, '5 turns left');
  assert.equal(X.beatPlan('final', AT, 62, 65, 1, X.EXPLORE_TEXT.ja).find(x => x.play === 'tag').args.text, 'あと3ターン');
  for (const k of ['planted', 'lost', 'founded']) assert.ok(plan(k, true).find(x => x.play === 'banner').args.delay >= 1.6, `${k}: after the turn banner`);
  assert.deepEqual(X.beatPlan(null, AT, 1, 65, 1), []);
  // words
  for (const l of ['en', 'ja']) for (const [k, v] of Object.entries(X.EXPLORE_TEXT[l])) {
    const said = typeof v === 'function' ? v('Dunmar', 12) : v;
    assert.ok(String(said).length > 0, `${l}.${k}`);
    assert.doesNotMatch(String(said), /\bAI\b|season|シーズン/i, `${l}.${k}`);
  }
  assert.deepEqual(Object.keys(X.EXPLORE_TEXT.en).sort(), Object.keys(X.EXPLORE_TEXT.ja).sort());
});

test('the fog lifting: the edge toward the fog sheds mist; newly explored tiles shimmer, then settle; reduced = rim only; off = nothing', () => {
  // a row of three fresh tiles; to their east the fog (L2), elsewhere sight
  const tiles = [{ q: 0, r: 0, at: 0 }, { q: 1, r: 0, at: 0.08 }, { q: 2, r: 0, at: 0.16 }];
  const levels = new Map(); for (let q = -3; q <= 3; q++) for (let r = -3; r <= 3; r++) levels.set(hexKey(q, r), q >= 3 ? L2 : L3);
  const edge = X.revealEdge(tiles, k => levels.get(k));
  assert.deepEqual(edge.map(e => [e.q, e.r]), [[2, 0]], 'only the tile beside the fog');
  assert.ok(edge[0].dq > 0, 'its mist goes toward the fog');
  assert.equal(X.revealEdge(Array.from({ length: 40 }, (_, i) => ({ q: i, r: 0 })), () => 0, 10).length, 10, 'capped');
  const mist = X.revealPlan(tiles, k => levels.get(k));
  assert.equal(mist.length, 1); assert.equal(mist[0].args.kind, 'mist');
  const full = X.settleSpec(tiles, 'full'), reduced = X.settleSpec(tiles, 'reduced');
  assert.equal(X.settleSpec(tiles, 'off'), null, 'Effects off: decoration only, so nothing');
  assert.equal(X.settleSpec([], 'full'), null);
  assert.equal(full.layer, 'ground');
  assert.ok(full.dur > X.EXPLORE_FX.settle && full.dur < X.EXPLORE_FX.settle + 1.5, `settles in ~${X.EXPLORE_FX.settle} s (${full.dur})`);
  assert.ok(reduced.dur < 1.5, 'reduced: a short fade');
  // drawing: no new colour strings per frame (quantised ramps), a fill (the sheen) only in full motion
  for (const [spec, sheen] of [[full, true], [reduced, false]]) {
    const styles = new Set(); let fills = 0, strokes = 0;
    const ctx = { beginPath() {}, moveTo() {}, lineTo() {}, closePath() {}, fill() { fills++; }, stroke() { strokes++; }, set fillStyle(v) { styles.add(v); }, set strokeStyle(v) { styles.add(v); }, set lineWidth(v) {} };
    for (let t = 0; t <= spec.dur; t += 1 / 60) spec.draw(ctx, { t, px: 1 });
    assert.ok(strokes > 0, 'the rim');
    assert.equal(fills > 0, sheen, sheen ? 'the wave of light' : 'reduced: no sheen');
    assert.ok(styles.size <= 50, `colours come from a fixed ramp (${styles.size})`);
  }
});

test('Effects off / reduced on the real engine: decoration is dropped, the banner and tags (information) remain', () => {
  installEffects(pageFx);
  try {
    forceMotion('off');
    const plan = X.momentPlan({ kind: 'planted', nation: 1, own: true, against: false, bell: 20 }, AT, 65, X.EXPLORE_TEXT.en);
    const kept = plan.filter(x => x.play).flatMap(x => pageFx.play(x.play, x.args).map(() => x.play));
    assert.deepEqual(kept, ['banner'], 'off: only the words');
    assert.equal(pageFx.shake(3, 160), false, 'off: no shake');
    forceMotion('reduced');
    assert.equal(pageFx.play('burst', { ...AT, kind: 'spark', n: 6 }).length, 0, 'reduced: no particles');
    assert.equal(pageFx.shake(6, 220), false, 'reduced: no shake');
    assert.ok(pageFx.play('ripple', { ...AT }).length > 0, 'reduced: a ring that fades');
  } finally { forceMotion(null); }
});

test('the page wiring plays on the right events and never changes the world or its record', async () => {
  const bus = createBus();
  const played = [], shaken = [], added = [];
  const fake = { play: (n, a) => { played.push([n, a]); return [{}]; }, shake: (...a) => { shaken.push(a); return true; }, add: s => { added.push(s); return {}; },
    clock: { now: () => 10 }, map: { source: () => ({ survey: SURVEY }) } };
  let SURVEY = null;
  const log = [{ bell: 3, kind: 'posted', marker: AT }];
  let rec = { player: 1, result: null, exploration: { marker: AT, rules: { holdBells: 65 }, holder: null, held: 0 } };
  const world = { explorationLog: () => log, goal: () => rec };
  const snap = () => JSON.stringify({ log, rec });
  const h = X.startExploreFx({ fx: fake, on: (t, f) => bus.on(t, f), world: async () => world, every: 1e9, mode: () => 'full' });
  try {
    await h.poll(true);
    assert.equal(played.length, 0, 'the first look tells nothing old');
    // the player plants: one moment
    log.push({ bell: 12, kind: 'planted', nation: 1 });
    rec = { ...rec, exploration: { ...rec.exploration, holder: 1, held: 0 } };
    deepFreeze(log.at(-1)); deepFreeze(rec);
    let before = snap();
    await h.poll(false);
    assert.equal(snap(), before, 'nothing written to the log or the record');
    assert.ok(played.some(([n, a]) => n === 'banner' && a.tone === 'win'), 'the plant\'s banner');
    assert.equal(shaken.length, 1);
    await h.poll(false);
    const n0 = played.length;
    await h.poll(false);
    assert.equal(played.length, n0, 'told once');
    // turns pass: the counter beats (the bell is the bus's own event)
    for (const held of [1, 2, 33]) {
      rec = deepFreeze({ ...rec, exploration: { ...rec.exploration, held } });
      before = snap();
      bus.emit('bell', { turn: 12 + held });
      await new Promise(r => setTimeout(r, 0)); await h.poll(true);
      assert.equal(snap(), before);
    }
    assert.ok(played.some(([n, a]) => n === 'banner' && /33 \/ 65/.test(a.title)), 'the halfway banner');
    // land comes out of the chart: the settle and the edge's mist
    const reveals = new Map([[hexKey(0, 0), 10_000], [hexKey(1, 0), 10_080]]);
    SURVEY = { reveals, tiles: new Map([[hexKey(0, 0), L3], [hexKey(1, 0), L3]]) };
    bus.emit('reveal', { n: 2 });
    assert.equal(added.length, 1); assert.equal(added[0].name, 'explore-settle');
    assert.ok(played.some(([n, a]) => n === 'burst' && a.kind === 'mist'));
    bus.emit('reveal', { n: 2 });
    assert.equal(added.length, 1, 'the same reveal is not played twice');
    assert.equal(globalThis.__wyllsExploreFx.reveals, 1);
    // after the result: nothing more (the result screen speaks)
    log.push({ bell: 80, kind: 'founded', nation: 1 });
    rec = deepFreeze({ ...rec, result: { state: 'won', bell: 80 } });
    const n1 = played.length;
    await h.poll(true);
    assert.equal(played.length, n1);
  } finally { h.stop(); }
  assert.equal(bus.count('bell') + bus.count('reveal'), 0, 'stop() unsubscribes');
});

test('the demo wiring: goalhud draws the standard, page-app starts the effects; the module writes no world input', () => {
  const g = src('../demo/src/goalhud.mjs'), p = src('../demo/src/page-app.mjs'), m = src('../demo/src/pathexplore.mjs');
  // (lazy-pathfx: pathexplore.mjs comes in the path effects' chunk, pathfx-lazy.mjs, for the card and for page-app)
  const lazy = src('../demo/src/pathfx-lazy.mjs');
  assert.match(lazy, /export \{ startExploreFx, markerStandardSvg \} from '\.\/pathexplore\.mjs';/);
  assert.match(g, /pathMods\?\.markerStandardSvg\?\.\(Number\.isInteger\(n\) \? n : null, held, hold\)/);
  assert.match(g, /\$\{markerSvg\(xm\.holder, xm\.held, xm\.hold\)\}<span>/);
  assert.match(p, /pathFxChunk\(\)\.then\(\(\{ startExploreFx \}\) => whenParsed\(\(\) => startExploreFx\(\)\)/);
  assert.doesNotMatch(m, /fetch\(|\.post\(|testPlay|localStorage|sessionStorage|\.save\(|invalidate|FS\./, 'reads only: no request, no world input, no page state');
  assert.doesNotMatch(m, /Math\.random/, 'seeded only');
  assert.doesNotMatch(m, /audio\(\)|\.sound\(/, 'no sound of its own');
});
