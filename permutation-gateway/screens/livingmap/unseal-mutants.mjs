// Living map (workstream 07): do the tests of the wait ring and of a seal's opening catch a rewrite of what they hold?
//
// The independent check of 2026-11-23 put 55 rewrites of the living map's painters to the two test files and found 24
// that passed (UNSEAL.ja.md, chapter 10). The owner had five kinds of them held — the ring's colour, its widths, its
// beat, the tile the landing ring opens on, and that only the viewer's own waiting host has the ring — together with
// the two things mended that day: the dashes of the ring's track keep their places, and with effects off the seal
// that lay is taken off as the opened one is shown. This puts the rewrites below, of those seven kinds, to the same
// two files:
//   web-frontier-living-seal.test.mjs      three pure modules (in the key-free CI job): "CI" below
//   web-frontier-living-opening.test.mjs   the painters and the moments (it reads the page's modules, and is outside
//                                          that job): "opening" below
// Each rewrite is made IN MEMORY by the loader hook of feed-mutants (feed-mutants-load.mjs: FEED_MUTANT_FILE, _FIND,
// _PUT); no file is changed. A rewrite whose text is not in its file exactly once is STALE and is not run (the hook
// would throw, and a test file that cannot be loaded is not a test that failed).
// Not rewritten here: living/index.mjs (it holds the board by the two moments an opening gives; no test loads it),
// and the other kinds of rewrite that check found to pass (the caption's seconds, the wax of the breaking seal, the
// spark's way, the order of the ground's marks, the ring's size where hosts are flags, …).
//
//   node --import ./permutation-gateway/screens/codex/no-key-node.mjs permutation-gateway/screens/livingmap/unseal-mutants.mjs [words]
//   (from the worktree's root; `words`: only the rewrites whose kind or description has every one of them)
// Prints one line a rewrite — CAUGHT (and by which file), MISSED, STALE, or NO PROGRAM (the rewrite does not load) —
// with the first test that failed. Exit 0 when every chosen rewrite is caught; 1 when one is missed, stale or no
// program; 2 when the two files do not pass as they stand.
//
// Keys: the tests are run under the guard that refuses key operations (screens/codex/no-key-node.mjs), as always.
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const here = path.dirname(fileURLToPath(import.meta.url)), root = path.resolve(here, '../../..');
const FRONTIER = 'permutation-server/web/frontier/';
const TESTS = [['CI', 'permutation-gateway/test/web-frontier-living-seal.test.mjs'], ['opening', 'permutation-gateway/test/web-frontier-living-opening.test.mjs']];
const GUARD = './permutation-gateway/screens/codex/no-key-node.mjs', HOOK = './permutation-gateway/screens/livingmap/feed-mutants-hook.mjs';
const PA = 'living/paint.mjs', MO = 'living/moments.mjs', RI = 'living/rings.mjs';

// [the kind, the module of web/frontier, what the rewrite does, the exact text it replaces, the replacement]
const BEAT = "(ring.share >= 1 && st.mode === 'full' ? 0.5 + 0.5 * Math.sin(st.t * 2.6) : 1)", WHEN = "ring.share >= 1 && st.mode === 'full' ?";
const GOLD = 'tone(YOURS.gold, -0.34 * (1 - beat))', LANDS = 'landingRing(engine, { at: to, colour, light, delay: lands, seed })';
const GOES = 'const goes = delay + (piece ? OPENING.over : 0);', NO_RING = 'return { lands: goes, goes };', OWN = "if (a.kind !== 'pending') continue;";
const MUTANTS = [
  // ---- the ring's colour
  ['colour', PA, 'the ring is cream (the page\'s own ring round an own host\'s base), not the viewer\'s gold', GOLD, "tone('#f3d58a', -0.34 * (1 - beat))"],
  ['colour', PA, 'its keyline is white, not dark', '[[YOURS.key, WAIT_RING.key],', "[['#ffffff', WAIT_RING.key],"],
  ['colour', PA, 'what is still to come is gold too', "ctx.strokeStyle = 'rgba(20,14,6,.5)'; ctx.lineWidth = WAIT_RING.track * k;", 'ctx.strokeStyle = YOURS.gold; ctx.lineWidth = WAIT_RING.track * k;'],
  // ---- its widths
  ['width', PA, 'gold and keyline three times as wide', 'ctx.strokeStyle = colour; ctx.lineWidth = w * k;', 'ctx.strokeStyle = colour; ctx.lineWidth = 3 * w * k;'],
  ['width', RI, 'gold 6 px on a keyline of 9 px', 'key: 5.6, gold: 3.4', 'key: 9, gold: 6'],
  ['width', RI, 'the track as wide as the gold, its dashes twice as long', 'track: 2.2, dash: 4', 'track: 3.4, dash: 8'],
  ['width', PA, 'the widths are of the map, not of the screen (they grow with the zoom)', 'strokeWait(ctx, ring, st.px, waitBeat(ring, st));', 'strokeWait(ctx, ring, 1, waitBeat(ring, st));'],
  // ---- its beat
  ['beat', PA, 'a whole ring never beats', BEAT, '(1)'],
  ['beat', PA, 'a whole ring is at its darkest for ever', BEAT, "(ring.share >= 1 && st.mode === 'full' ? 0 : 1)"],
  ['beat', PA, 'a whole ring beats with motion reduced too', WHEN, 'ring.share >= 1 ?'],
  ['beat', PA, 'a ring that still fills beats too', WHEN, "st.mode === 'full' ?"],
  ['beat', PA, 'the beat is of the ring\'s opacity as well (the ground shows through)', 'if (arcs.done) for (const [colour, w] of', 'ctx.globalAlpha = 0.5 + 0.5 * beat; if (arcs.done) for (const [colour, w] of'],
  ['beat', PA, 'a whole ring is recorded as not whole (the page then asks no frames for its beat)', "part: 'wait', share: ring.share, stage: a.stage", "part: 'wait', share: Math.min(0.99, ring.share), stage: a.stage"],
  // ---- the tile the landing ring opens on
  ['tile', MO, 'the landing ring opens on the tile the host LEFT', LANDS, 'landingRing(engine, { at: from, colour, light, delay: lands, seed })'],
  ['tile', MO, 'the landing ring opens a hex radius beside the tile', LANDS, 'landingRing(engine, { at: { x: to.x + RADIUS, y: to.y }, colour, light, delay: lands, seed })'],
  ['tile', MO, 'the landing ring is a tenth as wide as the tile', 'R = RADIUS * OPENING.reach;', 'R = RADIUS * OPENING.reach * 0.1;'],
  // ---- only the viewer's own host that waits
  ['own', PA, 'another nation\'s host that has arrived has the gold ring too', OWN, "if (a.kind !== 'pending' && a.kind !== 'landed') continue;"],
  ['own', PA, 'whatever of the cast has a place has the ring', OWN, 'if (!a.place) continue;'],
  // ---- mended 2026-11-23: the dashes keep their places
  ['dashes', PA, 'the track is drawn from the filling\'s end again (its dashes creep with the filling)', 'arc(arcs.track, true);', 'arc(arcs.track);'],
  ['dashes', PA, 'the dash pattern is shifted by the clock', 'ctx.lineDashOffset = 0;', 'ctx.lineDashOffset = k * 4 * beat;'],
  // ---- mended 2026-11-23: effects off, the seal that lay goes as the opened one is shown
  ['effects off', MO, 'the opened seal at `delay`, the seal that lay 0.07 s more (both are drawn, as until that day)', NO_RING, 'return { lands: delay, goes: delay + OPENING.over };'],
  ['effects off', MO, 'the seal that lay is left as if a piece broke it, whatever the engine added', GOES, 'const goes = delay + OPENING.over;'],
  ['effects off', MO, 'the opened seal is kept back until the break (the host is nowhere meanwhile)', NO_RING, 'return { lands: goes + OPENING.break, goes };'],
  ['effects off', MO, 'with a piece too the seal that lay goes at `delay` (a picture without it before the piece draws)', GOES, 'const goes = delay;'],
].map(([kind, file, name, find, put]) => ({ kind, file, name, find, put }));

/** Run one test file, with rewrite `m` (none: the files as they stand): which tests failed, and whether it loaded. */
function run(test, m = null) {
  const env = { ...process.env };
  for (const k of ['FEED_MUTANT_FILE', 'FEED_MUTANT_FIND', 'FEED_MUTANT_PUT', 'FEED_MUTANT_AT', 'FEED_MUTANT_REV']) delete env[k];
  if (m) Object.assign(env, { FEED_MUTANT_FILE: m.file, FEED_MUTANT_FIND: JSON.stringify(m.find), FEED_MUTANT_PUT: JSON.stringify(m.put) });
  const r = spawnSync(process.execPath, ['--import', GUARD, ...(m ? ['--import', HOOK] : []), '--test', test], { cwd: root, env, encoding: 'utf8', maxBuffer: 1 << 26 });
  const out = `${r.stdout ?? ''}\n${r.stderr ?? ''}`;
  return { ok: r.status === 0, failed: [...out.matchAll(/^\s*not ok \d+ - (.*)$/gm)].map(x => x[1]), broken: /SyntaxError|ReferenceError|ERR_MODULE_NOT_FOUND|feed-mutants:/.test(out) };
}

const words = process.argv.slice(2).map(w => w.toLowerCase());
const chosen = MUTANTS.filter(m => words.every(w => `${m.kind} ${m.name}`.toLowerCase().includes(w)));
for (const [label, test] of TESTS) {
  const base = run(test);
  if (!base.ok) { console.log(`the ${label} file does not pass as it stands: ${base.failed.join(' | ') || 'it did not run'}`); process.exit(2); }
}
console.log(`the two files pass as they stand; ${chosen.length} rewrite(s) of ${MUTANTS.length}`);
let bad = 0;
chosen.forEach((m, i) => {
  const src = readFileSync(path.join(root, FRONTIER, m.file), 'utf8'), n = src.split(m.find).length - 1;
  let verdict, first = '';
  if (n !== 1) { verdict = `STALE (its text is in the file ${n} times)`; bad++; }
  else {
    const got = TESTS.map(([label, test]) => ({ label, ...run(test, m) }));
    const by = got.filter(g => !g.ok);
    if (by.some(g => g.broken)) { verdict = 'NO PROGRAM'; bad++; }
    else if (by.length) { verdict = `CAUGHT by ${by.map(g => g.label).join(' + ')}`; first = by[0].failed[0] ?? ''; }
    else { verdict = 'MISSED'; bad++; }
  }
  console.log(`${String(i + 1).padStart(2)} ${verdict.padEnd(22)} [${m.kind}] ${m.file.slice('living/'.length)}: ${m.name}${first ? `  — ${first.slice(0, 64)}` : ''}`);
});
console.log(bad ? `${bad} of ${chosen.length} not caught` : `all ${chosen.length} caught`);
process.exit(bad ? 1 : 0);
