// The page WITHOUT the living map (workstream 07): what a page that is not opened with `?living=1` asks for and draws.
//
// The living map hangs on the page by one line of app.mjs and by seams in the board's own painters — a setter, an
// option, a hook, each of which does nothing until the living map sets it. Three things are held here:
//   NOT ASKED FOR  nothing of permutation-server/web names a file of frontier/living/ but app.mjs, in one line, and
//                  that line takes the folder only when the page's address says `living=1`: read from the page's
//                  own text — every module, page and style sheet under permutation-server/web.
//   THE DEFAULTS   each seam is off as its module loads, and off again when a living map that was put on is taken
//                  off: asked of the seams that can be asked (a getter), and of the others by what they draw.
//   THE SAME DRAWN with the seams off, the board's own painters that the branch touched make — call for call on a
//                  canvas that keeps them — what the SAME module of the main line makes: the module as it is at the
//                  main-line commit this branch last merged (`git merge-base HEAD origin/main`), served in memory
//                  beside the module as it stands (screens/livingmap/rev-load.mjs), each with the tree's own
//                  neighbours. Where the repository cannot say that commit, this part is skipped, and says so.
//
// NOT held here — and why:
//   - map/sprites.mjs and map/fmap.mjs (the tile painter and the map itself): they need the map's pictures and a
//     document; their seams are hooks that are absent until the living map sets them (`this.landDetail?.(…)`,
//     `map.afar`, `map.stillMax`). Read, not run. The main line's own tests of them pass on this tree as on the main
//     line (INTEGRATION.ja.md 5), which is the machine's word for them; a page's picture beside the main line's is
//     for a browser (stage 0, step 5: not done).
//   - people/leader-motion.mjs (the characters' sheets: no picture loads here — the painter returns before it draws).
//   - what the branch changed that does NOT wait for the living map, by design: the notices (hud/feed.mjs, fx/
//     stage.mjs, app.mjs feedTile), the order of a village's building queue (map/board.mjs villageWork: by the
//     items' times — held below as the one difference), and 25 English strings.
//   - a real page: that nothing of the folder is REQUESTED over the network is the browser's to show.
// (This file starts git and runs the page's own modules: the key-free CI job leaves it out. Run it under the guard:
//   node --import ./permutation-gateway/screens/codex/no-key-node.mjs --test permutation-gateway/test/web-frontier-living-off.test.mjs)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync, readdirSync } from 'node:fs';
import { register } from 'node:module';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { RADIUS } from '../../permutation-server/web/map.mjs';
import { smoothPath } from '../../permutation-server/web/frontier/fx/draw.mjs';
import { paintSmoke } from '../../permutation-server/web/frontier/fx/idle.mjs';
import { marcherUnit } from '../../permutation-server/web/frontier/map/marcher.mjs';
import { villageDetailStamp, workshopSpots } from '../../permutation-server/web/frontier/map/village.mjs';
import { characterShare, villageShare } from '../../permutation-server/web/frontier/people/onboard.mjs';
import { scaffoldStages } from '../../permutation-server/web/frontier/people/units.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..'), WEB = path.join(ROOT, 'permutation-server/web'), FRONTIER = path.join(WEB, 'frontier');
register('../screens/livingmap/rev-load.mjs', import.meta.url);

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
  const plain = v => (typeof v === 'number' ? (Number.isFinite(v) ? +v.toFixed(4) : String(v)) : typeof v === 'string' || typeof v === 'boolean' || v === null ? v : v === undefined ? null : Array.isArray(v) ? v.map(plain) : v?.gradient ? `gradient#${v.gradient}` : typeof v);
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
/** What a painter draws: every call it makes on a fresh canvas, and what it gives back (a plain value; a canvas or a picture is told by its kind). */
const drawn = fn => { const g = recorder(); let back; try { back = fn(g); } catch (e) { back = `threw: ${e?.message}`; } return { calls: g.calls, back: JSON.parse(JSON.stringify(back ?? null, (_, v) => (typeof v === 'number' ? +v.toFixed(4) : typeof v === 'function' ? 'fn' : v))) }; };

/** A village's tile, as the tile painter's model has one (fx/idle.mjs paintSmoke, people/crowds.mjs paintPeople). */
const villageTile = (q, r, more = {}) => ({ q, r, x: 100 + q * 60, y: 80 + r * 40, p: 1, pq: 0, idx: 3 + q, site: 2 + q, state: 1, owner: 2, tier: 1, lv: 3, fog: 'sight', hero: false, ...more });
const frame = tiles => ({ t: 12.5, zoom: 1.2, px: 1 / 1.2, mode: 'full', tiles, view: { x: 100, y: 80, zoom: 1.2 }, size: { width: 1440, height: 900 } });

test('THE DEFAULTS: each seam of the board\'s painters is off as its module loads — the scaffold\'s stages, the village\'s detail, the workshop\'s place, the characters\' and the marchers\' size, the smoke\'s rule', () => {
  assert.equal(scaffoldStages(), false);
  assert.equal(villageDetailStamp(), 0, 'no detail was ever set');
  assert.equal(characterShare(), 1); assert.equal(villageShare(true), 1);
  // (the marching figure's size at a zoom where its least size on the screen does not decide: the unit itself, undivided)
  assert.equal(marcherUnit(1e9) > 0, true);
  assert.deepEqual(workshopSpots(1), workshopSpots(1), 'the same place asked twice');
  // the smoke's rule: none — every village in view that is held smokes (decoration, as before the living map)
  const tiles = [villageTile(0, 0), villageTile(1, 0, { hero: true }), villageTile(2, 0, { state: 0 }), villageTile(3, 0, { lv: 2 })];
  const smoke = recorder();
  assert.equal(paintSmoke(smoke, frame(tiles)), 2, 'the two held villages in sight');
  assert.ok(smoke.calls.length > 0);
});

/** The main-line commit this branch last merged, or null where the repository cannot say (no git, no such ref). */
const MAIN = (() => { try { const sha = execFileSync('git', ['merge-base', 'HEAD', 'origin/main'], { cwd: ROOT, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim(); return /^[0-9a-f]{40}$/.test(sha) ? sha : null; } catch { return null; } })();
const here = rel => import(pathToFileURL(path.join(FRONTIER, rel)).href), there = rel => import(`${pathToFileURL(path.join(FRONTIER, rel)).href}?rev=${MAIN}`);
/** Ask the same of a module as it stands and as it is on the main line: `asks(m)` → `[[what, value | (g) => …], …]` — a function is run on a canvas that keeps its calls. Returns how many were asked. */
async function sameAsMain(rel, asks) {
  const [mine, main] = await Promise.all([here(rel), there(rel)]);
  assert.notEqual(mine, main, 'two modules: this tree\'s and the main line\'s');
  const a = asks(mine), b = asks(main);
  assert.equal(a.length, b.length);
  a.forEach(([what, x], i) => {
    const [, y] = b[i];
    if (typeof x === 'function') {
      const dx = drawn(x), dy = drawn(y);
      assert.equal(String(dy.back).startsWith('threw'), false, `${rel}: ${what}: the main line's own painter runs here (${dy.back})`);
      assert.deepEqual(dx.back, dy.back, `${rel}: ${what}: what it gives back`);
      assert.deepEqual(dx.calls, dy.calls, `${rel}: ${what}: every call on the canvas`);
      assert.ok(dx.calls.length > 0 || what.includes('(nothing)'), `${rel}: ${what}: it draws`);
    } else assert.deepEqual(JSON.parse(JSON.stringify(x ?? null)), JSON.parse(JSON.stringify(y ?? null)), `${rel}: ${what}`);
  });
  return a.length;
}
const each = (...lists) => lists.reduce((acc, list) => acc.flatMap(a => list.map(v => [...a, v])), [[]]);

test('THE SAME DRAWN: with the living map off, the board\'s own painters draw what the main line\'s draw — call for call, module by module, against the main-line commit this branch last merged', { skip: MAIN ? false : 'the repository does not say which main-line commit was merged (git merge-base HEAD origin/main)' }, async () => {
  let asked = 0;
  // ---- the villages and the fortress (map/village.mjs: +135 lines for the living map's detail, its forge, its looks)
  asked += await sameAsMain('map/village.mjs', m => [
    ...each([0, 1, 2, 3], [0, 2, 5], [false, true], [0, 1]).map(([tier, faction, walls, variant]) => [`paintVillage tier ${tier} nation ${faction} walls ${walls} variant ${variant}`, g => m.paintVillage(g, 100, 80, 40, { tier, faction, walls, variant })]),
    ...each([0, 1, 2, 3], [[2, 1, 0, 1, 0, 3], [1, 1, 1, 1, 1, 1, 2], [0, 0, 0, 0, 0, 0, 0]]).map(([tier, annex]) => [`paintVillage tier ${tier} with buildings ${annex}`, g => m.paintVillage(g, 100, 80, 40, { tier, faction: 1, annex })]),
    ...each([null, 0, 4], [false, true]).map(([faction, mine]) => [`paintFortress nation ${faction} mine ${mine}`, g => m.paintFortress(g, 100, 80, 40, { faction, mine })]),
    ['ANNEX_AT', m.ANNEX_AT], ['VILLAGE', m.VILLAGE],
  ]);
  // ---- the mountains and the trees (map/relief.mjs)
  asked += await sameAsMain('map/relief.mjs', m => [
    ...[0, 1, 2].map(variant => [`paintMountain ${variant}`, g => m.paintMountain(g, 100, 80, 40, { variant })]),
    ...each(['fir', 'leaf'], [0, 1, 2]).map(([kind, variant]) => [`paintTree ${kind} ${variant}`, g => m.paintTree(g, 100, 80, 40, { kind, variant })]),
    ['paintMountainShadow', g => m.paintMountainShadow(g, 100, 80, 40)],
  ]);
  // ---- the land's use (map/landuse.mjs: the fields' plan was taken out of their painter)
  asked += await sameAsMain('map/landuse.mjs', m => [1, 7, 23, 104].flatMap(seed => [
    [`paintFields ${seed}`, g => m.paintFields(g, 100, 80, seed)], [`paintTimber ${seed}`, g => m.paintTimber(g, 100, 80, seed)], [`paintQuarry ${seed}`, g => m.paintQuarry(g, 100, 80, seed)], [`paintMine ${seed}`, g => m.paintMine(g, 100, 80, seed)],
  ]));
  // ---- the S1 structures (map/structures.mjs: a hook for a finer drawing in three of them)
  asked += await sameAsMain('map/structures.mjs', m => each(['paintVaultArt', 'paintTowerArt', 'paintPalisadeArt', 'paintFortArt', 'paintCartArt'], [0, 3], [false, true]).map(([name, faction, own]) => [`${name} nation ${faction} own ${own}`, g => m[name](g, 100, 80, 40, { faction, own })]));
  // ---- a keep's fortress (map/keeps.mjs: a look by its Province)
  asked += await sameAsMain('map/keeps.mjs', m => each([null, 1, 5], [false, true], [0.5, 1.15]).map(([faction, mine, zoom]) => [`paintKeepFortress nation ${faction} mine ${mine} zoom ${zoom}`, g => m.paintKeepFortress(g, 100, 80, 40, { faction, mine, zoom, dpr: 2 })]));
  // ---- the tags (map/hostmarks.mjs paintBellTag: where a tag begins, an option)
  asked += await sameAsMain('map/hostmarks.mjs', m => each(['above', 'below'], [1, 0.6], [12, 13], [null, { x: 90, y: 70 }]).map(([place, zoom, size, anchor]) => [`paintBellTag ${place} zoom ${zoom} size ${size} anchor ${!!anchor}`, g => m.paintBellTag(g, 100, 80, 'ターン 44 に到着', { zoom, place, size, anchor })]));
  // ---- the marching column (map/marcher.mjs: one size with the standing character, an edge about it)
  asked += await sameAsMain('map/marcher.mjs', m => {
    const road = smoothPath([{ x: 0, y: 0 }, { x: 120, y: 30 }, { x: 240, y: 10 }]);
    return [
      ...[0.3, 1, 1.15, 2.2].flatMap(zoom => [[`marcherUnit ${zoom}`, m.marcherUnit(zoom)], [`marcherTop ${zoom}`, [m.marcherTop(zoom, true), m.marcherTop(zoom, false)]], [`marcherSpots ${zoom}`, [m.marcherSpots(road, 0.6, { zoom, lead: true }), m.marcherSpots(road, 0.6, { zoom, lead: false })]]]),
      // (the soldiers' miniatures are pictures, and none loads here: the painter says so — false — and draws (nothing); what is asked of both is that they say the same)
      ...each([0, 2, 6], [true, false]).map(([unit, walking]) => [`paintMarcher a soldier of kind ${unit} walking ${walking} (nothing)`, g => m.paintMarcher(g, { x: 100, y: 80, face: 1, kind: 'mini', i: 1 }, { zoom: 1.15, faction: 2, unit, now: 4321, walking })]),
    ];
  });
  // ---- the scaffold (people/units.mjs: by stages when the living map says so; the frame of old without)
  asked += await sameAsMain('people/units.mjs', m => [0, 0.4, 1.7, 9.2].map(t => [`scaffold at ${t}`, g => m.scaffold(g, 100, 80, 30, t)]));
  // ---- where a character stands (people/onboard.mjs: a share of its size, a place beside the forge)
  asked += await sameAsMain('people/onboard.mjs', m => [
    ['villageShare', [m.villageShare(true), m.villageShare(false)]],
    ...each([true, false], [0, 1, 2, 3]).map(([own, tier]) => [`characterSpots own ${own} tier ${tier}`, m.characterSpots(own, tier)]),
    ...each([true, false], [0, 2], [[], [{ x: 100, y: 80 }]]).map(([own, tier, taken]) => [`characterSpot own ${own} tier ${tier} with ${taken.length} taken`, m.characterSpot({ x: 100, y: 80 }, own, taken, tier)]),
  ]);
  // ---- the people's painter with a building going up (people/crowds.mjs: the scaffold's stages)
  asked += await sameAsMain('people/crowds.mjs', m => each([false, true], [0.1, 0.6]).map(([queued, share]) => [`paintPeople a building ${queued ? 'that waits' : 'being built'} at ${share}`, g => m.paintPeople(g, { tiles: [villageTile(0, 0)], zoom: 1.2, t: 12.5, constructions: [{ p: 1, q: 0, site: 2, share, queued, label: '農場' }] })]));
  // ---- the smoke (fx/idle.mjs: a rule, when one is given)
  asked += await sameAsMain('fx/idle.mjs', m => [['paintSmoke', g => m.paintSmoke(g, frame([villageTile(0, 0), villageTile(1, 0, { hero: true, tier: 3 }), villageTile(2, 0, { state: 0 })]))]]);
  assert.ok(asked > 180, `${asked} things asked of both`);
});

test('THE SAME DRAWN, the one difference by design: a village\'s work is told in the order of its items\' times, not of the record\'s slots (map/board.mjs villageWork — a mending that does not wait for the living map)', { skip: MAIN ? false : 'the repository does not say which main-line commit was merged' }, async () => {
  const [mine, main] = await Promise.all([here('map/board.mjs'), there('map/board.mjs')]);
  const holding = queue => ({ p: 1, q: 0, site: 2, tile: 30, tier: 1, production: [0, 0, 0, 0, 0, 0, 0, 0], queue });
  const order = (m, queue) => m.villageWork(holding(queue), 1000).queue.map(q => q.slot);
  // slots in the order of their times: the two tell the same
  const inOrder = [{ kind: 1, item: 0, doneAt: 5000 }, { kind: 1, item: 1, doneAt: 9000 }, null, null];
  assert.deepEqual(mine.villageWork(holding(inOrder), 1000), main.villageWork(holding(inOrder), 1000));
  assert.deepEqual(order(mine, inOrder), [0, 1]);
  // a slot freed by a finished building holds the newest item: this tree tells the item that is being built first
  const freed = [{ kind: 1, item: 1, doneAt: 9000 }, { kind: 1, item: 0, doneAt: 5000 }, null, null];
  assert.deepEqual(order(mine, freed), [1, 0]);
  assert.deepEqual(order(main, freed), [0, 1], 'the main line tells them by slot');
});

test('THE DEFAULTS, after a living map was put on and taken off again: the seams are off, and the board\'s painters draw what they drew before it', async () => {
  const kept = new Map();
  const put = (k, v) => { kept.set(k, Object.getOwnPropertyDescriptor(globalThis, k)); Object.defineProperty(globalThis, k, { value: v, configurable: true, writable: true }); };
  const back = () => { for (const [k, d] of kept) { if (d) Object.defineProperty(globalThis, k, d); else delete globalThis[k]; } kept.clear(); };
  const [village, units, structures, idle, onboard, marcher] = await Promise.all(['map/village.mjs', 'people/units.mjs', 'map/structures.mjs', 'fx/idle.mjs', 'people/onboard.mjs', 'map/marcher.mjs'].map(here));
  const tiles = [villageTile(0, 0), villageTile(1, 0, { hero: true, tier: 3 })];
  const pictures = () => [
    drawn(g => village.paintVillage(g, 100, 80, 40, { tier: 2, faction: 3, annex: [1, 1, 1, 1, 1, 1, 2] })), drawn(g => village.paintFortress(g, 100, 80, 40, { faction: 2 })), drawn(g => units.scaffold(g, 100, 80, 30, 0.4)),
    drawn(g => structures.paintTowerArt(g, 100, 80, 40, {})), drawn(g => idle.paintSmoke(g, frame(tiles))),
    [onboard.villageShare(true), onboard.villageShare(false), onboard.characterShare(), marcher.marcherUnit(1.15), units.scaffoldStages(), village.workshopSpots(2)],
  ];
  const before = pictures(), stamp = village.villageDetailStamp();
  put('performance', { now: () => 1000 }); put('setTimeout', () => 0); put('clearTimeout', () => {}); put('setInterval', () => null); put('clearInterval', () => {}); put('location', { search: '' }); put('document', { hidden: false });
  try {
    const { startLiving } = await here('living/index.mjs');
    const engine = { onPaint: () => () => {}, motionLevel: () => 'full' };
    const map = { source: () => ({}), art: { tiles: [], tokens: [] }, canvas: { dataset: {} }, tick() {}, invalidate() {} };
    const living = startLiving({ map, engine, fs: { holdings: [], overviews: new Map(), provinces: new Map() } });
    assert.equal(typeof living?.stop, 'function', 'put on');
    assert.equal(units.scaffoldStages(), true, 'the seams are set while it is on');
    assert.notDeepEqual(pictures(), before, '…and the painters draw otherwise');
    living.stop();
  } finally { back(); }
  assert.equal(units.scaffoldStages(), false);
  assert.deepEqual(pictures(), before);
  assert.ok(village.villageDetailStamp() >= stamp, 'the stamp of the village\'s detail only ever goes on (kept pictures made with it are not shown without it)');
});
