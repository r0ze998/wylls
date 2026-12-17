// (room-guest-drop, D-verify-pr780-3) In a 3-person online room around turn 48–50 the guests left the match: their page
// reloaded into a fresh lobby while the room's clock played on. Not the network, not a timer, not the test's fast-forward:
// each browser's world played ANOTHER war. A few world rules still measured from the village THIS page calls "you" (ME):
// the exploration marker was posted by a walk from ME's village (and had to be one march from it), only ME's and the AI's
// caravan roads were kept clear of it and of expeditions, the economy record the AI reads listed only ME's road among the
// people's, and the map changes paid a person's map income to ME only (another person's to that nation's AI village) and
// counted only ME's plots in the learning quarters. In a room ME differs on every browser, so from T0 every browser had
// its own marker; with seed 7 and people 0/1/2 Ember took Borealis's castle at T50 on the guests' pages only, the clock's
// readings carried another digest three times running, and matchplay.mjs rejoin() reloaded them (natural speed too: a
// room's turn is 12 s, the only speed). Now in a room those rules use every person's village alike, and the marker is
// measured from the first person's village (liveworld focusNation) — the same on every browser; a solo war is unchanged.
// Each view runs in a worker of its own (room-guest-drop-view.mjs): two worlds in one module graph hide the split.
import test from 'node:test';
import assert from 'node:assert/strict';
import { Worker } from 'node:worker_threads';

const VIEW = new URL('./room-guest-drop-view.mjs', import.meta.url);
/** One browser of the room: `{opened, marker, lines: [{w, T, digest, logs}]}`. */
const browser = (seed, view, people, turns, marchAt = null) => new Promise((ok, no) => {
  const w = new Worker(VIEW, { workerData: { seed, view, people, turns, marchAt } });
  w.once('message', ok); w.once('error', no);
  w.once('exit', code => { if (code !== 0) no(new Error(`view ${view} exited ${code}`)); });
});
/** Every browser of the room (one per person) must post the same lines; → the browsers' results. */
async function sameWar(seed, people, turns, label, marchAt = null) {
  const all = await Promise.all(people.map(v => browser(seed, v, people, turns, marchAt)));
  for (const [i, x] of all.entries()) assert.equal(x.opened.ok, true, `${label}: view ${people[i]} opened the match`);
  const [ref, ...rest] = all;
  assert.ok(ref.lines.length > turns * 12 - 30, `${label}: the clock reached T${turns} (${ref.lines.length} s)`);
  for (const [i, x] of rest.entries()) {
    const v = people[i + 1];
    assert.deepEqual(x.marker, ref.marker, `${label}: view ${v} posted the exploration marker where view ${people[0]} did`);
    assert.equal(x.lines.length, ref.lines.length, `${label}: view ${v} ran as long`);
    const d = x.lines.findIndex((l, k) => l.digest !== ref.lines[k].digest);
    assert.equal(d, -1, `${label}: view ${v}'s room digest equals view ${people[0]}'s every second (first split at T${x.lines[d]?.T}, w ${x.lines[d]?.w})`);
    const l = x.lines.findIndex((y, k) => y.logs !== ref.lines[k].logs);
    assert.equal(l, -1, `${label}: view ${v}'s world logs equal view ${people[0]}'s every second (first split at T${x.lines[l]?.T})`);
  }
  return all;
}

test('room-guest-drop: seed 7, people Aster/Borealis/Cinder — every browser plays the same war past T50 (main split at T50: Ember took Borealis\'s castle on the guests\' pages only)', async () => {
  await sameWar(7, [0, 1, 2], 55, 'seed 7 / 0,1,2');
});

test('room-guest-drop: seed 1, people Cinder/Fjordal — every browser plays the same war past T64 (main split at T64)', async () => {
  await sameWar(1, [2, 5], 66, 'seed 1 / 2,5');
});

// (verify-pr782) The map changes' AI find parties (demomapchanges-world.mjs findParties) skipped the nation THIS page calls
// "you" (GOAL.player) instead of every person's: with Dawn (nation 3, the one AI nation that favours exploration) a person,
// once a person planted the marker and the finds appeared, Dawn's AI village sent find parties on every other person's
// browser and not on Dawn's own — the worlds split from T9 (people 3/4) and the room digest by T40. Now it is the world's
// aiNation, the same on every browser; a solo war is unchanged (aiNation = not GOAL.player).
test('room-guest-drop (verify-pr782): Dawn a person, the people march to the marker — the finds\' AI parties are the same on every browser', async () => {
  const all = await sameWar(1, [3, 4], 45, 'seed 1 / 3,4 marching', [3, 20]);
  assert.ok(all[0].planted > 0, 'a person planted the marker (the finds appeared)');
});
