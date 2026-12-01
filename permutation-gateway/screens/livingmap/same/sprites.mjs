// Living map (workstream 07): the tile painter (map/sprites.mjs SpriteArt.paint) as it stands in the tree, beside the
// SAME module as it is at a main-line commit (./setup.mjs): the same pictures asked of both, every call on the canvas
// and on every spare canvas compared — with what the painter gives back, the tiles' records it leaves, and the keys
// of the pictures it keeps.
//   node --import ./permutation-gateway/screens/codex/no-key-node.mjs permutation-gateway/screens/livingmap/same/sprites.mjs [<commit>]
// The world asked of both: three provinces of mixed land (sites on grass and in a wood's clearing, a camp), one with
// three villages and seven hosts — some of them behind a wood, a mountain or a town —, seen with an open survey,
// by a viewer of nation 0, and by that viewer with a village at work (two farms and a mine built, two items in its
// queue, the second slot the one being built); near (three zooms, the ground alone, the props alone, the whole
// frame; with and without a transform on the canvas) and from afar.
// Stand-ins: the sprites are objects that say their set and name; a spare canvas keeps its calls; the clock stands.
// NOT here: rivers, roads, relics, the people's layer; a real canvas (no pixel is drawn).
// The tree's painter is also asked with `kept: true`, as map/fmap.mjs now hands it for a ground it keeps: the same.
// Three things the tree has and the commit has not, each told apart and held to its one form: a kept ground's key
// ends with one more `|`; a wood's tile is marked with the (empty) name of what made its list; nothing else.
import assert from 'node:assert/strict';
import { BASE, here, there, page, sumOf, stillClock } from './setup.mjs';

stillClock();
const SPARES = new Map();
const spareName = v => { const text = JSON.stringify(v.calls), name = `spare ${v.width}x${v.height} #${sumOf(text)} (${v.calls.length})`; if (!SPARES.has(name)) SPARES.set(name, JSON.parse(text)); return name; };
const plain = v => (typeof v === 'number' ? (Number.isFinite(v) ? +v.toFixed(4) : String(v)) : typeof v === 'string' || typeof v === 'boolean' || v === null ? v : v === undefined ? null
  : Array.isArray(v) ? v.map(plain) : v instanceof Spare ? spareName(v) : v?.gradient ? `gradient#${v.gradient}` : v?.set ? `img ${v.set}/${v.size}/${v.name}` : typeof v === 'function' ? 'fn' : typeof v);
let MATRIX = null;
function context(calls, canvas) {
  const stack = [];
  let look = { globalAlpha: 1, lineWidth: 1, font: '10px sans-serif', fillStyle: '#000', strokeStyle: '#000', lineCap: 'butt', lineJoin: 'miter', textAlign: 'start', textBaseline: 'alphabetic', shadowBlur: 0, shadowColor: 'rgba(0,0,0,0)',
    shadowOffsetX: 0, shadowOffsetY: 0, globalCompositeOperation: 'source-over', filter: 'none', imageSmoothingEnabled: true, imageSmoothingQuality: 'low', lineDashOffset: 0, miterLimit: 10 };
  let grads = 0;
  const gradient = kind => (...a) => { const id = ++grads; calls.push([kind, id, ...a.map(plain)]); return { gradient: id, addColorStop(at, colour) { calls.push(['addColorStop', id, plain(at), colour]); } }; };
  /** What a canvas that is used again forgets: everything before, but the settings made just before, which hold for what follows. */
  const forget = () => { let j = calls.length; while (j > 0 && (calls[j - 1][0].startsWith('=') || calls[j - 1][0] === 'setTransform' || calls[j - 1][0] === 'resetTransform')) j--; calls.splice(0, j); };
  const own = { canvas, createRadialGradient: gradient('createRadialGradient'), createLinearGradient: gradient('createLinearGradient'), createConicGradient: gradient('createConicGradient'), createPattern: () => null,
    measureText: text => ({ width: String(text).length * 7 }), getLineDash: () => [], getTransform: () => MATRIX, getImageData: (x, y, w, h) => ({ width: w, height: h, data: new Uint8ClampedArray(Math.max(0, w * h * 4)) }), createImageData: (w, h) => ({ width: w, height: h, data: new Uint8ClampedArray(Math.max(0, w * h * 4)) }),
    putImageData: (img, x, y) => { calls.push(['putImageData', img.width, img.height, sumOf(Array.from(img.data.subarray(0, 4096)).join(',')), plain(x), plain(y)]); },
    // (a scratch canvas that is cleared whole and used again)
    clearRect(x, y, w, h) { if (canvas instanceof Spare && x === 0 && y === 0 && w >= canvas.width && h >= canvas.height) forget(); calls.push(['clearRect', plain(x), plain(y), plain(w), plain(h)]); },
    save() { stack.push({ ...look }); calls.push(['save']); }, restore() { if (stack.length) look = stack.pop(); calls.push(['restore']); } };
  return new Proxy({}, {
    get: (_, k) => (Object.hasOwn(own, k) ? own[k] : Object.hasOwn(look, k) ? look[k] : typeof k === 'string' ? (...a) => { calls.push([k, ...a.map(plain)]); } : undefined),
    set: (_, k, v) => {
      // (a scratch canvas whose next drawing REPLACES what it holds — the `copy` operation —: forgotten as at a clearing)
      if (k === 'globalCompositeOperation' && v === 'copy' && canvas instanceof Spare) forget();
      calls.push([`=${String(k)}`, plain(v)]); if (Object.hasOwn(look, k)) look[k] = v; return true; },
    has: (_, k) => typeof k === 'string',
  });
}
class Spare { constructor(w, h) { this.width = w; this.height = h; this.calls = []; this.ctx = context(this.calls, this); } getContext() { return this.ctx; } }
globalThis.OffscreenCanvas = Spare;

const S = await here('map/survey.mjs');
const { RADIUS } = await page('map.mjs');
const { PROVINCE_TILES } = await here('fgeo.mjs');
const { baseProduction } = await here('fland.mjs');
const mine = await here('map/sprites.mjs'), base = await there('map/sprites.mjs');
assert.notEqual(mine, base);
assert.notEqual(String(mine.SpriteArt.prototype.paint), String(base.SpriteArt.prototype.paint), 'the module at the commit is another text');
assert.equal(String(base.SpriteArt.prototype.paint).includes('landDetail'), false, 'the painter at the commit has none of the hooks');

// ---- the world asked of both
const NAMES = ['Grassland', 'Forest', 'Mountain', 'Hills', 'Plains', 'Water'];
const mixed = seed => Array.from({ length: PROVINCE_TILES }, (_, i) => ((i * 7 + seed * 3 + ((i * i) >> 2)) % 11 < 4 ? 0 : (i * 5 + seed) % 6));
const terrainOf = (seed, sites) => { const t = mixed(seed); for (const s of sites) t[s] = (s % 2) ? 0 : 1; return t; };   // a site on grass, or in a wood (its clearing)
const HOME = { p: 2, q: 0, tile: 7 };
const REC = { p: 2, q: 0, owners: [0, 0, 4, 7, 7, 7, 7, 7, 7, 7, 7, 7], sites: [1, 1, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0], clash: false };
// (hosts across the province — standing, formed this turn, of the viewer's nation and of another: some stand behind a wood, a mountain or a town)
const HOSTS = [3, 8, 12, 26, 33, 41, 52].map((tile, i) => ({ id: String(100 + i), faction: i % 2 ? 4 : 0, unit: i % 3, tile, state: i === 2 ? 2 : 1, troops: String((200 + 50 * i) * 1000), staminaValue: 120 - 10 * i, fromBell: 40 }));
const PROV = { p: 2, q: 0, relations: 0n, sites: Uint8Array.from([7, 20, 45]), resolveSummary: { bell: 0 }, roadMask: 0n, resolvedNext: 43, passableMask: (1n << 61n) - 1n, exploredMask: 0n,
  siteMirror: [{ state: 1, faction: 0, tier: 1, garrison: 300000, shieldUntilBell: 0 }, { state: 1, faction: 0, tier: 0, garrison: 90000, shieldUntilBell: 0 }, { state: 1, faction: 4, tier: 0, garrison: 50000, shieldUntilBell: 0 }],
  entries: HOSTS, camp: { state: 1, tile: 21, troops: 250 } };
const entries = () => [
  { p: 2, q: 0, terrain: terrainOf(1, [7, 20, 45]), sites: [7, 20, 45], names: NAMES, rec: REC, prov: PROV, fog: 'sight', tiers: [1, 0, 0] },
  { p: 3, q: 0, terrain: terrainOf(2, [11, 30]), sites: [11, 30], names: NAMES, rec: null, prov: null, fog: 'clear' },
  { p: 0, q: 0, terrain: mixed(3), sites: [], names: NAMES, rec: null, prov: null, fog: 'clear' },
];
const now = 100_000;
// (a town that has built two farms and a mine: its picture carries what it has built — map/village.mjs annexes)
const WORK = { p: 2, q: 0, site: 0, tile: 7, tier: 1, walls: 0, production: baseProduction(1).map((b, i) => String(b + (i === 0 ? 24000n : i === 3 ? 6000n : 0n))), queue: [{ doneAt: String(now + 9000), kind: 1, arg: 3 }, { doneAt: String(now + 1800), kind: 1, arg: 0 }, { doneAt: '0', kind: 0, arg: 0 }], stores: [{ value: '1200000', rate: '64000', cap: '6000000', t0: String(now - 1800), frac: '0' }] };
function viewer({ work = false } = {}) {
  const sv = S.buildSurvey({ ringsOpen: 3, anchors: S.anchorsOf({ villages: [{ ...HOME, tier: 3 }] }) });
  Object.assign(sv, { villages: [{ ...HOME, tier: 1, state: 2 }], faction: 0, ownHosts: new Set(), home: HOME, rev: 1 });
  if (work) Object.assign(sv, { board: { work: WORK, hosts: [], marches: [], nowBell: 42 }, chainNow: () => now });
  return sv;
}

const pictures = [];
for (const [svName, survey] of [['open survey', () => S.openSurvey(3)], ['a viewer', () => viewer()], ['a viewer with a village at work', () => viewer({ work: true })]])
  for (const zoom of [0.6, 1, 2.2]) for (const part of ['ground', 'props', null]) for (const matrix of [null, { a: 1, b: 0, c: 0, d: 1, e: 0, f: 0 }])
    pictures.push({ what: `${svName}, zoom ${zoom}, part ${part}, ${matrix ? 'a transform' : 'no transform'}`, survey, opts: { zoom, part, sea: true, ringsOpen: 3, viewerFaction: 0 }, matrix });
for (const far of [true, 'ground']) for (const zoom of [0.12, 0.3]) pictures.push({ what: `far ${far}, zoom ${zoom}`, survey: () => viewer(), opts: { zoom, far, sea: true, ringsOpen: 3, viewerFaction: 0 }, matrix: null });

/** One art, two frames of the same picture (the second finds what the first kept), and what it leaves behind. */
function run(mod, pic, more = {}) {
  const art = new mod.SpriteArt();
  art.image = (set, size, name) => ({ set, size, name, width: 96, height: 96, naturalWidth: 96, naturalHeight: 96, complete: true });
  const sv = pic.survey(), list = entries(), frames = [];
  MATRIX = pic.matrix;
  for (let i = 0; i < 2; i++) {
    const calls = [];
    let back;
    try { back = art.paint(context(calls, { width: 1440, height: 900 }), list, { ...pic.opts, survey: sv, ...more }); } catch (e) { back = `threw: ${e?.message}\n${String(e?.stack).split('\n').slice(1, 4).join('\n')}`; }
    frames.push({ back: plain(back), calls });
  }
  if (art.peopleTimer) clearTimeout(art.peopleTimer);
  if (art.revealTimer) clearTimeout(art.revealTimer);
  const tiles = (art.tiles ?? []).map(t => { const { woodSig, ...rest } = t; return JSON.stringify(rest, (k, v) => (typeof v === 'bigint' ? `${v}n` : typeof v === 'function' ? 'fn' : v instanceof Spare ? plain(v) : typeof v === 'number' ? +v.toFixed(4) : v)); });
  // (a host that stands behind something is drawn on the painter's scratch, what is in front cut out of it, and the
  // scratch copied onto the map as it is: a part of it from its corner, at its own size)
  const cut = frames.map(f => f.calls.filter(c => c[0] === 'drawImage' && c.length === 10 && c[2] === 0 && c[3] === 0 && c[4] === c[8] && c[5] === c[9] && SPARES.get(c[1])?.some(x => x[0] === '=globalCompositeOperation' && x[1] === 'destination-out')).length);
  // (the hosts' tokens are made in every whole frame; they are drawn as figures only from HOST_FIGURE_MIN_R on the screen)
  const figures = !pic.opts.far && pic.opts.part === null && RADIUS * pic.opts.zoom >= mod.HOST_FIGURE_MIN_R;
  return { frames, keys: [...(art.groundCache?.keys?.() ?? [])], far: [...(art.farCache?.keys?.() ?? [])], tiles, tokens: (art.tokens ?? []).length, figures, cut, woodSigs: new Set((art.tiles ?? []).filter(t => t.wood).map(t => t.woodSig)) };
}

function firstDiff(a, b, where = 'canvas') {
  const n = Math.min(a.length, b.length);
  for (let i = 0; i < n; i++) {
    const x = JSON.stringify(a[i]), y = JSON.stringify(b[i]);
    if (x === y) continue;
    const sx = a[i].find(v => typeof v === 'string' && v.startsWith('spare ')), sy = b[i].find(v => typeof v === 'string' && v.startsWith('spare '));
    if (a[i][0] === b[i][0] && sx && sy && sx !== sy && SPARES.has(sx) && SPARES.has(sy)) return firstDiff(SPARES.get(sx), SPARES.get(sy), `${where} > call ${i} ${a[i][0]} of a ${sx.split(' #')[0]}`);
    return `${where} > call ${i}:\n      tree:   ${x.slice(0, 300)}\n      commit: ${y.slice(0, 300)}\n      before it (tree): ${JSON.stringify(a.slice(Math.max(0, i - 3), i)).slice(0, 400)}`;
  }
  return a.length === b.length ? null : `${where}: ${a.length} calls against ${b.length}\n      the shorter: ${JSON.stringify((a.length < b.length ? a : b).slice(0, 26)).slice(0, 1500)}`;
}
let asked = 0, callsCompared = 0, keys = 0, hostsDrawn = 0, hostPictures = 0, hostsCut = 0;
for (const pic of pictures) {
  run(mine, pic); run(base, pic);   // (what the neighbours keep is made before anything is compared)
  const a = run(mine, pic), b = run(base, pic), k = run(mine, pic, pic.opts.part === 'ground' ? { kept: true } : {}), again = run(mine, pic);
  a.frames.forEach((f, i) => assert.equal(firstDiff(f.calls, again.frames[i].calls), null, `${pic.what}, frame ${i + 1}: the tree against itself (a painter that does not draw the same twice cannot be compared)`));
  for (const [name, x] of [['as it stands', a], ['as it stands, handed kept: true', k]]) {
    x.frames.forEach((f, i) => {
      assert.equal(String(b.frames[i].back).startsWith('threw'), false, `${pic.what}: the painter at the commit runs here (${b.frames[i].back})`);
      assert.deepEqual(f.back, b.frames[i].back, `${pic.what}, frame ${i + 1}, ${name}: what it gives back`);
      assert.equal(firstDiff(f.calls, b.frames[i].calls), null, `${pic.what}, frame ${i + 1}, ${name}: every call on the canvas and on the canvases it keeps`);
      callsCompared += f.calls.length;
    });
    assert.deepEqual(x.tiles, b.tiles, `${pic.what}, ${name}: the tiles' records (but the one field the tree adds)`);
    assert.deepEqual(x.far, b.far, `${pic.what}, ${name}: the far pictures' keys`);
    // the kept ground's keys: the tree's are the commit's with one `|` more
    assert.deepEqual(x.keys, b.keys.map(key => `${key}|`), `${pic.what}, ${name}: the kept ground's keys`);
    keys += x.keys.length;
    assert.deepEqual([...x.woodSigs], x.woodSigs.size ? [''] : [], `${pic.what}: a wood's tile is marked with the empty name`);
    assert.deepEqual([x.tokens, x.figures, x.cut], [b.tokens, b.figures, b.cut], `${pic.what}, ${name}: the hosts' tokens, whether they are figures, and those drawn cut behind something`);
  }
  if (a.figures) { hostsDrawn += a.tokens; hostPictures++; }
  hostsCut += a.cut[0];
  asked++;
}
assert.ok(hostsDrawn > 0 && hostsCut > 0, `hosts are drawn as figures (${hostsDrawn}), some of them cut behind what stands before them (${hostsCut}): the pictures reach that part of the painter`);
assert.ok(keys > 0, 'grounds are kept');
// how much of the painter the pictures reach: the kinds of picture one close frame draws
const reach = run(mine, pictures.find(p => p.what.startsWith('a viewer with a village at work, zoom 2.2, part null, a transform')));
const kinds = new Set(reach.frames[0].calls.filter(c => c[0] === 'drawImage').map(c => String(c[1]).split(' ')[0] + (String(c[1]).startsWith('img') ? ` ${String(c[1]).split(' ')[1].split('/')[0]}` : '')));
console.log(`the tile painter against ${BASE.slice(0, 9)}: ${asked} pictures asked of both (two frames each, the tree's once more with kept: true): ${callsCompared} calls compared, the same; ${keys} kept-ground keys, each the commit's with one more "|"; in the ${hostPictures} pictures where hosts are figures, ${hostsDrawn} hosts drawn a frame, ${hostsCut} of them cut behind what stands before them`);
console.log(`  one close frame draws ${reach.frames[0].calls.length} calls; kinds of picture: ${[...kinds].sort().join(', ')}`);
