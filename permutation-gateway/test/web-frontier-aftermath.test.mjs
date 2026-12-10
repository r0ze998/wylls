// WYL-16 battle aftermath (permutation-server/web/frontier/fx/aftermath.mjs): marks a battle leaves on its tile —
// scorch, debris, riderless mounts, damaged walls — fading over AFTERMATH_TURNS turns; and the screen-shake switch.
// Key-free and DOM-free: the painters draw into a recording proxy, the engine runs on a hand clock.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { createClock } from '../../permutation-server/web/frontier/fx/clock.mjs';
import { createBus } from '../../permutation-server/web/frontier/fx/bus.mjs';
import { createEngine } from '../../permutation-server/web/frontier/fx/engine.mjs';
import { setShakeSource, shakeOn, shakeWanted, resolveShake, SHAKE_LEVELS } from '../../permutation-server/web/frontier/fx/motion.mjs';
import * as A from '../../permutation-server/web/frontier/fx/aftermath.mjs';
import { SAMPLES } from '../../permutation-server/web/frontier/fx/demo.mjs';
import { loadUi, saveUi, DEFAULTS } from '../../permutation-server/web/frontier/fui.mjs';
import { RADIUS, project } from '../../permutation-server/web/map.mjs';
import { tileHex } from '../../permutation-server/web/frontier/fgeo.mjs';

const WEB = fileURLToPath(new URL('../../permutation-server/web/frontier/', import.meta.url));

/** A context that records every call by name, in order (with its first two numeric arguments rounded). */
function recCtx() {
  const ops = [];
  const noop = () => {};
  const ctx = new Proxy({}, {
    get: (o, k) => {
      if (k in o) return o[k];
      if (k === 'ops') return ops;
      if (k === 'createRadialGradient' || k === 'createLinearGradient') return () => ({ addColorStop: noop });
      return (...a) => { ops.push(`${String(k)}(${a.slice(0, 2).map(v => (typeof v === 'number' ? v.toFixed(2) : '')).join(',')})`); };
    },
    set: (o, k, v) => { o[k] = v; ops.push(`${String(k)}=${typeof v === 'number' ? v.toFixed(3) : String(v)}`); return true; },
  });
  return ctx;
}
function handClock() {
  let ms = 1000;
  const c = createClock({ now: () => ms });
  c.now();
  return { c, tick: d => { ms += d; } };
}

// a battle on tile 12 of province (1, 0) at turn 40: riders (unit 2) lose men, a garrisoned village is broken
const P = 1, Q = 0, IDX = 12, BELL = 40;
const sceneOf = (over = {}) => ({ p: P, q: Q, bell: BELL, tiles: [{ idx: IDX, village: { tier: 1, own: false },
  attackers: [{ id: 'a1', faction: 3, unit: 2, before: 600, after: 420, fate: 'Stays', kind: 'arrival' }],
  defenders: [{ id: 'g0', faction: 1, stance: 3, before: 300, after: 0, fate: 'Destroyed', kind: 'garrison' }], ...over }] });
const hx = tileHex(P, Q, IDX), at = project(hx.q, hx.r);
const tiles = [{ q: hx.q, r: hx.r, x: at.x, y: at.y, name: 'grassland', lv: 3 }];
const stOf = (t, extra = {}) => ({ t, zoom: 1.4, px: 1 / 1.4, tiles, mode: 'full', view: { x: at.x, y: at.y, zoom: 1.4 }, size: { width: 1440, height: 900 }, invalidate() {}, ...extra });

test('decal lifetime by turn: held two turns, one step down a turn, gone at AFTERMATH_TURNS; layers leave in order', () => {
  assert.equal(A.AFTERMATH_TURNS, 6);
  const levels = Array.from({ length: 8 }, (_, age) => A.aftermathLevel(BELL, BELL + age));
  assert.deepEqual(levels.map(v => +v.toFixed(2)), [1, 1, 0.8, 0.6, 0.4, 0.2, 0, 0]);
  for (let i = 1; i < levels.length; i++) assert.ok(levels[i] <= levels[i - 1], 'never brighter later');
  assert.equal(A.aftermathLevel(BELL, BELL - 1), 0, 'a mark from a later turn than the page (a world started over) is not drawn');
  assert.equal(A.aftermathLevel(null, BELL), 0);
  // the layers: smoke 0–1, mounts 0–2, debris and walls 0–4, scorch 0–5
  const shows = layer => Array.from({ length: 7 }, (_, age) => A.layerShows(layer, BELL, BELL + age) ? 1 : 0).join('');
  assert.equal(shows('smoke'), '1100000');
  assert.equal(shows('mounts'), '1110000');
  assert.equal(shows('debris'), '1111100');
  assert.equal(shows('walls'), '1111100');
  assert.equal(shows('scorch'), '1111110');
});

test('marks come from the scene the page built: cavalry losses → horses, a broken village → walls, unknown losses claim nothing', () => {
  const [m] = A.marksFromScene(sceneOf());
  assert.equal(m.key, `${P},${Q},${IDX}`);
  assert.equal(m.bell, BELL);
  assert.equal(m.losses, 480);
  assert.deepEqual(m.mounts, [{ faction: 3 }], 'one horse in the colours of the riders that lost men');
  assert.equal(m.walls, true);
  assert.ok(m.debris >= 2 && m.debris <= A.MAX_DEBRIS);
  assert.deepEqual(m.losers.sort(), [1, 3]);
  // a destroyed cavalry side leaves two horses; never more than MAX_MOUNTS on a tile
  const many = A.marksFromScene(sceneOf({ attackers: [1, 2, 3].map(i => ({ id: `k${i}`, faction: 4, unit: 5, before: 300, after: 0, fate: 'Destroyed', kind: 'arrival' })) }))[0];
  assert.equal(many.mounts.length, A.MAX_MOUNTS);
  // infantry only: no horse
  assert.equal(A.marksFromScene(sceneOf({ attackers: [{ id: 'a', faction: 3, unit: 0, before: 600, after: 420, fate: 'Stays', kind: 'arrival' }] }))[0].mounts.length, 0);
  // riders whose losses the record does not give (after: null) leave no horse
  const unknown = A.marksFromScene(sceneOf({ attackers: [{ id: 'a', faction: 3, unit: 2, before: 600, after: null, fate: null, kind: 'arrival' }] }))[0];
  assert.equal(unknown.mounts.length, 0);
  // no troops lost and nobody destroyed: no mark at all
  assert.deepEqual(A.marksFromScene(sceneOf({ attackers: [{ id: 'a', faction: 3, unit: 2, before: 600, after: 600, fate: 'Stays' }], defenders: [{ id: 'd', faction: 1, unit: 0, before: 50, after: 50, fate: 'Stays' }] })), []);
  // a camp burnt out
  const camp = A.marksFromScene(sceneOf({ village: undefined, defenders: [{ id: 'camp', faction: 6, before: 400, after: 0, fate: 'Destroyed', kind: 'camp' }] }))[0];
  assert.equal(camp.camp, true);
  assert.equal(camp.walls, false);
  assert.deepEqual(A.marksFromScene(null), []);
});

test('the book: a repeat battle deepens the scorch; marks past their turns go; a world started over clears', () => {
  const b = A.createAftermath();
  b.add(sceneOf());
  assert.equal(b.size, 1);
  assert.equal(b.now(), BELL);
  assert.equal(b.at(`${P},${Q},${IDX}`).depth, 1);
  b.add({ ...sceneOf(), bell: BELL + 2 });
  assert.equal(b.at(`${P},${Q},${IDX}`).depth, 2, 'OpenRA-style smudge depth');
  assert.equal(b.at(`${P},${Q},${IDX}`).bell, BELL + 2);
  b.add({ ...sceneOf(), bell: BELL + 2 }, { from: 9 });
  assert.equal(b.at(`${P},${Q},${IDX}`).depth, 2, 'the same battle twice is one battle');
  assert.equal(b.at(`${P},${Q},${IDX}`).from, 9);
  for (let i = 0; i < 6; i++) b.add({ ...sceneOf(), bell: BELL + 3 + i });
  assert.equal(b.at(`${P},${Q},${IDX}`).depth, A.MAX_DEPTH);
  b.bell(BELL + 8 + A.AFTERMATH_TURNS - 1);
  assert.equal(b.size, 1, 'still there on its last turn');
  b.bell(BELL + 8 + A.AFTERMATH_TURNS);
  assert.equal(b.size, 0, 'gone after AFTERMATH_TURNS');
  b.add(sceneOf()); b.bell(BELL + 1);
  b.bell(3);
  assert.equal(b.size, 0, 'the turn went backwards: another world');
  b.add(sceneOf(), { world: 'a' });
  b.add({ ...sceneOf(), p: 2 }, { world: 'b' });
  assert.equal(b.list().length, 1, 'a scene of another world clears the old world\'s marks');
});

test('never over the HUD: painted only inside the tile painter (ground and over the props), under the hosts and words', () => {
  const { c: clock, tick } = handClock();
  const bus = createBus();
  const fx = createEngine({ clock, motion: () => 'full', bus });
  const ins = A.installAftermath(fx, { bus });
  fx.mount({ map: { view: { x: at.x, y: at.y, zoom: 1.4 }, size: () => ({ width: 1440, height: 900 }), invalidate() {} }, canvas: null });
  bus.emit('battle', { play: { scene: sceneOf(), t0: 0, speed: 1 } });
  // during the staged battle nothing of the aftermath shows; after its 7 s phase it does
  assert.equal(fx.paintGround(recCtx(), { zoom: 1.4, tiles }) + fx.paintOver(recCtx(), { zoom: 1.4, tiles }), 0, 'hidden while the battle plays');
  tick(7100);
  const g = recCtx(), o = recCtx();
  assert.equal(fx.paintGround(g, { zoom: 1.4, tiles }), 1, 'scorch in the ground pass');
  assert.equal(fx.paintOver(o, { zoom: 1.4, tiles }), 1, 'remains over the props');
  // nothing on the top canvas, the screen layer or the HUD: no effect added, nothing live
  assert.equal(fx.live().live, 0, 'no live effect (the top canvas never runs for it)');
  const top = recCtx();
  fx.drawTop(top, { t: clock.now(), view: { x: at.x, y: at.y, zoom: 1.4 }, size: { width: 1440, height: 900 } });
  assert.ok(!top.ops.some(s => s.startsWith('arc(') || s.startsWith('ellipse(')), 'the top pass draws no aftermath');
  // the source: the painters are registered only on the tile painter's two layers, and the module touches no DOM
  const src = readFileSync(`${WEB}fx/aftermath.mjs`, 'utf8');
  assert.deepEqual([...src.matchAll(/fx\.onPaint\('(\w+)'/g)].map(m => m[1]).sort(), ['ground', 'over']);
  assert.ok(!/document|createElement|querySelector|fx\.add\(|fx\.play\(|layer: 'top'|layer: 'screen'/.test(src), 'no DOM, no top/screen effect');
  // the map paints the 'over' pass before the hosts (map/sprites.mjs), and the words and HUD lie above the tile canvas
  const art = readFileSync(`${WEB}map/sprites.mjs`, 'utf8');
  assert.ok(art.indexOf('fxOver(ctx, { zoom, tiles })') < art.indexOf('// pass 2b: hosts on their tiles'), 'over pass before the hosts');
  // a tile under fog, or out of view, or the far view: nothing
  assert.equal(fx.paintOver(recCtx(), { zoom: 1.4, tiles: [{ ...tiles[0], fog: 'unopened' }] }), 0);
  assert.equal(fx.paintOver(recCtx(), { zoom: (A.AFTERMATH_MIN_R - 2) / RADIUS, tiles }), 0);
  ins.off();
  assert.equal(fx.paintGround(recCtx(), { zoom: 1.4, tiles }), 0);
});

test('reduced motion still shows the static decals (the same picture at any time); effects off hides them', () => {
  const { c: clock, tick } = handClock();
  const bus = createBus();
  let level = 'reduced';
  const fx = createEngine({ clock, motion: () => level, bus });
  A.installAftermath(fx, { bus });
  fx.mount({ map: { view: { x: at.x, y: at.y, zoom: 1.4 }, size: () => ({ width: 1440, height: 900 }), invalidate() {} }, canvas: null });
  bus.emit('aftermath', { scene: sceneOf() });
  const frame = () => { const g = recCtx(), o = recCtx(); const n = fx.paintGround(g, { zoom: 1.4, tiles }) + fx.paintOver(o, { zoom: 1.4, tiles }); return { n, ops: [...g.ops, ...o.ops].join(';') }; };
  const a = frame();
  assert.equal(a.n, 2, 'scorch and remains in reduced motion');
  assert.ok(a.ops.includes('ellipse('), 'horses and shields drawn');
  tick(3700);
  assert.equal(frame().ops, a.ops, 'still: nothing moves in reduced motion (the smoke column stands)');
  level = 'full';
  const f1 = frame().ops; tick(900); const f2 = frame().ops;
  assert.notEqual(f1, f2, 'in full motion only the smoke column drifts');
  level = 'off';
  assert.equal(frame().n, 0, 'effects off: no decoration');
  // the bell moves the turn: the marks step down, then go
  level = 'reduced';
  bus.emit('bell', { turn: BELL + 5 });
  assert.equal(frame().n, 1, 'turn 5: only the scorch is left');
  bus.emit('bell', { turn: BELL + 6 });
  assert.equal(frame().n, 0, 'turn 6: gone');
});

test('the painters: each layer draws only while its turns last', () => {
  const book = A.createAftermath();
  book.add(sceneOf());
  const counts = age => {
    book.bell(BELL + age);
    const st = stOf(0, { now: book.now() }), items = A.marksInView(book, st);
    return [A.paintScorch(recCtx(), st, items), A.paintRemains(recCtx(), st, items)];
  };
  assert.deepEqual(counts(0), [1, 1]);
  assert.deepEqual(counts(4), [1, 1]);
  assert.deepEqual(counts(5), [1, 0]);
  // horses: drawn at age 2, not at age 3 (riderlessHorse draws the saddle seat with ellipse; count the horse's legs' hooves)
  const hooves = age => { const b = A.createAftermath(); b.add(sceneOf()); b.bell(BELL + age); const st = stOf(0, { now: b.now() }); const c = recCtx(); A.paintRemains(c, st, A.marksInView(b, st)); return c.ops.filter(s => s.startsWith('ellipse(')).length; };
  assert.ok(hooves(2) > hooves(3), 'the horse is gone at turn 3');
});

test('screen shake: a switch of its own (default on), and never outside full motion', () => {
  assert.equal(DEFAULTS.shake, 'on');
  const store = new Map(), storage = { get: k => store.get(k) ?? null, set: (k, v) => store.set(k, v) };
  assert.equal(loadUi(storage, 'k').shake, 'on');
  assert.equal(saveUi(storage, 'k', { shake: 'off' }).shake, 'off');
  assert.equal(saveUi(storage, 'k', { shake: 'bogus' }).shake, 'on', 'unknown values fall back');
  let sw = 'on';
  setShakeSource(() => sw);
  try {
    assert.equal(shakeOn('full'), true);
    assert.equal(shakeOn('reduced'), false);
    sw = 'off';
    assert.equal(shakeOn('full'), false);
    const { c: clock } = handClock();
    const fx = createEngine({ clock, motion: () => 'full', bus: createBus() });
    assert.equal(fx.shake(6, 200), false, 'the engine does not shake with the switch off');
    sw = 'on';
    assert.equal(fx.shake(6, 200), true);
  } finally { setShakeSource(null); }
  const app = readFileSync(`${WEB}app.mjs`, 'utf8');
  assert.match(app, /data-act="fx-shake"/, 'a settings row');
  assert.match(app, /'fx-shake': d =>/, 'its handler');
  // (verify-wyl16-stack: one handler and one settings row — the stacked merge had left the handler twice in HUD_ACTIONS)
  assert.equal(app.split("'fx-shake': d =>").length - 1, 1, 'exactly one fx-shake handler');
  assert.equal(app.split('data-act="fx-shake"').length - 1, 1, 'exactly one Screen shake row');
  assert.match(app, /startFx\(\{ map, canvas, effects: \(\) => FS\.ui\?\.effects, shake: \(\) => FS\.ui\?\.shake \}\)/);
  assert.match(readFileSync(fileURLToPath(new URL('../../permutation-server/web/lang/en-frontier-play.mjs', import.meta.url)), 'utf8'), /'画面の揺れ': 'Screen shake'/);
});

test('wiring: the page reports every scene it builds; the stage installs the aftermath; the demo has a sample', () => {
  const app = readFileSync(`${WEB}app.mjs`, 'utf8');
  assert.match(app, /if \(!scene\) return false;\n.*\n.*\n  fxEmit\('aftermath', \{ scene, world, turn: tollBell \}\);\n  if \(unstaged\) return false;/);
  // (verify-pr576 F2) "clash scenes only on request" no longer returns before the scene is built
  assert.ok(!/if \(auto && fx === 'off'\) return false;/.test(app), 'the aftermath is laid with clash scenes off too');
  assert.match(app, /const unstaged = auto && fx === 'off';/);
  // (F4) the page's first turn reaches the book before any toll
  assert.match(app, /if \(tollBell === null\) fxEmit\('turn:known', \{ turn: bell \}\);/);
  // (lazy-budget: the stage installs the aftermath through its loader — fx/aftermath-load.mjs; app.mjs reads recordMarks apart)
  assert.match(readFileSync(`${WEB}fx/stage.mjs`, 'utf8'), /fx\.aftermath = installAftermathLazy\(fx, \{ bus \}\)/);
  assert.match(app, /import \{ recordMarks \} from '\.\/fx\/aftermath-marks\.mjs';/);
  assert.equal(typeof SAMPLES.aftermath?.run, 'function');
});

// verify-pr576 F1: in real play the page hears of a clash two turns after it was fought (turn 49 → announced at 51)
// and stages it for 7 s. The marks must first show at age 0 then — riderless mounts and smoke included — and last
// AFTERMATH_TURNS turns from there. (Before the fix the age counted from turn 49: smoke never, mounts gone at 52.)
test('real resolve timing: a clash heard of two turns late shows at age 0 when its staged scene ends, for 6 turns', () => {
  const { c: clock, tick } = handClock();
  const bus = createBus();
  const fx = createEngine({ clock, motion: () => 'reduced', bus });
  const { book } = A.installAftermath(fx, { bus });
  fx.mount({ map: { view: { x: at.x, y: at.y, zoom: 1.4 }, size: () => ({ width: 1440, height: 900 }), invalidate() {} }, canvas: null });
  const FOUGHT = 49;
  // the page loads at turn 50 (no toll yet: turn:known), then tolls 51 and hears of the turn-49 clash
  bus.emit('turn:known', { turn: FOUGHT + 1 });
  const known = book.now();
  bus.emit('bell', { turn: FOUGHT + 2 });
  const scene = sceneOf({ attackers: [{ id: 'a1', faction: 3, unit: 2, before: 600, after: 420, fate: 'Stays', kind: 'arrival' }] });
  scene.bell = FOUGHT;
  // app playBattle: the aftermath with the page's turn, then the staged scene
  bus.emit('aftermath', { scene, world: 'w', turn: FOUGHT + 2 });
  bus.emit('battle', { play: { scene, world: 'w', t0: 0, speed: 1 } });
  const layers = () => {
    const st = { t: clock.now(), zoom: 1.4, tiles, mode: 'reduced', view: { x: at.x, y: at.y, zoom: 1.4 }, size: { width: 1440, height: 900 }, now: book.now() };
    const items = A.marksInView(book, st);
    if (!items.length) return '-';
    const m = items[0].m, now = book.now();
    return ['smoke', 'mounts', 'debris', 'scorch'].filter(l => A.layerShows(l, m.shown ?? m.bell, now)).join('+') + `@${items[0].level.toFixed(1)}`;
  };
  assert.equal(layers(), '-', 'nothing while the scene plays');
  // a turn tolls while the 7 s scene plays (12-second demo turns): the marks still start at age 0
  bus.emit('bell', { turn: FOUGHT + 3 });
  tick(7100);
  const seen = [layers()];
  for (let t = FOUGHT + 4; t <= FOUGHT + 10; t++) { bus.emit('bell', { turn: t }); seen.push(layers()); }
  assert.deepEqual(seen, [
    'smoke+mounts+debris+scorch@1.0', // turn 52: first shown, age 0
    'smoke+mounts+debris+scorch@1.0', // 53
    'mounts+debris+scorch@0.8',       // 54
    'debris+scorch@0.6',              // 55
    'debris+scorch@0.4',              // 56
    'scorch@0.2',                     // 57
    '-',                              // 58: gone after 6 turns
    '-',
  ]);
  assert.equal(known, FOUGHT + 1, 'the book knew the page turn before any toll (F4)');
  // a clash older than the whole aftermath when first heard of (an old report's 見る) lays nothing new
  const old = { ...sceneOf(), p: 2, bell: FOUGHT };
  assert.deepEqual(book.add(old, { turn: FOUGHT + 10 }), []);
  // a clash heard of without a staged scene (out of sight, or clash scenes off: F2) counts from the page turn too
  const quiet = { ...sceneOf(), p: 3, bell: FOUGHT + 8 };
  const [m] = book.add(quiet, { turn: FOUGHT + 10 });
  assert.equal(m.shown, FOUGHT + 10);
  assert.equal(A.aftermathLevel(m.shown, book.now()), 1);
});

test('the demo sample takes the page turn: the next toll ages it one turn instead of wiping it (F3)', () => {
  const { c: clock } = handClock();
  const bus = createBus();
  const fx = createEngine({ clock, motion: () => 'reduced', bus });
  fx.aftermath = A.installAftermath(fx, { bus });
  const book = fx.aftermath.book;
  book.bell(120);
  const c = { at: { q: hx.q, r: hx.r } };
  fx.play = () => {};
  SAMPLES.aftermath.run(c, fx, () => {});
  const ages = () => book.list().map(m => book.now() - m.shown).sort();
  assert.deepEqual(ages(), [0, 0, 1, 2, 3, 4, 5]);
  book.bell(121);
  assert.deepEqual(ages(), [1, 1, 2, 3, 4, 5]);
});

// verify-pr576b F2 / owner Q-VPR576-1 (a): with Settings "Clash scenes: only on request" the page stages no scene of the
// viewer's own battles (the feed item has no `scene`, playBattle is never called), and the marks must still be laid —
// from the clash record (app.mjs tickFeed → recordMarks → layAftermath; clashTold for a battle in the viewer's province).
test('clash scenes off: the turn\'s battles still lay their marks from the record (not from the staged scene)', () => {
  assert.equal(typeof A.recordMarks, 'function', 'the feed path has its own way to the marks');
  const fresh = [
    { id: 'm:1', kind: 'battle', battle: { p: 1, q: 0, bell: 49 } },
    { id: 'm:2', kind: 'battle', battle: { p: 1, q: 0, bell: 49 } },   // two marches into one clash: one record
    { id: 'm:3', kind: 'arrival' },
    { id: 'm:4', kind: 'battle', battle: { p: 2, q: -1, bell: 49 } },
  ];
  assert.deepEqual(A.recordMarks(fresh, 0), [{ p: 1, q: 0, bell: 49 }, { p: 2, q: -1, bell: 49 }], 'scenes off: every battle, once');
  assert.deepEqual(A.recordMarks(fresh, 1), [], 'scenes on: each is staged and lays its marks when it plays');
  assert.deepEqual(A.recordMarks(fresh, 2.5), []);
  assert.deepEqual(A.recordMarks(null, 0), []);
  const app = readFileSync(`${WEB}app.mjs`, 'utf8');
  // tickFeed: after the feed is reported, the clashes no scene will be staged for are laid from their records
  const tick = app.slice(app.indexOf('function tickFeed()'), app.indexOf('async function clashTold('));
  assert.match(tick, /const speed = BATTLE_SPEEDS\[FS\.ui\?\.battleFx \?\? 'normal'\] \|\| 0;/);
  assert.match(tick, /for \(const c of recordMarks\(fresh, speed\)\) layAftermath\(c\.p, c\.q, c\.bell\);/);
  // clashTold: the scene read for the line is reported when it is not staged (scenes off, or a battle among others)
  const told = app.slice(app.indexOf('async function clashTold('), app.indexOf('function feedTile('));
  assert.match(told, /if \(scene && \(!\(speed > 0\) \|\| item\.quiet\)\) fxEmit\('aftermath', \{ scene, world: momentWorld\(\), turn: tollBell \}\);/);
  // layAftermath: the record, not the scene setting — it reads no battleFx and stages nothing
  const lay = app.slice(app.indexOf('async function layAftermath('), app.indexOf('function autoBattles('));
  assert.match(lay, /source\.clash\(p, q, bell\)/);
  assert.match(lay, /fxEmit\('aftermath', \{ scene, world, turn: tollBell \}\);/);
  assert.ok(!/battleFx|fxEmit\('battle'/.test(lay), 'no scene setting and no staged scene on this path');
});

test('clash scenes off, end to end on the bus: a record-laid mark is fresh at once and lasts 6 turns', () => {
  const { c: clock } = handClock();
  const bus = createBus();
  const fx = createEngine({ clock, motion: () => 'reduced', bus });
  const { book } = A.installAftermath(fx, { bus });
  fx.mount({ map: { view: { x: at.x, y: at.y, zoom: 1.4 }, size: () => ({ width: 1440, height: 900 }), invalidate() {} }, canvas: null });
  bus.emit('turn:known', { turn: 50 });
  bus.emit('bell', { turn: 51 });
  // what layAftermath sends (no `battle` event follows: nothing is staged)
  for (const c of A.recordMarks([{ kind: 'battle', battle: { p: P, q: Q, bell: 49 } }], 0)) bus.emit('aftermath', { scene: { ...sceneOf(), p: c.p, q: c.q, bell: c.bell }, world: 'w', turn: 51 });
  const painted = () => fx.paintGround(recCtx(), { zoom: 1.4, tiles }) + fx.paintOver(recCtx(), { zoom: 1.4, tiles });
  assert.equal(painted(), 2, 'drawn at once on the turn it is heard of');
  assert.equal(book.at(`${P},${Q},${IDX}`).shown, 51);
  bus.emit('bell', { turn: 56 });
  assert.equal(painted(), 1, 'age 5: the scorch only');
  bus.emit('bell', { turn: 57 });
  assert.equal(painted(), 0, 'gone after 6 turns');
});

// One screen-shake switch for #575 / #576 / #577 / #579 (fix-wyl16-stack): #575's fx/motion.mjs block is the only one,
// stored 'on' | 'off'; every PR's call shape (#575 shakeWanted(), #576 shakeOn(level), #577 shakeOn()) gives one answer.
test('one shake switch: #575\'s block answers #575\'s, #576\'s and #577\'s call shapes alike', () => {
  // (wyl16-roster-impl, Q-W16R-8 a: a weaker level between on and off; still the one block)
  assert.deepEqual(SHAKE_LEVELS, ['on', 'light', 'off']);
  let sw = null;
  setShakeSource(() => sw);
  try {
    for (const [v, want] of [[null, true], ['on', true], ['off', false]]) {
      sw = v;
      assert.equal(shakeWanted(), want, `#575 shakeWanted() for ${v}`);
      for (const level of ['full', 'reduced', 'off']) {
        const ok = level === 'full' && want;
        assert.equal(shakeOn(level), ok, `#576 shakeOn('${level}') for ${v}`);
        assert.equal(level === 'full' && shakeOn(level), ok, `#577 motion() === 'full' && shakeOn() for ${v}`);
        assert.equal(resolveShake(level, v), ok, `resolveShake('${level}', ${v})`);
      }
    }
  } finally { setShakeSource(null); }
  const store = new Map(), storage = { get: k => store.get(k) ?? null, set: (k, v) => store.set(k, v) };
  store.set('k', JSON.stringify({ v: 1, shake: 'off' }));
  assert.equal(loadUi(storage, 'k').shake, 'off', 'the one stored form: \'on\' | \'off\'');
  store.set('k', JSON.stringify({ v: 1, shake: true }));
  assert.equal(loadUi(storage, 'k').shake, 'on', 'no boolean form: anything else falls back to the default (on)');
});

// (lazy-budget) fx/aftermath.mjs is a chunk of its own: the stage installs fx/aftermath-load.mjs, which keeps what the bus
// says until the chunk is in, then hands it to installAftermath with the seconds it was heard at. The book and the
// painted result are those of an eager install; a failed load is tried again at the next battle.
test('lazy aftermath: early bus events replayed at their own seconds, same marks as an eager install; a failed load retries', async () => {
  const { installAftermathLazy } = await import('../../permutation-server/web/frontier/fx/aftermath-load.mjs');
  const run = async lazy => {
    const { c: clock, tick } = handClock();
    const bus = createBus();
    const fx = createEngine({ clock, motion: () => 'full', bus });
    let fails = lazy === 'fail-once' ? 1 : 0, loads = 0;
    const retries = [];
    const load = () => { loads++; return fails-- > 0 ? Promise.reject(new Error('offline')) : import('../../permutation-server/web/frontier/fx/aftermath.mjs'); };
    // (lazy-budget-2: a retry asks for its own URL — `reload(n)`; here the same module, counted)
    const reload = n => { loads++; retries.push(n); return import('../../permutation-server/web/frontier/fx/aftermath.mjs'); };
    const noTimer = { timer: () => null, clear: () => {}, target: null };
    const h = lazy ? installAftermathLazy(fx, { bus, load, reload, idle: false, ...noTimer }) : (fx.aftermath = A.installAftermath(fx, { bus }));
    fx.mount({ map: { view: { x: at.x, y: at.y, zoom: 1.4 }, size: () => ({ width: 1440, height: 900 }), invalidate() {} }, canvas: null });
    bus.emit('turn:known', { turn: BELL });
    tick(500);
    bus.emit('battle', { play: { scene: sceneOf(), t0: 0, speed: 1 } });
    if (lazy) {
      assert.equal(h.book, null, 'the chunk is not in synchronously');
      await h.load();
      if (lazy === 'fail-once') {
        assert.equal(h.book, null, 'a failed load leaves no book');
        bus.emit('aftermath', { scene: { ...sceneOf(), p: P + 1 }, turn: BELL });
        await h.load();
        assert.equal(loads, 2, 'tried again at the next battle');
        assert.deepEqual(retries, [1], 'the retry asked for its own URL (retry 1), not the failed one again');
      }
    }
    if (lazy !== 'fail-once') bus.emit('aftermath', { scene: { ...sceneOf(), p: P + 1 }, turn: BELL });
    tick(7100);
    const book = fx.aftermath.book;
    assert.ok(book, 'a book');
    return { marks: book.list().map(m => ({ key: m.key, from: m.from, bell: m.bell, shown: m.shown, staged: !!m.staged })).sort((a, b) => a.key.localeCompare(b.key)),
      paint: fx.paintGround(recCtx(), { zoom: 1.4, tiles }) + fx.paintOver(recCtx(), { zoom: 1.4, tiles }) };
  };
  const eager = await run(false), lazy = await run(true), retried = await run('fail-once');
  assert.ok(eager.marks.length >= 1);
  assert.deepEqual(lazy, eager, 'lazy = eager (marks, their seconds, what is painted)');
  assert.deepEqual(retried.marks.map(m => m.key), eager.marks.map(m => m.key), 'after a failed load the kept events still reach the book');
  assert.equal(A.recordMarks, (await import('../../permutation-server/web/frontier/fx/aftermath-marks.mjs')).recordMarks, 'aftermath.mjs re-exports recordMarks');
});

// (lazy-budget-2, the #612 / fix-lp76 pattern) a failed chunk is asked for again under a URL of its own (a browser keeps a
// failed module fetch under its URL): at the next battle, at `online` or after AFTERMATH_RETRY_MS, at most
// AFTERMATH_RETRIES times; the demo build's slot names the chunk one folder up (the loader's URL is rebased to frontier/fx/)
test('lazy aftermath retry: own URL per retry, timer / online / next battle, bounded; the slot form', async () => {
  const L = await import('../../permutation-server/web/frontier/fx/aftermath-load.mjs');
  assert.equal(L.aftermathRetryUrl(2, 'aftermath-chunk-file-to-be-filled', 'https://h/x/frontier/fx/aftermath-load.mjs'), 'https://h/x/frontier/fx/aftermath.mjs?retry=2');
  assert.equal(L.aftermathRetryUrl(1, '../chunk-ZNBRDI6N.mjs', 'https://h/x/frontier/fx/aftermath-load.mjs'), 'https://h/x/frontier/chunk-ZNBRDI6N.mjs?retry=1');
  assert.equal(L.aftermathRetryUrl(1, 'chunk-../../evil.mjs', 'https://h/x/frontier/fx/aftermath-load.mjs'), 'https://h/x/frontier/fx/aftermath.mjs?retry=1', 'only a chunk name fills the slot');
  assert.match(readFileSync(`${WEB}fx/aftermath-load.mjs`, 'utf8'), /const CHUNK_SLOT = 'aftermath-chunk-file-to-be-filled';/, 'demo/build.mjs fills this slot');
  const mk = () => {
    const { c: clock } = handClock(); const bus = createBus(); const fx = createEngine({ clock, motion: () => 'full', bus });
    const timers = []; const listeners = new Map(); const calls = [];
    const target = { addEventListener: (t, f) => listeners.set(t, f), removeEventListener: (t, f) => { if (listeners.get(t) === f) listeners.delete(t); } };
    return { fx, bus, timers, listeners, calls, target, timer: (f, ms) => { timers.push({ f, ms }); return timers.length; }, clear: id => { if (timers[id - 1]) timers[id - 1].f = null; } };
  };
  const tickAll = async () => { await new Promise(r => setTimeout(r, 0)); };
  // timer: after a failure one timer of AFTERMATH_RETRY_MS; when it fires the retry asks for ?retry=1 and succeeds
  {
    const e = mk();
    const h = L.installAftermathLazy(e.fx, { bus: e.bus, idle: false, target: e.target, timer: e.timer, clear: e.clear,
      load: () => { e.calls.push(0); return Promise.reject(new Error('offline')); },
      reload: n => { e.calls.push(n); return import('../../permutation-server/web/frontier/fx/aftermath.mjs'); } });
    e.bus.emit('battle', { play: null });
    await h.load(); await tickAll();
    assert.equal(h.book, null);
    assert.equal(e.timers.length, 1); assert.equal(e.timers[0].ms, L.AFTERMATH_RETRY_MS);
    assert.ok(e.listeners.has('online'), 'listens for online after a failure');
    e.timers[0].f(); await h.load(); await tickAll();
    assert.deepEqual(e.calls, [0, 1]);
    assert.ok(h.book, 'in after the timed retry');
    assert.ok(!e.listeners.has('online'), 'online listener gone once in');
  }
  // online: the retry comes at `online` (the timer is then cleared)
  {
    const e = mk();
    const h = L.installAftermathLazy(e.fx, { bus: e.bus, idle: false, target: e.target, timer: e.timer, clear: e.clear,
      load: () => Promise.reject(new Error('offline')), reload: n => { e.calls.push(n); return import('../../permutation-server/web/frontier/fx/aftermath.mjs'); } });
    await h.load(); await tickAll();
    e.listeners.get('online')(); await h.load(); await tickAll();
    assert.deepEqual(e.calls, [1]); assert.ok(h.book); assert.equal(e.timers[0].f, null, 'the timer was cleared');
  }
  // bounded: every try fails → 1 + AFTERMATH_RETRIES imports, each retry with its own n, then no more timers
  {
    const e = mk();
    const h = L.installAftermathLazy(e.fx, { bus: e.bus, idle: false, target: e.target, timer: e.timer, clear: e.clear,
      load: () => { e.calls.push(0); return Promise.reject(new Error('x')); }, reload: n => { e.calls.push(n); return Promise.reject(new Error('x')); } });
    for (let i = 0; i < 10; i++) { e.bus.emit('aftermath', { scene: null }); await h.load(); await tickAll(); }
    assert.deepEqual(e.calls, [0, ...Array.from({ length: L.AFTERMATH_RETRIES }, (_, i) => i + 1)]);
    assert.equal(h.book, null);
    assert.ok(!e.listeners.has('online'), 'no listener after the last retry');
  }
});
