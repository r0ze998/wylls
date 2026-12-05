// fix-sci-pace (reports/fix-sci-estimate.md item 1 ②, verify-pr444.md §3): the second cause of the race line's late rival
// science count. Research starts the moment the player's village is placed (liveworld.mjs PlaceHome → scienceStart), but
// an AI nation pledges only in a turn's npc step (NPC_AT = 150 s into the 600 s turn; STEPS → scienceStep), and its
// village's science grows at a steady 10 an hour (tier-1 town 7 + one Library 3; cost 60 → 36 turns a tech). A start
// placed after its turn's npc step makes the first tech take 37 turns (then 36): game d — start 43, learns 80/116/152,
// judged 151, the page said 154 → 153 (+2 after the first tech, +1 after the second, on top of the judge lag #444 fixed).
// goalhud sciStartOffset reads that turn back from the first learn and sciLeft counts from where research really started
// — only while no other nation's tech made one of the rival's techs cheaper (else as before: never sooner).
// Keyless: hand-made goal records and seeded games of the page's own world (no socket, no port, nothing signed).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as H from '../demo/src/goalhud.mjs';
import * as W from '../screens/world.mjs';
import { createLive, LIVE } from '../screens/liveworld.mjs';
import { NATION_PATHS } from '../screens/demowin.mjs';
import { DEMO_SCIENCE } from '../screens/demoscience.mjs';

const NAMES = ['Aster', 'Borealis', 'Cinder', 'Dunmar', 'Ember', 'Fjordal'];
const RULES = { need: 3, cost: 60, discountBpsPerNation: 2000, discountMaxNations: 3 };
const techs = () => [0, 1, 2, 3].map(i => ({ id: i, key: `t${i}`, cost: 60, pledged: 0, known: false, first: null, knownBy: [] }));
const none = () => [null, null, null, null];
/** Aster (0) the player; Borealis (1) and Ember (4) research at the same pace (the demo's two science nations). */
const rec = ({ turn, sci, start = 43, mine = none() }) => {
  const at = [mine, sci, none(), none(), sci, none()];
  return { v: 1, kind: 'demo-goal', rules: { holdBells: 20, perNation: 1, lateEvery: 5 }, need: 3, turn, turnSecs: 12, posted: start, player: 0,
    castles: [], progress: [], leader: null, nextWave: null, waveTroops: 0, late: false, result: null,
    science: { rules: RULES, start, at, known: at.map(a => a.filter(Number.isInteger).length), village: 0, perHour: 5, techs: techs() },
    paths: ['territory', 'science'], favours: ['diplomacy', 'science', 'diplomacy', 'territory', 'science', 'territory'] };
};
const sciOf = (g, n) => H.pathsOf(g, n, g.turn).find(p => p.path === 'science');

test('sciAiPerHour: the AI science village\'s rate as the world builds it (tier-1 town + its Libraries) — 10 an hour, 36 turns a tech', () => {
  assert.equal(typeof H.sciAiPerHour, 'function');
  for (let n = 0; n < 6; n++) assert.equal(H.sciAiPerHour(n), 7 + 3 * (NATION_PATHS[n].libraries ?? 0), NAMES[n]);
  assert.deepEqual([1, 4].map(H.sciAiPerHour), [10, 10]);
  assert.equal((DEMO_SCIENCE.cost * 6) / H.sciAiPerHour(1), 36, 'a full-price tech: 36 turns of growth (600 s turns)');
  assert.equal(LIVE.NPC_AT, 150, 'the AI pledges 150 s into its turn (the offset is about this step)');
});

test('sciStartOffset: 1 only when the first tech came exactly one turn after the cost\'s whole turns', () => {
  assert.equal(typeof H.sciStartOffset, 'function');
  assert.equal(H.sciStartOffset(1, 37, 60), 1, 'game d: start 43, first tech 80');
  assert.equal(H.sciStartOffset(1, 36, 60), 0, 'start before its turn\'s npc step: the even pace');
  assert.equal(H.sciStartOffset(1, 38, 60), 0, 'a slower nation: no offset (the count stays as before, late not early)');
  assert.equal(H.sciStartOffset(1, 35, 60), 0);
  assert.equal(H.sciStartOffset(1, 37, 48), 0, 'a cost that is not whole turns at the rate (a discount): no offset');
  assert.equal(H.sciStartOffset(1, 31, 50), 1, 'cost 50 = 30 turns at 10 an hour: 31 → 1');
});

test('game d (loop-play50 BREAK-1): start 43, learns 80/116 → third at 152, judged 152 (Q-VP436-1 (b): the learn bell) — every count exact to the judged turn', () => {
  for (let t = 81; t <= 150; t++) {
    const g = rec({ turn: t, sci: t < 116 ? [80, null, null, null] : [80, 116, null, null] });
    // was 154 − t (k 1) / 153 − t (k 2) with #444 alone: the first tech's 37 turns read as a slower pace
    assert.equal(sciOf(g, 1).left, Math.max(1, 152 - t), `t${t}: Borealis — judged t152`);
    assert.equal(sciOf(g, 4).left, Math.max(1, 152 - t), `t${t}: Ember, the same pace, the same count`);
  }
  assert.equal(H.sciLeft(H.scienceModel(rec({ turn: 81, sci: [80, null, null, null] })), 1, 81), 71, 'sciLeft: to the stamp 152 (the judge lag is pathsOf\'s — 0 since Q-VP436-1 (b))');
  assert.equal(H.sciLeft(H.scienceModel(rec({ turn: 117, sci: [80, 116, null, null] })), 1, 117), 35);
});

test('the even pace (start before its turn\'s npc step) is unchanged: start 43, learns 79/115 → judged 151 (Q-VP436-1 (b)) ', () => {
  for (const [t, want] of [[80, 71], [116, 35], [149, 2]]) assert.equal(sciOf(rec({ turn: t, sci: t < 115 ? [79, null, null, null] : [79, 115, null, null] }), 1).left, want, `t${t}`);
});

test('no offset while another nation\'s tech made one of the rival\'s techs cheaper (a researching player): the count is as before, never sooner', () => {
  // the player learned tech 2 at 142 (the rivals' open tech is 20 % cheaper from then): a researching-player game where the
  // offset would have said "2 turns" at 142 and the rivals had not won by 144 (pgrade rdear/Aster/s31)
  const sci = [80, 116, null, null], mine = [null, null, 142, null];
  const sm = H.scienceModel(rec({ turn: 142, sci, mine }));
  assert.equal(H.sciLeft(sm, 1, 142), 4, 'the start offset is not applied');
  const plain = H.scienceModel(rec({ turn: 142, sci }));
  assert.equal(H.sciLeft(plain, 1, 142), 10, 'without the player\'s tech: the offset applies (152 − 142)');
  // a tech the player learned at the same bell or after the rival does not discount the rival's: the offset stays
  assert.equal(H.sciLeft(H.scienceModel(rec({ turn: 142, sci, mine: [80, 130, null, null] })), 1, 142), 10);
});

/** One game of the page's world: the player placing its village `phase` seconds into a 12 s turn, looking at `look` of every turn. */
async function game(nation, phase, look, active) {
  let real = 1_000_000;
  const live = createLive({ viewer: await W.viewer({ keyless: true }), keyless: true, stage: 'none', opening: true, territory: true, nations: true, landUpkeep: true, landClaim: true,
    camps: true, travelers: true, goal: true, science: true, economy: true, exploration: true, diplomacy: true, turn: 12, delay: 3, landMs: 400, wall: () => real });
  live.seen();
  const step = ms => { real += ms; live.clock(); };
  step(4_000 + phase * 1000);
  assert.ok(live.testPlay.join(nation)?.ok);
  const looks = [];
  for (let i = 0; i < 260; i++) {
    step(12_000 * look); const g = live.goal(); looks.push(structuredClone(g));
    if (g.result) break;
    if (active) live.order('Build', { item: i % 5 }, null);   // an active player that does not research
    step(12_000 * (1 - look));
  }
  return looks;
}

test('seeded games (idle and active, start before and after its turn\'s npc step): the first tech 36 / 37 turns as the code times it, every count exact', async () => {
  let looks = 0;
  for (const [phase, look, active] of [[1, 0.3, false], [3, 0.7, true], [6, 0.5, false], [10, 0.2, true]]) {
    const L = await game(0, phase, look, active), fin = L.at(-1).result, s = L.at(-1).science, tag = `phase ${phase} look ${look}${active ? ' active' : ''}`;
    assert.equal(fin?.paths?.[0]?.path, 'science', `${tag}: ${JSON.stringify(fin)}`);
    const at = s.at[1].filter(Number.isInteger);
    // the code's timing: the start's moment in its turn vs the npc step (150 of 600 s = phase 3 of 12)
    assert.equal(at[0] - s.start, phase < 3 ? 36 : 37, `${tag}: first tech after ${at[0] - s.start} turns (start ${s.start})`);
    assert.deepEqual([at[1] - at[0], at[2] - at[1]], [36, 36], `${tag}: the next techs 36 turns each`);
    for (const g of L.filter(x => !x.result && x.science?.start != null)) for (const n of fin.nations) {
      const p = sciOf(g, n);
      if (!p || p.k === 0 || p.k >= 3) continue;
      if (p.left === null && g.turn >= fin.bell) continue;   // (combined with #435: its replay gives no count once the judged turn has passed)
      assert.equal(g.turn + p.left, Math.max(g.turn + 1, fin.bell), `${tag} t${g.turn}: ${NAMES[n]} ${p.k}/3 "about ${p.left} turns", judged t${fin.bell}`);
      looks++;
    }
  }
  assert.ok(looks > 450, `${looks} looks`);
});
