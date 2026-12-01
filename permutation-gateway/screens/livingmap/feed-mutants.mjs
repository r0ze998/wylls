// Living map (workstream 07): do the notice tests catch a rewrite of web/frontier/hud/feed.mjs?
//
// The independent readers of the rounds (2026-11-22) each found rewrites of that file that passed every test (three,
// then fourteen, then fourteen of their own twenty-nine, then fifteen of thirty-one). This runs the test files named
// in TESTS — web-frontier-feed-await-record (the rounds' own), web-frontier-hud (the notices as they were before the
// rounds) and, since the branch was merged with the main line (2026-11-28: hud/feed.mjs was merged by hand, and the
// lines that tell of a march carry the main line's changes as well), the main line's own tests of those lines that
// run without keys: fix-loop14 (a host that only stands is no news), fix-loop22 (a march whose row left the list),
// fix-loop24 (the destination stays known; one way to say a province), test-gaps-4-notify (one line a march) and
// words; other test files read hud/feed.mjs for other things, and are not run here — against rewrites made IN MEMORY
// by a loader hook (feed-mutants-load.mjs): no file is changed.
//
//   node permutation-gateway/screens/livingmap/feed-mutants.mjs                  the rewrites named below, each with its intent (exit 1 when one is MISSED);
//                                                                                the last few are of fx/stage.mjs (round 4's line there). The mending also
//                                                                                changed app.mjs (round 3: feedTile), which this tool does not rewrite
//   node permutation-gateway/screens/livingmap/feed-mutants.mjs --auto           every small rewrite the generator below makes of the lines that make the
//                                                                                march and clash notices (not of the lines listed in PRE_EXISTING: see there);
//                                                                                lists those no test catches (exit 1 when one is neither caught nor in
//                                                                                EQUIVALENT: rewrites judged, each with why, to change nothing the notices
//                                                                                say or do). Rewrites that are no program (they do not parse) are counted apart
//   node permutation-gateway/screens/livingmap/feed-mutants.mjs --rev <revision> the tests against the file of another revision (git show: a read). The
//                                                                                tests want what this file exports now (noticeTile, marchLineId, …): a
//                                                                                revision without them fails whatever else it does. (The "rounds" and
//                                                                                "readers" named with the rewrites below are the six mendings of the
//                                                                                notices in November 2026 and the independent readings of each; their
//                                                                                revisions are of the living-map branch, which the main line does not hold)
//   (from the worktree's root)
//
// A run that has not ended after a minute — or that ended with no count of its tests — is run once more, alone, with
// three minutes; without a count again, it is said to be STOPPED — no verdict: a rewrite that does not end, or a
// machine too crowded to say. (Until 2026-11-28 such a run was counted as caught.) What this does not mend: a test
// that fails for the machine's sake, not the rewrite's — three of the seven files use timers —, is still counted as
// caught. Run it on a quiet machine, or with `--pool N` small.
//
// Keys: the tests are run under the guard that refuses key operations (screens/codex/no-key-node.mjs), as always.
import { spawn } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import os from 'node:os';
import path from 'node:path';

const here = path.dirname(fileURLToPath(import.meta.url)), root = path.resolve(here, '../../..');
// (since the independent check of unit 1, 2026-12-01: the main line's tests of three more of its own fixes that this
//  file carries — fix-loop26, the page's own clashes keep their record's count; fix-loop36, whose hosts arrived where
//  nobody fought; demo-fix-v373, a warning after the game's end. Rewrites of those lines passed the seven files before)
const TESTS = ['feed-await-record', 'hud', 'fix-loop14', 'fix-loop22', 'fix-loop24', 'fix-loop26', 'fix-loop36', 'demo-fix-v373', 'test-gaps-4-notify', 'words'].map(name => `permutation-gateway/test/web-frontier-${name}.test.mjs`);
const FILE = path.join(root, 'permutation-server/web/frontier/hud/feed.mjs');
const args = process.argv.slice(2), rev = args.includes('--rev') ? args[args.indexOf('--rev') + 1] : null, auto = args.includes('--auto');

// [what the rewrite does, the exact text it replaces, the replacement, the module of web/frontier it is in (hud/feed.mjs when not said)]
const SUMMARY = 'if (s && s.engagements != null && Number(s.bell) === arrive) return Number(s.engagements);', RECORD = 'return dest && theirs ? fights.get(turnKey(dest, arrive)) : undefined;';
// (the lines as they stand since the merge with the main line, 2026-11-28: the name of a march's place is kept in
// every language; a march whose row left the list after its arrival turn is kept — `gone` —; a march's line is named
// by its host and its arrival turn, marchLineId)
const KEPT_NAME = 'const keptName = ended && !!was?.destName;', IN_LIST = 'if (marches.get(host)?.bell === was.bell) return;', KEEP_IF = "!(was.pipeline === 'resolved' || was.wait || gone)";
const KEEP_AS = "const stage = !gone ? stageOf(was, null, was.dest, eng) : word ? { pipeline: 'resolved', told: says(eng) } : plain && was.dest ? { pipeline: 'resolved', told: 'unread' } : { pipeline: was.pipeline };", PLAIN = 'const plain = !read && who === null,';
const WORD = '(plain || !still.has(turnKey(was.dest, was.bell)))', KEPT_ENG = 'const eng = known(null, was.dest, was.bell);', RS_ID = "const id = marchLineId('rs', k, m.bell);", RQ_LINE = "id: marchLineId('rq', k, m.bell), kind: 'march', ...at, text:";
const NAME_OF = 'const name = d ? named(was.destNames, was.destName) ?? destOf(m) : null;', BY_HAND = 'if (!next.kept) for (const [k, was] of prev.marches) {';
const NAMES_NOW = 'const nameNow = dest && Number.isInteger(dest.tile) ? destPlace(FS, dest) : null;\n    // (B11 round 2: the same name in every language, kept beside it — a notice made later names the place in each)\n    const namesNow = dest && Number.isInteger(dest.tile) ? inEachLang(() => destPlace(FS, dest)) : null;';
// (fx/stage.mjs, unit 1's mend of 2026-12-01 — a battle that had its place in the turn's order and is not staged is
// marked instead: the cue that sets the wait, how long it lasts, the start that ends it, the mark, and when a battle
// without the camera is given a scene's place at all)
const CUE_SET = 'awaited = cue.battle && !cue.focus ? { key: battleKey(cue.battle), cue, until } : null;', CUE_END = `onEnd: () => { ${CUE_SET} bus.emit('turn:scene', cue); } });`;
const UNTIL = 'const cue = pubResult(x), until = x.at + scene;', START = '    if (awaited && p.play.scene && awaited.key === battleKey(p.play.scene)) awaited = null;';
const MARK = '    if (fx.clock.now() <= w.until) playResult(fx, { ...w.cue, result: w.cue.kind });';
const CLOSE_LINE = "const drawnClose = () => { const lod = fx.map?.lod; return lod === undefined || lod === null || lod === 'tile'; };", CLOSE = "return lod === undefined || lod === null || lod === 'tile'; };";
const GATE = 'if (!x.focus && !(w && fx.onStage(w.x, w.y) && drawnClose())) return 0;';
const MUTANTS = [
  // ---- what is known of the turn
  ['the summary is taken whatever its turn', 's.engagements != null && Number(s.bell) === arrive', 's.engagements != null'],
  ['the summary is never read (the record alone, as in rounds 1 and 2)', SUMMARY, ''],
  ['the record first, the summary second', SUMMARY,
    `const rec = dest && theirs ? fights.get(turnKey(dest, arrive)) : undefined; if (rec !== undefined) return rec; ${SUMMARY}`],
  ['a record counted only in a province of the viewer\'s own (found 2026-11-22)', RECORD, 'return dest && theirs && clashes.has(turnKey(dest, arrive)) ? fights.get(turnKey(dest, arrive)) : undefined;'],
  ['a fight and "nobody fought" swapped', "eng > 0 ? 'fought' : 'quiet'", "eng > 0 ? 'quiet' : 'fought'"],
  ['a summary of the turn without a count is taken as a count ("nobody fought") (the third reader\'s)', SUMMARY, 'if (s && Number(s.bell) === arrive) return Number(s.engagements);'],
  ['the summary is read only when the facts of this look say resolved (the third reader\'s)', SUMMARY, "if (s && s.engagements != null && Number(s.bell) === arrive && m.facts?.pipeline === 'resolved') return Number(s.engagements);"],
  ['the record is not looked up for a march whose envelope was read (the third reader\'s)', RECORD, 'return dest && theirs && !s ? fights.get(turnKey(dest, arrive)) : undefined;'],
  ['a record counts for a march in the list only while its facts are read (the third reader\'s)', RECORD, 'return dest && theirs && (m === null || m.facts?.pipeline != null) ? fights.get(turnKey(dest, arrive)) : undefined;'],
  // ---- the world the chronicle is of (round 4)
  ['a chronicle of another world is the word of these marches (its record)', RECORD, 'return dest ? fights.get(turnKey(dest, arrive)) : undefined;'],
  ['a chronicle of another world is the word of these marches (its readings are counted)', 'const read = theirs ? FS.chronicleRead ?? null : null;', 'const read = FS.chronicleRead ?? null;'],
  ['a state that names no world for its chronicle is of another world', '!FS.marchesRead || FS.chronicleWorld === undefined || ', '!FS.marchesRead || '],
  ['the chronicle is of the marches\' world whenever the two are named', 'sameWorld(FS.chronicleWorld, FS.marchesRead.world ?? null);', 'true;'],
  ['a list mark that names no world is of no chronicle that says null', 'sameWorld(FS.chronicleWorld, FS.marchesRead.world ?? null);', 'sameWorld(FS.chronicleWorld, FS.marchesRead.world);'],
  // ---- the world the viewer's villages were read for (round 5)
  ['a chronicle of another world than the villages\' gives lines of the viewer\'s provinces (round 4: the former world\'s record told as the new village\'s province\'s own)', 'if (home && own.has(', 'if (own.has('],
  ['the chronicle is of the villages\' world whenever both are named', 'sameWorld(FS.chronicleWorld, FS.holdingsWorld);', 'true;'],
  ['a state that names no world for its villages is of another world than its chronicle', 'FS.holdingsWorld === undefined || ', ''],
  ['a state that names no world for its chronicle has no province line', 'const home = FS.chronicleWorld === undefined || ', 'const home = '],
  ['the villages\' world is judged by the marches\' (no province line while the list is emptied; a march\'s world stands in for the villages\')', 'sameWorld(FS.chronicleWorld, FS.holdingsWorld);', 'sameWorld(FS.chronicleWorld, FS.marchesRead?.world ?? null);'],
  ['villages read under no pin are of the world of any chronicle (the fifth reader\'s)', 'FS.holdingsWorld === undefined || ', 'FS.holdingsWorld == null || '],
  ['a chronicle inside its first reading is taken to be of the villages\' world (the fifth reader\'s)', 'sameWorld(FS.chronicleWorld, FS.holdingsWorld);', 'sameWorld(FS.chronicleWorld, FS.holdingsWorld) || FS.chronicleRead === undefined;'],
  ['a chronicle the look before had records of is taken to be of the villages\' world (the fifth reader\'s)', 'sameWorld(FS.chronicleWorld, FS.holdingsWorld);', 'sameWorld(FS.chronicleWorld, FS.holdingsWorld) || (!!prev && prev.chron === FS.chronicleWorld && prev.clashes.size > 0);'],
  ['the first snapshot takes another world\'s records (the fifth reader\'s)', 'if (home && own.has(', 'if ((home || !prev) && own.has('],
  ['the records of another world\'s chronicle are the measure of what is news in this one\'s (round 4: the new world\'s record of the same province and turn is not told)', '? seenAt(prev) : NO_RECORDS;', '? seenAt(prev) : seenAt(prev);'],
  ['the records of the look before are never the measure: every record is news at every look', '? seenAt(prev) : NO_RECORDS;', '? NO_RECORDS : NO_RECORDS;'],
  ['a snapshot does not keep which world its chronicle was of', 'chron: away ? prev.chron : FS.chronicleWorld, ', ''],
  ['a look before that named no world for its chronicle is of this look\'s world (the fifth reader\'s)', 'const had = sameWorld(prev.chron, next.chron) ?', 'const had = prev.chron === undefined || sameWorld(prev.chron, next.chron) ?'],
  ['a look that names no world for its chronicle is of the look before\'s world (the fifth reader\'s)', 'const had = sameWorld(prev.chron, next.chron) ?', 'const had = next.chron === undefined || sameWorld(prev.chron, next.chron) ?'],
  ['the same viewer and list stand in for the same chronicle (the fifth reader\'s)', 'const had = sameWorld(prev.chron, next.chron) ?', 'const had = sameWorld(prev.chron, next.chron) || mine ?'],
  ['a look with an emptied list measures by the look before whatever the chronicle (the fifth reader\'s)', 'const had = sameWorld(prev.chron, next.chron) ?', 'const had = sameWorld(prev.chron, next.chron) || (next.marches.size === 0 && next.who === null) ?'],
  ['across a change of chronicle the quiet records of the look before stay the measure (the fifth reader\'s)', '? seenAt(prev) : NO_RECORDS;', '? seenAt(prev) : new Set([...seenAt(prev)].filter(c => prev.fights.get(c) === 0));'],
  ['across a change of chronicle what was told of stays told of (the fifth reader\'s)', 'if (had.has(c) && !heldWas?.has(c)) continue;', 'if (had.has(c) && !heldWas?.has(c)) continue;\n    if (!sameWorld(prev.chron, next.chron) && prev.said?.has(c)) continue;'],
  ['a record the look before had under another chronicle is news only when its count differs (the fifth reader\'s)', 'if (had.has(c) && !heldWas?.has(c)) continue;',
    'if ((had.has(c) || (!sameWorld(prev.chron, next.chron) && seenAt(prev).has(c) && next.fights.get(c) === prev.fights.get(c))) && !heldWas?.has(c)) continue;'],
  // ---- one world under two generations of the pin; what was seen is handed on (round 6)
  ['the marks of a world are compared as written, generation and all (round 5: a page back in its world told every old record again)', 'const sameWorld = (a, b) => worldOf(a) === worldOf(b);', 'const sameWorld = (a, b) => a === b;'],
  ['the villages\' mark is compared as written', 'sameWorld(FS.chronicleWorld, FS.holdingsWorld);', 'FS.chronicleWorld === FS.holdingsWorld;'],
  ['the list\'s mark is compared as written', 'sameWorld(FS.chronicleWorld, FS.marchesRead.world ?? null);', 'FS.chronicleWorld === (FS.marchesRead.world ?? null);'],
  ['the chronicle\'s marks of two looks are compared as written', 'const had = sameWorld(prev.chron, next.chron) ?', 'const had = prev.chron === next.chron ?'],
  ['every mark names one world', "mark.replace(/^\\d+\\|/, '') : mark);", "'' : mark);"],
  ['the cluster is left out with the generation', "mark.replace(/^\\d+\\|/, '')", "mark.replace(/^\\d+\\|[^|]*\\|/, '')"],
  ['the Season is left out with the generation', "mark.replace(/^\\d+\\|/, '')", "mark.replace(/^\\d+\\|/, '').replace(/\\|[^|]*$/, '')"],
  ['a number and a bar are left out wherever they stand', "mark.replace(/^\\d+\\|/, '')", "mark.replace(/\\d+\\|/g, '')"],
  ['under another world\'s chronicle than the villages\' the measure is emptied (round 5: back in its world with the other world\'s villages read, the page told every old record again)', 'seen: away ? seenAt(prev) : clashes,', 'seen: clashes,'],
  ['what was seen is handed on for one look only', 'seen: away ? seenAt(prev) : clashes,', 'seen: away ? prev.clashes : clashes,'],
  ['the measure is the look before\'s own records, not what it kept as seen', 'const had = sameWorld(prev.chron, next.chron) ? seenAt(prev) :', 'const had = sameWorld(prev.chron, next.chron) ? prev.clashes :'],
  ['the world of what was seen is not handed on: the chronicle\'s own mark at every look (the other world\'s record of a province and turn the page had seen is not told)', 'chron: away ? prev.chron : FS.chronicleWorld, ', 'chron: FS.chronicleWorld, '],
  ['what was seen is handed on also at a look under the villages\' own chronicle (nothing is ever news after the first look)', 'seen: away ? seenAt(prev) : clashes,', 'seen: prev ? seenAt(prev) : clashes,'],
  ['the records of the viewer\'s provinces are kept, not emptied, under another world\'s chronicle (the fifth reader\'s)', 'const clashes = new Set(), fights = new Map(), still = new Set();', 'const clashes = new Set(!home && prev ? prev.clashes : []), fights = new Map(), still = new Set();'],
  ['a snapshot made by hand (no `seen`) has no measure', 'const seenAt = snap => snap.seen ?? snap.clashes;', 'const seenAt = snap => snap.seen;'],
  // ---- the wait
  ['a reading that did not come is counted', '(since.read === read || read.ok === false ? 0 : 1)', '(since.read === read ? 0 : 1)'],
  ['a reading that did not come starts the count again', 'since ? { read, reads: since.reads + (since.read === read || read.ok === false ? 0 : 1) }', 'since && read.ok !== false ? { read, reads: since.reads + (since.read === read ? 0 : 1) }'],
  ['a wait that keeps the reading it began with: two looks under one new reading count as two (found 2026-11-22)', 'since ? { read, reads: since.reads +', 'since ? { read: since.read, reads: since.reads +'],
  ['one reading more is waited for', 'wait && wait.reads < AWAIT_RECORD_READS', 'wait && wait.reads <= AWAIT_RECORD_READS'],
  ['one reading fewer is waited for', 'wait && wait.reads < AWAIT_RECORD_READS', 'wait && wait.reads < AWAIT_RECORD_READS - 1'],
  ['the wait ends when the facts say "not resolved" again', "const seen = cur === 'resolved' || !!was.wait?.seen", "const seen = cur === 'resolved'"],
  ['the wait forgets what was known when the record is no longer kept', 'n = eng ?? was.wait?.eng', 'n = eng'],
  ['the record alone resolves the march at once (round 2: the line before the herald may serve the battle)', 'if (seen && n !== undefined) return', 'if (n !== undefined) return'],
  ['its own facts alone resolve the march at once (before the rounds: a clash said of an arrival nobody met)', "if (seen && n !== undefined) return { pipeline: 'resolved', told: says(n) };", "if (seen) return { pipeline: 'resolved', told: n !== undefined ? says(n) : 'unread' };"],
  ['a state that is not the page\'s waits for ever', 'const wait = read || who !== null ? {', 'const wait = true ? {'],
  ['no wait begins under a reading that did not come (told at once)', 'const wait = read || who !== null ? {', 'const wait = (read ? read.ok !== false || was.wait : who !== null) ? {'],
  ['the page with no reading to count — inside a chronicle\'s first reading, or under another world\'s — does not wait (told at once) (round 4)', 'const wait = read || who !== null ? {', 'const wait = read ? {'],
  ['a look with no reading to count starts the count again (round 4)', '!read ? { read: since?.read ?? null, reads: since?.reads ?? 0 }', '!read ? { read: null, reads: 0 }'],
  ['a look with no reading to count counts one (round 4)', '!read ? { read: since?.read ?? null, reads: since?.reads ?? 0 }', '!read ? { read: since?.read ?? null, reads: (since?.reads ?? 0) + 1 }'],
  ['a wait that began with no reading does not count the first that ends (round 4)', 'since ? { read, reads: since.reads + (since.read === read || read.ok === false ? 0 : 1) }', 'since ? { read, reads: since.reads + (since.read === read || since.read === null || read.ok === false ? 0 : 1) }'],
  ['what the wait knew is dropped when it was known under another reading (the third reader\'s)', 'n = eng ?? was.wait?.eng', 'n = eng ?? (was.wait?.read === read ? was.wait?.eng : undefined)'],
  ['what a wait that has not seen knew is dropped under another reading (the third reader\'s)', 'n = eng ?? was.wait?.eng', 'n = eng ?? (was.wait?.seen || was.wait?.read === read ? was.wait?.eng : undefined)'],
  ['a wait that only knows never ends by the readings (the third reader\'s)', 'wait && wait.reads < AWAIT_RECORD_READS ?', 'wait && (wait.reads < AWAIT_RECORD_READS || !seen) ?'],
  ['a waiting march forgets that its seal was opened', 'revealed: !!m.facts?.slotPresent || !!was?.revealed, settle', 'revealed: !!m.facts?.slotPresent || (!was?.wait && !!was?.revealed), settle'],
  ['the record of a province where the viewer has no village does not make a march wait for its own reading', 'if (!seen && n === undefined) return { pipeline: cur };', 'if (!seen && (n === undefined || !clashes.has(turnKey(dest ?? { p: NaN, q: NaN }, was.bell)))) return { pipeline: cur };'],
  ['a waiting march shows as resolved', "{ pipeline: as, wait } : { pipeline: 'resolved', told: n !== undefined", "{ pipeline: 'resolved', wait } : { pipeline: 'resolved', told: n !== undefined"],
  ['a march the page sees for the first time, resolved, is left unresolved (and told later, as news)', 'if (!was) return { pipeline: cur };', "if (!was) return { pipeline: cur === 'resolved' ? null : cur };"],
  ['a line made without knowing never learns what is known', "told: was.told === 'unread' && eng !== undefined ? says(eng) : was.told", 'told: was.told'],
  // ---- the destination
  ['a march with no destination is resolved all the same (and never told)', 'if (!dest) return { pipeline: as, wait: was.wait };', ''],
  ['a look that names no destination forgets the one it had', 'const named = m.dest ?? m.expedition?.dest ?? was?.dest ?? null,', 'const named = m.dest ?? m.expedition?.dest ?? null,'],
  ['a destination named by its province alone loses the tile it had (round 4)', '? { ...named, tile: had.tile } : named;', '? named : named;'],
  ['the tile of another province is kept (round 4)', ' && had.p === named.p && had.q === named.q ? { ...named', ' ? { ...named'],
  ['the tile of a province with the same p is kept (round 4)', ' && had.p === named.p && had.q === named.q ? { ...named', ' && had.p === named.p ? { ...named'],
  ['a destination named with a tile of its own takes the tile it had before (round 4)', 'named && !Number.isInteger(named.tile) && had', 'named && had'],
  // (the name, and the same name in every language beside it: a line reads the second first — `named` —, so the
  // rewrite is of both lines)
  ['the place\'s name is taken from the list\'s own destination only (the third reader\'s)', NAMES_NOW,
    'const nameNow = m.dest && Number.isInteger(m.dest.tile) ? destPlace(FS, m.dest) : null;\n    const namesNow = m.dest && Number.isInteger(m.dest.tile) ? inEachLang(() => destPlace(FS, m.dest)) : null;'],
  ['the place\'s name is never kept from the look before (the third reader\'s)', KEPT_NAME, 'const keptName = false;'],
  ['the place\'s name is kept only from the list, not from a march taken up from what was kept (the third reader\'s)', KEPT_NAME, 'const keptName = ended && !!was?.destName && prev.marches.get(k) === was;'],
  ['the place\'s name is kept whether or not the arrival turn has ended (the third reader\'s)', KEPT_NAME, 'const keptName = !!was?.destName;'],
  ['the place\'s name in every language is never kept from the look before: a line names the place as it stands after its clash (the merge)', 'destNames = keptName ? was.destNames ?? null : namesNow;', 'destNames = namesNow;'],
  // ---- the marches off the list
  ['nothing is kept of a march that has left the list', 'for (const [k, was] of prev.marches) keep(k, was);', ''],
  ['a march off the list is kept for one look only', 'for (const was of (prev.kept ?? NONE).values()) keep(was.host, was);', ''],
  ['only a waiting march is kept: one that was told is told again when the list has it back', KEEP_IF, '!(was.wait || gone)'],
  ['only a resolved march is kept: one that waits is forgotten', KEEP_IF, "!(was.pipeline === 'resolved' || gone)"],
  ['a march in the list is kept as well (told twice: once in the list, once off it)', IN_LIST, ''],
  ['a host with any march in the list is not kept: its new march takes its place (the third reader\'s)', IN_LIST, 'if (marches.has(host)) return;'],
  ['a march first seen resolved, never told, is not kept (the third reader\'s)', KEEP_IF, "!((was.pipeline === 'resolved' && was.told) || was.wait || gone)"],
  // ---- the march whose row left the list after its arrival turn (the merge: the main line's fix-loop22, LP22-4, on the rounds' waiting)
  ['a march that leaves the list after its arrival turn, neither resolved nor waiting, is forgotten (the branch before the merge: told by nobody)', KEEP_IF, "!(was.pipeline === 'resolved' || was.wait)"],
  ['a march that leaves the list in its arrival turn, before that turn has ended, is taken as seen resolved', 'FS.nowBell > was.bell;', 'FS.nowBell >= was.bell;'],
  ['a march that left the list after its arrival turn goes on as a waiting march does: its line comes readings after its record is read', KEEP_AS, 'const stage = stageOf(was, null, was.dest, eng);'],
  ['a march that left the list after its arrival turn is taken as seen resolved, as a march in the list is: counted out after the readings, and told "a clash" with no record (the merge\'s first cut)', KEEP_AS,
    "const stage = stageOf(was, gone ? 'resolved' : null, was.dest, eng);"],
  ['a march that left the list after its arrival turn is told at once on the page too, record or no record (the main line as it stands: "a clash" said of an arrival nobody met, or of a march that never came)', KEEP_AS,
    "const stage = !gone ? stageOf(was, null, was.dest, eng) : word ? { pipeline: 'resolved', told: says(eng) } : was.dest ? { pipeline: 'resolved', told: 'unread' } : { pipeline: was.pipeline };"],
  ['a march that left the list after its arrival turn is never told without its record, in a plain state either (the main line\'s test of its own pages — test-gaps-4, R1 — has it told)', KEEP_AS,
    "const stage = !gone ? stageOf(was, null, was.dest, eng) : word ? { pipeline: 'resolved', told: says(eng) } : { pipeline: was.pipeline };"],
  ['a march that left the list after its arrival turn is told as a fight whatever its record says', "word ? { pipeline: 'resolved', told: says(eng) } : plain", "word ? { pipeline: 'resolved', told: 'fought' } : plain"],
  ['a march that left the list after its arrival turn, its record not read, is kept as resolved (never told: nothing is owed of it)', "told: 'unread' } : { pipeline: was.pipeline };", "told: 'unread' } : { pipeline: 'resolved' };"],
  // (what the merge's independent reader found passing every test, 2026-11-28: pinned since)
  ['inside a chronicle\'s first reading, or under another world\'s chronicle, a march gone from the list is told at once as a clash: the mark of the list is not what the page waits by (the merge\'s reader)', PLAIN, 'const plain = !read,'],
  ['a march gone from the list is told at once as a clash under a reading that did not come (the merge\'s reader)', PLAIN, 'const plain = !(read ? read.ok !== false : who !== null),'],
  ['a march gone from the list is told by another world\'s record of that province and turn (the merge\'s reader)', KEPT_ENG, 'const eng = gone && was.dest ? fights.get(turnKey(was.dest, was.bell)) : known(null, was.dest, was.bell);'],
  ['a record that says nobody arrived — a host only stood there — is the word of a gone march\'s arrival on the page: it is told "arrived, nobody fought" (the merge\'s reader)', WORD, 'true'],
  ['a plain state is not told by the count of a record that says nobody arrived (the main line tells it by the count)', WORD, '!still.has(turnKey(was.dest, was.bell))'],
  ['a march kept off the list loses the names of its place in every language from its second look off it (the merge\'s reader)', 'destNames: was.destNames ?? null, bell: was.bell', 'destNames: was.host ? null : was.destNames ?? null, bell: was.bell'],
  ['a kept expedition settled on chain is not resolved for the page: first seen so, it gets no line (the main line\'s fix-loop24; the merge\'s reader)', "['resolved', 'settled'].includes(m.expedition?.stage)", "['resolved'].includes(m.expedition?.stage)"],
  ['a snapshot made by hand tells the record of the viewer\'s province beside the battle line of a march whose row is gone: two battles of one turn (the main line\'s check, which the merge had dropped; the merge\'s reader)', 'if (!next.kept && out.some(x => x.battle && x.battle.p === p && x.battle.q === q && x.battle.bell === b)) continue;', ''],
  ['a snapshot made by hand tells a march whose row is gone only from the second turn after its arrival turn (the merge\'s reader)', 'bell <= was.bell) continue;', 'bell <= was.bell + 1) continue;'],
  // (the neighbours of those that the same reader found still passing at the re-check, the same night: pinned since)
  ['on a page that has read its list, a march gone from the list is told at once as a clash under a reading that did not come (the re-check)', PLAIN, 'const plain = (!read && who === null) || (read?.ok === false && who !== null),'],
  ['inside a chronicle\'s first reading a march gone from the list is told at once as a clash whenever the page holds any record (the re-check)', PLAIN, 'const plain = (!read && who === null) || (FS.chronicleRead === undefined && who !== null && fights.size > 0),'],
  ['another world\'s record tells a march gone from the list when that chronicle was held at the look before as well (the re-check)', KEPT_ENG, 'const eng = gone && was.dest && !theirs && worldOf(FS.chronicleWorld) === worldOf(prev.chron) ? fights.get(turnKey(was.dest, was.bell)) : known(null, was.dest, was.bell);'],
  ['in a province of the viewer\'s own a record that says nobody arrived tells a gone march "arrived" (the re-check)', WORD, '(plain || !still.has(turnKey(was.dest, was.bell)) || own.has(`${was.dest.p},${was.dest.q}`))'],
  ['under no reading, or one that did not come, a record that says nobody arrived tells a gone march "arrived" (the re-check)', WORD, '(plain || !still.has(turnKey(was.dest, was.bell)) || !read || read.ok === false)'],
  ['once a gone march has been kept across a change of turn, a record that says nobody arrived tells it "arrived" (the re-check)', WORD, '(plain || !still.has(turnKey(was.dest, was.bell)) || (!!was.host && FS.nowBell > (prev.bell ?? FS.nowBell)))'],
  ['a snapshot made by hand: the battle line of a march whose row is gone hides the records of every turn of that province (the re-check)', 'x.battle.q === q && x.battle.bell === b)) continue;', 'x.battle.q === q)) continue;'],
  ['a waiting march that leaves the list after its arrival turn is told by the record at once (it goes on by the record alone and is counted out, as the rounds left it)', "was.pipeline !== 'resolved' && !was.wait && Number.isInteger(was.bell)", "was.pipeline !== 'resolved' && Number.isInteger(was.bell)"],
  ['a march whose destination no look has named is forgotten when it leaves the list after its arrival turn: back in the list resolved, it is not news, and never told (found with feed-explore --gone)', "was.pipeline !== 'resolved' && !was.wait && Number.isInteger(was.bell)", "was.pipeline !== 'resolved' && !was.wait && !!was.dest && Number.isInteger(was.bell)"],
  ['a march whose destination no look has named, gone from the list, is said to be resolved in a plain state: never told when its destination is named at last', "plain && was.dest ? { pipeline: 'resolved', told: 'unread' }", "plain ? { pipeline: 'resolved', told: 'unread' }"],
  ['a snapshot made by hand (no `kept`) tells nothing of a march whose row is gone (the main line\'s LP22-4 test makes its snapshots so)', BY_HAND, 'if (false) for (const [k, was] of prev.marches) {'],
  ['the page\'s own snapshots are told by the two lists as well: a march whose row is gone is told at once, and again by its own line', BY_HAND, 'for (const [k, was] of prev.marches) {'],
  ['a snapshot taken by `snapshot` from one made by hand is told by the two lists (the march is kept as well)', BY_HAND, 'if (!prev.kept) for (const [k, was] of prev.marches) {'],
  ['the seal\'s line is told again for a march taken up from what was kept (the third reader\'s)', 'revealed: !!m.facts?.slotPresent || !!was?.revealed, settle', 'revealed: !!m.facts?.slotPresent || (!!was?.revealed && !was.host), settle'],
  ['a kept march is not taken up when the list has it back', "return w && w.bell === turn ? w : (mine ? prev.kept?.get(`${host}:${turn}`) : null) ?? null;", 'return w && w.bell === turn ? w : null;'],
  ['the host\'s next march takes the place of its last one (one entry a host)', "return w && w.bell === turn ? w : (mine ? prev.kept?.get(`${host}:${turn}`) : null) ?? null;", 'return w ?? (mine ? prev.kept?.get(`${host}:${turn}`) : null) ?? null;'],
  ['a kept march loses the name of its place', 'dest: was.dest, destName: was.destName, destNames: was.destNames ?? null, bell: was.bell', 'dest: was.dest, destName: null, destNames: null, bell: was.bell'],
  ['a kept march forgets that its seal was opened and its result offered', 'host, revealed: was.revealed, settle: was.settle', 'host, revealed: false, settle: false'],
  ['a kept march knows nothing of its turn (its record is not looked for)', 'const eng = known(null, was.dest, was.bell);', 'const eng = undefined;'],
  ['the newest marches are forgotten first', 'newest(kept, KEPT_MAX);', 'while (kept.size > KEPT_MAX) kept.delete([...kept.keys()].at(-1));'],
  ['no march off the list is ever forgotten', 'newest(kept, KEPT_MAX);', ''],
  ['one march more is remembered', 'KEPT_MAX = 64', 'KEPT_MAX = 65'],
  // ---- the viewer and the world
  ['what is kept is carried to another viewer or world', 'const mine = !!prev && (prev.who ?? null) === who;', 'const mine = !!prev;'],
  ['the viewer without the wallet', "const who = FS.marchesRead ? `${FS.marchesRead.key ?? ''}|${FS.marchesRead.world ?? ''}` : null;", "const who = FS.marchesRead ? `|${FS.marchesRead.world ?? ''}` : null;"],
  ['the viewer without the world', "const who = FS.marchesRead ? `${FS.marchesRead.key ?? ''}|${FS.marchesRead.world ?? ''}` : null;", "const who = FS.marchesRead ? `${FS.marchesRead.key ?? ''}|` : null;"],
  ['what was told of is carried to another world (the snapshot)', '...(mine ? prev.said ?? [] : []), ...made.map', '...(prev.said ?? []), ...made.map'],
  ['what was told of is carried to another world (the lines)', 'const said = new Set(mine ? prev.said ?? [] : []);', 'const said = new Set(prev.said ?? []);'],
  ['a held record is carried to another world', 'heldWas = mine ? prev.held : null', 'heldWas = prev.held'],
  ['the lines are made as of one viewer and world whatever the two snapshots say (the third reader\'s)', '  const mine = sameViewer(prev, next);\n  // (the turns of provinces a line has told of', '  const mine = true;\n  // (the turns of provinces a line has told of'],
  ['what the snapshot counts as told is taken as of one viewer and world (the third reader\'s)', 'const mine = sameViewer(prev, next), out = [];', 'const mine = true, out = [];'],
  ['the turns told of in another world hide this world\'s record (the third reader\'s)', 'saidWas = mine ? prev.said : null;', 'saidWas = prev.said;'],
  // ---- one turn of one province, once
  ['the second line of one turn does not say `again` (its battle is played a second time)', '...(again ? { again } : {}), ...(off', '...(off'],
  ['every line that says a clash says `again` (no battle is played)', '...(again ? { again } : {}), ...(off', 'again: true, ...(off'],
  ['the second line of one turn carries no battle (round 3: no buttons in the turn\'s card and list)', 'battle: { p: d.p, q: d.q, bell: m.bell }, ...(again ? { again } : {}), ...(off', "[again ? 'fight' : 'battle']: { p: d.p, q: d.q, bell: m.bell }, ...(off"],
  ['the battle line of a march that has left the list does not say `mine` (the merge: the main line\'s LP22-4 — the row was the page\'s only word that the clash is the viewer\'s own)', '...(off ? { mine: true } : {}), text:', 'text:'],
  ['every battle line of a march says `mine`, in the list or off it (the merge)', '...(off ? { mine: true } : {}), text:', 'mine: true, text:'],
  ['a line that says `again` has no buttons in the notice', '  if (x.battle) {\n    acts.push', '  if (x.battle && !x.again) {\n    acts.push'],
  ['a march\'s line does not say that it told of its turn (the same look)', 'said.add(c);', ''],
  ['a quiet line does not say that it told of its turn (the third reader\'s)', 'said.add(c);', "if (!(m.told ? m.told === 'quiet' : m.eng === 0)) said.add(c);"],
  ['the snapshot does not remember the turns of quiet records (the third reader\'s)', '...[...news].filter(([, held]) => !held).map(([c]) => c)]), SAID_MAX);', '...[...news].filter(([c, held]) => !held && next.fights.get(c) !== 0).map(([c]) => c)]), SAID_MAX);'],
  ['the lines of marches kept off the list are made before those of the list (the third reader\'s)',
    '  for (const [k, m] of next.marches) {\n    const was = before(prev, mine, k, m);\n    const d = m.dest;\n    if (!was) continue;',
    '  for (const m of (next.kept ?? NONE).values()) { const was = sameBefore(prev, mine, m.host, m.bell); if (was) arrival(m.host, m, was); }\n  for (const [k, m] of next.marches) {\n    const was = before(prev, mine, k, m);\n    const d = m.dest;\n    if (!was) continue;'],
  // ---- one id, one line, one march (round 4; since the merge the id is the main line's: the host and the arrival turn, marchLineId)
  ['a march\'s line is named by its host alone (two lines of one host at one look have one id; the main line\'s verify-pr270: a host\'s second march got no line)', RS_ID, 'const id = `rs:${k}`;'],
  ['a march\'s line is named as the branch named a second one before the merge, `rs:<host>:<turn>` (hud/notify.mjs keys the event by what follows the prefix)', RS_ID, 'const id = `rs:${k}:${m.bell}`;'],
  ['a march\'s line is named by the turn it is told in, not by its arrival turn', RS_ID, "const id = marchLineId('rs', k, bell);"],
  ['a march\'s line does not say that it told of its turn (the looks after)', '...made.map(x => turnKey(x.m.dest, x.m.bell)), ...[...news]', '...[...news]'],
  ['the province\'s own line does not say that it told of its turn', '...[...news].filter(([, held]) => !held).map(([c]) => c)]), SAID_MAX);', ']), SAID_MAX);'],
  ['the newest turns told of are forgotten first', 'next.said = newest(new Set([', 'next.said = (s => { while (s.size > SAID_MAX) s.delete([...s].at(-1)); return s; })(new Set(['],
  ['one turn more is remembered', 'SAID_MAX = 256', 'SAID_MAX = 257'],
  // ---- the record of the viewer's province
  ['a record whose turn a march\'s line told of at a look before is told as the province\'s own', 'if (saidWas?.has(c) || now.has(c)) continue;', 'if (now.has(c)) continue;'],
  ['a record whose turn a march\'s line tells of at this look is told as the province\'s own', 'if (saidWas?.has(c) || now.has(c)) continue;', 'if (saidWas?.has(c)) continue;'],
  ['a record is not held for a march that is still to be told of', '.some(m => m.pipeline !== \'resolved\' && m.dest && m.dest.p === p && m.dest.q === q && m.bell === b));', '.some(m => false));'],
  ['a held record is forgotten at the next look', 'if (had.has(c) && !heldWas?.has(c)) continue;', 'if (had.has(c)) continue;'],
  ['a record is held for a march into another turn of that province', "m.dest.p === p && m.dest.q === q && m.bell === b));", 'm.dest.p === p && m.dest.q === q));'],
  ['a record is held for a march into another province', "m.pipeline !== 'resolved' && m.dest && m.dest.p === p && m.dest.q === q && m.bell === b));", "m.pipeline !== 'resolved' && m.dest && m.bell === b));"],
  ['a record is held for a march whose line is made', ".some(m => m.pipeline !== 'resolved' && m.dest &&", '.some(m => m.dest &&'],
  ['a march off the list does not hold its record', '[...next.marches.values(), ...(next.kept ?? NONE).values()].some', '[...next.marches.values()].some'],
  ['every held record is told as the province\'s own at once', 'if (held) continue;', ''],
  ['a held record is told as the province\'s own as soon as the march that holds it waits (the third reader\'s)', ".some(m => m.pipeline !== 'resolved' && m.dest && m.dest.p === p && m.dest.q === q && m.bell === b));", ".some(m => m.pipeline !== 'resolved' && !m.wait && m.dest && m.dest.p === p && m.dest.q === q && m.bell === b));"],
  // (since the third merge with the main line the line is the main line's own — its fix-loop36 turned the test round and leaves by `continue`)
  ['the province\'s own quiet line is told also beside a march\'s line of the same look (the third reader\'s)', "if (out.some(x => x.id.startsWith('rs:') && x.p === p && x.q === q)) continue;", 'if (false) continue;'],
  ['a turn in which a host only stood — no arrival, no fight — is told as an arrival nobody met (the main line\'s fix-loop14, LP14-7)', 'if (next.still?.has(c)) continue;', ''],
  // ---- the lines
  ['the line that sets right: also when what is known says there was a fight', "was.told === 'unread' && m.told === 'quiet' && d", "was.told === 'unread' && m.told !== 'unread' && d"],
  ['no line that sets right', "was.told === 'unread' && m.told === 'quiet' && d", 'false && d'],
  ['the line that sets right under the first line\'s id', "id: marchLineId('rq', k, m.bell)", "id: marchLineId('rs', k, m.bell)"],
  ['the line that sets right stamped with the arrival turn', RQ_LINE, "id: marchLineId('rq', k, m.bell), kind: 'march', ...at, bell: m.bell, text:"],
  ['the line that sets right without its tile', RQ_LINE, "id: marchLineId('rq', k, m.bell), kind: 'march', bell, p: d.p, q: d.q, text:"],
  ['the lines of an arrival name the province, not the place', NAME_OF, 'const name = d ? noticeProvince(d.p, d.q) : null;'],
  ['the lines of an arrival name the place as this look names it, not as the look before did (the name the place had when the host came)', NAME_OF, 'const name = d ? destOf(m) : null;'],
  ['the line that sets right names the province, not the place', "...at, text: arrivedQuiet(name, m.bell) });\n  };", "...at, text: arrivedQuiet(noticeProvince(d.p, d.q), m.bell) });\n  };"],
  ['the quiet arrival loses its tile', "out.push({ id, kind: 'march', ...at, text: arrivedQuiet(name, m.bell) });", "out.push({ id, kind: 'march', bell, p: d.p, q: d.q, text: arrivedQuiet(name, m.bell) });"],
  ['the battle carries no tile', "out.push({ id, kind: 'battle', ...at, battle:", "out.push({ id, kind: 'battle', bell, p: d.p, q: d.q, battle:"],
  ['a line carries a tile also when it knows none (the third reader\'s)', "...(Number.isInteger(d.tile) ? { tile: d.tile } : {}) } : null;", 'tile: d.tile } : null;'],
  ['a kept march\'s line is made only while its host has no march in the list (the third reader\'s)', '    if (was) arrival(m.host, m, was, true);', '    if (was && !next.marches.has(m.host)) arrival(m.host, m, was, true);'],
  ['the kind of the line by what this look knows, not by how the march was resolved (a record that is no longer kept)', "if (m.told ? m.told === 'quiet' : m.eng === 0) out.push", 'if (m.eng === 0) out.push'],
  ['the kind of the line by `told` alone (a snapshot that was not taken from the one before it)', "if (m.told ? m.told === 'quiet' : m.eng === 0) out.push", "if (m.told === 'quiet') out.push"],
  ['no line of a march kept while off the list', 'if (was) arrival(m.host, m, was, true);', ''],
  ['a march in the list is compared with the host\'s last march only (not with what was kept of it)', 'const was = before(prev, mine, k, m);\n    const d = m.dest;', 'const was = prev.marches.get(k);\n    const d = m.dest;'],
  ['the host\'s last march is no longer what a new march is compared with (as ever: against it)', 'sameBefore(prev, mine, host, m.bell) ?? prev.marches.get(host) ?? null;', 'sameBefore(prev, mine, host, m.bell);'],
  ['a line of a march with no destination', "was.pipeline !== 'resolved' && m.pipeline === 'resolved' && !!m.dest;", "was.pipeline !== 'resolved' && m.pipeline === 'resolved';"],
  // ---- the tile a notification is about
  ['a march\'s resolution is placed by the list, not by its own tile (the march may have left it)', '/^(cl|rs|rq):/', '/^(cl|rq):/'],
  ['the line that sets right is placed by the list', '/^(cl|rs|rq):/', '/^(cl|rs):/'],
  ['the battle told from its report is placed by the list', '/^(cl|rs|rq):/', '/^(rs|rq):/'],
  ['every line is placed by its own tile', '/^(cl|rs|rq):/', '/^/'],
  ['a line without a tile of its own is placed on none', 'if (Number.isInteger(x.tile) && /^(cl|rs|rq):/.test(id)) return x.tile;', 'if (/^(cl|rs|rq):/.test(id)) return x.tile ?? null;'],
  ['a tile that is not undefined is the line\'s own (the third reader\'s)', 'if (Number.isInteger(x.tile) && /^(cl|rs|rq):/.test(id)) return x.tile;', 'if (x.tile !== undefined && /^(cl|rs|rq):/.test(id)) return x.tile;'],
  ['a march in the list whose destination names no tile places the line on `undefined` (round 4)', 'return Number.isInteger(m.dest.tile) ? m.dest.tile : null;', 'return m.dest.tile;'],
  ['a march in the list whose destination names no tile places the line on the viewer\'s village (round 4)', 'if (m?.dest && m.dest.p === x.p && m.dest.q === x.q) return Number.isInteger(m.dest.tile) ? m.dest.tile : null;',
    'if (m?.dest && m.dest.p === x.p && m.dest.q === x.q && Number.isInteger(m.dest.tile)) return m.dest.tile;'],
  ['a march in the list places the line whatever province it goes into', 'if (m?.dest && m.dest.p === x.p && m.dest.q === x.q) return', 'if (m?.dest) return'],
  ['the host is not read out of a march\'s id, `<host>@<turn>`: a line of a march in the list is not placed by that march (the merge)', "const k = id.split(':')[1]?.split('@')[0];", "const k = id.split(':')[1];"],
  // ---- the effects layer (fx/stage.mjs: round 4)
  ['the battle of a line that says `again` is played a second time', "if (x.result !== 'battle' || x.again || !(x.scene > 0)) return 0;", "if (x.result !== 'battle' || !(x.scene > 0)) return 0;", 'fx/stage.mjs'],
  ['the turn\'s card is not given the battle of a result', 'battle: x.battle ?? null, at: x.at', 'battle: null, at: x.at', 'fx/stage.mjs'],
  ['a result is given the battle only when it is played', 'battle: x.battle ?? null, at: x.at', 'battle: x.plays ? x.battle ?? null : null, at: x.at', 'fx/stage.mjs'],
  ['a march\'s arrival with nobody to fight is no result of the turn', "if (id.startsWith('rs:') && x?.kind === 'march') return 'arrival';", '', 'fx/stage.mjs'],
  // ---- what the independent check of unit 1 found (2026-12-01): each passed every test until the tests named with it were added
  ['a line of an expedition is not placed by its row in the list (unit 1\'s check)', 'find(y => marchKey(y) === k)', "find(y => String(y.entry?.host ?? y.transit?.hostId ?? '') === k)"],
  ['a march back in the list after it was kept as gone is told at once when its facts say resolved, with nothing known (unit 1\'s check)', "if (!was) return { pipeline: cur };", "if (!was || (was.host && !was.wait && was.pipeline !== 'resolved' && cur === 'resolved' && eng === undefined)) return { pipeline: cur };"],
  ['the quiet line of the province is not made while any march of the viewer\'s is under way to that province (unit 1\'s check)', "if (out.some(x => x.id.startsWith('rs:') && x.p === p && x.q === q)) continue;", "if (out.some(x => x.id.startsWith('rs:') && x.p === p && x.q === q) || [...next.marches.values()].some(m => m.pipeline !== 'resolved' && m.dest && m.dest.p === p && m.dest.q === q)) continue;"],
  // (the main line's own lines as this file carries them — fix-loop36, fix-loop26, Q-V373-1 —: held by the main line's tests of those fixes, which TESTS names since that check)
  ['fix-loop36: no host is ever taken as standing in the province', 'for (const e of entries) if (e && Number(e.state) > 0 && e.id !== undefined && e.id !== null) present.add(`${key},${String(e.id)}`);', ''],
  ['fix-loop36: the arrivers are looked for in the turn of the clash, not the turn after', 'Number(e.fromBell) === b + 1', 'Number(e.fromBell) === b'],
  ['fix-loop36: no arrivers are ever kept', 'if (fights.get(k) !== 0) continue;', 'continue;'],
  ['fix-loop36: a host that already stood in the province at the last look is told as arrived', 'fresh = who.filter(a => !prev.present?.has(`${p},${q},${a.id}`));', 'fresh = who;'],
  ['fix-loop36: when every arriver already stood there the line is told all the same', 'if (who.length && !fresh.length) continue;', ''],
  ['fix-loop36: "standing at the last look" is asked of this look', '!prev.present?.has(', '!next.present?.has('],
  ['fix-loop36: the snapshot does not hand on the arrivers', 'fights, still, arrivers, present, explored,', 'fights, still, present, explored,'],
  ['fix-loop36: the snapshot does not hand on who stands in the province', 'fights, still, arrivers, present, explored,', 'fights, still, arrivers, explored,'],
  ['fix-loop36: the quiet line of the province never names a nation', 'quiet: true, text: nations.length', 'quiet: true, text: false'],
  ['fix-loop26: the page\'s own clashes never keep the engagements of their record', 'return Number.isFinite(n) ? { ...x, engagements: n } : x;', 'return x;'],
  ['Q-V373-1: a warning told before the game ended stays a notice after it', 'const live0b = live0.filter(x => !x.over);', 'const live0b = live0;'],
  // (fx/stage.mjs)
  ['a line that says `again` is played a second time when the camera follows battles (unit 1\'s check)', "if (x.result !== 'battle' || x.again || !(x.scene > 0)) return 0;", "if (x.result !== 'battle' || (x.again && !x.focus) || !(x.scene > 0)) return 0;", 'fx/stage.mjs'],
  ['the line that sets right (`rq:`) is played on the map as a second arrival (unit 1\'s check)', "if (id.startsWith('rs:') && x?.kind === 'march') return 'arrival';", "if ((id.startsWith('rs:') || id.startsWith('rq:')) && x?.kind === 'march') return 'arrival';", 'fx/stage.mjs'],
  ['a line that says `again` leaves no mark on the map (unit 1\'s check)', "} else if (!(x.result === 'arrival' && Number.isInteger(x.tile) && now - (recent.get(`arrive|${x.p},${x.q},${x.tile}`) ?? -Infinity) < 8)) playResult(fx, x, t);", "} else if (!x.again && !(x.result === 'arrival' && Number.isInteger(x.tile) && now - (recent.get(`arrive|${x.p},${x.q},${x.tile}`) ?? -Infinity) < 8)) playResult(fx, x, t);", 'fx/stage.mjs'],
  ['a line that says `again` is stamped as played when the camera follows (unit 1\'s check)', "      Object.assign(x, { at: now + t, secs: scene || RESULT_SECS, plays: scene > 0 });", "      Object.assign(x, { at: now + t, secs: scene || RESULT_SECS, plays: scene > 0 || (!!x.again && !!x.focus) });", 'fx/stage.mjs'],
  // (the two the re-check of that check found: each passed every test, the new one too)
  ['a second line that knows no tile is played again (unit 1\'s re-check)', "if (x.result !== 'battle' || x.again || !(x.scene > 0)) return 0;", "if (x.result !== 'battle' || (x.again && Number.isInteger(x.tile)) || !(x.scene > 0)) return 0;", 'fx/stage.mjs'],
  ['the quiet line of the province is not made when a march of the viewer\'s arrives there in the very next turn (unit 1\'s re-check)', "if (out.some(x => x.id.startsWith('rs:') && x.p === p && x.q === q)) continue;", "if (out.some(x => x.id.startsWith('rs:') && x.p === p && x.q === q) || [...next.marches.values()].some(m => m.pipeline !== 'resolved' && m.dest && m.dest.p === p && m.dest.q === q && m.bell === b + 1)) continue;"],
  // (a battle that had its place in the turn's order and that the page then does not stage is marked instead:
  //  fx/stage.mjs `awaited`, `battle:unseen` — the hole the third look found, mended on the owner's word; and the
  //  second mending, after the look at the first: no place on a map drawn back, and only scenes without the camera
  //  are awaited. The texts are named above: CUE_END … GATE)
  ['a scene the page does not stage leaves no mark', MARK, '    if (fx.clock.now() <= w.until) void 0;', 'fx/stage.mjs'],
  ['a scene the page does not stage is marked each time it is said', '    awaited = null;\n    if (fx.clock.now() <= w.until)', '    if (fx.clock.now() <= w.until)', 'fx/stage.mjs'],
  ['a scene that was staged is still awaited: a later word of a scene not staged marks it', START, '', 'fx/stage.mjs'],
  ['a start of any scene is the answer to the cue that is awaited', START, '    if (awaited && p.play.scene) awaited = null;', 'fx/stage.mjs'],
  ['a start with the camera is no answer to the cue (the look at the mend: S13)', START, '    if (awaited && !p.focus && p.play.scene && awaited.key === battleKey(p.play.scene)) awaited = null;', 'fx/stage.mjs'],
  ['a scene not staged is marked however late the word comes', MARK, '    playResult(fx, { ...w.cue, result: w.cue.kind });', 'fx/stage.mjs'],
  ['a scene is awaited from the moment it is given its place, not from its cue', CUE_END, `onEnd: () => bus.emit('turn:scene', cue) }); ${CUE_SET}`, 'fx/stage.mjs'],
  ['the wait is set after the page has been told (the look at the mend: S01)', CUE_END, `onEnd: () => { bus.emit('turn:scene', cue); ${CUE_SET} } });`, 'fx/stage.mjs'],
  ['the first cue stays awaited until it is answered: a later cue is not awaited (the look at the mend: S03)', CUE_SET, 'awaited = awaited ?? (cue.battle && !cue.focus ? { key: battleKey(cue.battle), cue, until } : null);', 'fx/stage.mjs'],
  ['a scene with the camera is awaited too: a second start\'s word marks a scene that is staged', CUE_SET, 'awaited = cue.battle ? { key: battleKey(cue.battle), cue, until } : null;', 'fx/stage.mjs'],
  ['only a scene with the camera is awaited', CUE_SET, 'awaited = cue.battle && cue.focus ? { key: battleKey(cue.battle), cue, until } : null;', 'fx/stage.mjs'],
  ['a scene not staged is marked on the province\'s middle, not on the tile of its notice', '{ ...w.cue, result: w.cue.kind }', '{ ...w.cue, tile: null, result: w.cue.kind }', 'fx/stage.mjs'],
  ['the mark of a scene not staged comes half a second after the word (the look at the mend: S18)', MARK, '    if (fx.clock.now() <= w.until) playResult(fx, { ...w.cue, result: w.cue.kind }, 0.5);', 'fx/stage.mjs'],
  ['word of any scene not staged marks the one that is awaited', '    if (!w || w.key !== battleKey(b)) return;', '    if (!w) return;', 'fx/stage.mjs'],
  ['a scene not staged in another turn of the province marks this turn\'s', 'const battleKey = b => `${b.p},${b.q},${b.bell}`;', 'const battleKey = b => `${b.p},${b.q}`;', 'fx/stage.mjs'],
  ['a scene not staged in another province marks this one\'s', 'const battleKey = b => `${b.p},${b.q},${b.bell}`;', 'const battleKey = b => `${b.bell}`;', 'fx/stage.mjs'],
  ['a scene is awaited without end', UNTIL, 'const cue = pubResult(x), until = Infinity;', 'fx/stage.mjs'],
  ['a scene is awaited for no time at all', UNTIL, 'const cue = pubResult(x), until = x.at;', 'fx/stage.mjs'],
  ['a scene is awaited from the reading, not from its place in the order (the look at the mend: S11)', UNTIL, 'const cue = pubResult(x), until = now + scene;', 'fx/stage.mjs'],
  ['a scene is awaited for the page\'s seconds of it, not the seconds of its place — reduced motion, effects off (the look at the mend: S08)', UNTIL, 'const cue = pubResult(x), until = x.at + x.scene;', 'fx/stage.mjs'],
  ['the bell ends the wait (the look at the mend: S25)', 'turn = p.turn ?? null; results = [];', 'turn = p.turn ?? null; results = []; awaited = null;', 'fx/stage.mjs'],
  ['other results that come meanwhile end the wait (the look at the mend: S26)', '    const ordered = orderResults(fresh);', '    const ordered = orderResults(fresh); awaited = null;', 'fx/stage.mjs'],
  ['a battle without the camera has a scene\'s place on a map drawn back', GATE, 'if (!x.focus && !(w && fx.onStage(w.x, w.y))) return 0;', 'fx/stage.mjs'],
  ['the map\'s level holds back a scene with the camera too', GATE, 'if (!drawnClose() || (!x.focus && !(w && fx.onStage(w.x, w.y)))) return 0;', 'fx/stage.mjs'],
  ['no map is drawn close: a battle without the camera never has a scene\'s place', CLOSE, 'return false; };', 'fx/stage.mjs'],
  ['the province level counts as drawn close', CLOSE, "return lod === undefined || lod === null || lod === 'tile' || lod === 'province'; };", 'fx/stage.mjs'],
  ['every level but the world\'s counts as drawn close', CLOSE, "return lod !== 'world'; };", 'fx/stage.mjs'],
  ['a map that does not say how it is drawn is taken as drawn back', CLOSE, "return lod === 'tile'; };", 'fx/stage.mjs'],
  ['the map is asked once, when the layer is installed — before it is mounted: the gate is dead on the page (the second look at the mend: N08)', CLOSE_LINE, "const lod0 = fx.map?.lod, drawnClose = () => lod0 === undefined || lod0 === null || lod0 === 'tile';", 'fx/stage.mjs'],
  ['the map is asked for the level it last painted, which lags in a flight (the second look at the mend: N01)', CLOSE_LINE, "const drawnClose = () => { const lod = fx.map?.drawnLod ?? fx.map?.lod; return lod === undefined || lod === null || lod === 'tile'; };", 'fx/stage.mjs'],
  ['a battle without the camera has a scene\'s place though its tile is off the stage (the second look at the mend: N23 — the main line\'s own gate, which no test of the CI set holds)', GATE, 'if (!x.focus && !(w && drawnClose())) return 0;', 'fx/stage.mjs'],
];
// Known, and held by no test of the repository (the same check; they are not run above):
//   - three rewrites of the main line's fix-loop36 lines: a host of any state counts as standing in the province
//     (`Number(e.state) > 0 && ` taken out of the line that fills `present`); a host that has left is named as an
//     arriver (the same condition taken out of the `arrivers` filter); the line names the nations of hosts that
//     already stood there (`fresh.map` → `who.map`). The main line's own rule, and its tests' to hold;
//   - one of this file's own: a summary of the arrival turn that counts NO arrival is still the word of the march
//     ("arrived, nobody fought": adding `&& Number(s.arrivals) !== 0` to the summary's line changes nothing a test
//     sees). What is to be told of a march that never arrived is not decided (UNIT-1-NOTICES.ja.md, chapter 2);
//   - of the mend in fx/stage.mjs, rewrites the look at it judged to change nothing on the page, which no test holds:
//     a cue that names no battle leaves the one before awaited (every cue the page hears names one); a later cue does
//     not replace one still in its time (cues are a scene and a rest apart: the one before is always past its time);
//     the wait's key from the line's province instead of the battle's (the same province); `<` for `<=` at the last
//     instant; a start answers the cue only inside the scene's time (a later one finds nothing to answer); the page's
//     own {p, q, bell} laid over the mark's place (the same p, q); the wait ended only when the mark is given (a late
//     word finds a wait that is over either way); a word that names no turn (the page always names it); a scene
//     awaited only when its line names a tile (a line without one has a place only with the camera, and is not
//     awaited);
//   - of app.mjs, which no key-free test runs (its `playBattle` is read as text): the three `unseen()` lines, the
//     gate of the third, the import of the bus and the counts of the helper's name and of the word are pinned as
//     text by the notice test; a line slipped in between them that changes what they are given (say, the turn) is
//     not. That the lines do what they say was seen on a page only for the map drawn back, where the word is not
//     needed any more, and at the first mend (UNIT-1-NOTICES.ja.md, 5-1).

/**
 * Lines of the notices' code that --auto does not rewrite (each is found by a text it contains): the rounds did not
 * write them, and what they do is as it was before — they read the chronicle's CLASH records, name the villages, and
 * make the seal's line, the result's line and the province's own two lines; web-frontier-hud.test.mjs is their test.
 * (Lines that stood here and that the rounds did change are rewritten now: the two that name a march's place — the
 * third reader's finding —, the line that takes a record for a province of the viewer's — round 5 —, and
 * `const d = m.dest;`, which named a line of the rounds' own as well — the fourth reader's finding; the generator
 * makes no rewrite of that text.)
 */
const PRE_EXISTING = ['export function snapshot(', 'const own = new Set(', 'const clashes = new Set(), fights = new Map(), still = new Set();', 'for (const x of FS.chronicle ?? []) {', 'const r = x.record ?? x;',
  "if (r.name !== 'CLASH') continue;", 'const k = `${Number(r.p)},${Number(r.q)},${Number(r.bell)}`;', 'fights.set(k, Number(r.engagements ?? 1));',
  'const ended = ', 'if (!prev) return [];', 'const out = [];', 'const bell = next.bell;', 'const own = { holdings: ', 'const village = ', 'const villageIn = ', 'const destOf = ',
  "id: marchLineId('rv', k, m.bell)", "id: marchLineId('st', k, m.bell)", 'id: `cl:${c}`', 'if (next.fights?.get(c) === 0) {'];

/**
 * Rewrites of --auto that are judged to change nothing the notices say or do: [a text the REWRITTEN line contains,
 * why]. They are counted apart, not as missed; the judgement is this file's author's, and each stands with its
 * reason to be read against. Nearly all put `||` for `??` where what stands before it is never 0, '' or false.
 */
const EQUIVALENT = [
  ['(prev.who || null) === (next.who ?? null)', '`who` is null or a text with a "|" in it: never empty'],
  ['(prev.who ?? null) === (next.who || null)', 'as above'],
  ['const mine = !!prev && (prev.who || null) === who;', 'as above'],
  ['prev.kept?.get(`${host}:${turn}`) : null) || null', 'a kept march is an object'],
  ['const read = theirs ? FS.chronicleRead || null : null;', 'a reading is an object'],
  ['read: since?.read || null', 'a reading is an object or null'],
  ['reads: since?.reads || 0', '0 for 0: the same count'],
  ['FS.marchesRead.world || null)', 'a world is null or a text with a "|" in it (controller.mjs providerWorld): never empty'],
  ['snap.seen || snap.clashes', 'a Set or missing'],
  ['had = was?.dest || null', 'a destination is an object or null'],
  ["m.facts?.pipeline || (['resolved', 'settled']", 'a pipeline is null or a name: never empty (the main line\'s line: fix-loop24)'],
  ['Number(r.engagements ?? 2) === 0 && r.fates', 'the count taken for a record that carries none need only not be 0 (the main line\'s line: fix-loop14)'],
  ['was.destNames || null', 'a place\'s names in every language are an object or missing'],
  ['named(was.destNames, was.destName) || noticeProvince(d.p, d.q)', 'a place\'s name is null or a word of the dictionary: never empty'],
  ["${FS.marchesRead.key || ''}|", "'' for '': the same text"],
  ["|${FS.marchesRead.world || ''}", "'' for '': the same text"],
  ['cur || was.pipeline', 'a pipeline is null or a name: never empty'],
  ['pipeline: s.pipeline || null', 'as above'],
  ['m.facts?.pipeline || null', 'as above'],
  ['for (const m of FS.marches || []) {', 'the list is an array or missing'],
  ['outcome: m.transit?.outcome || null', 'the notices do not read `outcome`'],
  ['(prev.kept || NONE).values()', 'a Map or missing'],
  ['(next.kept || NONE).values()', 'a Map or missing'],
  ['(FS.incoming || [])', 'an array or missing (as before the rounds)'],
  ['prev.said || []', 'a Set or missing'],
  ["String(x.id || '')", "an id is a text: '' for ''"],
  ['(FS.marches || []).find(y => marchKey(y) === k)', 'an array or missing'],
  ['(FS.holdings || []).find(h => h.p === x.p && h.q === x.q)', 'an array or missing'],
  ['named(was.destNames, was.destName) || destOf(m)', 'a place\'s name is null or a word of the dictionary: never empty'],
  ["id: marchLineId('rq', k, was.bell)", 'an `rq:` line is made only of a march compared with itself (`told` is set only then): was.bell is m.bell'],
  ['arrivedQuiet(name, was.bell) });\n', 'as above'],
  ['next.arrivers?.get(c) || []', 'the map\'s value is an array or missing: never 0, \'\' or false (the main line\'s fix-loop36 line)'],
];

/** The runs that are on, each by the function that stops it: none is left behind when this tool is ended from outside by a signal it can hear (for the others, run-group.mjs). */
const RUNNING = new Set();
for (const signal of ['SIGINT', 'SIGTERM', 'SIGHUP', 'SIGALRM', 'SIGQUIT']) process.on(signal, () => { for (const stop of RUNNING) stop(); process.exit(130); });
process.on('exit', () => { for (const stop of RUNNING) stop(); });

function run(env, cap = 60000) {
  return new Promise(resolve => {
    // (the runner starts another process for each test file, and stopping the runner alone left those running. Until
    // 2026-11-23 it was stopped alone: each rewrite that never returned left its two test processes spinning with no
    // parent, and 35 of them were found on this machine a day later. The runner is started through run-group.mjs,
    // `detached`: that one leads a process group of its own with the runner and the test processes in it, and the
    // whole group is stopped — by this tool after a minute and when the run has ended, and by run-group.mjs itself
    // when this tool, whose process id it is given, is gone: what can still be left then is said in that file's head)
    const GUARD = './permutation-gateway/screens/codex/no-key-node.mjs';
    const child = spawn(process.execPath, ['--import', GUARD, path.join(here, 'run-group.mjs'), String(cap / 1000 + 5), String(process.pid), process.execPath, '--import', GUARD, '--import', path.join(here, 'feed-mutants-hook.mjs'), '--test', ...TESTS], { cwd: root, env, detached: true });
    const stopGroup = () => { try { process.kill(-child.pid, 'SIGKILL'); } catch { /* the group has ended */ } };
    RUNNING.add(stopGroup);
    let out = '';
    child.stdout.on('data', d => { out += d; });
    child.stderr.on('data', d => { out += d; });
    // (a run that has not ended at the cap — a minute — is stopped: `cut`. Until 2026-11-28 such a run was counted as
    // CAUGHT — "its tests do not pass" —, which a crowded machine turns into a false word: that night another session's
    // browser tests took the machine's load to several times its cores, and a run that takes four seconds could not be
    // told from a rewrite that never returns. A stopped run is no verdict (as the other mutation tools of the living-map branch have it): runAll runs
    // it once more, alone, with three times the time, and only one stopped twice is said to be STOPPED — a loop that
    // does not end —, apart from the caught and the missed)
    let cut = false;
    const timer = setTimeout(() => { cut = true; stopGroup(); }, cap);
    child.on('close', () => {
      clearTimeout(timer);
      stopGroup();
      RUNNING.delete(stopGroup);
      // (`unread`: the rewritten file is no program — it does not parse —, so no test ran against it. `cut` also when
      // the run ended by itself with no count of its tests — the runner could not be started, or was ended by a
      // signal, or crashed —: that says nothing of the rewrite either. Found at the re-check of 2026-11-28: such a
      // run, `pass` -1, was counted as caught)
      const pass = Number(/^# pass (\d+)/m.exec(out)?.[1] ?? -1), broken = /feed-mutants: [^\n]*/.exec(out)?.[0] ?? null, unread = /SyntaxError/.test(out);
      resolve({ pass, fail: Number(/^# fail (\d+)/m.exec(out)?.[1] ?? -1), cut: cut || (pass < 0 && !broken && !unread),
        failed: [...out.matchAll(/^not ok \d+ - (.*)$/gm)].map(m => m[1]), broken, unread });
    });
  });
}
const clean = () => { const env = { ...process.env }; for (const k of ['FEED_MUTANT_FIND', 'FEED_MUTANT_PUT', 'FEED_MUTANT_REV', 'FEED_MUTANT_AT', 'FEED_MUTANT_FILE']) delete env[k]; return env; };
/** Run `jobs` (functions returning promises) a few at a time, in order (`--pool N`: N at a time — fewer on a crowded machine; each run starts a process a test file). */
const POOL = args.includes('--pool') ? Math.max(1, Number(args[args.indexOf('--pool') + 1]) || 1) : Math.max(2, Math.min(8, os.cpus().length - 1));
async function pool(jobs, size = POOL) {
  const out = new Array(jobs.length);
  let next = 0;
  await Promise.all(Array.from({ length: size }, async () => { while (next < jobs.length) { const i = next++; out[i] = await jobs[i](); } }));
  return out;
}

/** The runs of `envs`, a few at a time; one that was stopped at the cap is run once more, alone, with three times the time (see `run`). */
async function runAll(envs) {
  const got = await pool(envs.map(env => () => run(env)));
  for (let i = 0; i < got.length; i++) if (got[i].cut) got[i] = await run(envs[i], 180000);
  return got;
}

/**
 * The small rewrites of --auto: for every line of the code that makes the march and clash notices (comments left
 * out), every single change of one operator, constant or word of the lists below, and the line taken out.
 */
function generated() {
  const lines = readFileSync(FILE, 'utf8').split('\n');
  const from = lines.findIndex(l => l.startsWith('const marchKey = ')), to = lines.findIndex(l => l.includes('for (const [k, c] of next.territory ?? [])'));
  // (since the merge diffFeed is a wrapper — `export const diffFeed = … worded(…)` — over diffFeedNow: the lines between
  // SIDE_TEXT and it are a keep's notices, as before)
  const skipFrom = lines.findIndex(l => l.startsWith('const SIDE_TEXT')), skipTo = lines.findIndex(l => l.startsWith('export const diffFeed = '));
  if ([from, to, skipFrom, skipTo].some(i => i < 0)) throw new Error('feed-mutants: a line that bounds what --auto rewrites is not found in hud/feed.mjs');
  // (the notice's two buttons of a battle: itemActions)
  const acts = lines.findIndex(l => l === '  if (x.battle) {');
  // (inside snapshot, the lines between the marches and the notices' own part are other notices': left alone)
  const otherFrom = lines.findIndex(l => l.startsWith('  const builds = new Set()')), otherTo = lines.findIndex(l => l.startsWith('  const next = { bell: FS.nowBell'));
  // (the page's memory of the viewer's own clashes — ownClashesFrom, the main line's fix-loop22 — makes no notice: it
  // is left alone here, with its own test in web-frontier-fix-loop22.test.mjs. On 2026-11-28 fourteen of its small
  // rewrites passed the seven test files: the record of the merge says so; they are not counted here)
  const ownFrom = lines.findIndex(l => l.startsWith('export const OWN_CLASHES_MAX')), ownTo = lines.findIndex(l => l.startsWith('function resolutions('));
  if (acts < 0 || otherFrom < 0 || otherTo < 0 || ownFrom < 0 || ownTo < 0) throw new Error('feed-mutants: a line that bounds what --auto rewrites is not found in hud/feed.mjs');
  const SWAPS = [['===', '!=='], ['!==', '==='], ['&&', '||'], ['||', '&&'], [' < ', ' <= '], [' > ', ' >= '], [' > ', ' < '], [' < ', ' > '], ['!= null', '== null'], ['??', '||'],
    ["'resolved'", "'resolving'"], ["'unread'", "'quiet'"], ["'quiet'", "'fought'"], ["'fought'", "'quiet'"], ["'battle'", "'march'"], ["'march'", "'battle'"], ['x.battle', 'x.again'],
    ['{ again }', '{}'], ['theirs ? ', 'true ? '], ['&& theirs', ''], ['=== undefined ||', '!== undefined ||'], ['who !== null', 'who === null'], ['had.tile', 'named.tile'], ['had.p', 'had.q'],
    ['true', 'false'], ['false', 'true'], [' ? 0 : 1', ' ? 1 : 0'], ['reads: 0', 'reads: 1'], [' + ', ' - '], ['!== undefined', '!== null'], ['=== undefined', '=== null'],
    ['prev.marches', 'next.marches'], ['next.marches', 'prev.marches'], ['prev.kept', 'next.kept'], ['next.kept', 'prev.kept'], ['prev.clashes', 'next.clashes'], ['next.clashes', 'prev.clashes'],
    ['was.bell', 'm.bell'], ['m.bell', 'was.bell'], ['was.dest', 'm.dest'], ['d.p', 'd.q'], ['dest.p', 'dest.q'], ['named(was.destNames, was.destName) ?? destOf(m)', 'destOf(m)'], ['.has(', '.hasOwnProperty('],
    ['mine ? ', 'true ? '], ['mine ? ', 'false ? '], ['seen ? ', 'true ? '], ['seen ? ', 'false ? '], ['cur ?? was.pipeline', 'cur'], ['eng ?? was.wait?.eng', 'was.wait?.eng ?? eng'], ['.at(-1)', '.at(0)'],
    ['const [p, q, b]', 'const [q, p, b]'], ['[k, m]', '[m, k]'], ['return x.tile;', 'return null;']];
  const NOT = /!(?=[a-zA-Z(\[])(?!==)/g;
  const out = [];
  for (let i = 0; i < lines.length; i++) {
    const inside = (i >= from && i < to && !(i >= skipFrom && i < skipTo) && !(i >= otherFrom && i < otherTo) && !(i >= ownFrom && i < ownTo)) || i === acts, l = lines[i], code = l.trim();
    if (!inside || !code || code.startsWith('//') || code.startsWith('*') || code.startsWith('/**') || code === '}' || code === '};' || PRE_EXISTING.some(x => l.includes(x))) continue;
    const add = (put, what) => { if (put !== l) out.push({ at: i + 1, was: l, put, what }); };
    for (const [a, b] of SWAPS) for (let at = l.indexOf(a); at >= 0; at = l.indexOf(a, at + 1)) add(l.slice(0, at) + b + l.slice(at + a.length), `${a} → ${b}`);
    for (const m of l.matchAll(NOT)) add(l.slice(0, m.index) + l.slice(m.index + 1), 'a "!" taken out');
    for (const m of l.matchAll(/(?<![!=<>?])\b(prev|was|m|dest|d|read|eng|n|wait|since|seen|mine|held|again|s|theirs|named|had)\b(?= &&| \|\|| \?[^?.])/g)) add(l.slice(0, m.index) + '!' + l.slice(m.index), `!${m[1]}`);
    for (const m of l.matchAll(/\b(0|1|2)\b(?![.'`\]])/g)) add(l.slice(0, m.index) + (Number(m[1]) + 1) + l.slice(m.index + 1), `${m[1]} → ${Number(m[1]) + 1}`);
    // (the line taken out: only a statement of its own — a call, an `if … continue/return`, a `for` on one line)
    if (/^(if \(.*\) (continue|return[^;]*);|[a-zA-Z.]+\((.*)\);|for \(.*\) [^{]*;|if \(.*\) [a-zA-Z.]+\(.*\);)$/.test(code)) add('', 'the line taken out');
  }
  return out;
}

if (rev) {
  const r = await run({ ...clean(), FEED_MUTANT_REV: rev });
  console.log(`hud/feed.mjs of ${rev}: pass ${r.pass}, fail ${r.fail}`);
  for (const t of r.failed) console.log(`  not ok  ${t}`);
  process.exit(0);
}
const base = await run(clean());
console.log(`the file as it stands: pass ${base.pass}, fail ${base.fail}`);
if (!(base.fail === 0 && base.pass > 0)) process.exit(1);
if (auto) {
  const list = generated();
  const got = await runAll(list.map(x => ({ ...clean(), FEED_MUTANT_AT: String(x.at), FEED_MUTANT_PUT: JSON.stringify(x.put) })));
  let caught = 0, unread = 0;
  const missed = [], same = [], stopped = [];
  list.forEach((x, i) => {
    const r = got[i];
    // (a rewrite that is no program — it does not parse — is run against no test: counted apart, neither caught nor missed)
    if (r.unread) unread++;
    // (stopped at the cap twice, the second time alone with three minutes: a rewrite that does not end. No verdict)
    else if (r.cut) stopped.push(x);
    else if (r.fail > 0 || r.pass <= 0) caught++;
    else {
      const why = EQUIVALENT.find(([text]) => `${x.put}\n`.includes(text) && !`${x.was}\n`.includes(text));
      if (why) same.push({ ...x, why: why[1] }); else missed.push(x);
    }
  });
  console.log(`${list.length} small rewrites of ${new Set(list.map(x => x.at)).size} lines: ${unread} are no program (not counted); of the other ${list.length - unread}: ${caught} caught, ${same.length} not caught and judged to change nothing (EQUIVALENT, each with why), ${missed.length} missed${stopped.length ? `, ${stopped.length} stopped twice at the cap (they do not end: no verdict)` : ''}`);
  for (const x of missed) console.log(`\nMISSED  line ${x.at}: ${x.what}\n   was: ${x.was.trim()}\n   put: ${x.put.trim()}`);
  for (const x of stopped) console.log(`\nSTOPPED line ${x.at}: ${x.what} — stopped at the cap twice (a minute among the others, then three minutes alone)\n   was: ${x.was.trim()}\n   put: ${x.put.trim()}`);
  // (each rewrite that is counted as changing nothing, with the reason it is judged by: to be read against the line. Since 2026-11-28)
  for (const x of same) console.log(`\nSAME    line ${x.at}: ${x.what} — ${x.why}\n   was: ${x.was.trim()}\n   put: ${x.put.trim()}`);
  process.exit(missed.length ? 1 : 0);
}
const got = await runAll(MUTANTS.map(([, find, put, file]) => ({ ...clean(), FEED_MUTANT_FIND: JSON.stringify(find), FEED_MUTANT_PUT: JSON.stringify(put), ...(file ? { FEED_MUTANT_FILE: file } : {}) })));
let missed = 0;
MUTANTS.forEach(([name, , , file], i) => {
  // (a named rewrite must be a program: one that does not parse is BROKEN, not caught; one stopped twice at the cap is
  // STOPPED — no verdict, and not caught: none of the named rewrites is meant not to end)
  const r = got[i], verdict = r.broken || r.unread ? 'BROKEN' : r.cut ? 'STOPPED' : r.fail > 0 || r.pass <= 0 ? 'CAUGHT' : 'MISSED';
  if (verdict !== 'CAUGHT') missed++;
  console.log(`${verdict}  ${i + 1}. ${file ? `[${file}] ` : ''}${name}: pass ${r.pass}, fail ${r.fail}${r.broken ? `  (${r.broken})` : r.unread ? '  (the rewrite does not parse)' : r.cut ? '  (stopped at the cap twice: no verdict)' : ''}`);
});
console.log(missed ? `\n${missed} not caught` : `\nall ${MUTANTS.length} rewrites are caught`);
process.exit(missed ? 1 : 0);
