// recs-lp41-43: owner r0ze 2026-12-02 12:04 「おまかせでがっつり」 (inbox 2026-12-02-1204-r0ze-omakase.md) — every open
// question decided as its recommended option. This file: the goal card's and the March card's parts (display only):
//   Q-LP41-1 (a)  the nearest rival win (path and turns) and "your best path" — fix-429: the one race line (raceModel / raceLine)
//   Q-LP41-2 (b)  each path's "How to start" line with a button to the village's building cards (startRow)
//   Q-LP41-3 (a)  "risky" when a rival host can reach the player's road (liveworld econRisk → ecoRiskRow)
//   Q-LP41-7 (a)  a science warning says how to race it
//   Q-LP42-4 (a)  the unexplored marker in the March card's quick list (phonelayout markerOf / markerHtml)
//   Q-LP43-2 (a)  a warning when a rival host marches on the marker the player holds (liveworld exploreThreat → expInbound)
// Keyless: pure functions of hand-made goal records, plus two short headless worlds (demo/goal-playtest.mjs).
import { test, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { setLang } from '../../permutation-server/web/lang.mjs';
import * as S from '../screens/demoscience.mjs';
import * as E from '../screens/demoeconomy.mjs';
import * as X from '../screens/demoexplore.mjs';
import * as G from '../screens/demogoal.mjs';
import * as WP from '../screens/demowin.mjs';
import * as H from '../demo/src/goalhud.mjs';
import * as P from '../demo/src/phonelayout.mjs';
import { game } from '../demo/goal-playtest.mjs';

afterEach(() => setLang('ja'));
const BANNED = /season|シーズン|\bAI\b/i;
const castlesAt = (holders = [0, 1, 2, 3, 4, 5]) => holders.map((h, n) => ({ nation: n, p: n, q: 1, tile: 7, holder: h, since: 0 }));
const marker = { p: 9, q: 2, tile: 11, hex: { q: 40, r: 3 } };
const legs = [{ p: 5, q: 1, tile: 3, steps: 30, last: false }, { p: 9, q: 2, tile: 11, steps: 20, last: true }];
const road = (extra = {}) => ({ nation: 0, own: true, mid: { p: 0, q: 2, tile: 9 }, length: 8, turns: 3, blocked: [], risk: [], ...extra });
/** A goal record at `turn`, the player Aster (0); every path on. */
function record({ turn = 80, player = 0, castles = castlesAt(), result = null, sci = {}, eco = {}, exp = {} } = {}) {
  const g = { posted: 43, player, turn, need: 3, rules: G.DEMO_GOAL, castles, progress: G.progressOf({ castles, bell: turn, postedBell: 43, rules: G.DEMO_GOAL }),
    nextWave: null, waveTroops: 0, late: false, leader: 2, turnSecs: 12, result, favours: WP.NATION_PATHS.map(x => x.path) };
  g.science = { rules: S.DEMO_SCIENCE, start: 43, village: 25, perHour: 5, known: [0, 0, 0, 0, 0, 0],
    techs: [0, 1, 2, 3].map(id => ({ id, key: `t${id}`, cost: 60, pledged: 0, known: false, first: null, knownBy: [] })), ...sci };
  g.economy = { rules: E.DEMO_ECONOMY, start: 43, sites: [0, 1, 2, 3, 4, 5].map(n => ({ nation: n, share: 0 })), village: [300, 300, 100], lack: [...E.DEMO_ECONOMY.cost],
    delivered: [0, 0, 0], onRoad: 0, caravans: [], recent: [], roads: [road()], ...eco };
  g.exploration = { rules: X.DEMO_EXPLORATION, start: 43, marker, holder: null, since: null, held: 0, reach: null, legs, recent: [], inbound: [], guard: 0, ...exp };
  return g;
}

// ------------------------------------------------------------------ Q-LP41-1 (a)
// (fix-429: #427's "Nearest rival win" lines and #429's race line under the header were one idea twice; they are now ONE
//  line — goalhud raceModel / raceLine (Q-LP46-1 (a)) — with this PR's science count (sciLeft) and no turns for a great
//  work. The body keeps only "Your best path at the start" while the player has begun no path.)
test('Q-LP41-1 (a): the race line names the nearest rival win — path and turns — and the player\'s best path (EN + JA)', () => {
  // Fjordal (5) holds the marker 40 of 65 turns: 25 left; Borealis (1) knows 1 tech but the record has no learn bells
  // (`at`), so its science gives no count (sciLeft null) and stands only as progress
  const g = record({ turn: 80, sci: { known: [0, 1, 0, 0, 0, 0] }, exp: { holder: 5, since: 40, held: 40 } });
  const m = H.cardModel(g);
  assert.equal(m.race.rival.nation, 5);
  assert.equal(m.race.rival.path, 'exploration');
  assert.equal(m.race.rival.left, 25);
  assert.equal(m.race.you, null);
  for (const l of ['en', 'ja']) {
    setLang(l);
    const t = H.TEXT[l], card = H.cardHtml(m, t);
    assert.match(card, /data-dg-race="5" data-dg-race-path="exploration"/, l);
    const line = card.match(/data-dg-race-path="[^"]*">([^<]*)/)[1];
    assert.match(line, l === 'en' ? /^Race: \S+ \(marker 40\/65\) — about 25 turns to win · You: nothing started yet$/ : /^競争：\S+（未踏の印 40\/65）勝利まで約25ターン · あなた：まだどの道も始めていません$/, `${l}: ${line}`);
    assert.equal((card.match(/data-dg-race=/g) ?? []).length, 1, `${l}: one race line, not two`);
    // nothing started by the player: the measured fastest path (paths-balance §1–2), in the body
    assert.ok(card.includes(t.bestStart), `${l}: best path at the start`);
    assert.doesNotMatch(t.bestStart + line, BANNED);
  }
  // a castle rival at the need: its own reach turn wins over the science progress
  const g2 = record({ turn: 90, castles: castlesAt([4, 1, 4, 3, 4, 4]), sci: { known: [0, 2, 0, 0, 0, 0] } });
  assert.equal(H.raceModel(g2).rival.path, 'territory');
  assert.equal(H.raceModel(g2).rival.nation, 4);
  // the player's own progress decides its best path; the body's "at the start" line goes once a path is begun
  const g3 = record({ sci: { known: [1, 0, 0, 0, 0, 0], techs: [0, 1, 2, 3].map(id => ({ id, key: `t${id}`, cost: 60, pledged: id === 0 ? 60 : id === 1 ? 30 : 0, known: id === 0, first: null, knownBy: [] })) } });
  const m3 = H.cardModel(g3);
  assert.equal(m3.race.you.path, 'science');
  setLang('en');
  assert.match(H.raceLine(m3.race, H.TEXT.en), /^You: science 1\/3, about \d+ turns?$/, "no rival on any path yet: the player's own path alone");
  assert.doesNotMatch(H.cardHtml(m3, H.TEXT.en), /data-dg-best=/);
  // a rival great work has no turns (fix-429, verify-pr429 F1): with no timed rival it is the "closest rival" with its share (recs-lp48 Q-LP48-2 (a))
  const g4 = record({ turn: 80, eco: { sites: [0, 1, 2, 3, 4, 5].map(n => ({ nation: n, share: n === 5 ? 0.4 : 0 })) } });
  const r4 = H.raceModel(g4);
  assert.equal(r4.rival.path, 'economy');
  assert.equal(r4.rival.left, null);
  assert.match(H.raceLine(r4, H.TEXT.en), /^Closest rival: Fjordal \(great work 40%\)/);
  assert.match(H.raceLine(r4, H.TEXT.ja), /^いちばん近いライバル：\S+（大建造物 40%）/);
  // none of it after the result, nor before the goal is posted
  assert.equal(H.raceModel(record({ result: { state: 'lost', bell: 80, nations: [5], paths: [{ path: 'economy', nations: [5] }] } })), null);
  assert.equal(H.raceModel({ ...record(), posted: null }), null);
});

// ------------------------------------------------------------------ fix-427 (verify-pr427 F2): the science count
test('fix-427: a science rival\'s turns left come from the science it paid up to its last tech, not "techs ÷ turns since the start"', () => {
  const at = (rows = {}) => [0, 1, 2, 3, 4, 5].map(n => rows[n] ?? [null, null, null, null]);
  const sm = (rows, extra = {}) => ({ start: 43, cost: 60, need: 3, disc: [2000, 3], at: at(rows), ...extra });
  // verify-pr427's game (seed 1, Aster idle): Borealis learned at 79 and 115 (36 turns a tech) and won at 151; the old
  // count said 52 / 53 / 54 at t147–t150
  const bor = { 1: [79, 115, null, null] };
  assert.equal(H.sciLeft(sm(bor), 1, 147), 4);
  assert.equal(H.sciLeft(sm(bor), 1, 150), 1);
  assert.equal(H.sciLeft(sm(bor), 1, 116), 35);
  assert.equal(H.sciLeft(sm({ 1: [79, null, null, null] }), 1, 100), 51, 'two techs to go: 120 science at 60 / 36 a turn, 21 turns paid');
  // a tech another nation knows costs it 20 % less (48): 168 science by its third tech at 10 an hour → turn 144, and the
  // world's AI gives only once it holds 5 (demoscience aiMinPledge): turn 145 (fix-race-sci: #427's pace said 4)
  assert.equal(H.sciLeft(sm({ ...bor, 0: [null, null, 100, null] }), 1, 140), 5);
  // a record no steady rate makes (Aster knew tech 1 from 90: at Borealis's pace of 79 it would have had it by 109, not
  // 115): no count (fix-race-sci: #427 read a pace of 1.5 a turn from it and said 35)
  assert.equal(H.sciLeft(sm({ ...bor, 0: [null, 90, null, null] }), 1, 120), null);
  // a same-bell tie paid the full price (Q-VR232-1 (a)); 3 techs known: it wins at the end of this turn
  assert.equal(H.sciLeft(sm({ ...bor, 4: [79, 115, null, null] }), 1, 147), 4);
  assert.equal(H.sciLeft(sm({ 1: [79, 115, 151, null] }), 1, 151), 0);
  // the one race line's words (fix-429: #427's "Nearest rival win" text went with its second line)
  assert.equal(H.TEXT.en.raceRival('Borealis', 'science 2/3', 4), 'Race: Borealis (science 2/3) — about 4 turns to win');
  assert.equal(H.TEXT.en.raceRival('Borealis', 'science 3/3', 0), 'Race: Borealis (science 3/3) — its win is being confirmed');
  assert.equal(H.TEXT.ja.raceRival('ボレアリス', '科学 2/3', 4), '競争：ボレアリス（科学 2/3）勝利まで約4ターン');
  // no count: no tech yet, no learn bells, research not started
  assert.equal(H.sciLeft(sm({}), 1, 100), null);
  assert.equal(H.sciLeft({ ...sm(bor), at: null }, 1, 147), null);
  assert.equal(H.sciLeft({ ...sm(bor), start: null }, 1, 147), null);
  // the world's record carries the bells (demoscience recordOf `at`) and the card's model keeps them
  const st = S.createScience(); st.start = 43;
  S.pledge(st, { nation: 1, tech: 0, amount: 60, science: 60, bell: 79 });
  const rec = S.recordOf(st, 0, 80);
  assert.deepEqual(rec.at[1], [79, null, null, null]);
  assert.deepEqual(H.cardModel(record({ turn: 80, sci: rec })).science.at[1], [79, null, null, null]);
});

test('fix-427: over a whole game a rival wins by science, and its last 12 turns the card names it with the exact turns left (headless, Aster idle)', async () => {
  const rows = [];
  let posted = null;
  const res = await game({ nation: 0, strategy: 'idle', turns: 300, world: 'page', science: true, economy: true, exploration: true,
    onLook: live => { const g = live.goal(); if (Number.isInteger(g?.posted)) posted = g.posted; if (!g || g.posted === null || g.posted === undefined || g.result) return; rows.push({ turn: g.turn, near: H.raceModel(g)?.rival ?? null }); } });
  assert.equal(res.paths, 'science', `${res.by} by ${res.paths}`);
  const end = rows[rows.length - 1].turn, winners = res.by.split('+'), NAMES = ['Aster', 'Borealis', 'Cinder', 'Dunmar', 'Ember', 'Fjordal'];
  for (const r of rows.filter(x => x.turn > end - 12)) {
    assert.equal(r.near?.path, 'science', `t${r.turn}: ${JSON.stringify(r.near)}`);
    assert.ok(winners.includes(NAMES[r.near.nation]), `t${r.turn}: names ${NAMES[r.near.nation]}, winners ${res.by}`);
    // (fix-sci-estimate, loop-play50 BREAK-1: to the turn the judge posts — one before the third tech's stamp `end` —, at
    //  least 1 while it is short of a tech, 0 once it knows 3 — was to `end`, one turn late)
    //  (Q-VP436-1 (b), owner 12-04: the judge compares learn bells — it posts the third tech's own turn, so `judged` is
    //  the third tech's bell: the last look before the result may be that turn or the one after it)
    const judged = posted + res.turns;   // (game(): turns = the result's turn − the posted turn)
    assert.ok(judged === end || judged === end - 1, `the judge posted t${judged}, the last look before the result at t${end}`);
    assert.equal(r.near.left, r.turn >= judged && r.near.k >= 3 ? 0 : Math.max(1, judged - r.turn), `t${r.turn}: ${r.near.left} turns left, the win was judged at t${judged}`);
  }
});

// ------------------------------------------------------------------ Q-LP41-2 (b)
test('Q-LP41-2 (b): science and the great work each have a start button that opens the building cards (EN + JA); ui-trim-1217: no "How to start" sentence', () => {
  const g = record();
  for (const l of ['en', 'ja']) {
    setLang(l);
    const t = H.TEXT[l], card = H.cardHtml(H.cardModel(g), t);
    assert.equal(t.sciStart, undefined); assert.equal(t.ecoStart, undefined);
    assert.doesNotMatch(card, l === 'en' ? /How to start/ : /始め方/);
    for (const [path, go] of [['science', t.sciStartGo], ['economy', t.ecoStartGo]]) {
      assert.match(card, new RegExp(`data-dg-start="${path}"`), `${l} ${path}`);
      assert.ok(card.includes(go), `${l} ${path}`);
      assert.match(card, new RegExp(`data-act="village-build" data-dg-start-go="${path}"`), `${l} ${path}: opens the building cards`);
      assert.doesNotMatch(go, BANNED);
    }
  }
  // gone once the path is started, and after the result
  const started = record({ sci: { techs: [0, 1, 2, 3].map(id => ({ id, key: `t${id}`, cost: 60, pledged: id === 1 ? 20 : 0, known: false, first: null, knownBy: [] })) }, eco: { onRoad: 1 } });
  const c2 = H.cardHtml(H.cardModel(started), H.TEXT.en);
  assert.doesNotMatch(c2, /data-dg-start=/);
  const over = H.cardHtml(H.cardModel(record({ result: { state: 'won', bell: 80, nations: [0], paths: [{ path: 'territory', nations: [0] }] } })), H.TEXT.en);
  assert.doesNotMatch(over, /data-dg-start=/);
});

// ------------------------------------------------------------------ Q-LP41-3 (a)
test('Q-LP41-3 (a): the road says "Risky" when a rival host can reach it — an ambush on the march, a host near it (EN + JA)', () => {
  const g = record({ eco: { roads: [road({ risk: [{ nation: 2, troops: 150, arrive: 62 }, { nation: 4, troops: 400, arrive: null }] })] } });
  for (const l of ['en', 'ja']) {
    setLang(l);
    const t = H.TEXT[l], card = H.cardHtml(H.cardModel(g), t);
    assert.match(card, /data-dg-risky="2"/, l);
    assert.match(card, l === 'en' ? /Risky: a \S+ host \(150 troops\) marches on your road, arriving turn 62; a \S+ host \(400 troops\) stands near your road\./ : /危険：\S+の軍勢（150兵）があなたの道へ進軍中、ターン 62 に着きます。\S+の軍勢（400兵）があなたの道の近くにいます。/, l);
    assert.match(card, /class="dg-eco-send"/, `${l}: Send stays — the line only warns`);
    assert.doesNotMatch(t.ecoRisky([t.ecoRiskMarch('X', 1, 2)]), BANNED);
  }
  // while the road is blocked the blocked line stands (and no Send, #396); after the result nothing
  const blocked = record({ eco: { roads: [road({ blocked: [{ nation: 2, troops: 150, p: 0, q: 2, tile: 9 }], risk: [{ nation: 4, troops: 400, arrive: null }] })] } });
  assert.doesNotMatch(H.cardHtml(H.cardModel(blocked), H.TEXT.en), /data-dg-risky/);
  assert.equal(H.ecoRiskRow(H.cardModel(g).economy, H.TEXT.en, true), '');
});

test('Q-LP41-3 (a): the world\'s record gives the player\'s road its risk (headless world, Aster)', async () => {
  let seen = null;
  await game({ nation: 0, strategy: 'idle', turns: 14, science: true, economy: true, exploration: true,
    onLook: (live, s) => { const r = s.goal.economy?.roads?.find(x => x.own); if (r && !seen) seen = r; } });
  assert.ok(seen, 'the own road is in the record');
  assert.ok(Array.isArray(seen.risk), 'risk: a list');
  for (const x of seen.risk) { assert.ok(Number.isInteger(x.nation) && x.nation !== 0); assert.ok(x.troops >= E.DEMO_ECONOMY.raidMinTroops); }
});

// ------------------------------------------------------------------ Q-LP41-7 (a)
test('Q-LP41-7 (a): a rival one tech short says how to race it (EN + JA)', () => {
  const a = { key: 'sci:1:2', kind: 'sciNear', nation: 1, k: 2, need: 3, bell: 80, castle: null };
  const n = H.alertNotice(a);
  assert.ok(n.words.en.endsWith(H.TEXT.en.sciRace), n.words.en);
  assert.ok(n.words.ja.endsWith(H.TEXT.ja.sciRace), n.words.ja);
  assert.match(H.TEXT.en.sciRace, /contribute science to the techs you still lack, or win first by another path/);
  assert.doesNotMatch(H.TEXT.en.sciRace + H.TEXT.ja.sciRace, BANNED);
});

// ------------------------------------------------------------------ Q-LP43-2 (a)
test('Q-LP43-2 (a): a rival host setting out for the player\'s marker is a warning — troops, arrival, the player\'s troops (EN + JA)', () => {
  const prev = record({ turn: 115, exp: { holder: 0, since: 54, held: 61, guard: 420 } });
  const g = record({ turn: 116, exp: { holder: 0, since: 54, held: 62, guard: 420, inbound: [{ nation: 3, troops: 300, kind: 'contest', moving: true, arrive: 119, host: 'h1' }] } });
  const out = H.goalAlerts(prev, g);
  const a = out.find(x => x.kind === 'expInbound');
  assert.ok(a, JSON.stringify(out));
  assert.deepEqual({ nation: a.nation, troops: a.troops, arrive: a.arrive, guard: a.guard }, { nation: 3, troops: 300, arrive: 119, guard: 420 });
  assert.ok(H.WARNING(a), 'it leads and flashes the card');
  const n = H.alertNotice(a);
  assert.match(n.words.en, /^Warning: a \S+ host \(300 troops\) marches on your marker, arriving turn 119\. Your troops there: 420\. Hosts → march a host, then "March here: reinforce the marker"\./);
  assert.match(n.words.ja, /^警告：\S+の軍勢（300兵）があなたの印へ進軍中です（ターン 119 に着きます）。そこにいるあなたの兵：420。/);
  assert.ok(n.words.en.includes(H.TEXT.en.expReinforce) && n.words.ja.includes(H.TEXT.ja.expReinforce), 'quotes the real button');
  // a host still forming at its village is not told yet; once it marches, it is
  const forming = record({ turn: 116, exp: { holder: 0, since: 54, held: 62, guard: 420, inbound: [{ nation: 3, troops: 300, kind: 'contest', moving: false, arrive: null, host: 'h1' }] } });
  assert.equal(H.goalAlerts(prev, forming).filter(x => x.kind === 'expInbound').length, 0);
  assert.equal(H.expInboundRow(H.cardModel(forming).exploration, H.TEXT.en), '');
  assert.equal(H.goalAlerts(forming, g).filter(x => x.kind === 'expInbound').length, 1);
  // once a host: the next look says nothing new; nothing when a rival holds it
  assert.equal(H.goalAlerts(g, { ...g, turn: 117 }).filter(x => x.kind === 'expInbound').length, 0);
  const rival = record({ turn: 116, exp: { holder: 5, since: 54, held: 62, inbound: [{ nation: 3, troops: 300, kind: 'contest', arrive: 119, host: 'h1' }] } });
  assert.equal(H.goalAlerts(record({ turn: 115, exp: { holder: 5, since: 54, held: 61 } }), rival).filter(x => x.kind === 'expInbound').length, 0);
  // the card's marker part shows it too, with the reinforce button while a march is composed
  for (const l of ['en', 'ja']) {
    setLang(l);
    const t = H.TEXT[l], xm = H.cardModel(g).exploration, rows = H.explorationRows(xm, t, { composing: true });
    assert.match(rows, /data-dg-exp-inbound="3"/, l);
    assert.ok(rows.includes(t.expReinforce), l);
    assert.doesNotMatch(t.warnExpInbound('X', 1, 2, 3) + t.expInboundRow('X', 1, null, 3), BANNED);
  }
});

test('Q-LP43-2 (a): the world\'s record lists a contest marching on the held marker, with its arrival turn (headless world)', async () => {
  let hit = null;
  await game({ nation: 0, strategy: 'explore', turns: 40, science: true, economy: true, exploration: true,
    onLook: (live, s) => { const x = s.goal.exploration; if (!hit && x?.holder === 0 && x.inbound?.some(i => Number.isInteger(i.arrive))) hit = { turn: s.goal.turn, x }; } });
  assert.ok(hit, 'a contest marches on the marker within 40 turns');
  const i = hit.x.inbound.find(y => Number.isInteger(y.arrive));
  assert.ok(i.arrive > hit.turn, 'it has not arrived yet');
  assert.ok(i.troops >= X.DEMO_EXPLORATION.minTroops);
  assert.ok(hit.x.guard > 0, 'the player\'s troops on the marker');
  assert.equal(i.moving, true, 'a march with an arrival turn is on its way');
});

// ------------------------------------------------------------------ Q-LP42-4 (a)
test('Q-LP42-4 (a): the March card lists the unexplored marker — its first stop when it is two marches away (EN + JA)', () => {
  const mk = P.markerOf(record());
  assert.deepEqual(mk, { p: 5, q: 1, tile: 3, stop: 1, legs: 2, holder: null, mine: false });
  for (const l of ['en', 'ja']) {
    setLang(l);
    const t = P.TEXT[l], html = P.markerHtml(mk, 'h7', { p: 0, q: 1, tile: 7 });
    assert.match(html, /data-act="compose" data-host="h7" data-stay="map" data-dpl-marker="1" data-p="5" data-q="1" data-tile="3"/, l);
    assert.ok(html.includes(t.marker) && html.includes(t.markerStop(1, 1)), `${l}: ${html}`);
    assert.match(html, /data-away="\d+"/);
    assert.doesNotMatch(t.marker + t.markerTake('X') + t.markerReinforce, BANNED);
  }
  // one march away: the marker itself; held by a rival: "Take the marker from …"; after the result: none
  const one = P.markerOf(record({ exp: { legs: [legs[1]], holder: 5, since: 60, held: 20 } }));
  assert.deepEqual([one.p, one.q, one.tile, one.stop, one.holder], [9, 2, 11, 0, 5]);
  setLang('en');
  assert.match(P.markerHtml(one, 'h7'), /Take the marker from \S+/);
  assert.equal(P.markerOf(record({ result: { state: 'lost', bell: 80, nations: [5], paths: [{ path: 'economy', nations: [5] }] } })), null);
  assert.equal(P.markerOf({ ...record(), exploration: undefined }), null);
});
