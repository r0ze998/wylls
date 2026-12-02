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
  assert.equal(line(g, 'en'), 'Closest rival: Cinder (flag castles 1/3 held long) · You: flag castles 0/3 held long');
  assert.equal(line(g, 'ja'), 'いちばん近いライバル：シンダー（守り切った旗の城 1/3） · あなた：守り切った旗の城 0/3');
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
