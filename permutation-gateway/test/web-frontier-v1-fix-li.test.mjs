// v1-fix-li (Public Persistent World v1, pillar 5: walletless-demo parity on the live page): the live shared map's layout
// bugs found by v1-live-integration (reports/v1-live-integration.md LI-1..LI-12, LI-5 left to owner question Q-LI-1).
// Shared CSS (frontier.css: the walletless demo gets it too) where the demo shares the case; the live page's own
// hud/livehud.mjs, livemusic.mjs and flocalplay.css where only the live page has it (the demo's first-load script is
// unchanged: demo/check.mjs). Fakes and text only: no browser, no port, no network. The browser before/after is in
// reports/v1-fix-li.md (muted Playwright, demo + local world).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as LH from '../../permutation-server/web/frontier/hud/livehud.mjs';
import { gateUp, liveDriver, startLiveMusic } from '../../permutation-server/web/frontier/livemusic.mjs';
import { BGM_KEY } from '../../permutation-server/web/frontier/fx/music.mjs';

const src = f => readFileSync(new URL(f, import.meta.url), 'utf8');
const css = src('../../permutation-server/web/frontier/frontier.css');
const lpcss = src('../../permutation-server/web/frontier/flocalplay.css');
const flat = t => t.replace(/\/\*[\s\S]*?\*\//g, '');

test('LI-1: the corner sheet holds a sealed order\'s whole foot; its body gives way and scrolls; the dock keeps off the sheet', () => {
  const c = flat(css);
  assert.ok(c.includes('body:not(.dpl-sideways-ok):not([data-doc="wide"]):not([data-doc="stage"]) .panel:has(#panel-body > .order) {\n    min-height: min(42vh, 440px); max-height: calc(var(--vvh, 100dvh) - var(--strip) - 2 * var(--edge) - 56px);\n  }'));
  assert.ok(c.includes('.panel:has(#panel-body > .order) .order-body { flex: 1 1 0; min-height: 96px; }'), 'the body\'s basis is 0: the sheet is head + 96 px + foot');
  assert.ok(c.includes('.panel:has(#panel-body > .order) .order-foot { flex: 0 1 auto; min-height: 0; overflow: auto;'), 'a foot taller than the sheet scrolls inside (LI-11)');
  assert.ok(c.includes('.panel:has(#panel-body > .order) .order-foot > .order-acts { position: sticky; bottom: -6px;'), '…its keys held at its foot');
  assert.ok(c.includes('.panel:has(#panel-body > .order) .order-body { flex-shrink: 1000; }'), 'the body gives up its room first');
  assert.match(c, /\[data-drawer="open"\]\[data-doc=""\]:not\(\[data-hand="village"\], \[data-hand="host"\]\) \.tabs \{\n    left: calc\(var\(--edge\) \+ min\(360px, calc\(100vw - var\(--mini\) - 96px\)\) \+ 12px\); right: calc\(2 \* var\(--edge\) \+ var\(--mini\)\);\n    translate: none; width: fit-content; margin-inline: auto;/);
  // no warning shortened, no heading or button renamed: the rules touch layout only
  assert.doesNotMatch(c.slice(c.indexOf('.order-body > :last-child'), c.indexOf('.order-foot {')), /content:|display: none/);
});

test('LI-2 / LI-3: on a short screen a card of the bar folds the bar (and the 760+ dock strip) away — fix-bi3\'s rule for every card', () => {
  const c = flat(css);
  const at = c.indexOf('@media (max-height: 500px) {\n  body:has(#hand-pop[data-mode="card"]:not([hidden]):not([data-pick="build"])) #hand { display: none; }');
  assert.ok(at > c.indexOf('body[data-pick-fold="build"] #hand { display: none; }'), 'after fix-bi3\'s build-pick fold');
  assert.ok(c.includes('@media (max-height: 500px) and (min-width: 760px) {\n  body:has(#hand-pop[data-mode="card"]:not([hidden]):not([data-pick="build"])) .tabs { display: none; }'));
  assert.ok(c.includes('.hand-pop[data-mode="card"] { bottom: var(--edge); max-height: calc(var(--vvh) - var(--strip) - var(--dial) - 2 * var(--edge)); }'), 'the card stands on the screen\'s foot, under the dial');
  assert.ok(c.includes('.hand-pop[data-pop="train"][data-mode="card"] .pop-foot { position: sticky; bottom: -12px;'), 'the train card\'s order stays in reach');
});

test('(lane6) the training card\'s order stays in reach in every low window, not only on a phone and under 500 px', () => {
  const c = flat(css), at = c.indexOf('.hand-pop[data-pop="train"][data-mode="card"] .pop-foot { position: sticky; bottom: -12px;');
  const media = /^@media \(max-height: (\d+)px\) \{\s*$/.exec(c.slice(c.lastIndexOf('@media', at), at));
  assert.ok(Number(media?.[1]) >= 768, `1366 x 650, 1440 x 700 and 1024 x 768 among them (${c.slice(c.lastIndexOf('@media', at), at).trim()})`);
});

test('LI-7: the lens row rises with the lifted map keys', () => {
  assert.ok(flat(css).includes('body[data-drawer="open"][data-doc=""]:not([data-hand="village"], [data-hand="host"]) .lenses { bottom: calc(100% + 56px); }'));
});

test('LI-9 / LI-12: the nations\' heading clears the dial on a wide sideways phone; the title\'s entrance plays once', () => {
  const c = flat(css);
  assert.ok(c.includes('@media (orientation: landscape) and (max-height: 500px) and (min-width: 760px) {\n  .nations-head { margin-inline: auto calc(50% + 56px); }\n}'));
  assert.ok(c.includes('#intro[data-played] :is(.intro-title, .intro-tagline, .intro-lore, .intro-leader, .intro-live, .intro-go, .intro-real) { animation: none; }'));
  const intro = { hidden: false, dataset: {} };
  const doc = { getElementById: id => (id === 'intro' ? intro : null) };
  LH.markPlayed(doc, 1000);
  assert.equal(intro.dataset.played, undefined, 'not during the entrance');
  LH.markPlayed(doc, 1000 + LH.ENTRANCE_MS);
  assert.equal(intro.dataset.played, '1', 'after it: a language switch writes the words without it');
  intro.hidden = true; LH.markPlayed(doc, 9000);
  assert.equal(intro.dataset.played, undefined, 'a title shown again plays it again');
  assert.ok(LH.ENTRANCE_MS > 3200, 'after the entrance\'s last part (intro-live 2 s + 1.2 s)');
});

test('LI-4 / LI-6: where the notices stand (pure)', () => {
  assert.equal(LH.feedSpot(390, 800, 98), 'corner', 'room for one notice above the corner stack');
  assert.equal(LH.feedSpot(125, 800, 104), 'top', 'none (the village bar and "While you wait" up at 1280 × 800): the right column');
  assert.equal(LH.feedSpot(98 + 8 + 8 + LH.ONE_NOTICE, 800, 98), 'corner', 'exactly one notice');
  assert.equal(LH.sideSpot(false), 'side');
  assert.equal(LH.sideSpot(true), 'away');
  const c = flat(css);
  assert.ok(c.includes('body:not(.dpl-sideways-ok) #feed[data-live-spot="top"] { top: calc(var(--strip) + var(--edge)); bottom: auto; left: auto; right: var(--edge); }'));
  assert.ok(c.includes('body.dpl-sideways-ok #feed:is([data-live-spot="side"], [data-live-spot="away"]) > .toast:nth-child(n + 2) { display: none; }'), 'one at a time, as on a phone');
  assert.ok(c.includes('body.dpl-sideways-ok #feed[data-live-spot="away"] > :not([data-key="tx"]) { display: none; }'), 'behind a sheet only the order\'s own status stays');
});

test('LI-6 / LI-8: a fake wide page — the folded test-world note counts under the search button; no room → the right column', () => {
  const style = () => { const m = new Map(); return { getPropertyValue: k => m.get(k) ?? '', setProperty: (k, v) => m.set(k, v), removeProperty: k => m.delete(k), maxHeight: '', overflowY: '', _m: m }; };
  const el = (r, extra = {}) => ({ hidden: false, style: style(), dataset: {}, scrollHeight: r.height, getClientRects: () => [r], getBoundingClientRect: () => r, children: [], ...extra });
  const rail = el({ top: 125, bottom: 780, left: 12, width: 288, height: 655 });
  const sb = el({ top: 64, bottom: 100, left: 12, width: 36, height: 36 });
  const note = el({ top: 116, bottom: 150, left: 12, width: 300, height: 34 }, { dataset: { fold: 'folded' } });
  const feed = el({ top: 64, bottom: 200, left: 920, width: 348, height: 136 });
  const keys = el({ top: 556, bottom: 700, left: 1126, width: 44, height: 144 });
  const cls = new Set(), root = { style: style() };
  const doc = {
    defaultView: { innerWidth: 1280, innerHeight: 800, matchMedia: () => ({ matches: false }) },
    body: { classList: { toggle: (c, on) => (on ? cls.add(c) : cls.delete(c)), contains: c => cls.has(c) }, dataset: {} },
    documentElement: root,
    getElementById: id => ({ rail, 'search-btn': sb, feed, 'local-play-session': note, panel: { dataset: { drawer: 'closed' } } })[id] ?? null,
    querySelectorAll: sel => (sel.startsWith('#rail') ? [rail] : sel.startsWith('.lenses') ? [keys] : []),
  };
  const gcs = globalThis.getComputedStyle;
  globalThis.getComputedStyle = () => ({ display: 'block', visibility: 'visible', opacity: '1' });
  try {
    LH.fitLive(doc);
    assert.equal(feed.dataset.liveSpot, 'top');
    assert.equal(feed.style.maxHeight, `${556 - LH.GAP - 64}px`, 'down to the map\'s keys');
    assert.equal(rail.style.maxHeight, `${780 - 150 - LH.GAP}px`, 'the column starts under the folded note (LI-8), not over it');
    note.dataset.fold = 'open';
    rail.getBoundingClientRect = () => ({ top: 400, bottom: 780, left: 12, width: 288, height: 380 }); rail.getClientRects = () => [rail.getBoundingClientRect()]; rail.scrollHeight = 380;
    LH.fitLive(doc);
    assert.equal(feed.dataset.liveSpot, undefined, 'room again: above the corner stack');
  } finally { globalThis.getComputedStyle = gcs; }
});

test('LI-4: a fake sideways page — one notice under the page\'s banner, left of the map\'s keys, capped above the dock', () => {
  const style = () => ({ maxHeight: '', overflowY: '', top: '', right: '', getPropertyValue: () => '', setProperty() {}, removeProperty() {} });
  const el = (r, extra = {}) => ({ hidden: false, style: style(), dataset: {}, scrollHeight: r.height, getClientRects: () => [r], getBoundingClientRect: () => r, children: [], ...extra });
  const feed = el({ top: 209, bottom: 271, left: 264, right: 551, width: 287, height: 62 });
  const banner = el({ top: 162, bottom: 201, left: 254, right: 590, width: 336, height: 39 });
  const world = el({ top: 224, bottom: 260, left: 559, right: 660, width: 101, height: 36 });
  const tabs = el({ top: 316, bottom: 378, left: 240, right: 604, width: 364, height: 62 });
  const cls = new Set(), body = { classList: { toggle: (c, on) => (on ? cls.add(c) : cls.delete(c)), contains: c => cls.has(c) }, dataset: {} };
  const doc = {
    defaultView: { innerWidth: 844, innerHeight: 390, matchMedia: q => ({ matches: q.includes('orientation: landscape') }) },
    body, documentElement: { style: style() },
    getElementById: id => ({ feed, panel: { dataset: { drawer: 'closed' } } })[id] ?? null,
    querySelectorAll: sel => (sel.startsWith('#stale-banner') ? [banner] : sel.startsWith('.map-tools') ? [world] : sel.startsWith('.hand') ? [tabs] : []),
  };
  const gcs = globalThis.getComputedStyle;
  globalThis.getComputedStyle = () => ({ display: 'block', visibility: 'visible', opacity: '1' });
  try {
    LH.fitLive(doc);
    assert.equal(feed.dataset.liveSpot, 'side');
    assert.equal(feed.style.top, `${201 + LH.GAP}px`, 'under the banner');
    assert.equal(feed.style.right, `${844 - 559 + LH.GAP}px`, 'left of the World key');
    assert.equal(feed.style.maxHeight, `${316 - LH.GAP - 209}px`, 'down to the dock');
    body.dataset.drawer = 'open';
    LH.fitLive(doc);
    assert.equal(feed.dataset.liveSpot, 'away');
    assert.equal(feed.style.top, '', 'its lengths taken back behind a sheet');
    assert.equal(feed.style.maxHeight, '');
  } finally { globalThis.getComputedStyle = gcs; }
});

test('LI-8: on a wide sideways phone choosing a nation, the open test-world note stands in the stage\'s head row, above the sheet', () => {
  const c = flat(lpcss);
  assert.ok(c.includes('@media (orientation: landscape) and (max-height: 500px) and (min-width: 760px) {\n  body[data-kind="nation"] #local-play-session:not([data-fold="folded"]) {'));
  assert.match(c, /#local-play-session:not\(\[data-fold="folded"\]\) \{[^}]*z-index: 31;[^}]*pointer-events: auto;/);
  assert.ok(c.includes('@media (orientation: landscape) and (max-height: 500px) and (max-width: 759px) and (pointer: coarse) {\n  body[data-kind="nation"] #local-play-session:not([data-fold="folded"]) {'), 'and under 760 px (667 × 375), in the sheet\'s head row');
  // (verify-pr820) an upright phone only: at 667 × 375 the lower place lay under the resting sheet (Details out of reach)
  assert.ok(c.includes('@media (max-width: 759px) and (min-height: 501px) { body.dpl-play #local-play-session[data-fold="folded"] { top: calc(var(--strip) + var(--edge) + 100px + 56px); } }'), 'an upright phone during play: one notice line lower');
  assert.ok(!c.includes('@media (max-width: 759px) { body.dpl-play #local-play-session[data-fold="folded"]'), 'not on a short phone held sideways');
});

test('LI-10: the local start gate is silent like the title — no bed, and its presses unlock nothing', async () => {
  const gate = { hidden: false };
  const doc = { getElementById: id => (id === 'local-play-gate' ? gate : null), addEventListener: (t) => listeners.push(t), removeEventListener() {} };
  const listeners = [];
  assert.equal(gateUp(doc), true);
  const wanted = [];
  liveDriver({ FS: {}, music: { want: w => wanted.push(w.bed) }, doc })();
  gate.hidden = true;
  liveDriver({ FS: {}, music: { want: w => wanted.push(w.bed) }, doc })();
  assert.deepEqual(wanted, [null, 'map_peace']);
  assert.equal(gateUp({ getElementById: () => null }), false, 'the devnet page has no gate');
  // startLiveMusic: no gesture listener while the gate stands; wired on the tick after it goes
  const had = Object.getOwnPropertyDescriptor(globalThis, '__fxMusic'), fetchWas = globalThis.fetch, lsWas = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  const fetched = []; let tick = null;
  globalThis.fetch = async u => { fetched.push(String(u)); return { ok: false }; };
  const store = new Map([[BGM_KEY, JSON.stringify({ v: 1, on: true })]]);
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: { getItem: k => store.get(k) ?? null, setItem: (k, v) => store.set(k, v) } });
  try {
    delete globalThis.__fxMusic;
    gate.hidden = false; listeners.length = 0;
    startLiveMusic({ doc, base: 'http://127.0.0.1:41801/frontier/bgm/', interval: fn => { tick = fn; } });
    assert.deepEqual(listeners, [], 'the gate\'s presses are not listened for');
    tick();
    assert.deepEqual(listeners, []);
    gate.hidden = true; tick();
    assert.deepEqual(listeners.sort(), ['click', 'keydown', 'pointerdown', 'pointerup', 'touchend'], 'the title and the map are');
    await new Promise(r => setTimeout(r, 10));
    assert.deepEqual(fetched, [], 'nothing fetched without a gesture');
  } finally {
    if (had) Object.defineProperty(globalThis, '__fxMusic', had); else delete globalThis.__fxMusic;
    globalThis.fetch = fetchWas;
    if (lsWas) Object.defineProperty(globalThis, 'localStorage', lsWas); else delete globalThis.localStorage;
  }
});

test('no player text added (no translation key, no wallet / connect / sign-up words)', () => {
  const lh = src('../../permutation-server/web/frontier/hud/livehud.mjs').replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
  assert.doesNotMatch(lh, /\bL`|wallet|connect|sign[ -]?up/i);
});
