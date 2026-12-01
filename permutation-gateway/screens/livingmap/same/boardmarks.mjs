// Living map (workstream 07): the map's own marks of the board's records (map/fmap.mjs FrontierMap boardTop and
// boardOver: among them the words under the viewer's character whose host is away) as they stand in the tree, beside
// the SAME module at a main-line commit (./setup.mjs): asked the same, every call on the canvas and everything asked
// of the label pass compared, and where the words are placed.
//   node --import ./permutation-gateway/screens/codex/no-key-node.mjs permutation-gateway/screens/livingmap/same/boardmarks.mjs [<commit>]
// The tokens a main-line page has: the viewer's own character by its village (no place was ever asked for), another's,
// a host; the character walking out; none. In Japanese and English, at three zooms, with and without a label pass,
// with nothing, the village or another tile selected, the host away or at home, before and after its arrival.
// The two painters are called on a stand-in for the map (they read `this.art.tokens`, `this.piece`): the map's
// `paintScene`, which calls them, is not run here.
import assert from 'node:assert/strict';
import { BASE, here, there, page, stillClock } from './setup.mjs';

stillClock();
const plain = v => (typeof v === 'number' ? (Number.isFinite(v) ? +v.toFixed(4) : String(v)) : typeof v === 'string' || typeof v === 'boolean' || v === null ? v : v === undefined ? null
  : Array.isArray(v) ? v.map(plain) : v?.gradient ? `gradient#${v.gradient}` : typeof v === 'function' ? 'fn' : typeof v === 'object' ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, plain(x)])) : typeof v);
function context(calls) {
  const stack = [];
  let look = { globalAlpha: 1, lineWidth: 1, font: '10px sans-serif', fillStyle: '#000', strokeStyle: '#000', lineCap: 'butt', lineJoin: 'miter', textAlign: 'start', textBaseline: 'alphabetic', shadowBlur: 0, shadowColor: 'rgba(0,0,0,0)',
    shadowOffsetX: 0, shadowOffsetY: 0, globalCompositeOperation: 'source-over', filter: 'none', imageSmoothingEnabled: true, lineDashOffset: 0, miterLimit: 10 };
  let grads = 0;
  const gradient = kind => (...a) => { const id = ++grads; calls.push([kind, id, ...a.map(plain)]); return { gradient: id, addColorStop(at, colour) { calls.push(['addColorStop', id, plain(at), colour]); } }; };
  const own = { createRadialGradient: gradient('createRadialGradient'), createLinearGradient: gradient('createLinearGradient'), createPattern: () => null,
    measureText: text => ({ width: String(text).length * 7 }), getLineDash: () => [], getTransform: () => ({ a: 1, b: 0, c: 0, d: 1, e: 0, f: 0 }),
    save() { stack.push({ ...look }); calls.push(['save']); }, restore() { if (stack.length) look = stack.pop(); calls.push(['restore']); } };
  return new Proxy({}, {
    get: (_, k) => (Object.hasOwn(own, k) ? own[k] : Object.hasOwn(look, k) ? look[k] : typeof k === 'string' ? (...a) => { calls.push([k, ...a.map(plain)]); } : undefined),
    set: (_, k, v) => { calls.push([`=${String(k)}`, plain(v)]); if (Object.hasOwn(look, k)) look[k] = v; return true; },
  });
}
const { setLang } = await page('lang.mjs');
const { tileHex } = await here('fgeo.mjs');
const { project } = await page('map.mjs');
const mine = await here('map/fmap.mjs'), base = await there('map/fmap.mjs');
assert.notEqual(String(mine.FrontierMap.prototype.boardOver), String(base.FrontierMap.prototype.boardOver), 'the module at the commit is another text');
assert.equal('AWAY_UNDER' in base, false, 'the map at the commit knows no place under a figure');

const VILLAGE = { p: 2, q: 0, tile: 7 }, hex = tileHex(2, 0, 7), at = project(hex.q, hex.r);
const character = (more = {}) => ({ x: at.x + 90, y: at.y + 6, kind: 'character', character: { key: 'aster', own: true, share: 1, home: false, ...more } });
const TOKENS = { none: [], 'the character by its village': [character(), { x: at.x - 40, y: at.y + 30, hosts: ['9'] }, { x: at.x + 300, y: at.y, kind: 'character', character: { key: 'x', own: false, share: 0.6 } }],
  'the character walking out': [character({ leave: { t0: 0, dir: 1 } })] };
let asked = 0, calls = 0, tags = 0;
for (const lang of ['ja', 'en']) for (const [tokName, tokens] of Object.entries(TOKENS)) for (const z of [0.6, 1.15, 2.2]) for (const withPass of [false, true]) for (const sel of [null, 'village', 'elsewhere'])
  for (const [seenBell, arriveBell] of [[44, 51], [53, 51], [null, null]]) for (const place of [{ at: 'away', host: '7' }, { at: 'home', host: null }]) {
    setLang(lang);
    const got = [mine, base].map(mod => {
      const log = [], said = [], ctx = context(log);
      const pass = withPass ? { place: (x, y, box, o) => { said.push(['place', plain(x), plain(y), plain(box), plain(o)]); return { dx: 3, dy: -2 }; }, block: (x, y, box) => { said.push(['block', plain(x), plain(y), plain(box)]); }, hiddenAt: () => false } : null;
      const B = { markers: [], heads: [], marches: [], byId: new Map(), explores: [], forming: [], watch: [], away: null };
      const F = { B, z, fx: 500, still: false, survey: { chainNow: () => 100000, genesisTs: 0 }, faction: 0, up: null, KB: null, A: null, hover: null, pass, src: { seenBell },
        selHex: sel === 'village' ? { q: hex.q, r: hex.r } : sel === 'elsewhere' ? { q: hex.q + 3, r: hex.r } : null,
        board: { place, village: VILLAGE, marches: arriveBell === null ? [] : [{ host: '7', arriveBell }], lead: '7' } };
      const self = { art: { tokens }, piece: null, boardSeen: null, watchWords: false, invalidateSoon() {} };
      let back;
      try { mod.FrontierMap.prototype.boardTop.call(self, ctx, F); mod.FrontierMap.prototype.boardOver.call(self, ctx, F, () => false); back = 'ok'; } catch (e) { back = `threw: ${e?.message}`; }
      const { fig, ...away } = B.away ?? {};
      return { back, log, said, away: B.away ? plain(away) : null, fig: B.away ? fig ?? null : undefined };
    });
    const what = `${lang}, ${tokName}, zoom ${z}, ${withPass ? 'a label pass' : 'no label pass'}, selected ${sel}, turn ${seenBell}/${arriveBell}, ${place.at}`;
    assert.equal(got[1].back, 'ok', `${what}: the painter at the commit runs here (${got[1].back})`);
    assert.equal(got[0].back, 'ok', what);
    assert.deepEqual(got[0].log, got[1].log, `${what}: every call on the canvas`);
    assert.deepEqual(got[0].said, got[1].said, `${what}: what is asked of the label pass`);
    assert.deepEqual(got[0].away, got[1].away, `${what}: where the words are placed`);
    if (got[0].fig !== undefined) assert.equal(got[0].fig, null, `${what}: no figure's place was asked for`);
    asked++; calls += got[0].log.length + got[0].said.length; tags += got[0].log.filter(c => c[0] === 'fillText').length;
  }
setLang('ja');
assert.ok(tags > 0, 'the words of a tag are written');
console.log(`the map's marks of the board's records (boardTop, boardOver) against ${BASE.slice(0, 9)}: ${asked} frames asked of both: ${calls} calls compared, the same; ${tags} of them the words of a tag written`);
