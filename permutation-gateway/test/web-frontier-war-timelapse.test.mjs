// WAR RESULT TIMELAPSE (timelapse-full, dev-mgr-1215 item B, spec ch.5 ⑤ point 3 「地図のタイムラプス」, handoff PR 5 §4):
// the result screen's territory timelapse replayed from the world's own frames (screens/pactworld.mjs frames()) — no server,
// no fog. Keyless: the sample world is made with the keyless viewer; the player joins through the world's test instruction.
//   - frame replay: the land at every turn rebuilt from the diffs equals the diffs applied one by one, and the last turn is
//     the castles' holders at the result;
//   - the legend (warresult-hud.mjs lapseRun: countsOf(landAt(T)) at every drawn turn) is in step with the timeline: at the
//     turn of each "took … flag castle" / "took back" event the timelapse's map shows that castle in the taker's colour, and
//     every betrayal / castle event falls inside the timelapse's turns;
//   - "Skip" (G1): it stands in the part that plays — reveal, timeline, timelapse — and is gone once all three ended
//     (warresult.mjs skipHost; it used to leave with the reveal, and the timeline + timelapse could not be skipped).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import * as W from '../screens/world.mjs';
import { createLive } from '../screens/liveworld.mjs';
import { attachPacts } from '../screens/pactworld.mjs';
import * as WR from '../demo/src/warresult.mjs';

const TURN = 12;
/** A page-like war world (boot.mjs's options, as web-frontier-war-guess.test.mjs) played by an idle player to its result. */
async function ended({ nation = 2, seed } = {}) {
  let real = 1_000_000;
  const live = createLive({ viewer: await W.viewer({ keyless: true }), keyless: true, stage: 'none', opening: true, territory: true, nations: true, landUpkeep: true, landClaim: true,
    turn: TURN, delay: 3, landMs: 400, wall: () => real, goal: true, science: true, economy: true, exploration: true, diplomacy: true, plots: true, smallStart: true,
    ...(seed !== undefined ? { seed } : {}), war: true, pacts: attachPacts });
  live.seen();
  const step = ms => { real += ms; live.clock(); };
  step(4_000);
  assert.ok(live.testPlay.join(nation, null)?.ok);
  while (!live.goal().result) step(TURN * 1000);
  return { live, g: live.goal(), fr: live.war.frames(), log: live.pactLog() };
}
const key = c => `${c.p},${c.q},${c.tile}`;

test('skip host: the reveal, then the timeline, then the timelapse; none once all three ended', () => {
  assert.deepEqual(WR.SKIP_PARTS, ['reveal', 'timeline', 'lapse']);
  assert.equal(WR.skipHost({}), 'reveal');
  assert.equal(WR.skipHost({ reveal: true }), 'timeline');
  assert.equal(WR.skipHost({ reveal: true, timeline: true }), 'lapse');
  assert.equal(WR.skipHost({ reveal: true, timeline: true, lapse: true }), null);
  assert.equal(WR.skipHost({ reveal: true, timeline: true, lapse: false }), 'lapse', '"Replay": the timelapse plays again, Skip comes back');
  assert.equal(WR.skipHost(null), 'reveal');
});

test('frame replay: landAt(T) at every turn = the diffs applied one by one; the last turn holds the castles as the result does', async () => {
  const { g, fr } = await ended({ seed: 3 });
  const m = new Map();
  let prev = -1;
  for (const f of fr.frames) {
    assert.ok(f.T > prev, 'turns in order'); prev = f.T;
    for (const [p, q, tile, o] of f.set) { if (o === 255) m.delete(`${p},${q},${tile}`); else m.set(`${p},${q},${tile}`, o); }
    assert.deepEqual([...WR.landAt(fr, f.T)].sort(), [...m].sort(), `turn ${f.T}`);
    // (between two frames nothing changed: the turn before the next frame shows the same land)
    assert.deepEqual(WR.countsOf(WR.landAt(fr, f.T)), WR.countsOf(m), `legend at turn ${f.T}`);
  }
  assert.equal(WR.endTurn(fr), g.result.bell - g.posted, 'the timelapse ends at the result\'s turn');
  for (const c of g.castles) assert.equal(WR.landAt(fr, WR.endTurn(fr)).get(key(c)) ?? null, c.holder, `castle of ${c.nation}`);
});

for (const seed of [1, 2, 3]) {
  test(`seed ${seed}: the timeline's castle events and betrayals are in step with the timelapse's map and legend`, async () => {
    const { g, fr, log } = await ended({ seed });
    const ev = WR.timelineModel({ me: g.player, log, frames: fr, castles: g.castles, result: g.result, posted: g.posted });
    const flips = ev.filter(e => e.kind === 'castle' || e.kind === 'retake'), betrays = ev.filter(e => e.kind === 'betray');
    assert.ok(flips.length >= 1, `a flag castle changed hands (${flips.length})`);
    const end = WR.endTurn(fr);
    for (const e of flips) {
      const c = g.castles.find(x => x.nation === e.b), k = key(c);
      assert.equal(WR.landAt(fr, e.T).get(k), e.a, `T${e.T}: the map shows ${e.b}'s castle in ${e.a}'s colour`);
      assert.notEqual(WR.landAt(fr, e.T - 1).get(k), e.a, `T${e.T - 1}: not yet`);
      const before = WR.countsOf(WR.landAt(fr, e.T - 1)), at = WR.countsOf(WR.landAt(fr, e.T));
      assert.ok(at.reduce((a, b) => a + b, 0) > 0 && before.length === 6 && at.length === 6, 'the legend counts six nations at both turns');
      assert.ok(e.T >= 0 && e.T <= end, 'inside the timelapse');
    }
    for (const e of betrays) assert.ok(e.T >= 0 && e.T <= end, `betrayal at T${e.T} inside the timelapse (0–${end})`);
    assert.equal(betrays.length, log.filter(x => x.kind === 'betray').length, 'every logged betrayal is on the timeline');
    assert.ok(betrays.length >= 1, `seeds 1–3 each have a betrayal (seed ${seed}: ${betrays.length}; T${end}, ${flips.length} castle events)`);
  });
}

test('the page wiring: Skip follows the playing part (skipHost), the reveal no longer removes it, Replay brings it back', async () => {
  const hud = await readFile(new URL('../demo/src/warresult-hud.mjs', import.meta.url), 'utf8');
  assert.match(hud, /skipHost \} from '\.\/warresult\.mjs'/);
  assert.match(hud, /const at = skipHost\(ended\)/);
  assert.doesNotMatch(hud, /sec\?\.querySelector\('\.dw-skip'\)\?\.remove\(\)/, 'the reveal\'s end does not take Skip away');
  assert.match(hud, /revealRun\(partEl\.reveal, still, \(\) => partEnded\('reveal'\)\)/);
  assert.match(hud, /onEnd: \(\) => partEnded\('timeline'\)/);
  assert.match(hud, /onEnd: \(\) => partEnded\('lapse'\), onPlay: \(\) => partEnded\('lapse', false\)/);
  assert.match(hud, /runs = \[reveal, line, lapse, flow\];/, 'one Skip still stops every part');
});
