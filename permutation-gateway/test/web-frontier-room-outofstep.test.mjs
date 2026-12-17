// (room-outofstep, owner Q-RGD-1 a; D-room-guest-drop-3) A guest whose world still steps differently after its one
// automatic reload (rejoin) used to stay in the room with a growing desync and say nothing. Now, out of step three
// readings running again after that reload, the page stops applying the room's orders, leaves the room (no hellos, links
// closed: the clock gives the seat to its built-in ruler after GONE_MS, as when a person leaves) and shows a short notice
// with Play alone (the existing Play alone path: a new war alone).
// The decision is matchsync stepCheck (pure); the page's wiring is pinned below. The browser play-through (3 tabs, a
// local relay, the page's test hook `__wyllsMatchTest.offStep`) is in reports/room-outofstep.md.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { stepCheck } from '../demo/src/matchsync.mjs';
import { onlineCopy } from '../demo/src/matchroom.mjs';

/**
 * One tab's life in a room, as matchplay drives stepCheck: `readings` = per clock reading, whether this page's digest
 * equals the clock's (the test hook forces `false`). A `rejoin` reloads the tab (desync back to 0, the session key kept).
 */
function life(readings, store = new Map()) {
  const key = 'wylls-online-rejoin-ROOM';
  let desync = 0, reloads = 0, out = null;
  for (const [i, same] of readings.entries()) {
    const step = stepCheck(desync, same, { rejoined: store.has(key) });
    desync = step.desync;
    if (step.act === 'rejoin') { store.set(key, '1'); reloads++; desync = 0; continue; }
    if (step.act === 'outofstep') { out = i; break; }
  }
  return { reloads, out, desync };
}

test('out of step three readings running: one reload; out of step again after it: the notice (never a second reload)', () => {
  const off = n => Array(n).fill(false);
  // the first time: a reload, as before (#782's rejoin)
  assert.deepEqual(stepCheck(0, false), { desync: 1, act: null });
  assert.deepEqual(stepCheck(1, false), { desync: 2, act: null });
  assert.deepEqual(stepCheck(2, false), { desync: 3, act: 'rejoin' });
  // after the reload: the same three readings stop the page
  assert.deepEqual(stepCheck(2, false, { rejoined: true }), { desync: 3, act: 'outofstep' });
  assert.deepEqual(stepCheck(5, false, { rejoined: true }), { desync: 6, act: 'outofstep' });
  // a reading in step clears the count, either way
  assert.deepEqual(stepCheck(2, true, { rejoined: true }), { desync: 0, act: null });
  assert.deepEqual(stepCheck(2, true), { desync: 0, act: null });
  // a broken counter is read as 0
  assert.deepEqual(stepCheck(-4, false), { desync: 1, act: null });
  assert.deepEqual(stepCheck('x', false, { rejoined: true }), { desync: 1, act: null });

  // forced out of step (the test hook) from the start: one reload, then the notice three readings later
  assert.deepEqual(life(off(20)), { reloads: 1, out: 5, desync: 3 });
  // in step for the whole match: never a reload, never the notice
  assert.deepEqual(life(Array(80).fill(true)), { reloads: 0, out: null, desync: 0 });
  // one or two odd readings now and then (a reading in step in between): nothing
  assert.deepEqual(life([false, false, true, false, true, false, false, true, ...Array(40).fill(true)]), { reloads: 0, out: null, desync: 0 });
  // out of step once, reloaded, then in step to the end: no notice
  assert.deepEqual(life([...off(3), ...Array(60).fill(true)]), { reloads: 1, out: null, desync: 0 });
  // reloaded earlier in this tab (the session key is there): the first three readings out of step stop it
  assert.deepEqual(life(off(10), new Map([['wylls-online-rejoin-ROOM', '1']])), { reloads: 0, out: 2, desync: 3 });
});

test('the notice: plain words in English and Japanese, the existing Play alone words', () => {
  assert.equal(onlineCopy('en').outOfStep, 'This match fell out of step on this device.');
  assert.equal(onlineCopy('ja').outOfStep, 'この端末では、この戦いがずれてしまいました。');
  assert.equal(onlineCopy('en').alone, 'Play alone');
  assert.equal(onlineCopy('ja').alone, 'ひとりで戦う');
  for (const l of ['en', 'ja']) assert.doesNotMatch(onlineCopy(l).outOfStep, /wallet|connect|sign|ウォレット|接続|登録/i);
});

test('wiring: the guest checks each reading with stepCheck; out of step after its reload it stops, leaves and shows the notice', async () => {
  const play = await readFile(new URL('../demo/src/matchplay.mjs', import.meta.url), 'utf8');
  // the reading's check (the test hook can only make a page out of step — never in step)
  assert.match(play, /const step = stepCheck\(desync, mine === wl\.h && !offStepTest\(\), \{ rejoined: rejoined\(\) \}\);\n\s+desync = step\.desync;\n\s+if \(step\.act === 'rejoin'\) rejoin\(\);\n\s+else if \(step\.act === 'outofstep'\) \{ outOfStep\(\); return; \}/);
  assert.match(play, /function offStepTest\(\) \{ try \{ return globalThis\.__wyllsMatchTest\?\.offStep === true; \} catch \{ return false; \} \}/);
  // the one reload stays once a tab (the same session key)
  assert.match(play, /const REJOIN_KEY = `wylls-online-rejoin-\$\{room\}`;/);
  // (verify-pr787, D-room-notice-a11y-3: a tab whose session write throws cannot remember the reload — it stops with the notice)
  assert.match(play, /try \{ if \(s\?\.getItem\(REJOIN_KEY\)\) return; s\?\.setItem\(REJOIN_KEY, '1'\); \} catch \{ outOfStep\(\); return; \}\n\s+globalThis\.location\.reload\(\);/);
  assert.match(play, /function rejoined\(\) \{\n\s+try \{ const s = session\(\); return !s \|\| !!s\.getItem\(REJOIN_KEY\); \} catch \{ return true; \}/);
  // out of step: no more orders applied, no hellos, links closed (the clock releases the seat as for anyone who left)
  const fn = play.slice(play.indexOf('function outOfStep() {'), play.indexOf('function offStepTest()'));
  assert.match(fn, /adrift = true; closed = true;/);
  assert.match(fn, /waiting\.length = 0; pendingWall = null;/);
  assert.match(fn, /clearInterval\(timer\)/);
  assert.match(fn, /net\.close\(\); ads\?\.close\(\);/);
  assert.match(fn, /paint\(\);/);
  assert.doesNotMatch(fn, /net\.send|commit\(|hello\(/, 'nothing is sent from an out-of-step page');
  assert.match(play, /async function drain\(\) \{\n\s+if \(!started \|\| draining \|\| adrift\) return;/);
  assert.match(play, /async function onMsg\(m, from\) \{\n\s+if \(adrift\) return;/);
  assert.match(play, /async function tick\(\) \{\n\s+if \(adrift\) return;/);
  assert.match(play, /const live = await demo\.world\(\);\n\s+if \(adrift\) return;\n\s+\/\/ \(after the result: the clock/);
  // the notice: the room's own panel, its words, and the existing Play alone button (alone(): a new war alone)
  // (room-notice-a11y: named by its heading, described by its words — the focus hold is web-frontier-room-notice-a11y.test.mjs)
  assert.match(play, /<section data-online-phase="outofstep" role="alertdialog" aria-modal="true" aria-labelledby="wylls-online-h" aria-describedby="wylls-online-p"><h2 id="wylls-online-h"><\/h2><p id="wylls-online-p"><\/p><button type="button" data-online="alone"><\/button><\/section>/);
  assert.match(play, /box\.querySelector\('p'\)\.textContent = t\.outOfStep;/);
  assert.match(play, /if \(el\.dataset\.online === 'alone'\) \{ alone\(\); return; \}/);
  assert.match(play, /function alone\(\) \{ try \{ session\(\)\?\.removeItem\(GO_KEY\(room\)\); \} catch \{ \/\* fine \*\/ \} globalThis\.location\.assign\(withParams\(\{ room: null, wait: null, net: null \}\)\); \}/);
  assert.match(play, /phase: \(\) => \(adrift \? 'outofstep' : closed \? 'closed' : phase\)/);
  // the clock's own rules are untouched: only a guest reads the digest, and the release is the clock's GONE_MS rule
  assert.match(play, /if \(p && Date\.now\(\) - p\.seen < GONE_MS\) continue;/);
  assert.match(play, /export const GONE_MS = 30_000;/);
});
