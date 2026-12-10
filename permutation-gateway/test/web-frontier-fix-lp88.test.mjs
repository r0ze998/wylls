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

test('LP88-7: while the goal card stands on a wide window the milestone takes the free width right of it', () => {
  const m = /@media \(min-width:760px\)\{body:not\(\[data-doc="wide"\]\):has\(#demo-goal:not\(\.dg-off\)\) \.mile-banner\{left:max\(50%,calc\((\d+)px \+ min\((\d+)px,100vw - (\d+)px\)\/2\)\);width:min\((\d+)px,calc\(100vw - (\d+)px\)\)\}\}/.exec(GOAL);
  assert.ok(m, 'the rule is in the goal card\'s style');
  const [edge, w1, cut1, w2, cut2] = m.slice(1).map(Number);
  assert.deepEqual([edge, w1, cut1, w2, cut2], [334, 520, 346, 520, 346]);
  // the box the rule gives at a window width (transform: translateX(-50%) stays, so `left` is the card's middle)
  const box = vw => { const w = Math.min(w2, vw - cut2), mid = Math.max(vw / 2, edge + Math.min(w1, vw - cut1) / 2); return { left: mid - w / 2, right: mid + w / 2, w }; };
  const CARD_RIGHT = 12 + 310;
  for (const vw of [760, 800, 900, 1000, 1024, 1100, 1187, 1188, 1280, 1440, 1920]) {
    const b = box(vw);
    assert.ok(b.left >= CARD_RIGHT + 12, `${vw}: milestone starts at ${b.left}, the goal card ends at ${CARD_RIGHT}`);
    assert.ok(b.right <= vw - 12, `${vw}: milestone ends at ${b.right}`);
    assert.ok(b.w >= 400, `${vw}: milestone is ${b.w} px wide`);
  }
  // loop-play88's window: 334–854 (it was 240–760); from 1188 px the centred place is clear and nothing moves
  assert.deepEqual(box(1000), { left: 334, right: 854, w: 520 });
  assert.deepEqual(box(1024), { left: 334, right: 854, w: 520 });
  assert.deepEqual(box(1280), { left: 380, right: 900, w: 520 });
  assert.deepEqual(box(1440), { left: 460, right: 980, w: 520 });
  // not where the card is hidden: the wide documents (frontier.css data-doc) and a card that is off
  assert.match(GOAL, /\nbody\[data-doc="wide"\] #demo-goal\{visibility:hidden\}@media \(min-width:760px\)/);
  assert.match(GOAL, /#demo-goal\.dg-auto-fold \.dg-body,#demo-goal\.dg-off\{display:none\}/);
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
