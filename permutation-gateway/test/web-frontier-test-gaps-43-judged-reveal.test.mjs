// test-gaps-43: deliberate breaks of today's #465 (fix-desktop-judged: the desktop tight rail's trim is
// `.dg-tight:not(.dg-judged)`, the judged card scrolls inside its room) and #466 (fix-loop56: revealInCard scrolls the
// result card's own box to the focused button, on focusin and on resize) that no test caught — see
// reports/test-gaps-43.md. Keyless and browser-free: goalhud.mjs's pure functions, its CSS text read by a small selector
// matcher, resultKeys on a fake document, and fit() cut from the source and run on stubs (the browser checks
// fix-desktop-judged-card.mjs and smoke-result-reload.mjs R6 stay the real-page proof; R6 runs only in the manual
// key-tests job, so these are the per-PR guard).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { revealInCard, resultKeys } from '../demo/src/goalhud.mjs';

const SRC = readFileSync(new URL('../demo/src/goalhud.mjs', import.meta.url), 'utf8');

// ---------------------------------------------------------------- revealInCard (#466)
// A scroll box with real containment (contains(itself) is true, as in the DOM): a border of `bt` px at the top and `bb`
// at the bottom plus an `sb` px horizontal scrollbar — so the box's rect bottom is NOT its client area's bottom.
function box({ top = 17, clientHeight = 339, bt = 2, bb = 2, sb = 0, scrollTop = 0 } = {}) {
  const card = {
    scrollTop, clientTop: bt, clientHeight, kids: new Set(),
    getBoundingClientRect: () => ({ top, bottom: top + bt + clientHeight + sb + bb }),
    contains: x => x === card || card.kids.has(x),
  };
  // an element laid out at content y0..y1 (moves up as the box scrolls)
  card.at = (y0, y1) => { const e = { getBoundingClientRect: () => ({ top: y0 - card.scrollTop, bottom: y1 - card.scrollTop }) }; card.kids.add(e); return e; };
  card.view = () => [top + bt, top + bt + clientHeight];
  return card;
}
const inView = (card, el, pad = 0) => { const [a, b] = card.view(), r = el.getBoundingClientRect(); return r.top >= a + pad - 0.5 && r.bottom <= b - pad + 0.5; };

test('TG43-R1: the box itself is never "revealed" (contains(itself) is true in a DOM)', () => {
  const card = box({ scrollTop: 40 });
  assert.equal(revealInCard(card, card), 0);
  assert.equal(card.scrollTop, 40);
});

test('TG43-R2: the visible part ends at the client area — a bottom border and a scrollbar under it hide what lies there', () => {
  // view 19..358; the rect bottom is 17+2+339+15+2 = 375
  const card = box({ sb: 15 });
  const b = card.at(330, 366);
  assert.equal(revealInCard(card, b), 366 + 8 - 358, 'scrolled by its bottom + pad past the client area, not past the rect');
  assert.ok(inView(card, b, 8));
});

test('TG43-R3: a button closer than `pad` to an edge is moved pad px clear (the pad is part of "in sight")', () => {
  const card = box();
  const b = card.at(300, 354);   // 4 px above the client bottom 358
  assert.equal(revealInCard(card, b), 4);
  assert.equal(card.scrollTop, 4);
  const card2 = box({ scrollTop: 100 });
  const t = card2.at(122, 160);  // top at 22 on screen: 3 px under the client top 19
  assert.equal(revealInCard(card2, t), -5);
  assert.equal(card2.scrollTop, 95);
});

test('TG43-R4: an element almost as tall as the box: shown from its top once both edges cannot clear', () => {
  // 330 px tall in a 339 px view: with 8 px pad on both sides it cannot fit (346 > 339) → its top is shown, pad clear
  const card = box();
  const e = card.at(100, 430);
  const d = revealInCard(card, e);
  assert.equal(d, 100 - 8 - 19);
  assert.equal(e.getBoundingClientRect().top, 19 + 8, 'its top 8 px under the visible top');
  // taller than the box with its top already inside: still its top, not its bottom
  const card2 = box();
  const tall = card2.at(100, 900);
  assert.equal(revealInCard(card2, tall), 73);
  assert.equal(tall.getBoundingClientRect().top, 27);
});

test('TG43-R5: the scroll is a whole pixel, and the change asked is what scrollTop moved by', () => {
  const card = box({ scrollTop: 50 });
  const b = card.at(450.4, 492.7);
  const d = revealInCard(card, b);
  assert.ok(Number.isInteger(d), `whole px: ${d}`);
  assert.equal(d, Math.round(492.7 - 50 + 8 - 358));
  assert.equal(card.scrollTop, 50 + d, 'added to the scroll already made, returned as the change');
});

test('TG43-R6: revealing upward scrolls the box up (scrollTop falls), from where it was', () => {
  const card = box({ scrollTop: 166 });
  const title = card.at(40, 76);
  const d = revealInCard(card, title);
  assert.equal(d, 40 - 166 - 8 - 19);
  assert.equal(card.scrollTop, 166 + d);
  assert.ok(inView(card, title, 8));
});

// ---------------------------------------------------------------- resultKeys wiring (#466)
function resultDoc() {
  const listeners = {}, winL = {}, observers = [];
  const doc = { activeElement: null, cover: null, upright: null, result: null, body: { children: [] } };
  const el = (name, kids = []) => {
    const e = { name, kids, parent: null, clicked: 0, hidden: false,
      focus() { doc.activeElement = e; doc.fire('focusin', { target: e }); },
      click() { e.clicked++; },
      contains(x) { for (let y = x; y; y = y.parent) if (y === e) return true; return false; },
      querySelector(sel) { return e.find(sel)[0] ?? null; },
      querySelectorAll(sel) { return e.find(sel); },
      find(sel) { const out = []; const walk = n => { for (const k of n.kids) { if (k.matches(sel)) out.push(k); walk(k); } }; walk(e); return out; },
      matches(sel) { return sel === '.dr-card' ? name === 'card' : sel === '[data-dr="look"]' ? name === 'look' : sel.startsWith('button') ? ['look', 'again'].includes(name) : false; } };
    for (const k of kids) k.parent = e;
    return e;
  };
  doc.addEventListener = (type, fn) => { (listeners[type] ??= []).push(fn); };
  doc.fire = (type, ev) => { for (const fn of [...(listeners[type] ?? [])]) fn(ev); };
  doc.getElementById = id => (id === 'demo-cover' ? doc.cover : id === 'demo-result' ? doc.result : id === 'demo-upright' ? doc.upright : null);
  doc.defaultView = {
    getComputedStyle: () => ({ display: 'flex' }),
    MutationObserver: class { constructor(fn) { this.fn = fn; observers.push(this); } observe() {} },
    addEventListener: (type, fn) => { (winL[type] ??= []).push(fn); },
  };
  doc.resize = () => { for (const fn of winL.resize ?? []) fn({}); };
  doc.mutate = () => { for (const o of observers) o.fn([]); };
  // the result screen: #demo-result > .dr-card (100 px view, scrolls) > "Play again" + "Keep looking" at content y 300–340
  const again = el('again'), look = el('look'), card = el('card', [again, look]), result = el('result', [card]);
  Object.assign(card, { scrollTop: 0, clientTop: 0, clientHeight: 100, getBoundingClientRect: () => ({ top: 0, bottom: 100 }) });
  for (const b of [again, look]) b.getBoundingClientRect = () => ({ top: 300 - card.scrollTop, bottom: 340 - card.scrollTop });
  return { doc, el, again, look, card, result };
}

test('TG43-K1: a turn of the phone (resize) brings the focused button back into the card\'s view', () => {
  const { doc, look, card, result } = resultDoc();
  doc.result = result;
  resultKeys(doc).pull();
  assert.equal(doc.activeElement, look);
  assert.equal(card.scrollTop, 248, 'first focus revealed');
  card.scrollTop = 0;            // the box got taller and shorter again: the button below its fold
  doc.resize();
  assert.equal(doc.activeElement, look, 'still on Keep looking');
  assert.equal(card.scrollTop, 248, 'resize: revealed again');
});

test('TG43-K2: resize while the load cover or the upright notice stands above the screen moves nothing', () => {
  for (const which of ['cover', 'upright']) {
    const { doc, card, result, el } = resultDoc();
    doc.result = result;
    resultKeys(doc).pull();
    card.scrollTop = 0;
    if (which === 'cover') doc.cover = el('cover'); else doc.upright = el('upright');
    doc.resize();
    assert.equal(card.scrollTop, 0, `${which} up: no reveal under it`);
  }
});

test('TG43-K3: resize before the screen has the focus gives it first (pull), then shows it', () => {
  const { doc, look, card, result } = resultDoc();
  const k = resultKeys(doc);
  doc.result = result;           // the screen came while the cover stood; nothing focused yet
  doc.cover = { hidden: true };
  doc.resize();
  assert.equal(doc.activeElement, look);
  assert.equal(card.scrollTop, 248);
  assert.ok(k);
});

test('TG43-K4: a body change (a notice, a class) does not pull a reader who scrolled the card up back down', () => {
  const { doc, card, result } = resultDoc();
  doc.result = result;
  resultKeys(doc).pull();
  card.scrollTop = 0;            // the player scrolled up to read the standings; the focus stays on the button
  doc.mutate();
  assert.equal(card.scrollTop, 0, 'only a resize or a new focus reveals');
});

// ---------------------------------------------------------------- the judged card under the tight / composing trims (#465)
// goalhud's CSS read as rules, matched by a small selector engine (tags, #id, .class, :not(simple), descendant
// combinators; any other selector is skipped). The invariant is PLAY-DEMO "After the result" (the card stands as judged):
// with dg-judged, no rule hides the five lines the trims touch, whatever trim class the card carries (folded / short /
// away / auto-fold / march-fold are other states, by design header only, and left out); without it the desktop tight trim
// and the phone's composing trim still hide all five (unchanged before the result).
const CSS = SRC.slice(SRC.indexOf('const CSS = `') + 13, SRC.indexOf('\n`;', SRC.indexOf('const CSS = `')));
function rules(css) {
  const out = [];
  css = css.replace(/\/\*[\s\S]*?\*\//g, '').replace(/@keyframes[^{]*\{(?:[^{}]*\{[^}]*\})*[^}]*\}/g, '');
  const walk = s => {
    let i = 0;
    while (i < s.length) {
      const o = s.indexOf('{', i); if (o < 0) break;
      const head = s.slice(i, o).trim();
      let depth = 1, j = o + 1;
      for (; j < s.length && depth; j++) { if (s[j] === '{') depth++; else if (s[j] === '}') depth--; }
      const inner = s.slice(o + 1, j - 1);
      if (head.startsWith('@')) walk(inner); else out.push({ sel: head, decl: inner });
      i = j;
    }
  };
  walk(css);
  return out;
}
const HIDES = /(^|;)\s*(display\s*:\s*none|visibility\s*:\s*hidden|opacity\s*:\s*0(\.0*)?\s*(;|$)|(max-)?height\s*:\s*0(px)?\s*(;|$)|font-size\s*:\s*0)/;
function compound(s) {
  const m = s.match(/^([a-z][\w-]*|\*)?((?:#[\w-]+|\.[\w-]+|:not\((?:#[\w-]+|\.[\w-]+|[a-z][\w-]*)\))*)$/);
  if (!m) return null;
  const parts = [...m[2].matchAll(/#[\w-]+|\.[\w-]+|:not\(([^)]+)\)/g)].map(x => (x[1] ? { not: x[1] } : { is: x[0] }));
  return { tag: m[1] && m[1] !== '*' ? m[1] : null, parts };
}
const simple = (n, s) => (s[0] === '#' ? n.id === s.slice(1) : s[0] === '.' ? n.cls.has(s.slice(1)) : n.tag === s);
const matchC = (n, c) => (!c.tag || c.tag === n.tag) && c.parts.every(p => (p.is ? simple(n, p.is) : !simple(n, p.not)));
function matches(sel, chain) {   // chain: root … target
  const cs = sel.trim().split(/\s+/).map(compound);
  if (cs.some(c => !c)) return false;
  let k = chain.length - 1;
  if (!matchC(chain[k], cs[cs.length - 1])) return false;
  for (let i = cs.length - 2; i >= 0; i--) { k--; while (k >= 0 && !matchC(chain[k], cs[i])) k--; if (k < 0) return false; }
  return true;
}
const RULES = rules(CSS);
const node = (tag, id, ...cls) => ({ tag, id, cls: new Set(cls) });
function hiddenBy(cardCls, line) {
  const chain = [node('body', ''), node('div', 'demo-goal', ...cardCls), node('div', '', 'dg-body'), node('section', '', 'dg-dip'), node('p', '', line)];
  const out = [];
  for (const r of RULES) if (HIDES.test(r.decl)) for (const sel of r.sel.split(',')) {
    for (let cut = 2; cut <= chain.length; cut++) {   // the line itself, or an ancestor of it inside the card, hidden
      if (matches(sel, chain.slice(0, cut))) { out.push(sel.trim()); break; }
    }
  }
  return out;
}
const LINES = ['dg-me', 'dg-ended', 'dg-rule', 'dg-rival', 'dg-muted'];

test('TG43-C0: the CSS reader sees the rules (sanity: the trims, the short card, the folded card)', () => {
  assert.ok(RULES.length > 50, `${RULES.length} rules`);
  assert.ok(hiddenBy(['folded'], 'dg-ended').length, 'folded hides the body');
  assert.ok(hiddenBy(['dg-short'], 'dg-ended').length, 'short (not forced) hides the body');
  assert.deepEqual(hiddenBy(['dg-short', 'dg-forced'], 'dg-ended'), []);
  assert.deepEqual(hiddenBy([], 'dg-ended'), [], 'a plain card hides none of them');
});

test('TG43-C1: once judged, no trim hides the ended line, the "at the end" rows, the claim/rule/rival/muted lines', () => {
  for (const extra of [[], ['dg-tight'], ['composing'], ['dg-tight', 'composing'], ['dg-tight', 'dg-forced'], ['dg-tight', 'dg-flash']]) {
    for (const l of LINES) assert.deepEqual(hiddenBy(['dg-judged', ...extra], l), [], `${extra.join('+') || 'plain'} judged: .${l}`);
  }
});

test('TG43-C2: before the result the tight rail and the phone\'s composing still trim all five (unchanged)', () => {
  for (const trim of ['dg-tight', 'composing']) for (const l of LINES) assert.ok(hiddenBy([trim], l).length, `${trim}: .${l} hidden`);
});

test('TG43-C3: dg-judged is set in one place only — render(), from the shown record\'s result', () => {
  const js = SRC.slice(SRC.indexOf('\n`;', SRC.indexOf('const CSS = `')));
  const uses = js.match(/classList\.(?:add|remove|toggle|replace)\([^)]*'dg-judged'/g) ?? [];
  assert.deepEqual(uses, ["classList.toggle('dg-judged'"], 'nothing else adds or drops the mark');
});

// ---------------------------------------------------------------- fit(): the tight card capped to the rail's room (#465 "scrolls inside")
// fit() cut from startGoalHud and run on stubs: a desktop page (not narrow, not sideways-wide), a rail whose items stand
// at given tops, the card's CSS top 112.
function cut(src, head) {
  const s = src.indexOf(head); assert.ok(s > 0, head);
  let depth = 0, i = src.indexOf('{', s);
  for (; i < src.length; i++) { if (src[i] === '{') depth++; else if (src[i] === '}' && --depth === 0) break; }
  return src.slice(s, i + 1);
}
const FIT = cut(SRC, '  function fit() {');
// (merge-queue-37: #476 recs-race, Q-TG33-2 (a), gave fit() two helpers beside it — railFit (the left column's cap) and
//  shortRoom (the squeezed card's header + race line); they are cut with it. The stub page has no #rail and the card no
//  header, so both leave these cases as they were)
const FIT_HELPERS = ['  function shortRoom(card, mh) {', '  function railFit(mh) {'].filter(h => SRC.includes(h)).map(h => cut(SRC, h)).join('\n');
function runFit({ tops = [], composing = false, narrowView = false, drawer = 'closed', innerHeight = 900, classes = [], panelTop = 500, parts = null } = {}) {
  const cls = new Set(classes);
  const card = {
    style: { maxHeight: '' },
    classList: { contains: c => cls.has(c), toggle: (c, on = !cls.has(c)) => { if (on) cls.add(c); else cls.delete(c); return on; }, add: (...c) => c.forEach(x => cls.add(x)), remove: (...c) => c.forEach(x => cls.delete(x)) },
    getClientRects: () => [1], getBoundingClientRect: () => ({ top: 112 }),
    // (fix-678-laned: `parts` {header, race} gives the card a header and a race line of those heights — shortRoom reads them)
    querySelector: sel => (parts && sel === 'header' ? { getBoundingClientRect: () => ({ height: parts.header }) } : parts && sel === '.dg-race' ? { getBoundingClientRect: () => ({ height: parts.race }) } : null),
  };
  const items = tops.map(t => (typeof t === 'number' ? { top: t } : t)).map(t => ({ ...t, getBoundingClientRect: () => ({ top: t.top, height: t.h ?? 30, width: t.w ?? 200 }) }));
  const doc = {
    body: { classList: { contains: () => false } },
    getElementById: id => (id === 'mc-title' ? (composing ? {} : null) : id === 'panel' ? { dataset: { drawer }, getBoundingClientRect: () => ({ top: panelTop }) } : null),
    querySelector: () => null,
    querySelectorAll: sel => items.filter(e => (e.tab ? sel.includes('.waitp-tab') : sel.includes('#rail > *'))),
  };
  const getComputedStyle = e => (e === card ? { top: '112px' } : { visibility: e.vis ?? 'visible', display: e.disp ?? 'block' });
  let renders = 0;
  // (fix-503, Q-VTP2-1 (b): fit() first calls sheetFold() — the card's fold while the village sheet is open in a short or
  //  narrow window, pinned in phone-layout2 and measured in the PR; a no-op stub here, as phoneMarch / sideLift)
  // (polish-vtp7, Q-VTP7-1 (b): then titleRowWanted() — the title's own row, pinned in web-frontier-demo-polish-vtp7 and
  //  measured by demo/polish-vtp7-check.mjs; `false` here: the stand-in card has no header)
  // (lane6-corner, 2026-12-26: and headRow() — the foot of the row with "Search the map" and "Start over", which the card stands under; 0 here: the
  //  stub page has no such row. With one: web-frontier-demo-lane6-next.test.mjs, 13 windows)
  const fit = new Function('cornerLeast', 'handUp', 'card', 'doc', 'narrow', 'phoneMarch', 'sideLift', 'sideWide', 'sideWideRoom', 'render', 'clearFeed', 'pickLine', 'cardTop', 'getComputedStyle', 'innerHeight', 'sheetFold', 'titleRowWanted', 'headRow',
    `${FIT_HELPERS}\n${FIT}\nreturn fit;`)(0, false, card, doc, () => narrowView, () => {}, () => {}, () => false, () => 0, () => { renders++; }, () => {}, () => {}, () => 112, getComputedStyle, innerHeight, () => {}, () => false, () => 0);
  fit();
  return { cls, mh: card.style.maxHeight, renders };
}

test('TG43-F1: a march drafted with "While you wait" 461 px down: tight, the corner card capped above that floor', () => {
  // (corner-hud) the card is bottom-left. Its cap is min(360, floor − 88). Tight uses floor − 112 − 8, the room
  // the desktop judged check prints, and a drafted march under 420 of that is tight. A six-row rail (top ≈ 513,
  // that room ≈ 393) stays tight. Both orders of the rail use the topmost item as the floor.
  const r = runFit({ tops: [461, 620, 700], composing: true });
  assert.ok(r.cls.has('dg-tight'));
  assert.equal(r.mh, '360px', 'the draft room is 341, under 420, and the corner cap is 360');
  assert.ok(!r.cls.has('dg-short'));
  const n = runFit({ tops: [700, 461], composing: false });
  assert.ok(!n.cls.has('dg-tight'), 'nothing drafted: not tight');
  assert.equal(n.mh, '360px', 'the same floor, still the corner cap');
});

test('TG43-F2: the rail\'s items that have no box or are hidden are not its top; the waitp tab counts', () => {
  const r = runFit({ tops: [{ top: 200, h: 0 }, { top: 210, vis: 'hidden' }, { top: 220, disp: 'none' }, { top: 230, w: 0 }, 461], composing: true });
  assert.equal(r.mh, '360px');
  const t = runFit({ tops: [{ top: 400, tab: true }, 700], composing: true });
  assert.equal(t.mh, '312px', 'the "While you wait" tab is a rail item: floor 400, cap 400 − 88');
  assert.ok(t.cls.has('dg-tight'));
});

test('TG43-F3: a tall page still caps the corner card at 360 px and is not tight; no rail: the same cap above the screen foot', () => {
  const r = runFit({ tops: [800], composing: true, innerHeight: 900 });
  assert.equal(r.mh, '360px');
  assert.ok(!r.cls.has('dg-tight'));
  const none = runFit({ tops: [], composing: true });
  assert.equal(none.mh, '360px');
  assert.ok(!none.cls.has('dg-tight'));
});

test('TG43-F4: the short card (cap < 150) and the tight bound (room < 420) are separate', () => {
  const s = runFit({ tops: [220], composing: true });   // room 132
  assert.ok(s.cls.has('dg-short') && s.cls.has('dg-tight'));
  assert.equal(s.mh, '132px');
  assert.equal(s.renders, 1, 'short changed: rendered again');
  const w = runFit({ tops: [545], composing: true, innerHeight: 1000 });   // draft room 425, cap 360
  assert.ok(!w.cls.has('dg-tight'), '425 px of draft room: not tight');
  assert.equal(w.mh, '360px');
});

test('TG43-F5: a phone with the drawer open drops dg-tight a desktop fit left (the drawer\'s own room rules)', () => {
  const r = runFit({ narrowView: true, drawer: 'open', classes: ['dg-tight', 'dg-short', 'dg-forced'], panelTop: 400 });
  for (const c of ['dg-tight', 'dg-short', 'dg-forced']) assert.ok(!r.cls.has(c), c);
});

test('TG43-F6: the judged mark does not change the tight decision or the cap (the trim, not fit, looks at the result)', () => {
  const a = runFit({ tops: [461], composing: true, classes: ['dg-judged'] });
  const b = runFit({ tops: [461], composing: true });
  assert.equal(a.mh, b.mh);
  assert.equal(a.cls.has('dg-tight'), b.cls.has('dg-tight'));
});

// (fix-678-laned, merge train 19: #678 + lane D failed test-gaps-33-race at 1280x800 EN — the race line under the card's
//  edge, card FOLDED (train 19) and card OPEN at the last readings (PR CI, three-row line). A card that is not squeezed is its
//  header and the race line at least (Q-LP46-1 (a), Q-TG33-2 (a)); with a room of 110 px or more it was capped to the room
//  even when the two needed more)
test('TG43-F7: a card, folded or open, keeps its header and race line when the room is too small for them; otherwise as before', () => {
  const parts = { header: 100, race: 40 };   // the 1280x800 EN title on four rows, the race line on two
  const f = runFit({ tops: [245], classes: ['folded'], parts });
  assert.equal(f.mh, '157px', 'folded, room 157 >= need 144: the corner room, the line is whole');
  assert.ok(!f.cls.has('dg-short'), 'still not the squeezed card');
  const open = runFit({ tops: [245], parts: { header: 100, race: 56 } });
  assert.equal(open.mh, `${100 + 56 + 4}px`, 'open, a three-row line: room 125 < need 160: the cap is the need');
  assert.ok(!open.cls.has('dg-short'));
  const roomy = runFit({ tops: [400], classes: ['folded'], parts });
  assert.equal(roomy.mh, '312px', 'room 312 >= need: the corner room');
  const roomyOpen = runFit({ tops: [400], parts });
  assert.equal(roomyOpen.mh, '312px', 'open, room >= need: the card scrolls inside under its sticky header and race line');
  const big = runFit({ tops: [800], classes: ['folded'], parts });
  assert.equal(big.mh, '360px', 'a tall page: the corner cap, not an uncapped card');
  const squeezed = runFit({ tops: [200], parts });
  assert.ok(squeezed.cls.has('dg-short'), 'room 80 < 110: the squeezed card, as before');
  assert.equal(squeezed.mh, '144px', 'its cap is shortRoom, as before');
});
