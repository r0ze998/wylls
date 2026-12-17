// standard-zoom-snap (F-1 of reports/verify-bot-standard-move-delta.md): the viewer's standard that moves to another
// side of its village (bot-standard-move, owner r0ze Q-BOT-4 (a)) in an arc over STANDARD_MOVE_MS must not snap when
// the zoom crosses a level edge during the arc. The change of level dissolves: the last picture of the old level is
// kept as a still and fades over the new one (map/fmap.mjs LOD_FADE_MS). A moving standard is left out of that still
// and painted live over it in the new level's frame (map/fmap.mjs paintStandards, `F.leave` / `F.lifted`), so both
// levels show one standard at the place of its arc now. A standard at rest, reduced motion (no dissolve at all), the
// end spot and the timing are as before.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { STANDARD_MOVE_MS, standardMoveAt } from '../../permutation-server/web/frontier/map/ownland.mjs';
import { FrontierMap } from '../../permutation-server/web/frontier/map/fmap.mjs';
import { villageKey } from '../../permutation-server/web/frontier/map/ownland.mjs';
import { tileHex } from '../../permutation-server/web/frontier/fgeo.mjs';

const v = { p: 0, q: 0, tile: 0, tier: 1 }, h = tileHex(0, 0, 0);
const find = (dq, dr) => { for (let p = -1; p <= 1; p++) for (let q = -1; q <= 1; q++) for (let t = 0; t < 400; t++) { const x = tileHex(p, q, t); if (x && x.q === h.q + dq && x.r === h.r + dr) return { p, q, tile: t }; } return null; };
const ne = find(1, -1);
const survey = plots => ({ board: { work: { ...v, plots } } });
const NE = [{ ...ne, item: 0, copies: [5] }];

// a context that counts what is painted (every call is a no-op; the pole's lines are where the standard is)
function recorder() {
  const lines = [];
  let transform = { tag: 'world' };
  const stack = [];
  const ctx = new Proxy({}, {
    get: (_, k) => k === 'moveTo' || k === 'lineTo' ? (x, y) => lines.push([x, y])
      : k === 'save' ? () => stack.push(transform)
      : k === 'restore' ? () => { if (stack.length) transform = stack.pop(); }
      : k === 'getTransform' ? () => ({ ...transform })
      : k === 'setTransform' ? m => { transform = m && typeof m === 'object' ? m : { tag: 'other' }; }
      : k === 'measureText' ? () => ({ width: 10 })
      : typeof k === 'string' ? () => {} : undefined,
    set: () => true,
  });
  return { ctx, lines, now: () => transform };
}
const frame = (m, fx, extra = {}) => ({ lod: 'tile', z: 1, fx, still: false, villages: [v], lands: () => [], survey: survey(NE), faction: 0, up: null, ...extra });
const map = () => { const m = Object.create(FrontierMap.prototype); m.floodOf = () => null; return m; };

test('through a dissolve the moving standard is left out of the old level\'s still and painted live over it', () => {
  const m = map();
  m.standardSpot(v, survey([]), 0);                       // first seen: on the right
  assert.equal(m.standardSpot(v, survey(NE), 1000).from, 'right', 'a building on NE: the arc begins');
  const mid = 1000 + STANDARD_MOVE_MS / 2;
  // the old level's still (paintScene `still: true, leave`): no standard in it, its village's key is told
  const old = recorder(), leave = new Set();
  m.paintStandards(old.ctx, frame(m, mid, { leave }));
  assert.equal(old.lines.length, 0, 'nothing of the moving standard in the still');
  assert.deepEqual([...leave], [villageKey(v)]);
  // the new level's frame (paintScene `lifted`): the standard is not painted under the still, but kept for after it
  const neu = recorder(), over = { keys: leave, paint: [] };
  const F = frame(m, mid, { lifted: over });
  m.paintStandards(neu.ctx, F);
  assert.equal(neu.lines.length, 0, 'not under the fading still');
  assert.equal(over.paint.length, 1, 'one painter kept for over the still');
  assert.equal(F.live, true, 'the frame keeps moving');
  neu.ctx.setTransform({ tag: 'fade' });                  // the still is laid over with its own transform
  over.paint[0]();
  assert.ok(neu.lines.length > 0, 'painted over the still');
  assert.deepEqual(neu.now(), { tag: 'fade' }, 'the transform is given back');
  // at the same place as a frame without any dissolve: the arc's place now
  const plain = recorder();
  m.paintStandards(plain.ctx, frame(m, mid));
  assert.deepEqual(neu.lines, plain.lines, 'the same standard, at the same point of its arc, as without a dissolve');
  assert.ok(standardMoveAt('right', 'left', 0.5).lift > 0);
});

test('a standard at rest stays in the still as before; reduced motion is untouched; the end spot and timing are the same', () => {
  const m = map();
  m.standardSpot(v, survey(NE), 0);                       // first seen with the building: up-left at once
  const s = recorder(), leave = new Set();
  m.paintStandards(s.ctx, frame(m, 50, { leave }));
  assert.ok(s.lines.length > 0, 'a resting standard is in the still');
  assert.equal(leave.size, 0);
  // a key that was left out but has landed by now is still painted over the still (it is not in the still)
  const n = recorder(), over = { keys: new Set([villageKey(v)]), paint: [] };
  m.paintStandards(n.ctx, frame(m, 60, { lifted: over }));
  assert.equal(n.lines.length, 0); assert.equal(over.paint.length, 1);
  // a key not left out: painted at once, as before
  const o = recorder(), none = { keys: new Set(['elsewhere']), paint: [] };
  m.paintStandards(o.ctx, frame(m, 70, { lifted: none }));
  assert.ok(o.lines.length > 0); assert.equal(none.paint.length, 0);
  // reduced motion: the side changes at once, nothing moves, nothing is left out
  const r = map(), rl = new Set(), rr = recorder();
  r.standardSpot(v, survey([]), 0, true);
  r.paintStandards(rr.ctx, frame(r, 100, { still: true, leave: rl }));
  assert.equal(rl.size, 0); assert.ok(rr.lines.length > 0);
  // the arc's end and its length are not changed
  const e = map();
  e.standardSpot(v, survey([]), 0);
  e.standardSpot(v, survey(NE), 1000);
  assert.equal(e.standardSpot(v, survey(NE), 1000 + STANDARD_MOVE_MS - 1).from, 'right');
  assert.equal(e.standardSpot(v, survey(NE), 1000 + STANDARD_MOVE_MS).from, 'left');
  // the world chart has no standards (the beacon): nothing is left out or kept
  const w = recorder(), wl = new Set();
  e.paintStandards(w.ctx, frame(e, 1100, { lod: 'world', leave: wl }));
  assert.equal(wl.size, 0); assert.equal(w.lines.length, 0);
});

test('the draw: the still leaves moving standards out only when the new level has standards; they are painted after the still (source lines)', () => {
  const src = readFileSync(new URL('../../permutation-server/web/frontier/map/fmap.mjs', import.meta.url), 'utf8');
  assert.match(src, /const left = lod !== 'world' \? new Set\(\) : null;\n\s+this\.paintScene\(ctx, src, gv, was, gsize, gr, \{ now, table, quad: quadOf\(v, T\), up, still: true, leave: left \}\);/);
  assert.match(src, /this\.fade = \{ view: \{ \.\.\.gv \}, since: now, t0: null, left \};/);
  assert.match(src, /const lifted = this\.fade\?\.left\?\.size \? \{ keys: this\.fade\.left, paint: \[\] \} : null;\n\s+const out = this\.paintScene\([^\n]*, lifted \}\);/);
  // after the still is laid over (and also in the frame it ends in)
  const i = src.indexOf('ctx.drawImage(this.fadeCv, 0, 0);'), j = src.indexOf('for (const paint of lifted?.paint ?? []) paint();');
  assert.ok(i > 0 && j > i, 'the kept standards are painted after the fading still');
  assert.ok(src.slice(i, j).includes('\n    }\n'), 'outside the fade block: also run in the frame the dissolve ends');
  assert.match(src, /F\.seen = seen; F\.up = up; F\.dpr = dpr; F\.leave = leave; F\.lifted = lifted;/);
  assert.match(src, /\n    this\.paintStandards\(ctx, F\);\n/);
  // reduced motion makes no dissolve at all (unchanged)
  assert.match(src, /if \(lod !== was && this\.art && this\.painted && motion && travelled\) \{/);
});
