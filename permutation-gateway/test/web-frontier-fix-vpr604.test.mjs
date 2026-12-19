// fix-vpr604 — the two follow-ups to #604 (fix-lp75) the owner approved on 2026-12-08 21:01 (inbox 2026-12-08-2101):
//   Q-VPR604-1 (a): once the walletless demo's game has its result (the dial stands at that turn, fix-lp75 LP75-4) the turn
//     toll writes no "A new turn" banner and sounds no chime — the world keeps turning underneath (verify-pr604 N-5).
//   Q-VPR604-2 (a): on small wide windows (1366 x 768, 1280 x 720) there is no room for the Build fan and the list is the
//     card above the bar — centred 780 px wide it stood over about 200 px of the "While you wait" panel (verify-pr604 N-2).
//     The card now keeps inside the map's free strip at its height (hud/fanroom.mjs cardRoom / cardSpan).
// The browser check is permutation-gateway/demo/fix-vpr604-check.mjs (evidence/fix-vpr604).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { playToll } from '../../permutation-server/web/frontier/fx/stage.mjs';

const src = f => readFileSync(new URL(`../../permutation-server/web/frontier/${f}`, import.meta.url), 'utf8');
const room = () => import('../../permutation-server/web/frontier/hud/fanroom.mjs');

// ------------------------------------------------------------------ Q-VPR604-1: the quiet toll
test('Q-VPR604-1: a quiet toll is the ripple on the map alone — no banner, no burst on the dial, no bell', () => {
  const run = opts => {
    const plays = [], sounds = [];
    const fx = { onStage: () => false, view: () => ({ x: 0, y: 0 }), play: n => plays.push(n), sound: n => sounds.push(n), doc: null };
    playToll(fx, { turn: 158, home: null, ...opts });
    return { plays, sounds };
  };
  assert.deepEqual(run({}), { plays: ['toll', 'chip', 'banner'], sounds: ['bell'] }, 'a toll as before');
  assert.deepEqual(run({ quiet: true }), { plays: ['toll'], sounds: [] }, 'after the result');
  assert.deepEqual(run({ quiet: true, banner: true }), { plays: ['toll'], sounds: [] }, 'quiet wins over banner');
  assert.deepEqual(run({ banner: false }), { plays: ['toll', 'chip'], sounds: ['bell'] }, 'before Join (Q-LP43-3) unchanged');
});

test('Q-VPR604-1: app.mjs ringToll makes the toll quiet once the demo has its result; the tick of the last 30 s is quiet too', () => {
  const app = src('app.mjs'), stage = src('fx/stage.mjs');
  const ring = app.slice(app.indexOf('function ringToll('), app.indexOf('/** The to-do kinds that are a card'));
  assert.ok(ring.length > 200, 'ringToll found');
  assert.match(ring, /const quiet = !!demoEnded\(FS\);/);
  assert.match(ring, /fxEmit\('bell', \{[^\n]*banner: tollBanner\(FS\) && !quiet, quiet, ended: \(\) => !tollBanner\(FS\) \|\| !!demoEnded\(FS\) \}\);/); // (fix-lp86 LP86-5: + ended)
  assert.match(ring, /if \(dial\?\.classList && !quiet\) \{ dial\.classList\.remove\('toll'\);/, 'the dial does not swing');
  assert.match(ring, /fxEmit\('turn:urgent', \{ turn: bell, secondsLeft: left, quiet \}\);/);
  // the world goes on: the toll is still reported (the turn's results, the strip, the stores follow it)
  assert.match(ring, /if \(FS\.mode === 'play'\) tolled\(\);/);
  const urgent = stage.slice(stage.indexOf("on('turn:urgent'"), stage.indexOf("on('turn:urgent'") + 400);
  assert.match(urgent, /if \(p\?\.quiet === true\) return;\n\s*fx\.play\('chip'/);
  // demoEnded is the demo's alone (onboarding.mjs): the live page never has a result from it
  assert.match(src('onboarding.mjs'), /const s = FS\?\.sample\?\.demo \? FS\.demoEnded\?\.state : null;/);
});

// ------------------------------------------------------------------ Q-VPR604-2: the card beside the wait panel
const box = (top, bottom, left, right) => ({ top, bottom, left, right, width: right - left, height: bottom - top });
/** A fake page as verify-pr604 measured 1366 x 768 (drawer open) and this run's browser check. */
function page({ w = 1366, h = 768, wait = box(192, 511, 12, 300), goal = box(112, 182, 12, 322), drawer = box(64, 556, 970, 1354), tools = box(505, 629, 830, 958), mini = null } = {}) {
  const el = (r, extra = {}) => ({ hidden: false, dataset: {}, getBoundingClientRect: () => r, ...extra });
  const ids = {
    'frontier-map': el(box(0, h, 0, w)), topbar: el(box(0, 52, 0, w)),
    panel: el(drawer ?? box(0, 0, 0, 0), { dataset: { drawer: drawer ? 'open' : 'closed' } }),
    hand: el(box(641, 756, 131, 839)), 'hand-pop': el(box(381, 599, 95, 875), { dataset: { mode: 'card', pop: 'build' } }),
    'demo-goal': goal && el(goal),
  };
  const all = { '#demo-goal': goal ? [ids['demo-goal']] : [], '#rail .waitp': wait ? [el(wait)] : [], '.map-tools': tools ? [el(tools)] : [], '.minimap': mini ? [el(mini)] : [] };
  return {
    defaultView: { innerWidth: w, innerHeight: h, getComputedStyle: () => ({ display: 'block', visibility: 'visible', position: 'fixed' }) },
    getElementById: id => ids[id] ?? null,
    querySelector: s => (s === '#topbar' ? ids.topbar : null),
    querySelectorAll: s => all[s] ?? [],
  };
}

test('Q-VPR604-2: the free strip at the card\'s height: right of the wait panel met there (not of the goal card above), left of the drawer and the map\'s buttons', async () => {
  const { cardRoom } = await room();
  const band = { top: 381, bottom: 599 };
  const r = cardRoom(page(), band);
  assert.equal(r.left, 300, 'the wait panel, not the goal card (322) which ends above the card');
  assert.ok(r.right <= 830, `left of the map buttons (${r.right})`);
  assert.equal(cardRoom(page(), band, { right: false }).right, 970, 'buttons not counted: the drawer');
  assert.equal(cardRoom(page({ wait: null }), band).left, 0, 'no wait panel: the map\'s edge');
  assert.equal(cardRoom(page(), { top: 120, bottom: 170 }).left, 322, 'a card at the goal card\'s height keeps right of it');
  assert.equal(cardRoom(page(), null), null);
});

test('Q-VPR604-2: the card keeps its usual place when free, moves right when that is enough, narrows to the strip, and gives up below the least width', async () => {
  const { cardSpan, CARD_MIN_W } = await room();
  assert.equal(CARD_MIN_W, 420);
  // verify-pr604's 1366 x 768 drawer open: 95..875 over the wait panel (to 300) → 312..(970 − 12), 646 wide
  assert.deepEqual(cardSpan({ left: 300, right: 970 }, { left: 95, right: 875 }), { left: 312, width: 646 });
  // the drawer closed: 293..1073 over the panel → moved right, its 780 kept
  assert.deepEqual(cardSpan({ left: 300, right: 1366 }, { left: 293, right: 1073 }), { left: 312, width: 780 });
  // free already (1440 x 900 with the arc's room taken by a zoom-out): left as it is
  assert.equal(cardSpan({ left: 300, right: 1440 }, { left: 330, right: 1110 }), null);
  // a strip narrower than the least width: left as it is (the caller then tries without the map's buttons)
  assert.equal(cardSpan({ left: 300, right: 740 }, { left: 52, right: 832 }), null);
  assert.deepEqual(cardSpan({ left: 300, right: 744 }, { left: 52, right: 832 }), { left: 312, width: 420 }, "exactly the least width is used");
  assert.deepEqual(cardSpan({ left: 300, right: 884 }, { left: 52, right: 832 }), { left: 312, width: 560 }, '1280 x 720 drawer open, buttons not counted');
});

test('Q-VPR604-2: app.mjs places the Build card (wide screens only) and the CSS uses the span, four cards a row when narrow', () => {
  const app = src('app.mjs'), css = src('frontier.css');
  assert.match(app, /import \{ fanRoom, fanFits, fanSpot, panToSpot, cardRoom, cardSpan \} from '\.\/hud\/fanroom\.mjs';/);
  assert.match(app, /if \(handPopEl\.dataset\.mode !== mode\) handPopEl\.dataset\.mode = mode;\n  placeBuildCard\(mode === 'card' && model\.pop === 'build' && !phone\(\)\);\n\}/);
  const fn = app.slice(app.indexOf('function placeBuildCard(on) {'), app.indexOf('function placeBuildCard(on) {') + 1200);
  // measured without the override first (its usual place), then the span; with the map's buttons, else without them
  assert.match(fn, /if \(handPopEl\.hasAttribute\('data-span'\)\) handPopEl\.removeAttribute\('data-span'\);\n  if \(!on\) return;\n  const r = handPopEl\.getBoundingClientRect\?\.\(\);/);
  assert.match(fn, /cardSpan\(cardRoom\(globalThis\.document, band\), at\) \?\? cardSpan\(cardRoom\(globalThis\.document, band, \{ right: false \}\), at\)/);
  assert.match(fn, /handPopEl\.style\.setProperty\('--pop-l', `\$\{span\.left\}px`\);\n  handPopEl\.style\.setProperty\('--pop-w', `\$\{span\.width\}px`\);\n  handPopEl\.setAttribute\('data-span', ''\);/);
  // an id selector: above the drawer-open rule's `body[data-drawer="open"][data-doc=""] .hand-pop[data-mode="card"]` left / max-width
  assert.match(css, /\n#hand-pop\[data-mode="card"\]\[data-span\] \{ left: var\(--pop-l\); width: var\(--pop-w\); max-width: none; translate: none; container-type: inline-size; \}\n/);
  assert.match(css, /\n@container \(max-width: 699px\) \{ #hand-pop\[data-span\] \.fan \{ grid-template-columns: repeat\(4, minmax\(0, 1fr\)\); \} \}\n/);
});

test('PLAY-DEMO EN/JA say where the build list stands on a wide screen (fan, or the card right of the wait panel)', () => {
  const doc = f => readFileSync(new URL(`../../docs/frontier/${f}`, import.meta.url), 'utf8').replace(/\n\s*/g, ' ');
  assert.match(doc('PLAY-DEMO.md'), /On a smaller window \(1366 × 768, 1280 × 720\) there is no room for the fan: the build card stands above the bar, right of "While you wait" and left of the drawer — narrower there, with four buildings a row \(fix-vpr604, owner Q-VPR604-2 \(a\)\)\./);
  assert.match(doc('PLAY-DEMO.ja.md').replace(/ (?=[^\x00-\x7f])|(?<=[^\x00-\x7f]) /g, ''), /建設カードがバーの上に、「待つあいだに」の右・引き出しの左に出ます。そのぶん幅がせまくなり、建物は1列に4つずつ並びます（fix-vpr604、オーナーQ-VPR604-2 \(a\)）。/);
});
