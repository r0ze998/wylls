// fix-loop43 (loop-play43's non-design nits, the walletless demo):
//   nit-1  a tie won by the player (Q-SCI-1: every nation reaching a path on that turn wins) never says "the FIRST in the
//          world" and names the co-winners — on the same path, and on another path the same turn (EN + JA)
//   nit-2  the load: the game page opens under a plain cover (src/loadcover.mjs, written into the HTML by build.mjs) that
//          goes in one step once the first screen rests (browser check: smoke-steady.mjs S0)
//   nit-3  a phone held sideways (667x375) after "Continue sideways anyway": one row of banners, a short confirm line
//          (browser check: smoke-steady.mjs S4)
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { TEXT, resultWords } from '../demo/src/goalhud.mjs';
import { setLang } from '../../permutation-server/web/lang.mjs';
import { coverStep, coverHtml, coverWords, COVER_STILL, COVER_MAX_MS, COVER_ID, inCover, topUnderCover, frameKey, placeDue, PLACED_IDS } from '../demo/src/loadcover.mjs';

const src = f => readFileSync(new URL(f, import.meta.url), 'utf8');
const res = (state, paths) => ({ state, bell: 144, nations: [...new Set(paths.flatMap(p => p.nations))].sort((a, b) => a - b), paths });

test('nit-1: a science tie the player shares says "the same turn as", names the co-winners, never "first in the world"', () => {
  // loop-play43 d2: Aster (0) with Borealis (1) and Ember (4), all science at t144
  for (const lang of ['en', 'ja']) {
    setLang(lang);
    const t = TEXT[lang];
    const w = resultWords({ result: res('won', [{ path: 'science', nations: [0, 1, 4] }]), player: 0, need: 3, hold: 20, science: { need: 3 } }, t);
    assert.deepEqual(w.paths, ['science']);
    assert.equal(w.text, t.wonSciTie(lang === 'en' ? 'Borealis + Ember' : 'ボレアリスとエンバー', 3));
    assert.doesNotMatch(w.text, /first in the world|世界で最初に/);
    assert.match(w.text, lang === 'en' ? /Borealis \+ Ember: a shared win/ : /ボレアリスとエンバーと同じターン.*いっしょの勝ち/);
    // alone: the "first" sentence stays (it is true then)
    const solo = resultWords({ result: res('won', [{ path: 'science', nations: [0] }]), player: 0, need: 3, hold: 20, science: { need: 3 } }, t);
    assert.equal(solo.text, t.wonSci(3));
  }
});

test('nit-1: economy, exploration and castle ties too; a co-winner on another path the same turn is named', () => {
  for (const lang of ['en', 'ja']) {
    setLang(lang);
    const t = TEXT[lang], m = r => ({ result: r, player: 2, need: 3, hold: 20, science: { need: 3 } });
    const eco = resultWords(m(res('won', [{ path: 'economy', nations: [2, 5] }])), t);
    assert.equal(eco.text, t.wonEcoTie(lang === 'en' ? 'Fjordal' : 'フィヨルダル'));
    const exp = resultWords(m(res('won', [{ path: 'exploration', nations: [2, 3] }])), t);
    assert.equal(exp.text, t.wonExpTie(lang === 'en' ? 'Dunmar' : 'ダンマール', 65));   // (recs-lp45-46, Q-FL46-1 (b): the hold is said)
    const cas = resultWords(m(res('won', [{ path: 'territory', nations: [0, 2] }])), t);
    assert.equal(cas.text, t.wonTextTie(lang === 'en' ? 'Aster' : 'アステル', 3, 20));
    for (const x of [eco, exp, cas]) assert.doesNotMatch(x.text, /first|最初/);
    // the player won by science alone; Fjordal reached economy on the same turn: the player's line, then Fjordal's
    const two = resultWords(m(res('won', [{ path: 'science', nations: [2] }, { path: 'economy', nations: [5] }])), t);
    assert.deepEqual(two.paths, ['science']);
    assert.equal(two.text, `${t.wonSci(3)} ${t.alsoWon(lang === 'en' ? 'Fjordal' : 'フィヨルダル', t.pathName.economy)}`);
    // a loss is as before (the winners named)
    const lost = resultWords(m(res('lost', [{ path: 'science', nations: [1, 4] }])), t);
    assert.equal(lost.text, t.lostSci(lang === 'en' ? 'Borealis + Ember' : 'ボレアリスとエンバー', 3));
  }
  for (const k of ['wonSciTie', 'wonEcoTie', 'wonExpTie', 'wonTextTie', 'alsoWon']) assert.equal(typeof TEXT.en[k], 'function', `EN ${k}`), assert.equal(typeof TEXT.ja[k], 'function', `JA ${k}`);
  // no "AI" and no season in the new words
  for (const lang of ['en', 'ja']) for (const k of ['wonSciTie', 'wonEcoTie', 'wonExpTie', 'wonTextTie', 'alsoWon']) {
    const s = TEXT[lang][k]('X', 3, 20);
    assert.doesNotMatch(s, /\bAI\b|season|シーズン/i, `${lang} ${k}`);
  }
});

test('nit-2: the load cover goes once the page is ready, the camera rests and the layout has been still for COVER_STILL frames', () => {
  let s = null, n = 0;
  const step = f => { const o = coverStep(s, f); s = o.s; n++; return o.lift; };
  // not ready: never (before the latest time), however still
  for (let i = 0; i < 50; i++) assert.equal(step({ ready: false, moving: false, key: 'a', now: i * 16 }), false);
  // ready, but the camera travels / the layout changes: not yet
  s = null;
  for (let i = 0; i < 30; i++) assert.equal(step({ ready: true, moving: true, key: 'a', now: i * 16 }), false);
  for (let i = 0; i < 30; i++) assert.equal(step({ ready: true, moving: false, key: `k${i}`, now: 500 + i * 16 }), false);
  // still for COVER_STILL frames after the last change: goes
  let lifted = -1;
  for (let i = 0; i <= COVER_STILL + 1 && lifted < 0; i++) if (step({ ready: true, moving: false, key: 'rest', now: 1000 + i * 16 })) lifted = i;
  assert.equal(lifted, COVER_STILL);
  // at the latest after COVER_MAX_MS whatever stands
  s = null;
  assert.equal(step({ ready: false, moving: true, key: 'x', now: 0 }), false);
  assert.equal(step({ ready: false, moving: true, key: 'y', now: COVER_MAX_MS }), true);
  assert.ok(COVER_MAX_MS <= 10_000, 'a page that never settles is not hidden long');
});

test('nit-2: build.mjs writes the cover into the game page only, right after <body>, in the page language; the bundle takes it away', () => {
  const html = coverHtml();
  assert.match(html, new RegExp(`<div id="${COVER_ID}"[^>]*role="status"`));
  assert.ok(html.includes(coverWords('en')) && html.includes(JSON.stringify(coverWords('ja'))), 'EN in the markup, JA by the inline script');
  assert.match(html, /searchParams|URLSearchParams/); assert.match(html, /ps-lang/, 'the same saved choice lang.mjs reads');
  assert.doesNotMatch(html, /https?:\/\//, 'nothing off the host');
  assert.match(html, new RegExp(`animation:${COVER_ID}-off 0s ${COVER_MAX_MS + 1000}ms forwards}@keyframes ${COVER_ID}-off\\{to\\{visibility:hidden;pointer-events:none\\}\\}`), 'no script: the cover still goes by itself');
  assert.match(html, new RegExp(`#${COVER_ID}\\{[^}]*pointer-events:auto;`), 'while it stands the cover takes every tap: nothing unseen is pressed');
  assert.match(html, /setTimeout\(function\(\)\{var c=document\.getElementById\('demo-cover'\);if\(c\)c\.remove\(\);\},9000\)/, 'the inline script takes the cover away at the latest even if the bundle never runs');
  assert.doesNotMatch(html, /visibility:hidden\}<\/style>|data-demo-loading/, 'the page under the cover is not hidden (hud/insets.mjs skips hidden parts: the camera would frame late)');
  // the harnesses that load the page's shell without its scripts take the cover away with them
  for (const f of ['15-chip', '16-phone', '18-goal', '19-phone', '20-end', '21-paths']) assert.match(src(`../demo/test-gaps-${f}.mjs`), /\.replace\(\/<div id="demo-cover"/, f);
  assert.doesNotMatch(coverWords('en') + coverWords('ja'), /\bAI\b|season|シーズン/i);
  const b = src('../demo/build.mjs');
  assert.match(b, /import \{ coverHtml \} from '\.\/src\/loadcover\.mjs'/);
  assert.match(b, /const game = f === 'index\.html' && /, 'the game page only (not spectate / practice / council)');
  assert.match(b, /s\.replace\(\/\(<body\[\^>\]\*>\\n\)\/, \(m, b\) => b \+ coverHtml\(\)\)/);
  const app = src('../demo/src/page-app.mjs');
  assert.match(app, /const start = \(\) => \{ startLoadCover\(\{ FS: fstate\.FS \}\);/);
  // the browser check runs in CI for the phone, the PC and sideways
  const ci = src('../../.github/workflows/ci.yml');
  assert.match(ci, /node smoke-steady\.mjs --dir dist-pages [^\n]*--view 375x667,390x844,1440x900,667x375 --lang en,ja --pre-join/, 'and 390x844, where the overlays came after the cover (verify-pr408)');
  const st = src('../demo/smoke-steady.mjs');
  for (const k of ['S0 the first painted frame is the load cover', 'S0 from the cover\'s going, nothing moved', 'S4 all 6 banners show']) assert.ok(st.includes(k), k);
  // (verify-pr408 D-2: S0 and S1 watch the map's hit-placed overlays too — a hidden one counts as not shown)
  assert.match(st, /const HUD = \['#demo-trav-list', '#demo-rel-btn', '#demo-camps > \.demo-camp'\];/);
  assert.match(st, /getComputedStyle\(e\)\.visibility !== 'hidden' \? box\(e\) : '-'/);
  assert.match(st, /return hudState\(o\);\n  \};\n  const t00/, 'S0 (the load state) includes them');
  assert.match(st, /S\.start\(true\);\n    const t0 = performance\.now\(\);/, 'S1 (at rest) includes them');
});

test('verify-pr408 D-1: the placement hit tests look through the load cover (buttons and camp markers are placed under it, not after it)', () => {
  // stand-ins: the cover, its text, a page button and the map's canvas; elementsFromPoint is topmost first
  const cover = { id: COVER_ID, closest: q => (q === `#${COVER_ID}` ? cover : null) };
  const text = { id: `${COVER_ID}-text`, closest: q => (q === `#${COVER_ID}` ? cover : null) };
  const canvas = { id: '', tagName: 'CANVAS', closest: () => null }, card = { id: 'demo-goal', closest: () => null };
  assert.equal(inCover(cover), true); assert.equal(inCover(text), true, 'its own children too');
  assert.equal(inCover(canvas), false); assert.equal(inCover(null), false);
  const doc = stack => ({ elementsFromPoint: () => stack, elementFromPoint: () => stack[0] ?? null });
  assert.equal(topUnderCover(doc([text, cover, canvas]), 1, 1), canvas, 'under the cover: the map');
  assert.equal(topUnderCover(doc([text, cover, card, canvas]), 1, 1), card, 'a HUD card under the cover still counts');
  assert.equal(topUnderCover(doc([canvas]), 1, 1), canvas, 'no cover: as elementFromPoint');
  assert.equal(topUnderCover({ elementFromPoint: () => canvas }, 1, 1), canvas, 'no elementsFromPoint: elementFromPoint');
  let deep = 0; const counted = { elementFromPoint: () => canvas, elementsFromPoint: () => { deep++; return [canvas]; } };
  topUnderCover(counted, 1, 1); assert.equal(deep, 0, 'no cover on top: one elementFromPoint, no stack read (demo-overlay-perf)');
  assert.equal(topUnderCover({ elementFromPoint: () => cover }, 1, 1), null, 'the cover on top and no stack to look through: nothing');
  // the three callers: travelhud.mjs mapUnder (also used by relhud.mjs) and camphud.mjs place()
  const trav = src('../demo/src/travelhud.mjs'), camp = src('../demo/src/camphud.mjs');
  assert.match(trav, /import \{ inCover \} from '\.\/loadcover\.mjs';/);
  assert.match(trav, /const mine = e => inCover\(e\) \|\| own\.some\(/);
  assert.match(camp, /import \{ topUnderCover \} from '\.\/loadcover\.mjs';/);
  // (prep-503hit, Q-503HIT-3: the point is read through topUnderCover, and past a traveler's marker through topUnderLayers)
  assert.match(camp, /const top = map\.canvas && doc\.elementFromPoint \? topUnderCover\(doc, s\.x, s\.y - 8\) : null;/);
  assert.match(camp, /\(top\?\.closest\?\.\('#demo-travelers'\) \? topUnderLayers\(doc, s\.x, s\.y - 8, '#demo-travelers'\) : top\) !== map\.canvas\) continue;/);
  assert.doesNotMatch(camp, /doc\.elementFromPoint\(s\.x/, 'no hit test that stops at the cover is left');
});

test('nit-3: sideways (after "Continue sideways anyway"): one row of six banners, the confirm line beside its button', () => {
  const p = src('../demo/src/phonelayout.mjs');
  const block = p.slice(p.indexOf('fix-loop43'), p.indexOf('#demo-upright h2'));
  assert.match(block, /@media \$\{SIDEWAYS\}\{/);
  assert.match(block, /body\.dpl-sideways-ok \.banners\{grid-template-columns:repeat\(6,minmax\(0,1fr\)\)/);
  assert.match(block, /body\.dpl-sideways-ok \.nation-confirm\{grid-template-columns:minmax\(0,1fr\) minmax\(0,auto\)/);
  assert.match(block, /body\.dpl-sideways-ok \.nc-go \.nc-btn\{min-height:44px/, 'the start button keeps a 44 px target');
  // only sideways and only once the player chose to go on sideways: every rule of the block is under both
  for (const line of block.split('\n').filter(l => l.startsWith('body.'))) assert.match(line, /^body\.dpl-sideways-ok /, line);
});

test('LPT-10: the entry page hands the address\'s ?… and #… on to the game page (…/wylls/?tiles=off works)', async () => {
  const { forward, forwardScript, GAME_PAGE } = await import('../demo/src/rootpage.mjs');
  const go = (search, hash = '') => { let to = null; forward({ search, hash, replace: u => { to = u; } }); return to; };
  assert.equal(go('?tiles=off'), 'frontier/index.html?tiles=off');
  assert.equal(go('?lang=ja&tilefx=off', '#x'), 'frontier/index.html?lang=ja&tilefx=off#x');
  assert.equal(go(''), GAME_PAGE, 'a plain address opens the game as before');
  // the page carries that very function, called with the page's location, and it names nothing outside itself
  assert.equal(forwardScript(), `<script>(${forward})(location);</script>`);
  assert.match(String(forward), /^loc => loc\.replace\('frontier\/index\.html' \+ loc\.search \+ loc\.hash\)$/);
  const b = src('../demo/build.mjs');
  assert.match(b, /import \{ forwardScript \} from '\.\/src\/rootpage\.mjs'/);
  const root = /await writeFile\(join\(OUT, 'index\.html'\), `([\s\S]*?)`\);/.exec(b)?.[1];
  assert.ok(root, 'the root page of the build');
  assert.ok(root.includes('${forwardScript()}') && root.indexOf('${forwardScript()}') < root.indexOf('<meta name="description"'), 'in the head, before anything is fetched');
  // no scripts → the refresh still opens the game; and no bare refresh races the script (it dropped the query)
  assert.match(root, /<noscript><meta http-equiv="refresh" content="0; url=frontier\/index\.html"><\/noscript>/);
  assert.doesNotMatch(root.replace(/<noscript>[\s\S]*?<\/noscript>/, ''), /http-equiv="refresh"/);
});

// fix-trav-label-shift (CI smoke-steady S0 [390x844 en], 4 runs on 2026-12-13: "#demo-trav-list: 8,127,99x31 → 8,88,51x30;
// #demo-rel-btn moves" right after the cover went): the Travelers / Relations buttons were placed before the last plate
// stood (a great-work site's pin pushed out from under the goal card into the strip above it, where the buttons stand),
// nothing woke their placer for it, and the cover — which did not look at them — went; its own removal woke the placer.
const fakeEl = (rect, { cls = [], style = {}, due = false } = {}) => ({
  getClientRects: () => (rect ? [rect] : []), getBoundingClientRect: () => rect, style, _placeDue: due,
  classList: { contains: c => cls.includes(c) },
});
const fakeDoc = (els, plates = []) => ({ body: { dataset: {} }, getElementById: id => els[id] ?? null, querySelectorAll: sel => (sel === '#demo-castles > .demo-castle' ? plates : []) });
const rc = (left, top, width, height) => ({ left, top, width, height });

test('fix-trav-label-shift: the cover\'s frame key holds the Travelers / Relations buttons and the plates they step round', () => {
  assert.deepEqual([...PLACED_IDS], ['demo-trav-list', 'demo-rel-btn']);
  const cam = { drawn: { x: 0, y: 794, zoom: 0.0968 } };
  const base = { panel: fakeEl(rc(0, 227, 390, 559)), 'demo-goal': fakeEl(rc(8, 166, 310, 54)) };
  const key = (trav, rel, plates) => frameKey(fakeDoc({ ...base, 'demo-trav-list': trav, 'demo-rel-btn': rel }, plates), cam);
  const pin = fakeEl(null, { style: { left: '177px', top: '185px' } });
  // (CI's three states: the row above the card, the chip over Relations, the full words over Relations)
  const row = key(fakeEl(rc(8, 127, 99, 31), { cls: ['placed'] }), fakeEl(rc(115, 126, 122, 32), { cls: ['placed'] }), [pin]);
  const chip = key(fakeEl(rc(8, 88, 51, 30), { cls: ['placed', 'compact'] }), fakeEl(rc(8, 126, 122, 32), { cls: ['placed'] }), [pin]);
  const full = key(fakeEl(rc(8, 88, 99, 31), { cls: ['placed'] }), fakeEl(rc(8, 127, 122, 32), { cls: ['placed'] }), [pin]);
  assert.equal(new Set([row, chip, full]).size, 3, 'each arrangement is another frame: the still count starts again');
  assert.equal(full, key(fakeEl(rc(8, 88, 99, 31), { cls: ['placed'] }), fakeEl(rc(8, 127, 122, 32), { cls: ['placed'] }), [pin]), 'the same frame, the same key');
  // a button not placed yet (visibility: hidden until then) or not there is '-': its placing is a change
  const none = key(fakeEl(rc(8, 88, 99, 31)), null, [pin]);
  assert.match(none, /\|-\|-\|/);
  assert.notEqual(none, key(fakeEl(rc(8, 88, 99, 31), { cls: ['placed'] }), null, [pin]));
  // a plate that comes, goes or moves is a change (its own style: no layout read)
  assert.notEqual(full, key(fakeEl(rc(8, 88, 99, 31), { cls: ['placed'] }), fakeEl(rc(8, 127, 122, 32), { cls: ['placed'] }), []));
  assert.notEqual(full, key(fakeEl(rc(8, 88, 99, 31), { cls: ['placed'] }), fakeEl(rc(8, 127, 122, 32), { cls: ['placed'] }), [fakeEl(null, { style: { left: '177px', top: '186px' } })]));
  // a document with neither (the war page before its overlays, a unit test's stand-in): as before, no throw
  assert.equal(typeof frameKey({ body: { dataset: {} }, getElementById: () => null }, cam), 'string');
});

test('fix-trav-label-shift: a placement still owed keeps the cover (coverStep moving), and the cover goes once it is made', () => {
  const trav = fakeEl(rc(8, 127, 99, 31), { cls: ['placed'], due: true });
  const doc = fakeDoc({ 'demo-trav-list': trav });
  assert.equal(placeDue(doc), true);
  assert.equal(placeDue(fakeDoc({})), false);
  assert.equal(placeDue(null), false);
  let s = null, lifted = false;
  for (let i = 0; i < COVER_STILL + 5; i++) { const o = coverStep(s, { ready: true, moving: placeDue(doc), key: 'k', now: i * 16 }); s = o.s; lifted ||= o.lift; }
  assert.equal(lifted, false, 'still frames alone do not lift it while the buttons\' pass waits for its 200 ms');
  trav._placeDue = false;
  assert.equal(coverStep(s, { ready: true, moving: placeDue(doc), key: 'k', now: 400 }).lift, true);
});

test('fix-trav-label-shift: the page wires it — the watcher, the placer\'s mark, the plates\' wake', () => {
  const cover = src('../demo/src/loadcover.mjs');
  assert.ok(cover.includes("moving: !!cam?.moving || !!globalThis.__wyllsMap?.reachFly || placeDue(doc), key: frameKey(doc, cam), now: now() });"));
  const trav = src('../demo/src/travelhud.mjs');
  assert.ok(trav.includes("if (sizes === lastSizes && Date.now() - placedAt < 200) { list._placeDue = true; loop.wakeIn(200 - (Date.now() - placedAt)); return; }"));
  assert.ok(trav.includes("placedAt = Date.now(); lastSizes = sizes; list._placeDue = false;"));
  assert.ok(trav.includes("if (list.hidden) { list._placeDue = false; const rb = relBtn();"), 'no button, nothing owed');
  const rel = src('../demo/src/relhud.mjs');
  assert.ok(rel.includes("if (Date.now() - placedAt < 200) { btn._placeDue = true; loop.wakeIn(200 - (Date.now() - placedAt)); return; }\n    placedAt = Date.now(); btn._placeDue = false;"), 'the Relations button placed alone: the same mark');
  const goal = src('../demo/src/goalhud.mjs');
  assert.ok(goal.includes("const plates = out.filter(x => x.startsWith('<div class=\"demo-castle')).join('');\n    if (plates !== platesHtml) { platesHtml = plates; loop.wake(1); }"));
  // the caravans are no plates (on the road all game: no wake for them), the three plates are
  const made = [...goal.matchAll(/out\.push\(`<div class="(demo-[a-z]+)/g)].map(m => m[1]);
  assert.deepEqual([...new Set(made)].sort(), ['demo-caravan', 'demo-castle']);
  // and the check that caught it is unchanged: S0 judges the buttons from the first uncovered frame, 3000 ms
  const st = src('../demo/smoke-steady.mjs');
  assert.ok(st.includes("const HUD = ['#demo-trav-list', '#demo-rel-btn', '#demo-camps > .demo-camp'];"));
  assert.ok(st.includes('export const REST_MS = 4000, LOAD_MS = 3000,'));
});
