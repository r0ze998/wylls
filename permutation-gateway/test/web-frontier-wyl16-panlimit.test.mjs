// wyl16-panlimit (owner #577 P-4 (a), r0ze 2026-12-07 22:40): a battle playback is framed whole, also at the open
// land's edge; the camera is inside the pan's limit again once the playback is over.
//
// What was found (reports/wyl16-panlimit.md): the pan's limit never held a flight — `clampCentre` is applied to a
// person's pans only. A replay pressed in a report framed its scene around the report's own dialog, which stood in
// the middle of the map when the stage was measured and was gone a moment later: the scene was aimed at the strip
// under the dialog (y ≈ 998 on a 900 px screen), half under the dock.
//
//   L1 a flight is not held by the pan's limit: a battle on the outermost open ring's rim is centred exactly
//   L2 map.settleInside(): a view that rests past the limit comes back inside it; one inside is left alone; automatic
//   L3 the cause, in numbers: the stage carved around a centred dialog is the strip under it, off the screen's bottom;
//      without the dialog (the drawer docked at the side) the scene's place is on screen, clear of the dock
//   L4 the battle's frame is measured afresh (not the quarter-second-old answer)
//   L5 the page: the report is left, and the page drawn without it, before the flight and the staging — in the same
//      stretch as the request's validity (no second wait); after the scene the camera goes back, or settles inside
//   L6 (fix-wyl16-stack, owner Q-W16L-1 (a)) the HUD steps back while the playback plays: goal card, chips and notices
//      fade, a phone's sheet folds to its handle (667 × 375: the More sheet hid the whole stage); all back afterwards
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as fmap from '../../permutation-server/web/frontier/map/fmap.mjs';
import * as cam from '../../permutation-server/web/frontier/map/camera.mjs';
import { placePoint } from '../../permutation-server/web/frontier/map/opening.mjs';
import { freeFrom } from '../../permutation-server/web/frontier/fx/safe.mjs';
import { battleFrame, BATTLE_ZOOM } from '../../permutation-server/web/frontier/fx/battle.mjs';
import { createClock } from '../../permutation-server/web/frontier/fx/clock.mjs';
import { createBus } from '../../permutation-server/web/frontier/fx/bus.mjs';
import { createEngine } from '../../permutation-server/web/frontier/fx/engine.mjs';
import { createPlaybackQuiet } from '../../permutation-server/web/frontier/hud/playquiet.mjs';

const read = f => readFileSync(new URL(`../../permutation-server/web/${f}`, import.meta.url), 'utf8');
const desk = { width: 1440, height: 900 };

/** A map on a plain canvas of `size` (no stage: the flat picture), three rings open (as web-frontier-wave4-map.test.mjs). */
function flatMap(size = desk) {
  const grad = { addColorStop() {} };
  const ctx = new Proxy({ createLinearGradient: () => grad, createRadialGradient: () => grad, measureText: () => ({ width: 10 }), getTransform: () => ({ a: 1, b: 0, c: 0, d: 1, e: 0, f: 0 }) }, { get: (t, k) => (k in t ? t[k] : () => {}), set: () => true });
  const cv = { clientWidth: size.width, clientHeight: size.height, width: 0, height: 0, dataset: {}, getContext: () => ctx, addEventListener: () => {} };
  const m = new fmap.FrontierMap(cv, { source: () => ({ overviews: new Map(), ringsOpen: 3, own: [{ p: 2, q: 0, tile: 7 }], open: { ready: true, active: 0 } }) });
  m.cam.reduced = () => false;
  m.rings = 3;
  return m;
}
const reach = m => cam.centreReach(m.view, { ringsOpen: m.ringsNow(), size: m.size(), inset: m.inset() }).len;

test('L1 a flight is not held by the pan\'s limit: a battle on the open land\'s rim is centred exactly', () => {
  const m = flatMap();
  // the outermost open ring (ring 2 of 3 open), its outermost tiles, at the battle's zoom
  for (const at of [{ p: 2, q: 0, tile: 30 }, { p: 2, q: -2, tile: 30 }, { p: 0, q: 2, tile: 30 }, { p: -2, q: 0, tile: 30 }, { p: -2, q: 2, tile: 30 }, { p: 0, q: -2, tile: 30 }]) {
    const pt = placePoint(at);
    // the page's flight (app playBattle) …
    m.flyTo({ ...at, zoom: BATTLE_ZOOM }, 0);
    assert.ok(Math.abs(m.view.x - pt.x) < 1e-6 && Math.abs(m.view.y - pt.y) < 1e-6 && m.view.zoom === BATTLE_ZOOM, `the tile of ${at.p},${at.q} is in the middle`);
    // … and the effects layer's own, to the exact view its stage asks for (fx/battle.mjs: flyTo(to, ms, { exact: true })),
    // also far past the limit
    const far = { x: pt.x * 1.6, y: pt.y * 1.6, zoom: BATTLE_ZOOM };
    m.flyTo(far, 0, { exact: true });
    assert.deepEqual({ ...m.view }, far, 'the view asked for, as asked');
    assert.ok(reach(m) > 1, `past the pan's limit (${reach(m).toFixed(2)} of its radius)`);
    // a person's pan from there is held, as before
    assert.ok(cam.centreReach(m.limitView(far, { clamp: true }), { ringsOpen: 3, size: desk, inset: m.inset() }).len <= 1 + 1e-9);
  }
  m.destroy();
});

test('L2 settleInside: a view past the limit comes back inside; one inside is left alone; not the player\'s move', () => {
  const m = flatMap();
  const pt = placePoint({ p: 2, q: 0, tile: 30 });
  m.flyTo({ x: pt.x * 1.6, y: pt.y * 1.6, zoom: BATTLE_ZOOM }, 0, { exact: true });
  assert.ok(reach(m) > 1 && m.pastLimit() > 0);
  const moves = m.moves ?? 0;
  m.cam.userMoved = false;
  assert.equal(m.settleInside(), true);
  assert.ok(reach(m) <= 1 + 1e-9, `inside the limit (${reach(m).toFixed(3)})`);
  assert.equal(m.pastLimit(), 0);
  assert.equal(m.view.zoom, BATTLE_ZOOM, 'the zoom is kept');
  assert.equal(m.cam.tween?.tag, 'settle', 'the picture travels there: the release\'s own settle');
  assert.equal(m.cam.tween.ms, cam.MOVE_MS.settle);
  assert.equal(m.moves ?? 0, moves, 'not a move by name');
  assert.equal(m.cam.userMoved, false, 'nor the player\'s');
  // inside already: nothing moves
  const rest = { ...m.view };
  m.cam.tween = null;
  assert.equal(m.settleInside(), false);
  assert.deepEqual({ ...m.view }, rest);
  assert.equal(m.cam.tween, null);
  // at once when asked (reduced motion: the page passes 0)
  m.flyTo({ x: pt.x * 1.6, y: pt.y * 1.6, zoom: BATTLE_ZOOM }, 0, { exact: true });
  assert.equal(m.settleInside(0), true);
  assert.deepEqual({ ...m.cam.drawn }, { ...m.view });
  m.destroy();
});

// the HUD's pieces as the page listed them when "Replay battle" was pressed in a report on 1440 × 900 (the walletless
// demo, evidence/wyl16-panlimit/probe-1440c.log), and the stage's rectangle the effects layer measures against (the
// tilted board's ground canvas: wider and taller than the screen)
const GROUND = { left: -521, top: -6, width: 2482, height: 988 };
const HUD = [
  { id: 'plaque-left', x: 8, y: 8, width: 598, height: 44 }, { id: 'dial', x: 678, y: 3, width: 84, height: 84 }, { id: 'plaque-right', x: 934, y: 8, width: 498, height: 44 },
  { id: 'plate', x: 12, y: 810, width: 288, height: 78 }, { id: 'dock', x: 463, y: 826, width: 513, height: 62 },
];
const REPORT = { id: 'drawer', x: 270, y: 110, width: 900, height: 657 };      // the report: a dialog in the middle
const DOCKED = { id: 'drawer', x: 1044, y: 64, width: 384, height: 824 };      // the drawer the report leaves: at the side
const frameOf = boxes => battleFrame({ free: () => freeFrom(GROUND, boxes), view: () => ({ x: 0, y: 0, zoom: BATTLE_ZOOM }), map: null });

test('L3 the cause: around the report\'s dialog the stage is the strip under it; without it the scene is on screen', () => {
  const dock = HUD.find(b => b.id === 'dock');
  const withReport = frameOf([...HUD, REPORT]);
  assert.ok(withReport, 'a frame');
  assert.ok(withReport.stage.top >= REPORT.y + REPORT.height - 1, `the stage starts under the dialog (${withReport.stage.top})`);
  assert.ok(withReport.y > dock.y, `the scene's place is under the dock's top (${withReport.y.toFixed(0)} > ${dock.y}): what was seen`);
  const without = frameOf([...HUD, DOCKED]);
  assert.ok(without, 'a frame');
  assert.ok(without.y > 100 && without.y < dock.y - 60, `on screen, clear of the dock (${without.y.toFixed(0)})`);
  assert.ok(without.x > 0 && without.x < DOCKED.x, `beside the docked drawer (${without.x.toFixed(0)})`);
  assert.ok(without.stage.height > withReport.stage.height * 2, 'and the stage is the map\'s, not a strip');
});

test('L4 the battle\'s frame is measured afresh', () => {
  const asked = [];
  const fx = { free: fresh => { asked.push(fresh); return freeFrom(GROUND, [...HUD, DOCKED]); }, view: () => ({ x: 0, y: 0, zoom: 2.1 }), map: null };
  assert.ok(battleFrame(fx));
  assert.deepEqual(asked, [true]);
  // the engine: `free(true)` measures now; `free()` keeps its answer for a quarter of a second
  const eng = createEngine({ clock: createClock(), bus: createBus() });
  assert.equal(typeof eng.free, 'function');
  const a = eng.free(), b = eng.free();
  assert.equal(a, b, 'kept');
  assert.notEqual(eng.free(true), a, 'measured again');
  assert.match(read('frontier/fx/engine.mjs'), /function free\(fresh = false\) \{[^}]*if \(!fresh && freeNow && w - freeAt < 250\) return freeNow;/s);
  assert.ok(read('frontier/fx/battle.mjs').includes('const free = fx.free?.(true);'));
});

test('L5 the page: the report is left before the scene is framed, in one stretch; the camera ends inside the limit', () => {
  const app = read('frontier/app.mjs');
  // (fix-wyl16-stack: playBattle alone — #576's layAftermath, with its own wait, now follows it)
  const pbAt = app.indexOf('export async function playBattle('), pbEnds = ['async function layAftermath(', '/** A clash that resolved in a province the page has loaded plays once'].map(m => app.indexOf(m, pbAt)).filter(i => i > pbAt);
  const pb = app.slice(pbAt, Math.min(...pbEnds));
  const order = (...parts) => { let at = -1; for (const part of parts) { const i = pb.indexOf(part, at + 1); assert.ok(i > at, `in order: ${part}`); at = i; } };
  // (fix-wyl16-stack: #577 reads the clash and the record's kernel together)
  order('await Promise.all([source.clash(p, q, bell).catch(() => null), recordKernel()]);',
    'if (momentWorld() !== world || heraldRef !== source || (still && !still()) || (asked && !asked())) return null;',
    'if (!scene) return false;',
    'if (focus && asked && FS.report) { leaveReport(); flush(); }',
    'if (focus && mapRef) {', 'mapRef.flyTo({ p, q, tile: scene.tiles[0].idx, zoom: 2.1 }, 500);',
    "const went = camKeep.back('battle', { ms: calm() ? 0 : 420, slack: Infinity });",
    'if (!went && (mapRef?.moves ?? 0) === battleMoves) mapRef?.settleInside?.(calm() ? 0 : undefined);',
    'fxEmit(\'battle\', { play, focus,', 'if (focus && mapRef) battleMoves = mapRef.moves ?? 0;', 'return true;');
  // still one wait: the report is left and the page drawn in the same stretch as the request's validity
  const code = pb.split('\n').filter(l => !l.trim().startsWith('//')).join('\n');
  assert.equal(code.split('await ').length - 1, 1);
  // only a clash asked for by name leaves a report (`asked`): the follow's and the page's own scenes pass none
  assert.equal((app.match(/leaveReport\(\); flush\(\);/g) ?? []).length, 1);
  assert.ok(app.includes("import { FS, flush, invalidate, registerRenderers } from './fstate.mjs';"));
  // a touch of the map, or another world, since: the kept place is let go and nothing is settled for the player
  assert.ok(pb.includes("if (momentWorld() !== world || (mapRef?.touchedAt ?? null) !== battleTouched) { camKeep.drop('battle'); return; }"));
  // the flights themselves carry no clamp (map/fmap.mjs flyTo → setView)
  const fm = read('frontier/map/fmap.mjs');
  const fly = fm.slice(fm.indexOf('  flyTo(target, ms = null,'), fm.indexOf('  flyToPlace(d) {'));
  assert.doesNotMatch(fly, /clamp: true|clampCentre|limitView/);
  assert.ok(fm.includes("this.cam.set(this.cam.view, { clamp: true, ms, tag: 'settle' });"));
});

test('L6 Q-W16L-1 (a): the HUD steps back while a flown-to playback plays, and comes back with the camera', () => {
  const app = read('frontier/app.mjs'), css = read('frontier/frontier.css');
  // the helper itself (hud/playquiet.mjs), against a stand-in page: a phone sheet at "half", the player's own press meanwhile
  const make = (isPhone, state) => {
    const sheet = { s: state, sets: [], state() { return this.s; }, set(v) { this.s = v; this.sets.push(v); } };
    const root = { dataset: {} };
    return { quiet: createPlaybackQuiet({ root: () => root, phone: () => isPhone, sheet: () => sheet }), sheet, root };
  };
  { const { quiet, sheet, root } = make(true, 'half');
    quiet(true); assert.equal(root.dataset.playback, 'on'); assert.equal(sheet.state(), 'peek', 'folded');
    quiet(true); assert.deepEqual(sheet.sets, ['peek'], 'a second scene does not forget the height before');
    quiet(false); assert.equal(root.dataset.playback, undefined); assert.equal(sheet.state(), 'half', 'back to its height');
    quiet(false); assert.deepEqual(sheet.sets, ['peek', 'half'], 'nothing twice'); }
  { const { quiet, sheet } = make(true, 'full');
    quiet(true); sheet.set('half');   // the player pressed the handle meanwhile: theirs
    quiet(false); assert.equal(sheet.state(), 'half'); }
  { const { quiet, sheet, root } = make(true, 'peek');
    quiet(true); quiet(false); assert.deepEqual(sheet.sets, [], 'a sheet at rest is not moved'); assert.equal(root.dataset.playback, undefined); }
  { const { quiet, sheet, root } = make(false, 'peek');
    quiet(true); assert.equal(root.dataset.playback, 'on'); assert.deepEqual(sheet.sets, [], 'desktop: no sheet to fold'); quiet(false); }
  // the page: stepped back before the flight and the staging (the stage is measured without them), back in `back`,
  // and when the world changes under the scene
  const pb = app.slice(app.indexOf('export async function playBattle('), app.indexOf('/** A clash that resolved in a province the page has loaded plays once'));
  const order = (...parts) => { let i = -1; for (const part of parts) { const j = pb.indexOf(part, i + 1); assert.ok(j > i, `in order: ${part}`); i = j; } };
  order('if (focus && asked && FS.report) { leaveReport(); flush(); }', 'if (focus && mapRef) playbackQuiet(true);',
    'mapRef.flyTo({ p, q, tile: scene.tiles[0].idx, zoom: 2.1 }, 500);', 'battleBack = null; battleSkipOff?.(); battleSkipOff = null; playbackQuiet(false);',
    "fxEmit('battle', { play, focus,");
  const sync = app.slice(app.indexOf('function syncBattleWorld() {'), app.indexOf('peopleCache.at = -1;', app.indexOf('function syncBattleWorld() {')));
  assert.ok(sync.includes("camKeep.drop('battle'); battleKeepWorld = undefined; }\n  playbackQuiet(false);"), 'a change of world restores the HUD');
  assert.ok(app.includes("const playbackQuiet = createPlaybackQuiet({ root: () => globalThis.document?.documentElement ?? null, phone: () => phone(), sheet: () => sheetRef });"));
  // what fades (the goal card, the Travelers / Relations chips, the notices) and the fold to the handle
  for (const id of ['#demo-goal', '#demo-trav-list', '#demo-rel-btn', '#feed']) assert.ok(css.includes(id), id);
  assert.ok(!/html\[data-playback\] :is\([^)]*#demo-travelers[,)]/.test(css), 'the travelers\' map markers are the map\'s, not faded (the chip is #demo-trav-list)');
  assert.match(css, /html\[data-playback\] :is\([^)]*\) \{ opacity: \.12 !important; pointer-events: none !important; \}/);
  assert.match(css, /@media \(max-width: 759px\) \{\n  html\[data-playback\] \.panel\[data-sheet="peek"\] \{ max-height: var\(--target\) !important;/);
});
