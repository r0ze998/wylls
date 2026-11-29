// Living map (workstream 07): do the tests of the living map under the fog of war catch a rewrite of what they hold?
//
// The fog's rules in living/facts.mjs and the stop in living/index.mjs (checkpoint 2, stage 0, step 3) were written
// with web-frontier-living-fog.test.mjs. This is the list of rewrites the implementer put to that file: each one
// loosens ONE rule — a thing out of sight is told, the stop does not hold — or breaks one seam. Each rewrite is made
// IN MEMORY (mutant-runner.mjs; no file is changed). What the verdicts mean, and what the tool does not see, is in
// the head of mutant-runner.mjs.
//
// With them, the rewrites put to the two other files of that stage:
//   M  the points of the merge with the main line that were mended (an expedition's seal, a caravan's arrival turn,
//      the middle tile of a first-ring Province): web-frontier-living-mainline.test.mjs
//   D  the defaults of the seams in the board's own painters — each off until the living map sets it —:
//      web-frontier-living-off.test.mjs (which puts each painter beside the main line's own)
// A rewrite is put to the file or files of its letter (F, I: the fog's; M: the merge's; D: the seams').
//
// The list is the implementer's own: what it says is that THESE rewrites are caught, not that every rewrite is —
// every independent check of the living map's tests so far brought rewrites that passed. And it finds no defect the
// page has as it stands: the fog's rules were never looked at on a page (which is why the stop is on).
//
//   node --import ./permutation-gateway/screens/codex/no-key-node.mjs permutation-gateway/screens/livingmap/fog-mutants.mjs [words]
//   node --import ./permutation-gateway/screens/codex/no-key-node.mjs permutation-gateway/screens/livingmap/fog-mutants.mjs --not-held
//   node --import ./permutation-gateway/screens/codex/no-key-node.mjs permutation-gateway/screens/livingmap/fog-mutants.mjs --stale
//   (from the worktree's root; `words`: only the rewrites whose number, file or description has every one of them —
//   a word with commas in it stands for any one of its parts; `--not-held`: the rewrites of NOT_HELD — ones the
//   tests do not catch, each with why it is left so — to see that each still passes every test; `--stale`: no test is
//   run — only which rewrites name a text that is not in the code exactly once any more)
// Prints one line a rewrite with its verdict and the first test that failed. Exit 0 when every chosen rewrite is
// CAUGHT (`--not-held`: when each is MISSED, as recorded; `--stale`: when none is stale); 1 when one is MISSED, STALE
// or NO VERDICT; 2 when the file does not pass as it stands, or a number is in the lists twice; 3 when the words
// choose no rewrite.
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { FRONTIER, ROOT, runner } from './mutant-runner.mjs';

const TESTS = [['fog', 'permutation-gateway/test/web-frontier-living-fog.test.mjs']];
const MERGE_TESTS = [['mainline', 'permutation-gateway/test/web-frontier-living-mainline.test.mjs']], OFF_TESTS = [['off', 'permutation-gateway/test/web-frontier-living-off.test.mjs']];
const FA = 'living/facts.mjs', IX = 'living/index.mjs', GR = 'living/detail/ground.mjs';

// (texts more than one rewrite replaces)
const SIGHT_GUARD = 'if (!view || !survey?.levelOf || !int(p) || !int(q) || !int(tile) || tile < 0 || tile >= PROVINCE_TILES) return 0;';
const SIGHT_BOTH = 'return Math.min(Number(survey.levelOf(p, q, tile)) || 0, Number(view.survey.levelOf(p, q, tile)) || 0);';
const OFFERED = 'return !!view && sight(t.p, t.q, t.tile) >= 3 && view.clashSeen({ p: t.p, q: t.q, keepTile: keepTileIn(fs.overviews, t.p, t.q) }) === true;';
const CART_MARK = 'if (fog && !(mark?.own === true) && !(view && mark)) continue;';
const CART_ROAD = 'if (fog && !(mark?.own === true)) { let seen = false; try { seen = roadSeen(hexes); } catch { seen = false; } if (!seen) continue; }';
const ROAD_SEEN = 'const roadSeen = hexes => hexes.every(h => { const at = locate(h.q, h.r); return sight(at.p, at.q, at.idx) >= 3; });';
const TOLD = 'try { return fog.view.seen(r, mine) === true; } catch { return false; }';
const BARRED = "const barred = () => { if (fogTrial === true) return false; try { return fogBars(fs); } catch { return true; } };";
const TICK = '    try { if (barred()) { api.stop(); holdOff({ map, engine, fs }); return; } } catch (e) { warn(e); }\n';
const TRAIN_CUT = 'if (facts.fog && !(facts.sight(tile.p, tile.pq, tile.idx) >= 3)) continue;';
const LAID = 'const blind = fogOf(fs)?.on === false, laid = x => !blind || x?.own === true;';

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
  ['F08', FA, 'any answer of the fog that is not nothing tells a record', TOLD, 'try { return !!fog.view.seen(r, mine); } catch { return false; }'],
  ['F09', FA, 'a fog that cannot say tells every record', TOLD, 'try { return fog.view.seen(r, mine) === true; } catch { return true; }'],
  ['F10', FA, 'the log is kept across views: a new view does not read it anew', 'if (hit && hit.view === fog.view) return hit.out;', 'if (hit) return hit.out;'],
  ['F11', FA, 'the log is never kept: every look asks the fog of every record again', 'if (hit && hit.view === fog.view) return hit.out;', 'if (hit && hit.view === fog.view && false) return hit.out;'],
  ['F12', FA, 'the facts read the page\'s raw log under the fog', 'const log = fog ? fogLog(fs, fog) : fs.chronicle ?? [];', 'const log = fs.chronicle ?? [];'],
  ['F13', FA, 'the seals whose turn has come are read from the raw log', 'const due = dueSeals(log, bell, { factionOf }).map(d => {', 'const due = dueSeals(fs.chronicle, bell, { factionOf }).map(d => {'],
  ['F14', FA, 'the trainings are read from the raw log', "for (const x of log) {\n    const r = x?.record ?? x;\n    if (r?.name !== 'TRAIN') continue;", "for (const x of fs.chronicle ?? []) {\n    const r = x?.record ?? x;\n    if (r?.name !== 'TRAIN') continue;"],
  // ---- sight
  ['F15', FA, 'a tile is in sight where EITHER survey says so', SIGHT_BOTH, 'return Math.max(Number(survey.levelOf(p, q, tile)) || 0, Number(view.survey.levelOf(p, q, tile)) || 0);'],
  ['F16', FA, 'the fog\'s own survey alone is asked', SIGHT_BOTH, 'return Number(view.survey.levelOf(p, q, tile)) || 0;'],
  ['F17', FA, 'the map\'s survey alone is asked', SIGHT_BOTH, 'return Number(survey.levelOf(p, q, tile)) || 0;'],
  ['F18', FA, 'a place that is no tile is asked of its Province', SIGHT_GUARD, 'if (!view || !survey?.levelOf || !int(p) || !int(q)) return 0;'],
  ['F19', FA, 'a tile beyond a Province\'s tiles is asked (the survey answers for the Province)', SIGHT_GUARD, 'if (!view || !survey?.levelOf || !int(p) || !int(q) || !int(tile)) return 0;'],
  ['F20', FA, 'under the fog the survey is asked as without it', 'if (fog) {\n        // (a tile, by the lower of the two surveys; without a view, or of a place that is no tile: not in sight)', 'if (false) {\n        // (a tile, by the lower of the two surveys; without a view, or of a place that is no tile: not in sight)'],
  // ---- whose
  ['F21', FA, 'who holds a village and a Province is read from the page\'s raw rings', 'const rings = fog ? view?.overviews ?? null : fs.overviews;', 'const rings = fs.overviews;'],
  ['F22', FA, 'a seal\'s nation is read from the raw rings', 'return h ? ownerFaction(rings, h.p, h.q, h.site) : null;', 'return h ? ownerFaction(fs.overviews, h.p, h.q, h.site) : null;'],
  ['F23', FA, 'a garrison is read from the raw rings', 'for (const o of rings?.values?.() ?? []) {', 'for (const o of fs.overviews?.values?.() ?? []) {'],
  ['F24', FA, 'a border is read from the raw rings', 'const lands = [...(rings?.values?.() ?? [])].flatMap(', 'const lands = [...(fs.overviews?.values?.() ?? [])].flatMap('],
  // ---- traces
  ['F25', FA, 'under the fog every trace the memory has is told', 'if (far) traces = fog ? all.filter(t => t.own === true || offered(t)) : all;', 'if (far) traces = all;'],
  ['F26', FA, 'under the fog no trace is the viewer\'s own to keep', 'if (far) traces = fog ? all.filter(t => t.own === true || offered(t)) : all;', 'if (far) traces = fog ? all.filter(t => offered(t)) : all;'],
  ['F27', FA, 'a trace is told while the fog offers its clash, its tile in sight or not', OFFERED, 'return !!view && view.clashSeen({ p: t.p, q: t.q, keepTile: keepTileIn(fs.overviews, t.p, t.q) }) === true;'],
  ['F28', FA, 'a trace is told while its tile is in sight, the clash offered or not', OFFERED, 'return !!view && sight(t.p, t.q, t.tile) >= 3;'],
  ['F29', FA, 'any answer of the fog that is not nothing offers a clash', OFFERED, 'return !!view && sight(t.p, t.q, t.tile) >= 3 && !!view.clashSeen({ p: t.p, q: t.q, keepTile: keepTileIn(fs.overviews, t.p, t.q) });'],
  ['F30', FA, 'the fog is asked without the Province\'s keep tile', OFFERED, 'return !!view && sight(t.p, t.q, t.tile) >= 3 && view.clashSeen({ p: t.p, q: t.q, keepTile: null }) === true;'],
  ['F31', FA, 'the keep tile is read from the fog\'s rings, not the page\'s', OFFERED, 'return !!view && sight(t.p, t.q, t.tile) >= 3 && view.clashSeen({ p: t.p, q: t.q, keepTile: keepTileIn(rings, t.p, t.q) }) === true;'],
  ['F32', FA, 'a trace is told from a tile that was seen before (level 2)', OFFERED, 'return !!view && sight(t.p, t.q, t.tile) >= 2 && view.clashSeen({ p: t.p, q: t.q, keepTile: keepTileIn(fs.overviews, t.p, t.q) }) === true;'],
  ['F33', FA, 'a fog that cannot say offers every clash', 'catch { return false; } };\n      if (far) traces', 'catch { return true; } };\n      if (far) traces'],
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
  ['I01', IX, 'the living map is put on a page under the fog', '  if (barred()) return holdOff({ map, engine, fs });\n', ''],
  ['I02', IX, 'a trial is anything that is not nothing', BARRED, "const barred = () => { if (fogTrial) return false; try { return fogBars(fs); } catch { return true; } };"],
  ['I03', IX, 'the page is asked once whether it is under the fog, when the living map is put on', BARRED, "const barredAtFirst = fogTrial !== true && fogBars(fs), barred = () => barredAtFirst;"],
  ['I04', IX, 'the cast is made as ever on a page that has turned out to be under the fog', '  const refresh = () => {\n    if (shut()) return;\n', '  const refresh = () => {\n'],
  ['I05', IX, 'what the page\'s readers say is not emptied before the next picture', '    if (shut()) return cast;\n', ''],
  ['I06', IX, 'the far picture lays the map\'s S1 marks on a page that has turned out to be under the fog', '    if (shut()) { traceBell = null; return; }\n', ''],
  ['I07', IX, 'the lines of the tile view are written on such a page', "    if (lod !== 'tile' || !map.stage || map.openHold || map.piece) return;\n    if (shut()) return;\n", "    if (lod !== 'tile' || !map.stage || map.openHold || map.piece) return;\n"],
  ['I08', IX, 'the flags and words of a far picture are written on such a page', "    if (lod === 'tile' || !farWordsNow()) return;\n    if (shut()) return;\n", "    if (lod === 'tile' || !farWordsNow()) return;\n"],
  ['I09', IX, 'the look of a second does not take the living map off', TICK, ''],
  ['I10', IX, 'taken off by the look of a second, the living map is not held off (and nothing asks the page again)', TICK, '    try { if (barred()) { api.stop(); return; } } catch (e) { warn(e); }\n'],
  ['I11', IX, 'held off, the living map is never put on again', '    if (bar) return;\n    held.stop();', '    return;\n    held.stop();'],
  ['I13', IX, 'a second call holds a second time', '  if (map.livingHeld) return null;\n', ''],
  ['I14', IX, 'the hold is not said on the map\'s canvas', "  map.livingHeld = held;\n  mark('fog');", '  map.livingHeld = held;'],
  ['I15', IX, 'taken off, the living map leaves the hold running', '      map.livingHeld?.stop?.();\n      offs.forEach(f => f());', '      offs.forEach(f => f());'],
  ['I16', IX, 'a hold that is stopped still says so on the canvas and the map', 'if (map.livingHeld === held) { delete map.livingHeld; mark(null); } },', '},'],
  ['I17', IX, 'emptied, the canvas does not say why', "      try { if (map.canvas?.dataset) map.canvas.dataset.living = 'fog'; } catch { /* no element */ }\n    }\n    return true;", '    }\n    return true;'],
  // ---- living/index.mjs: the rules
  ['I18', IX, 'a training is played by the map\'s tile alone under the fog', TRAIN_CUT, ''],
  ['I19', IX, 'a training is played at a village whose tile was seen before', TRAIN_CUT, 'if (facts.fog && !(facts.sight(tile.p, tile.pq, tile.idx) >= 1)) continue;'],
  ['I20', IX, 'before the fog has a view, every S1 mark of the map\'s model is laid from afar', LAID, 'const blind = false, laid = x => !blind || x?.own === true;'],
  ['I21', IX, 'before the fog has a view, no S1 mark is laid from afar: the viewer\'s own neither', LAID, 'const blind = fogOf(fs)?.on === false, laid = x => !blind;'],
  ['I22', IX, 'a mark that says "own" in some way is laid', LAID, 'const blind = fogOf(fs)?.on === false, laid = x => !blind || !!x;'],
  // ---- the points of the merge with the main line (web-frontier-living-mainline.test.mjs)
  ['M01', FA, 'an expedition whose seal the runner has opened is told as a seal that waits to be opened', 'open: !!m.open || (m.expedition === true && m.revealed === true),', 'open: !!m.open,'],
  ['M02', FA, 'any march the board says is revealed is taken as open, an expedition or not', 'open: !!m.open || (m.expedition === true && m.revealed === true),', 'open: !!m.open || m.revealed === true,'],
  ['M03', FA, 'a caravan arrives in the turn after its last run', 'const arriveBell = arriveBellOfTs(c, ts => bellAt(genesisTs, ts)) ?? caravanArriveBell(c);', 'const arriveBell = caravanArriveBell(c);'],
  ['M04', FA, 'a caravan\'s arrival time is read as a turn of a season that began at the chain\'s zero', 'const arriveBell = arriveBellOfTs(c, ts => bellAt(genesisTs, ts)) ?? caravanArriveBell(c);', 'const arriveBell = arriveBellOfTs(c, ts => bellAt(600, ts)) ?? caravanArriveBell(c);'],
  ['M05', GR, 'the detail keeps off the middle tile of a first-ring Province whatever the season says', 'try { return centreFree() !== true; } catch { return true; } };', 'try { centreFree(); return true; } catch { return true; } };'],
  ['M06', GR, 'any word of the season that is not nothing frees that tile', 'try { return centreFree() !== true; } catch { return true; } };', 'try { return !centreFree(); } catch { return true; } };'],
  ['M07', GR, 'a word that cannot be asked frees that tile', 'try { return centreFree() !== true; } catch { return true; } };', 'try { return centreFree() !== true; } catch { return false; } };'],
  ['M08', GR, 'a camp stands on the middle tile of every Province', 'if (!(t.centre && t.ring === 1)) return false;', 'if (!t.centre) return false;'],
  ['M09', IX, 'the living map does not hand the detail the season\'s word', 'setCentreFree(detailOn ? centreLand : null);', 'setCentreFree(null);'],
  ['M10', IX, 'the season\'s word is handed over with the detail left out too', 'setCentreFree(detailOn ? centreLand : null);', 'setCentreFree(centreLand);'],
  ['M11', IX, 'the kept pictures of the land are not made anew when the season\'s word changes', "return centreLand() === true ? '~c1' : '';", "return '';"],
  ['M12', IX, 'taken off, the living map leaves the season\'s word with the detail', 'setPatchHaze(false); setCentreFree(null);', 'setPatchHaze(false);'],
  // ---- the defaults of the seams in the board's own painters (web-frontier-living-off.test.mjs)
  ['D01', 'fx/idle.mjs', 'no village smokes by default', 'let smokeRule = null;', 'let smokeRule = () => false;'],
  ['D02', 'map/village.mjs', 'a village\'s detail is something by default', 'let detail = null;\nlet detailStamp = 0;', 'let detail = { structure() {} };\nlet detailStamp = 1;'],
  ['D03', 'map/marcher.mjs', 'the marching figure is a fifth larger by default', 'let share = 1;', 'let share = 1.2;'],
  ['D04', 'map/hostmarks.mjs', 'a tag begins at the place it is asked by default', 'hud = false, start = false, spare = false } = {}) {', 'hud = false, start = true, spare = false } = {}) {'],
  ['D05', 'people/units.mjs', 'the scaffold stands by its stages by default', 'let scaffoldStaged = false;', 'let scaffoldStaged = true;'],
  ['D06', 'people/onboard.mjs', 'a character stands a fifth larger by default', 'let boardShare = 1;', 'let boardShare = 1.2;'],
  ['D07', 'map/structures.mjs', 'a tower is drawn without its lamp', "g.fillStyle = '#ffe2a0'; g.beginPath(); g.arc(lx, ly, 0.022 * u, 0, Math.PI * 2); g.fill();", "g.fillStyle = '#ffe2a0';"],
  ['D09', 'living/index.mjs', 'taken off, the living map leaves the scaffold standing by its stages', '      setScaffoldStages(false);\n      setSmokeRule(null);', '      setSmokeRule(null);'],
  ['D10', 'living/index.mjs', 'taken off, the living map leaves the villages\' detail on', 'setVillageDetail(null); setReliefDetail(null);', 'setReliefDetail(null);'],
];
/**
 * Rewrites the tests do NOT catch, each with why it is left so (`--not-held` runs them: each must still pass every
 * test — when one does not, a test has come to hold it and it belongs in the list above).
 */
const NOT_HELD_LIST = [
  ['N01', FA, 'before the fog has a view the log\'s DEPART records are handed on', 'if (!Array.isArray(log) || !fog.on) return NO_LOG;', 'if (!Array.isArray(log)) return NO_LOG;',
    'nothing differs: without a view the fog\'s rings are none, so no host has a nation and no seal is made of a DEPART record; and no tile is in sight, so no host stands to be taken off its tile by one'],
  ['N02', FA, 'under the fog no record is the viewer\'s own to the log', 'const mine = r => { try { return !!fs.isMine?.(r); } catch { return false; } };', 'const mine = () => false;',
    'nothing the living map reads differs: of the log it reads TRAIN records — the viewer\'s own village is always in sight, so the fog tells its trainings anyway — and REVEAL records, and the viewer\'s own marches are the board\'s to tell, not the log\'s'],
  ['N03', FA, 'before the fog has a view a border is asked for', '&& (!fog || view)) {', ') {',
    'nothing differs: without a view the fog\'s rings are none, and no land is listed'],
  ['N04', FA, 'without a view the Provinces are the viewer\'s to read by the map\'s survey', 'reads: (p, q) => (fog && !view ? false :', 'reads: (p, q) => (false ? false :',
    'nothing differs here: without a view no tile is in sight by the facts, so a clash that is read is judged "not seen" and told of nobody; what differs on a page is that the map\'s reader of a clash is ASKED — it refuses by itself there (app.mjs artClashOf asks the fog), which this file does not run'],
  ['N05', IX, 'emptied, what was held of the cast is kept', 'cast = []; castBell = null; walked = new Set(); held.clear(); landing.clear(); sealWas.clear();', 'cast = []; castBell = null; walked = new Set();',
    'nothing is shown of it: every showing of the cast asks `shut` first and gives the emptied cast; what is kept is let go when the living map is taken off, a second later'],
  ['N06', IX, 'held off, the hold is not stopped before the living map is put on', '    if (bar) return;\n    held.stop();', '    if (bar) return;',
    'nothing differs: `startLiving` stops a hold it finds on the map before it puts the living map on'],
  ['N07', IX, 'held off, the living map is asked to be put on at every asking, whatever the page says', '    if (bar) return;\n    held.stop();', '    held.stop();',
    'nothing differs but that the hold is made anew every second: `startLiving` asks the page itself, and holds off again'],
  ['N08', FA, 'another\'s caravan passes the first of its two checks before the fog has a view', CART_MARK, 'if (fog && !(mark?.own === true) && !mark) continue;',
    'nothing differs: the second check refuses it — without a view no tile of any road is in sight'],
  ['N09', FA, 'a mark that says "own" in some way passes the first of the two checks', CART_MARK, 'if (fog && !mark?.own && !(view && mark)) continue;',
    'nothing differs: a mark that says so is a mark, and passes that check under a view anyway; without a view the second check refuses what is not plainly the viewer\'s own'],
  ['N10', 'map/keeps.mjs', 'a keep\'s fortress is asked for in its second look by default', 'faction = null, mine = false, zoom = 1, dpr = 1, alpha = 1, look = 0 } = {}) {', 'faction = null, mine = false, zoom = 1, dpr = 1, alpha = 1, look = 1 } = {}) {',
    'nothing is drawn otherwise: a look is a word for the villages\' detail (map/village.mjs), and with no detail set — the living map off — every look is the one fortress of old. (Put to the fog\'s file, which does not run this painter; web-frontier-living-off.test.mjs runs it beside the main line\'s, and the two draw the same)'],
];
const shape = ([id, file, name, find, put, why]) => ({ id, file, name, find, put, why });
const MUTANTS = LIST.map(shape), NOT_HELD = NOT_HELD_LIST.map(shape);

// (a rewrite is put to the file of its letter: F and I to the fog's, M to the merge's, D to the seams')
const RUNNERS = { fog: runner(TESTS), mainline: runner(MERGE_TESTS), off: runner(OFF_TESTS) };
const groupOf = m => (m.id[0] === 'M' ? 'mainline' : m.id[0] === 'D' ? 'off' : 'fog');
const stands = async () => { for (const r of Object.values(RUNNERS)) { const fails = await r.stands(); if (fails) return fails; } return null; };
const verdictOf = m => RUNNERS[groupOf(m)].verdictOf(m);
const whole = { get: label => RUNNERS[label].whole.get(label) };
const line = (m, v) => `${m.id.padEnd(4)} ${`${v.verdict}${v.by.length ? ` by ${v.by.join(' + ')}` : ''}`.padEnd(22)} ${m.file.replace(/^living\//, '').padEnd(18)} ${m.name}${v.why ? `  — ${v.why}` : ''}${v.first ? `  — ${v.first.slice(0, 64)}…` : ''}`;
const args = process.argv.slice(2), notHeld = args.includes('--not-held'), stale = args.includes('--stale');
const words = args.filter(a => a !== '--not-held' && a !== '--stale').map(w => w.toLowerCase());
const twice = [...MUTANTS, ...NOT_HELD].map(m => m.id).filter((id, i, all) => all.indexOf(id) !== i);
if (twice.length) { console.log(`a number is in the list twice: ${twice.join(' ')}`); process.exit(2); }
if (stale) {
  const all = [...MUTANTS, ...NOT_HELD];
  const off = all.map(m => [m, readFileSync(path.join(ROOT, FRONTIER, m.file), 'utf8').split(m.find).length - 1]).filter(([, n]) => n !== 1);
  for (const [m, n] of off) console.log(`${m.id.padEnd(4)} ${m.file.replace(/^living\//, '').padEnd(18)} its text is in the file ${n} times  — ${m.name}`);
  console.log(off.length ? `${off.length} of ${all.length} rewrites name a text that is not in its file exactly once` : `each of the ${all.length} rewrites names a text that is in its file exactly once`);
  process.exit(off.length ? 1 : 0);
}
const fails = await stands();
if (fails) { console.log(fails); process.exit(2); }
const stand = `the three files pass as they stand (fog ${whole.get('fog')}, mainline ${whole.get('mainline')}, off ${whole.get('off')} tests)`;
if (notHeld) {
  console.log(`${stand}; ${NOT_HELD.length} rewrite(s) the tests do not catch`);
  let changed = 0;
  for (const m of NOT_HELD) { const v = await verdictOf(m); if (v.verdict !== 'MISSED') changed++; console.log(`${line(m, v)}${v.verdict === 'MISSED' ? '' : '   <-- no longer so: see the list'}\n      why it is left so: ${m.why}`); }
  console.log(changed ? `${changed} of ${NOT_HELD.length} no longer passes every test` : `as recorded: ${NOT_HELD.length} of ${NOT_HELD.length} still pass every test`);
  process.exit(changed ? 1 : 0);
}
const chosen = MUTANTS.filter(m => words.every(w => w.split(',').filter(Boolean).some(part => `${m.id} ${m.file} ${m.name}`.toLowerCase().includes(part))));
if (!chosen.length) { console.log(`no rewrite has every one of these words: ${words.join(' ')} (${MUTANTS.length} rewrites)`); process.exit(3); }
console.log(`${stand}; ${chosen.length} rewrite(s) of ${MUTANTS.length}`);
let bad = 0;
const not = [];
for (const m of chosen) {
  const v = await verdictOf(m);
  if (v.verdict !== 'CAUGHT') { bad++; not.push(`${m.id} ${v.verdict}`); }
  console.log(line(m, v));
}
console.log(bad ? `${bad} of ${chosen.length} not caught: ${not.join(', ')}` : `all ${chosen.length} caught`);
process.exit(bad ? 1 : 0);
