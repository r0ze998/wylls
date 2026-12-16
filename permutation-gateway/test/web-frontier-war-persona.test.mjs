// WAR-MODE PERSONA AIs (solo MVP PR 3, owner r0ze 2026-12-12 18:03 JST, wylls-solo-mvp-handoff.md §3 "PR 3"): six
// personas, opinions, stop-the-leader, betrayals, the twelve set phrases + emoji, the T45 exile vote. Keyless: the sample
// world is made with the keyless viewer and signs nothing; the player joins through the world's own test instruction and
// speaks / votes through POST /gw/f/sample/pact as the page does.
//   - the pure module (screens/demopersona.mjs): the numbers, the deal (5 of 6, distinct, by seed), the opinion deltas
//     (the Avenger's grudge), the betrayal utility and windows (the Oathkeeper never, the Backstabber T41–59), the threat
//     levels of the five paths, the phrases; demodiplo.mjs exileTally (ties);
//   - the world (screens/personaworld.mjs through pactworld.mjs): personas hidden until the end, the player's phrase
//     answered 1–2 turns later, the exile vote at T45 (the second council) with the player's vote, every betrayal of
//     the persona it was dealt, a replay of phrases + votes makes the same world.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as W from '../screens/world.mjs';
import { createLive } from '../screens/liveworld.mjs';
import { attachPacts } from '../screens/pactworld.mjs';
import * as PE from '../screens/demopersona.mjs';
import { exileTally } from '../screens/demodiplo.mjs';
import { DEMO_WAR } from '../screens/demowar.mjs';
import { createClock, createRecorder, readSave, replay } from '../demo/src/save.mjs';

const TURN = 12;
/** A page-like war world (boot.mjs's options) on a hand-moved clock; `hooks`: the pacts' own (the personas' minds). */
async function world({ nation = 2, seed = undefined, war = true } = {}) {
  let real = 1_000_000, hooks = null;
  const live = createLive({ viewer: await W.viewer({ keyless: true }), keyless: true, stage: 'none', opening: true, territory: true, nations: true, landUpkeep: true, landClaim: true,
    turn: TURN, delay: 3, landMs: 400, wall: () => real, goal: true, science: true, economy: true, exploration: true, diplomacy: true, plots: true, smallStart: true,
    ...(seed !== undefined ? { seed } : {}), war, pacts: ctx => (hooks = attachPacts(ctx)) });
  live.seen();
  const step = ms => { real += ms; live.clock(); };
  step(4_000);
  const j = live.testPlay.join(nation, null);
  assert.ok(j?.ok, JSON.stringify(j));
  const post = async body => { const r = await live.relay('POST', '/gw/f/sample/pact', body); return r?.body ?? r; };
  const T = () => { const g = live.goal(); return g.posted === null ? null : g.turn - g.posted; };
  return { live, step, post, T, hooks: () => hooks, turns: n => { for (let k = 0; k < n; k++) step(TURN * 1000); }, until: t => { while (T() < t) step(TURN * 1000); } };
}

// ------------------------------------------------------------------ the pure module
test('PERSONA: six personas with the handoff\'s keys; the tuned numbers (handoff starting values except the ones the 40-seed tuning moved)', () => {
  assert.deepEqual([...PE.PERSONA_IDS], ['oathkeeper', 'opportunist', 'backstabber', 'avenger', 'expander', 'mediator']);
  const pick = id => { const p = PE.PERSONA[id]; return { acceptAlly: p.acceptAlly, offerAlly: p.offerAlly, betrayBias: p.betrayBias, punishTraitor: p.punishTraitor, stopLeader: p.stopLeader, extend: p.extend }; };
  assert.deepEqual(pick('oathkeeper'), { acceptAlly: 10, offerAlly: 0.30, betrayBias: -999, punishTraitor: 60, stopLeader: 0.6, extend: 0.9 });
  // (Q-SW3-3: the Opportunist's betrayBias 20 → 35 — without it the matches the Backstabber is not dealt in had no betrayal)
  assert.deepEqual(pick('opportunist'), { acceptAlly: 0, offerAlly: 0.25, betrayBias: 35, punishTraitor: 10, stopLeader: 0.8, extend: 0.5 });
  assert.deepEqual(pick('backstabber'), { acceptAlly: -10, offerAlly: 0.45, betrayBias: 45, punishTraitor: 0, stopLeader: 0.4, extend: 0.8 });
  assert.deepEqual(pick('avenger'), { acceptAlly: 5, offerAlly: 0.20, betrayBias: 10, punishTraitor: 40, stopLeader: 0.5, extend: 0.7 });
  assert.deepEqual(pick('expander'), { acceptAlly: 30, offerAlly: 0.05, betrayBias: 15, punishTraitor: 10, stopLeader: 0.3, extend: 0.4 });
  assert.deepEqual(pick('mediator'), { acceptAlly: 0, offerAlly: 0.30, betrayBias: -20, punishTraitor: 30, stopLeader: 1.0, extend: 0.8 });
  assert.equal(PE.PERSONA.opportunist.followStrongest, true);
  assert.deepEqual([...PE.PERSONA.backstabber.betrayWindow], [41, 59]);
  assert.equal(PE.PERSONA.avenger.grudge, true);
  assert.equal(PE.PERSONA.expander.quietUntil, 30);
  assert.equal(PE.PERSONA.mediator.offersTruce, true);
  assert.deepEqual({ ...PE.OPINION }, { pact: 15, allyTurn: 2, giftPer10: 1, giftMax: 20, jointCame: 20, jointMissed: -30, lossPer10: -1, lossTurnMax: -40, castle: -50, betrayed: -100, commonEnemy: 10, min: -100, max: 100 });
  assert.deepEqual({ ...PE.BETRAY }, { gainX: 30, thinX: 20, opinionX: 0.5, over: 50, from: 41 });
  assert.equal(PE.PERSONA_NAMES.en.oathkeeper, 'The Oathkeeper');
  assert.equal(PE.PERSONA_NAMES.ja.backstabber, '裏切り者');
});

test('phrases: the handoff\'s twelve (JA/EN) and six emoji; none says "human" or "AI"', () => {
  assert.deepEqual([...PE.PHRASES.ja], ['同盟しよう', 'あの国を一緒に叩こう', '信じて', '約束は守る', '裏切ったな', '助けて', '了解', '次はお前だ', '断る', '停戦しよう', '首位を止めよう', 'ありがとう']);
  assert.deepEqual([...PE.PHRASES.en], ['Alliance?', "Let's hit them together", 'Trust me', 'I keep my word', 'You betrayed me', 'Help', 'OK', "You're next", 'No', 'Truce?', 'Stop the leader', 'Thanks']);
  assert.deepEqual([...PE.EMOJI], ['👍', '👎', '🤝', '⚔️', '😠', '🙏']);
  for (const l of ['ja', 'en']) for (const w of PE.PHRASES[l]) assert.ok(!/human|\bAI\b|人間|ＡＩ|AI/i.test(w), w);
  assert.equal(PE.phraseText(1, 'en'), 'Alliance?');
  assert.equal(PE.phraseText(12, 'ja'), 'ありがとう');
  assert.equal(PE.phraseText('🤝'), '🤝');
  assert.equal(PE.phraseText(13), '');
  // every phrase a persona says or answers is one of the twelve or an emoji
  const ok = x => x === null || (Number.isInteger(x) && x >= 1 && x <= 12) || PE.EMOJI.includes(x);
  for (const id of PE.PERSONA_IDS) {
    for (const what of ['offer-ally', 'offer-truce', 'offer-joint', 'accept', 'decline', 'betrayed', 'stop', 'thanks', 'came', 'missed', 'help']) for (const r of [0, 49, 50, 99]) assert.ok(ok(PE.phraseFor(id, what, r)), `${id} ${what}`);
    for (const said of [...Array.from({ length: 12 }, (_, i) => i + 1), ...PE.EMOJI]) for (const r of [0, 99]) for (const opinion of [-50, 0, 50]) assert.ok(ok(PE.replyTo(id, said, { roll: r, opinion })), `${id} ${said}`);
  }
});

test('deal: 5 of the 6 personas, distinct, to the 5 AI nations by seed; the player has none; every persona is the missing one for some seed', () => {
  const missing = new Set();
  for (let seed = 1; seed <= 60; seed++) for (const player of [0, 3, 5]) {
    const d = PE.dealPersonas(player, PE.seedRand(seed));
    assert.equal(d.length, 6);
    assert.equal(d[player], null);
    const dealt = d.filter(x => x !== null);
    assert.equal(dealt.length, 5);
    assert.equal(new Set(dealt).size, 5, `distinct: ${dealt}`);
    for (const x of dealt) assert.ok(PE.PERSONA_IDS.includes(x));
    assert.deepEqual(PE.dealPersonas(player, PE.seedRand(seed)), d, 'same seed, same deal');
    missing.add(PE.missingPersona(d));
  }
  assert.equal(missing.size, 6);
  assert.notDeepEqual(PE.dealPersonas(0, PE.seedRand(1)), PE.dealPersonas(0, PE.seedRand(2)));
});

test('opinions: the handoff\'s deltas, clamped to ±100; a betrayal costs the betrayer with every third nation by its punishTraitor', () => {
  const m = PE.createMinds([null, 'oathkeeper', 'opportunist', 'backstabber', 'avenger', 'mediator']);
  PE.opinionEvent(m, { kind: 'pact', a: 1, b: 2 });
  assert.equal(PE.opinionOf(m, 1, 2), 15); assert.equal(PE.opinionOf(m, 2, 1), 15);
  PE.opinionEvent(m, { kind: 'ally-turn', a: 1, b: 2 });
  assert.equal(PE.opinionOf(m, 1, 2), 17);
  PE.opinionEvent(m, { kind: 'gift', a: 0, b: 1, troops: 500 });
  assert.equal(PE.opinionOf(m, 1, 0), 20, 'a gift: +1 per 10, at most +20');
  PE.opinionEvent(m, { kind: 'joint-missed', a: 3, b: 5 });
  assert.equal(PE.opinionOf(m, 3, 5), -30);
  PE.opinionEvent(m, { kind: 'joint-came', a: 3, b: 4 });
  assert.equal(PE.opinionOf(m, 3, 4), 20);
  PE.lossTurn(m, [{ from: 0, to: 1, troops: 900 }, { from: 0, to: 2, troops: 55 }]);
  assert.equal(PE.opinionOf(m, 1, 0), 20 - 40, 'a loss: −1 per 10, at most −40 a turn');
  assert.equal(PE.opinionOf(m, 2, 0), -5);
  assert.equal(PE.opinionOf(m, 1, 2), 27, 'a common enemy: +10');
  PE.opinionEvent(m, { kind: 'betray', a: 2, b: 1, mark: 10 });
  assert.equal(PE.opinionOf(m, 1, 2), -73);
  assert.equal(PE.opinionOf(m, 3, 2), 0, 'the Backstabber does not mind');
  assert.equal(PE.opinionOf(m, 5, 2), -30, 'the Mediator −30');
  assert.equal(PE.opinionOf(m, 0, 2), 0, 'the player has no persona');
  // (an exiled partner: no mark, and nobody holds it against the breaker)
  PE.opinionEvent(m, { kind: 'betray', a: 3, b: 5, mark: 0 });
  assert.equal(PE.opinionOf(m, 1, 3), 0);
  for (let i = 0; i < 20; i++) PE.opinionEvent(m, { kind: 'pact', a: 1, b: 5 });
  assert.equal(PE.opinionOf(m, 1, 5), 100, 'clamped');
});

test('the Avenger keeps its grudge: betrayed (or its castle taken), it stays at −100 for that nation whatever comes after', () => {
  const m = PE.createMinds([null, 'avenger', 'backstabber', 'oathkeeper', 'avenger', 'mediator']);
  PE.opinionEvent(m, { kind: 'pact', a: 1, b: 2 });
  PE.opinionEvent(m, { kind: 'betray', a: 2, b: 1, mark: 10 });
  assert.equal(PE.opinionOf(m, 1, 2), -100);
  for (let i = 0; i < 30; i++) { PE.opinionEvent(m, { kind: 'pact', a: 1, b: 2 }); PE.opinionEvent(m, { kind: 'gift', a: 2, b: 1, troops: 200 }); PE.opinionEvent(m, { kind: 'ally-turn', a: 1, b: 2 }); }
  assert.equal(PE.opinionOf(m, 1, 2), -100, 'still −100');
  assert.ok(PE.opinionOf(m, 2, 1) > 0, 'the betrayer itself forgets');
  // (an Oathkeeper betrayed is hurt but comes back)
  PE.opinionEvent(m, { kind: 'betray', a: 2, b: 3, mark: 10 });
  for (let i = 0; i < 10; i++) PE.opinionEvent(m, { kind: 'pact', a: 3, b: 2 });
  assert.ok(PE.opinionOf(m, 3, 2) > -100);
  // (the castle taken: a grudge too)
  PE.opinionEvent(m, { kind: 'castle', from: 0, to: 4 });
  for (let i = 0; i < 10; i++) PE.opinionEvent(m, { kind: 'pact', a: 4, b: 0 });
  assert.equal(PE.opinionOf(m, 4, 0), -100);
  assert.ok(m.grudge[4].has(0));
});

test('betrayal: U = gain×30 + thin×20 − opinion×0.5 + bias; the Oathkeeper never; the Backstabber only T41–59; nobody from the last bell', () => {
  assert.equal(PE.betrayalU({ gain: 1, thin: 0.5, opinion: 40, bias: 45 }), 30 + 10 - 20 + 45);
  for (let T = 0; T <= 75; T++) assert.equal(PE.wantsBetray('oathkeeper', { T, U: 1e9 }), false, `oathkeeper T${T}`);
  for (let T = 0; T <= 75; T++) assert.equal(PE.wantsBetray('backstabber', { T, U: 51 }), T >= 41 && T <= 59, `backstabber T${T}`);
  assert.equal(PE.wantsBetray('backstabber', { T: 45, U: 50 }), false, 'U must pass 50');
  for (const id of ['opportunist', 'avenger', 'expander', 'mediator']) {
    assert.equal(PE.wantsBetray(id, { T: 40, U: 99 }), false);
    assert.equal(PE.wantsBetray(id, { T: 41, U: 99 }), true);
    assert.equal(PE.wantsBetray(id, { T: 60, U: 999 }), false);
  }
  // (judge-lines, owner Q-JL-2 (b): with another nation near a win, the Opportunist and the Backstabber may betray from T30)
  for (let T = 0; T <= 75; T++) assert.equal(PE.wantsBetray('backstabber', { T, U: 51, near: true }), T >= 30 && T <= 59, `backstabber near T${T}`);
  for (let T = 0; T <= 75; T++) assert.equal(PE.wantsBetray('opportunist', { T, U: 51, near: true }), T >= 30 && T <= 59, `opportunist near T${T}`);
  for (const id of ['oathkeeper', 'avenger', 'expander', 'mediator']) assert.equal(PE.wantsBetray(id, { T: 40, U: 99, near: true }), false, `${id}: no early window`);
  assert.equal(PE.wantsBetray('backstabber', { T: 35, U: 50, near: true }), false, 'U must still pass 50');
  // (an Oathkeeper's U is far below the line whatever the gain)
  assert.ok(PE.betrayalU({ gain: 1, thin: 1, opinion: -100, bias: PE.PERSONA.oathkeeper.betrayBias }) < 0);
});

test('answers: opinion + roll against acceptAlly; the Expander turns down before T30; the coalition turns the leader down', () => {
  assert.equal(PE.wantsAccept('backstabber', { opinion: 0, roll: 0, T: 20, from: 1 }), true);
  assert.equal(PE.wantsAccept('expander', { opinion: 0, roll: 25, T: 20, from: 1 }), false, 'quiet until T30');
  assert.equal(PE.wantsAccept('expander', { opinion: 10, roll: 25, T: 30, from: 1 }), true);
  assert.equal(PE.wantsAccept('oathkeeper', { opinion: 20, roll: 0, T: 30, from: 4, leader: 4, stop: true }), false, 'not with the leader');
  assert.equal(PE.wantsAccept('oathkeeper', { opinion: 0, roll: 0, T: 30, from: 3, leader: 4, stop: true }), true, 'with another against it');
  assert.equal(PE.wantsAccept('opportunist', { opinion: -20, roll: 0, T: 30, from: 4, strongest: 4 }), true, 'the strongest');
  assert.equal(PE.wantsExtend('oathkeeper', { roll: 89, opinion: 0 }), true);
  assert.equal(PE.wantsExtend('oathkeeper', { roll: 90, opinion: 0 }), false);
  assert.equal(PE.wantsExtend('mediator', { roll: 0, opinion: 50, partnerIsLeader: true, stop: true }), false);
  assert.equal(PE.replyDelay(0), 1); assert.equal(PE.replyDelay(1), 2); assert.equal(PE.replyDelay(7), 2);
});

test('threats: each path\'s rising / near / check (handoff PR 4\'s table), the leader and the strongest', () => {
  const g = { paths: ['territory', 'science', 'economy', 'exploration', 'diplomacy'], need: 3,
    progress: [{ nation: 0, captured: 3, capturedLong: 1 }, { nation: 1, captured: 2, capturedLong: 2 }, { nation: 2, captured: 1, capturedLong: 1 }],
    science: { rules: { need: 3 }, known: [0, 0, 0, 2, 1, 0] },
    economy: { sites: [{ nation: 4, share: 0.92 }, { nation: 5, share: 0.76 }, { nation: 2, share: 0.5 }] },
    exploration: { rules: { holdBells: 20 }, holder: 5, held: 16 },
    diplomacy: { rules: { needStreak: 2 }, start: 0, streak: { nation: 2, count: 1 }, nextSession: 120 } };
  const lv = (n, path) => PE.threatsOf(g, 100)[n].paths.find(x => x.path === path)?.level ?? null;
  assert.equal(lv(0, 'territory'), 'check', 'the need held, counting down');
  assert.equal(lv(1, 'territory'), 'near', 'need − 1 held long');
  assert.equal(lv(2, 'territory'), null);
  assert.equal(lv(3, 'science'), 'near', '2/3');
  assert.equal(lv(4, 'science'), null);
  assert.equal(lv(4, 'economy'), 'check', '≥ 90 %');
  assert.equal(lv(5, 'economy'), 'near', '≥ 75 %');
  assert.equal(lv(2, 'economy'), 'rising', '≥ 50 %');
  assert.equal(lv(5, 'exploration'), 'check', '≤ 5 turns of the hold left');
  assert.equal(lv(2, 'diplomacy'), 'near', 'chosen once, the next council 20 turns away');
  assert.equal(PE.threatsOf(g, 116)[2].paths.find(x => x.path === 'diplomacy').level, 'check', 'the next council within 5 turns');
  assert.equal(PE.pathThreat({ path: 'science', frac: 2 / 3, k: 2, need: 3 }, { sciPart: 0.6 }), 'check', 'the last tech over half researched');
  assert.equal(PE.pathThreat({ path: 'exploration', frac: 0.5, held: 10, hold: 20 }), 'rising', 'half is not more than half');
  const t = PE.threatsOf(g, 100);
  assert.equal(t[5].level, 'check');
  const L = PE.leaderOf(t);
  assert.deepEqual([L.nation, L.level], [4, 'check'], 'check before near, then the higher frac');
  assert.equal(PE.leaderOf(t, { not: 4 }).nation, 5, 'the marker (check, 0.8) before the castles (check, 0.67)');
  assert.equal(PE.strongestOf(t, [1, 2, 3]), 1, 'castles 2/3 held long = science 2/3: the lower nation');
  assert.equal(PE.strongestOf(t, [2, 3]), 3, 'science 2/3 over a council chosen once (1/2)');
  assert.equal(PE.leaderOf([{ nation: 1, level: 'rising', frac: 0.6 }]), null);
});

test('exile tally (demodiplo exileTally): ≥ 3 votes and a lone top exiles; a tie at the top exiles nobody; own votes do not count', () => {
  assert.deepEqual(exileTally({ 0: 4, 1: 4, 2: 4, 3: 1, 4: 0, 5: 1 }), { counts: [1, 2, 0, 0, 3, 0], top: 3, exiled: 4, tied: null });
  assert.deepEqual(exileTally({ 0: 4, 1: 4, 2: 1, 3: 1, 4: 0, 5: null }), { counts: [1, 2, 0, 0, 2, 0], top: 2, exiled: null, tied: [1, 4] }, 'tie: nobody');
  assert.deepEqual(exileTally({ 0: 4, 1: 4, 2: 1, 3: 2, 4: 0, 5: 3 }).exiled, null, '2 votes: not enough');
  assert.deepEqual(exileTally({ 0: 3, 1: 3, 2: 3, 3: 4, 4: 2, 5: 2 }), { counts: [0, 0, 2, 3, 1, 0], top: 3, exiled: 3, tied: null });
  assert.deepEqual(exileTally({ 0: 3, 1: 3, 2: 3, 3: 3, 4: 2, 5: 2 }).counts[3], 3, 'its own vote not counted');
  assert.deepEqual(exileTally({ 0: 3, 1: 3, 2: 2, 3: 2, 4: 5, 5: 5 }), { counts: [0, 0, 1, 2, 0, 1], top: 2, exiled: null, tied: null }, 'a lone top of 2: not enough');
  assert.deepEqual(exileTally({ 0: 3, 1: 3, 2: 3, 3: 5, 4: 5, 5: 4 }), { counts: [0, 0, 0, 3, 1, 2], top: 3, exiled: 3, tied: null });
  assert.deepEqual(exileTally({ 0: 3, 1: 3, 2: 3, 3: 5, 4: 5, 5: 3 }).exiled, 3);
  assert.deepEqual(exileTally({ 0: 1, 1: 0, 2: 0, 3: 1, 4: 1, 5: 0 }), { counts: [3, 3, 0, 0, 0, 0], top: 3, exiled: null, tied: [0, 1] }, '3–3: nobody');
  assert.deepEqual(exileTally({}), { counts: [0, 0, 0, 0, 0, 0], top: 0, exiled: null, tied: null });
  // the AI's vote: the nation it stops, else the one it likes least
  const m = PE.createMinds([null, 'oathkeeper', 'opportunist', 'backstabber', 'avenger', 'mediator']);
  PE.addOpinion(m, 1, 3, -40); PE.addOpinion(m, 1, 0, -10);
  assert.equal(PE.exileVoteOf(m, 1), 3);
  assert.equal(PE.exileVoteOf(m, 1, { leader: 5 }), 5);
  assert.equal(PE.exileVoteOf(m, 1, { leader: 1 }), 3, 'never itself');
});

// ------------------------------------------------------------------ the world
test('world: the personas are hidden during the match (persona(n) null, no personas in the record) and read after the end: 5 distinct, the player none', async () => {
  const w = await world({ nation: 2 });
  w.until(30);
  for (let n = 0; n < 6; n++) assert.equal(w.live.persona(n), null);
  const g = w.live.goal();
  assert.equal('personas' in g.pact, false);
  assert.ok(!JSON.stringify(g).includes('backstabber') && !JSON.stringify(g).includes('oathkeeper'), 'no persona name anywhere in the record');
  while (!w.live.goal().result) w.turns(1);
  const ps = [0, 1, 2, 3, 4, 5].map(n => w.live.persona(n));
  assert.equal(ps[2], null);
  assert.equal(new Set(ps.filter(Boolean)).size, 5);
  assert.deepEqual(w.live.goal().pact.personas, ps);
  assert.ok(w.live.goal().posted + DEMO_WAR.matchBells >= w.live.goal().result.bell);
});

test('world: a full match — AI↔AI pacts and set phrases; every betrayal by its persona\'s rule (no Oathkeeper; the Backstabber in T41–59, or from T30 while a nation is near a win; none from T60); the T45 exile vote with the second council', async () => {
  let betrayals = 0, aiPacts = 0;
  for (const seed of [3, 7, 11]) {
    const w = await world({ nation: 1, seed });
    while (!w.live.goal().result) w.turns(1);
    const g = w.live.goal(), log = w.live.pactLog(), ps = [0, 1, 2, 3, 4, 5].map(n => w.live.persona(n));
    const T = b => b - g.posted;
    aiPacts += log.filter(x => (x.kind === 'pact' || x.kind === 'truce') && x.a !== 1 && x.b !== 1).length;
    for (const x of log.filter(y => y.kind === 'betray')) {
      betrayals++;
      assert.notEqual(ps[x.a], 'oathkeeper', `seed ${seed}: an Oathkeeper betrayed`);
      // (judge-lines, Q-JL-2 (b): the Opportunist and the Backstabber from T30 while a nation is near a win, everyone else from T41)
      const from = PE.PERSONA[ps[x.a]]?.earlyFrom ?? 41;
      assert.ok(T(x.bell) >= from && T(x.bell) < 60, `seed ${seed}: a betrayal at T${T(x.bell)}`);
      if (ps[x.a] === 'backstabber') assert.ok(T(x.bell) <= 59);
    }
    assert.ok(log.some(x => x.kind === 'say' && x.a !== 1), 'the AI speaks');
    for (const x of log.filter(y => y.kind === 'say')) assert.ok((Number.isInteger(x.phrase) && x.phrase >= 1 && x.phrase <= 12) || PE.EMOJI.includes(x.phrase));
    const ex = log.find(x => x.kind === 'exile-vote');
    if (g.result.bell - g.posted >= 45) {
      assert.ok(ex, `seed ${seed}: an exile vote`);
      assert.equal(T(ex.bell), DEMO_WAR.exileAt);
      // (the second council meets at the same turn: firstSession 25, sessionEvery 20)
      const sessions = (w.live.diplomacyLog?.() ?? []).filter(x => x.kind === 'session');
      if (sessions.length >= 2) assert.equal(sessions[1].bell, ex.bell);
      assert.deepEqual(ex.counts, exileTally(ex.votes).counts);
      if (ex.b !== null) assert.ok(log.some(x => x.kind === 'exiled' && x.a === ex.b && x.bell === ex.bell));
      assert.equal(ex.votes[1], null, 'the player did not vote');
    }
  }
  assert.ok(betrayals >= 1, 'a betrayal in three matches');
  assert.ok(aiPacts >= 3, `AI↔AI pacts: ${aiPacts}`);
});

test('world: the player\'s phrase is answered 1–2 turns later by the nation addressed (never at once); a bad phrase is refused; the say is a saved order', async () => {
  const w = await world({ nation: 2 });
  w.until(12);
  let answered = 0;
  for (const [to, phrase] of [[0, 5], [1, 8], [3, 11], [4, '😠'], [5, 3]]) {
    const before = w.live.pactLog().length, b0 = w.live.goal().turn;
    const r = await w.post({ op: 'say', to, phrase });
    assert.ok(r.ok, JSON.stringify(r));
    assert.ok(!w.live.pactLog().slice(before).some(x => x.kind === 'say' && x.a === to && x.b === 2), 'not at once');
    w.turns(3);
    const reply = w.live.pactLog().slice(before).find(x => x.kind === 'say' && x.a === to && x.b === 2);
    if (reply) { answered++; assert.ok(reply.bell - b0 >= 1 && reply.bell - b0 <= 3, `${reply.bell - b0}`); }
  }
  assert.ok(answered >= 3, `answers: ${answered}/5`);
  assert.equal((await w.post({ op: 'say', to: 0, phrase: 13 })).code, 'BadPhrase');
  assert.equal((await w.post({ op: 'say', to: 0, phrase: 'I am human' })).code, 'BadPhrase', 'no free text');
  assert.ok(w.live.orders.some(o => o.name === 'Pact:say' && o.ok));
  assert.ok(w.live.goal().pact.says.length >= 5);
});

test('world: the player\'s exile vote — refused before T10 and once the vote is held; counted at T45', async () => {
  const w = await world({ nation: 2 });
  w.until(2);
  assert.equal((await w.post({ op: 'vote', to: 0 })).code, 'TooEarly');
  w.until(20);
  assert.equal((await w.post({ op: 'vote', to: 2 })).code, 'Self');
  assert.equal((await w.post({ op: 'vote', to: 9 })).code, 'BadData');
  const r = await w.post({ op: 'vote', to: 4 });
  assert.ok(r.ok, JSON.stringify(r));
  assert.equal(r.at, w.live.goal().posted + DEMO_WAR.exileAt);
  assert.equal(w.live.goal().pact.exileVote.mine, 4);
  assert.ok((await w.post({ op: 'vote', to: 0 })).ok, 'the vote may change before T45');
  // (verify-solo-war-p3: a vote that names no nation is refused and leaves the vote as it was — 1.5 was taken as a vote
  //  nobody counted, null / no `to` as a vote for nation 0)
  for (const to of [1.5, null, undefined, '', 'x']) assert.equal((await w.post({ op: 'vote', ...(to === undefined ? {} : { to }) })).code, 'BadData', `to ${JSON.stringify(to)}`);
  assert.equal(w.live.goal().pact.exileVote.mine, 0);
  w.until(46);
  if (w.live.goal().result) return;   // (a match decided before T45 holds no vote)
  const ex = w.live.pactLog().find(x => x.kind === 'exile-vote');
  assert.ok(ex);
  assert.equal(ex.votes[2], 0, 'the player\'s vote counted');
  assert.deepEqual(w.live.goal().pact.exileVote.result.votes, ex.votes);
  const closed = await w.post({ op: 'vote', to: 1 });
  assert.equal(closed.code, 'VoteClosed');
  assert.equal(closed.why.en, 'The exile vote is over');
  assert.equal(closed.why.ja, '追放投票は終わりました');
});

test('world: the war\'s science pace jitter now holds back the science nations\' learning (D-solo-war-p3-1): two science AIs rarely learn at one turn', async () => {
  let same = 0, both = 0;
  for (const seed of [1, 2, 3, 4]) {
    const w = await world({ nation: 0, seed });
    w.until(70);
    const at = w.live.goal().science?.at;
    if (!at || w.live.goal().result?.bell - w.live.goal().posted < 60) continue;
    const a = at[1].filter(x => x !== null), b = at[4].filter(x => x !== null);
    if (a.length && b.length) { both++; if (a.at(-1) === b.at(-1)) same++; }
  }
  assert.ok(same < Math.max(1, both), `same-turn learning in ${same} of ${both} matches`);
});

test('replay: phrases and an exile vote in the save make the same world (no ReplayMismatch)', async () => {
  const mem = () => { const m = new Map(); return { getItem: k => m.get(k) ?? null, setItem: (k, v) => m.set(k, String(v)), removeItem: k => m.delete(k) }; };
  const hand = () => { let t = 0; const c = createClock(() => t); return { c, move: ms => { t += ms; } }; };
  const make = async c => createLive({ viewer: await W.viewer({ keyless: true }), keyless: true, stage: 'none', opening: true, territory: true, nations: true, landUpkeep: true, landClaim: true,
    turn: TURN, delay: 3, landMs: 400, wall: c.wall, goal: true, science: true, economy: true, exploration: true, diplomacy: true, plots: true, smallStart: true, war: true, pacts: attachPacts });
  const ls = mem(), A = hand(), one = await make(A.c), rec = createRecorder({ storage: ls, worldId: 'war3', clock: A.c });
  A.move(700); rec.seen(one); A.move(4_000);
  const joinAt = A.c.wall();
  assert.ok(one.testPlay.join(2, null).ok);
  const send = async body => rec.post('POST', '/gw/f/sample/pact', JSON.stringify(body), () => one.relay('POST', '/gw/f/sample/pact', body));
  A.move(12 * TURN * 1000);
  for (const [to, phrase] of [[0, 1], [4, '🤝'], [null, 11]]) assert.ok((await send({ op: 'say', to, phrase })).body.ok);
  assert.ok((await send({ op: 'vote', to: 4 })).body.ok);
  A.move(36 * TURN * 1000);
  one.summary(); rec.tick(one.turn());
  const want = JSON.stringify({ log: one.pactLog(), pact: one.goal().pact, orders: one.orders });
  assert.ok(one.pactLog().some(x => x.kind === 'exile-vote') || one.goal().result, 'the vote was held (or the match is over)');
  const found = readSave(ls, 'war3');
  assert.equal(found.status, 'resume');
  const B = hand(), two = await make(B.c);
  const ev = found.save.events, seen = ev.findIndex(e => e.k === 'seen');
  await replay(two, { ...found.save, events: ev.slice(0, seen + 1), w: joinAt }, B.c);
  assert.ok(two.testPlay.join(2, null).ok);
  await replay(two, { ...found.save, events: ev.slice(seen + 1) }, B.c);
  assert.equal(JSON.stringify({ log: two.pactLog(), pact: two.goal().pact, orders: two.orders }), want);
});

test('the same match however often the clock is called (verify-solo-war-p3): steps of 12 s, 5 s and 60 s make the same pact log, persona log and result', async () => {
  // (the personas read the goal record of their own step, not of the wall clock's now: before, a 12 s step — the page's
  //  skip, a slow frame — or a 60 s jump — a reload's replay — gave nation 2's match another march list and another winner
  //  than a clock called every few seconds)
  const run = async ms => {
    const w = await world({ nation: 2 });
    for (let left = 66 * TURN * 1000; left > 0; left -= ms) w.step(Math.min(ms, left));
    const g = w.live.goal();
    return JSON.stringify({ T: w.T(), result: g.result ? { state: g.result.state, bell: g.result.bell, paths: g.result.paths } : null, log: w.live.pactLog(), marches: w.hooks().personas().log });
  };
  const a = await run(12_000);
  assert.ok(JSON.parse(a).marches.length >= 10 && JSON.parse(a).log.length >= 30, 'the personas marched and dealt');
  assert.equal(await run(5_000), a, '5 s steps');
  assert.equal(await run(60_000), a, '60 s steps');
});

test('the classic world: no personas (persona null), no vote route', async () => {
  let real = 1_000_000;
  const live = createLive({ viewer: await W.viewer({ keyless: true }), keyless: true, stage: 'none', opening: true, territory: true, nations: true, landUpkeep: true, landClaim: true,
    turn: TURN, delay: 3, landMs: 400, wall: () => real, goal: true, science: true, economy: true, exploration: true, diplomacy: true, plots: true, pacts: attachPacts });
  live.seen();
  assert.equal(live.persona, null);
  const r = await live.relay('POST', '/gw/f/sample/pact', { op: 'vote', to: 1 });
  assert.notEqual(r?.body?.ok, true);
});
