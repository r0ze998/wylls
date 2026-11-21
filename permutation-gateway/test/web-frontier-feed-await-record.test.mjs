// The page's notices and the order of its readings (web/frontier/hud/feed.mjs, 2026-11-22, two rounds).
//
// Two readings tell of one event, a march of the viewer's arriving: the march's own turn facts (its turn is
// resolved) and the CLASH record of its province and arrival turn (a fight, or an arrival nobody fought). The page
// reads its marches before its chronicle and, in a season with keeps, paints and compares in between
// (controller.mjs refresh, refreshConquest); a hidden page reads its marches alone. Seen in the S1 sample world on
// 2026-11-21, every turn: the same battle told twice (the march's line, then the record's) and replayed twice, and
// an arrival nobody met told as a clash decided and staged as a battle.
//
// Round 1 (commit e912ac814): a resolution whose record has not been read waits for it; a record read after its
// march was told is not a second notice.
// Round 2 (this file as it stands; an independent reader had found the holes of round 1):
//  - the wait is counted in chronicle readings that came, never in turns: a page that reads no chronicle (hidden,
//    or its herald does not answer) goes on waiting;
//  - the wait goes on whatever the march's facts say next, and when the march leaves the page's list;
//  - a record read before the march is seen resolved resolves it: one line, by the record;
//  - a line made without the record, whose record then says that nobody fought, is followed by one line that says so.
// A state with no reading to count from (the older tests' states) is told at once, as before.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { setLang } from '../../permutation-server/web/lang.mjs';
import * as FEED from '../../permutation-server/web/frontier/hud/feed.mjs';

setLang('ja');

// The viewer's village in province 2,0; a march of the viewer's into the same province, arriving in turn 47.
const VILLAGE = { p: 2, q: 0, site: 3, state: 2, tier: 1, queue: [] };
const march = (pipeline, o = {}) => ({ entry: { host: '4248', arriveBell: 47 }, dest: { p: 2, q: 0 }, facts: { pipeline, slotPresent: true, settleReady: false }, ...o });
const clash = (turn, engagements, p = 2, q = 0) => ({ record: { name: 'CLASH', p, q, bell: turn, ...(engagements === undefined ? {} : { engagements }) } });
const state = (o = {}) => ({ nowBell: 49, chain: { now: () => 0 }, holdings: [VILLAGE], incoming: [], chronicle: [], marches: [march('awaitingSeed')], ...o });
/** The page's ticks: each state is compared with the snapshot before it, as app.mjs tickFeed does. */
const ticker = first => { let prev = FEED.snapshot(first); return FS => { const snap = FEED.snapshot(FS, undefined, prev), out = FEED.diffFeed(prev, snap); prev = snap; return out; }; };
const ids = items => items.map(x => x.id);
/** One reading of the chronicle, as controller.mjs refreshChronicle leaves it: a new object every time; `ok` when it came. */
const reading = (ok = true) => ({ ok, code: ok ? null : 'network', pages: ok ? 1 : 0 });
const QUIET = /に着きました。戦いはありませんでした（ターン 47 の到着）$/, CLASH = /の衝突が決着しました（ターン 47 の到着）$/;

test('a resolution seen before its record waits for it: one notice, and it says what the record says (a battle)', () => {
  const R0 = reading(), R1 = reading();
  const tick = ticker(state({ chronicleRead: R0 }));
  // (the marches are read, the chronicle is not yet, and the page paints: the S1 sample world at 192.67 s)
  assert.deepEqual(tick(state({ chronicleRead: R0, marches: [march('resolved')] })), [], 'nothing is told before the record');
  // (the chronicle of the same refresh, a twentieth of a second later: province 2,0, turn 47, one engagement)
  const after = state({ chronicleRead: R1, marches: [march('resolved')], chronicle: [clash(47, 1)] });
  const told = tick(after);
  assert.deepEqual(ids(told), ['rs:4248'], 'the march\'s line alone: the record of the same battle is not a second notice');
  assert.equal(told[0].kind, 'battle');
  assert.deepEqual(told[0].battle, { p: 2, q: 0, bell: 47 });
  assert.match(told[0].text, CLASH);
  assert.deepEqual(tick(after), [], 'and nothing more at the next look');
});

test('an arrival nobody met, seen before its record, is told as an arrival: no clash, no battle to stage', () => {
  const R0 = reading(), R1 = reading();
  const tick = ticker(state({ chronicleRead: R0 }));
  assert.deepEqual(tick(state({ chronicleRead: R0, marches: [march('resolved')] })), [], 'nothing is told before the record');
  const told = tick(state({ chronicleRead: R1, marches: [march('resolved')], chronicle: [clash(47, 0)] }));
  assert.deepEqual(ids(told), ['rs:4248'], 'one line (the record\'s own quiet line is not added to the march\'s)');
  assert.equal(told[0].kind, 'march', 'not a battle');
  assert.equal(told[0].battle, undefined, 'nothing to stage');
  assert.match(told[0].text, QUIET);
  assert.doesNotMatch(told[0].text, /衝突/);
});

test('the wait ends without the record after AWAIT_RECORD_READS readings: told as a clash, as before; the record of that battle, when it comes at last, is not a second notice', () => {
  assert.equal(FEED.AWAIT_RECORD_READS, 2);
  const R0 = reading(), R1 = reading(), R2 = reading(), R3 = reading();
  const tick = ticker(state({ chronicleRead: R0 }));
  const resolved = r => state({ chronicleRead: r, marches: [march('resolved')] });
  assert.deepEqual(tick(resolved(R0)), [], 'seen: waits');
  assert.deepEqual(tick(resolved(R0)), [], 'the same reading: still waits');
  assert.deepEqual(tick(resolved(R1)), [], 'one reading has come without the record: still waits');
  // (the page compares once a second and after every painting: several times under one reading)
  assert.deepEqual(tick(resolved(R1)), [], 'the same reading looked at again is still one reading');
  assert.deepEqual(tick(resolved(R1)), [], 'and again');
  const told = tick(resolved(R2));
  assert.deepEqual(ids(told), ['rs:4248'], 'two readings without it: told');
  assert.equal(told[0].kind, 'battle', 'without the record it is a clash, as it was before');
  assert.match(told[0].text, CLASH);
  // the record comes a reading later, and says there was a fight: the line that was told stands
  assert.deepEqual(tick({ ...resolved(R3), chronicle: [clash(47, 1)] }), [], 'the record of that battle is not told again');
  assert.deepEqual(tick({ ...resolved(R3), chronicle: [clash(47, 1)] }), []);
});

test('a line made without the record, whose record then says that nobody fought, is followed by one line that says so', () => {
  const R0 = reading(), R1 = reading(), R2 = reading(), R3 = reading(), R4 = reading();
  const tick = ticker(state({ chronicleRead: R0 }));
  const resolved = r => state({ chronicleRead: r, marches: [march('resolved')] });
  for (const r of [R0, R1]) assert.deepEqual(tick(resolved(r)), []);
  const blind = tick(resolved(R2));
  assert.deepEqual(blind.map(x => [x.id, x.kind]), [['rs:4248', 'battle']], 'two readings without the record: a clash decided');
  const quiet = { ...resolved(R3), chronicle: [clash(47, 0)] };
  const said = tick(quiet);
  assert.deepEqual(ids(said), ['rq:4248:47'], 'one line of its own (the arrival turn is in its id); the record\'s own quiet line is not added');
  assert.equal(said[0].kind, 'march');
  assert.equal(said[0].battle, undefined, 'no battle to stage');
  assert.equal(said[0].quiet, undefined, 'raised as a notice, as the line it sets right was');
  assert.deepEqual([said[0].p, said[0].q], [2, 0]);
  assert.match(said[0].text, QUIET);
  assert.deepEqual(tick(quiet), [], 'said once');
  assert.deepEqual(tick({ ...quiet, chronicleRead: R4 }), [], 'and not at the next reading either');
  // the same in a state with no reading to count from: the line is made at once, and set right when the record says so
  const plain = ticker(state());
  assert.deepEqual(plain(state({ marches: [march('resolved')] })).map(x => [x.id, x.kind]), [['rs:4248', 'battle']]);
  assert.deepEqual(ids(plain(state({ marches: [march('resolved')], chronicle: [clash(47, 0)] }))), ['rq:4248:47']);
  // the list keeps both lines (one line an id): the line that was said, and the one that sets it right, above it
  const list = FEED.pushFeed(FEED.pushFeed([], blind, 1000), said, 2000);
  assert.deepEqual(ids(list), ['rq:4248:47', 'rs:4248']);
});

test('the wait is counted in readings that came, never in turns: a page that reads no chronicle (a hidden one reads its marches alone) waits through the turns', () => {
  const R0 = reading(), R1 = reading();
  const tick = ticker(state({ chronicleRead: R0 }));
  // hidden: the marches are read (the turn is resolved), the chronicle is not; the turn changes, twice, four times
  assert.deepEqual(tick(state({ chronicleRead: R0, marches: [march('resolved')] })), [], 'seen: waits');
  for (const turn of [50, 51, 53]) assert.deepEqual(tick(state({ chronicleRead: R0, nowBell: turn, marches: [march('resolved')] })), [], `turn ${turn}: no reading has come, nothing is told`);
  // shown again: the refresh reads the marches, paints (a season with keeps), then reads the chronicle
  assert.deepEqual(tick(state({ chronicleRead: R0, nowBell: 53, marches: [march('resolved')] })), []);
  const told = tick(state({ chronicleRead: R1, nowBell: 53, marches: [march('resolved')], chronicle: [clash(47, 0)] }));
  assert.deepEqual(told.map(x => [x.id, x.kind, x.bell]), [['rs:4248', 'march', 53]], 'one line, by the record, stamped with the turn it is told in');
  assert.match(told[0].text, QUIET);
  assert.deepEqual(tick(state({ chronicleRead: R1, nowBell: 53, marches: [march('resolved')], chronicle: [clash(47, 0)] })), []);
  // a reading that did not come (the herald did not answer) is not counted either
  const tick2 = ticker(state({ chronicleRead: R0 }));
  assert.deepEqual(tick2(state({ chronicleRead: R0, marches: [march('resolved')] })), []);
  for (let i = 0; i < 4; i++) assert.deepEqual(tick2(state({ chronicleRead: reading(false), marches: [march('resolved')] })), [], 'a failed reading: still waits');
  assert.deepEqual(tick2(state({ chronicleRead: reading(), marches: [march('resolved')] })), [], 'the first reading that came');
  assert.deepEqual(ids(tick2(state({ chronicleRead: reading(), marches: [march('resolved')] }))), ['rs:4248'], 'the second: told');
});

test('the record read before the march is seen resolved: one line, by the record, and nothing when the march\'s own facts follow', () => {
  const R0 = reading(), R1 = reading(), R2 = reading();
  // a battle
  const tick = ticker(state({ chronicleRead: R0 }));
  const first = tick(state({ chronicleRead: R1, chronicle: [clash(47, 1)] }));
  assert.deepEqual(first.map(x => [x.id, x.kind]), [['rs:4248', 'battle']], 'the march\'s line, at the record: the record is written when the turn is resolved');
  assert.deepEqual(first[0].battle, { p: 2, q: 0, bell: 47 });
  assert.deepEqual(tick(state({ chronicleRead: R2, marches: [march('resolved')], chronicle: [clash(47, 1)] })), [], 'the facts, a reading later: not a second notice');
  // an arrival nobody fought
  const tick0 = ticker(state({ chronicleRead: R0 }));
  const quiet = tick0(state({ chronicleRead: R1, chronicle: [clash(47, 0)] }));
  assert.deepEqual(quiet.map(x => [x.id, x.kind]), [['rs:4248', 'march']], 'the march\'s own quiet line; the record\'s is not added');
  assert.match(quiet[0].text, QUIET);
  assert.deepEqual(tick0(state({ chronicleRead: R2, marches: [march('resolved')], chronicle: [clash(47, 0)] })), []);
  // a record of another turn of that province does not resolve the march
  const tick1 = ticker(state({ chronicleRead: R0 }));
  assert.deepEqual(ids(tick1(state({ chronicleRead: R1, chronicle: [clash(46, 1)] }))), ['cl:2,0,46'], 'turn 46 is told as the province\'s own, and the march of turn 47 is not resolved by it');
  assert.equal(FEED.snapshot(state({ chronicleRead: R1, chronicle: [clash(46, 1)] })).marches.get('4248').pipeline, 'awaitingSeed');
});

test('the wait goes on whatever the march\'s facts say next (a per-turn file that failed to load): told once, after the readings', () => {
  const R = Array.from({ length: 8 }, () => reading());
  const tick = ticker(state({ chronicleRead: R[0] }));
  const at = (i, pipeline) => tick(state({ chronicleRead: R[i], marches: [march(pipeline)] }));
  assert.deepEqual(at(1, 'resolved'), [], 'seen resolved: waits');
  assert.deepEqual(at(2, 'resolving'), [], 'the facts say otherwise: it was seen resolved, the wait goes on');
  const told = at(3, 'resolved');
  assert.deepEqual(told.map(x => [x.id, x.kind]), [['rs:4248', 'battle']], 'two readings have come without the record: told');
  for (const [i, p] of [[4, 'resolving'], [5, 'resolved'], [6, 'awaitingSeed'], [7, 'resolved']]) assert.deepEqual(at(i, p), [], 'told once: what the facts say afterwards is not news');
  // and the same when the facts never say "resolved" again after the first time
  const tick0 = ticker(state({ chronicleRead: R[0] }));
  assert.deepEqual(tick0(state({ chronicleRead: R[1], marches: [march('resolved')] })), []);
  assert.deepEqual(tick0(state({ chronicleRead: R[2], marches: [march('resolving')] })), []);
  assert.deepEqual(ids(tick0(state({ chronicleRead: R[3], marches: [march('resolving')] }))), ['rs:4248']);
});

test('a march that leaves the page\'s list while its line waits is still told; nothing is carried to another viewer or world', () => {
  const WHO = { key: 'cluster|program|season|wallet-A', world: 'w1' }, R0 = reading(), R1 = reading(), R2 = reading(), R3 = reading();
  const mine = o => state({ marchesRead: WHO, ...o });
  // by the record (an arrival nobody fought)
  const tick = ticker(mine({ chronicleRead: R0 }));
  assert.deepEqual(tick(mine({ chronicleRead: R0, marches: [march('resolved')] })), [], 'waits');
  assert.deepEqual(tick(mine({ chronicleRead: R0, marches: [] })), [], 'settled and off the list: still waits');
  const told = tick(mine({ chronicleRead: R1, marches: [], chronicle: [clash(47, 0)] }));
  assert.deepEqual(told.map(x => [x.id, x.kind]), [['rs:4248', 'march']]);
  assert.match(told[0].text, QUIET);
  assert.deepEqual(tick(mine({ chronicleRead: R2, marches: [], chronicle: [clash(47, 0)] })), [], 'and no more');
  // without the record: after the readings, as a clash; the record of that battle, read later, is not a second notice…
  const tick0 = ticker(mine({ chronicleRead: R0 }));
  assert.deepEqual(tick0(mine({ chronicleRead: R0, marches: [march('resolved')] })), []);
  assert.deepEqual(tick0(mine({ chronicleRead: R1, marches: [] })), []);
  assert.deepEqual(tick0(mine({ chronicleRead: R2, marches: [] })).map(x => [x.id, x.kind]), [['rs:4248', 'battle']]);
  assert.deepEqual(tick0(mine({ chronicleRead: R3, marches: [], chronicle: [clash(47, 1)] })), [], 'the record of that battle: not a second notice, though the march is long off the list');
  assert.deepEqual(tick0(mine({ chronicleRead: R3, marches: [], chronicle: [clash(47, 1)] })), []);
  // …and one that says nobody fought sets the line right
  const tick1 = ticker(mine({ chronicleRead: R0 }));
  tick1(mine({ chronicleRead: R0, marches: [march('resolved')] }));
  tick1(mine({ chronicleRead: R1, marches: [] }));
  assert.deepEqual(ids(tick1(mine({ chronicleRead: R2, marches: [] }))), ['rs:4248']);
  assert.deepEqual(ids(tick1(mine({ chronicleRead: R3, marches: [], chronicle: [clash(47, 0)] }))), ['rq:4248:47']);
  // the march comes back into the list (the player looks at that village again): the same march, nothing new
  const tick2 = ticker(mine({ chronicleRead: R0 }));
  tick2(mine({ chronicleRead: R0, marches: [march('resolved')] }));
  assert.deepEqual(tick2(mine({ chronicleRead: R0, marches: [] })), []);
  assert.deepEqual(tick2(mine({ chronicleRead: R0, marches: [march('resolved')] })), [], 'back in the list: it still waits, under the same count');
  assert.deepEqual(ids(tick2(mine({ chronicleRead: R1, marches: [march('resolved')], chronicle: [clash(47, 1)] }))), ['rs:4248']);
  // another wallet (the list is emptied and marked not read, then read for the new viewer): the former viewer's line is not this one's
  const tick3 = ticker(mine({ chronicleRead: R0 }));
  assert.deepEqual(tick3(mine({ chronicleRead: R0, marches: [march('resolved')] })), []);
  assert.deepEqual(tick3(state({ marchesRead: null, chronicleRead: R0, marches: [] })), []);
  const other = { key: 'cluster|program|season|wallet-B', world: 'w1' };
  for (const r of [R1, R2, R3]) assert.deepEqual(tick3(state({ marchesRead: other, chronicleRead: r, marches: [] })).filter(x => /^r[sq]:/.test(x.id)), [], 'no line of the former viewer\'s march');
  // the same wallet in another pinned world
  const tick4 = ticker(mine({ chronicleRead: R0 }));
  tick4(mine({ chronicleRead: R0, marches: [march('resolved')] }));
  for (const r of [R1, R2, R3]) assert.deepEqual(tick4(state({ marchesRead: { ...WHO, world: 'w2' }, chronicleRead: r, marches: [] })).filter(x => /^r[sq]:/.test(x.id)), []);
});

test('what is not the resolution does not wait: the seal\'s opening is told at once, and a state with no reading to count from is told at once, as before', () => {
  const R0 = reading(), R1 = reading();
  const sealed = march('revealing', { facts: { pipeline: 'revealing', slotPresent: false, settleReady: false } });
  const tick = ticker(state({ chronicleRead: R0, marches: [sealed] }));
  const first = tick(state({ chronicleRead: R0, marches: [march('resolved')] }));
  assert.deepEqual(ids(first), ['rv:4248'], 'the seal was opened: told now; the resolution waits');
  assert.deepEqual(ids(tick(state({ chronicleRead: R1, marches: [march('resolved')], chronicle: [clash(47, 2)] }))), ['rs:4248']);
  // no FS.chronicleRead (a state that is not the page's): nothing to count from
  const plain = ticker(state());
  const told = plain(state({ marches: [march('resolved')] }));
  assert.deepEqual(ids(told), ['rs:4248'], 'told at once');
  assert.equal(told[0].kind, 'battle');
  // and there, too, the record of that battle that is read afterwards is not a second notice
  assert.deepEqual(plain(state({ marches: [march('resolved')], chronicle: [clash(47, 1)] })), [], 'the battle\'s record, read later');
});

test('a clash that is no march\'s of the viewer\'s is told as before, and so is one whose march the page never saw being resolved', () => {
  const R0 = reading(), R1 = reading();
  // no march of the viewer's: a battle in the village's province, and an arrival nobody fought
  const tick = ticker(state({ chronicleRead: R0, marches: [] }));
  const fought = tick(state({ chronicleRead: R1, marches: [], chronicle: [clash(47, 1)] }));
  assert.deepEqual(ids(fought), ['cl:2,0,47']);
  assert.equal(fought[0].kind, 'battle');
  const quiet = tick(state({ chronicleRead: R1, marches: [], chronicle: [clash(47, 1), clash(48, 0)] }));
  assert.deepEqual(ids(quiet), ['cl:2,0,48']);
  assert.equal(quiet[0].quiet, true);
  // the viewer's march into another turn of the same province does not hide it
  const other = ticker(state({ chronicleRead: R0, marches: [march('resolved')], chronicle: [clash(47, 1)] }));
  assert.deepEqual(ids(other(state({ chronicleRead: R1, marches: [march('resolved')], chronicle: [clash(47, 1), clash(48, 3)] }))), ['cl:2,0,48'], 'turn 48 is not the march\'s turn');
  // …also when that march's own line was made, without its record: only the record of ITS turn is the same event
  const plain = ticker(state());
  assert.deepEqual(ids(plain(state({ marches: [march('resolved')] }))), ['rs:4248'], 'the march of turn 47, told without its record');
  const next = plain(state({ marches: [march('resolved')], chronicle: [clash(48, 2)] }));
  assert.deepEqual(next.map(x => [x.id, x.kind]), [['cl:2,0,48', 'battle']], 'a battle of turn 48 in that province is another event, and is told');
  assert.deepEqual(plain(state({ marches: [march('resolved')], chronicle: [clash(48, 2), clash(47, 1)] })), [], 'the record of turn 47 is the march\'s own');
  // a march that was resolved when the page first looked was never told: its record, read later, is the only word of it
  const late = ticker(state({ chronicleRead: R0, marches: [march('resolved')] }));
  assert.deepEqual(ids(late(state({ chronicleRead: R1, marches: [march('resolved')], chronicle: [clash(47, 1)] }))), ['cl:2,0,47'], 'not hidden: nothing was told of it before');
  // and a march the page first sees when its record is already read is no news either
  const old = ticker(state({ chronicleRead: R0, marches: [], chronicle: [clash(47, 1)] }));
  assert.deepEqual(old(state({ chronicleRead: R1, marches: [march('awaitingSeed')], chronicle: [clash(47, 1)] })), [], 'first seen with its record read: resolved, not news');
  assert.deepEqual(old(state({ chronicleRead: R1, marches: [march('resolved')], chronicle: [clash(47, 1)] })), []);
});

test('a march into a province where the viewer has no village: its record counts all the same (every CLASH record read, not only those of the viewer\'s provinces)', () => {
  const R0 = reading(), R1 = reading();
  const away = (pipeline, o = {}) => march(pipeline, { dest: { p: 5, q: 1 }, ...o });
  // the record is read in the same refresh, after the marches: told by it, at once
  const tick = ticker(state({ chronicleRead: R0, marches: [away('awaitingSeed')] }));
  assert.deepEqual(tick(state({ chronicleRead: R0, marches: [away('resolved')] })), [], 'waits');
  const told = tick(state({ chronicleRead: R1, marches: [away('resolved')], chronicle: [clash(47, 1, 5, 1)] }));
  assert.deepEqual(told.map(x => [x.id, x.kind]), [['rs:4248', 'battle']], 'the record of province 5,1 is read: told (no line of the province\'s own: the viewer has no village there)');
  assert.deepEqual(told[0].battle, { p: 5, q: 1, bell: 47 });
  // the record already read when the march is seen resolved: no wait at all
  const tick0 = ticker(state({ chronicleRead: R0, marches: [away('awaitingSeed', { entry: { host: '4248', arriveBell: 48 } })], chronicle: [clash(47, 1, 5, 1)] }));
  assert.deepEqual(tick0(state({ chronicleRead: R1, marches: [away('awaitingSeed', { entry: { host: '4248', arriveBell: 48 } })], chronicle: [clash(47, 1, 5, 1), clash(48, 0, 5, 1)] })).map(x => [x.id, x.kind]), [['rs:4248', 'march']], 'an arrival nobody fought, in another nation\'s province');
  // a record of the viewer's own province and the same turn is not the record of that march
  const tick1 = ticker(state({ chronicleRead: R0, marches: [away('awaitingSeed')] }));
  assert.deepEqual(tick1(state({ chronicleRead: R0, marches: [away('resolved')] })), []);
  assert.deepEqual(ids(tick1(state({ chronicleRead: R1, marches: [away('resolved')], chronicle: [clash(47, 1)] }))), ['cl:2,0,47'], 'the village\'s province has its own line; the march to 5,1 still waits for its own record');
});

test('what the snapshot keeps: the march as it was while it waits, how its line was made, afresh for the host\'s next march', () => {
  const R0 = reading(), R1 = reading(), R2 = reading();
  const s0 = FEED.snapshot(state({ chronicleRead: R0 }));
  assert.equal(s0.marches.get('4248').wait, undefined);
  assert.equal(s0.marches.get('4248').told, undefined);
  const s1 = FEED.snapshot(state({ chronicleRead: R0, marches: [march('resolved')] }), undefined, s0);
  assert.equal(s1.marches.get('4248').pipeline, 'awaitingSeed', 'kept as it was');
  assert.deepEqual(s1.marches.get('4248').wait, { read: R0, reads: 0 });
  // (the wait keeps the reading it was last counted under, not the one it began with)
  const s1b = FEED.snapshot(state({ chronicleRead: R1, marches: [march('resolved')] }), undefined, s1);
  assert.deepEqual(s1b.marches.get('4248').wait, { read: R1, reads: 1 });
  assert.deepEqual(FEED.snapshot(state({ chronicleRead: R1, marches: [march('resolved')] }), undefined, s1b).marches.get('4248').wait, { read: R1, reads: 1 });
  const s2 = FEED.snapshot(state({ chronicleRead: R1, marches: [march('resolved')], chronicle: [clash(47, 1)] }), undefined, s1);
  assert.equal(s2.marches.get('4248').pipeline, 'resolved');
  assert.equal(s2.marches.get('4248').wait, undefined);
  assert.equal(s2.marches.get('4248').told, 'fought', 'by its record: a fight');
  const s3 = FEED.snapshot(state({ chronicleRead: R1, marches: [march('resolved')], chronicle: [clash(47, 1)] }), undefined, s2);
  assert.equal(s3.marches.get('4248').told, 'fought', 'stays');
  assert.equal(FEED.snapshot(state({ chronicleRead: R1, marches: [march('resolved')], chronicle: [clash(47, 0)] }), undefined, s1).marches.get('4248').told, 'quiet', 'by its record: nobody fought');
  // without the record (two readings): 'unread', until the record is read
  const s4 = FEED.snapshot(state({ chronicleRead: R2, marches: [march('resolved')] }), undefined, s1b);
  assert.equal(s4.marches.get('4248').pipeline, 'resolved');
  assert.equal(s4.marches.get('4248').told, 'unread');
  assert.equal(FEED.snapshot(state({ chronicleRead: R2, marches: [march('resolved')], chronicle: [clash(47, 1)] }), undefined, s4).marches.get('4248').told, 'fought');
  // off the list while something is owed: kept, marked gone; with nothing owed: not kept
  const gone = FEED.snapshot(state({ chronicleRead: R2, marches: [] }), undefined, s4);
  assert.equal(gone.marches.get('4248').gone, true);
  assert.equal(gone.marches.get('4248').told, 'unread');
  assert.equal(FEED.snapshot(state({ chronicleRead: R2, marches: [] }), undefined, s3).marches.has('4248'), false, 'its line was made by its record: nothing is owed');
  assert.equal(FEED.snapshot(state({ chronicleRead: R2, marches: [] }), undefined, s0).marches.has('4248'), false, 'never seen resolved: nothing is owed');
  // the same host marches again (another arrival turn): nothing of the last march is kept
  const again = FEED.snapshot(state({ chronicleRead: R1, nowBell: 50, marches: [{ entry: { host: '4248', arriveBell: 52 }, dest: { p: 2, q: 0 }, facts: { pipeline: 'open', slotPresent: false, settleReady: false } }] }), undefined, s4);
  assert.equal(again.marches.get('4248').pipeline, 'open');
  assert.equal(again.marches.get('4248').told, undefined);
  assert.equal(again.marches.get('4248').bell, 52);
  // a march first seen resolved is not said to have been told
  const seen = FEED.snapshot(state({ chronicleRead: R0, marches: [march('resolved')] }));
  assert.equal(seen.marches.get('4248').told, undefined);
  assert.equal(seen.marches.get('4248').pipeline, 'resolved');
});

test('the S1 sample world\'s four moments, as the page ticked through them (2026-11-21): each is one notice now', () => {
  // turn 43: the page learns of the earlier march (seal open and turn resolved in one look), then the record
  const R = [reading(), reading(), reading(), reading(), reading(), reading(), reading(), reading(), reading()];
  const old = { entry: { host: '4247', arriveBell: 41 }, dest: { p: 2, q: 0 }, facts: { pipeline: 'revealing', slotPresent: false, settleReady: false } };
  const oldDone = { ...old, facts: { pipeline: 'resolved', slotPresent: true, settleReady: false } };
  const tick = ticker(state({ nowBell: 43, chronicleRead: R[0], marches: [old] }));
  assert.deepEqual(ids(tick(state({ nowBell: 43, chronicleRead: R[0], marches: [oldDone] }))), ['rv:4247'], '12.85 s: the seal; the clash waits');
  assert.deepEqual(ids(tick(state({ nowBell: 43, chronicleRead: R[1], marches: [oldDone], chronicle: [clash(41, 1)] }))), ['rs:4247'], '12.90 s: the battle, once');
  // turn 49: the met host's battle
  const m47 = march('awaitingSeed'), m47done = march('resolved'), log = [clash(41, 1)];
  assert.deepEqual(tick(state({ chronicleRead: R[2], marches: [oldDone, m47], chronicle: log })), []);
  assert.deepEqual(tick(state({ chronicleRead: R[2], marches: [oldDone, m47done], chronicle: log })), [], '192.67 s: waits');
  const battle = tick(state({ chronicleRead: R[3], marches: [oldDone, m47done], chronicle: [...log, clash(47, 1)] }));
  assert.deepEqual(battle.map(x => [x.id, x.kind]), [['rs:4248', 'battle']], '192.72 s: one battle');
  // turn 50: the second march came to a tile where nobody stood
  const m48 = { entry: { host: '4250', arriveBell: 48 }, dest: { p: 2, q: 0 }, facts: { pipeline: 'awaitingSeed', slotPresent: true, settleReady: false } };
  const m48done = { ...m48, facts: { ...m48.facts, pipeline: 'resolved' } }, log2 = [...log, clash(47, 1)];
  assert.deepEqual(tick(state({ nowBell: 50, chronicleRead: R[4], marches: [oldDone, m47done, m48], chronicle: log2 })), []);
  assert.deepEqual(tick(state({ nowBell: 50, chronicleRead: R[4], marches: [oldDone, m47done, m48done], chronicle: log2 })), [], '222.66 s: waits');
  const arrived = tick(state({ nowBell: 50, chronicleRead: R[5], marches: [oldDone, m47done, m48done], chronicle: [...log2, clash(48, 0)] }));
  assert.deepEqual(arrived.map(x => [x.id, x.kind, x.battle]), [['rs:4250', 'march', undefined]], '222.70 s: an arrival, no clash');
  assert.match(arrived[0].text, /に着きました。戦いはありませんでした（ターン 48 の到着）$/);
});
