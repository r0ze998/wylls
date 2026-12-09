// Living map (workstream 07): do the tests of the living map under the fog of war, of the mended points of the merge,
// of the living map's switch and of the seams in the board's own painters catch a rewrite of what they hold?
//
// The fog's rules in living/facts.mjs and the stop in living/index.mjs (checkpoint 2, stage 0, step 3) were written
// with web-frontier-living-fog.test.mjs. This is the list of rewrites put to it and to the other files that hold that
// stage: each one loosens ONE rule — a thing out of sight is told, the stop does not hold — or breaks one seam. Each
// rewrite is made IN MEMORY (mutant-runner.mjs; no file is changed), and put to ALL FOUR files at once: it is caught
// when one of them says so. What the verdicts mean, and what the tool does not see, is in the head of
// mutant-runner.mjs.
//   web-frontier-living-fog.test.mjs        the fog's rules and the stop: "fog"
//   web-frontier-living-mainline.test.mjs   the mended points of the merge: "mainline"
//   web-frontier-living-switch.test.mjs     the page without `?living=1`, and a living map put on and taken off: "switch"
//   web-frontier-living-seams.test.mjs      the seams themselves, off, set and given back (unit 2's): "seams"
// (Until 2026-12-07 the third file was web-frontier-living-off.test.mjs, which also laid the board's painters beside
// the main line's — the merge's comparison, which stays with the branch the living map was joined on,
// design/living-map-main, and is put to no rewrite here —, and the seams' own test was not among them. The numbers
// below that say what was caught "then" are of the files of then.)
//
// The numbers say whose a rewrite is, and of what:
//   F, I  the implementer's: the fog's rules (living/facts.mjs, living/traces.mjs) and the stop (living/index.mjs)
//   M     the implementer's: the points of the merge with the main line that were mended (an expedition's seal, a
//         caravan's arrival turn, the middle tile of a first-ring Province; since 2026-12-07 the stores the turn's
//         ledger counts where the rules' reading says nothing)
//   D     the implementer's: the defaults of the seams in the board's own painters — each off until the living map
//         sets it
//   S     the implementer's: what was mended after the independent check of 2026-11-29 (a page is held until it
//         knows its world; a seal seen opened stays read; what the living map put on the effects engine and its
//         timers are taken back; the viewer's own trace under another's untold fight)
//   R…    the INDEPENDENT CHECK's own rewrites of 2026-11-29, under the numbers it gave them (RA: living/facts.mjs;
//         RB: living/index.mjs; RG: living/detail/ground.mjs; RD: the default paths of the board's own modules, the
//         living map never put on; RE: more of the first two). Where the code under one has changed since, its text
//         was written anew for the same rule; two are not here: RA17 (it let a trace be told in the turn it was
//         decided in whatever the sight of now — a rule that can no longer be written: the question the facts hand
//         the memory does not see a trace's age; it was caught when the check brought it) and RB28 (a text that
//         does the same as the code: the check's own control of what the tests see). Of the other 77, 70 are in
//         the list below, 1 in NOT_HELD and 6 in WIDER (RD11 was in WIDER until 2026-12-07). 51 of the 78 PASSED all
//         three files of then when the check brought them: the tests were added to since.
//   RN…   the same check's rewrites of the mended code, at its re-check (24; 16 were caught then).
//   RT…   …and of the second mending, at its third look (16; 11 were caught then).
//
// On 2026-12-07 the far views were made anew (FARVIEW-2.ja.md, option A): the nations' borders left them — the facts
// read no land and no border any more —, and without the fog too another's trace is told only while its tile is in
// sight now. The three rewrites of the borders' reading are kept in the lists as the record and are not run
// (RETIRED, below: F24, RA07 and N03 of NOT_HELD); those of the question the memory of fights is handed are worded
// for it as it stands, with two more of its way without the fog (F46, F47).
//
// On 2026-12-09 (unit 6, the owner's answer to 968) the page's stage had a seam of its own — whose the recruits of an
// order of this browser's own to train are as it lands, fx/stage.mjs setRecruitsElsewhere —, which the living map
// sets while it is on and gives back in its `stop`: I41–I45 are the living map's lines of it, D11–D17 the stage's
// (and D18, D19, written with the second round of that unit's check, and D20, of its third: each passed every test
// then, and the seams' test was mended for them).
//
// What the list says is that THESE rewrites are caught, not that every rewrite is — every independent check of the
// living map's tests so far brought rewrites that passed. And it finds no defect the page has as it stands: the
// fog's rules were never looked at on a page (which is why the stop is on).
//
//   node --import ./permutation-gateway/screens/codex/no-key-node.mjs permutation-gateway/screens/livingmap/fog-mutants.mjs [words]
//   node --import ./permutation-gateway/screens/codex/no-key-node.mjs permutation-gateway/screens/livingmap/fog-mutants.mjs --not-held
//   node --import ./permutation-gateway/screens/codex/no-key-node.mjs permutation-gateway/screens/livingmap/fog-mutants.mjs --stale
//   node --import ./permutation-gateway/screens/codex/no-key-node.mjs permutation-gateway/screens/livingmap/fog-mutants.mjs --wider
//   (from the worktree's root; `words`: only the rewrites whose number, file or description has every one of them —
//   a word with commas in it stands for any one of its parts; `--not-held`: the rewrites of NOT_HELD — ones the
//   tests do not catch, each with why it is left so — to see that each still passes every test; `--stale`: no test is
//   run — only which rewrites name a text that is not in the code exactly once any more; `--wider`: the rewrites of
//   WIDER — of the board's modules these files do not run — put to every test file of permutation-gateway/test
//   that names the module and passes as it stands under the guard: what the repository's OTHER tests say of them)
// Prints one line a rewrite with its verdict and the first test that failed. Exit 0 when every chosen rewrite is
// CAUGHT (`--not-held`: when each is MISSED, as recorded; `--stale`: when none is stale; `--wider`: when each ends as
// recorded); 1 when one is MISSED, STALE or NO VERDICT (`--wider`: when one ends otherwise than recorded); 2 when a
// file does not pass as it stands, or a number is in the lists twice, or a retired number is in none of them; 3 when
// the words choose no rewrite.
import { readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { FRONTIER, ROOT, runner } from './mutant-runner.mjs';

const TESTS = [['fog', 'permutation-gateway/test/web-frontier-living-fog.test.mjs'], ['mainline', 'permutation-gateway/test/web-frontier-living-mainline.test.mjs'], ['switch', 'permutation-gateway/test/web-frontier-living-switch.test.mjs'], ['seams', 'permutation-gateway/test/web-frontier-living-seams.test.mjs']];
const FA = 'living/facts.mjs', IX = 'living/index.mjs', GR = 'living/detail/ground.mjs', TR = 'living/traces.mjs';

// (texts more than one rewrite replaces)
const SIGHT_GUARD = 'if (!view || !survey?.levelOf || !int(p) || !int(q) || !int(tile) || tile < 0 || tile >= PROVINCE_TILES) return 0;';
const SIGHT_BOTH = 'return Math.min(Number(survey.levelOf(p, q, tile)) || 0, Number(view.survey.levelOf(p, q, tile)) || 0);';
// (the question the facts hand the memory of fights, both its ways: since 2026-12-07 another's trace is told without
// the fog too only while its tile is in sight now — FARVIEW-2.ja.md 7; until then every trace was, without the fog)
const OFFERED = 'offered: fog\n          ? (p, q, tile) => !!view && sight(p, q, tile) >= 3 && view.clashSeen({ p, q, keepTile: keepTileIn(fs.overviews, p, q) }) === true\n          : (p, q, tile) => sight(p, q, tile) >= 3 });';
const UNFOGGED = ': (p, q, tile) => sight(p, q, tile) >= 3 });', CLASH_SEEN = 'view.clashSeen({ p, q, keepTile: keepTileIn(fs.overviews, p, q) }) === true';
const CART_MARK = 'if (fog && !(mark?.own === true) && !(view && mark)) continue;';
const CART_ROAD = 'if (fog && !(mark?.own === true)) { let seen = false; try { seen = roadSeen(hexes); } catch { seen = false; } if (!seen) continue; }';
const ROAD_SEEN = 'const roadSeen = hexes => hexes.every(h => { const at = locate(h.q, h.r); return sight(at.p, at.q, at.idx) >= 3; });';
const TOLD = 'try { now = fog.view.seen(r, mine) === true; } catch { now = false; }';
const KEPT_LOG = 'if (hit && hit.view === fog.view && hit.told === told) return hit.out;';
const MINE = 'const mine = r => { try { return !!fs.isMine?.(r); } catch { return false; } };';
const ASKS = "return new URLSearchParams(loc?.search ?? '').get('localPlay') === '1';";
const ASKS_IF = "if (!LOCAL_FOG || (fs?.mode ?? 'play') !== 'play' || !loopbackHost(loc?.hostname)) return false;";
const PROXY_KEPT = "if (k === 'add' || k === 'play' || k === 'hush') return (...a) => kept(v.apply(t, a));";
const PROXY_LATER = "if (k === 'emit' || k === 'sound') return (name, o = {}) => {";
const KEPT = 'const kept = h => { for (const x of Array.isArray(h) ? h : [h]) if (x && typeof x.cancel === \'function\') { pieces.add(x); if (pieces.size > PIECES_MAX) pieces.delete(pieces.values().next().value); } return h; };';
const ARRIVE ='const arriveBell = arriveBellOfTs(c, ts => bellAt(genesisTs, ts)) ?? caravanArriveBell(c);';
const OPEN = 'open: !!m.open || (m.expedition === true && m.revealed === true),';
// (START, TICK and PUT_ON, and the texts of I15, S17 and RB05 below, as the mending of unit 4's check left the lines,
// 2026-12-08: a living map put back on is told so — `putBack` —, and `stop` takes it off once — `stopped` —; what each
// of these rewrites does is what it did before. I15's rule moved with that mending: the hold a living map taken off
// leaves running is ended by the `stop` of the handle the page kept, which now gives nothing back of the map and ends
// a hold only where no living map is on — its text is that line now; the `stop` of the living map that IS on ends a
// hold too, where none runs: I26, in NOT_HELD)
const START = '  if (fogTrial !== true) { const why = heldWhy(fs); if (why !== null) return holdOff({ map, engine: pageEngine, fs, why, putBack }); }\n';
const BARRED = 'const barred = () => fogTrial !== true && heldWhy(fs) !== null;';
const TICK = '    try { const why = fogTrial === true ? null : heldWhy(fs); if (why !== null) { api.stop(); holdOff({ map, engine: pageEngine, fs, why, putBack: true }); return; } } catch (e) { warn(e); }\n';
const HELD_WHY = "try { return fogBars(fs) || (!LIVING_UNDER_FOG && (chartIsBlank() || asksLocalPlay(fs))) ? 'fog' : worldKnown(fs) ? null : 'world'; } catch { return 'fog'; }";
const ASK_ON = '    if (now === null) {\n      held.stop();\n';
const PUT_ON = "      try { startLiving({ map, engine, fs, putBack }); } catch (e) { globalThis.console?.warn?.('living map:', e); }";
const TRAIN_CUT = 'if (facts.fog && !(facts.sight(tile.p, tile.pq, tile.idx) >= 3)) continue;';
const LAID = 'const blind = fogOf(fs)?.on === false, laid = x => !blind || x?.own === true;';
const SHUT = 'cast = []; castBell = null; relations = null; walked = new Set(); held.clear(); landing.clear(); sealWas.clear();';
// (the asking in `stop` of whether its living map is the one on the map: what comes after it is given back only by the one on it)
const NOT_ON = 'if (map.living !== api) { if (!map.living) map.livingHeld?.stop?.(); return; }';
/** A rewrite that gives back one seam of the board's painters BEFORE that asking: the stop of a handle no longer on gives it back too. */
const givenFirst = (id, words, giveBack) => [id, IX, `the \`stop\` of a living map no longer on (a handle kept from before) gives back ${words}`, NOT_ON, `${giveBack} ${NOT_ON}`];
const SEAT = 'try { return centreFree() !== true; } catch { return true; } };';
const LEDGER_SHOPS = 'if (!(Number(holding.production?.[ARMS] ?? 0) <= 0) || !(Number(holding.lentWorkshops ?? 0) <= 0)) return null;';
const TRACE_CHOSEN = "          if (!mine && !toldNow(c.p, c.q, t.tile)) continue;\n          // (`age`: the clock has come to the turn of the decision — above —, so it is never below nothing)\n          if (!was || was.bell < c.bell) out.set(at, { p: c.p, q: c.q, tile: t.tile, bell: c.bell, age: bell - c.from, own: mine });\n        }\n      }\n      return [...out.values()].sort(";

const LIST = [
  // ---- living/facts.mjs: which pages, and the stop's switch
  ['F01', FA, 'the stop is turned off: the living map is put on under the fog', 'export const LIVING_UNDER_FOG = false;', 'export const LIVING_UNDER_FOG = true;'],
  ['F02', FA, 'a page whose world cannot be asked is taken as one without the fog', 'try { active = !!fogActive(fs); } catch { active = true; }', 'try { active = !!fogActive(fs); } catch { active = false; }'],
  ['F03', FA, 'a fog that says on is a view, with or without a survey', "const view = fs?.fog?.on === true && typeof fs.fog.survey?.levelOf === 'function' ? fs.fog : null;", 'const view = fs?.fog?.on === true ? fs.fog : null;'],
  ['F04', FA, 'a page before its first village is not held off', 'export const fogBars = fs => !LIVING_UNDER_FOG && fogOf(fs) !== null;', 'export const fogBars = fs => !LIVING_UNDER_FOG && fogOf(fs)?.on === true;'],
  ['F05', FA, 'the fog is read from the page\'s switch alone, not from its world', 'try { active = !!fogActive(fs); } catch { active = true; }', 'try { active = !!fs?.fog?.on; } catch { active = true; }'],
  // ---- the log
  ['F06', FA, 'a REVEAL record is read whether the fog tells it or not', "if (r.name === 'DEPART') return true;", "if (r.name === 'DEPART' || r.name === 'REVEAL') return true;"],
  ['F07', FA, 'a TRAIN record is read whether the fog tells it or not', "if (r.name === 'DEPART') return true;", "if (r.name === 'DEPART' || r.name === 'TRAIN') return true;"],
  ['F08', FA, 'any answer of the fog that is not nothing tells a record', TOLD, 'try { now = !!fog.view.seen(r, mine); } catch { now = false; }'],
  ['F09', FA, 'a fog that cannot say tells every record', TOLD, 'try { now = fog.view.seen(r, mine) === true; } catch { now = true; }'],
  ['F10', FA, 'the log is kept across views: a new view does not read it anew', KEPT_LOG, 'if (hit && hit.told === told) return hit.out;'],
  ['F11', FA, 'the log is never kept: every look asks the fog of every record again', KEPT_LOG, 'if (false) return hit.out;'],
  ['F12', FA, 'the facts read the page\'s raw log under the fog', 'const log = fog ? fogLog(fs, fog) : fs.chronicle ?? [];', 'const log = fs.chronicle ?? [];'],
  ['F13', FA, 'the seals whose turn has come are read from the raw log', 'const due = dueSeals(log, bell, { factionOf }).map(d => {', 'const due = dueSeals(fs.chronicle, bell, { factionOf }).map(d => {'],
  ['F14', FA, 'the trainings are read from the raw log', "for (const x of log) {\n    const r = x?.record ?? x;\n    if (r?.name !== 'TRAIN') continue;", "for (const x of fs.chronicle ?? []) {\n    const r = x?.record ?? x;\n    if (r?.name !== 'TRAIN') continue;"],
  ['F44', FA, 'under the fog no record is the viewer\'s own to the log (the REVEAL of the viewer\'s own march sealed elsewhere is not read)', MINE, 'const mine = () => false;'],
  // (unit 3d's paper, 7-2 の 2: with a log and no view this changes nothing — N01 says why —; with a view and no log
  // yet, the facts were not read. Held since 2026-12-07)
  ['F48', FA, 'the log\'s two conditions joined by "and": the log is read where the page has none yet, under a view', 'if (!Array.isArray(log) || !fog.on) return NO_LOG;', 'if (!Array.isArray(log) && !fog.on) return NO_LOG;'],
  // ---- sight
  ['F15', FA, 'a tile is in sight where EITHER survey says so', SIGHT_BOTH, 'return Math.max(Number(survey.levelOf(p, q, tile)) || 0, Number(view.survey.levelOf(p, q, tile)) || 0);'],
  ['F16', FA, 'the fog\'s own survey alone is asked', SIGHT_BOTH, 'return Number(view.survey.levelOf(p, q, tile)) || 0;'],
  ['F17', FA, 'the map\'s survey alone is asked', SIGHT_BOTH, 'return Number(survey.levelOf(p, q, tile)) || 0;'],
  ['F18', FA, 'a place that is no tile is asked of its Province', SIGHT_GUARD, 'if (!view || !survey?.levelOf || !int(p) || !int(q)) return 0;'],
  ['F19', FA, 'a tile beyond a Province\'s tiles is asked (the survey answers for the Province)', SIGHT_GUARD, 'if (!view || !survey?.levelOf || !int(p) || !int(q) || !int(tile)) return 0;'],
  ['F20', FA, 'under the fog the survey is asked as without it', 'if (fog) {\n        // (a tile, by the lower of the two surveys; without a view, or of a place that is no tile: not in sight)', 'if (false) {\n        // (a tile, by the lower of the two surveys; without a view, or of a place that is no tile: not in sight)'],
  // (the watch page's survey is the open one — map/survey.mjs createSurveyor, openSurvey —, not none: unit 3d's paper,
  // 7-2 の 10, took it for none. Held since 2026-12-07)
  ['F49', FA, 'the watch page\'s open survey is taken for none: a page that is not of play sees nothing of anyone\'s', 'return survey?.levelOf ? survey.levelOf(p, q, int(tile) ? tile : undefined) : 0;', 'return survey?.levelOf && !survey.showAll ? survey.levelOf(p, q, int(tile) ? tile : undefined) : 0;'],
  // ---- whose
  ['F21', FA, 'who holds a village and a Province is read from the page\'s raw rings', 'const rings = fog ? view?.overviews ?? null : fs.overviews;', 'const rings = fs.overviews;'],
  ['F22', FA, 'a seal\'s nation is read from the raw rings', 'return h ? ownerFaction(rings, h.p, h.q, h.site) : null;', 'return h ? ownerFaction(fs.overviews, h.p, h.q, h.site) : null;'],
  ['F23', FA, 'a garrison is read from the raw rings', 'for (const o of rings?.values?.() ?? []) {', 'for (const o of fs.overviews?.values?.() ?? []) {'],
  ['F24', FA, 'a border is read from the raw rings', 'const lands = [...(rings?.values?.() ?? [])].flatMap(', 'const lands = [...(fs.overviews?.values?.() ?? [])].flatMap('],
  // ---- traces (what the facts hand the memory to ask, and how the memory asks it: living/traces.mjs)
  ['F25', FA, 'under the fog every trace the memory has is told', OFFERED, OFFERED.replace(`? (p, q, tile) => !!view && sight(p, q, tile) >= 3 && ${CLASH_SEEN}`, '? null')],
  ['F26', TR, 'under the fog no trace is the viewer\'s own to keep: its own is asked of the fog as another\'s is', '          if (!mine && !toldNow(c.p, c.q, t.tile)) continue;\n', '          if (!toldNow(c.p, c.q, t.tile)) continue;\n'],
  ['F27', FA, 'a trace is told while the fog offers its clash, its tile in sight now or not', OFFERED, OFFERED.replace('!!view && sight(p, q, tile) >= 3 && view.clashSeen', '!!view && view.clashSeen')],
  ['F28', FA, 'a trace is told while its tile is in sight, the clash offered or not', OFFERED, OFFERED.replace(` && ${CLASH_SEEN}`, '')],
  ['F29', FA, 'any answer of the fog that is not nothing offers a clash', OFFERED, OFFERED.replace(CLASH_SEEN, '!!view.clashSeen({ p, q, keepTile: keepTileIn(fs.overviews, p, q) })')],
  ['F30', FA, 'the fog is asked without the Province\'s keep tile', OFFERED, OFFERED.replace('keepTile: keepTileIn(fs.overviews, p, q)', 'keepTile: null')],
  ['F31', FA, 'the keep tile is read from the fog\'s rings, not the page\'s', OFFERED, OFFERED.replace('keepTileIn(fs.overviews, p, q)', 'keepTileIn(rings, p, q)')],
  ['F32', FA, 'a trace is told from a tile that was seen before (level 2)', OFFERED, OFFERED.replace('!!view && sight(p, q, tile) >= 3', '!!view && sight(p, q, tile) >= 2')],
  // (since 2026-12-07, FARVIEW-2.ja.md 7: without the fog too another's trace is told only while its tile is in sight
  // now — no ghost of a fight is kept on a tile the viewer no longer sees, nor told of a tile the viewer never saw)
  ['F46', FA, 'without the fog every trace the memory has is told (the rule until 2026-12-07)', OFFERED, OFFERED.replace(UNFOGGED, ': null });')],
  ['F47', FA, 'without the fog a trace is told from a tile that was seen before (level 2)', OFFERED, OFFERED.replace(UNFOGGED, ': (p, q, tile) => sight(p, q, tile) >= 2 });')],
  ['F33', TR, 'a fog that cannot say offers every clash', 'try { return offered(p, q, tile) === true; } catch { return false; } };', 'try { return offered(p, q, tile) === true; } catch { return true; } };'],
  ['F45', FA, 'while the fog has no view the memory of fights JUDGES as ever: a fight is judged by a sight that sees nothing, "not seen" for good', 'judging: !(fog && !view),', 'judging: true,'],
  // ---- caravans
  ['F34', FA, 'another\'s caravan is walked with or without the map\'s mark of it', CART_MARK, ''],
  ['F36', FA, 'any mark that says "own" in some way makes a caravan the viewer\'s own, whatever its road', CART_ROAD, 'if (fog && !mark?.own) { let seen = false; try { seen = roadSeen(hexes); } catch { seen = false; } if (!seen) continue; }'],
  ['F37', FA, 'another\'s caravan is walked whatever of its road is in sight', CART_ROAD, ''],
  ['F38', FA, 'another\'s caravan is walked when ONE tile of its road is in sight', ROAD_SEEN, 'const roadSeen = hexes => hexes.some(h => { const at = locate(h.q, h.r); return sight(at.p, at.q, at.idx) >= 3; });'],
  ['F39', FA, 'a road is in sight where its tiles were seen before', ROAD_SEEN, 'const roadSeen = hexes => hexes.every(h => { const at = locate(h.q, h.r); return sight(at.p, at.q, at.idx) >= 2; });'],
  ['F40', FA, 'a road is in sight when its two ends are', ROAD_SEEN, 'const roadSeen = hexes => [hexes[0], hexes[hexes.length - 1]].every(h => { const at = locate(h.q, h.r); return sight(at.p, at.q, at.idx) >= 3; });'],
  ['F41', FA, 'the viewer\'s own caravan is cut by its road too', CART_ROAD, 'if (fog) { let seen = false; try { seen = roadSeen(hexes); } catch { seen = false; } if (!seen) continue; }'],
  // ---- what the facts say of the fog
  ['F42', FA, 'the facts do not say that the page is under the fog', "fog: fog ? (view ? 'view' : 'blind') : null,", 'fog: null,'],
  ['F43', FA, 'the facts say "view" of a fog without one', "fog: fog ? (view ? 'view' : 'blind') : null,", "fog: fog ? 'view' : null,"],
  // ---- living/index.mjs: the stop
  ['I01', IX, 'the living map is put on a page it may not be on (under the fog; one that does not know its world)', START, ''],
  ['I02', IX, 'a trial is anything that is not nothing: asked as the living map is put on', '  if (fogTrial !== true) { const why = heldWhy(fs);', '  if (!fogTrial) { const why = heldWhy(fs);'],
  ['I24', IX, 'a trial is anything that is not nothing: asked with every picture', BARRED, 'const barred = () => !fogTrial && heldWhy(fs) !== null;'],
  ['I25', IX, 'a trial is anything that is not nothing: asked by the look of a second', TICK, TICK.replace('fogTrial === true ? null', 'fogTrial ? null')],
  ['I03', IX, 'the page is asked once whether the living map may be on it, when it is put on (not with every picture)', BARRED, 'const barredAtFirst = fogTrial !== true && heldWhy(fs) !== null, barred = () => barredAtFirst;'],
  ['I04', IX, 'the cast is made as ever on a page that has turned out to be under the fog', '  const refresh = () => {\n    if (shut()) return;\n', '  const refresh = () => {\n'],
  ['I05', IX, 'what the page\'s readers say is not emptied before the next picture', '    if (shut()) return cast;\n', ''],
  ['I06', IX, 'the far picture lays the map\'s S1 marks on a page that has turned out to be under the fog', '    if (shut()) { traceBell = null; return; }\n', ''],
  ['I07', IX, 'the lines of the tile view are written on such a page', "    if (lod !== 'tile' || !map.stage || map.openHold || map.piece) return;\n    if (shut()) return;\n", "    if (lod !== 'tile' || !map.stage || map.openHold || map.piece) return;\n"],
  ['I08', IX, 'the flags and words of a far picture are written on such a page', "    if (lod === 'tile' || !farWordsNow()) return;\n    if (shut()) return;\n", "    if (lod === 'tile' || !farWordsNow()) return;\n"],
  ['I09', IX, 'the look of a second does not take the living map off', TICK, ''],
  ['I10', IX, 'taken off by the look of a second, the living map is not held off (and nothing asks the page again)', TICK, TICK.replace(' holdOff({ map, engine: pageEngine, fs, why, putBack: true });', '')],
  ['I11', IX, 'held off, the living map is never put on again', ASK_ON, '    if (false) {\n      held.stop();\n'],
  ['I13', IX, 'a second call holds a second time', '  if (map.livingHeld) return null;\n', ''],
  ['I14', IX, 'the hold is not said on the map\'s canvas', '  map.livingHeld = held;\n  mark(said(why));', '  map.livingHeld = held;'],
  ['I15', IX, 'taken off, the living map leaves the hold running', 'if (map.living !== api) { if (!map.living) map.livingHeld?.stop?.(); return; }', 'if (map.living !== api) { return; }'],
  ['I16', IX, 'a hold that is stopped still says so on the canvas and the map', 'if (map.livingHeld === held) { delete map.livingHeld; mark(null); } },', '},'],
  ['I17', IX, 'emptied, the canvas does not say why', "      try { if (map.canvas?.dataset) map.canvas.dataset.living = 'fog'; } catch { /* no element */ }\n    }\n    return true;", '    }\n    return true;'],
  // (2026-12-08, the third round of unit 4's check: the stop of a handle no longer on was held by the board's test of
  // a living map put back on — which this tool does not run — for five of the fourteen seams; the switch's test now
  // reads all but the patches' haze with such a handle. Each seam's giving back put before the asking, one at a
  // time; the haze's is in NOT_HELD, I40)
  givenFirst('I27', 'the scaffolds\' one picture: while another living map is on, they no longer rise by stages', 'setScaffoldStages(false);'),
  givenFirst('I28', 'the smoke\'s old rule: while another living map is on, every village smokes again — where it says smoke is something burning', 'setSmokeRule(null);'),
  givenFirst('I29', 'the forge\'s old place: while another living map is on, it stands where it stood without one', 'setWorkshopPlace(null);'),
  givenFirst('I30', 'the character\'s old place: while another living map is on, it stands beside the standard\'s pole again, where that one\'s forge stands', 'setCharacterBeside(null);'),
  givenFirst('I31', 'the villages\' old picture: while another living map is on, a village is drawn without its detail', 'setVillageDetail(null);'),
  givenFirst('I32', 'the relief\'s old picture: while another living map is on, a tree is the kit\'s again', 'setReliefDetail(null);'),
  givenFirst('I33', 'the board\'s own kinds of tree: while another living map is on, a stand of its kinds is drawn no more', 'setReliefKinds(null);'),
  givenFirst('I34', 'the middle tile\'s old word: while another living map is on, a camp stands on the middle tile of a first-ring province where the season says it is land, and nothing is scattered there', 'setCentreFree(null);'),
  givenFirst('I35', 'a character\'s own size: while another living map is on, the characters by the villages are as large as without one', 'setCharacterShare(1);'),
  givenFirst('I36', 'a marcher\'s own size: while another living map is on, a column is as large as without one', 'setMarcherShare(1);'),
  givenFirst('I37', 'a standing character\'s old ground: while another living map is on, its shadow and its ring are the board\'s again', 'setCharacterGround(null);'),
  givenFirst('I38', 'a standing character\'s figure without its dark edge: while another living map is on, it is drawn as without one', 'setCharacterEdge(null);'),
  givenFirst('I39', 'a column\'s leader without its dark edge: while another living map is on, it is drawn as without one', 'setMarcherEdge(null);'),
  // (2026-12-09, unit 6: the stage's seam — whose the recruits of an order of this browser's own to train are as it
  // lands, fx/stage.mjs setRecruitsElsewhere —, which the living map sets as it is put on and gives back in its `stop`.
  // The switch's test reads it with an old handle, the fog's as the page turns out to be under the fog)
  givenFirst('I41', 'whose the recruits are: while another living map is on, the page\'s stage walks the recruits of an order of this browser\'s own in again as it lands — a file of three to six from before the village, a lake where there is one —, and the living map its own recruit after it', 'setRecruitsElsewhere(null);'),
  ['I42', IX, 'taken off, the living map leaves the stage\'s seam set: with no living map on, an order to train lands with no recruit at all', '      setRecruitsElsewhere(null);\n', ''],
  ['I43', IX, 'from the moment the page says it is under the fog, the recruits of an order of this browser\'s own are still the living map\'s, which plays nothing there: an order to train lands with no recruit at all until the look of a second takes the living map off', 'setRecruitsElsewhere(() => !barred());', 'setRecruitsElsewhere(() => true);'],
  ['I44', IX, 'the living map does not take the recruits of an order of this browser\'s own: the stage walks its file in as the order lands, and the living map its recruit after it', '  setRecruitsElsewhere(() => !barred());\n', ''],
  ['I45', IX, 'whose the recruits are is asked of the page once, as the living map is put on, not as each order lands: on a page that turns out to be under the fog, an order to train that lands before the look of a second has no recruit at all', 'setRecruitsElsewhere(() => !barred());', '{ const mine = !barred(); setRecruitsElsewhere(() => mine); }'],
  // ---- living/index.mjs: the rules
  ['I18', IX, 'a training is played by the map\'s tile alone under the fog', TRAIN_CUT, ''],
  ['I19', IX, 'a training is played wherever the facts say any level at all of its tile (seen before, or only known)', TRAIN_CUT, 'if (facts.fog && !(facts.sight(tile.p, tile.pq, tile.idx) >= 1)) continue;'],
  ['I20', IX, 'before the fog has a view, every S1 mark of the map\'s model is laid from afar', LAID, 'const blind = false, laid = x => !blind || x?.own === true;'],
  ['I21', IX, 'before the fog has a view, no S1 mark is laid from afar: the viewer\'s own neither', LAID, 'const blind = fogOf(fs)?.on === false, laid = x => !blind;'],
  ['I22', IX, 'a mark that says "own" in some way is laid', LAID, 'const blind = fogOf(fs)?.on === false, laid = x => !blind || !!x;'],
  // ---- the points of the merge with the main line (web-frontier-living-mainline.test.mjs)
  ['M01', FA, 'an expedition whose seal the runner has opened is told as a seal that waits to be opened', OPEN, 'open: !!m.open,'],
  ['M02', FA, 'any march the board says is revealed is taken as open, an expedition or not', OPEN, 'open: !!m.open || m.revealed === true,'],
  ['M03', FA, 'a caravan arrives in the turn after its last run', ARRIVE, 'const arriveBell = caravanArriveBell(c);'],
  ['M04', FA, 'a caravan\'s arrival time is read as a turn of a season that began 600 seconds after the chain\'s zero (not at the season\'s own beginning)', ARRIVE, 'const arriveBell = arriveBellOfTs(c, ts => bellAt(600, ts)) ?? caravanArriveBell(c);'],
  ['M05', GR, 'the detail keeps off the middle tile of a first-ring Province whatever the season says', SEAT, 'try { centreFree(); return true; } catch { return true; } };'],
  ['M06', GR, 'any word of the season that is not nothing frees that tile', SEAT, 'try { return !centreFree(); } catch { return true; } };'],
  ['M07', GR, 'a word that cannot be asked frees that tile', SEAT, 'try { return centreFree() !== true; } catch { return false; } };'],
  ['M08', GR, 'a camp stands on the middle tile of every Province', 'if (!(t.centre && t.ring === 1)) return false;', 'if (!t.centre) return false;'],
  ['M09', IX, 'the living map does not hand the detail the season\'s word', 'setCentreFree(detailOn ? centreLand : null);', 'setCentreFree(null);'],
  ['M10', IX, 'the season\'s word is handed over with the detail left out too', 'setCentreFree(detailOn ? centreLand : null);', 'setCentreFree(centreLand);'],
  ['M11', IX, 'the kept pictures of the land are not made anew when the season\'s word changes', "return centreLand() === true ? '~c1' : '';", "return '';"],
  ['M12', IX, 'taken off, the living map leaves the season\'s word with the detail', 'setPatchHaze(false); setCentreFree(null);', 'setPatchHaze(false);'],
  // (the stores the turn's ledger counts where the rules' reading says nothing — `ledgerStores`, decided by the owner
  // 2026-12-07, UNITS.ja.md 5-11: the page's own projection, only where the two cannot differ. Since that day)
  ['M13', IX, 'the rules\' reading is not asked first: every record is counted by the page\'s projection', 'const ruled = settleS1(holding, now, { tierBase, techs });', 'const ruled = null;'],
  ['M14', IX, 'a village with workshops is counted by the page\'s projection (whose conversion it does not know)', LEDGER_SHOPS, 'if (!(Number(holding.lentWorkshops ?? 0) <= 0)) return null;'],
  ['M15', IX, 'a village with workshops lent is counted by the page\'s projection', LEDGER_SHOPS, 'if (!(Number(holding.production?.[ARMS] ?? 0) <= 0)) return null;'],
  ['M16', IX, 'an item of the queue done by now is counted past (the rates it sets anew, the projection sets without the techs)', 'if (!QUEUE_RATES.includes(kind) || !(Number(q.doneAt) > time)) return null;', 'if (!QUEUE_RATES.includes(kind)) return null;'],
  ['M17', IX, 'an item of a kind the program does not know is counted past where it is still to come', 'if (!QUEUE_RATES.includes(kind) || !(Number(q.doneAt) > time)) return null;', 'if (!(Number(q.doneAt) > time)) return null;'],
  ['M18', IX, 'dormancy is looked for from the newest of the stores\' seconds, not the oldest', 'const oldest = Math.min(...stores.map(a => Number(a.t0)));', 'const oldest = Math.max(...stores.map(a => Number(a.t0)));'],
  ['M19', IX, 'whatever the page hands as the moment is taken as a number of seconds', "const time = typeof now === 'bigint' ? Number(now) : typeof now === 'number' ? Math.floor(now) : Number.NaN, stores = holding?.stores;", 'const time = Math.floor(Number(now)), stores = holding?.stores;'],
  // ---- the defaults of the seams in the board's own painters (web-frontier-living-switch.test.mjs, web-frontier-living-seams.test.mjs)
  ['D01', 'fx/idle.mjs', 'no village smokes by default', 'let smokeRule = null;', 'let smokeRule = () => false;'],
  ['D02', 'map/village.mjs', 'a village\'s detail is something by default', 'let detail = null;\nlet detailStamp = 0;', 'let detail = { structure() {} };\nlet detailStamp = 1;'],
  ['D03', 'map/marcher.mjs', 'the marching figure is a fifth larger by default', 'let share = 1;', 'let share = 1.2;'],
  ['D04', 'map/hostmarks.mjs', 'a tag begins at the place it is asked by default', 'hud = false, start = false, spare = false } = {}) {', 'hud = false, start = true, spare = false } = {}) {'],
  ['D05', 'people/units.mjs', 'the scaffold stands by its stages by default', 'let scaffoldStaged = false;', 'let scaffoldStaged = true;'],
  ['D06', 'people/onboard.mjs', 'a character stands a fifth larger by default', 'let boardShare = 1;', 'let boardShare = 1.2;'],
  ['D09', IX, 'taken off, the living map leaves the scaffold standing by its stages', '      setScaffoldStages(false);\n      setSmokeRule(null);', '      setSmokeRule(null);'],
  ['D10', IX, 'taken off, the living map leaves the villages\' detail on', 'setVillageDetail(null); setReliefDetail(null);', 'setReliefDetail(null);'],
  // (2026-12-09, unit 6: the stage's own seam, fx/stage.mjs setRecruitsElsewhere — the seams' test plays the stage
  // itself, on the effects engine. The living map's word never throws and reads nothing of the order — it is whether
  // the page says the living map may be on it, `barred` —, so D14–D17 change nothing on the page while it is the one
  // that answers: they hold the seam's own rule, which any other that sets it would have)
  ['D11', 'fx/stage.mjs', 'by default the recruits of an order of this browser\'s own are walked in elsewhere: without the living map, an order to train lands with no recruit at all', 'let recruitsBy = null;', 'let recruitsBy = () => true;'],
  ['D12', 'fx/stage.mjs', 'the stage walks the recruits in whatever is said: with the living map on, an order to train lands with the stage\'s file of three to six from before the village AND the living map\'s recruit', "    if (a.name === 'Train' && recruitsElsewhere({ ...rec?.a, ...a })) return;\n", ''],
  ['D13', 'fx/stage.mjs', 'with the living map on, an order to train that lands plays nothing of the stage\'s at all: not its landing either — the flash, its mark, the sound of its confirming', "    if (a.name !== 'Depart') playLanded(fx, { ...rec?.a, ...a });", "    if (a.name === 'Train' && recruitsElsewhere({ ...rec?.a, ...a })) return;\n    if (a.name !== 'Depart') playLanded(fx, { ...rec?.a, ...a });"],
  ['D14', 'fx/stage.mjs', 'whose the recruits are is asked of every order that lands, a building\'s too (the seam\'s own rule: nothing differs on the page while the living map answers)', "if (a.name === 'Train' && recruitsElsewhere({ ...rec?.a, ...a })) return;", 'if (recruitsElsewhere({ ...rec?.a, ...a })) return;'],
  ['D15', 'fx/stage.mjs', 'whose the recruits are is asked of the landing\'s word alone, without what the order said as it was set out — its unit, its number (the seam\'s own rule: nothing differs on the page while the living map answers)', "if (a.name === 'Train' && recruitsElsewhere({ ...rec?.a, ...a })) return;", "if (a.name === 'Train' && recruitsElsewhere(a)) return;"],
  ['D16', 'fx/stage.mjs', 'any answer that is not nothing says the recruits are walked in elsewhere — a 1, a word, an object (the seam\'s own rule: nothing differs on the page while the living map answers)', 'try { return recruitsBy(order) === true; } catch { return false; }', 'try { return !!recruitsBy(order); } catch { return false; }'],
  ['D17', 'fx/stage.mjs', 'an answer that throws says the recruits are walked in elsewhere (the seam\'s own rule: nothing differs on the page while the living map answers)', 'try { return recruitsBy(order) === true; } catch { return false; }', 'try { return recruitsBy(order) === true; } catch { return true; }'],
  // (the second round of unit 6's check: the seams' test said nothing at its landing that the order had not said as
  // it was set out, and D18 — that round's R10 — passed it, as would D19, the implementer's. The page says the same
  // words of an order from its setting out to its landing — frontier/controller.mjs, its `fxa` —, so neither changes
  // anything on the page: they hold the seam's own rule)
  ['D18', 'fx/stage.mjs', 'whose the recruits are is asked of what the order said as it was set out alone, without what it said as it landed (the seam\'s own rule: nothing differs on the page, which says the same words of an order from its setting out to its landing)', "if (a.name === 'Train' && recruitsElsewhere({ ...rec?.a, ...a })) return;", "if (a.name === 'Train' && recruitsElsewhere(rec?.a ?? a)) return;"],
  ['D19', 'fx/stage.mjs', 'whose the recruits are is asked of what the order said as it landed overlaid by what it said as it was set out — the setting out\'s words over the landing\'s (the seam\'s own rule: nothing differs on the page)', "if (a.name === 'Train' && recruitsElsewhere({ ...rec?.a, ...a })) return;", "if (a.name === 'Train' && recruitsElsewhere({ ...a, ...rec?.a })) return;"],
  // (the third round of unit 6's check: the seams' test set what is no function right after a word that throws, which
  // says nothing either, and D20 — that round's T1 — passed it. The page sets a function or `null` alone, so it changes
  // nothing on the page: it holds the seam's own rule)
  ['D20', 'fx/stage.mjs', 'what is no function, set as whose the recruits are, leaves what was set before it — a word that says they are walked in elsewhere goes on saying so (the seam\'s own rule: nothing differs on the page, which sets a function or null alone)', "export function setRecruitsElsewhere(fn = null) { recruitsBy = typeof fn === 'function' ? fn : null; }", "export function setRecruitsElsewhere(fn = null) { if (typeof fn === 'function' || fn === null) recruitsBy = fn; }"],
  // ---- what was mended after the independent check of 2026-11-29
  ['S01', FA, 'a page that has only its season\'s clock does not know its world', 'export const worldKnown = fs => !!(fs && (fs.pin || fs.record || fs.clock));', 'export const worldKnown = fs => !!(fs && (fs.pin || fs.record));'],
  ['S02', FA, 'a page with no pinned season, no record and no clock knows its world', 'export const worldKnown = fs => !!(fs && (fs.pin || fs.record || fs.clock));', 'export const worldKnown = fs => !!fs;'],
  ['S03', FA, 'no address asks for local play', ASKS, 'return false;'],
  ['S04', FA, 'any word of the address for local play asks for it (localPlay=0 too)', ASKS, "return new URLSearchParams(loc?.search ?? '').get('localPlay') !== null;"],
  ['S33', FA, 'a page that is no play page is taken to have been opened for local play by that word', ASKS_IF, 'if (!LOCAL_FOG || !loopbackHost(loc?.hostname)) return false;'],
  ['S34', FA, 'a page served from another machine is taken to have been opened for local play by that word', ASKS_IF, "if (!LOCAL_FOG || (fs?.mode ?? 'play') !== 'play') return false;"],
  ['S36', FA, 'a name that only ends in "localhost" is this machine (localhost.example is not; evil-localhost is)', "h.endsWith('.localhost')", "h.endsWith('localhost')"],
  ['S05', FA, 'the seals seen opened are kept across a change of the viewer', 'if (!m || m.world !== world || m.viewer !== viewer) {', 'if (!m || m.world !== world) {'],
  ['S06', FA, 'the seals seen opened are kept across a change of the world', 'if (!m || m.world !== world || m.viewer !== viewer) {', 'if (!m || m.viewer !== viewer) {'],
  ['S07', FA, 'a seal seen opened is sealed again when the tile its host arrived on goes out of sight', 'return now || told.has(key);', 'return now;'],
  ['S08', FA, 'every REVEAL of the log counts as seen opened, told by the fog or not', 'if (now && !told.has(key)) {', 'if (!told.has(key)) {'],
  ['S09', FA, 'a seal seen opened is remembered by its host alone: that host\'s next march is taken as opened too', 'const key = `${r.host_id}|${Number(r.arrive)}`;', 'const key = `${r.host_id}`;'],
  ['S10', TR, 'a look that judges nothing does not put the records of the viewer\'s own marches away for one that does', '      keep(marches);\n      for (const id of ownHosts ?? []) own(id);', '      if (judging !== false) keep(marches);\n      for (const id of ownHosts ?? []) own(id);'],
  ['S37', TR, 'a look that judges nothing tells nothing: the viewer\'s own trace is gone while the fog has no view', 'const judges = judging !== false;', 'const judges = judging !== false; if (!judges) return [];'],
  ['S38', TR, 'a look that judges nothing still asks the map\'s reader for the clashes that are waited for', 'for (const [key, w] of judges ? asked : []) {', 'for (const [key, w] of asked) {'],
  ['S40', TR, 'a look that judges nothing still judges the records of the viewer\'s own marches that were put away', 'for (const [key, h] of judges ? held : []) {', 'for (const [key, h] of held) {'],
  ['S11', IX, 'a page that does not know its world is not held', HELD_WHY, HELD_WHY.replace("worldKnown(fs) ? null : 'world'", 'null')],
  ['S12', IX, 'a page that is about to be a local test world\'s is not held until it says so of itself (neither the fog\'s paper nor the address is asked)', HELD_WHY, HELD_WHY.replace(' || (!LIVING_UNDER_FOG && (chartIsBlank() || asksLocalPlay(fs)))', '')],
  ['S31', IX, 'the fog\'s plain paper, which the page lays at boot for a local test world, is not asked', HELD_WHY, HELD_WHY.replace('chartIsBlank() || ', '')],
  ['S32', IX, 'the address is not asked: a page opened for local play is held only once it has laid the fog\'s paper', HELD_WHY, HELD_WHY.replace(' || asksLocalPlay(fs)', '')],
  ['S13', IX, 'a page held for its world is asked as slowly as one under the fog', "held.why === 'world' ? HELD_WORLD_MS : HELD_EVERY_MS", 'HELD_EVERY_MS'],
  ['S14', IX, 'a page held for its world is asked once a minute', 'export const HELD_WORLD_MS = 100;', 'export const HELD_WORLD_MS = 60000;'],
  ['S15', IX, 'a hold that learns its page is under the fog goes on saying "wait", ten times a second', '    held.why = now; mark(said(now)); arm();\n', ''],
  ['S16', IX, 'a page held for its world says "fog" on its canvas', "const said = w => (w === 'world' ? 'wait' : 'fog');", "const said = () => 'fog';"],
  ['S17', IX, 'taken off, the living map leaves on the effects engine what it put there, and its timers set', '        stopped = true;\n        letGo();\n', '        stopped = true;\n'],
  ['S18', IX, 'emptied, what it put on the effects engine goes on playing and its timers still tell', '      drawn = []; moments.length = 0;\n      letGo();\n', '      drawn = []; moments.length = 0;\n'],
  ['S19', IX, 'what is put on the effects engine through the living map is not kept to be taken back', '{ pieces.add(x); if (pieces.size > PIECES_MAX)', '{ if (pieces.size > PIECES_MAX)'],
  ['S41', IX, 'the hush of a tile\'s own labels, asked for with a piece, is not kept to be taken back', PROXY_KEPT, PROXY_KEPT.replace(" || k === 'hush'", '')],
  ['S42', IX, 'particles asked for later are handed to the engine at once: they fly whatever comes', PROXY_LATER, PROXY_LATER.replace("k === 'emit' || ", '')],
  ['S43', IX, 'a sound asked for later is handed to the engine at once: it is heard whatever comes', PROXY_LATER, PROXY_LATER.replace(" || k === 'sound'", '')],
  ['S44', IX, 'only the six newest handles are kept: an older piece that still plays is not taken back', 'export const PIECES_MAX = 256;', 'export const PIECES_MAX = 6;'],
  ['S45', IX, 'a sound whose timer fires late is played all the same: a seal\'s shimmer a while after the seal broke', 'if (left >= -LATE_S) v.call(t, name,', 'v.call(t, name,'],
  ['S46', IX, 'a sound is played up to a minute late', 'export const LATE_S = 0.25;', 'export const LATE_S = 60;'],
  ['S47', IX, 'a sound whose timer fires at all late is not played: a busy frame costs a seal its shimmer', 'if (left >= -LATE_S) v.call(t, name,', 'if (left >= 0) v.call(t, name,'],
  ['S48', IX, 'particles are launched when their timer fires, not at the moment they were asked for: late, they fly up from where a seal broke a while ago', '{ ...o, delay: 0, t: at }', '{ ...o, delay: 0 }'],
  ['S49', IX, 'what is asked for later is handed to the engine at its very moment, not ahead of it: a timer a little late makes it late', 'export const LEAD_S = 0.25;', 'export const LEAD_S = 0;'],
  ['S50', IX, 'what is asked for later is handed to the engine two seconds ahead: a stop within those two seconds takes none of it back', 'export const LEAD_S = 0.25;', 'export const LEAD_S = 2;'],
  // ---- the third check's own rewrites of that mending (2026-11-29, the evening; its numbers. Not here: RT03, RT07,
  // RT08, RT11 and RT15, which are S45, S43, S42, S40 and S41 above)
  ['RT01', IX, 'particles are handed over with the moment the TIMER fires, not the moment they were asked for (a late timer makes a late burst)', "if (k === 'emit') { v.call(t, name, { ...o, delay: 0, t: at }); return; }", "if (k === 'emit') { v.call(t, name, { ...o, delay: 0, t: c.now() }); return; }"],
  ['RT02', IX, 'particles are handed over with their delay once more (they fly twice as late)', "if (k === 'emit') { v.call(t, name, { ...o, delay: 0, t: at }); return; }", "if (k === 'emit') { v.call(t, name, { ...o, t: at }); return; }"],
  ['RT04', IX, 'a sound is handed over with its whole delay once more (it sounds twice as late)', 'if (left >= -LATE_S) v.call(t, name, { ...o, delay: Math.max(0, left) });', 'if (left >= -LATE_S) v.call(t, name, o);'],
  ['RT05', IX, 'the timer does not follow the clock\'s pace (a fast clock: handed over late)', '}, ((delay - LEAD_S) / Math.max(0.05, c.rate || 1)) * 1000);', '}, (delay - LEAD_S) * 1000);'],
  ['RT06', IX, 'the timer is none of the living map\'s own: it is not cleared when the living map lets go', '      later(() => {\n        // (particles: with the very effect time', '      globalThis.setTimeout(() => {\n        // (particles: with the very effect time'],
  ['RT10', IX, 'a sound more than a tenth of a second past its moment is not played (LATE_S a tenth)', 'export const LATE_S = 0.25;', 'export const LATE_S = 0.1;'],
  ['RT12', TR, 'a look that judges nothing goes through the Provinces all the same (it marks what it would wait for)', 'for (const env of judges ? envs : []) {', 'for (const env of envs) {'],
  ['RT13', FA, 'a page that has not said its mode was not opened for local play', "(fs?.mode ?? 'play') !== 'play'", "fs?.mode !== 'play'"],
  ['RT14', IX, 'the fog\'s plain paper is asked only until the page knows its world', '(chartIsBlank() || asksLocalPlay(fs))', '((!worldKnown(fs) && chartIsBlank()) || asksLocalPlay(fs))'],
  ['RT16', FA, 'the memory judges while the fog has no view whenever the page lists a village', 'judging: !(fog && !view),', 'judging: !(fog && !view) || (fs.holdings ?? []).length > 0,'],
  ['RD05', 'people/onboard.mjs', 'by default a standing character has neither its shadow nor its ring (the first check\'s; held since the page without the living map draws a character)', 'if (!groundUnder || groundUnder(ctx, x, y, u, { own, alpha }) !== true) {', 'if (groundUnder && groundUnder(ctx, x, y, u, { own, alpha }) !== true) {'],
  ['S20', IX, 'a timer the living map sets is not kept to be taken back', ' if (id !== null) waits.add(id); return id; };', ' return id; };'],
  ['S21', IX, 'emptied, what the last picture drew and the moments stay for the page\'s readers', '      drawn = []; moments.length = 0;\n      letGo();', '      letGo();'],
  ['S22', IX, 'the reader drawn() does not ask whether the living map may be on the page', 'drawn: () => { shut(); return drawn.map(d => ({ ...d })); },', 'drawn: () => drawn.map(d => ({ ...d })),'],
  ['S23', IX, 'the reader moments() does not ask whether the living map may be on the page', 'moments: () => { shut(); return moments.map(m => ({ ...m })); },', 'moments: () => moments.map(m => ({ ...m })),'],
  ['S24', IX, 'emptied, the frame a moving figure of the tile view asked for is asked on', '      if (timer) { globalThis.clearTimeout?.(timer); timer = null; }\n', ''],
  ['S30', IX, 'emptied, the frame a moving mark of a far view asked for is asked on', '      if (farTimer) { globalThis.clearTimeout?.(farTimer); farTimer = null; }\n', ''],
  ['S27', 'living/light.mjs', 'the light leaves its style sheet linked when it is taken away', 'dawn.remove?.(); linked?.remove?.(); linked = null; },', 'dawn.remove?.(); },'],
  ['S28', TR, 'a newer fight of others that is not told now hides the viewer\'s own on that tile (the trace is chosen first and cut afterwards)', TRACE_CHOSEN,
    TRACE_CHOSEN.replace('          if (!mine && !toldNow(c.p, c.q, t.tile)) continue;\n', '').replace('return [...out.values()].sort(', 'return [...out.values()].filter(t => t.own || toldNow(t.p, t.q, t.tile)).sort(')],
  // ---- the re-check's own rewrites of the mended code (2026-11-29, the evening; its numbers. Not here: RN10, the
  // reverse of what the code then did — the hush IS kept now: S41 —; RN11, RN12, RN16, RN19 and RN20, which are
  // I-, F- and RB-rewrites above under another number; RN03 is S44)
  ['RN01', IX, 'a piece ADDED to the engine (one handle) is not kept to be taken back; what is PLAYED (a list of handles) is', KEPT, KEPT.replace('Array.isArray(h) ? h : [h]', 'Array.isArray(h) ? h : []')],
  ['RN02', IX, 'what is PLAYED through the engine (a line of words, a ripple) is not kept to be taken back; what is added is', PROXY_KEPT, PROXY_KEPT.replace(" || k === 'play'", '')],
  ['RN04', IX, 'let go, the timers are forgotten but not cleared: they still fire', 'pieces.clear(); for (const id of waits) { try { globalThis.clearTimeout?.(id); } catch { /* no timers */ } } waits.clear(); };', 'pieces.clear(); waits.clear(); };'],
  ['RN07', IX, 'a page that cannot be asked is held as one that waits for its world (asked ten times a second, said "wait")', HELD_WHY, HELD_WHY.replace("catch { return 'fog'; }", "catch { return 'world'; }")],
  ['RN08', IX, 'a page that does not know its world is said to wait even where it is about to be a local test world\'s', HELD_WHY, "try { return !worldKnown(fs) ? 'world' : fogBars(fs) || (!LIVING_UNDER_FOG && (chartIsBlank() || asksLocalPlay(fs))) ? 'fog' : null; } catch { return 'fog'; }"],
  ['RN09', IX, 'the address is asked for local play once, the first time the page is asked, and that word is kept', HELD_WHY, HELD_WHY.replace('asksLocalPlay(fs)', '(heldWhy.asked ??= asksLocalPlay(fs))')],
  ['RN13', FA, 'the page knows its world as soon as it has a chain clock (which app.mjs makes at boot, before the season is read)', 'export const worldKnown = fs => !!(fs && (fs.pin || fs.record || fs.clock));', 'export const worldKnown = fs => !!(fs && (fs.pin || fs.record || fs.clock || fs.chain));'],
  ['RN14', FA, 'the seals seen opened are one memory for every page of the process (not kept by page)', '  let m = toldBy.get(fs);\n  if (!m || m.world !== world || m.viewer !== viewer) { m = { world, viewer, keys: new Set() }; toldBy.set(fs, m); }', '  let m = toldBy.get(NO_LOG);\n  if (!m || m.world !== world || m.viewer !== viewer) { m = { world, viewer, keys: new Set() }; toldBy.set(NO_LOG, m); }'],
  ['RN15', FA, 'the kept log is handed out again after the memory of seals seen opened was emptied (another viewer, the same log and view)', KEPT_LOG, 'if (hit && hit.view === fog.view) return hit.out;'],
  ['RN17', FA, 'what the fog told once stays read whatever kind of record it is — a training too', "if (r.name !== 'REVEAL') return now;", "if (r.name !== 'REVEAL' && r.name !== 'TRAIN') return now;"],
  ['RN18', FA, 'a seal seen opened is remembered by its host alone, in effect: the turn it arrived in is not in the memory\'s word', 'const key = `${r.host_id}|${Number(r.arrive)}`;', 'const key = `${r.host_id}|${Number(r.arrive) > 0 ? 1 : 0}`;'],
  ['RN22', 'living/light.mjs', 'the light takes away a style sheet\'s link whether it made it or found it there', 'linked?.remove?.(); linked = null; },', "(linked ?? doc.getElementById('living-css'))?.remove?.(); linked = null; },"],
  ['RN23', IX, 'emptied only where something of the cast was there: a page with a timer waiting and nothing to show keeps that timer', 'drawn.length || moments.length || pieces.size || waits.size || timer || farTimer) {', 'drawn.length || moments.length) {'],
  ['RN24', FA, 'a page whose address has localPlay in ANY letter case was opened for local play (the page itself does not read it so)', ASKS, "return new URLSearchParams(String(loc?.search ?? '').replace(/localplay/i, 'localPlay')).get('localPlay') === '1';"],
  // ---- the independent check's own rewrites (2026-11-29): living/facts.mjs
  ['RA01', FA, 'a page under the fog before its first village is read as a page WITHOUT the fog (facts unfogged, and not barred)', 'if (!active) return null;', 'if (!active || !(fs?.holdings?.length > 0)) return null;'],
  ['RA02', FA, 'a tile for which a survey gives no level (0: no land there; not a number) is in sight', SIGHT_BOTH, 'return Math.min(Number(survey.levelOf(p, q, tile)) || 3, Number(view.survey.levelOf(p, q, tile)) || 3);'],
  // (RA03, RA09: worded on 2026-12-07 for the lines as the two rounds of the independent review of unit 3d left them —
  // a page with no survey sees no tile, and a survey with no word for a Province reads it as its word for a place
  // asked of it says —: until the implementer's `--stale`, after the mending of the second round, found them stale,
  // they named the lines as they had stood)
  ['RA03', FA, 'a survey that cannot be asked shows everything (the catch of `sight` answers 3)', '      return survey?.levelOf ? survey.levelOf(p, q, int(tile) ? tile : undefined) : 0;\n    } catch { return 0; }', '      return survey?.levelOf ? survey.levelOf(p, q, int(tile) ? tile : undefined) : 0;\n    } catch { return 3; }'],
  ['RA04', FA, 'a page that cannot say whose a record is tells the fog it is the viewer\'s own', MINE, 'const mine = r => { try { return !!fs.isMine?.(r); } catch { return true; } };'],
  ['RA05', FA, 'a page with no word for "mine" tells the fog every record is the viewer\'s own', MINE, 'const mine = r => { try { return fs.isMine ? !!fs.isMine(r) : true; } catch { return false; } };'],
  ['RA06', FA, 'where the fog\'s view carries no rings, the page\'s raw rings are read (whose village, whose Province)', 'const rings = fog ? view?.overviews ?? null : fs.overviews;', 'const rings = fog ? view?.overviews ?? fs.overviews : fs.overviews;'],
  ['RA07', FA, 'a Province the fog shows no holder of is ringed by the holder the page\'s raw rings say', 'return { p: r?.p, q: r?.q, control: int(shown) ? shown : r?.control }; });', 'return { p: r?.p, q: r?.q, control: int(shown) ? shown : r?.control ?? [...(fs.overviews?.values?.() ?? [])].flatMap(o => o?.provinces ?? []).find(x => x.p === r?.p && x.q === r?.q)?.control }; });'],
  ['RA08', FA, 'the memory of fights asks the map\'s reader of EVERY Province the page holds (a read of a clash out of sight is started)', 'for (const m of fs.marches ?? []) land(m?.dest);', 'for (const m of fs.marches ?? []) land(m?.dest);\n      for (const env of fs.provinces?.values?.() ?? []) land(env?.province);'],
  ['RA09', FA, 'a Province that was only seen before is the viewer\'s to read: its clash is asked for', 'survey.province(p, q)?.max >= 3 : !fog && sight(p, q) >= 3)', 'survey.province(p, q)?.max >= 2 : !fog && sight(p, q) >= 3)'],
  ['RA10', FA, 'an expedition that has arrived is taken as open, opened by the runner or not', OPEN, 'open: !!m.open || m.expedition === true,'],
  ['RA11', FA, 'a caravan whose arrival time cannot be read as a turn has no arrival turn (the fallback is gone)', ARRIVE, 'const arriveBell = arriveBellOfTs(c, ts => bellAt(genesisTs, ts));'],
  ['RA12', FA, 'a caravan that arrives at the very second a turn begins is told the turn before', ARRIVE, 'const arriveBell = arriveBellOfTs(c, ts => bellAt(genesisTs, ts - 1)) ?? caravanArriveBell(c);'],
  ['RA13', FA, 'a page that does not say its mode is not barred', 'export const fogBars = fs => !LIVING_UNDER_FOG && fogOf(fs) !== null;', 'export const fogBars = fs => !LIVING_UNDER_FOG && fogOf(fs) !== null && fs?.mode !== undefined;'],
  ['RA14', FA, 'another\'s caravan is walked when every tile of its road but the one it LEFT is in sight', ROAD_SEEN, 'const roadSeen = hexes => hexes.slice(1).every(h => { const at = locate(h.q, h.r); return sight(at.p, at.q, at.idx) >= 3; });'],
  ['RA15', FA, 'another\'s caravan is walked when every tile of its road but the LAST is in sight', ROAD_SEEN, 'const roadSeen = hexes => hexes.slice(0, -1).every(h => { const at = locate(h.q, h.r); return sight(at.p, at.q, at.idx) >= 3; });'],
  ['RA16', FA, 'the road of another\'s caravan is asked of the Province: a tile counts where any tile of its Province is in sight', ROAD_SEEN, 'const roadSeen = hexes => hexes.every(h => { const at = locate(h.q, h.r); return sight(at.p, at.q, at.idx) >= 3 || survey?.province?.(at.p, at.q)?.max >= 3; });'],
  ['RA19', FA, 'the facts say "view" where the page\'s fog says on, survey or none', "fog: fog ? (view ? 'view' : 'blind') : null,", "fog: fog ? (fs?.fog?.on === true ? 'view' : 'blind') : null,"],
  ['RA20', FA, 'a REVEAL is read where the fog tells it OR the tile it names was seen before (level 2, by the fog\'s own survey)', TOLD, "try { now = fog.view.seen(r, mine) === true || (r.name === 'REVEAL' && fog.view.survey.levelOf(Number(r.p), Number(r.q), Number(r.tile)) >= 2); } catch { now = false; }"],
  ['RA21', FA, 'a tile is in sight by the map\'s survey alone where the fog\'s own says at least "seen before"', SIGHT_BOTH, 'const a = Number(survey.levelOf(p, q, tile)) || 0, b = Number(view.survey.levelOf(p, q, tile)) || 0; return b >= 2 ? a : Math.min(a, b);'],
  ['RA22', FA, 'the log is kept across views whose surveys have the same revision number', KEPT_LOG, 'if (hit && (hit.view === fog.view || hit.view?.survey?.rev === fog.view?.survey?.rev) && hit.told === told) return hit.out;'],
  // ---- the independent check's: living/index.mjs
  ['RB01', IX, 'under the fog a training is played at a village whose tile was SEEN BEFORE (level 2)', TRAIN_CUT, 'if (facts.fog && !(facts.sight(tile.p, tile.pq, tile.idx) >= 2)) continue;'],
  ['RB02', IX, 'before the fog has a view, every STRUCTURE of the map\'s model is laid from afar (another\'s too)', 'structures: (s1.structures ?? []).filter(laid)', 'structures: (s1.structures ?? [])'],
  ['RB03', IX, 'before the fog has a view, every CARAVAN mark of the map\'s model is laid from afar', 'caravans: (s1.caravans ?? []).filter(c => laid(c) && !walked.has(', 'caravans: (s1.caravans ?? []).filter(c => !walked.has('],
  ['RB04', IX, 'before the fog has a view, every VAULT of the map\'s model is laid from afar', 'vaults: (s1.vaults ?? []).filter(laid)', 'vaults: (s1.vaults ?? [])'],
  ['RB05', IX, 'taken off, the living map leaves its two painters hooked on the effects engine', '        offs.forEach(f => f());\n        if (timer) globalThis.clearTimeout?.(timer);', '        if (timer) globalThis.clearTimeout?.(timer);'],
  ['RB06', IX, 'taken off, the living map leaves its own label pass on the map', '      if (labelPassWas) map.labelPass = labelPassWas; else delete map.labelPass;\n', ''],
  ['RB07', IX, 'taken off, the living map leaves the mountains\' and the trees\' detail and the kinds of flora on', 'setVillageDetail(null); setReliefDetail(null); setReliefKinds(null);', 'setVillageDetail(null);'],
  ['RB08', IX, 'taken off, the living map leaves the character\'s plinth and the figures\' dark edge on', 'setCharacterGround(null); setCharacterEdge(null); setMarcherEdge(null);', ''],
  ['RB09', IX, 'taken off, the living map leaves its word for where the character stands (beside the forge)', '      setCharacterBeside(null);\n      if (map.art)', '      if (map.art)'],
  ['RB10', IX, 'taken off, the living map leaves its rule for the smoke (no village smokes)', '      setSmokeRule(null);\n', ''],
  ['RB11', IX, 'taken off, the living map leaves the look of a second running', '      if (foundTick) globalThis.clearInterval?.(foundTick);\n', ''],
  ['RB12', IX, 'held off, the page is asked again every ten minutes (not once a second)', 'export const HELD_EVERY_MS = 1000;', 'export const HELD_EVERY_MS = 600000;'],
  ['RB13', IX, 'the look that takes the living map off a page comes every five seconds', "castAt = -Infinity; map.tick?.(); } } } catch (e) { warn(e); }\n  }, 1000) ?? null;", "castAt = -Infinity; map.tick?.(); } } } catch (e) { warn(e); }\n  }, 5000) ?? null;"],
  ['RB14', IX, 'a hidden page that turns out to be under the fog keeps the living map on', TICK, TICK.replace('if (why !== null) {', 'if (why !== null && !hidden()) {')],
  ['RB15', IX, 'emptied, the map is still not given the marks of the caravans the cast had walked (they are drawn by nobody)', SHUT, 'cast = []; castBell = null; relations = null; held.clear(); landing.clear(); sealWas.clear();'],
  ['RB16', IX, 'the reader evidence() reads the cast as it was made: it does not ask whether the living map may be on the page', 'evidence: () => evidenceOf(showing()),', 'evidence: () => evidenceOf(cast),'],
  ['RB17', IX, 'with ?items=0, the kept pictures of the ground are not made anew when the season\'s word for the middle tile changes', 'return `${LAND_DETAIL_SIG}${hazeSig}${centreSig()}|${keepSig}`; } });', 'return `${LAND_DETAIL_SIG}${hazeSig}|${keepSig}`; } });'],
  ['RB18', IX, 'a page that cannot be asked is NOT held (the stop fails open)', HELD_WHY, HELD_WHY.replace("catch { return 'fog'; }", 'catch { return null; }')],
  ['RB19', IX, 'a hold that ends puts the living map on AS A TRIAL: it never takes itself off again, whatever the page turns out to be', PUT_ON, PUT_ON.replace('startLiving({ map, engine, fs, putBack })', 'startLiving({ map, engine, fs, putBack, fogTrial: true })')],
  ['RB20', IX, 'without the fog, only the viewer\'s own S1 marks are laid from afar (the rule of "no view" taken for every page that has no view)', LAID, 'const blind = fogOf(fs)?.on !== true, laid = x => !blind || x?.own === true;'],
  ['RB21', IX, 'the reader cast() does not ask whether the living map may be on the page', 'cast: () => showing().map(a => ({ ...a })),', 'cast: () => cast.map(a => ({ ...a })),'],
  ['RB22', IX, 'taken off by the look of a second, the living map is held off BEFORE it is stopped (the stop then ends the hold)', TICK, TICK.replace('api.stop(); holdOff({ map, engine: pageEngine, fs, why, putBack: true });', 'holdOff({ map, engine: pageEngine, fs, why, putBack: true }); api.stop();')],
  ['RB23', IX, 'on a page that has turned out to be under the fog the ground painter still lays the cast it has', "      seen = { view: { ...st.view }, size: { ...st.size }, lod: 'tile' };\n      refresh();\n      drawn = [];\n      traceBell = null;", "      seen = { view: { ...st.view }, size: { ...st.size }, lod: 'tile' };\n      if (!barred()) refresh();\n      drawn = [];\n      traceBell = null;"],
  ['RB24', IX, 'a second call on a held map does not end the hold before the living map is put on', '  if (map.livingHeld) map.livingHeld.stop();\n', ''],
  ['RB25', IX, 'the season\'s word for the middle tile is handed over as it is when the living map is put on, and not asked again', 'setCentreFree(detailOn ? centreLand : null);', 'const centreAtStart = centreLand(); setCentreFree(detailOn ? () => centreAtStart : null);'],
  ['RB26', IX, 'nothing but the viewer\'s own S1 marks is laid from afar under the fog, view or none', LAID, 'const blind = fogOf(fs) !== null, laid = x => !blind || x?.own === true;'],
  ['RB27', IX, 'a hold says nothing readable of its reason on the map (`map.livingHeld.why`)', '    why, timer: null,', '    why: null, timer: null,'],
  // ---- the independent check's: living/detail/ground.mjs
  ['RG01', GR, 'the detail keeps off the middle tile of Province (0, 0) too (ring 0: the main line draws ordinary land there)', 'if (!(t.centre && t.ring === 1)) return false;', 'if (!(t.centre && t.ring <= 1)) return false;'],
  ['RG02', GR, 'with no word handed over, the middle tile is free (not: a camp, as before)', "export function setCentreFree(fn) { centreFree = typeof fn === 'function' ? fn : () => false; }", "export function setCentreFree(fn) { centreFree = typeof fn === 'function' ? fn : () => true; }"],
  ['RG03', GR, 'as the module loads, the middle tile is free', 'let centreFree = () => false;', 'let centreFree = () => true;'],
  ['RG04', GR, 'the detail is laid on a Seat\'s camp', '|| t.waystone || seatAt(t)) return false;', '|| t.waystone) return false;'],
  ['RG05', GR, 'the season\'s word is asked once and kept (a page that says it later is not heard)', SEAT, 'try { return (seatAt.word ??= centreFree()) !== true; } catch { return true; } };'],
  // ---- the independent check's: the default paths of the board's own modules (the living map never put on)
  ['RD06', 'people/crowds.mjs', 'by default a building that waits its turn is drawn at full strength (not fainter)', 'ctx.globalAlpha *= staged ? 1 : alpha;', 'ctx.globalAlpha *= 1;'],
  ['RD07', 'people/crowds.mjs', 'by default a building that waits its turn is drawn at 0.86 of the size at the least (not smaller)', 'size * 0.9 * (staged ? Math.max(scale, 0.86) : scale)', 'size * 0.9 * Math.max(scale, 0.86)'],
  ['RD08', 'map/relief.mjs', 'by default a peak\'s own thin lines are left out', "(typeof detail?.grain === 'function' ? detail.grain(u) : detail?.grain) !== false", "(typeof detail?.grain === 'function' ? detail.grain(u) : detail?.grain) === true"],
  ['RD09', 'map/relief.mjs', 'by default a piece of relief has two variants (the third is never drawn)', 'const n = X ? Math.max(1, X.variants | 0) : 3;', 'const n = X ? Math.max(1, X.variants | 0) : 2;'],
  ['RD10', 'map/village.mjs', 'by default a village\'s kept picture is taken from the finer steps (up to 420 px a unit)', 'const steps = detail ? SIZES_FINE : SIZES;', 'const steps = SIZES_FINE;'],
  ['RD12', 'people/onboard.mjs', 'by default the character\'s first place is asked "beyond" a thing that stands at the village\'s middle (the seam `beside` read without being set)', 'beyond: hero && beside ? beside(centre, { tier: c.tier, unit }) ?? null : null', 'beyond: hero ? { x: centre.x, half: 0 } : null'],
  ['RD13', 'people/units.mjs', 'a scaffold given a share is drawn by its stages whether the living map has turned the stages on or not', 'if (scaffoldStaged && share !== null && share !== undefined) return', 'if (share !== null && share !== undefined) return'],
  ['RD14', 'map/marcher.mjs', 'by default the marching character\'s least size on the screen is a fifth larger', '(MARCHER.minPx * share) / (zoom * tall(1))', '(MARCHER.minPx * share * 1.2) / (zoom * tall(1))'],
  // (in WIDER until 2026-12-07, with what the repository's other tests said of it then: 'passes')
  ['RD11', 'map/keeps.mjs', 'by default a keep\'s number for its picture is 2', "const n = typeof this.fortLook === 'function' ? this.fortLook(row) : 0;", "const n = typeof this.fortLook === 'function' ? this.fortLook(row) : 2;"],
  // ---- the independent check's: more
  ['RE01', FA, 'a caravan\'s arrival time is read as a turn of a season that began at the chain\'s zero (the season\'s beginning is not read)', ARRIVE, 'const arriveBell = arriveBellOfTs(c, ts => bellAt(0, ts)) ?? caravanArriveBell(c);'],
  ['RE02', FA, 'before the fog has a view no caravan is walked — the viewer\'s own neither', CART_MARK, 'if (fog && (!view || (!(mark?.own === true) && !mark))) continue;'],
  ['RE03', FA, 'under the fog a host of another nation is listed as standing where its tile was seen before', 'if (sight(pv.p, pv.q, h.tile) < 3) return;', 'if (sight(pv.p, pv.q, h.tile) < 2) return;'],
  ['RE04', FA, 'an expedition the runner has opened is taken as open only while its row says a stage of the transit', OPEN, 'open: !!m.open || (m.expedition === true && m.revealed === true && stageOf(m.host) !== null),'],
  ['RE05', IX, 'held off, the page is asked again only while it is shown (a hidden page is never asked)', '    const now = heldWhy(fs);\n    if (now === null) {', '    const now = globalThis.document?.hidden ? held.why : heldWhy(fs);\n    if (now === null) {'],
  ['RE06', IX, 'a hold that is stopped leaves its mark on the canvas (data-living stays until the first cast)', 'if (map.livingHeld === held) { delete map.livingHeld; mark(null); } },', 'if (map.livingHeld === held) { delete map.livingHeld; } },'],
  ['RE07', IX, 'under the fog a training is played wherever the fog has a view at all (the tile is not asked)', TRAIN_CUT, "if (facts.fog === 'blind') continue;"],
  ['RE08', IX, 'the far picture of a page that has turned out to be under the fog still lays the borders and far marks of the cast it has, when no reader was asked first', "    refresh();\n    drawn = [];\n    // (the page turned out to be under the fog of war: nothing is laid here — `shut`)\n    if (shut()) { traceBell = null; return; }", "    if (!barred()) refresh();\n    drawn = [];\n    // (the page turned out to be under the fog of war: nothing is laid here — `shut`)\n    if (cast.length === 0 && shut()) { traceBell = null; return; }"],
];
/**
 * Rewrites the tests do NOT catch, each with why it is left so (`--not-held` runs them: each must still pass every
 * test — when one does not, a test has come to hold it and it belongs in the list above).
 */
const NOT_HELD_LIST = [
  ['N01', FA, 'before the fog has a view the log\'s DEPART records are handed on', 'if (!Array.isArray(log) || !fog.on) return NO_LOG;', 'if (!Array.isArray(log)) return NO_LOG;',
    'nothing differs: without a view the fog\'s rings are none, so no host has a nation and no seal is made of a DEPART record; and no tile is in sight, so no host stands to be taken off its tile by one'],
  ['N03', FA, 'before the fog has a view a border is asked for', '&& (!fog || view)) {', ') {',
    'nothing differs: without a view the fog\'s rings are none, and no land is listed'],
  ['N05', IX, 'emptied, what was held of the cast is kept', SHUT, 'cast = []; castBell = null; relations = null; walked = new Set();',
    'nothing is shown of it: every showing of the cast asks `shut` first and gives the emptied cast; what is kept is let go when the living map is taken off, a second later'],
  ['N06', IX, 'held off, the hold is not stopped before the living map is put on', ASK_ON, '    if (now === null) {\n',
    'nothing differs: `startLiving` stops a hold it finds on the map before it puts the living map on'],
  ['N08', FA, 'another\'s caravan passes the first of its two checks before the fog has a view', CART_MARK, 'if (fog && !(mark?.own === true) && !mark) continue;',
    'nothing differs: the second check refuses it — without a view no tile of any road is in sight'],
  ['N09', FA, 'a mark that says "own" in some way passes the first of the two checks', CART_MARK, 'if (fog && !mark?.own && !(view && mark)) continue;',
    'nothing differs: a mark that says so is a mark, and passes that check under a view anyway; without a view the second check refuses what is not plainly the viewer\'s own'],
  ['N11', FA, 'a caravan whose road cannot be asked of the sight is walked', CART_ROAD, CART_ROAD.replace('catch { seen = false; }', 'catch { seen = true; }'),
    'not reachable: nothing in the asking throws — the road is the route\'s own hexes (living/carts.mjs routeHexes, made before it), each a pair of numbers `locate` places, and `sight` answers every question with a level, keeping its own errors (0). The catch is a second lock (unit 3d\'s paper, 7-2 の 2)'],
  ['N10', 'map/keeps.mjs', 'a keep\'s fortress is asked for in its second look by default', 'faction = null, mine = false, zoom = 1, dpr = 1, alpha = 1, look = 0 } = {}) {', 'faction = null, mine = false, zoom = 1, dpr = 1, alpha = 1, look = 1 } = {}) {',
    'nothing is drawn otherwise: a look is a word for the villages\' detail (map/village.mjs), and with no detail set — the living map off — every look is the one fortress of old (on design/living-map-main, web-frontier-living-off.test.mjs runs this painter beside the main line\'s, and the two draw the same)'],
  ['D07', 'map/structures.mjs', 'a tower is drawn without its lamp', "g.fillStyle = '#ffe2a0'; g.beginPath(); g.arc(lx, ly, 0.022 * u, 0, Math.PI * 2); g.fill();", "g.fillStyle = '#ffe2a0';",
    'not the living map\'s: the lamp is the main line\'s own drawing of a tower, and the living map adds nothing to that painter but a hook after it (`structure`, nothing by default — the seams\' test holds it). That the painter draws what it drew is told only beside a "before": until 2026-12-07 this was caught by such a comparison (THE SAME DRAWN of web-frontier-living-off.test.mjs, which stays with design/living-map-main). Whether a test of the main line\'s own tells it was not asked'],
  ['N07', IX, 'held off, the living map is asked to be put on at every asking, whatever the page says', ASK_ON, '    if (true) {\n      held.stop();\n',
    'nothing differs but that the hold is made anew at every asking: `startLiving` asks the page itself, and holds off again for the same reason'],
  ['RT09', IX, 'a sound asked for while the effects clock stands still is kept for the timer', "      if (k === 'sound' && c.frozen) return false;\n", '',
    'nothing differs while the clock stands: the engine itself plays no sound then (fx/engine.mjs `sound`), at the ask or at the timer. Were the clock to run again before the timer fires, the sound would be played where the engine alone would have refused it — the effects\' demo only (`?fx=`): no page of the game stops that clock'],
  ['S52', IX, 'what is asked for within LEAD_S goes through a timer too (one that fires at once)', "if (!(delay > LEAD_S) || typeof c?.now !== 'function') return v.call(t, name, o);", "if (!(delay > 0) || typeof c?.now !== 'function') return v.call(t, name, o);",
    'nothing is seen to differ: such a timer is due at once, and hands over what the engine would have been handed in the same moment — an arrival\'s tick, a twentieth of a second ahead. (What does differ: a stop in the very task of the ask takes it back.)'],
  ['S29', FA, 'the memory of the seals seen opened never lets go of its oldest', ' told.add(key); if (told.size > TOLD_OPEN_MAX) told.delete(told.values().next().value); }', ' told.add(key); }',
    'the cap is not tried: it takes more than TOLD_OPEN_MAX (2,048) seals seen opened by one viewer in one world; what the rewrite costs is memory, and nothing is shown otherwise'],
  ['S25', IX, 'the turn\'s ledger is not kept from looking at a page the living map may not be on', '    if (hidden() || shut()) return;\n    try {\n      const t = turnNow(fs), mine = activeHolding(fs);', '    if (hidden()) return;\n    try {\n      const t = turnNow(fs), mine = activeHolding(fs);',
    'nothing differs as the timers stand: the look of a second is set before the ledger\'s and comes as often, so the living map is off — and the ledger\'s look stopped — before the ledger next looks at a page that has said so. The asking is a second lock'],
  ['S26', IX, 'what is heard is made of the last picture on a page the living map may not be on', 'const scene = hidden() || shut() || !seen', 'const scene = hidden() || !seen',
    'not seen here: what is heard has no stand-in under node (no sound is made), and the scene handed to it is read by no reader. What the rewrite changes: the last picture\'s hammer, fire and wheels may sound for up to a second more — until the look of a second takes the living map off — where no picture and no reader empties that picture first'],
  ['RA18', FA, 'before the fog has a view, the page\'s own list of departures is not read at all', 'const departures = (people?.departures ?? []).map(d =>', 'const departures = (fog && !view ? [] : people?.departures ?? []).map(d =>',
    'nothing differs: without a view no tile is in sight, and the cast cuts a seal by the sight of the tile it left (living/actors.mjs). The page\'s list does carry departures then, each with its nation — the page hands the raw rings while the fog has no view (app.mjs peopleSource) —: it is the sight that cuts them, not the list. The viewer\'s own marches are the board\'s to tell'],
  ['RN05', IX, 'a living map that is on is emptied only for the fog: not when its page stops knowing its world', BARRED, "const barred = () => fogTrial !== true && heldWhy(fs) === 'fog';",
    'not reachable: nothing on a page unsets its pinned season, its record and its clock together (the re-check read fstate.mjs and app.mjs loadSeason for it) — a page that knows its world goes on knowing one'],
  ['RN06', IX, 'taken off by the look of a second, the hold is always said to be for the fog (the reason is not handed on)', TICK, TICK.replace('holdOff({ map, engine: pageEngine, fs, why, putBack: true })', 'holdOff({ map, engine: pageEngine, fs, putBack: true })'),
    'not reachable, for the same reason: a living map that is on is taken off for the fog alone — the other reason, a world not known, does not come back. (Since 2026-12-08 the board\'s test of a living map put back on — web-frontier-living-opening-board.test.mjs, which this tool does not run — takes the page\'s clock away to make that world come back, and fails by an assertion under this rewrite: a state the page does not reach, made by the test)'],
  ['RN21', TR, 'any answer that is not nothing lets a fight of others be told now', 'try { return offered(p, q, tile) === true; } catch { return false; } };', 'try { return !!offered(p, q, tile); } catch { return false; } };',
    'nothing differs as it is wired: the one caller that hands the memory this question (living/facts.mjs) answers a plain yes or no'],
  ['S35', FA, 'with the main line\'s switch for the local worlds\' fog off, a page opened for local play is still held by its address', ASKS_IF, ASKS_IF.replace('!LOCAL_FOG || ', ''),
    'cannot be tried: the switch is a constant of map/fog.mjs, and it is on'],
  // (2026-12-08, the mending of unit 4's check: see I15)
  ['I26', IX, 'taken off while it is on, the living map does not end a hold', '      map.livingHeld?.stop?.();\n      if (afarWas)', '      if (afarWas)',
    'nothing differs: no hold runs while a living map is on — `startLiving` ends a hold it finds before it puts one on, and a hold is made only where none is on (as the page asks first, and by the look of a second after the living map is off). The line is a second lock'],
  // (2026-12-08, the third round of unit 4's check: see I27)
  [...givenFirst('I40', 'the patches without their haze: while another living map is on, a patch seen from afar is drawn without it', 'setPatchHaze(false);'),
    'not seen here: the haze is on only where the page\'s address asks for it (`haze=1`), and nothing these files run reads it but the land\'s painter, which none of them runs. The switch\'s test reads in the text of `stop()` that every seam is given back only after the asking — a reading of the file, which a rewrite made in memory does not reach'],
];
/**
 * Rewrites of the DEFAULT paths — the living map never put on — of the board's modules these files do not run
 * (map/sprites.mjs and map/fmap.mjs need the map's pictures and a document), the independent check's of 2026-11-29.
 * None was caught by the three files of then; the seams' test, among the files since 2026-12-07, loads neither
 * module (RD11, of the keeps' book, which it does load, has been in the list above since: it catches it). `--wider`
 * puts each to every test file of permutation-gateway/test that names the module and passes as it stands under the
 * guard — the main line's own tests of it, mostly. A row ends with what that run said when this was written, on
 * design/living-map-main — 'caught', 'passes' or 'no verdict' — and with what that means.
 */
const WIDER_LIST = [
  ['RD01', 'map/sprites.mjs', 'by default the land\'s own low props (tufts, stones) are NOT drawn (the seam `landOwnsLow` read the wrong way)', 'if (lowProp(t) && !this.landOwnsLow) {', 'if (lowProp(t) && this.landOwnsLow) {', 'caught',
    'by one test, which the key-free CI job leaves out'],
  ['RD02', 'map/sprites.mjs', 'by default every village is asked for in its second look', 'look: this.villageLook?.(t) ?? 0 });', 'look: this.villageLook?.(t) ?? 1 });', 'passes',
    'nothing is drawn otherwise: a look says nothing while no detail is set — on design/living-map-main, web-frontier-living-off.test.mjs asks the village\'s painters for looks 1, 2 and 5 beside the main line\'s, and they draw the same'],
  ['RD03', 'map/fmap.mjs', 'by default the "away" line begins at its place instead of being centred on it', 'size: 12, start: !!awayFig });', 'size: 12, start: true });', 'passes',
    'NOT HELD by any test of the repository: where the 「留守」 line stands on a page without the living map. The line as it is was read, and its text is pinned (on design/living-map-main: web-frontier-living-off.test.mjs, THE SAME TEXT); a page\'s picture beside the main line\'s would show it — stage 0, step 5: a browser\'s work'],
  ['RD04', 'map/fmap.mjs', 'by default the map keeps an apron of any size (the cap is gone)', '(this.apronMax ?? APRON.pixels)', '(this.apronMax ?? Infinity)', 'caught',
    'by one test, which the key-free CI job leaves out'],
  ['RD15', 'map/sprites.mjs', 'by default a wood\'s trees are worked out again with every asking (the kept list is never used)', 'if (!t.wood || t.woodSig !== standSig) {', 'if (true) {', 'passes',
    'NOT HELD by any test of the repository: the trees are the same, worked out anew with every asking — what differs is the work, which no test measures. Read, and its text pinned (on design/living-map-main: THE SAME TEXT)'],
  ['RD16', 'map/fmap.mjs', 'by default the far marks\' hook is called when it is not set', "if (lod !== 'tile' && this.afar) {", "if (lod !== 'tile' && this.afar !== null) {", 'no verdict',
    'the rewrite throws wherever the map is drawn from afar: tests that draw it fail — by the throw, not by an assertion, which is why the tool gives no verdict'],
];
/**
 * Rewrites of code the living map no longer has (2026-12-07, FARVIEW-2.ja.md option A: the nations' borders left the
 * far views, and the facts read no land or border any more): kept in the lists above as the record, neither run nor
 * asked (`--stale` too). Each was caught, or left so with why, while that code was there.
 */
const RETIRED = new Set(['F24', 'RA07', 'N03']);
const shape = ([id, file, name, find, put, why, note]) => ({ id, file, name, find, put, why, note });
const live = ([id]) => !RETIRED.has(id);
const MUTANTS = LIST.filter(live).map(shape), NOT_HELD = NOT_HELD_LIST.filter(live).map(shape), WIDER = WIDER_LIST.filter(live).map(shape);

const RUN = runner(TESTS);
const line = (m, v) => `${m.id.padEnd(4)} ${`${v.verdict}${v.by.length ? ` by ${v.by.join(' + ')}` : ''}`.padEnd(28)} ${m.file.replace(/^living\//, '').padEnd(18)} ${m.name}${v.why ? `  — ${v.why}` : ''}${v.first ? `  — ${v.first.slice(0, 64)}…` : ''}`;
const args = process.argv.slice(2), notHeld = args.includes('--not-held'), stale = args.includes('--stale'), wider = args.includes('--wider');
const words = args.filter(a => a !== '--not-held' && a !== '--stale' && a !== '--wider').map(w => w.toLowerCase());
const twice = [...MUTANTS, ...NOT_HELD, ...WIDER].map(m => m.id).filter((id, i, all) => all.indexOf(id) !== i);
if (twice.length) { console.log(`a number is in the list twice: ${twice.join(' ')}`); process.exit(2); }
const astray = [...RETIRED].filter(id => ![...LIST, ...NOT_HELD_LIST, ...WIDER_LIST].some(([i]) => i === id));
if (astray.length) { console.log(`a retired number is in no list: ${astray.join(' ')}`); process.exit(2); }
if (wider) {
  // (every test file that names the module, each run by itself; a file that does not pass as it stands under the
  // guard — it needs a key, or is one of those known to fail — says nothing, and is left out)
  const dir = 'permutation-gateway/test', all = readdirSync(path.join(ROOT, dir)).filter(f => f.endsWith('.test.mjs')).sort().map(f => `${dir}/${f}`);
  const leftOut = new Set(readFileSync(path.join(ROOT, 'scripts/ci/node-key-tests.txt'), 'utf8').split('\n').map(l => l.trim()).filter(l => l && !l.startsWith('#')));
  const standing = new Map();
  const pool = async (items, n, fn) => { const out = []; let i = 0; await Promise.all(Array.from({ length: n }, async () => { while (i < items.length) { const k = i++; out[k] = await fn(items[k]); } })); return out; };
  let changed = 0;
  for (const m of WIDER) {
    const named = all.filter(f => readFileSync(path.join(ROOT, f), 'utf8').includes(`frontier/${m.file}`));
    await pool(named.filter(f => !standing.has(f)), 6, async f => { const r = runner([[path.basename(f), f]]); standing.set(f, (await r.stands()) === null ? r : null); });
    const files = named.filter(f => standing.get(f)), got = await pool(files, 6, async f => ({ f, v: await standing.get(f).verdictOf(m) }));
    const caught = got.filter(g => g.v.verdict === 'CAUGHT'), odd = got.filter(g => g.v.verdict !== 'CAUGHT' && g.v.verdict !== 'MISSED');
    const said = caught.length ? 'caught' : odd.length ? 'no verdict' : 'passes';
    if (said !== m.why) changed++;
    const names = list => list.map(g => `${path.basename(g.f).replace(/\.test\.mjs$/, '')}${leftOut.has(g.f) ? '' : '*'}`).join(', ');
    console.log(`${m.id.padEnd(4)} ${said === 'passes' ? 'PASSES THEM ALL' : said === 'caught' ? `CAUGHT in ${caught.length}` : `NO VERDICT in ${odd.length}`}  ${m.file.padEnd(18)} ${m.name}\n      ${files.length} of the ${named.length} files that name it pass as they stand (${files.filter(f => !leftOut.has(f)).length} of them run by the key-free CI job, marked *)${caught.length ? `; caught in: ${names(caught.slice(0, 6))}${caught.length > 6 ? '…' : ''}` : ''}${odd.length ? `; no verdict in: ${names(odd.slice(0, 3))} (${odd[0].v.why ?? odd[0].v.verdict})` : ''}${said === m.why ? '' : `   <-- recorded: ${m.why}`}\n      ${m.note}`);
  }
  const count = word => WIDER.filter(m => m.why === word).length;
  console.log(changed ? `${changed} of ${WIDER.length} end otherwise than recorded` : `as recorded: of ${WIDER.length}, ${count('caught')} are caught by another test of the repository, ${count('no verdict')} make a test fail by a throw, ${count('passes')} pass every test that names the module`);
  process.exit(changed ? 1 : 0);
}
if (stale) {
  const all = [...MUTANTS, ...NOT_HELD, ...WIDER];
  const off = all.map(m => [m, readFileSync(path.join(ROOT, FRONTIER, m.file), 'utf8').split(m.find).length - 1, m.find === m.put]).filter(([, n, same]) => n !== 1 || same);
  for (const [m, n, same] of off) console.log(`${m.id.padEnd(4)} ${m.file.replace(/^living\//, '').padEnd(18)} ${same ? 'its rewrite is the text itself (nothing is rewritten)' : `its text is in the file ${n} times`}  — ${m.name}`);
  console.log(off.length ? `${off.length} of ${all.length} rewrites name a text that is not in its file exactly once, or rewrite nothing` : `each of the ${all.length} rewrites names a text that is in its file exactly once, and puts another in its place`);
  process.exit(off.length ? 1 : 0);
}
const fails = await RUN.stands();
if (fails) { console.log(fails); process.exit(2); }
const stand = `the ${TESTS.length} files pass as they stand (${TESTS.map(([label]) => `${label} ${RUN.whole.get(label)}`).join(', ')} tests)`;
if (notHeld) {
  console.log(`${stand}; ${NOT_HELD.length} rewrite(s) the tests do not catch`);
  let changed = 0;
  for (const m of NOT_HELD) { const v = await RUN.verdictOf(m); if (v.verdict !== 'MISSED') changed++; console.log(`${line(m, v)}${v.verdict === 'MISSED' ? '' : '   <-- no longer so: see the list'}\n      why it is left so: ${m.why}`); }
  console.log(changed ? `${changed} of ${NOT_HELD.length} no longer passes every test` : `as recorded: ${NOT_HELD.length} of ${NOT_HELD.length} still pass every test`);
  process.exit(changed ? 1 : 0);
}
const chosen = MUTANTS.filter(m => words.every(w => w.split(',').filter(Boolean).some(part => `${m.id} ${m.file} ${m.name}`.toLowerCase().includes(part))));
if (!chosen.length) { console.log(`no rewrite has every one of these words: ${words.join(' ')} (${MUTANTS.length} rewrites)`); process.exit(3); }
console.log(`${stand}; ${chosen.length} rewrite(s) of ${MUTANTS.length}`);
let bad = 0;
const not = [];
for (const m of chosen) {
  const v = await RUN.verdictOf(m);
  if (v.verdict !== 'CAUGHT') { bad++; not.push(`${m.id} ${v.verdict}`); }
  console.log(line(m, v));
}
console.log(bad ? `${bad} of ${chosen.length} not caught: ${not.join(', ')}` : `all ${chosen.length} caught`);
process.exit(bad ? 1 : 0);
