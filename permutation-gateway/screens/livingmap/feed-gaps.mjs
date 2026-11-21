// Living map (workstream 07): what the page's notices tell in the cases two independent readers found on 2026-11-22
// in the two changes of web/frontier/hud/feed.mjs made that day (first: a march's resolution waits for its turn's
// record, and a record read after its march was told is not a second notice; second: the wait is counted in
// readings, goes on, the record resolves the march, a line made without the record is set right, what is owed is
// kept when the march leaves the list).
//  - Cases 1–3, 6 and 7: found in the first change, mended by the second, on the owner's word.
//  - Cases 4 and 5: older than both changes, NOT mended (the owner decides).
//  - Cases 8–13: found in the second change by its own independent reader, NOT mended (the owner decides).
// This prints what is told in each case — it asserts nothing and changes nothing.
//
//   node --import ./permutation-gateway/screens/codex/no-key-node.mjs permutation-gateway/screens/livingmap/feed-gaps.mjs
//
// To see what an earlier revision told in the same cases, serve its file IN MEMORY (no file is changed, no checkout):
//   FEED_MUTANT_REV=e912ac814 node --import ./permutation-gateway/screens/codex/no-key-node.mjs --import ./permutation-gateway/screens/livingmap/feed-mutants-hook.mjs permutation-gateway/screens/livingmap/feed-gaps.mjs
//   (e912ac814: the first change; 18082d410: before both)
//
// Each case is a sequence of the page's ticks, as app.mjs tickFeed takes them: a snapshot of the state, compared
// with the snapshot before it. `chronicleRead` is the page's last reading of the chronicle (a new object after
// every reading: controller.mjs refreshChronicle).
import { setLang } from '../../../permutation-server/web/lang.mjs';
import * as FEED from '../../../permutation-server/web/frontier/hud/feed.mjs';

setLang('ja');
const VILLAGE = { p: 2, q: 0, site: 3, state: 2, tier: 1, queue: [] };
const march = (pipeline, o = {}) => ({ entry: { host: '4248', arriveBell: 47 }, dest: { p: 2, q: 0 }, facts: { pipeline, slotPresent: true, settleReady: false }, ...o });
const clash = (turn, engagements, p = 2, q = 0) => ({ record: { name: 'CLASH', p, q, bell: turn, ...(engagements === undefined ? {} : { engagements }) } });
const state = (o = {}) => ({ nowBell: 49, chain: { now: () => 0 }, holdings: [VILLAGE], incoming: [], chronicle: [], marches: [march('awaitingSeed')], ...o });
const ticker = first => { let prev = FEED.snapshot(first); return FS => { const snap = FEED.snapshot(FS, undefined, prev), out = FEED.diffFeed(prev, snap); prev = snap; return out; }; };
const told = items => (items.length ? items.map(x => `${x.id} [${x.kind}${x.quiet ? ', quiet' : ''}${x.battle ? ', a battle to stage' : ''}, stamped turn ${x.bell}] ${x.text}`).join('  |  ') : '(nothing)');
const reading = () => ({ ok: true });
const say = (title, want, lines) => { console.log(`\n${title}\n  wanted: ${want}`); for (const [what, items] of lines) console.log(`  ${what}: ${told(items)}`); };

{ // 1
  const R0 = reading(), R1 = reading(), tick = ticker(state({ chronicleRead: R0 }));
  say('1. A hidden page (it reads its marches, not the chronicle: controller.mjs, the poll\'s revealTick), an arrival nobody met, the turn changes before the page is shown again',
    'one line, "arrived, nobody fought" — when the record has been read',
    [['hidden, the march is resolved', tick(state({ chronicleRead: R0, marches: [march('resolved')] }))],
      ['still hidden, the turn changes', tick(state({ chronicleRead: R0, nowBell: 50, marches: [march('resolved')] }))],
      ['shown again, the record (0 engagements) is read', tick(state({ chronicleRead: R1, nowBell: 50, marches: [march('resolved')], chronicle: [clash(47, 0)] }))]]);
}
{ // 2
  const R0 = reading(), R1 = reading(), R2 = reading(), tick = ticker(state({ chronicleRead: R0 }));
  say('2. The other order: the record is read before the march is seen resolved',
    'one notice of the battle',
    [['the record first', tick(state({ chronicleRead: R1, chronicle: [clash(47, 1)] }))],
      ['then the march is resolved', tick(state({ chronicleRead: R2, marches: [march('resolved')], chronicle: [clash(47, 1)] }))]]);
}
{ // 3
  const R = Array.from({ length: 7 }, reading), tick = ticker(state({ chronicleRead: R[0] }));
  say('3. The march\'s state comes and goes (a per-turn file that failed to load) and no record is ever read',
    'told once, as a clash, after AWAIT_RECORD_READS readings',
    Array.from({ length: 6 }, (_, i) => [`reading ${i + 1}, the march ${i % 2 === 0 ? 'resolved' : 'not resolved'}`, tick(state({ chronicleRead: R[i + 1], marches: [march(i % 2 === 0 ? 'resolved' : 'resolving')] }))]));
}
{ // 4
  const R = [reading(), reading(), reading(), reading()], tick = ticker(state({ chronicleRead: R[0] }));
  const first = tick(state({ chronicleRead: R[1], marches: [march('resolved')], chronicle: [clash(47, 1)] }));
  const again = { entry: { host: '4248', arriveBell: 52 }, dest: { p: 2, q: 0 }, facts: { pipeline: 'awaitingSeed', slotPresent: true, settleReady: false } };
  tick(state({ chronicleRead: R[2], nowBell: 54, marches: [again], chronicle: [clash(47, 1)] }));
  const second = tick(state({ chronicleRead: R[3], nowBell: 54, marches: [{ ...again, facts: { ...again.facts, pipeline: 'resolved' } }], chronicle: [clash(47, 1), clash(52, 1)] }));
  const list = FEED.pushFeed(FEED.pushFeed([], first, 1000), second, 2000);
  say('4. NOT MENDED. The same host marches a second time into the same province (older than both changes: the march\'s line has no turn in its id, and the list keeps one line an id)',
    'two lines in the list, one a march',
    [['the first march', first], ['the second march', second]]);
  console.log(`  the list after both: ${list.map(x => `${x.id} (turn ${x.bell}) ${x.text}`).join('  |  ')}`);
}
{ // 5
  const R0 = reading(), R1 = reading(), tick = ticker(state({ chronicleRead: R0 }));
  say('5. NOT MENDED. The viewer\'s host arrives on a tile where nobody stands while another fight happens in the same province the same turn (older than both changes: the record counts the province\'s whole turn)',
    'the arrival as an arrival, the other fight as a battle',
    [['one record, 1 engagement', tick(state({ chronicleRead: R1, marches: [march('resolved')], chronicle: [clash(47, 1)] }))]]);
}
{ // 6
  const R = [reading(), reading(), reading(), reading()], tick = ticker(state({ chronicleRead: R[0] }));
  say('6. The march leaves the page\'s list while its line waits (settled; a hidden page goes on reading its marches) and its record is read only when the page is shown again',
    'one line, by the record',
    [['the march is resolved', tick(state({ chronicleRead: R[0], marches: [march('resolved')] }))],
      ['off the list, three turns pass', tick(state({ chronicleRead: R[0], nowBell: 52, marches: [] }))],
      ['shown again, the record (1 engagement) is read', tick(state({ chronicleRead: R[1], nowBell: 52, marches: [], chronicle: [clash(47, 1)] }))],
      ['the next reading', tick(state({ chronicleRead: R[2], nowBell: 52, marches: [], chronicle: [clash(47, 1)] }))]]);
}
{ // 7
  const R = [reading(), reading(), reading(), reading(), reading()], tick = ticker(state({ chronicleRead: R[0] }));
  const resolved = r => state({ chronicleRead: r, marches: [march('resolved')] });
  const lines = [['the march is resolved', tick(resolved(R[0]))], ['one reading without the record', tick(resolved(R[1]))], ['two readings without it', tick(resolved(R[2]))],
    ['the record comes at last (0 engagements)', tick({ ...resolved(R[3]), chronicle: [clash(47, 0)] })], ['the next reading', tick({ ...resolved(R[4]), chronicle: [clash(47, 0)] })]];
  say('7. The record does not come in AWAIT_RECORD_READS readings, the line is made without it (a clash decided), and the record then says that nobody fought',
    'the line as before, then one line that says what the record says',
    lines);
}
// ---- found in the second change by its independent reader (2026-11-22). NOT mended.
const away = (pipeline, o = {}) => march(pipeline, { dest: { p: 5, q: 1 }, ...o });
{ // 8
  // (a march as controller.mjs readMarches lists a transit this device's book has no entry for — in local play, every
  // march —: `dest: lf?.dest ?? t.dest` and `pipeline: lf?.pipeline ?? null` when that turn's region record was not read)
  const loose = (pipeline, dest) => ({ entry: null, transit: { slot: 0, state: 2, hostId: 4248n, arriveBell: 47 }, dest, facts: { nowBell: 49, pipeline, slotPresent: !!pipeline, settleReady: false } });
  const R = [reading(), reading(), reading(), reading()], D = { p: 5, q: 1, tile: 7 }, tick = ticker(state({ chronicleRead: R[0], marches: [loose('awaitingSeed', D)] }));
  say('8. NOT MENDED (worse than before both changes). The list carries no destination for the march at one look while its line waits (a failed read of the turn\'s facts for a march with no book entry)',
    'one line for the march when its record is read',
    [['resolved, record not read', tick(state({ chronicleRead: R[0], marches: [loose('resolved', D)] }))],
      ['next look: the turn\'s facts did not come (no destination, no stage)', tick(state({ chronicleRead: R[1], marches: [loose(null, null)] }))],
      ['next look: the facts are back, the record (1 engagement) is read', tick(state({ chronicleRead: R[2], marches: [loose('resolved', D)], chronicle: [clash(47, 1, 5, 1)] }))],
      ['the next reading', tick(state({ chronicleRead: R[3], marches: [loose('resolved', D)], chronicle: [clash(47, 1, 5, 1)] }))]]);
}
{ // 9
  const RA = reading(), RB1 = reading(), RB2 = reading(), RB3 = reading(), old = [clash(47, 1, 5, 1)];
  const A = { key: 'cluster|program|season-A|wallet', world: 'world-A' }, B = { key: 'cluster|program|season-B|wallet', world: 'world-B' };
  const tick = ticker(state({ marchesRead: A, chronicleRead: RA, marches: [], chronicle: old }));
  say('9. NOT MENDED (worse than before both changes). Another world is pinned: its marches are read (controller.mjs refresh) before the chronicle of the world before is forgotten (refreshChronicle), the page compares in between, and the old chronicle holds a record of the same province and turn',
    'the march of the new world is told when ITS turn is resolved',
    [['pinned: the list emptied, the old chronicle still held', tick(state({ marchesRead: null, chronicleRead: RA, marches: [], chronicle: old }))],
      ['the new world\'s marches read; the old chronicle still held', tick(state({ marchesRead: B, chronicleRead: RA, marches: [away('awaitingSeed')], chronicle: old }))],
      ['the new world\'s chronicle read (turn 47 not resolved there yet)', tick(state({ marchesRead: B, chronicleRead: RB1, marches: [away('awaitingSeed')], chronicle: [] }))],
      ['the new world resolves turn 47: the facts say resolved', tick(state({ marchesRead: B, chronicleRead: RB1, marches: [away('resolved')], chronicle: [] }))],
      ['its record (1 engagement) is read', tick(state({ marchesRead: B, chronicleRead: RB2, marches: [away('resolved')], chronicle: [clash(47, 1, 5, 1)] }))],
      ['the next reading', tick(state({ marchesRead: B, chronicleRead: RB3, marches: [away('resolved')], chronicle: [clash(47, 1, 5, 1)] }))]]);
}
{ // 10
  const R0 = reading(), R1 = reading(), two = p => [march(p), march(p, { entry: { host: '4249', arriveBell: 47 } })];
  const tick = ticker(state({ chronicleRead: R0, marches: two('awaitingSeed') }));
  say('10. NOT MENDED (as after the first change; before both changes: three notices). Two hosts of the viewer\'s arrive in the same province in the same turn: one record, one battle',
    'the battle staged once',
    [['both resolved, the record not read', tick(state({ chronicleRead: R0, marches: two('resolved') }))],
      ['the record (1 engagement) is read', tick(state({ chronicleRead: R1, marches: two('resolved'), chronicle: [clash(47, 1)] }))]]);
}
{ // 11
  const R = [reading(), reading(), reading(), reading()], tick = ticker(state({ chronicleRead: R[0] }));
  const kept = [clash(58, 0, 7, 3), clash(59, 1, 7, 3)];   // what the page keeps after reading on: the last 400 records (controller.mjs: FS.chronicle = […].slice(-400)), turn 47 no longer among them
  say('11. NOT MENDED (the same wrong line as before both changes, now made when the page is shown again). Hidden for long on a busy world, an arrival nobody met: when the page reads its chronicle again, the record of turn 47 is not among the records it keeps',
    '"arrived, nobody fought" (the record exists; the page read past it)',
    [['hidden: the march is resolved', tick(state({ chronicleRead: R[0], marches: [march('resolved')] }))],
      ['hidden: eleven turns pass', tick(state({ chronicleRead: R[0], nowBell: 60, marches: [march('resolved')] }))],
      ['shown again: the first reading (records of turns 55–60 only)', tick(state({ chronicleRead: R[1], nowBell: 60, marches: [march('resolved')], chronicle: kept }))],
      ['the second reading', tick(state({ chronicleRead: R[2], nowBell: 60, marches: [march('resolved')], chronicle: kept }))],
      ['the third reading', tick(state({ chronicleRead: R[3], nowBell: 60, marches: [march('resolved')], chronicle: kept }))]]);
}
{ // 12
  const R = [reading(), reading(), reading(), reading()], rec = [clash(47, 1, 5, 1)], tick = ticker(state({ chronicleRead: R[0], marches: [away('awaitingSeed')] }));
  say('12. NOT MENDED (worse than before both changes). A march into another province is off the list at the look its record is read (another village\'s marches are listed), and comes back before its facts say resolved',
    'one line for the march',
    [['off the list; its record (1 engagement) is read', tick(state({ chronicleRead: R[1], marches: [], chronicle: rec }))],
      ['back in the list, the facts not resolved yet', tick(state({ chronicleRead: R[2], marches: [away('awaitingSeed')], chronicle: rec }))],
      ['the facts say resolved', tick(state({ chronicleRead: R[3], marches: [away('resolved')], chronicle: rec }))]]);
}
{ // 13
  const R0 = reading(), R1 = reading(), R2 = reading(), tick = ticker(state({ chronicleRead: R0, marches: [away('awaitingSeed')] }));
  const again = { entry: { host: '4248', arriveBell: 52 }, dest: { p: 5, q: 1 }, facts: { pipeline: 'open', slotPresent: false, settleReady: false } };
  say('13. NOT MENDED (as after the first change; before both changes: one line, a clash). The same host is sent again while the line of its last march still waits (the page keeps one entry a host)',
    'one line for the march of turn 47',
    [['resolved, the record not read', tick(state({ chronicleRead: R0, marches: [away('resolved')] }))],
      ['the host has a new march (turn 52) in the list', tick(state({ chronicleRead: R0, nowBell: 50, marches: [again] }))],
      ['the record of turn 47 (0 engagements) is read', tick(state({ chronicleRead: R1, nowBell: 51, marches: [again], chronicle: [clash(47, 0, 5, 1)] }))],
      ['the next reading', tick(state({ chronicleRead: R2, nowBell: 51, marches: [again], chronicle: [clash(47, 0, 5, 1)] }))]]);
}
console.log('\nNot shown here (they are the page\'s, not this file\'s: read in the code, not run): a line made for a march that has left the list is placed on the village\'s tile or on none (app.mjs feedTile looks the host up in the list); a record read before the march\'s facts makes the line, and cues the replay, before the herald may serve the clash\'s report (app.mjs playBattle asks once); two refreshes under way end two readings within a second.');
console.log('\nThe three rewrites of hud/feed.mjs that passed every test of the first change are caught by web-frontier-feed-await-record.test.mjs now (the second reader found fourteen more that pass all thirteen tests: UNSEAL.ja.md, section 10):');
console.log('  - the record that is not a second notice matched without the arrival turn (`m.bell === b` left out)');
console.log('  - a wait that keeps the reading it began with (`wait: { read: since.read, … }`): two looks under one new reading counted as two readings');
console.log('  - a record counted only in a province of the viewer\'s own (`clashes.has` for `fights.get`): a march into another province waits though its record is read');
