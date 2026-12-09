// Living map (workstream 07): do the tests of the wait ring and of a seal's opening catch a rewrite of what they hold?
//
// Independent checks (2026-11-22, and seven times on 2026-11-23) put rewrites of the living map's painters, of its
// moments and of living/index.mjs to the tests, and each found some that every test passed (UNSEAL.ja.md, chapter
// 10). This puts the rewrites below to the four test files that hold these parts now: the ones of the checks of
// 2026-11-23 before its afternoon that passed every test when they were made (25 of the one at noon, 14 of the one
// that morning), the 24 the implementer had chosen before and more of the same kinds — some in the implementer's
// own words —, 58 of the 93 the check of that afternoon wrote (the 53 that passed every test it ran then, and five
// more), the 35 its re-check wrote after the tests had been mended for those (29 of them passed all four files
// then), the 22 its third pass wrote after the tests had been mended again (20 of the 22 passed then; one of
// them, T08, was kept in NOT_HELD until the fifth round), the one its fourth look wrote (it passed then), and —
// the fifth round, late on 2026-11-23 — 48 the implementer wrote for what that fourth look said no test read (the
// boxes of the other figures, a line that has to stand away with its thin line, how high a line hangs), the 59
// another reviewer wrote after those (58 of them passed all four files then), the 20 its re-check wrote after
// the tests had been mended for the 59 (all 20 passed then), and — 2026-11-24, with the mending of the page's
// defect that reviewer had found — nine the implementer wrote for the lines of that mending, and 17 of the 25
// another reviewer wrote when it checked that mending (18 of the 25 passed all four files then; two more of those,
// with nothing for a player to see, are in NOT_HELD — the 17th here, R17, was there until 2026-12-08), and —
// 2026-12-08, with the mending of what the check of unit 4 (the join) found — 22 the implementer wrote for the lines
// of that mending ([U01]–[U22]; two more, [U23] and [U24], are in NOT_HELD), eight with the second round of that
// check ([U25]–[U32]: seven of its own — its M1, M2, M3, M3b and M4, each of which passed every test then, M4 here
// in three parts — and [U27], the implementer's), and three the implementer wrote for what its third round said no
// test read ([U33] and [U35]: an order, or a landing, heard of again; [U34]: the smoke's rule, one of the seams the
// stop of an old handle could give back unseen), and — 2026-12-08 too, with unit 5 (the reserve's footing: 938) — six
// the implementer wrote for the three lines that unit gave living/index.mjs ([U36]–[U41]; the board's test missed one
// of them, [U38], until it had pictures at zooms other than its world's own — from close at first; since that unit's
// own look at the demo, from 0.6, where the map does not draw the living map's own character), two of the second
// check of that unit ([U42], [U43]: each passed every test then), and five of its third ([U44]–[U48], 2026-12-09:
// each passed every test then), and — 2026-12-09 too, with unit 6 (the recruits of an order of this browser's own
// walked in by the living map, not by the page's stage: 968) — eleven the implementer wrote for the lines that unit
// gave living/index.mjs ([U49]–[U59]), three of the first round of its check ([U60]–[U62]: each passed every test
// then), seven of its second ([U63]–[U69]: six of them so too, and [U69] caught then by the fog's test alone, by
// chance) and two of its third ([U70], [U71]: each passed every test then), and two more of the second round, said
// then to change nothing a player sees and kept in NOT_HELD until the third round found what they change ([U72],
// [U73]). With unit 6, five of unit 4's
// are no longer run — what they rewrote, the
// landings the stage's recruits were told by, is gone: [U07], [U08], [U13], [U14], [U35] (their record is where they
// stood) —, and eight are written anew for the same rules in the lines of now ([U01], [U02], [U06], [U09], [U10],
// [U26], [U27], and [U37] of unit 5; the words of six more say what they do now: [U25], [U33], [U04], [U11], [U12],
// [U15]):
//   web-frontier-living-seal.test.mjs            three pure modules (in the key-free CI job): "CI" below
//   web-frontier-living-actors.test.mjs          the cast: which records make which actors, and what is told of a
//                                                host only where the viewer sees (in that job too): "cast"
//   web-frontier-living-opening.test.mjs         the painters and the moments, called as the page calls them (it
//                                                reads the page's modules: in that job where node-key-reviewed.txt
//                                                has it): "opening"
//   web-frontier-living-opening-board.test.mjs   living/index.mjs itself, on a map made for the test (so too): "board"
// Each rewrite is made IN MEMORY by the loader hook of feed-mutants (feed-mutants-load.mjs: FEED_MUTANT_FILE, _FIND,
// _PUT); no file is changed. A rewrite whose text is not in its file exactly once is STALE and is not run.
//
// What the verdicts mean:
//   CAUGHT      at least one test failed, every failure is a failed ASSERTION of a named test (the runner's own
//               words for it: code ERR_ASSERTION, name AssertionError), every file ran all of its tests, and the
//               page warned of nothing it had caught: a test says something the rewrite makes untrue.
//   MISSED      every test of every file ran and passed.
//   NO VERDICT  the run says nothing of what the tests hold: a test file did not load; a test failed by something
//               that is no assertion (the rewrite throws where the tests call it); a file ran fewer tests than it
//               has (it ended early, whatever its exit code); a file did not end in time; or the page itself caught
//               a throw and warned of it — the effects engine and the living map catch what their painters throw
//               ("fx painter:", "fx:", "living map:") and go on with nothing painted, which a test then misses by an
//               assertion without the rewrite being a program one could mean.
//               (A first version called a rewrite CAUGHT when what it threw at load was a TypeError, a RangeError or
//               a plain Error — the check of 2026-11-23 at noon, its seventh finding; a second did so for a throw
//               the page swallowed, for an error that carried the word ERR_ASSERTION, and called a file that ended
//               with exit code 0 before a test had run MISSED — the check of that afternoon; a third believed a
//               line "# tests N" that a module printed before it ended the run — its re-check: the runner's own
//               count is its last such line.)
//   STALE       the text to replace is not in the file exactly once.
// What the tool does NOT see (the re-check and the third pass of 2026-11-23):
//   - a throw the page swallows WITHOUT a word. The living map has several `try` whose `catch` says nothing: where
//     living/index.mjs asks the page for the name of the tile a host arrived on, where living/facts.mjs asks the
//     survey, where it reads the map's people — and, by the third pass's reading, more of the same kind in both
//     files. A rewrite that throws in one of them leaves the line without a place, the tile out of sight, the cast
//     without its people, and is judged by what the tests see of that — CAUGHT, though it is no program one could
//     mean;
//   - the other way round, a rewrite that IS such a program and whose run prints a line that begins "living map:",
//     "fx:" or "fx painter:" is NO VERDICT: where it cannot tell, the tool says so rather than CAUGHT.
// The list is the implementer's and the checks': what it says is that THESE rewrites are caught, not that every
// rewrite is. A check of the tests brings its own — each of the nine so far found rewrites that passed (the
// eighth, 58 of 59, and 20 of 20 when it looked again at the mending: it looked where none had looked before;
// the ninth, of the mending of 2026-11-24, 18 of 25).
// And it is a list of rewrites of the tests' SUBJECT: it does not find a defect the page has as it stands. The
// fifth round's check found one by reading and by a run of its own — a host that marches a second time in one
// page had no opening played (UNSEAL.ja.md chapter 12, number 28) —, which no rewrite here was. It was mended on
// 2026-11-24 (UNSEAL.ja.md 6-13), and nine rewrites of the lines that mending wrote are near the end of the list —
// the implementer's own; [Y01] is the defect itself, put back. The check of that mending brought 25 of its own,
// and 18 of them passed: what is said above of every check held of this one too. The tests were mended for
// those ([Z01]–[Z16]), and THAT mending has had no independent look. The mending of what the check of unit 4 found
// ([U01]–[U24], 2026-12-08: the implementer's rewrites of the lines it wrote) had its second round: five rewrites
// that round wrote passed every test, and the tests were mended for them ([U25]–[U32]). Its third round looked at
// that mending and named what the tests still did not read; they were mended for that too ([U33]–[U35]) — a mending
// that has had no independent look: three rounds are all a unit's check is given. The six of unit 5 ([U36]–[U41])
// are the implementer's, written before that unit's check ([U38]'s name written again after the check's first round,
// when the implementer's own look at the demo changed what the zoom is asked for). Its second round wrote two of that
// line that passed every test ([U42], [U43]), and the board's test was mended for them. The mending of that round
// changed the line of the tags that two rewrites of the fifth check replaced, and left the text of a third in the file
// twice: [W16] and [W17] rewrite now from where every line is said, and [V14]'s text is given with the line after it
// (the fourth run of the tools on unit 5's tree found the three STALE). Its third round wrote five of the lines that
// hand the map's figures to the painters of the reserve's row and to the recruit's walk that passed every test
// ([U44]–[U48]), and the board's test was mended for them — a mending that has had no independent look: three rounds
// are all a unit's check is given. The eleven of unit 6 ([U49]–[U59]) are the implementer's, written before that
// unit's check, as are the rows of unit 4 written anew for it; the first round of that check wrote three that passed
// every test ([U60]–[U62]: a look before the order's word, another order still waiting at the village, the page
// hidden as the order lands), and the board's test was mended for them; its second round wrote seven more that the
// four files here passed ([U63]–[U69]: an order at another village on its way as this one lands; a look before the
// word of the page hidden, of a board with no tiles, from afar; a record read late on its order's way, and no word;
// the stage's seam of a living map put back on, and from afar), and the board's test was mended for them too. Its
// third round wrote two more that passed ([U70], [U71]: a look before the word at a board that holds tiles but not the
// village's — the map moved far from it), and found that two of the second round's in NOT_HELD change what a player
// sees ([U72], [U73]: such a look between two words of orders at the village loses the record); the board's test was
// mended for them — a mending that has had no independent look: three rounds are all a unit's check is given.
//
//   node --import ./permutation-gateway/screens/codex/no-key-node.mjs permutation-gateway/screens/livingmap/unseal-mutants.mjs [words]
//   node --import ./permutation-gateway/screens/codex/no-key-node.mjs permutation-gateway/screens/livingmap/unseal-mutants.mjs --self
//   node --import ./permutation-gateway/screens/codex/no-key-node.mjs permutation-gateway/screens/livingmap/unseal-mutants.mjs --not-held
//   (from the worktree's root; `words`: only the rewrites whose kind, file or description has every one of them;
//   `--self`: instead of the list, the rewrites of NO_VERDICTS below — what is no program, what throws, what the
//   page swallows, what ends early, what never ends — to see that none of them is called CAUGHT or MISSED, and one
//   real rewrite, to see that it is CAUGHT; `--not-held`: the rewrites of NOT_HELD below — ones a check brought that
//   the tests do not catch, each with why it is left so — to see that each still passes every test)
// Prints one line a rewrite with its verdict, the files that failed and the first test that did. Exit 0 when every
// chosen rewrite is CAUGHT (`--self`: when the tool tells them apart; `--not-held`: when each is MISSED, as
// recorded); 1 when one is MISSED, STALE or NO VERDICT (`--not-held`: when one is anything but MISSED); 2 when the
// four files do not pass as they stand; 3 when the words choose no rewrite at all.
// A test file is given `CAP` seconds; the four are run at once for each rewrite. A run that does not end in its
// seconds is stopped with every process it started (until 2026-11-23 only the runner was stopped, and the test's own
// process of a rewrite that never ends was left spinning: `run`, below). Each run is started through run-group.mjs,
// which ends the run's processes when this tool is gone (what can still be left then is said in that file's head).
//
// Keys: the tests are run under the guard that refuses key operations (screens/codex/no-key-node.mjs), as always.
import { spawn } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const here = path.dirname(fileURLToPath(import.meta.url)), root = path.resolve(here, '../../..');
const FRONTIER = 'permutation-server/web/frontier/';
const TESTS = [['CI', 'permutation-gateway/test/web-frontier-living-seal.test.mjs'], ['cast', 'permutation-gateway/test/web-frontier-living-actors.test.mjs'], ['opening', 'permutation-gateway/test/web-frontier-living-opening.test.mjs'], ['board', 'permutation-gateway/test/web-frontier-living-opening-board.test.mjs']];
const GUARD = './permutation-gateway/screens/codex/no-key-node.mjs', HOOK = './permutation-gateway/screens/livingmap/feed-mutants-hook.mjs', GROUP = './permutation-gateway/screens/livingmap/run-group.mjs';
const PA = 'living/paint.mjs', MO = 'living/moments.mjs', RI = 'living/rings.mjs', IX = 'living/index.mjs', AC = 'living/actors.mjs', FA = 'living/facts.mjs';
/** A test file is given this many seconds (alone, on a quiet machine, each takes one or two). */
const CAP = 180;

// [the kind, the module of web/frontier, what the rewrite does, the exact text it replaces, the replacement]
const BEAT = "(ring.share >= 1 && st.mode === 'full' ? 0.5 + 0.5 * Math.sin(st.t * 2.6) : 1)", WHEN = "ring.share >= 1 && st.mode === 'full' ?";
const GOLD = 'tone(YOURS.gold, -0.34 * (1 - beat))', LANDS = 'landingRing(engine, { at: to, colour, light, delay: lands, seed })';
const GOES = 'const goes = delay + (piece ? OPENING.over : 0);', NO_RING = 'return { lands: goes, goes };', OWN = "if (a.kind !== 'pending') continue;";
const KEYLINE = '[[YOURS.key, WAIT_RING.key],', LINE = 'ctx.strokeStyle = colour; ctx.lineWidth = w * k;', CAPS = "ctx.lineJoin = 'round'; ctx.lineCap = 'butt';";
const TRACK = "ctx.strokeStyle = 'rgba(20,14,6,.5)'; ctx.lineWidth = WAIT_RING.track * k;", DASH = 'ctx.setLineDash?.([WAIT_RING.dash * k, WAIT_RING.dash * k]);';
const PATH = 'back ? a1 : a0, back ? a0 : a1, back); ctx.stroke(); };', OVER = 'ringOut: 0.8, over: 0.07 });', RING_AT = "const t = s.t, k = s.px, full = s.mode === 'full', R = RADIUS * OPENING.reach;";
const RIPPLE = "engine.play('ripple', { p: o.to.p, q: o.to.q, tile: o.to.tile,", WAIT_LOOP = `    ${OWN}\n    const ring = waitRingOf(a, tokens);`;
const CAPTION = "openingWords(o, to ? where : '', yours)", RING_SAVE = 'ctx.save();\n    ctx.globalAlpha = o * 0.16;', TAG = 'const box = paintBellTag(g, s.x, s.y, t.text, {';
// (the texts the fifth check's rewrites replace, as its own list names them)
const SE = 'living/seal.mjs', W_BOX = 'const box = (x, y, h, w = h * 0.6) => { const k = rowScale(g, x, y);', W_BOXES = 'for (const b of figureBoxes(shown, { tiles, zoom: v.zoom, g, tokens })) pass?.block?.(';
const W_PASS = 'const pass = (kept && kept.z === v.zoom ? kept.pass : null) ?? map.labelPass?.(v.zoom, true) ?? null;';
// (W_FULL_R: the line of tagsOf that says from where every line of the cast is said. The fifth check's list named the
// line that returned no line at all short of PEOPLE_FULL_R; the mending of unit 5's second check says the reserve's
// line alone at the gateway from PEOPLE_MIN_R, and its two rewrites, [W16] and [W17], rewrite this line now)
const W_FULL_R = 'const full = RADIUS * zoom >= PEOPLE_FULL_R;';
const W_LEAD = "g.lineCap = 'round';\n          g.strokeStyle = 'rgba(14,22,20,.7)';", W_TAGS_OF = 'centre: { x: v.x, y: v.y }, tokens, bell:';
const W_PLAY = 'playOpening(engine, o, { delay, trace: traceOn, spot, where, yours })', W_WENT = 'facts.due.find(x => String(x.host) === o.host)?.opened';
const W_GRACE = 'export const SEAL_GRACE = 0.25;', W_KEY = "export const SEAL_KEY = Object.freeze({ colour: 'rgba(23,16,6,.92)', share: 0.13, px: 1.5 });";
const W_OPENED = 'return { ...d, ...waitOf(Number(d.arriveBell)), standing: shown.has(String(d.host)),';
// (and of its re-check's: `X_EACH` goes through every tile a REVEAL record of the public log names — in the viewer's
// sight or not —, as `c`, its middle in world px; the other two are the lines of living/actors.mjs that ask the
// viewer's sight of the place a host left)
const X_EACH = "for (const x of fs.chronicle ?? []) { const r = x?.record ?? x; if (r?.name !== 'REVEAL') continue; const h = tileHex(Number(r.p), Number(r.q), Number(r.tile)), c = h ? project(h.q, h.r) : null;";
// (the texts of living/actors.mjs as unit 3a's mending left them, 2026-12-02: the survey is asked through `sees` — a
// number at "in sight" or above —, a place is `isPlace`, and an actor is put in the cast by `add`, one a name)
const X_ROAD = 'if (!isPlace(d.p, d.q, d.tile) || !sees(d.p, d.q, d.tile)) continue;\n    add(seal(d, false));', X_DUE = 'if (!isPlace(d.p, d.q, d.tile) || !sees(d.p, d.q, d.tile)) continue;\n    add(seal(d, true));';
// (the opening's own place in sight, the opened seal's place in sight; and a survey's answer as a number, where a
// rewrite asks it at another level than "in sight": none where no survey is handed in)
const OPEN_FROM = 'if (mine.has(k) || !isPlace(d.p, d.q, d.tile) || !sees(d.p, d.q, d.tile)) continue;', LANDED_AT = 'if (!isPlace(o.p, o.q, o.tile) || !sees(o.p, o.q, o.tile)) continue;';
const LEVEL_TO = (or = 0) => `(typeof facts.sight === 'function' ? facts.sight(o.p, o.q, o.tile) : ${or})`;
// (the mending of 2026-11-24 — what the page remembers of an opening is the march, not the host: the lines it wrote)
const SEAL_LAY = 'sealAt.set(d.id, { x: d.tx, y: d.ty, r: d.r, bell: Number(sealWas.get(d.id)?.arriveBell) });';
const Y_ONCE = 'once = `${k}|${Number(d.arriveBell)}`;', Y_SPOT = 'spot = lay && lay.bell === o.bell ? lay : null,';
// (the check of that mending: the texts its rewrites take, and the two tests it built them on — "an earlier march of
// this host is remembered", in the rule and in the page)
const Z_SEEN = `seen.add(once);\n    ${OPEN_FROM}`, Z_THERE = 'const there = isPlace(o.p, o.q, o.tile) && sees(o.p, o.q, o.tile);';
const Z_LAY_BELL = 'bell: Number(sealWas.get(d.id)?.arriveBell) });', Z_CAP = 'if (openedSeen.size > 512) openedSeen.delete(openedSeen.values().next().value);';
const Z_DID = 'const did = late || hidden() ? false : playOpening(engine, o,';
const Z_EARLIER = '[...seen].some(s => s !== once && s.startsWith(`${k}|`))', Z_LATER = '[...openedSeen].some(s => s !== `${o.host}|${o.bell}` && s.startsWith(`${o.host}|`))';
const MUTANTS = [
  // ---- the ring's colour
  ['colour', PA, 'the ring is cream (the page\'s own ring round an own host\'s base), not the viewer\'s gold', GOLD, "tone('#f3d58a', -0.34 * (1 - beat))"],
  ['colour', PA, 'the gold a shade off, written into the painter (#ffd040)', GOLD, "tone('#ffd040', -0.34 * (1 - beat))"],
  ['colour', PA, 'its keyline is white, not dark', KEYLINE, "[['#ffffff', WAIT_RING.key],"],
  ['colour', PA, 'its keyline is the track\'s half-clear dark', KEYLINE, "[['rgba(20,14,6,.5)', WAIT_RING.key],"],
  ['colour', PA, 'what is still to come is gold too', TRACK, 'ctx.strokeStyle = YOURS.gold; ctx.lineWidth = WAIT_RING.track * k;'],
  ['colour', PA, 'the track nearly solid (.5 → .9)', TRACK, "ctx.strokeStyle = 'rgba(20,14,6,.9)'; ctx.lineWidth = WAIT_RING.track * k;"],
  ['colour', PA, 'the round end of the gold is dark', 'if (arcs.head !== null) { ctx.fillStyle = colour;', 'if (arcs.head !== null) { ctx.fillStyle = YOURS.key;'],
  ['colour', PA, 'the ring is painted UNDER what is on the canvas (destination-over: on the land it is not seen)', CAPS, `${CAPS} ctx.globalCompositeOperation = 'destination-over';`],
  ['colour', PA, 'the ring is painted grey (a canvas filter)', CAPS, `${CAPS} ctx.filter = 'grayscale(1)';`],
  ['colour', PA, 'the ring is painted half clear (an opacity over all of it)', CAPS, `${CAPS} ctx.globalAlpha = 0.5;`],
  // ---- its widths, its ends
  ['width', PA, 'gold and keyline three times as wide', LINE, 'ctx.strokeStyle = colour; ctx.lineWidth = 3 * w * k;'],
  ['width', PA, 'the keyline alone twice as wide', KEYLINE, '[[YOURS.key, WAIT_RING.key * 2],'],
  ['width', PA, 'a WHOLE ring is drawn at half its widths', LINE, 'ctx.strokeStyle = colour; ctx.lineWidth = w * k * (arcs.track ? 1 : 0.5);'],
  ['width', RI, 'gold 6 px on a keyline of 9 px', 'key: 5.6, gold: 3.4', 'key: 9, gold: 6'],
  ['width', RI, 'the track as wide as the gold, its dashes twice as long', 'track: 2.2, dash: 4', 'track: 3.4, dash: 8'],
  ['width', PA, 'the widths are of the map, not of the screen (they grow with the zoom)', 'strokeWait(ctx, ring, st.px, waitBeat(ring, st));', 'strokeWait(ctx, ring, 1, waitBeat(ring, st));'],
  ['width', PA, 'every line of the ring with round ends (dashes of 4 px of a line 2.2 px wide nearly close up; the gold runs past the filling\'s end)', DASH, `ctx.lineCap = 'round'; ${DASH}`],
  ['width', PA, 'the gaps of the track twice its dashes', DASH, 'ctx.setLineDash?.([WAIT_RING.dash * k, WAIT_RING.dash * k * 2]);'],
  ['width', PA, 'the round end three times as large', '(w / 2) * k, 0, Math.PI * 2); ctx.fill(); }', '(w * 1.5) * k, 0, Math.PI * 2); ctx.fill(); }'],
  ['width', PA, 'the round end is drawn in the middle of the ring', 'ctx.arc(ring.cx + Math.cos(arcs.head) * ring.rx, ring.cy + Math.sin(arcs.head) * ring.ry, (w / 2) * k, 0, Math.PI * 2)', 'ctx.arc(ring.cx, ring.cy, (w / 2) * k, 0, Math.PI * 2)'],
  ['width', PA, 'from farther out (flags) the ring is a third as large', 'const rx = (tok?.size ?? RADIUS * 0.66) * WAIT_RING.reach;', 'const rx = (tok?.size ?? RADIUS * 0.22) * WAIT_RING.reach;'],
  // ---- its beat
  ['beat', PA, 'a whole ring never beats', BEAT, '(1)'],
  ['beat', PA, 'a whole ring is at its darkest for ever', BEAT, "(ring.share >= 1 && st.mode === 'full' ? 0 : 1)"],
  ['beat', PA, 'a whole ring beats with motion reduced too', WHEN, 'ring.share >= 1 ?'],
  ['beat', PA, 'with EFFECTS OFF the whole ring is toned by the clock (any mode but reduced)', WHEN, "ring.share >= 1 && st.mode !== 'reduced' ?"],
  ['beat', PA, 'a ring that still fills beats too', WHEN, "st.mode === 'full' ?"],
  ['beat', PA, 'a ring a hundredth short of whole beats already', WHEN, "ring.share >= 0.99 && st.mode === 'full' ?"],
  ['beat', PA, 'the beat five times as fast (sin 13 t: a flicker)', 'Math.sin(st.t * 2.6) : 1)', 'Math.sin(st.t * 13) : 1)'],
  ['beat', PA, 'the beat a tenth as deep (-0.034: it cannot be seen)', GOLD, 'tone(YOURS.gold, -0.034 * (1 - beat))'],
  ['beat', PA, 'the beat goes toward white, not toward black', GOLD, 'tone(YOURS.gold, 0.34 * (1 - beat))'],
  ['beat', PA, 'at its darkest the gold is gone (clear)', GOLD, "(beat < 0.05 ? 'rgba(0,0,0,0)' : tone(YOURS.gold, -0.34 * (1 - beat)))"],
  ['beat', PA, 'the keyline beats too', KEYLINE, '[[tone(YOURS.key, 0.5 * (1 - beat)), WAIT_RING.key],'],
  ['beat', PA, 'the beat is of the lines\' WIDTH as well (they thin to 0.6 and back)', LINE, 'ctx.strokeStyle = colour; ctx.lineWidth = w * k * (0.6 + 0.4 * beat);'],
  ['beat', PA, 'the beat is of the ring\'s SIZE as well (it swells 8% with each beat)', 'const arcs = ringArcs(ring.share);', 'const arcs = ringArcs(ring.share); ring = { ...ring, rx: ring.rx * (1.08 - 0.08 * beat), ry: ring.ry * (1.08 - 0.08 * beat) };'],
  ['beat', PA, 'the beat is of the ring\'s opacity as well (the ground shows through)', 'if (arcs.done) for (const [colour, w] of', 'ctx.globalAlpha = 0.5 + 0.5 * beat; if (arcs.done) for (const [colour, w] of'],
  ['beat', PA, 'a whole ring is recorded as not whole (the page then asks no frames for its beat)', "part: 'wait', share: ring.share, stage: a.stage", "part: 'wait', share: Math.min(0.99, ring.share), stage: a.stage"],
  ['beat', IX, 'no frames are asked for the beat of a whole wait ring', "((d.part === 'wait' || d.part === 'await') && d.share >= 1)", "(d.part === 'await' && d.share >= 1)"],
  ['beat', IX, 'frames are asked for a ring that still fills too', "((d.part === 'wait' || d.part === 'await') && d.share >= 1)", "(d.part === 'wait' || d.part === 'await')"],
  ['beat', IX, 'frames are asked for the beat with motion reduced too', "&& st.mode === 'full' && !hidden()) again(st);", '&& !hidden()) again(st);'],
  // ---- the tile the landing ring opens on, and the ring itself
  ['tile', MO, 'the landing ring opens on the tile the host LEFT', LANDS, 'landingRing(engine, { at: from, colour, light, delay: lands, seed })'],
  ['tile', MO, 'where the caller says where the seal lay (`spot`: the page does, for a seal its near view has painted) the ring opens THERE', LANDS, 'landingRing(engine, { at: spot ? from : to, colour, light, delay: lands, seed })'],
  ['tile', MO, 'with motion reduced the ring opens on the tile the host left', LANDS, 'landingRing(engine, { at: full ? to : from, colour, light, delay: lands, seed })'],
  ['tile', MO, 'the ring opens on the tile of that NUMBER in the province the host left', LANDS, 'landingRing(engine, { at: placePoint({ p: o.from.p, q: o.from.q, tile: o.to.tile }) ?? to, colour, light, delay: lands, seed })'],
  ['tile', MO, 'the landing ring opens a hex radius beside the tile', LANDS, 'landingRing(engine, { at: { x: to.x + RADIUS, y: to.y }, colour, light, delay: lands, seed })'],
  ['tile', MO, 'the ring is centred where the spark ends (0.12 of a radius above the middle)', LANDS, 'landingRing(engine, { at: b, colour, light, delay: lands, seed })'],
  ['tile', MO, 'the landing ring is a tenth as wide as the tile', 'R = RADIUS * OPENING.reach;', 'R = RADIUS * OPENING.reach * 0.1;'],
  ['tile', MO, 'the ring is 1.5 times the tile across', 'R = RADIUS * OPENING.reach;', 'R = RADIUS * OPENING.reach * 1.5;'],
  ['tile', MO, 'the landing ring is drawn with no opacity at all (it is not seen)', 'const o = full ? Math.min(span(t, 0, 0.1),', 'const o = 0, o_was = full ? Math.min(span(t, 0, 0.1),'],
  ['tile', MO, 'the landing ring\'s coloured line is clear (the dark line and the thin light one are left)', 'ctx.globalAlpha = o; ctx.strokeStyle = colour; ctx.lineWidth = 3.4 * k;', 'ctx.globalAlpha = 0; ctx.strokeStyle = colour; ctx.lineWidth = 3.4 * k;'],
  ['tile', MO, 'the ring is drawn only for its first half second', RING_AT, `if (s.t > 0.5) return; ${RING_AT}`],
  ['tile', MO, 'motion reduced: the landing ring opens and swells as with full motion', RING_AT, 'const t = s.t, k = s.px, full = true, R = RADIUS * OPENING.reach;'],
  ['tile', MO, 'the page\'s ripple goes out from the tile the host left', RIPPLE, "engine.play('ripple', { p: o.from.p, q: o.from.q, tile: o.from.tile,"],
  ['tile', MO, 'the page\'s ripple goes out in another province (the same tile number)', RIPPLE, "engine.play('ripple', { p: o.from.p + 1, q: o.from.q, tile: o.to.tile,"],
  // ---- the line, the piece, the spark
  ['line', MO, 'the caption stands 0.4 s instead of 3 s', 'words: 3, gap: 0.14', 'words: 0.4, gap: 0.14'],
  ['line', MO, 'the caption is said at once, before the seal breaks', 'delay: delay + OPENING.break + 0.04, dur: OPENING.words', 'delay, dur: OPENING.words'],
  ['line', MO, 'the caption stands over the tile the host arrived on, not over the place it left', 'const here = { p: at.p, q: at.q, tile: at.tile }, f = o.faction', 'const here = o.to ?? { p: at.p, q: at.q, tile: at.tile }, f = o.faction'],
  ['line', MO, 'the place\'s own labels are not put away under the caption (no hush)', 'engine.hush?.(here, OPENING.words + 0.5, delay);', ''],
  ['line', MO, 'no sound of the opening', "engine.sound?.('shimmer', { delay: delay + OPENING.break, seed });", ''],
  ['line', MO, 'ring, spark and caption in one brown for every nation', "colour = FACTION_FILL[f] ?? '#b07a12'", "colour = '#b07a12'"],
  ['line', MO, 'the seal breaks in grey wax, not its nation\'s', 'faction: Number.isInteger(f) ? f : null, colour, r0', 'faction: null, colour, r0'],
  ['line', MO, 'the seal breaks over the tile\'s middle, wherever it lay', 'const from = spot && Number.isFinite(spot.x) && Number.isFinite(spot.y) ? { x: spot.x, y: spot.y } : placePoint(at);', 'const from = placePoint(at);'],
  ['line', MO, 'the piece begins at the size of a breaking seal, not at the size the seal lay at', 'r0: spot?.r > 0 ? spot.r : OPENING.size / 4, delay, seed', 'r0: OPENING.size, delay, seed'],
  ['line', MO, 'the spark flies to a point beside the broken seal, not to the arrival tile', 'b = { x: to.x, y: to.y - RADIUS * 0.12 }', 'b = { x: from.x + 60, y: from.y - RADIUS * 0.12 }'],
  ['line', MO, 'the spark is added but draws nothing', 'const px = s.px, N = 12, reach = 0.2;', 'return; const px = s.px, N = 12, reach = 0.2;'],
  // ---- only the viewer's own host that waits; the order of the ground's marks
  ['own', PA, 'another nation\'s host that has arrived has the gold ring too', OWN, "if (a.kind !== 'pending' && a.kind !== 'landed') continue;"],
  ['own', PA, 'a host that is FORMING has the wait ring too (over its own ring)', OWN, "if (a.kind !== 'pending' && a.kind !== 'forming') continue;"],
  ['own', PA, 'a BUILDING going up — another nation\'s too — has the ring round its village', OWN, "if (a.kind !== 'pending' && a.kind !== 'build') continue;"],
  ['own', PA, 'a THREAT at the gates puts the ring round the viewer\'s village', OWN, "if (a.kind !== 'pending' && a.kind !== 'threat') continue;"],
  ['own', PA, 'the viewer\'s own sealed march that has arrived (await) has it', OWN, "if (a.kind !== 'pending' && a.kind !== 'await') continue;"],
  ['own', PA, 'a workshop and a reserve have it (round the village)', OWN, "if (!['pending', 'workshop', 'reserve'].includes(a.kind)) continue;"],
  ['own', PA, 'another nation\'s seal over the place its host left has it', OWN, "if (a.kind !== 'pending' && a.kind !== 'seal') continue;"],
  ['own', PA, 'whatever is not the viewer\'s own, and has a place, has it (own === false)', OWN, "if (a.kind !== 'pending' && (a.own !== false || !a.place)) continue;"], // (until 2026-12-08 whatever is not the viewer's own, place or none: since the painters' test of 2026-12-06 hands the ground's painter other nations' actors that have no place, the ring's point was asked of nothing there — map/opening.mjs placePoint threw — and the run gave no verdict, though another test of that file, and the board's, caught it by an assertion)
  ['own', PA, 'whatever of the cast has a place has the ring', OWN, 'if (!a.place) continue;'],
  ['own', PA, 'another nation\'s arrived host has the ring round its opened seal in the VIEWER\'S GOLD (the figures\' painter)', "const colour = FACTION_COLORS[a.faction] ?? '#d8d2c0', k = st.px, rr = s.r * LANDED.ring,", 'const colour = YOURS.gold, k = st.px, rr = s.r * LANDED.ring,'],
  ['own', PA, 'the wait ring is laid under the threat\'s toothed ring and whatever was painted before it', WAIT_LOOP, `    ${OWN}\n    ctx.globalCompositeOperation = 'destination-over';\n    const ring = waitRingOf(a, tokens);`],
  // ---- the dashes keep their places
  ['dashes', PA, 'the track is drawn from the filling\'s end again (its dashes creep with the filling)', 'arc(arcs.track, true);', 'arc(arcs.track);'],
  ['dashes', PA, 'the dash pattern is shifted by one dash (four screen px)', 'ctx.lineDashOffset = 0;', 'ctx.lineDashOffset = k * 4 * beat;'],
  ['dashes', PA, 'the pattern is shifted with the share AFTER the path is made, before it is stroked', PATH, 'back ? a1 : a0, back ? a0 : a1, back); if (back) ctx.lineDashOffset = ring.share * 200 * k; ctx.stroke(); };'],
  ['dashes', PA, 'the line that sets the offset to 0 is left out (what an earlier painter left stays)', 'ctx.lineDashOffset = 0;\n', ''],
  ['dashes', PA, 'the track from the top WITH the clock (it lies over what is filled)', 'arc(arcs.track, true);', 'ctx.beginPath(); ctx.ellipse?.(ring.cx, ring.cy, ring.rx, ring.ry, 0, arcs.track[1], arcs.track[0], false); ctx.stroke();'],
  ['dashes', PA, 'the dashes grow with the share', DASH, 'ctx.setLineDash?.([WAIT_RING.dash * k * (1 + ring.share), WAIT_RING.dash * k * (1 + ring.share)]);'],
  ['dashes', PA, 'the track is turned against the gold (the ellipse\'s rotation 0.3)', 'ctx.ellipse?.(ring.cx, ring.cy, ring.rx, ring.ry, 0, back ? a1 : a0,', 'ctx.ellipse?.(ring.cx, ring.cy, ring.rx, ring.ry, back ? 0.3 : 0, back ? a1 : a0,'],
  ['dashes', RI, 'the ring\'s top turns with the share', 'top = -Math.PI / 2, end = top + TAU * s;', 'top = -Math.PI / 2 + s * 0.2, end = top + TAU * s;'],
  // ---- the two moments an opening gives the board
  ['moments', MO, 'effects off: the opened seal at `delay`, the seal that lay 0.07 s more (both are drawn)', NO_RING, 'return { lands: delay, goes: delay + OPENING.over };'],
  ['moments', MO, 'effects off: the opened seal a millisecond before the seal that lay goes', NO_RING, 'return { lands: goes - 0.001, goes };'],
  ['moments', MO, 'effects off: the opened seal is kept back until the break (the host is nowhere meanwhile)', NO_RING, 'return { lands: goes + OPENING.break, goes };'],
  ['moments', MO, 'the seal that lay is left as if a piece broke it, whatever the engine added', GOES, 'const goes = delay + OPENING.over;'],
  ['moments', MO, 'effects off: the seal that lay is left until the caption is said (goes = delay + break)', GOES, 'const goes = delay + (piece ? OPENING.over : OPENING.break);'],
  ['moments', MO, 'with a piece too the seal that lay goes at `delay` (a picture without it before the piece draws)', GOES, 'const goes = delay;'],
  ['moments', MO, 'out of sight the seal that lay goes at `delay`, piece or none', 'return { lands: null, goes };', 'return { lands: null, goes: delay };'],
  ['moments', MO, 'no `goes` where no spark flies', 'if (!flies) return { lands, goes };', 'if (!flies) return { lands };'],
  ['moments', MO, 'no `goes` where a spark flies', '  return { lands, goes };\n}', '  return { lands };\n}'],
  ['moments', MO, '`over` is a thousandth of a second (the seal that lay goes before a picture of the piece)', OVER, 'ringOut: 0.8, over: 0.001 });'],
  ['moments', MO, '`over` is a tenth of a second', OVER, 'ringOut: 0.8, over: 0.1 });'],
  ['moments', MO, '`over` is as long as the break (0.3)', OVER, 'ringOut: 0.8, over: 0.3 });'],
  // ---- living/index.mjs: what the board shows by those two moments
  ['board', IX, 'the seal that lay is left 70 ms after `goes` (with effects off both are drawn again)', 'until: t0 + did.goes * 1000 }); paintIn(did.goes); }', 'until: t0 + did.goes * 1000 + 70 }); paintIn(did.goes + 0.07); }'],
  ['board', IX, 'the seal that lay is taken off a millisecond early', 'until: t0 + did.goes * 1000 }); paintIn(did.goes); }', 'until: t0 + did.goes * 1000 - 1 }); paintIn(did.goes); }'],
  ['board', IX, 'the opened seal is never kept back (it lies on its tile while the seal it came from has still to break)', 'if (did && did.lands > 0) {', 'if (false) {'],
  ['board', IX, 'the opened seal is kept back a second longer than the opening says', "landing.set(`landed:${o.host}`, t0 + did.lands * 1000);", "landing.set(`landed:${o.host}`, t0 + did.lands * 1000 + 1000);"],
  ['board', IX, 'the seal that lay is never held (gone for the band\'s time, then one breaks out of nothing)', 'if (played && was) {', 'if (false) {'],
  ['board', IX, 'the two holds are counted from two readings of the clock, the second a frame later', "landing.set(`landed:${o.host}`, t0 + did.lands * 1000);", "landing.set(`landed:${o.host}`, t0 + 16 + did.lands * 1000);"],
  ['board', IX, 'the map is not asked to paint again when the seal that lay goes', 'until: t0 + did.goes * 1000 }); paintIn(did.goes); }', 'until: t0 + did.goes * 1000 }); }'],
  ['board', IX, 'the map is not asked to paint again when the opened seal may be shown', 't0 + did.lands * 1000); paintIn(did.lands); }', 't0 + did.lands * 1000); }'],
  ['board', IX, 'the opening is not given where the seal lay (it breaks over the tile\'s middle)', '{ delay, trace: traceOn, spot, where, yours })', '{ delay, trace: traceOn, spot: null, where, yours })'],
  ['board', IX, 'two seals that open in one read break at the same moment', 'delay = wait + i * OPENING.gap;', 'delay = wait;'],
  ['board', IX, 'an opening does not wait for the turn\'s band to go', 'const wait = Math.max(0, TOLL_CLEAR - (wall() - tolledAt) / 1000);', 'const wait = 0;'],
  ['board', IX, 'the spark flies though the page was asked for none (?trace=0)', '{ delay, trace: traceOn, spot, where, yours })', '{ delay, trace: true, spot, where, yours })'],
  ['board', IX, 'a destination is put in the record of moments whether or not the viewer sees the tile', 'from: o.from, to: o.to,', 'from: o.from, to: o.to ?? { leaked: true },'],
  ['board', IX, 'the name of the tile is put in the record of moments whether or not the viewer sees it', "...(o.to && where ? { where, yours } : {}), bell: o.bell", "where: where || 'somewhere', bell: o.bell"],
  // ================ what the check of 2026-11-23, in the afternoon, put to the tests (its own rewrites, as it wrote
  // them): 53 of these 58 passed every test it ran then. The other five did not pass then, and are kept as it wrote
  // them: three the board's test caught, one the cast's (which that check's runner did not run), and one that
  // threw where a test called it (no verdict)
  // ---- the rule itself: a host is told of only where the viewer sees (survey level 3) — living/actors.mjs
  ['sight', AC, 'LEAK: an opening names the tile from survey level 2 (surveyed, not in sight)', Z_THERE, `const there = isPlace(o.p, o.q, o.tile) && ${LEVEL_TO(0)} >= 2;`],
  ['sight', AC, 'LEAK: an opening names the tile where the viewer has NEVER surveyed it (levels 0 and 1), not at level 2', Z_THERE, `const there = isPlace(o.p, o.q, o.tile) && ${LEVEL_TO(2)} !== 2;`],
  ['sight', AC, 'LEAK: the opened seal lies on a tile of survey level 2', LANDED_AT, `if (!isPlace(o.p, o.q, o.tile) || !(${LEVEL_TO(0)} >= 2)) continue;`],
  ['sight', AC, 'LEAK: the opened seal lies on a tile the viewer has never surveyed (levels 0, 1), not at level 2', LANDED_AT, `if (!isPlace(o.p, o.q, o.tile) || ${LEVEL_TO(2)} === 2) continue;`],
  ['sight', AC, 'an opening of a seal that left from a place OUT of sight is told', OPEN_FROM, 'if (mine.has(k) || !isPlace(d.p, d.q, d.tile)) continue;'],
  ['sight', IX, 'LEAK: the opening is given the tile a host arrived on OUT OF SIGHT (ring, spark and ripple go there)', 'playOpening(engine, o, { delay, trace: traceOn, spot, where, yours })', 'playOpening(engine, { ...o, to: o.to ?? facts.due.find(d => String(d.host) === o.host)?.opened ?? null }, { delay, trace: traceOn, spot, where, yours })'],
  ['sight', MO, 'motion reduced or effects off: a name handed WITHOUT a tile is said in the line', CAPTION, "openingWords(o, to || (engine.motionLevel?.() ?? 'full') !== 'full' ? where : '', yours)"],
  ['sight', MO, 'effects off: a name handed without a tile is said in the line', CAPTION, "openingWords(o, to || !piece ? where : '', yours)"],
  // ---- the canvas is moved, turned, stretched or clipped before a painter paints (its numbers stay the same)
  ['moved', PA, 'the whole wait ring is painted a hex radius to the RIGHT of the host', CAPS, `${CAPS} ctx.translate(RADIUS, 0);`],
  ['moved', PA, 'the wait ring is painted half as high and half as far down the picture', CAPS, `${CAPS} ctx.scale(1, 0.5);`],
  ['moved', PA, 'the wait ring is painted turned by a third of a radian about the map\'s origin', CAPS, `${CAPS} ctx.rotate(0.3);`],
  ['moved', PA, 'the wait ring is clipped to its upper half (the half nearest the viewer is not painted)', CAPS, `${CAPS} ctx.beginPath(); ctx.rect(ring.cx - ring.rx * 2, ring.cy - ring.ry * 2, ring.rx * 4, ring.ry * 2); ctx.clip();`],
  ['moved', PA, 'another nation\'s seals and opened seals are painted a hex radius to the left of where they lie', 'const slots = sealSlots(cast);\n  for (const a of cast) {', 'const slots = sealSlots(cast); ctx.translate(-RADIUS, 0);\n  for (const a of cast) {'],
  ['moved', MO, 'the landing ring is painted three hex radii to the right of the tile the host arrived on', 'ctx.save();\n    ctx.globalAlpha = o * 0.16;', 'ctx.save(); ctx.translate(RADIUS * 3, 0);\n    ctx.globalAlpha = o * 0.16;'],
  ['moved', MO, 'the spark is painted three hex radii above its way', "ctx.save();\n    ctx.lineCap = 'round';\n    // its tail", "ctx.save(); ctx.translate(0, -RADIUS * 3);\n    ctx.lineCap = 'round';\n    // its tail"],
  ['moved', MO, 'the breaking seal is painted twice as large (the canvas is scaled about the seal)', 'const t = s.t, px = s.px, R1 = (OPENING.size / 2) * px;', 'const t = s.t, px = s.px, R1 = (OPENING.size / 2) * px; ctx.translate(x, y); ctx.scale(2, 2); ctx.translate(-x, -y);'],
  // ---- the tile the landing ring opens on, the ring, the piece, the spark: what the page says of the tile, other moments, other zooms
  ['tile', MO, 'the tile is a village of the VIEWER\'S OWN (`yours`): the ring opens on the tile the host left', LANDS, 'landingRing(engine, { at: yours ? from : to, colour, light, delay: lands, seed })'],
  ['tile', MO, 'the page has no name for the tile (`where` empty): the ring opens on the tile the host left', LANDS, 'landingRing(engine, { at: where ? to : from, colour, light, delay: lands, seed })'],
  ['tile', MO, 'with motion full the landing ring is gone at 2.5 s of its 3.4 (cut off, not faded out)', '1 - inQuad(span(t, OPENING.ring - OPENING.ringOut, OPENING.ring))', '1 - inQuad(span(t, 2.45, 2.5))'],
  ['tile', MO, 'the landing ring\'s coloured line is of the map, not of the screen (it grows with the zoom)', 'ctx.globalAlpha = o; ctx.strokeStyle = colour; ctx.lineWidth = 3.4 * k;', 'ctx.globalAlpha = o; ctx.strokeStyle = colour; ctx.lineWidth = 3.4;'],
  ['tile', MO, 'the page\'s ripple is ten times as wide (15 hex radii)', 'color: light, radius: 1.5, delay: lands', 'color: light, radius: 15, delay: lands'],
  ['line', MO, 'once the seal has fallen in two its halves are GREY wax (the nation\'s wax only until the break)', 'paintSeal(ctx, x, y, R1, { faction, split: outCubic(', 'paintSeal(ctx, x, y, R1, { faction: null, split: outCubic('],
  ['line', MO, 'motion reduced: the broken seal is drawn for 0.31 s, not 1.2 s', 'if (isFar(s) || t > 1.2) return;', 'if (isFar(s) || t > 0.31) return;'],
  ['line', MO, 'motion reduced: the piece is a WHOLE seal, not one in two halves', 'REDUCED_FADE), split: 0.7, px });', 'REDUCED_FADE), split: 0, px });'],
  ['line', MO, 'the spark is half as fast between its least and its longest flight', '(Number(d) || 0) / OPENING.speed', '(Number(d) || 0) / (OPENING.speed * 0.5)'],
  ['line', MO, 'the bead at the spark\'s head is ten times as large (56 px)', 'ctx.fillStyle = colour; ctx.beginPath(); ctx.arc(h.x, h.y, 5.6 * px, 0, Math.PI * 2); ctx.fill();', 'ctx.fillStyle = colour; ctx.beginPath(); ctx.arc(h.x, h.y, 56 * px, 0, Math.PI * 2); ctx.fill();'],
  ['line', MO, 'the line is said in the colour of nation 2 whatever the nation, where the caller says where the seal lay', "icon: 'seal', color: colour, delay: delay + OPENING.break + 0.04", "icon: 'seal', color: spot ? FACTION_FILL[2] : colour, delay: delay + OPENING.break + 0.04"],
  ['line', MO, 'the wax that flies is grey for every nation where no place of the seal is given', 'colors: sealShards(faction) });', 'colors: sealShards(r0 === OPENING.size / 4 ? null : faction) });'],
  // ---- the wait ring: its own host, the picture's edge, its stage, the ends of its wait, the farthest views
  ['own', PA, 'the ring lies round the FIRST host the map draws, whichever host that is', "(t.hosts ?? []).includes(String(actor?.id ?? '').slice('pending:'.length))", 'true'],
  ['own', PA, 'no ring for a host that stands within two hex radii of the picture\'s edge', 'if (!ring || !inView(st, ring.x, ring.y, RADIUS * 2)) continue;', 'if (!ring || !inView(st, ring.x, ring.y, RADIUS * -2)) continue;'],
  ['own', PA, 'no ring while the turn is being resolved (stage `resolving`)', OWN, "if (a.kind !== 'pending' || a.stage === 'resolving') continue;"],
  ['own', PA, 'another nation\'s arrived host whose wait is whole has the viewer\'s gold ring on the ground', OWN, "if (a.kind !== 'pending' && !(a.kind === 'landed' && a.share >= 1)) continue;"],
  ['own', PA, 'among the figures a host that waits has a second gold ring where the map draws its figure (a token)', "if (a.kind !== 'await') continue;", "if (a.kind !== 'await' && !(a.kind === 'pending' && (tokens ?? []).some(t => (t.hosts ?? []).includes(a.id.slice('pending:'.length))))) continue;"],
  ['own', PA, 'the ring round another nation\'s opened seal turns the VIEWER\'S gold once that host\'s wait is whole', "const colour = FACTION_COLORS[a.faction] ?? '#d8d2c0', k = st.px, rr = s.r * LANDED.ring,", "const colour = a.share >= 1 ? YOURS.gold : FACTION_COLORS[a.faction] ?? '#d8d2c0', k = st.px, rr = s.r * LANDED.ring,"],
  ['own', PA, 'a seal that is NOT due (on the road) has the ring of a seal whose turn has come', 'if (s.due) {\n      // the whole of its wait', 'if (true) {\n      // the whole of its wait'],
  ['own', PA, 'another nation\'s opened seal is drawn on tile 0 of the province, not on the tile the host arrived on', 'const s = landedSpot(a, st.px, cast, tokens);', 'const s = landedSpot({ ...a, place: { ...a.place, tile: 0 } }, st.px, cast, tokens);'],
  ['own', PA, 'another nation\'s OPENED seal lies whole on its tile (it looks like a seal that is shut)', 'split: LANDED.split, px: k });', 'split: 0, px: k });'],
  ['own', PA, 'how large a seal lay is recorded in world px, not screen px (its piece begins at another size)', 'ty: s.tile.y, r: s.r / k, wax:', 'ty: s.tile.y, r: s.r, wax:'],
  ['own', PA, 'two seals of one place lie 12 px apart (on each other), not 38', 'ring: 1.62, apart: 38 });', 'ring: 1.62, apart: 12 });'],
  ['width', PA, 'in the first twentieth of the wait the gold and its keyline are a third as wide', LINE, 'ctx.strokeStyle = colour; ctx.lineWidth = w * k * (ring.share < 0.05 ? 0.3 : 1);'],
  ['width', PA, 'from the farthest views the ring is drawn at (zoom under 0.6) its lines are half as wide', 'strokeWait(ctx, ring, st.px, waitBeat(ring, st));', 'strokeWait(ctx, ring, st.zoom < 0.6 ? st.px * 0.5 : st.px, waitBeat(ring, st));'],
  ['width', PA, 'the dashes are not put away after the track (gold and keyline are dashed)', 'arc(arcs.track, true);\n    ctx.setLineDash?.([]);', 'arc(arcs.track, true);'],
  ['beat', PA, 'from farther out (a ring under 16 screen px in radius) a whole ring does not beat', WHEN, "ring.share >= 1 && st.mode === 'full' && ring.rx * st.zoom > 16 ?"],
  ['beat', PA, 'a whole ring of the viewer\'s OWN arrived seal never asks frames: recorded as short of whole', "drawn?.push({ id: a.id, part: 'await', share, x: p.x, y: p.y });", "drawn?.push({ id: a.id, part: 'await', share: Math.min(0.99, share), x: p.x, y: p.y });"],
  ['beat', IX, 'the frames of the living map come once a second, not twenty times (LIVING_FRAME_MS 1000)', 'export const LIVING_FRAME_MS = 50;', 'export const LIVING_FRAME_MS = 1000;'],
  ['beat', IX, 'ONE frame is asked for a whole ring\'s beat and never another (the timer is not re-armed)', 'const wake = () => {\n      timer = null;\n', 'const wake = () => {\n'],
  ['dashes', RI, 'within a two-thousandth of whole or of empty the ring is whole or empty (EPS 5e-4)', 'EPS = 1e-6;', 'EPS = 5e-4;'],
  ['dashes', RI, 'the filling runs a hundredth of a turn ahead between a half and six tenths (a kink)', 'end = top + TAU * s;', 'end = top + TAU * (s > 0.5 && s < 0.6 ? s + 0.01 : s);'],
  // ---- living/index.mjs: the page's own tile, the first look, the band, the size, the second seal, the readers, the tags
  ['board', IX, 'every tile a host arrives on in sight is said to be the viewer\'s own (`yours` always)', "yours = what?.kind === 'holding' && (fs.holdings ?? []).some(h => h.p === o.to.p && h.q === o.to.q && h.site === what.site);", 'yours = true;'],
  ['board', IX, 'the line names the place the host LEFT as the place it arrived at', 'const what = o.to ? tileWhat(fs, o.to.p, o.to.q, o.to.tile) : null;', 'const what = o.to ? tileWhat(fs, o.from.p, o.from.q, o.from.tile) : null;'],
  ['board', IX, 'what was open at the first look after the page opened is played as news', "if (!openingsPrimed) { openingsPrimed = true; for (const o of fresh) note({ kind: 'opening', host: o.host, bell: o.bell, played: false, by: 'open at the first look' }); return; }", 'openingsPrimed = true;'],
  ['board', IX, 'once a turn has ever begun every opening waits the band\'s whole time, however long ago the band went', 'const wait = Math.max(0, TOLL_CLEAR - (wall() - tolledAt) / 1000);', 'const wait = Number.isFinite(tolledAt) ? TOLL_CLEAR : 0;'],
  ['board', IX, 'the opening is not told how large the seal lay (its piece begins at 10 px, whatever lay there)', SEAL_LAY, 'sealAt.set(d.id, { x: d.tx, y: d.ty, bell: Number(sealWas.get(d.id)?.arriveBell) });'],
  ['board', IX, 'the SECOND seal of one read is not held (it is gone at once, and one breaks out of nothing after)', 'until: t0 + did.goes * 1000 });', 'until: t0 + (i ? -1 : did.goes * 1000) });'],
  ['board', IX, 'the page\'s reader `evidence` says the cast as it was made, not as it is shown', 'evidence: () => evidenceOf(showing()),', 'evidence: () => evidenceOf(cast),'],
  ['board', IX, 'an opening read at any later time is played (no "read late")', '(o.bell === facts.bell - 1 && facts.turnShare < 0.5)', '(o.bell <= facts.bell - 1)'],
  ['board', IX, 'an opening is played on a hidden page too', 'const did = late || hidden() ? false : playOpening(', 'const did = late ? false : playOpening('],
  ['board', IX, 'the tags are made of the cast as it was made, not as it is shown (the line of the opened seal at once)', 'const shown = showing();', 'const shown = cast;'],
  // ================ the re-check of 2026-11-23 (the same reviewer, after the tests had been mended a second time): its
  // 35 new rewrites, as it wrote them, each with its own number — 29 of them passed all four files then (N33, N70,
  // N72, N73, N74 and N75 were caught)
  // ---- the canvas: moved, cleared or covered by something that is none of the seven calls the tests named
  ['moved', PA, 'the canvas is RESET before the wait ring is painted (ctx.reset: the picture is wiped and its transform undone) [N01]', CAPS, `${CAPS} ctx.reset?.();`],
  ['moved', MO, 'the landing ring is rubbed out as soon as it is painted (clearRect over the tile: a hole in the ground) [N02]', 'ctx.globalAlpha = o * 0.85; ctx.strokeStyle = light; ctx.lineWidth = 1.1 * k; groundRing(ctx, at.x, at.y, rr); ctx.stroke();', 'ctx.globalAlpha = o * 0.85; ctx.strokeStyle = light; ctx.lineWidth = 1.1 * k; groundRing(ctx, at.x, at.y, rr); ctx.stroke(); ctx.clearRect(at.x - RADIUS * 2, at.y - RADIUS * 2, RADIUS * 4, RADIUS * 4);'],
  ['moved', MO, 'the landing ring is laid UNDER what is on the canvas (destination-over: under the land it is not seen) [N04]', RING_SAVE, "ctx.save(); ctx.globalCompositeOperation = 'destination-over';\n    ctx.globalAlpha = o * 0.16;"],
  ['moved', MO, 'the spark is painted through a filter that makes it clear (opacity(0): it is not seen) [N05]', "ctx.save();\n    ctx.lineCap = 'round';\n    // its tail", "ctx.save(); ctx.filter = 'opacity(0)';\n    ctx.lineCap = 'round';\n    // its tail"],
  ['moved', MO, 'the breaking seal is upside down until it falls in two (turned by half a turn) [N06]', 'span(t, 0.12, OPENING.break), sy: 1, px });', 'span(t, 0.12, OPENING.break), sy: 1, rot: Math.PI, px });'],
  ['moved', PA, 'another nation\'s seals lie turned by 1.2 rad (their sigils askew) [N07]', 'paintSeal(ctx, s.x, s.y, r, { faction: a.faction, sx: 1 + 0.07 * shiver, sy: 1, px: k });', 'paintSeal(ctx, s.x, s.y, r, { faction: a.faction, sx: 1 + 0.07 * shiver, sy: 1, rot: 1.2, px: k });'],
  ['moved', PA, 'the canvas\'s transform is set to none before the wait ring is painted (setTransform) [N74]', CAPS, `${CAPS} ctx.setTransform(1, 0, 0, 1, 0, 0);`],
  ['moved', MO, 'the landing ring is painted a hex radius to the right (ctx.transform) [N75]', RING_SAVE, 'ctx.save(); ctx.transform(1, 0, 0, 1, RADIUS, 0);\n    ctx.globalAlpha = o * 0.16;'],
  // ---- the survey's levels
  ['sight', FA, 'a survey that cannot say (it throws) counts as IN SIGHT, not as the cloud sea [N08]', '} catch { return 0; }', '} catch { return 3; }'],
  ['sight', AC, 'LEAK: an opening names the tile from survey level 1 (a chart the viewer never had in sight) [N73]', Z_THERE, `const there = isPlace(o.p, o.q, o.tile) && ${LEVEL_TO(0)} >= 1;`],
  // ---- yours / where
  ['board', IX, 'ANY village a host arrives at is said to be the viewer\'s own (another nation\'s too) [N10]', "yours = what?.kind === 'holding' && (fs.holdings ?? []).some(h => h.p === o.to.p && h.q === o.to.q && h.site === what.site);", "yours = what?.kind === 'holding';"],
  ['line', MO, 'the tile is a village of the viewer\'s own (`yours`): the SPARK flies to a point beside the broken seal, not to the tile [N11]', 'b = { x: to.x, y: to.y - RADIUS * 0.12 }', 'b = yours ? { x: from.x + 60, y: from.y } : { x: to.x, y: to.y - RADIUS * 0.12 }'],
  ['tile', MO, 'the tile is a village of the viewer\'s own (`yours`): the page\'s RIPPLE goes out from the place the host left [N12]', RIPPLE, "engine.play('ripple', { ...(yours ? { p: o.from.p, q: o.from.q, tile: o.from.tile } : { p: o.to.p, q: o.to.q, tile: o.to.tile }),"],
  ['board', IX, 'the record of moments says the place the host LEFT as where it went, where the viewer does not see the tile [N70]', 'from: o.from, to: o.to,', 'from: o.from, to: o.to ?? o.from,'],
  // ---- the frames
  ['beat', IX, 'a frame of the map\'s own inside the wait is not waited out: the timer is not armed again, and no frame comes until something else paints [N14]', '      else timer = globalThis.setTimeout(wake, LIVING_FRAME_MS - quiet);\n', ''],
  ['beat', IX, 'frames are asked for the beat on a hidden page too [N15]', "&& st.mode === 'full' && !hidden()) again(st);", "&& st.mode === 'full') again(st);"],
  // ---- first look / late / hidden
  ['board', IX, 'an opening read between three tenths and a half of the next turn is "read late" (not played) [N18]', '(o.bell === facts.bell - 1 && facts.turnShare < 0.5)', '(o.bell === facts.bell - 1 && facts.turnShare < 0.3)'],
  ['board', IX, 'an opening read in its OWN arrival turn (its owner opened it) is "read late": never played [N19]', 'const late = !(o.bell === facts.bell || (o.bell === facts.bell - 1 && facts.turnShare < 0.5));', 'const late = !(o.bell === facts.bell - 1 && facts.turnShare < 0.5);'],
  ['board', IX, 'the first look is taken before the public log has been read: what the log then shows open is played as news [N20]', 'if (!openingsPrimed && !fs.chronicle) return;', ''],
  // ---- the lines on the label canvas
  ['board', IX, 'every line of the cast is painted four hex radii to the right of where it belongs [N23]', 'const box = paintBellTag(g, s.x, s.y, t.text, {', 'const box = paintBellTag(g, s.x + RADIUS * 4, s.y, t.text, {'],
  ['line', PA, 'the line of an opened seal never learns the turn now (it says the earliest turn after that turn has come) [N24]', 'const s = landedSpot(a, 1 / zoom, cast, tokens), text = landedText(a, bell);', 'const s = landedSpot(a, 1 / zoom, cast, tokens), text = landedText(a, null);'],
  ['line', PA, 'the line under the viewer\'s own waiting host never learns the turn now [N28]', 'const ring = waitRingOf(a, tokens), text = pendingText(a, bell);', 'const ring = waitRingOf(a, tokens), text = pendingText(a, null);'],
  // ---- the second seal, the piece's first size
  ['board', IX, 'the second seal of one read is taken off when the FIRST breaks [N72]', 'until: t0 + did.goes * 1000 });', 'until: t0 + (did.goes - i * OPENING.gap) * 1000 });'],
  ['board', IX, 'where and how large a seal lay is kept from the FIRST picture of it (not as it lay last: a seal grows when its turn comes) [N33]', SEAL_LAY, `if (!sealAt.has(d.id)) ${SEAL_LAY}`],
  ['line', MO, 'an opening that waits (the band stands, or another seal breaks first) begins its piece at 10 px, whatever lay there [N34]', 'r0: spot?.r > 0 ? spot.r : OPENING.size / 4, delay, seed', 'r0: spot?.r > 0 && !(delay > 0) ? spot.r : OPENING.size / 4, delay, seed'],
  // ---- sizes that were not numbers held
  ['own', PA, 'the nation\'s colour of the ring round an opened seal is a hair (0.3 px) on its dark line [N35]', '\n      ctx.strokeStyle = colour; ctx.lineWidth = 2.6 * k;', '\n      ctx.strokeStyle = colour; ctx.lineWidth = 0.3 * k;'],
  ['tile', MO, 'the landing ring\'s dark line is ten times as wide (58 px: a black band) [N36]', "ctx.globalAlpha = o * 0.8; ctx.strokeStyle = '#140e06'; ctx.lineWidth = 5.8 * k;", "ctx.globalAlpha = o * 0.8; ctx.strokeStyle = '#140e06'; ctx.lineWidth = 58 * k;"],
  ['line', MO, 'the spark\'s tail is ten times as wide [N40]', 'ctx.lineWidth = ((dark ? 7.4 : 4.4) * w + (dark ? 1.6 : 0.8)) * px;', 'ctx.lineWidth = ((dark ? 7.4 : 4.4) * w + (dark ? 1.6 : 0.8)) * px * 10;'],
  ['own', PA, 'the ring round the viewer\'s own arrived seal is three times as large (57 px in radius) [N41]', 'rr = (AWAIT.r + (share >= 1 ? AWAIT.swell * beat : 0)) * k;', 'rr = (AWAIT.r * 3 + (share >= 1 ? AWAIT.swell * beat : 0)) * k;'],
  ['line', MO, 'once the seal has fallen in two its halves are all but clear (5% opacity) [N61]', 'alpha: 1 - inQuad(span(u, 0.25, 0.8)), px });', 'alpha: 0.05, px });'],
  ['line', MO, 'motion reduced: the seal in two halves is all but clear (3% opacity) [N62]', 'alpha: envelope(t, 1.2, REDUCED_FADE, REDUCED_FADE), split: 0.7', 'alpha: 0.03, split: 0.7'],
  // ---- the sweeps of zooms and shares; the motion level of the figures
  ['dashes', PA, 'from farther out (zoom under 1) the dashes of the track creep with the filling again [N42]', 'ctx.lineDashOffset = 0;', 'ctx.lineDashOffset = k > 1 ? ring.share * 100 * k : 0;'],
  ['dashes', PA, 'from farther out (zoom under 1) the track is drawn from the filling\'s end again [N43]', 'arc(arcs.track, true);', 'arc(arcs.track, k <= 1);'],
  ['own', PA, 'with motion FULL the ring round another nation\'s seal whose turn has come is the VIEWER\'S gold [N51]', "const colour = FACTION_COLORS[a.faction] ?? '#d8d2c0', k = st.px;", "const colour = still ? (FACTION_COLORS[a.faction] ?? '#d8d2c0') : YOURS.gold, k = st.px;"],
  ['own', PA, 'with motion FULL another nation\'s opened seal lies whole (it looks shut) [N52]', 'split: LANDED.split, px: k });', 'split: still ? LANDED.split : 0, px: k });'],
  // ================ the third pass of the same reviewer (2026-11-23, at night, after the tests had been mended a
  // third time): its 22 new rewrites, as it wrote them, each with its own number — 20 of them passed all four files
  // then (T11 and T58 were caught). One of the 22, T08, is not among these 21: it was in NOT_HELD until the fifth
  // round, and is with that round's rewrites now, farther down
  // ---- the call lists: what is no call, and what is one of the calls a painter is known to make
  ['moved', PA, 'the canvas is wiped and its transform undone before the wait ring is painted (canvas.width = canvas.width: no call, no look of the context set) [T01]', CAPS, `${CAPS} ctx.canvas.width = ctx.canvas.width;`],
  ['moved', MO, 'the canvas is wiped and its transform undone before the landing ring is painted (canvas.width = canvas.width) [T03]', RING_SAVE, 'ctx.save(); ctx.canvas.width = ctx.canvas.width;\n    ctx.globalAlpha = o * 0.16;'],
  ['colour', PA, 'the inside of the wait ring is painted black (a disc under the host, made with the ring\'s own kind of call) [T02]', CAPS, `${CAPS} ctx.fillStyle = '#000000'; ctx.beginPath(); ctx.ellipse(ring.cx, ring.cy, ring.rx, ring.ry, 0, 0, Math.PI * 2); ctx.fill();`],
  ['own', PA, 'a black square is painted over every seal of another nation (made with a seal\'s own kinds of call) [T04]', "drawn?.push({ id: a.id, part: 'seal', due: s.due,", "ctx.fillStyle = '#000'; ctx.beginPath(); ctx.rect(s.x - s.r, s.y - s.r, 2 * s.r, 2 * s.r); ctx.fill(); drawn?.push({ id: a.id, part: 'seal', due: s.due,"],
  ['line', MO, 'a black square is painted over the seal once it has fallen in two [T39]', 'alpha: 1 - inQuad(span(u, 0.25, 0.8)), px });', "alpha: 1 - inQuad(span(u, 0.25, 0.8)), px }); ctx.fillStyle = '#000'; ctx.beginPath(); ctx.rect(x - R1, y - R1, 2 * R1, 2 * R1); ctx.fill();"],
  ['line', MO, 'a ROAD is drawn: a black line 20 px wide from the broken seal to the tile the host arrived on, for as long as the spark flies [T41]', "ctx.lineCap = 'round';\n    // its tail", "ctx.lineCap = 'round'; ctx.strokeStyle = '#000'; ctx.lineWidth = 20 * px; ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke();\n    // its tail"],
  // ---- the ring round the viewer's own arrived seal
  ['beat', PA, 'the whole ring round the viewer\'s own arrived seal flickers (ten beats in the time of one) [T05]', 'Math.sin(st.t * 3.4 + hash01(a.id) * 6.283)', 'Math.sin(st.t * 34 + hash01(a.id) * 6.283)'],
  ['width', PA, 'the track of the ring round the viewer\'s own arrived seal is in dashes of 30 px [T06]', 'ctx.setLineDash?.([3.5 * k, 3.5 * k]);\n    ctx.beginPath(); ctx.arc(p.x, p.y, rr, 0, Math.PI * 2); ctx.stroke();', 'ctx.setLineDash?.([30 * k, 3.5 * k]);\n    ctx.beginPath(); ctx.arc(p.x, p.y, rr, 0, Math.PI * 2); ctx.stroke();'],
  ['colour', PA, 'the line under the gold of the ring round the viewer\'s own arrived seal is white, not dark [T07]', "ctx.strokeStyle = 'rgba(20,14,6,.55)'; ctx.lineWidth = 4.8 * k;", "ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 4.8 * k;"],
  // ---- the label canvas, tagsOf
  ['board', IX, 'the line of an OPENED seal is written four hex radii to the right of where it is asked [T09]', TAG, "const box = paintBellTag(g, String(t.id).startsWith('landed:') ? s.x + RADIUS * 4 : s.x, s.y, t.text, {"],
  ['line', PA, 'the line under the viewer\'s own waiting host is written three times as large (30 px) [T14]', 'size: 10.5, reach: WAIT_TAG.under,', 'size: 30, reach: WAIT_TAG.under,'],
  ['board', IX, 'the lines of the cast are written over the page\'s own set pieces and openings too [T30]', "if (lod !== 'tile' || !map.stage || map.openHold || map.piece) return;", "if (lod !== 'tile' || !map.stage) return;"],
  ['board', IX, 'the figures of the cast do not keep the lines off them (no box is taken for a figure) [T32]', 'for (const b of figureBoxes(shown, { tiles, zoom: v.zoom, g, tokens })) pass?.block?.(b.ax, b.ay, { x: b.x, y: b.y, w: b.w, h: b.h });', ''],
  // ---- the first reading of the log; the survey that throws; the frames
  ['board', IX, 'a log that has been read and is EMPTY does not count as read: the first opening the page ever reads is "open at the first look" [T21]', 'if (!openingsPrimed && !fs.chronicle) return;', 'if (!openingsPrimed && !fs.chronicle?.length) return;'],
  ['sight', FA, 'a survey that throws gives no level at all (NaN), not the cloud sea [T11]', '} catch { return 0; }', '} catch { return NaN; }'],
  ['beat', IX, 'the frame comes fifty ms after the FIRST picture, whatever was painted since [T58]', 'if (quiet >= LIVING_FRAME_MS - 6) st.invalidate();', 'if (quiet >= LIVING_FRAME_MS - 60) st.invalidate();'],
  // ---- the viewer's own village; what stands on the tile; farther out
  ['line', MO, 'the tile is a village of the viewer\'s own (`yours`): the line is said in white, not in the nation\'s colour [T23]', "icon: 'seal', color: colour, delay: delay + OPENING.break + 0.04", "icon: 'seal', color: yours ? '#ffffff' : colour, delay: delay + OPENING.break + 0.04"],
  ['line', MO, 'the tile is a village of the viewer\'s own (`yours`): the opening is not heard [T25]', "engine.sound?.('shimmer', { delay: delay + OPENING.break, seed });", "if (!yours) engine.sound?.('shimmer', { delay: delay + OPENING.break, seed });"],
  ['own', PA, 'an opened seal lies on the middle of its tile though a host stands there (under the host, not beside it) [T36]', 'x: p.x + (taken ? RADIUS * LANDED.aside : 0),', 'x: p.x,'],
  ['own', PA, 'from farther out (a hex radius of 22 to 34 screen px) another nation\'s seals and opened seals are not painted at all [T50]', "if (RADIUS * st.zoom < PEOPLE_MIN_R) return 0;\n  const still = st.mode !== 'full';", "if (RADIUS * st.zoom < PEOPLE_FULL_R) return 0;\n  const still = st.mode !== 'full';"],
  ['line', MO, 'ten times as much wax flies when the seal breaks (80 shards) [T10]', 'n: 8, seed: `${seed}|wax`', 'n: 80, seed: `${seed}|wax`'],
  // ================ the same reviewer's fourth look (2026-11-23, at night: a confirmation of the mending for its
  // third pass, without a new hunt): the one rewrite it wrote, for a title that said more than its test held — it
  // passed all four files then
  ['board', PA, 'no box is taken for an opened seal: another line of the cast may be laid over it [Q01]', 'if (s) { const r = s.r * LANDED.ring; out.push(', 'if (s && false) { const r = s.r * LANDED.ring; out.push('],
  // ================ the fifth round (late on 2026-11-23): what that fourth look said no test read — the boxes of the other
  // figures, a line that has to stand away with its thin line, how high a line hangs — put to the tests by the
  // implementer, each with its own number; and the one rewrite of the third pass that passed until then (T08)
  // ---- living/paint.mjs figureBoxes: the boxes no line is laid over
  ['boxes', PA, 'no box is taken for the figures of a reserve [V01]', "if (a.kind === 'reserve') for (const s of reserveSpots(tiles, a, zoom, tokens) ?? []) box(s.x, s.y, s.h);", "if (a.kind === 'reserve') for (const s of []) box(s.x, s.y, s.h);"],
  ['boxes', PA, 'the boxes of a reserve\'s figures are a third as high as the figures [V02]', 'box(s.x, s.y, s.h);', 'box(s.x, s.y, s.h / 3);'],
  ['boxes', PA, 'the worker\'s box is taken at his scaffold, not where he stands [V03]', 'if (at) box(at.x, at.y, at.h); }', 'if (at) box(at.scaffold.x, at.scaffold.y, at.h); }'],
  ['boxes', PA, 'a box is taken at the plot of an item that waits its turn (nobody stands there) [V04]', "else if (a.kind === 'build' && a.worker) { const at = workerSpot(tiles, a, zoom);", "else if (a.kind === 'build') { const at = workerSpot(tiles, a, zoom);"],
  ['boxes', PA, 'a cart\'s box is taken where its road begins, not where the cart is [V05]', 'box(p.x, p.y, RADIUS * 0.56, RADIUS * 1.3); }', 'box(cartRoute(a, tiles)[0].x, cartRoute(a, tiles)[0].y, RADIUS * 0.56, RADIUS * 1.3); }'],
  ['boxes', PA, 'a cart\'s box is as narrow as a figure\'s (a third of the cart) [V06]', 'box(p.x, p.y, RADIUS * 0.56, RADIUS * 1.3); }', 'box(p.x, p.y, RADIUS * 0.56); }'],
  ['boxes', PA, 'no box is taken for the warning sign of a threat [V07]', "else if (a.kind === 'threat') for (const t of a.at ?? []) box(", "else if (a.kind === 'threat') for (const t of []) box("],
  ['boxes', PA, 'the box of a threat\'s sign is taken at the host\'s feet, not about the sign [V08]', 'box(t.x + RADIUS * THREAT_SIGN.dx, t.y + RADIUS * (THREAT_SIGN.r - THREAT_SIGN.dy),', 'box(t.x, t.y,'],
  ['boxes', PA, 'of a threat with several hosts only the first one\'s sign has a box [V09]', "else if (a.kind === 'threat') for (const t of a.at ?? []) box(", "else if (a.kind === 'threat') for (const t of (a.at ?? []).slice(0, 1)) box("],
  ['boxes', PA, 'the boxes of what stands on the board are not as large as their row [V10]', 'const box = (x, y, h, w = h * 0.6) => { const k = rowScale(g, x, y);', 'const box = (x, y, h, w = h * 0.6) => { const k = 1;'],
  ['boxes', PA, 'a seal on the road has a box half the size of its seal [V11]', 'const r = s.r * (s.due ? SEAL.ring : 1.15);', 'const r = s.r * (s.due ? SEAL.ring : 0.5);'],
  ['boxes', PA, 'two seals of one place have one box between them, over the tile\'s middle [V12]', 'const s = sealSpot(a, 1 / zoom, (slots ??= sealSlots(cast)).get(a.id)); if (s) { const r = s.r * (s.due', 'const s = sealSpot(a, 1 / zoom, null); if (s) { const r = s.r * (s.due'],
  ['boxes', PA, 'the box of an opened seal is over the tile\'s middle though the seal lies beside it [V13]', 'if (s) { const r = s.r * LANDED.ring; out.push({ ax: s.tile.x, ay: s.tile.y, x: s.x - r,', 'if (s) { const r = s.r * LANDED.ring; out.push({ ax: s.tile.x, ay: s.tile.y, x: s.tile.x - r,'],
  ['boxes', PA, 'from the farthest views the figures are painted at no box is taken [V14]', 'if (RADIUS * zoom < PEOPLE_MIN_R) return out;\n  let slots = null;', 'if (RADIUS * zoom < PEOPLE_FULL_R) return out;\n  let slots = null;'],
  // ---- living/index.mjs: the boxes are handed on
  ['boxes', IX, 'only the boxes of seals are handed to the frame\'s label pass [V15]', 'for (const b of figureBoxes(shown, { tiles, zoom: v.zoom, g, tokens })) pass?.block?.(', "for (const b of figureBoxes(shown.filter(a => a.kind === 'seal' || a.kind === 'landed'), { tiles, zoom: v.zoom, g, tokens })) pass?.block?.("],
  ['boxes', IX, 'the boxes are made without the board\'s tiles (none for what stands by a village) [V16]', '{ tiles, zoom: v.zoom, g, tokens })) pass?.block?.(', '{ tiles: [], zoom: v.zoom, g, tokens })) pass?.block?.('],
  ['boxes', IX, 'the boxes are made without the board\'s hosts [V17]', '{ tiles, zoom: v.zoom, g, tokens })) pass?.block?.(', '{ tiles, zoom: v.zoom, g, tokens: [] })) pass?.block?.('],
  ['boxes', IX, 'the boxes are made without the rows of the picture (every row at the board\'s own size) [V18]', '{ tiles, zoom: v.zoom, g, tokens })) pass?.block?.(', '{ tiles, zoom: v.zoom, g: null, tokens })) pass?.block?.('],
  ['boxes', IX, 'the boxes are made for zoom 1, whatever the picture\'s [V19]', '{ tiles, zoom: v.zoom, g, tokens })) pass?.block?.(', '{ tiles, zoom: 1, g, tokens })) pass?.block?.('],
  ['boxes', IX, 'a box is handed to the pass with the corner of the box as the point it belongs to [V20]', 'pass?.block?.(b.ax, b.ay, { x: b.x, y: b.y, w: b.w, h: b.h });', 'pass?.block?.(b.x, b.y, { x: b.x, y: b.y, w: b.w, h: b.h });'],
  // ---- living/index.mjs: a line that has to stand away, and its thin line
  ['tags', IX, 'every line of the cast is written clear (opacity 0 on the label canvas): the thin line that ties a line to what it names is not seen [T08]', TAG, `g.globalAlpha = 0; ${TAG}`],
  ['tags', IX, 'a line that has to stand away has no thin line to what it names [V21]', 'if (away) upright(g, t.anchor?.x ?? t.x, t.anchor?.y ?? t.y, () => {', 'if (false) upright(g, t.anchor?.x ?? t.x, t.anchor?.y ?? t.y, () => {'],
  ['tags', IX, 'the thin line\'s dark line goes on to the middle of the plate, across the words [V22]', "g.strokeStyle = 'rgba(14,22,20,.7)'; g.lineWidth = 2.8 * k; g.beginPath(); g.moveTo(from.x, from.y); g.lineTo(nx, ny); g.stroke();", "g.strokeStyle = 'rgba(14,22,20,.7)'; g.lineWidth = 2.8 * k; g.beginPath(); g.moveTo(from.x, from.y); g.lineTo(box.x + box.w / 2, box.y + box.h / 2); g.stroke();"],
  ['tags', IX, 'the thin line begins at the tile\'s middle, not at the point the line belongs to (a second seal\'s is not tied to its own seal) [V23]', 'const k = 1 / v.zoom, from = s.from,', 'const k = 1 / v.zoom, from = { x: t.anchor?.x ?? t.x, y: t.anchor?.y ?? t.y },'],
  ['tags', IX, 'the thin line is a bar: its dark line ten times as wide [V24]', "g.strokeStyle = 'rgba(14,22,20,.7)'; g.lineWidth = 2.8 * k;", "g.strokeStyle = 'rgba(14,22,20,.7)'; g.lineWidth = 28 * k;"],
  ['tags', IX, 'the thin line is a dark line alone (no brass line on it) [V25]', "g.strokeStyle = 'rgba(201,162,74,.95)'; g.lineWidth = 1.2 * k; g.beginPath(); g.moveTo(from.x, from.y); g.lineTo(nx, ny); g.stroke();", ''],
  ['tags', IX, 'the thin line has square ends [V26]', "g.lineCap = 'round';\n          g.strokeStyle = 'rgba(14,22,20,.7)';", "g.lineCap = 'butt';\n          g.strokeStyle = 'rgba(14,22,20,.7)';"],
  ['tags', IX, 'the dot where the thin line begins is 20 px in radius [V27]', 'g.arc(from.x, from.y, 2 * k, 0, Math.PI * 2); g.fill();', 'g.arc(from.x, from.y, 20 * k, 0, Math.PI * 2); g.fill();'],
  ['tags', IX, 'a line that stands away is not recorded as led [V28]', '...(away ? { led: true } : {}),', '...(false ? { led: true } : {}),'],
  ['tags', IX, 'a line is tied to what it names only from 120 screen px away (LEADER_FROM) [V29]', 'export const LEADER_FROM = 12;', 'export const LEADER_FROM = 120;'],
  ['tags', IX, 'a line that yields is laid over what has its place rather than left out [V30]', 'if (!open && t.yields) continue;', ''],
  ['tags', IX, 'the second place a line may take is never tried [V31]', 'const open = seats.find(c => free(t, c));', 'const open = free(t, seats[0]) ? seats[0] : null;'],
  ['tags', IX, 'a line that yields may stand ten times as far from where it is asked (YIELD_REACH 340) [V32]', 'export const YIELD_REACH = 34;', 'export const YIELD_REACH = 340;'],
  ['tags', IX, 'a place\'s own reach is not kept (a line under a place may stand no farther off than one over its seal) [V33]', '...(c !== t && Number.isFinite(c.reach) ? { reach: c.reach } : {}),', ''],
  ['tags', IX, 'which place a line took is not recorded [V34]', '...(s !== seats[0] ? { seat: seats.indexOf(s) } : {}) });', '});'],
  ['tags', IX, 'every line is written twelve px high, whatever its own size [V35]', 'anchor: t.anchor, pass, size: t.size ?? 12,', 'anchor: t.anchor, pass, size: 12,'],
  // ---- living/paint.mjs tagsOf: where the lines are asked
  ['tags', PA, 'the second seal of a place has no second place for its line (none under the place) [V36]', "...(second ? { alts: [{ x: p.x, y: p.y + RADIUS * SEAL_TAG_UNDER, place: 'below', gap: 4, reach: SEAL_TAG_REACH, from: { x: s.x, y: s.y } }], yields: true } : {}) });", '...(second ? { yields: true } : {}) });'],
  ['tags', PA, 'the second seal\'s line never yields (with no room it is laid over the first\'s) [V37]', 'from: { x: s.x, y: s.y } }], yields: true } : {}) });', 'from: { x: s.x, y: s.y } }] } : {}) });'],
  ['tags', PA, 'the second seal\'s line under the place is tied to the tile\'s middle, not to its own seal [V38]', 'reach: SEAL_TAG_REACH, from: { x: s.x, y: s.y } }]', 'reach: SEAL_TAG_REACH, from: { x: s.tile.x, y: s.tile.y } }]'],
  ['tags', PA, 'the second seal\'s line under the place hangs a hex radius lower (SEAL_TAG_UNDER 1.6) [V39]', 'export const SEAL_TAG_UNDER = 0.6;', 'export const SEAL_TAG_UNDER = 1.6;'],
  ['tags', PA, 'a line under a place may stand no farther than 20 px from there (SEAL_TAG_REACH) [V40]', 'export const SEAL_TAG_REACH = 72;', 'export const SEAL_TAG_REACH = 20;'],
  ['tags', PA, 'only the first seal of a place is told in words (SEAL_TAGS 1) [V41]', 'export const SEAL_TAGS = 3;', 'export const SEAL_TAGS = 1;'],
  ['tags', PA, 'a seal\'s line is asked at one height over its tile, whatever the row is drawn at [V42]', 'y: p.y - RADIUS * 0.95 * rowScale(g, p.x, p.y), text: sealText(a)', 'y: p.y - RADIUS * 0.95, text: sealText(a)'],
  ['tags', PA, 'a seal\'s line hangs 14 px over the place it is asked, not 4 [V43]', "text: sealText(a), anchor: p, gap: 4, place: 'above',", "text: sealText(a), anchor: p, gap: 14, place: 'above',"],
  ['tags', PA, 'a seal\'s line is asked half a hex radius over its tile (on the seal) [V44]', 'y: p.y - RADIUS * 0.95 * rowScale(g, p.x, p.y), text: sealText(a)', 'y: p.y - RADIUS * 0.5 * rowScale(g, p.x, p.y), text: sealText(a)'],
  ['tags', PA, 'an opened seal\'s line hangs 15 px over its ring, not 5 [V45]', "y: s.y - s.r * LANDED.ring, place: 'above', gap: 5 }", "y: s.y - s.r * LANDED.ring, place: 'above', gap: 15 }"],
  ['tags', PA, 'an opened seal\'s line is asked over the seal without its ring (it lies on the ring) [V46]', "const over = { x: s.x, y: s.y - s.r * LANDED.ring, place: 'above', gap: 5 }", "const over = { x: s.x, y: s.y - s.r, place: 'above', gap: 5 }"],
  ['tags', PA, 'the line under the viewer\'s own waiting host hangs 12 px under the ring, not 2 [V47]', "anchor: { x: ring.x, y: ring.y }, gap: 2, place: 'below', size: 10.5, reach: WAIT_TAG.under,", "anchor: { x: ring.x, y: ring.y }, gap: 12, place: 'below', size: 10.5, reach: WAIT_TAG.under,"],
  ['tags', PA, 'the line under the viewer\'s own waiting host is asked at the host\'s feet (on the ring) [V48]', 'const under = Math.max(ring.y + RADIUS * 0.3, ring.cy + ring.ry),', 'const under = ring.y,'],
  // ================ the fifth independent check (2026-11-23, late evening; another reviewer; after the 48 above):
  // its 59 new rewrites, as it wrote them, each with its own number — 58 of them passed all four files then (W06
  // was caught; W01 was caught by a fifth file, web-frontier-living-figure-place.test.mjs, which this tool does
  // not run)
  // ---- the boxes no line is laid over
  ['boxes', PA, 'no box is taken for a player\'s character — the map\'s own figure, which figureBoxes keeps the lines off too —: a line of the cast may be laid over the player [W01]', 'if (!t?.character || t.character.taken || !(t.alpha ?? 1)) continue;', 'if (true) continue;'],
  ['boxes', PA, 'each box of what stands on the board is as large as the row SIX hex radii farther up the board is drawn, not as its own row [W02]', W_BOX, 'const box = (x, y, h, w = h * 0.6) => { const k = rowScale(g, x, y - RADIUS * 6);'],
  ['boxes', IX, 'the boxes are made of the cast as it was MADE, not as it is shown: a seal that is held (it still lies there) has none, and the opened seal that is kept back has one already [W03]', W_BOXES, 'for (const b of figureBoxes(cast, { tiles, zoom: v.zoom, g, tokens })) pass?.block?.('],
  ['boxes', IX, 'the pass the map made for its frame is never used: the cast\'s boxes and lines go to a fresh pass, which knows the HUD alone — a line of the cast may be laid over a village\'s name plate or a host\'s tag [W04]', W_PASS, 'const pass = map.labelPass?.(v.zoom, true) ?? null;'],
  ['boxes', IX, 'a pass the map made at ANOTHER zoom is used for this picture\'s boxes and lines [W05]', W_PASS, 'const pass = (kept ? kept.pass : null) ?? map.labelPass?.(v.zoom, true) ?? null;'],
  ['boxes', IX, 'the fresh pass made for one picture\'s lines is kept and used for the next picture\'s (it still holds the last picture\'s plates) [W06]', 'framePass = null;   // (the fresh pass, if one was made here, is not the next frame\'s)', ''],
  ['boxes', PA, 'where the viewer\'s own host waits on the tile, the opened seal lies beside it — and its box is taken over the tile\'s middle all the same [W07]', 'const s = landedSpot(a, 1 / zoom, cast, tokens); if (s) { const r = s.r * LANDED.ring;', 'const s = landedSpot(a, 1 / zoom, [], tokens); if (s) { const r = s.r * LANDED.ring;'],
  // ---- which seals are told in words, where a second line may stand, the order the lines are placed in
  ['tags', PA, 'every seal in the picture is told in words (SEAL_TAGS 30), not the three nearest its middle [W08]', 'export const SEAL_TAGS = 3;', 'export const SEAL_TAGS = 30;'],
  ['tags', PA, 'of more seals than are told in words, the ones FARTHEST from the picture\'s middle have the lines [W09]', 'seals.sort((x, y) => x.d - y.d ||', 'seals.sort((x, y) => y.d - x.d ||'],
  ['tags', PA, 'of the seals of one place the one that arrives LAST has the first line (the one whose turn has come yields) [W10]', 'x.a.arriveBell - y.a.arriveBell ||', 'y.a.arriveBell - x.a.arriveBell ||'],
  ['tags', PA, 'once one seal has its line, the first seal of ANOTHER place is taken for a second seal: its line yields and is left out where there is no room [W11]', 'second = said.has(k);', 'second = said.size > 0;'],
  ['tags', PA, 'of three seals of one place the third lies on the first [W12]', 'dx = slot && slot.n > 1 ? (slot.i - (slot.n - 1) / 2) * SEAL.apart * px : 0;', 'dx = slot && slot.n > 1 ? ((slot.i % 2) - (Math.min(slot.n, 2) - 1) / 2) * SEAL.apart * px : 0;'],
  ['tags', PA, 'two lone seals of two places of ONE province lie beside the middle of their tiles, as if they were two seals of one place [W13]', '`${a.place.p},${a.place.q},${a.place.tile}`;\n    at.set(k,', '`${a.place.p},${a.place.q}`;\n    at.set(k,'],
  ['tags', PA, 'a line under a place may stand twice as far from there as the page says (SEAL_TAG_REACH 150) [W14]', 'export const SEAL_TAG_REACH = 72;', 'export const SEAL_TAG_REACH = 150;'],
  ['tags', PA, 'the lines are placed in the order of the cast: a line that yields may take the place of one that is never left out [W15]', 'const rank = t => (t.stay ? 0 : t.yields ? 2 : 1);', 'const rank = () => 0;'],
  ['tags', PA, 'every line of the cast is written from farther out too, where hosts are flags (a hex radius of 22 to 34 screen px), not only the reserve\'s line alone at the gateway [W16]', W_FULL_R, 'const full = RADIUS * zoom >= PEOPLE_MIN_R;'],
  ['tags', PA, 'no line of the cast but the reserve\'s alone at the gateway is written until a hex radius of 48 screen px: at the view the page opens at (44 px) there is none [W17]', W_FULL_R, 'const full = RADIUS * zoom >= PEOPLE_FULL_R * 1.4;'],
  ['tags', PA, 'the line under the viewer\'s own waiting host may stand 80 px from under the host (WAIT_TAG.under), tied to it by its thin line [W18]', 'export const WAIT_TAG = Object.freeze({ under: 8, beside: 34 });', 'export const WAIT_TAG = Object.freeze({ under: 80, beside: 34 });'],
  ['tags', PA, 'the line under the viewer\'s own waiting host has no place beside the host: with the place under it taken it is moved as the map moves any label [W19]', 'alts: [{ x: ring.x + beside, y: ring.y - RADIUS * 0.06, side: 1, reach: WAIT_TAG.beside }, { x: ring.x - beside, y: ring.y - RADIUS * 0.06, side: -1, reach: WAIT_TAG.beside }] });', '});'],
  ['tags', PA, 'the line of an opened seal has no second place (none under the seal, none over it where it lies beside a host) [W20]', 'out.push({ id: a.id, ...seats[0], alts: seats.slice(1), text, anchor: { x: s.x, y: s.y }, size: 11 });', 'out.push({ id: a.id, ...seats[0], alts: [], text, anchor: { x: s.x, y: s.y }, size: 11 });'],
  // ---- the canvas of the words
  ['tags', IX, 'every line of the cast — plate, words, thin line — is written through a filter that makes it clear (opacity(0)): none is seen [W21]', TAG, `g.filter = 'opacity(0)'; ${TAG}`],
  ['tags', IX, 'every line of the cast is written 200 screen px to the right of what it names (the canvas of the words is armed with a place that is moved) [W22]', 'armUpright(g, { place: (x, y) => T.toBox((x - v.x) * v.zoom + width / 2, (y - v.y) * v.zoom + height / 2),', 'armUpright(g, { place: (x, y) => T.toBox((x - v.x) * v.zoom + width / 2 + 200, (y - v.y) * v.zoom + height / 2),'],
  ['tags', IX, 'the thin line is painted a hex radius to the right of where its numbers say (the canvas is moved under it) [W23]', W_LEAD, "g.lineCap = 'round'; g.translate(RADIUS, 0);\n          g.strokeStyle = 'rgba(14,22,20,.7)';"],
  ['tags', IX, 'the thin line is a row of dots (dashes of one px, seven apart), not a line [W24]', W_LEAD, "g.lineCap = 'round'; g.setLineDash([1 * k, 7 * k]);\n          g.strokeStyle = 'rgba(14,22,20,.7)';"],
  ['tags', IX, 'the lines are made without the picture\'s middle: which seals are told in words is not by what is nearest it [W25]', W_TAGS_OF, 'centre: null, tokens, bell:'],
  ['tags', IX, 'the lines are made without the board\'s hosts: the line of the viewer\'s own waiting host is asked under its tile\'s middle, not under the host the map draws [W26]', W_TAGS_OF, 'centre: { x: v.x, y: v.y }, tokens: [], bell:'],
  // ---- living/index.mjs: what is kept across pictures and turns
  ['board', IX, 'the page remembers only the last two openings: with three seals opened within three turns the oldest is news again — its seal breaks out of nothing and its line is said, over and over [W27]', 'if (openedSeen.size > 512) openedSeen.delete(openedSeen.values().next().value);', 'if (openedSeen.size > 2) openedSeen.delete(openedSeen.values().next().value);'],
  ['board', IX, 'where a seal lay is kept for two seals only: of three seals in the picture, one breaks over the middle of its tile and from 10 px — not where and as it lay [W28]', 'if (sealAt.size > 64) sealAt.delete(sealAt.keys().next().value);', 'if (sealAt.size > 2) sealAt.delete(sealAt.keys().next().value);'],
  ['board', IX, 'a seal that has been opened jumps to tile 0 of its province for as long as it is held (it does not lie where it lay) [W29]', 'return [...cast.filter(a => !landing.has(a.id)), ...[...held.values()].map(h => h.actor)];', 'return [...cast.filter(a => !landing.has(a.id)), ...[...held.values()].map(h => ({ ...h.actor, place: { ...h.actor.place, tile: 0 } }))];'],
  ['board', IX, 'the ground\'s painter is not handed the board\'s hosts: the ring of a wait lies round the middle of the tile, not round the host the map draws [W30]', 'return paintGroundMarks(ctx, st, cast, { tokens: map.art?.tokens ?? [], drawn });', 'return paintGroundMarks(ctx, st, cast, { tokens: [], drawn });'],
  ['board', IX, 'the figures\' painter is not handed the board\'s hosts: an opened seal is painted under the host that stands on its tile (its box and its line are kept beside it) [W31]', 'drawn, tokens: map.art?.tokens ?? [], bell: turn?.bell ?? null,', 'drawn, tokens: [], bell: turn?.bell ?? null,'],
  ['beat', IX, 'no frame a second while a line shows: with motion reduced a ring that fills, and a line that counts turns, stand still until something else paints the map [W32]', "const tock = globalThis.setInterval?.(() => { if (!hidden() && drawn.some(d => d.part === 'tag')) map.tick?.(); }, 1000) ?? null;", 'const tock = null;'],
  ['beat', IX, 'frames are asked twenty times a second for as long as another nation\'s seal — shut or opened — is in the picture (the page: a seal asks for none) [W33]', "d.part === 'ring' || ((d.part", "d.part === 'ring' || d.part === 'seal' || d.part === 'landed' || ((d.part"],
  // (W34's text written anew on 2026-12-08: since `stop` takes the living map off once, its lines stand inside
  // `if (!stopped)`, two spaces further in; the rewrite does what it did)
  ['board', IX, 'stop() leaves the living map\'s two painters on the engine: taken off, the cast is still painted (the app as it stands never calls stop) [W34]', 'offs.forEach(f => f());\n        if (timer) globalThis.clearTimeout?.(timer);', 'if (timer) globalThis.clearTimeout?.(timer);'],
  // ---- what the viewer may not see: a host that arrived OUT of sight
  ['sight', IX, 'LEAK: where the host arrived OUT of sight, its seal breaks 0.4 of a hex radius from where it lay, toward the tile it went to (a heading) [W35]', W_PLAY, `playOpening(engine, o, { delay, trace: traceOn, spot: (() => { const d = o.to ? null : ${W_WENT}; if (!d) return spot; const g = tileHex(o.from.p, o.from.q, o.from.tile), h = tileHex(d.p, d.q, d.tile), a = project(g.q, g.r), b = project(h.q, h.r), L = Math.hypot(b.x - a.x, b.y - a.y) || 1; return { x: (spot?.x ?? a.x) + ((b.x - a.x) / L) * RADIUS * 0.4, y: (spot?.y ?? a.y) + ((b.y - a.y) / L) * RADIUS * 0.4, r: spot?.r }; })(), where, yours })`],
  ['sight', IX, 'LEAK: the record of moments says the PROVINCE a host arrived in, whether or not the viewer sees the tile [W36]', "bell: o.bell, played, ...(late ? { by: 'read late' } : {}) });", `bell: o.bell, played, ...(late ? { by: 'read late' } : {}), went: (d => (d ? [d.p, d.q] : null))(${W_WENT}) });`],
  ['sight', IX, 'LEAK: while a seal that has been opened still lies, the page\'s readers (`cast`, `evidence`) say the tile its host arrived on — out of sight too [W37]', 'evidence: { ...was.evidence, opened: true } }', `evidence: { ...was.evidence, opened: true, at: ${W_WENT} ?? null } }`],
  ['sight', IX, 'LEAK: where the host arrived out of sight, the labels of the tile it arrived on are put away while the line stands (a far village\'s name plate goes out as the seal breaks) [W38]', 'const paintIn = secs =>', `if (did && !o.to) { const d = ${W_WENT}; if (d) engine.hush?.({ p: d.p, q: d.q, tile: d.tile }, OPENING.words + 0.5, delay); }\n      const paintIn = secs =>`],
  // ---- numbers that no test wrote as a number; boundaries
  ['number', AC, 'a seal whose turn ended unopened is off the board the moment the turn ends (SEAL_GRACE 0): it is gone before the round\'s opening is read, and one breaks out of nothing [W39]', W_GRACE, 'export const SEAL_GRACE = 0;'],
  ['number', AC, 'a seal nobody opened lies over the place its host left for nine tenths of the next turn (SEAL_GRACE 0.9) [W40]', W_GRACE, 'export const SEAL_GRACE = 0.9;'],
  ['number', FA, 'another nation\'s opened seal lies on its tile to the end of the turn its fate is decided in — nine minutes after the draw, not two (LANDED_GRACE) [W41]', 'export const LANDED_GRACE = 120;', 'export const LANDED_GRACE = 12000;'],
  ['own', FA, 'the opened seal stays on the tile when the map itself shows the host there (one host twice: its figure and its opened seal) [W42]', W_OPENED, 'return { ...d, ...waitOf(Number(d.arriveBell)), standing: false,'],
  ['own', FA, 'the ring round another nation\'s opened seal never fills (how much of its wait is over is not handed on) [W43]', W_OPENED, 'return { ...d, ...waitOf(Number(d.arriveBell)), waitShare: null, standing: shown.has(String(d.host)),'],
  ['board', IX, 'an opening read up to 0.54 of the turn after its own is played (the page: in the first half) [W44]', '(o.bell === facts.bell - 1 && facts.turnShare < 0.5)', '(o.bell === facts.bell - 1 && facts.turnShare < 0.54)'],
  ['number', SE, 'the dark line round every seal is more than twice as wide (SEAL_KEY.share 0.29: 3.9 px round a seal whose turn has come, not 1.8) [W45]', W_KEY, "export const SEAL_KEY = Object.freeze({ colour: 'rgba(23,16,6,.92)', share: 0.29, px: 1.5 });"],
  ['colour', SE, 'the line round every seal is white — a pale halo —, not dark (SEAL_KEY.colour) [W46]', W_KEY, "export const SEAL_KEY = Object.freeze({ colour: '#ffffff', share: 0.13, px: 1.5 });"],
  // ---- the figures: another nation's seals
  ['own', PA, 'the ring round another nation\'s seal whose turn has ENDED starts again from empty in the next turn (while it waits for the round\'s opening, and while it is held) [W47]', 'const share = Number.isInteger(bell) && Number(a.arriveBell) < bell ? 1 : Math.max(0, Math.min(1, turnShare)), rr = s.r * SEAL.ring;', 'const share = Math.max(0, Math.min(1, turnShare)), rr = s.r * SEAL.ring;'],
  ['own', PA, 'a seal whose turn has come lies still with motion full too: no breath, no shiver [W48]', 'const live = s.due && !still, h = hash01(a.id) * 6.283;', 'const live = false, h = hash01(a.id) * 6.283;'],
  ['own', PA, 'another nation\'s seal within a hex radius of the picture\'s edge is not painted [W49]', 'if (!s || !inView(st, s.x, s.y, RADIUS * 2)) continue;\n    const live = s.due && !still', 'if (!s || !inView(st, s.x, s.y, RADIUS * -1)) continue;\n    const live = s.due && !still'],
  ['own', PA, 'an opened seal lies on the middle of its tile, under the marker of the viewer\'s own march whose road ends there [W50]', " || (a.kind === 'march' && ends(a))))", '))'],
  ['own', PA, 'an opened seal steps aside only for a host that stands exactly on its tile\'s middle: under one that stands a little off it (as hosts do), it lies [W51]', 'Math.hypot(t.x - p.x, t.y - p.y) < RADIUS * 0.6);', 'Math.hypot(t.x - p.x, t.y - p.y) < RADIUS * 0.05);'],
  ['own', SE, 'the two halves of an opened seal lie together: an opened seal on its tile looks whole (shut), and the seal that breaks does not fall in two [W52]', 'ctx.translate(d * r * 0.5 * split, r * 0.3 * split * split); ctx.rotate(d * 0.5 * split);', 'ctx.translate(d * r * 0.001 * split, 0); ctx.rotate(d * 0.001 * split);'],
  ['own', SE, 'the triangle pressed in a seal points DOWN (on the nation\'s banners it points up); the other sigils stand as they did [W53]', 'const a = -Math.PI / 2 + (k * TAU) / n;', 'const a = Math.PI / 2 + (k * TAU) / n;'],
  // ---- the moment
  ['line', MO, 'the wax flies at the opening\'s first moment, three tenths of a second before the seal falls in two [W54]', 'delay: delay + OPENING.break, power: 0.7, up: 0.6', 'delay, power: 0.7, up: 0.6'],
  ['line', MO, 'the wax flies from a point three hex radii to the right of the seal [W55]', "engine.emit?.('shard', { x, y: at.y,", "engine.emit?.('shard', { x: x + RADIUS * 3, y: at.y,"],
  ['line', MO, 'the spark is lobbed six hex radii high on its way (the page: a straight line lifted a little in its middle) [W56]', 'Math.min(RADIUS * 0.9, way * 0.16)', 'RADIUS * 6'],
  // ---- the rule itself (living/actors.mjs, held by the key-free CI job): WHICH tile the viewer's sight is asked of
  ['sight', AC, 'LEAK: an opening names the tile a host arrived on where the viewer sees the tile of that NUMBER in the province the host LEFT — whether or not the tile it arrived on, in another province, is in sight [W57]', Z_THERE, 'const there = isPlace(o.p, o.q, o.tile) && sees(d.p, d.q, o.tile);'],
  ['sight', AC, 'LEAK: the opened seal lies on the tile a host arrived on where the viewer sees the tile of that NUMBER in the province the host LEFT — whether or not the tile it lies on is in sight [W58]', LANDED_AT, 'if (!isPlace(o.p, o.q, o.tile) || !sees(d.p, d.q, o.tile)) continue;'],
  ['colour', SE, 'the light of every nation\'s wax is darker than its shade (a seal is darkest where the light falls on it) [W59]', 'hi: tone(c.fill, 0.36),', 'hi: tone(c.fill, -0.7),'],
  // ================ the same reviewer's re-check (2026-11-23, towards midnight; after the tests had been mended for
  // the 59): its 20 new rewrites, aimed at what the new and changed assertions claim, as it wrote them — all 20
  // passed all four files then
  // ---- a host that arrived OUT of sight: what the page shows, asks of the engine, and hands to its readers
  ['sight', IX, 'LEAK: as its opening is read, the tile a host arrived on FLASHES — out of sight too (the page\'s own flash, asked of the engine by the tile\'s hex; it is over before the seal breaks) [X01]', 'const paintIn = secs =>', `if (did && !o.to) { const d = ${W_WENT}, h = d ? tileHex(d.p, d.q, d.tile) : null; if (h) engine.play('flash', { q: h.q, r: h.r }); }\n      const paintIn = secs =>`],
  ['sight', IX, 'LEAK: among the figures a pale disc is painted on every tile a REVEAL record names — in sight or not —, and nothing is recorded of it [X02]', 'const turn = turnNow(fs);', `const turn = turnNow(fs); ${X_EACH} if (c) { ctx.save(); ctx.fillStyle = 'rgba(255,246,214,.8)'; ctx.beginPath(); ctx.arc(c.x, c.y, 6 * st.px, 0, Math.PI * 2); ctx.fill(); ctx.restore(); } }`],
  ['sight', IX, 'LEAK: where the host arrived out of sight, the wax and the sparks of its breaking seal fly TOWARD the tile it went to (a heading) [X03]', W_PLAY, `playOpening(o.to ? engine : new Proxy(engine, { get: (t, k) => (k === 'emit' ? (kind, a = {}) => { const d = ${W_WENT}; if (!d) return t.emit(kind, a); const g = tileHex(o.from.p, o.from.q, o.from.tile), h = tileHex(d.p, d.q, d.tile), p0 = project(g.q, g.r), p1 = project(h.q, h.r); return t.emit(kind, { ...a, dir: Math.atan2(p1.y - p0.y, p1.x - p0.x), spread: 0.5 }); } : typeof t[k] === 'function' ? t[k].bind(t) : t[k]) }), o, { delay, trace: traceOn, spot, where, yours })`],
  ['sight', IX, 'LEAK: the page\'s reader `drawn()` says the world point of every tile a REVEAL record names — in sight or not — (a mark `went`, with nothing painted) [X04]', "for (const d of drawn) if (d.part === 'seal' && !d.own && !held.has(d.id)) {", X_EACH + " if (c) drawn.push({ id: `went:${r.host_id}`, part: 'went', x: c.x, y: c.y }); }\n      for (const d of drawn) if (d.part === 'seal' && !d.own && !held.has(d.id)) {"],
  ['sight', IX, 'where the host arrived out of sight, the frame\'s label pass is handed a box about the tile it arrived on (no line of the cast may stand there) [X05]', W_BOXES, `for (const x of fs.chronicle ?? []) { const r = x?.record ?? x; if (r?.name !== 'REVEAL') continue; let lv = 3; try { lv = model?.survey?.levelOf?.(Number(r.p), Number(r.q), Number(r.tile)) ?? 3; } catch { lv = 0; } const h = lv < 3 ? tileHex(Number(r.p), Number(r.q), Number(r.tile)) : null, c = h ? project(h.q, h.r) : null; if (c) pass?.block?.(c.x, c.y, { x: c.x - 20 / v.zoom, y: c.y - 20 / v.zoom, w: 40 / v.zoom, h: 40 / v.zoom }); }\n      ${W_BOXES}`],
  // ---- the rule itself (living/actors.mjs, in the key-free CI job): the place a host LEFT
  ['sight', AC, 'LEAK: another nation\'s seal on the road lies over a place the viewer does NOT see, where the viewer sees any tile of that province (the sight asked is the province\'s, not the tile\'s) [X06]', X_ROAD, 'if (!isPlace(d.p, d.q, d.tile) || !sees(d.p, d.q)) continue;\n    add(seal(d, false));'],
  ['sight', AC, 'LEAK: another nation\'s seal whose turn has come lies over a place the viewer does not see, where the viewer sees any tile of that province [X07]', X_DUE, 'if (!isPlace(d.p, d.q, d.tile) || !sees(d.p, d.q)) continue;\n    add(seal(d, true));'],
  // ---- the canvas of the words: what a list of allowed calls and sets lets through
  ['tags', IX, 'the thin line is painted at another place on the screen: the canvas is set anew under it (setTransform — a call the arming makes too) [X08]', W_LEAD, "g.lineCap = 'round'; g.setTransform(1, 0, 0, 1, 0, 0);\n          g.strokeStyle = 'rgba(14,22,20,.7)';"],
  ['tags', IX, 'the thin line casts a black shadow, 24 px soft, 30 px under it (a shadow\'s three settings are ones a plate sets too) [X09]', W_LEAD, "g.lineCap = 'round'; g.shadowColor = '#000'; g.shadowBlur = 24; g.shadowOffsetY = 30;\n          g.strokeStyle = 'rgba(14,22,20,.7)';"],
  ['tags', IX, 'every line of the cast is a blank plate: a dark rectangle is laid over its words (fillRect — a call a plate makes for its edge) [X10]', 'if (!box) continue;', "if (!box) continue;\n        upright(g, t.anchor?.x ?? t.x, t.anchor?.y ?? t.y, () => { g.fillStyle = '#10221f'; g.fillRect(box.x + 4 / v.zoom, box.y + 2 / v.zoom, box.w - 5 / v.zoom, box.h - 4 / v.zoom); });"],
  ['tags', IX, 'a line that is never left out — the viewer\'s own waiting host\'s, an opened seal\'s — IS left out where none of its places is free [X11]', 'if (!open && t.yields) continue;', 'if (!open) continue;'],
  // ---- the lines
  ['tags', PA, 'the line of an opened seal that lies beside the viewer\'s OWN waiting host (or arrived seal, or march) is asked over the middle of the tile — over that host —, not beside the seal [X12]', 'const s = landedSpot(a, 1 / zoom, cast, tokens), text = landedText(a, bell);', 'const s = landedSpot(a, 1 / zoom, [], tokens), text = landedText(a, bell);'],
  ['tags', PA, 'which seals are told in words goes by the turn they arrive in before it goes by what is nearest: a far seal that arrives sooner takes the line of a near one [X13]', 'seals.sort((x, y) => x.d - y.d || x.a.arriveBell - y.a.arriveBell ||', 'seals.sort((x, y) => x.a.arriveBell - y.a.arriveBell || x.d - y.d ||'],
  // ---- living/index.mjs: hosts, memory, the frame a second, stop
  ['board', IX, 'only hosts the map draws as figures are handed to the ground\'s painter: where hosts are flags, the ring of a wait lies round the middle of the tile, not round the host [X14]', 'return paintGroundMarks(ctx, st, cast, { tokens: map.art?.tokens ?? [], drawn });', 'return paintGroundMarks(ctx, st, cast, { tokens: (map.art?.tokens ?? []).filter(t => t.size > 0), drawn });'],
  ['board', IX, 'the page remembers only the last three openings: with four seals opened by one round the oldest is news again, over and over [X15]', 'if (openedSeen.size > 512) openedSeen.delete(openedSeen.values().next().value);', 'if (openedSeen.size > 3) openedSeen.delete(openedSeen.values().next().value);'],
  ['beat', IX, 'once the page has been hidden the frame a second never comes again: back on the page, a ring that fills and a line that counts turns stand still [X16]', "const tock = globalThis.setInterval?.(() => { if (!hidden() && drawn.some(d => d.part === 'tag')) map.tick?.(); }, 1000) ?? null;", "const tock = globalThis.setInterval?.(() => { if (hidden()) { globalThis.clearInterval?.(tock); return; } if (drawn.some(d => d.part === 'tag')) map.tick?.(); }, 1000) ?? null;"],
  ['board', IX, 'taken off (`stop`), the living map still asks the map to paint once a second: its timer is not cleared [X17]', 'if (tock) globalThis.clearInterval?.(tock);', ''],
  // ---- the moment and the seal
  ['line', MO, 'the seal that breaks stays in one piece for six tenths of a second after its break — its halves together —, then they jump apart, half faded [X18]', 'split: outCubic(span(u, 0, 0.6)), alpha:', 'split: Math.max(0.002, span(u, 0.59, 0.6)), alpha:'],
  ['line', MO, 'the wax flies ten times as hard when the seal breaks (power 7): shards across the tiles about it [X19]', 'delay: delay + OPENING.break, power: 0.7, up: 0.6', 'delay: delay + OPENING.break, power: 7, up: 0.6'],
  ['own', SE, 'the sigil pressed in every seal is a speck (0.04 of the seal, not 0.36): whose seal it is can be told by its colour alone [X20]', 'const rs = r * 0.36;', 'const rs = r * 0.04;'],
  // ================ the mending of 2026-11-24 (the owner's answer to the page's defect the fifth round's check
  // found: a host that marches again while the page is open is opened again). The implementer's rewrites of the
  // lines that mending wrote — [Y01] and [Y07] are those lines as they were
  // ---- the rule (living/actors.mjs, in the key-free CI job): what is told once is a march
  ['again', AC, 'what is remembered of an opening is the HOST again, not the march: a host that marches a second time while the page is open has no opening played — the defect itself, as the page had it until 2026-11-24 [Y01]', Y_ONCE, 'once = k;'],
  ['again', AC, 'nothing is remembered of what was told: every look tells every open seal again [Y02]', 'seen.add(once);', ''],
  ['again', AC, 'what is remembered is the TURN alone: of two hosts whose seals are opened in one turn only the first is told [Y03]', Y_ONCE, 'once = `${Number(d.arriveBell)}`;'],
  ['again', AC, 'what is remembered is the host and the turn its record is READ in: a march is news again in each turn its record stays in the list [Y04]', Y_ONCE, 'once = `${k}|${facts.bell}`;'],
  ['again', AC, 'a march is remembered only once it is TOLD: one whose seal left from a place out of sight is news when that place comes into sight [Y05]', Z_SEEN, `${OPEN_FROM}\n    seen.add(once);`],
  // ---- the page (living/index.mjs): its memory of what was told, and of where a seal lay
  ['again', IX, 'the page hands the rule a fresh memory at every look: every open seal is news with every look [Y06]', 'const fresh = newOpenings(facts, { seen: openedSeen });', 'const fresh = newOpenings(facts, { seen: new Set() });'],
  ['again', IX, 'where a seal lay is remembered by its HOST alone: a seal that is opened without having been drawn breaks where the seal of an earlier march of its host was last drawn, where the opening of that earlier march was never read (one that is read puts the place away) — the line as it was until 2026-11-24 [Y07]', Y_SPOT, 'spot = lay,'],
  ['again', IX, 'where a seal lay is asked for by the turn its opening is READ in, not the turn its march arrived in: a seal the round opens — read in the turn after its own — does not break from the size it lay at (one read in its own arrival turn still does) [Y08]', Y_SPOT, 'spot = lay && lay.bell === facts.bell ? lay : null,'],
  ['again', IX, 'the turn of a seal\'s march is not kept with the place it lay: no seal is known to have lain anywhere, and none breaks from the size it lay at [Y09]', SEAL_LAY, 'sealAt.set(d.id, { x: d.tx, y: d.ty, r: d.r });'],
  // ================ the check of that mending (2026-11-24, another reviewer): its 25 rewrites of the mended lines
  // and of what the new tests claimed, as it wrote them — 18 passed all four files then. The 16 of those that a
  // player would see (or that leak) are here; two with nothing to see are in NOT_HELD below (a third, R17, ends
  // this list: the tests catch it now). Its own numbers are kept in brackets
  // ---- the rule (living/actors.mjs): what is remembered, and what is hidden of a later march
  ['again', AC, 'the turn in the memory is folded (mod 128): a host that marches again 128 turns after a march already told has no opening played [Z01, the check\'s R01]', Y_ONCE, 'once = `${k}|${Number(d.arriveBell) % 128}`;'],
  ['again', AC, 'host and turn are joined with nothing between them: host 12 in turn 3 and host 1 in turn 23 are one memory — the second is never told [Z02, R02]', Y_ONCE, 'once = k + Number(d.arriveBell);'],
  ['again', AC, 'a march of the viewer\'s OWN is not remembered: the moment it is no longer among the viewer\'s own its opening is told as another nation\'s [Z03, R06]', Z_SEEN, 'if (mine.has(k)) continue;\n    seen.add(once);\n    if (!isPlace(d.p, d.q, d.tile) || !sees(d.p, d.q, d.tile)) continue;'],
  ['again', AC, 'an opening told without its tile (out of sight) is told a SECOND time when that tile comes into sight within the three turns [Z04, R07]', Y_ONCE, 'once = `${k}|${Number(d.arriveBell)}|${o && isPlace(o.p, o.q, o.tile) ? sees(o.p, o.q, o.tile) : 0}`;'],
  ['again', AC, 'LEAK: of a host that has been opened before, the opening of a later march says WHERE IT ARRIVED whatever the viewer sees: the line names the tile, the spark flies there, the ring opens there [Z05, R08]', Z_THERE, `const there = isPlace(o.p, o.q, o.tile) && (sees(o.p, o.q, o.tile) || ${Z_EARLIER});`],
  ['again', AC, 'LEAK: of a host that has been opened before, a later march whose seal left from a place OUT OF SIGHT is told all the same: the seal breaks and the line is said over a tile the viewer does not see [Z06, R09]', OPEN_FROM, `if (mine.has(k) || !isPlace(d.p, d.q, d.tile) || (!sees(d.p, d.q, d.tile) && !${Z_EARLIER})) continue;`],
  // ---- the page (living/index.mjs): a later opening as it is played
  ['again', IX, 'with motion REDUCED, the ring of a host\'s LATER opening opens over the place the host LEFT, not on the tile it arrived on (the line still names the right tile) [Z07, R05]', Z_DID, `const did = late || hidden() ? false : playOpening(engine, engine.motionLevel?.() === 'reduced' && o.to && ${Z_LATER} ? { ...o, to: { ...o.from } } : o,`],
  ['again', IX, 'of a host\'s LATER opening the wax does not fly and no mist rises, and nothing sounds (what the engine is asked to let fly is nothing), at every motion level [Z08, R26]', Z_DID, `const did = late || hidden() ? false : playOpening(${Z_LATER} ? new Proxy(engine, { get: (t, k) => (k === 'emit' || k === 'sound' ? () => 0 : typeof t[k] === 'function' ? t[k].bind(t) : t[k]) }) : engine, o,`],
  ['again', IX, 'LEAK: of a host opened BEFORE, the line of a later opening that arrived out of sight is said over the tile it ARRIVED on, not the place it left: the caption points at the hidden tile [Z09, R24]', Z_DID, `const did = late || hidden() ? false : playOpening(engine, ${Z_LATER} && facts.due.find(x => String(x.host) === o.host)?.opened && !o.to ? { ...o, from: (({ p, q, tile }) => ({ p, q, tile }))(facts.due.find(x => String(x.host) === o.host).opened) } : o,`],
  // ---- where a seal lay, as the page looks at the board
  ['again', IX, 'the turn kept with the place a seal lay is the turn of the PICTURE, not of its march: a seal the round opens — drawn last in the turn AFTER its arrival turn, as on the page — breaks over the tile\'s middle from the small size [Z10, R10]', Z_LAY_BELL, 'bell: turn?.bell ?? null });'],
  ['again', IX, 'where the host\'s seal is in the cast\'s last making (the page looked from afar while it lay: it was not drawn) the place of the host\'s EARLIER seal is used [Z11, R11]', Y_SPOT, 'spot = lay && (lay.bell === o.bell || sealWas.get(id)) ? lay : null,'],
  ['again', IX, 'the place of an earlier seal of the host is used where the two marches are less than 30 turns apart [Z12, R19]', Y_SPOT, 'spot = lay && Math.abs(lay.bell - o.bell) < 30 ? lay : null,'],
  ['again', IX, 'a seal\'s place is kept only of a seal on the ROAD: one first drawn with its turn come is not known to have lain anywhere (breaks over the middle, from the small size) [Z13, R22]', Z_LAY_BELL, 'bell: sealWas.get(d.id)?.due ? (sealAt.get(d.id)?.bell ?? NaN) : Number(sealWas.get(d.id)?.arriveBell) });'],
  // ---- what the page's memories hold
  ['again', IX, 'the page remembers 40 marches, not 512: with 41 open in the list one opening is played again at every look [Z14, R14]', Z_CAP, 'if (openedSeen.size > 40) openedSeen.delete(openedSeen.values().next().value);'],
  ['again', IX, 'at the 513th march the page forgets ALL it has told: every seal opened in this turn or the first half of the last is opened again at once — in any long session, now that one entry is one march [Z15, R15]', Z_CAP, 'if (openedSeen.size > 512) openedSeen.clear();'],
  ['again', IX, 'the page remembers where 3 seals lay, not 64: of four in a picture one breaks over its tile\'s middle [Z16, R16]', 'if (sealAt.size > 64) sealAt.delete(sealAt.keys().next().value);', 'if (sealAt.size > 3) sealAt.delete(sealAt.keys().next().value);'],
  // ---- from NOT_HELD (2026-12-08): the cast's test makes such a list since 2026-12-02 ("one march a host"), and catches it
  ['again', AC, 'the list of marches whose turn has come holds EVERY march of a host, not one a host [R17]', 'if (!near(arrive) || told.has(host)) continue;', 'if (!near(arrive)) continue;'],
  // ================ the check of unit 4 (the join, 2026-12-08) and its mending, the same day: a training at a village
  // of the viewer's own is left to the page's stage while an order of this browser's own to train there has had no
  // last word — told apart by the order's mark, waited for OWN_ORDER_MS at most — and for OWN_TRAIN_MS after one
  // landed; a living map put back on after its page held it takes the trainings it finds at its first look as no
  // news; `stop` takes a living map off once, and gives the map back only by the one that is on. The implementer's
  // rewrites of the lines that mending wrote — [U11]–[U15] are the four the unit's paper ran one by one before the
  // check (the guard as it was then, put to the lines there now) and one more; two more are in NOT_HELD below
  // ---- living/index.mjs: a training at a village of the viewer's own, and this browser's orders to train there
  // (unit 6, 2026-12-09: the stage walks no recruits in while the living map is on — fx/stage.mjs
  // setRecruitsElsewhere —, and a record that waits for its order's last word is held and played after it, news for
  // WAITED_NEWS_MS from the word. [U01], [U02], [U06], [U09], [U10] are written anew for the same rules in the lines of
  // now, and the words of [U04], [U11], [U12], [U15] say what they do now. Five held the landings the stage's were
  // told by, which are gone, and are no longer run — the record of them: [U07] a landing not kept, [U08] a landing
  // kept for ever, [U13] a landing at any village, [U14] a landing kept 15 s, all of `keep(ownLanded, …)` and of
  // OWN_TRAIN_MS; [U35] a landing heard of again keeping its first place among the sixteen)
  ['order', IX, 'a training at a village of the viewer\'s own is played at once where an order of this browser\'s own to train there has been set out or sent and has had no last word yet: its recruit walks in under the order\'s waiting tag, before the order has landed [U01]', 'if (waiting(k)) { keep(heldTrains, t.seq, { t, k }); continue; }', ''],
  ['order', IX, 'an order the page says is refused (the chain refused it, or the page stopped asking with no answer) is waited for all the same: a training read at that village is held until the order is no longer waited for, and played by no one [U02]', "if (type !== 'action:landed' && type !== 'action:refused') {", "if (type !== 'action:landed') {"],
  ['order', IX, 'the word that an order is refused is not heard: the same, by another road [U03]', "['action:busy', 'action:sent', 'action:landed', 'action:refused']", "['action:busy', 'action:sent', 'action:landed']"],
  ['order', IX, 'orders are told apart by their village, not by their mark: of two orders to train at one village, one refused and one with no last word yet, the refusal ends the wait for both — the training is played at once, under the other\'s waiting tag [U04]', 'const id = a.id === undefined || a.id === null ? `at ${k}` : String(a.id);', 'const id = `at ${k}`;'],
  ['order', IX, 'an order with no last word is waited for without end: a training read at that village is played by no one, however long ago the order was sent [U05]', 'wall() - o.at < OWN_ORDER_MS', 'true'],
  ['order', IX, 'how long an order is waited for is counted from the first word of it (set out), not the last (sent): one set out long before it was sent is no longer waited for while the page still follows it [U06]', '{ keep(ownOrders, id, { k, at: wall() }); return; }', '{ if (!ownOrders.has(id)) keep(ownOrders, id, { k, at: wall() }); return; }'],
  ['order', IX, 'a training held back while an order waits is not looked at again: when the order lands, or is refused, it is played by no one [U09]', 'for (const [seq, h] of heldTrains) if (!waiting(h.k)) { heldTrains.delete(seq); news.push({ ...h.t, waited: true }); }', ''],
  ['order', IX, 'an order that has had its last word — landed, or refused — is still waited for: a training read at its village is held until the order is no longer waited for, and played by no one [U10]', 'ownOrders.delete(id);', ''],
  ['order', IX, 'only the landing and the refusal of an order are heard (the guard of 2026-11-19 heard the landing alone): a training read before its order lands is played at once, under the order\'s waiting tag (before unit 6 the stage walked the recruits in again as the order landed — the entry played twice that the screen check of unit 4 saw) [U11]', "['action:busy', 'action:sent', 'action:landed', 'action:refused']", "['action:landed', 'action:refused']"],
  ['order', IX, 'an order to train at ANY village of the viewer\'s holds back the trainings of every village of the viewer\'s: one at another village waits for that order\'s word [U12]', 'if (o.k === k && wall() - o.at < OWN_ORDER_MS) return true;', 'if (wall() - o.at < OWN_ORDER_MS) return true;'],
  ['order', IX, 'every order at a village is heard as one to train: after an order to build there, a training of another window\'s is held back until that order\'s word [U15]', "if (a?.name !== 'Train' || !a.tile) return;", 'if (!a?.tile) return;'],
  // ---- living/index.mjs: a living map put back on after its page held it
  ['putback', IX, 'a living map put back on after its page held it plays the trainings it finds at its first look: the one it was taken off over is played a second time [U16]', 'let trainingsPrimed = putBack !== true;', 'let trainingsPrimed = true;'],
  ['putback', IX, 'a living map put back on takes its first look before the page has read the public log: the trainings the log brings next, made before it was put back, are played as news [U17]', 'if (!fs.chronicle) return;\n      trainingsPrimed = true;', 'trainingsPrimed = true;'],
  ['putback', IX, 'the look of a second that takes a living map off as its page turns out to be held does not say the next one is put back: the one put on when the page is no longer held plays what it finds at its first look [U18]', 'holdOff({ map, engine: pageEngine, fs, why, putBack: true })', 'holdOff({ map, engine: pageEngine, fs, why })'],
  ['putback', IX, 'the hold does not pass on that the living map it puts on is put back: the same, by another road [U19]', 'startLiving({ map, engine, fs, putBack })', 'startLiving({ map, engine, fs })'],
  ['putback', IX, 'a living map put on for the first time takes its first look as no news too: a training made in the last 45 seconds before it was put on is not played [U20]', 'let trainingsPrimed = putBack !== true;', 'let trainingsPrimed = false;'],
  // ---- living/index.mjs: `stop` of a handle that is no longer on
  ['handle', IX, 'the `stop` of a living map no longer on (a handle kept from before its page held it) gives the map back as it was before THAT one: the living map put back on since loses its handle, its source, its far view, while its layers go on [U21]', 'if (map.living !== api) { if (!map.living) map.livingHeld?.stop?.(); return; }', ''],
  ['handle', IX, 'the `stop` of a living map no longer on does not end the hold its page is in: a living map is put on again when the page is no longer held, though the handle was told to stop [U22]', '{ if (!map.living) map.livingHeld?.stop?.(); return; }', '{ return; }'],
  // ---- the second round of that check (2026-12-08): what no test held — how many orders and landings are kept, how
  // long a training is news, what a living map put back on notes of its first look, and what the stop of an old
  // handle leaves of the one put back on besides its source, its far marks and `map.living` ([U25], [U26], [U28] and
  // [U29] are the check's own M1, M3, M3b and M2; [U30]–[U32] its M4 in three)
  ['order', IX, 'one order is kept, not sixteen (and one record that waits): an order to train at another village heard since makes the one here forgotten — a training read here is played at once, under its order\'s waiting tag [U25]', 'if (m.size > 16) m.delete(m.keys().next().value);', 'if (m.size > 1) m.delete(m.keys().next().value);'],
  ['order', IX, 'a training is news here for 90 seconds of the viewer\'s own time, not 45: one done 46 to 90 seconds before it is read is played (until unit 6: read 75 to 90 seconds after its order landed, a training the stage had played was played again here) [U26]', 'fresh: 45 * rate });', 'fresh: 90 * rate });'],
  ['order', IX, 'a training is news here for 45 seconds of the world\'s clock, whatever it runs at: in a world faster than the viewer\'s own time — the demo\'s runs fifty times as fast, a turn of twelve seconds — a training made elsewhere, read more than a second after it was done, is played by no one [U27]', 'fresh: 45 * rate });', 'fresh: 45 });'],
  ['putback', IX, 'a living map put back on notes, of the trainings at its first look, those of the last 90 seconds as there at that look, not those of 45: what it reads back (`moments()`) holds some that were no news [U28]', 'fresh: 45 * rate })) note(', 'fresh: 90 * rate })) note('],
  ['handle', IX, 'the `stop` of a living map no longer on gives the map back its own label pass: the lines of the living map put back on since are placed without the map\'s own words of the frame — one may stand over a village\'s plate [U29]', 'if (map.living !== api) { if (!map.living) map.livingHeld?.stop?.(); return; }', 'if (labelPassWas) map.labelPass = labelPassWas; else delete map.labelPass;\n      if (map.living !== api) { if (!map.living) map.livingHeld?.stop?.(); return; }'],
  ['handle', IX, 'the `stop` of a living map no longer on gives the board\'s painters their seams back: while the living map put back on since stays on, the board draws as it did without it — every village smokes again, the scaffolds no longer rise by stages, the forge and the figures are where and as large as they were, the towns are the kit\'s [U30]', 'if (map.living !== api) { if (!map.living) map.livingHeld?.stop?.(); return; }', 'setScaffoldStages(false); setSmokeRule(null); setWorkshopPlace(null); setCharacterBeside(null);\n      setVillageDetail(null); setReliefDetail(null); setReliefKinds(null); setPatchHaze(false); setCentreFree(null);\n      setCharacterShare(1); setMarcherShare(1); setCharacterGround(null); setCharacterEdge(null); setMarcherEdge(null);\n      if (map.living !== api) { if (!map.living) map.livingHeld?.stop?.(); return; }'],
  ['handle', IX, 'the `stop` of a living map no longer on takes the land\'s detail off the map\'s art, and the look of the keeps\' forts: while the living map put back on since stays on, the land is drawn without its detail, every fort the kit\'s one [U31]', 'if (map.living !== api) { if (!map.living) map.livingHeld?.stop?.(); return; }', 'if (map.art) { delete map.art.landDetail; delete map.art.landDetailSig; delete map.art.landOwnsLow; delete map.art.landCalm; delete map.art.landOver; delete map.art.woodKinds; delete map.art.landStanding; delete map.art.standSig; delete map.art.villageLook; }\n      if (map.keeps) map.keeps.fortLook = null;\n      if (map.living !== api) { if (!map.living) map.livingHeld?.stop?.(); return; }'],
  ['handle', IX, 'the `stop` of a living map no longer on takes off the caps of the map\'s kept pictures: while the living map put back on since stays on, a large window paints the whole land on every frame again [U32]', 'if (map.living !== api) { if (!map.living) map.livingHeld?.stop?.(); return; }', 'delete map.stillMax; delete map.apronMax;\n      if (map.living !== api) { if (!map.living) map.livingHeld?.stop?.(); return; }'],
  // ---- the third round of that check (2026-12-08): what it said no test read — an order or a landing heard of again
  // (sixteen are kept, the one last heard of longest ago forgotten first: [U33] for both, [U35] for a landing alone),
  // and of the stop of an old handle nine of the fourteen seams; of those the board's test reads the smoke's rule
  // since ([U34]), the switch's test the rest but one (fog-mutants.mjs I27–I40)
  ['order', IX, 'an order heard of again keeps its first place among the sixteen kept: at this village, at fifteen others, here again and at one more, the one here is forgotten — a training read here is played at once, under its order\'s waiting tag (until unit 6: and by the stage again when its order landed) [U33]', 'const keep = (m, k, v) => { m.delete(k); m.set(k, v); if (m.size > 16) m.delete(m.keys().next().value); };', 'const keep = (m, k, v) => { m.set(k, v); if (m.size > 16) m.delete(m.keys().next().value); };'],
  ['handle', IX, 'the `stop` of a living map no longer on gives the smoke back its old rule: while the living map put back on since stays on, every village smokes again — where it says smoke is something burning [U34]', 'if (map.living !== api) { if (!map.living) map.livingHeld?.stop?.(); return; }', 'setSmokeRule(null); if (map.living !== api) { if (!map.living) map.livingHeld?.stop?.(); return; }'],
  // ([U35] — a landing heard of again keeping its village's first place among the sixteen landings kept — is no longer
  // run: unit 6 took the landings the stage's were told by away. Its record is above, with the four others)
  // ================ unit 5 (the reserve's footing, 2026-12-08: 938): the recruit of a training this map plays comes
  // up the gate road from where the land allows a figure (living/paint.mjs entryFrom). The implementer's rewrites of
  // the three lines that unit gave living/index.mjs — asked before the training is played, handed to the walk, kept
  // with the moment —: the board's test holds all six; the third, [U38], by a picture from a zoom of 0.6, where the
  // map does not draw the living map's own character (where the recruit sets out is asked of the figure as tall as it
  // is drawn from the opening view, whatever the zoom: the zoom says only which characters the map draws there —
  // living/paint.mjs reserveSpots. While the figure was asked as tall as it is drawn at the zoom, pictures from close
  // held it: in the board's own world's picture, at zoom 1.15, a figure is drawn no larger than at 1)
  ['footing', IX, 'the walk of a training\'s recruit is not handed where it sets out: it comes up from the left of the gate road whatever lies there — over the water, where a lake lies there [U36]', 'seed: Number(t.seq) || 0, from });', 'seed: Number(t.seq) || 0 });'],
  ['footing', IX, 'the moment of a training played here does not keep where its recruit set out (what `moments()` reads back has no `from`) [U37]', 'played: !!h, from, ...(t.waited', 'played: !!h, ...(t.waited'],
  ['footing', IX, 'where the recruit sets out is asked of a picture at zoom 1, whatever the picture\'s: in a picture from a zoom of 0.6, where the map does not draw the living map\'s own character, the recruit still turns away from it — to the right of the road, for a character no one sees [U38]', 'entryFrom(tiles, tile, seen?.view?.zoom ?? 1, map.art?.tokens ?? [])', 'entryFrom(tiles, tile, 1, map.art?.tokens ?? [])'],
  ['footing', IX, 'where the recruit sets out is asked without the map\'s figures: it sets out through the player\'s character [U39]', 'entryFrom(tiles, tile, seen?.view?.zoom ?? 1, map.art?.tokens ?? [])', 'entryFrom(tiles, tile, seen?.view?.zoom ?? 1, [])'],
  ['footing', IX, 'where the recruit sets out is asked without the board\'s tiles: every hex but the village\'s own is one nothing is known of, and it sets out on the left whatever lies there [U40]', 'entryFrom(tiles, tile, seen?.view?.zoom ?? 1, map.art?.tokens ?? [])', 'entryFrom([], tile, seen?.view?.zoom ?? 1, map.art?.tokens ?? [])'],
  ['footing', IX, 'where the recruit sets out is not asked: it comes up from the left whatever lies there, and the moment keeps nothing of it [U41]', 'const from = entryFrom(tiles, tile, seen?.view?.zoom ?? 1, map.art?.tokens ?? []);', 'const from = undefined;'],
  // (the second check of unit 5 (2026-12-08): two of its own rewrites of that line passed every test — no character
  // of the board's test said whose it was, and no picture there left the zoom unknown. Its characters say since that
  // they are the viewer's own, as the map's tokens do, and one training is read from afar)
  ['footing', IX, 'where the recruit sets out is asked without the viewer\'s own character: it sets out through the player\'s own figure [U42]', 'entryFrom(tiles, tile, seen?.view?.zoom ?? 1, map.art?.tokens ?? [])', 'entryFrom(tiles, tile, seen?.view?.zoom ?? 1, (map.art?.tokens ?? []).filter(t => !t.character?.own))'],
  ['footing', IX, 'where the picture\'s zoom is not known, a zoom of 0.6 is asked, where the map does not draw the living map\'s own character: the recruit sets out through it [U43]', 'entryFrom(tiles, tile, seen?.view?.zoom ?? 1, map.art?.tokens ?? [])', 'entryFrom(tiles, tile, seen?.view?.zoom ?? 0.6, map.art?.tokens ?? [])'],
  // (the third check of unit 5 (2026-12-09): five of its own rewrites of the lines that hand the map's own figures of
  // the frame to the four painters of the reserve's row and to where the recruit sets out passed every test — the
  // board's test put a player's character only where a recruit sets out, and only the viewer's own. It holds since
  // that another player's character there sends the recruit from the right front, and has a test of the row: another
  // player's character where the row stands first sends its figures, the trodden earth under them, their boxes and
  // its line to the right of the gate road; the viewer's own over the gateway of a village shut round its front leaves
  // there no figure and no trodden earth, and the line alone. The tests were mended for these after that check's
  // last round: that mending has had no independent look)
  ['footing', IX, 'the lines are written as if no player\'s character stood on the map: the reserve\'s line stands under the row it would have on the left of the gate road, while its figures stand on the right, clear of another player\'s character [U44]', 'centre: { x: v.x, y: v.y }, tokens, bell:', 'centre: { x: v.x, y: v.y }, tokens: tokens.filter(t => !t.character), bell:'],
  ['footing', IX, 'the boxes the lines keep clear of are taken as if no player\'s character stood on the map: the row\'s on the left of the gate road, where no figure stands, and none of the character itself [U45]', 'figureBoxes(shown, { tiles, zoom: v.zoom, g, tokens })', 'figureBoxes(shown, { tiles, zoom: v.zoom, g, tokens: tokens.filter(t => !t.character) })'],
  ['footing', IX, 'the figures of the reserve are painted as if no player\'s character stood on the map: on the left of the gate road, under another player\'s character standing there [U46]', 'drawn, tokens: map.art?.tokens ?? [], bell:', 'drawn, tokens: (map.art?.tokens ?? []).filter(t => !t.character), bell:'],
  ['footing', IX, 'the trodden earth is laid as if no player\'s character stood on the map: under the row the reserve would have on the left of the gate road, while its figures stand on the right [U47]', '{ tokens: map.art?.tokens ?? [], drawn })', '{ tokens: (map.art?.tokens ?? []).filter(t => !t.character), drawn })'],
  ['footing', IX, 'where the recruit sets out is asked without other players\' characters: it sets out through another player\'s figure standing on the left front [U48]', 'entryFrom(tiles, tile, seen?.view?.zoom ?? 1, map.art?.tokens ?? [])', 'entryFrom(tiles, tile, seen?.view?.zoom ?? 1, (map.art?.tokens ?? []).filter(t => !t.character || t.character.own))'],
  // ================ unit 6 (the recruits, 2026-12-09: the owner's answer to 968): while the living map is on, the page's
  // stage walks no recruits in as an order of this browser's own to train lands (fx/stage.mjs setRecruitsElsewhere,
  // set by the living map, given back in its `stop`): the living map walks its one recruit in from the record of that
  // training. A record read while such an order at its village has had no last word waits for that word (`heldTrains`)
  // and plays after it, news for WAITED_NEWS_MS from the word that left no order there waiting; no word, no news. The
  // implementer's, written before that unit's check (the rows of unit 4 written anew for it are above, with theirs)
  ['recruits', IX, 'a record that waited is never let go: one whose order had its word is played at the next picture of the board however long after — a page hidden for minutes —, and one whose order never had a word is played as the order stops being waited for [U49]', '    for (const [seq, h] of heldTrains) if (!waiting(h.k) && !(wall() - (h.word ?? -Infinity) <= WAITED_NEWS_MS)) heldTrains.delete(seq);\n', ''],
  ['recruits', IX, 'no word, news all the same: a record that waited for an order that never had a last word is played as the order stops being waited for (OWN_ORDER_MS after its latest word) [U50]', '(h.word ?? -Infinity)', '(h.word ?? wall())'],
  ['recruits', IX, 'a record that waited is news for 90 seconds from its order\'s word, not 45 — longer than a record read is news: a page shown again 45 to 90 seconds after the word plays an entry that is no news [U51]', 'export const WAITED_NEWS_MS = 45000;', 'export const WAITED_NEWS_MS = 90000;'],
  ['recruits', IX, 'the word an order has is not kept with the records that waited for it: a record whose order has landed, or been refused, is let go at the next look, played nowhere [U52]', '    if (!waiting(k)) for (const h of heldTrains.values()) if (h.k === k) h.word = wall();\n', ''],
  ['recruits', IX, 'the word of an order at ANY village is taken as the word of every record that waited: a record whose order had its word long ago is made news again by a landing at another village, and played after it [U53]', 'if (h.k === k) h.word = wall();', 'h.word = wall();'],
  ['recruits', IX, 'a record that waited is not noted as having waited: what `moments()` reads back says nothing of it [U54]', 'news.push({ ...h.t, waited: true })', 'news.push(h.t)'],
  ['recruits', IX, 'a record that waited is let out of its wait whether the board is being drawn or not: a picture asked of a hidden page — or of one seen from afar — after the order\'s word loses it, and the board shown again plays nothing [U55]', '    if (!tiles.length || hidden()) return;\n    const news = newTrainings(facts.trains, { now: facts.now, seen: seenTrainings, fresh: 45 * rate });\n    // (…and a record whose order has had its word since it began to wait is news with them, once)\n    for (const [seq, h] of heldTrains) if (!waiting(h.k)) { heldTrains.delete(seq); news.push({ ...h.t, waited: true }); }', '    const back = [];\n    for (const [seq, h] of heldTrains) if (!waiting(h.k)) { heldTrains.delete(seq); back.push({ ...h.t, waited: true }); }\n    if (!tiles.length || hidden()) return;\n    const news = [...newTrainings(facts.trains, { now: facts.now, seen: seenTrainings, fresh: 45 * rate }), ...back];'],
  ['recruits', IX, 'records wait without a bound: of seventeen read on one order\'s way, every one is played after its landing (sixteen at most are kept, the one read longest ago let go first) [U56]', 'if (waiting(k)) { keep(heldTrains, t.seq, { t, k }); continue; }', 'if (waiting(k)) { heldTrains.set(t.seq, { t, k }); continue; }'],
  ['recruits', IX, 'the living map does not tell the page\'s stage that the recruits are its own: an order to train that lands has its recruits walked in twice — the stage\'s file of three to six from before the village, a lake where there is one, and the living map\'s recruit [U57]', '  setRecruitsElsewhere(() => !barred());\n', ''],
  ['recruits', IX, 'a record that waited is read again as any other, as until unit 6: played at the next look only while it is news by its own time — an order that took more than 45 seconds to land has no recruit at all —, and noted as not having waited [U58]', '{ heldTrains.delete(seq); news.push({ ...h.t, waited: true }); }', '{ heldTrains.delete(seq); seenTrainings.delete(seq); }'],
  ['recruits', IX, 'taken off, the living map leaves the stage\'s seam saying the recruits are walked in elsewhere: with no living map on, an order to train lands with no recruit at all [U59]', '      setRecruitsElsewhere(null);\n', ''],
  // (the first round of unit 6's check, 2026-12-09: three that passed every test then — each look of the board's
  // training test came after the order's word, and the stage's seam was asked of a page that was shown; the board's
  // test was mended for them)
  ['recruits', IX, 'a record that waits is let go at a look before its order\'s word: read on the order\'s way, the board drawn again before the landing, it is played nowhere — the order\'s recruit walks in nowhere, the stage walking none [U60]', 'if (!waiting(h.k) && !(wall() - (h.word', 'if (!(wall() - (h.word'],
  ['recruits', IX, 'a word of an order is taken as the word of the records at its village while another order there still waits: one read while that other waited is played after the first\'s landing, as the other stops being waited for with no word [U61]', '    if (!waiting(k)) for (const h of heldTrains.values()) if (h.k === k) h.word = wall();\n', '    for (const h of heldTrains.values()) if (h.k === k) h.word = wall();\n'],
  ['recruits', IX, 'the stage\'s seam says the living map\'s only while the page is shown: an order that lands while the page is hidden has the stage walk its recruits in, and the living map its one too once the page is shown again within the news — twice [U62]', 'setRecruitsElsewhere(() => !barred());', 'setRecruitsElsewhere(() => !barred() && !hidden());'],
  // (the second round of unit 6's check, 2026-12-09: six that passed every test then, and one — [U69] — that the
  // fog's test caught only because its last picture of an order happens to be a far one. No other village's order was
  // on its way as this one landed, each look before the word was near and of a page shown, each record that waited for
  // no word was read just after the sending, and no test read the stage's seam of a living map put back on, or from
  // afar of its own will; the board's test was mended for them. That round's R02, R05 in two parts, R11, R06, R09, R03)
  ['recruits', IX, 'a word of an order is taken as the word of the records at its village only where no order at ANY village still waits: one read on its way, an order at another village still on its way as it lands, is let go at the next look — played nowhere [U63]', 'if (!waiting(k)) for (const h of heldTrains.values())', 'if (![...ownOrders.values()].some(o => wall() - o.at < OWN_ORDER_MS)) for (const h of heldTrains.values())'],
  ['recruits', IX, 'a picture asked of a hidden page lets go the records that wait for their order\'s word: read on the order\'s way, the page hidden for a picture before the landing, it is played nowhere [U64]', '    if (!tiles.length || hidden()) return;\n    const news = newTrainings', '    if (hidden()) for (const [seq, h] of heldTrains) if (waiting(h.k)) heldTrains.delete(seq);\n    if (!tiles.length || hidden()) return;\n    const news = newTrainings'],
  ['recruits', IX, 'a picture of a board that holds no tiles lets go the records that wait for their order\'s word: read on the order\'s way, a picture with no tiles before the landing, it is played nowhere [U65]', '    if (!tiles.length || hidden()) return;\n    const news = newTrainings', '    if (!tiles.length) for (const [seq, h] of heldTrains) if (waiting(h.k)) heldTrains.delete(seq);\n    if (!tiles.length || hidden()) return;\n    const news = newTrainings'],
  ['recruits', IX, 'a look from afar lets go the records that wait for their order\'s word: read on the order\'s way, the board seen from afar before the landing, it is played nowhere [U66]', '    if (!tiles.length || hidden()) return;\n    const news = newTrainings', "    if (seen?.lod !== 'tile') for (const [seq, h] of heldTrains) if (waiting(h.k)) heldTrains.delete(seq);\n    if (!tiles.length || hidden()) return;\n    const news = newTrainings"],
  ['recruits', IX, 'a record that waits takes the time it was read for its order\'s word: read in the last 45 seconds its order is waited for, with no word ever, it is played as its order stops being waited for — an entry no answer said [U67]', 'if (waiting(k)) { keep(heldTrains, t.seq, { t, k }); continue; }', 'if (waiting(k)) { keep(heldTrains, t.seq, { t, k, word: wall() }); continue; }'],
  ['recruits', IX, 'a living map put back on after its page held it does not tell the page\'s stage that the recruits are its own: an order to train that lands then has its recruits walked in twice — the stage\'s file and the living map\'s recruit [U68]', '  setRecruitsElsewhere(() => !barred());\n', '  if (putBack !== true) setRecruitsElsewhere(() => !barred());\n'],
  ['recruits', IX, 'the stage\'s seam says the living map\'s only while the board is seen near: an order that lands while the page is seen from afar has the stage walk its recruits in, and the living map its one too — twice [U69]', 'setRecruitsElsewhere(() => !barred());', "setRecruitsElsewhere(() => !barred() && (seen?.lod ?? 'tile') === 'tile');"],
  // (the third round of unit 6's check, 2026-12-09: two that passed every test then — no look before an order's word
  // was of a board that holds tiles but not the village's, as when the map is moved far from it. That round's H2 and
  // H8; the board's test was mended for them)
  ['recruits', IX, 'a picture of a board that holds tiles but not a record\'s village lets go the records that wait there for their order\'s word: read on the order\'s way, the map moved far from the village and back before the landing, it is played nowhere [U70]', '    if (!tiles.length || hidden()) return;\n    const news = newTrainings', '    if (!tiles.length || hidden()) return;\n    for (const [seq, h] of heldTrains) if (waiting(h.k) && !villageTile(tiles, h.t)) heldTrains.delete(seq);\n    const news = newTrainings'],
  ['recruits', IX, 'every record that waits is let out of its wait at every look that may play, to be held again where an order at its village still waits — which one whose village the board does not hold never comes to: read on the order\'s way, the map moved far from the village and back before the landing, it is played nowhere [U71]', 'for (const [seq, h] of heldTrains) if (!waiting(h.k)) {', 'for (const [seq, h] of heldTrains) if (h) {'],
  // ---- from NOT_HELD (the third round of unit 6's check, 2026-12-09): two of its second round, said to change nothing
  // a player sees — a record let out at a look is held again while an order at its village waits —, do: one let out at
  // a board that does not hold its village is lost there. The board's test has such a look between two words now
  ['recruits', IX, 'a record that waited is let out of its wait once its order had a word, though another order at its village waits again — held again only where the board holds its village: read on its way, landed, another set out there, the map moved far from the village and back before that other lands, it is played nowhere [U72, the second round of unit 6\'s check: its R01]', 'for (const [seq, h] of heldTrains) if (!waiting(h.k)) {', 'for (const [seq, h] of heldTrains) if (h.word !== undefined) {'],
  ['recruits', IX, 'a record that waited is let out of its wait once its order had a word, or no order at its village waits: as [U72] [U73, R12]', 'for (const [seq, h] of heldTrains) if (!waiting(h.k)) {', 'for (const [seq, h] of heldTrains) if (h.word !== undefined || !waiting(h.k)) {'],
].map(([kind, file, name, find, put]) => ({ kind, file, name, find, put }));

// `--not-held`: rewrites a check brought that the tests do NOT catch, each with why it is left so. The tool runs them
// and says of each whether that is still so (MISSED): one that is caught now belongs in the list above.
// [the kind, the module, what it does, the exact text it replaces, the replacement, why no test catches it]
// (Until the fifth round this held T08 of the third pass — every line written with no opacity: the map's own tag
// painter sets a tag's opacity itself, map/hostmarks.mjs paintBellTag, so the plates and the words are written all
// the same, and what the rewrite makes clear is the thin line of a line that has to stand away; no test had such a
// line. The board's test has one now, and T08 is in the list above.)
// (Since 2026-11-24 it holds two of the check of the mending of that day — its R12 and R13: neither changes anything
// a player sees. It held its R17 too, until `--not-held` found on 2026-12-08 that the cast's test catches it.)
// (Since 2026-12-08 it holds two of the implementer's rewrites of the mending of unit 4's check — [U23] and [U24]:
// one is of a line that is never reached, the other changes nothing a player sees.)
// (From 2026-12-09 it held two of the second round of unit 6's check too — its R01 and R12, written here as changing
// nothing a player sees —, until that check's third round, the same day, found what they change: a record let out of
// its wait at a board that does not hold its village is lost there. They are in the list above, [U72] and [U73].)
const NOT_HELD = [
  ['again', IX, 'the place a seal lay is not put away when its opening is read [the check\'s R12]', '      sealAt.delete(id);\n', '',
    'nothing a player sees: the turn kept with the place keeps it from the host\'s next march, and the page keeps 64 places at most'],
  ['again', IX, 'the place a seal lay is kept of a HELD seal too [R13]', "if (d.part === 'seal' && !d.own && !held.has(d.id)) {", "if (d.part === 'seal' && !d.own) {",
    'nothing a player sees: a held seal lies where it lay, and what is kept of it then carries no turn of a march — it is never used'],
  ['putback', IX, 'a living map held at once as it is asked for (`startLiving`\'s own hold) does not pass on that it is put back [U23]', 'holdOff({ map, engine: pageEngine, fs, why, putBack })', 'holdOff({ map, engine: pageEngine, fs, why })',
    'never reached with `putBack`: only `holdOff` says it, and it asks for a living map only when the page is no longer held — `startLiving` asks again in the same turn, is told the same, and does not hold'],
  ['handle', IX, 'a living map taken off is taken off again by every later `stop` of its handle [U24]', '        stopped = true;\n', '',
    'nothing a player sees: what it does again is each safe to do twice — its own removers (the engine\'s look for what they remove, the bus\'s is a delete), its own timers already cleared, its own light\'s parts, a sound already stopped —; what is shared with the map is still given back only by the living map that is on'],
].map(([kind, file, name, find, put, why]) => ({ kind, file, name, find, put, why }));

// `--self`: what is no verdict on the tests — none of these may be called CAUGHT, or MISSED
// [what it is, the module, the exact text it replaces, the replacement, the seconds its run is given (default: CAP)]
const EPS = 'const TAU = Math.PI * 2, EPS = 1e-6;';
const NO_VERDICTS = [
  ['a TypeError as the module loads', RI, EPS, 'const TAU = Math.PI * 2, EPS = null.x;'],
  ['a RangeError as the module loads', RI, EPS, 'const TAU = Math.PI * 2, EPS = new Array(-1);'],
  ['a plain Error as the module loads', RI, EPS, "const TAU = Math.PI * 2, EPS = 1e-6; throw new Error('no program');"],
  ['a name that is not there as the module loads (ReferenceError)', RI, EPS, 'const TAU = Math.PI * 2, EPS = nowhere;'],
  ['text that is no JavaScript (SyntaxError)', RI, EPS, 'const TAU = = 1;'],
  ['a TypeError as living/paint.mjs loads', PA, 'const hash01 = s => {', 'const nothing = undefined.y; const hash01 = s => {'],
  ['the painter throws a TypeError inside the tests', PA, 'const arcs = ringArcs(ring.share);', 'const arcs = ringArcs(ring.share); null.x;'],
  // what the page itself catches: the living map goes on with an empty cast and warns, and the tests then miss what
  // is not painted — by assertions
  ['the living map throws as it makes its cast, and catches it (it warns "living map:")', IX, 'const wait = Math.max(0, TOLL_CLEAR - (wall() - tolledAt) / 1000);', 'const wait = null.x;'],
  // what looks like an assertion and is none
  ['the painter throws a TypeError whose message has a line that reads like an assertion\'s', PA, 'const arcs = ringArcs(ring.share);', "const arcs = ringArcs(ring.share); throw new TypeError(\"no painter\\n  code: 'ERR_ASSERTION'\\n  name: 'AssertionError'\");"],
  ['the painter throws an Error that carries the code of an assertion', PA, 'const arcs = ringArcs(ring.share);', "const arcs = ringArcs(ring.share); throw Object.assign(new Error('no painter'), { code: 'ERR_ASSERTION' });"],
  // what ends before a test has run, with exit code 0; and what never ends (given `cap` seconds, not the tool's CAP)
  ['the module ends the run as it loads, exit code 0', RI, EPS, 'const TAU = Math.PI * 2, EPS = 1e-6; process.exit(0);'],
  ['the module prints a line that reads like the runner\'s count of a whole file, then ends the run, exit code 0', RI, EPS, "const TAU = Math.PI * 2, EPS = 1e-6; console.log('# tests 18'); process.exit(0);"],
  ['the module never finishes loading', RI, EPS, 'const TAU = Math.PI * 2, EPS = 1e-6; for (;;) {}', 12],
].map(([name, file, find, put, cap]) => ({ kind: 'no verdict', file, name, find, put, cap }));

/**
 * Run one test file, with rewrite `m` (none: the file as it stands), for `cap` seconds at the most:
 * `{ok, tests, failed: [{title, assertion, file}], warned, late}` — `ok`: it ended with exit code 0; `tests`: how
 * many tests the runner says it ran (−1: it does not say); `failed`: every test the runner reports as failed —
 * `assertion`: by an assertion (in the test's own report, as the runner writes it: `code: 'ERR_ASSERTION'` and
 * `name: 'AssertionError'`, each a line of its own two spaces in — a line of an error's message is farther in),
 * `file`: what failed is the file itself (it did not load, or it ended badly outside a test) —; `warned`: the page
 * said it had caught a throw; `late`: it did not end in time, and the runner and every process it had started were
 * stopped.
 */
function run(test, m = null, cap = CAP) {
  const env = { ...process.env };
  for (const k of ['FEED_MUTANT_FILE', 'FEED_MUTANT_FIND', 'FEED_MUTANT_PUT', 'FEED_MUTANT_AT', 'FEED_MUTANT_REV']) delete env[k];
  if (m) Object.assign(env, { FEED_MUTANT_FILE: m.file, FEED_MUTANT_FIND: JSON.stringify(m.find), FEED_MUTANT_PUT: JSON.stringify(m.put) });
  return new Promise(done => {
    // (the runner starts ANOTHER process for the test file; stopping the runner alone leaves that one running — a
    // rewrite that never ends then spins for ever, with no parent. Until 2026-11-23 this tool did that, and so did
    // feed-mutants: 41 such processes were found on this machine, 35 of them a day old. The runner is started
    // through run-group.mjs, `detached`: that one leads a process group of its own, with the runner and the test
    // process in it. The whole group is stopped: by this tool at the cap and when the run has ended, and by
    // run-group.mjs itself when this tool — whose process id it is given — is gone, and five seconds after the cap)
    const child = spawn(process.execPath, ['--import', GUARD, GROUP, String(cap + 5), String(process.pid), process.execPath, '--import', GUARD, ...(m ? ['--import', HOOK] : []), '--test', '--test-reporter=tap', test], { cwd: root, env, detached: true });
    let out = '', late = false;
    RUNNING.add(child.pid);
    const stop = setTimeout(() => { late = true; stopGroup(child.pid); }, cap * 1000);
    child.stdout.on('data', d => { out += d; });
    child.stderr.on('data', d => { out += d; });
    child.on('close', status => {
      clearTimeout(stop);
      // (whatever the runner left behind goes with it: a test process that outlived its runner is no one's)
      stopGroup(child.pid);
      RUNNING.delete(child.pid);
      const lines = out.split('\n'), failed = [];
      for (let i = 0; i < lines.length; i++) {
        const hit = /^not ok \d+ - (.*)$/.exec(lines[i]);
        if (!hit) continue;
        // (its report: the lines up to the next test's)
        let code = '', name = '';
        for (let j = i + 1; j < lines.length && !/^(ok|not ok) \d+ - |^1\.\.\d+|^# /.test(lines[j]); j++) {
          code ||= /^ {2}code: '?([A-Z_]+)'?$/.exec(lines[j])?.[1] ?? '';
          name ||= /^ {2}name: '?(\w+)'?$/.exec(lines[j])?.[1] ?? '';
        }
        failed.push({ title: hit[1], assertion: code === 'ERR_ASSERTION' && name === 'AssertionError', file: hit[1].endsWith(path.basename(test)) });
      }
      // (the runner's own count is the LAST such line: it ends its report with it, after anything a test file printed.
      // A line that reads like it, printed by a module that then ended the run, stood before it and was believed)
      const counts = [...out.matchAll(/^# tests (\d+)$/gm)];
      done({ ok: status === 0 && !late, tests: Number(counts[counts.length - 1]?.[1] ?? -1), failed, warned: /^(# )?(fx painter:|fx:|living map:)/m.exec(out)?.[2] ?? '', late });
    });
  });
}
/** The runners that are running, by the id of each one's process group; `stopGroup` ends a runner and every process it started. */
const RUNNING = new Set();
function stopGroup(pid) {
  try { process.kill(-pid, 'SIGKILL'); } catch { /* the group has ended */ }
}
// (the tool is ended from outside while runs are on: on a signal it can hear it stops them itself; on any other
// end — KILL, which nothing hears, among them — run-group.mjs, which is told this tool's process id, finds that its
// parent is no longer this tool, within a quarter of a second, and stops its own group; one that starts after this
// tool has gone starts nothing. The check of 2026-11-23 at night ended this tool with an alarm, which it did not
// hear then, and two processes were left. What can still be left is said in the head of run-group.mjs)
for (const signal of ['SIGINT', 'SIGTERM', 'SIGHUP', 'SIGALRM', 'SIGQUIT']) process.on(signal, () => { for (const pid of RUNNING) stopGroup(pid); process.exit(130); });
process.on('exit', () => { for (const pid of RUNNING) stopGroup(pid); });

/** How many tests each file runs as it stands (by its label): filled before any rewrite is put to it. */
const WHOLE = new Map();
/** The verdict on one rewrite: `{verdict, by, first, why}` (see the head of this file). */
async function verdictOf(m) {
  const src = readFileSync(path.join(root, FRONTIER, m.file), 'utf8'), n = src.split(m.find).length - 1;
  if (n !== 1) return { verdict: 'STALE', by: [], first: '', why: `its text is in the file ${n} times` };
  const got = await Promise.all(TESTS.map(async ([label, test]) => ({ label, ...await run(test, m, m.cap ?? CAP) })));
  const red = got.filter(g => !g.ok), fails = red.flatMap(g => g.failed.map(f => ({ ...f, label: g.label })));
  const names = list => [...new Set(list.map(g => g.label))].join(' + '), none = why => ({ verdict: 'NO VERDICT', by: red.map(g => g.label), first: fails.find(f => !f.file && !f.assertion)?.title ?? '', why });
  const late = got.filter(g => g.late), gone = fails.filter(f => f.file), unread = red.filter(g => !g.failed.length && !g.late);
  if (late.length) return none(`${names(late)} did not end in ${m.cap ?? CAP} s`);
  if (gone.length || unread.length) return none(`${names([...gone, ...unread])} did not load or run`);
  if (fails.some(f => !f.assertion)) return none(`a test of ${names(fails.filter(f => !f.assertion))} failed by something that is no assertion`);
  // (a file that ended well, or by assertions alone, and yet did not run all its tests: it ended early)
  const short = got.filter(g => g.tests !== WHOLE.get(g.label));
  if (short.length) return none(`${short.map(g => `${g.label} ran ${g.tests < 0 ? 'no count of' : g.tests} of its ${WHOLE.get(g.label)} tests`).join(', ')}`);
  const warned = got.filter(g => g.warned);
  if (warned.length) return none(`the page caught a throw and went on (${warned.map(g => `${g.label}: "${g.warned}"`).join(', ')})`);
  if (!red.length) return { verdict: 'MISSED', by: [], first: '', why: '' };
  return { verdict: 'CAUGHT', by: red.map(g => g.label), first: fails[0].title, why: '' };
}
const line = (i, m, v) => `${String(i + 1).padStart(3)} ${`${v.verdict}${v.by.length ? ` by ${v.by.join(' + ')}` : ''}`.padEnd(28)} [${m.kind}] ${m.file.slice('living/'.length)}: ${m.name}${v.why ? `  — ${v.why}` : ''}${v.first ? `  — ${v.first.slice(0, 64)}` : ''}`;

const args = process.argv.slice(2), self = args.includes('--self'), notHeld = args.includes('--not-held'), words = args.filter(a => a !== '--self' && a !== '--not-held').map(w => w.toLowerCase());
for (const [label, test] of TESTS) {
  const base = await run(test);
  if (!base.ok) { console.log(`the ${label} file does not pass as it stands: ${base.late ? `it did not end in ${CAP} s` : base.failed.map(f => f.title).join(' | ') || 'it did not run'}`); process.exit(2); }
  if (!(base.tests > 0) || base.warned) { console.log(`the ${label} file passes, but ${base.warned ? `the page warns of a throw it caught ("${base.warned}")` : 'the runner does not say how many tests it ran'}: no rewrite can be judged by it`); process.exit(2); }
  WHOLE.set(label, base.tests);
}
const stand = `the four files pass as they stand (${TESTS.map(([label]) => `${label} ${WHOLE.get(label)}`).join(', ')} tests)`;
if (self) {
  console.log(`${stand}; ${NO_VERDICTS.length} rewrites that are no verdict on the tests, and one that is a rewrite`);
  let wrong = 0;
  for (const [i, m] of NO_VERDICTS.entries()) { const v = await verdictOf(m); if (v.verdict !== 'NO VERDICT') wrong++; console.log(`${line(i, m, v)}${v.verdict === 'NO VERDICT' ? '' : '   <-- WRONG: this is no verdict on the tests'}`); }
  const real = MUTANTS[0], v = await verdictOf(real);
  if (v.verdict !== 'CAUGHT') wrong++;
  console.log(`${line(NO_VERDICTS.length, real, v)}${v.verdict === 'CAUGHT' ? '' : '   <-- WRONG: a rewrite the tests hold'}`);
  console.log(wrong ? `${wrong} told wrongly` : 'the tool tells what is no verdict from what the tests catch');
  process.exit(wrong ? 1 : 0);
}
if (notHeld) {
  console.log(`${stand}; ${NOT_HELD.length} rewrite(s) a check brought that the tests do not catch`);
  let changed = 0;
  for (const [i, m] of NOT_HELD.entries()) { const v = await verdictOf(m); if (v.verdict !== 'MISSED') changed++; console.log(`${line(i, m, v)}${v.verdict === 'MISSED' ? '' : '   <-- no longer so: see the list'}\n      why it is left so: ${m.why}`); }
  console.log(changed ? `${changed} of ${NOT_HELD.length} no longer passes every test` : `as recorded: ${NOT_HELD.length} of ${NOT_HELD.length} still pass every test`);
  process.exit(changed ? 1 : 0);
}
const chosen = MUTANTS.filter(m => words.every(w => `${m.kind} ${m.file} ${m.name}`.toLowerCase().includes(w)));
if (!chosen.length) { console.log(`no rewrite has every one of these words: ${words.join(' ')} (${MUTANTS.length} rewrites; the kinds: ${[...new Set(MUTANTS.map(m => m.kind))].join(', ')})`); process.exit(3); }
console.log(`${stand}; ${chosen.length} rewrite(s) of ${MUTANTS.length}`);
let bad = 0;
for (const [i, m] of chosen.entries()) {
  const v = await verdictOf(m);
  if (v.verdict !== 'CAUGHT') bad++;
  console.log(line(i, m, v));
}
console.log(bad ? `${bad} of ${chosen.length} not caught` : `all ${chosen.length} caught`);
process.exit(bad ? 1 : 0);
