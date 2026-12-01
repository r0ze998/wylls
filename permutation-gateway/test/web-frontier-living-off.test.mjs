// The page WITHOUT the living map (workstream 07): what a page that is not opened with `?living=1` asks for and draws.
//
// The living map hangs on the page by one line of app.mjs and by seams in the board's own painters — a setter, an
// option, a hook, each of which does nothing until the living map sets it. Four things are held here:
//   NOT ASKED FOR  nothing of permutation-server/web names a file of frontier/living/ but app.mjs, in one line, and
//                  that line takes the folder only when the page's address says `living=1`: read from the page's
//                  own text — every module, page and style sheet under permutation-server/web.
//   THE DEFAULTS   each seam is off as its module loads, and off again when a living map that was put on is taken
//                  off: asked of the seams that can be asked (a getter), of the others by what they draw — the
//                  viewer's character among it, standing and at the head of a column, drawn with its sheets stood
//                  in for as the main line's own test of the characters does — and, for the taking off, also by
//                  reading `stop()` itself: every setter the living map calls is called there with its neutral word.
//   THE SAME DRAWN with the seams off, the board's own painters that the branch touched make — call for call on a
//                  canvas that keeps them — what the SAME module of the main line makes: the module as it is at the
//                  main-line commit this branch last merged (`git merge-base HEAD origin/main`), served in memory
//                  beside the module as it stands (screens/livingmap/rev-load.mjs), each with the tree's own
//                  neighbours. That the main line's text IS what was served is shown module by module (the two texts
//                  differ; the loaded one has none of the exports the branch added, or its painter's text is the
//                  main line's). The pictures a painter keeps (a village, a fortress, a tree as a bitmap) are made on
//                  a stand-in canvas and compared too.
//   THE SAME TEXT  the modules whose default paths this file does not RUN (the map itself, its tile painter, the keeps'
//                  book, the painters of a standing character and its figure) were READ instead: hunk by hunk, each
//                  found inert with the living map off. (Not because they cannot be run in node: the tools of
//                  screens/livingmap/same/ run the tile painter, the keeps' book, the map's marks of the board's
//                  records and the map's kept canvases beside the main line's, call for call — first written by the
//                  independent check of unit 2, 2026-12-01. Read and not run anywhere: the map's whole `draw()`.)
//                  A reading is of a text: the branch's changes to those
//                  modules — the lines it added and took away since that main-line commit — are held to be line for
//                  line the ones that were read. This says nothing of what they do; it says when they must be read
//                  again (after any change to them: the next merge of the main line's own, too).
//                  These two comparisons are tools of the merge, and have their day: where the repository cannot say
//                  a main-line commit this tree differs from — no such ref; or this very commit is on the main line,
//                  the branch having been merged — they are skipped, and say so; they are then to be retired, or
//                  given the commit before the merge.
//
// NOT held here — and why:
//   - what map/sprites.mjs and map/fmap.mjs DRAW (the tile painter and the map itself): not in this file — run beside
//     the main line's by the tools of screens/livingmap/same/ (all but the map's whole `draw()`); their seams are
//     hooks that are absent until the living map sets them (`this.landDetail?.(…)`, `map.afar`, `map.stillMax`).
//     Here they are read, not run (THE SAME TEXT, above): the independent check of 2026-11-29 found
//     every hunk of the two inert with the living map off, six of them not literally the main line's (a kept
//     picture's key gains a `|`; a wood's tiles carry one more field; the 「留守」 line's place carries `fig: null`; a
//     tag is asked with `start: false` said; a village's kept picture is asked for with `look: 0` said; the tile
//     painter is handed `kept: true`) — and showed rewrites of their default paths that NO test of the
//     repository catches (screens/livingmap/fog-mutants.mjs --wider runs them: where the 「留守」 line begins; a
//     wood's kept list). The main line's own tests of the two pass on this tree as on the main line
//     (INTEGRATION.ja.md 5); a page's picture beside the main line's is a browser's work (stage 0, step 5: not done).
//   - the PIXELS of a character and the soldiers of a column: a character's sheets are stood in for (an object that
//     says it has come, with a sheet's size), so what is compared of a standing character and of a column's leader is
//     every call up to and with the one `drawImage` of its figure — the shadow, the ring, where, how large, which
//     frame —, not the picture; the soldiers' miniatures are not stood in for, and their painter draws nothing here.
//     Of people/leader-motion.mjs, through which a figure is drawn, the text is pinned besides (THE SAME TEXT).
//   - a kind of tree nobody knows: the main line's `reliefSprite` throws for it, this tree's gives nothing (no caller
//     of either asks for one).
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
import { smoothPath } from '../../permutation-server/web/frontier/fx/draw.mjs';
import { paintSmoke } from '../../permutation-server/web/frontier/fx/idle.mjs';
import { LEADER_MOTIONS } from '../../permutation-server/web/frontier/leader-motion-data.mjs';
import { MARCHER, marcherUnit } from '../../permutation-server/web/frontier/map/marcher.mjs';
import { villageDetailStamp } from '../../permutation-server/web/frontier/map/village.mjs';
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

test('THE DEFAULTS: each seam of the board\'s painters is off as its module loads — the scaffold\'s stages, the village\'s detail, the characters\' and the marchers\' size, the smoke\'s rule', () => {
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

const git = (...args) => execFileSync('git', args, { cwd: ROOT, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], maxBuffer: 1 << 26 });
/** The main-line commit this branch last merged — or null where the repository cannot say one this tree differs from (no git, no such ref; or this very commit is on the main line). */
const MAIN = (() => { try { const base = git('merge-base', 'HEAD', 'origin/main').trim(), head = git('rev-parse', 'HEAD').trim(); return /^[0-9a-f]{40}$/.test(base) && base !== head ? base : null; } catch { return null; } })();
const SKIP = MAIN ? false : 'the repository does not say a main-line commit this tree differs from (git merge-base HEAD origin/main is not there, or is this very commit): this comparison is then to be retired, or given the commit before the merge';
const here = rel => import(pathToFileURL(path.join(FRONTIER, rel)).href), there = rel => import(`${pathToFileURL(path.join(FRONTIER, rel)).href}?rev=${MAIN}`);
/**
 * Ask the same of a module as it stands and as it is on the main line. `proof`: how it is shown that the main line's
 * text is what was loaded beside this tree's — `added`: the exports the branch added to the module (the main line's
 * has none of them), or `differs`: a painter whose own text the branch changed (the loaded one's is not this tree's).
 * `asks(m)` → `[[what, value | (g) => …], …]` — a function is run on a canvas that keeps its calls. Returns how many
 * were asked.
 */
async function sameAsMain(rel, proof, asks) {
  const file = `permutation-server/web/frontier/${rel}`, mineText = readFileSync(path.join(ROOT, file), 'utf8'), mainText = git('show', `${MAIN}:${file}`);
  assert.notEqual(mineText, mainText, `${rel}: the branch changed this module (else there is nothing to compare)`);
  const [mine, main] = await Promise.all([here(rel), there(rel)]);
  assert.notEqual(mine, main, `${rel}: two modules`);
  assert.deepEqual(Object.keys(mine).filter(k => !(k in main)).sort(), [...(proof.added ?? [])].sort(), `${rel}: the exports this tree has and the loaded main-line module has not`);
  assert.deepEqual(Object.keys(main).filter(k => !(k in mine)), [], `${rel}: the branch took no export away`);
  if (proof.differs) assert.notEqual(String(mine[proof.differs]), String(main[proof.differs]), `${rel}: ${proof.differs} is the main line's own text`);
  assert.ok((proof.added?.length ?? 0) > 0 || proof.differs, `${rel}: something shows which text was loaded`);
  const a = asks(mine), b = asks(main);
  assert.equal(a.length, b.length);
  a.forEach(([what, x], i) => {
    const [, y] = b[i];
    if (typeof x === 'function') {
      const dx = drawn(x), dy = drawn(y);
      assert.equal(String(dy.back).startsWith('threw'), false, `${rel}: ${what}: the main line's own painter runs here (${dy.back})`);
      assert.deepEqual(dx.back, dy.back, `${rel}: ${what}: what it gives back`);
      assert.deepEqual(dx.calls, dy.calls, `${rel}: ${what}: every call on the canvas`);
      assert.ok(dx.calls.length > 0 || dx.back?.spare || what.includes('(nothing)'), `${rel}: ${what}: it draws`);
      if (dx.back?.spare) assert.ok(dx.back.calls.length > 0, `${rel}: ${what}: the kept picture is drawn`);
    } else assert.deepEqual(JSON.parse(JSON.stringify(x ?? null)), JSON.parse(JSON.stringify(y ?? null)), `${rel}: ${what}`);
  });
  return a.length;
}
const each = (...lists) => lists.reduce((acc, list) => acc.flatMap(a => list.map(v => [...a, v])), [[]]);
/** A kept picture as a plain value: where it is laid, how large, and the canvas it was made on. */
const kept = s => (s ? { ox: s.ox, oy: s.oy, w: s.w, h: s.h, ...s.cv.toJSON() } : null);

test('THE SAME DRAWN: with the living map off, the board\'s own painters draw what the main line\'s draw — call for call, module by module, against the main-line commit this branch last merged', { skip: SKIP }, () => standIns(async () => {
  let asked = 0;
  // ---- the villages and the fortress (map/village.mjs: +135 lines for the living map's detail, its forge, its looks), and the pictures kept of them
  asked += await sameAsMain('map/village.mjs', { added: ['setVillageDetail', 'setWorkshopPlace', 'villageDetailStamp', 'workshopSpots'] }, m => [
    ...each([0, 1, 2, 3], [0, 2, 5], [false, true], [0, 1]).map(([tier, faction, walls, variant]) => [`paintVillage tier ${tier} nation ${faction} walls ${walls} variant ${variant}`, g => m.paintVillage(g, 100, 80, 40, { tier, faction, walls, variant })]),
    ...each([0, 1, 2, 3], [[2, 1, 0, 1, 0, 3], [1, 1, 1, 1, 1, 1, 2], [0, 0, 0, 0, 0, 0, 0]]).map(([tier, annex]) => [`paintVillage tier ${tier} with buildings ${annex}`, g => m.paintVillage(g, 100, 80, 40, { tier, faction: 1, annex })]),
    ...each([null, 0, 4], [false, true]).map(([faction, mine]) => [`paintFortress nation ${faction} mine ${mine}`, g => m.paintFortress(g, 100, 80, 40, { faction, mine })]),
    // (a `look` — the word the branch added for a village's or a fortress's finer picture — says nothing while no detail is set: whatever look is asked for, the picture of old)
    ...each([0, 3], [1, 2, 5]).map(([tier, look]) => [`paintVillage tier ${tier} asked for look ${look}`, g => m.paintVillage(g, 100, 80, 40, { tier, faction: 2, annex: [1, 0, 0, 0, 0, 0, 1], look })]),
    ...[1, 2, 5].map(look => [`paintFortress asked for look ${look}`, g => m.paintFortress(g, 100, 80, 40, { faction: 4, mine: true, look })]),
    ...[1, 2].map(look => [`villageSprite 61 px asked for look ${look}`, () => kept(m.villageSprite(61, { tier: 1, faction: 2, look }))]),
    ...[1, 2].map(look => [`fortressSprite 61 px asked for look ${look}`, () => kept(m.fortressSprite(61, { faction: 4, mine: true, look }))]),
    // (the kept pictures, at sizes across the steps a picture is made in: the step taken shows in its size)
    ...each([9, 14, 22, 40, 61, 100, 150, 220, 300], [0, 3]).map(([px, tier]) => [`villageSprite ${px} px tier ${tier}`, () => kept(m.villageSprite(px, { tier, faction: 2, annex: [1, 0, 0, 0, 0, 0, 1] }))]),
    ...each([9, 22, 61, 150, 300], [null, 4]).map(([px, faction]) => [`fortressSprite ${px} px nation ${faction}`, () => kept(m.fortressSprite(px, { faction, mine: faction === 4 }))]),
    ['ANNEX_AT', m.ANNEX_AT], ['VILLAGE', m.VILLAGE], ['FORTRESS', m.FORTRESS],
  ]);
  // ---- the mountains and the trees (map/relief.mjs), drawn straight and as kept pictures — each kind in each of its variants, and one past the last
  asked += await sameAsMain('map/relief.mjs', { added: ['setReliefDetail', 'setReliefKinds'] }, m => [
    ...[0, 1, 2].map(variant => [`paintMountain ${variant}`, g => m.paintMountain(g, 100, 80, 40, { variant })]),
    ...each(['fir', 'leaf'], [0, 1, 2]).map(([kind, variant]) => [`paintTree ${kind} ${variant}`, g => m.paintTree(g, 100, 80, 40, { kind, variant })]),
    ['paintMountainShadow', g => m.paintMountainShadow(g, 100, 80, 40)],
    ...each(['mountain', 'fir', 'leaf'], [12, 40, 130], [0, 1, 2, 3, 5]).map(([kind, px, variant]) => [`reliefSprite ${kind} ${px} px variant ${variant}`, () => kept(m.reliefSprite(kind, px, variant))]),
  ]);
  // ---- the land's use (map/landuse.mjs: the fields' plan was taken out of their painter)
  asked += await sameAsMain('map/landuse.mjs', { added: ['fieldPlan'] }, m => [1, 7, 23, 104].flatMap(seed => [
    [`paintFields ${seed}`, g => m.paintFields(g, 100, 80, seed)], [`paintTimber ${seed}`, g => m.paintTimber(g, 100, 80, seed)], [`paintQuarry ${seed}`, g => m.paintQuarry(g, 100, 80, seed)], [`paintMine ${seed}`, g => m.paintMine(g, 100, 80, seed)],
  ]));
  // ---- the S1 structures (map/structures.mjs: a hook for a finer drawing in three of them)
  asked += await sameAsMain('map/structures.mjs', { differs: 'paintTowerArt' }, m => each(['paintVaultArt', 'paintTowerArt', 'paintPalisadeArt', 'paintFortArt', 'paintCartArt'], [0, 3], [false, true]).map(([name, faction, own]) => [`${name} nation ${faction} own ${own}`, g => m[name](g, 100, 80, 40, { faction, own })]));
  // ---- a keep's fortress (map/keeps.mjs: a look by its Province)
  asked += await sameAsMain('map/keeps.mjs', { differs: 'paintKeepFortress' }, m => [
    ...each([null, 1, 5], [false, true], [0.5, 1.15]).map(([faction, mine, zoom]) => [`paintKeepFortress nation ${faction} mine ${mine} zoom ${zoom}`, g => m.paintKeepFortress(g, 100, 80, 40, { faction, mine, zoom, dpr: 2 })]),
    // (a keep's look, which the keeps' book asks of the living map where it is on: with no detail set, every look is the fortress of old)
    ...[1, 2, 5].map(look => [`paintKeepFortress asked for look ${look}`, g => m.paintKeepFortress(g, 100, 80, 40, { faction: 1, mine: false, zoom: 1.15, dpr: 2, look })]),
  ]);
  // ---- the tags (map/hostmarks.mjs paintBellTag: where a tag begins, an option)
  asked += await sameAsMain('map/hostmarks.mjs', { differs: 'paintBellTag' }, m => each(['above', 'below'], [1, 0.6], [12, 13], [null, { x: 90, y: 70 }]).map(([place, zoom, size, anchor]) => [`paintBellTag ${place} zoom ${zoom} size ${size} anchor ${!!anchor}`, g => m.paintBellTag(g, 100, 80, 'ターン 44 に到着', { zoom, place, size, anchor })]));
  // ---- the marching column (map/marcher.mjs: one size with the standing character, an edge about it)
  asked += await sameAsMain('map/marcher.mjs', { added: ['setMarcherEdge', 'setMarcherShare'] }, m => {
    const road = smoothPath([{ x: 0, y: 0 }, { x: 120, y: 30 }, { x: 240, y: 10 }]);
    // (the column's leader is a character: its sheets are asked for, said to have come — `loadSheets` —, and it is drawn: its shadow, then the figure)
    const lead = (g, o = {}) => m.paintMarcher(g, { x: 100, y: 80, face: 1, kind: 'lead', i: 0, ...o.spot }, { zoom: 1.15, faction: 2, now: 4321, ...o.at });
    for (const faction of [0, 2]) lead(recorder(), { at: { faction } });
    loadSheets();
    return [
      ...[0.3, 1, 1.15, 2.2].flatMap(zoom => [[`marcherUnit ${zoom}`, m.marcherUnit(zoom)], [`marcherTop ${zoom}`, [m.marcherTop(zoom, true), m.marcherTop(zoom, false)]], [`marcherSpots ${zoom}`, [m.marcherSpots(road, 0.6, { zoom, lead: true }), m.marcherSpots(road, 0.6, { zoom, lead: false })]]]),
      // (the soldiers' miniatures are pictures, and none loads here: the painter says so — false — and draws (nothing); what is asked of both is that they say the same)
      ...each([0, 2, 6], [true, false]).map(([unit, walking]) => [`paintMarcher a soldier of kind ${unit} walking ${walking} (nothing)`, g => m.paintMarcher(g, { x: 100, y: 80, face: 1, kind: 'mini', i: 1 }, { zoom: 1.15, faction: 2, unit, now: 4321, walking })]),
      ...each([0, 2], [true, false], [1, -1], [0.6, 1.15]).map(([faction, walking, face, zoom]) => [`paintMarcher the column's leader of nation ${faction} walking ${walking} facing ${face} zoom ${zoom}`, g => lead(g, { spot: { face }, at: { faction, walking, zoom } })]),
    ];
  });
  // ---- the scaffold (people/units.mjs: by stages when the living map says so; the frame of old without)
  asked += await sameAsMain('people/units.mjs', { added: ['scaffoldStage', 'scaffoldStages', 'setScaffoldStages'] }, m => [
    ...[0, 0.4, 1.7, 9.2].map(t => [`scaffold at ${t}`, g => m.scaffold(g, 100, 80, 30, t)]),
    // (…and handed how far its building is — a word the main line's scaffold does not take —: the frame of old all the same, the stages being off)
    ...[0, 0.1, 0.5, 0.95, 1].map(share => [`scaffold handed the share ${share}`, g => m.scaffold(g, 100, 80, 30, 0.4, share)]),
  ]);
  // ---- where a character stands (people/onboard.mjs: a share of its size, a place beside the forge) — by the places it may take, and on the board itself: a character of the viewer's own by its village, another's by its own
  asked += await sameAsMain('people/onboard.mjs', { added: ['characterShare', 'setCharacterBeside', 'setCharacterEdge', 'setCharacterGround', 'setCharacterShare'] }, m => {
    m.setBoardCharacters([{ p: 1, q: 0, tile: 30, faction: 0, own: true, tier: 2 }, { p: 1, q: 0, tile: 3, faction: 2, own: false, tier: 1 }]);
    const tokens = m.characterTokens({ p: 1, q: 0, tokens: [{ x: 0, y: 0, hosts: ['7'] }], villages: new Set([3]), heroTiles: new Set([30]), now: 1000, level: 'reduced' });
    // (the two characters are drawn: their sheets asked for, said to have come, and — a figure comes in over a moment
    // from the first picture its sheet is here for — painted once more at that same moment, so that both modules count from it)
    const stand = (g, tok, o = {}) => m.paintCharacter(g, tok, { s: 30, t: 0.6, now: 10, level: 'full', ...o });
    for (const tok of tokens) stand(recorder(), tok);
    loadSheets();
    for (const tok of tokens) stand(recorder(), tok);
    const later = 10 + m.FADE_IN + 0.1;
    return [
      ['villageShare', [m.villageShare(true), m.villageShare(false)]],
      ...each([true, false], [0, 1, 2, 3]).map(([own, tier]) => [`characterSpots own ${own} tier ${tier}`, m.characterSpots(own, tier)]),
      ...each([true, false], [0, 2], [[], [{ x: 100, y: 80 }]]).map(([own, tier, taken]) => [`characterSpot own ${own} tier ${tier} with ${taken.length} taken`, m.characterSpot({ x: 100, y: 80 }, own, taken, tier)]),
      // (…and with no open ground about the village: its last place, on the village's own tile — told as `home`.
      // The independent check of unit 2 found that nothing asked for it: a rewrite of that word passed everything)
      ...[true, false].map(own => [`characterSpot own ${own} with no open ground about the village`, m.characterSpot({ x: 100, y: 80 }, own, [], 1, { open: () => false })]),
      ['characterTokens: how many stand on the board', tokens.length], ['characterTokens: the two characters, each where it stands', tokens],
      // (a standing character: the soft shadow and the ring on the ground, then the figure — as it comes in, when it is there, with motion reduced, upright on a tilted board)
      ...each([0, 1], [['coming in', { now: 10 + m.FADE_IN / 2 }], ['there', { now: later }], ['with motion reduced', { now: later, level: 'reduced' }], ['on a tilted board', { now: later, up: () => ({ sh: 0.1, vs: 1.2 }) }]])
        .map(([i, [what, o]]) => [`paintCharacter ${i === 0 ? 'the viewer\'s own' : 'another\'s'} ${what}`, g => stand(g, tokens[i], o)]),
    ];
  });
  // ---- the people's painter with a building going up (people/crowds.mjs: the scaffold's stages) — where the map says the scaffold stands, and how small and faint an item that waits
  asked += await sameAsMain('people/crowds.mjs', { added: ['BUILDING_FROM'] }, m => [
    ...each([false, true], [0.1, 0.6]).map(([queued, share]) => [`paintPeople a building ${queued ? 'that waits' : 'being built'} at ${share}`, g => m.paintPeople(g, { tiles: [villageTile(0, 0)], zoom: 1.2, t: 12.5, constructions: [{ p: 1, q: 0, site: 2, share, queued, label: '農場' }] })]),
    ...each([false, true], [[1, 1], [0.74, 0.78]], [true, false]).map(([queued, [scale, alpha], ring]) => [`paintPeople a building ${queued ? 'that waits' : 'being built'}, its scaffold placed by the map at ${scale} and ${alpha}, ring ${ring}`,
      g => m.paintPeople(g, { tiles: [villageTile(0, 0)], zoom: 1.2, t: 12.5, ring, scaffoldAt: () => ({ x: 70, y: 95, scale, alpha }), constructions: [{ p: 1, q: 0, site: 2, share: 0.3, queued, label: '農場' }] })]),
  ]);
  // ---- the smoke (fx/idle.mjs: a rule, when one is given)
  asked += await sameAsMain('fx/idle.mjs', { added: ['setSmokeRule'] }, m => [['paintSmoke', g => m.paintSmoke(g, frame([villageTile(0, 0), villageTile(1, 0, { hero: true, tier: 3 }), villageTile(2, 0, { state: 0 })]))]]);
  assert.equal(asked, 317, 'how many things were asked of both (a number that changes with the lists above: written here so that a list that silently empties is seen)');
}));

/** A sum over a text (FNV-1a, 32 bits): to tell whether a text is the one that was read — nothing is kept safe by it. */
const sumOf = text => { let h = 0x811c9dc5; for (let i = 0; i < text.length; i++) { h ^= text.charCodeAt(i); h = Math.imul(h, 0x01000193); } return (h >>> 0).toString(16).padStart(8, '0'); };
/** The lines the branch added to a module of the page and took from it since the main-line commit it last merged: the changes themselves, without where they stand. */
const changed = rel => git('diff', '--no-color', '--no-ext-diff', '--no-textconv', '--diff-algorithm=myers', '-U0', MAIN, '--', `permutation-server/web/frontier/${rel}`).split('\n').filter(l => /^[+-]/.test(l) && !/^(\+\+\+|---) /.test(l));
/**
 * The modules whose default paths this file does not run — the map itself, its tile painter, the keeps' book, the
 * painter of a standing character and of its figure —, each with the branch's changes to it AS THEY WERE READ:
 * hunk by hunk by the independent check of 2026-11-29 (each found inert with the living map never put on — the
 * first four at its first reading, people/leader-motion.mjs at its re-check: one option, an edge about the figure,
 * skipped where no caller hands one).
 * `[lines added, lines taken away, the sum over them]`.
 */
// (2026-12-02: the sums below are of the text after a pass over COMMENTS alone — the names of the living map's
// files taken out of the comments of these modules, which the main line does not have before the living map's own
// units, and the doc block of `characterSpot` put back over its function, two lines of comment fewer. No line of
// code is among the changed lines: every one begins a comment (the implementer's own look at the diff, line by
// line and by a filter; the tools of screens/livingmap/same/ and THE SAME DRAWN pass as before). Before it: fmap
// 3a3840ca, sprites 7b69bfd7, keeps 81106740, onboard [60, 9] 9bd3b039, leader-motion 23b9890d.)
const READ = Object.freeze({ 'map/fmap.mjs': [25, 8, 'f2c51fa2'], 'map/sprites.mjs': [62, 8, 'b011e8b5'], 'map/keeps.mjs': [14, 7, 'e03a3612'], 'people/onboard.mjs': [58, 9, '2fbc67e2'], 'people/leader-motion.mjs': [8, 1, 'e68013d8'] });

test('THE SAME TEXT that was read: in the modules whose default paths are not run here, the branch\'s changes are line for line the ones that were read and found inert with the living map off', { skip: SKIP }, () => {
  for (const [rel, [added, removed, sum]] of Object.entries(READ)) {
    const lines = changed(rel), got = [lines.filter(l => l[0] === '+').length, lines.filter(l => l[0] === '-').length, sumOf(lines.join('\n'))];
    assert.deepEqual(got, [added, removed, sum], `${rel}: the branch's changes to it are not the ones that were read (a reading is of a text, and this is another): have its hunks read again — is each inert while the living map is off? — and write here what was read`);
  }
});

test('THE SAME DRAWN, the one difference by design: a village\'s work is told in the order of its items\' times, not of the record\'s slots (map/board.mjs villageWork — a mending that does not wait for the living map)', { skip: SKIP }, async () => {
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

test('THE DEFAULTS, after a living map was put on and taken off again: the seams are off, and the board\'s painters draw — and keep, and place — what they did before it; and `stop()` itself gives every seam back', () => standIns(async () => {
  const globals = new Map();
  const put = (k, v) => { globals.set(k, Object.getOwnPropertyDescriptor(globalThis, k)); Object.defineProperty(globalThis, k, { value: v, configurable: true, writable: true }); };
  const back = () => { for (const [k, d] of globals) { if (d) Object.defineProperty(globalThis, k, d); else delete globalThis[k]; } globals.clear(); };
  const [village, units, structures, idle, onboard, marcher, relief, crowds] = await Promise.all(['map/village.mjs', 'people/units.mjs', 'map/structures.mjs', 'fx/idle.mjs', 'people/onboard.mjs', 'map/marcher.mjs', 'map/relief.mjs', 'people/crowds.mjs'].map(here));
  const tiles = [villageTile(0, 0), villageTile(1, 0, { hero: true, tier: 3 })];
  onboard.setBoardCharacters([{ p: 1, q: 0, tile: 30, faction: 0, own: true, tier: 2 }]);
  // (the viewer's character, standing and at the head of a column, is DRAWN here: its sheets are asked for, said to
  // have come, and it is painted once more at that moment — a figure comes in from the first picture its sheet is here for)
  const standing = (g, now) => onboard.paintCharacter(g, onboard.characterTokens({ p: 1, q: 0, tokens: [], villages: new Set(), heroTiles: new Set([30]), now: 1000, level: 'reduced' })[0], { s: 30, t: 0.6, now, level: 'full' });
  const leading = g => marcher.paintMarcher(g, { x: 100, y: 80, face: 1, kind: 'lead', i: 0 }, { zoom: 1.15, faction: 0, now: 4321 });
  standing(recorder(), 10); leading(recorder());
  loadSheets();
  standing(recorder(), 10); leading(recorder());
  /** What the board's painters draw, keep and place at this moment — the seams the living map sets are all in it. */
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
  });
  /**
   * The pictures a seam of the living map changes while it is on — and, of each, the setter that alone does it
   * (found by giving one setter its neutral word at a time: INTEGRATION.ja.md 12). Were one of them the same while it
   * is on, its being given back would not be seen here.
   */
  const CHANGED = ['village', 'keptVillage', 'keptFortress', 'building', 'smoke', 'keptTree', 'keptStand', 'character', 'shares', 'marching', 'stages', 'forge', 'standing', 'leading'];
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
  // called in `stop()` with its neutral word. (A second lock: every seam but the two of the land's own detail —
  // which are the living map's own, and gone with it — is seen at work above. A rewrite made in memory does not
  // reach this reading: it reads the file.)
  const src = readFileSync(path.join(FRONTIER, 'living/index.mjs'), 'utf8'), stop = src.slice(src.indexOf('    stop() {'), src.indexOf('  map.living = api;'));
  assert.ok(stop.length > 500 && stop.includes('delete map.living;'), 'the text of stop() is read');
  const setters = [...new Set([...src.matchAll(/^import \{([^}]*)\} from '[^']+';$/gm)].flatMap(m => m[1].split(',').map(s => s.trim())).filter(n => /^set[A-Z]/.test(n)))].sort();
  assert.deepEqual(setters, ['setCentreFree', 'setCharacterBeside', 'setCharacterEdge', 'setCharacterGround', 'setCharacterShare', 'setMarcherEdge', 'setMarcherShare', 'setPatchHaze', 'setReliefDetail', 'setReliefKinds', 'setScaffoldStages', 'setSmokeRule', 'setVillageDetail', 'setWorkshopPlace']);
  const NEUTRAL = { setCharacterShare: '1', setMarcherShare: '1', setPatchHaze: 'false', setScaffoldStages: 'false' };
  for (const name of setters) assert.ok(stop.includes(`${name}(${NEUTRAL[name] ?? 'null'})`), `stop() gives back: ${name}(${NEUTRAL[name] ?? 'null'})`);
  // ---- the light takes away the link of its style sheet where IT made one — not a link it found in the document
  const { mountLight } = await here('living/light.mjs');
  const head2 = holder(), clip2 = holder(), found = element('link');
  found.id = 'living-css'; head2.append(found);
  const lit = mountLight({ head: head2, createElement: element, getElementById: id => head2.kids.find(k => k.id === id) ?? null }, clip2);
  assert.equal(clip2.kids.length, 2); assert.equal(head2.kids.length, 1, 'no second link is made');
  lit.remove();
  assert.equal(clip2.kids.length, 0); assert.equal(head2.kids.length, 1, 'the link it found is left where it was');
}));
