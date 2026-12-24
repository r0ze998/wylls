// fix-loop38: the walletless demo's goal card and chronicle (loop-play38's non-design nits).
//   loop-play38 nit-1  in the confirm window the pill went "Held long 2/3" → "Castles 3/3 ✓ Confirming…" → "Held long 3/3":
//                      the old "Castles k/" wording #365 replaced everywhere else.
//   loop-play38 nit-2  "Next AI attack wave in 1 turns", "in 0 turns (about 2308 troops a host)": no singular, no "this
//                      turn", no thousands separator ("wins in 1 turns" in the rival line and the warning too).
//   loop-play38 nit-4  the chronicle had no flag-castle events: after a defeat it could not show how the castles went.
// Keyless: pure functions of the goal record (demogoal.mjs progressOf) and the chronicle's rows; nothing is signed.
import { test, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as G from '../screens/demogoal.mjs';
import { setLang } from '../../permutation-server/web/lang.mjs';
import { cardModel, castleEvents, TEXT } from '../demo/src/goalhud.mjs';
import { chronicleRows } from '../../permutation-server/web/frontier/screens/chronicle.mjs';

afterEach(() => setLang('ja'));
const CIV_NAMES_JA = { Fjordal: 'フィヨルダル', Ember: 'エンバー' };
const src = f => readFileSync(new URL(f, import.meta.url), 'utf8');
const SEASON = /season|シーズン/i;

function record({ castles, turn = 100, posted = 40, player = 0, result = null }) {
  const cs = castles.map((c, i) => ({ nation: c.nation ?? i, p: i, q: 1, tile: 7, holder: c.holder, since: c.since ?? 95 }));
  const rules = G.DEMO_GOAL;
  const progress = G.progressOf({ castles: cs.map(c => ({ ...c, holder: c.holder ?? 255 })), bell: turn, postedBell: posted, rules });
  return { v: 1, kind: 'demo-goal', rules: { ...rules }, need: 3, turn, turnSecs: 12, posted, player, castles: cs, progress, nextWave: turn + 4, waveTroops: 200, late: false, leader: (player + 2) % 6, result };
}
const castles = (h = {}, since = {}) => [0, 1, 2, 3, 4, 5].map(n => ({ nation: n, holder: h[n] === undefined ? n : h[n], since: since[n] ?? 0 }));

test('nit-1: the confirm window\'s pill keeps the "Held long" / 守り切った wording (EN + JA)', () => {
  // g1 t157: Aster (0) holds 3 rival castles, all held long, the world has not judged yet
  const g = record({ player: 0, turn: 157, castles: castles({ 1: 0, 2: 0, 3: 0 }, { 1: 80, 2: 100, 3: 130 }) });
  const m = cardModel(g);
  assert.equal(m.confirming, true);
  assert.equal(TEXT.en.pillConfirming(m.need), 'Held long 3/3 ✓ Confirming…');
  assert.equal(TEXT.ja.pillConfirming(m.need), '守り切った 3/3 ✓ 確認中…');
  for (const l of ['en', 'ja']) {
    assert.ok(TEXT[l].pillConfirming(3).startsWith(TEXT[l].pill(3, 3)), `${l}: the pill before/after the window is its prefix`);
    assert.doesNotMatch(TEXT[l].pillConfirming(3), /^Castles|^城 /);
  }
  // (fix-rwp, owner Q-RWP-4 (a): with the turns until the result when the record says them — m.confirmIn)
  assert.match(src('../demo/src/goalhud.mjs'), /esc\(m\.confirming \? t\.pillConfirming\(m\.need, m\.confirmIn\) : t\.pill\(m\.capturedLong, m\.need\)\)/);
});

test('nit-2: one turn is "1 turn", a wave due now is "this turn", troops have the thousands separator (EN + JA)', () => {
  setLang('en');
  assert.equal(TEXT.en.wave(1, 248), 'Next rival attack wave in 1 turn (about 248 troops a host)');
  assert.equal(TEXT.en.wave(0, 2308), 'Next rival attack wave this turn (about 2,308 troops a host)');
  assert.equal(TEXT.en.wave(5, 927), 'Next rival attack wave in 5 turns (about 927 troops a host)');
  assert.equal(TEXT.en.rival('Borealis', 3, 3, 1), 'Rival Borealis: 3/3 — wins in 1 turn if nothing changes');
  assert.equal(TEXT.en.rival('Borealis', 3, 3, 18), 'Rival Borealis: 3/3 — wins in 18 turns if nothing changes');
  assert.equal(TEXT.en.rival('Borealis', 2, 3, null), 'Rival Borealis: 2/3');
  assert.match(TEXT.en.warnFull('Cinder', 3, 1), /wins in 1 turn unless/);
  assert.match(TEXT.en.warnFull('Cinder', 3, 18), /wins in 18 turns unless/);
  setLang('ja');
  assert.equal(TEXT.ja.wave(0, 2308), 'ほかの国の次の攻撃の波：このターン（1軍勢 約2,308兵）');
  assert.equal(TEXT.ja.wave(4, 2308), 'ほかの国の次の攻撃の波まで 4 ターン（1軍勢 約2,308兵）');
  for (const l of ['en', 'ja']) assert.doesNotMatch(TEXT[l].wave(0, 1) + TEXT[l].wave(1, 1) + TEXT[l].rival('X', 3, 3, 1), SEASON);
});

test('nit-4: every flag castle that changes hands is a chronicle line, in its turn, in the page language; a record seen twice adds none', () => {
  // g2 shape: Fjordal (5) plays; Fjordal took Ember's castle (4) at 71; Borealis (1) took it at 118; Ember took it back at 150
  const a = record({ player: 5, turn: 70, castles: castles() });
  const b = record({ player: 5, turn: 73, castles: castles({ 4: 5 }, { 4: 71 }) });
  const c = record({ player: 5, turn: 121, castles: castles({ 4: 1 }, { 4: 118 }) });
  const d = record({ player: 5, turn: 152, castles: castles({ 4: 4 }, { 4: 150 }) });
  assert.deepEqual(castleEvents(a, a), [], 'nothing changed');
  const e1 = castleEvents(a, b), e2 = castleEvents(b, c), e3 = castleEvents(c, d);
  assert.deepEqual([...e1, ...e2, ...e3].map(e => [e.nation, e.holder, e.from, e.bell, e.mine]), [[4, 5, 4, 71, true], [4, 1, 5, 118, true], [4, 4, 1, 150, false]]);
  assert.deepEqual(castleEvents(b, b), [], 'the same record again');
  assert.equal(e1[0].words.en, "Fjordal took Ember's castle");
  assert.equal(e1[0].words.ja, `${CIV_NAMES_JA.Fjordal}が${CIV_NAMES_JA.Ember}の城を奪った`);
  assert.equal(e3[0].words.en, "Ember took back Ember's castle");
  assert.equal(e3[0].words.ja, `${CIV_NAMES_JA.Ember}が${CIV_NAMES_JA.Ember}の城を取り返した`);
  // a reload (no earlier record): the castles held now by another nation, from their holder's since
  const seed = castleEvents(null, c);
  assert.deepEqual(seed.map(e => [e.nation, e.holder, e.bell]), [[4, 1, 118]]);
  // the chronicle sets them among the records by turn, newest first, marked as the player's nation's when it took or lost one
  const recs = [{ seq: 1, record: { name: 'CLASH', p: 0, q: 1, bell: 70, engagements: 1 } }, { seq: 2, record: { name: 'CLASH', p: 4, q: 1, bell: 119, engagements: 1 } }];
  const FS = { demoCastles: [...e1, ...e2, ...e3] };
  setLang('en');
  const rows = chronicleRows(recs, () => false, 60, FS, [], null);
  assert.deepEqual(rows.map(r => [r.bell, r.keep ?? null, r.mine]), [[150, 'castle', false], [119, null, false], [118, 'castle', true], [71, 'castle', true], [70, null, false]]);
  assert.equal(rows[3].text, "Fjordal took Ember's castle");
  assert.deepEqual(rows[3].at, { p: 4, q: 1, tile: 7 }, '㉔-4: a castle line goes to the castle itself');
  setLang('ja');
  assert.equal(chronicleRows(recs, () => false, 60, FS, [], null)[3].text, e1[0].words.ja);
  // no demo castles (every other page): the rows are what they were
  assert.deepEqual(chronicleRows(recs, () => false, 60, {}, [], null).map(r => r.bell), [119, 70]);
  // the page keeps them in FS.demoCastles from its poll, reset for a new world
  const hud = src('../demo/src/goalhud.mjs');
  assert.match(hud, /castleEvents\(prevRec, g\)/);
  assert.match(hud, /FS\.demoCastles = \[\]/);
  for (const e of [...e1, ...e2, ...e3]) assert.doesNotMatch(e.words.en + e.words.ja, SEASON);
});
