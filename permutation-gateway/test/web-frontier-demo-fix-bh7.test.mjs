// fix-bh7 — owner Q-BH7-2..8 and -10 as recommended (r0ze 2026-12-07 18:55; inbox 2026-12-07-0946-bug-hunt-1207-questions.md,
// reports/bug-hunt-1207.md). Each test failed on main before the fix (reports/fix-bh7.md lists which assertion).
//   Q-BH7-2 (b)  the wave card names both sizes: the rival hosts' and their leader's (×1.2, capped)
//   Q-BH7-3 (a)  the #513 counter-vote clause on a rival one council from winning
//   Q-BH7-4 (a)  a notice over a drawer opened high (top ≤ 120): under its head row, z 23
//   Q-BH7-5 (a)  co-winners across paths on the same reach turn named together; (c) the player's countdown drops once a rival reached
//   Q-BH7-6 (a)  only the castles counting for reachAt hide the countdown under an arrival
//   Q-BH7-7 (a)  a council tie that chose nobody says the tie's reason
//   Q-BH7-8 (a)  a village's building land excludes tiles another nation owns
//   Q-BH7-10 (a) a camp's home tile is never building land, the camp up or cleared
// Keyless: pure functions, the in-process demo world (keyless viewer), a stub page for phonelayout.mjs. No port, no key.
import { test, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as H from '../demo/src/goalhud.mjs';
import * as G from '../screens/demogoal.mjs';
import * as D from '../screens/demodiplo.mjs';
import * as W from '../screens/world.mjs';
import * as P from '../demo/src/phonelayout.mjs';
import * as PL from '../../permutation-server/web/frontier/fplots.mjs';
import { firstWin } from '../screens/demowin.mjs';
import { createLive } from '../screens/liveworld.mjs';
import { tileHex, hexDistance } from '../../permutation-server/web/frontier/fgeo.mjs';
import { setLang } from '../../permutation-server/web/lang.mjs';

afterEach(() => setLang('ja'));
const EN = f => { setLang('en'); try { return f(H.TEXT.en); } finally { setLang('ja'); } };
const JA = f => { setLang('ja'); return f(H.TEXT.ja); };

// ------------------------------------------------------------------ Q-BH7-2 (b) the wave card
test('Q-BH7-2 (b): the wave line names the rival hosts\' size and their leader\'s; one size when they are equal', () => {
  assert.equal(EN(t => t.wave(3, 100, 120)), 'Next rival attack wave in 3 turns (rival hosts about 100; their leader about 120)');
  assert.equal(EN(t => t.wave(0, 100, 120)), 'Next rival attack wave this turn (rival hosts about 100; their leader about 120)');
  assert.equal(JA(t => t.wave(3, 100, 120)), 'ほかの国の次の攻撃の波まで 3 ターン（ほかの国の軍勢 約100兵・ライバル 約120兵）');
  assert.equal(JA(t => t.wave(0, 100, 120)), 'ほかの国の次の攻撃の波：このターン（ほかの国の軍勢 約100兵・ライバル 約120兵）');
  // capped: both 30,000 — one size, as before; an old record without the leader's size — as before
  assert.equal(EN(t => t.wave(3, 30000, 30000)), 'Next rival attack wave in 3 turns (about 30,000 troops a host)');
  assert.equal(EN(t => t.wave(3, 100)), 'Next rival attack wave in 3 turns (about 100 troops a host)');
  assert.equal(JA(t => t.wave(3, 100, null)), 'ほかの国の次の攻撃の波まで 3 ターン（1軍勢 約100兵）');
});

test('Q-BH7-2 (b): the world\'s record gives the leader\'s size of the card\'s wave — what the leader\'s host marches with', async () => {
  let real = 1_000_000;
  const a = await createLive({ viewer: await W.viewer({ keyless: true }), keyless: true, stage: 'none', opening: true, territory: true, nations: true, landUpkeep: true, landClaim: true, turn: 12, delay: 3, landMs: 400, wall: () => real, goal: true });
  a.seen(); real += 4_000; a.clock();
  const nation = 5, leader = G.leaderOf(nation);   // the leader is Borealis (1), the delayed one: the card counts to its turn
  assert.equal(a.testPlay.join(nation).ok, true);
  const seen = new Map();
  for (let i = 0; i < 200 && !a.goal().result; i++) {
    real += 6_000; a.clock();
    const g = a.goal();
    if (g.nextWave !== null && !seen.has(g.nextWave)) seen.set(g.nextWave, { base: g.waveTroops, lead: g.waveLeaderTroops });
  }
  const waves = a.goalLog().filter(x => x.kind === 'wave' && x.troops);
  let n = 0;
  for (const [at, card] of seen) {
    const lw = waves.find(w => w.bell === at && w.nation === leader);
    if (!lw) continue;
    n++;
    assert.equal(card.lead, lw.troops, `wave at ${at}: the card's leader size is the leader host's troops`);
    assert.equal(card.lead, Math.min(G.DEMO_GOAL.waveCap, Math.round(card.base * 1.2)));
    for (const w of waves.filter(x => x.bell === at && x.nation !== leader)) assert.equal(w.troops, card.base, `wave at ${at}: the other hosts march the base size`);
  }
  assert.ok(n >= 2, `at least two leader waves seen (${n})`);
});

// ------------------------------------------------------------------ Q-BH7-3 (a) the counter-vote clause one council from winning
const DIPG = { turn: 140, posted: 43, player: 0, leader: 2, need: 0, castles: [], progress: [], paths: ['diplomacy'], result: null,
  diplomacy: { rules: { needStreak: 2, needVotes: 3, sessionEvery: 30, firstSession: 50, maxSpend: 2, favourPerVote: 20 }, start: 43, nextSession: 153,
    streak: { nation: 1, count: 1 }, leaning: { 0: 1, 3: 1, 4: 1, 5: 0, 2: 0 }, sessions: [{ bell: 93 }, { bell: 123, chosen: 1 }], favour: [0, 0, 40, 0, 0, 0],
    counter: { by: 2, against: 1, k: 2 } } };
test('Q-BH7-3 (a): a rival one council from winning carries "Cinder can vote 2 against" (EN/JA, side short form)', () => {
  const r = H.raceModel(DIPG);
  assert.equal(r.rival.nation, 1);
  assert.equal(EN(t => H.raceLine(r, t)).split(' · ')[0], 'Race: Borealis (council 1/2; Cinder can vote 2 against) — wins if chosen at turn 153 (in 13 turns)');
  assert.equal(JA(t => H.raceLine(r, t)).split(' · ')[0], '競争：ボレアリス（世界会議 1/2・シンダーが反対票を2つ入れられます）ターン 153 の会議で選ばれると勝ち（あと13ターン）');
  assert.equal(EN(t => H.raceLine(r, t, true)).split(' · ')[0], 'Race: Borealis (council 1/2 (Cinder −2)) — wins if chosen at turn 153 (in 13 turns)');
  // without the counter: the line as before
  const g = { ...DIPG, diplomacy: { ...DIPG.diplomacy, counter: null } };
  assert.equal(EN(t => H.raceLine(H.raceModel(g), t)).split(' · ')[0], 'Race: Borealis (council 1/2) — wins if chosen at turn 153 (in 13 turns)');
});

// ------------------------------------------------------------------ Q-BH7-5 (a) + (c) cross-path ties, the player's countdown
const F65 = JSON.parse(readFileSync(new URL('./fixtures/fix-lp65-race-fjordal-castles-earlier.json', import.meta.url), 'utf8'));
const crossAt = (turn, emberReached = true) => {
  const G0 = F65.look, ME = G0.player;
  const at = G0.science.at.map((a, i) => (i === ME ? [80, 108, null, null] : i === 4 ? [79, 109, emberReached ? 134 : null, null] : a));
  const known = G0.science.known.map((k, i) => (i === ME ? 2 : i === 4 ? (emberReached ? 3 : 2) : k));
  return { ...G0, turn, science: { ...G0.science, at, known } };
};
test('Q-BH7-5 (a): Borealis\'s castles and Ember\'s 3rd tech both at 134 — both named, each with its path, as the judge rules', () => {
  const g = crossAt(134), r = H.raceModel(g);
  assert.deepEqual(firstWin([{ path: 'territory', bell: 134, nations: [1] }, { path: 'science', bell: 134, nations: [4] }]).nations, [1, 4]);
  assert.equal(r.rival.nation, 1);
  assert.deepEqual(r.rival.cross.map(c => [c.nation, c.path]), [[4, 'science']]);
  assert.equal(EN(t => H.raceLine(r, t)), 'Race: Borealis (holds 3/3 flag castles) + Ember (science 3/3) — their win is being confirmed · You: science 2/3');
  assert.equal(JA(t => H.raceLine(r, t)), '競争：ボレアリス（旗の城 3/3 を保持）とエンバー（科学 3/3）勝ちを確かめています · あなた：科学 2/3');
});
test('Q-BH7-5 (a): a rival on another path reached at a different turn is not a co-winner', () => {
  const G0 = crossAt(135);
  const g = { ...G0, science: { ...G0.science, at: G0.science.at.map((a, i) => (i === 4 ? [79, 109, 135, null] : a)) } };
  const r = H.raceModel(g);
  assert.equal(r.rival.cross, undefined);
  assert.match(EN(t => H.raceLine(r, t)), /^Race: Borealis \(holds 3\/3 flag castles\) — its win is being confirmed/);
});
test('Q-BH7-5 (c): once a rival has reached (Borealis at 134), the player\'s half shows its count only, no turns', () => {
  const r = H.raceModel(crossAt(134, false));
  assert.equal(r.rival.nation, 1);
  assert.equal(r.you.late, true);
  assert.equal(EN(t => H.raceLine(r, t)), 'Race: Borealis (holds 3/3 flag castles) — its win is being confirmed · You: science 2/3');
  assert.equal(H.rivalReachedBy(crossAt(134, false), 134, 6), true);
  assert.equal(H.rivalReachedBy(crossAt(133, false), 133, 6), false, 'before the reach turn nobody has reached');
});

// ------------------------------------------------------------------ Q-BH7-6 (a) an arrival beyond the needed castles
test('Q-BH7-6 (a): an arrival on a 4th castle (need 3) keeps "about 7 turns"; one on a counting castle still hides it', () => {
  const rules = { ...G.DEMO_GOAL };
  const castles = [
    { nation: 0, p: 1, q: 0, tile: 6, holder: 5, since: 100 }, { nation: 1, p: 0, q: 1, tile: 6, holder: 5, since: 101 },
    { nation: 2, p: -1, q: 1, tile: 7, holder: 5, since: 102 }, { nation: 3, p: -1, q: 0, tile: 9, holder: 5, since: 110 },
    { nation: 4, p: 0, q: -1, tile: 6, holder: 4, since: 0 }, { nation: 5, p: 1, q: -1, tile: 6, holder: 5, since: 0 }];
  const turn = 115, need = G.needOf(castles.length, rules, G.mostOwn(castles)), progress = G.progressOf({ castles, bell: turn, postedBell: 43, rules });
  assert.equal(need, 3);
  assert.deepEqual(progress[5].castles.map(c => c.longAt), [120, 121, 122, 130]);
  const base = { turn, posted: 43, player: 5, leader: 1, need, rules, castles, progress, paths: ['territory'], result: null, favours: [1, 2, 3, 4, 5, 6] };
  const line = arriving => EN(t => H.raceLine(H.raceModel({ ...base, arriving }), t));
  assert.equal(line([]), 'You: hold 3/3 flag castles, about 7 turns');
  assert.equal(line([{ p: -1, q: 0, tile: 9, bell: 114, nation: 1 }]), 'You: hold 3/3 flag castles, about 7 turns', 'the 4th (longAt 130) does not count for reachAt 122');
  assert.equal(line([{ p: -1, q: 1, tile: 7, bell: 114, nation: 1 }]), 'You: hold 3/3 flag castles', 'the 3rd (longAt 122) counts: no countdown');
});

// ------------------------------------------------------------------ Q-BH7-7 (a) the tie reason when nobody is chosen
const started = () => { const st = D.createDiplomacy({ ...D.DEMO_DIPLOMACY, firstSession: 50, sessionEvery: 25 }); st.start = 0; return st; };
const lastSession = (st, me) => D.recordOf(st, me, 51).recent.find(x => x.kind === 'session');
test('Q-BH7-7 (a): equal aid, both at 3 → "(tie: equal aid)" / 「（同票：援助も同じ）」', () => {
  const st = started();
  D.session(st, 50, { 0: 3, 1: 3, 2: 3, 3: 0, 4: 0, 5: 0 });
  const x = lastSession(st, 3);
  assert.equal(x.chosen, null);
  assert.equal(EN(t => H.councilCountLine(x, 3, st.rules, t)), 'Turn 50 council: you 3 votes · Aster 3 → nobody chosen (tie: equal aid)');
  assert.equal(JA(t => H.councilCountLine(x, 3, st.rules, t)), 'ターン 50 の会議：あなた 3票・アステル 3票 → だれも選ばれず（同票：援助も同じ）');
});
test('Q-BH7-7 (a): a tie won on aid by a nation short of real votes → "(tie: X lacked 3 nations)"', () => {
  const st = started(); st.aid.push({ from: 3, to: 1, units: 6, bell: 10 }); st.favour[3] = 40;
  D.session(st, 50, { 0: null, 1: 3, 2: 3, 3: 0, 4: 0, 5: 0 }, { 3: { buy: 1, counter: {} } });
  const x = lastSession(st, 3);
  assert.equal(EN(t => H.councilCountLine(x, 3, st.rules, t)), 'Turn 50 council: you 3 votes (+1 bought) · Aster 3 → nobody chosen (tie: your nation lacked 3 nations)');
  assert.equal(JA(t => H.councilCountLine(x, 3, st.rules, t)), 'ターン 50 の会議：あなた 3票（買った票 +1）・アステル 3票 → だれも選ばれず（同票：あなたの国は3国の票に届かず）');
  // seen by another nation: the short one is named
  assert.match(EN(t => H.councilCountLine(x, 0, st.rules, t)), /nobody chosen \(tie: Dunmar lacked 3 nations\)$/);
});
test('Q-BH7-7 (a): no top tie — the votes needed, as before', () => {
  const st = started();
  D.session(st, 50, { 0: 3, 1: 3, 2: null, 3: null, 4: null, 5: null });
  const x = lastSession(st, 3);
  assert.equal(x.chosen, null);
  assert.equal(x.tied, null);
  assert.equal(EN(t => H.councilCountLine(x, 3, st.rules, t)), 'Turn 50 council: you 2 votes → nobody chosen (3 nations needed)');
  assert.equal(H.nobodyWhy(x, 3, st.rules), null);
  // nobody voted: all six "tie" at 0 — no tie reason
  const st0 = started();
  D.session(st0, 50, { 0: null, 1: null, 2: null, 3: null, 4: null, 5: null });
  const x0 = lastSession(st0, 3);
  assert.equal(x0.tied?.length, 6);
  assert.equal(EN(t => H.councilCountLine(x0, 3, st0.rules, t)), 'Turn 50 council: you 0 votes → nobody chosen (3 nations needed)');
  // equal aid, tied at 2 real votes each: short of the votes anyway — the votes needed
  const st2 = started();
  D.session(st2, 50, { 0: 3, 1: 3, 2: 0, 4: 0, 3: null, 5: null });
  const x2 = lastSession(st2, 3);
  assert.deepEqual(x2.tied, [0, 3]);
  assert.match(EN(t => H.councilCountLine(x2, 3, st2.rules, t)), /nobody chosen \(3 nations needed\)$/);
});

// ------------------------------------------------------------------ Q-BH7-4 (a) notices over a drawer opened high
// (a stub page for phonelayout.mjs placeNotices: the shape of test-gaps-46-landscape-notice / bug-hunt-1207 repro-notice/harness.mjs)
function matches(q, v) {
  return q.split(' and ').every(part => {
    const [k, x] = part.replace(/[()]/g, '').split(':').map(t => t.trim());
    if (k === 'orientation') return (v.w > v.h ? 'landscape' : 'portrait') === x;
    if (k === 'pointer') return (v.coarse ? 'coarse' : 'fine') === x;
    const n = parseFloat(x);
    return { 'max-height': v.h <= n, 'max-width': v.w <= n, 'min-width': v.w >= n }[k];
  });
}
const PHONE = (w, h) => ({ w, h, coarse: true });
function withScreen(v, fn) {
  const had = { mm: globalThis.matchMedia, cs: globalThis.getComputedStyle, ih: globalThis.innerHeight };
  globalThis.matchMedia = q => ({ matches: matches(q, v) });
  globalThis.getComputedStyle = e => ({ visibility: 'visible', zIndex: 'auto', top: '150px', position: 'sticky', ...(e?.cs ?? {}) });
  globalThis.innerHeight = v.h;
  try { return fn(); } finally { globalThis.matchMedia = had.mm; globalThis.getComputedStyle = had.cs; globalThis.innerHeight = had.ih; }
}
const rect = b => (b ? { left: b.l, top: b.t, right: b.r, bottom: b.b, width: b.r - b.l, height: b.b - b.t } : { left: 0, top: 0, right: 0, bottom: 0, width: 0, height: 0 });
const classes = (...on) => { const s = new Set(on); return { contains: c => s.has(c), add: c => s.add(c), remove: c => s.delete(c), toggle: (c, f) => (f ? s.add(c) : s.delete(c)), list: s }; };
const el = (b, extra = {}) => ({ getBoundingClientRect: () => rect(b), getClientRects: () => (b ? [1] : []), dataset: {}, classList: classes(), cs: {}, ...extra, style: { ...(extra.style ?? {}) } });
const cssStyle = () => { const p = {}; return { getPropertyValue: k => p[k] ?? '', setProperty: (k, v) => { p[k] = v; }, props: p }; };
function page({ card = null, cardClasses = [], race = null, feed, n = 1, scroll, feedStyle = {}, panel = null, drawer = 'closed', heads = [], tabs = null, sideways = true }) {
  const raceEl = race && el(race);
  const cardEl = el(card, { hidden: false, scrollTop: 0, classList: classes(...cardClasses), cs: { zIndex: '21' }, style: cssStyle(), querySelector: s => (s === '.dg-race' ? raceEl : null) });
  const feedEl = el(feed, { childElementCount: n, firstElementChild: n ? {} : null, scrollHeight: scroll ?? feed.b - feed.t, hasAttribute: () => false, removeAttribute() {}, setAttribute() {}, style: { marginTop: '', zIndex: '', maxHeight: '', overflowY: '', ...feedStyle } });
  const panelEl = panel && el(panel, { dataset: { drawer }, cs: { zIndex: '22' } });
  const headEls = heads.map(h => Object.assign(el({ l: 300, t: h.b - 30, r: 340, b: h.b }, { cs: { visibility: h.hidden ? 'hidden' : 'visible' } }), { sel: h.x ? '#panel [data-act="drawer-close"]' : '#panel .panel-head' }));
  const tabsEl = tabs && el(tabs.box, { cs: { visibility: tabs.hidden ? 'hidden' : 'visible' } });
  const pick = s => {
    const parts = s.split(',').map(x => x.trim()), out = [];
    if (parts.includes('#panel') && panelEl) out.push(panelEl);
    if (parts.includes('#tabs') && tabsEl) out.push(tabsEl);
    out.push(...headEls.filter(h => parts.includes(h.sel)));
    return out;
  };
  const doc = { body: { classList: classes(...(sideways ? ['dpl-sideways-ok'] : [])) }, getElementById: id => ({ feed: feedEl, panel: panelEl })[id] ?? null, querySelectorAll: pick };
  feedEl.ownerDocument = doc;
  return { cardEl, feedEl, doc };
}
let startedOnce = false;
function start() {
  if (startedOnce) return;
  const node = () => ({ id: '', style: {}, setAttribute() {}, addEventListener() {}, appendChild() {}, set innerHTML(_) {}, lang: '' });
  const doc = { head: { appendChild() {} }, body: { appendChild() {}, classList: classes() }, documentElement: {}, createElement: node, addEventListener() {}, getElementById: () => null, querySelectorAll: () => [] };
  const MO = globalThis.MutationObserver;
  globalThis.MutationObserver = class { observe() {} disconnect() {} };
  try { P.startPhoneLayout(doc); } finally { if (MO) globalThis.MutationObserver = MO; else delete globalThis.MutationObserver; }
  startedOnce = true;
}
const place = (v, pg) => { start(); withScreen(v, () => P.placeNotices(pg.cardEl, pg.doc)); return { ...pg.feedEl.style, cardCap: pg.cardEl.style.props?.['--dpl-cap'] ?? '' }; };
const UP = PHONE(375, 667), TABS = { box: { l: 0, t: 609, r: 375, b: 667 } }, FULL = { l: 0, t: 60, r: 375, b: 609 };
const off = { card: { l: 8, t: 150, r: 295, b: 214 }, cardClasses: ['dg-off'], drawer: 'open', tabs: TABS, sideways: false };
test('Q-BH7-4 (a): upright, the drawer at full height (top 60) — a short notice lies over its content, z 23', () => {
  const s = place(UP, page({ ...off, feed: { l: 8, t: 212, r: 367, b: 292 }, panel: FULL, heads: [{ b: 104 }] }));
  assert.equal(s.zIndex, '23', 'over the drawer (z 22), not under it');
  // (merge of fix-lp66 #522, loop-play66 BREAK-3: an open drawer makes room for the notice — it begins right under the head row
  //  and the drawer's content starts under it, so no drawer button is under a notice; alone, fix-bh7 left it where it was: '')
  assert.equal(s.marginTop, '-102px', 'top 212 - 102 = 110 = head foot 104 + 6 (fix-lp66: directly under the head row)');
});
test('Q-BH7-4 (a): a notice that would meet the high drawer\'s head row goes under it (top 120, head foot 164)', () => {
  const s = place(UP, page({ ...off, feed: { l: 8, t: 112, r: 367, b: 192 }, panel: { ...FULL, t: 120 }, heads: [{ b: 164 }] }));
  assert.equal(s.zIndex, '23');
  assert.equal(s.marginTop, '58px', 'top 112 + 58 = 170 = head foot 164 + 6');
});
test('Q-BH7-4 (a): sideways 568x320, the half drawer at 111 — under the head row, z 23', () => {
  const s = place(PHONE(568, 320), page({ card: { l: 58, t: 98, r: 473, b: 129 }, cardClasses: ['dg-off', 'dg-auto-fold'], feed: { l: 240, t: 108, r: 560, b: 170 }, panel: { l: 0, t: 111, r: 568, b: 262 }, drawer: 'open', heads: [{ b: 155 }], tabs: { box: { l: 0, t: 262, r: 568, b: 320 } } }));
  assert.equal(s.zIndex, '23');
  assert.equal(s.marginTop, '53px');
});
test('Q-BH7-4 (a): the drawer closed — nothing changes (no z, no margin for a notice clear of everything)', () => {
  const s = place(UP, page({ ...off, drawer: 'closed', feed: { l: 8, t: 212, r: 367, b: 292 }, panel: { l: 0, t: 520, r: 375, b: 609 }, heads: [] }));
  assert.equal(s.zIndex, '');
});

// ------------------------------------------------------------------ Q-BH7-8 (a) / Q-BH7-10 (a) the village's building land
test('Q-BH7-8 (a): plotLand drops tiles `foreign` says another nation owns; without it, the disc as before', () => {
  const v = { p: 2, q: 0, tile: 22, tier: 2 }, all = PL.plotLand(v, []);
  const gone = all.filter(x => x.land === 'village').slice(0, 3), key = x => `${x.p},${x.q},${x.tile}`, set = new Set(gone.map(key));
  const kept = PL.plotLand(v, [], (p, q, tile) => set.has(`${p},${q},${tile}`));
  assert.equal(kept.length, all.length - 3);
  assert.ok(!kept.some(x => set.has(key(x))));
  assert.equal(kept[0].land, 'home', 'the home tile stays');
  const ctx = { village: v, own: [], plots: [], info: () => ({ terrain: 0, resource: 0, blocked: false }), foreign: (p, q, tile) => set.has(`${p},${q},${tile}`) };
  assert.deepEqual(PL.plotJudge(0, gone[0], ctx), { ok: false, code: 'NotYourLand' });
  assert.ok(!PL.plotOptions(0, ctx).some(x => set.has(key(x))));
});

async function liveWorld(extra = {}) {
  let real = 1_000_000;
  const live = createLive({ viewer: await W.viewer({ keyless: true }), keyless: true, stage: 'none', opening: true, territory: true, nations: true, landUpkeep: true, landClaim: true,
    turn: 12, delay: 3, landMs: 400, wall: () => real, ...extra });
  live.seen();
  const step = ms => { real += ms; live.clock(); };
  step(4_000);
  return { live, step, turn: () => step(12_000) };
}
test('Q-BH7-8 (a): after 300 turns as nation 0, no tile of the village\'s disc that another nation owns is offered, and a Build there is NotYourLand', async () => {
  const { live, step, turn } = await liveWorld({ goal: true, science: true, economy: true, plots: true });
  live.testPlay.join(0); step(6_000);
  for (let i = 0; i < 300; i++) turn();
  const land = live.testPlay.land(), rec = live.plots();
  const owner = o => land[`${o.p},${o.q}`]?.owners?.[o.tile];
  const foreign = PL.plotLand(rec.village, []).filter(o => o.land === 'village' && ![undefined, 255, 0].includes(owner(o)));
  assert.ok(foreign.length > 0, 'the premise: another nation owns tiles of the disc');
  for (const opts of Object.values(rec.options)) assert.ok(!opts.some(o => ![undefined, 255, 0].includes(owner(o))), 'no foreign tile offered');
  for (const f of foreign) {
    assert.equal(live.testPlay.plotInfo(f.p, f.q, f.tile).foreign, true);
    assert.equal(live.order('Build', { item: 0, tile: { p: f.p, q: f.q, tile: f.tile } }, null).error, 'PlotRule: NotYourLand');
  }
});
test('Q-BH7-10 (a): a camp\'s home tile stays blocked for buildings after the camp is cleared (the camp comes back there)', async () => {
  const w = await liveWorld({ camps: true, plots: true });
  const { live } = w;
  assert.equal(live.campsTest.join(3).ok, true);
  w.turn(); w.step(6_000);
  const me = () => live.summary().me, [p, q] = me().village;
  assert.equal(live.order('Train', { unit: 0, n: 500 }, null).ok, true);
  assert.equal(live.order('Muster', { unit: 0, troops: 500, tile: me().tile }, { p, q }).ok, true);
  w.turn(); w.turn();
  const camp = live.camps().camps.find(c => c.p === p && c.q === q);
  const vt = tileHex(p, q, me().tile), ct = tileHex(p, q, camp.tile);
  assert.equal(hexDistance(vt.q, vt.r, ct.q, ct.r), 3, 'the premise: in the village\'s land at tier 3 (PLOT_LAND_RADIUS)');
  assert.equal(live.testPlay.plotInfo(p, q, camp.tile).blocked, true, 'blocked while the camp is up');
  const host = me().hosts.find(h => h.troops === 500), r = live.campsTest.march(host.id, { p, q, tile: camp.tile });
  assert.equal(r.ok, true);
  while (live.turn() <= r.arrive + 2) w.turn();
  assert.equal(live.province(p, q).camp.state, 0, 'cleared');
  assert.equal(live.testPlay.plotInfo(p, q, camp.tile).blocked, true, 'still blocked once cleared');
  // the rule then refuses it at tier 3, where the tile is the village's land
  const ctx = { village: { ...live.plots().village, tier: 3 }, own: [], plots: [], info: (a, b, c) => live.testPlay.plotInfo(a, b, c) };
  assert.equal(PL.plotJudge(0, { p, q, tile: camp.tile }, ctx).code, 'PlotBlocked');
});

// (live-playtest-1215, owner Q-LPT-2 (a)) The live war's turn-25 council (seed 1, the record read in that playtest): Aster had
// 2 nations' votes and bought 1 favour vote — total 3, base 2 → nobody chosen. The line said "Aster 3 → nobody chosen (3
// nations needed)"; it now says what the 3 is made of, as the player's own votes already did.
test('Q-LPT-2: a top rival\'s bought favour votes are said next to its total ("Aster 3 (1 bought)")', () => {
  const x = { bell: 69, no: 1, base: [2, 0, 0, 0, 0, 0], total: [3, 0, 0, 0, 0, 0], chosen: null, streak: 0, spend: { 0: { buy: 1, counter: {} } } };
  const rules = { needVotes: 3, needStreak: 2, tieBreak: 'aid' };
  assert.match(EN(t => H.councilCountLine(x, 3, rules, t, { stamped: true })), /^Council: you 0 votes · Aster 3 \(1 bought\) → nobody chosen \(3 nations needed\)$/);
  assert.match(JA(t => H.councilCountLine(x, 3, rules, t, { stamped: true })), /^会議：あなた 0票・アステル 3票（買った票 1） → だれも選ばれず（3国の票が必要）$/);
  // a rival that bought nothing reads as before
  const y = { ...x, base: [3, 0, 0, 0, 0, 0], total: [3, 0, 0, 0, 0, 0], spend: {} };
  assert.match(EN(t => H.councilCountLine(y, 3, rules, t, { stamped: true })), /· Aster 3 → /);
});
