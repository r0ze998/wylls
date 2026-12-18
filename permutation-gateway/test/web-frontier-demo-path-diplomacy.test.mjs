// path-diplomacy (r0ze 2026-12-07 23:41, inbox 2026-12-07-2342 / 2345) — the diplomacy win path's effects and tiles on
// the walletless demo (demo/src/diplomacyfx.mjs). VISUAL ONLY: these tests drive the REAL council rules
// (screens/demodiplo.mjs: requests, aid caravans, deliveries, truces, sessions) to make real log entries, and check that
//   1. each game event yields the effect it should (aid → goods leave, delivered → coins + "+N favour", truce → olive
//      ripples + the peace mark, kept / broken, favour taken back, the player's ballot, the council's ballots → the
//      chosen seat, elected), and nothing for other nations' small acts beyond a quiet cue;
//   2. nothing the presentation reads is changed (deep-frozen inputs; the diplomacy state's JSON is identical after);
//   3. the effects respect the motion level through the real fx engine: full / reduced (no travel) / off (only the
//      information effects: captions and favour numbers, shown plainly); the still tiles (council seat, peace mark,
//      gift road) are computed from the record;
//   4. EN/JA texts have the same keys; the page starts it (page-app.mjs) and never imports a key or wallet module.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { setLang } from '../../permutation-server/web/lang.mjs';
import * as D from '../screens/demodiplo.mjs';
import * as P from '../demo/src/diplomacyfx.mjs';
import { createEngine } from '../../permutation-server/web/frontier/fx/engine.mjs';
import { installEffects } from '../../permutation-server/web/frontier/fx/effects.mjs';
import { installPieces } from '../../permutation-server/web/frontier/fx/pieces.mjs';

const src = f => readFileSync(new URL(f, import.meta.url), 'utf8');
const deepFreeze = o => { if (o && typeof o === 'object' && !Object.isFrozen(o)) { Object.freeze(o); for (const v of Object.values(o)) deepFreeze(v); } return o; };
const PLAYER = 0;
// six castles, one a nation, on distinct tiles of province (0,0)
const CASTLES = [0, 1, 2, 3, 4, 5].map(n => ({ nation: n, p: 0, q: 0, tile: 3 + n * 7, holder: n, since: 0 }));
const recordOf = (st, b) => ({ player: PLAYER, turn: b, castles: CASTLES, diplomacy: (() => { const r = D.recordOf(st, PLAYER, b); for (const c of r.caravans) c.at = { p: 0, q: 0, tile: 10 }; return r; })() });
const path = n => Array.from({ length: n }, (_, i) => ({ q: i, r: 0 }));
const json = st => JSON.stringify(st, (k, v) => (v instanceof Map ? [...v] : v));

/** A real council game: start, requests, the player's aid on the road and delivered, a war mediated (kept), another broken, two sessions. */
function play() {
  const st = D.createDiplomacy();
  st.start = 0;
  const step = [];
  const snap = b => { step.push({ b, seen: st.log.length, rec: recordOf(st, b) }); };
  snap(0);
  D.postRequests(st, 10, [1, 2, 3, 4, 5]);
  const req = st.requests.find(r => r.nation === 2);
  const sent = D.sendAid(st, { from: PLAYER, request: req.id, path: path(7), stores: [500, 500, 500], bell: 10 });
  assert.ok(sent.ok, `aid sent (${sent.code})`);
  snap(10);
  D.deliver(st, sent.caravan.arrive);
  snap(sent.caravan.arrive);
  // a war between 3 and 4 (both lose 80+), mediated by the player, kept after truceBells
  D.recordLoss(st, 15, 3, 4, 90); D.recordLoss(st, 15, 4, 3, 90);
  assert.ok(D.mediate(st, { by: PLAYER, a: 3, b: 4, bell: 16 }).ok, 'truce made');
  snap(16);
  D.settleTruces(st, 16 + st.rules.truceBells);
  snap(16 + st.rules.truceBells);
  // a second war between 1 and 5 mediated by the player, broken by a fresh clash
  D.recordLoss(st, 40, 1, 5, 90); D.recordLoss(st, 40, 5, 1, 90);
  assert.ok(D.mediate(st, { by: PLAYER, a: 1, b: 5, bell: 41 }).ok, 'second truce');
  D.recordLoss(st, 43, 1, 5, 5);
  snap(43);
  // two sessions: four nations name Borealis (1) both times → chosen 1/2, then 2/2 (elected)
  const votes = { 0: 1, 2: 1, 3: 1, 4: 1, 5: 2, 1: 3 };
  D.session(st, 50, votes); snap(50);
  D.session(st, 80, votes); snap(80);
  return { st, step };
}

/** A context whose every method returns nothing (the fx rule 3), counting calls. */
function proxyCtx() { const calls = { n: 0 }; return new Proxy({}, { get: (o, k) => (k === 'calls' ? calls : k in o ? o[k] : () => { calls.n++; }), set: (o, k, v) => { o[k] = v; return true; } }); }
function engine(mode) {
  const fx = createEngine({ motion: () => mode, audio: () => ({ play: () => false }) });
  installEffects(fx); installPieces(fx);
  return fx;
}

test('each real council event yields its effect; the player\'s own get the loud form (tags, favour numbers)', () => {
  const { st, step } = play();
  const kinds = [];
  for (let i = 1; i < step.length; i++) {
    const entries = st.log.slice(step[i - 1].seen, step[i].seen);
    for (const e of P.diploFxEvents(entries, { prev: step[i - 1].rec, next: step[i].rec })) kinds.push(e);
  }
  const by = k => kinds.filter(e => e.kind === k);
  assert.equal(by('aid').length, 1); assert.equal(by('aid')[0].own, true); assert.equal(by('aid')[0].to, 2);
  assert.deepEqual(by('aid')[0].at, { p: 0, q: 0, tile: 10 }, 'the goods leave from where the caravan stands');
  assert.equal(by('delivered').length, 1); assert.ok(by('delivered')[0].favour > 0, 'favour credited on delivery');
  assert.deepEqual(by('delivered')[0].at, { p: 0, q: 0, tile: 10 }, 'its last place on the road is kept for the landing');
  assert.equal(by('truce').length, 2); assert.ok(by('truce').every(e => e.own));
  assert.equal(by('kept').length, 1); assert.equal(by('kept')[0].favour, st.rules.mediationFavour);
  assert.equal(by('broken').length, 1); assert.deepEqual([by('broken')[0].a, by('broken')[0].b], [1, 5]);
  const ses = by('session');
  assert.equal(ses.length, 2);
  assert.equal(ses[0].chosen, 1); assert.equal(ses[0].streak, 1); assert.equal(ses[1].streak, 2); assert.equal(ses[0].mine, false);
  assert.equal(ses[0].ballots.length, 6, 'every nation\'s ballot flies (none to itself)');
  assert.ok(ses[0].ballots.every(b => b.from !== b.to));
  assert.equal(by('elected').length, 1); assert.equal(by('elected')[0].nation, 1);
  // the card's favour line: every change of the player's favour between two reads (+ on delivery and the kept truce)
  const fc = by('favourCard');
  assert.ok(fc.length >= 2 && fc.every(e => e.delta !== 0), `favour changes told on the card (${fc.map(e => e.delta)})`);
  assert.ok(fc.some(e => e.delta === st.rules.mediationFavour), 'the kept truce\'s favour');
  // log lines the presentation stays quiet on: requests, expiries
  assert.ok(!kinds.some(e => e.kind === 'request' || e.kind === 'expired'));
});

test('the player\'s ballot, +1 vote and a counter-vote (pledge before → after) fly; abstaining flies home; favour taken back', () => {
  const prev = { player: PLAYER }, next = { player: PLAYER };
  const ev = P.diploFxEvents([], { prev, next, pledge: { before: { vote: null, buy: 0, counter: {} }, after: { vote: 3, buy: 1, counter: { 4: 1 } }, seq: 1 } });
  assert.deepEqual(ev.map(e => [e.kind, e.from, e.to]), [['vote', 0, 3], ['buy', 0, 0], ['counter', 0, 4]]);
  const ab = P.diploFxEvents([], { prev, next, pledge: { before: { vote: 3, buy: 0, counter: {} }, after: { vote: null, buy: 0, counter: {} }, seq: 2 } });
  assert.deepEqual(ab.map(e => [e.kind, e.to]), [['vote', null]]);
  assert.deepEqual(P.diploFxEvents([], { prev, next, pledge: { before: { vote: 3, buy: 1, counter: {} }, after: { vote: 3, buy: 1, counter: {} }, seq: 3 } }), [], 'nothing changed: nothing flies');
  // favour taken back: from the player only
  const fb = P.diploFxEvents([{ bell: 9, kind: 'favour-back', from: 0, to: 2, favour: 4 }, { bell: 9, kind: 'favour-back', from: 3, to: 2, favour: 4 }], { prev, next });
  assert.deepEqual(fb.map(e => [e.kind, e.delta]), [['favour', -4]]);
});

test('the presentation never changes state: frozen records and log entries, the diplomacy state identical after', () => {
  const { st, step } = play();
  const before = json(st);
  const fx = engine('full');
  let played = 0;
  for (let i = 1; i < step.length; i++) {
    const entries = deepFreeze(st.log.slice(step[i - 1].seen, step[i].seen).map(x => structuredClone(x)));
    const prev = deepFreeze(structuredClone(step[i - 1].rec)), next = deepFreeze(structuredClone(step[i].rec));
    const seats = P.seatsOf(next).map(P.worldOf);
    for (const e of P.diploFxEvents(entries, { prev, next })) played += P.playDiploEvent(fx, e, { seats, player: PLAYER, favourPerVote: 20 });
    P.paintMarks(proxyCtx(), P.diploMarks(next), { px: 1, zoom: 1 });
  }
  assert.ok(played > 20, `effects were played (${played})`);
  assert.equal(json(st), before);
});

test('motion levels through the real fx engine: full plays ballots in flight + particles; reduced no travel; off only captions and numbers', () => {
  const seats = P.seatsOf({ castles: CASTLES }).map(P.worldOf);
  const session = { kind: 'session', id: 'session|50', bell: 50, chosen: 0, streak: 1, mine: true, spent: 0, need: 2, needVotes: 3, ballots: [{ from: 1, to: 0 }, { from: 2, to: 0 }, { from: 3, to: 0 }, { from: 4, to: 0 }, { from: 5, to: 2 }, { from: 0, to: 3 }] };
  const delivered = { kind: 'delivered', id: 'del|1', from: 0, to: 2, mat: 0, units: 60, favour: 10, own: true, at: null };
  const w = { seats, player: 0, favourPerVote: 20 };
  const full = engine('full');
  assert.ok(P.playDiploEvent(full, session, w) >= 6 + 4, 'six ballots + the chosen seat\'s flash, ring, coins, standard');
  assert.equal(full.playing().filter(n => n === 'dip-ballot').length, 6);
  assert.ok(full.playing().includes('raise') && full.playing().includes('flash'));
  const reduced = engine('reduced');
  P.playDiploEvent(reduced, session, w);
  assert.equal(reduced.playing().filter(n => n === 'dip-ballot').length, 6, 'reduced: the ballots stand at their ends (a fade), no flight');
  assert.equal(reduced.particles.count, 0, 'reduced: no particles');
  const off = engine('off');
  assert.equal(P.playDiploEvent(off, session, w), 0, 'off: no council motion at all');
  // (fx/effects.mjs: tag, label and banner are the information effects the house shows plainly with effects off)
  assert.equal(P.playDiploEvent(off, delivered, w), 2, 'off: only the caption and the "+N favour" number (information)');
  assert.deepEqual(off.playing(), ['tag', 'label']);
  assert.equal(off.particles.count, 0);
  // the card's favour line: nothing without the element on the page (a folded card, a test without a DOM)
  assert.equal(P.playDiploEvent(full, { kind: 'favourCard', id: 'fc|1', delta: 5, favour: 25 }, { ...w, doc: null }), 0);
  const el = { getBoundingClientRect: () => ({ left: 10, top: 10, width: 120, height: 18 }) };
  assert.equal(P.playDiploEvent(engine('full'), { kind: 'favourCard', id: 'fc|2', delta: 5, favour: 25 }, { ...w, doc: { querySelector: q => (q === P.FAVOUR_LINE ? el : null) } }), 2, 'a number and the line\'s flash');
});

test('the still tiles: council seat (streak holder\'s castle, k/need pips), peace mark per truce, gift road per aid caravan', () => {
  const { step } = play();
  // after the first session: Borealis holds 1/2 → the seat is Borealis'
  const m50 = P.diploMarks(step.find(s => s.b === 50).rec);
  assert.equal(m50.seat.nation, 1); assert.equal(m50.seat.k, 1); assert.equal(m50.seat.need, 2);
  // while the first truce held: one peace mark between 3 and 4, the player's
  const m16 = P.diploMarks(step.find(s => s.b === 16).rec);
  assert.deepEqual(m16.peace.map(p => [p.a, p.b, p.own]), [[3, 4, true]]);
  assert.equal(m16.seat, null, 'no council yet: no seat');
  // the caravan on the road: one gift road to Cinder's castle
  const m10 = P.diploMarks(step.find(s => s.b === 10).rec);
  assert.equal(m10.roads.length, 1); assert.equal(m10.roads[0].to, 2); assert.equal(m10.roads[0].own, true);
  const c2 = P.worldOf(CASTLES[2]); assert.deepEqual([m10.roads[0].bx, m10.roads[0].by], [c2.x, c2.y]);
  // nothing without a diplomacy record; the painter draws them into a do-nothing context
  assert.deepEqual(P.diploMarks(null), { seat: null, peace: [], roads: [], key: '' });
  const ctx = proxyCtx();
  assert.equal(P.paintMarks(ctx, m16, { px: 1 }), 1); assert.ok(ctx.calls.n > 10);
  assert.equal(P.paintMarks(proxyCtx(), m50, { px: 1 }), 1, 'the seat\'s wreath');
});

test('council banner: reused from the page (fix-rwp #demo-council) when it stands, else the engine banner — also "nobody chosen" (EN/JA)', () => {
  for (const [l, title, who, none] of [['en', 'World council', /Borealis chosen \(1\/2\)$/, 'nobody chosen (3 nations needed)'], ['ja', '世界会議', /が選ばれた（1\/2）$/, 'だれも選ばれず（3国の票が必要）']]) {
    setLang(l);
    const a = P.councilBannerArgs({ chosen: 1, streak: 1, need: 2, needVotes: 3, mine: false });
    assert.equal(a.title, title); assert.match(a.sub, who);
    assert.equal(P.councilBannerArgs({ chosen: null, streak: 0, need: 2, needVotes: 3, mine: false }).sub, none);
    assert.equal(P.councilBannerArgs({ chosen: 0, streak: 2, need: 2, needVotes: 3, mine: true }).tone, 'win');
  }
  setLang('en');
  const s = src('../demo/src/diplomacyfx.mjs');
  assert.match(s, /getElementById\('demo-council'\)/, 'the page\'s own banner is looked for first');
  assert.match(P.CSS, /#demo-council::before/, 'and dressed in laurel when it is there');
});

test('EN/JA tables have the same keys; page-app starts it; no key, wallet or network module is imported; no Math.random', () => {
  assert.deepEqual(P.TEXT_KEYS.en, P.TEXT_KEYS.ja);
  const app = src('../demo/src/page-app.mjs');
  // (lazy-pathfx: diplomacyfx.mjs comes in the path effects' chunk, pathfx-lazy.mjs)
  assert.match(src('../demo/src/pathfx-lazy.mjs'), /export \{ startDiplomacyFx \} from '\.\/diplomacyfx\.mjs';/);
  assert.match(app, /pathFxChunk\(\)\.then\(\(\{ startDiplomacyFx \}\)/);
  assert.match(app, /startDiplomacyFx\(document, \{ fx: pathFx \}\)/);
  const s = src('../demo/src/diplomacyfx.mjs');
  const imports = [...s.matchAll(/^import .* from '([^']+)';$/gm)].map(m => m[1]);
  assert.deepEqual(imports.sort(), ['../../../permutation-server/web/frontier/fgeo.mjs', '../../../permutation-server/web/frontier/palette.mjs', '../../../permutation-server/web/i18n.mjs', '../../../permutation-server/web/lang.mjs', '../../../permutation-server/web/map.mjs'].sort());
  assert.doesNotMatch(s, /Math\.random|fetch\(|localStorage|\.sign\(/);
  // the world is only read: its log and its goal record; no order is sent
  assert.doesNotMatch(s, /testPlay|startOrder|\/gw\//);
});
