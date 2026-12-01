// fix-loop37: the walletless demo's goal card and warnings.
//   loop-play37 nit-1  a castle loss was told with the turn the page looked ("turn 96"), not the turn the castle changed
//                      hands (94, the new holder's `since`) — captures already used `since`.
//   loop-play37 nit-2  the pill / card line "Castles 4/3" counted castles captured, while the win rule counts castles
//                      HELD LONG (each for holdBells turns): g5 read 4/3 for ~20 turns with 1 held long and lost.
// Keyless: pure functions of the goal record (demogoal.mjs progressOf), nothing is signed.
import { test, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as G from '../screens/demogoal.mjs';
import { setLang } from '../../permutation-server/web/lang.mjs';
import { cardModel, goalAlerts, alertNotice, alertsNotice, TEXT } from '../demo/src/goalhud.mjs';

afterEach(() => setLang('ja'));
const src = f => readFileSync(new URL(f, import.meta.url), 'utf8');
const SEASON = /season|シーズン/i;

// a goal record as liveworld.mjs goalRecord makes it, from castles `[{nation, holder, since}]` (one per nation)
function record({ castles, turn = 100, posted = 40, player = 0, result = null }) {
  const cs = castles.map((c, i) => ({ nation: c.nation ?? i, p: i, q: 1, tile: 7, holder: c.holder, since: c.since ?? 95 }));
  const rules = G.DEMO_GOAL;
  const progress = G.progressOf({ castles: cs.map(c => ({ ...c, holder: c.holder ?? 255 })), bell: turn, postedBell: posted, rules });
  return { v: 1, kind: 'demo-goal', rules: { ...rules }, need: 3, turn, turnSecs: 12, posted, player, castles: cs, progress, nextWave: turn + 4, waveTroops: 200, late: false, leader: (player + 2) % 6, result };
}
const castles = (h = {}, since = {}) => [0, 1, 2, 3, 4, 5].map(n => ({ nation: n, holder: h[n] === undefined ? n : h[n], since: since[n] ?? 60 }));

test('nit-1: a castle lost is told with the turn it changed hands (the new holder\'s since), like a capture; the look turn only when since is unknown', () => {
  // g2: Aster (0) held Borealis's castle (1); Cinder (2) took it at turn 94; the page saw it at turn 96
  const a = record({ castles: castles({ 1: 0 }, { 1: 70 }), turn: 95 });
  const b = record({ castles: castles({ 1: 2 }, { 1: 94 }), turn: 96 });
  const [lost] = goalAlerts(a, b);
  assert.deepEqual([lost.kind, lost.bell, lost.key], ['lost', 94, 'lost:1:94']);
  setLang('en');
  assert.match(alertNotice(lost).words.en, /^You lost Borealis's castle to Cinder \(turn 94\)\./);
  assert.match(alertNotice(lost).words.ja, /（ターン 94）/);
  assert.doesNotMatch(alertNotice(lost).words.en + alertNotice(lost).words.ja, /turn 96|ターン 96/);
  // the player's own nation's castle (lostOwn): the same turn
  const c = record({ castles: castles({}, { 0: 30 }), turn: 177 });
  const d = record({ castles: castles({ 0: 4 }, { 0: 178 }), turn: 180 });
  const [own] = goalAlerts(c, d);
  assert.deepEqual([own.kind, own.bell, own.key], ['lostOwn', 178, 'lost:0:178']);
  assert.match(alertNotice(own).words.en, /your nation's castle \(turn 178\)/);
  // a capture and a loss of one look both say their own since
  const e = record({ castles: castles({ 1: 0, 3: 0 }, { 1: 70, 3: 70 }), turn: 189 });
  const f = record({ castles: castles({ 1: 0, 3: 4, 4: 0 }, { 1: 70, 3: 188, 4: 190 }), turn: 191 });
  assert.deepEqual(goalAlerts(e, f).map(x => [x.kind, x.bell]).sort(), [['captured', 190], ['lost', 188]]);
  // one notice of several warnings: the loss keeps its turn
  assert.match(alertsNotice(goalAlerts(e, f).filter(x => x.kind === 'lost')).words.en, /\(turn 188\)/);
  // a record without a since (older shape): the look turn, as before
  const g = record({ castles: castles({ 1: 2 }), turn: 96 });
  g.castles[1].since = undefined;
  assert.equal(goalAlerts(a, g)[0].bell, 96);
  for (const x of [lost, own]) assert.doesNotMatch(alertNotice(x).words.en + alertNotice(x).words.ja, SEASON);
});

test('nit-2: the pill and the card line count what the win rule counts — castles held long — with the captured count after it (EN + JA)', () => {
  // g5: Fjordal (5) holds 4 captured castles at turn 173, only one of them held long (20 turns)
  const g = record({ player: 5, turn: 173, posted: 40, castles: castles({ 0: 5, 2: 5, 3: 5, 4: 5 }, { 0: 140, 2: 160, 3: 165, 4: 170 }) });
  const m = cardModel(g);
  assert.deepEqual([m.captured, m.capturedLong, m.need], [4, 1, 3], 'the record: 4 captured, 1 held long');
  assert.equal(TEXT.en.pill(m.capturedLong, m.need), 'Held long 1/3');
  assert.equal(TEXT.ja.pill(m.capturedLong, m.need), '守り切った 1/3');
  assert.equal(TEXT.en.yours(m.capturedLong, m.need, m.captured), 'Castles held long: 1 / 3 (captured now: 4)');
  assert.equal(TEXT.ja.yours(m.capturedLong, m.need, m.captured), '守り切った城：1 / 3（いま取っている城：4）');
  // the card's "held long ✓" row word and the pill's word are the same (EN "held long", JA 守り切った)
  assert.match(TEXT.en.done, /held long/); assert.match(TEXT.ja.done, /守り切った/);
  // the page draws the pill and the line from capturedLong (the pill showed m.captured: "Castles 4/3")
  const hud = src('../demo/src/goalhud.mjs');
  assert.match(hud, /t\.pill\(m\.capturedLong, m\.need\)/);
  assert.doesNotMatch(hud, /t\.pill\(m\.captured, /);
  assert.match(hud, /t\.yours\(m\.capturedLong, m\.need, m\.captured\)/);
  for (const l of ['en', 'ja']) assert.doesNotMatch(TEXT[l].pill(1, 3) + TEXT[l].yours(1, 3, 4), SEASON);
});
