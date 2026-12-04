// fix-loop49 (reports/loop-play49.md §BREAK, walletless demo, item ㉑ diplomacy + the race line). Key-free: the keyless
// viewer; the player's peace goes through the world's own route (POST /gw/f/sample/mediate).
//  BREAK-2: "Make peace: A – B" stood on the card while every press was refused — at a truce's end (the mediator's truce is
//           still 'on' until that turn's npc step: Busy) and for the pair's gap after it (Recent). The record now says why a
//           press would be refused (wars[].why, demodiplo.mjs mediateWhy) and the card shows that instead of the button.
//  BREAK-3: right after the player's science win (3rd tech at 134) the race line said "Ember (flag castles 3/3) — its win is
//           being confirmed": Ember's castles reached 135, after the player. The judge takes the earliest turn.
//  fix-436 (verify-pr436 §2): that turn order holds for a rival's castles only. Science (and economy) are judged by what is
//           known when the judge runs; a learn bell of 151 in the record was judged a tie with the player's castles at 150.
// ① (the rule text "Nations you attack will not vote for you", Q-LP49-3) and Q-LP49-1/2 are the owner's and are not touched.
import test from 'node:test';
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import * as W from '../screens/world.mjs';
import { createLive } from '../screens/liveworld.mjs';
import { game } from '../demo/goal-playtest.mjs';
import * as D from '../screens/demodiplo.mjs';
import * as WP from '../screens/demowin.mjs';
import * as G from '../screens/demogoal.mjs';
import { TEXT, diplomacyModel, diplomacyRows, raceModel, raceLine, ownWinReached, reachTurnOf, ownReachTurn } from '../demo/src/goalhud.mjs';

const started = (over = {}) => { const st = D.createDiplomacy({ ...D.DEMO_DIPLOMACY, ...over }); st.start = 0; return st; };
const war = (st, bell, a, b) => { D.recordLoss(st, bell, a, b, st.rules.warLoss); D.recordLoss(st, bell, b, a, st.rules.warLoss); };
const whyOf = (rec, a, b) => rec.wars.find(w => w.a === a && w.b === b)?.why;

test('BREAK-2 (rule): the record says why a peace press would be refused — Busy at the truce\'s end, Recent for the gap — and mediate agrees', () => {
  const st = started(), R = st.rules;
  war(st, 1, 1, 2);
  let rec = D.recordOf(st, 0, 2);
  assert.equal(whyOf(rec, 1, 2), null, 'a real war the player may end: no reason, the button');
  assert.equal(D.mediate(st, { by: 0, a: 1, b: 2, bell: 2 }).ok, true);
  // another war breaks out (a loss between 1 and 2 now would break the truce: their old losses keep them at war after it)
  war(st, 2 + R.truceBells, 3, 4);
  const end = 2 + R.truceBells;
  rec = D.recordOf(st, 0, end);
  assert.equal(whyOf(rec, 3, 4), 'Busy', 'the truce at its end is not settled yet: still the player\'s one truce');
  assert.equal(D.mediate(st, { by: 0, a: 3, b: 4, bell: end }).code, 'Busy', 'and a press says the same');
  D.settleTruces(st, end);
  // the truce is kept (state 'kept'): 1–2 is a war again, but the pair's gap is not over
  rec = D.recordOf(st, 0, end + 1);
  assert.equal(whyOf(rec, 1, 2), 'Recent');
  assert.equal(rec.wars.find(w => w.a === 1 && w.b === 2).again, 2 + R.pairGap, 'the first turn it may be mediated again');
  assert.equal(D.mediate(st, { by: 0, a: 1, b: 2, bell: end + 1 }).code, 'Recent');
  assert.equal(whyOf(rec, 3, 4), null, 'another pair is free once the truce is settled');
  war(st, 1 + R.pairGap, 1, 2);
  rec = D.recordOf(st, 0, 2 + R.pairGap);
  assert.equal(whyOf(rec, 1, 2), null, 'the gap is over: the button again');
  // the AI's answer (the world's acceptsOf) — and a refused press is still logged by mediate, not by the record
  const logged = st.log.length;
  rec = D.recordOf(st, 0, 2 + R.pairGap, { acceptsOf: (n, foe) => !(n === 2 && foe === 1) });
  assert.equal(whyOf(rec, 1, 2), 'Refused');
  assert.equal(st.log.length, logged, 'reading the record changes nothing');
  assert.equal(D.mediate(st, { by: 0, a: 1, b: 2, bell: 2 + R.pairGap, accepts: n => n !== 2 }).code, 'Refused');
  assert.equal(st.log.at(-1).kind, 'mediation-refused');
  // no player (the keyless viewer before Join): the wars as they were
  assert.equal('why' in D.recordOf(st, null, 2 + R.pairGap).wars[0], false);
});

const card = wars => ({ posted: 10, player: 1, turn: 70, need: 3, rules: G.DEMO_GOAL, castles: [], progress: [], favours: WP.NATION_PATHS.map(x => x.path),
  diplomacy: { rules: D.DEMO_DIPLOMACY, start: 10, nextSession: 85, streak: null, favour: [0, 45, 0, 0, 20, 0], opinions: {}, leaning: {}, pledge: { vote: null, buy: 0, counter: {} }, village: [10, 200, 50],
    requests: [], caravans: [], wars, truces: [{ by: 1, a: 3, b: 4, bell: 50, end: 70, state: 'on' }], sessions: [], recent: [], reach: null } });

test('BREAK-2 (card): no "Make peace" button for a press the world would refuse; the reason in its place (EN + JA)', () => {
  const g = card([{ a: 0, b: 2, lostA: 90, lostB: 90, why: null }, { a: 3, b: 4, lostA: 90, lostB: 90, why: 'Busy' }, { a: 2, b: 5, lostA: 90, lostB: 90, why: 'Recent', again: 76 }, { a: 0, b: 5, lostA: 90, lostB: 90, why: 'Refused' }]);
  const en = diplomacyRows(diplomacyModel(g), TEXT.en), ja = diplomacyRows(diplomacyModel(g), TEXT.ja);
  assert.deepEqual([...en.matchAll(/data-dg="med" data-a="(\d)" data-b="(\d)"/g)].map(m => `${m[1]}:${m[2]}`), ['0:2'], 'only the press that would make the truce');
  assert.match(en, /data-dg-dip-truce="3:4">Truce \S+ – \S+: 0 turns to go\./, 'the truce at its end is still listed');
  assert.match(en, /data-dg-dip-medwhy="Busy">You can make peace here once your own truce has ended\.</);
  assert.match(en, /data-dg-dip-medwhy="Recent">They made a truce not long ago: you can make peace here again in 6 turns\.</);
  assert.match(en, /data-dg-dip-medwhy="Refused">One of them is winning this war: it would refuse peace now\.</);
  assert.match(ja, /data-dg-dip-medwhy="Busy">いまの休戦が終わると、ここで和平を取り持てます。</);
  assert.match(ja, /data-dg-dip-medwhy="Recent">この2国は少し前に休戦しました。あと6ターンで、また和平を取り持てます。</);
  assert.match(ja, /data-dg-dip-medwhy="Refused">片方がこの戦争で勝っていて、いまは和平を断ります。</);
  assert.equal((ja.match(/data-dg="med"/g) ?? []).length, 1);
  // an older record without `why` keeps its button (nothing hidden that was not checked)
  assert.match(diplomacyRows(diplomacyModel(card([{ a: 3, b: 4, lostA: 90, lostB: 90 }])), TEXT.en), /data-dg="med" data-a="3" data-b="4"/);
  for (const l of ['en', 'ja']) for (const k of ['Busy', 'Recent', 'Refused']) {
    const v = TEXT[l].dipMedWhy[k], said = String(typeof v === 'function' ? v(3) : v);
    assert.doesNotMatch(said, /\bAI\b|season|シーズン/i, `${l}.${k}`);
  }
});

test('BREAK-2 (live world): every turn, each war the card lists either offers the button and the press makes a truce, or says why — the same code a press gets', async () => {
  let real = 1_000_000;
  const live = createLive({ viewer: await W.viewer({ keyless: true }), keyless: true, stage: 'none', opening: true, territory: true, nations: true, landUpkeep: true, landClaim: true,
    turn: 12, delay: 3, landMs: 400, wall: () => real, goal: true, science: true, economy: true, exploration: true, diplomacy: true });
  const step = ms => { real += ms; live.clock(); };
  live.seen(); step(4_000);
  assert.equal(live.testPlay.join(0).ok, true);
  step(6_000);
  const seen = {}, pressed = { ok: 0 };
  for (let k = 0; k < 200; k++) {
    step(6_000);
    const g = live.summary().goal;
    if (g.result) break;
    for (const w of (g.diplomacy?.wars ?? []).filter(x => x.a !== g.player && x.b !== g.player)) {
      assert.ok('why' in w, 'the live record carries the reason');
      const r = (await live.relay('POST', '/gw/f/sample/mediate', { a: w.a, b: w.b })).body;
      assert.equal(r.ok ? null : r.code, w.why, `turn ${g.turn} ${w.a}–${w.b}: the card and the press agree`);
      if (r.ok) pressed.ok++;
      else seen[r.code] = (seen[r.code] ?? 0) + 1;
    }
    step(6_000);
  }
  assert.ok(pressed.ok >= 1, `a truce was made (${JSON.stringify({ pressed, seen })})`);
  assert.ok(Object.keys(seen).length >= 1, `and at least one press would have been refused (${JSON.stringify(seen)})`);
});

// loop-play49 game e at the page's turn 136: the player (Cinder, 2) learned its 3rd tech at 134 and the world judged it at
// 134; Ember's (4) 3 castles reached 135. Record turn 136, result not yet shown.
const gameE = (over = {}) => ({ posted: 43, player: 2, turn: 136, need: 3, rules: G.DEMO_GOAL, castles: [], result: null, paths: ['territory', 'science'], favours: WP.NATION_PATHS.map(x => x.path),
  progress: [0, 1, 2, 3, 4, 5].map(n => ({ nation: n, held: 0, own: 1, captured: n === 4 ? 3 : 0, capturedLong: n === 4 ? 3 : 0, reachAt: n === 4 ? 135 : null, castles: n === 4 ? [{ from: 73, longAt: 93 }, { from: 98, longAt: 118 }, { from: 115, longAt: 135 }] : [] })),
  science: { rules: { need: 3, cost: 60 }, start: 43, known: [0, 2, 3, 2, 0, 0], at: [[null, null, null, null], [100, 120, null, null], [110, 125, 134, null], [100, 130, null, null], [null, null, null, null], [null, null, null, null]], techs: [], reach: { bell: 134, nations: [2] } },
  ...over });

test('BREAK-3 (same turn): the player\'s science reached at 134, a rival\'s castles at 135 — the rival is not "being confirmed"', () => {
  const g = gameE();
  assert.equal(ownWinReached(g), true);
  assert.equal(ownReachTurn(g), 134);
  assert.equal(reachTurnOf(g, 4, 'territory'), 135);
  // (the fixture is the race as it was: one turn earlier the line named Ember "about 1 turn" — the rival is on the path)
  assert.equal(raceModel(gameE({ turn: 134, science: { ...gameE().science, known: [0, 2, 2, 2, 0, 0], at: gameE().science.at.map((x, n) => (n === 2 ? [110, 125, null, null] : x)), reach: null } })).rival?.nation, 4);
  const r = raceModel(g);
  assert.equal(r.rival, null, 'Ember reached after the player: it cannot win');
  assert.equal(raceLine(r, TEXT.en), 'You: science 3/3, being confirmed');
  assert.equal(raceLine(r, TEXT.ja), raceLine({ rival: null, you: r.you }, TEXT.ja));
  assert.doesNotMatch(raceLine(r, TEXT.ja), /アステル|エンバー|確かめています.*·/);
  // the same before the world's judge has run (no science.reach yet): the 3rd tech's learn turn tells it (less one under
  // fix-loop51's judge; the learn turn itself since Q-VP436-1 (b), owner 12-04: the judge compares learn bells)
  const early = gameE({ science: { ...gameE().science, reach: null } });
  assert.equal(ownReachTurn(early), 134, 'the turn the judge stamps: a learn stamped 134 is judged at 134 (Q-VP436-1 (b))');
  assert.equal(raceModel(early).rival, null);
  // a rival that reached on the same turn ties (the judge names both): still named
  const tie = gameE({ progress: gameE().progress.map(x => (x.nation === 4 ? { ...x, reachAt: 134 } : x)) });
  assert.equal(raceModel(tie).rival?.nation, 4);
  assert.match(raceLine(raceModel(tie), TEXT.en), /^Race: \S+ \(holds 3\/3 flag castles\) — its win is being confirmed · You: science 3\/3, being confirmed$/);
  // and one that reached first is named (the player's win is not the result)
  const first = gameE({ progress: gameE().progress.map(x => (x.nation === 4 ? { ...x, reachAt: 133 } : x)) });
  assert.equal(raceModel(first).rival?.nation, 4);
  // before the player's own reach nothing changes: the rival at reachAt 135 ≤ turn is named as before
  const before = gameE({ turn: 135, science: { ...gameE().science, known: [0, 2, 2, 2, 0, 0], at: gameE().science.at.map((x, n) => (n === 2 ? [110, 125, null, null] : x)), reach: null } });
  assert.equal(ownWinReached(before), false);
  assert.equal(raceModel(before).rival?.nation, 4);
});

// verify-pr436 §2: the seeded game normal/Dunmar/s22/v2 (vcmp.mjs). The player (Dunmar, 3) held 3 castles long at 150;
// Borealis (1) and Ember (4) learned their 3rd tech at bell 151 in the record. The judge for bell 150 ran after turn 151's
// settle and stamped science {bell 150, nations [1, 4]}: result "Borealis, Dunmar, Ember — territory + science" at 150.
// PR head e8fa8ccd7 hid both by the turn order (151 > 150); main and this fix name them.
// (Q-VP436-1 (b), owner 12-04: the judge now compares learn bells — a learn at 151 does not share a win reached at 150.
//  The same game now ends "Dunmar — territory" at 150 (research-tiebreak: "(b) Dunmar alone at 150"), and the race line
//  hides Borealis and Ember by the turn order, as e8fa8ccd7 did. The recorded look is kept: it is the record at turn 151;
//  `S22.result` is what the OLD judge gave.)
const S22 = JSON.parse(readFileSync(new URL('./fixtures/fix-436-race-s22-dunmar-t151.json', import.meta.url), 'utf8'));
test('fix-436 (recorded look) under Q-VP436-1 (b): a rival whose science learn bell is one after the player\'s castles does not co-win — it is not named', () => {
  const g = S22.look, fin = S22.result;
  assert.deepEqual([g.turn, g.player, g.result, g.science.reach], [151, 3, null, null]);
  assert.equal(ownWinReached(g), true);
  assert.equal(ownReachTurn(g), 150);
  assert.equal(reachTurnOf(g, 1, 'science'), 151, 'the record\'s learn bell is later than the player\'s turn');
  assert.deepEqual([fin.bell, fin.nations], [150, [1, 3, 4]], 'the OLD judge shared the win at 150 (the fixture as recorded)');
  const r = raceModel(g);
  assert.equal(r.rival, null, 'Q-VP436-1 (b): a science learn at 151 does not share the castles\' 150 — no rival is "being confirmed"');
  assert.equal(raceLine(r, TEXT.en), 'You: hold 3/3 flag castles, being confirmed');
  // a rival whose third tech came on the player's own turn (150) ties and stays named
  const tie = { ...g, science: { ...g.science, at: g.science.at.map((x, n) => (n === 1 ? x.map(b => (b === 151 ? 150 : b)) : x)) } };
  assert.equal(reachTurnOf(tie, 1, 'science'), 150);
  assert.equal(raceModel(tie).rival?.nation, 1);
  assert.equal(raceModel(tie).rival?.left, 0);
  // the castles keep the turn order (their reachAt is the judge's bell): a rival's castles at 151 would not be named
  const castles = { ...g, science: { ...g.science, at: g.science.at.map(() => [null, null, null, null]), known: g.science.known.map(() => 0) }, progress: g.progress.map(x => (x.nation === 1 ? { ...x, captured: 3, capturedLong: 3, reachAt: 151 } : x)) };
  assert.equal(raceModel(castles).rival, null);
});

test('fix-436 (replayed game): the seeded game itself — every rival named "being confirmed" is a winner; under Q-VP436-1 (b) the late learners do not win and are never named', async () => {
  const looks = []; let built = 0, k = 0, pending = Promise.resolve(), s = 22 * 613 + 3 * 29 + 2;
  const rnd = () => ((s = (s * 1103515245 + 12345) % 2 ** 31) / 2 ** 31);
  const from = Math.floor(rnd() * 25);
  await game({ nation: 3, strategy: 'normal', seed: 22, turns: 400, world: 'page', science: true, economy: true, exploration: true, diplomacy: true, after: 3, onLook: live => {
    const g = live.goal(); looks.push(structuredClone(g));
    if (g.result || k++ < from) return;
    if (built < 2 && live.order('Build', { item: 5 }, null).ok) built++;
    const sc = g.science; if (!sc || sc.start === null || sc.start === undefined || rnd() < 0.3) return;
    const open = sc.techs.filter(x => !x.known).map(x => ({ ...x, left: x.cost - x.pledged })).sort((a, b) => b.left - a.left || a.id - b.id);
    if (open.length && sc.village >= Math.min(5, open[0].left)) pending = live.relay('POST', '/gw/f/sample/research', { tech: open[0].id, amount: Math.min(sc.village, open[0].left) });
  } });
  await pending;
  const fin = looks.findLast(g => g.result)?.result;
  assert.ok(fin, 'the game has a result');
  let confirming = 0;
  for (const g of looks.filter(g => g.posted !== null && g.posted !== undefined && !g.result)) {
    const r = raceModel(g);
    if (r?.rival?.left !== 0) continue;
    confirming++;
    assert.ok(fin.nations.includes(r.rival.nation), `turn ${g.turn}: rival ${r.rival.nation} "being confirmed" is a winner (${JSON.stringify(fin.nations)})`);
  }
  // (was `confirming >= 1` and [150, [1, 3, 4]]: the old judge shared the castles' 150 with Borealis and Ember's learns
  //  at 151. Q-VP436-1 (b): the player alone at 150 — research-tiebreak's check game — and no rival is "being confirmed")
  assert.equal(confirming, 0, 'no rival is named "being confirmed": none shares the win');
  assert.deepEqual([fin.bell, fin.nations], [150, [3]], 'the game ends in Dunmar\'s win alone at 150, as research-tiebreak measured rule (b)');
});
