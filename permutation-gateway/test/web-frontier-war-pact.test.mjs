// WAR-MODE PACTS (solo MVP PR 2, owner r0ze 2026-12-12 18:03 JST, wylls-solo-mvp-handoff.md §3 "PR 2"): alliance, truce,
// joint attack, gift, betrayal. Keyless: the sample world is made with the keyless viewer and signs nothing; the player
// joins through the world's own test instruction and orders through POST /gw/f/sample/pact as the page does.
//   - the pure module (screens/demopact.mjs): DEMO_PACT, the T10 gate, offers lapsing, the traitor's mark (duration,
//     no new pacts, defence), the last bell, extension, joint attack came / missed, gift limits, refusal words;
//   - the world (screens/liveworld.mjs option `war`): allies on one tile do not fight; the turn after a betrayal they do
//     (and the betrayer's defence is × 0.7); T60 ends every pact; the classic world has no /pact; replay makes the same
//     world.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as W from '../screens/world.mjs';
import { createLive } from '../screens/liveworld.mjs';
import { attachPacts } from '../screens/pactworld.mjs';
import * as PA from '../screens/demopact.mjs';
import { DEMO_WAR } from '../screens/demowar.mjs';
import { createClock, createRecorder, readSave, replay } from '../demo/src/save.mjs';
import { readFileSync } from 'node:fs';

const src2 = f => readFileSync(new URL(f, import.meta.url), 'utf8');

const TURN = 12;
/** A page-like world (boot.mjs's options) on a hand-moved clock; `war`: the option, or absent for the classic world. */
async function world({ war = true, nation = 2, wall = null } = {}) {
  let real = 1_000_000;
  const live = createLive({ viewer: await W.viewer({ keyless: true }), keyless: true, stage: 'none', opening: true, territory: true, nations: true, landUpkeep: true, landClaim: true,
    turn: TURN, delay: 3, landMs: 400, wall: wall ?? (() => real), goal: true, science: true, economy: true, exploration: true, diplomacy: true, plots: true, smallStart: true, camps: true, travelers: true,
    ...(war !== undefined ? { war, pacts: attachPacts } : {}) });
  live.seen();
  const step = ms => { real += ms; live.clock(); };
  step(4_000);
  const j = live.testPlay.join(nation, null);
  assert.ok(j?.ok, JSON.stringify(j));
  const post = async body => { const r = await live.relay('POST', '/gw/f/sample/pact', body); return r?.body ?? r; };
  return { live, step, post, turns: n => { for (let k = 0; k < n; k++) step(TURN * 1000); } };
}
/** A fresh pure state, posted at bell 100. */
const fresh = (rules = {}) => Object.assign(PA.createPacts({ ...PA.DEMO_PACT, ...rules }), { posted: 100 });

// ------------------------------------------------------------------ the pure module
test('DEMO_PACT: the handoff\'s numbers, kinds and log kinds', () => {
  assert.deepEqual({ ...PA.DEMO_PACT }, { allyBells: 20, extendAsk: 3, truceBells: 10, jointMinLead: 3, jointMax: 1, giftEvery: 5, giftTroopsMax: 100, giftGoodsMax: 200,
    traitorBells: 10, traitorDefBps: 7_000, exileBells: 10, exileDefBps: 8_000, offerLife: 3 });
  assert.ok(Object.isFrozen(PA.DEMO_PACT));
  assert.deepEqual([...PA.LOG_KINDS], ['offer', 'accept', 'decline', 'pact', 'extend', 'expire', 'truce', 'joint', 'joint-came', 'joint-missed', 'gift', 'betray', 'exile-vote', 'exiled', 'last-bell', 'say']);
  assert.deepEqual([...PA.OPS], ['offer', 'accept', 'decline', 'extend', 'joint', 'gift', 'betray', 'say', 'vote']);   // ('vote': PR 3's exile vote)
  const st = PA.createPacts();
  assert.deepEqual([st.allyFrom, st.lastBell, st.matchBells], [DEMO_WAR.allyFrom, DEMO_WAR.lastBell, DEMO_WAR.matchBells]);
});

test('the T10 gate, the refusal words (EN + JA, no crypto words), one open offer a kind, offers lapse after offerLife', () => {
  const st = fresh();
  const early = PA.offer(st, { from: 2, to: 0, kind: 'ally', share: 35, bell: 109 });
  assert.equal(early.ok, false);
  assert.equal(early.code, 'TooEarly');
  assert.equal(early.why.en, 'Alliances open at turn 10');
  assert.equal(early.why.ja, '同盟は10ターン目から');
  assert.equal(PA.offer(PA.createPacts(), { from: 2, to: 0, kind: 'ally', share: 35, bell: 1 }).code, 'NotStarted');
  assert.equal(PA.offer(st, { from: 2, to: 2, kind: 'ally', share: 35, bell: 110 }).code, 'Self');
  assert.equal(PA.offer(st, { from: 2, to: 9, kind: 'ally', share: 35, bell: 110 }).code, 'BadData');
  const o = PA.offer(st, { from: 2, to: 0, kind: 'ally', share: 35, bell: 110 });
  assert.ok(o.ok);
  assert.equal(o.offer.expires, 113);
  assert.equal(PA.offer(st, { from: 0, to: 2, kind: 'ally', share: 35, bell: 111 }).code, 'Pending', 'one open offer a kind a pair, either way');
  assert.ok(PA.offer(st, { from: 2, to: 0, kind: 'truce', bell: 111 }).ok, 'another kind may stand beside it');
  const s = PA.step(st, 113);
  assert.deepEqual(s.lapsed.map(x => x.id), [o.offer.id], 'the alliance offer lapses at its 3rd turn');
  assert.equal(PA.answer(st, { id: o.offer.id, by: 0, yes: true, bell: 113 }).code, 'NoOffer');
  assert.ok(st.log.some(x => x.kind === 'expire' && x.offer === o.offer.id));
  // every refusal has both languages and none of the crypto words
  for (const l of ['en', 'ja']) for (const [code, f] of Object.entries(PA.WHY[l])) {
    const w = f({ from: 10, left: 4, name: 'Ember', lead: 3, troops: 100, goods: 200 });
    assert.ok(typeof w === 'string' && w.length > 0, code);
    assert.doesNotMatch(w, /wallet|token|chain|crypto|USDC|SOL\b|gas|sign|ウォレット|トークン|チェーン|署名/i, `${l} ${code}`);
  }
});

test('alliance: accept makes the pact, its relations bits both ways; truce too; an alliance replaces a truce; extension asked 3 turns before, both yes → 20 more', () => {
  const st = fresh();
  const o = PA.offer(st, { from: 2, to: 0, kind: 'truce', bell: 110 });
  assert.equal(PA.answer(st, { id: o.offer.id, by: 2, yes: true, bell: 111 }).code, 'NotYours');
  const t = PA.answer(st, { id: o.offer.id, by: 0, yes: true, bell: 111 });
  assert.ok(t.ok);
  assert.equal(t.pact.kind, 'truce');
  assert.equal(t.pact.end, 121);
  assert.equal(PA.peaceBits(st, 111), (1n << 2n) | (1n << 16n), 'bit 0*8+2 and 2*8+0');
  assert.equal(PA.offer(st, { from: 0, to: 2, kind: 'truce', bell: 112 }).code, 'Already');
  const a = PA.answer(st, { id: PA.offer(st, { from: 0, to: 2, kind: 'ally', share: 35, bell: 112 }).offer.id, by: 2, yes: true, bell: 113 });
  assert.equal(a.pact.kind, 'ally');
  assert.equal(st.pacts.length, 1, 'the alliance replaced the truce');
  assert.equal(a.pact.end, 133);
  assert.equal(PA.extend(st, { id: a.pact.id, by: 2, bell: 120 }).code, 'NotDue');
  assert.equal(PA.step(st, 130).asks.length, 1, 'asked 3 turns before the end');
  assert.ok(PA.extend(st, { id: a.pact.id, by: 2, bell: 130 }).ok);
  assert.equal(PA.extend(st, { id: a.pact.id, by: 2, bell: 130 }).code, 'Asked');
  const both = PA.extend(st, { id: a.pact.id, by: 0, bell: 131 });
  assert.ok(both.extended);
  assert.equal(both.pact.end, 153);
  // not extended → expires at its end
  const st2 = fresh();
  PA.answer(st2, { id: PA.offer(st2, { from: 1, to: 3, kind: 'ally', share: 35, bell: 110 }).offer.id, by: 3, yes: true, bell: 110 });
  assert.equal(PA.step(st2, 130).expired.length, 1);
  assert.equal(PA.peaceBits(st2, 130), 0n);
  // decline
  const d = PA.offer(st2, { from: 1, to: 4, kind: 'ally', share: 35, bell: 131 });
  assert.ok(PA.answer(st2, { id: d.offer.id, by: 4, yes: false, bell: 131 }).ok);
  assert.ok(st2.log.some(x => x.kind === 'decline'));
});

test('betrayal: the pact ends at once, the traitor\'s mark 10 turns (no new pacts, offered none, defence × 0.7); a pact with an exile breaks without a mark', () => {
  const st = fresh();
  const p = PA.answer(st, { id: PA.offer(st, { from: 2, to: 0, kind: 'ally', share: 35, bell: 110 }).offer.id, by: 0, yes: true, bell: 110 }).pact;
  assert.equal(PA.betray(st, { id: p.id, by: 3, bell: 115 }).code, 'NoPact', 'only a member betrays');
  const b = PA.betray(st, { id: p.id, by: 2, bell: 115 });
  assert.ok(b.ok);
  assert.equal(b.mark, 10);
  assert.equal(PA.peaceBits(st, 115), 0n, 'the bits drop at once');
  assert.equal(PA.traitorLeft(st, 2, 115), 10);
  assert.equal(PA.traitorLeft(st, 2, 124), 1);
  assert.equal(PA.traitorLeft(st, 2, 125), 0);
  const no = PA.offer(st, { from: 2, to: 1, kind: 'ally', share: 35, bell: 119 });
  assert.equal(no.code, 'Traitor');
  assert.equal(no.why.en, 'Traitor\'s mark: 6 turns left');
  assert.equal(no.why.ja, '裏切り者の印があと6ターン');
  assert.equal(PA.offer(st, { from: 1, to: 2, kind: 'truce', bell: 119 }).code, 'TheirMark');
  assert.equal(PA.defenceBps(st, 2, 119), 7_000);
  assert.equal(PA.defenceBps(st, 0, 119), 10_000);
  assert.ok(PA.offer(st, { from: 2, to: 1, kind: 'ally', share: 35, bell: 125 }).ok, 'the mark is gone after 10 turns');
  assert.ok(st.log.some(x => x.kind === 'betray' && x.a === 2 && x.b === 0 && x.mark === 10));
  // an exile's pact breaks without a mark; the exile's defence is × 0.8
  const st2 = fresh();
  const q = PA.answer(st2, { id: PA.offer(st2, { from: 4, to: 5, kind: 'truce', bell: 140 }).offer.id, by: 5, yes: true, bell: 140 }).pact;
  PA.exile(st2, { nation: 5, bell: 145 });
  assert.equal(PA.defenceBps(st2, 5, 146), 8_000);
  assert.equal(PA.betray(st2, { id: q.id, by: 4, bell: 146 }).mark, 0);
  assert.equal(PA.traitorLeft(st2, 4, 146), 0);
});

test('the last bell (T60): every pact and offer ends, no betrayal, no mark; no pact after it', () => {
  const st = fresh();
  for (const [a, b] of [[0, 1], [2, 3]]) PA.answer(st, { id: PA.offer(st, { from: a, to: b, kind: 'ally', share: 35, bell: 150 }).offer.id, by: b, yes: true, bell: 150 });
  PA.offer(st, { from: 4, to: 5, kind: 'truce', bell: 159 });
  assert.equal(st.pacts.length, 2);
  assert.ok(st.pacts.every(p => p.end === 160), 'an alliance never runs past the last bell');
  const s = PA.step(st, 160);
  assert.equal(s.lastBell, true);
  assert.equal(st.pacts.length, 0);
  assert.equal(st.offers.length, 0);
  assert.equal(PA.peaceBits(st, 160), 0n);
  assert.equal(st.traitor.size, 0);
  assert.equal(st.log.filter(x => x.kind === 'last-bell').length, 1);
  assert.ok(!st.log.some(x => x.kind === 'betray'));
  assert.equal(PA.offer(st, { from: 0, to: 1, kind: 'ally', share: 35, bell: 161 }).code, 'LastBell');
});

test('joint attack: allies only, arrival ≥ 3 turns ahead, one at a time, a rival castle; came / missed by the partner\'s arrival', () => {
  const st = fresh();
  assert.equal(PA.offer(st, { from: 2, to: 0, kind: 'joint', bell: 110, castle: 4, arrive: 115 }).code, 'NotAlly');
  PA.answer(st, { id: PA.offer(st, { from: 2, to: 0, kind: 'ally', share: 35, bell: 110 }).offer.id, by: 0, yes: true, bell: 110 });
  assert.equal(PA.offer(st, { from: 2, to: 0, kind: 'joint', bell: 111, castle: 4, arrive: 113 }).code, 'TooSoon');
  assert.equal(PA.offer(st, { from: 2, to: 0, kind: 'joint', bell: 111, castle: 0, arrive: 115 }).code, 'BadCastle');
  assert.equal(PA.offer(st, { from: 2, to: 0, kind: 'joint', bell: 111, castle: 4, arrive: 175 }).code, 'TooLate');
  const o = PA.offer(st, { from: 2, to: 0, kind: 'joint', bell: 111, castle: 4, arrive: 114 });
  assert.ok(o.ok);
  const j = PA.answer(st, { id: o.offer.id, by: 0, yes: true, bell: 112 }).joint;
  assert.equal(j.state, 'pending');
  PA.answer(st, { id: PA.offer(st, { from: 2, to: 1, kind: 'ally', share: 35, bell: 112 }).offer.id, by: 1, yes: true, bell: 112 });
  assert.equal(PA.offer(st, { from: 2, to: 1, kind: 'joint', bell: 112, castle: 4, arrive: 118 }).code, 'JointBusy');
  assert.equal(PA.step(st, 113, { arrived: () => true }).judged.length, 0, 'not before its turn');
  assert.equal(PA.step(st, 114, { arrived: () => null }).judged.length, 0, 'not while its turn is unresolved');
  const s = PA.step(st, 115, { arrived: x => x.b === 0 });
  assert.equal(s.judged[0].state, 'came');
  assert.ok(st.log.some(x => x.kind === 'joint-came'));
  const o2 = PA.offer(st, { from: 2, to: 1, kind: 'joint', bell: 116, castle: 3, arrive: 119 });
  PA.answer(st, { id: o2.offer.id, by: 1, yes: true, bell: 116 });
  PA.step(st, 119, { arrived: () => false });
  assert.ok(st.log.some(x => x.kind === 'joint-missed' && x.joint === o2.offer.id));
});

test('gift: ≤ 100 troops / ≤ 200 goods, once every 5 turns a giver; say logs a phrase or an emoji', () => {
  const st = fresh();
  assert.equal(PA.gift(st, { from: 2, to: 0, troops: 101, bell: 101 }).code, 'GiftSize');
  assert.equal(PA.gift(st, { from: 2, to: 0, goods: 201, bell: 101 }).code, 'GiftSize');
  assert.equal(PA.gift(st, { from: 2, to: 0, bell: 101 }).code, 'GiftSize', 'nothing to give');
  assert.equal(PA.gift(st, { from: 2, to: 2, goods: 5, bell: 101 }).code, 'Self');
  assert.ok(PA.gift(st, { from: 2, to: 0, troops: 100, goods: 200, bell: 101 }).ok, 'from the start (no T10 gate)');
  const w = PA.gift(st, { from: 2, to: 1, goods: 10, bell: 104 });
  assert.equal(w.code, 'GiftWait');
  assert.equal(w.why.en, 'Next gift in 2 turns');
  assert.ok(PA.gift(st, { from: 3, to: 1, goods: 10, bell: 104 }).ok, 'per giver');
  assert.ok(PA.gift(st, { from: 2, to: 1, goods: 10, bell: 106 }).ok);
  assert.ok(PA.say(st, { from: 2, to: 0, phrase: 3, bell: 106 }).ok);
  assert.ok(PA.say(st, { from: 2, phrase: '🤝', bell: 106 }).ok);
  assert.equal(PA.say(st, { from: 2, to: 0, phrase: 13, bell: 106 }).code, 'BadPhrase');
  assert.equal(st.log.filter(x => x.kind === 'say').length, 2);
});

test('playerOptions: the five buttons with their reasons', () => {
  const st = fresh();
  const o = PA.playerOptions(st, { me: 2, to: 0, bell: 105, castles: [0, 1, 2, 3, 4, 5] });
  assert.deepEqual(Object.keys(o), ['ally', 'truce', 'joint', 'gift', 'betray']);
  assert.equal(o.ally.code, 'TooEarly');
  assert.equal(o.gift.ok, true);
  assert.equal(o.betray.code, 'NoPact');
  PA.answer(st, { id: PA.offer(st, { from: 2, to: 0, kind: 'ally', share: 35, bell: 110 }).offer.id, by: 0, yes: true, bell: 110 });
  const p = PA.playerOptions(st, { me: 2, to: 0, bell: 111, castles: [0, 1, 2, 3, 4, 5] });
  assert.equal(p.ally.code, 'Already');
  assert.equal(p.joint.ok, true);
  assert.equal(p.betray.ok, true);
});

// ------------------------------------------------------------------ the world
/** Offers an alliance to every other nation at T10 and waits for the AI's seeded answers. → the allied nation (the first). */
async function allyOne(w) {
  w.turns(10);
  for (const n of [0, 1, 3, 4, 5]) assert.ok((await w.post({ op: 'offer', to: n, kind: 'ally', share_pct: 35 })).ok);
  w.turns(3);
  const g = w.live.goal();
  const p = g.pact.pacts.find(x => x.kind === 'ally' && (x.a === 2 || x.b === 2));
  assert.ok(p, `an AI nation accepted an alliance within 1–2 turns: ${JSON.stringify(g.pact.log)}`);
  return { pact: p, ally: p.a === 2 ? p.b : p.a };
}

test('world: allies on one tile do not fight; the turn after a betrayal they do, the betrayer\'s defence × 0.7; the mark lasts 10 turns', async () => {
  const w = await world();
  const { pact, ally } = await allyOne(w);
  const bits = w.live.province(-2, 2).relations;
  assert.equal(BigInt(bits) & (1n << BigInt(2 * 8 + ally)), 1n << BigInt(2 * 8 + ally), 'the province carries bit 2*8+ally');
  assert.equal(BigInt(bits) & (1n << BigInt(ally * 8 + 2)), 1n << BigInt(ally * 8 + 2), 'and ally*8+2');
  // a host of each on one tile of the player's province (no village, no camp, nobody else there)
  const pv0 = w.live.province(-2, 2), sites = pv0.sites.slice(0, pv0.siteCount);
  const tile = [...Array(61).keys()].find(x => x > 0 && !sites.includes(x) && !(pv0.camp.state === 1 && pv0.camp.tile === x) && !pv0.entries.some(e => e.state && e.tile === x));
  const mine = w.live.testPlay.placeHost({ p: -2, q: 2, tile }, 300);
  const theirs = w.live.testPlay.standHost({ faction: ally, unit: 0, troops: 300, p: -2, q: 2, tile });
  assert.ok(mine.ok && theirs.ok);
  const troops = () => { const pv = w.live.province(-2, 2); const of = id => pv.entries.find(e => String(e.id) === id && e.state === 1)?.troops ?? 0; return [of(mine.host), of(theirs.id)]; };
  w.turns(4);
  assert.deepEqual(troops(), [300_000, 300_000], 'allies on one tile: no battle');
  const r = await w.post({ op: 'betray', pact: pact.id });
  assert.ok(r.ok, JSON.stringify(r));
  assert.equal(r.mark, 10);
  assert.equal(BigInt(w.live.province(-2, 2).relations) & (1n << BigInt(2 * 8 + ally)), 0n, 'the bits drop at once');
  w.turns(4);
  const [a, b] = troops();
  assert.ok(a < 300_000 && b < 300_000, `the betrayal's battle: ${a} / ${b}`);
  const hits = w.live.pactHits().filter(x => x.nation === 2);
  assert.ok(hits.length >= 1, 'the betrayer\'s host lost × 1/0.7');
  assert.ok(hits.every(x => x.extra >= Math.floor(x.lost * (10_000 / 7_000 - 1)) - 1), JSON.stringify(hits));
  const g = w.live.goal();
  assert.ok(g.pact.traitor[2] > g.turn, 'the mark is in the record');
  assert.equal(g.pact.defence[2], 7_000);
  assert.equal((await w.post({ op: 'offer', to: ally === 0 ? 1 : 0, kind: 'truce' })).code, 'Traitor');
  w.turns(10);
  assert.equal(w.live.goal().pact.defence[2], 10_000, 'the mark is gone 10 turns later');
  assert.ok(w.live.orders.some(o => o.name === 'Pact:betray' && o.ok), 'the order is in the world\'s orders, as every sample route');
});

test('world: T60 (the last bell) ends every pact; no pact after it', async () => {
  const w = await world({ war: { science: { cost: 100_000 }, economy: { cost: [100_000, 100_000, 100_000] }, exploration: { aiFromBells: 999 }, diplomacy: { firstSession: 999 }, goal: { holdBells: 999 } } });
  await allyOne(w);
  assert.ok(w.live.goal().pact.pacts.length >= 1);
  const T = () => w.live.goal().pact.T;
  while (T() < 61) w.turns(1);
  const g = w.live.goal();
  assert.equal(g.result, null, 'the match is still on');
  assert.equal(g.pact.pacts.length, 0);
  assert.ok(g.pact.lastBellRung - g.posted === 60);
  // (lane 6: the pacts held on turn 59, whose battles are resolved later than the bell: the land keeps their bits until the next turn's step)
  assert.notEqual(BigInt(w.live.province(-2, 2).relations), 0n);
  w.turns(1);
  assert.equal(BigInt(w.live.province(-2, 2).relations), 0n);
  assert.ok(w.live.pactLog().some(x => x.kind === 'last-bell'));
  // (solo-war-p3: the persona AIs may betray before the bell — the bell itself betrays nobody and marks nobody)
  const rung = g.pact.lastBellRung;
  assert.ok(!w.live.pactLog().some(x => x.kind === 'betray' && x.bell >= rung));
  const marked = Object.fromEntries(w.live.pactLog().filter(x => x.kind === 'betray' && x.mark && x.until > g.turn).map(x => [x.a, x.until]));
  assert.deepEqual(g.pact.traitor, marked);
  assert.equal((await w.post({ op: 'offer', to: 0, kind: 'ally', share_pct: 35 })).code, 'LastBell');
});

test('world: a gift moves the goods (food) and is refused again within 5 turns; the AI offers the player a pact from T10', async () => {
  const w = await world();
  const food = () => w.live.summary().me.stores[0];
  const before = food();
  const r = await w.post({ op: 'gift', to: 0, goods: 50 });
  assert.ok(r.ok, JSON.stringify(r));
  assert.ok(food() <= before - 50 + 1, `${before} → ${food()}`);
  assert.equal((await w.post({ op: 'gift', to: 1, goods: 10 })).code, 'GiftWait');
  assert.equal((await w.post({ op: 'gift', to: 1, troops: 50 })).code, 'GiftWait');
  w.turns(5);
  assert.equal((await w.post({ op: 'gift', to: 1, troops: 50 })).code, 'NoTroops', 'no troops at home to give');
  w.turns(40);
  assert.ok(w.live.pactLog().some(x => x.kind === 'offer' && x.b === 2 && x.a !== 2), 'an AI nation offered the player a pact');
});

test('the classic world has no /pact route and no pact record; war-only', async () => {
  const w = await world({ war: false });
  const r = await w.live.relay('POST', '/gw/f/sample/pact', { op: 'offer', to: 0, kind: 'ally', share_pct: 35 });
  assert.notEqual(r?.body?.ok, true);
  assert.equal(w.live.pact, null);
  assert.equal(w.live.pactLog, null);
  assert.equal('pact' in w.live.goal(), false);
  assert.equal(w.live.orders.some(o => String(o.name).startsWith('Pact:')), false);
});

test('replay: the same pact orders at the same clock readings make the same world (no ReplayMismatch)', async () => {
  const mem = () => { const m = new Map(); return { getItem: k => m.get(k) ?? null, setItem: (k, v) => m.set(k, String(v)), removeItem: k => m.delete(k) }; };
  const hand = () => { let t = 0; const c = createClock(() => t); return { c, move: ms => { t += ms; } }; };
  const make = async c => createLive({ viewer: await W.viewer({ keyless: true }), keyless: true, stage: 'none', opening: true, territory: true, nations: true, landUpkeep: true, landClaim: true,
    turn: TURN, delay: 3, landMs: 400, wall: c.wall, goal: true, science: true, economy: true, exploration: true, diplomacy: true, plots: true, smallStart: true, camps: true, travelers: true, war: true, pacts: attachPacts });
  const ls = mem(), A = hand(), one = await make(A.c), rec = createRecorder({ storage: ls, worldId: 'war', clock: A.c });
  A.move(700); rec.seen(one); A.move(4_000);
  // (the join is the test's own instruction, not a POST: both worlds take it at the same clock reading)
  const joinAt = A.c.wall();
  assert.ok(one.testPlay.join(2, null).ok);
  const send = async body => rec.post('POST', '/gw/f/sample/pact', JSON.stringify(body), () => one.relay('POST', '/gw/f/sample/pact', body));
  A.move(10 * TURN * 1000);
  for (const n of [0, 1, 3, 4, 5]) await send({ op: 'offer', to: n, kind: 'ally', share_pct: 35 });
  A.move(3 * TURN * 1000);
  const p = one.goal().pact.pacts[0];
  assert.ok(p);
  await send({ op: 'gift', to: p.a === 2 ? p.b : p.a, goods: 30 });
  A.move(2 * TURN * 1000);
  await send({ op: 'betray', pact: p.id });
  await send({ op: 'say', to: 0, phrase: 5 });
  A.move(6 * TURN * 1000);
  one.summary(); rec.tick(one.turn());
  const want = JSON.stringify({ log: one.pactLog(), pact: one.goal().pact, orders: one.orders });
  const found = readSave(ls, 'war');
  assert.equal(found.status, 'resume');
  const B = hand(), two = await make(B.c);
  // replay the 'seen' first, then the join at its reading, then the rest
  const ev = found.save.events, seen = ev.findIndex(e => e.k === 'seen');
  await replay(two, { ...found.save, events: ev.slice(0, seen + 1), w: joinAt }, B.c);
  assert.ok(two.testPlay.join(2, null).ok);
  await replay(two, { ...found.save, events: ev.slice(seen + 1) }, B.c);
  assert.equal(JSON.stringify({ log: two.pactLog(), pact: two.goal().pact, orders: two.orders }), want);
});

// ------------------------------------------------------------------ the page (demo/src/warpact-hud.mjs, pure parts) and its hooks
test('page: the pact card — five buttons, two clicks; unavailable ones greyed with the reason (EN + JA); offers with Accept / Decline in the strip', async () => {
  const H = await import('../demo/src/warpact-hud.mjs');
  const w = await world();
  const name = n => ['Aster', 'Borealis', 'Cinder', 'Dunmar', 'Ember', 'Fjordal'][n];
  let m = H.pactCardModel(w.live.goal(), 0, { name, l: 'en' });
  // (demo-polish, Q-FLP-1 (a)) the card never stands taller than the screen: it scrolls inside, Close stays in sight; a sideways phone gets a wider one
  const hudSrc = src2('../demo/src/warpact-hud.mjs');
  assert.match(hudSrc, /#war-pact-card\{max-height:calc\(100vh - 98px\);max-height:calc\(100dvh - 98px\);overflow-y:auto;overscroll-behavior:contain;/);
  assert.match(hudSrc, /#war-pact-card header\{position:sticky;top:0;z-index:2;background:#f6efdc;/);
  assert.match(hudSrc, /@media \(max-width:700px\)\{#war-pact-card\{max-height:calc\(100vh - 16px\);max-height:calc\(100dvh - 16px\)\}\}/);
  assert.match(hudSrc, /@media \(max-height:480px\) and \(orientation:landscape\)\{#war-pact-card\{top:auto;bottom:8px;width:520px;max-height:calc\(100vh - 16px\);max-height:calc\(100dvh - 16px\)\}\}/);
  assert.deepEqual(m.buttons.map(b => b.key), ['ally', 'truce', 'joint', 'gift', 'betray']);
  assert.equal(m.buttons[0].ok, false);
  assert.equal(m.buttons[0].why, 'Alliances open at turn 10');
  assert.equal(H.pactCardModel(w.live.goal(), 0, { name, l: 'ja' }).buttons[0].why, '同盟は10ターン目から');
  assert.equal(m.buttons.find(b => b.key === 'gift').ok, true);
  assert.equal(m.buttons.find(b => b.key === 'betray').why, 'You have no pact with them');
  const html = H.pactCardHtml(m, 'en');
  assert.match(html, /data-wp="ally"[^>]*aria-disabled="true"[^>]*title="Alliances open at turn 10"/);
  assert.equal(H.pactCardModel(w.live.goal(), 2, { name }), null, 'not the player\'s own nation');
  const { pact, ally } = await allyOne(w);
  const g = w.live.goal();
  m = H.pactCardModel(g, ally, { name, l: 'en' });
  assert.match(m.status, /^Allied — \d+ turns left · share 35%$/);   // (Pot PR 2: the pact says its share)
  assert.equal(m.buttons.find(b => b.key === 'betray').ok, true);
  assert.equal(m.buttons.find(b => b.key === 'betray').body.pact, pact.id);
  const j = m.buttons.find(b => b.key === 'joint');
  assert.equal(j.ok, true);
  assert.ok(j.body.arrive >= g.turn + 3 && ![2, ally].includes(j.body.castle), JSON.stringify(j.body));
  // r0ze 2026-12-12 22:44 Q-VSW2-1 (a): the page names an arrival 10 turns ahead (an AI ally answers 1–2 turns later and
  // marches 2–7), never past the match's last turn
  assert.equal(H.JOINT_LEAD, 10);
  assert.equal(j.body.arrive, Math.min(g.turn + 10, g.pact.posted + 75 - 1), JSON.stringify(j.body));
  assert.match(j.what, /10/, j.what);
  // the strip's row: five flags, the ally's marked; an AI offer to the player shows Accept / Decline
  const row = H.stripRowHtml(g, { name, l: 'en' });
  assert.equal((row.match(/data-pact-nation="/g) ?? []).length, 5);
  assert.match(row, new RegExp(`data-pact-nation="${ally}" data-wp-pact="ally"`));
  const withOffer = { ...g, pact: { ...g.pact, offers: [{ id: 99, from: 4, to: 2, kind: 'truce', bell: g.turn, expires: g.turn + 3, left: 3 }] } };
  assert.match(H.stripRowHtml(withOffer, { name, l: 'en' }), /Ember offers a truce <button type="button" data-wp="accept" data-wp-offer="99">Accept<\/button> <button type="button" data-wp="decline" data-wp-offer="99">Decline<\/button>/);
  assert.match(H.stripRowHtml(withOffer, { name, l: 'ja' }), /Emberが停戦を申し込んでいます <button[^>]*>受ける<\/button> <button[^>]*>断る<\/button>/);
  // a real press of the card's body commits in one POST (the second click)
  const r = await w.post(m.buttons.find(b => b.key === 'gift').body);
  assert.ok(r.ok, JSON.stringify(r));
  // no crypto words on the surface
  for (const l of ['en', 'ja']) assert.doesNotMatch(JSON.stringify(H.TEXT[l], (k, v) => (typeof v === 'function' ? v.toString() : v)), /wallet|token|crypto|USDC|\bSOL\b|\bgas\b|ウォレット|トークン/i);
});

test('page hooks: the selection sheet offers "Diplomacy" on a rival village only through the war chunk\'s hook; the war strip carries the chunk\'s row', async () => {
  const { inspectActions } = await import('../../permutation-server/web/frontier/hud/inspect.mjs');
  const FS = { mode: 'play', pins: [], holdings: [] };
  const m = { p: 1, q: 1, tile: { idx: 3, site: { state: 'holding', mine: false, faction: 4 } } };
  const before = inspectActions(FS, m).map(a => a.act);
  assert.equal(before.includes('war-pact'), false, 'no hook: as before');
  try {
    globalThis.__wyllsPact = { inspectAction: n => ({ act: 'war-pact', data: { nation: n }, text: 'Diplomacy' }) };
    const acts = inspectActions(FS, m);
    assert.deepEqual(acts.find(a => a.act === 'war-pact'), { act: 'war-pact', data: { nation: 4 }, text: 'Diplomacy' });
    assert.equal(inspectActions(FS, { ...m, tile: { idx: 3, site: { state: 'holding', mine: true, faction: 2, holdingIndex: 0 } } }).some(a => a.act === 'war-pact'), false, 'not on the player\'s own village');
  } finally { delete globalThis.__wyllsPact; }
  const goal = src2('../demo/src/goalhud.mjs');
  assert.match(goal, /\$\{warStripHtml\(m\.war, t, m\.result\)\}\$\{m\.pactRow \?\? ''\}/);
  assert.match(goal, /m\.pactRow = m\.war && !m\.result \? globalThis\.__wyllsPact\?\.stripRow\?\.\(\) : '';/);
  const app = src2('../demo/src/page-app.mjs');
  // (solo-war-p6: "the war" is the world's answer — __wyllsDemo.war: ?war=1 or, since PR 6, the build's default)
  assert.match(app, /if \(globalThis\.document && WAR_PAGE\) import\('\.\/warpact-hud\.mjs'\)/, 'the chunk is fetched only in the war');
  assert.match(app, /const WAR_PAGE = globalThis\.__wyllsDemo\?\.war === true;/);
  assert.match(src2('../demo/src/boot.mjs'), /if \(WAR\) WAR_OPT\.pacts = \(await import\('\.\/demo-pacts\.js'\)\)\.attachPacts;/);
});

test('an ally standing alone on its partner\'s flag castle defends it — the arrival control does not hand it over; a foe or no pact still takes it', async () => {
  const { warRules } = await import('../screens/demowar.mjs');
  const R = await import('../screens/rules.mjs');
  const P = attachPacts({ WAR: warRules(true), R, hostId: () => 0n, GOAL: { posted: 100, castles: [], result: null, player: 2 }, provinces: new Map(), castleTiles: new Map(), pick: () => 0, put: () => 0,
    scriptMarch: () => ({ ok: false }), inTransit: () => false, all: () => [], me: () => null, bellOf: t => t });
  P.state.posted = 100;
  const owners = Array(61).fill(255); owners[5] = 0;
  const on = f => ({ entries: [{ state: 1, tile: 5, faction: f }] });
  assert.deepEqual(P.held(on(2), { owners }, [5], 111), [5], 'no pact: an arrival takes it');
  PA.makePact(P.state, 2, 0, 'ally', 110);
  assert.deepEqual(P.held(on(2), { owners }, [5], 111), [], 'allied: it stays the holder\'s');
  assert.deepEqual(P.held(on(3), { owners }, [5], 111), [5], 'a third nation takes it');
  assert.deepEqual(P.held({ entries: [] }, { owners }, [5], 111), [5]);
  assert.deepEqual(P.held(on(2), { owners }, [5], 130), [5], 'after the pact\'s end, it is taken');
});

// (war-seat-row, owner Q-VPOTS-1 (a), r0ze 2026-12-13 22:56: two rows of masked seats pushed the offers and the exile vote
//  under the war card's edge — the five seats stand on ONE row, the pin chip on the flag's corner, no "Nations" word in sight)
test('war-seat-row: the strip\'s five seats are one 5-column row named for a screen reader; the pin sits on the flag\'s corner; rate over matches under the flag', async () => {
  const { stripRowHtml } = await import('../demo/src/warpact-hud.mjs');
  const w = await world();
  w.turns(14);
  const g = w.live.goal();
  for (const [l, word] of [['en', 'Nations'], ['ja', '国']]) {
    const html = stripRowHtml(g, { name: n => `N${n}`, l });
    const row = html.match(/<div class="wp-row"[^>]*>/)[0];
    assert.equal(row, `<div class="wp-row" data-wp-row="1" role="group" aria-label="${word}">`, 'the row: a named group');
    assert.ok(!/class="wp-k"/.test(html), 'no label in sight');
    const kids = html.slice(html.indexOf(row) + row.length, html.indexOf('</div>')).match(/<span class="wp-seat">/g) ?? [];
    assert.equal(kids.length, 5, 'five seats');
    // each seat: the flag (a button that opens the pact card, labelled with the nation and its record), then the mini card
    for (const s of html.split('<span class="wp-seat">').slice(1)) {
      assert.match(s, /^(?:<span class="wp-fw">)?<button type="button" class="wp-flag" data-pact-nation="\d"[^>]* aria-label="[^"]+"/);
      assert.match(s, /<\/button>(?:<span class="wp-bubble"[\s\S]*?<\/span><\/span>)?<small class="wm-mini" data-wm-seat="\d"[^>]*>(?:<b>\d+%<\/b>)?<span>[^<]+<\/span><\/small><\/span>/, 'rate over matches, under the flag');
    }
  }
  const hud = src2('../demo/src/warpact-hud.mjs'), mask = src2('../demo/src/warmask.mjs'), res = src2('../demo/src/warresult-hud.mjs');
  assert.ok(hud.includes('#demo-goal .wp-row{display:grid;grid-template-columns:repeat(5,minmax(0,1fr));'), 'five equal columns: the seats never wrap');
  assert.ok(!/#demo-goal \.wp-row\{[^}]*flex-wrap/.test(hud));
  assert.ok(mask.includes('#demo-goal .wp-seat{display:flex;flex-direction:column;align-items:flex-start;min-width:0}'));
  assert.ok(res.includes('#demo-goal .wp-row .gp-pair{position:relative;display:inline-flex}'));
  assert.match(res, /#demo-goal \.wp-row \.gp-pin\{position:absolute;z-index:1;left:\d+px;top:-\d+px;margin:0;min-width:24px;/, 'the pin: on the flag\'s upper right corner, still 24 x 22 px at least');
  // the pin's wrap keeps the flag and its pin one box (warresult-hud.mjs wrapStrip)
  assert.ok(res.includes('`<span class="gp-pair">${b}${chip(Number(n), \'strip\')}</span>`'));
});
