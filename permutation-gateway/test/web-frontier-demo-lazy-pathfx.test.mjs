// lazy-pathfx (Q-MQ66-6 (b), inbox 2026-12-08-0755): the WYL-16 path effects are ONE chunk loaded by a dynamic import
// (demo/src/pathfx-lazy.mjs), not part of the walletless demo's first-load script (demo/check.mjs budget 4,608 KiB).
// Held here: no file the page loads statically imports a path effect module; the chunk gathers every one; the page and
// the goal card ask for that one chunk (one dynamic entry: esbuild splits shared modules per entry); ?pathtiles=off
// starts no path-tiles feed; the goal card waits for the chunk before its first record (markers drawn as before).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';

const src = f => readFileSync(new URL(f, import.meta.url), 'utf8');
// (tile-props: the on-tile props' starter rides the same chunk — test/web-frontier-tile-props.test.mjs)
const LAZY = ['economyfx', 'pathexplore', 'diplomacyfx', 'pathfx-science', 'pathtiles-hud', 'pathchron', 'tileprops-hud'];
const staticFrom = (s, name) => new RegExp(`^import [^(]*from '\\./${name}\\.mjs';`, 'm').test(s);

test('no demo page module imports a path effect statically: only pathfx-lazy.mjs gathers them', () => {
  const dir = new URL('../demo/src/', import.meta.url);
  for (const f of readdirSync(dir).filter(f => f.endsWith('.mjs') && f !== 'pathfx-lazy.mjs' && !LAZY.includes(f.slice(0, -4)))) {
    const s = readFileSync(new URL(f, dir), 'utf8');
    for (const name of LAZY) assert.ok(!staticFrom(s, name), `${f} imports ${name}.mjs statically`);
  }
  const lazy = src('../demo/src/pathfx-lazy.mjs');
  for (const name of LAZY) assert.ok(staticFrom(lazy, name) || new RegExp(`^export \\{[^}]*\\} from '\\./${name}\\.mjs';`, 'm').test(lazy), `pathfx-lazy.mjs gathers ${name}.mjs`);
  // the map's painter keeps only the art catalogue and the layers: the goal record's reader is its own (lazy) module
  assert.doesNotMatch(src('../../permutation-server/web/frontier/map/sprites.mjs'), /pathtiles-goal\.mjs/);
  assert.match(src('../demo/src/pathtiles-hud.mjs'), /from '\.\.\/\.\.\/\.\.\/permutation-server\/web\/frontier\/map\/pathtiles-goal\.mjs';/);
});

test('page-app and the goal card ask for the one chunk; ?pathtiles=off starts no feed; the card waits for it before its first record', () => {
  const app = src('../demo/src/page-app.mjs'), g = src('../demo/src/goalhud.mjs');
  // (fix-lp76, Q-LP76-2 (a): the one dynamic import is pathfx-load.mjs's — the page and the card share its promise and its
  //  one retry after a failed fetch)
  const load = src('../demo/src/pathfx-load.mjs');
  assert.equal([...load.matchAll(/import\('([^']+)'\)/g)].map(m => m[1]).join(), './pathfx-lazy.mjs', 'pathfx-load: one dynamic import of the chunk');
  assert.match(app, /^import \{ pathFxChunk \} from '\.\/pathfx-load\.mjs';$/m, 'page-app: the shared loader');
  assert.match(g, /^import \{ pathFxChunk, pathFxFirst \} from '\.\/pathfx-load\.mjs';$/m, 'goalhud: the same loader');
  // (merge train 3: #595 path-map-changes adds page-app's one other dynamic import, the map changes overlay maphud.mjs)
  // (solo-war-p2: and the war's pact chunk, fetched only with ?war=1 — no part of the first load either)
  assert.equal([...app.matchAll(/import\('([^']+)'\)/g)].map(m => m[1]).join(), './maphud.mjs,./warresult-hud.mjs,./warpact-hud.mjs,./nextbtn.mjs,./seatbridge.mjs,./onlinebtn.mjs,./trailer/director.mjs', 'page-app: no chunk import of its own (only the map changes overlay, #595, and the war\'s pacts, its next-step button, its guess pins + result screen (solo-war-p5) and the seat button (seat-carve), ?war=1 only)');
  // (lane 6: the goal card fetches the words a visitor cannot need in the first minute, and the world's advice apart: no path effect, no part of the first load)
  assert.equal([...g.matchAll(/import\(([^)]*)\)/g)].map(m => m[1]).join(), "'./goalwords-late.mjs','../../screens/demoadvice.mjs'", 'goalhud: the path effects only through the shared loader; its own dynamic imports are the words of what happens later and the world\'s advice');
  for (const f of ['startPathTiles', 'startSciencePathFx', 'startExploreFx', 'startDiplomacyFx']) assert.match(app, new RegExp(`pathFxChunk\\(\\)\\.then\\(\\(\\{ ${f} \\}\\)`));
  assert.match(app, /if \(globalThis\.document && !pathTilesOff\) pathFxChunk\(\)\.then\(\(\{ startPathTiles \}\)/);
  // the poll: the chunk first, then the record (so a site, a cart or the marker is never drawn without it)
  const poll = g.slice(g.indexOf('async function pollOnce()'), g.indexOf('last = live?.goal ? live.goal() : null;'));
  assert.match(poll, /await pathFxReady\(\)/);
});

test('the chunk itself: every export the page and the card read is there', async () => {
  const m = await import('../demo/src/pathfx-lazy.mjs');
  for (const k of ['startPathTiles', 'startSciencePathFx', 'startExploreFx', 'markerStandardSvg', 'startDiplomacyFx', 'createEconomyFx', 'pathEvents']) assert.equal(typeof m[k], 'function', k);
});
