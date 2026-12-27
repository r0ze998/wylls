// fix-lp88 — loop-play88's small demo leftovers that need no new rule:
//   LP88-7  at 1000x800 the milestone card ("The first march", x 240–760, y 112–200) lay over the right half of the demo's
//           goal card (x 12–322) and its Fold button. LP87-9's family (milestone vs turn banner). While the goal card
//           stands on a wide window the milestone takes the free width right of it (demo/src/goalhud.mjs CSS), 12 px
//           clear, narrower when the window leaves less than 520 px, centred again where the centred card is clear.
//   D-merge-train-13 (#688 x #685)  at the turn the result is judged the turn's banner does not play (#685 `ended`), but
//           the standing milestone still got the banner's 1.9 s back (app.mjs ringToll → mileTollBack). The time back is
//           now asked when the banner would start, with the banner's own condition.
// Key-free: no browser, no network, no key.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = p => readFileSync(new URL(p, import.meta.url), 'utf8');
// (read from the source, not imported: fx/stage.mjs's closure is the whole effects layer)
const TOLL_BANNER_AT = Number(/\nexport const TOLL_BANNER_AT = ([\d.]+);\n/.exec(read('../../permutation-server/web/frontier/fx/stage.mjs'))?.[1]);
const GOAL = read('../demo/src/goalhud.mjs'), APP = read('../../permutation-server/web/frontier/app.mjs'), CSS = read('../../permutation-server/web/frontier/frontier.css');

test('LP88-7: the goal card and the milestone are where the rule assumes (card x 12–322, milestone 520 px centred)', () => {
  assert.match(GOAL, /\n#demo-goal\{position:fixed;left:12px;top:112px;z-index:21;width:310px;/);
  assert.match(CSS, /\n\.mile-banner \{ position: fixed; z-index: 65; top: calc\(var\(--strip\) \+ var\(--dial\) - 24px\); left: 50%; transform: translateX\(-50%\); width: min\(520px, calc\(100vw - 24px\)\);/);
  // a phone's milestone stands at the sheet's head (frontier.css, max-width 759px): the rule is for wide windows only
  assert.match(CSS, /\n  #mile-banner \{ top: auto; bottom: var\(--foot, calc\(var\(--tabs\) \+ var\(--peek\) \+ 8px\)\); width: calc\(100vw - 16px\); \}/);
});

test('LP88-7: the goal card is in the bottom-left corner on a wide screen, so the milestone stays centred at the top', () => {
  // (corner-hud, owner r0ze 2026-12-18) the card no longer shares the milestone's band. The dodge that
  // pushed the milestone right of a top-left card is gone; the centred rule is the one that shows.
  assert.match(GOAL, /@media \(min-width:760px\)\{body:not\(\.dpl-sideways-ok\) #demo-goal\{top:auto;bottom:var\(--dg-corner-bottom,168px\);max-height:min\(40vh,360px\)\}/);
  assert.doesNotMatch(GOAL, /mile-banner\{left:max\(50%/);
  const m = /\.mile-banner \{ position: fixed; z-index: 65; top: calc\(var\(--strip\) \+ var\(--dial\) - 24px\); left: 50%; transform: translateX\(-50%\); width: min\(520px, calc\(100vw - 24px\)\);/.exec(CSS);
  assert.ok(m, 'the centred milestone rule is still the wide-screen rule');
  const box = vw => { const w = Math.min(520, vw - 24); return { left: vw / 2 - w / 2, right: vw / 2 + w / 2, w }; };
  for (const vw of [760, 800, 900, 1000, 1024, 1100, 1187, 1188, 1280, 1440, 1920]) {
    const b = box(vw);
    assert.ok(b.left >= 12, `${vw}: milestone starts at ${b.left}`);
    assert.ok(b.right <= vw - 12, `${vw}: milestone ends at ${b.right}`);
    assert.ok(b.w >= 400, `${vw}: milestone is ${b.w} px wide`);
  }
  // centred at every width: the card is in the corner, not beside this band
  assert.deepEqual(box(1000), { left: 240, right: 760, w: 520 });
  assert.deepEqual(box(1024), { left: 252, right: 772, w: 520 });
  assert.deepEqual(box(1280), { left: 380, right: 900, w: 520 });
  assert.deepEqual(box(1440), { left: 460, right: 980, w: 520 });
  // a wide document still hides the card; the corner rule is the wide-screen place
  assert.match(GOAL, /body\[data-doc="wide"\] #demo-goal\{visibility:hidden\}/);
  assert.match(GOAL, /#demo-goal\.dg-auto-fold \.dg-body,#demo-goal\.dg-off\{display:none\}/);
});

test('a phone\'s milestone stands above what is there: the sheet, else the bar, else the tabs — and never leaves the screen', () => {
  // the page's own functions, run with boxes [top, height] in place of a page. A village or a host in hand puts the sheet away
  // (frontier.css `display: none`: a box of zeros), and the notice stood above the TOP of the screen: read by nobody
  const text = name => { const from = APP.indexOf(`\nfunction ${name}() {`), code = from < 0 ? '' : APP.slice(from, APP.indexOf('\n}\n', from) + 2); assert.ok(code.length < 4000, `app.mjs ${name}`); return code; };
  assert.ok(text('showMilestone') && text('measureHand'), 'app.mjs showMilestone, measureHand');
  const placed = (screen, own, boxes, grown) => {
    const style = {}, body = { style: { getPropertyValue: () => '', setProperty() {} } }, now = { ...boxes };
    const box = id => ({ id, get hidden() { return !now[id]; }, get offsetHeight() { return now[id]?.[1] ?? 0; }, getBoundingClientRect: () => { const [top, height] = now[id] ?? [0, 0]; return { top, height, bottom: top + height, left: 0 }; } });
    const line = { id: 'mile-banner', hidden: true, offsetHeight: own, style: { setProperty: (k, v) => { style[k] = v; } } };
    const page = { document: { querySelector: () => null, body }, innerHeight: screen };
    const env = { _G: page, $: id => (id === 'mile-banner' ? line : box(id)), phone: () => true, FS: { mileQueue: [{ id: 'first-host' }] }, mileShown: new Set(), milestones: { renderBanner: () => '', BANNER_MS: 7000 }, handEl: box('hand'),
      setHtml() {}, publishNoGo() {}, closeMilestone() {}, setTimeout: () => 1, MILE_PHONE_MS: 4200, TOLL_BANNER_AT, TOLL_BANNER_SECS: 1.6, TOLL_MS: 1900, mileTimer: null, mileNow: null, mileAt: 0, mileEnd: 0 };
    const where = () => { const foot = screen - parseFloat(style['--foot']); return { top: foot - own, foot }; };   // (the notice's lower edge: `bottom: var(--foot)`)
    const { show, measure } = new Function('env', `with (env) { ${['showMilestone', 'placeMilestone', 'measureHand'].map(text).join('\n')}\n return { show: showMilestone, measure: measureHand }; }`)(env);
    show(); assert.equal(line.hidden, false);
    if (grown) { Object.assign(now, grown); measure(); }
    return where();
  };
  // (390x844, as the page stands: the sheet at its head, the village's bar, a card of it, the tabs; the first host's line is 156 px high)
  const tabs = [785, 59], sheet = [639, 147], hand = [556, 230];
  assert.deepEqual(placed(844, 156, { panel: sheet, tabs }), { top: 475, foot: 631 }, 'the sheet: 8 px above it, as before');
  assert.deepEqual(placed(844, 156, { hand, tabs }), { top: 392, foot: 548 }, 'the sheet away for a village in hand: above its bar');
  assert.deepEqual(placed(844, 156, { hand: [594, 192], tabs }, { hand }), { top: 392, foot: 548 }, 'the bar grows after the line came (its words change at the same toll): the line goes up with it');
  assert.deepEqual(placed(844, 156, { 'hand-pop': [104, 452], hand, tabs }), { top: 621, foot: 777 }, 'a card of the bar open: over the bar, the card stays whole');
  assert.deepEqual(placed(375, 110, { 'hand-pop': [244, 73], tabs: [316, 59] }), { top: 126, foot: 236 }, 'a phone held sideways, the bar folded for a pick on the map: above the pick\'s strip');
  assert.deepEqual(placed(844, 156, { tabs }), { top: 621, foot: 777 }, 'neither: above the tabs');
  assert.deepEqual(placed(640, 152, { panel: [90, 492], tabs: [581, 59] }), { top: 8, foot: 160 }, 'a sheet at its full height: from the top of the screen down');
});

test('D-merge-train-13: the milestone gets the banner\'s time back only when the banner really starts (not at the result\'s turn)', () => {
  const bell = APP.indexOf("    fxEmit('bell', { turn: bell, home:");
  const line = '    if (tollBanner(FS) && !quiet) setTimeout(() => { if (tollBanner(FS) && !demoEnded(FS)) mileTollBack(); }, Math.round(TOLL_BANNER_AT * 1000));';
  const back = APP.indexOf(line, bell);
  assert.ok(bell > 0 && back > bell && back - bell < 400, `${bell} ${back}`);
  assert.ok(!APP.includes('if (tollBanner(FS) && !quiet) mileTollBack();'), 'no time back at the toll itself');
  // the same moment and the same question as the banner's own `ended` (fx/stage.mjs playToll: delay TOLL_BANNER_AT, gone: ended)
  assert.match(APP, /ended: \(\) => !tollBanner\(FS\) \|\| !!demoEnded\(FS\) \}\);/);
  assert.equal(TOLL_BANNER_AT, 0.3);
  const ST = read('../../permutation-server/web/frontier/fx/stage.mjs');
  assert.match(ST, /delay: TOLL_BANNER_AT \+ Math\.max\(0, wait\), seed, gone: typeof ended === 'function' \? ended : null \}\);/);
  // mileTollBack itself is as verify-pr688 left it: nothing when no milestone stands
  const fn = APP.slice(APP.indexOf('\nfunction mileTollBack() {'), APP.indexOf('\n}\n', APP.indexOf('\nfunction mileTollBack() {')) + 3);
  assert.ok(fn.includes('if (!mileTimer) return;') && fn.includes('mileEnd += TOLL_MS;'), fn);
});

test('D-merge-train-13: behaviour of the line — a result that comes between the toll and the banner gives nothing back', async () => {
  // the line word for word in the page, and the same line here with the page's names handed in
  const LINE = 'if (tollBanner(FS) && !quiet) setTimeout(() => { if (tollBanner(FS) && !demoEnded(FS)) mileTollBack(); }, Math.round(TOLL_BANNER_AT * 1000));';
  assert.ok(APP.includes(`\n    ${LINE}`));
  const mirror = (FS, quiet, tollBanner, demoEnded, mileTollBack) => { if (tollBanner(FS) && !quiet) setTimeout(() => { if (tollBanner(FS) && !demoEnded(FS)) mileTollBack(); }, Math.round(TOLL_BANNER_AT * 1000)); };
  assert.ok(String(mirror).includes(LINE), 'the copy run here is the page\'s line');
  const run = async ({ endAfter = null, screenAfter = null, quiet = false }) => {
    const FS = { land: { stage: 'play' }, sample: { demo: true } };
    let back = 0;
    const tollBanner = F => F?.land?.stage !== 'none' && F?.resultScreen !== true, demoEnded = F => F.demoEnded?.state ?? null, mileTollBack = () => { back++; };
    mirror(FS, quiet, tollBanner, demoEnded, mileTollBack);
    if (endAfter !== null) setTimeout(() => { FS.demoEnded = { state: 'lost', bell: 152 }; }, endAfter);
    if (screenAfter !== null) setTimeout(() => { FS.resultScreen = true; }, screenAfter);
    await new Promise(r => setTimeout(r, 450));
    return back;
  };
  assert.equal(await run({}), 1, 'an ordinary turn: the banner plays, the time comes back once');
  assert.equal(await run({ endAfter: 60 }), 0, 'the result 60 ms after the toll (LP86-5): no banner, no time back');
  assert.equal(await run({ endAfter: 170 }), 0, 'the result 170 ms after the toll');
  assert.equal(await run({ screenAfter: 100 }), 0, 'the result screen up before the banner');
  assert.equal(await run({ quiet: true }), 0, 'after the result (quiet tolls): never');
});
