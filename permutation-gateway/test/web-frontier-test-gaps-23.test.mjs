// test-gaps-23 (#402 fix-flicker: "pre-join steady — also the first seconds after load"). smoke-steady.mjs judged the
// picker only after a settle wait that restarts on every change, so a line shown for one frame while the sheet slid in
// (the first ~0.3 s after load) was never judged: it only restarted the wait. S0 now records every painted frame from the
// first one with the picker until it has settled, and demo/steady-judge.mjs judges that log. These tests pin the judge's
// rules without a browser; the browser proof (deliberate breaks K2/K3 caught by S0 alone) is in the PR's report.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { bootProblems } from '../demo/steady-judge.mjs';

// a state as smoke-steady's sampler writes it: the sheet, its head, the win-rule line, the nations' banners, the card
const st = ({ panel = [0, 400, 375, 200], line = null, gap = 0, card = true, extra = {} }) => {
  const [x, y, w, h] = panel, top = y + 10;
  return {
    '#panel': `panel@${x},${y},${w}x${h}`,
    '#panel .nations-head': `nations-head@${x + 10},${top},355x62`,
    '#panel .dg-pickline': line === null ? 'none' : line === '-' ? 'dg-pickline@-' : `dg-pickline@${x + 10},${top + 62},355x${line}`,
    '#panel [data-act="pick-faction"]': [0, 1, 2].map(i => `banner-pick bn${i}@${x + 10 + 121 * i},${top + 72 + (line > 0 ? line : 0) + gap},113x81`).join(' '),
    '#demo-goal': card ? 'folded@8,150,280x39' : 'folded dg-off@-',
    ...extra,
  };
};
const log = states => states.map((s, i) => ({ t: i * 16, f: i + 1, st: s }));
// the sheet sliding up from 440 to 60, as it does on a 375x667 phone
const slide = [440, 226, 124, 102, 93, 81, 77, 73, 68, 66, 64, 61, 60];

test('S0 passes a sheet that slides in and fills: its own top/height move, a line that arrives late and stays, the card going away', () => {
  const states = slide.map((y, i) => st({ panel: [0, y, 375, 609 - y], line: i >= 2 ? 84 : null, card: i < 2 }));
  assert.deepEqual(bootProblems(log(states)), []);
  // the PC sheet slides sideways (1440x900: 22 → 14 → 13 → 12) — places inside are read from the sheet's corner
  assert.deepEqual(bootProblems(log([22, 14, 13, 12].map(x => st({ panel: [x, 417, 1416, 397] })))), []);
});

test('S0 ignores ±2 px of rounding while the sheet slides (independently rounded boxes)', () => {
  const states = slide.map((y, i) => st({ panel: [0, y, 375, 609 - y], line: 84, gap: [0, 1, 0, 1, 2, 0, 1][i % 7] }));
  assert.deepEqual(bootProblems(log(states)), []);
});

test('S0 fails a line shown for one frame and gone again: everything below it goes down and back up (K3)', () => {
  const states = slide.map((y, i) => st({ panel: [0, y, 375, 609 - y], line: 84, gap: i === 5 ? 40 : 0 }));
  const p = bootProblems(log(states));
  assert.ok(p.length > 0);
  assert.match(p[0], /^at 96 ms \(frame 7\) #panel \[data-act="pick-faction"\] banner-pick bn0#1 turned back \(y \d+→\d+\)$/);
});

test('S0 fails the win-rule line hidden for one frame after it showed (K2): it went away and came back', () => {
  const states = slide.map((y, i) => st({ panel: [0, y, 375, 609 - y], line: i === 6 ? '-' : 84 }));
  const p = bootProblems(log(states));
  assert.ok(p.some(x => /#panel \.dg-pickline dg-pickline#1 went away and came back/.test(x)), p.join('\n'));
  assert.ok(p.some(x => /turned back/.test(x)), 'the banners moved up into its place and back down');
  // gone from the DOM for a frame ('none') and back is the same failure
  const q = bootProblems(log(slide.map((y, i) => st({ panel: [0, y, 375, 609 - y], line: i === 6 ? null : 84 }))));
  assert.ok(q.some(x => /dg-pickline#1 went away and came back/.test(x)), q.join('\n'));
});

test('S0 fails a whole layout coming back after another (A → B → A), even when nothing inside the sheet turned back', () => {
  const A = st({ extra: { '#panel .nc-btn': 'btn primary nc-btn@12,529,351x46' } }), B = { ...A, '#panel .nc-btn': 'btn primary nc-btn@12,529,351x47' };
  assert.deepEqual(bootProblems(log([A, B, A])).filter(x => /came back/.test(x)).length, 1);
  assert.deepEqual(bootProblems(log([A, B])), []);
});

test('smoke-steady.mjs records from load and runs S0 before S1, on the CI views; the CI step still runs it', () => {
  const src = readFileSync(new URL('../demo/smoke-steady.mjs', import.meta.url), 'utf8');
  assert.match(src, /import \{ bootProblems \} from '\.\/steady-judge\.mjs';/);
  // the recorder is on from the page's first frame (an init script), only frames with the picker count, it stops after the settle wait
  assert.match(src, /boot: \{ on: true, frames: 0, log: \[\] \}/);
  assert.match(src, /if \(S\.boot\.on && document\.querySelector\('#panel \[data-act="pick-faction"\]'\)\)/);
  const settle = src.indexOf('the picker settles after it shows'), s0 = src.indexOf('bootStop()', settle), s1 = src.indexOf('// ---- S1');
  assert.ok(settle > 0 && s0 > settle && s1 > s0, 'S0 is judged right after the settle wait and before S1');
  assert.match(src, /check\(boot\.frames > 0 && b0\.length === 0, `S0 /);
  const ci = readFileSync(new URL('../../.github/workflows/ci.yml', import.meta.url), 'utf8');
  assert.match(ci, /node smoke-steady\.mjs --dir dist-pages --origin "\$ORIGIN" --prefix "\$BASE" --view 375x667,390x844,1440x900,667x375 --lang en,ja --pre-join/, '(fix-loop43 + verify-pr408 added 390x844 and 667x375 sideways; the settle window ends at S4\'s press there)');
});

// ---------- #404 fix-smoke-flake: smoke.mjs's Relations judge (demo/smoke-rel-judge.mjs) on the merge-live-381 jitter ----------
import { REL_EXPLAIN, REL_LIMIT, REL_SETTLE, REL_WINDOW, judgeRelations, relSettled } from '../demo/smoke-rel-judge.mjs';

/** A frame record as smoke.mjs's page makes it: every `dt` ms until the page would stop (settled + 3 s, else 20 s). */
function record(place, lay = () => 'panel@0,400,375,667', dt = 16.7) {
  const out = []; let kAt = 0, settled = null;
  for (let t = 0; settled !== null ? t - settled < REL_WINDOW : t < REL_LIMIT; t += dt) {
    const k = place(t);
    if (out.length && out.at(-1).k !== k) kAt = t;
    out.push({ t, k, lay: lay(t) });
    if (settled === null && t - kAt >= REL_SETTLE) settled = t;
  }
  return { out, settled };
}
const A = '100,220', B = '100,320';

test('#404 judge: a button that stands still passes; the page\'s own settle rule = relSettled', () => {
  const r = record(() => A);
  const j = judgeRelations(r.out);
  assert.equal(j.ok, true); assert.equal(j.settled, r.settled); assert.deepEqual([...j.at], [A]); assert.deepEqual(j.bare, []);
  assert.equal(relSettled(r.out), r.settled);
  assert.deepEqual([REL_SETTLE, REL_WINDOW, REL_LIMIT, REL_EXPLAIN], [1000, 3000, 20_000, 1000], 'the judge\'s times as #404 set them');
});

test('#404 judge: the merge-live-381 bug — A↔B every 200 ms with nothing moving around it — FAILs (it never stands still)', () => {
  const r = record(t => (Math.floor(t / 200) % 2 ? B : A));
  assert.equal(r.settled, null);
  const j = judgeRelations(r.out);
  assert.equal(j.ok, false); assert.equal(j.settled, null);
  assert.ok(j.bare.length > 50, `${j.bare.length} unexplained moves`);
});

test('#404 judge: a slower jitter (every 1.5 s, 2.5 s) also FAILs — it stands still 1 s, then moves with nothing behind it in the 3 s', () => {
  for (const period of [1500, 2500]) {
    const r = record(t => (Math.floor(t / period) % 2 ? B : A));
    const j = judgeRelations(r.out);
    assert.notEqual(j.settled, null, `${period}: it does stand still for 1 s`);
    assert.equal(j.ok, false, `${period} ms jitter passed`);
    assert.ok(j.bare.length >= 1 && /^\d+ ms 100,(220|320)→100,(220|320)$/.test(j.bare[0]), j.bare.join());
  }
});

test('#404 judge: the CI flake it fixed — the first settle 91 ms in, right after the sheet grew — PASSes; a move ≤ 1 s after a change around it is explained', () => {
  // the sheet grows at 40 ms, the button steps aside at 91 ms, then stands still
  const r = record(t => (t < 91 ? A : B), t => (t < 40 ? 'panel@0,400,375,667' : 'panel@0,300,375,667'));
  const j = judgeRelations(r.out);
  assert.equal(j.ok, true, j.bare.join()); assert.ok(j.settled >= 1091);
  // D-merge-queue-1-1 as CI saw it: the sheet grew just BEFORE the record began (nothing around it changes in the record),
  // the button steps aside 91 ms in, then stands still — not judged, since the 3 s start only once it has stood still 1 s
  const r0 = record(t => (t < 91 ? A : B));
  const j0 = judgeRelations(r0.out);
  assert.equal(j0.ok, true, `the first settle counted: ${j0.bare.join()}`); assert.ok(j0.settled >= 1091);
  // the travelers' list placed at 2.0 s after the settle, the button steps aside 300 ms later: explained
  const s = 1100, r2 = record(t => (t < s + 2300 ? A : B), t => (t < s + 2000 ? 'x' : 'x;demo-trav-list@1,2,3,4'));
  assert.equal(judgeRelations(r2.out).ok, true);
  // …but 1.2 s later it is not
  const r3 = record(t => (t < s + 2700 ? A : B), t => (t < s + 1500 ? 'x' : 'x;demo-trav-list@1,2,3,4'));
  const j3 = judgeRelations(r3.out);
  assert.equal(j3.ok, false); assert.equal(j3.bare.length, 1);
});

test('#404 judge: hidden all the time, or too few frames, is not a pass of the steadiness check', () => {
  assert.equal(judgeRelations(record(() => 'unplaced').out).ok, false);
  const short = record(() => A).out.slice(0, 10);
  assert.equal(judgeRelations(short).ok, false);
});

test('#404: smoke.mjs judges with smoke-rel-judge.mjs, its page records with the same times, and a settle mismatch is a problem', () => {
  const src = readFileSync(new URL('../demo/smoke.mjs', import.meta.url), 'utf8');
  assert.match(src, /import \{ REL_LIMIT, REL_SETTLE, REL_WINDOW, judgeRelations \} from '\.\/smoke-rel-judge\.mjs';/);
  assert.match(src, /const SETTLE = REL_SETTLE, WINDOW = REL_WINDOW, LIMIT = REL_LIMIT;/);
  assert.match(src, /const \{ ok: steady, settled, rec, at, hid, bare \} = judgeRelations\(all\.out, \{ settle: SETTLE \}\);/);
  assert.match(src, /if \(settled !== all\.settled\) problems\.push\(/);
  assert.match(src, /check\(steady, `\$\{step\}: the Relations button never moves or hides unless something around it moved/);
  // no second, inline judge left beside it
  assert.doesNotMatch(src, /x\.t - layAt > 1000/);
});
