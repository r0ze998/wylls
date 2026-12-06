// test-gaps-25 (#408 fix-loop43 + fix-408b, verify-pr408b): what PR CI did not hold.
//   - verify-pr408b N-4: relhud.mjs's own hit test was pinned only through travelhud.mjs's source — a relhud-local copy of
//     the old mapUnder passed the node tests; and mapUnder itself was pinned by its source text, never run with a cover in
//     the stack. Here mapUnder runs on stacks with the cover, and no file of the demo hits the map but through the two
//     cover-aware helpers (travelhud mapUnder, loadcover topUnderCover).
//   - nit-1 tie wording beyond the one 3-nation science tie: a 3-nation tie with two more winners on two other paths the
//     same turn (named once, in nation order, paths in the record's order), a 6-nation tie, a player on two paths with one
//     shared, a co-winner on two paths named once — EN and JA, never "first" when shared.
//   - the browser checks this file's partner runs in CI: demo/test-gaps-25-cover.mjs (the cover held up: overlays placed
//     under it, taps never reach the page, the same taps reach it without the cover) and smoke-steady.mjs S4's sideways
//     additions (one row, inside the width, no scroll, banners and the start button take a tap).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { TEXT, resultWords } from '../demo/src/goalhud.mjs';
import { setLang } from '../../permutation-server/web/lang.mjs';
import { mapUnder } from '../demo/src/travelhud.mjs';
import { COVER_ID } from '../demo/src/loadcover.mjs';

const src = f => readFileSync(new URL(f, import.meta.url), 'utf8');
const res = (state, paths) => ({ state, bell: 144, nations: [...new Set(paths.flatMap(p => p.nations))].sort((a, b) => a - b), paths });
const m = (player, r) => ({ result: r, player, need: 3, hold: 20, science: { need: 3 } });
// a nation's display name in `t`, read back from the page's own loss sentence (no second name table here)
const nameOf = (n, t) => { const [a, b] = t.lostSci('\u0001', 3).split('\u0001'); const s = resultWords(m((n + 1) % 6, res('lost', [{ path: 'science', nations: [n] }])), t).text; return s.slice(a.length, s.length - b.length); };
// (fix-loop60, loop-play60 nit-2: co-winners are joined as the race line joins them — " + " in EN, 「と」 in JA)
const names = (ns, t) => t.raceWith(ns.map(n => nameOf(n, t)));

test('nit-1: a 3-nation science tie with two more winners on two other paths: one shared-win sentence, then one "also won" naming each once', () => {
  for (const lang of ['en', 'ja']) {
    setLang(lang);
    const t = TEXT[lang];
    // Aster (0) ties science with Borealis (1) and Ember (4); Fjordal (5) economy and Dunmar (3) exploration the same turn
    const w = resultWords(m(0, res('won', [{ path: 'science', nations: [0, 1, 4] }, { path: 'economy', nations: [5] }, { path: 'exploration', nations: [3] }])), t);
    assert.deepEqual(w.paths, ['science']);
    assert.equal(w.text, `${t.wonSciTie(names([1, 4], t), 3)} ${t.alsoWon(names([3, 5], t), `${t.pathName.economy} + ${t.pathName.exploration}`)}`);
    assert.doesNotMatch(w.text, /first|最初/);
    assert.equal(w.line, t.pathLine(t.pathName.science), 'the path line names the player\'s own path only');
    // a co-winner who also won another path is named once (in the shared sentence), and that path is not "also won"
    const once = resultWords(m(0, res('won', [{ path: 'science', nations: [0, 1] }, { path: 'economy', nations: [1] }])), t);
    assert.equal(once.text, t.wonSciTie(names([1], t), 3));
    assert.equal(once.text.split(nameOf(1, t)).length - 1, 1, 'Borealis once');
  }
});

test('nit-1: a 6-nation tie names the five others; a player on two paths with one shared says "first" only for its own path', () => {
  for (const lang of ['en', 'ja']) {
    setLang(lang);
    const t = TEXT[lang];
    const all = resultWords(m(2, res('won', [{ path: 'territory', nations: [0, 1, 2, 3, 4, 5] }])), t);
    assert.equal(all.text, t.wonTextTie(names([0, 1, 3, 4, 5], t), 3, 20));
    assert.doesNotMatch(all.text, /first|最初/);
    // science alone (true: "first"), economy shared with Cinder: both sentences, in the record's order, no "also won"
    const two = resultWords(m(0, res('won', [{ path: 'science', nations: [0] }, { path: 'economy', nations: [0, 2] }])), t);
    assert.deepEqual(two.paths, ['science', 'economy']);
    assert.equal(two.text, `${t.wonSci(3)} ${t.wonEcoTie(names([2], t))}`);
    // exploration shared, castles shared with a different nation: each sentence names its own co-winners
    const ex = resultWords(m(3, res('won', [{ path: 'exploration', nations: [3, 4] }, { path: 'territory', nations: [1, 3] }])), t);
    assert.equal(ex.text, `${t.wonExpTie(names([4], t), 65)} ${t.wonTextTie(names([1], t), 3, 20)}`);   // (recs-lp45-46, Q-FL46-1 (b): the hold is said)
    // the loss side is the same as before (no shared-win words for the loser)
    const lost = resultWords(m(2, res('lost', [{ path: 'science', nations: [0, 1, 4] }, { path: 'economy', nations: [5] }])), t);
    assert.equal(lost.text, `${t.lostSci(names([0, 1, 4], t), 3)} ${t.lostEco(names([5], t))}`);
    assert.doesNotMatch(lost.text, /shared|いっしょ/);
  }
});

test('nit-1: the shared-win sentences are the ones the docs promise (EN "a shared win", JA 「いっしょの勝ち」), never "first"', () => {
  for (const k of ['wonSciTie', 'wonEcoTie', 'wonExpTie', 'wonTextTie']) {
    const en = TEXT.en[k]('X', 3, 20), ja = TEXT.ja[k]('X', 3, 20);
    assert.match(en, /on the same turn as X/, `EN ${k}`); assert.match(en, /a shared win\.$/, `EN ${k}`); assert.doesNotMatch(en, /first/i, `EN ${k}`);
    assert.match(ja, /Xと同じターンに/, `JA ${k}`); assert.match(ja, /同点で、いっしょの勝ちです。$/, `JA ${k}`); assert.doesNotMatch(ja, /最初/, `JA ${k}`);
  }
  const doc = src('../../docs/frontier/PLAY-DEMO.md'), docJa = src('../../docs/frontier/PLAY-DEMO.ja.md');
  assert.match(doc, /a shared win/); assert.match(docJa, /いっしょの勝ち/);
});

test('verify-pr408b N-4: mapUnder looks through the load cover (run on stacks, not only its source)', () => {
  const cover = { id: COVER_ID, closest: q => (q === `#${COVER_ID}` ? cover : null) };
  const coverText = { id: `${COVER_ID}-text`, closest: q => (q === `#${COVER_ID}` ? cover : null) };
  const canvas = { id: '', tagName: 'CANVAS', closest: () => null }, card = { id: 'demo-goal', closest: () => null };
  const btn = { id: 'demo-rel-btn', closest: () => null, contains: e => e === btn || e === btnSvg }, btnSvg = { id: '', tagName: 'svg', closest: () => null };
  const isMap = e => e === canvas;
  assert.equal(mapUnder([coverText, cover, canvas], isMap), true, 'the cover (and its text) over the map: the map');
  assert.equal(mapUnder([cover, btnSvg, btn, canvas], isMap, btn), true, 'the cover over the button over the map: the map');
  assert.equal(mapUnder([cover, card, canvas], isMap, btn), false, 'a card under the cover still takes the place');
  assert.equal(mapUnder([canvas], isMap), true, 'no cover: as before');
  assert.equal(mapUnder([cover], isMap), false, 'the cover alone is not the map');
});

test('verify-pr408b N-4: no demo hit test stops at the cover — every stack read goes through mapUnder, every point read through topUnderCover', () => {
  const dir = new URL('../demo/src/', import.meta.url);
  const files = readdirSync(dir).filter(f => f.endsWith('.mjs'));
  const seen = [];
  for (const f of files) {
    const s = src(`../demo/src/${f}`);
    if (f === 'loadcover.mjs') continue; // the helpers themselves
    // elementsFromPoint only as the first argument of mapUnder(…)
    for (const x of s.matchAll(/elementsFromPoint\(/g)) {
      const before = s.slice(Math.max(0, x.index - 40), x.index);
      assert.match(before, /mapUnder\((?:doc|document)\.$/, `${f}: elementsFromPoint outside mapUnder: …${before}elementsFromPoint(`);
      seen.push(f);
    }
    // elementFromPoint never called (only tested for presence: `doc.elementFromPoint &&`)
    for (const x of s.matchAll(/elementFromPoint\b(.)/g)) assert.notEqual(x[1], '(', `${f}: a bare elementFromPoint( call stops at the cover — use loadcover.mjs topUnderCover`);
    // no local mapUnder: the one cover-aware copy is travelhud.mjs's
    if (f !== 'travelhud.mjs') assert.doesNotMatch(s, /(?:function\s+mapUnder|(?:const|let|var)\s+mapUnder\s*=)/, `${f} defines its own mapUnder`);
  }
  assert.ok(seen.includes('travelhud.mjs') && seen.includes('relhud.mjs'), `the Travelers and Relations hit tests were found (${[...new Set(seen)]})`);
  assert.match(src('../demo/src/relhud.mjs'), /import \{ mapUnder, pickSlot \} from '\.\/travelhud\.mjs';/, 'relhud.mjs uses travelhud.mjs\'s mapUnder');
  assert.match(src('../demo/src/camphud.mjs'), /topUnderCover\(doc, /, 'camphud.mjs reads the point through topUnderCover');
});

test('test-gaps-25: CI runs the held-cover browser check and the sideways S4 additions', () => {
  const ci = src('../../.github/workflows/ci.yml');
  assert.match(ci, /\n {8}run: node test-gaps-25-cover\.mjs --dir dist-pages --origin "\$ORIGIN" --prefix "\$BASE" --view 375x667,390x844,667x375,1440x900 --lang en,ja\n/);
  const h = src('../demo/test-gaps-25-cover.mjs');
  // the cover is the build's own, held only by switching its lift off (not restyled: its pointer-events stay the build's)
  assert.match(h, /c\.dataset\.watched = '1';/); assert.match(h, /c\.remove = \(\) => \{\};/); assert.match(h, /c\.style\.animation = 'none';/);
  assert.doesNotMatch(h, /pointerEvents|pointer-events\s*:/, 'the harness never touches the cover\'s pointer-events');
  // (A is relative — CI's Linux fonts leave 390x844 EN no slot, cover or not — but cannot pass on hidden: each overlay is
  //  placed under the cover in at least one run, and none shows only after the cover goes)
  for (const k of ["check(!later[k] || placed[k], `A ${what[k]}", 'was placed under the cover in ${n} of ${placedRuns.length} run(s) with a slot (at least one)',
    "trav: 'the Travelers button (travelhud.mjs mapUnder looks through the cover)'", "rel: 'the Relations button (relhud.mjs, the same mapUnder)'", "camp: 'the camp markers (camphud.mjs topUnderCover)'",
    'B every input event landed on the cover', 'B no nation was chosen', 'B the map\'s camera did not move', 'C without the cover, a tap on the nation banner chooses it',
    'C without the cover, the same tap on the Travelers button opens its panel', 'C without the cover, the same tap on "Continue sideways anyway" goes on sideways']) assert.ok(h.includes(k), k);
  const st = src('../demo/smoke-steady.mjs');
  for (const k of ['S4 the 6 banners stand in one row', 'S4 every banner and the start button are inside the screen', 'S4 nothing in the sheet is scrolled', 'S4 a tap at each banner\'s centre hits that banner', 'S4 a tap at the start button\'s centre hits it']) assert.ok(st.includes(k), k);
});
