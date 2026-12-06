// fix-bi3 — owner answers r0ze 2026-12-06 11:55 (inbox 2026-12-06-1155-r0ze-bi3-vpr531.md), on PR #533 (bld-impl-3):
//   Q-BI3-1 (a)      the goal card's science start button in a world with buildings on tiles — where it builds a Library
//                    on the best tile at once — says so: "Build a Library (best tile)" / 「書庫を建てる（いちばん良いマスに）」,
//                    as the "While you wait" quick buttons (Q-BLD3-4 a); elsewhere (it opens the cards) as before
//   Q-VPR531-1 (a)   a short screen (a phone held sideways) while a building's tile is picked: the Village bar folds, the
//                    lit tiles are framed between the row under the top bar and the chip row, the notices are held; the
//                    bar comes back with the pick's end, and the click that follows a tap on a lit tile is dropped
// The browser check is demo/fix-bi3-check.mjs (667x375, 667x360, 740x360, 844x390, 390x844, 1440x900 keyboard/mouse).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { setLang } from '../../permutation-server/web/lang.mjs';
import * as H from '../demo/src/goalhud.mjs';
import { buildPickShort } from '../demo/src/phonelayout.mjs';
import { hudInsets } from '../../permutation-server/web/frontier/hud/insets.mjs';

const src = f => readFileSync(new URL(f, import.meta.url), 'utf8');
const sci = { started: true, known: 0, techs: [{ id: 0, pledged: 0 }] };

// ------------------------------------------------------------------ Q-BI3-1 (a)
test('Q-BI3-1 (a): the science start button says "(best tile)" in a world with buildings on tiles; as before elsewhere (EN/JA)', () => {
  for (const [l, best, plain] of [['en', 'Build a Library (best tile)', 'Build a Library'], ['ja', '書庫を建てる（いちばん良いマスに）', '書庫を建てる']]) {
    setLang(l);
    const t = H.TEXT[l];
    assert.equal(t.sciStartGoBest, best, l);
    assert.equal(t.sciStartGo, plain, `${l}: the cards' opener keeps its name`);
    const on = H.startRow('science', sci, t, false, true), off = H.startRow('science', sci, t, false);
    assert.match(on, new RegExp(`data-dg-start-go="science" data-item="5">${best.replace(/[()（）]/g, '\\$&')}</button>`), `${l}: plots`);
    assert.match(off, new RegExp(`data-dg-start-go="science" data-item="5">${plain}</button>`), `${l}: no plots`);
    // the great work's names two buildings and still opens the cards: unchanged either way
    assert.equal(H.startRow('economy', { started: true, share: 0, onRoad: 0, recent: [] }, t, false, true), H.startRow('economy', { started: true, share: 0, onRoad: 0, recent: [] }, t, false));
  }
  setLang('en');
  // the card passes the world's flag (hud/plots.mjs plotsOn: the record says plots, the /h/me record carries them)
  const g = src('../demo/src/goalhud.mjs');
  assert.match(g, /\$\{startRow\('science', sm, t, !!m\.result, plots\)\}/);
  assert.match(g, /dipBusy, dipSaid, plots: plotsOn\(FS\) \}\);/);
  assert.match(g, /import \{ plotsOn \} from '\.\.\/\.\.\/\.\.\/permutation-server\/web\/frontier\/hud\/plots\.mjs';/);
  // the press is still the best-tile build (Q-BLD-11), so the name is true
  assert.match(src('../../permutation-server/web/frontier/app.mjs'), /if \(plotsOn\(FS\) && isPlotItem\(Number\(d\?\.item\)\)\) return buildOnBest\(Number\(d\.item\)\);/);
});

// ------------------------------------------------------------------ Q-VPR531-1 (a): a fake page
const box = (top, bottom, left = 0, right = 667) => ({ top, bottom, left, right, width: right - left, height: bottom - top });
function page({ w = 667, h = 375, pick = 'build', goal = box(98, 128, 58, 572), tag = box(66, 96, 58, 290), feed = [] } = {}) {
  const el = (r, extra = {}) => ({ hidden: false, dataset: {}, getBoundingClientRect: () => r, ...extra });
  const ids = {
    'frontier-map': el(box(0, h, 0, w)), topbar: el(box(0, 50, 0, w)),
    'hand-pop': el(box(h - 125, h - 58, 0, w), { dataset: { mode: 'card', pop: 'build', pick } }),
    'demo-goal': goal && el(goal), 'sample-tag': tag && el(tag),
  };
  const dock = el(box(h - 58, h, 0, w)), notices = feed.map(r => el(r));
  return { defaultView: { innerWidth: w, innerHeight: h, getComputedStyle: () => ({ display: 'block', visibility: 'visible', position: 'fixed' }) },
    getElementById: id => ids[id] ?? null, querySelector: s => (s === 'nav.tabs' ? dock : s.startsWith('#hand-pop[data-pick="build"]') && pick === 'build' ? ids['hand-pop'] : null),
    querySelectorAll: s => (s === '#feed > *' ? notices : []) };
}

test('Q-VPR531-1 (a): sideways, a building\'s pick counts the demo tag, the folded goal card and the notices as covering the top', () => {
  // 667x375 (the owner's evidence size): the goal pill's foot is the top of the free part; the chip row its foot
  assert.deepEqual(hudInsets(page()), { top: 128, right: 0, bottom: 125, left: 0 });
  // 667x360, 740x360: the same rule
  assert.equal(hudInsets(page({ h: 360 })).top, 128);
  assert.equal(hudInsets(page({ w: 740, h: 360, goal: box(98, 128, 58, 640) })).top, 128);
  // 844x390 (the sheet-less layout, wider than 760): the demo tag and goal card counted too — narrow ones, not half the map
  assert.equal(hudInsets(page({ w: 844, h: 390, goal: box(105, 133, 258, 830), tag: box(66, 96, 250, 336) })).top, 133);
  // a notice there: under it, but at least 96 px stay free above the chip row
  assert.equal(hudInsets(page({ feed: [box(130, 300, 100, 560)] })).top, 375 - 125 - 96);
  // no pick: only the top bar (as before)
  assert.equal(hudInsets(page({ pick: '' })).top, 50);
  // a tall screen (a desktop, 1440x900): unchanged — the narrow tag and goal card are not counted
  assert.equal(hudInsets(page({ w: 1440, h: 900, goal: box(98, 128, 400, 900), tag: box(66, 96, 400, 600) })).top, 50);
});

test('Q-VPR531-1 (a): the notices are held during a sideways pick only (as while a march is composed, Q-LP37-5 a)', () => {
  assert.equal(buildPickShort(page()), true);
  assert.equal(buildPickShort(page({ h: 360 })), true);
  assert.equal(buildPickShort(page({ w: 844, h: 390 })), true);
  assert.equal(buildPickShort(page({ pick: '' })), false, 'no pick');
  assert.equal(buildPickShort(page({ w: 390, h: 844 })), false, 'upright: the notices stay (Q-LP66-4 frames under them)');
  assert.equal(buildPickShort(page({ w: 1440, h: 900 })), false, 'a desktop');
  const pl = src('../demo/src/phonelayout.mjs');
  assert.match(pl, /holdNotices\(feed, !!doc\.getElementById\('mc-title'\) \|\| buildPickShort\(doc\)\);/);
  assert.match(pl, /card\.classList\.remove\('dpl-cap'\); holdNotices\(feed, buildPickShort\(doc\)\); return; \}/, 'the wide sideways layout (>= 760 px) too');
});

test('Q-VPR531-1 (a): the Village bar (and the tucked dock strip >= 760 px) fold on a short screen while the pick stands; upright and desktop keep them', () => {
  const css = src('../../permutation-server/web/frontier/frontier.css');
  const short = css.indexOf('@media (max-height: 500px) {\n  #hand-pop[data-pick="build"] { flex-wrap: nowrap; }');
  assert.ok(short > 0);
  const block = css.slice(short, css.indexOf('\n}\n', short));
  assert.match(block, /body\[data-pick-fold="build"\] #hand \{ display: none; \}/);
  assert.match(css, /@media \(max-height: 500px\) and \(min-width: 760px\) \{\n  body\[data-pick-fold="build"\] \.tabs \{ display: none; \}\n\}/);
  assert.equal([...css.matchAll(/body\[data-pick-fold/g)].length, 2, 'nowhere else: upright and desktop keep the bar');
  const app = src('../../permutation-server/web/frontier/app.mjs');
  // the body says it while the pick's chip row stands, and stops saying it with the pick (and when the hand goes)
  assert.match(app, /if \(\(handPopEl\.dataset\.pick \?\? ''\) !== pk\) handPopEl\.dataset\.pick = pk; pickFold\(pk === 'build'\); \}/);
  assert.match(app, /if \(!handPopEl\.hidden\) handPopEl\.hidden = true;\n    pickFold\(false\);/);
  assert.match(app, /if \(on\) body\.dataset\.pickFold = 'build'; else delete body\.dataset\.pickFold;\n  measureHand\(\); mapRef\?\.tick\?\.\(\); publishNoGo\(\);/);
});

test('Q-VPR531-1 (a): the click that follows a tap on a lit tile is dropped once (it landed on the bar come back under the finger)', () => {
  const app = src('../../permutation-server/web/frontier/app.mjs');
  assert.match(app, /if \(FS\.buildPick\?\.token !== token\) return null;\n  if \(r\) dropGhostClick\(\);/);
  const fn = app.slice(app.indexOf('function dropGhostClick('), app.indexOf('\n}\n', app.indexOf('function dropGhostClick(')) + 2);
  // run it on a fake document: one click outside the map within the window is dropped; the next goes through
  const ls = new Map(), timers = [];
  const doc = { addEventListener: (t, f) => ls.set(f, t), removeEventListener: (t, f) => ls.delete(f) };
  const drop = new Function('GHOST_CLICK_MS', 'setTimeout', `${fn}; return dropGhostClick;`)(450, (f, ms) => timers.push([f, ms]));
  drop(doc);
  assert.equal(ls.size, 1);
  const ev = (id) => { const e = { target: { id }, stopped: false, prevented: false, preventDefault() { this.prevented = true; }, stopPropagation() { this.stopped = true; } }; for (const f of [...ls.keys()]) f(e); return e; };
  const ghost = ev('hand');
  assert.ok(ghost.prevented && ghost.stopped, 'the ghost click on the bar is dropped');
  assert.equal(ls.size, 0, 'once only');
  const next = ev('hand');
  assert.ok(!next.prevented && !next.stopped, 'the next press is the player\'s');
  drop(doc);
  const onMap = ev('frontier-map');
  assert.ok(!onMap.prevented, 'a click on the map itself is not touched');
  assert.equal(timers[0][1], 450, 'and the listener goes after 450 ms in any case');
});
