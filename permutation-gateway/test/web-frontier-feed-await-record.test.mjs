// The page's notices of a march's arrival (web/frontier/hud/feed.mjs; 2026-11-22, the rounds of one mending).
//
// Seen in the S1 sample world on 2026-11-21, every turn: the same battle told twice (the march's line, then the
// CLASH record's) and replayed twice, and an arrival nobody met told as a clash decided and staged as a battle. The
// page reads its marches before its chronicle and, in a season with keeps, paints and compares in between
// (controller.mjs refresh, refreshConquest); a hidden page reads no chronicle, and its marches only while this
// device's book holds a march that is neither settled nor failed (the poll's revealTick) — unless its player has
// turned notices on: then it keeps the full refresh at the hidden pace (the main line's pt-notify, since the merge).
//
// Rounds 1 and 2 (of the living-map branch, which the main line does not hold) made the march's line wait for the chronicle's record. Their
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
//
// Round 4 (on the owner's word, beyond the three a mending has): what round 3's independent reader found. The
// second line to tell of one turn of one province carries its battle like the first, with `again`, so that the
// turn's card and the turn's list offer it too, and the effects layer does not play it a second time (fx/stage.mjs:
// run here on a stub engine); a chronicle of another world than the marches' is no word of the marches; a
// destination named by its province alone keeps the tile it had; two lines of one host at one look have two ids.
//
// Round 5 (on the owner's word again): what round 4's independent reader found of the change of world. A chronicle
// of another world than the viewer's villages' gives no line of a province of the viewer's and no turn told of, and
// its records are no measure of what is news in the next world's chronicle. And the sentences that reader showed
// not to be true, here and in the module, were written again.
//
// Round 6 (on the owner's word): what round 5's independent reader found that round 5 had made worse — a page that
// left its world and came back, the other world's chronicle never read, told every old record of the viewer's
// province again. Two things made it so. The marks of a world carry the pin's generation, which moves each time
// the pinned addresses change, and round 5 compared them as written: back in its world with nothing of the other
// read, the page took its own chronicle for another world's. The marks are now set against each other by their
// addresses alone. And — found with the real controller while mending that — with the other world's villages
// read, the looks beside them emptied what the page had seen of its provinces: what was seen is now handed on
// over such looks. (The tests of round 4 named two worlds that differed in the generation alone: they name two
// sets of addresses now.)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { setLang } from '../../permutation-server/web/lang.mjs';
import * as FEED from '../../permutation-server/web/frontier/hud/feed.mjs';
import { installStage } from '../../permutation-server/web/frontier/fx/stage.mjs';
import { turnModel, renderTurnList } from '../../permutation-server/web/frontier/hud/turnlist.mjs';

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
/** A line as these tests compare it: its id, its kind, and what it offers — 'battle' (its battle, played when the line is new), 'again' (its battle, not played a second time) or nothing. */
const shape = items => items.map(x => [x.id, x.kind, x.battle ? (x.again ? 'again' : 'battle') : null]);
/** A line's fields beyond its words, in the order they are written (`words`: its text in every language, added by diffFeed's wrapper — hud/words.mjs, tested in its own files). */
const fields = x => Object.keys(x).filter(k => k !== 'text' && k !== 'words');
/** One reading of the chronicle, as controller.mjs refreshChronicle leaves it: a new object every time; `ok` when it came. */
const reading = (ok = true) => ({ ok, code: ok ? null : 'network', pages: ok ? 1 : 0 });
const QUIET = /に着きました。戦いはありませんでした（ターン 47 の到着）$/, CLASH = /の衝突が決着しました（ターン 47 の到着）$/;
const T47 = { p: 2, q: 0, bell: 47 };
/** The page's markup as one text, and the acts of its buttons (the close button left out). */
const flat = markup => [markup].flat(Infinity).map(String).join('');
const acts = text => [...text.matchAll(/data-act="([^"]+)"/g)].map(m => m[1]).filter(a => !/dismiss/.test(a));
/**
 * The effects layer as the page mounts it (fx/stage.mjs installStage), on an engine that plays nothing: `feed(turn,
 * lines, FS, focus)` hands it the lines as app.mjs tickFeed does while battles are played by themselves — each with
 * the tile noticeTile gives and, a line with a battle, a scene of 7 seconds and `focus` (tickFeed gives a scene only
 * while the chosen battle speed is above 0: that is not varied here; and `focus` as the camera option says: false
 * here unless a test passes true, as the last test does) —, and returns what it published: the turn's results, the scenes it gave a place in the
 * turn's order (`cues`: run one and the page is told to start that battle, `turn:scene`), and those starts (`scenes`).
 * The engine sees every tile (`onStage` true) and moves at full motion — unless a test says `motion`; and no map is
 * mounted, so nothing says how the map is drawn — unless a test says `lod`, the word of map/fmap.mjs for it.
 */
function stage({ lod, motion = 'full' } = {}) {
  const handlers = new Map(), cues = [], waits = [], scenes = [], marks = [], delays = [], clock = { t: 100 };
  const bus = { on(t, f) { (handlers.get(t) ?? handlers.set(t, []).get(t)).push(f); return () => {}; }, emit(t, p) { for (const f of handlers.get(t) ?? []) f(p); } };
  const nothing = () => {};
  // (`marks`: what the layer asks the engine to play, and where: "name@p,q,tile"; `delays`: after how many seconds, each)
  const fx = new Proxy({ mounted: true, staged: null, clock: { now: () => clock.t }, doc: null, onStage: () => true, view: () => ({ x: 0, y: 0 }), motionLevel: () => motion, sound: nothing, map: lod === undefined ? null : { lod },
    play: (name, a) => { marks.push(`${name}@${a?.p},${a?.q},${a?.tile}`); delays.push(a?.delay ?? 0); },
    // (`cues`: the scenes given a place; `waits`: what a moment waits by — a camp's caption, fx/stage.mjs `moment`)
    add: e => { if (e?.name === 'scene-cue') cues.push(e); else if (e?.name === 'moment-wait') waits.push(e); return e; } }, { get: (t, k) => (k in t ? t[k] : nothing), set: (t, k, v) => { t[k] = v; return true; } });
  installStage(fx, { bus });
  let results = null;
  bus.on('turn:results', p => { results = p; });
  bus.on('turn:scene', x => { scenes.push(x); });
  // (`focus`: the camera follows battles — the page's option; false unless a test says so)
  const feed = (turn, lines, FS, focus = false) => { results = null; bus.emit('feed', { turn, fresh: lines.map(x => ({ ...x, tile: FEED.noticeTile(x, FS), faction: 0, ...(x.battle ? { scene: 7, focus } : {}) })) }); return results; };
  // (`bus`: the page's other words to the layer; `clock.t`: the effects clock's second, which a test may move on)
  return { feed, cues, waits, scenes, marks, delays, bus, clock };
}

test('a march seen resolved is told at that look, by the summary of its turn that its own reading carries: a battle, once; its record, read afterwards, is not a second notice', () => {
  const R0 = reading(), R1 = reading(), R2 = reading();
  const tick = ticker(state({ chronicleRead: R0 }));
  // (the marches are read, the chronicle is not yet, and the page paints: the S1 sample world at 192.67 s)
  const told = tick(state({ chronicleRead: R0, marches: [resolved(1)] }));
  assert.deepEqual(shape(told), [['rs:4248@47', 'battle', 'battle']], 'told now: the chronicle\'s record is not waited for');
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
  assert.deepEqual(shape(tick3(state({ chronicleRead: R0, marches: [resolved(3)] }))), [['rs:4248@47', 'battle', 'battle']]);
});

test('an arrival nobody met is told as an arrival at that look: no clash, no battle to stage; the record that says so is not a second line', () => {
  const R0 = reading(), R1 = reading();
  const tick = ticker(state({ chronicleRead: R0 }));
  const told = tick(state({ chronicleRead: R0, marches: [resolved(0)] }));
  assert.deepEqual(shape(told), [['rs:4248@47', 'march', null]], 'not a battle, nothing to stage or to watch');
  assert.equal(told[0].tile, 9);
  assert.match(told[0].text, QUIET);
  assert.doesNotMatch(told[0].text, /衝突/);
  assert.deepEqual(tick(state({ chronicleRead: R1, marches: [resolved(0)], chronicle: [clash(47, 0)] })), [], 'the record\'s own quiet line is not added to the march\'s');
});

test('what is known of the turn: the summary of the arrival turn first, else the record; a summary of another turn, or one without a count, says nothing', () => {
  const R0 = reading(), R1 = reading();
  const one = (m, chronicle = []) => { const tick = ticker(state({ chronicleRead: R0, chronicle })); return tick(state({ chronicleRead: R1, marches: [m], chronicle })); };
  // the march's own reading is the first word (on the chain the two cannot differ: one instruction writes both)
  assert.deepEqual(shape(one(resolved(0), [clash(47, 1)])), [['rs:4248@47', 'march', null]], 'the summary says nobody fought');
  assert.deepEqual(shape(one(resolved(2), [clash(47, 0)])), [['rs:4248@47', 'battle', 'battle']], 'the summary says a fight');
  // a summary of another turn (the arrival turn was passed over; or the envelope was read before the resolve) is not the turn's word: the record is
  assert.deepEqual(shape(one(passedOver(), [clash(47, 0)])), [['rs:4248@47', 'march', null]], 'by the record: nobody fought');
  assert.deepEqual(shape(one(passedOver(), [clash(47, 1)])), [['rs:4248@47', 'battle', 'battle']], 'by the record: a fight');
  assert.deepEqual(shape(one(march('resolved', { env: env(46, 0) }), [clash(47, 1)])), [['rs:4248@47', 'battle', 'battle']], 'turn 46\'s "nobody fought" is not turn 47\'s');
  assert.deepEqual(shape(one(march('resolved', { env: env(48, 0) }), [clash(47, 1)])), [['rs:4248@47', 'battle', 'battle']], 'nor is turn 48\'s');
  // a summary of the turn that carries no count says nothing either
  assert.deepEqual(shape(one(march('resolved', { env: env(47, undefined) }), [clash(47, 0)])), [['rs:4248@47', 'march', null]]);
  assert.deepEqual(shape(one(march('resolved', { env: { bell: 47, province: {} } }), [clash(47, 0)])), [['rs:4248@47', 'march', null]], 'a Province without a summary');
  // (…and is not taken for "nobody fought": the record that says a fight is the turn's word)
  assert.deepEqual(shape(one(march('resolved', { env: env(47, undefined) }), [clash(47, 2)])), [['rs:4248@47', 'battle', 'battle']]);
  assert.deepEqual(shape(one(march('resolved', { env: { bell: 47, province: { resolveSummary: { bell: 47, engagements: null } } } }), [clash(47, 2)])), [['rs:4248@47', 'battle', 'battle']], 'a count that is null');
  // the summary of the turn is the turn's word whatever the facts of that look say: read with facts that do not say
  // resolved yet, it is what the march knows when they do — also when that later look has no envelope
  const early = ticker(state({ chronicleRead: R0 }));
  assert.deepEqual(early(state({ chronicleRead: R0, marches: [march('resolving', { env: env(47, 1) })] })), [], 'known, not seen: waits for its own facts');
  assert.deepEqual(early.snap().marches.get('4248').wait, { read: R0, reads: 0, eng: 1 });
  assert.deepEqual(shape(early(state({ chronicleRead: R0, marches: [march('resolved')] }))), [['rs:4248@47', 'battle', 'battle']], 'seen: told at once, by what the summary said');
  // the record counts for a march in the list whatever its own reading brought: at a look whose facts did not come
  // (no pipeline, no envelope) the record that is read ends the wait
  const blank = ticker(state({ chronicleRead: R0 }));
  assert.deepEqual(blank(state({ chronicleRead: R0, marches: [march('resolved')] })), [], 'seen, nothing known: waits');
  assert.deepEqual(shape(blank(state({ chronicleRead: R1, marches: [march(null)], chronicle: [clash(47, 1)] }))), [['rs:4248@47', 'battle', 'battle']]);
  // a record of another province or turn is not the march's
  assert.deepEqual(one(passedOver(), [clash(46, 0), clash(48, 0), clash(47, 0, 5, 1)]).filter(x => x.id.startsWith('rs:')), [], 'nothing is known of 2,0 turn 47: it waits');
  // the march's own reading is the first word across looks as well: what the record said while the march waited for
  // its own reading gives way to the summary when that comes
  const tick = ticker(state({ chronicleRead: R0 }));
  assert.deepEqual(tick(state({ chronicleRead: R1, chronicle: [clash(47, 0)] })), [], 'the record first (it says nobody fought): the march waits for its own reading');
  assert.deepEqual(shape(tick(state({ chronicleRead: R1, marches: [resolved(2)], chronicle: [clash(47, 0)] }))), [['rs:4248@47', 'battle', 'battle']], 'by the summary');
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
  assert.deepEqual(shape(told), [['rs:4248@47', 'battle', 'battle']], 'two readings without it: told, as a clash');
  assert.match(told[0].text, CLASH);
  assert.deepEqual(tick({ ...at(R3), chronicle: [clash(47, 1)] }), [], 'the record of that battle, read at last, is not a second notice');
  assert.deepEqual(tick({ ...at(R3), chronicle: [clash(47, 1)] }), []);
  // a march whose envelope was not read at all (a failed read; rereadMarchFacts reads the facts alone) waits alike
  const bare = ticker(state({ chronicleRead: R0 }));
  for (const r of [R0, R1]) assert.deepEqual(bare(state({ chronicleRead: r, marches: [march('resolved')] })), []);
  assert.deepEqual(shape(bare(state({ chronicleRead: R2, marches: [march('resolved')] }))), [['rs:4248@47', 'battle', 'battle']]);
  // counted in readings that came, never in turns: a page that reads no chronicle waits through the turns…
  const hidden = ticker(state({ chronicleRead: R0 }));
  assert.deepEqual(hidden(at(R0)), []);
  for (const turn of [50, 51, 53]) assert.deepEqual(hidden({ ...at(R0), nowBell: turn }), [], `turn ${turn}: no reading has come, nothing is told`);
  // …and a reading that did not come (the herald did not answer) is not counted
  for (let i = 0; i < 4; i++) assert.deepEqual(hidden({ ...at(reading(false)), nowBell: 53 }), [], 'a failed reading: still waits');
  assert.deepEqual(hidden({ ...at(reading()), nowBell: 53 }), [], 'the first reading that came');
  assert.deepEqual(hidden({ ...at(reading(false)), nowBell: 53 }), [], 'a failed one in between');
  const late = hidden({ ...at(reading()), nowBell: 53 });
  assert.deepEqual(late.map(x => [x.id, x.kind, x.bell]), [['rs:4248@47', 'battle', 53]], 'the second: told, stamped with the turn it is told in');
  // a wait may begin under a reading that did not come: it is not told at once for that
  const failed = ticker(state({ chronicleRead: R0 }));
  assert.deepEqual(failed(at(reading(false))), [], 'seen resolved while the herald does not answer: waits');
  assert.deepEqual(failed(at(reading())), [], 'one reading');
  assert.deepEqual(ids(failed(at(reading()))), ['rs:4248@47'], 'two');
});

test('while it waits, what becomes known ends the wait at once: the record, or the summary at a later reading of the march', () => {
  const R0 = reading(), R1 = reading(), R2 = reading();
  const waiting = () => { const tick = ticker(state({ chronicleRead: R0 })); assert.deepEqual(tick(state({ chronicleRead: R0, marches: [march('resolved')] })), []); return tick; };
  // the record, at the next reading (the order of rounds 1 and 2)
  assert.deepEqual(shape(waiting()(state({ chronicleRead: R1, marches: [march('resolved')], chronicle: [clash(47, 1)] }))), [['rs:4248@47', 'battle', 'battle']]);
  const quiet = waiting()(state({ chronicleRead: R1, marches: [march('resolved')], chronicle: [clash(47, 0)] }));
  assert.deepEqual(shape(quiet), [['rs:4248@47', 'march', null]], 'one line, by the record; the record\'s own quiet line is not added');
  assert.match(quiet[0].text, QUIET);
  // the march is read again and its envelope is there now (no chronicle reading has come in between)
  assert.deepEqual(shape(waiting()(state({ chronicleRead: R0, marches: [resolved(1)] }))), [['rs:4248@47', 'battle', 'battle']]);
  assert.deepEqual(shape(waiting()(state({ chronicleRead: R0, marches: [resolved(0)] }))), [['rs:4248@47', 'march', null]]);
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
  assert.deepEqual(shape(first), [['rs:4248@47', 'battle', 'battle']], 'two readings with nothing known: a clash decided');
  const quiet = state({ chronicleRead: R3, marches: [march('resolved')], chronicle: [clash(47, 0)] });
  const said = tick(quiet);
  assert.deepEqual(ids(said), ['rq:4248@47'], 'one line of its own (the arrival turn is in its id); the record\'s own quiet line is not added');
  assert.deepEqual(fields(said[0]), ['id', 'kind', 'bell', 'p', 'q', 'tile'], 'no battle; raised as a notice (not `quiet`), as the line it sets right was');
  assert.equal(said[0].kind, 'march');
  assert.deepEqual([said[0].p, said[0].q, said[0].tile, said[0].bell], [2, 0, 9, 49]);
  assert.match(said[0].text, QUIET);
  assert.deepEqual(tick(quiet), [], 'said once');
  assert.deepEqual(tick({ ...quiet, chronicleRead: R4 }), [], 'and not at the next reading either');
  // the list keeps both lines (one line an id): the line that was said, and the one that sets it right, above it
  assert.deepEqual(ids(FEED.pushFeed(FEED.pushFeed([], first, 1000), said, 2000)), ['rq:4248@47', 'rs:4248@47']);
  // by the summary: the march is read again, with its envelope
  const [tick1] = blind();
  assert.deepEqual(ids(tick1(state({ chronicleRead: R2, marches: [resolved(0)] }))), ['rq:4248@47']);
  assert.deepEqual(tick1(state({ chronicleRead: R3, marches: [resolved(0)], chronicle: [clash(47, 0)] })), []);
  // what is known says there was a fight: the line that was told stands, nothing is added
  const [tick2] = blind();
  assert.deepEqual(tick2(state({ chronicleRead: R3, marches: [march('resolved')], chronicle: [clash(47, 1)] })), []);
  const [tick3] = blind();
  assert.deepEqual(tick3(state({ chronicleRead: R2, marches: [resolved(2)] })), []);
  assert.deepEqual(tick3(state({ chronicleRead: R3, marches: [resolved(2)], chronicle: [clash(47, 2)] })), []);
  // a state that is not the page's (it says neither what its marches were read for nor how its chronicle was read)
  // does not wait: the line is made at once, and set right when the record says so
  const plain = ticker(state());
  assert.deepEqual(shape(plain(state({ marches: [march('resolved')] }))), [['rs:4248@47', 'battle', 'battle']]);
  assert.deepEqual(ids(plain(state({ marches: [march('resolved')], chronicle: [clash(47, 0)] }))), ['rq:4248@47']);
  const plain1 = ticker(state());
  plain1(state({ marches: [march('resolved')] }));
  assert.deepEqual(plain1(state({ marches: [march('resolved')], chronicle: [clash(47, 1)] })), [], 'the battle\'s record, read later: not a second notice');
});

test('a hidden page that reads its marches and no chronicle: the line is made by the summary all the same, and the chronicle read when the page is shown again adds nothing — also when it no longer keeps the record', () => {
  const R0 = reading(), R1 = reading(), R2 = reading();
  const tick = ticker(state({ chronicleRead: R0 }));
  // hidden: the marches are read (the turn is resolved), the chronicle is not
  const told = tick(state({ chronicleRead: R0, nowBell: 49, marches: [resolved(0)] }));
  assert.deepEqual(told.map(x => [x.id, x.kind, x.bell]), [['rs:4248@47', 'march', 49]], 'told while hidden, as an arrival');
  for (const turn of [50, 51, 60]) assert.deepEqual(tick(state({ chronicleRead: R0, nowBell: turn, marches: [resolved(0)] })), [], `turn ${turn}: nothing more`);
  // shown again on a busy world: the page reads on, and turn 47 is not among the 400 records it keeps (controller.mjs: slice(-400))
  const kept = [clash(58, 0, 7, 3), clash(59, 1, 7, 3)];
  for (const r of [R1, R2, reading()]) assert.deepEqual(tick(state({ chronicleRead: r, nowBell: 60, marches: [resolved(0)], chronicle: kept })), [], 'no clash is made of it at the readings that follow');
  // the same with a fight: one battle, told while hidden; its record, read on return, is not a second one
  const tick1 = ticker(state({ chronicleRead: R0 }));
  assert.deepEqual(shape(tick1(state({ chronicleRead: R0, marches: [resolved(1)] }))), [['rs:4248@47', 'battle', 'battle']]);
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
  assert.deepEqual(shape(told), [['rs:4248@47', 'battle', 'battle']], 'the march\'s line, when the march is read resolved');
  assert.equal(tick.snap().held.size, 0);
  assert.deepEqual(tick(state({ chronicleRead: R2, marches: [resolved(1)], chronicle: [clash(47, 1)] })), [], 'and the record is never told as the province\'s own');
  // an arrival nobody fought
  const tick0 = ticker(state({ chronicleRead: R0 }));
  assert.deepEqual(tick0(state({ chronicleRead: R1, chronicle: [clash(47, 0)] })), []);
  const quiet = tick0(state({ chronicleRead: R2, marches: [resolved(0)], chronicle: [clash(47, 0)] }));
  assert.deepEqual(shape(quiet), [['rs:4248@47', 'march', null]], 'the march\'s own quiet line; the record\'s is not added');
  assert.match(quiet[0].text, QUIET);
  // without the summary the march's line is made by the record that is already read
  const tick1 = ticker(state({ chronicleRead: R0 }));
  assert.deepEqual(tick1(state({ chronicleRead: R1, chronicle: [clash(47, 1)] })), []);
  assert.deepEqual(shape(tick1(state({ chronicleRead: R1, marches: [march('resolved')], chronicle: [clash(47, 1)] }))), [['rs:4248@47', 'battle', 'battle']]);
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
  assert.deepEqual(shape(told), [['rs:4248@47', 'battle', 'battle']], 'the second: the march\'s line, by the record');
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
  assert.deepEqual(shape(quiet), [['rs:4248@47', 'march', null]]);
  assert.match(quiet[0].text, QUIET);
  // the wait keeps what it has known: the record is no longer among the records the page keeps when the readings have come
  const tick1 = ticker(state({ chronicleRead: R[0] }));
  assert.deepEqual(tick1(state({ chronicleRead: R[1], chronicle: [clash(47, 0)] })), []);
  assert.deepEqual(tick1(state({ chronicleRead: R[2], chronicle: [] })), []);
  assert.deepEqual(shape(tick1(state({ chronicleRead: R[3], chronicle: [] }))), [['rs:4248@47', 'march', null]], 'told as what the record said');
  // the march leaves the list while it waits for its own reading (another village's marches are listed): kept, and told by the record on its tile
  const tick2 = ticker(state({ chronicleRead: R[0] }));
  assert.deepEqual(tick2(state({ chronicleRead: R[1], chronicle: log })), []);
  assert.deepEqual(tick2(state({ chronicleRead: R[1], marches: [], chronicle: log })), [], 'off the list: the record is not told as the province\'s own while the march waits');
  assert.deepEqual([[...tick2.snap().kept.keys()], [...tick2.snap().held]], [['4248:47'], ['2,0,47']]);
  assert.deepEqual(tick2(state({ chronicleRead: R[2], marches: [], chronicle: log })), []);
  assert.deepEqual(tick2(state({ chronicleRead: R[3], marches: [], chronicle: log })).map(x => [x.id, x.kind, x.tile, x.battle]), [['rs:4248@47', 'battle', 9, T47]]);
  assert.deepEqual(tick2(state({ chronicleRead: R[4], marches: [], chronicle: log })), [], 'and never the province\'s own line');
  // a march seen for the first time at the look of the record, and gone from the list at the next — after its arrival
  // turn ended (fix-loop22, LP22-4: the row of a march into a province the viewer holds no village in leaves the list
  // in the poll its turn is resolved): it is kept for its turn's record, and the line is the MARCH's, by the record,
  // with `mine` (the row was the page's only word that this clash is the viewer's own) — not the province's
  const tick3 = ticker(state({ chronicleRead: R[0], marches: [] }));
  assert.deepEqual(tick3(state({ chronicleRead: R[1], marches: [march('awaitingSeed')], chronicle: log })), [], 'held: a march of the viewer\'s is on its way into that turn');
  const own = tick3(state({ chronicleRead: R[1], marches: [], chronicle: log }));
  assert.deepEqual(own.map(x => [x.id, x.kind, x.battle, x.tile, x.mine]), [['rs:4248@47', 'battle', T47, 9, true]], 'the march\'s own line, though its row is gone');
  assert.deepEqual(tick3(state({ chronicleRead: R[2], marches: [], chronicle: log })), [], 'once: and never the province\'s own line');
  const tick4 = ticker(state({ chronicleRead: R[0], marches: [] }));
  tick4(state({ chronicleRead: R[1], marches: [march('awaitingSeed')], chronicle: [clash(47, 0)] }));
  const gone0 = tick4(state({ chronicleRead: R[1], marches: [], chronicle: [clash(47, 0)] }));
  assert.deepEqual(gone0.map(x => [x.id, x.kind, x.battle, x.mine]), [['rs:4248@47', 'march', undefined, undefined]], 'nobody fought: the march\'s quiet line');
  assert.match(gone0[0].text, QUIET);
  // …and with the record not read yet it waits for it off the list, for as long as it takes: a row leaves the list for
  // other reasons too (another village's marches are listed; the march was never revealed and its host came home), so
  // its leaving alone is no word that its turn was resolved, and the page makes no line without the record (the main
  // line told it "a clash" at once, whatever the record said afterwards — or whether there ever was one)
  const tick6 = ticker(state({ chronicleRead: R[0], marches: [march('awaitingSeed')] }));
  assert.deepEqual(tick6(state({ chronicleRead: R[0], marches: [] })), [], 'gone, its turn ended, nothing known: it waits');
  assert.deepEqual([[...tick6.snap().kept.keys()], tick6.snap().kept.get('4248:47').pipeline, tick6.snap().kept.get('4248:47').wait], [['4248:47'], 'awaitingSeed', undefined], 'kept as it was, and not counted out');
  for (const i of [1, 2, 3, 4]) assert.deepEqual(tick6(state({ chronicleRead: R[i], nowBell: 49 + i, marches: [] })), [], 'readings come and turns pass without its record: no line');
  assert.equal(tick6.snap().kept.get('4248:47').pipeline, 'awaitingSeed');
  assert.deepEqual(tick6(state({ chronicleRead: R[5], nowBell: 54, marches: [], chronicle: [clash(47, 0)] })).map(x => [x.id, x.kind, x.battle, x.bell]), [['rs:4248@47', 'march', undefined, 54]], 'told as what the record says, at the look that reads it');
  assert.deepEqual(tick6(state({ chronicleRead: R[6], nowBell: 54, marches: [], chronicle: [clash(47, 0)] })), [], 'once');
  // (a fight, read so late: the march's battle line, the viewer's own)
  const tick6b = ticker(state({ chronicleRead: R[0], marches: [march('awaitingSeed')] }));
  for (const i of [0, 1, 2, 3]) assert.deepEqual(tick6b(state({ chronicleRead: R[i], marches: [] })), []);
  assert.deepEqual(tick6b(state({ chronicleRead: R[4], marches: [], chronicle: log })).map(x => [x.id, x.kind, x.battle, x.tile, x.mine]), [['rs:4248@47', 'battle', T47, 9, true]]);
  // (a march whose destination no look has named is kept as well: nothing can be told of it yet, and back in the list,
  //  named and resolved, it is a march the page has seen before — told, once —, not one seen for the first time)
  const tick6c = ticker(state({ chronicleRead: R[0], marches: [march('awaitingSeed', { dest: null })] }));
  assert.deepEqual(tick6c(state({ chronicleRead: R[0], marches: [] })), []);
  assert.deepEqual([tick6c.snap().kept.size, tick6c.snap().kept.get('4248:47').dest, tick6c.snap().kept.get('4248:47').pipeline], [1, null, 'awaitingSeed']);
  assert.deepEqual(shape(tick6c(state({ chronicleRead: R[1], marches: [resolved(1)] }))), [['rs:4248@47', 'battle', 'battle']], 'back in the list, named and resolved: told');
  assert.deepEqual(tick6c(state({ chronicleRead: R[2], marches: [resolved(1)] })), [], 'once');
  // no march is left to tell of it — the march left the list while its arrival turn had not ended (nothing was owed
  // of it yet: it is forgotten) —: the record, read later, is the province's own
  const tick7 = ticker(state({ chronicleRead: R[0], nowBell: 47, marches: [march('open')] }));
  assert.deepEqual(tick7(state({ chronicleRead: R[0], nowBell: 47, marches: [] })), []);
  assert.equal(tick7.snap().kept.size, 0, 'forgotten');
  const prov = tick7(state({ chronicleRead: R[1], nowBell: 49, marches: [], chronicle: log }));
  assert.deepEqual(shape(prov), [['cl:2,0,47', 'battle', 'battle']], 'the province\'s own line');
  assert.deepEqual(prov[0].battle, T47);
  assert.deepEqual(tick7(state({ chronicleRead: R[2], nowBell: 49, marches: [], chronicle: log })), [], 'once');
  const tick8 = ticker(state({ chronicleRead: R[0], nowBell: 47, marches: [march('open')] }));
  tick8(state({ chronicleRead: R[0], nowBell: 47, marches: [] }));
  assert.deepEqual(tick8(state({ chronicleRead: R[1], nowBell: 49, marches: [], chronicle: [clash(47, 0)] })).map(x => [x.id, x.kind, x.quiet]), [['cl:2,0,47', 'march', true]], 'a quiet one: kept in the list, not raised');
  // a plain state (no reading of the chronicle, no mark of the list) has nothing to wait by: the march's line is made at once, by the record
  const plain = ticker(state());
  assert.deepEqual(shape(plain(state({ chronicle: log }))), [['rs:4248@47', 'battle', 'battle']]);
  // …and its march whose row is gone after its arrival turn is told at once as well — as a clash when it knows no
  // record (the main line's fix-loop22, LP22-4, as its own tests make their pages: test-gaps-4, R1), by the record when it has one
  const plain2 = ticker(state());
  assert.deepEqual(plain2(state({ marches: [] })).map(x => [x.id, x.kind, x.battle, x.mine]), [['rs:4248@47', 'battle', T47, true]]);
  assert.deepEqual(plain2(state({ marches: [], chronicle: [clash(47, 0)] })).map(x => x.id), ['rq:4248@47'], 'and set right when the record says nobody fought');
  const plain3 = ticker(state());
  assert.deepEqual(plain3(state({ marches: [], chronicle: [clash(47, 0)] })).map(x => [x.id, x.kind]), [['rs:4248@47', 'march']]);
  const plain4 = ticker(state({ nowBell: 47 }));
  assert.deepEqual(plain4(state({ nowBell: 47, marches: [] })), [], 'not while its arrival turn has not ended');
  // (with no destination named it is not said to be resolved either — nothing was told of it —: named and resolved at last, it is told)
  const plain5 = ticker(state({ marches: [march('awaitingSeed', { dest: null })] }));
  assert.deepEqual(plain5(state({ marches: [] })), []);
  assert.equal(plain5.snap().kept.get('4248:47').pipeline, 'awaitingSeed');
  assert.deepEqual(shape(plain5(state({ marches: [resolved(1)] }))), [['rs:4248@47', 'battle', 'battle']]);
  assert.deepEqual(plain(state({ marches: [march('resolved')], chronicle: log })), []);
  // a march into a province where the viewer has no village waits for its own reading alike, and is told by that province's record
  const far = march('resolving', { dest: AWAY }), rec = [clash(47, 1, 5, 1)];
  const tick5 = ticker(state({ chronicleRead: R[0], marches: [far] }));
  for (const i of [1, 2]) assert.deepEqual(tick5(state({ chronicleRead: R[i], marches: [far], chronicle: rec })), []);
  const away = tick5(state({ chronicleRead: R[3], marches: [far], chronicle: rec }));
  assert.deepEqual(away.map(x => [x.id, x.kind, x.battle, x.tile]), [['rs:4248@47', 'battle', { p: 5, q: 1, bell: 47 }, 7]]);
});

test('one turn of one province is staged once: two hosts of the viewer\'s that arrive there in the same turn are two lines and one battle', () => {
  const R0 = reading(), R1 = reading(), R2 = reading();
  const second = (pipeline, o = {}) => march(pipeline, { entry: { host: '4249', arriveBell: 47 }, dest: { p: 2, q: 0, tile: 12 }, ...o });
  const both = () => ticker(state({ chronicleRead: R0, marches: [march('awaitingSeed'), second('awaitingSeed')] }));
  // resolved at the same look
  const tick = both();
  const told = tick(state({ chronicleRead: R0, marches: [resolved(1), second('resolved', { env: env(47, 1) })] }));
  assert.deepEqual(shape(told), [['rs:4248@47', 'battle', 'battle'], ['rs:4249@47', 'battle', 'again']], 'the first line\'s battle is played; the second offers it and says `again`');
  assert.deepEqual([told[1].battle, told[1].again, told[1].tile], [T47, true, 12], 'the same battle, on its own tile');
  assert.deepEqual([fields(told[0]), fields(told[1])], [['id', 'kind', 'bell', 'p', 'q', 'tile', 'battle'], ['id', 'kind', 'bell', 'p', 'q', 'tile', 'battle', 'again']], 'the first line says nothing of `again`');
  assert.match(told[1].text, CLASH);
  assert.deepEqual(tick(state({ chronicleRead: R1, marches: [resolved(1), second('resolved', { env: env(47, 1) })], chronicle: [clash(47, 1)] })), [], 'and the record adds nothing');
  // resolved at different looks (the second march's envelope came a reading later)
  const tick1 = both();
  assert.deepEqual(shape(tick1(state({ chronicleRead: R0, marches: [resolved(1), second('awaitingSeed')] }))), [['rs:4248@47', 'battle', 'battle']]);
  assert.deepEqual(shape(tick1(state({ chronicleRead: R1, marches: [resolved(1), second('resolved', { env: env(47, 1) })], chronicle: [clash(47, 1)] }))), [['rs:4249@47', 'battle', 'again']]);
  // …also when the first has left the list by then
  const tick2 = both();
  tick2(state({ chronicleRead: R0, marches: [resolved(1), second('awaitingSeed')] }));
  assert.deepEqual(tick2(state({ chronicleRead: R1, marches: [second('awaitingSeed')] })), []);
  assert.deepEqual(shape(tick2(state({ chronicleRead: R2, marches: [second('resolved', { env: env(47, 1) })] }))), [['rs:4249@47', 'battle', 'again']]);
  // both by the record, after the wait of rounds 1 and 2 (no envelope): one staging as well
  const tick3 = both();
  assert.deepEqual(tick3(state({ chronicleRead: R0, marches: [march('resolved'), second('resolved')] })), []);
  assert.deepEqual(shape(tick3(state({ chronicleRead: R1, marches: [march('resolved'), second('resolved')], chronicle: [clash(47, 1)] }))), [['rs:4248@47', 'battle', 'battle'], ['rs:4249@47', 'battle', 'again']]);
  // two arrivals nobody fought: two arrivals, nothing to stage
  const tick4 = both();
  assert.deepEqual(shape(tick4(state({ chronicleRead: R0, marches: [resolved(0), second('resolved', { env: env(47, 0) })] }))), [['rs:4248@47', 'march', null], ['rs:4249@47', 'march', null]]);
  // another turn, or another province, is another battle
  const next48 = { entry: { host: '4249', arriveBell: 48 }, dest: HOME }, far47 = { entry: { host: '4250', arriveBell: 47 }, dest: AWAY };
  const tick5 = ticker(state({ chronicleRead: R0, marches: [march('awaitingSeed'), march('awaitingSeed', next48), march('awaitingSeed', far47)] }));
  assert.deepEqual(shape(tick5(state({ chronicleRead: R0, marches: [resolved(1), march('resolved', { ...next48, env: env(48, 1) }), march('resolved', { ...far47, env: env(47, 1) })] }))),
    [['rs:4248@47', 'battle', 'battle'], ['rs:4249@48', 'battle', 'battle'], ['rs:4250@47', 'battle', 'battle']]);
  // a battle the province's own line has told of (no march of the viewer's was listed then) is not staged again by a march's line
  const tick6 = ticker(state({ chronicleRead: R0, marches: [] }));
  assert.deepEqual(shape(tick6(state({ chronicleRead: R1, marches: [], chronicle: [clash(47, 1)] }))), [['cl:2,0,47', 'battle', 'battle']]);
  assert.deepEqual(tick6(state({ chronicleRead: R1, marches: [march('awaitingSeed')], chronicle: [clash(47, 1)] })), [], 'the march comes into the list, its facts not read yet');
  assert.deepEqual(shape(tick6(state({ chronicleRead: R2, marches: [resolved(1)], chronicle: [clash(47, 1)] }))), [['rs:4248@47', 'battle', 'again']]);
  // a line that says nobody fought has told of its turn as well, at the very look it is made: a line of another
  // host made there without knowing — a clash — is not the first, and its battle is not played
  const R3 = reading();
  const tick7 = both();
  assert.deepEqual(tick7(state({ chronicleRead: R0, marches: [march('awaitingSeed'), second('resolved')] })), [], 'the second is seen resolved, nothing known: waits');
  assert.deepEqual(tick7(state({ chronicleRead: R1, marches: [march('awaitingSeed'), second('resolved')] })), [], 'one reading');
  assert.deepEqual(shape(tick7(state({ chronicleRead: R2, marches: [resolved(0), second('resolved')] }))), [['rs:4248@47', 'march', null], ['rs:4249@47', 'battle', 'again']],
    'the second reading ends the wait at the look the first march says nobody fought');
  assert.deepEqual(ids(tick7(state({ chronicleRead: R3, marches: [resolved(0), second('resolved')], chronicle: [clash(47, 0)] }))), ['rq:4249@47'], 'and the record sets the second line right');
  // the lines of the marches in the list come first, then those of marches kept off it: the first of them is the one whose battle is played
  const WHO = { key: 'cluster|program|season|wallet-A', world: 'w1' }, mine = o => state({ marchesRead: WHO, ...o });
  const tick8 = ticker(mine({ chronicleRead: R0, marches: [march('awaitingSeed'), second('awaitingSeed')] }));
  assert.deepEqual(tick8(mine({ chronicleRead: R0, marches: [march('awaitingSeed'), second('resolved')] })), [], 'the second waits');
  assert.deepEqual(tick8(mine({ chronicleRead: R0, marches: [march('awaitingSeed')] })), [], 'and leaves the list');
  assert.deepEqual(shape(tick8(mine({ chronicleRead: R1, marches: [resolved(1)], chronicle: [clash(47, 1)] }))), [['rs:4248@47', 'battle', 'battle'], ['rs:4249@47', 'battle', 'again']]);
  // a turn the province's own quiet line told of — nobody fought — is told of: a march's line made later without
  // knowing (the record is no longer among those the page keeps) says a clash, and does not play one
  const tick9 = ticker(state({ chronicleRead: R0, marches: [] }));
  assert.deepEqual(tick9(state({ chronicleRead: R1, marches: [], chronicle: [clash(47, 0)] })).map(x => [x.id, x.quiet]), [['cl:2,0,47', true]]);
  assert.deepEqual([...tick9.snap().said], ['2,0,47']);
  assert.deepEqual(tick9(state({ chronicleRead: R1, marches: [march('awaitingSeed')], chronicle: [] })), []);
  assert.deepEqual(tick9(state({ chronicleRead: R1, marches: [march('resolved')], chronicle: [] })), []);
  assert.deepEqual(tick9(state({ chronicleRead: R2, marches: [march('resolved')], chronicle: [] })), []);
  assert.deepEqual(shape(tick9(state({ chronicleRead: R3, marches: [march('resolved')], chronicle: [] }))), [['rs:4248@47', 'battle', 'again']]);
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
  assert.deepEqual(shape(told), [['rs:4248@47', 'march', null]]);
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
  assert.deepEqual(shape(blind), [['rs:4248@47', 'battle', 'battle']]);
  assert.equal(blind[0].tile, 7);
  assert.deepEqual(tick1(mine({ chronicleRead: R[3], marches: [] })), [], 'kept: a second look is owed');
  assert.equal(tick1.snap().kept.get('4248:47').told, 'unread');
  const right = tick1(mine({ chronicleRead: R[4], marches: [], chronicle: [clash(47, 0, 5, 1)] }));
  assert.deepEqual(right.map(x => [x.id, x.tile]), [['rq:4248@47', 7]]);
  assert.deepEqual(tick1(mine({ chronicleRead: R[5], marches: [], chronicle: [clash(47, 0, 5, 1)] })), []);
  // the march comes back into the list (the player looks at that village again): the same march, under the same count
  const tick2 = ticker(mine({ chronicleRead: R[0], marches: [far('awaitingSeed')] }));
  tick2(mine({ chronicleRead: R[0], marches: [far('resolved')] }));
  assert.deepEqual(tick2(mine({ chronicleRead: R[1], marches: [] })), []);
  assert.deepEqual(tick2(mine({ chronicleRead: R[1], marches: [far('resolved')] })), [], 'back in the list: it still waits');
  assert.equal(tick2.snap().kept.size, 0);
  assert.equal(tick2.snap().marches.get('4248').wait.reads, 1, 'one reading counted, as before it left');
  assert.deepEqual(shape(tick2(mine({ chronicleRead: R[2], marches: [far('resolved')] }))), [['rs:4248@47', 'battle', 'battle']], 'the second reading');
  // …and one that was resolved by its summary when it came back is told by it
  const tick3 = ticker(mine({ chronicleRead: R[0], marches: [far('awaitingSeed')] }));
  tick3(mine({ chronicleRead: R[0], marches: [far('resolved')] }));
  tick3(mine({ chronicleRead: R[0], marches: [] }));
  assert.deepEqual(shape(tick3(mine({ chronicleRead: R[0], marches: [far('resolved', { env: env(47, 0) })] }))), [['rs:4248@47', 'march', null]]);
  // the same host marches again while the line of its last march waits: the last march is still told, the new one is its own
  const again = far('open', { entry: { host: '4248', arriveBell: 52 }, facts: { pipeline: 'open', slotPresent: false, settleReady: false } });
  const tick4 = ticker(mine({ chronicleRead: R[0], marches: [far('awaitingSeed')] }));
  tick4(mine({ chronicleRead: R[0], marches: [far('resolved')] }));
  assert.deepEqual(tick4(mine({ chronicleRead: R[0], nowBell: 50, marches: [again] })), []);
  assert.deepEqual([...tick4.snap().kept.keys()], ['4248:47']);
  assert.deepEqual([tick4.snap().marches.get('4248').bell, tick4.snap().marches.get('4248').pipeline, tick4.snap().marches.get('4248').wait], [52, 'open', undefined], 'the new march starts afresh');
  const old = tick4(mine({ chronicleRead: R[1], nowBell: 51, marches: [again], chronicle: [clash(47, 0, 5, 1)] }));
  assert.deepEqual(old.map(x => [x.id, x.kind]), [['rs:4248@47', 'march']], 'the march of turn 47, by its record');
  assert.match(old[0].text, QUIET);
  assert.deepEqual(tick4(mine({ chronicleRead: R[2], nowBell: 51, marches: [again], chronicle: [clash(47, 0, 5, 1)] })), []);
  const next = tick4(mine({ chronicleRead: R[2], nowBell: 54, marches: [{ ...again, facts: { pipeline: 'resolved', slotPresent: true, settleReady: false }, env: env(52, 1) }], chronicle: [clash(47, 0, 5, 1)] }));
  assert.deepEqual(next.map(x => [x.id, x.kind, x.battle]), [['rv:4248@52', 'march', undefined], ['rs:4248@52', 'battle', { p: 5, q: 1, bell: 52 }]], 'the march of turn 52');
  // the host marches again after a line made without knowing, into the viewer's own province; the record of the last march's turn is then read: set right, never told as the province's own
  const home52 = march('open', { entry: { host: '4248', arriveBell: 52 }, facts: { pipeline: 'open', slotPresent: false, settleReady: false } });
  const tick5 = ticker(mine({ chronicleRead: R[0] }));
  for (const r of [R[0], R[1]]) tick5(mine({ chronicleRead: r, marches: [march('resolved')] }));
  assert.deepEqual(shape(tick5(mine({ chronicleRead: R[2], marches: [march('resolved')] }))), [['rs:4248@47', 'battle', 'battle']]);
  assert.deepEqual(tick5(mine({ chronicleRead: R[3], nowBell: 50, marches: [home52] })), []);
  assert.deepEqual(ids(tick5(mine({ chronicleRead: R[4], nowBell: 50, marches: [home52], chronicle: [clash(47, 0)] }))), ['rq:4248@47']);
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
  // a march that leaves the list unresolved AFTER its arrival turn ended, with nothing known of its turn, is kept off the
  // list for its turn's record (fix-loop22, LP22-4); back in the list resolved, its line is made — once
  const tick9 = ticker(mine({ chronicleRead: R[0] }));
  assert.deepEqual(tick9(mine({ chronicleRead: R[0], marches: [] })), []);
  assert.deepEqual([tick9.snap().kept.size, tick9.snap().kept.get('4248:47').pipeline, tick9.snap().kept.get('4248:47').wait], [1, 'awaitingSeed', undefined]);
  assert.deepEqual(shape(tick9(mine({ chronicleRead: R[1], marches: [resolved(1)] }))), [['rs:4248@47', 'battle', 'battle']]);
  assert.deepEqual(tick9(mine({ chronicleRead: R[2], marches: [resolved(1)] })), [], 'once');
  // …and one that leaves it while its arrival turn has not ended is forgotten: back in the list it is seen for the first time
  const tick9b = ticker(mine({ chronicleRead: R[0], nowBell: 47 }));
  assert.deepEqual(tick9b(mine({ chronicleRead: R[0], nowBell: 47, marches: [] })), []);
  assert.equal(tick9b.snap().kept.size, 0);
  assert.deepEqual(tick9b(mine({ chronicleRead: R[1], marches: [resolved(1)] })), [], 'resolved when it is seen again: not news (as ever)');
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
  // march —: `dest: lf?.dest ?? sentMarchDest(t, …)` and `pipeline: lf?.pipeline ?? null` when that turn's region record
  // was not read. Since the main line's fix-loop24 the destination is the one this page sent the march to, from its
  // departure on, while the page holds the order; a look with none — the page holds no order of it and the transit is
  // not gathered yet — is what the looks without a destination below stand for)
  const loose = (pipeline, dest, o = {}) => ({ entry: null, transit: { slot: 0, state: 2, hostId: 4248n, arriveBell: 47 }, dest, facts: { nowBell: 49, pipeline, slotPresent: !!pipeline, settleReady: false }, ...o });
  const tick = ticker(state({ chronicleRead: R[0], marches: [loose('awaitingSeed', AWAY)] }));
  assert.deepEqual(tick(state({ chronicleRead: R[0], marches: [loose('resolved', AWAY)] })), [], 'resolved, nothing known: waits');
  assert.deepEqual(tick(state({ chronicleRead: R[1], marches: [loose(null, null)] })), [], 'the turn\'s facts did not come: no destination, no stage');
  assert.deepEqual(tick.snap().marches.get('4248').dest, AWAY, 'the destination it had is kept');
  assert.equal(tick.snap().marches.get('4248').wait.reads, 1, 'and the wait goes on');
  const told = tick(state({ chronicleRead: R[2], marches: [loose('resolved', AWAY)], chronicle: [clash(47, 1, 5, 1)] }));
  assert.deepEqual(shape(told), [['rs:4248@47', 'battle', 'battle']]);
  assert.deepEqual([told[0].p, told[0].q, told[0].tile], [5, 1, 7]);
  // the line is made also at the very look that names no destination, when the readings have come
  const tick1 = ticker(state({ chronicleRead: R[0], marches: [loose('awaitingSeed', AWAY)] }));
  tick1(state({ chronicleRead: R[0], marches: [loose('resolved', AWAY)] }));
  tick1(state({ chronicleRead: R[1], marches: [loose(null, null)] }));
  assert.deepEqual(tick1(state({ chronicleRead: R[2], marches: [loose(null, null)] })).map(x => [x.id, x.p, x.q, x.tile]), [['rs:4248@47', 5, 1, 7]]);
  // a destination without a tile (a gathered transit names the province alone): the line has no tile of its own
  const tick2 = ticker(state({ chronicleRead: R[0], marches: [loose('awaitingSeed', { p: 5, q: 1 })] }));
  const bare = tick2(state({ chronicleRead: R[0], marches: [loose('resolved', { p: 5, q: 1 }, { env: env(47, 1) })] }));
  assert.deepEqual(shape(bare), [['rs:4248@47', 'battle', 'battle']]);
  assert.equal('tile' in bare[0], false);
  // …nor has the line of an arrival nobody fought, or the line that sets one right
  const tick2q = ticker(state({ chronicleRead: R[0], marches: [loose('awaitingSeed', { p: 5, q: 1 })] }));
  const calm = tick2q(state({ chronicleRead: R[0], marches: [loose('resolved', { p: 5, q: 1 }, { env: env(47, 0) })] }));
  assert.deepEqual([calm[0].kind, 'tile' in calm[0]], ['march', false]);
  const tick2r = ticker(state({ chronicleRead: R[0], marches: [loose('awaitingSeed', { p: 5, q: 1 })] }));
  for (const r of [R[0], R[1]]) tick2r(state({ chronicleRead: r, marches: [loose('resolved', { p: 5, q: 1 })] }));
  assert.equal(tick2r(state({ chronicleRead: R[2], marches: [loose('resolved', { p: 5, q: 1 })] })).length, 1);
  const right = tick2r(state({ chronicleRead: R[3], marches: [loose('resolved', { p: 5, q: 1 })], chronicle: [clash(47, 0, 5, 1)] }));
  assert.deepEqual([right[0].id, 'tile' in right[0]], ['rq:4248@47', false]);
  // named with its tile — in its arrival turn, by the page's own order — and then by its province alone — by the
  // transit, once it is gathered —: the tile it had is kept, and the line carries it
  const tick5 = ticker(state({ chronicleRead: R[0], marches: [loose('awaitingSeed', AWAY)] }));
  const gathered = state({ chronicleRead: R[0], marches: [loose('resolved', { p: 5, q: 1 }, { env: env(47, 1) })] });
  const whole = tick5(gathered);
  assert.deepEqual(whole.map(x => [x.id, x.p, x.q, x.tile]), [['rs:4248@47', 5, 1, 7]]);
  assert.deepEqual(tick5.snap().marches.get('4248').dest, AWAY);
  assert.equal(FEED.noticeTile(whole[0], gathered), 7, 'placed on the tile the host came to, which the list no longer names');
  // …through the looks of a wait, one of which names no destination at all
  const tick6 = ticker(state({ chronicleRead: R[0], marches: [loose('awaitingSeed', AWAY)] }));
  assert.deepEqual(tick6(state({ chronicleRead: R[0], marches: [loose('resolved', { p: 5, q: 1 })] })), []);
  assert.deepEqual(tick6(state({ chronicleRead: R[1], marches: [loose(null, null)] })), []);
  assert.deepEqual(tick6(state({ chronicleRead: R[1], marches: [loose('resolved', { p: 5, q: 1 })] })), []);
  assert.deepEqual(tick6(state({ chronicleRead: R[2], marches: [loose('resolved', { p: 5, q: 1 })], chronicle: [clash(47, 0, 5, 1)] })).map(x => [x.id, x.kind, x.tile]), [['rs:4248@47', 'march', 7]]);
  // …and when the march has left the list by the time its line is made
  const tick7 = ticker(state({ chronicleRead: R[0], marches: [loose('awaitingSeed', AWAY)] }));
  tick7(state({ chronicleRead: R[0], marches: [loose('resolved', { p: 5, q: 1 })] }));
  const off = state({ chronicleRead: R[1], marches: [], chronicle: [clash(47, 1, 5, 1)] });
  const late = tick7(off);
  assert.deepEqual(late.map(x => [x.id, x.kind, x.tile]), [['rs:4248@47', 'battle', 7]]);
  assert.equal(FEED.noticeTile(late[0], off), 7);
  // the tile is that province's: a destination named in another province does not take it, and one named with a tile of its own has its own
  const tick8 = ticker(state({ chronicleRead: R[0], marches: [loose('awaitingSeed', AWAY)] }));
  const moved = tick8(state({ chronicleRead: R[0], marches: [loose('resolved', { p: 2, q: 0 }, { env: env(47, 1) })] }));
  assert.deepEqual([moved[0].p, moved[0].q, 'tile' in moved[0]], [2, 0, false]);
  for (const other of [{ p: 5, q: 2 }, { p: 4, q: 1 }]) {
    const t = ticker(state({ chronicleRead: R[0], marches: [loose('awaitingSeed', AWAY)] }));
    const line = t(state({ chronicleRead: R[0], marches: [loose('resolved', other, { env: env(47, 1) })] }))[0];
    assert.deepEqual([line.p, line.q, 'tile' in line], [other.p, other.q, false], 'a province that shares one coordinate with it is another province');
  }
  const tick9 = ticker(state({ chronicleRead: R[0], marches: [loose('awaitingSeed', AWAY)] }));
  assert.deepEqual(tick9(state({ chronicleRead: R[0], marches: [loose('resolved', { p: 5, q: 1, tile: 8 }, { env: env(47, 1) })] })).map(x => x.tile), [8]);
  // never named: resolved, and nothing can be told; named at a later look: told then
  const tick3 = ticker(state({ chronicleRead: R[0], marches: [loose('awaitingSeed', null)] }));
  assert.deepEqual(tick3(state({ chronicleRead: R[0], marches: [loose('resolved', null, { env: env(47, 1) })] })), []);
  assert.equal(tick3.snap().marches.get('4248').pipeline, 'awaitingSeed', 'it stays as it was');
  assert.deepEqual(tick3(state({ chronicleRead: R[1], marches: [loose('resolved', null, { env: env(47, 1) })] })), []);
  assert.deepEqual(shape(tick3(state({ chronicleRead: R[2], marches: [loose('resolved', AWAY, { env: env(47, 1) })] }))), [['rs:4248@47', 'battle', 'battle']]);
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
  assert.deepEqual(shape(tick3(of(A, { chronicleRead: R[0], marches: [resolved(1)] }))), [['rs:4248@47', 'battle', 'battle']]);
  assert.deepEqual([...tick3.snap().said], ['2,0,47']);
  const W2 = { ...A, world: 'w2' }, m2 = o => march('awaitingSeed', { entry: { host: '4300', arriveBell: 47 }, ...o });
  assert.deepEqual(tick3(of(W2, { chronicleRead: R[1], marches: [m2()] })), []);
  assert.equal(tick3.snap().said.size, 0);
  assert.deepEqual(shape(tick3(of(W2, { chronicleRead: R[1], marches: [m2({ facts: { pipeline: 'resolved', slotPresent: true, settleReady: false }, env: env(47, 1) })] }))), [['rs:4300@47', 'battle', 'battle']], 'staged: this world has not seen it');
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
  assert.deepEqual(shape(tick4(of(WB, { chronicleRead: R[1], marches: [away('resolved', { env: env(47, 1) })], chronicle: [] }))), [['rs:4248@47', 'battle', 'battle']]);
  assert.deepEqual(tick4(of(WB, { chronicleRead: R[2], marches: [away('resolved', { env: env(47, 1) })], chronicle: [clash(47, 1, 5, 1)] })), []);
  // a march remembered in one world is not the same host's march of that turn in another: there it is seen for the first time, and told when its turn is resolved
  const tick5 = ticker(of(A, { chronicleRead: R[0] }));
  assert.equal(tick5(of(A, { chronicleRead: R[0], marches: [resolved(1)] })).length, 1);
  assert.deepEqual(tick5(of(A, { chronicleRead: R[0], marches: [] })), []);
  assert.deepEqual([...tick5.snap().kept.keys()], ['4248:47']);
  assert.deepEqual(tick5(of(W2, { chronicleRead: R[1], marches: [march('awaitingSeed')] })), []);
  assert.deepEqual([tick5.snap().kept.size, tick5.snap().marches.get('4248').pipeline], [0, 'awaitingSeed']);
  assert.deepEqual(shape(tick5(of(W2, { chronicleRead: R[1], marches: [resolved(1)] }))), [['rs:4248@47', 'battle', 'battle']]);
  // what the other world was told of is not this world's at the very look of the change either: its record of that turn is its own news…
  const tick6 = ticker(of(A, { chronicleRead: R[0] }));
  tick6(of(A, { chronicleRead: R[0], marches: [resolved(1)] }));
  assert.deepEqual(shape(tick6(of(W2, { chronicleRead: R[1], marches: [], chronicle: [clash(47, 1)] }))), [['cl:2,0,47', 'battle', 'battle']]);
  // …and a line made at that look (the lists are compared as ever: the same host id, the same turn) stages its battle
  const second = (pipeline, o = {}) => march(pipeline, { entry: { host: '4249', arriveBell: 47 }, dest: { p: 2, q: 0, tile: 12 }, ...o });
  const tick7 = ticker(of(A, { chronicleRead: R[0], marches: [march('awaitingSeed'), second('awaitingSeed')] }));
  assert.equal(tick7(of(A, { chronicleRead: R[0], marches: [resolved(1), second('awaitingSeed')] })).length, 1);
  assert.deepEqual(shape(tick7(of(W2, { chronicleRead: R[1], marches: [second('resolved', { env: env(47, 1) })] }))), [['rs:4249@47', 'battle', 'battle']]);
  // a march that waits in one world, kept off its list, is not the same host's march of that turn in another: seen
  // there for the first time, resolved, it is not news — and nothing is said to have been told of its turn there
  const tick8 = ticker(of(A, { chronicleRead: R[0] }));
  assert.deepEqual(tick8(of(A, { chronicleRead: R[0], marches: [march('resolved')] })), [], 'waits');
  assert.deepEqual(tick8(of(A, { chronicleRead: R[0], marches: [] })), []);
  assert.deepEqual([...tick8.snap().kept.keys()], ['4248:47']);
  assert.deepEqual(tick8(of(W2, { chronicleRead: R[1], marches: [resolved(1)] })), [], 'first seen in the other world, resolved: not news');
  assert.equal(tick8.snap().said.size, 0);
  assert.deepEqual(shape(tick8(of(W2, { chronicleRead: R[2], marches: [resolved(1)], chronicle: [clash(47, 1)] }))), [['cl:2,0,47', 'battle', 'battle']], 'its record is the only word of it there');
});

test('another world is pinned: the chronicle the page still holds — the former world\'s, until its own reading begins — says nothing of the new world\'s marches, however many looks fall in between, and its readings are not counted', () => {
  const R = Array.from({ length: 8 }, () => reading());
  // (a world's mark as the page writes it: the pin's generation, then the pinned addresses. Two worlds are two sets of addresses)
  const KEY = 'cluster|program|season|wallet', A = '1|cluster|programA|seasonA', B = '2|cluster|programB|seasonB';
  /** The page's state: the marches as read for world `m` (null: the list emptied and marked not read), the chronicle of world `c`. */
  const page = (m, c, o) => state({ marchesRead: m ? { key: KEY, world: m } : null, chronicleWorld: c, ...o });
  // the former world's chronicle says: province 2,0, turn 47, a fight. In the new world a march of the viewer's
  // arrives in that province in that turn, and nobody fights
  const old = [clash(47, 1)];
  const tick = ticker(page(A, A, { chronicleRead: R[0], marches: [], chronicle: old }));
  assert.deepEqual(tick(page(null, A, { chronicleRead: R[0], marches: [], chronicle: old })), [], 'the list is emptied');
  // the new world's marches are read, and the page looks — once a second, and at each painting of a season with
  // keeps (controller.mjs refreshConquest) — before the chronicle's own reading begins
  for (const look of [1, 2, 3]) {
    assert.deepEqual(tick(page(B, A, { chronicleRead: R[0], marches: [march('awaitingSeed')], chronicle: old })), [], `look ${look} under the former world's chronicle`);
    const m = tick.snap().marches.get('4248');
    assert.deepEqual([m.pipeline, m.wait, 'eng' in m, [...tick.snap().held]], ['awaitingSeed', undefined, false, []], 'that record is no word of this march');
  }
  // the new world's chronicle, reading after reading: it has no record of turn 47 yet
  for (const i of [1, 1, 2, 3]) assert.deepEqual(tick(page(B, B, { chronicleRead: R[i], marches: [march('awaitingSeed')], chronicle: [] })), [], 'nothing is told before the turn is resolved');
  const told = tick(page(B, B, { chronicleRead: R[3], marches: [resolved(0)], chronicle: [] }));
  assert.deepEqual(shape(told), [['rs:4248@47', 'march', null]], 'told when ITS turn is resolved, as what it was');
  assert.match(told[0].text, QUIET);
  assert.deepEqual(tick(page(B, B, { chronicleRead: R[4], marches: [resolved(0)], chronicle: [clash(47, 0)] })), []);
  // the other way round: the former world's record says nobody fought; in the new world that turn is a fight
  const calm = [clash(47, 0)];
  const tick1 = ticker(page(A, A, { chronicleRead: R[0], marches: [], chronicle: calm }));
  tick1(page(null, A, { chronicleRead: R[0], marches: [], chronicle: calm }));
  for (const look of [1, 2]) assert.deepEqual(tick1(page(B, A, { chronicleRead: R[0], marches: [march('awaitingSeed')], chronicle: calm })), [], `look ${look}`);
  for (const i of [1, 2]) assert.deepEqual(tick1(page(B, B, { chronicleRead: R[i], marches: [march('awaitingSeed')], chronicle: [] })), []);
  assert.deepEqual(shape(tick1(page(B, B, { chronicleRead: R[2], marches: [resolved(2)], chronicle: [] }))), [['rs:4248@47', 'battle', 'battle']], 'a battle, and played: nothing has told of it in this world');
  assert.deepEqual(tick1(page(B, B, { chronicleRead: R[3], marches: [resolved(2)], chronicle: [clash(47, 2)] })), []);
  // a march seen resolved under the former world's chronicle, its envelope not read: that chronicle's record does
  // not make its line; it waits, and that chronicle's readings are not counted…
  const tick2 = ticker(page(A, A, { chronicleRead: R[0], marches: [], chronicle: old }));
  tick2(page(null, A, { chronicleRead: R[0], marches: [], chronicle: old }));
  assert.deepEqual(tick2(page(B, A, { chronicleRead: R[0], marches: [march('awaitingSeed')], chronicle: old })), []);
  assert.deepEqual(tick2(page(B, A, { chronicleRead: R[0], marches: [march('resolved')], chronicle: old })), [], 'seen resolved: no line by the former world\'s record');
  assert.deepEqual(tick2.snap().marches.get('4248').wait, { read: null, reads: 0, seen: true }, 'it waits, counted under no reading');
  assert.deepEqual(tick2(page(B, A, { chronicleRead: R[1], marches: [march('resolved')], chronicle: old })), []);
  assert.deepEqual(tick2.snap().marches.get('4248').wait, { read: null, reads: 0, seen: true }, 'a reading of the former world\'s chronicle is not counted');
  assert.deepEqual(tick2(page(B, B, { chronicleRead: R[2], marches: [march('resolved')], chronicle: [] })), [], 'the new world\'s first reading: one');
  assert.deepEqual(tick2.snap().marches.get('4248').wait, { read: R[2], reads: 1, seen: true });
  assert.deepEqual(shape(tick2(page(B, B, { chronicleRead: R[3], marches: [march('resolved')], chronicle: [] }))), [['rs:4248@47', 'battle', 'battle']], 'the second: told without knowing, as a clash');
  // …and the new world's own record, in its first reading, ends the wait
  const tick3 = ticker(page(A, A, { chronicleRead: R[0], marches: [], chronicle: old }));
  tick3(page(null, A, { chronicleRead: R[0], marches: [], chronicle: old }));
  tick3(page(B, A, { chronicleRead: R[0], marches: [march('awaitingSeed')], chronicle: old }));
  assert.deepEqual(tick3(page(B, A, { chronicleRead: R[0], marches: [march('resolved')], chronicle: old })), []);
  assert.deepEqual(shape(tick3(page(B, B, { chronicleRead: R[1], marches: [march('resolved')], chronicle: [clash(47, 0)] }))), [['rs:4248@47', 'march', null]]);
  // the rule is the same for a march kept off the list (a state the page is not known to reach — the list's mark
  // changes with the world, and what is kept is not carried over that —: held to the rule all the same)
  const tick4 = ticker(page(B, B, { chronicleRead: R[0] }));
  assert.deepEqual(tick4(page(B, B, { chronicleRead: R[0], marches: [march('resolved')] })), [], 'waits');
  assert.deepEqual(tick4(page(B, A, { chronicleRead: R[0], marches: [], chronicle: old })), [], 'off the list, under a chronicle of another world');
  assert.deepEqual([tick4.snap().kept.get('4248:47').pipeline, tick4.snap().kept.get('4248:47').wait], ['awaitingSeed', { read: R[0], reads: 0, seen: true }]);
  // which world a chronicle is of is said in the words of the marches' world; a state that names none for its
  // chronicle is taken to be of the marches' (the other tests of this file), and a page pinned to no world says null for both
  const one = (marchesRead, o) => { const t = ticker(state({ marchesRead, chronicleRead: R[0], ...o })); t(state({ marchesRead, chronicleRead: R[1], chronicle: [clash(47, 1)], ...o })); return t.snap().marches.get('4248').wait?.eng; };
  assert.equal(one({ key: KEY, world: B }, {}), 1, 'no world named for the chronicle');
  assert.equal(one({ key: KEY, world: null }, { chronicleWorld: null }), 1, 'pinned to no world');
  assert.equal(one({ key: KEY }, { chronicleWorld: null }), 1, 'a list mark that names no world');
  assert.equal(one({ key: KEY, world: B }, { chronicleWorld: B }), 1);
  assert.equal(one({ key: KEY, world: B }, { chronicleWorld: A }), undefined, 'another world\'s');
  assert.equal(one({ key: KEY, world: B }, { chronicleWorld: null }), undefined, 'a chronicle of no pinned world is not world B\'s');
  assert.equal(one(undefined, { chronicleWorld: A }), 1, 'a state that does not say what its marches were read for compares nothing');
});

test('a look inside the first reading of a chronicle — its pages come one by one, and it is marked read at its end — does not end a wait: the wait is counted from the readings that end', () => {
  const R1 = reading(), R2 = reading();
  const page = o => state({ marchesRead: { key: 'cluster|program|season|wallet', world: 'w' }, chronicleWorld: 'w', chronicleRead: undefined, ...o });
  // (the page has just opened, or another world's chronicle has just been forgotten: the first page is in, the reading has not ended)
  const tick = ticker(page());
  assert.deepEqual(tick(page({ marches: [march('resolved')] })), [], 'seen resolved, nothing known, no reading to count from: it waits');
  assert.deepEqual(tick.snap().marches.get('4248').wait, { read: null, reads: 0, seen: true });
  assert.deepEqual(tick(page({ marches: [march('resolved')] })), [], 'another look inside the reading');
  assert.deepEqual(tick.snap().marches.get('4248').wait, { read: null, reads: 0, seen: true });
  assert.deepEqual(tick(page({ chronicleRead: R1, marches: [march('resolved')] })), [], 'the reading ends: one');
  assert.deepEqual(tick.snap().marches.get('4248').wait, { read: R1, reads: 1, seen: true });
  assert.deepEqual(tick(page({ chronicleRead: R1, marches: [march('resolved')] })), []);
  assert.deepEqual(shape(tick(page({ chronicleRead: R2, marches: [march('resolved')] }))), [['rs:4248@47', 'battle', 'battle']], 'two: told');
  // a reading that ends without having come is not counted, here as elsewhere
  const tick0 = ticker(page());
  tick0(page({ marches: [march('resolved')] }));
  assert.deepEqual(tick0(page({ chronicleRead: reading(false), marches: [march('resolved')] })), []);
  assert.equal(tick0.snap().marches.get('4248').wait.reads, 0);
  // what the pages bring is this world's: a record in one of them ends the wait at once
  const tick1 = ticker(page());
  tick1(page({ marches: [march('resolved')] }));
  assert.deepEqual(shape(tick1(page({ marches: [march('resolved')], chronicle: [clash(47, 0)] }))), [['rs:4248@47', 'march', null]]);
  // the record first (in a page), then the march's own reading
  const tick2 = ticker(page());
  assert.deepEqual(tick2(page({ chronicle: [clash(47, 1)] })), []);
  assert.deepEqual([tick2.snap().marches.get('4248').wait, [...tick2.snap().held]], [{ read: null, reads: 0, eng: 1 }, ['2,0,47']]);
  assert.deepEqual(shape(tick2(page({ marches: [resolved(1)], chronicle: [clash(47, 1)] }))), [['rs:4248@47', 'battle', 'battle']]);
  // a march kept off the list waits there alike
  const tick3 = ticker(page());
  tick3(page({ marches: [march('resolved')] }));
  assert.deepEqual(tick3(page({ marches: [] })), []);
  assert.deepEqual(tick3.snap().kept.get('4248:47').wait, { read: null, reads: 0, seen: true });
  assert.deepEqual(tick3(page({ chronicleRead: R1, marches: [] })), []);
  assert.deepEqual(ids(tick3(page({ chronicleRead: R2, marches: [] }))), ['rs:4248@47']);
  // a plain state — it says neither what its marches were read for nor how its chronicle was read — has nothing to wait by, and does not wait
  const plain = ticker(state());
  assert.deepEqual(shape(plain(state({ marches: [march('resolved')] }))), [['rs:4248@47', 'battle', 'battle']]);
});

test('one id, one line, one march: a host that marched again may have the line of its march in the list and the line of its last march, kept off the list, at one look — each carries its own arrival turn in its id (marchLineId)', () => {
  const R = Array.from({ length: 4 }, () => reading()), far = (pipeline, o = {}) => march(pipeline, { dest: AWAY, ...o });
  const m52 = far('resolved', { entry: { host: '4248', arriveBell: 52 }, env: env(52, 1) });
  const tick = ticker(state({ chronicleRead: R[0], marches: [far('awaitingSeed')] }));
  const a = tick(state({ chronicleRead: R[0], marches: [far('resolved')] }));
  assert.deepEqual(a, [], 'the march of turn 47 is seen resolved, nothing known: it waits');
  // the next look: the host's new march (turn 52), seen for the first time and resolved, is told against the host's
  // last march in the list — as ever —, and the record of turn 47 is read
  const now = state({ chronicleRead: R[1], nowBell: 54, marches: [m52], chronicle: [clash(47, 0, 5, 1)] });
  const b = tick(now);
  assert.deepEqual(b.map(x => [x.id, x.kind, x.tile]), [['rs:4248@52', 'battle', 7], ['rs:4248@47', 'march', 7]]);
  assert.match(b[0].text, /の衝突が決着しました（ターン 52 の到着）$/);
  assert.deepEqual(b[0].battle, { p: 5, q: 1, bell: 52 });
  assert.match(b[1].text, QUIET);
  assert.deepEqual(ids(FEED.pushFeed(FEED.pushFeed([], a, 1000), b, 2000)), ['rs:4248@47', 'rs:4248@52'], 'the list keeps both: one line an id (it kept one of the two while the id was the host\'s alone)');
  // each is placed on its tile and is a result of the turn — the arrival marked, the battle played —, and neither is told again
  assert.deepEqual(b.map(x => FEED.noticeTile(x, now)), [7, 7]);
  const { feed, cues } = stage();
  assert.deepEqual(feed(54, b, now).items.map(x => [x.id, x.kind, x.plays]), [['rs:4248@47', 'arrival', false], ['rs:4248@52', 'battle', true]]);
  assert.equal(cues.length, 1);
  assert.deepEqual(tick({ ...now, chronicleRead: R[2] }), []);
  // the kept march's line alone at its look: the same id as it would have had beside its host's next march
  const open52 = far('open', { entry: { host: '4248', arriveBell: 52 }, facts: { pipeline: 'open', slotPresent: false, settleReady: false } });
  const tick1 = ticker(state({ chronicleRead: R[0], marches: [far('awaitingSeed')] }));
  tick1(state({ chronicleRead: R[0], marches: [far('resolved')] }));
  tick1(state({ chronicleRead: R[0], nowBell: 50, marches: [open52] }));
  assert.deepEqual(ids(tick1(state({ chronicleRead: R[1], nowBell: 51, marches: [open52], chronicle: [clash(47, 0, 5, 1)] }))), ['rs:4248@47']);
  // two kept marches of one host told at one look: each by its own turn
  const WHO = { key: 'cluster|program|season|wallet-A', world: 'w1' }, mine = o => state({ marchesRead: WHO, ...o });
  const tick2 = ticker(mine({ chronicleRead: R[0], marches: [far('awaitingSeed')] }));
  tick2(mine({ chronicleRead: R[0], marches: [far('resolved')] }));
  tick2(mine({ chronicleRead: R[0], nowBell: 54, marches: [far('awaitingSeed', { entry: { host: '4248', arriveBell: 52 } })] }));
  tick2(mine({ chronicleRead: R[0], nowBell: 54, marches: [far('resolved', { entry: { host: '4248', arriveBell: 52 } })] }));
  assert.deepEqual(tick2(mine({ chronicleRead: R[0], nowBell: 54, marches: [] })), []);
  assert.deepEqual([...tick2.snap().kept.keys()], ['4248:47', '4248:52']);
  const two = tick2(mine({ chronicleRead: R[1], nowBell: 54, marches: [], chronicle: [clash(47, 0, 5, 1), clash(52, 1, 5, 1)] }));
  assert.deepEqual(two.map(x => [x.id, x.kind]), [['rs:4248@47', 'march'], ['rs:4248@52', 'battle']]);
});

test('the place a line names: the destination as last named, by what stood there while the arrival turn had not ended', () => {
  const R = Array.from({ length: 3 }, () => reading());
  // (a camp stands on tile 9 of province 2,0 — hud/place.mjs tileWhat reads the Province the page holds —; the clash of turn 47 clears it)
  const camp = on => ({ provinces: new Map([['2,0', { province: { camp: { state: on ? 1 : 0, tile: 9 } } }]]) });
  const CAMP = /^蛮族の野営地(の衝突が決着しました|に着きました)/;
  // told at the look that has it resolved: by the name of the look before
  // (the name is kept in every language beside it — the main line's B11 round 2 —, and a line names the place by it in
  //  each: its English says the camp too, not the Japanese word, and not the province the tile has become)
  // (the English sentence writes the name inside itself: "The clash at the barbarian camp is resolved …")
  const CAMP_NAMES = { ja: '蛮族の野営地', en: 'Barbarian camp' }, CAMP_EN = /barbarian camp/i, NOT_EN = /野営地|Province 2,0/;
  const tick = ticker(state({ nowBell: 47, chronicleRead: R[0], ...camp(true) }));
  assert.equal(tick.snap().marches.get('4248').destName, '蛮族の野営地');
  assert.deepEqual(tick.snap().marches.get('4248').destNames, CAMP_NAMES);
  const first = tick(state({ chronicleRead: R[0], marches: [resolved(1)], ...camp(false) }))[0];
  assert.match(first.text, CAMP);
  assert.match(first.words.en, CAMP_EN);
  assert.doesNotMatch(first.words.en, NOT_EN);
  // …by the name of the look BEFORE also at a look that names the place anew (the page's own turn has not moved on yet: its clock is behind the record)
  const tick0 = ticker(state({ nowBell: 47, chronicleRead: R[0], ...camp(true) }));
  const early = tick0(state({ nowBell: 47, chronicleRead: R[0], marches: [resolved(1)], ...camp(false) }))[0];
  assert.match(early.text, CAMP);
  assert.match(early.words.en, CAMP_EN);
  assert.doesNotMatch(early.words.en, NOT_EN);
  assert.deepEqual([tick0.snap().marches.get('4248').destName, tick0.snap().marches.get('4248').destNames], ['州 2,0', { ja: '州 2,0', en: 'Province 2,0' }], 'the look itself names what stands there now');
  // the name is kept through the looks after the turn has ended: a line made a look later (the march waited) names the camp
  const tick1 = ticker(state({ nowBell: 47, chronicleRead: R[0], ...camp(true) }));
  assert.deepEqual(tick1(state({ chronicleRead: R[0], marches: [march('resolved')], ...camp(false) })), []);
  assert.equal(tick1.snap().marches.get('4248').destName, '蛮族の野営地', 'kept: the turn has ended and the camp is gone');
  assert.deepEqual(tick1.snap().marches.get('4248').destNames, CAMP_NAMES, 'in every language');
  const late = tick1(state({ chronicleRead: R[1], marches: [march('resolved')], chronicle: [clash(47, 1)], ...camp(false) }))[0];
  assert.match(late.text, CAMP);
  assert.match(late.words.en, CAMP_EN);
  assert.doesNotMatch(late.words.en, NOT_EN);
  // …also for a march that left the list meanwhile and is taken up from what was kept of it
  const tick2 = ticker(state({ nowBell: 47, chronicleRead: R[0], ...camp(true) }));
  tick2(state({ chronicleRead: R[0], marches: [march('resolved')], ...camp(false) }));
  assert.deepEqual(tick2(state({ chronicleRead: R[0], marches: [], ...camp(false) })), []);
  assert.deepEqual(tick2.snap().kept.get('4248:47').destNames, CAMP_NAMES, 'kept off the list with its name in every language');
  assert.deepEqual(tick2(state({ chronicleRead: R[0], marches: [march('resolved')], ...camp(false) })), [], 'back in the list: it still waits');
  assert.equal(tick2.snap().marches.get('4248').destName, '蛮族の野営地');
  const back = tick2(state({ chronicleRead: R[1], marches: [march('resolved')], chronicle: [clash(47, 0)], ...camp(false) }))[0];
  assert.match(back.text, CAMP);
  assert.match(back.words.en, CAMP_EN);
  assert.doesNotMatch(back.words.en, NOT_EN);
  // …and for one told while off the list: by the name kept with it
  const tick2c = ticker(state({ nowBell: 47, chronicleRead: R[0], ...camp(true) }));
  tick2c(state({ chronicleRead: R[0], marches: [march('resolved')], ...camp(false) }));
  tick2c(state({ chronicleRead: R[0], marches: [], ...camp(false) }));
  const off = tick2c(state({ chronicleRead: R[1], marches: [], chronicle: [clash(47, 1)], ...camp(false) }))[0];
  assert.match(off.text, CAMP);
  assert.match(off.words.en, CAMP_EN);
  assert.doesNotMatch(off.words.en, NOT_EN);
  // while the arrival turn has not ended the name follows what stands there: a camp cleared before the host came is not "the camp" of its line
  const tick3 = ticker(state({ nowBell: 46, chronicleRead: R[0], ...camp(true) }));
  assert.deepEqual(tick3(state({ nowBell: 47, chronicleRead: R[0], ...camp(false) })), []);
  // (a tile on which nothing stands is named by its province — destPlace, fix-loop24: one form in every notice)
  assert.equal(tick3.snap().marches.get('4248').destName, '州 2,0');
  assert.doesNotMatch(tick3(state({ chronicleRead: R[0], marches: [resolved(0)], ...camp(false) }))[0].text, /野営地/);
  // a look whose list names no destination keeps the name with the destination…
  const loose = (pipeline, dest, o = {}) => ({ entry: null, transit: { slot: 0, state: 2, hostId: 4248n, arriveBell: 47 }, dest, facts: { nowBell: 47, pipeline, slotPresent: !!pipeline, settleReady: false }, ...o });
  const tick4 = ticker(state({ nowBell: 47, chronicleRead: R[0], marches: [loose('awaitingSeed', HOME)], ...camp(true) }));
  assert.deepEqual(tick4(state({ nowBell: 47, chronicleRead: R[0], marches: [loose(null, null)], ...camp(true) })), []);
  assert.equal(tick4.snap().marches.get('4248').destName, '蛮族の野営地');
  assert.match(tick4(state({ chronicleRead: R[0], marches: [loose('resolved', HOME, { env: env(47, 1) })], ...camp(false) }))[0].text, CAMP);
  // …and so does one that names the province alone: the tile it had is the tile that is named
  const tick5 = ticker(state({ nowBell: 47, chronicleRead: R[0], marches: [loose('awaitingSeed', HOME)], ...camp(true) }));
  assert.deepEqual(tick5(state({ nowBell: 47, chronicleRead: R[0], marches: [loose('awaitingSeed', { p: 2, q: 0 })], ...camp(true) })), []);
  assert.equal(tick5.snap().marches.get('4248').destName, '蛮族の野営地');
  assert.match(tick5(state({ chronicleRead: R[0], marches: [loose('resolved', { p: 2, q: 0 }, { env: env(47, 1) })], ...camp(false) }))[0].text, CAMP);
});

test('turn 0 is a turn: what is told in it is stamped with it', () => {
  const st = (o = {}) => ({ nowBell: 0, chain: { now: () => 0 }, holdings: [], incoming: [], chronicle: [], marches: [], ...o });
  const a = FEED.snapshot(st()), b = FEED.snapshot(st({ holdings: [VILLAGE] }), undefined, a);
  assert.equal(b.bell, 0);
  const out = FEED.diffFeed(a, b);
  assert.deepEqual(out.map(x => [x.kind, x.bell]), [['holding', 0]]);
  assert.match(flat(FEED.renderToast(out[0])), /ターン 0</);
  assert.match(FEED.bellSummary(FEED.pushFeed([], out, 1), 0).text, /^ターン 0 のまとめ/);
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
  assert.deepEqual(shape(tick1(state({ chronicleRead: R[1], marches: [resolved(1)], chronicle: [clash(47, 1)] }))), [['rs:4248@47', 'battle', 'battle']]);
  // off the list at the look its record is read (another village's marches are listed), after its arrival turn ended:
  // told then, as the viewer's own (fix-loop22, LP22-4: a march that left the list after its turn is told by its
  // turn's record) — and not again when it is back in the list, nor when its facts say resolved
  const away = (pipeline, o = {}) => march(pipeline, { dest: AWAY, ...o }), rec = [clash(47, 1, 5, 1)];
  const tick2 = ticker(state({ chronicleRead: R[0], marches: [away('awaitingSeed')] }));
  assert.deepEqual(tick2(state({ chronicleRead: R[1], marches: [], chronicle: rec })).map(x => [x.id, x.kind, x.battle, x.tile, x.mine]), [['rs:4248@47', 'battle', { p: 5, q: 1, bell: 47 }, 7, true]]);
  assert.deepEqual(tick2(state({ chronicleRead: R[2], marches: [away('awaitingSeed')], chronicle: rec })), [], 'back in the list: told already');
  assert.equal(tick2.snap().marches.get('4248').pipeline, 'resolved', 'taken up from what was kept of it');
  assert.deepEqual(tick2(state({ chronicleRead: R[3], marches: [away('resolved')], chronicle: rec })), [], 'its facts say resolved: not a second line');
  // …off the list while its arrival turn has not ended (forgotten: nothing was owed of it yet), back before its facts say resolved: told when they do
  const tick2b = ticker(state({ chronicleRead: R[0], nowBell: 46, marches: [away('open')] }));
  assert.deepEqual(tick2b(state({ chronicleRead: R[0], nowBell: 47, marches: [] })), []);
  assert.equal(tick2b.snap().kept.size, 0);
  assert.deepEqual(tick2b(state({ chronicleRead: R[1], marches: [away('awaitingSeed')], chronicle: rec })), [], 'back in the list, not resolved yet');
  assert.deepEqual(shape(tick2b(state({ chronicleRead: R[2], marches: [away('resolved')], chronicle: rec }))), [['rs:4248@47', 'battle', 'battle']], 'told when its facts say resolved (by the record: this look has no envelope)');
  // as ever: the host's next march, first seen resolved while its last march was left unresolved in the list, is told against it
  // (the last march — gone from the list after its arrival turn ended, nothing known of that turn — is kept off the list
  //  meanwhile for its turn's record, and told by it when that is read: the record of turn 47, a fight, read three looks later)
  const tick3 = ticker(state({ chronicleRead: R[0] }));
  const next = tick3(state({ chronicleRead: R[1], nowBell: 54, marches: [march('resolved', { entry: { host: '4248', arriveBell: 52 }, env: env(52, 0) })] }));
  assert.deepEqual(next.map(x => [x.id, x.kind]), [['rs:4248@52', 'march']]);
  assert.match(next[0].text, /ターン 52 の到着）$/);
  assert.deepEqual([[...tick3.snap().kept.keys()], tick3.snap().kept.get('4248:47').pipeline, tick3.snap().kept.get('4248:47').wait], [['4248:47'], 'awaitingSeed', undefined]);
  const m52quiet = march('resolved', { entry: { host: '4248', arriveBell: 52 }, env: env(52, 0) });
  for (const i of [2, 3]) assert.deepEqual(tick3(state({ chronicleRead: R[i], nowBell: 54, marches: [m52quiet] })), []);
  const late47 = tick3(state({ chronicleRead: R[4], nowBell: 55, marches: [m52quiet], chronicle: [clash(47, 1)] }));
  assert.deepEqual(late47.map(x => [x.id, x.kind, x.battle, x.mine]), [['rs:4248@47', 'battle', T47, true]], 'the first march\'s own line, under its own id, beside its host\'s second march in the list');
  assert.match(late47[0].text, /ターン 47 の到着）$/);
  // …by the turn of the march it is: its battle, its words, what it has told of — and the record of that turn, read in the same look or later, is not the province's own
  const m52 = march('resolved', { entry: { host: '4248', arriveBell: 52 }, env: env(52, 1) }), other52 = o => march('awaitingSeed', { entry: { host: '4249', arriveBell: 52 }, dest: { p: 2, q: 0, tile: 12 }, ...o });
  const tick4 = ticker(state({ chronicleRead: R[0], marches: [march('awaitingSeed'), other52()] }));
  const told = tick4(state({ chronicleRead: R[1], nowBell: 54, marches: [m52, other52({ facts: { pipeline: 'resolved', slotPresent: true, settleReady: false }, env: env(52, 1) })], chronicle: [clash(52, 1)] }));
  assert.deepEqual(told.map(x => [x.id, x.kind, x.battle, x.again]), [['rs:4248@52', 'battle', { p: 2, q: 0, bell: 52 }, undefined], ['rs:4249@52', 'battle', { p: 2, q: 0, bell: 52 }, true]], 'the battle of turn 52 is played once; its record adds no line');
  assert.match(told[0].text, /の衝突が決着しました（ターン 52 の到着）$/);
  assert.deepEqual([...tick4.snap().said], ['2,0,52']);
  assert.deepEqual(tick4(state({ chronicleRead: R[2], nowBell: 54, marches: [m52], chronicle: [clash(52, 1)] })), []);
  // (that one line alone, with the record of its turn read in the very look)
  const tick5 = ticker(state({ chronicleRead: R[0] }));
  assert.deepEqual(shape(tick5(state({ chronicleRead: R[1], nowBell: 54, marches: [m52], chronicle: [clash(52, 1)] }))), [['rs:4248@52', 'battle', 'battle']]);
});

test('what is not the resolution does not wait, and a resolution is told once whatever the march\'s facts say afterwards', () => {
  const R = Array.from({ length: 9 }, () => reading());
  // the seal's opening is told at the look that sees it, with the resolution or before it
  const sealed = march('revealing', { facts: { pipeline: 'revealing', slotPresent: false, settleReady: false } });
  const tick = ticker(state({ chronicleRead: R[0], marches: [sealed] }));
  assert.deepEqual(ids(tick(state({ chronicleRead: R[0], marches: [resolved(1)] }))), ['rv:4248@47', 'rs:4248@47'], 'the seal, then the battle, in one look');
  const tick0 = ticker(state({ chronicleRead: R[0], marches: [sealed] }));
  assert.deepEqual(ids(tick0(state({ chronicleRead: R[0], marches: [march('resolved')] }))), ['rv:4248@47'], 'the seal now; the resolution waits (nothing is known of the turn)');
  assert.deepEqual(ids(tick0(state({ chronicleRead: R[1], marches: [march('resolved')], chronicle: [clash(47, 2)] }))), ['rs:4248@47']);
  // told by the summary; then the per-turn file fails to load and loads again: not news
  const tick1 = ticker(state({ chronicleRead: R[0] }));
  assert.equal(tick1(state({ chronicleRead: R[1], marches: [resolved(1)] })).length, 1);
  for (const [i, m] of [[2, march('resolving')], [3, resolved(1)], [4, march('awaitingSeed')], [5, march(null)], [6, resolved(1)]]) assert.deepEqual(tick1(state({ chronicleRead: R[i], marches: [m] })), [], 'told once');
  // while it waits (nothing known), the wait goes on whatever its facts say next
  const tick2 = ticker(state({ chronicleRead: R[0] }));
  const at = (i, pipeline) => tick2(state({ chronicleRead: R[i], marches: [march(pipeline)] }));
  assert.deepEqual(at(1, 'resolved'), [], 'seen resolved: waits');
  assert.deepEqual(at(2, 'resolving'), [], 'the facts say otherwise: it was seen resolved, the wait goes on');
  assert.deepEqual(shape(at(3, 'resolved')), [['rs:4248@47', 'battle', 'battle']], 'two readings have come: told');
  for (const [i, p] of [[4, 'resolving'], [5, 'resolved'], [6, 'awaitingSeed'], [7, 'resolved']]) assert.deepEqual(at(i, p), [], 'told once');
  // …also when the facts never say "resolved" again after the first time
  const tick3 = ticker(state({ chronicleRead: R[0] }));
  assert.deepEqual(tick3(state({ chronicleRead: R[1], marches: [march('resolved')] })), []);
  assert.deepEqual(tick3(state({ chronicleRead: R[2], marches: [march('resolving')] })), []);
  assert.deepEqual(ids(tick3(state({ chronicleRead: R[3], marches: [march('resolving')] }))), ['rs:4248@47']);
  // a march not seen resolved does not wait, and is not told, however many readings come
  const tick4 = ticker(state({ chronicleRead: R[0] }));
  for (let i = 1; i < 6; i++) assert.deepEqual(tick4(state({ chronicleRead: R[i], marches: [march('resolving')] })), []);
  assert.equal(tick4.snap().marches.get('4248').wait, undefined);
  // a seal seen open stays open while the march waits: its slot's file failing to load, then loading, is not a second opening
  const tick5 = ticker(state({ chronicleRead: R[0], marches: [sealed] }));
  assert.deepEqual(ids(tick5(state({ chronicleRead: R[0], marches: [march('resolved')] }))), ['rv:4248@47'], 'opened; the resolution waits');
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
  assert.deepEqual(ids(beside(state({ chronicleRead: R1, marches: [resolved(1)], chronicle: [clash(46, 0)] }))), ['rs:4248@47']);
  assert.deepEqual(beside(state({ chronicleRead: R2, marches: [resolved(1)], chronicle: [clash(46, 0)] })), [], 'and not later either');
  // a march into a province where the viewer has no village: no line of the province's own, with or without the record
  const away = ticker(state({ chronicleRead: R0, marches: [march('awaitingSeed', { dest: AWAY })] }));
  const told = away(state({ chronicleRead: R0, marches: [march('resolved', { dest: AWAY, env: env(47, 1) })] }));
  assert.deepEqual(shape(told), [['rs:4248@47', 'battle', 'battle']]);
  assert.deepEqual(told[0].battle, { p: 5, q: 1, bell: 47 });
  assert.deepEqual(away(state({ chronicleRead: R1, marches: [march('resolved', { dest: AWAY, env: env(47, 1) })], chronicle: [clash(47, 1, 5, 1), clash(47, 1)] })).map(x => x.id), ['cl:2,0,47'], 'the village\'s province has its own line for its own record of that turn');
});

test('the tile a notification is about: a line\'s own when it knows it, else the host\'s march in the list, else the viewer\'s village in that province', () => {
  const listed = { entry: { host: '4248', arriveBell: 52 }, dest: { p: 2, q: 0, tile: 17 } }, loose = { entry: null, transit: { hostId: 77n, arriveBell: 50 }, dest: { p: 5, q: 1, tile: 3 } };
  const FS = { marches: [listed, loose], holdings: [VILLAGE] };
  // a line that carries its tile: the battle told from its report, a march's resolution, the line that sets one right
  assert.equal(FEED.noticeTile({ id: 'cl:2,0,47', p: 2, q: 0, tile: 60 }, FS), 60);
  assert.equal(FEED.noticeTile({ id: 'rs:4248@47', p: 2, q: 0, tile: 9 }, FS), 9, 'the tile it came to — not the host\'s next march\'s (17)');
  assert.equal(FEED.noticeTile({ id: 'rq:4248@47', p: 2, q: 0, tile: 9 }, FS), 9);
  assert.equal(FEED.noticeTile({ id: 'rs:9999', p: 5, q: 1, tile: 7 }, FS), 7, 'a march that has left the list');
  assert.equal(FEED.noticeTile({ id: 'rs:9999', p: 5, q: 1, tile: 7 }, {}), 7, 'whatever the page holds');
  // other lines, and a march's line without a tile, are placed as before: by the host's march in the list, when it lies in the line's province
  assert.equal(FEED.noticeTile({ id: 'rv:4248@47', p: 2, q: 0, tile: 9 }, FS), 17, 'the seal\'s line does not carry its own');
  assert.equal(FEED.noticeTile({ id: 'rs:4248@47', p: 2, q: 0 }, FS), 17);
  assert.equal(FEED.noticeTile({ id: 'st:77', p: 5, q: 1 }, FS), 3, 'a transit the book has no entry for, by its host id');
  // (a march's line is named by its host AND its arrival turn — marchLineId, verify-pr270 —: the host is what stands before the @)
  assert.equal(FEED.noticeTile({ id: FEED.marchLineId('st', '77', 50), p: 5, q: 1 }, FS), 3, 'the id as diffFeed writes it');
  assert.equal(FEED.marchLineId('st', '77', 50), 'st:77@50');
  // else the viewer's village in that province, else null
  assert.equal(FEED.noticeTile({ id: 'rs:4248@47', p: 3, q: 3 }, FS), null, 'the march in the list goes elsewhere, and the viewer has no village there');
  assert.equal(FEED.noticeTile({ id: 'rs:9999', p: 2, q: 0 }, FS), 30, 'the village\'s tile');
  assert.equal(FEED.noticeTile({ id: 'in:44,2,0', p: 2, q: 0 }, FS), 30);
  assert.equal(FEED.noticeTile({ id: 'in:44,5,1', p: 5, q: 1 }, FS), null);
  assert.equal(FEED.noticeTile({ id: 'rs:9999', p: 2, q: 0, tile: null }, { marches: [] }), null);
  assert.equal(FEED.noticeTile({ id: 'rs:9999', p: 2, q: 0, tile: null }, FS), 30, 'a tile that is null is not the line\'s own');
  assert.equal(FEED.noticeTile({ id: 'rs:9999', p: 2, q: 0, tile: '9' }, FS), 30, 'nor is one that is not a number');
  // a march in the list whose destination names its province alone (a gathered transit this device's book has no
  // entry of): the page does not know where in the province the host is — null, not `undefined`, and not the
  // village. (What the effects layer makes of null is its own: fx/stage.mjs puts such a line's mark on tile 0 of the
  // province — the last test of this file runs that)
  const bare = { marches: [{ entry: null, transit: { hostId: 4248n, arriveBell: 47 }, dest: { p: 2, q: 0 } }, { entry: null, transit: { hostId: 4300n, arriveBell: 47 }, dest: { p: 5, q: 1 } }], holdings: [VILLAGE] };
  assert.equal(FEED.noticeTile({ id: 'rs:4248@47', p: 2, q: 0 }, bare), null);
  assert.equal(FEED.noticeTile({ id: 'rv:4248@47', p: 2, q: 0 }, bare), null);
  assert.equal(FEED.noticeTile({ id: 'rv:4300@47', p: 5, q: 1 }, bare), null);
  assert.equal(FEED.noticeTile({ id: 'rs:4300@47', p: 5, q: 1, tile: undefined }, bare), null);
  // (its march goes into another province than the line's: that march is not the line's; the village, as ever)
  assert.equal(FEED.noticeTile({ id: 'rs:4300@47', p: 2, q: 0 }, bare), 30);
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

test('the page hands its lines to the effects layer as this file does: app.mjs tickFeed and feedTile', () => {
  // (app.mjs cannot be loaded without a page: texts of four of its functions — feedTile, tickFeed, the listener that
  // starts a scene, and the scene's own start where it passes a scene over — are read as text. A change of any is a
  // change of what `stage()` above stands for, or of the tile every line is placed on)
  const app = readFileSync(new URL('../../permutation-server/web/frontier/app.mjs', import.meta.url), 'utf8');
  assert.ok(app.includes('function feedTile(x) {\n  return feed.noticeTile(x, FS);\n}'), 'feedTile is hud/feed.mjs noticeTile, with the page\'s state');
  assert.ok(app.includes("if (fresh.length) fxEmit('feed', { turn: snap.bell, fresh: fresh.map(x => ({ ...x, tile: feedTile(x), faction: FS.citizen?.faction ?? null, ...(x.battle && speed > 0 ? { scene: PHASE.end / speed, focus: !!FS.ui?.autoPan } : {}) })) });"),
    'tickFeed: every fresh line with its tile; a line with a battle with its scene');
  assert.ok(app.includes('const snap = feed.snapshot(FS, undefined, feedPrev);\n  let fresh = [...feed.diffFeed(feedPrev, snap), ...(!s1On() ? [] : awayTake())];\n'), 'tickFeed: each snapshot is taken from the one before it, and compared with it');
  // (fix-loop22, LP22-4: between the two the page keeps the viewer's own clashes — ownClashesFrom —, from the same pair of snapshots)
  assert.ok(app.includes('if (feedPrev) FS.ownClashes = feed.ownClashesFrom(FS.ownClashes, feedPrev, snap);\n  feedPrev = snap;'), 'tickFeed: …and then the snapshot is the one the next is taken from');
  assert.ok(app.includes("fxOn('turn:scene', x => { if (FS.mode === 'play' && x?.battle) playBattle(x.battle.p, x.battle.q, x.battle.bell, { auto: true, focus: !!x.focus }); });"), 'a scene\'s start plays the battle of the line');
  // (…and a scene the page starts by itself, without the camera, and then does not stage is reported: the effects layer
  // marks a result that had its place in the turn's order, fx/stage.mjs `battle:unseen` — the three tests below. The
  // three ways out of the start that are reported, each before the main line's own line, which stands as it was; the
  // gate of the third; and nothing else of the page says that word. The word is given its form after the start has
  // been found still valid — the main line's own text test holds every effect of the start behind that check,
  // web-frontier-ws07-report-play-fix-text.test.mjs. The start itself is run by no key-free test: seen on the page)
  assert.ok(app.includes("\nimport { emit as fxEmit } from './fx/bus.mjs';\n"), 'the page\'s word goes on the bus the effects layer hears');
  assert.equal(app.split('fxEmit =').length - 1, 0, '…by the bus\'s own emit: the name is given once, by that import');
  assert.ok(app.includes("battleLive(b, performance.now() / 1000))) return null;\n"), 'the last of the checks that call a start off');
  assert.ok(app.includes("  const unseen = () => { if (auto && !focus) fxEmit('battle:unseen', { p, q, bell }); };\n  if (!r?.ok || !r.inputs) unseen();\n  if (!r?.ok || !r.inputs) return false;\n"),
    'the word is said only of a start by the page itself, without the camera; the clash cannot be read');
  assert.ok(app.indexOf("battleLive(b, performance.now() / 1000))) return null;\n") < app.indexOf('  const unseen = () => {'), '…and only after the checks that call a start off');
  assert.ok(app.includes("  if (!scene) unseen();\n  if (!scene) return false;\n"), 'nothing in the clash is to be staged');
  assert.ok(app.includes("  if (auto && !focus && mapRef) {\n    const hx = tileHex(p, q, scene.tiles[0].idx);\n    if (hx) {\n      const c = project(hx.q, hx.r), at = mapRef.project(c.x, c.y, { logical: true }), size = mapRef.size(), ins = hudInsets();\n      const mx = Math.min(170, size.width * 0.22);\n      const whole = FS.view.lod === 'tile' && at.x > (ins.left ?? 0) + mx && at.x < size.width - (ins.right ?? 0) - mx && at.y > (ins.top ?? 0) + 130 && at.y < size.height - (ins.bottom ?? 0) - 110;\n      if (!whole) unseen();\n      if (!whole) return false;\n    }\n  }\n"),
    'the scene cannot be seen whole: on tiles, clear of the picture\'s edges and of the sheets');
  assert.equal(app.split('unseen();').length - 1, 3, 'three ways out say it');
  assert.equal(app.split("'battle:unseen'").length - 1, 1, 'and it is said nowhere else');
});

test('a battle that has its place in the turn\'s order and that the page then passes over — the map drawn back, the fight at the picture\'s edge — is marked where its notice stands: once, in its time, and no other battle', () => {
  const R0 = reading();
  const now = state({ chronicleRead: R0, marches: [resolved(1)] });
  const told = ticker(state({ chronicleRead: R0 }))(now);
  assert.deepEqual(shape(told), [['rs:4248@47', 'battle', 'battle']]);
  const SWORDS = ['swords@2,0,9', 'ripple@2,0,9'];
  // the scene is given its place: a cue, and no mark (the scene is the result's place on the map)
  const s = stage(), given = s.feed(49, told, now);
  assert.deepEqual(given.items.map(x => [x.id, x.tile, x.plays]), [['rs:4248@47', 9, true]]);
  assert.equal(s.cues.length, 1);
  assert.deepEqual(s.marks, []);
  // (word of a scene passed over BEFORE the cue has come is of another start — the page's own, of a province it has
  // loaded —: no mark, and the cue still has its answer to come)
  s.bus.emit('battle:unseen', T47);
  assert.deepEqual(s.marks, []);
  s.cues[0].onEnd();
  assert.equal(s.scenes.length, 1, 'the page is told to start the battle');
  assert.deepEqual(s.marks, [], 'the cue itself marks nothing');
  // the page passes the scene over: the result is marked now, on the tile of its notice
  s.bus.emit('battle:unseen', T47);
  assert.deepEqual(s.marks, SWORDS);
  // …once
  s.bus.emit('battle:unseen', T47);
  assert.deepEqual(s.marks, SWORDS);
  // another turn of the province, another province, no battle named: no mark — and the cued one is still awaited
  const cued = () => { const o = stage(); o.feed(49, told, now); o.cues[0].onEnd(); return o; };
  for (const b of [{ ...T47, bell: 46 }, { ...T47, bell: 48 }, { ...T47, p: 5 }, { ...T47, q: 1 }, {}, undefined]) {
    const o = cued();
    o.bus.emit('battle:unseen', b);
    assert.deepEqual(o.marks, [], `no mark for ${JSON.stringify(b ?? null)}`);
    o.bus.emit('battle:unseen', T47);
    assert.deepEqual(o.marks, SWORDS, `…and the cued battle is marked after ${JSON.stringify(b ?? null)}`);
  }
  // a start of the scene has come to the effects layer (the page staged it): what is said of a later start leaves no mark
  const staged = cued();
  staged.bus.on('battle:ask', a => { a.hold = true; });   // (the stub engine stages nothing: the start ends before the staging)
  staged.bus.emit('battle', { play: { scene: { ...T47, tiles: [] } } });
  staged.bus.emit('battle:unseen', T47);
  assert.deepEqual(staged.marks, []);
  // …a start of another turn's scene of the province is no answer to this cue
  const older = cued();
  older.bus.on('battle:ask', a => { a.hold = true; });
  older.bus.emit('battle', { play: { scene: { ...T47, bell: 46, tiles: [] } } });
  older.bus.emit('battle:unseen', T47);
  assert.deepEqual(older.marks, SWORDS);
  // the scene's own seconds are over (7 here): the order has moved on, nothing is awaited any more
  const late = cued();
  late.clock.t += 7.01;
  late.bus.emit('battle:unseen', T47);
  assert.deepEqual(late.marks, []);
  const intime = cued();
  intime.clock.t += 6.99;
  intime.bus.emit('battle:unseen', T47);
  assert.deepEqual(intime.marks, SWORDS);
  // a scene WITH the camera is not awaited: its own start flies to the scene and never says this word — the word could
  // only be a second start's, the page's own without the camera, while the first stages the scene
  const camera = stage();
  camera.feed(49, told, now, true);
  assert.equal(camera.cues.length, 1);
  camera.cues[0].onEnd();
  assert.equal(camera.scenes.length, 1);
  camera.bus.emit('battle:unseen', T47);
  assert.deepEqual(camera.marks, []);
  // (…a line whose march names no tile, where the viewer has no village, has a place only with the camera: one of those)
  const loose = { ...told[0], p: 5, q: 1, battle: { p: 5, q: 1, bell: 47 } };
  delete loose.tile;
  const far = stage();
  far.feed(49, [loose], state({ marches: [] }), true);
  assert.equal(far.cues.length, 1);
  far.cues[0].onEnd();
  far.bus.emit('battle:unseen', { p: 5, q: 1, bell: 47 });
  assert.deepEqual(far.marks, []);
  // a line that is only marked — the second to tell of the turn — is marked at once, as before, and awaits nothing
  const again = stage();
  again.feed(49, [{ ...told[0], again: true }], now);
  assert.deepEqual(again.marks, SWORDS);
  again.bus.emit('battle:unseen', T47);
  assert.deepEqual(again.marks, SWORDS);
});

test('the order of a scene\'s place, its cue and the page\'s word (what the look at the mend found unpinned, 2026-12-01): the wait is set before the page is told, lasts the place\'s own seconds from the cue, is the last cue\'s alone, and ends with any start of the scene — not with a bell or other results', () => {
  const R0 = reading();
  const now = state({ chronicleRead: R0, marches: [resolved(1)] });
  const told = ticker(state({ chronicleRead: R0 }))(now);
  const SWORDS = ['swords@2,0,9', 'ripple@2,0,9'], OTHER = ['swords@5,1,3', 'ripple@5,1,3'];
  // (a second battle of the turn, of another march: a line with its own tile in another province)
  const other = { ...told[0], id: 'rs:9999@47', p: 5, q: 1, tile: 3, battle: { p: 5, q: 1, bell: 47 } };
  const clashes = o => o.marks.filter(m => /^(swords|ripple)@/.test(m));
  const cued = (opts) => { const o = stage(opts); o.feed(49, told, now); o.cues[0].onEnd(); return o; };
  // (the page's own answer comes after it has read the clash; a listener that answers at once is heard all the same:
  // the wait is set before the word of the cue goes out)
  const atOnce = stage();
  atOnce.feed(49, told, now);
  atOnce.bus.on('turn:scene', x => atOnce.bus.emit('battle:unseen', x.battle));
  atOnce.cues[0].onEnd();
  assert.deepEqual(atOnce.marks, SWORDS);
  // …and the mark comes with the word, not after it (the swords at once, their ring 0.14 s on)
  assert.deepEqual(atOnce.delays, [0, 0.14]);
  // a cue after the toll's banner: the wait lasts the scene's seconds from the CUE, not from the reading
  const tolled = stage();
  tolled.bus.emit('bell', { turn: 49 });
  const after = tolled.feed(49, told, now);
  assert.ok(after.startsIn > 1, `the results wait for the banner (${after.startsIn})`);
  assert.equal(tolled.cues[0].dur, after.startsIn);
  tolled.clock.t += after.startsIn;
  tolled.cues[0].onEnd();
  tolled.clock.t += 6.9;
  tolled.bus.emit('battle:unseen', T47);
  assert.deepEqual(clashes(tolled), SWORDS);
  // two battles in one turn, one after the other: the first cue is not answered, the second comes — the word of the
  // first is too late for it, the second is awaited and marked on its own tile
  const two = stage(), both = two.feed(49, [told[0], other], now);
  assert.deepEqual(both.items.map(x => [x.id, x.plays, +(x.at - 100).toFixed(2)]), [['rs:4248@47', true, 0], ['rs:9999@47', true, 7.4]]);
  two.cues[0].onEnd();
  two.clock.t += 7.4;
  two.cues[1].onEnd();
  two.bus.emit('battle:unseen', T47);
  assert.deepEqual(two.marks, []);
  two.clock.t += 6.9;
  two.bus.emit('battle:unseen', { p: 5, q: 1, bell: 47 });
  assert.deepEqual(two.marks, OTHER);
  // the place of a scene is shorter where motion is reduced (4.2 s of these 7) or off (3 s): so is the wait
  for (const [motion, secs] of [['reduced', 4.2], ['off', 3]]) {
    const late = cued({ motion });
    late.clock.t += secs + 0.1;
    late.bus.emit('battle:unseen', T47);
    assert.deepEqual(late.marks, [], `${motion}: after its place`);
    const intime = cued({ motion });
    intime.clock.t += secs - 0.1;
    intime.bus.emit('battle:unseen', T47);
    assert.deepEqual(intime.marks, SWORDS, `${motion}: in its place`);
  }
  // any start of the scene is the cue's answer — one with the camera too (the player's 見る, pressed meanwhile)
  const seen = cued();
  seen.bus.on('battle:ask', a => { a.hold = true; });   // (the stub engine stages nothing: the start ends before the staging)
  seen.bus.emit('battle', { focus: true, play: { scene: { ...T47, tiles: [] } } });
  seen.bus.emit('battle:unseen', T47);
  assert.deepEqual(seen.marks, []);
  // the next turn's bell does not end the wait, nor do other results that come meanwhile
  const rung = cued();
  rung.bus.emit('bell', { turn: 50 });
  rung.bus.emit('battle:unseen', T47);
  assert.deepEqual(clashes(rung), SWORDS);
  const fed = cued();
  fed.feed(49, [{ ...other, again: true }], now);
  assert.deepEqual(fed.marks, OTHER);
  fed.bus.emit('battle:unseen', T47);
  assert.deepEqual(fed.marks, [...OTHER, ...SWORDS]);
});

test('on a map drawn back a battle without the camera is given no scene\'s place: it is marked at once, in a result\'s own short place — the page stages such a scene only on tiles; and what was kept for a scene that is then not staged is its mark\'s', () => {
  const R0 = reading();
  const now = state({ chronicleRead: R0, marches: [resolved(1)] });
  const told = ticker(state({ chronicleRead: R0 }))(now);
  const SWORDS = ['swords@2,0,9', 'ripple@2,0,9'], OTHER = ['swords@5,1,3', 'ripple@5,1,3'];
  const other = { ...told[0], id: 'rs:9999@47', p: 5, q: 1, tile: 3, battle: { p: 5, q: 1, bell: 47 } };
  const places = given => given.items.map(x => [x.id, x.plays, x.secs, +(x.at - 100).toFixed(2)]);
  // drawn close (the map says `tile`, or no map says anything): each battle has its scene's place — 7 s and a rest
  for (const lod of ['tile', undefined, null]) {
    const close = stage({ lod }), given = close.feed(49, [told[0], other], now);
    assert.equal(close.cues.length, 2, `cues, lod ${lod}`);
    assert.deepEqual(close.marks, []);
    assert.deepEqual(places(given), [['rs:4248@47', true, 7, 0], ['rs:9999@47', true, 7, 7.4]]);
  }
  // drawn back: no cue, the mark at once, the next result 0.7 s on — as a battle the main line gave no place
  for (const lod of ['province', 'world']) {
    const back = stage({ lod }), given = back.feed(49, [told[0], other], now);
    assert.equal(back.cues.length, 0, `no cue, lod ${lod}`);
    assert.deepEqual(places(given), [['rs:4248@47', false, 1.5, 0], ['rs:9999@47', false, 1.5, 0.7]]);
    assert.deepEqual(back.marks, [...SWORDS, ...OTHER]);
    assert.deepEqual(back.delays, [0, 0.14, 0.7, 0.7 + 0.14]);
    // (nothing is awaited: the page's word of a start of its own leaves no second mark)
    back.bus.emit('battle:unseen', T47);
    assert.equal(back.marks.length, 4);
    // …with the camera a scene has its place however the map is drawn: the start flies to it
    const flown = stage({ lod });
    flown.feed(49, told, now, true);
    assert.equal(flown.cues.length, 1, `with the camera, lod ${lod}`);
    assert.deepEqual(flown.marks, []);
  }
  // what is kept for a scene until its end — its tile, its province — is the mark's when the scene is not staged: the
  // caption of a camp the battle cleared waits for the scene (4.6 s more, and a breath), or for the mark alone
  const camp = { kind: 'camp', p: 2, q: 0, tile: 9 };
  const cued = lines => { const o = stage(); o.feed(49, lines, now); o.cues[0].onEnd(); return o; };
  const kept = cued(told);
  kept.bus.emit('moment', camp);
  assert.equal(kept.waits.length, 1);
  kept.clock.t += 2.4;
  kept.waits[0].onEnd();
  assert.equal(kept.waits.length, 2, 'the scene has its place: the caption waits on');
  assert.ok(Math.abs(kept.waits[1].dur - 4.9) < 1e-9, `${kept.waits[1].dur}`);
  const freed = cued(told);
  freed.bus.emit('battle:unseen', T47);
  assert.deepEqual(freed.marks, SWORDS);
  freed.bus.emit('moment', camp);
  freed.clock.t += 2.4;
  freed.waits[0].onEnd();
  assert.equal(freed.waits.length, 1, 'the mark is over: the caption comes');
  assert.ok(freed.marks.includes('dust@2,0,9'));
  // (…while the mark itself plays, 1.5 s, the caption still waits for it)
  const during = cued(told);
  during.bus.emit('moment', camp);
  during.clock.t += 1;
  during.bus.emit('battle:unseen', T47);
  during.waits[0].onEnd();
  assert.equal(during.waits.length, 2);
  assert.ok(Math.abs(during.waits[1].dur - 1.8) < 1e-9, `${during.waits[1].dur}`);
  // …but not what a later scene of the same tile keeps: an earlier turn's scene is not staged, this turn's is to come
  const earlier = { ...told[0], id: 'rs:4248@46', battle: { ...T47, bell: 46 } };
  const next = cued([earlier, told[0]]);
  assert.equal(next.cues.length, 2);
  next.bus.emit('battle:unseen', { ...T47, bell: 46 });
  assert.deepEqual(next.marks, SWORDS);
  next.bus.emit('moment', camp);
  next.clock.t += 2.4;
  next.waits[0].onEnd();
  assert.equal(next.waits.length, 2, 'the caption waits for the scene that is still to come');
  assert.ok(Math.abs(next.waits[1].dur - 12.3) < 1e-9, `${next.waits[1].dur}`);
});

test('the second line to tell of one turn of one province offers its battle wherever the first does — the notice, the turn\'s card, the turn\'s list — and the battle is played once', () => {
  const R0 = reading();
  const second = (pipeline, o = {}) => march(pipeline, { entry: { host: '4249', arriveBell: 47 }, dest: { p: 2, q: 0, tile: 12 }, ...o });
  const now = state({ chronicleRead: R0, marches: [resolved(1), second('resolved', { env: env(47, 1) })] });
  const told = ticker(state({ chronicleRead: R0, marches: [march('awaitingSeed'), second('awaitingSeed')] }))(now);
  assert.deepEqual(shape(told), [['rs:4248@47', 'battle', 'battle'], ['rs:4249@47', 'battle', 'again']]);
  const BOTH = ['battle-play', 'report-open'];
  // the notice
  for (const x of told) {
    const card = flat(FEED.renderToast(x));
    assert.deepEqual(acts(card), BOTH, `${x.id}: watch and report`);
    assert.match(card, /data-act="battle-play" data-p="2" data-q="0" data-bell="47"/);
    assert.match(card, /data-act="report-open" data-p="2" data-q="0" data-bell="47"/);
  }
  assert.equal(flat(FEED.renderToast({ ...told[1], id: told[0].id })), flat(FEED.renderToast({ ...told[0], tile: told[1].tile })), 'the two notices read alike');
  // the effects layer: both are results of the turn, each with its battle; the first is played, the second is marked
  const { feed, cues, scenes } = stage();
  const results = feed(49, told, now);
  assert.deepEqual(results.items.map(x => [x.id, x.kind, x.tile, x.battle, x.plays]), [['rs:4248@47', 'battle', 9, T47, true], ['rs:4249@47', 'battle', 12, T47, false]]);
  assert.equal(cues.length, 1, 'one scene has its place in the turn\'s order');
  for (const cue of cues) cue.onEnd();
  assert.deepEqual(scenes.map(x => [x.id, x.battle]), [['rs:4248@47', T47]], 'the page is told to start one battle');
  // the turn's card: a row a result, each with the two buttons
  const rows = flat(FEED.renderTurnStrip({ turn: 49, items: results.items })).split('<li').slice(1);
  assert.deepEqual(rows.map(acts), [BOTH, BOTH]);
  // the turn's list ("what happened this turn")
  const model = turnModel({ nowBell: 49, feed: FEED.pushFeed([], told, 1000), holdings: [VILLAGE], orders: [], chain: { now: () => 0 } }, { next: [] });
  assert.deepEqual(model.happened.map(x => [x.id, x.battle]).sort(), [['rs:4248@47', T47], ['rs:4249@47', T47]]);
  const listed = flat(renderTurnList(model)).split('<li').slice(1);
  assert.deepEqual(listed.map(acts).map(a => a.slice().sort()), [BOTH, BOTH]);
  // the second line alone, at a later look (the first was told, and played, before): marked, offered, not played
  const later = stage();
  const alone = later.feed(49, [told[1]], now);
  assert.deepEqual(alone.items.map(x => [x.id, x.battle, x.plays]), [['rs:4249@47', T47, false]]);
  assert.equal(later.cues.length, 0);
  assert.deepEqual(acts(flat(FEED.renderTurnStrip({ turn: 49, items: alone.items }))), BOTH);
  // …and a first line alone is played (the engine above plays what it is asked to: this is the same hand-over)
  const sole = stage();
  assert.deepEqual(sole.feed(49, [told[0]], now).items.map(x => [x.id, x.plays]), [['rs:4248@47', true]]);
  assert.equal(sole.cues.length, 1);
  // a quiet arrival offers the way there, and no battle, in all three
  const quiet = ticker(state({ chronicleRead: R0 }))(state({ chronicleRead: R0, marches: [resolved(0)] }));
  assert.deepEqual(acts(flat(FEED.renderToast(quiet[0]))), ['feed-go']);
  assert.match(flat(FEED.renderToast(quiet[0])), /data-act="feed-go" data-id="rs:4248@47"/);
  const calm = stage(), arrived = calm.feed(49, quiet, state({ marches: [resolved(0)] }));
  assert.deepEqual(arrived.items.map(x => [x.id, x.kind, x.tile, x.battle, x.plays]), [['rs:4248@47', 'arrival', 9, null, false]]);
  assert.equal(calm.cues.length, 0);
  assert.deepEqual(acts(flat(FEED.renderTurnStrip({ turn: 49, items: arrived.items }))), ['turn-go']);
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
  // (`destNames`: the name in every language, kept beside it — B11 round 2; a line names the place by it)
  const CAMP_NAMES = { ja: '野営地', en: 'the camp' };
  const gone = FEED.snapshot(state({ chronicleRead: R2, marches: [] }), undefined, { ...u, marches: new Map([['4248', { ...u.marches.get('4248'), destName: '野営地', destNames: CAMP_NAMES, revealed: true, settle: true, outcome: 'Stays' }]]) });
  assert.equal(gone.marches.has('4248'), false);
  assert.deepEqual([...gone.kept.keys()], ['4248:47']);
  assert.deepEqual(gone.kept.get('4248:47'), { pipeline: 'resolved', host: '4248', revealed: true, settle: true, dest: HOME, destName: '野営地', destNames: CAMP_NAMES, bell: 47, outcome: 'Stays', told: 'unread' });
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
  assert.deepEqual(shape(FEED.diffFeed(s0, alone)), [['rs:4248@47', 'battle', 'battle']], 'compared with an earlier one, its line is made by what it knew');
});

test('the sample worlds\' moments, as the page ticked through them (2026-11-21, 2026-11-22): each is one notice', () => {
  const R = Array.from({ length: 9 }, () => reading());
  // ---- the S1 sample world (a season with keeps: the page compares after its marches, then again after its chronicle)
  // turn 43: the page learns of the earlier march (seal open and turn resolved in one look), then the record
  const old = { entry: { host: '4247', arriveBell: 41 }, dest: HOME, facts: { pipeline: 'revealing', slotPresent: false, settleReady: false } };
  const oldDone = { ...old, facts: { pipeline: 'resolved', slotPresent: true, settleReady: false }, env: env(41, 1) };
  const tick = ticker(state({ nowBell: 43, chronicleRead: R[0], marches: [old] }));
  assert.deepEqual(shape(tick(state({ nowBell: 43, chronicleRead: R[0], marches: [oldDone] }))), [['rv:4247@41', 'march', null], ['rs:4247@41', 'battle', 'battle']], '12.7 s: the seal and the battle');
  assert.deepEqual(tick(state({ nowBell: 43, chronicleRead: R[1], marches: [oldDone], chronicle: [clash(41, 1)] })), [], '12.8 s: the record adds nothing');
  // turn 49: the met host's battle
  const m47 = march('awaitingSeed'), log = [clash(41, 1)];
  assert.deepEqual(tick(state({ chronicleRead: R[2], marches: [oldDone, m47], chronicle: log })), []);
  assert.deepEqual(shape(tick(state({ chronicleRead: R[2], marches: [oldDone, resolved(1)], chronicle: log }))), [['rs:4248@47', 'battle', 'battle']], '192.7 s: one battle');
  assert.deepEqual(tick(state({ chronicleRead: R[3], marches: [oldDone, resolved(1)], chronicle: [...log, clash(47, 1)] })), [], 'its record, a twentieth of a second later');
  // turn 50: the second march came to a tile where nobody stood
  const m48 = { entry: { host: '4250', arriveBell: 48 }, dest: { p: 2, q: 0, tile: 14 }, facts: { pipeline: 'awaitingSeed', slotPresent: true, settleReady: false } };
  const m48done = { ...m48, facts: { ...m48.facts, pipeline: 'resolved' }, env: env(48, 0) }, log2 = [...log, clash(47, 1)];
  assert.deepEqual(tick(state({ nowBell: 50, chronicleRead: R[4], marches: [oldDone, resolved(1), m48], chronicle: log2 })), []);
  const arrived = tick(state({ nowBell: 50, chronicleRead: R[4], marches: [oldDone, resolved(1), m48done], chronicle: log2 }));
  assert.deepEqual(shape(arrived), [['rs:4250@48', 'march', null]], '222.7 s: an arrival, no clash');
  assert.match(arrived[0].text, /に着きました。戦いはありませんでした（ターン 48 の到着）$/);
  assert.deepEqual(tick(state({ nowBell: 50, chronicleRead: R[5], marches: [oldDone, resolved(1), m48done], chronicle: [...log2, clash(48, 0)] })), []);
  // ---- the plain sample world (no keeps: marches and chronicle are compared in one look)
  const one = ticker(state({ chronicleRead: R[6] }));
  assert.deepEqual(shape(one(state({ chronicleRead: R[7], marches: [resolved(1)], chronicle: [clash(47, 1)] }))), [['rs:4248@47', 'battle', 'battle']]);
  const one0 = ticker(state({ chronicleRead: R[6] }));
  assert.deepEqual(shape(one0(state({ chronicleRead: R[7], marches: [resolved(0)], chronicle: [clash(47, 0)] }))), [['rs:4248@47', 'march', null]]);
});

test('another world is pinned: the chronicle the page still holds gives the viewer\'s village of the NEW world no line of its province and no turn told of — the new world\'s own record, and its battle, are told', () => {
  const R = Array.from({ length: 6 }, () => reading());
  const KEY = 'cluster|program|season|wallet', A = '1|cluster|programA|seasonA', B = '2|cluster|programB|seasonB';
  // in world A the viewer's village is in 2,0, and A's chronicle holds a record of ANOTHER province, 5,1: turn 47,
  // nobody fought. In world B the viewer's village is in 5,1
  const villageB = { p: 5, q: 1, site: 2, tile: 30, state: 2, tier: 1, queue: [] }, old = [clash(47, 0, 5, 1)];
  /** The page: the villages as read for world `h`, the marches for `m` (null: the list emptied, not read), the chronicle of `c`. */
  const page = (h, m, c, o) => state({ holdings: [h === B ? villageB : VILLAGE], holdingsWorld: h, marchesRead: m ? { key: KEY, world: m } : null, chronicleWorld: c, ...o });
  const into = (pipeline, o = {}) => march(pipeline, { dest: AWAY, ...o });
  /** The lines of marches and provinces (the village's own lines — one made, one lost — are another matter). */
  const lines = items => items.filter(x => /^(cl|rs|rq):/.test(x.id));
  const start = () => { const tick = ticker(page(A, A, A, { chronicleRead: R[0], marches: [], chronicle: old })); assert.deepEqual(tick(page(A, null, A, { chronicleRead: R[0], marches: [], chronicle: old })), [], 'pinned: the list emptied'); return tick; };
  // the new world's villages are read, then its list, and the page looks at each step — the former world's chronicle still held
  const tick = start();
  assert.deepEqual(lines(tick(page(B, null, A, { chronicleRead: R[0], marches: [], chronicle: old }))), [], 'the villages of B beside the chronicle of A: its record of 5,1 is not B\'s news');
  assert.deepEqual([[...tick.snap().clashes], [...tick.snap().said], [...tick.snap().held], tick.snap().chron], [[], [], [], A]);
  for (const look of [1, 2]) assert.deepEqual(lines(tick(page(B, B, A, { chronicleRead: R[0], marches: [], chronicle: old }))), [], `the list of B read as well, look ${look}`);
  assert.deepEqual([[...tick.snap().clashes], [...tick.snap().said]], [[], []]);
  assert.deepEqual(lines(tick(page(B, B, B, { chronicleRead: R[1], marches: [], chronicle: [] }))), [], 'B\'s chronicle: no record of turn 47 yet');
  // a march of the viewer's into 5,1 arrives in turn 47 of B, and fights: a battle, and its own to play
  assert.deepEqual(tick(page(B, B, B, { chronicleRead: R[1], marches: [into('awaitingSeed')], chronicle: [] })), []);
  const told = tick(page(B, B, B, { chronicleRead: R[1], marches: [into('resolved', { env: env(47, 2) })], chronicle: [] }));
  assert.deepEqual(shape(told), [['rs:4248@47', 'battle', 'battle']], 'not `again`: nothing has told of that turn in this world');
  assert.deepEqual(tick(page(B, B, B, { chronicleRead: R[2], marches: [into('resolved', { env: env(47, 2) })], chronicle: [clash(47, 2, 5, 1)] })), []);
  // with no march of the viewer's: B's own record of that turn — the village's province was fought in — is the province's own line
  const tick1 = start();
  tick1(page(B, null, A, { chronicleRead: R[0], marches: [], chronicle: old }));
  tick1(page(B, B, A, { chronicleRead: R[0], marches: [], chronicle: old }));
  assert.deepEqual(lines(tick1(page(B, B, B, { chronicleRead: R[1], marches: [], chronicle: [] }))), []);
  assert.deepEqual(shape(lines(tick1(page(B, B, B, { chronicleRead: R[2], marches: [], chronicle: [clash(47, 3, 5, 1)] })))), [['cl:5,1,47', 'battle', 'battle']]);
  assert.deepEqual(tick1(page(B, B, B, { chronicleRead: R[3], marches: [], chronicle: [clash(47, 3, 5, 1)] })), [], 'once');
  // the viewer's village in the SAME province in both worlds, and a record of that province and turn in both
  // chronicles: what A's said — and the page told there — is not what B's says
  const same = (h, m, c, o) => state({ holdingsWorld: h, marchesRead: m ? { key: KEY, world: m } : null, chronicleWorld: c, ...o });
  const inA = () => {
    const t = ticker(same(A, A, A, { chronicleRead: R[0], marches: [], chronicle: [] }));
    assert.deepEqual(shape(t(same(A, A, A, { chronicleRead: R[1], marches: [], chronicle: [clash(47, 1)] }))), [['cl:2,0,47', 'battle', 'battle']], 'told in world A');
    assert.deepEqual(t(same(A, null, A, { chronicleRead: R[1], marches: [], chronicle: [clash(47, 1)] })), [], 'pinned: the list emptied');
    return t;
  };
  const tick2 = inA();
  for (const look of [1, 2]) assert.deepEqual(tick2(same(B, B, A, { chronicleRead: R[1], marches: [], chronicle: [clash(47, 1)] })), [], `B's villages and list beside A's chronicle, look ${look}`);
  assert.deepEqual(tick2(same(B, B, B, { chronicleRead: R[2], marches: [], chronicle: [clash(47, 0)] })).map(x => [x.id, x.kind, x.quiet]), [['cl:2,0,47', 'march', true]], 'B\'s record is B\'s own news');
  assert.deepEqual(tick2(same(B, B, B, { chronicleRead: R[3], marches: [], chronicle: [clash(47, 0)] })), [], 'once');
  // …also when no look falls between the emptied list and B's chronicle: the records of A's chronicle are no measure of what is news in B's
  const tick3 = inA();
  assert.deepEqual(tick3(same(B, B, B, { chronicleRead: R[2], marches: [], chronicle: [clash(47, 0)] })).map(x => [x.id, x.kind, x.quiet]), [['cl:2,0,47', 'march', true]]);
  // …whatever the two records say: the same count in both worlds, or nobody in the one and a fight in the other
  const tick3b = inA();
  assert.deepEqual(shape(tick3b(same(B, B, B, { chronicleRead: R[2], marches: [], chronicle: [clash(47, 1)] }))), [['cl:2,0,47', 'battle', 'battle']], 'the same count in B: B\'s own battle all the same');
  const tick3c = ticker(same(A, A, A, { chronicleRead: R[0], marches: [], chronicle: [] }));
  assert.deepEqual(tick3c(same(A, A, A, { chronicleRead: R[1], marches: [], chronicle: [clash(47, 0)] })).map(x => [x.id, x.quiet]), [['cl:2,0,47', true]], 'in A nobody fought there');
  tick3c(same(A, null, A, { chronicleRead: R[1], marches: [], chronicle: [clash(47, 0)] }));
  assert.deepEqual(shape(tick3c(same(B, B, B, { chronicleRead: R[2], marches: [], chronicle: [clash(47, 2)] }))), [['cl:2,0,47', 'battle', 'battle']], 'in B it is a fight, and is told as one');
  // the other way round: a refresh under way when the pin lands reads B's chronicle before B's villages are read
  // (controller.mjs refresh: the chronicle's reading follows the pin, the villages are read by the next refresh) —
  // nothing of B's chronicle is the province's own until the villages are B's
  const tick3d = ticker(same(A, A, A, { chronicleRead: R[0], marches: [], chronicle: [] }));
  assert.deepEqual(tick3d(same(A, null, B, { chronicleRead: undefined, marches: [], chronicle: [clash(46, 1)] })), [], 'the list emptied; B\'s chronicle inside its first reading, beside A\'s villages');
  assert.deepEqual(tick3d(same(A, null, B, { chronicleRead: R[1], marches: [], chronicle: [clash(46, 1)] })), [], 'read to its end');
  assert.deepEqual(shape(tick3d(same(B, null, B, { chronicleRead: R[1], marches: [], chronicle: [clash(46, 1)] }))), [['cl:2,0,46', 'battle', 'battle']], 'B\'s villages read: B\'s record of their province, once');
  assert.deepEqual(tick3d(same(B, B, B, { chronicleRead: R[2], marches: [], chronicle: [clash(46, 1)] })), []);
  // …and with no look at all between A's line and B's chronicle: what A's line told of is not told of in B
  const tick3e = ticker(same(A, A, A, { chronicleRead: R[0], marches: [], chronicle: [] }));
  assert.deepEqual(ids(tick3e(same(A, A, A, { chronicleRead: R[1], marches: [], chronicle: [clash(47, 1)] }))), ['cl:2,0,47']);
  assert.deepEqual(shape(tick3e(same(B, B, B, { chronicleRead: R[2], marches: [], chronicle: [clash(47, 2)] }))), [['cl:2,0,47', 'battle', 'battle']]);
  // (in one world, as ever: a record the look before had is not news)
  const tick4 = ticker(same(A, A, A, { chronicleRead: R[0], marches: [], chronicle: [clash(47, 1)] }));
  assert.deepEqual(tick4(same(A, A, A, { chronicleRead: R[1], marches: [], chronicle: [clash(47, 1)] })), []);
  assert.deepEqual(tick4(same(A, null, A, { chronicleRead: R[1], marches: [], chronicle: [clash(47, 1)] })), [], 'nor when the list is emptied and read again in the same world');
  assert.deepEqual(tick4(same(A, A, A, { chronicleRead: R[2], marches: [], chronicle: [clash(47, 1)] })), []);
  // which world the villages were read for is said in the chronicle's own words; a state that names none for either
  // is taken to be of one world, and so is a page pinned to no world
  const one = o => { const t = ticker(state({ chronicleRead: R[0], marches: [], ...o })); return ids(t(state({ chronicleRead: R[1], marches: [], chronicle: [clash(47, 1)], ...o }))); };
  assert.deepEqual(one({}), ['cl:2,0,47']);
  assert.deepEqual(one({ holdingsWorld: B, chronicleWorld: B }), ['cl:2,0,47']);
  assert.deepEqual(one({ holdingsWorld: null, chronicleWorld: null }), ['cl:2,0,47'], 'pinned to no world');
  assert.deepEqual(one({ holdingsWorld: B }), ['cl:2,0,47'], 'no world named for the chronicle');
  assert.deepEqual(one({ chronicleWorld: B }), ['cl:2,0,47'], 'none named for the villages');
  assert.deepEqual(one({ holdingsWorld: B, chronicleWorld: A }), [], 'another world\'s');
  assert.deepEqual(one({ holdingsWorld: B, chronicleWorld: null }), [], 'a chronicle of no pinned world is not world B\'s');
  assert.deepEqual(one({ holdingsWorld: null, chronicleWorld: B }), [], 'nor are villages read under no pin of the world of B\'s chronicle');
  // the province's line is the villages' affair, a march's word the marches': neither world stands in for the other
  assert.deepEqual(one({ holdingsWorld: B, chronicleWorld: B, marchesRead: null }), ['cl:2,0,47'], 'the list emptied and not read, in the same world: told as ever');
  assert.deepEqual(one({ holdingsWorld: B, chronicleWorld: B, marchesRead: { key: KEY, world: A } }), ['cl:2,0,47']);
  const apart = { holdingsWorld: A, chronicleWorld: B, marchesRead: { key: KEY, world: B } };
  const tick5 = ticker(state({ ...apart, chronicleRead: R[0] }));
  assert.deepEqual(tick5(state({ ...apart, chronicleRead: R[0], marches: [march('resolved')] })), [], 'seen resolved, nothing known: waits');
  assert.deepEqual(shape(tick5(state({ ...apart, chronicleRead: R[1], marches: [march('resolved')], chronicle: [clash(47, 1), clash(46, 1)] }))), [['rs:4248@47', 'battle', 'battle']],
    'the record is the march\'s word; no line of the province is made of this chronicle (turn 46)');
});

test('the page leaves its world and comes back: the same world under a new generation of the pin is one world — its chronicle is its own, and nothing that was on the page before is news', () => {
  const R = Array.from({ length: 6 }, () => reading());
  // (the pin's generation moves each time the pinned addresses change — fchainio.mjs setPin —: world A is 1 and, after another world, 3)
  const KEY = 'localnet|programA|seasonA|wallet', A1 = '1|localnet|programA|seasonA', B2 = '2|localnet|programB|seasonB', A3 = '3|localnet|programA|seasonA';
  /** The page: the villages as read for `h`, the list for `m` (null: emptied, not read), the chronicle of `c`. */
  const page = (h, m, c, o) => state({ holdingsWorld: h, marchesRead: m ? { key: KEY, world: m } : null, chronicleWorld: c, marches: [], ...o });
  const log = [clash(41, 1), clash(43, 0), clash(44, 2), clash(46, 1)];
  // world A, its four records of the viewer's province on the page from the first look; another world is pinned, and
  // its first refresh fails before it reads anything: the villages, the chronicle and their marks stay A's
  const away = () => { const tick = ticker(page(A1, A1, A1, { chronicleRead: R[0], chronicle: log })); assert.deepEqual(tick(page(A1, null, A1, { chronicleRead: R[0], chronicle: log })), [], 'another world pinned: the list emptied'); return tick; };
  // world A is pinned again: its villages and its list are read under generation 3, beside the chronicle of generation 1…
  const tick = away();
  for (const look of [1, 2]) assert.deepEqual(tick(page(A3, A3, A1, { chronicleRead: R[0], chronicle: log })), [], `back in A, look ${look}: beside its own chronicle, held from before`);
  assert.deepEqual([...tick.snap().clashes].sort(), ['2,0,41', '2,0,43', '2,0,44', '2,0,46'], 'that chronicle is of the villages\' world');
  // …and the chronicle is read again under the new mark: the records that were on the page are not news
  assert.deepEqual(tick(page(A3, A3, A3, { chronicleRead: R[1], chronicle: log })), [], 'read again: nothing of it is news');
  assert.deepEqual(ids(tick(page(A3, A3, A3, { chronicleRead: R[2], chronicle: [...log, clash(48, 1)] }))), ['cl:2,0,48'], 'a record read after the return is');
  assert.deepEqual(tick(page(A3, A3, A3, { chronicleRead: R[3], chronicle: [...log, clash(48, 1)] })), []);
  // with no look between the return and the new reading; and with a look when the villages are read and the list is not yet
  assert.deepEqual(away()(page(A3, A3, A3, { chronicleRead: R[1], chronicle: log })), []);
  const tick1 = away();
  assert.deepEqual(tick1(page(A3, null, A1, { chronicleRead: R[0], chronicle: log })), []);
  assert.deepEqual(tick1(page(A3, A3, A3, { chronicleRead: R[1], chronicle: log })), []);
  // a march of the viewer's, in the list again under generation 3 beside the chronicle of generation 1: that
  // chronicle's readings count for its wait, and its record is the march's word
  const tick2 = ticker(page(A1, A1, A1, { chronicleRead: R[0], chronicle: [], marches: [march('awaitingSeed')] }));
  tick2(page(A1, null, A1, { chronicleRead: R[0], chronicle: [] }));
  assert.deepEqual(tick2(page(A3, A3, A1, { chronicleRead: R[0], chronicle: [], marches: [march('awaitingSeed')] })), [], 'in the list again');
  assert.deepEqual(tick2(page(A3, A3, A1, { chronicleRead: R[0], chronicle: [], marches: [march('resolved')] })), [], 'seen resolved, nothing known: waits');
  assert.deepEqual(tick2.snap().marches.get('4248').wait, { read: R[0], reads: 0, seen: true }, 'counted under the reading of its own world\'s chronicle');
  assert.deepEqual(shape(tick2(page(A3, A3, A1, { chronicleRead: R[0], chronicle: [clash(47, 1)], marches: [march('resolved')] }))), [['rs:4248@47', 'battle', 'battle']]);
  // the generation is all that is left out: other addresses are another world, whatever the generation says
  const one = o => { const t = ticker(state({ chronicleRead: R[0], marches: [], ...o })); return ids(t(state({ chronicleRead: R[1], marches: [], chronicle: [clash(47, 1)], ...o }))); };
  assert.deepEqual(one({ holdingsWorld: A3, chronicleWorld: A1 }), ['cl:2,0,47'], 'one world, two generations');
  assert.deepEqual(one({ holdingsWorld: '7|localnet|programA|seasonA', chronicleWorld: '12|localnet|programA|seasonA' }), ['cl:2,0,47']);
  assert.deepEqual(one({ holdingsWorld: A3, chronicleWorld: B2 }), [], 'other addresses');
  assert.deepEqual(one({ holdingsWorld: '1|localnet|programA|seasonA', chronicleWorld: '1|localnet|programA|seasonB' }), [], 'the same generation, another Season');
  assert.deepEqual(one({ holdingsWorld: '1|localnet|programA|seasonA', chronicleWorld: '1|devnet|programA|seasonA' }), [], 'another cluster');
  // (a mark that does not begin with a generation is compared as it is)
  assert.deepEqual(one({ holdingsWorld: 'world-A', chronicleWorld: 'world-A' }), ['cl:2,0,47']);
  assert.deepEqual(one({ holdingsWorld: 'world-A', chronicleWorld: 'world-B' }), []);
  assert.deepEqual(one({ holdingsWorld: 'A|1|x', chronicleWorld: 'A|2|x' }), [], 'a number that does not stand first is no generation');
  // the measure of what is news, across two generations and across two worlds (the chronicle's marks alone: no village mark, no list)
  const again = ticker(state({ chronicleWorld: A1, chronicleRead: R[0], marches: [], chronicle: log }));
  assert.deepEqual(again(state({ chronicleWorld: A3, chronicleRead: R[1], marches: [], chronicle: log })), [], 'one world: what the look before had is the measure');
  const all = ['cl:2,0,41', 'cl:2,0,43', 'cl:2,0,44', 'cl:2,0,46'];
  const other = ticker(state({ chronicleWorld: A1, chronicleRead: R[0], marches: [], chronicle: log }));
  assert.deepEqual(ids(other(state({ chronicleWorld: B2, chronicleRead: R[1], marches: [], chronicle: log }))).sort(), all, 'another world: each of its records is its own news');
  // (a look that names a world for its chronicle beside one that names none: taken for another world's, either way round)
  const named = ticker(state({ chronicleRead: R[0], marches: [], chronicle: log }));
  assert.deepEqual(ids(named(state({ chronicleWorld: A1, chronicleRead: R[1], marches: [], chronicle: log }))).sort(), all);
  const unnamed = ticker(state({ chronicleWorld: A1, chronicleRead: R[0], marches: [], chronicle: log }));
  assert.deepEqual(ids(unnamed(state({ chronicleRead: R[1], marches: [], chronicle: log }))).sort(), all);
  // (told once all the same: the turns a line has told of are remembered whatever the chronicle's mark says)
  assert.deepEqual(unnamed(state({ chronicleWorld: A1, chronicleRead: R[2], marches: [], chronicle: log })), []);
  const none = ticker(state({ chronicleRead: R[0], marches: [], chronicle: log }));
  assert.deepEqual(none(state({ chronicleRead: R[1], marches: [], chronicle: log })), [], 'none named at either look: one world');
});

test('the page leaves its world and comes back with the other world\'s villages read and its chronicle not: the looks beside those villages see nothing of the viewer\'s provinces, and what the page had seen before them is still seen when it is back', () => {
  const R = Array.from({ length: 6 }, () => reading());
  const KEY = 'localnet|programA|seasonA|wallet', A1 = '1|localnet|programA|seasonA', B2 = '2|localnet|programB|seasonB', A3 = '3|localnet|programA|seasonA';
  const villageB = { p: 5, q: 1, site: 2, tile: 30, state: 2, tier: 1, queue: [] };
  /** The page: the villages as read for `h`, the list for `m` (null: emptied, not read), the chronicle of `c`. */
  const page = (h, m, c, o) => state({ holdingsWorld: h, marchesRead: m ? { key: KEY, world: m } : null, chronicleWorld: c, marches: [], ...o });
  // world A's chronicle: four records of the viewer's province 2,0 and one of 5,1, on the page from its first look
  const log = [clash(41, 1), clash(43, 0), clash(44, 2), clash(47, 0, 5, 1), clash(46, 1)], mine = ['2,0,41', '2,0,43', '2,0,44', '2,0,46'];
  /** World B is pinned and its villages are read — in the same province, or in 5,1 —, then its list: A's chronicle is still the one held. */
  const away = (o = {}) => {
    const tick = ticker(page(A1, A1, A1, { chronicleRead: R[0], chronicle: log }));
    assert.deepEqual(tick(page(A1, null, A1, { chronicleRead: R[0], chronicle: log })), [], 'B pinned: the list emptied');
    assert.deepEqual(tick(page(B2, null, A1, { chronicleRead: R[0], chronicle: log, ...o })).filter(x => /^(cl|rs|rq):/.test(x.id)), [], 'B\'s villages beside A\'s chronicle: no line of a province');
    assert.deepEqual(tick(page(B2, B2, A1, { chronicleRead: R[0], chronicle: log, ...o })), [], 'B\'s list read');
    // (nothing of the viewer's provinces is seen at such a look; what was seen, and in which world's chronicle, is handed on)
    assert.deepEqual([[...tick.snap().clashes], [...tick.snap().seen].sort(), tick.snap().chron], [[], mine, A1]);
    return tick;
  };
  for (const [where, o] of [['the same province', {}], ['another province', { holdings: [villageB] }]]) {
    // B's chronicle is asked for and does not come: the chronicle the page held is forgotten when that reading
    // begins, and the page takes no look without one (app.mjs tickFeed). A is pinned again and read anew
    const tick = away(o);
    assert.deepEqual(tick(page(A3, A3, A3, { chronicleRead: R[1], chronicle: log })).filter(x => /^(cl|rs|rq):/.test(x.id)), [], `${where}, back in A: its records were on the page before`);
    assert.deepEqual(ids(tick(page(A3, A3, A3, { chronicleRead: R[2], chronicle: [...log, clash(48, 1)] }))), ['cl:2,0,48'], 'a record read after the return is news');
    assert.deepEqual(tick(page(A3, A3, A3, { chronicleRead: R[3], chronicle: [...log, clash(48, 1)] })), []);
    // the pin turns back before B's chronicle is asked for: A's is read again under the new mark beside B's
    // villages — a look inside that reading, one at its end —, then A's villages and A's list
    const tick1 = away(o);
    assert.deepEqual(tick1(page(B2, null, A1, { chronicleRead: R[0], chronicle: log, ...o })), [], 'A pinned again: the list emptied');
    assert.deepEqual(tick1(page(B2, null, A3, { chronicleRead: undefined, chronicle: log, ...o })), [], 'A\'s chronicle inside its reading, beside B\'s villages');
    assert.deepEqual(tick1(page(B2, null, A3, { chronicleRead: R[1], chronicle: log, ...o })), [], 'read to its end');
    assert.deepEqual([[...tick1.snap().clashes], [...tick1.snap().seen].sort(), tick1.snap().chron], [[], mine, A1], 'handed on from look to look');
    assert.deepEqual(tick1(page(A3, null, A3, { chronicleRead: R[1], chronicle: log })).filter(x => /^(cl|rs|rq):/.test(x.id)), [], `${where}: A\'s villages read`);
    assert.deepEqual(tick1(page(A3, A3, A3, { chronicleRead: R[1], chronicle: log })), [], 'and its list');
    assert.deepEqual(ids(tick1(page(A3, A3, A3, { chronicleRead: R[2], chronicle: [...log, clash(48, 1)] }))), ['cl:2,0,48']);
  }
  // what is handed on is A's: when B's chronicle is read, its record of the same province and turn is B's own news
  const tick2 = away();
  assert.deepEqual(shape(tick2(page(B2, B2, B2, { chronicleRead: R[1], chronicle: [clash(46, 2)] }))), [['cl:2,0,46', 'battle', 'battle']]);
  assert.deepEqual([[...tick2.snap().seen], tick2.snap().chron], [['2,0,46'], B2]);
  // …also the other way round — B's chronicle read before B's villages (a refresh under way when the pin landed) —:
  // the measure stays A's, of A's world, until the villages are B's
  const tick3 = ticker(page(A1, A1, A1, { chronicleRead: R[0], chronicle: log }));
  assert.deepEqual(tick3(page(A1, null, B2, { chronicleRead: R[1], chronicle: [clash(46, 2)] })), [], 'A\'s villages beside B\'s chronicle');
  assert.deepEqual([[...tick3.snap().seen].sort(), tick3.snap().chron], [mine, A1]);
  assert.deepEqual(shape(tick3(page(B2, null, B2, { chronicleRead: R[1], chronicle: [clash(46, 2)] }))), [['cl:2,0,46', 'battle', 'battle']], 'B\'s villages read: B\'s record, though A\'s chronicle had one of that province and turn');
  // a first look under another world's chronicle than the villages' has seen nothing, and hands on nothing
  const first = FEED.snapshot(page(B2, null, A1, { chronicleRead: R[0], chronicle: log }));
  assert.deepEqual([[...first.clashes], [...first.seen], first.chron], [[], [], A1]);
  // a snapshot made by hand keeps no `seen` (web-frontier-words.test.mjs makes such): its `clashes` are the measure
  const { seen, ...bare } = FEED.snapshot(state({ marches: [], chronicle: [clash(47, 1)] }));
  assert.deepEqual([...seen], ['2,0,47']);
  assert.deepEqual(ids(FEED.diffFeed(bare, FEED.snapshot(state({ marches: [], chronicle: [clash(47, 1), clash(48, 1)] }), undefined, bare))), ['cl:2,0,48']);
});

test('a line with no tile: the effects layer puts its mark on tile 0 of the line\'s province, and plays its battle by itself only when the camera follows — as it did before the rounds', () => {
  // (a transit this device's book has no entry of, which the page never saw with its tile: the list names its province alone)
  const R0 = reading(), away = { p: 5, q: 1 };
  const loose = (pipeline, slotPresent, o = {}) => ({ entry: null, transit: { slot: 0, state: 2, hostId: 4248n, arriveBell: 47 }, dest: away, facts: { nowBell: 49, pipeline, slotPresent, settleReady: false }, ...o });
  const now = state({ chronicleRead: R0, marches: [loose('resolved', true, { env: env(47, 1) })] });
  const told = ticker(state({ chronicleRead: R0, marches: [loose('revealing', false)] }))(now);
  assert.deepEqual(told.map(x => [x.id, x.kind, 'tile' in x, FEED.noticeTile(x, now)]), [['rv:4248@47', 'march', false, null], ['rs:4248@47', 'battle', false, null]]);
  const off = stage(), results = off.feed(49, told, now);
  assert.deepEqual(results.items.map(x => [x.id, x.kind, x.tile, x.plays]), [['rv:4248@47', 'arrival', null, false], ['rs:4248@47', 'battle', null, false]]);
  assert.deepEqual(off.marks, ['unseal@5,1,0', 'ripple@5,1,0', 'tag@5,1,0', 'swords@5,1,0', 'ripple@5,1,0'], 'the seal\'s mark and the swords, on the province\'s tile 0');
  assert.equal(off.cues.length, 0, 'no battle is played by itself: the layer does not know where to look');
  const on = stage();
  assert.deepEqual(on.feed(49, told, now, true).items.map(x => [x.id, x.plays]), [['rv:4248@47', false], ['rs:4248@47', true]], 'with the camera following, the battle is played');
  assert.equal(on.cues.length, 1);
  // a line that knows its tile is marked there
  const seen = stage(), known = [{ ...told[1], tile: 7 }];
  seen.feed(49, [{ ...known[0], battle: undefined, kind: 'march' }], state({ marches: [] }));
  assert.deepEqual(seen.marks, ['unseal@5,1,7', 'ripple@5,1,7', 'tag@5,1,7']);
});

test('snapshots made by hand (no `kept`: not taken by `snapshot`) are told of a march whose row is gone by the two lists alone, as the main line tells it (fix-loop22, LP22-4) — the page\'s own snapshots never are', () => {
  // (the main line's test of LP22-4 makes its snapshots by hand — web-frontier-fix-loop22.test.mjs —, and is not
  //  changed: of such snapshots the line is made at once, by what `fights` says at that very look. The page takes
  //  every snapshot with `snapshot`, which keeps the march, and its line waits for the turn's record: the tests above)
  const snap = (bell, marches, o = {}) => ({ bell, now: 0, keeps: null, returns: null, territory: new Map(), territoryKnown: new Set(), territorySeen: new Set(), marches: new Map(marches), builds: new Set(), pendingBuilds: new Set(),
    holdings: new Map(), clashes: new Set(), fights: new Map(), still: new Set(), explored: new Map(), incoming: new Set(), ...o });
  const DEST = { p: 5, q: 1, tile: 7 }, NAMES = { ja: '蛮族の野営地', en: 'Barbarian camp' };
  const m = (pipeline, o = {}) => ({ pipeline, revealed: true, settle: false, dest: DEST, destName: '蛮族の野営地', destNames: NAMES, bell: 47, outcome: null, ...o });
  const line = x => [x.id, x.kind, x.bell, x.p, x.q, x.tile, x.battle, x.mine];
  // a fight, or nothing known: the march's battle line, the viewer's own, in the turn it is told in
  const fought = FEED.diffFeed(snap(48, [['4248', m('awaitingSeed')]]), snap(49, []));
  assert.deepEqual(fought.map(line), [['rs:4248@47', 'battle', 49, 5, 1, undefined, { p: 5, q: 1, bell: 47 }, true]]);
  assert.match(fought[0].text, /^蛮族の野営地の衝突が決着しました（ターン 47 の到着）$/);
  assert.match(fought[0].words.en, /barbarian camp/i);
  assert.deepEqual(FEED.diffFeed(snap(48, [['4248', m('awaitingSeed')]]), snap(49, [], { fights: new Map([['5,1,47', 2]]) })).map(line), fought.map(line), 'the record says a fight');
  // the record of ITS province and turn says nobody fought: the quiet arrival, on its tile, no battle, not `mine`
  const quiet = FEED.diffFeed(snap(48, [['4248', m('awaitingSeed')]]), snap(49, [], { fights: new Map([['5,1,47', 0]]) }));
  assert.deepEqual(quiet.map(line), [['rs:4248@47', 'march', 49, 5, 1, 7, undefined, undefined]]);
  assert.match(quiet[0].text, /^蛮族の野営地に着きました。戦いはありませんでした（ターン 47 の到着）$/);
  for (const other of ['1,5,47', '5,5,47', '1,1,47', '5,1,46']) assert.equal(FEED.diffFeed(snap(48, [['4248', m('awaitingSeed')]]), snap(49, [], { fights: new Map([[other, 0]]) }))[0].kind, 'battle', `a quiet record of ${other} is not this march's`);
  // a destination with no name kept: the province, in the one form
  assert.match(FEED.diffFeed(snap(48, [['4248', m('awaitingSeed', { destName: null, destNames: null })]]), snap(49, []))[0].text, /^州 5,1の衝突が決着しました/);
  // the turn after the arrival turn is enough
  assert.deepEqual(FEED.diffFeed(snap(47, [['4248', m('awaitingSeed')]]), snap(48, [])).map(x => x.id), ['rs:4248@47']);
  // a record of that turn of that province, new at the same look in a province of the viewer's, is not a second line:
  // the march's battle line tells of it (the main line's own check in the loop of the province's lines; the merge had dropped it)
  const own = { p: 2, q: 0, tile: 9 }, news = { clashes: new Set(['2,0,47']), fights: new Map([['2,0,47', 2]]) };
  assert.deepEqual(FEED.diffFeed(snap(48, [['4248', m('awaitingSeed', { dest: own })]]), snap(49, [], news)).map(x => [x.id, x.kind]), [['rs:4248@47', 'battle']]);
  assert.deepEqual(FEED.diffFeed(snap(48, []), snap(49, [], news)).map(x => [x.id, x.kind]), [['cl:2,0,47', 'battle']], 'with no march of the viewer\'s into it, it is the province\'s own');
  // (that check is of the same turn of the same province alone: a record of another turn of it, or of another province of the viewer's, new at that look, is told)
  const more = { clashes: new Set(['2,0,47', '2,0,46', '5,5,47']), fights: new Map([['2,0,47', 2], ['2,0,46', 1], ['5,5,47', 1]]) };
  assert.deepEqual(FEED.diffFeed(snap(48, [['4248', m('awaitingSeed', { dest: own })]]), snap(49, [], more)).map(x => x.id), ['rs:4248@47', 'cl:2,0,46', 'cl:5,5,47']);
  // (it is the snapshot that is told OF — the later one — that decides: one made by hand after one taken by `snapshot` is told by the two lists, with that check)
  assert.deepEqual(FEED.diffFeed(FEED.snapshot(state()), snap(49, [], news)).filter(x => /^(r[sq]|cl):/.test(x.id)).map(x => [x.id, x.kind, x.mine]), [['rs:4248@47', 'battle', true]]);
  // not: a march still in the list; one told resolved already; one with no destination or no arrival turn; while its arrival turn has not ended; a look that knows no turn
  const none = (prev, next, why) => assert.deepEqual(FEED.diffFeed(prev, next).filter(x => /^r[sq]:/.test(x.id)), [], why);
  none(snap(48, [['4248', m('awaitingSeed')]]), snap(49, [['4248', m('awaitingSeed')]]), 'still in the list');
  none(snap(48, [['4248', m('resolved')]]), snap(49, []), 'resolved already: its line was made');
  none(snap(48, [['4248', m('awaitingSeed', { dest: null })]]), snap(49, []), 'no destination');
  none(snap(48, [['4248', m('awaitingSeed', { bell: null })]]), snap(49, []), 'no arrival turn');
  none(snap(47, [['4248', m('open')]]), snap(47, []), 'its arrival turn has not ended');
  none(snap(48, [['4248', m('awaitingSeed')]]), snap(null, []), 'the look knows no turn');
  // nor is a snapshot taken by `snapshot` from one made by hand: it keeps the march itself, and no line is made by the two lists
  const byHand = snap(48, [['4248', m('awaitingSeed')]]), taken = FEED.snapshot(state({ chronicleRead: reading(), marches: [] }), undefined, byHand);
  assert.deepEqual([[...taken.kept.keys()], taken.kept.get('4248:47').pipeline], [['4248:47'], 'awaitingSeed']);
  none(byHand, taken, 'kept by the snapshot: its record is waited for');
  // and the page's own snapshots: never by the two lists (the march is kept, and told by its record — once)
  const R = [reading(), reading(), reading()];
  const tick = ticker(state({ chronicleRead: R[0], marches: [march('awaitingSeed', { dest: AWAY })] }));
  assert.deepEqual(tick(state({ chronicleRead: R[1], marches: [] })), [], 'the row is gone, no record yet: nothing');
  assert.deepEqual(tick(state({ chronicleRead: R[2], marches: [], chronicle: [clash(47, 1, 5, 1)] })).map(x => [x.id, x.kind, x.mine]), [['rs:4248@47', 'battle', true]]);
});

test('a march that left the list after its arrival turn, on the page — what the merge\'s independent reader found unpinned (2026-11-28): no line inside a chronicle\'s first reading, under a reading that did not come, by another world\'s record, or by a record that says nobody arrived; its place keeps its names; a kept expedition settled on chain is resolved', () => {
  const KEY = 'cluster|program|season|wallet', A = '1|cluster|programA|seasonA', B = '2|cluster|programB|seasonB';
  // (the page: its villages, its list and its chronicle each say which world they were read for)
  const page = (c, o) => state({ holdingsWorld: A, marchesRead: { key: KEY, world: A }, chronicleWorld: c, ...o });
  const away = (pipeline, o = {}) => march(pipeline, { dest: AWAY, ...o }), rec = [clash(47, 1, 5, 1)];
  const R = Array.from({ length: 8 }, () => reading());
  const keptAs = tick => [tick.snap().kept.get('4248:47').pipeline, tick.snap().kept.get('4248:47').eng];
  // inside the first reading of a chronicle (its pages come, it is not marked read): the list's mark is what the page waits by
  const first = ticker(page(A, { chronicleRead: undefined, marches: [away('awaitingSeed')] }));
  assert.deepEqual(first(page(A, { chronicleRead: undefined, marches: [] })), [], 'no reading to count: not told at once as a clash');
  assert.deepEqual(keptAs(first), ['awaitingSeed', undefined]);
  assert.deepEqual(first(page(A, { chronicleRead: R[0], marches: [], chronicle: rec })).map(x => [x.id, x.kind, x.mine]), [['rs:4248@47', 'battle', true]], 'told when the reading that ends has its record');
  // under a reading that did not come
  const failed = ticker(state({ chronicleRead: R[0], marches: [away('awaitingSeed')] }));
  assert.deepEqual(failed(state({ chronicleRead: reading(false), marches: [] })), [], 'a reading that did not come: not told at once');
  assert.deepEqual(keptAs(failed), ['awaitingSeed', undefined]);
  // under another world's chronicle: its record of that province and turn is no word of this march
  const other = ticker(page(A, { chronicleRead: R[0], marches: [away('awaitingSeed')] }));
  assert.deepEqual(other(page(B, { chronicleRead: R[1], marches: [], chronicle: rec })), [], 'the other world\'s record does not tell it');
  assert.deepEqual(keptAs(other), ['awaitingSeed', undefined]);
  assert.deepEqual(other(page(A, { chronicleRead: R[2], marches: [], chronicle: rec })).map(x => x.id), ['rs:4248@47'], 'its own world\'s does');
  // a record that says nobody arrived and nobody fought — a host only stood there: the main line's fix-loop14 — is no
  // word of this march's arrival: it is not told "arrived, nobody fought" by it, however long the record stands
  const stood = { record: { name: 'CLASH', p: 5, q: 1, bell: 47, engagements: 0, fates: { held: 0, repelled: 0, broken: 0 } } };
  const still = ticker(page(A, { chronicleRead: R[0], marches: [away('awaitingSeed')] }));
  for (const i of [1, 2, 3]) assert.deepEqual(still(page(A, { chronicleRead: R[i], marches: [], chronicle: [stood] })), [], 'nobody arrived there that turn: no line');
  assert.deepEqual(keptAs(still), ['awaitingSeed', 0], 'kept as it was (what that record counts is known: no engagement)');
  // …the same three on the page as it really is (the re-check of 2026-11-28 found each of them pinned in one shape only):
  // a first reading that has brought other records already; the page's list read, under a reading that did not come;
  // the other world's chronicle held since the look before
  const older = clash(46, 1, 5, 1);
  const first2 = ticker(page(A, { chronicleRead: undefined, marches: [away('awaitingSeed')], chronicle: [older] }));
  assert.deepEqual(first2(page(A, { chronicleRead: undefined, marches: [], chronicle: [older] })), [], 'inside a first reading that holds records');
  assert.deepEqual(keptAs(first2), ['awaitingSeed', undefined]);
  const failed2 = ticker(page(A, { chronicleRead: R[0], marches: [away('awaitingSeed')] }));
  assert.deepEqual(failed2(page(A, { chronicleRead: reading(false), marches: [] })), [], 'the page, its list read, under a reading that did not come');
  assert.deepEqual(keptAs(failed2), ['awaitingSeed', undefined]);
  const stale = ticker(page(B, { chronicleRead: R[0], marches: [away('awaitingSeed')] }));
  assert.deepEqual(stale(page(B, { chronicleRead: R[0], marches: [], chronicle: rec })), [], 'the other world\'s chronicle, held since the look before');
  assert.deepEqual(keptAs(stale), ['awaitingSeed', undefined]);
  // …and the record that says nobody arrived: in a province of the viewer's own as well, under any reading, however many turns pass
  const stoodHome = { record: { name: 'CLASH', p: 2, q: 0, bell: 47, engagements: 0, fates: { held: 0, repelled: 0, broken: 0 } } };
  const stillHome = ticker(page(A, { chronicleRead: R[0] }));
  assert.deepEqual(stillHome(page(A, { chronicleRead: R[1], marches: [], chronicle: [stoodHome] })), [], 'the viewer\'s own province');
  assert.deepEqual(stillHome(page(A, { chronicleRead: reading(false), nowBell: 50, marches: [], chronicle: [stoodHome] })), [], 'a reading that did not come, a turn later');
  assert.deepEqual(stillHome(page(A, { chronicleRead: undefined, nowBell: 51, marches: [], chronicle: [stoodHome] })), [], 'inside a reading, another turn later');
  assert.deepEqual(keptAs(stillHome), ['awaitingSeed', 0]);
  // (an arrival nobody fought — the record carries its fate — is told, as ever)
  const arrived = { record: { name: 'CLASH', p: 5, q: 1, bell: 47, engagements: 0, fates: { held: 1, repelled: 0, broken: 0 } } };
  const quiet = ticker(page(A, { chronicleRead: R[0], marches: [away('awaitingSeed')] }));
  assert.deepEqual(quiet(page(A, { chronicleRead: R[1], marches: [], chronicle: [arrived] })).map(x => [x.id, x.kind]), [['rs:4248@47', 'march']]);
  // (a plain state has nothing to wait by and is told at once, by the record's count, as the main line tells it)
  const plain = ticker(state({ marches: [away('awaitingSeed')] }));
  assert.deepEqual(plain(state({ marches: [], chronicle: [stood] })).map(x => [x.id, x.kind]), [['rs:4248@47', 'march']]);
  // the name of its place, in every language, is kept for as long as the march is off the list
  const camp = on => ({ provinces: new Map([['5,1', { province: { camp: { state: on ? 1 : 0, tile: 7 } } }]]) });
  const named = ticker(page(A, { nowBell: 47, chronicleRead: R[0], marches: [away('awaitingSeed')], ...camp(true) }));
  for (const i of [1, 2, 3, 4]) assert.deepEqual(named(page(A, { chronicleRead: R[i], marches: [], ...camp(false) })), []);
  assert.deepEqual(named.snap().kept.get('4248:47').destNames, { ja: '蛮族の野営地', en: 'Barbarian camp' });
  const told = named(page(A, { chronicleRead: R[5], marches: [], chronicle: rec, ...camp(false) }))[0];
  assert.match(told.text, /^蛮族の野営地の衝突が決着しました/);
  assert.match(told.words.en, /barbarian camp/i);
  assert.doesNotMatch(told.words.en, /野営地|Province 5,1/);
  // a kept expedition (wide land: its row has no book entry and no transit) that is resolved, or settled, on chain is
  // resolved for the page: its line is made also when the page first sees it settled (the main line's fix-loop24)
  const exp = stage => ({ entry: null, transit: null, dest: null, expedition: { host: '9', arriveBell: 47, stage, dest: AWAY }, facts: { pipeline: null, slotPresent: true, settleReady: false } });
  for (const stage of ['resolved', 'settled']) {
    const tick = ticker(state({ marches: [exp('arrived')] }));
    assert.deepEqual(tick(state({ marches: [exp(stage)] })).map(x => [x.id, x.kind]), [['rs:9@47', 'battle']], stage);
  }
  assert.deepEqual(ticker(state({ marches: [exp('arrived')] }))(state({ marches: [exp('arrived')] })), [], 'not while it has only arrived');
});

test('what the independent check of the unit found unpinned (2026-12-01): the second line of a turn with the camera following, and its mark; the line that sets right is no result of the turn; an expedition\'s line on its tile; a march back in the list with nothing known waits; another nation\'s quiet arrival is told beside a march of the viewer\'s that is still under way', () => {
  const R = Array.from({ length: 6 }, () => reading());
  // the effects layer: the turn's battle is played once with the camera following as without it (the page's option)
  const second = (pipeline, o = {}) => march(pipeline, { entry: { host: '4249', arriveBell: 47 }, dest: { p: 2, q: 0, tile: 12 }, ...o });
  const now = state({ chronicleRead: R[0], marches: [resolved(1), second('resolved', { env: env(47, 1) })] });
  const told = ticker(state({ chronicleRead: R[0], marches: [march('awaitingSeed'), second('awaitingSeed')] }))(now);
  assert.deepEqual(shape(told), [['rs:4248@47', 'battle', 'battle'], ['rs:4249@47', 'battle', 'again']]);
  for (const focus of [false, true]) {
    const both = stage(), results = both.feed(49, told, now, focus);
    assert.deepEqual(results.items.map(x => [x.id, x.plays]), [['rs:4248@47', true], ['rs:4249@47', false]], `camera following: ${focus}`);
    assert.equal(both.cues.length, 1, 'one scene');
    // (the second line alone, at a later look: not played — and marked, with the swords, on the tile its host came to)
    const alone = stage(), got = alone.feed(49, [told[1]], now, focus);
    assert.deepEqual(got.items.map(x => [x.id, x.tile, x.plays]), [['rs:4249@47', 12, false]]);
    assert.equal(alone.cues.length, 0);
    assert.deepEqual(alone.marks, ['swords@2,0,12', 'ripple@2,0,12']);
    // (…and a second line that knows no tile — its march names its province alone, and the viewer has no village
    // there —: marked on the province's tile 0, and not played, with the camera following either)
    const loose = { ...told[1], p: 5, q: 1, battle: { p: 5, q: 1, bell: 47 } };
    delete loose.tile;
    const far = stage(), gone = far.feed(49, [loose], state({ marches: [] }), focus);
    assert.deepEqual(gone.items.map(x => [x.id, x.tile, x.plays]), [['rs:4249@47', null, false]]);
    assert.equal(far.cues.length, 0);
    assert.deepEqual(far.marks, ['swords@5,1,0', 'ripple@5,1,0']);
  }
  // the line that sets a clash right (`rq:`) is a notice and no result of the turn: the arrival is not shown a second time
  const blind = ticker(state({ chronicleRead: R[0] }));
  for (const r of [R[0], R[1]]) assert.deepEqual(blind(state({ chronicleRead: r, marches: [march('resolved')] })), []);
  const first = blind(state({ chronicleRead: R[2], marches: [march('resolved')] }));
  const quietNow = state({ chronicleRead: R[3], marches: [march('resolved')], chronicle: [clash(47, 0)] }), right = blind(quietNow);
  assert.deepEqual([ids(first), ids(right)], [['rs:4248@47'], ['rq:4248@47']]);
  const late = stage();
  assert.equal(late.feed(49, right, quietNow), null, 'nothing is published as a result of the turn');
  assert.deepEqual([late.marks, late.cues.length], [[], 0], 'and nothing is played or marked');
  // a line without a tile of its own is placed by its host's march in the list: an expedition's too (its row has neither
  // a book entry nor a transit; flocalplay-expedition.mjs expeditionRows gives it its destination)
  const wide = { entry: null, transit: null, dest: AWAY, expedition: { host: '9', arriveBell: 47, stage: 'arrived', dest: AWAY }, facts: { pipeline: null, slotPresent: true, settleReady: false } };
  assert.equal(FEED.noticeTile({ id: 'rv:9@47', p: 5, q: 1 }, { marches: [wide], holdings: [VILLAGE] }), 7);
  assert.equal(FEED.noticeTile({ id: 'rv:9@47', p: 2, q: 0 }, { marches: [wide], holdings: [VILLAGE] }), 30, 'a line of another province than its march\'s: the village there, as ever');
  // a march whose row left the list after its turn and is back in it, resolved, with nothing known of its turn: it
  // waits for its record as a march that never left does — it is not told a clash at once, to be left standing wrong
  const KEY = 'cluster|program|season|wallet', A = '1|cluster|programA|seasonA';
  const page = o => state({ holdingsWorld: A, marchesRead: { key: KEY, world: A }, chronicleWorld: A, ...o });
  const away = (pipeline, o = {}) => march(pipeline, { dest: AWAY, ...o });
  const back = ticker(page({ chronicleRead: R[0], marches: [away('awaitingSeed')] }));
  assert.deepEqual(back(page({ chronicleRead: R[1], marches: [] })), [], 'the row is gone after its turn, no record yet: kept');
  assert.deepEqual(back(page({ chronicleRead: R[1], marches: [away('resolved')] })), [], 'back in the list and resolved, nothing known: it waits');
  assert.deepEqual(back(page({ chronicleRead: R[2], marches: [away('resolved')], chronicle: [clash(47, 0, 5, 1)] })).map(x => [x.id, x.kind]), [['rs:4248@47', 'march']],
    'told by its record: an arrival nobody fought');
  assert.deepEqual(back(page({ chronicleRead: R[3], marches: [away('resolved')], chronicle: [clash(47, 0, 5, 1)] })), [], 'once');
  // …and one that is back in the list while its own facts do not say resolved yet is a march in the list again: the
  // record of its turn, read meanwhile, waits for the march's own line (as for a march that never left the list)
  const back2 = ticker(page({ chronicleRead: R[0], marches: [away('awaitingSeed')] }));
  assert.deepEqual(back2(page({ chronicleRead: R[1], marches: [] })), []);
  assert.deepEqual(back2(page({ chronicleRead: R[2], marches: [away('awaitingSeed')], chronicle: [clash(47, 1, 5, 1)] })), [], 'its record is read while its row is back, unresolved: nothing yet');
  assert.deepEqual(back2(page({ chronicleRead: R[3], marches: [away('resolved')], chronicle: [clash(47, 1, 5, 1)] })).map(x => [x.id, x.kind]), [['rs:4248@47', 'battle']],
    'told when its own facts follow');
  assert.deepEqual(back2(page({ chronicleRead: R[4], marches: [away('resolved')], chronicle: [clash(47, 1, 5, 1)] })), [], 'once');
  // the main line's fix-loop36 beside a march of the viewer's: another nation's host that arrives in the viewer's
  // province with nobody to fight is told — with whose it was — while a march of the viewer's is under way to that
  // province for a later turn (the province's entries as the page reads them: an arrival stands from the turn after)
  const entries = (...e) => ({ provinces: new Map([['2,0', { province: { entries: e } }]]) }), ember = { id: 'e7', state: 1, fromBell: 48, faction: 4 };
  // (whatever later turn the viewer's march arrives in: the very next one as well)
  for (const turn of [48, 49, 50]) {
    const coming = march('awaitingSeed', { entry: { host: '4248', arriveBell: turn } });
    const calm = ticker(state({ nowBell: 48, chronicleRead: R[0], marches: [coming] }));
    const news = calm(state({ nowBell: 48, chronicleRead: R[1], marches: [coming], chronicle: [clash(47, 0)], ...entries(ember) }));
    assert.deepEqual(news.map(x => [x.id, x.kind, x.quiet]), [['cl:2,0,47', 'march', true]], `the viewer's march arrives in turn ${turn}`);
    assert.match(news[0].text, /にエンバーの軍勢が着きました。戦いはありませんでした（ターン 47）$/);
  }
  // …and beside the viewer's own arrival of that same turn there is one line, the march's: the turn of that province is told once
  const same = ticker(state({ nowBell: 48, chronicleRead: R[0] }));
  const own = same(state({ nowBell: 48, chronicleRead: R[1], marches: [resolved(0)], chronicle: [clash(47, 0)], ...entries(ember, { id: '4248', state: 1, fromBell: 48, faction: 0 }) }));
  assert.deepEqual(own.map(x => [x.id, x.kind]), [['rs:4248@47', 'march']]);
});
