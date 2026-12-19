// test-gaps-61 (2026-12-09): WYL-16's screen-shake switch and the playback's quiet HUD (hud/playquiet.mjs, #579/#622)
// — breaks that passed every CI list:
//   - shakeScale() kept the whole shake for "Screen shake: off" (only shakeWanted() said no; fx/README.md: off → 0);
//   - the playback's quiet put a DESKTOP's sheet to "peek" (the phone test dropped);
//   - after one playback the sheet's state before it was kept, so the next playback restored a stale state.
// Key-free: fx/motion.mjs and hud/playquiet.mjs import nothing.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { setShakeSource, shakeScale, shakeWanted, shakeScaleFor, SHAKE_LIGHT } from '../../permutation-server/web/frontier/fx/motion.mjs';
import { createPlaybackQuiet } from '../../permutation-server/web/frontier/hud/playquiet.mjs';

test('the player\'s shake setting alone: on → 1, lighter → SHAKE_LIGHT, off → 0 (and no shake wanted); a broken source counts as on', () => {
  try {
    for (const [pref, scale, wanted] of [['on', 1, true], ['light', SHAKE_LIGHT, true], ['off', 0, false], [null, 1, true]]) {
      setShakeSource(() => pref);
      assert.equal(shakeScale(), scale, String(pref)); assert.equal(shakeWanted(), wanted, String(pref));
    }
    setShakeSource(() => { throw new Error('no settings'); });
    assert.equal(shakeScale(), 1); assert.equal(shakeWanted(), true);
    assert.equal(SHAKE_LIGHT, 0.45);
    assert.equal(shakeScaleFor('full', 'off'), 0); assert.equal(shakeScaleFor('reduced', 'on'), 0); assert.equal(shakeScaleFor('full', 'light'), SHAKE_LIGHT);
  } finally { setShakeSource(null); }
});

/** A root with a dataset and a sheet that records its states. */
function stage({ phone = true, state = 'half' } = {}) {
  const root = { dataset: {} }, sets = [];
  const sheet = { s: state, state() { return this.s; }, set(v) { this.s = v; sets.push(v); } };
  return { root, sheet, sets, quiet: createPlaybackQuiet({ root: () => root, phone: () => phone, sheet: () => sheet }) };
}

test('a desktop\'s sheet is never touched by a playback (the HUD only steps back by data-playback)', () => {
  const s = stage({ phone: false, state: 'full' });
  s.quiet(true);
  assert.equal(s.root.dataset.playback, 'on');
  assert.deepEqual(s.sets, [], 'no sheet change on a desktop');
  s.quiet(false);
  assert.equal(s.root.dataset.playback, undefined);
  assert.deepEqual(s.sets, []); assert.equal(s.sheet.s, 'full');
});

test('a phone: peek while it plays, the state before it back after — and each playback remembers its own "before"', () => {
  const s = stage({ phone: true, state: 'half' });
  s.quiet(true); assert.equal(s.sheet.s, 'peek');
  s.quiet(false); assert.equal(s.sheet.s, 'half');
  // the player opens the sheet fully, a second playback plays and ends: back to full, not to the first one's half
  s.sheet.s = 'full';
  s.quiet(true); assert.equal(s.sheet.s, 'peek');
  s.quiet(false); assert.equal(s.sheet.s, 'full', 'the second playback restores ITS before');
  // a close without a playback changes nothing
  const sets = s.sets.length; s.quiet(false); assert.equal(s.sets.length, sets);
});
