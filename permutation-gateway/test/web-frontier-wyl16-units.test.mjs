// WYL-16 (3) (owner r0ze 2026-12-07, inbox 2026-12-07-2021-r0ze-characters-effects.md): bigger hosts on their tiles,
// idle micro-animations, and the screen shake's own off switch. Visual only: no rule, damage or number changes.
// The live picture is checked by permutation-gateway/demo/wyl16-units-check.mjs (fill measured on the tilted board,
// overlap with villages / buildings, reduced motion, frame times).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { hostSize, hostTop, hostIdle, HOST_FILL, HOST_SHARE, MINI_EXTENT, BREATH_AMP, BREATH_S, HORSE_SHIFT } from '../../permutation-server/web/frontier/people/hoststage.mjs';
import { MINI_KINDS, MINI_CELL_U, paintMini } from '../../permutation-server/web/frontier/people/minis.mjs';
import { provinceTokens } from '../../permutation-server/web/frontier/people/units.mjs';
import { resolveShake, setShakeSource, shakeWanted, shakeOn, forceMotion, SHAKE_LEVELS } from '../../permutation-server/web/frontier/fx/motion.mjs';
import { createEngine } from '../../permutation-server/web/frontier/fx/engine.mjs';
import * as fui from '../../permutation-server/web/frontier/fui.mjs';
import { RADIUS, FLATTEN } from '../../permutation-server/web/map.mjs';

const WEB = new URL('../../permutation-server/web/frontier/', import.meta.url);
const src = rel => readFileSync(new URL(rel, WEB), 'utf8');

test('every unit kind has a measured extent, and a host fills HOST_FILL of its hex on the flat plane by its larger side', () => {
  assert.deepEqual(Object.keys(MINI_EXTENT).sort(), [...MINI_KINDS].sort());
  for (const kind of MINI_KINDS) {
    const s = hostSize(kind), [h, w] = MINI_EXTENT[kind];
    const fillH = (h * MINI_CELL_U * s) / (2 * FLATTEN * RADIUS), fillW = (w * MINI_CELL_U * s) / (Math.sqrt(3) * RADIUS);
    assert.ok(Math.abs(Math.max(fillH, fillW) - HOST_FILL) < 1e-9, `${kind}: ${fillH.toFixed(3)} × ${fillW.toFixed(3)}`);
    assert.ok(fillH <= HOST_FILL + 1e-9 && fillW <= HOST_FILL + 1e-9, `${kind}: never past the fill on either side`);
    // larger than before (RADIUS × 0.66, the earlier token height at an ordinary zoom; × 1.3 the near view's boost at most)
    assert.ok(s > RADIUS * 0.66, `${kind}: ${s.toFixed(1)} > ${(RADIUS * 0.66).toFixed(1)}`);
  }
  // a rider is not drawn larger than a footman only because its horse is long
  assert.ok(hostSize('knight') < hostSize('spearman') && hostSize('horseman') < hostSize('spearman'));
});

test('a shared tile draws its hosts smaller: a village or a building on it, two or three nations side by side', () => {
  const one = hostSize('spearman');
  assert.equal(hostSize('spearman', { village: true }), one * HOST_SHARE.village);
  assert.equal(hostSize('spearman', { groups: 2 }), one * HOST_SHARE.two);
  assert.equal(hostSize('spearman', { groups: 3 }), one * HOST_SHARE.three);
  assert.equal(hostSize('spearman', { groups: 3, village: true }), one * HOST_SHARE.village, 'a village wins');
  for (const v of Object.values(HOST_SHARE)) assert.ok(v > 0.5 && v < 1);
  assert.equal(hostSize('nonsense'), one, 'an unknown kind is measured as a spearman');
  // the pill sits on the figure's head: under the cell's top, above the feet
  for (const kind of MINI_KINDS) { const s = hostSize(kind), top = hostTop(kind, s); assert.ok(top > s * 0.7 && top < s * MINI_CELL_U * 0.74, `${kind}: ${top / s}`); }
});

test('provinceTokens tells each token its groups and whether a village or a building stands on its tile', () => {
  const host = (id, faction, tile, unit = 0) => ({ id, faction, unit, tile, state: 1, troops: 200, stamina: 120 });
  const toks = provinceTokens({ p: 1, q: 1, hosts: [host(1, 0, 6), host(2, 1, 6), host(3, 2, 7, 2), host(4, 3, 9), host(5, 4, 12)], holdingTiles: new Set([12]), builtTiles: new Set([9]), viewerFaction: 0 });
  const by = Object.fromEntries(toks.filter(t => !t.character).map(t => [t.hosts[0], t]));
  assert.equal(by[1].groups, 2); assert.equal(by[2].groups, 2); assert.equal(by[1].village, false);
  assert.equal(by[3].groups, 1); assert.equal(by[3].kind, 'horseman');
  assert.equal(by[4].village, true, 'a building tile counts as a village for the figure');
  assert.equal(by[5].village, true);
  // a host on a building's tile stands where a village's hosts stand (in front, to the right), not on the building
  const plain = provinceTokens({ p: 1, q: 1, hosts: [host(4, 3, 9)], viewerFaction: 0 }).find(t => !t.character);
  assert.ok(by[4].x > plain.x && by[4].y > plain.y, 'stepped to the front right');
  // without builtTiles nothing changes (callers that do not pass it)
  assert.equal(plain.village, false);
});

test('idle: a standing figure breathes a few per cent about its feet, each on its own period; riders shift their weight now and then', () => {
  const seen = { sy: [], frames: 0 };
  for (let i = 0; i < 400; i++) {
    const t = i * 0.05, a = hostIdle(t, 0.3, 'spearman', { level: 'full' });
    assert.ok(a.sy >= 1 && a.sy <= 1 + BREATH_AMP.up + 1e-12 && a.sx <= 1 && a.sx >= 1 - BREATH_AMP.across - 1e-12);
    assert.equal(a.frame, 0); assert.equal(a.dx, 0);
    seen.sy.push(a.sy);
  }
  assert.ok(Math.max(...seen.sy) - Math.min(...seen.sy) > BREATH_AMP.up * 0.9, 'it does breathe');
  // two figures are not in step
  const d = [0, 0.5, 1, 1.5, 2].map(t => Math.abs(hostIdle(t, 0.1, 'archer', { level: 'full' }).sy - hostIdle(t, 0.6, 'archer', { level: 'full' }).sy));
  assert.ok(d.some(x => x > 0.002));
  // a rider: the step frame for a moment, about once per HORSE_SHIFT.every (± half), and only for HORSE_SHIFT.hold
  let on = 0, starts = 0, prev = 0;
  for (let i = 0; i < 6000; i++) { const f = hostIdle(i * 0.01, 0.42, 'knight', { level: 'full' }).frame; on += f; if (f && !prev) starts++; prev = f; }
  assert.ok(starts >= 60 / (HORSE_SHIFT.every * 1.5) - 1 && starts <= 60 / (HORSE_SHIFT.every * 0.5) + 1, `${starts} shifts in 60 s`);
  assert.ok(on * 0.01 <= starts * HORSE_SHIFT.hold + 0.02, 'each shift is short');
  for (const p of BREATH_S) assert.ok(p >= 3 && p <= 5, 'a resting breath: 12–20 a minute');
});

test('idle: nothing moves unless motion is full (prefers-reduced-motion, the player\'s Motion effects), or the figure is still', () => {
  for (const level of ['reduced', 'off']) for (const kind of ['spearman', 'knight']) for (const t of [0, 1.3, 7.7]) assert.deepEqual(hostIdle(t, 0.2, kind, { level }), { sx: 1, sy: 1, dx: 0, frame: 0 });
  assert.deepEqual(hostIdle(1.3, 0.2, 'spearman', { level: 'full', still: true }), { sx: 1, sy: 1, dx: 0, frame: 0 });
  assert.deepEqual(hostIdle(NaN, 0.2, 'spearman', { level: 'full' }), { sx: 1, sy: 1, dx: 0, frame: 0 });
  // through fx/motion.mjs (the default level): forced reduced → still
  forceMotion('reduced'); try { assert.deepEqual(hostIdle(2.1, 0.7, 'horseman'), { sx: 1, sy: 1, dx: 0, frame: 0 }); } finally { forceMotion(null); }
});

test('paintMini draws an idle pose about the feet, and a still pose exactly as before', () => {
  const calls = [];
  const ctx = new Proxy({ globalAlpha: 1, getTransform: () => ({ a: 1, b: 0 }) }, { get: (o, k) => (k in o ? o[k] : (...a) => calls.push([k, ...a])), set: (o, k, v) => { o[k] = v; return true; } });
  // (no sheet in node: paintMini answers false before drawing; the transform is checked in the source instead)
  assert.equal(paintMini(ctx, 0, 0, 30, 'spearman', { faction: 0, idle: { sx: 1, sy: 1.01, dx: 0, frame: 0 } }), false);
  const m = src('people/minis.mjs');
  assert.match(m, /if \(live\) \{ ctx\.save\(\); ctx\.translate\(lx \+ \(idle\.dx \?\? 0\) \* s, y\); ctx\.scale\(idle\.sx \?\? 1, idle\.sy \?\? 1\); ctx\.translate\(-lx, -y\); \}/);
  assert.match(m, /idle\?\.frame && !walking \? \{ face, walking: true, step: 0 \} : \{ face, walking, step \}/);
  const u = src('people/units.mjs');
  assert.match(u, /const idle = walking \|\| tok\.lunge \|\| tok\.ghost \? null : hostIdle\(t, tok\.phase \?\? 0, kind\);/);
});

test('the map sizes host figures by hostSize, puts their pill on the head, and keeps a player\'s character as it was', () => {
  const sp = src('map/sprites.mjs');
  assert.match(sp, /const hs = tok\.character \? size : hostSize\(tok\.kind, \{ groups: tok\.groups \?\? 1, village: !!tok\.village \}\);/);
  assert.match(sp, /provinceTokens\(\{ p: e\.p, q: e\.q, hosts: all, holdingTiles, builtTiles, heroTiles,/);
  assert.match(sp, /const size = RADIUS \* 0\.66 \* zoomBoost\(RADIUS \* zoom\);/, 'the character\'s size is untouched');
  assert.match(src('map/plates.mjs'), /const cy = tok\.y - \(tok\.top \?\? s \* 1\.08\) \* rowScale\(g, tok\.x, tok\.y\);/);
});

test('the screen shake has its own off switch: saved, shown in settings, honoured by the engine; it never adds shake', () => {
  // (wyl16-roster-impl, Q-W16R-8 a: on / lighter / off)
  assert.deepEqual(SHAKE_LEVELS, ['on', 'light', 'off']);
  assert.equal(resolveShake('full', 'on'), true); assert.equal(resolveShake('full', null), true);
  assert.equal(resolveShake('full', 'off'), false);
  for (const lv of ['reduced', 'off']) for (const p of ['on', 'off', null]) assert.equal(resolveShake(lv, p), false);
  assert.equal(fui.DEFAULTS.shake, 'on');
  const store = new Map(), s = { get: k => store.get(k) ?? null, set: (k, v) => store.set(k, v) };
  store.set('k', JSON.stringify({ v: 1, shake: 'off' })); assert.equal(fui.loadUi(s, 'k').shake, 'off');
  store.set('k', JSON.stringify({ v: 1, shake: 'wobble' })); assert.equal(fui.loadUi(s, 'k').shake, 'on');
  // the engine: a shake asked for while the player's switch is off does nothing
  setShakeSource(() => 'off');
  try {
    assert.equal(shakeWanted(), false); assert.equal(shakeOn(), false);
    const eng = createEngine({ motion: () => 'full' });
    assert.equal(eng.shake(5, 180), false);
    setShakeSource(() => 'on');
    assert.equal(eng.shake(5, 180), true);
  } finally { setShakeSource(() => null); }
  const app = src('app.mjs');
  assert.match(app, /data-act="fx-shake" data-v="\$\{v\}" aria-pressed="\$\{\(FS\.ui\?\.shake \?\? 'on'\) === v \? 'true' : 'false'\}"/);
  assert.match(app, /startFx\(\{ map, canvas, effects: \(\) => FS\.ui\?\.effects, shake: \(\) => FS\.ui\?\.shake \}\);/);
  assert.match(readFileSync(new URL('../lang/en-frontier-play.mjs', WEB), 'utf8'), /'画面の揺れ': 'Screen shake'/);
});

test('visual only: hoststage touches no rule, cost or number module', () => {
  const h = src('people/hoststage.mjs');
  const imports = [...h.matchAll(/^import .* from '([^']+)';$/gm)].map(m => m[1]);
  assert.deepEqual(imports.sort(), ['../../map.mjs', '../fx/motion.mjs', './minis.mjs']);
});
