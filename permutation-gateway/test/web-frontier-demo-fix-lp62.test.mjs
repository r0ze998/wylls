// fix-lp62 (owner r0ze Q-LP62-1 (b), 2026-12-05 18:08, inbox 2026-12-05-1808-r0ze-v508-lp62.md; evidence
// reports/loop-play62.md s3): the council race line said "You: council 0/2, 3 votes (3 needed), next council turn 123
// (this turn)" and the council of that turn counted "you 1 vote (−2 against by Cinder) → nobody chosen" — twice. The line
// now adds the castle rival's counter-votes when its favour pays for them, as the world would spend them now:
//   EN "3 votes (3 needed; Cinder can vote 2 against)" / JA 「票 3（3票で選ばれる・シンダーが反対票を2つ入れられます）」.
// Where the number comes from (no guess): liveworld.mjs diploCounter — the very function diploSpend spends at the council
// (the castle leader's threat; its favour pays min(maxSpend, favour / favourPerVote), demodiplo.mjs session's check) —
// put in the card's record as `diplomacy.counter`. Nothing of the rule changes (seeded results identical to main).
//   L1  the line without a counter: unchanged words (EN, JA)
//   L2  the line with an affordable counter: the clause (EN, JA), on the player's own half and a rival's
//   L3  pathsOf: the clause only for the nation the rival counters, never after the result, never the rival itself
//   G1  a seeded Aster council game (loop-play62 s3's plan): at every look the line's clause = the record's counter; at a
//       council where Cinder counter-voted the player, the look of that turn ("this turn") named exactly those votes
//   G2  the record's counter IS what the council spends: every council's leader spend = the counter read on its turn
import { test, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { setLang } from '../../permutation-server/web/lang.mjs';
import * as H from '../demo/src/goalhud.mjs';
import { game } from '../demo/goal-playtest.mjs';

afterEach(() => setLang('en'));

const words = (against, t = H.TEXT.en) => t.race.diplomacy(0, 2, 3, 3, 123, 123, true, against);

test('L1 the council words without a counter-vote are as before (EN, JA)', () => {
  assert.equal(words(null), 'council 0/2, 3 votes (3 needed), next council turn 123 (this turn)');
  assert.equal(words(null, H.TEXT.ja), '世界会議 0/2・票 3（3票で選ばれる）・次の会議 ターン 123（このターン）');
  assert.equal(H.TEXT.en.race.diplomacy(1, 2, 1, 3, 153, 140, false), 'council 1/2, 1 vote (3 needed), next council turn 153');
});

test('L2 the council words with an affordable counter-vote (owner Q-LP62-1 (b) wording)', () => {
  assert.equal(words(['Cinder', 2]), 'council 0/2, 3 votes (3 needed; Cinder can vote 2 against), next council turn 123 (this turn)');
  assert.equal(words(['シンダー', 2], H.TEXT.ja), '世界会議 0/2・票 3（3票で選ばれる・シンダーが反対票を2つ入れられます）・次の会議 ターン 123（このターン）');
  assert.equal(words(['Cinder', 1]), 'council 0/2, 3 votes (3 needed; Cinder can vote 1 against), next council turn 123 (this turn)');
});

/** A card record of a world with only the council, `counter` as the world puts it. */
const rec = ({ counter = null, leaning = { 1: 0, 3: 0, 4: 0, 5: 1, 2: 1 }, result = null, turn = 123 } = {}) => ({
  turn, posted: 43, player: 0, leader: 2, need: 0, castles: [], progress: [], paths: ['diplomacy'], result,
  diplomacy: { rules: { needStreak: 2, needVotes: 3, sessionEvery: 30, firstSession: 50, maxSpend: 2, favourPerVote: 20 }, start: 43, nextSession: 123, streak: null, leaning, sessions: [{ bell: 93 }], favour: [0, 0, 40, 0, 0, 0], counter },
});

test('L3 pathsOf / raceLine: the clause for the countered nation only, not after the result, never on the rival itself', () => {
  const none = H.raceLine(H.raceModel(rec()), H.TEXT.en);
  assert.match(none, /You: council 0\/2, 3 votes \(3 needed\), next council turn 123 \(this turn\)/);
  const g = rec({ counter: { by: 2, against: 0, k: 2 } });
  assert.match(H.raceLine(H.raceModel(g), H.TEXT.en), /You: council 0\/2, 3 votes \(3 needed; Cinder can vote 2 against\), next council turn 123 \(this turn\)/);
  setLang('ja');
  assert.match(H.raceLine(H.raceModel(g), H.TEXT.ja), /世界会議 0\/2・票 3（3票で選ばれる・シンダーが反対票を2つ入れられます）/);
  setLang('en');
  assert.equal(H.pathsOf(g, 0).find(p => p.path === 'diplomacy').against.k, 2);
  // another nation countered: not on the player's half; the countered rival's half carries it
  const g1 = rec({ counter: { by: 2, against: 1, k: 1 }, leaning: { 0: 1, 3: 1, 4: 1, 5: 0, 2: 0 } });
  assert.equal(H.pathsOf(g1, 0).find(p => p.path === 'diplomacy').against, undefined);
  assert.deepEqual(H.pathsOf(g1, 1).find(p => p.path === 'diplomacy').against, { by: 2, k: 1 });
  assert.match(H.raceLine(H.raceModel(g1), H.TEXT.en), /Borealis \(council 0\/2, 3 votes \(3 needed; Cinder can vote 1 against\)/);
  // the rival never "votes against" itself; nothing after the result; k 0 is no clause
  assert.equal(H.pathsOf(rec({ counter: { by: 2, against: 2, k: 2 } }), 2).find(p => p.path === 'diplomacy')?.against, undefined);
  assert.equal(H.pathsOf(rec({ counter: { by: 2, against: 0, k: 0 } }), 0).find(p => p.path === 'diplomacy').against, undefined);
  assert.equal(H.pathsOf(rec({ counter: { by: 2, against: 0, k: 2 }, result: { bell: 120, state: 'lost', nations: [4], paths: [] } }), 0).find(p => p.path === 'diplomacy'), undefined);
});

test('G1 + G2 a seeded Aster council game (loop-play62 s3 plan): the line names Cinder\'s counter-votes exactly as the council then spends them', async () => {
  const looks = [];
  const r = await game({ nation: 0, strategy: 'diplomacy', science: true, economy: true, exploration: true, diplomacy: true, turns: 400, onLook: live => {
    const g = live.goal();
    if (!g.diplomacy || g.diplomacy.start === null) return;
    const line = H.raceLine(H.raceModel(g), H.TEXT.en);
    setLang('ja'); const ja = H.raceLine(H.raceModel(g), H.TEXT.ja); setLang('en');
    looks.push({ turn: g.turn, line, ja, counter: g.diplomacy.counter, next: g.diplomacy.nextSession, leader: g.leader });
  } });
  assert.ok(looks.length > 50, `${looks.length} looks`);
  // G1 at every look the player's half carries the clause iff the record's counter names the player
  for (const l of looks) {
    const you = l.line.split(' · ').at(-1), youJa = l.ja.split(' · ').at(-1);
    if (!/^You: council/.test(you)) continue;
    const c = l.counter && l.counter.against === 0 && l.counter.by !== 0 && l.counter.k > 0 ? l.counter : null;
    if (c) {
      assert.match(you, new RegExp(`needed; Cinder can vote ${c.k} against\\)`), `t${l.turn}: ${you}`);
      assert.match(youJa, new RegExp(`シンダーが反対票を${c.k}つ入れられます）`), `t${l.turn}: ${youJa}`);
    } else assert.doesNotMatch(you, /can vote/, `t${l.turn}: ${you}`);
  }
  // G2 every council: the leader's spend against a nation = the counter read on that council's turn (the look is mid-turn,
  //  the council is counted in the turn's npc step: the look whose next council is that turn)
  const sessions = r.dip.sessions;
  assert.ok(sessions.length >= 2, `${sessions.length} councils`);
  let countered = 0;
  for (const s of sessions) {
    const l = looks.find(x => x.turn === s.bell);
    if (!l) continue;
    const sp = Object.entries(s.spend ?? {}).find(([n]) => Number(n) === 2)?.[1];
    const want = sp && Object.keys(sp.counter ?? {}).length ? { by: 2, against: Number(Object.keys(sp.counter)[0]), k: Object.values(sp.counter)[0] } : null;
    assert.deepEqual(l.counter ?? null, want, `council t${s.bell}: record ${JSON.stringify(l.counter)} vs spent ${JSON.stringify(sp)}`);
    if (want && want.against === 0) {
      countered++;
      assert.match(l.line, new RegExp(`You: council \\d/2, \\d votes? \\(3 needed; Cinder can vote ${want.k} against\\), next council turn ${s.bell} \\(this turn\\)`), l.line);
    }
  }
  assert.ok(countered >= 1, 'Cinder counter-voted the player at a council, as in loop-play62 s3');
});
