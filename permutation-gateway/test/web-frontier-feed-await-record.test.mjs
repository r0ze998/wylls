// The page's notices and the order of its readings (web/frontier/hud/feed.mjs, 2026-11-22).
//
// What is told of a march whose turn is resolved is what the CLASH record of its province and arrival turn says: a
// battle, or an arrival nobody fought. The page reads its marches before its chronicle and, in a season with keeps,
// paints and compares in between (controller.mjs refresh, refreshConquest). Seen in the S1 sample world on
// 2026-11-21, every turn: the resolution a twentieth of a second before its record — the same battle told twice
// (the march's line, then the record's) and replayed twice, and an arrival nobody met told as a clash decided and
// staged as a battle. Fixed here:
//  - a resolution whose record has not been read waits for it, while the page has a reading of the chronicle to
//    wait for (FS.chronicleRead: a new object after every reading), through AWAIT_RECORD_READS readings at most
//    and never into the next turn;
//  - a record read after its march was told is not a second notice.
// A state with no reading to wait for (the older tests' states) is told at once, as before.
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
const reading = () => ({ ok: true, code: null, pages: 1 });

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
  assert.match(told[0].text, /の衝突が決着しました（ターン 47 の到着）$/);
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
  assert.match(told[0].text, /に着きました。戦いはありませんでした（ターン 47 の到着）$/);
  assert.doesNotMatch(told[0].text, /衝突/);
});

test('the wait ends without the record after AWAIT_RECORD_READS readings: told as a clash, as before; the record, when it comes at last, is not a second notice', () => {
  assert.equal(FEED.AWAIT_RECORD_READS, 2);
  const R0 = reading(), R1 = reading(), R2 = reading(), R3 = reading();
  const tick = ticker(state({ chronicleRead: R0 }));
  const resolved = r => state({ chronicleRead: r, marches: [march('resolved')] });
  assert.deepEqual(tick(resolved(R0)), [], 'seen: waits');
  assert.deepEqual(tick(resolved(R0)), [], 'the same reading: still waits');
  assert.deepEqual(tick(resolved(R1)), [], 'one reading has ended without the record: still waits');
  const told = tick(resolved(R2));
  assert.deepEqual(ids(told), ['rs:4248'], 'two readings without it: told');
  assert.equal(told[0].kind, 'battle', 'without the record it is a clash, as it was before');
  // the record comes a reading later: with engagements…
  assert.deepEqual(tick({ ...resolved(R3), chronicle: [clash(47, 1)] }), [], 'the record of that battle is not told again');
  // …and the same when it says that nobody fought (the march's line is told and stays as it was said)
  const tick0 = ticker(state({ chronicleRead: R0 }));
  for (const r of [R0, R1]) tick0(resolved(r));
  assert.deepEqual(ids(tick0(resolved(R2))), ['rs:4248']);
  assert.deepEqual(tick0({ ...resolved(R3), chronicle: [clash(47, 0)] }), [], 'nor is the quiet record');
});

test('the wait never crosses into the next turn', () => {
  const R0 = reading();
  const tick = ticker(state({ chronicleRead: R0 }));
  assert.deepEqual(tick(state({ chronicleRead: R0, marches: [march('resolved')] })), []);
  const told = tick(state({ chronicleRead: R0, nowBell: 50, marches: [march('resolved')] }));
  assert.deepEqual(ids(told), ['rs:4248'], 'the turn has changed: told, though no reading has ended');
});

test('what is not the resolution does not wait: the seal\'s opening is told at once, and a state with no reading to wait for is told at once, as before', () => {
  const R0 = reading(), R1 = reading();
  const sealed = march('revealing', { facts: { pipeline: 'revealing', slotPresent: false, settleReady: false } });
  const tick = ticker(state({ chronicleRead: R0, marches: [sealed] }));
  const first = tick(state({ chronicleRead: R0, marches: [march('resolved')] }));
  assert.deepEqual(ids(first), ['rv:4248'], 'the seal was opened: told now; the resolution waits');
  assert.deepEqual(ids(tick(state({ chronicleRead: R1, marches: [march('resolved')], chronicle: [clash(47, 2)] }))), ['rs:4248']);
  // no FS.chronicleRead (a state that is not the page's): nothing to wait for
  const plain = ticker(state());
  const told = plain(state({ marches: [march('resolved')] }));
  assert.deepEqual(ids(told), ['rs:4248'], 'told at once');
  assert.equal(told[0].kind, 'battle');
  // and there, too, the record that is read afterwards is not a second notice
  assert.deepEqual(plain(state({ marches: [march('resolved')], chronicle: [clash(47, 1)] })), [], 'the battle\'s record, read later');
  const plain0 = ticker(state());
  plain0(state({ marches: [march('resolved')] }));
  assert.deepEqual(plain0(state({ marches: [march('resolved')], chronicle: [clash(47, 0)] })), [], 'the quiet record, read later');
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
  // a march that was resolved when the page first looked was never told: its record, read later, is the only word of it
  const late = ticker(state({ chronicleRead: R0, marches: [march('resolved')] }));
  assert.deepEqual(ids(late(state({ chronicleRead: R1, marches: [march('resolved')], chronicle: [clash(47, 1)] }))), ['cl:2,0,47'], 'not hidden: nothing was told of it before');
});

test('what the snapshot keeps: the march as it was while it waits, told once its resolution was seen, afresh for the host\'s next march', () => {
  const R0 = reading(), R1 = reading();
  const s0 = FEED.snapshot(state({ chronicleRead: R0 }));
  assert.equal(s0.marches.get('4248').wait, undefined);
  assert.equal(s0.marches.get('4248').told, undefined);
  const s1 = FEED.snapshot(state({ chronicleRead: R0, marches: [march('resolved')] }), undefined, s0);
  assert.equal(s1.marches.get('4248').pipeline, 'awaitingSeed', 'kept as it was');
  assert.deepEqual(s1.marches.get('4248').wait, { read: R0, reads: 0, bell: 49 });
  const s2 = FEED.snapshot(state({ chronicleRead: R1, marches: [march('resolved')], chronicle: [clash(47, 1)] }), undefined, s1);
  assert.equal(s2.marches.get('4248').pipeline, 'resolved');
  assert.equal(s2.marches.get('4248').wait, undefined);
  assert.equal(s2.marches.get('4248').told, true);
  const s3 = FEED.snapshot(state({ chronicleRead: R1, marches: [march('resolved')], chronicle: [clash(47, 1)] }), undefined, s2);
  assert.equal(s3.marches.get('4248').told, true, 'stays told');
  // the same host marches again (another arrival turn): nothing of the last march is kept
  const again = FEED.snapshot(state({ chronicleRead: R1, nowBell: 50, marches: [{ entry: { host: '4248', arriveBell: 52 }, dest: { p: 2, q: 0 }, facts: { pipeline: 'open', slotPresent: false, settleReady: false } }] }), undefined, s3);
  assert.equal(again.marches.get('4248').pipeline, 'open');
  assert.equal(again.marches.get('4248').told, undefined);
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
