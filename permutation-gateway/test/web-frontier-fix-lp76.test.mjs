// fix-lp76 (owner r0ze 2026-12-08 19:59, Q-LP76-1 (a) / Q-LP76-2 (a); loop-play76 LP76-1 / LP76-2) — the walletless demo's
// lazy path effects chunk on a slow or failed network:
//   LP76-1  the chunk arrives after the player joined → the join's reveal, already in the survey and younger than ~10 s,
//           is played once at the start (demo/src/pathexplore.mjs startExploreFx); an older one is not;
//   LP76-2  the chunk's fetch failed → ONE retry on `online` or ~15 s later, under a URL of its own (Chromium and WebKit
//           keep a failed module fetch: demo/src/pathfx-load.mjs); the goal card does not wait for the retry.
// The browser side (Chromium + WebKit, built dist/) is demo/fix-lp76-check.mjs (local).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as X from '../demo/src/pathexplore.mjs';
import { createPathFxLoader, pathFxRetryUrl, pathFxChunk, pathFxFirst, PATHFX_RETRY_MS } from '../demo/src/pathfx-load.mjs';
import { createBus } from '../../permutation-server/web/frontier/fx/bus.mjs';
import { hexKey, L3 } from '../../permutation-server/web/frontier/map/survey.mjs';

const src = f => readFileSync(new URL(f, import.meta.url), 'utf8');
const tick = () => new Promise(r => setTimeout(r, 0));

// ------------------------------------------------------------------ LP76-1
function exploreStage(now, reveals) {
  const bus = createBus(), played = [], added = [];
  const survey = { reveals: new Map(reveals), tiles: new Map(reveals.map(([k]) => [k, L3])) };
  const fake = { play: (n, a) => { played.push([n, a]); return [{}]; }, shake: () => true, add: s => { added.push(s); return {}; }, clock: { now: () => now.s }, map: { source: () => ({ survey }) } };
  const h = X.startExploreFx({ fx: fake, on: (t, f) => bus.on(t, f), world: async () => null, every: 1e9, mode: () => 'full' });
  return { bus, played, added, survey, h, trace: globalThis.__wyllsExploreFx };
}

test('LP76-1: a reveal already in the survey when the effects start is played once if it is younger than ~10 s', () => {
  assert.equal(X.EXPLORE_FX.replayMs, 10_000);
  // the join's reveal began 5 s ago (its tiles' dissolves start 0..80 ms apart)
  const now = { s: 20 };
  const s = exploreStage(now, [[hexKey(0, 0), 15_000], [hexKey(1, 0), 15_080]]);
  try {
    assert.equal(s.added.length, 1, 'the settle is played at the start');
    assert.equal(s.added[0].name, 'explore-settle');
    assert.ok(s.played.some(([n, a]) => n === 'burst' && a.kind === 'mist' && a.delay === 0), 'the edge\'s mist, from now (no negative delay)');
    assert.deepEqual({ reveals: s.trace.reveals, tiles: s.trace.tiles }, { reveals: 1, tiles: 2 });
    assert.deepEqual(s.trace.log.filter(x => x.kind === 'replayed'), [{ kind: 'replayed', tiles: 2 }]);
    // the bus tells the same reveal again (or late): not twice
    s.bus.emit('reveal', { n: 2 });
    assert.equal(s.added.length, 1);
    // a new one is played as before
    s.survey.reveals.set(hexKey(2, 0), 21_000); s.survey.tiles.set(hexKey(2, 0), L3);
    s.bus.emit('reveal', { n: 3 });
    assert.equal(s.added.length, 2);
    assert.deepEqual({ reveals: s.trace.reveals, tiles: s.trace.tiles }, { reveals: 2, tiles: 3 });
  } finally { s.h.stop(); }
});

test('LP76-1: an older reveal is not replayed (and not played later either); an empty survey plays nothing', () => {
  const now = { s: 30 };
  const s = exploreStage(now, [[hexKey(0, 0), 19_000], [hexKey(1, 0), 19_900]]);   // newest 10.1 s old
  try {
    assert.equal(s.added.length + s.played.length, 0);
    assert.equal(s.trace.reveals, 0);
    s.bus.emit('reveal', { n: 2 });
    assert.equal(s.added.length, 0, 'marked seen: the bus does not bring it back');
    s.survey.reveals.set(hexKey(2, 0), 30_000); s.survey.tiles.set(hexKey(2, 0), L3);
    s.bus.emit('reveal', { n: 3 });
    assert.equal(s.added.length, 1, 'the next reveal plays');
    assert.equal(s.trace.tiles, 1, 'only its own tile');
  } finally { s.h.stop(); }
  // exactly at the limit: still played
  const edge = exploreStage({ s: 30 }, [[hexKey(0, 0), 20_000]]);
  try { assert.equal(edge.added.length, 1); } finally { edge.h.stop(); }
  const none = exploreStage({ s: 30 }, []);
  try { assert.equal(none.added.length + none.played.length, 0); assert.equal(none.trace.reveals, 0); } finally { none.h.stop(); }
});

// ------------------------------------------------------------------ LP76-2
function loaderStage({ first, second, onLine = true }) {
  const calls = { load: 0, reload: 0 }, heard = new Map(), timers = [];
  const state = { onLine };
  const target = { addEventListener: (t, f) => heard.set(t, f), removeEventListener: (t, f) => { if (heard.get(t) === f) heard.delete(t); } };
  const loader = createPathFxLoader({
    load: () => { calls.load++; return first(); }, reload: () => { calls.reload++; return second(); },
    target, timer: (f, ms) => { timers.push({ f, ms, on: true }); return timers.length - 1; }, clear: i => { timers[i].on = false; }, onLine: () => state.onLine,
  });
  return { calls, heard, timers, state, loader, fire: () => timers.filter(t => t.on).forEach(t => { t.on = false; t.f(); }) };
}
const CHUNK = Object.freeze({ startExploreFx() {} });
const fail = () => Promise.reject(new TypeError('Failed to fetch dynamically imported module'));

test('LP76-2: a first import that works is the chunk; nothing is retried or listened for', async () => {
  const s = loaderStage({ first: async () => CHUNK, second: fail });
  assert.equal(await s.loader.first(), CHUNK);
  assert.equal(await s.loader.chunk(), CHUNK);
  assert.equal(await s.loader.chunk(), CHUNK);
  assert.deepEqual(s.calls, { load: 1, reload: 0 });
  assert.equal(s.heard.size + s.timers.length, 0);
});

test('LP76-2: a failed first import → first() is null at once, chunk() comes from ONE retry on `online`', async () => {
  const s = loaderStage({ first: fail, second: async () => CHUNK });
  let got = null; const p = s.loader.chunk().then(x => { got = x; });
  assert.equal(await s.loader.first(), null, 'the card goes on without the chunk');
  await tick();
  assert.equal(got, null, 'no retry yet');
  assert.deepEqual(s.calls, { load: 1, reload: 0 });
  assert.equal(s.timers.length, 1); assert.equal(s.timers[0].ms, PATHFX_RETRY_MS); assert.equal(PATHFX_RETRY_MS, 15_000);
  s.heard.get('online')();
  await p;
  assert.equal(got, CHUNK);
  assert.deepEqual(s.calls, { load: 1, reload: 1 });
  assert.equal(s.heard.size, 0, 'the listener is gone'); assert.equal(s.timers[0].on, false, 'the timer is cleared');
  s.fire();
  assert.equal(await s.loader.chunk(), CHUNK);
  assert.deepEqual(s.calls, { load: 1, reload: 1 }, 'once');
});

test('LP76-2: no `online` event → the one retry ~15 s later; offline at that time → it waits for `online`', async () => {
  const a = loaderStage({ first: fail, second: async () => CHUNK });
  const pa = a.loader.chunk(); await a.loader.first(); await tick();
  a.fire();
  assert.equal(await pa, CHUNK);
  assert.deepEqual(a.calls, { load: 1, reload: 1 });
  assert.equal(a.heard.size, 0);
  // offline when the timer rings: the retry is kept
  const b = loaderStage({ first: fail, second: async () => CHUNK, onLine: false });
  let got = null; const pb = b.loader.chunk().then(x => { got = x; }); await b.loader.first(); await tick();
  b.fire(); await tick();
  assert.equal(got, null); assert.equal(b.calls.reload, 0, 'not spent while offline');
  assert.equal(typeof b.heard.get('online'), 'function');
  b.state.onLine = true; b.heard.get('online')();
  await pb;
  assert.equal(got, CHUNK); assert.deepEqual(b.calls, { load: 1, reload: 1 });
});

test('LP76-2: both imports fail → chunk() rejects, the retry was made once, nothing is left listening', async () => {
  const s = loaderStage({ first: fail, second: fail });
  const p = s.loader.chunk(); await s.loader.first(); await tick();
  s.fire();
  await assert.rejects(p, /Failed to fetch/);
  await assert.rejects(s.loader.chunk());
  s.fire();
  assert.deepEqual(s.calls, { load: 1, reload: 1 });
  assert.equal(s.heard.size, 0);
  // a host without events or a failing listener hook: the timer alone
  const bare = createPathFxLoader({ load: fail, reload: async () => CHUNK, target: null, timer: f => { queueMicrotask(f); return 1; }, clear() {}, onLine: () => true });
  assert.equal(await bare.chunk(), CHUNK);
});

test('LP76-2: the retry has a URL of its own — the chunk file the build names (or the source module) with ?retry=1', async () => {
  const base = 'https://r0ze998.github.io/wylls/frontier/app.bundle.mjs';
  assert.equal(pathFxRetryUrl('chunk-JGQWAPXB.mjs', base), 'https://r0ze998.github.io/wylls/frontier/chunk-JGQWAPXB.mjs?retry=1');
  assert.equal(pathFxRetryUrl('pathfx-chunk-file-to-be-filled', base), 'https://r0ze998.github.io/wylls/frontier/pathfx-lazy.mjs?retry=1');
  assert.equal(pathFxRetryUrl('../evil.mjs', base), 'https://r0ze998.github.io/wylls/frontier/pathfx-lazy.mjs?retry=1', 'only a chunk-….mjs name is taken');
  assert.equal(pathFxRetryUrl(), new URL('../demo/src/pathfx-lazy.mjs?retry=1', import.meta.url).href, 'from source: beside the loader');
  // the page's own loader: the real chunk, once, for the page and the card alike
  const m = await pathFxChunk();
  assert.equal(await pathFxFirst(), m);
  for (const k of ['startPathTiles', 'startSciencePathFx', 'startExploreFx', 'markerStandardSvg', 'startDiplomacyFx', 'createEconomyFx', 'pathEvents']) assert.equal(typeof m[k], 'function', k);
  // and the retry's URL is the same module's exports, loadable
  const again = await import(pathFxRetryUrl());
  assert.deepEqual(Object.keys(again).sort(), Object.keys(m).sort());
});

test('wiring: one loader for the page and the card; the card never waits for the retry; the build fills the chunk name', () => {
  const app = src('../demo/src/page-app.mjs'), g = src('../demo/src/goalhud.mjs'), load = src('../demo/src/pathfx-load.mjs'), build = src('../demo/build.mjs'), check = src('../demo/check.mjs'), x = src('../demo/src/pathexplore.mjs');
  assert.match(app, /^import \{ pathFxChunk \} from '\.\/pathfx-load\.mjs';$/m);
  assert.match(g, /^import \{ pathFxChunk, pathFxFirst \} from '\.\/pathfx-load\.mjs';$/m);
  // (merge train 3: #595 path-map-changes adds page-app's one other dynamic import, the map changes overlay maphud.mjs)
  // (solo-war-p2: and the war's pact chunk, fetched only with ?war=1 — no part of the first load either)
  assert.equal([...app.matchAll(/import\('([^']+)'\)/g)].map(m => m[1]).join(), './maphud.mjs,./warresult-hud.mjs,./warpact-hud.mjs,./nextbtn.mjs,./seatbridge.mjs,./onlinebtn.mjs,./trailer/director.mjs', 'page-app: no chunk import of its own (only the map changes overlay, #595, and the war\'s pacts, its next-step button, its guess pins + result screen (solo-war-p5) and the seat button (seat-carve), ?war=1 only)');
  // (lane 6: the goal card fetches the words a visitor cannot need in the first minute, and the world's advice apart: no path effect, no part of the first load)
  assert.equal([...g.matchAll(/import\(([^)]*)\)/g)].map(m => m[1]).join(), "'./goalwords-late.mjs','../../screens/demoadvice.mjs'", 'goalhud: the path effects only through the shared loader; its own dynamic imports are the words of what happens later and the world\'s advice');
  assert.deepEqual([...load.matchAll(/import\(([^)]*)\)/g)].map(m => m[1]), ["'./pathfx-lazy.mjs'", 'pathFxRetryUrl('], 'the loader: the chunk, and the retry\'s URL');
  // the card: the first try decides what the poll waits for; the retry only swaps the modules in when it arrives
  const ready = g.slice(g.indexOf('function pathFxReady()'), g.indexOf('const pathEvents = '));
  assert.match(ready, /pathModsP \?\?= pathFxFirst\(\)\.then\(x => \{/);
  assert.match(ready, /pathMods = x \? pathModsOf\(x\) : \{\};/);
  assert.match(ready, /if \(!x\) pathFxChunk\(\)\.then\(y => \{ pathMods = pathModsOf\(y\); \}, \(\) => \{/);
  assert.match(g, /if \(eco === NO_ECO\) \{ await pathFxReady\(\); if \(eco === NO_ECO && pathMods\.createEconomyFx\) eco = pathMods\.createEconomyFx\(/, 'the poll makes the economy presentation when the chunk is in, also late');
  // the build writes the chunk's file name into the loader's slot, exactly once; the bundle check holds it
  assert.match(load, /^const CHUNK_SLOT = 'pathfx-chunk-file-to-be-filled';$/m);
  assert.match(build, /const PATHFX_SLOT = 'pathfx-chunk-file-to-be-filled';/);
  assert.match(build, /if \(filled !== 1\) throw new Error\(/);
  assert.match(check, /pathfx-chunk-file-to-be-filled/);
  // the start's replay: after subscribing, one call
  assert.match(x, /offs\.push\(on\('reveal', \(\) => onReveal\(\)\)\);\n  onReveal\(true\);/);
  assert.match(x, /if \(replay && now \* 1000 - newest > EXPLORE_FX\.replayMs\) return;/);
});
