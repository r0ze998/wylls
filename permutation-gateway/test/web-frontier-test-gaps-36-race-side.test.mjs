// test-gaps-36: deliberate breaks of the race-line code merged on 12-03 — #432 (fix-loop48 + fix-432b: no rival named after
// the player's own win; the goal card on a phone held sideways, sheet and wide layouts; the notices under the card) and #433
// (recs-lp48, owner Q-LP48-1/2 (a): "holds 3/3 flag castles" / "held long", "Closest rival: …", the 22 px header button)
// — that no PR-CI test caught (reports/test-gaps-36.md). Each assertion says the break it catches: [Gn] goalhud.mjs,
// [Pn] phonelayout.mjs, [Cn] the CI step / browser check.
// Not pinned on purpose: whom the line names among several rivals (Q-LP50-1), a rival's science count (#435 / #444,
// Q-FRS-1/2), a rival reaching its win a turn after the player (#436, Q-VP436-1). Every record here has one rival at most.
// Keyless: pure functions over hand-made goal records, a stub page for phonelayout.mjs, and the sources. No world, no
// network, no process, no browser.
import { test, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { setLang } from '../../permutation-server/web/lang.mjs';
import * as H from '../demo/src/goalhud.mjs';
import * as P from '../demo/src/phonelayout.mjs';

const { TEXT } = H;
afterEach(() => setLang('ja'));
const src = rel => readFileSync(new URL(rel, import.meta.url), 'utf8');
const line = (g, l) => { setLang(l); return H.raceLine(H.raceModel(g), TEXT[l]); };

// ---- goal records (the shapes of web-frontier-demo-recs-lp48.test.mjs) ----------------------------------------------
const castle = (p, from, longAt) => ({ p, q: 0, tile: 30, since: from, from, longAt });
const rec = ({ turn = 120, progress = [], paths = ['territory'], result = null, extra = {} } = {}) => ({
  v: 1, kind: 'demo-goal', rules: { holdBells: 20, perNation: 1, lateEvery: 5 }, need: 3, turn, turnSecs: 12, posted: 40, player: 0,
  castles: [], progress, leader: null, nextWave: 125, waveTroops: 400, late: false, result, paths,
  favours: ['territory', 'territory', 'territory', 'territory', 'territory', 'territory'], ...extra,
});
// Cinder (2): three castles held, one long, its countdown ends at 137
const CINDER = { nation: 2, captured: 3, capturedLong: 1, reachAt: 137, castles: [castle(1, 80, 100), castle(3, 110, 130), castle(4, 117, 137)] };
// the player (Aster, 0): three castles held, its countdown ends at `reachAt`
const MINE = reachAt => ({ nation: 0, captured: 3, capturedLong: 2, reachAt, castles: [castle(2, 90, 110), castle(5, 100, 120), castle(6, reachAt - 20, reachAt)] });

test('[G3] the player\'s castles are "reached" ON their reach turn: from that turn no rival still on its way is named', () => {
  // the reach turn itself (the judge runs after it): reached; the turn before: not
  assert.equal(H.ownWinReached(rec({ turn: 120, progress: [MINE(120)] })), true);
  assert.equal(H.ownWinReached(rec({ turn: 119, progress: [MINE(120)] })), false);
  // on that turn Cinder (17 turns from its own win) is no longer in the line: the player's own part alone
  const g = rec({ turn: 120, progress: [CINDER, MINE(120)] });
  assert.equal(H.raceModel(g).rival, null);
  assert.equal(line(g, 'en'), 'You: hold 3/3 flag castles, being confirmed');
  assert.equal(line(g, 'ja'), 'あなた：旗の城 3/3 を保持（確かめています）');
});

test('[G6 G8 G9 G10 G11] ownWinReached (it now also hides the race line\'s rival): each path only for the player, only at its goal', () => {
  const me = (extra, more = {}) => H.ownWinReached(rec({ extra, ...more }));
  // great work: a share short of 1 without `done` is not built; a whole share is
  const eco = site => ({ economy: { rules: { cost: [1, 1, 1] }, sites: [site], village: [0, 0, 0], lack: [0, 0, 0], roads: [], caravans: [], recent: [] } });
  assert.equal(me(eco({ nation: 0, share: 0.95 })), false, '[G6] 95 % is not built');
  assert.equal(me(eco({ nation: 0, share: 1 })), true);
  assert.equal(me(eco({ nation: 3, share: 1 })), false, 'another nation\'s great work');
  // the marker: held the whole hold by the player; another holder's hold is not the player's
  const exp = (holder, held) => ({ exploration: { rules: { holdBells: 65 }, holder, held } });
  assert.equal(me(exp(0, 65)), true);
  assert.equal(me(exp(0, 64)), false);
  assert.equal(me(exp(4, 65)), false, '[G10] another nation holds the marker');
  // the council: chosen at the streak's councils in a row — the player, not another nation
  const dip = (nation, count) => ({ diplomacy: { rules: { needStreak: 2, needVotes: 3 }, streak: { nation, count } } });
  assert.equal(me(dip(0, 2)), true, '[G8] 2 of 2 councils');
  assert.equal(me(dip(0, 1)), false);
  assert.equal(me(dip(3, 2)), false, '[G11] another nation\'s streak');
  // once the result is in, nothing is "reached before the judge"
  assert.equal(H.ownWinReached(rec({ turn: 130, progress: [MINE(120)], result: { bell: 121, nations: [0], paths: [{ path: 'territory', nations: [0] }] } })), false, '[G9]');
});

test('[G12] a countdown says the castles held up to the need — a fourth castle still reads "3/3" (EN + JA)', () => {
  const four = { ...CINDER, captured: 4, castles: [...CINDER.castles, castle(5, 118, 138)] };
  const g = rec({ progress: [four] });
  assert.equal(H.raceModel(g).rival.left, 17);
  assert.equal(line(g, 'en'), 'Race: Cinder (holds 3/3 flag castles) — about 17 turns to win · You: nothing started yet');
  assert.equal(line(g, 'ja'), '競争：シンダー（旗の城 3/3 を保持）勝利まで約17ターン · あなた：まだどの道も始めていません');
  // the player's own countdown with four castles too
  const mine = { ...MINE(131), captured: 4 };
  assert.equal(line(rec({ progress: [mine] }), 'en'), 'You: hold 3/3 flag castles, about 11 turns');
});

test('[G13] on its reach turn (left 0) a rival is still counted by the castles it HOLDS, not "held long" (EN + JA)', () => {
  const g = rec({ turn: 137, progress: [CINDER] });
  assert.equal(H.raceModel(g).rival.left, 0);
  assert.equal(line(g, 'en'), 'Race: Cinder (holds 3/3 flag castles) — its win is being confirmed · You: nothing started yet');
  assert.equal(line(g, 'ja'), '競争：シンダー（旗の城 3/3 を保持）勝ちを確かめています · あなた：まだどの道も始めていません');
  for (const l of ['en', 'ja']) assert.doesNotMatch(line(g, l), /held long|守り切った/);
});

// ---- phonelayout.mjs: the pure placements ----------------------------------------------------------------------------
test('[P1 P3 P4] rowFloor: only the top row\'s controls that overlap the card\'s columns, under SIDE_TOP + 40, rounded up', () => {
  const { SIDE_TOP, SIDE_TOP_MIN } = P;
  // a control beginning exactly at SIDE_TOP + 40 belongs to the map's buttons below, not the row
  assert.equal(P.rowFloor(58, 572, [{ l: 100, t: SIDE_TOP + 40, r: 200, b: SIDE_TOP + 70 }]), SIDE_TOP_MIN, '[P1]');
  assert.equal(P.rowFloor(58, 572, [{ l: 100, t: SIDE_TOP + 39, r: 200, b: SIDE_TOP + 60 }]), SIDE_TOP + 64);
  // one that only touches the card's left or right edge is beside it
  assert.equal(P.rowFloor(58, 572, [{ l: 572, t: 60, r: 640, b: 93 }]), SIDE_TOP_MIN, '[P3] touching the right edge');
  assert.equal(P.rowFloor(58, 572, [{ l: 8, t: 60, r: 58, b: 93 }]), SIDE_TOP_MIN, '[P3] touching the left edge');
  // a fractional foot is rounded up: the card never meets the control
  assert.equal(P.rowFloor(58, 572, [{ l: 214, t: 71, r: 280, b: 93.2 }]), 98, '[P4]');
  assert.equal(P.wideTop(258, 832, [{ l: 300, t: 84, r: 400, b: 120.3 }]), 125, '[P4] wideTop follows');
});

test('[P5 P8] wideRoom: only controls BELOW the card\'s top and inside its columns cut its height', () => {
  // a control at the card's own top (the row it stands under) does not cut it
  assert.equal(P.wideRoom(100, 258, 832, [{ l: 300, t: 100, r: 400 }], 390), 282, '[P5]');
  assert.equal(P.wideRoom(100, 258, 832, [{ l: 300, t: 101, r: 400 }], 390), 40);
  // the left column's controls and the ones right of it are beside it
  assert.equal(P.wideRoom(100, 258, 832, [{ l: 12, t: 200, r: 246 }, { l: 840, t: 150, r: 880 }], 390), 282, '[P8]');
  assert.equal(P.wideRoom(100, 258, 832, [{ l: 12, t: 200, r: 259 }], 390), 92);
});

test('[P10–P17] wideNoticeMargin: the notices move under the card only where the two meet, never past the screen\'s foot', () => {
  const c = { l: 258, r: 832, t: 100, b: 153 }, vh = 390, M = P.wideNoticeMargin;
  assert.equal(M({ l: 832, r: 900, t: 64, h: 80 }, c, vh), 0, '[P10] right of the card (touching)');
  assert.equal(M({ l: 100, r: 258, t: 64, h: 80 }, c, vh), 0, '[P11] left of the card (touching)');
  assert.equal(M({ l: 484, r: 832, t: 156, h: 80 }, c, vh), 3, '[P12] beginning 3 px under the card: 6 px of gap');
  assert.equal(M({ l: 484, r: 832, t: 159, h: 80 }, c, vh), 0, 'beginning 6 px under it: stays');
  assert.equal(M({ l: 484, r: 832, t: 20, h: 80 }, c, vh), 0, '[P13] ending at the card\'s top');
  assert.equal(M({ l: 484, r: 832, t: 20, h: 81 }, c, vh), 139);
  assert.equal(M({ l: 484, r: 832, t: 120, h: 0 }, c, vh), 0, '[P16] no notice: no margin');
  // (verify-pr445) only "never negative": whether a column taller than the room below is lifted back over the card (0, main)
  //  or stays under it and scrolls (95, draft #446) is the owner's open Q-FLN-1 — not pinned here
  assert.ok(M({ l: 484, r: 832, t: 64, h: 330 }, c, vh) >= 0, '[P17] taller than the room below: never a negative margin');
});

// ---- phonelayout.mjs on a stub page: sideWide, sideLift, sideWideRoom, placeNotices -----------------------------------
// A media query of the forms phonelayout.mjs writes, for a screen `v` {w, h, coarse} (as web-frontier-demo-fix-loop48).
function matches(q, v) {
  return q.split(' and ').every(part => {
    const [k, x] = part.replace(/[()]/g, '').split(':').map(t => t.trim());
    if (k === 'orientation') return (v.w > v.h ? 'landscape' : 'portrait') === x;
    if (k === 'pointer') return (v.coarse ? 'coarse' : 'fine') === x;
    const n = parseFloat(x);
    return { 'max-height': v.h <= n, 'max-width': v.w <= n, 'min-width': v.w >= n }[k] ?? assert.fail(`unknown ${k}`);
  });
}
const PHONE = (w, h) => ({ w, h, coarse: true });
const rect = b => ({ left: b.l, top: b.t, right: b.r, bottom: b.b, width: b.r - b.l, height: b.b - b.t });
const classes = (...on) => { const s = new Set(on); return { contains: c => s.has(c), add: c => s.add(c), remove: c => s.delete(c), toggle: (c, f) => (f ? s.add(c) : s.delete(c)) }; };
const el = (b, extra = {}) => ({ getBoundingClientRect: () => rect(b), getClientRects: () => (b ? [1] : []), dataset: {}, style: {}, classList: classes(), ...extra });
/** A page: `card`, `race`, `panel` boxes, `drawer` open or not, `sel` selector → boxes (the controls querySelectorAll finds). */
function page({ card, race, panel, drawer = 'closed', sel = () => [], sideways = true, raceShown = true }) {
  const raceEl = el(race, { getClientRects: () => (raceShown ? [1] : []) }), style = { top: '' };
  const cardEl = el(card, { style, querySelector: s => (s === '.dg-race' ? raceEl : null) });
  const panelEl = el(panel, { dataset: { drawer } });
  const doc = { body: { classList: classes(...(sideways ? ['dpl-sideways-ok'] : [])) }, getElementById: id => (id === 'panel' ? panelEl : null), querySelectorAll: s => sel(s).map(b => el(b)) };
  return { cardEl, style, doc };
}
function withScreen(v, fn, top = '98px') {
  const had = { mm: globalThis.matchMedia, cs: globalThis.getComputedStyle, ih: globalThis.innerHeight };
  globalThis.matchMedia = q => ({ matches: matches(q, v) });
  globalThis.getComputedStyle = () => ({ visibility: 'visible', top });
  globalThis.innerHeight = v.h;
  try { return fn(); } finally { globalThis.matchMedia = had.mm; globalThis.getComputedStyle = had.cs; globalThis.innerHeight = had.ih; }
}
const AT_667 = { card: { l: 58, t: 98, r: 572, b: 182 }, race: { l: 59, t: 130, r: 571, b: 180 }, panel: { l: 0, t: 170, r: 667, b: 375 } };
const AT_844 = { card: { l: 258, t: 98, r: 832, b: 151 }, race: { l: 259, t: 130, r: 831, b: 150 }, panel: { l: 476, t: 64, r: 832, b: 378 } };

test('[P18] sideWide: the wide sideways place only after "Continue sideways anyway"', () => {
  const v = PHONE(844, 390);
  assert.equal(withScreen(v, () => P.sideWide(page({ ...AT_844 }).doc)), true);
  assert.equal(withScreen(v, () => P.sideWide(page({ ...AT_844, sideways: false }).doc)), false, '[P18] the upright notice still up');
});

test('[P20 P30] sideLift, wide layout: the CSS top unless "Start over" (the top row) reaches lower', () => {
  const v = PHONE(844, 390);
  // nothing in the row reaches under 94: the card keeps its CSS top (no inline top written)
  const a = page({ ...AT_844, sel: () => [{ l: 380, t: 1, r: 469, b: 89 }] });
  a.style.top = '';
  withScreen(v, () => P.sideLift(a.cardEl, a.doc));
  assert.equal(a.style.top, '', '[P20] no inline top at its own place');
  // "Start over" (.sample-reset) reaching 100: the card goes under it — WIDE_TOP_ROW names it
  const b = page({ ...AT_844, sel: s => (s.split(',').map(x => x.trim()).includes('.sample-reset') ? [{ l: 300, t: 64, r: 380, b: 100 }] : []) });
  withScreen(v, () => P.sideLift(b.cardEl, b.doc));
  assert.equal(b.style.top, '104px', '[P30] under "Start over"');
});

test('[P21 P22 P23] sideLift, sheet layout: no lift with the drawer open or no race line; a low control never pushes the card down', () => {
  const v = PHONE(667, 375);
  // the same three-line card the fix-loop48 test lifts to 86 — but the drawer is open: the card keeps its CSS top
  const open = page({ ...AT_667, drawer: 'open' });
  withScreen(v, () => P.sideLift(open.cardEl, open.doc));
  assert.equal(open.style.top, '', '[P21]');
  // the race line has no box (hidden): nothing to lift for
  const hidden = page({ ...AT_667, raceShown: false });
  withScreen(v, () => P.sideLift(hidden.cardEl, hidden.doc));
  assert.equal(hidden.style.top, '', '[P23]');
  // a control of the row reaching lower than SIDE_TOP (foot 120): the line fits — the card stays at its place, not under it
  const fits = { ...AT_667, card: { l: 58, t: 98, r: 572, b: 150 }, race: { l: 59, t: 130, r: 571, b: 148 } };
  const low = page({ ...fits, sel: () => [{ l: 100, t: 80, r: 200, b: 120 }] });
  withScreen(v, () => P.sideLift(low.cardEl, low.doc));
  assert.equal(low.style.top, '', '[P22]');
});

test('[P29] sideWideRoom measures the tabs too (an opened card ends above them)', () => {
  const v = PHONE(844, 390);
  const tabs = { l: 258, t: 330, r: 832, b: 380 };
  const pg = page({ ...AT_844, sel: s => (s.split(',').map(x => x.trim()).includes('#tabs') ? [tabs] : []) });
  assert.equal(withScreen(v, () => P.sideWideRoom(pg.cardEl, pg.doc), '100px'), 222);
});

// placeNotices needs the phone layout started once (module state): a stub document for startPhoneLayout.
function startStub() {
  const node = () => ({ id: '', style: {}, setAttribute() {}, addEventListener() {}, appendChild() {}, set innerHTML(_) {}, lang: '' });
  const doc = { head: { appendChild() {} }, body: { appendChild() {}, classList: classes('dpl-sideways-ok') }, documentElement: {}, createElement: node, addEventListener() {}, getElementById: () => null, querySelectorAll: () => [] };
  const MO = globalThis.MutationObserver;
  globalThis.MutationObserver = class { observe() {} disconnect() {} };
  try { P.startPhoneLayout(doc); } finally { if (MO) globalThis.MutationObserver = MO; else delete globalThis.MutationObserver; }
}
function noticePage({ card, feed, n = 1, off = false, marginTop = '' }) {
  const feedEl = el(feed, { childElementCount: n, scrollHeight: feed.b - feed.t, style: { marginTop, zIndex: '' }, hasAttribute: () => false, removeAttribute() {}, setAttribute() {} });
  const cardEl = el(card, { hidden: false, classList: classes(...(off ? ['dg-off'] : [])) });
  const doc = { body: { classList: classes('dpl-sideways-ok') }, getElementById: id => (id === 'feed' ? feedEl : null), querySelectorAll: () => [] };
  feedEl.ownerDocument = doc;
  return { cardEl, feedEl, doc };
}

test('[P25 P26 P27 P28] placeNotices, wide sideways: under the card where they meet; not on a PC, not for an off card or an empty feed; stable when drawn again', () => {
  startStub();
  const card = { l: 258, t: 100, r: 832, b: 153 };
  const v = PHONE(844, 390);
  // first placement: the feed (64–144) meets the card → margin 95
  const a = noticePage({ card, feed: { l: 484, t: 64, r: 832, b: 144 } });
  withScreen(v, () => P.placeNotices(a.cardEl, a.doc));
  assert.equal(a.feedEl.style.marginTop, '95px');
  // drawn again with the margin in place (the feed's box now 159–239): the margin stays — not measured from the moved box
  const b = noticePage({ card, feed: { l: 484, t: 159, r: 832, b: 239 }, marginTop: '95px' });
  withScreen(v, () => P.placeNotices(b.cardEl, b.doc));
  assert.equal(b.feedEl.style.marginTop, '95px', '[P25]');
  // the card is off (dg-off): nothing to dodge
  const c = noticePage({ card, feed: { l: 484, t: 64, r: 832, b: 144 }, off: true });
  withScreen(v, () => P.placeNotices(c.cardEl, c.doc));
  assert.equal(c.feedEl.style.marginTop, '', '[P26]');
  // no notice in the feed (its box still measured): no margin
  const d = noticePage({ card, feed: { l: 484, t: 64, r: 832, b: 144 }, n: 0 });
  withScreen(v, () => P.placeNotices(d.cardEl, d.doc));
  assert.equal(d.feedEl.style.marginTop, '', '[P28]');
  // a PC (1440x900, the same boxes): the notices keep their place
  const e = noticePage({ card, feed: { l: 484, t: 64, r: 832, b: 144 } });
  withScreen({ w: 1440, h: 900, coarse: false }, () => P.placeNotices(e.cardEl, e.doc));
  assert.equal(e.feedEl.style.marginTop, '', '[P27]');
});

// ---- the browser half runs in PR CI ------------------------------------------------------------------------------------
test('[C1 C2] race-side-check.mjs runs in the walletless-demo job on the built pages, over all three sideways size classes', () => {
  const ci = src('../../.github/workflows/ci.yml');
  const step = ci.split('\n      - name: ').find(s => s.includes('race-side-check.mjs'));
  assert.ok(step, 'a CI step names race-side-check.mjs');
  assert.match(step, /working-directory: permutation-gateway\/demo\n/);
  assert.match(step, /\n\s+run: node race-side-check\.mjs --dir dist-pages --origin "\$ORIGIN" --prefix "\$BASE"\s*(\n|$)/, '[C1]');
  assert.doesNotMatch(step, /--view|--lang/, 'every default view and both languages');
  const views = src('../demo/race-side-check.mjs').match(/view: \{ type: 'string', default: '([^']+)' \}/)[1].split(',').map(s => s.split('x').map(Number));
  const lang = src('../demo/race-side-check.mjs').match(/lang: \{ type: 'string', default: '([^']+)' \}/)[1].split(',');
  assert.deepEqual(lang.sort(), ['en', 'ja']);
  const v = ([w, h]) => ({ w, h, coarse: w < 1000 });
  for (const [w, h] of [[667, 375], [844, 390], [852, 393], [896, 414]]) assert.ok(views.some(x => x[0] === w && x[1] === h), `[C2] ${w}x${h}`);
  assert.ok(views.some(x => matches(P.SIDE_SHEET, v(x))) && views.some(x => matches(P.SIDE_WIDE, v(x))), '[C2] both sideways layouts');
  assert.ok(views.some(x => x[1] > x[0]) && views.some(x => x[0] >= 1000), '[C2] upright and PC');
});
