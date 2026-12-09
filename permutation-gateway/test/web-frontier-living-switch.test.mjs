// The living map's SWITCH (workstream 07): what a page that is not opened with `?living=1` asks for and draws, and
// what a living map that was put on leaves behind when it is taken off.
//
// The living map hangs on the page by one line of app.mjs and by seams in the board's own painters — a setter, an
// option, a hook, each of which does nothing until the living map sets it —, and by one seam of the page's stage
// (fx/stage.mjs setRecruitsElsewhere, unit 6: whose the recruits of an order of this browser's own to train are as it
// lands — the stage's, unless the living map says they are its own). Three things are held here:
//   NOT ASKED FOR  nothing of permutation-server/web names a file of frontier/living/ but app.mjs, in one line, and
//                  that line takes the folder only when the page's address says `living=1`: read from the page's
//                  own text — every module, page and style sheet under permutation-server/web.
//   THE DEFAULTS   each seam is off as its module loads: asked of the seams that can be asked (a getter), and of the
//                  smoke by what it draws; the stage's, by asking it of an order to train.
//   PUT ON, TAKEN OFF  a living map that was put on and is taken off again leaves each seam off, and the board's
//                  painters draw — and keep, and place — what they did before it: the viewer's character among them,
//                  standing and at the head of a column, drawn with its sheets stood in for as the main line's own
//                  test of the characters does, and the middle tile of a first-ring province, which takes the land's
//                  scatter only while the living map is on (in a season that says that tile is land). Its handle,
//                  stopped again after another living map was put on in its place, leaves that other as it is: what
//                  the painters draw with its seams is the same after that stop as before it — every seam but the
//                  patches' haze, which nothing here reads (it is on only where the page's address asks for it). The
//                  map is handed back as the page handed it over, the light's two elements and its style sheet's link
//                  are gone; and, read from `stop()` itself, every setter the living map calls is called there with
//                  its neutral word, and only after `stop()` has asked whether its living map is the one on the map.
//
// NOT held here — and why:
//   - that with the seams off the board's painters draw what they drew before the seams were added: there is no
//     telling that without a "before". The seams' own unit laid each painter beside the main-line commit it was cut
//     from, call for call, before its merge (its note says with what, and how to run it again), and its test holds
//     what can be told without one (web-frontier-living-seams.test.mjs). That comparison, and the reading of the
//     modules whose default paths no test runs (the map itself, its tile painter, the keeps' book, the painters of a
//     standing character and of its figure), are tools of the merge: they start git, and on the main line they have
//     nothing to compare with. They stay with the branch the living map was joined on (design/living-map-main), in
//     its web-frontier-living-off.test.mjs.
//   - the PIXELS of a character and the soldiers of a column: a character's sheets are stood in for (an object that
//     says it has come, with a sheet's size), so what is compared of a standing character and of a column's leader is
//     every call up to and with the one `drawImage` of its figure — the shadow, the ring, where, how large, which
//     frame —, not the picture; the soldiers' miniatures are not stood in for, and their painter draws nothing here.
//   - a real page: that nothing of the folder is REQUESTED over the network is the browser's to show.
// (This file runs the page's own modules: the key-free CI job runs it where scripts/ci/node-key-reviewed.txt has a
// line for it, and leaves it out where scripts/ci/node-key-tests.txt lists it. Run it alone under the guard:
//   node --import ./permutation-gateway/screens/codex/no-key-node.mjs --test permutation-gateway/test/web-frontier-living-switch.test.mjs)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { paintSmoke } from '../../permutation-server/web/frontier/fx/idle.mjs';
import { recruitsElsewhere } from '../../permutation-server/web/frontier/fx/stage.mjs';
import { LEADER_MOTIONS } from '../../permutation-server/web/frontier/leader-motion-data.mjs';
import { MARCHER, marcherUnit } from '../../permutation-server/web/frontier/map/marcher.mjs';
import { villageDetailStamp } from '../../permutation-server/web/frontier/map/village.mjs';
import { characterShare, villageShare } from '../../permutation-server/web/frontier/people/onboard.mjs';
import { scaffoldStages } from '../../permutation-server/web/frontier/people/units.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..'), WEB = path.join(ROOT, 'permutation-server/web'), FRONTIER = path.join(WEB, 'frontier');

/** Every file under permutation-server/web that a page can load or that names what it loads, but the living map's own folder. */
function pageFiles(dir = WEB, out = []) {
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    const at = path.join(dir, e.name);
    if (e.isDirectory()) { if (at !== path.join(FRONTIER, 'living') && e.name !== 'node_modules') pageFiles(at, out); continue; }
    if (/\.(mjs|js|html|css|json|txt|webmanifest)$/.test(e.name)) out.push(at);
  }
  return out;
}

test('NOT ASKED FOR: nothing of the page names a file of frontier/living/ but one line of app.mjs, which takes the folder only for an address that says living=1', () => {
  const files = pageFiles(), named = [];
  assert.ok(files.length > 300, `the page's files are read (${files.length})`);
  // (a file of the folder is named by a path in quotes — an import, a link, a list of files —, or by its style sheet's name)
  const NAMES = /(['"`])[^'"`\n]*\bliving\/[^'"`\n]*\1|living\.css/g;
  // (what that reading finds, tried on lines that are not in the page: an import of either kind, a link, a list — and not a comment's prose)
  const finds = text => [...text.matchAll(NAMES)].length;
  for (const line of ["import { x } from './living/facts.mjs';", 'const m = await import("../living/index.mjs");', '<link rel="stylesheet" href="frontier/living/living.css">', "const FILES = ['frontier/living/index.mjs'];", 'fetch(`./living/${name}.mjs`)', '@import url(living.css);']) assert.ok(finds(line) >= 1, line);
  for (const line of ['// (the living map, living/index.mjs: it says when)', '/* living/ gives that rule */', "const living = map.living ?? null;", "q.get('living') === '1'"]) assert.equal(finds(line), 0, line);
  for (const f of files) for (const m of readFileSync(f, 'utf8').matchAll(NAMES)) named.push([path.relative(WEB, f).split(path.sep).join('/'), m[0]]);
  assert.deepEqual(named, [['frontier/app.mjs', "'./living/index.mjs'"]]);
  const app = readFileSync(path.join(FRONTIER, 'app.mjs'), 'utf8'), lines = app.split('\n').filter(l => l.includes('./living/index.mjs') && !l.trim().startsWith('//'));
  assert.equal(lines.length, 1);
  // the whole line: the address is asked first, the import is inside that asking, and a failure of it is a warning and nothing else
  assert.equal(lines[0].trim(), "try { if (new URLSearchParams(globalThis.location?.search ?? '').get('living') === '1') import('./living/index.mjs').then(m => m.startLiving({ map })).catch(e => console.warn('living map:', e)); } catch { /* no address */ }");
  // …and nothing else of app.mjs speaks of the living map's parts: no name of its folder is imported at the top
  assert.equal(/^import[^\n]*living/m.test(app), false);
  // the folder's own style sheet is linked by the folder itself, when the living map is put on (living/light.mjs)
  assert.equal(readFileSync(path.join(FRONTIER, 'living/light.mjs'), 'utf8').includes("new URL('./living.css', import.meta.url)"), true);
});

/**
 * A context that keeps every call by name and what it was made with, and everything that is set of it — and behaves
 * as a canvas where a painter reads back what it set (its opacity, its line's width), keeps and restores. It hands
 * out gradients whose stops are kept too, and measures words by their length.
 */
function recorder() {
  const calls = [], stack = [];
  let look = { globalAlpha: 1, lineWidth: 1, font: '10px sans-serif', fillStyle: '#000', strokeStyle: '#000', lineCap: 'butt', lineJoin: 'miter', textAlign: 'start', textBaseline: 'alphabetic', shadowBlur: 0, shadowColor: 'rgba(0,0,0,0)', shadowOffsetX: 0, shadowOffsetY: 0,
    globalCompositeOperation: 'source-over', filter: 'none', imageSmoothingEnabled: true, lineDashOffset: 0, miterLimit: 10 };
  const plain = v => (typeof v === 'number' ? (Number.isFinite(v) ? +v.toFixed(4) : String(v)) : typeof v === 'string' || typeof v === 'boolean' || v === null ? v : v === undefined ? null : Array.isArray(v) ? v.map(plain) : v?.gradient ? `gradient#${v.gradient}` : v instanceof SpareCanvas ? v.toJSON() : typeof v);
  let grads = 0;
  const gradient = kind => (...a) => { const id = ++grads; calls.push([kind, id, ...a.map(plain)]); return { gradient: id, addColorStop(at, colour) { calls.push(['addColorStop', id, plain(at), colour]); } }; };
  const own = { calls, canvas: undefined, createRadialGradient: gradient('createRadialGradient'), createLinearGradient: gradient('createLinearGradient'), createConicGradient: gradient('createConicGradient'), createPattern: () => null,
    measureText: text => ({ width: String(text).length * 7 }), getLineDash: () => [], getTransform: () => ({ a: 1, b: 0, c: 0, d: 1, e: 0, f: 0 }),
    save() { stack.push({ ...look }); calls.push(['save']); }, restore() { if (stack.length) look = stack.pop(); calls.push(['restore']); } };
  return new Proxy({}, {
    get: (_, k) => (Object.hasOwn(own, k) ? own[k] : Object.hasOwn(look, k) ? look[k] : typeof k === 'string' ? (...a) => { calls.push([k, ...a.map(plain)]); } : undefined),
    set: (_, k, v) => { calls.push([`=${String(k)}`, plain(v)]); if (Object.hasOwn(look, k)) look[k] = v; return true; },
  });
}
/** A stand-in for the canvas a painter keeps a picture on (`OffscreenCanvas`): its size, and every call made on it. */
class SpareCanvas {
  constructor(w, h) { this.width = w; this.height = h; this.g = recorder(); }
  getContext() { return this.g; }
  toJSON() { return { spare: [this.width, this.height], calls: this.g.calls }; }
}
/** What a painter draws: every call it makes on a fresh canvas, and what it gives back (a plain value; a kept picture is told by its size and the calls made on it). */
const drawn = fn => { const g = recorder(); let back; try { back = fn(g); } catch (e) { back = `threw: ${e?.message}`; } return { calls: g.calls, back: JSON.parse(JSON.stringify(back ?? null, (_, v) => (typeof v === 'number' ? +v.toFixed(4) : typeof v === 'function' ? 'fn' : v))) }; };
/**
 * A page's `Image`, stood in for as the main line's own test of the characters does (web-frontier-players.test.mjs):
 * every picture asked for is kept, and `loadSheets()` says of each sheet of a character that it has come, with the
 * size that sheet has (leader-motion-data.mjs). With it the painters of a standing character and of a column's
 * leader DRAW here — the figure itself is one `drawImage` of an object that stands for its sheet.
 */
const sheets = [];
class SheetImage { constructor() { sheets.push(this); } load(w, h) { this.width = w; this.height = h; this.onload?.(); } }
const loadSheets = () => { for (const img of sheets) { const m = LEADER_MOTIONS.find(x => img.src?.endsWith(`_${x.key}.webp`)), fine = /sprite@2x\//.test(img.src ?? ''); if (m && !img.width) img.load((fine ? 512 : 256) * (fine && m.key === 'idle' ? 8 : m.frames), fine ? 512 : 256); } };
/** Run `fn` with the page's global `name` standing as `value`, and give it back whatever happens. */
const withGlobal = async (name, value, fn) => { const was = Object.getOwnPropertyDescriptor(globalThis, name); Object.defineProperty(globalThis, name, { value, configurable: true, writable: true }); try { return await fn(); } finally { if (was) Object.defineProperty(globalThis, name, was); else delete globalThis[name]; } };
/** Run `fn` with the two stand-ins a painter needs to keep a picture and to draw a character: the spare canvas and the page's `Image`. */
const standIns = fn => withGlobal('OffscreenCanvas', SpareCanvas, () => withGlobal('Image', SheetImage, fn));

/** A village's tile, as the tile painter's model has one (fx/idle.mjs paintSmoke, people/crowds.mjs paintPeople). */
const villageTile = (q, r, more = {}) => ({ q, r, x: 100 + q * 60, y: 80 + r * 40, p: 1, pq: 0, idx: 3 + q, site: 2 + q, state: 1, owner: 2, tier: 1, lv: 3, fog: 'sight', hero: false, ...more });
const frame = tiles => ({ t: 12.5, zoom: 1.2, px: 1 / 1.2, mode: 'full', tiles, view: { x: 100, y: 80, zoom: 1.2 }, size: { width: 1440, height: 900 } });
/** An order of this browser's own to train, as the page's stage has it when it lands (fx/stage.mjs: `{id, name, tile, faction}`). */
const TRAIN = Object.freeze({ id: 'Train#1', name: 'Train', faction: 0, tile: Object.freeze({ p: 1, q: 0, tile: 3 }) });

test('THE DEFAULTS: each seam of the board\'s painters is off as its module loads — the scaffold\'s stages, the village\'s detail, the characters\' and the marchers\' size, the smoke\'s rule —, and so is the stage\'s: the recruits of an order to train are its own', () => {
  // (the stage's seam, fx/stage.mjs setRecruitsElsewhere: nothing says an order's recruits are walked in elsewhere)
  assert.equal(recruitsElsewhere(TRAIN), false);
  assert.equal(scaffoldStages(), false);
  assert.equal(villageDetailStamp(), 0, 'no detail was ever set');
  assert.equal(characterShare(), 1); assert.equal(villageShare(true), 1);
  // (the marching figure at a zoom where its least size on the screen does not decide: its unit, whole)
  assert.equal(marcherUnit(1e9), MARCHER.unit);
  // the smoke's rule: none — every village in view that is held smokes (decoration, as before the living map)
  const tiles = [villageTile(0, 0), villageTile(1, 0, { hero: true }), villageTile(2, 0, { state: 0 }), villageTile(3, 0, { lv: 2 })];
  const smoke = recorder();
  assert.equal(paintSmoke(smoke, frame(tiles)), 2, 'the two held villages in sight');
  assert.ok(smoke.calls.length > 0);
});

/** A module of the page, as it stands. */
const here = rel => import(pathToFileURL(path.join(FRONTIER, rel)).href);
/** A kept picture as a plain value: where it is laid, how large, and the canvas it was made on. */
const kept = s => (s ? { ox: s.ox, oy: s.oy, w: s.w, h: s.h, ...s.cv.toJSON() } : null);

test('THE DEFAULTS, after a living map was put on and taken off again: the seams are off, and the board\'s painters draw — and keep, and place — what they did before it; its handle, stopped again, leaves another living map put on since as it is; and `stop()` itself gives every seam back, once it has asked whether its living map is the one on the map', () => standIns(async () => {
  const globals = new Map();
  const put = (k, v) => { globals.set(k, Object.getOwnPropertyDescriptor(globalThis, k)); Object.defineProperty(globalThis, k, { value: v, configurable: true, writable: true }); };
  const back = () => { for (const [k, d] of globals) { if (d) Object.defineProperty(globalThis, k, d); else delete globalThis[k]; } globals.clear(); };
  const [village, units, structures, idle, onboard, marcher, relief, crowds, sprites, ground] = await Promise.all(['map/village.mjs', 'people/units.mjs', 'map/structures.mjs', 'fx/idle.mjs', 'people/onboard.mjs', 'map/marcher.mjs', 'map/relief.mjs', 'people/crowds.mjs', 'map/sprites.mjs', 'living/detail/ground.mjs'].map(here));
  const tiles = [villageTile(0, 0), villageTile(1, 0, { hero: true, tier: 3 })];
  onboard.setBoardCharacters([{ p: 1, q: 0, tile: 30, faction: 0, own: true, tier: 2 }]);
  // (the viewer's character, standing and at the head of a column, is DRAWN here: its sheets are asked for, said to
  // have come, and it is painted once more at that moment — a figure comes in from the first picture its sheet is here for)
  const standing = (g, now) => onboard.paintCharacter(g, onboard.characterTokens({ p: 1, q: 0, tokens: [], villages: new Set(), heroTiles: new Set([30]), now: 1000, level: 'reduced' })[0], { s: 30, t: 0.6, now, level: 'full' });
  const leading = g => marcher.paintMarcher(g, { x: 100, y: 80, face: 1, kind: 'lead', i: 0 }, { zoom: 1.15, faction: 0, now: 4321 });
  standing(recorder(), 10); leading(recorder());
  loadSheets();
  standing(recorder(), 10); leading(recorder());
  /**
   * Whether the middle tile of a first-ring province takes the land's scatter, in a season whose record says that
   * tile is land (map/sprites.mjs setCentreLand: the page sets that word, app.mjs; it is set here for this reading
   * only). The land's detail asks that word only of the living map (living/detail/ground.mjs setCentreFree); without
   * it a camp stands there, as before the living map, and nothing is scattered.
   */
  const middle = () => { const was = sprites.centreLand(); sprites.setCentreLand(true); try { return ground.takesScatter({ name: 'grassland', lv: 3, centre: true, ring: 1 }); } finally { sprites.setCentreLand(was); } };
  /**
   * What the board's painters draw, keep and place at this moment — every seam the living map sets is in it but the
   * patches' haze —, and whose the recruits of an order to train are as it lands (`recruits`: the stage's seam, asked
   * as the stage asks it — true where they are walked in elsewhere).
   */
  const pictures = () => ({
    // (the character on the ground — its soft shadow and its ring, which the living map takes for a plinth of its own — and the figure, about which it draws a dark edge, standing and marching)
    standing: drawn(g => standing(g, 10 + onboard.FADE_IN + 0.1)), leading: drawn(leading),
    village: drawn(g => village.paintVillage(g, 100, 80, 40, { tier: 2, faction: 3, annex: [1, 1, 1, 1, 1, 1, 2] })), fortress: drawn(g => village.paintFortress(g, 100, 80, 40, { faction: 2 })),
    keptVillage: drawn(() => kept(village.villageSprite(100, { tier: 2, faction: 3 }))), keptFortress: drawn(() => kept(village.fortressSprite(61, { faction: 2 }))),
    scaffold: drawn(g => units.scaffold(g, 100, 80, 30, 0.4)), building: drawn(g => crowds.paintPeople(g, { tiles: [villageTile(0, 0)], zoom: 1.2, t: 12.5, constructions: [{ p: 1, q: 0, site: 2, share: 0.3, queued: false, label: '農場' }] })),
    tower: drawn(g => structures.paintTowerArt(g, 100, 80, 40, {})), smoke: drawn(g => idle.paintSmoke(g, frame(tiles))),
    mountain: drawn(g => relief.paintMountain(g, 100, 80, 40, { variant: 1 })), tree: drawn(g => relief.paintTree(g, 100, 80, 40, { kind: 'fir', variant: 2 })), keptTree: drawn(() => kept(relief.reliefSprite('leaf', 40, 1))),
    // (a kind of tree the board does not know of itself — the living map's — has no picture without it)
    keptStand: drawn(() => kept(relief.reliefSprite('spruce', 40, 1))),
    // (where the viewer's own character stands by its village: the living map says "beside the forge" of it, and how large)
    character: onboard.characterTokens({ p: 1, q: 0, tokens: [], villages: new Set(), heroTiles: new Set([30]), now: 1000, level: 'reduced' }).map(t => [+t.x.toFixed(3), +t.y.toFixed(3), t.character?.share ?? null]),
    shares: [onboard.villageShare(true), onboard.villageShare(false), onboard.characterShare()], marching: [marcher.marcherUnit(1.15), marcher.marcherTop(1.15, true)], stages: units.scaffoldStages(), forge: village.workshopSpots(2),
    centre: middle(),
    recruits: recruitsElsewhere(TRAIN),
  });
  /**
   * The pictures a seam of the living map changes while it is on — and, of each, the setter that alone does it
   * (found by giving one setter its neutral word at a time: INTEGRATION.ja.md 12, on design/living-map-main; the
   * middle tile's, `setCentreFree`, since the third round of unit 4's check; the stage's `recruits`, its own
   * `setRecruitsElsewhere` alone, since unit 6). Were one of them the same while it is on, its being given back would
   * not be seen here.
   */
  const CHANGED = ['village', 'keptVillage', 'keptFortress', 'building', 'smoke', 'keptTree', 'keptStand', 'character', 'shares', 'marching', 'stages', 'forge', 'standing', 'leading', 'centre', 'recruits'];
  /** …and those no seam reaches here (a fortress, a scaffold, a tower, a mountain and a tree drawn straight): they are the same while it is on, and stand as that. */
  const UNTOUCHED = ['fortress', 'scaffold', 'tower', 'mountain', 'tree'];
  const before = pictures(), stamp = village.villageDetailStamp();
  assert.deepEqual(Object.keys(before).sort(), [...CHANGED, ...UNTOUCHED].sort());
  assert.equal(before.character.length, 1, 'the character stands on the board');
  assert.deepEqual(before.keptStand, { calls: [], back: null }, 'no picture of a kind nobody set');
  for (const k of ['standing', 'leading']) { assert.equal(before[k].back, true, `${k}: the figure is drawn`); assert.equal(before[k].calls.filter(c => c[0] === 'drawImage').length, 1, `${k}: one figure`); }
  // (a document the light can be mounted in: a head for the link of its style sheet, the map's clip for its two elements)
  const holder = () => { const h = { kids: [], append(...es) { for (const e of es) { e.parent = h; h.kids.push(e); } } }; return h; };
  const head = holder(), clip = holder();
  const element = tag => { const e = { tag, id: '', className: '', style: { setProperty() {} }, setAttribute() {}, parent: null, remove() { if (e.parent) e.parent.kids = e.parent.kids.filter(k => k !== e); e.parent = null; } }; return e; };
  put('performance', { now: () => 1000 }); put('setTimeout', () => 0); put('clearTimeout', () => {}); put('setInterval', () => null); put('clearInterval', () => {}); put('location', { search: '' });
  put('document', { hidden: false, head, createElement: element, getElementById: id => head.kids.find(k => k.id === id) ?? null });
  // the map as the page hands it over: its own reader, its own two hooks, its pictures' model and its keeps
  const source = () => ({}), onDraw = () => {}, labelPass = () => {};
  let hooked = 0;
  const engine = { onPaint: () => { hooked += 1; let on = true; return () => { if (on) hooked -= 1; on = false; }; }, motionLevel: () => 'full' };
  const map = { source, onDraw, labelPass, art: { tiles: [], tokens: [] }, keeps: { fortLook: null }, stage: { parentElement: clip }, canvas: { dataset: {} }, tick() {}, invalidate() {} };
  const own = () => ({ map: Object.keys(map).sort(), art: Object.keys(map.art).sort(), keeps: { ...map.keeps }, mark: { ...map.canvas.dataset }, same: [map.source === source, map.onDraw === onDraw, map.labelPass === labelPass] });
  const mapWas = own();
  try {
    const { startLiving } = await here('living/index.mjs');
    // (a page that knows its world — it has its season's clock — and is not under the fog: the living map is put on at once)
    const living = startLiving({ map, engine, fs: { clock: { genesisTs: 0 }, holdings: [], overviews: new Map(), provinces: new Map() } });
    assert.equal(typeof living?.stop, 'function', 'put on');
    assert.equal(map.living, living);
    assert.ok(hooked >= 1, 'it hooks its painters on the effects engine');
    assert.notDeepEqual(own(), mapWas, 'it hangs its hooks on the map');
    assert.deepEqual([head.kids.map(k => [k.tag, k.id]), clip.kids.map(k => [k.tag, k.className])], [[['link', 'living-css']], [['div', 'living-dusk'], ['div', 'living-dawn']]], 'the light: its style sheet linked, its two elements in the map\'s clip');
    const on = pictures();
    for (const k of CHANGED) assert.notDeepEqual(on[k], before[k], `while the living map is on: ${k}`);
    for (const k of UNTOUCHED) assert.deepEqual(on[k], before[k], `no seam reaches: ${k}`);
    living.stop();
    // ---- its handle, stopped again after another living map was put on in its place (a handle kept from before the
    // page held the living map, living/index.mjs stop): the other is left as it is — still the one on the map, and
    // each picture the same after that stop as before it. (Unit 4's check, its third round: of the fourteen seams,
    // the board's test of a living map put back on read five then)
    const next = startLiving({ map, engine, fs: { clock: { genesisTs: 0 }, holdings: [], overviews: new Map(), provinces: new Map() } });
    assert.ok(typeof next?.stop === 'function' && next !== living && map.living === next, 'another put on in its place');
    const held = pictures();
    for (const k of CHANGED) assert.notDeepEqual(held[k], before[k], `while the other is on: ${k}`);
    living.stop();
    assert.equal(map.living === next, true, 'the first handle, stopped again: the other is still the one on the map');
    const still = pictures();
    for (const k of Object.keys(held)) assert.deepEqual(still[k], held[k], `the first handle, stopped again, leaves the other as it is: ${k}`);
    next.stop();
  } finally { back(); }
  assert.equal(units.scaffoldStages(), false);
  assert.equal(hooked, 0, 'its painters are off the effects engine');
  // (counted, not compared: the elements are objects that point at each other, and a failed comparison of such is no failed assertion to the tool that puts rewrites to this file)
  assert.equal(clip.kids.length, 0, 'the light is gone from the document: its two elements');
  assert.equal(head.kids.length, 0, '…and the link of its style sheet');
  assert.deepEqual(own(), mapWas, 'the map is as the page handed it over: its reader, its hooks, its model\'s and its keeps\' own words, and no mark on its canvas');
  const after = pictures();
  for (const k of Object.keys(before)) assert.deepEqual(after[k], before[k], `after it is taken off: ${k}`);
  assert.ok(village.villageDetailStamp() >= stamp, 'the stamp of the village\'s detail only ever goes on (kept pictures made with it are not shown without it)');
  // ---- and by reading `stop()` itself: every setter of a seam that the living map's module takes from the page is
  // called in `stop()` with its neutral word, and only after `stop()` has asked whether its living map is the one on
  // the map. (A second lock: every seam but the patches' haze — the land detail's own, on only where the page's
  // address asks for it — is seen at work above, given back and left to another living map alike; the haze is held
  // by this reading alone. A rewrite made in memory does not reach this reading: it reads the file.)
  // (the living map's own `stop()`, the last before it is hung on the map — not the hold's, which comes first in the
  // file: until the third round of unit 4's check this reading began at the hold's, and read nearly all of the file)
  const src = readFileSync(path.join(FRONTIER, 'living/index.mjs'), 'utf8'), hung = src.indexOf('  map.living = api;'), stop = src.slice(src.lastIndexOf('    stop() {', hung), hung);
  assert.ok(stop.length > 500 && stop.length < 4000 && stop.includes('delete map.living;') && stop.indexOf('    stop() {', 1) === -1, 'the text of the living map\'s own stop() is read, and nothing more');
  const setters = [...new Set([...src.matchAll(/^import \{([^}]*)\} from '[^']+';$/gm)].flatMap(m => m[1].split(',').map(s => s.trim())).filter(n => /^set[A-Z]/.test(n)))].sort();
  assert.deepEqual(setters, ['setCentreFree', 'setCharacterBeside', 'setCharacterEdge', 'setCharacterGround', 'setCharacterShare', 'setMarcherEdge', 'setMarcherShare', 'setPatchHaze', 'setRecruitsElsewhere', 'setReliefDetail', 'setReliefKinds', 'setScaffoldStages', 'setSmokeRule', 'setVillageDetail', 'setWorkshopPlace']);
  const NEUTRAL = { setCharacterShare: '1', setMarcherShare: '1', setPatchHaze: 'false', setScaffoldStages: 'false' };
  for (const name of setters) assert.ok(stop.includes(`${name}(${NEUTRAL[name] ?? 'null'})`), `stop() gives back: ${name}(${NEUTRAL[name] ?? 'null'})`);
  const asked = stop.indexOf('if (map.living !== api) {');
  assert.ok(asked > 0 && stop.indexOf('if (map.living !== api) {', asked + 1) === -1, 'stop() asks once whether its living map is the one on the map');
  for (const name of setters) assert.ok(stop.indexOf(`${name}(`) > asked, `…and gives back only after that asking: ${name}`);
  // ---- the light takes away the link of its style sheet where IT made one — not a link it found in the document
  const { mountLight } = await here('living/light.mjs');
  const head2 = holder(), clip2 = holder(), found = element('link');
  found.id = 'living-css'; head2.append(found);
  const lit = mountLight({ head: head2, createElement: element, getElementById: id => head2.kids.find(k => k.id === id) ?? null }, clip2);
  assert.equal(clip2.kids.length, 2); assert.equal(head2.kids.length, 1, 'no second link is made');
  lit.remove();
  assert.equal(clip2.kids.length, 0); assert.equal(head2.kids.length, 1, 'the link it found is left where it was');
}));
