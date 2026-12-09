// verify-pr613 (2026-12-08): two things the tiles-all verification adds on top of the integration.
//   1. DEMO ONLY (manager-1800 22:56): every tile feature — art, props, edges, path variety, tile-fx — is switched on by
//      the walletless demo's entry (demo/src/page-app.mjs) and by nothing else. Local play and the devnet page run
//      frontier/app.mjs with the shared map, so they draw exactly as main. tile-edges lives in the shared painter
//      (map/sprites.mjs), so it is opt-in there: loadTileEdges fetches nothing until enableTileEdges() was called.
//   2. The spectator's draw cost: an on-tile prop is cut out of its sprite and scaled once (tpCut), not copied down from
//      the whole sprite every frame (spectate draws every tile unfogged: 72 → 48 ms a frame, main 54).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('../../', import.meta.url));
const src = f => readFileSync(join(ROOT, f), 'utf8');
const SPRITES = 'permutation-server/web/frontier/map/sprites.mjs';
const PAGE_APP = 'permutation-gateway/demo/src/page-app.mjs';

/** Every .mjs file under `dir` (recursive, no glob; art and node_modules skipped). */
function mjsUnder(dir) {
  const out = [];
  const walk = d => {
    for (const n of readdirSync(d)) {
      if (n === 'node_modules' || n === 'art') continue;
      const p = join(d, n), st = statSync(p);
      if (st.isDirectory()) walk(p);
      else if (n.endsWith('.mjs')) out.push(p);
    }
  };
  walk(join(ROOT, dir));
  return out;
}

test('tile-edges are opt-in in the shared painter: nothing is fetched before enableTileEdges()', () => {
  const s = src(SPRITES);
  assert.match(s, /^let EDGES_WANTED = false;$/m, 'off until a page asks');
  assert.match(s, /^ {2}if \(EDGES_OFF \|\| !EDGES_WANTED\) return Promise\.resolve\(null\);$/m, 'loadTileEdges returns before the import while not asked for');
  assert.match(s, /^export function enableTileEdges\(\) \{\n {2}if \(EDGES_WANTED\) return false;\n {2}EDGES_WANTED = true;\n {2}for \(const a of ARTS\) loadTileEdges\(\(\) => a\.onLoad\(\)\);/m, 'turning them on reaches every map made so far');
  // the only import of tileedges.mjs is the one inside loadTileEdges (after the gate)
  assert.equal(s.split("import('./tileedges.mjs')").length, 2, 'one dynamic import of tileedges.mjs');
  assert.ok(s.indexOf('if (EDGES_OFF || !EDGES_WANTED)') < s.indexOf("import('./tileedges.mjs')"), 'the gate comes before the import');
});

test('loadTileEdges, run: null and no import while not asked for (?edges= not set)', async () => {
  const m = await import(`../../${SPRITES}`);
  assert.equal(await m.loadTileEdges(() => { throw new Error('then must not run'); }), null);
  assert.equal(m.tileEdgesOn(), null, 'nothing laid');
});

test('only the walletless demo\'s entry switches a tile feature on (local play and the devnet page never do)', () => {
  // the starters / setters of every tile feature, and who may call them
  const CALLS = [
    [/\benableTileEdges\(\)/, PAGE_APP],
    [/\bsetTileLook\b/, PAGE_APP],                                    // handed to startTileLook as `set`
    [/\bstartTileLook\b/, PAGE_APP],
    [/\bstartTileProps\b/, PAGE_APP],
    [/\binstallTileFx\b/, PAGE_APP],
    [/\bstartPathTiles\b/, PAGE_APP],
    // (verify-pr631 F-3: tile-water's looks and demo-sea's sea + river are the demo's too)
    [/\bsetTileWater\b/, PAGE_APP],                                   // handed to startTileWater as `set`
    [/\bstartTileWater\b/, PAGE_APP],
    [/\bsetTileSea\b/, PAGE_APP],                                     // handed to startTileSea as `set`
    [/\bstartTileSea\b/, PAGE_APP],
    [/\bcreateTileSea\b/, 'permutation-gateway/demo/src/tilesea-start.mjs'],
  ];
  const files = [...mjsUnder('permutation-server/web'), ...mjsUnder('permutation-gateway/demo/src')];
  assert.ok(files.length > 300, `the scan sees the web sources (${files.length} files)`);
  const DEFINING = new Set([SPRITES, 'permutation-server/web/frontier/map/tilefx.mjs', 'permutation-gateway/demo/src/tilelook-start.mjs',
    'permutation-gateway/demo/src/tileprops-hud.mjs', 'permutation-gateway/demo/src/pathtiles-hud.mjs', 'permutation-gateway/demo/src/pathfx-lazy.mjs',
    'permutation-server/web/frontier/map/tilesea.mjs', 'permutation-gateway/demo/src/tilewater-start.mjs', 'permutation-gateway/demo/src/tilesea-start.mjs']);
  for (const f of files) {
    const rel = relative(ROOT, f), lines = readFileSync(f, 'utf8').split('\n').filter(l => !/^\s*(\/\/|\*|\/\*\*)/.test(l));
    if (DEFINING.has(rel)) continue;   // where they are defined or re-exported
    for (const [re, only] of CALLS) {
      const hit = lines.find(l => re.test(l));
      if (hit) assert.equal(rel, only, `${rel} uses ${re} (${hit.trim().slice(0, 100)}) — tile features are the demo's alone`);
    }
  }
  // and the frontier page itself (local play, devnet) does not import the demo's starters
  const app = src('permutation-server/web/frontier/app.mjs');
  assert.doesNotMatch(app, /tilelook|tileprops-hud|tilefx|tileedges|pathtiles-hud|pathtiles-variety/, 'frontier/app.mjs imports no tile starter');
  assert.doesNotMatch(app, /(from\s*|import\(\s*)['"][^'"]*(tilesea|tilewater)/, 'frontier/app.mjs imports neither the sea nor the water (it only reads tileSea(), null there)');
  assert.match(src(PAGE_APP), /^if \(globalThis\.document\) enableTileEdges\(\);$/m, 'the demo turns the edges on');
});

test('tpCut: a prop\'s box cut out once, at the step at or above its width on screen; null near the sprite\'s own size', async () => {
  const made = [];
  class FakeCanvas { constructor(w, h) { this.width = w; this.height = h; made.push(this); } getContext() { const c = { calls: [], drawImage: (...a) => c.calls.push(a) }; this.ctx = c; return c; } }
  const was = globalThis.OffscreenCanvas;
  globalThis.OffscreenCanvas = FakeCanvas;
  try {
    const { tpCut } = await import(`../../${SPRITES}`);
    const pic = { naturalWidth: 176, naturalHeight: 208 };   // a @2x prop sprite (cell 88×104 at @1x, f = 2)
    const box = [20, 30, 68, 100];                            // 48 × 70 @1x → 96 × 140 sprite px
    const a = tpCut(pic, box, 2, 33);
    assert.ok(a instanceof FakeCanvas);
    assert.equal(a.width, 38, 'the step at or above 33 px (relief.mjs steps)');
    assert.equal(a.height, Math.round(38 * 140 / 96));
    assert.deepEqual(a.ctx.calls[0], [pic, 40, 60, 96, 140, 0, 0, 38, a.height], 'only the box, scaled once');
    assert.equal(tpCut(pic, box, 2, 34), a, 'the same step is the same canvas (made once)');
    assert.equal(made.length, 1);
    assert.equal(tpCut(pic, box, 2, 90), null, 'shown at about its own size: the sprite itself');
    assert.equal(tpCut(pic, box, 2, 0), null);
    assert.equal(tpCut(null, box, 2, 30), null);
    assert.notEqual(tpCut(pic, [0, 0, 88, 104], 2, 33), a, 'another box, another cut');
  } finally { globalThis.OffscreenCanvas = was; }
  const s = src(SPRITES);
  assert.match(s, /const cut = tpCut\(pic, b, f, dw \* Math\.max\(zoom, artZoom\) \* dpr\);/, 'tpDraw asks for the cut at the size on screen');
  assert.match(s, /if \(cut\) g\.drawImage\(cut, dx, dy, dw, dh\); else g\.drawImage\(pic, b\[0\] \* f, b\[1\] \* f, \(b\[2\] - b\[0\]\) \* f, \(b\[3\] - b\[1\]\) \* f, dx, dy, dw, dh\);/, 'same place and size either way');
});

test('the shared painter starts every tile feature off: its holders are null until a setter hands one over, and it imports none of their modules', () => {
  // (verify-631-delta F-2: a painter that made the sea itself — `import { createTileSea } from './tilesea.mjs'; let SEA =
  //  createTileSea();` — turned it on in local play and on the devnet page, and the callers' scan above skips sprites.mjs)
  const s = src(SPRITES), code = s.split('\n').filter(l => !/^\s*(\/\/|\*|\/\*\*)/.test(l));
  for (const [name, setter] of [['SEA', 'setTileSea'], ['WATER', 'setTileWater'], ['LOOK', 'setTileLook']]) {
    assert.match(s, new RegExp(`^let ${name} = null;$`, 'm'), `${name} starts null`);
    const writes = code.filter(l => new RegExp(`(^|[^.\\w])${name}\\s*(\\?\\?|\\|\\||&&)?=(?!=)`).test(l));
    assert.equal(writes.length, 2, `${name} is written only where it is declared and in ${setter} (${writes.map(l => l.trim().slice(0, 80)).join(' | ')})`);
    assert.ok(writes.some(l => l.includes(`export function ${setter}(`)), `${setter} is the one that sets ${name}`);
  }
  assert.match(s, /^let EDGES = null, edgesAsked = null;$/m, 'the edges start off');
  assert.equal(code.filter(l => /(^|[^.\w])EDGES\s*(\?\?|\|\||&&)?=(?!=)/.test(l)).length, 2, 'EDGES is set only by its declaration and the import enableTileEdges asks for');
  assert.doesNotMatch(s, /(from\s*|import\s*\(?\s*)['"][^'"]*\/(tilesea|tilewater|tilelook|tilefx)(\.mjs)?['"]/, 'sprites.mjs imports no sea, water, look or effect module (the demo hands them over)');
  assert.equal((s.match(/import\(\s*['"]\.\/tileedges\.mjs['"]\s*\)/g) ?? []).length, 1, 'one lazy import of the edges');
  const loader = s.match(/^export function loadTileEdges\(then = \(\) => \{\}\) \{\n([\s\S]*?)^\}/m)?.[1] ?? '';
  assert.match(loader, /^\s*if \(EDGES_OFF \|\| !EDGES_WANTED\) return Promise\.resolve\(null\);\n\s*edgesAsked \?\?= import\(\s*['"]\.\/tileedges\.mjs['"]\s*\)/, '... in loadTileEdges, behind the page\'s own ask');
  assert.match(s, /^let EDGES_WANTED = false;$/m, 'no page has asked at first');
  const wants = code.filter(l => /(^|[^.\w])EDGES_WANTED\s*=(?!=)/.test(l)).map(l => l.trim());
  assert.deepEqual(wants, ['let EDGES_WANTED = false;', 'EDGES_WANTED = true;'], 'only enableTileEdges asks');
  assert.match(s.match(/^export function enableTileEdges\(\) \{\n([\s\S]*?)^\}/m)?.[1] ?? '', /^\s*EDGES_WANTED = true;$/m, '... in enableTileEdges');
});
