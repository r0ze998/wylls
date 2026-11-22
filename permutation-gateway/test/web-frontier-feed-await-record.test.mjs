// The page's notices of a march's arrival (web/frontier/hud/feed.mjs; 2026-11-22, the third round of one mending).
//
// Seen in the S1 sample world on 2026-11-21, every turn: the same battle told twice (the march's line, then the
// CLASH record's) and replayed twice, and an arrival nobody met told as a clash decided and staged as a battle. The
// page reads its marches before its chronicle and, in a season with keeps, paints and compares in between
// (controller.mjs refresh, refreshConquest); a hidden page reads its marches alone.
//
// Rounds 1 and 2 (commits e912ac814, 062468def) made the march's line wait for the chronicle's record. Their
// independent readers found what that cannot mend: a page that reads on after a long absence no longer keeps the
// record; the record read first told the line before the herald may serve the battle; and what the waiting had to
// remember made three narrow cases worse than before.
//
// Round 3 (this file): the line is made at the look that first has the march resolved, and says what the march's
// own reading knows — the summary of the arrival turn in the Province of its destination's envelope
// (`env.province.resolveSummary`: written by the instruction that resolves a turn with arrivals, with the count its
// CLASH record carries). The record is the second source, and the wait of rounds 1 and 2 is what is left when
// neither is there. One turn of one province is staged once, whoever tells of it; a record of the viewer's province
// waits for the line of a march of the viewer's into that turn; what is owed of a march is kept by host and turn.
// The file keeps its name (the ledger of tests lists it); it is no longer about awaiting the record alone.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { setLang } from '../../permutation-server/web/lang.mjs';
import * as FEED from '../../permutation-server/web/frontier/hud/feed.mjs';

setLang('ja');

// The viewer's village in province 2,0; a march of the viewer's onto tile 9 of the same province, arriving in turn 47.
const VILLAGE = { p: 2, q: 0, site: 3, tile: 30, state: 2, tier: 1, queue: [] };
const HOME = { p: 2, q: 0, tile: 9 }, AWAY = { p: 5, q: 1, tile: 7 };
/** The envelope a march's reading carries: its destination's Province for the arrival turn, with the summary of its last resolve. */
const env = (turn, engagements, resolvedNext = turn + 1) => ({ bell: 47, province: { resolvedNext, resolveSummary: { bell: turn, ...(engagements === undefined ? {} : { engagements }), arrivals: 1 } } });
/** A march as controller.mjs readMarches lists it (no `env`: the envelope was not read, as after a failed read). */
const march = (pipeline, o = {}) => ({ entry: { host: '4248', arriveBell: 47 }, dest: HOME, facts: { pipeline, slotPresent: true, settleReady: false }, ...o });
/** The march at the look that has its turn resolved, with what that turn's summary says (`engagements`). */
const resolved = (engagements, o = {}) => march('resolved', { env: env(47, engagements), ...o });
/** Resolved in an envelope whose summary is another turn's: the arrival turn was passed over as quiet (no summary, no record of it). */
const passedOver = (o = {}) => march('resolved', { env: env(45, 1, 48), ...o });
const clash = (turn, engagements, p = 2, q = 0) => ({ record: { name: 'CLASH', p, q, bell: turn, ...(engagements === undefined ? {} : { engagements }) } });
const state = (o = {}) => ({ nowBell: 49, chain: { now: () => 0 }, holdings: [VILLAGE], incoming: [], chronicle: [], marches: [march('awaitingSeed')], ...o });
/** The page's ticks: each state is compared with the snapshot before it, as app.mjs tickFeed does. `tick.snap()`: the last snapshot. */
const ticker = first => { let prev = FEED.snapshot(first); const tick = FS => { const snap = FEED.snapshot(FS, undefined, prev), out = FEED.diffFeed(prev, snap); prev = snap; return out; }; tick.snap = () => prev; return tick; };
const ids = items => items.map(x => x.id);
/** A line as these tests compare it: its id, its kind, and what it offers — 'battle' (staged), 'fight' (offered, not staged) or nothing. */
const shape = items => items.map(x => [x.id, x.kind, x.battle ? 'battle' : x.fight ? 'fight' : null]);
/** One reading of the chronicle, as controller.mjs refreshChronicle leaves it: a new object every time; `ok` when it came. */
const reading = (ok = true) => ({ ok, code: ok ? null : 'network', pages: ok ? 1 : 0 });
const QUIET = /に着きました。戦いはありませんでした（ターン 47 の到着）$/, CLASH = /の衝突が決着しました（ターン 47 の到着）$/;
const T47 = { p: 2, q: 0, bell: 47 };

test('a march seen resolved is told at that look, by the summary of its turn that its own reading carries: a battle, once; its record, read afterwards, is not a second notice', () => {
  const R0 = reading(), R1 = reading(), R2 = reading();
  const tick = ticker(state({ chronicleRead: R0 }));
  // (the marches are read, the chronicle is not yet, and the page paints: the S1 sample world at 192.67 s)
  const told = tick(state({ chronicleRead: R0, marches: [resolved(1)] }));
  assert.deepEqual(shape(told), [['rs:4248', 'battle', 'battle']], 'told now: the chronicle\'s record is not waited for');
  assert.deepEqual(told[0].battle, T47);
  assert.deepEqual([told[0].p, told[0].q, told[0].tile, told[0].bell], [2, 0, 9, 49], 'in its province, on the tile it came to, stamped with the turn it is told in');
  assert.match(told[0].text, CLASH);
  // (the chronicle of the same refresh, a twentieth of a second later: province 2,0, turn 47, one engagement)
  const after = state({ chronicleRead: R1, marches: [resolved(1)], chronicle: [clash(47, 1)] });
  assert.deepEqual(tick(after), [], 'the record of the same battle is not a second notice');
  assert.deepEqual(tick(after), []);
  assert.deepEqual(tick({ ...after, chronicleRead: R2 }), [], 'nor at the readings that follow');
  // three engagements are one battle as well; the summary's count is not the number of lines
  const tick3 = ticker(state({ chronicleRead: R0 }));
  assert.deepEqual(shape(tick3(state({ chronicleRead: R0, marches: [resolved(3)] }))), [['rs:4248', 'battle', 'battle']]);
});

test('an arrival nobody met is told as an arrival at that look: no clash, no battle to stage; the record that says so is not a second line', () => {
  const R0 = reading(), R1 = reading();
  const tick = ticker(state({ chronicleRead: R0 }));
  const told = tick(state({ chronicleRead: R0, marches: [resolved(0)] }));
  assert.deepEqual(shape(told), [['rs:4248', 'march', null]], 'not a battle, nothing to stage or to watch');
  assert.equal(told[0].tile, 9);
  assert.match(told[0].text, QUIET);
  assert.doesNotMatch(told[0].text, /衝突/);
  assert.deepEqual(tick(state({ chronicleRead: R1, marches: [resolved(0)], chronicle: [clash(47, 0)] })), [], 'the record\'s own quiet line is not added to the march\'s');
});

test('what is known of the turn: the summary of the arrival turn first, else the record; a summary of another turn, or one without a count, says nothing', () => {
  const R0 = reading(), R1 = reading();
  const one = (m, chronicle = []) => { const tick = ticker(state({ chronicleRead: R0, chronicle })); return tick(state({ chronicleRead: R1, marches: [m], chronicle })); };
  // the march's own reading is the first word (on the chain the two cannot differ: one instruction writes both)
  assert.deepEqual(shape(one(resolved(0), [clash(47, 1)])), [['rs:4248', 'march', null]], 'the summary says nobody fought');
  assert.deepEqual(shape(one(resolved(2), [clash(47, 0)])), [['rs:4248', 'battle', 'battle']], 'the summary says a fight');
  // a summary of another turn (the arrival turn was passed over; or the envelope was read before the resolve) is not the turn's word: the record is
  assert.deepEqual(shape(one(passedOver(), [clash(47, 0)])), [['rs:4248', 'march', null]], 'by the record: nobody fought');
  assert.deepEqual(shape(one(passedOver(), [clash(47, 1)])), [['rs:4248', 'battle', 'battle']], 'by the record: a fight');
  assert.deepEqual(shape(one(march('resolved', { env: env(46, 0) }), [clash(47, 1)])), [['rs:4248', 'battle', 'battle']], 'turn 46\'s "nobody fought" is not turn 47\'s');
  assert.deepEqual(shape(one(march('resolved', { env: env(48, 0) }), [clash(47, 1)])), [['rs:4248', 'battle', 'battle']], 'nor is turn 48\'s');
  // a summary of the turn that carries no count says nothing either
  assert.deepEqual(shape(one(march('resolved', { env: env(47, undefined) }), [clash(47, 0)])), [['rs:4248', 'march', null]]);
  assert.deepEqual(shape(one(march('resolved', { env: { bell: 47, province: {} } }), [clash(47, 0)])), [['rs:4248', 'march', null]], 'a Province without a summary');
  // a record of another province or turn is not the march's
  assert.deepEqual(one(passedOver(), [clash(46, 0), clash(48, 0), clash(47, 0, 5, 1)]).filter(x => x.id.startsWith('rs:')), [], 'nothing is known of 2,0 turn 47: it waits');
  // the march's own reading is the first word across looks as well: what the record said while the march waited for
  // its own reading gives way to the summary when that comes
  const tick = ticker(state({ chronicleRead: R0 }));
  assert.deepEqual(tick(state({ chronicleRead: R1, chronicle: [clash(47, 0)] })), [], 'the record first (it says nobody fought): the march waits for its own reading');
  assert.deepEqual(shape(tick(state({ chronicleRead: R1, marches: [resolved(2)], chronicle: [clash(47, 0)] }))), [['rs:4248', 'battle', 'battle']], 'by the summary');
  // the snapshot says what it knew
  const snap = (m, chronicle = []) => FEED.snapshot(state({ chronicleRead: R1, marches: [m], chronicle }), undefined, FEED.snapshot(state({ chronicleRead: R0 }))).marches.get('4248');
  assert.equal(snap(resolved(0)).eng, 0);
  assert.equal(snap(resolved(4)).eng, 4);
  assert.equal(snap(passedOver(), [clash(47, 2)]).eng, 2);
  assert.equal(snap(passedOver()).eng, undefined);
  assert.equal('eng' in snap(passedOver()), false);
});

test('nothing known of the turn (no summary of it, no record): the line waits AWAIT_RECORD_READS readings that came, and is then made as a clash, as before', () => {
  assert.equal(FEED.AWAIT_RECORD_READS, 2);
  const R0 = reading(), R1 = reading(), R2 = reading(), R3 = reading();
  const tick = ticker(state({ chronicleRead: R0 }));
  const at = r => state({ chronicleRead: r, marches: [passedOver()] });
  assert.deepEqual(tick(at(R0)), [], 'seen resolved, nothing known: waits');
  assert.deepEqual(tick(at(R0)), [], 'the same reading: still waits');
  assert.deepEqual(tick(at(R1)), [], 'one reading has come without the record: still waits');
  // (the page compares once a second and after every painting: several times under one reading)
  assert.deepEqual(tick(at(R1)), [], 'the same reading looked at again is still one reading');
  assert.deepEqual(tick(at(R1)), [], 'and again');
  const told = tick(at(R2));
  assert.deepEqual(shape(told), [['rs:4248', 'battle', 'battle']], 'two readings without it: told, as a clash');
  assert.match(told[0].text, CLASH);
  assert.deepEqual(tick({ ...at(R3), chronicle: [clash(47, 1)] }), [], 'the record of that battle, read at last, is not a second notice');
  assert.deepEqual(tick({ ...at(R3), chronicle: [clash(47, 1)] }), []);
  // a march whose envelope was not read at all (a failed read; rereadMarchFacts reads the facts alone) waits alike
  const bare = ticker(state({ chronicleRead: R0 }));
  for (const r of [R0, R1]) assert.deepEqual(bare(state({ chronicleRead: r, marches: [march('resolved')] })), []);
  assert.deepEqual(shape(bare(state({ chronicleRead: R2, marches: [march('resolved')] }))), [['rs:4248', 'battle', 'battle']]);
  // counted in readings that came, never in turns: a page that reads no chronicle waits through the turns…
  const hidden = ticker(state({ chronicleRead: R0 }));
  assert.deepEqual(hidden(at(R0)), []);
  for (const turn of [50, 51, 53]) assert.deepEqual(hidden({ ...at(R0), nowBell: turn }), [], `turn ${turn}: no reading has come, nothing is told`);
  // …and a reading that did not come (the herald did not answer) is not counted
  for (let i = 0; i < 4; i++) assert.deepEqual(hidden({ ...at(reading(false)), nowBell: 53 }), [], 'a failed reading: still waits');
  assert.deepEqual(hidden({ ...at(reading()), nowBell: 53 }), [], 'the first reading that came');
  assert.deepEqual(hidden({ ...at(reading(false)), nowBell: 53 }), [], 'a failed one in between');
  const late = hidden({ ...at(reading()), nowBell: 53 });
  assert.deepEqual(late.map(x => [x.id, x.kind, x.bell]), [['rs:4248', 'battle', 53]], 'the second: told, stamped with the turn it is told in');
  // a wait may begin under a reading that did not come: it is not told at once for that
  const failed = ticker(state({ chronicleRead: R0 }));
  assert.deepEqual(failed(at(reading(false))), [], 'seen resolved while the herald does not answer: waits');
  assert.deepEqual(failed(at(reading())), [], 'one reading');
  assert.deepEqual(ids(failed(at(reading()))), ['rs:4248'], 'two');
});

test('while it waits, what becomes known ends the wait at once: the record, or the summary at a later reading of the march', () => {
  const R0 = reading(), R1 = reading(), R2 = reading();
  const waiting = () => { const tick = ticker(state({ chronicleRead: R0 })); assert.deepEqual(tick(state({ chronicleRead: R0, marches: [march('resolved')] })), []); return tick; };
  // the record, at the next reading (the order of rounds 1 and 2)
  assert.deepEqual(shape(waiting()(state({ chronicleRead: R1, marches: [march('resolved')], chronicle: [clash(47, 1)] }))), [['rs:4248', 'battle', 'battle']]);
  const quiet = waiting()(state({ chronicleRead: R1, marches: [march('resolved')], chronicle: [clash(47, 0)] }));
  assert.deepEqual(shape(quiet), [['rs:4248', 'march', null]], 'one line, by the record; the record\'s own quiet line is not added');
  assert.match(quiet[0].text, QUIET);
  // the march is read again and its envelope is there now (no chronicle reading has come in between)
  assert.deepEqual(shape(waiting()(state({ chronicleRead: R0, marches: [resolved(1)] }))), [['rs:4248', 'battle', 'battle']]);
  assert.deepEqual(shape(waiting()(state({ chronicleRead: R0, marches: [resolved(0)] }))), [['rs:4248', 'march', null]]);
  // and each is told once
  const tick = waiting();
  assert.equal(tick(state({ chronicleRead: R0, marches: [resolved(0)] })).length, 1);
  assert.deepEqual(tick(state({ chronicleRead: R1, marches: [resolved(0)], chronicle: [clash(47, 0)] })), []);
  assert.deepEqual(tick(state({ chronicleRead: R2, marches: [resolved(0)], chronicle: [clash(47, 0)] })), []);
});

test('a line made without knowing, as a clash, is followed by one line when what is known at last says that nobody fought — by the record, or by the summary', () => {
  const R0 = reading(), R1 = reading(), R2 = reading(), R3 = reading(), R4 = reading();
  const blind = () => { const tick = ticker(state({ chronicleRead: R0 })); for (const r of [R0, R1]) assert.deepEqual(tick(state({ chronicleRead: r, marches: [march('resolved')] })), []); return [tick, tick(state({ chronicleRead: R2, marches: [march('resolved')] }))]; };
  const [tick, first] = blind();
  assert.deepEqual(shape(first), [['rs:4248', 'battle', 'battle']], 'two readings with nothing known: a clash decided');
  const quiet = state({ chronicleRead: R3, marches: [march('resolved')], chronicle: [clash(47, 0)] });
  const said = tick(quiet);
  assert.deepEqual(ids(said), ['rq:4248:47'], 'one line of its own (the arrival turn is in its id); the record\'s own quiet line is not added');
  assert.deepEqual([said[0].kind, said[0].battle, said[0].fight, said[0].quiet], ['march', undefined, undefined, undefined], 'no battle; raised as a notice, as the line it sets right was');
  assert.deepEqual([said[0].p, said[0].q, said[0].tile, said[0].bell], [2, 0, 9, 49]);
  assert.match(said[0].text, QUIET);
  assert.deepEqual(tick(quiet), [], 'said once');
  assert.deepEqual(tick({ ...quiet, chronicleRead: R4 }), [], 'and not at the next reading either');
  // the list keeps both lines (one line an id): the line that was said, and the one that sets it right, above it
  assert.deepEqual(ids(FEED.pushFeed(FEED.pushFeed([], first, 1000), said, 2000)), ['rq:4248:47', 'rs:4248']);
  // by the summary: the march is read again, with its envelope
  const [tick1] = blind();
  assert.deepEqual(ids(tick1(state({ chronicleRead: R2, marches: [resolved(0)] }))), ['rq:4248:47']);
  assert.deepEqual(tick1(state({ chronicleRead: R3, marches: [resolved(0)], chronicle: [clash(47, 0)] })), []);
  // what is known says there was a fight: the line that was told stands, nothing is added
  const [tick2] = blind();
  assert.deepEqual(tick2(state({ chronicleRead: R3, marches: [march('resolved')], chronicle: [clash(47, 1)] })), []);
  const [tick3] = blind();
  assert.deepEqual(tick3(state({ chronicleRead: R2, marches: [resolved(2)] })), []);
  assert.deepEqual(tick3(state({ chronicleRead: R3, marches: [resolved(2)], chronicle: [clash(47, 2)] })), []);
  // a state with no reading to count from does not wait: the line is made at once, and set right when the record says so
  const plain = ticker(state());
  assert.deepEqual(shape(plain(state({ marches: [march('resolved')] }))), [['rs:4248', 'battle', 'battle']]);
  assert.deepEqual(ids(plain(state({ marches: [march('resolved')], chronicle: [clash(47, 0)] }))), ['rq:4248:47']);
  const plain1 = ticker(state());
  plain1(state({ marches: [march('resolved')] }));
  assert.deepEqual(plain1(state({ marches: [march('resolved')], chronicle: [clash(47, 1)] })), [], 'the battle\'s record, read later: not a second notice');
});

test('a hidden page reads its marches alone: the line is made by the summary all the same, and the chronicle read when the page is shown again adds nothing — also when it no longer keeps the record', () => {
  const R0 = reading(), R1 = reading(), R2 = reading();
  const tick = ticker(state({ chronicleRead: R0 }));
  // hidden: the marches are read (the turn is resolved), the chronicle is not
  const told = tick(state({ chronicleRead: R0, nowBell: 49, marches: [resolved(0)] }));
  assert.deepEqual(told.map(x => [x.id, x.kind, x.bell]), [['rs:4248', 'march', 49]], 'told while hidden, as an arrival');
  for (const turn of [50, 51, 60]) assert.deepEqual(tick(state({ chronicleRead: R0, nowBell: turn, marches: [resolved(0)] })), [], `turn ${turn}: nothing more`);
  // shown again on a busy world: the page reads on, and turn 47 is not among the 400 records it keeps (controller.mjs: slice(-400))
  const kept = [clash(58, 0, 7, 3), clash(59, 1, 7, 3)];
  for (const r of [R1, R2, reading()]) assert.deepEqual(tick(state({ chronicleRead: r, nowBell: 60, marches: [resolved(0)], chronicle: kept })), [], 'no clash is made of it at the readings that follow');
  // the same with a fight: one battle, told while hidden; its record, read on return, is not a second one
  const tick1 = ticker(state({ chronicleRead: R0 }));
  assert.deepEqual(shape(tick1(state({ chronicleRead: R0, marches: [resolved(1)] }))), [['rs:4248', 'battle', 'battle']]);
  assert.deepEqual(tick1(state({ chronicleRead: R0, nowBell: 52, marches: [] })), [], 'settled and off the list, still hidden');
  assert.deepEqual(tick1(state({ chronicleRead: R1, nowBell: 52, marches: [], chronicle: [clash(47, 1)] })), [], 'the record of that battle, three turns later, the march long off the list');
  assert.deepEqual(tick1(state({ chronicleRead: R2, nowBell: 52, marches: [], chronicle: [clash(47, 1)] })), []);
});

test('the record read before the march is seen resolved waits for the march\'s own line: one line, the march\'s, when its facts follow', () => {
  const R0 = reading(), R1 = reading(), R2 = reading();
  // a battle
  const tick = ticker(state({ chronicleRead: R0 }));
  assert.deepEqual(tick(state({ chronicleRead: R1, chronicle: [clash(47, 1)] })), [], 'the record first: nothing yet (the march\'s facts do not say resolved)');
  assert.deepEqual([...tick.snap().held], ['2,0,47'], 'held');
  assert.equal(tick.snap().marches.get('4248').pipeline, 'awaitingSeed', 'the record alone does not resolve the march: it waits for its own reading');
  assert.deepEqual(tick.snap().marches.get('4248').wait, { read: R1, reads: 0, eng: 1 });
  assert.deepEqual(tick(state({ chronicleRead: R1, chronicle: [clash(47, 1)] })), [], 'still');
  const told = tick(state({ chronicleRead: R1, marches: [resolved(1)], chronicle: [clash(47, 1)] }));
  assert.deepEqual(shape(told), [['rs:4248', 'battle', 'battle']], 'the march\'s line, when the march is read resolved');
  assert.equal(tick.snap().held.size, 0);
  assert.deepEqual(tick(state({ chronicleRead: R2, marches: [resolved(1)], chronicle: [clash(47, 1)] })), [], 'and the record is never told as the province\'s own');
  // an arrival nobody fought
  const tick0 = ticker(state({ chronicleRead: R0 }));
  assert.deepEqual(tick0(state({ chronicleRead: R1, chronicle: [clash(47, 0)] })), []);
  const quiet = tick0(state({ chronicleRead: R2, marches: [resolved(0)], chronicle: [clash(47, 0)] }));
  assert.deepEqual(shape(quiet), [['rs:4248', 'march', null]], 'the march\'s own quiet line; the record\'s is not added');
  assert.match(quiet[0].text, QUIET);
  // without the summary the march's line is made by the record that is already read
  const tick1 = ticker(state({ chronicleRead: R0 }));
  assert.deepEqual(tick1(state({ chronicleRead: R1, chronicle: [clash(47, 1)] })), []);
  assert.deepEqual(shape(tick1(state({ chronicleRead: R1, marches: [march('resolved')], chronicle: [clash(47, 1)] }))), [['rs:4248', 'battle', 'battle']]);
  // a record of another turn of that province is no word of the march: told as the province's own, at once
  const tick2 = ticker(state({ chronicleRead: R0 }));
  assert.deepEqual(shape(tick2(state({ chronicleRead: R1, chronicle: [clash(46, 1)] }))), [['cl:2,0,46', 'battle', 'battle']]);
  assert.equal(tick2.snap().held.size, 0);
  // a march into another province does not hold the record of the viewer's own
  const tick3 = ticker(state({ chronicleRead: R0, marches: [march('awaitingSeed', { dest: AWAY })] }));
  assert.deepEqual(ids(tick3(state({ chronicleRead: R1, marches: [march('awaitingSeed', { dest: AWAY })], chronicle: [clash(47, 1)] }))), ['cl:2,0,47']);
  // a march whose turn is resolved already (its line is made) does not hold a record either: the record is its turn's own word
  const tick4 = ticker(state({ chronicleRead: R0 }));
  assert.equal(tick4(state({ chronicleRead: R0, marches: [resolved(1)] })).length, 1);
  assert.deepEqual(tick4(state({ chronicleRead: R1, marches: [resolved(1)], chronicle: [clash(47, 1)] })), []);
  assert.equal(tick4.snap().held.size, 0);
});

test('the march\'s own reading does not follow its turn\'s record: after AWAIT_RECORD_READS readings the march\'s line is made by the record — one line; the record is the province\'s own only when no march is left to tell of it', () => {
  const R = Array.from({ length: 8 }, () => reading());
  const log = [clash(47, 1)];
  // the march stays in the list and its facts never say resolved (its per-turn file does not load)
  const tick = ticker(state({ chronicleRead: R[0] }));
  const at = (i, m = march('resolving')) => tick(state({ chronicleRead: R[i], marches: [m], chronicle: log }));
  assert.deepEqual(at(1), [], 'the reading that brought the record');
  assert.deepEqual(at(1), [], 'looked at again');
  assert.deepEqual(at(2), [], 'one more reading');
  assert.deepEqual(at(2), [], 'looked at again: still one');
  assert.deepEqual(tick(state({ chronicleRead: reading(false), marches: [march('resolving')], chronicle: log })), [], 'a reading that did not come is not counted');
  assert.deepEqual([tick.snap().marches.get('4248').wait.reads, tick.snap().marches.get('4248').pipeline, [...tick.snap().held]], [1, 'resolving', ['2,0,47']], 'as its facts say, meanwhile; the record still held');
  const told = at(3);
  assert.deepEqual(shape(told), [['rs:4248', 'battle', 'battle']], 'the second: the march\'s line, by the record');
  assert.deepEqual([told[0].battle, told[0].tile], [T47, 9]);
  assert.equal(tick.snap().held.size, 0);
  assert.deepEqual(at(4), []);
  assert.deepEqual(at(5, resolved(1)), [], 'the march\'s facts come at last: not news');
  assert.deepEqual(at(6, resolved(1)), []);
  // a hidden page (no reading comes) goes on waiting
  const hidden = ticker(state({ chronicleRead: R[0] }));
  for (const turn of [49, 50, 53]) assert.deepEqual(hidden(state({ chronicleRead: R[1], nowBell: turn, marches: [march('resolving')], chronicle: log })), []);
  // an arrival nobody fought: the march's quiet line, by the record
  const tick0 = ticker(state({ chronicleRead: R[0] }));
  for (const i of [1, 2]) assert.deepEqual(tick0(state({ chronicleRead: R[i], chronicle: [clash(47, 0)] })), []);
  const quiet = tick0(state({ chronicleRead: R[3], chronicle: [clash(47, 0)] }));
  assert.deepEqual(shape(quiet), [['rs:4248', 'march', null]]);
  assert.match(quiet[0].text, QUIET);
  // the wait keeps what it has known: the record is no longer among the records the page keeps when the readings have come
  const tick1 = ticker(state({ chronicleRead: R[0] }));
  assert.deepEqual(tick1(state({ chronicleRead: R[1], chronicle: [clash(47, 0)] })), []);
  assert.deepEqual(tick1(state({ chronicleRead: R[2], chronicle: [] })), []);
  assert.deepEqual(shape(tick1(state({ chronicleRead: R[3], chronicle: [] }))), [['rs:4248', 'march', null]], 'told as what the record said');
  // the march leaves the list while it waits for its own reading (another village's marches are listed): kept, and told by the record on its tile
  const tick2 = ticker(state({ chronicleRead: R[0] }));
  assert.deepEqual(tick2(state({ chronicleRead: R[1], chronicle: log })), []);
  assert.deepEqual(tick2(state({ chronicleRead: R[1], marches: [], chronicle: log })), [], 'off the list: the record is not told as the province\'s own while the march waits');
  assert.deepEqual([[...tick2.snap().kept.keys()], [...tick2.snap().held]], [['4248:47'], ['2,0,47']]);
  assert.deepEqual(tick2(state({ chronicleRead: R[2], marches: [], chronicle: log })), []);
  assert.deepEqual(tick2(state({ chronicleRead: R[3], marches: [], chronicle: log })).map(x => [x.id, x.kind, x.tile, x.battle]), [['rs:4248', 'battle', 9, T47]]);
  assert.deepEqual(tick2(state({ chronicleRead: R[4], marches: [], chronicle: log })), [], 'and never the province\'s own line');
  // no march is left to tell of it: one seen for the first time at the look of the record, and gone at the next (nothing was owed of it yet)
  const tick3 = ticker(state({ chronicleRead: R[0], marches: [] }));
  assert.deepEqual(tick3(state({ chronicleRead: R[1], marches: [march('awaitingSeed')], chronicle: log })), [], 'held: a march of the viewer\'s is on its way into that turn');
  const own = tick3(state({ chronicleRead: R[1], marches: [], chronicle: log }));
  assert.deepEqual(shape(own), [['cl:2,0,47', 'battle', 'battle']], 'the province\'s own line');
  assert.deepEqual(own[0].battle, T47);
  assert.deepEqual(tick3(state({ chronicleRead: R[2], marches: [], chronicle: log })), [], 'once');
  const tick4 = ticker(state({ chronicleRead: R[0], marches: [] }));
  tick4(state({ chronicleRead: R[1], marches: [march('awaitingSeed')], chronicle: [clash(47, 0)] }));
  assert.deepEqual(tick4(state({ chronicleRead: R[1], marches: [], chronicle: [clash(47, 0)] })).map(x => [x.id, x.kind, x.quiet]), [['cl:2,0,47', 'march', true]], 'a quiet one: kept in the list, not raised');
  // a state with no reading to count from does not wait: the march's line is made at once, by the record
  const plain = ticker(state());
  assert.deepEqual(shape(plain(state({ chronicle: log }))), [['rs:4248', 'battle', 'battle']]);
  assert.deepEqual(plain(state({ marches: [march('resolved')], chronicle: log })), []);
  // a march into a province where the viewer has no village waits for its own reading alike, and is told by that province's record
  const far = march('resolving', { dest: AWAY }), rec = [clash(47, 1, 5, 1)];
  const tick5 = ticker(state({ chronicleRead: R[0], marches: [far] }));
  for (const i of [1, 2]) assert.deepEqual(tick5(state({ chronicleRead: R[i], marches: [far], chronicle: rec })), []);
  const away = tick5(state({ chronicleRead: R[3], marches: [far], chronicle: rec }));
  assert.deepEqual(away.map(x => [x.id, x.kind, x.battle, x.tile]), [['rs:4248', 'battle', { p: 5, q: 1, bell: 47 }, 7]]);
});

test('one turn of one province is staged once: two hosts of the viewer\'s that arrive there in the same turn are two lines and one battle', () => {
  const R0 = reading(), R1 = reading(), R2 = reading();
  const second = (pipeline, o = {}) => march(pipeline, { entry: { host: '4249', arriveBell: 47 }, dest: { p: 2, q: 0, tile: 12 }, ...o });
  const both = () => ticker(state({ chronicleRead: R0, marches: [march('awaitingSeed'), second('awaitingSeed')] }));
  // resolved at the same look
  const tick = both();
  const told = tick(state({ chronicleRead: R0, marches: [resolved(1), second('resolved', { env: env(47, 1) })] }));
  assert.deepEqual(shape(told), [['rs:4248', 'battle', 'battle'], ['rs:4249', 'battle', 'fight']], 'the first line stages the battle; the second offers it');
  assert.deepEqual([told[1].fight, told[1].tile], [T47, 12], 'the same battle, on its own tile');
  assert.match(told[1].text, CLASH);
  assert.deepEqual(tick(state({ chronicleRead: R1, marches: [resolved(1), second('resolved', { env: env(47, 1) })], chronicle: [clash(47, 1)] })), [], 'and the record adds nothing');
  // resolved at different looks (the second march's envelope came a reading later)
  const tick1 = both();
  assert.deepEqual(shape(tick1(state({ chronicleRead: R0, marches: [resolved(1), second('awaitingSeed')] }))), [['rs:4248', 'battle', 'battle']]);
  assert.deepEqual(shape(tick1(state({ chronicleRead: R1, marches: [resolved(1), second('resolved', { env: env(47, 1) })], chronicle: [clash(47, 1)] }))), [['rs:4249', 'battle', 'fight']]);
  // …also when the first has left the list by then
  const tick2 = both();
  tick2(state({ chronicleRead: R0, marches: [resolved(1), second('awaitingSeed')] }));
  assert.deepEqual(tick2(state({ chronicleRead: R1, marches: [second('awaitingSeed')] })), []);
  assert.deepEqual(shape(tick2(state({ chronicleRead: R2, marches: [second('resolved', { env: env(47, 1) })] }))), [['rs:4249', 'battle', 'fight']]);
  // both by the record, after the wait of rounds 1 and 2 (no envelope): one staging as well
  const tick3 = both();
  assert.deepEqual(tick3(state({ chronicleRead: R0, marches: [march('resolved'), second('resolved')] })), []);
  assert.deepEqual(shape(tick3(state({ chronicleRead: R1, marches: [march('resolved'), second('resolved')], chronicle: [clash(47, 1)] }))), [['rs:4248', 'battle', 'battle'], ['rs:4249', 'battle', 'fight']]);
  // two arrivals nobody fought: two arrivals, nothing to stage
  const tick4 = both();
  assert.deepEqual(shape(tick4(state({ chronicleRead: R0, marches: [resolved(0), second('resolved', { env: env(47, 0) })] }))), [['rs:4248', 'march', null], ['rs:4249', 'march', null]]);
  // another turn, or another province, is another battle
  const next48 = { entry: { host: '4249', arriveBell: 48 }, dest: HOME }, far47 = { entry: { host: '4250', arriveBell: 47 }, dest: AWAY };
  const tick5 = ticker(state({ chronicleRead: R0, marches: [march('awaitingSeed'), march('awaitingSeed', next48), march('awaitingSeed', far47)] }));
  assert.deepEqual(shape(tick5(state({ chronicleRead: R0, marches: [resolved(1), march('resolved', { ...next48, env: env(48, 1) }), march('resolved', { ...far47, env: env(47, 1) })] }))),
    [['rs:4248', 'battle', 'battle'], ['rs:4249', 'battle', 'battle'], ['rs:4250', 'battle', 'battle']]);
  // a battle the province's own line has told of (no march of the viewer's was listed then) is not staged again by a march's line
  const tick6 = ticker(state({ chronicleRead: R0, marches: [] }));
  assert.deepEqual(shape(tick6(state({ chronicleRead: R1, marches: [], chronicle: [clash(47, 1)] }))), [['cl:2,0,47', 'battle', 'battle']]);
  assert.deepEqual(tick6(state({ chronicleRead: R1, marches: [march('awaitingSeed')], chronicle: [clash(47, 1)] })), [], 'the march comes into the list, its facts not read yet');
  assert.deepEqual(shape(tick6(state({ chronicleRead: R2, marches: [resolved(1)], chronicle: [clash(47, 1)] }))), [['rs:4248', 'battle', 'fight']]);
});

test('a march that leaves the page\'s list is remembered by host and turn while it was resolved or waits: its line is still made, on its tile, and never twice; the host\'s next march is another', () => {
  const WHO = { key: 'cluster|program|season|wallet-A', world: 'w1' }, R = Array.from({ length: 6 }, () => reading());
  const mine = o => state({ marchesRead: WHO, ...o });
  const far = (pipeline, o = {}) => march(pipeline, { dest: AWAY, ...o });
  // it waits (no envelope), leaves the list, and its record is read: one line, by the record, carrying the tile
  const tick = ticker(mine({ chronicleRead: R[0], marches: [far('awaitingSeed')] }));
  assert.deepEqual(tick(mine({ chronicleRead: R[0], marches: [far('resolved')] })), [], 'waits');
  assert.deepEqual(tick(mine({ chronicleRead: R[0], marches: [] })), [], 'settled and off the list: still waits');
  assert.deepEqual([...tick.snap().kept.keys()], ['4248:47']);
  const gone = mine({ chronicleRead: R[1], marches: [], chronicle: [clash(47, 0, 5, 1)] });
  const told = tick(gone);
  assert.deepEqual(shape(told), [['rs:4248', 'march', null]]);
  assert.deepEqual([told[0].p, told[0].q, told[0].tile], [5, 1, 7]);
  assert.equal(FEED.noticeTile(told[0], gone), 7, 'placed on the tile it came to, though the list no longer has the march');
  assert.deepEqual(tick(mine({ chronicleRead: R[2], marches: [], chronicle: [clash(47, 0, 5, 1)] })), [], 'and no more');
  assert.deepEqual([tick.snap().kept.get('4248:47').pipeline, tick.snap().kept.get('4248:47').told], ['resolved', 'quiet'], 'remembered as told');
  // …so that the list having it back — its per-turn file failing to load, then loading — is not news
  assert.deepEqual(tick(mine({ chronicleRead: R[3], marches: [far('awaitingSeed')], chronicle: [clash(47, 0, 5, 1)] })), []);
  assert.deepEqual([tick.snap().kept.size, tick.snap().marches.get('4248').pipeline], [0, 'resolved'], 'taken up from what was kept');
  assert.deepEqual(tick(mine({ chronicleRead: R[4], marches: [far('resolved', { env: env(47, 0) })], chronicle: [clash(47, 0, 5, 1)] })), [], 'not told twice');
  // without the record: after the readings, as a clash; then set right, though the march is long off the list
  const tick1 = ticker(mine({ chronicleRead: R[0], marches: [far('awaitingSeed')] }));
  tick1(mine({ chronicleRead: R[0], marches: [far('resolved')] }));
  assert.deepEqual(tick1(mine({ chronicleRead: R[1], marches: [] })), []);
  const blind = tick1(mine({ chronicleRead: R[2], marches: [] }));
  assert.deepEqual(shape(blind), [['rs:4248', 'battle', 'battle']]);
  assert.equal(blind[0].tile, 7);
  assert.deepEqual(tick1(mine({ chronicleRead: R[3], marches: [] })), [], 'kept: a second look is owed');
  assert.equal(tick1.snap().kept.get('4248:47').told, 'unread');
  const right = tick1(mine({ chronicleRead: R[4], marches: [], chronicle: [clash(47, 0, 5, 1)] }));
  assert.deepEqual(right.map(x => [x.id, x.tile]), [['rq:4248:47', 7]]);
  assert.deepEqual(tick1(mine({ chronicleRead: R[5], marches: [], chronicle: [clash(47, 0, 5, 1)] })), []);
  // the march comes back into the list (the player looks at that village again): the same march, under the same count
  const tick2 = ticker(mine({ chronicleRead: R[0], marches: [far('awaitingSeed')] }));
  tick2(mine({ chronicleRead: R[0], marches: [far('resolved')] }));
  assert.deepEqual(tick2(mine({ chronicleRead: R[1], marches: [] })), []);
  assert.deepEqual(tick2(mine({ chronicleRead: R[1], marches: [far('resolved')] })), [], 'back in the list: it still waits');
  assert.equal(tick2.snap().kept.size, 0);
  assert.equal(tick2.snap().marches.get('4248').wait.reads, 1, 'one reading counted, as before it left');
  assert.deepEqual(shape(tick2(mine({ chronicleRead: R[2], marches: [far('resolved')] }))), [['rs:4248', 'battle', 'battle']], 'the second reading');
  // …and one that was resolved by its summary when it came back is told by it
  const tick3 = ticker(mine({ chronicleRead: R[0], marches: [far('awaitingSeed')] }));
  tick3(mine({ chronicleRead: R[0], marches: [far('resolved')] }));
  tick3(mine({ chronicleRead: R[0], marches: [] }));
  assert.deepEqual(shape(tick3(mine({ chronicleRead: R[0], marches: [far('resolved', { env: env(47, 0) })] }))), [['rs:4248', 'march', null]]);
  // the same host marches again while the line of its last march waits: the last march is still told, the new one is its own
  const again = far('open', { entry: { host: '4248', arriveBell: 52 }, facts: { pipeline: 'open', slotPresent: false, settleReady: false } });
  const tick4 = ticker(mine({ chronicleRead: R[0], marches: [far('awaitingSeed')] }));
  tick4(mine({ chronicleRead: R[0], marches: [far('resolved')] }));
  assert.deepEqual(tick4(mine({ chronicleRead: R[0], nowBell: 50, marches: [again] })), []);
  assert.deepEqual([...tick4.snap().kept.keys()], ['4248:47']);
  assert.deepEqual([tick4.snap().marches.get('4248').bell, tick4.snap().marches.get('4248').pipeline, tick4.snap().marches.get('4248').wait], [52, 'open', undefined], 'the new march starts afresh');
  const old = tick4(mine({ chronicleRead: R[1], nowBell: 51, marches: [again], chronicle: [clash(47, 0, 5, 1)] }));
  assert.deepEqual(old.map(x => [x.id, x.kind]), [['rs:4248', 'march']], 'the march of turn 47, by its record');
  assert.match(old[0].text, QUIET);
  assert.deepEqual(tick4(mine({ chronicleRead: R[2], nowBell: 51, marches: [again], chronicle: [clash(47, 0, 5, 1)] })), []);
  const next = tick4(mine({ chronicleRead: R[2], nowBell: 54, marches: [{ ...again, facts: { pipeline: 'resolved', slotPresent: true, settleReady: false }, env: env(52, 1) }], chronicle: [clash(47, 0, 5, 1)] }));
  assert.deepEqual(next.map(x => [x.id, x.kind, x.battle]), [['rv:4248', 'march', undefined], ['rs:4248', 'battle', { p: 5, q: 1, bell: 52 }]], 'the march of turn 52');
  // the host marches again after a line made without knowing, into the viewer's own province; the record of the last march's turn is then read: set right, never told as the province's own
  const home52 = march('open', { entry: { host: '4248', arriveBell: 52 }, facts: { pipeline: 'open', slotPresent: false, settleReady: false } });
  const tick5 = ticker(mine({ chronicleRead: R[0] }));
  for (const r of [R[0], R[1]]) tick5(mine({ chronicleRead: r, marches: [march('resolved')] }));
  assert.deepEqual(shape(tick5(mine({ chronicleRead: R[2], marches: [march('resolved')] }))), [['rs:4248', 'battle', 'battle']]);
  assert.deepEqual(tick5(mine({ chronicleRead: R[3], nowBell: 50, marches: [home52] })), []);
  assert.deepEqual(ids(tick5(mine({ chronicleRead: R[4], nowBell: 50, marches: [home52], chronicle: [clash(47, 0)] }))), ['rq:4248:47']);
  const tick6 = ticker(mine({ chronicleRead: R[0] }));
  for (const r of [R[0], R[1], R[2]]) tick6(mine({ chronicleRead: r, marches: [march('resolved')] }));
  tick6(mine({ chronicleRead: R[3], nowBell: 50, marches: [home52] }));
  assert.deepEqual(tick6(mine({ chronicleRead: R[4], nowBell: 50, marches: [home52], chronicle: [clash(47, 1)] })), [], 'the record of that battle: not a second notice, no second staging');
  // a march told by its summary is remembered as well: back in the list with its file not loaded, then loaded, it is not told again
  const tick7 = ticker(mine({ chronicleRead: R[0] }));
  assert.equal(tick7(mine({ chronicleRead: R[0], marches: [resolved(1)] })).length, 1);
  assert.deepEqual(tick7(mine({ chronicleRead: R[0], marches: [] })), []);
  assert.deepEqual([...tick7.snap().kept.keys()], ['4248:47']);
  assert.deepEqual(tick7(mine({ chronicleRead: R[1], marches: [march('awaitingSeed')], chronicle: [clash(47, 1)] })), []);
  assert.deepEqual(tick7(mine({ chronicleRead: R[2], marches: [resolved(1)], chronicle: [clash(47, 1)] })), [], 'not told twice');
  // so is one that was resolved when the page first saw it (it was never told, and is not told later)
  const tick8 = ticker(mine({ chronicleRead: R[0], marches: [resolved(1)] }));
  assert.deepEqual(tick8(mine({ chronicleRead: R[0], marches: [] })), []);
  assert.deepEqual(tick8(mine({ chronicleRead: R[1], marches: [march('awaitingSeed')] })), []);
  assert.deepEqual(tick8(mine({ chronicleRead: R[2], marches: [resolved(1)] })), []);
  // a march that leaves the list before it was seen resolved, with nothing known of its turn, is forgotten: back in the list it is seen for the first time
  const tick9 = ticker(mine({ chronicleRead: R[0] }));
  assert.deepEqual(tick9(mine({ chronicleRead: R[0], marches: [] })), []);
  assert.equal(tick9.snap().kept.size, 0);
  assert.deepEqual(tick9(mine({ chronicleRead: R[1], marches: [resolved(1)] })), [], 'resolved when it is seen again: not news (as ever)');
  // the oldest are forgotten first: KEPT_MAX marches are remembered
  assert.equal(FEED.KEPT_MAX, 64);
  const many = n => Array.from({ length: n }, (_, i) => march('resolved', { entry: { host: String(5000 + i), arriveBell: 47 }, env: env(47, 0) }));
  const tick10 = ticker(mine({ chronicleRead: R[0], marches: many(66).map(m => ({ ...m, facts: { ...m.facts, pipeline: 'awaitingSeed' }, env: undefined })) }));
  assert.equal(tick10(mine({ chronicleRead: R[0], marches: many(66) })).length, 66);
  assert.deepEqual(tick10(mine({ chronicleRead: R[0], marches: [] })), []);
  assert.deepEqual([tick10.snap().kept.size, tick10.snap().kept.has('5000:47'), tick10.snap().kept.has('5001:47'), tick10.snap().kept.has('5002:47'), tick10.snap().kept.has('5065:47')], [64, false, false, true, true]);
  assert.deepEqual(tick10(mine({ chronicleRead: R[1], marches: [] })), []);
  assert.equal(tick10.snap().kept.size, 64, 'and stay so');
});

test('a march\'s destination is the one last named for it: a look whose list names none does not end the wait, and a march never given one is told nothing of', () => {
  const R = Array.from({ length: 5 }, () => reading());
  // (a march as controller.mjs readMarches lists a transit this device's book has no entry for — in local play, every
  // march —: `dest: lf?.dest ?? t.dest` and `pipeline: lf?.pipeline ?? null` when that turn's region record was not read)
  const loose = (pipeline, dest, o = {}) => ({ entry: null, transit: { slot: 0, state: 2, hostId: 4248n, arriveBell: 47 }, dest, facts: { nowBell: 49, pipeline, slotPresent: !!pipeline, settleReady: false }, ...o });
  const tick = ticker(state({ chronicleRead: R[0], marches: [loose('awaitingSeed', AWAY)] }));
  assert.deepEqual(tick(state({ chronicleRead: R[0], marches: [loose('resolved', AWAY)] })), [], 'resolved, nothing known: waits');
  assert.deepEqual(tick(state({ chronicleRead: R[1], marches: [loose(null, null)] })), [], 'the turn\'s facts did not come: no destination, no stage');
  assert.deepEqual(tick.snap().marches.get('4248').dest, AWAY, 'the destination it had is kept');
  assert.equal(tick.snap().marches.get('4248').wait.reads, 1, 'and the wait goes on');
  const told = tick(state({ chronicleRead: R[2], marches: [loose('resolved', AWAY)], chronicle: [clash(47, 1, 5, 1)] }));
  assert.deepEqual(shape(told), [['rs:4248', 'battle', 'battle']]);
  assert.deepEqual([told[0].p, told[0].q, told[0].tile], [5, 1, 7]);
  // the line is made also at the very look that names no destination, when the readings have come
  const tick1 = ticker(state({ chronicleRead: R[0], marches: [loose('awaitingSeed', AWAY)] }));
  tick1(state({ chronicleRead: R[0], marches: [loose('resolved', AWAY)] }));
  tick1(state({ chronicleRead: R[1], marches: [loose(null, null)] }));
  assert.deepEqual(tick1(state({ chronicleRead: R[2], marches: [loose(null, null)] })).map(x => [x.id, x.p, x.q, x.tile]), [['rs:4248', 5, 1, 7]]);
  // a destination without a tile (a gathered transit names the province alone): the line has no tile of its own
  const tick2 = ticker(state({ chronicleRead: R[0], marches: [loose('awaitingSeed', { p: 5, q: 1 })] }));
  const bare = tick2(state({ chronicleRead: R[0], marches: [loose('resolved', { p: 5, q: 1 }, { env: env(47, 1) })] }));
  assert.deepEqual(shape(bare), [['rs:4248', 'battle', 'battle']]);
  assert.equal('tile' in bare[0], false);
  // never named: resolved, and nothing can be told; named at a later look: told then
  const tick3 = ticker(state({ chronicleRead: R[0], marches: [loose('awaitingSeed', null)] }));
  assert.deepEqual(tick3(state({ chronicleRead: R[0], marches: [loose('resolved', null, { env: env(47, 1) })] })), []);
  assert.equal(tick3.snap().marches.get('4248').pipeline, 'awaitingSeed', 'it stays as it was');
  assert.deepEqual(tick3(state({ chronicleRead: R[1], marches: [loose('resolved', null, { env: env(47, 1) })] })), []);
  assert.deepEqual(shape(tick3(state({ chronicleRead: R[2], marches: [loose('resolved', AWAY, { env: env(47, 1) })] }))), [['rs:4248', 'battle', 'battle']]);
  // the host's next march, first seen resolved with no destination named, while its last march was left unresolved in the list: nothing is made of it
  const tick4 = ticker(state({ chronicleRead: R[0] }));
  assert.deepEqual(tick4(state({ chronicleRead: R[1], nowBell: 54, marches: [{ entry: { host: '4248', arriveBell: 52 }, dest: null, facts: { pipeline: 'resolved', slotPresent: true, settleReady: false }, env: env(52, 1) }] })), []);
});

test('what is remembered belongs to the viewer and world the marches were read for: nothing kept, held or said is carried to another wallet or another pinned world', () => {
  const A = { key: 'cluster|program|season|wallet-A', world: 'w1' }, B = { key: 'cluster|program|season|wallet-B', world: 'w1' }, R = Array.from({ length: 6 }, () => reading());
  const of = (who, o) => state({ marchesRead: who, ...o });
  // another wallet (the list is emptied and marked not read, then read for the new viewer): the former viewer's waiting line is not this one's
  const tick = ticker(of(A, { chronicleRead: R[0] }));
  assert.deepEqual(tick(of(A, { chronicleRead: R[0], marches: [march('resolved')] })), [], 'waits');
  assert.deepEqual(tick(state({ marchesRead: null, chronicleRead: R[0], marches: [] })), []);
  assert.equal(tick.snap().kept.size, 0, 'not kept');
  for (const r of [R[1], R[2], R[3]]) assert.deepEqual(tick(of(B, { chronicleRead: r, marches: [] })).filter(x => /^r[sq]:/.test(x.id)), [], 'no line of the former viewer\'s march');
  // the same wallet in another pinned world, with no look in between
  const tick1 = ticker(of(A, { chronicleRead: R[0] }));
  tick1(of(A, { chronicleRead: R[0], marches: [march('resolved')] }));
  for (const r of [R[1], R[2], R[3]]) assert.deepEqual(tick1(of({ ...A, world: 'w2' }, { chronicleRead: r, marches: [] })).filter(x => /^r[sq]:/.test(x.id)), []);
  // a held record is not carried either: in the other world it is the chronicle's affair, as ever
  const tick2 = ticker(of(A, { chronicleRead: R[0] }));
  assert.deepEqual(tick2(of(A, { chronicleRead: R[1], chronicle: [clash(47, 1)] })), []);
  assert.equal(tick2.snap().held.size, 1);
  assert.deepEqual(tick2(of(B, { chronicleRead: R[1], marches: [], chronicle: [clash(47, 1)] })), []);
  assert.equal(tick2.snap().held.size, 0);
  // what a line has told of is not carried: the same turn of the same province in another world is another battle
  const tick3 = ticker(of(A, { chronicleRead: R[0] }));
  assert.deepEqual(shape(tick3(of(A, { chronicleRead: R[0], marches: [resolved(1)] }))), [['rs:4248', 'battle', 'battle']]);
  assert.deepEqual([...tick3.snap().said], ['2,0,47']);
  const W2 = { ...A, world: 'w2' }, m2 = o => march('awaitingSeed', { entry: { host: '4300', arriveBell: 47 }, ...o });
  assert.deepEqual(tick3(of(W2, { chronicleRead: R[1], marches: [m2()] })), []);
  assert.equal(tick3.snap().said.size, 0);
  assert.deepEqual(shape(tick3(of(W2, { chronicleRead: R[1], marches: [m2({ facts: { pipeline: 'resolved', slotPresent: true, settleReady: false }, env: env(47, 1) })] }))), [['rs:4300', 'battle', 'battle']], 'staged: this world has not seen it');
  // another world is pinned: its marches are read (controller.mjs refresh) before the chronicle of the world before is
  // forgotten (refreshChronicle), the page compares in between, and the old chronicle holds a record of the same
  // province and turn — the new world's march is told when ITS turn is resolved
  const old = [clash(47, 1, 5, 1)], away = (pipeline, o = {}) => march(pipeline, { dest: AWAY, ...o });
  const WA = { key: 'cluster|program|season-A|wallet', world: 'world-A' }, WB = { key: 'cluster|program|season-B|wallet', world: 'world-B' };
  const tick4 = ticker(of(WA, { chronicleRead: R[0], marches: [], chronicle: old }));
  assert.deepEqual(tick4(state({ marchesRead: null, chronicleRead: R[0], marches: [], chronicle: old })), []);
  assert.deepEqual(tick4(of(WB, { chronicleRead: R[0], marches: [away('awaitingSeed')], chronicle: old })), []);
  assert.equal(tick4.snap().marches.get('4248').pipeline, 'awaitingSeed', 'the old world\'s record does not resolve it');
  assert.deepEqual(tick4(of(WB, { chronicleRead: R[1], marches: [away('awaitingSeed')], chronicle: [] })), []);
  assert.deepEqual(shape(tick4(of(WB, { chronicleRead: R[1], marches: [away('resolved', { env: env(47, 1) })], chronicle: [] }))), [['rs:4248', 'battle', 'battle']]);
  assert.deepEqual(tick4(of(WB, { chronicleRead: R[2], marches: [away('resolved', { env: env(47, 1) })], chronicle: [clash(47, 1, 5, 1)] })), []);
  // a march remembered in one world is not the same host's march of that turn in another: there it is seen for the first time, and told when its turn is resolved
  const tick5 = ticker(of(A, { chronicleRead: R[0] }));
  assert.equal(tick5(of(A, { chronicleRead: R[0], marches: [resolved(1)] })).length, 1);
  assert.deepEqual(tick5(of(A, { chronicleRead: R[0], marches: [] })), []);
  assert.deepEqual([...tick5.snap().kept.keys()], ['4248:47']);
  assert.deepEqual(tick5(of(W2, { chronicleRead: R[1], marches: [march('awaitingSeed')] })), []);
  assert.deepEqual([tick5.snap().kept.size, tick5.snap().marches.get('4248').pipeline], [0, 'awaitingSeed']);
  assert.deepEqual(shape(tick5(of(W2, { chronicleRead: R[1], marches: [resolved(1)] }))), [['rs:4248', 'battle', 'battle']]);
  // what the other world was told of is not this world's at the very look of the change either: its record of that turn is its own news…
  const tick6 = ticker(of(A, { chronicleRead: R[0] }));
  tick6(of(A, { chronicleRead: R[0], marches: [resolved(1)] }));
  assert.deepEqual(shape(tick6(of(W2, { chronicleRead: R[1], marches: [], chronicle: [clash(47, 1)] }))), [['cl:2,0,47', 'battle', 'battle']]);
  // …and a line made at that look (the lists are compared as ever: the same host id, the same turn) stages its battle
  const second = (pipeline, o = {}) => march(pipeline, { entry: { host: '4249', arriveBell: 47 }, dest: { p: 2, q: 0, tile: 12 }, ...o });
  const tick7 = ticker(of(A, { chronicleRead: R[0], marches: [march('awaitingSeed'), second('awaitingSeed')] }));
  assert.equal(tick7(of(A, { chronicleRead: R[0], marches: [resolved(1), second('awaitingSeed')] })).length, 1);
  assert.deepEqual(shape(tick7(of(W2, { chronicleRead: R[1], marches: [second('resolved', { env: env(47, 1) })] }))), [['rs:4249', 'battle', 'battle']]);
});

test('a march the page sees for the first time is as its facts say: resolved already, it is not news — and a march it has seen before is told when its facts say resolved, whatever was read meanwhile', () => {
  const R = Array.from({ length: 5 }, () => reading());
  // resolved when the page first looked: never told; its record, read later, is the only word of it
  const late = ticker(state({ chronicleRead: R[0], marches: [resolved(1)] }));
  assert.deepEqual(late(state({ chronicleRead: R[0], marches: [resolved(1)] })), []);
  assert.equal(late.snap().marches.get('4248').told, undefined, 'it is not said to have been told');
  assert.deepEqual(shape(late(state({ chronicleRead: R[1], marches: [resolved(1)], chronicle: [clash(47, 1)] }))), [['cl:2,0,47', 'battle', 'battle']], 'not hidden: nothing was told of it before');
  // a march that comes into the list resolved (the player looks at another village) is not news either
  const tick = ticker(state({ chronicleRead: R[0], marches: [] }));
  assert.deepEqual(tick(state({ chronicleRead: R[0], marches: [resolved(1)] })), []);
  // first seen while its record is already read (the page was opened between the herald's record and its per-turn
  // file), its facts not resolved: it is told when they are, and its battle is staged — nothing has told of it
  const tick1 = ticker(state({ chronicleRead: R[0], marches: [march('awaitingSeed')], chronicle: [clash(47, 1)] }));
  assert.deepEqual(tick1(state({ chronicleRead: R[1], marches: [march('awaitingSeed')], chronicle: [clash(47, 1)] })), []);
  assert.deepEqual(shape(tick1(state({ chronicleRead: R[1], marches: [resolved(1)], chronicle: [clash(47, 1)] }))), [['rs:4248', 'battle', 'battle']]);
  // off the list at the look its record is read (another village's marches are listed), back before its facts say resolved
  const away = (pipeline, o = {}) => march(pipeline, { dest: AWAY, ...o }), rec = [clash(47, 1, 5, 1)];
  const tick2 = ticker(state({ chronicleRead: R[0], marches: [away('awaitingSeed')] }));
  assert.deepEqual(tick2(state({ chronicleRead: R[1], marches: [], chronicle: rec })), []);
  assert.deepEqual(tick2(state({ chronicleRead: R[2], marches: [away('awaitingSeed')], chronicle: rec })), [], 'back in the list, not resolved yet');
  assert.deepEqual(shape(tick2(state({ chronicleRead: R[3], marches: [away('resolved')], chronicle: rec }))), [['rs:4248', 'battle', 'battle']], 'told when its facts say resolved (by the record: this look has no envelope)');
  // as ever: the host's next march, first seen resolved while its last march was left unresolved in the list, is told against it
  const tick3 = ticker(state({ chronicleRead: R[0] }));
  const next = tick3(state({ chronicleRead: R[1], nowBell: 54, marches: [march('resolved', { entry: { host: '4248', arriveBell: 52 }, env: env(52, 0) })] }));
  assert.deepEqual(next.map(x => [x.id, x.kind]), [['rs:4248', 'march']]);
  assert.match(next[0].text, /ターン 52 の到着）$/);
  // …by the turn of the march it is: its battle, its words, what it has told of — and the record of that turn, read in the same look or later, is not the province's own
  const m52 = march('resolved', { entry: { host: '4248', arriveBell: 52 }, env: env(52, 1) }), other52 = o => march('awaitingSeed', { entry: { host: '4249', arriveBell: 52 }, dest: { p: 2, q: 0, tile: 12 }, ...o });
  const tick4 = ticker(state({ chronicleRead: R[0], marches: [march('awaitingSeed'), other52()] }));
  const told = tick4(state({ chronicleRead: R[1], nowBell: 54, marches: [m52, other52({ facts: { pipeline: 'resolved', slotPresent: true, settleReady: false }, env: env(52, 1) })], chronicle: [clash(52, 1)] }));
  assert.deepEqual(told.map(x => [x.id, x.kind, x.battle, x.fight]), [['rs:4248', 'battle', { p: 2, q: 0, bell: 52 }, undefined], ['rs:4249', 'battle', undefined, { p: 2, q: 0, bell: 52 }]], 'one staging of turn 52; its record adds no line');
  assert.match(told[0].text, /の衝突が決着しました（ターン 52 の到着）$/);
  assert.deepEqual([...tick4.snap().said], ['2,0,52']);
  assert.deepEqual(tick4(state({ chronicleRead: R[2], nowBell: 54, marches: [m52], chronicle: [clash(52, 1)] })), []);
  // (that one line alone, with the record of its turn read in the very look)
  const tick5 = ticker(state({ chronicleRead: R[0] }));
  assert.deepEqual(shape(tick5(state({ chronicleRead: R[1], nowBell: 54, marches: [m52], chronicle: [clash(52, 1)] }))), [['rs:4248', 'battle', 'battle']]);
});

test('what is not the resolution does not wait, and a resolution is told once whatever the march\'s facts say afterwards', () => {
  const R = Array.from({ length: 9 }, () => reading());
  // the seal's opening is told at the look that sees it, with the resolution or before it
  const sealed = march('revealing', { facts: { pipeline: 'revealing', slotPresent: false, settleReady: false } });
  const tick = ticker(state({ chronicleRead: R[0], marches: [sealed] }));
  assert.deepEqual(ids(tick(state({ chronicleRead: R[0], marches: [resolved(1)] }))), ['rv:4248', 'rs:4248'], 'the seal, then the battle, in one look');
  const tick0 = ticker(state({ chronicleRead: R[0], marches: [sealed] }));
  assert.deepEqual(ids(tick0(state({ chronicleRead: R[0], marches: [march('resolved')] }))), ['rv:4248'], 'the seal now; the resolution waits (nothing is known of the turn)');
  assert.deepEqual(ids(tick0(state({ chronicleRead: R[1], marches: [march('resolved')], chronicle: [clash(47, 2)] }))), ['rs:4248']);
  // told by the summary; then the per-turn file fails to load and loads again: not news
  const tick1 = ticker(state({ chronicleRead: R[0] }));
  assert.equal(tick1(state({ chronicleRead: R[1], marches: [resolved(1)] })).length, 1);
  for (const [i, m] of [[2, march('resolving')], [3, resolved(1)], [4, march('awaitingSeed')], [5, march(null)], [6, resolved(1)]]) assert.deepEqual(tick1(state({ chronicleRead: R[i], marches: [m] })), [], 'told once');
  // while it waits (nothing known), the wait goes on whatever its facts say next
  const tick2 = ticker(state({ chronicleRead: R[0] }));
  const at = (i, pipeline) => tick2(state({ chronicleRead: R[i], marches: [march(pipeline)] }));
  assert.deepEqual(at(1, 'resolved'), [], 'seen resolved: waits');
  assert.deepEqual(at(2, 'resolving'), [], 'the facts say otherwise: it was seen resolved, the wait goes on');
  assert.deepEqual(shape(at(3, 'resolved')), [['rs:4248', 'battle', 'battle']], 'two readings have come: told');
  for (const [i, p] of [[4, 'resolving'], [5, 'resolved'], [6, 'awaitingSeed'], [7, 'resolved']]) assert.deepEqual(at(i, p), [], 'told once');
  // …also when the facts never say "resolved" again after the first time
  const tick3 = ticker(state({ chronicleRead: R[0] }));
  assert.deepEqual(tick3(state({ chronicleRead: R[1], marches: [march('resolved')] })), []);
  assert.deepEqual(tick3(state({ chronicleRead: R[2], marches: [march('resolving')] })), []);
  assert.deepEqual(ids(tick3(state({ chronicleRead: R[3], marches: [march('resolving')] }))), ['rs:4248']);
  // a march not seen resolved does not wait, and is not told, however many readings come
  const tick4 = ticker(state({ chronicleRead: R[0] }));
  for (let i = 1; i < 6; i++) assert.deepEqual(tick4(state({ chronicleRead: R[i], marches: [march('resolving')] })), []);
  assert.equal(tick4.snap().marches.get('4248').wait, undefined);
  // a seal seen open stays open while the march waits: its slot's file failing to load, then loading, is not a second opening
  const tick5 = ticker(state({ chronicleRead: R[0], marches: [sealed] }));
  assert.deepEqual(ids(tick5(state({ chronicleRead: R[0], marches: [march('resolved')] }))), ['rv:4248'], 'opened; the resolution waits');
  assert.deepEqual(tick5(state({ chronicleRead: R[0], marches: [sealed] })), [], 'the slot is not read at this look');
  assert.equal(tick5.snap().marches.get('4248').revealed, true);
  assert.deepEqual(tick5(state({ chronicleRead: R[0], marches: [march('resolved')] })), [], 'read again: not opened again');
});

test('a clash that is no march\'s of the viewer\'s is told as before: the province\'s own line, a battle or a quiet arrival', () => {
  const R0 = reading(), R1 = reading(), R2 = reading();
  const tick = ticker(state({ chronicleRead: R0, marches: [] }));
  const fought = tick(state({ chronicleRead: R1, marches: [], chronicle: [clash(47, 1)] }));
  assert.deepEqual(shape(fought), [['cl:2,0,47', 'battle', 'battle']]);
  assert.deepEqual(fought[0].battle, T47);
  const quiet = tick(state({ chronicleRead: R1, marches: [], chronicle: [clash(47, 1), clash(48, 0)] }));
  assert.deepEqual(quiet.map(x => [x.id, x.kind, x.quiet]), [['cl:2,0,48', 'march', true]]);
  assert.deepEqual(tick(state({ chronicleRead: R2, marches: [], chronicle: [clash(47, 1), clash(48, 0)] })), [], 'each once');
  // a record of a province where the viewer has no village is nobody's line
  assert.deepEqual(tick(state({ chronicleRead: R2, marches: [], chronicle: [clash(47, 1), clash(48, 0), clash(48, 1, 5, 1)] })), []);
  // the viewer's march into another turn of the same province does not hide it, whether or not that march's line is made
  const other = ticker(state({ chronicleRead: R0 }));
  assert.equal(other(state({ chronicleRead: R0, marches: [resolved(1)] })).length, 1);
  assert.deepEqual(ids(other(state({ chronicleRead: R1, marches: [resolved(1)], chronicle: [clash(47, 1), clash(48, 3)] }))), ['cl:2,0,48'], 'turn 48 is not the march\'s turn');
  // as before the rounds: a quiet record of the province is not added beside a march's line of the same look in that province, of whatever turn
  const beside = ticker(state({ chronicleRead: R0 }));
  assert.deepEqual(ids(beside(state({ chronicleRead: R1, marches: [resolved(1)], chronicle: [clash(46, 0)] }))), ['rs:4248']);
  assert.deepEqual(beside(state({ chronicleRead: R2, marches: [resolved(1)], chronicle: [clash(46, 0)] })), [], 'and not later either');
  // a march into a province where the viewer has no village: no line of the province's own, with or without the record
  const away = ticker(state({ chronicleRead: R0, marches: [march('awaitingSeed', { dest: AWAY })] }));
  const told = away(state({ chronicleRead: R0, marches: [march('resolved', { dest: AWAY, env: env(47, 1) })] }));
  assert.deepEqual(shape(told), [['rs:4248', 'battle', 'battle']]);
  assert.deepEqual(told[0].battle, { p: 5, q: 1, bell: 47 });
  assert.deepEqual(away(state({ chronicleRead: R1, marches: [march('resolved', { dest: AWAY, env: env(47, 1) })], chronicle: [clash(47, 1, 5, 1), clash(47, 1)] })).map(x => x.id), ['cl:2,0,47'], 'the village\'s province has its own line for its own record of that turn');
});

test('the tile a notification is about: a line\'s own when it knows it, else the host\'s march in the list, else the viewer\'s village in that province', () => {
  const listed = { entry: { host: '4248', arriveBell: 52 }, dest: { p: 2, q: 0, tile: 17 } }, loose = { entry: null, transit: { hostId: 77n, arriveBell: 50 }, dest: { p: 5, q: 1, tile: 3 } };
  const FS = { marches: [listed, loose], holdings: [VILLAGE] };
  // a line that carries its tile: the battle told from its report, a march's resolution, the line that sets one right
  assert.equal(FEED.noticeTile({ id: 'cl:2,0,47', p: 2, q: 0, tile: 60 }, FS), 60);
  assert.equal(FEED.noticeTile({ id: 'rs:4248', p: 2, q: 0, tile: 9 }, FS), 9, 'the tile it came to — not the host\'s next march\'s (17)');
  assert.equal(FEED.noticeTile({ id: 'rq:4248:47', p: 2, q: 0, tile: 9 }, FS), 9);
  assert.equal(FEED.noticeTile({ id: 'rs:9999', p: 5, q: 1, tile: 7 }, FS), 7, 'a march that has left the list');
  assert.equal(FEED.noticeTile({ id: 'rs:9999', p: 5, q: 1, tile: 7 }, {}), 7, 'whatever the page holds');
  // other lines, and a march's line without a tile, are placed as before: by the host's march in the list, when it lies in the line's province
  assert.equal(FEED.noticeTile({ id: 'rv:4248', p: 2, q: 0, tile: 9 }, FS), 17, 'the seal\'s line does not carry its own');
  assert.equal(FEED.noticeTile({ id: 'rs:4248', p: 2, q: 0 }, FS), 17);
  assert.equal(FEED.noticeTile({ id: 'st:77', p: 5, q: 1 }, FS), 3, 'a transit the book has no entry for, by its host id');
  // else the viewer's village in that province, else null
  assert.equal(FEED.noticeTile({ id: 'rs:4248', p: 3, q: 3 }, FS), null, 'the march in the list goes elsewhere, and the viewer has no village there');
  assert.equal(FEED.noticeTile({ id: 'rs:9999', p: 2, q: 0 }, FS), 30, 'the village\'s tile');
  assert.equal(FEED.noticeTile({ id: 'in:44,2,0', p: 2, q: 0 }, FS), 30);
  assert.equal(FEED.noticeTile({ id: 'in:44,5,1', p: 5, q: 1 }, FS), null);
  assert.equal(FEED.noticeTile({ id: 'rs:9999', p: 2, q: 0, tile: null }, { marches: [] }), null);
  assert.equal(FEED.noticeTile({ p: 2, q: 0, tile: 9 }, FS), 30, 'a line without an id');
  // the village of that very province (not one that shares a coordinate with it), on whatever tile it stands — tile 0 too
  const two = { marches: [], holdings: [VILLAGE, { p: 7, q: 5, site: 1, tile: 0 }] };
  assert.equal(FEED.noticeTile({ id: 'in:44,7,5', p: 7, q: 5 }, two), 0);
  assert.equal(FEED.noticeTile({ id: 'in:44,7,0', p: 7, q: 0 }, two), null, 'the same p as one village, the same q as the other: neither\'s province');
  assert.equal(FEED.noticeTile({ id: 'in:44,3,5', p: 3, q: 5 }, two), null);
  // the lines diffFeed makes carry the tile: the battle, the arrival, the one that sets right (and the page places them by it)
  const R0 = reading(), tick = ticker(state({ chronicleRead: R0 }));
  const line = tick(state({ chronicleRead: R0, marches: [resolved(1)] }))[0];
  assert.equal(FEED.noticeTile(line, state({ marches: [] })), 9);
});

test('a line that is not the first to tell of a battle offers it — watch, report — as the first does; a quiet arrival offers the way there', () => {
  const view = x => [FEED.renderToast(x)].flat(Infinity).map(String).join('');
  const base = { id: 'rs:4249', kind: 'battle', bell: 49, p: 2, q: 0, tile: 12, text: 'x' };
  const first = view({ ...base, battle: T47 }), again = view({ ...base, fight: T47 });
  for (const html of [first, again]) {
    assert.match(html, /data-act="battle-play" data-p="2" data-q="0" data-bell="47"/);
    assert.match(html, /data-act="report-open" data-p="2" data-q="0" data-bell="47"/);
    assert.doesNotMatch(html, /data-act="feed-go"/);
  }
  assert.equal(first, again, 'the two cards read alike');
  const quiet = view({ id: 'rs:4248', kind: 'march', bell: 49, p: 2, q: 0, tile: 9, text: 'x' });
  assert.match(quiet, /data-act="feed-go" data-id="rs:4248"/);
  assert.doesNotMatch(quiet, /battle-play|report-open/);
});

test('what the snapshot keeps: what it knew of the turn, the march as it was while it waits, how its line was made, the marches off the list, what was told of, what is held', () => {
  const R0 = reading(), R1 = reading(), R2 = reading();
  const s0 = FEED.snapshot(state({ chronicleRead: R0 }));
  assert.deepEqual([s0.marches.get('4248').pipeline, s0.marches.get('4248').wait, s0.marches.get('4248').told, s0.marches.get('4248').eng], ['awaitingSeed', undefined, undefined, undefined]);
  assert.deepEqual([s0.kept.size, s0.said.size, s0.held.size], [0, 0, 0]);
  assert.equal(FEED.snapshot(state({ chronicleRead: R0, marches: [{ dest: HOME, facts: { pipeline: 'resolved', slotPresent: true, settleReady: false } }] })).marches.size, 0, 'a list item with no host is not a march the notices follow');
  // by the summary
  const s1 = FEED.snapshot(state({ chronicleRead: R0, marches: [resolved(1)] }), undefined, s0);
  assert.deepEqual([s1.marches.get('4248').pipeline, s1.marches.get('4248').told, s1.marches.get('4248').eng, s1.marches.get('4248').wait], ['resolved', 'fought', 1, undefined]);
  assert.deepEqual([...s1.said], ['2,0,47']);
  assert.equal(FEED.snapshot(state({ chronicleRead: R0, marches: [resolved(0)] }), undefined, s0).marches.get('4248').told, 'quiet');
  assert.equal(FEED.snapshot(state({ chronicleRead: R0, marches: [resolved(1)] }), undefined, s1).marches.get('4248').told, 'fought', 'stays');
  assert.deepEqual([...FEED.snapshot(state({ chronicleRead: R1, marches: [] }), undefined, s1).said], ['2,0,47'], 'what was told of stays when the march has left the list');
  // waiting, seen and not known: as it was; the wait keeps the reading it was last counted under, not the one it began with
  const w0 = FEED.snapshot(state({ chronicleRead: R0, marches: [march('resolved')] }), undefined, s0);
  assert.deepEqual([w0.marches.get('4248').pipeline, w0.marches.get('4248').told], ['awaitingSeed', undefined], 'as it was');
  assert.deepEqual(w0.marches.get('4248').wait, { read: R0, reads: 0, seen: true });
  assert.deepEqual([...w0.said], [], 'no line is made yet');
  const w1 = FEED.snapshot(state({ chronicleRead: R1, marches: [march('resolved')] }), undefined, w0);
  assert.deepEqual(w1.marches.get('4248').wait, { read: R1, reads: 1, seen: true });
  assert.deepEqual(FEED.snapshot(state({ chronicleRead: R1, marches: [march('resolved')] }), undefined, w1).marches.get('4248').wait, { read: R1, reads: 1, seen: true });
  // …and what it has seen stays with it when the facts say otherwise at the next look (the pipeline shown is the facts')
  const w2 = FEED.snapshot(state({ chronicleRead: R1, marches: [march('resolving')] }), undefined, w1);
  assert.deepEqual([w2.marches.get('4248').pipeline, w2.marches.get('4248').wait], ['resolving', { read: R1, reads: 1, seen: true }]);
  // waiting, known and not seen: as its facts say, with what is known
  const k0 = FEED.snapshot(state({ chronicleRead: R1, marches: [march('resolving')], chronicle: [clash(47, 0)] }), undefined, s0);
  assert.deepEqual([k0.marches.get('4248').pipeline, k0.marches.get('4248').wait, k0.marches.get('4248').eng], ['resolving', { read: R1, reads: 0, eng: 0 }, 0]);
  const k1 = FEED.snapshot(state({ chronicleRead: R2, marches: [march(null)], chronicle: [] }), undefined, k0);
  assert.deepEqual([k1.marches.get('4248').pipeline, k1.marches.get('4248').wait, k1.marches.get('4248').eng], ['resolving', { read: R2, reads: 1, eng: 0 }, undefined], 'facts not read: as it was; the record gone: what was known is kept');
  // without knowing (two readings): 'unread', until something is known
  const u = FEED.snapshot(state({ chronicleRead: R2, marches: [march('resolved')] }), undefined, w1);
  assert.deepEqual([u.marches.get('4248').pipeline, u.marches.get('4248').told, u.marches.get('4248').wait], ['resolved', 'unread', undefined]);
  assert.deepEqual([...u.said], ['2,0,47']);
  assert.equal(FEED.snapshot(state({ chronicleRead: R2, marches: [march('resolved')], chronicle: [clash(47, 1)] }), undefined, u).marches.get('4248').told, 'fought');
  assert.equal(FEED.snapshot(state({ chronicleRead: R2, marches: [resolved(0)] }), undefined, u).marches.get('4248').told, 'quiet');
  // off the list: kept under "host:turn", with its host, its destination, its name and what it was
  const gone = FEED.snapshot(state({ chronicleRead: R2, marches: [] }), undefined, { ...u, marches: new Map([['4248', { ...u.marches.get('4248'), destName: '野営地', revealed: true, settle: true, outcome: 'Stays' }]]) });
  assert.equal(gone.marches.has('4248'), false);
  assert.deepEqual([...gone.kept.keys()], ['4248:47']);
  assert.deepEqual(gone.kept.get('4248:47'), { pipeline: 'resolved', host: '4248', revealed: true, settle: true, dest: HOME, destName: '野営地', bell: 47, outcome: 'Stays', told: 'unread' });
  const named = FEED.diffFeed(gone, FEED.snapshot(state({ chronicleRead: R2, marches: [], chronicle: [clash(47, 0)] }), undefined, gone));
  assert.match(named[0].text, /^野営地に着きました。/, 'the line that sets right names the place as the first did');
  // …and taken up from there when the list has it back: its seal is not opened again, its result not offered again
  const back = FEED.snapshot(state({ chronicleRead: R2, marches: [march('resolving', { facts: { pipeline: 'resolving', slotPresent: false, settleReady: false } })] }), undefined, gone);
  assert.deepEqual([back.kept.size, back.marches.get('4248').pipeline, back.marches.get('4248').told, back.marches.get('4248').revealed], [0, 'resolved', 'unread', true]);
  assert.deepEqual(FEED.diffFeed(gone, FEED.snapshot(state({ chronicleRead: R2, marches: [march('resolved', { facts: { pipeline: 'resolved', slotPresent: true, settleReady: true } })] }), undefined, gone)), []);
  // the same host marches again (another arrival turn): the new march starts afresh in the list; the last one is kept
  const again = FEED.snapshot(state({ chronicleRead: R1, nowBell: 50, marches: [{ entry: { host: '4248', arriveBell: 52 }, dest: HOME, facts: { pipeline: 'open', slotPresent: false, settleReady: false } }] }), undefined, u);
  assert.deepEqual([again.marches.get('4248').pipeline, again.marches.get('4248').told, again.marches.get('4248').bell, again.marches.get('4248').revealed], ['open', undefined, 52, false]);
  assert.deepEqual([...again.kept.keys()], ['4248:47']);
  // a held record
  const h0 = FEED.snapshot(state({ chronicleRead: R1, chronicle: [clash(47, 1)] }), undefined, s0);
  assert.deepEqual([...h0.held], ['2,0,47']);
  assert.deepEqual([...FEED.snapshot(state({ chronicleRead: R2, chronicle: [clash(47, 1)] }), undefined, h0).held], ['2,0,47']);
  assert.deepEqual([...h0.said], []);
  // the turns told of are cut to the newest SAID_MAX
  assert.equal(FEED.SAID_MAX, 256);
  const turns = n => Array.from({ length: n }, (_, i) => clash(100 + i, 1));
  const none = FEED.snapshot(state({ chronicleRead: R0, marches: [] }));
  const full = FEED.snapshot(state({ chronicleRead: R1, marches: [], chronicle: turns(258) }), undefined, none);
  assert.deepEqual([full.said.size, full.said.has('2,0,100'), full.said.has('2,0,101'), full.said.has('2,0,102'), full.said.has('2,0,357')], [256, false, false, true, true]);
  // the province's own line is told of, too
  const c = FEED.snapshot(state({ chronicleRead: R1, marches: [], chronicle: [clash(47, 1)] }), undefined, FEED.snapshot(state({ chronicleRead: R0, marches: [] })));
  assert.deepEqual([[...c.said], c.held.size], [['2,0,47'], 0]);
  // a snapshot taken without the one before it knows of no line: what it compares is what its state says
  const alone = FEED.snapshot(state({ chronicleRead: R0, marches: [resolved(1)] }));
  assert.deepEqual([alone.marches.get('4248').pipeline, alone.marches.get('4248').told, alone.marches.get('4248').eng, alone.said.size], ['resolved', undefined, 1, 0]);
  assert.deepEqual(shape(FEED.diffFeed(s0, alone)), [['rs:4248', 'battle', 'battle']], 'compared with an earlier one, its line is made by what it knew');
});

test('the sample worlds\' moments, as the page ticked through them (2026-11-21, 2026-11-22): each is one notice', () => {
  const R = Array.from({ length: 9 }, () => reading());
  // ---- the S1 sample world (a season with keeps: the page compares after its marches, then again after its chronicle)
  // turn 43: the page learns of the earlier march (seal open and turn resolved in one look), then the record
  const old = { entry: { host: '4247', arriveBell: 41 }, dest: HOME, facts: { pipeline: 'revealing', slotPresent: false, settleReady: false } };
  const oldDone = { ...old, facts: { pipeline: 'resolved', slotPresent: true, settleReady: false }, env: env(41, 1) };
  const tick = ticker(state({ nowBell: 43, chronicleRead: R[0], marches: [old] }));
  assert.deepEqual(shape(tick(state({ nowBell: 43, chronicleRead: R[0], marches: [oldDone] }))), [['rv:4247', 'march', null], ['rs:4247', 'battle', 'battle']], '12.7 s: the seal and the battle');
  assert.deepEqual(tick(state({ nowBell: 43, chronicleRead: R[1], marches: [oldDone], chronicle: [clash(41, 1)] })), [], '12.8 s: the record adds nothing');
  // turn 49: the met host's battle
  const m47 = march('awaitingSeed'), log = [clash(41, 1)];
  assert.deepEqual(tick(state({ chronicleRead: R[2], marches: [oldDone, m47], chronicle: log })), []);
  assert.deepEqual(shape(tick(state({ chronicleRead: R[2], marches: [oldDone, resolved(1)], chronicle: log }))), [['rs:4248', 'battle', 'battle']], '192.7 s: one battle');
  assert.deepEqual(tick(state({ chronicleRead: R[3], marches: [oldDone, resolved(1)], chronicle: [...log, clash(47, 1)] })), [], 'its record, a twentieth of a second later');
  // turn 50: the second march came to a tile where nobody stood
  const m48 = { entry: { host: '4250', arriveBell: 48 }, dest: { p: 2, q: 0, tile: 14 }, facts: { pipeline: 'awaitingSeed', slotPresent: true, settleReady: false } };
  const m48done = { ...m48, facts: { ...m48.facts, pipeline: 'resolved' }, env: env(48, 0) }, log2 = [...log, clash(47, 1)];
  assert.deepEqual(tick(state({ nowBell: 50, chronicleRead: R[4], marches: [oldDone, resolved(1), m48], chronicle: log2 })), []);
  const arrived = tick(state({ nowBell: 50, chronicleRead: R[4], marches: [oldDone, resolved(1), m48done], chronicle: log2 }));
  assert.deepEqual(shape(arrived), [['rs:4250', 'march', null]], '222.7 s: an arrival, no clash');
  assert.match(arrived[0].text, /に着きました。戦いはありませんでした（ターン 48 の到着）$/);
  assert.deepEqual(tick(state({ nowBell: 50, chronicleRead: R[5], marches: [oldDone, resolved(1), m48done], chronicle: [...log2, clash(48, 0)] })), []);
  // ---- the plain sample world (no keeps: marches and chronicle are compared in one look)
  const one = ticker(state({ chronicleRead: R[6] }));
  assert.deepEqual(shape(one(state({ chronicleRead: R[7], marches: [resolved(1)], chronicle: [clash(47, 1)] }))), [['rs:4248', 'battle', 'battle']]);
  const one0 = ticker(state({ chronicleRead: R[6] }));
  assert.deepEqual(shape(one0(state({ chronicleRead: R[7], marches: [resolved(0)], chronicle: [clash(47, 0)] }))), [['rs:4248', 'march', null]]);
});
