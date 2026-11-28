// Living map (workstream 07): what the page's notices tell in the cases the independent readers of 2026-11-22 found
// in the first two rounds of one mending of web/frontier/hud/feed.mjs (round 1: a march's line waits for its turn's
// CLASH record; round 2: the wait is counted in readings, the record resolves the march, what is owed is kept), and
// in the cases the third round's own author found while testing it. This prints what is told in each case — it
// asserts nothing and changes nothing.
//
// Round 3 (and, with the mendings of rounds 4 and 5 named below, the file as it stands): a march's line is made at the look that first has it resolved, by the summary of
// its arrival turn that its own reading carries (`env.province.resolveSummary`); the record is the second source.
// Cases 1–3 and 6–13 are run twice: as the page's list has the march (with the envelope of its arrival turn), and
// without the envelope (a failed read, or the facts read again without it: what is left of the old wait).
//  - Cases 1–3, 6–13: found in rounds 1 and 2; mended by round 3, on the owner's word (case 9 only as it is run
//    here, with ONE look between the new world's marches and the forgetting of the old chronicle: see case 17).
//  - Cases 4 and 5: older than all three rounds, NOT mended (the owner decides).
//  - Cases 14–16: what round 3 leaves as it was, or does on purpose; said here so that nobody has to find it.
//  - Cases 17–21: found in round 3 by ITS independent reader (2026-11-22). Cases 17–20 were mended in a fourth
//    round, on the owner's word (beyond the three a mending has): 17 — a chronicle of another world than the
//    marches' says nothing of them (the page says which world each is of: `chronicleWorld`, `marchesRead.world`);
//    18 — the second line carries its battle, with `again`; 19 — a destination named by its province alone keeps
//    the tile the page has seen (case 24: when it has seen none); 20 — the second line carries its turn in its id.
//    Case 21 is NOT mended.
//  - Cases 22–25: said by round 4's author: what round 4 leaves as it was (22–24), and one more thing it mended (25).
//  - Cases 26–27: found in round 4 by ITS independent reader (2026-11-22). They were added here after that reading,
//    with four corrections it asked of this file's own words (this header's "the file as it stands"; "--rev"; how
//    the list names a march with no book entry; "placed nowhere" in case 24). Case 26 was mended in a fifth round, on
//    the owner's word: a chronicle of another world than the viewer's villages' gives no line of a province of the
//    viewer's and no turn told of (the page says which world the villages were read for: `holdingsWorld`), and its
//    records are no measure of what is news in the next world's. Case 27 is NOT mended.
//  - Cases 28–29: found in round 5 by ITS independent reader (2026-11-22). Case 28 is something round 5 MADE WORSE
//    than every round before it and than the code before the rounds. They were added here after that reading, with
//    the corrections it asked of this file's own words (this header's "round 4"; what case 26 says of rounds 3 and
//    4; that the recipe below stops at case 19 for the three oldest revisions). Case 28 was mended in a sixth round,
//    on the owner's word: two marks name one world when their addresses are the same, whatever the pin's generation.
//    Case 29 is NOT mended.
//  - Cases 30–31: said by round 6's author. 30 — case 28's going away and back with the other world's VILLAGES read
//    and its chronicle not (found with the real controller while mending 28; round 5 had made this worse as well
//    when the villages of both worlds lie in one province): mended in round 6 — what the page had seen of its
//    provinces is handed on over the looks under another world's chronicle than the villages'. 31 — what round 6
//    leaves to the page as it is: away and back after the other world's chronicle WAS read (NOT mended).
//  - Cases 32–33: found in round 6 by ITS independent reader (2026-11-22), on the real controller; NOT mended. They
//    were added here after that reading, with the corrections it asked of this file's own words (case 30's title
//    named two paths and ran one; what the titles of 28, 30 and 31 say of the code before the rounds is not run by
//    this file; two of the closing lines). 32 — a record held for a march's line when the page leaves its world is
//    never told after the return (round 3's doing; round 5 had masked it by telling everything again). 33 — the
//    page's FIRST look falls under a chronicle of another world than its villages': back at home everything is
//    told (made by round 5).
//  - Since the merge with the main line (2026-11-28: hud/feed.mjs was merged by hand — the main line's lines kept,
//    the rounds' waiting added): a march's line is named by its host and its arrival turn (`rs:<host>@<turn>`,
//    marchLineId), a province is said 「州 x,y」 in every notice, and a march that leaves the list after its
//    arrival turn has ended is kept and told by its turn's record (the main line's fix-loop22, LP22-4, on the
//    rounds' waiting). With that, cases 4, 15 and 27 are mended as they are run here — 15 and 27 for a leaving
//    after the arrival turn's end only: their titles say so —, and the one line of case 12 comes at the look that
//    reads the record. Where the paragraphs above say "NOT mended" of those three, they speak of the rounds.
//    (Run with FEED_MUTANT_REV=0a3cf8772 — the branch before the merge — the cases print as they did then, the
//    ids and the provinces' names in the old forms; the two outputs were set side by side on 2026-11-28: beside
//    the ids and the names, they differ in cases 4, 12, 15 and 27 only.)
//
//   node --import ./permutation-gateway/screens/codex/no-key-node.mjs permutation-gateway/screens/livingmap/feed-gaps.mjs
//
// To see what an earlier revision told in the same cases, serve its file IN MEMORY (no file is changed, no checkout):
//   FEED_MUTANT_REV=062468def node --import ./permutation-gateway/screens/codex/no-key-node.mjs --import ./permutation-gateway/screens/livingmap/feed-mutants-hook.mjs permutation-gateway/screens/livingmap/feed-gaps.mjs
//   (18082d410: before the rounds; e912ac814: round 1; 062468def: round 2; 1511bcf02: round 3; 1429d8142: round 4;
//   38408efc9: round 5. For the first three the run stops at case 19 — those files have no `noticeTile` — and
//   cases 19–33 do not print: what those revisions told in the later cases is not shown by this file. Where a
//   title below speaks of "the code before the rounds" in cases 28–33, it rests on the real controller taken
//   through the same scene — feed-away-back.mjs, which serves 18082d410 too —, or on the probes of the reader
//   that found the case)
//
// Each case is a sequence of the page's ticks, as app.mjs tickFeed takes them: a snapshot of the state, compared
// with the snapshot before it. `chronicleRead` is the page's last reading of the chronicle (a new object after
// every reading: controller.mjs refreshChronicle).
import { setLang } from '../../../permutation-server/web/lang.mjs';
import * as FEED from '../../../permutation-server/web/frontier/hud/feed.mjs';

setLang('ja');
const VILLAGE = { p: 2, q: 0, site: 3, tile: 30, state: 2, tier: 1, queue: [] };
const HOME = { p: 2, q: 0, tile: 9 }, AWAY = { p: 5, q: 1, tile: 7 };
/** The envelope of a march's destination for its arrival turn, with the summary of that turn's resolve. */
const env = (turn, engagements) => ({ bell: turn, province: { resolvedNext: turn + 1, resolveSummary: { bell: turn, engagements, arrivals: 1 } } });
const march = (pipeline, o = {}) => ({ entry: { host: '4248', arriveBell: 47 }, dest: HOME, facts: { pipeline, slotPresent: true, settleReady: false }, ...o });
const clash = (turn, engagements, p = 2, q = 0) => ({ record: { name: 'CLASH', p, q, bell: turn, ...(engagements === undefined ? {} : { engagements }) } });
const state = (o = {}) => ({ nowBell: 49, chain: { now: () => 0 }, holdings: [VILLAGE], incoming: [], chronicle: [], marches: [march('awaitingSeed')], ...o });
const ticker = first => { let prev = FEED.snapshot(first); return FS => { const snap = FEED.snapshot(FS, undefined, prev), out = FEED.diffFeed(prev, snap); prev = snap; return out; }; };
// (`fight`: round 3's field for the second line's battle — read here so that its file, served in memory with FEED_MUTANT_REV, prints as it was)
const told = items => (items.length ? items.map(x => `${x.id} [${x.kind}${x.quiet ? ', quiet' : ''}${x.battle ? (x.again ? ', its battle offered, not played again' : ', a battle to play') : x.fight ? ', a battle offered without its buttons in the turn\'s card (round 3)' : ''}${Number.isInteger(x.tile) ? `, tile ${x.tile}` : ''}, stamped turn ${x.bell}] ${x.text}`).join('  |  ') : '(nothing)');
const reading = () => ({ ok: true });
const say = (title, want, lines) => { console.log(`\n${title}\n  wanted: ${want}`); for (const [what, items] of lines) console.log(`  ${what}: ${told(items)}`); };
/** A case run twice: `run(done)` with `done(engagements, o)` the march at a look that has it resolved — with its envelope, then without. */
const twice = (title, want, run) => {
  say(`${title}\n  — as the page's list has the march: with the envelope of its arrival turn`, want, run((eng, o = {}) => march('resolved', { env: env(o.entry?.arriveBell ?? 47, eng), ...o })));
  say('  — without the envelope (a failed read, or the facts read again without it)', want, run((eng, o = {}) => march('resolved', o)));
};

twice('1. A hidden page (it reads its marches, not the chronicle: controller.mjs, the poll\'s revealTick), an arrival nobody met, the turn changes before the page is shown again',
  'one line, "arrived, nobody fought"', done => {
    const R0 = reading(), R1 = reading(), tick = ticker(state({ chronicleRead: R0 }));
    return [['hidden, the march is resolved', tick(state({ chronicleRead: R0, marches: [done(0)] }))],
      ['still hidden, the turn changes', tick(state({ chronicleRead: R0, nowBell: 50, marches: [done(0)] }))],
      ['shown again, the record (0 engagements) is read', tick(state({ chronicleRead: R1, nowBell: 50, marches: [done(0)], chronicle: [clash(47, 0)] }))]];
  });
twice('2. The other order: the record is read before the march is seen resolved',
  'one notice of the battle, the march\'s own', done => {
    const R0 = reading(), R1 = reading(), R2 = reading(), tick = ticker(state({ chronicleRead: R0 }));
    return [['the record first', tick(state({ chronicleRead: R1, chronicle: [clash(47, 1)] }))],
      ['then the march is resolved', tick(state({ chronicleRead: R2, marches: [done(1)], chronicle: [clash(47, 1)] }))]];
  });
twice('3. The march\'s state comes and goes (a per-turn file that failed to load) and no record is ever read',
  'told once', done => {
    const R = Array.from({ length: 7 }, reading), tick = ticker(state({ chronicleRead: R[0] }));
    return Array.from({ length: 6 }, (_, i) => [`reading ${i + 1}, the march ${i % 2 === 0 ? 'resolved' : 'not resolved'}`, tick(state({ chronicleRead: R[i + 1], marches: [i % 2 === 0 ? done(1) : march('resolving')] }))]);
  });
{ // 4
  const R = [reading(), reading(), reading(), reading()], tick = ticker(state({ chronicleRead: R[0] }));
  const first = tick(state({ chronicleRead: R[1], marches: [march('resolved', { env: env(47, 1) })], chronicle: [clash(47, 1)] }));
  const again = { entry: { host: '4248', arriveBell: 52 }, dest: HOME, facts: { pipeline: 'awaitingSeed', slotPresent: true, settleReady: false } };
  tick(state({ chronicleRead: R[2], nowBell: 54, marches: [again], chronicle: [clash(47, 1)] }));
  const second = tick(state({ chronicleRead: R[3], nowBell: 54, marches: [{ ...again, facts: { ...again.facts, pipeline: 'resolved' }, env: env(52, 1) }], chronicle: [clash(47, 1), clash(52, 1)] }));
  const list = FEED.pushFeed(FEED.pushFeed([], first, 1000), second, 2000);
  say('4. MENDED BY THE MERGE with the main line (2026-11-28: a march\'s line is named by its host and its arrival turn — hud/feed.mjs marchLineId, the main line\'s verify-pr270 —, and the list keeps the lines of both marches. Before the merge: NOT MENDED, older than all three rounds — the line had no turn in its id, and the list keeps one line an id). The same host marches a second time into the same province',
    'two lines in the list, one a march',
    [['the first march', first], ['the second march', second]]);
  console.log(`  the list after both: ${list.map(x => `${x.id} (turn ${x.bell}) ${x.text}`).join('  |  ')}`);
}
{ // 5
  const R0 = reading(), R1 = reading(), tick = ticker(state({ chronicleRead: R0 }));
  say('5. NOT MENDED. The viewer\'s host arrives on a tile where nobody stands while another fight happens in the same province the same turn (older than all three rounds: the summary and the record count the province\'s whole turn)',
    'the arrival as an arrival, the other fight as a battle',
    [['the summary and the record say 1 engagement', tick(state({ chronicleRead: R1, marches: [march('resolved', { env: env(47, 1) })], chronicle: [clash(47, 1)] }))]]);
}
twice('6. The march leaves the page\'s list (settled; a hidden page goes on reading its marches) and its record is read only when the page is shown again',
  'one line', done => {
    const R = [reading(), reading(), reading(), reading()], tick = ticker(state({ chronicleRead: R[0] }));
    return [['the march is resolved', tick(state({ chronicleRead: R[0], marches: [done(1)] }))],
      ['off the list, three turns pass', tick(state({ chronicleRead: R[0], nowBell: 52, marches: [] }))],
      ['shown again, the record (1 engagement) is read', tick(state({ chronicleRead: R[1], nowBell: 52, marches: [], chronicle: [clash(47, 1)] }))],
      ['the next reading', tick(state({ chronicleRead: R[2], nowBell: 52, marches: [], chronicle: [clash(47, 1)] }))]];
  });
twice('7. No record comes in AWAIT_RECORD_READS readings, and the record then says that nobody fought',
  'with the envelope: one line, an arrival. Without it: a clash decided, then one line that says what the record says', done => {
    const R = [reading(), reading(), reading(), reading(), reading()], tick = ticker(state({ chronicleRead: R[0] }));
    const at = r => state({ chronicleRead: r, marches: [done(0)] });
    return [['the march is resolved', tick(at(R[0]))], ['one reading without the record', tick(at(R[1]))], ['two readings without it', tick(at(R[2]))],
      ['the record comes at last (0 engagements)', tick({ ...at(R[3]), chronicle: [clash(47, 0)] })], ['the next reading', tick({ ...at(R[4]), chronicle: [clash(47, 0)] })]];
  });
// ---- found in round 2 by its independent reader
{ // 8
  // (a march as controller.mjs readMarches lists a transit this device's book has no entry for — in local play, every
  // march —: `dest: lf?.dest ?? t.dest` and `pipeline: lf?.pipeline ?? null` when that turn's region record was not read)
  const loose = (pipeline, dest, o = {}) => ({ entry: null, transit: { slot: 0, state: 2, hostId: 4248n, arriveBell: 47 }, dest, facts: { nowBell: 49, pipeline, slotPresent: !!pipeline, settleReady: false }, ...o });
  const R = [reading(), reading(), reading(), reading()], tick = ticker(state({ chronicleRead: R[0], marches: [loose('awaitingSeed', AWAY)] }));
  say('8. The list carries no destination for the march at one look while its line waits (a failed read of the turn\'s facts for a march with no book entry; no envelope)',
    'one line for the march when its record is read',
    [['resolved, record not read', tick(state({ chronicleRead: R[0], marches: [loose('resolved', AWAY)] }))],
      ['next look: the turn\'s facts did not come (no destination, no stage)', tick(state({ chronicleRead: R[1], marches: [loose(null, null)] }))],
      ['next look: the facts are back, the record (1 engagement) is read', tick(state({ chronicleRead: R[2], marches: [loose('resolved', AWAY)], chronicle: [clash(47, 1, 5, 1)] }))],
      ['the next reading', tick(state({ chronicleRead: R[3], marches: [loose('resolved', AWAY)], chronicle: [clash(47, 1, 5, 1)] }))]]);
}
twice('9. Another world is pinned: its marches are read (controller.mjs refresh) before the chronicle of the world before is forgotten (refreshChronicle), the page compares in between, and the old chronicle holds a record of the same province and turn',
  'the march of the new world is told when ITS turn is resolved', done => {
    const RA = reading(), RB1 = reading(), RB2 = reading(), RB3 = reading(), old = [clash(47, 1, 5, 1)], away = o => ({ dest: AWAY, ...o });
    const A = { key: 'cluster|program|season-A|wallet', world: 'world-A' }, B = { key: 'cluster|program|season-B|wallet', world: 'world-B' };
    // (`chronicleWorld`: the world the chronicle the page holds is of, as controller.mjs refreshChronicle writes it)
    const tick = ticker(state({ marchesRead: A, chronicleWorld: 'world-A', chronicleRead: RA, marches: [], chronicle: old }));
    return [['pinned: the list emptied, the old chronicle still held', tick(state({ marchesRead: null, chronicleWorld: 'world-A', chronicleRead: RA, marches: [], chronicle: old }))],
      ['the new world\'s marches read; the old chronicle still held', tick(state({ marchesRead: B, chronicleWorld: 'world-A', chronicleRead: RA, marches: [march('awaitingSeed', away())], chronicle: old }))],
      ['the new world\'s chronicle read (turn 47 not resolved there yet)', tick(state({ marchesRead: B, chronicleWorld: 'world-B', chronicleRead: RB1, marches: [march('awaitingSeed', away())], chronicle: [] }))],
      ['the new world resolves turn 47: the facts say resolved', tick(state({ marchesRead: B, chronicleWorld: 'world-B', chronicleRead: RB1, marches: [done(1, away())], chronicle: [] }))],
      ['its record (1 engagement) is read', tick(state({ marchesRead: B, chronicleWorld: 'world-B', chronicleRead: RB2, marches: [done(1, away())], chronicle: [clash(47, 1, 5, 1)] }))],
      ['the next reading', tick(state({ marchesRead: B, chronicleWorld: 'world-B', chronicleRead: RB3, marches: [done(1, away())], chronicle: [clash(47, 1, 5, 1)] }))]];
  });
twice('10. Two hosts of the viewer\'s arrive in the same province in the same turn: one record, one battle',
  'two lines, the battle staged once', done => {
    const R0 = reading(), R1 = reading(), other = { entry: { host: '4249', arriveBell: 47 }, dest: { p: 2, q: 0, tile: 12 } };
    const tick = ticker(state({ chronicleRead: R0, marches: [march('awaitingSeed'), march('awaitingSeed', other)] }));
    return [['both resolved, the record not read', tick(state({ chronicleRead: R0, marches: [done(1), done(1, other)] }))],
      ['the record (1 engagement) is read', tick(state({ chronicleRead: R1, marches: [done(1), done(1, other)], chronicle: [clash(47, 1)] }))]];
  });
twice('11. Hidden for long on a busy world, an arrival nobody met: when the page reads its chronicle again, the record of turn 47 is not among the records it keeps (controller.mjs: the last 400)',
  '"arrived, nobody fought". Without the envelope the page cannot know: a clash decided, as before the rounds', done => {
    const R = [reading(), reading(), reading(), reading()], tick = ticker(state({ chronicleRead: R[0] }));
    const kept = [clash(58, 0, 7, 3), clash(59, 1, 7, 3)];
    return [['hidden: the march is resolved', tick(state({ chronicleRead: R[0], marches: [done(0)] }))],
      ['hidden: eleven turns pass', tick(state({ chronicleRead: R[0], nowBell: 60, marches: [done(0)] }))],
      ['shown again: the first reading (records of turns 55–60 only)', tick(state({ chronicleRead: R[1], nowBell: 60, marches: [done(0)], chronicle: kept }))],
      ['the second reading', tick(state({ chronicleRead: R[2], nowBell: 60, marches: [done(0)], chronicle: kept }))],
      ['the third reading', tick(state({ chronicleRead: R[3], nowBell: 60, marches: [done(0)], chronicle: kept }))]];
  });
twice('12. A march into another province is off the list at the look its record is read (another village\'s marches are listed), and comes back before its facts say resolved',
  'one line for the march', done => {
    const R = [reading(), reading(), reading(), reading()], rec = [clash(47, 1, 5, 1)], away = { dest: AWAY }, tick = ticker(state({ chronicleRead: R[0], marches: [march('awaitingSeed', away)] }));
    return [['off the list; its record (1 engagement) is read', tick(state({ chronicleRead: R[1], marches: [], chronicle: rec }))],
      ['back in the list, the facts not resolved yet', tick(state({ chronicleRead: R[2], marches: [march('awaitingSeed', away)], chronicle: rec }))],
      ['the facts say resolved', tick(state({ chronicleRead: R[3], marches: [done(1, away)], chronicle: rec }))]];
  });
{ // 13
  const R0 = reading(), R1 = reading(), R2 = reading(), away = { dest: AWAY }, tick = ticker(state({ chronicleRead: R0, marches: [march('awaitingSeed', away)] }));
  const again = { entry: { host: '4248', arriveBell: 52 }, dest: AWAY, facts: { pipeline: 'open', slotPresent: false, settleReady: false } };
  say('13. The same host is sent again while the line of its last march still waits (no envelope: the facts were read again without it)',
    'one line for the march of turn 47',
    [['resolved, nothing known of its turn', tick(state({ chronicleRead: R0, marches: [march('resolved', away)] }))],
      ['the host has a new march (turn 52) in the list', tick(state({ chronicleRead: R0, nowBell: 50, marches: [again] }))],
      ['the record of turn 47 (0 engagements) is read', tick(state({ chronicleRead: R1, nowBell: 51, marches: [again], chronicle: [clash(47, 0, 5, 1)] }))],
      ['the next reading', tick(state({ chronicleRead: R2, nowBell: 51, marches: [again], chronicle: [clash(47, 0, 5, 1)] }))]]);
}
// ---- what round 3 leaves as it was, or does on purpose
{ // 14
  const R = [reading(), reading(), reading(), reading()], tick = ticker(state({ chronicleRead: R[0] }));
  const passedOver = march('resolved', { env: { bell: 47, province: { resolvedNext: 48, resolveSummary: { bell: 45, engagements: 1, arrivals: 1 } } } });
  // (corrected after round 3's reading: this said "its seal was never opened, or it was destroyed where it left".
  // On the program a host whose seal was opened and that was destroyed where it left is gathered as not present, and
  // its turn is NOT passed over: it is resolved with a summary — 0 arrivals — and a CLASH record, and the line then
  // says "arrived, nobody fought" of a host that never arrived (clash.rs: gather records, skip_quiet's NotQuiet;
  // read, not run). Only the sample world passes such a turn over — liveworld.mjs resolveBell.)
  say('14. AS BEFORE THE ROUNDS (not mended; the owner decides). The arrival turn was passed over as quiet — the host had no slot there: its seal was never opened —: the turn is resolved, with no summary and no record of it',
    '(no words exist for it yet) — it is said as a clash decided, after the wait, as it was before all three rounds',
    [['resolved; the envelope\'s summary is turn 45\'s', tick(state({ chronicleRead: R[0], marches: [passedOver] }))],
      ['one reading', tick(state({ chronicleRead: R[1], marches: [passedOver] }))],
      ['two readings', tick(state({ chronicleRead: R[2], marches: [passedOver] }))],
      ['three', tick(state({ chronicleRead: R[3], marches: [passedOver] }))]]);
}
{ // 15
  const R = [reading(), reading(), reading(), reading()], done = march('resolved', { env: env(47, 1) });
  const tick = ticker(state({ chronicleRead: R[0] }));
  const lines = [['off the list before it was seen resolved (another village\'s marches are listed)', tick(state({ chronicleRead: R[0], marches: [] }))],
    ['its turn is resolved meanwhile; the record of the viewer\'s province is read', tick(state({ chronicleRead: R[1], marches: [], chronicle: [clash(47, 1)] }))],
    ['back in the list, resolved', tick(state({ chronicleRead: R[2], marches: [done], chronicle: [clash(47, 1)] }))]];
  say('15. MENDED BY THE MERGE with the main line for a march that leaves the list AFTER its arrival turn has ended, as here (2026-11-28: it is kept — the main line\'s fix-loop22, LP22-4 — and told by its turn\'s record, at the look that reads it; one that leaves the list while its arrival turn has not ended is forgotten, as before the rounds, and back in the list resolved it is not news). Before the merge: AS BEFORE THE ROUNDS (not mended). A march leaves the list before it was seen resolved and comes back resolved',
    'one line, the march\'s own, when its turn\'s record is read; nothing more when it is back (before the merge: the province\'s own line when the province is the viewer\'s; nothing of the march itself)', lines);
  const tick1 = ticker(state({ chronicleRead: R[0] }));
  say('   …and when it comes back before its facts say resolved, after the record was read',
    'one line, the march\'s own, at the look that reads the record (before the merge: two lines — the province\'s own, then the march\'s with its battle offered and not played again; rounds 0 and 1: staged twice; round 2: the province\'s line alone)',
    [['off the list; the record is read', (tick1(state({ chronicleRead: R[0], marches: [] })), tick1(state({ chronicleRead: R[1], marches: [], chronicle: [clash(47, 1)] })))],
      ['back in the list, not resolved yet', tick1(state({ chronicleRead: R[2], marches: [march('resolving')], chronicle: [clash(47, 1)] }))],
      ['resolved', tick1(state({ chronicleRead: R[3], marches: [done], chronicle: [clash(47, 1)] }))]]);
}
{ // 16
  const R = Array.from({ length: 6 }, reading), log = [clash(47, 1)], tick = ticker(state({ chronicleRead: R[0] }));
  say('16. ON PURPOSE. The record is read and the march\'s own reading does not follow (its per-turn file does not load): after AWAIT_RECORD_READS more readings the march\'s line is made by the record',
    'one line, the march\'s, two readings after the record',
    [['the record is read; the march\'s facts do not say resolved', tick(state({ chronicleRead: R[1], marches: [march('resolving')], chronicle: log }))],
      ['one more reading', tick(state({ chronicleRead: R[2], marches: [march('resolving')], chronicle: log }))],
      ['the second', tick(state({ chronicleRead: R[3], marches: [march('resolving')], chronicle: log }))],
      ['the facts load at last', tick(state({ chronicleRead: R[4], marches: [march('resolved', { env: env(47, 1) })], chronicle: log }))]]);
}
// ---- found in round 3 by its independent reader (2026-11-22). 17–20: mended in round 4; 21: NOT mended.
const WA = { key: 'cluster|program|season-A|wallet', world: 'world-A' }, WB = { key: 'cluster|program|season-B|wallet', world: 'world-B' };
/** The page's state at a change of world: the marches as read for `who` (null: the list emptied), the chronicle of `world`. */
// (`holdingsWorld`: the world the viewer's villages were read for — controller.mjs applyMeResult. The page reads the
// villages before the list: with the list read for `who` they are of that world; with the list emptied they are, here,
// still the former world's — a case may say otherwise)
const page = (who, world, o) => state({ marchesRead: who, chronicleWorld: world, holdingsWorld: who ? who.world : world, ...o });
{ // 17
  const R = Array.from({ length: 6 }, reading), old = [clash(47, 0)];
  const tick = ticker(page(WA, 'world-A', { chronicleRead: R[0], marches: [], chronicle: old }));
  say('17. MENDED in round 4 (round 3 told "arrived, nobody fought" at reading 2, and never the fight). Another world is pinned, and TWO looks fall between its marches being read and the old chronicle being forgotten (a season with keeps repaints twice there: controller.mjs refreshConquest). The old chronicle holds a record of the same province and turn: "nobody fought"',
    'the march of the new world is told when ITS turn is resolved, as what happened there (a fight)',
    [['pinned: the list emptied', tick(page(null, 'world-A', { chronicleRead: R[0], marches: [], chronicle: old }))],
      ['the new world\'s marches read; the old chronicle still held (first repaint)', tick(page(WB, 'world-A', { chronicleRead: R[0], marches: [march('awaitingSeed')], chronicle: old }))],
      ['the same (second repaint)', tick(page(WB, 'world-A', { chronicleRead: R[0], marches: [march('awaitingSeed')], chronicle: old }))],
      ['the new world\'s chronicle read (reading 1): no record of turn 47', tick(page(WB, 'world-B', { chronicleRead: R[1], marches: [march('awaitingSeed')], chronicle: [] }))],
      ['the next reading (2)', tick(page(WB, 'world-B', { chronicleRead: R[2], marches: [march('awaitingSeed')], chronicle: [] }))],
      ['the new world resolves turn 47: a fight (summary 47/2)', tick(page(WB, 'world-B', { chronicleRead: R[2], marches: [march('resolved', { env: env(47, 2) })], chronicle: [] }))],
      ['its record (2 engagements) is read', tick(page(WB, 'world-B', { chronicleRead: R[3], marches: [march('resolved', { env: env(47, 2) })], chronicle: [clash(47, 2)] }))]]);
}
{ // 18
  const R0 = reading(), other = { entry: { host: '4249', arriveBell: 47 }, dest: { p: 2, q: 0, tile: 12 } };
  const tick = ticker(state({ chronicleRead: R0, marches: [march('awaitingSeed'), march('awaitingSeed', other)] }));
  const lines = tick(state({ chronicleRead: R0, marches: [march('resolved', { env: env(47, 1) }), march('resolved', { ...other, env: env(47, 1) })] }));
  const acts = markup => [...String([markup].flat(Infinity).map(String).join('')).matchAll(/data-act="([a-z-]+)"/g)].map(m => m[1]).filter(a => !/dismiss/.test(a)).join(', ') || '(none)';
  console.log('\n18. MENDED in round 4 (round 3: the second line\'s row of the turn\'s card, and of the turn\'s list, offered the way there only). Two hosts of the viewer\'s in one province and turn: what each line offers, where the page shows it');
  console.log('  wanted: both lines offer the battle (見る, 報告) wherever they are shown; the battle is played once');
  for (const x of lines) {
    // (the turn's card and the turn's list are given the line as fx/stage.mjs pubResult and hud/turnlist.mjs
    // turnModel publish it: `battle: x.battle ?? null`. While the card stands the page does not show the line's own
    // notice: app.mjs renderFeed. That the effects layer does not play the battle of a line that says `again` is in
    // the notice test, which runs fx/stage.mjs)
    const row = FEED.renderTurnStrip({ turn: 49, items: [{ id: x.id, kind: 'battle', p: x.p, q: x.q, tile: x.tile ?? null, text: x.text, battle: x.battle ?? null }] });
    console.log(`  ${x.id} [${x.battle ? (x.again ? 'battle, again' : 'battle') : x.fight ? 'fight (round 3)' : 'no battle'}]: its own notice offers ${acts(FEED.renderToast(x))}; its row of the turn's card offers ${acts(row)}`);
  }
}
// (a transit with no book entry — in local play, every march —, as controller.mjs readMarches lists it: with no
// destination before its arrival turn; from then on by the destination of the page's own order, with its tile, when
// that turn's region record was read and this page holds the order; and by the transit's own destination, the
// province alone, once the transit is gathered: `t.dest ?? ownMarchDest(…)`)
const loose = (pipeline, dest, o = {}) => ({ entry: null, transit: { slot: 0, state: 2, hostId: 4248n, arriveBell: 47 }, dest, facts: { nowBell: 49, pipeline, slotPresent: !!pipeline, settleReady: false }, ...o });
{ // 19
  const R0 = reading(), tick = ticker(state({ chronicleRead: R0, marches: [loose('awaitingSeed', HOME)] }));
  const done = state({ chronicleRead: R0, marches: [loose('resolved', { p: 2, q: 0 }, { env: env(47, 1) })] });
  const lines = tick(done);
  say('19. MENDED in round 4, in the notices alone and only while the page remembers the march — cases 24 and 27 — (the list itself still names the province alone: controller.mjs, not touched). A march with no book entry: the list names its tile until it is gathered, and its province alone at the look that has it resolved',
    'the line carries the tile the host came to (9)', [['resolved; the list names the province alone', lines]]);
  console.log(`  the tile the effects layer is given: ${String(FEED.noticeTile(lines[0], done))} while the march is in the list; ${String(FEED.noticeTile(lines[0], state({ marches: [] })))} once it is off it`);
}
{ // 20
  const R = [reading(), reading(), reading()], away = { dest: AWAY }, tick = ticker(state({ chronicleRead: R[0], marches: [march('awaitingSeed', away)] }));
  const next = march('resolved', { entry: { host: '4248', arriveBell: 52 }, dest: AWAY, env: env(52, 1) });
  const first = tick(state({ chronicleRead: R[0], marches: [march('resolved', away)] }));
  const both = tick(state({ chronicleRead: R[1], nowBell: 54, marches: [next], chronicle: [clash(47, 0, 5, 1)] }));
  say('20. MENDED in round 4 (round 3: two lines under the id rs:4248; rounds 0–2 made one line here). The march of turn 47 waits (no envelope); at the look its record is read, the host\'s next march (turn 52) is first seen, resolved',
    'two lines the list can tell apart', [['march 47 seen resolved, nothing known', first], ['the record of 47 read; march 52 first seen resolved', both]]);
  console.log(`  the list after it (pushFeed keeps one line an id only against lines already in it): ${FEED.pushFeed([], both, 1000).map(x => `${x.id} "${x.text.slice(-12)}"`).join('  |  ')}`);
}
{ // 21
  const R = Array.from({ length: 7 }, reading), WHO = { key: 'cluster|program|season|wallet', world: 'w' }, of = o => state({ marchesRead: WHO, ...o });
  const tick = ticker(of({ chronicleRead: R[0] }));
  say('21. NOT MENDED (round 2 the same; rounds 0 and 1 told it again). A page left open while a SAMPLE world is started again under the same pin: the same host ids and turn numbers come again, for the same viewer and world',
    'the march of the second run is told',
    [['first run: the march is resolved (a fight)', tick(of({ chronicleRead: R[1], marches: [march('resolved', { env: env(47, 1) })], chronicle: [clash(47, 1)] }))],
      ['it leaves the list', tick(of({ chronicleRead: R[2], nowBell: 51, marches: [], chronicle: [clash(47, 1)] }))],
      ['the world is started again; the page stays open (turn 43)', tick(of({ chronicleRead: R[3], nowBell: 43, marches: [], chronicle: [clash(47, 1)] }))],
      ['second run: the same host marches for turn 47 again', tick(of({ chronicleRead: R[4], nowBell: 46, marches: [march('awaitingSeed')], chronicle: [clash(47, 1)] }))],
      ['second run: its turn is resolved (a fight)', tick(of({ chronicleRead: R[5], nowBell: 49, marches: [march('resolved', { env: env(47, 1) })], chronicle: [clash(47, 1)] }))]]);
}
// ---- said by round 4's author (2026-11-22)
{ // 22
  const R = Array.from({ length: 4 }, reading), old = [clash(47, 1)];
  const tick = ticker(page(WA, 'world-A', { chronicleRead: R[0], chronicle: [] }));
  say('22. AS BEFORE THE ROUNDS (not mended). Another world is pinned and NO look falls between the two lists, and a host of the same id marches for the same turn in both (two worlds of different addresses in which the viewer\'s host has one id — a world started again at the SAME addresses keeps its pin, and is case 21): the lists are compared as ever — a host of one id is taken for one host —, so what the former world\'s march was is what the new world\'s march is compared with',
    'the march of the new world is told when ITS turn is resolved',
    [['world A: the march is resolved (a fight), and told', tick(page(WA, 'world-A', { chronicleRead: R[0], marches: [march('resolved', { env: env(47, 1) })], chronicle: old }))],
      ['world B is pinned; its list, read before any look, has the same host for the same turn, unresolved', tick(page(WB, 'world-A', { chronicleRead: R[0], marches: [march('awaitingSeed')], chronicle: old }))],
      ['world B\'s chronicle is read', tick(page(WB, 'world-B', { chronicleRead: R[1], marches: [march('awaitingSeed')], chronicle: [] }))],
      ['world B resolves turn 47: nobody fought (summary 47/0)', tick(page(WB, 'world-B', { chronicleRead: R[2], marches: [march('resolved', { env: env(47, 0) })], chronicle: [] }))],
      ['its record is read', tick(page(WB, 'world-B', { chronicleRead: R[3], marches: [march('resolved', { env: env(47, 0) })], chronicle: [clash(47, 0)] }))]]);
}
{ // 23
  const R = Array.from({ length: 3 }, reading), past = [clash(31, 1), clash(38, 0), clash(44, 2)];
  const tick = ticker(page(WA, 'world-A', { chronicleRead: R[0], marches: [], chronicle: [clash(40, 1)] }));
  say('23. AS BEFORE THE ROUNDS (not mended; read in the code, shown here at the notices\' own level — no page was taken through a change of world). The page keeps what it compared across a change of world (app.mjs: feedPrev is never reset), so the records of the new world\'s chronicle in the viewer\'s provinces — its past — are all news at the first look that has them',
    '(the owner decides: at a first page load the past is not news)',
    [['world B is pinned: the list emptied', tick(page(null, 'world-A', { chronicleRead: R[0], marches: [], chronicle: [clash(40, 1)] }))],
      ['world B\'s list (no march) and its chronicle: three records of turns long resolved', tick(page(WB, 'world-B', { chronicleRead: R[1], marches: [], chronicle: past }))],
      ['the next reading', tick(page(WB, 'world-B', { chronicleRead: R[2], marches: [], chronicle: past }))]]);
}
{ // 24
  const R0 = reading(), tick = ticker(state({ chronicleRead: R0, marches: [loose('awaitingSeed', { p: 2, q: 0 })] }));
  const done = state({ chronicleRead: R0, marches: [loose('resolved', { p: 2, q: 0 }, { env: env(47, 1) })] });
  const lines = tick(done);
  say('24. AS BEFORE THE ROUNDS (what is left of case 19; its root is controller.mjs readMarches, not touched). A march with no book entry that the page never saw with its tile — the page was opened after the transit was gathered, or the march was sent from another device —: the line knows no tile',
    '(the tile the host came to is not known to the page)', [['resolved; the list has named the province alone from the first look', lines]]);
  console.log(`  the tile the effects layer is given: ${String(FEED.noticeTile(lines[0], done))} while the march is in the list (as before round 4, where the value was \`undefined\`: fx/stage.mjs playResult then puts the line's mark on tile 0 of the province, and no battle is played by itself unless the camera follows); ${String(FEED.noticeTile(lines[0], state({ marches: [] })))} once it is off it (the viewer's village in that province, as ever)`);
}
{ // 25
  const R1 = reading(), R2 = reading(), WHO = { key: 'cluster|program|season|wallet', world: 'w' };
  const inside = o => state({ marchesRead: WHO, chronicleWorld: 'w', chronicleRead: undefined, ...o });
  const tick = ticker(inside());
  say('25. MENDED in round 4 (round 3 told it at once, as a clash). A look falls inside the first reading of a chronicle — the page has just opened, or another world\'s chronicle was just forgotten; the pages come one by one, the reading is not marked read — and the march is seen resolved with nothing known of its turn',
    'it waits, counted from the readings that end; here: told by the record that the reading\'s last page brings',
    [['inside the reading: seen resolved, no envelope, no record', tick(inside({ marches: [march('resolved')] }))],
      ['another look inside it', tick(inside({ marches: [march('resolved')] }))],
      ['the reading ends; its last page had the record (0 engagements)', tick(inside({ chronicleRead: R1, marches: [march('resolved')], chronicle: [clash(47, 0)] }))],
      ['the next reading', tick(inside({ chronicleRead: R2, marches: [march('resolved')], chronicle: [clash(47, 0)] }))]]);
}
// ---- found in round 4 by its independent reader (2026-11-22). 26: mended in round 5; 27: NOT mended.
{ // 26
  // (in world A the viewer's village is in 2,0 and A's chronicle holds a record of ANOTHER province, 5,1; in world B
  // the viewer's village is in 5,1)
  const R = Array.from({ length: 4 }, reading), old = [clash(47, 0, 5, 1)], villageB = { p: 5, q: 1, site: 2, tile: 30, state: 2, tier: 1, queue: [] };
  const inB = (world, o) => page(WB, world, { holdings: [villageB], ...o }), into = (pipeline, o = {}) => march(pipeline, { dest: AWAY, ...o });
  const run = last => {
    const tick = ticker(page(WA, 'world-A', { chronicleRead: R[0], marches: [], chronicle: old }));
    return [['pinned: the list emptied', tick(page(null, 'world-A', { chronicleRead: R[0], marches: [], chronicle: old }))],
      ['B: the viewer\'s village is read — it is in 5,1 —, the list is not yet; A\'s chronicle still held', tick(page(null, 'world-A', { holdings: [villageB], holdingsWorld: 'world-B', chronicleRead: R[0], marches: [], chronicle: old }))],
      ['B: its list is read (no march); A\'s chronicle still held', tick(inB('world-A', { chronicleRead: R[0], marches: [], chronicle: old }))],
      ['B\'s chronicle, reading 1: no record of turn 47', tick(inB('world-B', { chronicleRead: R[1], marches: [], chronicle: [] }))],
      ...last(tick)];
  };
  say('26. MENDED in round 5, on the owner\'s word (found by round 4\'s reader). Another world is pinned, and looks fall between the new world\'s village and list being read and the old chronicle being forgotten. The old chronicle holds a record of the province the viewer\'s village is in NOW — "nobody fought". Rounds 3 and 4, and the code before the rounds, told it as that province\'s own line; and when no look fell between the village\'s reading and the list\'s, rounds 3 and 4 counted its turn as told of in the new world, and then offered the new world\'s battle without playing it, or did not tell the new world\'s record (with the look this case has in between, they told the old record and then the battle rightly: run 1429d8142 through this file to see it). A march of the viewer\'s then fights there in that turn',
    'the new world\'s battle is told as a battle to play',
    run(tick => [['a march of the viewer\'s into 5,1 for turn 47 is listed', tick(inB('world-B', { chronicleRead: R[1], marches: [into('awaitingSeed')], chronicle: [] }))],
      ['B resolves turn 47: a fight (summary 47/2)', tick(inB('world-B', { chronicleRead: R[1], marches: [into('resolved', { env: env(47, 2) })], chronicle: [] }))],
      ['its record (2 engagements) is read', tick(inB('world-B', { chronicleRead: R[2], marches: [into('resolved', { env: env(47, 2) })], chronicle: [clash(47, 2, 5, 1)] }))]]));
  say('   …and with no march of the viewer\'s: the new world\'s own record of that turn says the village\'s province was fought in (3 engagements)',
    'the province\'s own line, a battle',
    run(tick => [['B\'s chronicle, reading 2: its record of 5,1, turn 47', tick(inB('world-B', { chronicleRead: R[2], marches: [], chronicle: [clash(47, 3, 5, 1)] }))],
      ['reading 3', tick(inB('world-B', { chronicleRead: R[3], marches: [], chronicle: [clash(47, 3, 5, 1)] }))]]));
}
{ // 27
  const R0 = reading(), tick = ticker(state({ chronicleRead: R0, marches: [loose('awaitingSeed', AWAY)] }));
  say('27. MENDED BY THE MERGE with the main line for a march that leaves the list after its arrival turn has ended, as here (2026-11-28: it is kept, with the destination and the tile it had). Before the merge: NOT MENDED (found by round 4\'s reader: what case 19\'s mending does not reach) — nothing was remembered of it. A march with no book entry that the page HAS seen with its tile leaves the list before it was seen resolved (another village\'s marches are listed) and comes back gathered',
    'the line carries the tile the page saw (7)',
    [['off the list, unresolved', tick(state({ chronicleRead: R0, marches: [] }))],
      ['back in the list, by its province alone, not resolved yet', tick(state({ chronicleRead: R0, marches: [loose('awaitingSeed', { p: 5, q: 1 })] }))],
      ['resolved (summary 47/1)', tick(state({ chronicleRead: R0, marches: [loose('resolved', { p: 5, q: 1 }, { env: env(47, 1) })] }))]]);
}
// ---- found in round 5 by its independent reader (2026-11-22). 28: mended in round 6; 29: NOT mended.
{ // 28
  // (the page's own words for a world: the pin's generation, then its addresses — controller.mjs providerWorld. The
  // generation moves whenever the pinned addresses change: A → B → A is 1, 2, 3 — fchainio.mjs setPin)
  const R = Array.from({ length: 4 }, reading), log = [clash(41, 1), clash(43, 0), clash(44, 2), clash(46, 1)];
  const A1 = '1|localnet|programA|seasonA', A3 = '3|localnet|programA|seasonA', key = 'localnet|programA|seasonA|wallet';
  const at = (holdingsWorld, marches, chronicleWorld, o) => state({ holdingsWorld, marchesRead: marches ? { key, world: marches } : null, chronicleWorld, marches: [], ...o });
  const tick = ticker(at(A1, A1, A1, { chronicleRead: R[0], chronicle: log }));
  say('28. MENDED in round 6, on the owner\'s word (found by round 5\'s reader, on the real controller: MADE BY ROUND 5 — worse than round 4 and than the code before the rounds, which tell nothing here). The pin leaves this world and comes back before anything of the other world is read (its first refresh fails): the same world under a new generation. Round 5 compared the worlds\' marks as they are written, generation and all: the chronicle the page holds — this world\'s own — was taken for another world\'s, and when it was read again every record of the viewer\'s province in it was news (all four, the battles replayed)',
    'nothing: these four records were on the page before, in this very world',
    [['world A (generation 1): its four records of 2,0 are on the page, read before', tick(at(A1, A1, A1, { chronicleRead: R[1], chronicle: log }))],
      ['another world is pinned (generation 2): the list emptied; its refresh fails before it reads its chronicle', tick(at(A1, null, A1, { chronicleRead: R[1], chronicle: log }))],
      ['world A is pinned again (generation 3): its villages and list are read; the chronicle of generation 1 still held', tick(at(A3, A3, A1, { chronicleRead: R[1], chronicle: log }))],
      ['its chronicle is read again (the same four records)', tick(at(A3, A3, A3, { chronicleRead: R[2], chronicle: log }))],
      ['the next reading', tick(at(A3, A3, A3, { chronicleRead: R[3], chronicle: log }))]]);
}
{ // 29
  const R = Array.from({ length: 3 }, reading);
  const tick = ticker(page(WA, 'world-A', { chronicleRead: R[0], marches: [], chronicle: [] }));
  const a = tick(page(WA, 'world-A', { chronicleRead: R[1], marches: [], chronicle: [clash(47, 1)] }));
  tick(page(null, 'world-A', { chronicleRead: R[1], marches: [], chronicle: [clash(47, 1)] }));
  tick(page(WB, 'world-A', { chronicleRead: R[1], marches: [], chronicle: [clash(47, 1)] }));
  const b = tick(page(WB, 'world-B', { chronicleRead: R[2], marches: [], chronicle: [clash(47, 0)] }));
  say('29. NOT MENDED (found by round 5\'s reader; the list is the page\'s, app.mjs: no worse than round 4). The viewer\'s village is in the same province in both worlds, and both chronicles hold a record of that province and turn. Round 5 tells the new world\'s record — but its line has the id the former world\'s line had, and the page\'s list keeps one line an id (pushFeed) and is not emptied at a change of world',
    'the new world\'s line in the list', [['world A: its record (a fight)', a], ['world B: its record of the same province and turn (nobody fought)', b]]);
  console.log(`  the list after both (pushFeed, as app.mjs tickFeed and clashTold call it): ${FEED.pushFeed(FEED.pushFeed([], a, 1000), b, 2000).map(x => `${x.id} "${x.text}"`).join('  |  ')}`);
}
// ---- said by round 6's author (2026-11-22). 30: mended in round 6; 31: left as it was before the rounds.
{ // 30, 31
  const R = Array.from({ length: 5 }, reading), log = [clash(41, 1), clash(43, 0), clash(44, 2), clash(47, 0, 5, 1), clash(46, 1)];
  const A1 = '1|localnet|programA|seasonA', B2 = '2|localnet|programB|seasonB', A3 = '3|localnet|programA|seasonA', key = 'localnet|programA|seasonA|wallet';
  const villageB = { p: 5, q: 1, site: 2, tile: 30, state: 2, tier: 1, queue: [] };
  const at = (holdingsWorld, marches, chronicleWorld, o) => state({ holdingsWorld, marchesRead: marches ? { key, world: marches } : null, chronicleWorld, marches: [], ...o });
  /** The lines of marches and provinces (the village's own lines — one made, one lost — are another matter). */
  const lines = items => items.filter(x => /^(cl|rs|rq):/.test(x.id));
  for (const [where, o] of [['in the SAME province, 2,0 (round 5 MADE THIS WORSE: round 4 and the code before the rounds tell nothing; round 5 told all four again)', {}], ['in ANOTHER province, 5,1 (the code before the rounds and round 4 told the stale line of 5,1 and then all four again; round 5 all four)', { holdings: [villageB] }]]) {
    const tick = ticker(at(A1, A1, A1, { chronicleRead: R[0], chronicle: log }));
    say(`30. MENDED in round 6 (found by its author with the real controller while mending case 28). Away and back with the other world's villages read — ${where} — and its chronicle not: that reading is asked for and does not come (the chronicle the page held is forgotten when it begins, and the page takes no look without one). The other way to the same scene — the pin turns back before that reading is asked for, and this world's chronicle is read anew beside the other world's villages — is not run here: the notice test runs it, and feed-away-back.mjs (cases 2 and 3) on the real controller`,
      'nothing until the new record: the four records of 2,0 were on the page before the page left this world',
      [['world A (generation 1): its records are on the page, read before', lines(tick(at(A1, A1, A1, { chronicleRead: R[1], chronicle: log })))],
        ['another world is pinned (generation 2): the list emptied', lines(tick(at(A1, null, A1, { chronicleRead: R[1], chronicle: log })))],
        ['its villages are read, then its list; the chronicle of world A still held', [...lines(tick(at(B2, null, A1, { chronicleRead: R[1], chronicle: log, ...o }))), ...lines(tick(at(B2, B2, A1, { chronicleRead: R[1], chronicle: log, ...o })))]],
        ['(its chronicle is asked for and does not come: no look) world A is pinned again (generation 3) and read anew', lines(tick(at(A3, A3, A3, { chronicleRead: R[2], chronicle: log })))],
        ['the next reading has a new record of 2,0 (turn 48)', lines(tick(at(A3, A3, A3, { chronicleRead: R[3], chronicle: [...log, clash(48, 1)] })))],
        ['the next reading', lines(tick(at(A3, A3, A3, { chronicleRead: R[4], chronicle: [...log, clash(48, 1)] })))]]);
  }
  const tick = ticker(at(A1, A1, A1, { chronicleRead: R[0], chronicle: log }));
  say('31. NOT MENDED — the page\'s own, older than the rounds: away and back after the other world\'s chronicle WAS read. A world\'s records are news when its chronicle is read, so world A\'s old records are told again when the page is back (the code before the rounds and round 4 told all but the one of a province and turn that the other world had a record of too, and did not tell that record of the other world; since round 5 each is told)',
    'nothing of world A a second time (the owner decides: it is the page\'s "the past of a world is news when the page comes to it")',
    [['world A: its records are on the page, read before', lines(tick(at(A1, A1, A1, { chronicleRead: R[1], chronicle: log })))],
      ['world B is pinned: the list emptied; its villages (in 2,0) and list read beside world A\'s chronicle', [...lines(tick(at(A1, null, A1, { chronicleRead: R[1], chronicle: log }))), ...lines(tick(at(B2, B2, A1, { chronicleRead: R[1], chronicle: log })))]],
      ['world B\'s chronicle is read: one record of 2,0, turn 46', lines(tick(at(B2, B2, B2, { chronicleRead: R[2], chronicle: [clash(46, 2)] })))],
      ['world A is pinned again: the list emptied; its villages and list read beside world B\'s chronicle', [...lines(tick(at(B2, null, B2, { chronicleRead: R[2], chronicle: [clash(46, 2)] }))), ...lines(tick(at(A3, A3, B2, { chronicleRead: R[2], chronicle: [clash(46, 2)] })))]],
      ['world A\'s chronicle is read anew', lines(tick(at(A3, A3, A3, { chronicleRead: R[3], chronicle: log })))],
      ['the next reading', lines(tick(at(A3, A3, A3, { chronicleRead: R[4], chronicle: log })))]]);
}
// ---- found in round 6 by its independent reader (2026-11-22), on the real controller. NOT mended.
{ // 32, 33
  const R = Array.from({ length: 4 }, reading), log = [clash(41, 1), clash(43, 0), clash(44, 2), clash(46, 1)];
  const A1 = '1|localnet|programA|seasonA', B2 = '2|localnet|programB|seasonB', A3 = '3|localnet|programA|seasonA', key = 'localnet|programA|seasonA|wallet';
  const at = (holdingsWorld, marches, chronicleWorld, o) => state({ holdingsWorld, marchesRead: marches ? { key, world: marches } : null, chronicleWorld, marches: [], ...o });
  const lines = items => items.filter(x => /^(cl|rs|rq):/.test(x.id));
  const done = march('resolved', { env: env(47, 1) });
  const tick = ticker(at(A1, A1, A1, { chronicleRead: R[0], marches: [march('awaitingSeed')] }));
  say('32. NOT MENDED (found by round 6\'s reader, on the real controller). A march of the viewer\'s into their own province fights in turn 47. Its turn\'s record is read while the march\'s own reading lags (the turn\'s file is not served yet): the record is HELD for the march\'s line. The page leaves its world and comes back (nothing of the other world read), and the file is served meanwhile. Round 3\'s doing — what is held, kept and told of is dropped when the list\'s mark changes, and back in the list the march is one "seen for the first time, resolved" —; rounds 3 and 4 and the file as it stands tell nothing at all. Round 5 told the record — as it told every record of the province again — by the mistake case 28 shows; the code before the rounds told the record as it was read (the reader\'s probe: this file cannot run it). Without leaving, every revision tells the fight once',
    'one line of that fight — the march\'s, or the province\'s own',
    [['world A: the record of turn 47 is read; the march is not resolved yet', lines(tick(at(A1, A1, A1, { chronicleRead: R[1], marches: [march('resolving')], chronicle: [clash(47, 1)] })))],
      ['another world is pinned: the list emptied; nothing of it is read', lines(tick(at(A1, null, A1, { chronicleRead: R[1], chronicle: [clash(47, 1)] })))],
      ['world A is pinned again: its villages and list read — the march resolved, summary 47/1 —, the chronicle as held', lines(tick(at(A3, A3, A1, { chronicleRead: R[1], marches: [done], chronicle: [clash(47, 1)] })))],
      ['its chronicle is read anew', lines(tick(at(A3, A3, A3, { chronicleRead: R[2], marches: [done], chronicle: [clash(47, 1)] })))],
      ['the next reading', lines(tick(at(A3, A3, A3, { chronicleRead: R[3], marches: [done], chronicle: [clash(47, 1)] })))]]);
  // (a first look: the snapshot the ticker is made with — nothing is told at it)
  const first = ticker(at(B2, null, A1, { chronicleRead: R[0], chronicle: log }));
  say('33. NOT MENDED (found by round 6\'s reader, on the real controller; MADE BY ROUND 5 — round 4 tells nothing here, nor the code before the rounds by the reader\'s probe, the other world\'s village lying in the same province). The page\'s FIRST look falls under a chronicle of another world than its villages\': no wallet while world A was pinned (its chronicle is read all the same, and the page takes no look without a Citizen); world B is pinned, the wallet is connected and B\'s villages are read beside A\'s chronicle; the pin turns back. A first look under such a chronicle has seen nothing of the viewer\'s provinces, so at the first look at home every record of world A is news',
    'nothing: these four records were in world A\'s chronicle before the page took its first look',
    [['(the first look: world B\'s villages, in 2,0, beside world A\'s chronicle) world A is pinned again: its villages read', lines(first(at(A3, null, A1, { chronicleRead: R[0], chronicle: log })))],
      ['its list is read', lines(first(at(A3, A3, A1, { chronicleRead: R[0], chronicle: log })))],
      ['its chronicle is read anew', lines(first(at(A3, A3, A3, { chronicleRead: R[1], chronicle: log })))]]);
}
console.log('\nAlso seen by round 6\'s author with the real controller (feed-away-back.mjs, cases 7 and 8), as old as the page, not mended, and not shown by this file: a chronicle is read in up to four pages, and it is written page by page; when the page looks between two pages — it has just opened, or the chronicle was just forgotten (a change of world, or of herald) — the records of the LATER pages in the viewer\'s provinces are news at the next look, and are told, the battles replayed. The code before the rounds, round 4 and the file as it stands tell the same there; round 5 told the earlier pages\' records as well when the page was back in its world. How many pages a chronicle comes in is the herald\'s: the sample world serves 400 events a page (screens/liveworld.mjs) and the real herald 500 (herald server.rs EVENTS_PAGE), and the page starts 500 events behind the head — a sample world\'s chronicle is one page while its log has at most 400 events (the plain sample\'s had 13 when it was opened and 18 fifty seconds later: measured 2026-11-22); with the real herald the first page holds the whole of what the page starts from when the head it was given is the newest (read there, not run).');
console.log('\nAlso found by round 6\'s reader, older than the rounds, not mended, and not shown by this file: a fight that the march\'s own line told of before the page left its world is told a second time, as the province\'s own and played again, when its record is first read after the return (what was told of is dropped with the list\'s mark; every revision the same); a march into a province where the viewer has no village, unresolved when the page leaves, gets no line in any revision; and — only if no look at all falls between leaving and the list being read again, which the page does not do: it draws after every pin — what is kept, held and told of is dropped although the world is the same, since the list\'s mark carries the pin\'s generation.');
console.log('\nAlso found by round 5\'s reader, not mended, and not shown by this file: controller.mjs `cq-outpost` writes the viewer\'s villages without the world they were read for (the two marks then both say the former world, and the stale line of case 26 is told as before); two looks with the list emptied, across a change of world, carry what was told of (`who` is null at both); a line of an exploration\'s result (`ex:`) is still made from the former world\'s chronicle. (That reader also noted that the page\'s refresh under way when the pin lands may read the new world\'s chronicle before the new world\'s villages: nothing to mend — nothing is told until the villages are read —, and the notice test runs it since round 6.)');
console.log('\nAlso found by round 4\'s reader, not mended in round 5 (the owner\'s word was for the change of world and for the sentences), and not shown by this file (it runs the notices\' module alone): a line with no tile is not placed "nowhere" — fx/stage.mjs playResult puts its mark on tile 0 of its province (as ever) —; the seal\'s line and the result\'s line (`rv:`, `st:`) never carry a tile; a line that says `again` is not played even when the first line\'s battle was not played either (the first had no tile, the camera does not follow); a wait that is not counted goes on for ever if the first reading of a chronicle never ends.');
console.log('\nNot shown here (the page\'s, not this file\'s): the real herald, a tab the browser has really hidden and a page taken through a change of world were not run; the tile a line is placed on is hud/feed.mjs noticeTile (tested), which app.mjs feedTile calls; that the battle of a line that says `again` is not played a second time is fx/stage.mjs (run by the notice test).');
