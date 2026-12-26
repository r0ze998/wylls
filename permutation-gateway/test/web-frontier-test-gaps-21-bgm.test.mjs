// test-gaps-21: the demo's music (#374 item ㉓) through the page's own driver (demo/src/bgmhud.mjs musicDriver), not its
// parts. web-frontier-demo-bgm checks combatTracker and bedFor apart, and the driver only for the result stinger; a
// driver that hands bedFor no fight, or the tracker no turn / no castles, left every key-free test green
// (reports/test-gaps-21.md, breaks M1–M4). Here the driver looks at a page state (FS.ownClashes, the page's own list)
// and a demo world's goal record, as the page's 500 ms poll does, with a recording music handle and a hand-moved clock:
//   war only while fighting: a new clash → war; ~19 s after the newest → the peace bed; a clash on a flag castle's tile →
//   the siege bed; a reload's old clashes (in the first look, or restored later with old bells) → never war;
//   the jingle once per NEW result, for a result by any path (science, economy, exploration, a tie): asked until it has
//   sounded, then told in the save's section and never asked again; a new result (Play again: another round) is asked.
import test from 'node:test';
import assert from 'node:assert/strict';
import { musicDriver, WAR_HOLD_MS, SECTION } from '../demo/src/bgmhud.mjs';

/** A music handle that records what the driver wants, and "plays" a stinger it is asked for (as music.mjs does once unlocked). */
function recorder({ plays = true } = {}) {
  const wants = [];
  const m = { wants, stingKey: null, sting: null, state: null, element: null,
    want({ bed, sting }) {
      wants.push({ bed, sting: sting ? { ...sting } : null });
      if (sting && plays && m.stingKey !== sting.key) { m.stingKey = sting.key; m.sting = sting.state; m.state = sting.state; m.element = { paused: false }; }
      else if (!sting) { m.state = bed; m.sting = null; m.element = { paused: false }; }
    } };
  return m;
}
function world(goal, sections = new Map()) {
  return { sections, goal, demo: () => ({ world: async () => ({ goal: () => goal.rec }), section: { get: n => (sections.has(n) ? structuredClone(sections.get(n)) : null), set: (n, v) => { sections.set(n, structuredClone(v)); return true; } } }) };
}
const castles = [{ nation: 2, p: 1, q: -1, tile: 7 }, { nation: 4, p: -1, q: 1, tile: 9 }];
function clock() {
  const real = Date.now;
  let t = 5_000_000;
  Date.now = () => t;
  return { move: ms => { t += ms; }, restore: () => { Date.now = real; } };
}

test('war only while fighting, through the page\'s driver: new clashes → war, ~19 s later peace, a castle\'s tile → siege, a reload\'s old clashes never', async () => {
  const c = clock();
  try {
    const goal = { rec: { posted: 10, turn: 60, castles } };
    const FS = { titleUp: false, land: { stage: 'holding' }, ownClashes: [{ p: 0, q: 0, tile: 3, bell: 30 }] };
    const music = recorder(), w = world(goal);
    const tick = musicDriver({ FS, music, doc: null, demo: w.demo });
    const bed = () => music.wants.at(-1).bed;
    await tick();
    assert.equal(bed(), 'map_peace', 'the first look: its clashes are the baseline (a reload\'s list)');
    c.move(500); await tick();
    assert.equal(bed(), 'map_peace');
    // a clash of this turn is listed: war, held from when it was listed
    FS.ownClashes = [...FS.ownClashes, { p: 0, q: 1, tile: 5, bell: 59 }];
    c.move(500); await tick();
    assert.equal(bed(), 'war');
    c.move(WAR_HOLD_MS - 600); goal.rec = { ...goal.rec, turn: 61 }; await tick();
    assert.equal(bed(), 'war', 'still fighting within the hold');
    c.move(600); await tick();
    assert.equal(bed(), 'map_peace', 'peace once the newest clash is WAR_HOLD_MS old');
    // a clash on a flag castle's tile (the castles of the goal record): the siege bed
    FS.ownClashes = [...FS.ownClashes, { p: -1, q: 1, tile: 9, bell: 61 }];
    c.move(500); await tick();
    assert.equal(bed(), 'castle_siege');
    c.move(WAR_HOLD_MS); await tick();
    assert.equal(bed(), 'map_peace');
    // the castle's province but another tile: war, not a siege
    FS.ownClashes = [...FS.ownClashes, { p: -1, q: 1, tile: 8, bell: 61 }];
    c.move(500); await tick();
    assert.equal(bed(), 'war');
    c.move(WAR_HOLD_MS); await tick();
    // an old clash restored late (clashkeep after a reload, bell far behind the record's turn): no war
    FS.ownClashes = [...FS.ownClashes, { p: 2, q: 0, tile: 1, bell: 40 }];
    c.move(500); await tick();
    assert.equal(bed(), 'map_peace', 'a clash 21 turns old is not a fight now');
    // a reload of the page: a new driver, the whole list at its first look → peace
    const again = recorder(), tick2 = musicDriver({ FS, music: again, doc: null, demo: w.demo });
    await tick2(); c.move(500); await tick2();
    assert.deepEqual(again.wants.map(x => x.bed), ['map_peace', 'map_peace']);
    // before joining, a clash is no bed of its own (the nation picker's)
    const pre = recorder(), tick3 = musicDriver({ FS: { ...FS, land: { stage: 'none' }, ownClashes: [] }, music: pre, doc: null, demo: w.demo });
    await tick3();
    assert.equal(pre.wants.at(-1).bed, 'title_menu');
  } finally { c.restore(); }
});

test('the jingle once per NEW result, whatever path won (science, economy, exploration, a tie): asked until it sounds, then told; a new round\'s result is asked again', async () => {
  const c = clock();
  try {
    const FS = { titleUp: false, land: { stage: 'holding' }, ownClashes: [] };
    const cases = [
      { state: 'won', bell: 120, nations: [0], paths: [{ path: 'science', nations: [0] }], want: 'victory' },
      { state: 'lost', bell: 131, nations: [5], paths: [{ path: 'economy', nations: [5] }], want: 'defeat' },
      { state: 'won', bell: 95, nations: [3], paths: [{ path: 'exploration', nations: [3] }], want: 'victory' },
      { state: 'won', bell: 92, nations: [2, 4], paths: [{ path: 'territory', nations: [4] }, { path: 'economy', nations: [2] }], want: 'victory' },
      { state: 'lost', bell: 150, nations: [1, 4], paths: [{ path: 'science', nations: [1, 4] }], want: 'defeat' },
    ];
    for (const r of cases) {
      const goal = { rec: { posted: 43, turn: r.bell - 2, castles } }, w = world(goal);
      // music not unlocked yet (a refused / silent first play): asked every look, never told
      const quiet = recorder({ plays: false }), tq = musicDriver({ FS, music: quiet, doc: null, demo: w.demo });
      await tq();
      assert.equal(quiet.wants.at(-1).sting, null, 'no result yet: no stinger');
      goal.rec = { ...goal.rec, turn: r.bell + 1, result: { ...r } };
      for (let i = 0; i < 3; i++) { c.move(500); await tq(); }
      assert.deepEqual(quiet.wants.slice(-3).map(x => x.sting?.state), [r.want, r.want, r.want], `${r.paths.map(p => p.path)}: asked until it sounds`);
      assert.equal(w.sections.has(SECTION), false, 'not told: it never sounded');
      // the page that can play: once, told, then never again (over many looks)
      const m = recorder(), t = musicDriver({ FS, music: m, doc: null, demo: w.demo });
      for (let i = 0; i < 6; i++) { c.move(500); await t(); }
      const asked = m.wants.filter(x => x.sting);
      assert.equal(asked.length, 1, `${r.paths.map(p => p.path)}: asked once (${JSON.stringify(m.wants.map(x => x.sting?.state ?? x.bed))})`);
      assert.equal(asked[0].sting.state, r.want);
      assert.deepEqual(w.sections.get(SECTION), { v: 1, told: [asked[0].sting.key] });
      assert.equal(m.wants.at(-1).bed, 'map_peace', 'the bed comes back');
      // a reload of that world: never asked
      const re = recorder(), tr = musicDriver({ FS, music: re, doc: null, demo: w.demo });
      for (let i = 0; i < 4; i++) { c.move(500); await tr(); }
      assert.ok(re.wants.every(x => !x.sting), 'a reload of the finished world: no stinger');
      // Play again: a new round (posted later) in the same save sections → its own result is new
      goal.rec = { posted: r.bell + 5, turn: r.bell + 99, castles, result: { ...r, bell: r.bell + 90 } };
      for (let i = 0; i < 3; i++) { c.move(500); await tr(); }
      assert.equal(re.wants.filter(x => x.sting).length, 1, 'the next round\'s result is new');
    }
  } finally { c.restore(); }
});
