// recs-lp48 (inbox 2026-12-02-2119-loop-play48-questions.md; owner r0ze 2026-12-02 12:04 omakase → the recommended options):
//   Q-LP48-1 (a)  the race line's castle count: while a countdown is shown it counts the castles HELD — "Race: Cinder (holds
//                 3/3 flag castles) — about 17 turns to win", the warning's own words; otherwise the castles held long, with
//                 that label — "flag castles 1/3 held long" ("1/3 … 17 turns to win" read as a contradiction, 171 turns).
//   Q-LP48-2 (a)  a rival with no turns is the "Closest rival: Fjordal (great work 47%)" — #427's own fallback wording; it
//                 claims no order between the rival and the player ("Fjordal leads" read as "ahead of you", 435 turns).
// Display only. Keyless: pure functions over hand-made goal records.
import { test, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { setLang } from '../../permutation-server/web/lang.mjs';
import * as H from '../demo/src/goalhud.mjs';

const { TEXT } = H, raceModel = (...a) => H.raceModel(...a), raceLine = (...a) => H.raceLine(...a);
afterEach(() => setLang('ja'));

const site = (nation, share) => ({ nation, p: nation, q: 2, tile: 9, share, done: null });
const ECONOMY = { rules: { cost: [3500, 2625, 875], maxOnRoad: 2 }, start: 40, sites: [site(0, 0), site(5, 0.47)], village: [100, 50, 20], lack: [3500, 2625, 875], onRoad: 0, roads: [], caravans: [], recent: [] };
const castle = (p, from, longAt) => ({ p, q: 0, tile: 30, since: from, from, longAt });
// Cinder (2) holds 3 castles, 1 held long, wins at 137; Aster (0) is the player
const CINDER = { nation: 2, captured: 3, capturedLong: 1, reachAt: 137, castles: [castle(1, 80, 100), castle(3, 110, 130), castle(4, 117, 137)] };
const rec = ({ turn = 120, progress = [CINDER], economy = ECONOMY } = {}) => ({
  v: 1, kind: 'demo-goal', rules: { holdBells: 20, perNation: 1, lateEvery: 5 }, need: 3, turn, turnSecs: 12, posted: 40, player: 0,
  castles: [], progress, leader: null, nextWave: 125, waveTroops: 400, late: false, result: null, economy,
  paths: ['territory', 'economy'], favours: ['territory', 'territory', 'territory', 'territory', 'territory', 'economy'],
});
const line = (g, l) => { setLang(l); return raceLine(raceModel(g), TEXT[l]); };

test('Q-LP48-1 (a): a rival in its countdown is counted by the castles it holds — the warning\'s words (EN + JA)', () => {
  const g = rec();
  assert.equal(raceModel(g).rival.left, 17);
  assert.equal(line(g, 'en'), 'Race: Cinder (holds 3/3 flag castles) — about 17 turns to win · You: nothing started yet');
  assert.equal(line(g, 'ja'), '競争：シンダー（旗の城 3/3 を保持）勝利まで約17ターン · あなた：まだどの道も始めていません');
  // the warning on the same screen says the same count
  assert.match(TEXT.en.warnFull('Cinder', 3, 17), /holds 3 of 3 flag castles/);
});

test('Q-LP48-1 (a): without a countdown the count is the castles held long, labelled so — the rival and the player (EN + JA)', () => {
  // Cinder 2 captured, 1 held long, no countdown; the player took its first castle (0 held long) — no rival is timed, so
  // the castles rival is the closest by how far along it is
  const g = rec({ economy: null, progress: [{ nation: 2, captured: 2, capturedLong: 1, reachAt: null, castles: [castle(1, 80, 100), castle(3, 110, 130)] }, { nation: 0, captured: 1, capturedLong: 0, reachAt: null, castles: [castle(2, 115, 135)] }] });
  // (recs-race, owner Q-LP51-1 (a)) Cinder has captured 2 of 3 and no rival is timed within 20 turns: named with the
  //  hold rule's floor, no guessed turn
  assert.equal(line(g, 'en'), 'Race: Cinder (captured 2/3 flag castles) — one more, then 20 turns · You: flag castles 0/3 held long');
  assert.equal(line(g, 'ja'), '競争：シンダー（旗の城 2/3 を取った）あと1つで、そこから20ターン · あなた：守り切った旗の城 0/3');
  // one castle captured (held long): still the castles held long, labelled so
  const one = rec({ economy: null, progress: [{ nation: 2, captured: 1, capturedLong: 1, reachAt: null, castles: [castle(1, 80, 100)] }, g.progress[1]] });
  assert.equal(line(one, 'en'), 'Closest rival: Cinder (flag castles 1/3 held long) · You: flag castles 0/3 held long');
  assert.equal(line(one, 'ja'), 'いちばん近いライバル：シンダー（守り切った旗の城 1/3） · あなた：守り切った旗の城 0/3');
});

test('recs-race Q-LP51-1 (a): a 2/3-castles rival is named only while no rival is timed within the hold (20 turns)', () => {
  const two = { nation: 2, captured: 2, capturedLong: 1, reachAt: null, castles: [castle(1, 80, 100), castle(3, 110, 130)] };
  // a castle countdown is never beyond the hold (its reach is the last capture + 20), so the timed rival here is Ember on
  //  the marker (hold 65): 21 turns left → Cinder 2/3 is named; 20 left → Ember stays named
  const timed = left => ({ ...rec({ economy: null, progress: [two] }), paths: ['territory', 'exploration'],
    exploration: { rules: { holdBells: 65, minTroops: 300 }, start: 40, marker: { p: 9, q: 2, tile: 11 }, holder: 4, since: 120 - (65 - left), held: 65 - left, recent: [] } });
  assert.equal(raceModel(timed(21)).rival.nation, 2);
  assert.equal(raceModel(timed(21)).rival.oneMore, 20);
  assert.equal(raceModel(timed(20)).rival.nation, 4);
  assert.equal(raceModel(timed(20)).rival.oneMore, undefined);
});

test('Q-LP48-1 (a): the player in its own countdown is counted by the castles held too (EN + JA)', () => {
  const g = rec({ economy: null, progress: [{ nation: 0, captured: 3, capturedLong: 2, reachAt: 131, castles: [castle(2, 90, 110), castle(3, 100, 120), castle(4, 111, 131)] }] });
  assert.equal(line(g, 'en'), 'You: hold 3/3 flag castles, about 11 turns');
  assert.equal(line(g, 'ja'), 'あなた：旗の城 3/3 を保持（約11ターン）');
});

test('Q-LP48-2 (a): a rival with no turns is the "closest rival", not one that "leads" (EN + JA)', () => {
  const g = rec({ progress: [] });
  assert.equal(raceModel(g).rival.left, null);
  assert.equal(line(g, 'en'), 'Closest rival: Fjordal (great work 47%) · You: nothing started yet');
  assert.equal(line(g, 'ja'), 'いちばん近いライバル：フィヨルダル（大建造物 47%） · あなた：まだどの道も始めていません');
  for (const l of ['en', 'ja']) assert.doesNotMatch(line(g, l), /leads|先頭/);
});

test('recs-race Q-LP54-2 (b): after losing the marker "You:" says so until another path starts, and the start row stays hidden (loop-play54 j)', () => {
  // the player (Aster, 0) held the marker 64/65; Dunmar (3) took it at t120
  const X = (recent, holder = 3, since = 120) => ({ rules: { holdBells: 65, minTroops: 300 }, start: 40, marker: { p: 9, q: 2, tile: 11 }, holder, since, held: 122 - since, recent });
  const lostAt120 = [{ bell: 55, kind: 'planted', nation: 0 }, { bell: 120, kind: 'lost', nation: 0, by: 3, held: 64 }, { bell: 120, kind: 'planted', nation: 3 }];
  const g = { ...rec({ turn: 122, progress: [], economy: null }), paths: ['territory', 'exploration'], exploration: X(lostAt120) };
  assert.equal(line(g, 'en'), 'Race: Dunmar (marker 2/65) — about 63 turns to win · You: marker lost at turn 120 (held 64/65)');
  assert.equal(line(g, 'ja'), '競争：ダンマール（未踏の印 2/65）勝利まで約63ターン · あなた：ターン 120 に未踏の印を失いました（64/65 まで守りました）');
  const m = H.cardModel(g);
  assert.equal(H.bestStartRow(m, TEXT.en), '', 'no "best path at the start" once a path was started');
  // a fresh player who never held it: unchanged
  const fresh = { ...g, exploration: X([{ bell: 120, kind: 'planted', nation: 3 }]) };
  assert.match(line(fresh, 'en'), / · You: nothing started yet$/);
  // planted again by the player: back on the path
  const again = { ...g, exploration: X([...lostAt120, { bell: 121, kind: 'lost', nation: 3, by: 0, held: 1 }, { bell: 121, kind: 'planted', nation: 0 }], 0, 121) };
  assert.equal(line(again, "en"), "You: marker 1/65, about 64 turns");
  // another path begun (a castle captured) takes over
  const castled = { ...g, progress: [{ nation: 0, captured: 1, capturedLong: 0, reachAt: null, castles: [castle(2, 121, 141)] }] };
  assert.match(line(castled, 'en'), / · You: flag castles 0\/3 held long$/);
  // a council streak the player had and lost
  const dip = { rules: { needStreak: 2, needVotes: 3, sessionEvery: 30, firstSession: 50 }, start: 40, streak: null, leaning: {}, nextSession: 150, sessions: [{ bell: 90, chosen: 0, streak: 1 }, { bell: 120, chosen: null, streak: 0 }] };
  const council = { ...rec({ turn: 122, progress: [], economy: null }), paths: ['territory', 'diplomacy'], diplomacy: dip };
  assert.equal(line(council, 'en'), 'You: council streak lost (chosen 1/2)');
  assert.equal(line(council, 'ja'), 'あなた：世界会議の連続が途切れました（1/2 まで選ばれました）');
});
