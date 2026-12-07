// The living map's memory of where a fight was decided (permutation-server/web/frontier/living/traces.mjs): which
// tiles of a clash record are a trace, whose they are to see and when that is judged, and for how long a trace is
// shown.
//
// What these tests hold:
//   - a trace is a tile where the record says an arrival FOUGHT (destroyed, or fewer troops after) — not a fate alone;
//   - whose it is to see is judged once, at the first look that has the record, and never again in either direction;
//     another's fight that was in sight is told only at a look whose `offered` says yes of its tile;
//   - a clash's record is asked for only of a Province the viewer reads, and of a turn that had an engagement;
//   - a trace is counted from the turn its clash was decided in — the record's own moment —, not from when the page
//     looked;
//   - the memory is of one world;
//   - the cast makes one actor of each trace, with its fields and no other, and asks no sight for it.
// What they do not hold: how the page hands its records over (web-frontier-living-afar.test.mjs), how a trace is
// PAINTED (the same file), that the page keeps a memory and draws from it (web-frontier-living-opening-board
// .test.mjs), and how a trace looks to a person.
// The part reads no page and no other part. This file loads it and living/actors.mjs alone — neither loads the page
// —, and reads the sources its first test names as text: it is one of the tests the key-free CI job runs.
//   node --import ./permutation-gateway/screens/codex/no-key-node.mjs --test permutation-gateway/test/web-frontier-living-traces.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { TILES as CAST_TILES, TRACE_FIELDS, castOf } from '../../permutation-server/web/frontier/living/actors.mjs';
import { DECIDED_AFTER, DESTROYED, HALF, HELD_MAX, LATE_TURNS, OWN_MAX, TILES, TRACE_TURNS, createTraces, decided, foughtTiles } from '../../permutation-server/web/frontier/living/traces.mjs';

const source = path => readFileSync(new URL(`../../${path}`, import.meta.url), 'utf8');
/** An arrival of a clash record (`fate` counted from 1: stays, withdrew, bounced, retreated, destroyed; 0: not decided). It came with 400 and, unless said, left with 400. */
const arr = (hostId, tile, faction, fate, more = {}) => ({ hostId, tile, faction, fate, troops: 400000, troopsAfter: 400000, present: 1, ...more });
const env = (p, q, bell, engagements = 1, more = {}) => ({ province: { p, q, resolveSummary: { bell, engagements } }, ...more });
const tilesOf = list => list.map(t => t.tile);
const fell = { troopsAfter: 0 };

test('the part\'s numbers are the page\'s and the rules\' own: the tiles of a Province, the fate "destroyed", half a troop', () => {
  assert.ok(source('permutation-server/web/frontier/fgeo.mjs').includes(`export const PROVINCE_TILES = ${TILES};`), 'fgeo.mjs PROVINCE_TILES');
  // (the fates as the page names them, counted from 1: the fifth is the destroyed one)
  const fates = /export const FATES = Object\.freeze\(\[([^\]]+)\]\)/.exec(source('permutation-server/web/frontier/people/battle.mjs'));
  assert.ok(fates, 'people/battle.mjs FATES');
  assert.equal(fates[1].split(',').map(s => s.trim().replace(/'/g, '')).indexOf('Destroyed') + 1, DESTROYED);
  // (the rules: a host under this many thousandths of a troop is destroyed — and the page's own copy of that number)
  assert.ok(source('permutation-rules/src/frontier/host.rs').includes(`pub const DESTROYED_BELOW: MilliTroops = ${HALF};`), 'host.rs DESTROYED_BELOW');
  assert.ok(source('permutation-server/web/frontier/hud/forecastmodel.mjs').includes(`export const DESTROYED_BELOW = ${HALF};`), 'hud/forecastmodel.mjs DESTROYED_BELOW');
  assert.deepEqual([TILES, DESTROYED, HALF, TRACE_TURNS, DECIDED_AFTER, LATE_TURNS, HELD_MAX, OWN_MAX], [61, 5, 500, 3, 2, 12, 32, 512]);
  assert.equal(CAST_TILES, TILES, 'the cast takes a Province to have as many tiles');
  // (a clash record's own moment: the page's decoded record names it `resolvedTs`, and the page's own painter reads
  // a record without it as not resolved; the program writes it as seconds from the season's beginning)
  assert.ok(source('permutation-server/web/frontier/abi.mjs').includes('["RESOLVED_TS",1228,4,"u32"]'), 'abi.mjs ClashInputs RESOLVED_TS');
  assert.ok(source('permutation-server/web/frontier/map/sprites.mjs').includes('if (pend && !pend.resolvedTs)'), 'map/sprites.mjs reads resolvedTs');
  assert.ok(/saturating_sub\(clock\.genesis_ts\)[\s\S]{0,80}w\.set_u32\(CI::RESOLVED_TS, t as u32\)/.test(source('permutation-frontier/src/proc/clash.rs')), 'proc/clash.rs writes RESOLVED_TS from the season\'s beginning');
});

test('the cast makes one actor of each trace — the tile, the turn, its age, whether it is the viewer\'s own, and no other field —, asks the viewer\'s survey nothing for it, and leaves out what is no tile, no turn or no age', () => {
  const traces = [{ p: 1, q: 0, tile: 6, bell: 42, age: 0, own: false }, { p: 1, q: 0, tile: 20, bell: 42, age: 2, own: true }, { p: -3, q: 2, tile: 0, bell: 41, age: 1, own: false }, { p: 1, q: 0, tile: 60, bell: 42, age: 0 }];
  let asked = 0;
  const facts = { now: 1, bell: 44, turnShare: 0.5, sight: () => { asked++; return 0; }, traces };
  const cast = castOf(facts);
  assert.equal(asked, 0, 'whose a trace is to see was judged by the memory: the cast asks no sight');
  // (the viewer's own first, then by name)
  assert.deepEqual(cast, [
    { id: 'trace:1,0,20', kind: 'trace', own: true, faction: null, place: { p: 1, q: 0, tile: 20 }, bell: 42, age: 2, evidence: { record: 'ClashInputs', p: 1, q: 0, bell: 42 } },
    { id: 'trace:-3,2,0', kind: 'trace', own: false, faction: null, place: { p: -3, q: 2, tile: 0 }, bell: 41, age: 1, evidence: { record: 'ClashInputs', p: -3, q: 2, bell: 41 } },
    { id: 'trace:1,0,6', kind: 'trace', own: false, faction: null, place: { p: 1, q: 0, tile: 6 }, bell: 42, age: 0, evidence: { record: 'ClashInputs', p: 1, q: 0, bell: 42 } },
    { id: 'trace:1,0,60', kind: 'trace', own: false, faction: null, place: { p: 1, q: 0, tile: 60 }, bell: 42, age: 0, evidence: { record: 'ClashInputs', p: 1, q: 0, bell: 42 } },
  ]);
  for (const a of cast) assert.deepEqual(Object.keys(a).sort(), [...TRACE_FIELDS].sort());
  assert.deepEqual([...TRACE_FIELDS].sort(), ['age', 'bell', 'evidence', 'faction', 'id', 'kind', 'own', 'place'], 'no nation, no host, no troops: nothing of who fought');
  // what is no tile of a Province, no Province, no turn or no age is no actor
  const ok = { p: 1, q: 0, tile: 6, bell: 42, age: 0, own: false };
  const bad = [null, undefined, {}, { ...ok, tile: 61 }, { ...ok, tile: -1 }, { ...ok, tile: 2.5 }, { ...ok, tile: null }, { ...ok, p: 1.5 }, { ...ok, q: null }, { ...ok, q: '0' }, { ...ok, bell: null }, { ...ok, bell: 42.5 }, { ...ok, age: -1 }, { ...ok, age: 0.5 }, { ...ok, age: undefined }];
  assert.deepEqual(castOf({ ...facts, traces: bad }), []);
  assert.deepEqual(castOf({ ...facts, traces: [...bad, ok] }).map(a => a.id), ['trace:1,0,6'], 'the others are made all the same');
  assert.deepEqual([castOf({ ...facts, traces: null }), castOf({ ...facts, traces: undefined }), castOf({ now: 1, bell: 44 })], [[], [], []]);
  // what the memory tells goes into the cast as it is: one actor a tile it tells
  const m = createTraces(), inputs = { p: 1, q: 0, bell: 42, arrivals: [arr('10', 6, 2, 5, fell), arr('11', 20, 0, 1, { troopsAfter: 100000 }), arr('12', 30, 4, 5, fell)] };
  const told = m.look({ provinces: [env(1, 0, 42)], bell: 45, clashOf: () => inputs, sight: (p, q, tile) => (tile === 6 ? 3 : 0), reads: () => true, ownHosts: ['11'] });
  assert.deepEqual(castOf({ ...facts, bell: 45, traces: told }).map(a => [a.id, a.own, a.bell, a.age]), [['trace:1,0,20', true, 42, 1], ['trace:1,0,6', false, 42, 1]]);
});

test('a tile of a clash record is a trace where an arrival FOUGHT — it was destroyed, or left with fewer troops than it came with —, whatever its fate; not where it was sent home or stayed without a loss', () => {
  const inputs = { arrivals: [
    arr('1', 5, 0, 1),                                              // came, stayed, lost nothing: nobody contested the tile
    arr('3', 7, 0, 1, { troopsAfter: 300000 }),                     // stayed, with losses: it won the field
    arr('2', 6, 0, 5, fell),                                        // destroyed (listed after tile 7: the tiles are told in order all the same)
    arr('4', 8, 0, 1), arr('5', 8, 2, 3, { troopsAfter: 350000 }),  // two on one tile; one lost the field and went home, with losses
    arr('6', 9, 2, 4),                                              // retreated by its own order: home without a fight
    arr('7', 10, 2, 3),                                             // bounced, nothing lost: the tile had no room for it
    arr('8', 11, 0, 1), arr('9', 11, 2, 1),                         // two NATIONS on one tile, nothing lost: they did not fight
    arr('10', 12, 2, 5, { present: 0 }),                            // not present (destroyed before it set out): not read
    arr('11', 61, 2, 5), arr('12', -1, 2, 5), arr('13', 2.5, 2, 5), // no tile of a Province
    arr('14', 13, 2, 0, fell),                                      // not decided yet (no fate): nothing is said
    arr('15', 14, 2, 2, { troopsAfter: 399999 }),                   // withdrew to the next tile, with a loss
    arr('17', 15, 2, 2),                                            // withdrew with no loss (a Scout): no fight
    null,                                                           // an empty place of the record
    arr(16n, 60, 4, 5),                                             // the last tile of a Province; a host's number as the record carries it; destroyed, whatever the troops say
    arr('18', 16, 2, 1, { troopsAfter: 400001 }),                   // left with MORE: no fight is told of that
    arr('19', 17, 2, 1, { troops: 'many', troopsAfter: 0 }),        // troops that are no number: nothing is told
    arr('20', 18, 2, 5, { troops: 499, troopsAfter: 0 }),           // destroyed, having come with less than half a troop: the rules break it without a fight
    arr('21', 19, 2, 5, { troops: 500, troopsAfter: 0 }),           // destroyed, having come with half a troop: it fought
    arr('22', 20, 2, 5, { troops: 'many', troopsAfter: 'none' }),   // destroyed, its troops not said: it fought
    arr('23', 21, 2, 1, { present: true, troopsAfter: 1 }),         // present, written as a truth value
    arr('24', 0, 2, 5, fell),                                       // the first tile of a Province
    arr('25', 22, 2, 5, { troops: 499, troopsAfter: undefined }),   // destroyed, having come with less than half a troop, what it left with not said: no fight all the same
    arr('26', 23, 2, 5, { troops: 500, troopsAfter: 'none' }),      // destroyed, having come with half a troop, what it left with not said: it fought
    arr('27', 24, 2, 1, { troopsAfter: undefined }),                // stayed, what it left with not said: nothing is told
  ] };
  // (`fought`: the arrivals that fought on the tile — on tile 8 the one that lost troops, not the one that stayed whole beside it)
  assert.deepEqual(foughtTiles(inputs), [
    { tile: 0, fought: ['24'] }, { tile: 6, fought: ['2'] }, { tile: 7, fought: ['3'] }, { tile: 8, fought: ['5'] }, { tile: 14, fought: ['15'] },
    { tile: 19, fought: ['21'] }, { tile: 20, fought: ['22'] }, { tile: 21, fought: ['23'] }, { tile: 23, fought: ['26'] }, { tile: 60, fought: ['16'] },
  ]);
  // two that fought on one tile, in the record's order
  assert.deepEqual(foughtTiles({ arrivals: [arr('b', 3, 0, 5, fell), arr('x', 3, 2, 1), arr('a', 3, 2, 2, { troopsAfter: 1 })] }), [{ tile: 3, fought: ['b', 'a'] }]);
  assert.deepEqual([foughtTiles(null), foughtTiles({}), foughtTiles({ arrivals: [] }), foughtTiles({ arrivals: [null] })], [[], [], [], []]);
  // decided: a present arrival has a fate
  assert.equal(decided(inputs), true);
  assert.deepEqual([decided(null), decided({ arrivals: [] }), decided({ arrivals: [arr('1', 5, 0, 0)] }), decided({ arrivals: [arr('1', 5, 0, 5, { present: 0 })] }), decided({ arrivals: [null, arr('1', 5, 0, 1)] })], [false, false, false, false, true]);
});

test('whether a tile of a clash was in sight is judged ONCE, at the first look that has the clash\'s record — never later, in either direction —; a tile a host of the viewer\'s own fought on is the viewer\'s own whatever is in sight', () => {
  const inputs = { p: 1, q: 0, bell: 42, arrivals: [arr('10', 6, 2, 5, fell), arr('11', 20, 0, 1, { troopsAfter: 100000 }), arr('12', 30, 4, 5, fell)] };
  let level = (p, q, tile) => (tile === 6 ? 3 : 2), record = null;
  const asked = [], m = createTraces();
  const look = (provinces, bell, more = {}) => m.look({ provinces, bell, clashOf: (p, q) => { asked.push(`${p},${q}`); return record; }, sight: (p, q, tile) => level(p, q, tile), reads: () => true, ownHosts: ['11'], ...more });
  // the Province says turn 42 was resolved with an engagement; the record of that clash has not come: nothing yet
  assert.deepEqual(look([env(1, 0, 42)], 44), []);
  assert.equal(m.waiting(), 1);
  assert.deepEqual(asked, ['1,0']);
  // the record comes: tile 6 is in sight; tile 20 is not, and the viewer's own host fought there; tile 30 is neither
  record = inputs;
  assert.deepEqual(look([env(1, 0, 42)], 44), [{ p: 1, q: 0, tile: 6, bell: 42, age: 0, own: false }, { p: 1, q: 0, tile: 20, bell: 42, age: 0, own: true }]);
  assert.equal(m.waiting(), 0);
  // …and is not asked for again
  const n = asked.length;
  look([env(1, 0, 42)], 44);
  assert.equal(asked.length, n);
  // tile 30 comes into sight LATER: its fight is not told
  level = () => 3;
  assert.deepEqual(tilesOf(look([env(1, 0, 42)], 44)), [6, 20]);
  // tile 6 goes out of sight: its trace stays (it was seen)
  level = () => 0;
  assert.deepEqual(tilesOf(look([env(1, 0, 42)], 45)), [6, 20]);
  // a survey level below "in sight" (2: surveyed) is not sight
  assert.deepEqual(createTraces().look({ provinces: [env(1, 0, 42)], bell: 44, clashOf: () => inputs, sight: () => 2, reads: () => true }), []);
  // a sight that throws is no sight; the viewer's own is told all the same
  assert.deepEqual(tilesOf(createTraces().look({ provinces: [env(1, 0, 42)], bell: 44, clashOf: () => inputs, sight: () => { throw new Error('no survey'); }, reads: () => true, ownHosts: ['11'] })), [20]);
  // a host's number is compared as text, whichever way a list writes it
  assert.deepEqual(tilesOf(createTraces().look({ provinces: [env(1, 0, 42)], bell: 44, clashOf: () => inputs, sight: () => 0, reads: () => true, ownHosts: [11n] })), [20]);
  // the viewer's own hosts are remembered from look to look: one that fell in the clash is in no list at the look
  // that has the clash's record, and its fight is the viewer's own all the same
  const m5 = createTraces();
  let rec5 = null;
  const look5 = (more = {}) => m5.look({ provinces: [env(1, 0, 42)], bell: 44, clashOf: () => rec5, sight: () => 0, reads: () => true, ...more });
  assert.deepEqual(look5({ ownHosts: ['11'] }), []);
  rec5 = inputs;
  assert.deepEqual(look5().map(t => [t.tile, t.own]), [[20, true]]);
  // the sight is asked of the very tile of the fight, in its own Province
  const seen = [];
  createTraces().look({ provinces: [env(1, 0, 42)], bell: 44, clashOf: () => inputs, sight: (p, q, tile) => { seen.push(`${p},${q},${tile}`); return 0; }, reads: () => true });
  assert.deepEqual(seen, ['1,0,6', '1,0,20', '1,0,30']);
});

test('a fight of others that was in sight is told only at a look whose `offered` says yes of its tile — the page\'s word that it may be told NOW —; the viewer\'s own whatever it says; an `offered` that says anything but yes, or fails, tells nothing of others\'', () => {
  const inputs = { p: 1, q: 0, bell: 42, arrivals: [arr('10', 6, 2, 5, fell), arr('11', 20, 0, 1, { troopsAfter: 100000 })] };
  const m = createTraces();
  const look = offered => tilesOf(m.look({ provinces: [env(1, 0, 42)], bell: 44, clashOf: () => inputs, sight: () => 3, reads: () => true, ownHosts: ['11'], offered }));
  assert.deepEqual(look((p, q, tile) => p === 1 && q === 0 && tile === 6), [6, 20]);
  assert.deepEqual(look(() => false), [20]);
  // (what it said at one look is not kept: it is asked again at the next)
  assert.deepEqual(look(() => true), [6, 20]);
  for (const offered of [() => 1, () => 'yes', () => undefined, () => { throw new Error('no survey'); }]) assert.deepEqual(look(offered), [20], String(offered));
  // none handed — a page without the fog of war —, or a thing that is no question: told
  assert.deepEqual([look(undefined), look(null), look('yes')], [[6, 20], [6, 20], [6, 20]]);
  // it is asked of the very tile of another's fight that was in sight, in its own Province — and of nothing else
  const asked = [];
  look((p, q, tile) => { asked.push(`${p},${q},${tile}`); return true; });
  assert.deepEqual(asked, ['1,0,6']);
});

test('a trace is shown from the turn its clash WAS decided in — the record\'s own moment —, for three turns: not from when the page looked, and not from the earliest turn it could have been decided in; a record that does not say its moment is counted from that earliest turn; late, a trace is shown for what is left, already old; after its turns, nothing', () => {
  /** The record of the clash of turn 42; `at`: the turn it was decided in, written as the resolve writes it — seconds from the season's beginning (a turn of these tests is ten seconds) —, or nothing where the record does not say. */
  const record = (at = null, more = {}) => ({ p: 1, q: 0, bell: 42, ...(at === null ? {} : { resolvedTs: at * 10 + 3 }), arrivals: [arr('10', 6, 2, 5, fell)], ...more });
  const turnOf = s => Math.floor(s / 10);
  const ages = (m, bell, inputs, more = {}) => m.look({ provinces: [env(1, 0, 42)], bell, clashOf: () => inputs, sight: () => 3, reads: () => true, turnOf, ...more }).map(t => t.age);
  /** The ages a fresh memory tells at each of `bells`, one look after the other, of the clash whose record is `inputs`. */
  const run = (bells, inputs = record(), more = {}, made = {}) => { const m = createTraces(made); return bells.map(b => ages(m, b, inputs, more)); };
  // ---- a record that says when it was decided
  // decided in turn 44 — the earliest it can be, with no figures of the season —: new in 44, gone after 46
  assert.deepEqual(run([44, 45, 46, 47, 48], record(44)), [[0], [1], [2], [], []]);
  // decided a turn LATE, in 45: new in 45 — not "a turn old" the moment it is decided —, and shown through 47
  assert.deepEqual(run([45, 46, 47, 48], record(45)), [[0], [1], [2], []]);
  // decided three turns late, in 47 (a Province a keeper caught up later): told all the same, for its three turns
  assert.deepEqual(run([47, 48, 49, 50], record(47)), [[0], [1], [2], []]);
  // decided as late as is still asked for — LATE_TURNS after the turns a trace of an earliest decision would last —
  // and learned that very turn: told; a turn later the record is not asked for any more
  const last = 44 + TRACE_TURNS - 1 + LATE_TURNS;
  assert.deepEqual(run([last, last + 1], record(last)), [[0], [1]]);
  let asked = 0;
  assert.deepEqual(createTraces().look({ provinces: [env(1, 0, 42)], bell: last + 1, clashOf: () => { asked++; return record(last + 1); }, sight: () => 3, reads: () => true, turnOf }), []);
  assert.equal(asked, 0, 'so long after, nothing more is to be told of that clash');
  // learned late — decided in 45, first looked at in 47 —: its last turn is left, and it is two turns old at once
  assert.deepEqual(run([47, 48], record(45)), [[2], []]);
  // learned after its turns: nothing — the record is asked for (it might have been decided late), and it was not
  asked = 0;
  assert.deepEqual(createTraces().look({ provinces: [env(1, 0, 42)], bell: 48, clashOf: () => { asked++; return record(45); }, sight: () => 3, reads: () => true, turnOf }), []);
  assert.equal(asked, 1);
  // decided EARLIER than the page's figures allow (the season's own are not held: turn + 2), in 43: by the record
  assert.deepEqual(run([43, 44, 45, 46], record(43)), [[0], [1], [2], []]);
  // decided in turn 43 by the record, and first held while the page's clock still says 42 (a clock a little behind
  // the chain's): told from turn 43, for its three turns — not from 42, and so not gone a turn early
  assert.deepEqual(run([42, 43, 44, 45, 46], record(43)), [[], [0], [1], [2], []]);
  assert.deepEqual(run([42, 42, 45, 46], record(43)), [[], [], [2], []], 'held early, looked at again late: its last turn is left');
  // (…and it is judged at that look — the first that holds its record, in the clash's own turn —, by what the viewer
  // sees then, and it waits: the page asks for a picture when the turn changes. Out of sight by the turn it is told
  // in, it is told all the same)
  const behind = createTraces();
  let seeing = 3;
  const behindAt = bell => [behind.look({ provinces: [env(1, 0, 42)], bell, clashOf: () => record(43), sight: () => seeing, reads: () => true, turnOf }).map(t => t.age), behind.ahead()];
  assert.deepEqual(behindAt(42), [[], 1]);
  seeing = 0;
  assert.deepEqual(behindAt(43), [[0], 0]);
  // (the same where the page first holds the record turns after the clash's own — the usual case: a clash of turn 42
  // decided in turn 45, read by a page whose clock still says 44. It is told from 45, not from 44)
  assert.deepEqual(run([44, 45, 46, 47, 48], record(45)), [[], [0], [1], [2], []]);
  // …but a moment MORE than a turn ahead is none the page can count from: this turn (a record that names turn 240
  // is not kept as "new" for two hundred turns, nor hidden till then)
  assert.deepEqual(run([44, 45, 46, 47], record(240)), [[0], [1], [2], []]);
  assert.deepEqual(run([44, 45, 46, 47], record(46)), [[0], [1], [2], []], 'two turns ahead: this turn');
  // (…"this turn" is never the clash's OWN turn: a clash is decided after its turn has ended. A page whose clock
  // still says 42 — far behind — that holds the decided record of the clash of 42 tells it from 43: with a moment
  // too far ahead to count from, and with no moment at all)
  assert.deepEqual(run([42, 43, 44, 45, 46], record(240)), [[], [0], [1], [2], []]);
  assert.deepEqual(run([42, 43, 44, 45, 46], record()), [[], [0], [1], [2], []]);
  // (while a trace waits for the turn it was decided in, the memory says so — the page asks for a picture when the
  // turn changes —, and no longer once it is told; a clash with nothing to tell does not wait)
  const waits = createTraces(), aheadOf = (bell, inputs) => { ages(waits, bell, inputs); return waits.ahead(); };
  assert.deepEqual([aheadOf(44, record(45)), aheadOf(44, record(45)), aheadOf(45, record(45)), aheadOf(46, record(45))], [1, 1, 0, 0]);
  const idle = createTraces();
  ages(idle, 44, record(45, { arrivals: [arr('10', 6, 2, 1)] }));
  assert.equal(idle.ahead(), 0, 'nobody fought: nothing waits');
  assert.equal(createTraces().ahead(), 0);
  const emptied = createTraces(); ages(emptied, 44, record(45)); emptied.look({ provinces: [], bell: 44 });
  assert.equal(emptied.ahead(), 0, 'no Province held: nothing waits');
  // (…and only a clash of which the viewer WILL be told something waits: a fight on a tile it does not see, of hosts
  // that are not its own, on no village of its own, does not — whether the page asks for a picture must not hang on
  // a fight the viewer may not see (the independent re-check of 2026-11-24: it did). The same fight waits once the
  // tile is the viewer's village, or the host that fought there the viewer's own)
  const unseen = () => { const m = createTraces(); return more => { m.look({ provinces: [env(1, 0, 42)], bell: 44, clashOf: () => record(45), sight: () => 0, reads: () => true, turnOf, ...more }); return m.ahead(); }; };
  const blind = unseen();
  assert.deepEqual([blind(), blind()], [0, 0]);
  assert.deepEqual([unseen()({ ownTiles: ['1,0,6'] }), unseen()({ ownHosts: ['10'] }), unseen()({ sight: (p, q, tile) => (tile === 6 ? 3 : 0) })], [1, 1, 1]);
  assert.deepEqual([blind({ ownHosts: ['10'] }), blind()], [1, 1], 'the page learns later that the host is the viewer\'s own: it waits from then on');
  // a moment that cannot be — in the clash's own turn, before it, or none —, a page that cannot say what turn a
  // moment is in, or one that fails: the earliest turn it can have been decided in
  for (const inputs of [record(42), record(41), record(null, { resolvedTs: 0 }), record(null, { resolvedTs: 'soon' }), record(null, { resolvedTs: -5 })]) assert.deepEqual(run([44, 45, 46, 47], inputs), [[0], [1], [2], []], JSON.stringify(inputs.resolvedTs));
  for (const bad of [null, undefined, () => null, () => 'turn', () => 45.5, () => { throw new Error('no clock'); }]) assert.deepEqual(run([44, 45, 46, 47], record(46), { turnOf: bad }), [[0], [1], [2], []], String(bad));
  // ---- a record that does not say when: from the earliest turn it can have been decided in
  // no figures of the season: turn 42 + 2
  assert.deepEqual(run([44, 45, 46, 47, 48]), [[0], [1], [2], [], []]);
  // learned a turn late: two turns are left, and it is a turn old at once
  assert.deepEqual(run([45, 46, 47]), [[1], [2], []]);
  // learned BEFORE that turn (a record that came sooner than the figures say it can): it is new, not "minus one turn" old
  assert.deepEqual(run([43]), [[0]]);
  // a turn before the clash's own (a clock that went back): nothing, and nothing asked
  asked = 0;
  assert.deepEqual(createTraces().look({ provinces: [env(1, 0, 42)], bell: 41, clashOf: () => { asked++; return record(); }, sight: () => 3, reads: () => true }), []);
  assert.equal(asked, 0);
  // the season's own figures: the clash of turn 42 can be decided in turn 45 → learned in 46, it is a turn old, and
  // shown through turn 47 (with no figures — turn 44 — it would be two turns old, and gone in 47)
  assert.deepEqual(run([46, 47, 48], record(), { decideBell: T => T + 3 }), [[1], [2], []]);
  assert.deepEqual(run([46, 47, 48]), [[2], [], []]);
  // …and a record that IS decided a turn before those figures say it can be is new in the turn the page holds it —
  // not hidden until the figures' turn, not shown a turn longer
  assert.deepEqual(run([44, 45, 46, 47, 48], record(), { decideBell: T => T + 3 }), [[0], [1], [2], [], []]);
  // figures that say nothing, or nonsense (not after the clash's own turn), or throw: turn + 2
  for (const decideBell of [() => null, () => 42, () => 'soon', () => { throw new Error('no clock'); }]) assert.deepEqual(run([44, 46, 47], record(), { decideBell }), [[0], [2], []]);
  // another number of turns
  assert.deepEqual(run([44, 45], record(), {}, { turns: 1 }), [[0], []]);
  assert.deepEqual(run([45, 46], record(45), {}, { turns: 1 }), [[0], []]);
  // no turn known, or one that is no turn: nothing
  for (const bell of [null, undefined, 44.5, '44', NaN]) assert.deepEqual(createTraces().look({ provinces: [env(1, 0, 42)], bell, clashOf: () => record(), sight: () => 3, reads: () => true }), [], String(bell));
  // ---- a clash that has had its turns is not judged a second time while it can still be asked for: its tile, out
  // of sight at the first look, gets no trace when the record is handed over again with the tile in sight
  const m = createTraces();
  let level = 0;
  const again = (bell, inputs) => m.look({ provinces: [env(1, 0, 42)], bell, clashOf: () => inputs, sight: () => level, reads: () => true, turnOf }).length;
  assert.equal(again(44, record(44)), 0);
  level = 3;
  assert.deepEqual([again(45, record(44)), again(47, record(47)), again(50, record(50))], [0, 0, 0]);
  // ---- a record decided, by its own moment, with no arrival that fought: decided all the same — judged, nothing told, not waited for
  const quiet = createTraces();
  assert.deepEqual(quiet.look({ provinces: [env(1, 0, 42)], bell: 44, clashOf: () => ({ p: 1, q: 0, bell: 42, resolvedTs: 443, arrivals: [] }), sight: () => 3, reads: () => true, turnOf }), []);
  assert.equal(quiet.waiting(), 0);
  assert.deepEqual([decided({ resolvedTs: 443, arrivals: [] }), decided({ resolvedTs: 1, arrivals: [] }), decided({ resolvedTs: 0, arrivals: [] }), decided({ resolvedTs: '0', arrivals: [arr('1', 5, 0, 0)] })], [true, true, false, false]);
});

test('the clash\'s record is asked for only of a Province the viewer reads, and only of a turn that had an engagement; a Province the viewer does not read is not judged — it is asked for when the viewer comes to read it, as a page opened at that moment would ask; a turn without an engagement is never asked for', () => {
  const rec = (p, q, bell) => ({ p, q, bell, arrivals: [arr('10', 6, 2, 5, fell)] });
  const asked = [], m = createTraces();
  let reads = (p, q) => p === 1 || p === 3;
  const look = (provinces, bell, more = {}) => m.look({ provinces, bell, clashOf: (p, q) => { asked.push(`${p},${q}`); return rec(p, q, 42); }, sight: () => 3, reads: (p, q) => reads(p, q), ...more });
  // (1, 0) is read; (2, 0) is not; (3, 0) is read, and its turn had no engagement; (4, 0) has no summary; (5, 0) is the viewer's own land, unread
  const provinces = [env(1, 0, 42), env(2, 0, 42), env(3, 0, 42, 0), { province: { p: 4, q: 0 } }, env(5, 0, 42), null, {}, { province: null }];
  assert.deepEqual(look(provinces, 44, { ownLands: ['5,0'] }).map(t => `${t.p},${t.q},${t.tile}`), ['1,0,6', '5,0,6']);
  assert.deepEqual([...asked].sort(), ['1,0', '5,0']);
  // (looked at again with nothing changed: nothing more is asked — not of the Province the viewer does not read,
  // not of the turn without an engagement)
  look(provinces, 44, { ownLands: ['5,0'] });
  assert.deepEqual([...asked].sort(), ['1,0', '5,0']);
  assert.equal(m.waiting(), 0);
  // (2, 0) comes into the viewer's sight a turn later: its record is asked for THEN, and its fight of turn 42 —
  // decided in turn 44 at the earliest — is told a turn old, by what the viewer sees now: what a page opened at
  // this moment would show
  reads = () => true;
  assert.deepEqual(look(provinces, 45).map(t => `${t.p},${t.q}:${t.age}`), ['1,0:1', '2,0:1', '5,0:1']);
  assert.deepEqual([...asked].sort(), ['1,0', '2,0', '5,0']);
  const fresh = createTraces().look({ provinces, bell: 45, clashOf: (p, q) => rec(p, q, 42), sight: () => 3, reads: () => true }).map(t => `${t.p},${t.q}:${t.age}`);
  assert.deepEqual(fresh, ['1,0:1', '2,0:1', '5,0:1'], 'the page opened at turn 45 shows the same');
  // (3, 0), read all along, had no engagement in that turn: never asked for
  assert.ok(!asked.includes('3,0'));
  // a Province's NEXT clash is asked for like any (on the same tile: the newer of the two is the one told)
  assert.deepEqual(look([env(1, 0, 42), env(2, 0, 43)], 45, { clashOf: (p, q) => rec(p, q, p === 2 ? 43 : 42) }).map(t => `${t.p},${t.q}@${t.bell}`), ['1,0@42', '2,0@43', '5,0@42']);
  // a record of ANOTHER turn (the Province was resolved again meanwhile), or one not decided yet, is waited out
  const m2 = createTraces();
  let got = rec(1, 0, 41);
  const look2 = bell => m2.look({ provinces: [env(1, 0, 42)], bell, clashOf: () => got, sight: () => 3, reads: () => true });
  assert.deepEqual(look2(44), []);
  got = { p: 1, q: 0, bell: 42, arrivals: [arr('10', 6, 2, 0)] };
  assert.deepEqual(look2(44), []);
  assert.equal(m2.waiting(), 1);
  got = rec(1, 0, 42);
  assert.deepEqual(tilesOf(look2(44)), [6]);
  // a reader that throws, or is not there: waited for while the clash's record is still asked for — LATE_TURNS
  // after the turns a trace of an earliest decision would last —, then let go
  const m3 = createTraces(), lastAsked = 44 + TRACE_TURNS - 1 + LATE_TURNS;
  assert.deepEqual(m3.look({ provinces: [env(1, 0, 42)], bell: 44, clashOf: () => { throw new Error('no herald'); }, sight: () => 3, reads: () => true }), []);
  assert.deepEqual(m3.look({ provinces: [env(1, 0, 42)], bell: 45, sight: () => 3, reads: () => true }), []);
  assert.equal(m3.waiting(), 1);
  assert.deepEqual(m3.look({ provinces: [env(1, 0, 42)], bell: lastAsked, sight: () => 3, reads: () => true }), []);
  assert.equal(m3.waiting(), 1, 'still waited for: the clash may be decided late');
  assert.deepEqual(m3.look({ provinces: [env(1, 0, 42)], bell: lastAsked + 1, sight: () => 3, reads: () => true }), []);
  assert.equal(m3.waiting(), 0, 'no reader ever answered: the wait ends');
  let after = 0;
  assert.deepEqual(m3.look({ provinces: [env(1, 0, 42)], bell: lastAsked + 1, clashOf: () => { after++; return rec(1, 0, 42); }, sight: () => 3, reads: () => true }), []);
  assert.equal(after, 0, '…and the record is not asked for again');
  // (a Province the viewer does not read is asked for at no look, however many; read by the viewer ten turns on, it
  // is asked for once — its clash was decided long since: nothing is told —; and so long after that its record is
  // asked for no more, it is not asked for at all)
  const m4 = createTraces();
  let n4 = 0;
  const look4 = (bell, reads) => m4.look({ provinces: [env(2, 0, 42)], bell, clashOf: () => { n4++; return rec(2, 0, 42); }, sight: () => 3, reads: () => reads });
  assert.deepEqual([look4(44, false), look4(45, false), look4(46, false), n4], [[], [], [], 0]);
  assert.deepEqual([look4(54, true), look4(lastAsked, true), n4], [[], [], 1], 'asked for once, judged, not asked again');
  const m4b = createTraces();
  let n4b = 0;
  assert.deepEqual([m4b.look({ provinces: [env(2, 0, 42)], bell: 44, clashOf: () => { n4b++; return null; }, sight: () => 3, reads: () => false }), m4b.look({ provinces: [env(2, 0, 42)], bell: lastAsked + 1, clashOf: () => { n4b++; return rec(2, 0, 42); }, sight: () => 3, reads: () => true }), n4b], [[], [], 0]);
  // …and while it is read, its record wanted, and the viewer stops reading it: the wait goes on (what was asked
  // of the map's reader is taken when it comes)
  const m4c = createTraces();
  let rec4c = null, reads4c = true;
  const look4c = bell => m4c.look({ provinces: [env(2, 0, 42)], bell, clashOf: () => rec4c, sight: () => 3, reads: () => reads4c });
  assert.deepEqual([look4c(44), m4c.waiting()], [[], 1]);
  reads4c = false; rec4c = rec(2, 0, 42);
  assert.deepEqual(tilesOf(look4c(44)), [6]);
  // the Provinces the page holds are of one world: a record marked as another world's is not read
  assert.deepEqual(createTraces().look({ provinces: [env(9, 9, 1, 0, { world: 'A' }), env(1, 0, 42, 1, { world: 'B' })], bell: 44, clashOf: () => rec(1, 0, 42), sight: () => 3, reads: () => true }), []);
  // a `reads` that throws reads nothing
  assert.deepEqual(createTraces().look({ provinces: [env(1, 0, 42)], bell: 44, clashOf: () => rec(1, 0, 42), sight: () => 3, reads: () => { throw new Error('no survey'); } }), []);
  // a summary whose turn is no turn, or a Province with no place: passed over, nothing asked
  let n = 0;
  assert.deepEqual(createTraces().look({ provinces: [env(1, 0, 0), env(1, 0, -3), env(1, 0, 42.5), env(1.5, 0, 42), env(1, null, 42)], bell: 44, clashOf: () => { n++; return rec(1, 0, 42); }, sight: () => 3, reads: () => true }), []);
  assert.equal(n, 0);
});

test('a march of the viewer\'s own: the record of its arrival turn that the page already holds is read as it is — its host\'s fight is the viewer\'s own, also once the host has fallen and is in no list; a village of the viewer\'s own likewise', () => {
  const inputs = { p: 3, q: -1, bell: 50, arrivals: [arr('77', 12, 0, 5, fell), arr('90', 40, 2, 5, fell)] };
  const m = createTraces();
  let asked = 0;
  const look = (bell, more = {}) => m.look({ provinces: [env(0, 0, 10)], bell, clashOf: () => { asked++; return null; }, sight: () => 0, reads: () => false, ...more });
  // turn 52: the page lists the march; its record is there, not decided yet (no fates): nothing
  assert.deepEqual(look(52, { marches: { rows: [{ host: '77', inputs: { ...inputs, arrivals: inputs.arrivals.map(a => ({ ...a, fate: 0 })) } }] } }), []);
  // …decided. The host fell: it is in no list of the viewer's hosts. Tile 12 is its trace; tile 40 — another's fight — is not in sight
  assert.deepEqual(look(52, { marches: { rows: [null, { host: '55', inputs: null }, { host: '77', inputs }] } }), [{ p: 3, q: -1, tile: 12, bell: 50, age: 0, own: true }]);
  assert.equal(asked, 0, 'the map\'s reader is not asked: the Province of the march\'s end is not among the page\'s');
  // the march leaves the page's list: the trace stays its turns
  assert.deepEqual([53, 54, 55].map(b => look(b).map(t => t.age)), [[1], [2], []]);
  // rows of another world than the Provinces' are not read — and are not kept for later either
  const m2 = createTraces(), rows = [{ host: '77', inputs }];
  assert.deepEqual(m2.look({ provinces: [env(0, 0, 10, 1, { world: 'A' })], bell: 52, marches: { world: 'B', rows }, sight: () => 3 }), []);
  assert.equal(m2.kept(), 0);
  assert.deepEqual(m2.look({ provinces: [env(0, 0, 10, 1, { world: 'A' })], bell: 52, marches: { world: 'A', rows }, sight: () => 3 }).map(t => [t.tile, t.own]), [[12, true], [40, false]]);
  // rows that are no record: passed over
  assert.deepEqual(createTraces().look({ provinces: [env(0, 0, 10)], bell: 52, marches: { rows: [{}, { inputs: { p: 1 } }, { inputs: { p: 1, q: 0, arrivals: inputs.arrivals } }, { inputs: { p: 1, q: 0, bell: 0, arrivals: inputs.arrivals } }, { inputs: { p: 1.5, q: 0, bell: 50, arrivals: inputs.arrivals } }] }, sight: () => 3 }), []);
  // a record put away while nothing is drawn (`keep`) is judged by the next look, with what the viewer sees THEN — and once
  const m3 = createTraces();
  m3.keep({ marches: { rows: [{ host: '77', inputs }] } });
  m3.keep({ marches: { rows: [{ host: '77', inputs }] } });
  assert.equal(m3.kept(), 1);
  assert.deepEqual(m3.look({ provinces: [env(0, 0, 10)], bell: 53, sight: (p, q, tile) => (tile === 40 ? 3 : 0) }).map(t => [t.tile, t.own, t.age]), [[12, true, 1], [40, false, 1]]);
  assert.equal(m3.kept(), 0);
  // (the page hands the same record over at every look while it lists the march: it is not judged a second time —
  // tile 40 has gone out of sight and keeps its trace; and in a memory that first saw it out of sight it gets none later)
  assert.deepEqual(m3.look({ provinces: [env(0, 0, 10)], bell: 53, sight: () => 0, marches: { rows: [{ host: '77', inputs }] } }).map(t => t.tile), [12, 40]);
  const m3b = createTraces();
  assert.deepEqual(m3b.look({ provinces: [env(0, 0, 10)], bell: 53, sight: () => 0, marches: { rows: [{ host: '77', inputs }] } }).map(t => t.tile), [12]);
  assert.deepEqual(m3b.look({ provinces: [env(0, 0, 10)], bell: 53, sight: () => 3, marches: { rows: [{ host: '77', inputs }] } }).map(t => t.tile), [12]);
  // …and one put away too long ago is let go: its turns are over
  const m4 = createTraces();
  m4.keep({ marches: { rows: [{ host: '77', inputs }] } });
  assert.deepEqual(m4.look({ provinces: [env(0, 0, 10)], bell: 55, sight: () => 3 }), []);
  assert.equal(m4.kept(), 0);
  // `keep` with nothing, or with rows that are none: nothing
  m4.keep(); m4.keep({}); m4.keep({ marches: null }); m4.keep({ marches: { rows: [null, {}] } });
  assert.equal(m4.kept(), 0);
  // a village of the viewer's own that was attacked: its tile is the viewer's own, whoever arrived
  const raid = { p: 0, q: 0, bell: 50, arrivals: [arr('90', 30, 2, 3, { troopsAfter: 200000 })] };
  assert.deepEqual(createTraces().look({ provinces: [env(0, 0, 50)], bell: 52, clashOf: () => raid, sight: () => 3, reads: () => true, ownTiles: ['0,0,30'] }), [{ p: 0, q: 0, tile: 30, bell: 50, age: 0, own: true }]);
  // …and only that tile of that Province: the same tile number in another Province is not the viewer's
  assert.deepEqual(createTraces().look({ provinces: [env(0, 0, 50)], bell: 52, clashOf: () => raid, sight: () => 0, reads: () => true, ownTiles: ['1,0,30', '0,0,31'] }), []);
  // the viewer's own land is remembered for a few turns, then let go: a Province it left long ago is not read for it
  const there = { p: 7, q: 7, bell: 60, arrivals: [arr('5', 3, 2, 5, fell)] };
  const m5 = createTraces();
  const at = (m, bell, more = {}) => m.look({ provinces: [env(7, 7, 60)], bell, clashOf: () => there, sight: () => 3, reads: () => false, ...more });
  assert.deepEqual(at(m5, 50, { ownLands: ['7,7'] }), []);
  assert.deepEqual(at(m5, 62), [], 'twelve turns on: no longer the viewer\'s land');
  const m6 = createTraces();
  assert.deepEqual(at(m6, 59, { provinces: [env(7, 7, 10)], ownLands: ['7,7'] }), []);
  assert.deepEqual(tilesOf(at(m6, 62)), [3], 'three turns on: still read');
  // (the turns a trace lasts and the two a clash takes to be decided: five turns on it is still the viewer's, six turns on it is not)
  const later = (bell, clash) => { const m = createTraces(), rec = { ...there, bell: clash }; m.look({ provinces: [env(7, 7, 10)], bell: 59, ownLands: ['7,7'] }); return tilesOf(m.look({ provinces: [env(7, 7, clash)], bell, clashOf: () => rec, sight: () => 3, reads: () => false })); };
  assert.deepEqual([later(64, 62), later(65, 63)], [[3], []]);
  // a clock that went back: what was the viewer's land "later" is not known to be it now
  const m7 = createTraces();
  m7.look({ provinces: [env(7, 7, 10)], bell: 59, ownLands: ['7,7'] });
  assert.deepEqual(m7.look({ provinces: [env(7, 7, 48)], bell: 50, clashOf: () => ({ ...there, bell: 48 }), sight: () => 3, reads: () => false }), []);
  // the records put away unjudged are a few: the oldest is let go
  const m8 = createTraces();
  m8.keep({ marches: { rows: Array.from({ length: 40 }, (_, i) => ({ host: '77', inputs: { ...inputs, p: i } })) } });
  assert.equal(m8.kept(), 32);
  assert.deepEqual(m8.look({ provinces: [env(0, 0, 10)], bell: 52, sight: () => 0 }).map(t => t.p), Array.from({ length: 32 }, (_, i) => i + 8));
});

test('one world: the records of another world empty the memory; with no Province held nothing is shown; on one tile the newest clash is the one told', () => {
  const rec = bell => ({ p: 1, q: 0, bell, arrivals: [arr('10', 6, 2, 5, fell)] });
  const m = createTraces();
  let level = 3;
  const look = (provinces, bell, clash = 42) => m.look({ provinces, bell, clashOf: () => rec(clash), sight: () => level, reads: () => true });
  assert.deepEqual(tilesOf(look([env(1, 0, 42, 1, { world: 'A' })], 44)), [6]);
  // the page holds no Province (a world has just been pinned): nothing is shown — and nothing is forgotten yet: the
  // same world's records again, their tiles out of sight by now, still have the trace that was judged before
  assert.deepEqual(look([], 44), []);
  level = 0;
  assert.deepEqual(tilesOf(look([env(1, 0, 42, 1, { world: 'A' })], 44)), [6]);
  level = 3;
  // another world's records: nothing of the old one. The same Province and turn there is judged anew, as that world's
  assert.deepEqual(look([env(2, 2, 10, 0, { world: 'B' })], 44), []);
  assert.deepEqual(tilesOf(look([env(1, 0, 42, 1, { world: 'B' })], 44)), [6]);
  assert.deepEqual(look([env(1, 0, 42, 1, { world: 'A' })], 47), [], 'back in the first world: its memory is gone, and the turns are over');
  // a host that was the viewer's own in one world is not in the next
  const m1 = createTraces(), fight = { p: 1, q: 0, bell: 42, arrivals: [arr('11', 20, 0, 5, fell)] };
  m1.look({ provinces: [env(9, 9, 1, 0, { world: 'A' })], bell: 44, ownHosts: ['11'] });
  assert.deepEqual(m1.look({ provinces: [env(1, 0, 42, 1, { world: 'B' })], bell: 44, clashOf: () => fight, sight: () => 0, reads: () => true }), []);
  // two clashes of one Province on one tile, a turn apart: one trace, the newer
  const m2 = createTraces();
  const two = (provinces, bell, clash) => m2.look({ provinces, bell, clashOf: () => rec(clash), sight: () => 3, reads: () => true });
  assert.deepEqual(two([env(1, 0, 42)], 44, 42).map(t => [t.bell, t.age]), [[42, 0]]);
  assert.deepEqual(two([env(1, 0, 43)], 45, 43).map(t => [t.bell, t.age]), [[43, 0]]);
  assert.deepEqual(two([env(1, 0, 43)], 47, 43).map(t => [t.bell, t.age]), [[43, 2]]);
  // another world's records empty the viewer's own LANDS too: a Province that was the viewer's land in the world
  // before is not read for that in this one
  const m9 = createTraces();
  let n9 = 0;
  m9.look({ provinces: [env(7, 7, 10, 0, { world: 'A' })], bell: 44, ownLands: ['7,7'] });
  m9.look({ provinces: [env(7, 7, 42, 1, { world: 'B' })], bell: 44, clashOf: () => { n9++; return null; }, sight: () => 3, reads: () => false });
  assert.equal(n9, 0);
  // the traces are told in the order of their Provinces and tiles, whatever order the records come in
  const m3 = createTraces(), recs = { '2,0': { p: 2, q: 0, bell: 42, arrivals: [arr('1', 9, 2, 5, fell), arr('2', 4, 2, 5, fell)] }, '1,5': { p: 1, q: 5, bell: 42, arrivals: [arr('3', 7, 2, 5, fell)] }, '1,-2': { p: 1, q: -2, bell: 42, arrivals: [arr('4', 7, 2, 5, fell)] } };
  assert.deepEqual(m3.look({ provinces: [env(2, 0, 42), env(1, 5, 42), env(1, -2, 42)], bell: 44, clashOf: (p, q) => recs[`${p},${q}`], sight: () => 3, reads: () => true }).map(t => `${t.p},${t.q},${t.tile}`), ['1,-2,7', '1,5,7', '2,0,4', '2,0,9']);
  // …and of one Province, two clashes a turn apart on two tiles — the newer one's on the lower tile —: by tile all the same
  const m10 = createTraces(), byTurn = { 42: { p: 1, q: 0, bell: 42, arrivals: [arr('1', 9, 2, 5, fell)] }, 43: { p: 1, q: 0, bell: 43, arrivals: [arr('2', 4, 2, 5, fell)] } };
  const lookIn = (bell, T) => m10.look({ provinces: [env(1, 0, T)], bell, clashOf: () => byTurn[T], sight: () => 3, reads: () => true });
  assert.deepEqual(lookIn(44, 42).map(t => [t.tile, t.bell]), [[9, 42]]);
  assert.deepEqual(lookIn(45, 43).map(t => [t.tile, t.bell]), [[4, 43], [9, 42]]);
});

test('whose a fight is: the viewer\'s own where a host of the viewer\'s own FOUGHT — also when the page learns only later that the host is the viewer\'s —, never where it only arrived; two marches of the viewer\'s into one clash are both the viewer\'s; of two clashes on a tile the newer one\'s word stands', () => {
  // a host of the viewer's own that arrived and was sent home by its own order to retreat, nothing lost: another's
  // fight on that tile is not the viewer's — out of sight it is not told, in sight it is told as another's
  const away = { p: 1, q: 0, bell: 42, arrivals: [arr('11', 20, 0, 4), arr('12', 20, 2, 5, fell)] };
  const at = (inputs, level) => createTraces().look({ provinces: [env(1, 0, 42)], bell: 44, clashOf: () => inputs, sight: () => level, reads: () => true, ownHosts: ['11'] });
  assert.deepEqual(at(away, 0), []);
  assert.deepEqual(at(away, 3), [{ p: 1, q: 0, tile: 20, bell: 42, age: 0, own: false }]);
  // …stayed and lost nothing beside another that fought: the same
  assert.deepEqual(at({ ...away, arrivals: [arr('11', 20, 0, 1), arr('12', 20, 2, 5, fell)] }, 0), []);
  // …and where it fought itself: the viewer's own, in sight or not
  assert.deepEqual(at({ ...away, arrivals: [arr('11', 20, 0, 1, { troopsAfter: 1 }), arr('12', 20, 2, 5, fell)] }, 0), [{ p: 1, q: 0, tile: 20, bell: 42, age: 0, own: true }]);

  // the clash is judged from the Province's own record BEFORE the page has listed the march the viewer's host was
  // on (the host fell: no list has it). When the list comes, the tile that host fought on is the viewer's own —
  // told now if it was not —, and nothing else is judged again
  const fight = { p: 1, q: 0, bell: 42, arrivals: [arr('77', 12, 0, 5, fell), arr('90', 40, 2, 5, fell), arr('91', 41, 2, 5, fell)] };
  for (const level of [0, 3]) {
    const m = createTraces();
    let seen = (p, q, tile) => (tile === 41 ? 3 : level);
    const look = (more = {}) => m.look({ provinces: [env(1, 0, 42)], bell: 44, clashOf: () => fight, sight: (p, q, t) => seen(p, q, t), reads: () => true, ...more }).map(t => [t.tile, t.own]);
    assert.deepEqual(look(), level === 3 ? [[12, false], [40, false], [41, false]] : [[41, false]], `level ${level}: host 77 is in no list yet`);
    seen = () => 3;
    const after = level === 3 ? [[12, true], [40, false], [41, false]] : [[12, true], [41, false]];
    assert.deepEqual(look({ marches: { rows: [{ host: '77', inputs: fight }] } }), after, `level ${level}: the march is listed — tile 40, in sight only now, is not judged again`);
    assert.deepEqual(look(), after, 'and it stays so when the march leaves the list');
  }
  // …or a list of the viewer's hosts names it later, with no record of its march at hand: the same
  const m1 = createTraces();
  const look1 = (more = {}) => m1.look({ provinces: [env(1, 0, 42)], bell: 44, clashOf: () => fight, sight: () => 0, reads: () => true, ...more }).map(t => [t.tile, t.own]);
  assert.deepEqual(look1(), []);
  assert.deepEqual(look1({ ownHosts: [77n] }), [[12, true]]);

  // two marches of the viewer's own into one Province in one turn, both put away by the look of a second: two rows
  // of ONE clash — both hosts are the viewer's, whichever row comes first
  const both = { p: 3, q: -1, bell: 50, arrivals: [arr('77', 9, 0, 5, fell), arr('78', 10, 0, 1, { troopsAfter: 5 })] };
  for (const rows of [[{ host: '77', inputs: both }, { host: '78', inputs: both }], [{ host: '78', inputs: both }, { host: '77', inputs: both }]]) {
    const m2 = createTraces();
    m2.keep({ marches: { rows } });
    assert.equal(m2.kept(), 1, 'one clash, one record');
    assert.deepEqual(m2.look({ provinces: [env(0, 0, 10)], bell: 52, sight: () => 0 }).map(t => [t.tile, t.own]), [[9, true], [10, true]]);
  }
  // …and put away by two looks of a second, one row each
  const m3 = createTraces();
  m3.keep({ marches: { rows: [{ host: '77', inputs: both }] } }); m3.keep({ marches: { rows: [{ host: '78', inputs: both }] } });
  assert.deepEqual(m3.look({ provinces: [env(0, 0, 10)], bell: 52, sight: () => 0 }).map(t => t.tile), [9, 10]);

  // two clashes on one tile within their turns: the newer is told, with ITS word of whose it is — the older's is not carried over
  const older = { p: 1, q: 0, bell: 42, arrivals: [arr('11', 6, 0, 5, fell)] }, newer = { p: 1, q: 0, bell: 43, arrivals: [arr('30', 6, 2, 5, fell)] };
  const m4 = createTraces();
  const two = (provinces, bell, rec) => m4.look({ provinces, bell, clashOf: () => rec, sight: () => 3, reads: () => true, ownHosts: ['11'] }).map(t => [t.bell, t.own]);
  assert.deepEqual(two([env(1, 0, 42)], 44, older), [[42, true]]);
  assert.deepEqual(two([env(1, 0, 43)], 45, newer), [[43, false]]);
  // …and a newer clash the viewer may not see does not take the older trace off the tile
  const m5 = createTraces();
  let seen5 = 3;
  const two5 = (provinces, bell, rec) => m5.look({ provinces, bell, clashOf: () => rec, sight: () => seen5, reads: () => true }).map(t => t.bell);
  assert.deepEqual(two5([env(1, 0, 42)], 44, older), [42]);
  seen5 = 0;
  assert.deepEqual(two5([env(1, 0, 43)], 45, newer), [42]);
});

test('the memory is of one viewer as it is of one world; it asks the map\'s reader for nothing the page did not ask of it; it does not judge twice; and it keeps the viewer\'s own hosts over many looks', () => {
  const rec = { p: 1, q: 0, bell: 42, arrivals: [arr('11', 6, 0, 5, fell), arr('12', 7, 2, 5, fell)] };
  // another viewer of the page (its wallet changed; the Provinces stay): the former one's traces are gone, its hosts
  // are not this one's own, and what was judged by its sight is judged anew by this one's
  const m = createTraces();
  const look = (viewer, more = {}) => m.look({ provinces: [env(1, 0, 42)], bell: 44, viewer, clashOf: () => rec, sight: () => 3, reads: () => true, ...more }).map(t => [t.tile, t.own]);
  assert.deepEqual(look('A', { ownHosts: ['11'] }), [[6, true], [7, false]]);
  assert.deepEqual(look('B', { sight: () => 0 }), [], 'B sees nothing there and has no host: none of A\'s traces');
  assert.deepEqual(look('B'), [], 'judged for B at B\'s first look: not again');
  // …and a clash decided after the change, in which A's host fought: not B's own
  const next = { p: 1, q: 0, bell: 43, arrivals: [arr('11', 9, 0, 5, fell)] };
  assert.deepEqual(m.look({ provinces: [env(1, 0, 43)], bell: 45, viewer: 'B', clashOf: () => next, sight: () => 0, reads: () => true }), []);
  // nobody (the wallet gone) is another viewer too
  assert.deepEqual(look(null, { sight: () => 0 }), []);
  assert.deepEqual(look('A', { sight: () => 0 }), [], 'back to A: A\'s memory went with the change');
  // a record of a march put away for one viewer is not read for another
  const m2 = createTraces(), mine = { p: 3, q: -1, bell: 42, arrivals: [arr('77', 12, 0, 5, fell)] };
  m2.keep({ marches: { viewer: 'A', rows: [{ host: '77', inputs: mine }] } });
  assert.deepEqual(m2.look({ provinces: [env(0, 0, 10)], bell: 44, viewer: 'B', sight: () => 3 }), []);
  assert.equal(m2.kept(), 0);
  m2.keep({ marches: { viewer: 'B', rows: [{ host: '77', inputs: mine }] } });
  assert.deepEqual(m2.look({ provinces: [env(0, 0, 10)], bell: 44, viewer: 'B', sight: () => 0 }).map(t => [t.tile, t.own]), [[12, true]]);
  // (a list read for one viewer, put away, then the same clash listed for another before any look: the newer list's)
  const m2b = createTraces();
  m2b.keep({ marches: { viewer: 'A', rows: [{ host: '99', inputs: mine }] } }); m2b.keep({ marches: { viewer: 'B', rows: [{ host: '77', inputs: mine }] } });
  assert.deepEqual(m2b.look({ provinces: [env(0, 0, 10)], bell: 44, viewer: 'B', sight: () => 0 }).map(t => [t.tile, t.own]), [[12, true]]);
  // …nor does it make A's host B's own: a clash B then reads, in which that host fought on a tile B does not see, is
  // not told to B
  const m2c = createTraces(), theirs = { p: 1, q: 0, bell: 42, arrivals: [arr('77', 6, 0, 5, fell)] };
  m2c.keep({ marches: { viewer: 'A', rows: [{ host: '77', inputs: mine }] } });
  assert.deepEqual(m2c.look({ provinces: [env(1, 0, 42)], bell: 44, viewer: 'B', clashOf: () => theirs, sight: () => 0, reads: () => true }), []);
  // with nobody looking (the wallet gone) a record put away for A is not read either
  const m2d = createTraces();
  m2d.keep({ marches: { viewer: 'A', rows: [{ host: '77', inputs: mine }] } });
  assert.deepEqual([m2d.look({ provinces: [env(0, 0, 10)], bell: 44, viewer: null, sight: () => 3 }), m2d.kept()], [[], 0]);
  // …and one put away while nobody looked is read for nobody alone
  const m2e = createTraces();
  m2e.keep({ marches: { rows: [{ host: '77', inputs: mine }] } });
  assert.deepEqual(m2e.look({ provinces: [env(0, 0, 10)], bell: 44, viewer: 'A', sight: () => 3 }), []);
  // what A was waiting for is not waited for on B's behalf: B does not read that Province, and the map's reader is
  // not asked for it
  const m2f = createTraces();
  let asks2f = 0;
  const look2f = (viewer, reads) => m2f.look({ provinces: [env(1, 0, 42)], bell: 44, viewer, clashOf: () => { asks2f++; return null; }, sight: () => 0, reads: () => reads });
  look2f('A', true);
  assert.deepEqual([m2f.waiting(), asks2f], [1, 1]);
  look2f('B', false);
  assert.deepEqual([m2f.waiting(), asks2f], [0, 1]);

  // the map's reader reads the clash of the turn a Province's record names NOW. Once the record names another turn —
  // or the page holds the Province no more —, the wait for the old one ends without the reader being asked: it
  // would read a turn of which nothing was asked
  const m3 = createTraces(), calls = [];
  const ask = (provinces, bell, reads = true) => m3.look({ provinces, bell, clashOf: (p, q) => { calls.push(`${p},${q}`); return null; }, sight: () => 3, reads: () => reads });
  assert.deepEqual(ask([env(1, 0, 42)], 44), []);
  assert.deepEqual([m3.waiting(), calls.length], [1, 1], 'waited for: its record has not come');
  assert.deepEqual(ask([env(1, 0, 43, 0)], 45), []);
  assert.deepEqual([m3.waiting(), calls.length], [0, 1], 'resolved through turn 43, without an engagement: the reader is not asked');
  assert.deepEqual(ask([env(1, 0, 44)], 46, false), []);
  assert.equal(calls.length, 1, 'through turn 44, with one, the Province no longer read by the viewer: not asked either');
  assert.deepEqual(ask([env(1, 0, 42)], 46), [], 'and the turn that was let go is not asked for again');
  assert.equal(calls.length, 1);
  const m4 = createTraces();
  let n4 = 0;
  const ask4 = provinces => m4.look({ provinces, bell: 44, clashOf: () => { n4++; return null; }, sight: () => 3, reads: () => true });
  ask4([env(1, 0, 42), env(9, 9, 1, 0)]); ask4([env(9, 9, 1, 0)]);
  assert.deepEqual([m4.waiting(), n4], [0, 1], 'the page holds the Province no more: the wait ends');

  // a clock that dips before the clash's turn for a moment: nothing is told then, and nothing is judged again when it is back
  const m5 = createTraces();
  let level = 0, n5 = 0;
  const at5 = bell => m5.look({ provinces: [env(1, 0, 42)], bell, clashOf: () => { n5++; return rec; }, sight: () => level, reads: () => true }).length;
  assert.equal(at5(44), 0);
  level = 3;
  assert.deepEqual([at5(41), at5(44), n5], [0, 0, 1]);
  // …and while the clock is before a clash's turn nothing is decided about it: a Province the viewer did not read
  // then, and reads when the clock is back, is asked for
  const m5b = createTraces();
  let reads5 = false;
  const at5b = bell => m5b.look({ provinces: [env(1, 0, 42)], bell, clashOf: () => rec, sight: () => 3, reads: () => reads5 }).length;
  assert.equal(at5b(41), 0);
  reads5 = true;
  assert.equal(at5b(44), 2);
  // a record whose moment lies AHEAD of the page's clock (the page's clock a little behind the chain's): decided this
  // turn — not "new" until that moment has come
  const ahead = { p: 1, q: 0, bell: 42, resolvedTs: 60 * 10 + 3, arrivals: [arr('10', 6, 2, 5, fell)] }, m6 = createTraces();
  const ages6 = bell => m6.look({ provinces: [env(1, 0, 42)], bell, clashOf: () => ahead, sight: () => 3, reads: () => true, turnOf: s => Math.floor(s / 10) }).map(t => t.age);
  assert.deepEqual([ages6(44), ages6(45), ages6(46), ages6(47)], [[0], [1], [2], []]);

  // the viewer's own hosts are remembered over many looks — every one that was ever handed over —
  const m7 = createTraces(), f7 = { p: 1, q: 0, bell: 42, arrivals: [arr('a', 6, 0, 5, fell)] };
  let rec7 = null;
  const look7 = (ownHosts = []) => m7.look({ provinces: [env(1, 0, 42)], bell: 44, clashOf: () => rec7, sight: () => 0, reads: () => true, ownHosts }).map(t => t.tile);
  look7(['a']); look7(['b']); look7(['c']); look7(['d']);
  rec7 = f7;
  assert.deepEqual(look7(), [6]);
  // …up to OWN_MAX of them: one handed over at every look stays while six hundred others come and go — at the very
  // look in which the others fill the memory too: handed over again it is the newest, not the oldest —; one handed
  // over once, long ago, is let go
  const m8 = createTraces(), f8 = { p: 1, q: 0, bell: 42, arrivals: [arr('stays', 6, 0, 5, fell), arr('once', 7, 0, 5, fell)] };
  let rec8 = null;
  const look8 = ownHosts => m8.look({ provinces: [env(1, 0, 42)], bell: 44, clashOf: () => rec8, sight: () => 0, reads: () => true, ownHosts }).map(t => t.tile);
  const others = i => Array.from({ length: 100 }, (_, j) => `h${i * 100 + j}`);
  look8(['once', 'stays']);
  for (let i = 0; i < 5; i++) look8(['stays', ...others(i)]);
  rec8 = f8;
  assert.ok(OWN_MAX < 600 && OWN_MAX >= 100 && 2 + 500 <= OWN_MAX, 'the sixth hundred is the one that fills the memory');
  assert.deepEqual(look8(['stays', ...others(5)]), [6], 'the look in which the memory fills: the host handed over first at it is kept, the one of long ago is not');
  assert.deepEqual(look8([]), [6], 'and it is still known at a look that hands nothing over');
  assert.deepEqual(look8(['stays']), [6]);
  // …and exactly OWN_MAX are kept: of OWN_MAX handed over, the first is still known — of one more, it is let go
  for (const [extra, told] of [[[], [6]], [['one more'], []]]) {
    const m8b = createTraces(), hosts = [...Array.from({ length: OWN_MAX }, (_, j) => `k${j}`), ...extra];
    let rec8b = null;
    const look8b = ownHosts => m8b.look({ provinces: [env(1, 0, 42)], bell: 44, clashOf: () => rec8b, sight: () => 0, reads: () => true, ownHosts }).map(t => t.tile);
    look8b(hosts);
    rec8b = { p: 1, q: 0, bell: 42, arrivals: [arr('k0', 6, 0, 5, fell)] };
    assert.deepEqual(look8b([]), told, `${hosts.length} handed over`);
  }
});

test('the memory lets each clash go after the last turn its record could still be asked for — a turn without an engagement, a wait that ended, a fight that was told —, and keeps it until then', () => {
  // (no `decideBell`: a clash of turn T is decided in T + DECIDED_AFTER at the earliest, and its record is asked for
  // until that turn, its TRACE_TURNS and LATE_TURNS more are over)
  const m = createTraces(), last = T => T + DECIDED_AFTER + TRACE_TURNS - 1 + LATE_TURNS;
  let clash = null;
  const look = (T, bell, engagements = 1) => m.look({ provinces: [env(1, 0, T, engagements)], bell, clashOf: () => clash, sight: () => 3, reads: () => true });
  assert.equal(m.remembered(), 0);
  // a turn without an engagement: judged at once, with nothing to tell
  look(42, 44, 0);
  assert.deepEqual([m.remembered(), m.waiting()], [1, 0]);
  // a turn with one, whose record has not come: waited for; the Province's record names the next turn by now: the
  // wait ends, judged without it
  look(43, 45);
  assert.deepEqual([m.remembered(), m.waiting()], [1, 1]);
  look(44, 46, 0);
  assert.deepEqual([m.remembered(), m.waiting()], [3, 0]);
  // a fight that is told
  clash = { p: 1, q: 0, bell: 45, arrivals: [arr('1', 6, 2, 5, fell)] };
  assert.deepEqual(tilesOf(look(45, 47)), [6]);
  assert.equal(m.remembered(), 4);
  // each is kept to the last turn its record could be asked for, and let go after it — and nothing comes back
  for (const [bell, kept] of [[last(42), 4], [last(42) + 1, 3], [last(43), 3], [last(43) + 1, 2], [last(44) + 1, 1], [last(45), 1], [last(45) + 1, 0], [last(45) + 2, 0]]) {
    assert.deepEqual(look(45, bell), [], `turn ${bell}: its turns are over`);
    assert.equal(m.remembered(), kept, `turn ${bell}`);
  }
});

test('what the page holds before it knows whose page it is settles nothing: a Province the viewer does not read yet is judged when it comes to be read — the viewer\'s own village\'s fight in gold —; and the record of a march of the viewer\'s own is judged when it comes, also where nothing had been asked of that clash', () => {
  // (the independent check of 2026-11-24, the night: each of these scenes showed nothing)
  // ---- the viewer's own fight in a Province it does not read; the page lists the march a look later
  const fight = { p: 1, q: 0, bell: 40, arrivals: [arr('77', 30, 0, 5, fell)] };
  const m = createTraces();
  let n = 0;
  const look = (more = {}) => m.look({ provinces: [env(1, 0, 40)], bell: 42, clashOf: () => { n++; return fight; }, sight: () => 0, reads: () => false, ...more });
  assert.deepEqual(look(), []);
  assert.deepEqual([m.waiting(), n], [0, 0], 'not read: nothing asked, nothing settled');
  assert.deepEqual(look({ marches: { rows: [{ host: '77', inputs: fight }] } }).map(t => [t.tile, t.own]), [[30, true]]);
  assert.equal(n, 0, 'by the march\'s own record: the map\'s reader is not asked');
  // …the same where the Province's record said that turn had NO engagement (judged without the clash's record), …
  const quiet = createTraces();
  const lookQ = (more = {}) => quiet.look({ provinces: [env(1, 0, 40, 0)], bell: 42, sight: () => 0, reads: () => true, ...more });
  assert.deepEqual(lookQ(), []);
  assert.deepEqual(lookQ({ marches: { rows: [{ host: '77', inputs: fight }] } }).map(t => [t.tile, t.own]), [[30, true]]);
  // …and where a wait for the record had ended (the Province was resolved through another turn before it came)
  const ended = createTraces();
  const lookE = (provinces, more = {}) => ended.look({ provinces, bell: 42, clashOf: () => null, sight: () => 0, reads: () => true, ...more });
  assert.deepEqual([lookE([env(1, 0, 40)]), ended.waiting()], [[], 1]);
  assert.deepEqual([lookE([env(1, 0, 41, 0)]), ended.waiting()], [[], 0]);
  assert.deepEqual(lookE([env(1, 0, 41, 0)], { marches: { rows: [{ host: '77', inputs: fight }] } }).map(t => [t.tile, t.bell, t.own]), [[30, 40, true]]);
  // …but a clash judged BY its record is not judged again by the march's: a tile out of sight at that first
  // judgement stays untold when the march's record comes with the tile in sight
  const once = createTraces(), both = { p: 1, q: 0, bell: 40, arrivals: [arr('77', 30, 0, 5, fell), arr('90', 9, 2, 5, fell)] };
  let level = 0;
  const lookO = (more = {}) => once.look({ provinces: [env(1, 0, 40)], bell: 42, clashOf: () => both, sight: () => level, reads: () => true, ...more }).map(t => [t.tile, t.own]);
  assert.deepEqual(lookO(), []);
  level = 3;
  assert.deepEqual(lookO({ marches: { rows: [{ host: '77', inputs: both }] } }), [[30, true]], 'the viewer\'s own host\'s tile alone: tile 9 was judged out of sight');

  // ---- another viewer on an open page: the Provinces are held before the page knows what this viewer sees and
  // owns. The first looks settle nothing; once its record has come, the raid on its village is in gold and the
  // fight it sees in ink — as on a page that was this viewer's from the start
  const raid = { p: 1, q: 0, bell: 40, arrivals: [arr('500', 22, 2, 1, { troopsAfter: 300000 }), arr('501', 9, 4, 5, fell), arr('502', 45, 4, 5, fell)] };
  const page = createTraces();
  const as = (viewer, known) => page.look({ provinces: [env(1, 0, 40)], bell: 42, viewer, clashOf: () => raid, sight: (p, q, tile) => (known && tile === 9 ? 3 : 0), reads: () => known, ownTiles: known ? ['1,0,22'] : [] }).map(t => [t.tile, t.own]);
  assert.deepEqual(as('A', true), [[9, false], [22, true]]);
  assert.deepEqual([as('B', false), as('B', false), page.waiting()], [[], [], 0], 'B\'s record has not come: nothing shown, nothing settled');
  assert.deepEqual(as('B', true), [[9, false], [22, true]]);
  const fromStart = createTraces().look({ provinces: [env(1, 0, 40)], bell: 42, viewer: 'B', clashOf: () => raid, sight: (p, q, tile) => (tile === 9 ? 3 : 0), reads: () => true, ownTiles: ['1,0,22'] }).map(t => [t.tile, t.own]);
  assert.deepEqual(fromStart, [[9, false], [22, true]]);

  // ---- a village of the viewer's own is known by the villages the page lists at each look: judged before that
  // list had come, the raid on it is the viewer's own once it has — and stays so when the village is listed no more
  const late = createTraces();
  const lookL = ownTiles => late.look({ provinces: [env(1, 0, 40)], bell: 42, clashOf: () => raid, sight: () => 0, reads: () => true, ownTiles }).map(t => [t.tile, t.own]);
  assert.deepEqual(lookL([]), []);
  assert.deepEqual(lookL(['1,0,22']), [[22, true]]);
  assert.deepEqual(lookL([]), [[22, true]], 'lost since: the trace of that fight is still the viewer\'s own');
  // (a village elsewhere with the same tile number is no village here)
  assert.deepEqual(createTraces().look({ provinces: [env(1, 0, 40)], bell: 42, clashOf: () => raid, sight: () => 0, reads: () => true, ownTiles: ['2,0,22', '1,1,22', '1,0,23'] }), []);
});

test('a village of the viewer\'s own: a tile is one for the clashes that are judged while the page lists it, and for those it lists it for at a look since — in or out of the trace\'s turns —, and stays so; what the page listed BEFORE a clash was judged says nothing of that clash: after a village has fallen, the fights others have on its tile are not told to its former owner', () => {
  // (three rules in one night, 2026-11-24. The first asked the village at the looks inside a trace's turns: a
  // village listed when a clash was judged a turn ahead, and dropped by the turn it was told in, was another's. The
  // second remembered the tiles the page had listed, each with its turn, and counted a village for every clash of a
  // turn it was listed in or after: the former owner of a fallen village was then told, in gold and on a tile it no
  // longer saw, of the fights others had there in the turns after — the independent re-check. This is the third:
  // the page's list is asked at every look, of the clashes that have been judged by then, and of no other)
  const raid = { p: 1, q: 0, bell: 40, arrivals: [arr('500', 22, 2, 1, { troopsAfter: 300000 })] }, raidAt = turn => ({ ...raid, resolvedTs: turn * 10 + 3 });
  const turnOf = s => Math.floor(s / 10);
  const memory = () => { const m = createTraces(); return { m, look: (bell, ownTiles, more = {}) => m.look({ provinces: [env(1, 0, 40)], bell, clashOf: () => raid, sight: () => 0, reads: () => true, ownTiles, turnOf, ...more }).map(t => [t.tile, t.own, t.age]) }; };
  const quiet = { provinces: [env(1, 0, 38, 0)] };   // (the Province still names an older turn, without an engagement)
  // the ordinary page: the village is listed at every look, turns before the raid and after it — the viewer's own,
  // for the trace's three turns
  const held = memory();
  for (const bell of [38, 39, 40, 41]) held.look(bell, ['1,0,22'], quiet);
  assert.deepEqual([42, 43, 44, 45].map(bell => held.look(bell, ['1,0,22'])), [[[22, true, 0]], [[22, true, 1]], [[22, true, 2]], []]);
  // a village that FELL in the raid, still listed at the look the clash is judged at (the page's list of villages
  // is a moment behind the record), and dropped at the next: the viewer's own all the same, out of sight as it is
  const fallen = memory();
  fallen.look(41, ['1,0,22'], quiet);
  assert.deepEqual([fallen.look(42, ['1,0,22']), fallen.look(42, []), fallen.look(44, []), fallen.look(45, [])], [[[22, true, 0]], [[22, true, 0]], [[22, true, 2]], []]);
  // the limit: the record comes WITH the list that has dropped the village — listed turn after turn before, and not
  // at or after the look the clash is judged at —: another's. Out of sight, nothing is told of it; in sight, in ink
  const dropped = memory();
  for (const bell of [39, 40, 41]) dropped.look(bell, ['1,0,22'], quiet);
  assert.deepEqual([dropped.look(42, []), dropped.look(43, [])], [[], []]);
  const droppedSeen = memory();
  droppedSeen.look(41, ['1,0,22'], quiet);
  assert.deepEqual(droppedSeen.look(42, [], { sight: () => 3 }), [[22, false, 0]]);
  // listed at a look OUTSIDE the trace's turns: the clash is judged a turn ahead of the page's clock with the village
  // listed, and the list has dropped it by the turn the trace is first told in — the viewer's own (and while it
  // waits for that turn, the memory says so: the viewer will be told of it)
  const early = memory(), late = { clashOf: () => raidAt(43) };
  assert.deepEqual([early.look(42, ['1,0,22'], late), early.m.ahead()], [[], 1]);
  assert.deepEqual([early.look(43, [], late), early.m.ahead()], [[[22, true, 0]], 0]);
  // …listed first at a look after the clash was judged (the page's list of villages came later than the record):
  // the viewer's own from then on, and it stays so when the list drops it
  const later = memory();
  assert.deepEqual([later.look(42, []), later.look(43, ['1,0,22']), later.look(44, [])], [[], [[22, true, 1]], [[22, true, 2]]]);

  // ---- after a village has fallen, the fights others have on its tile are not told to its former owner. The village
  // falls when the clash of turn 40 is decided (turn 42). Others arrive on its tile in turns 41 and 42, and fight;
  // the tile is out of the former owner's sight from the fall on. The page listed the village while those turns ran
  // — until it read its viewer's record again, in turn 42 —, and it judges each of those clashes after that
  const after = createTraces();
  const fights = turn => ({ p: 1, q: 0, bell: turn, arrivals: [arr(`6${turn}`, 22, 3, 5, fell), arr(`7${turn}`, 22, 4, 1, { troopsAfter: 250000 })] });
  /** A look at turn `bell`: the Province resolved through `sum`, the village listed or not. What is told, as [tile, the clash's turn, own]. */
  const lookA = (bell, listed, sum) => after.look({ provinces: [env(1, 0, sum)], bell, clashOf: () => fights(sum), sight: () => 0, reads: () => true, ownTiles: listed ? ['1,0,22'] : [], ownLands: ['1,0'] }).map(t => [t.tile, t.bell, t.own]);
  lookA(40, true, 38); lookA(41, true, 39);
  assert.deepEqual(lookA(42, true, 40), [[22, 40, true]], 'the raid the village fell in, judged before the page read its villages again: the viewer\'s own');
  assert.deepEqual(lookA(42, false, 40), [[22, 40, true]], '…and it stays so');
  // (the clashes of turns 41 and 42 are decided in 43 and 44, and judged then: of them, nothing — in none of their turns)
  const told = [lookA(43, false, 41), lookA(44, false, 42), lookA(45, false, 42), lookA(46, false, 42), lookA(47, false, 42)];
  assert.deepEqual(told.map(ts => ts.filter(t => t[1] > 40)), [[], [], [], [], []], 'the fights of the turns after the fall are not told');
  assert.deepEqual(told.map(ts => ts.length), [1, 1, 0, 0, 0], '(only the raid\'s own trace, through its third turn)');
  // …nor do they make the page ask for a picture: nothing of them waits
  const quietAfter = createTraces();
  quietAfter.look({ provinces: [env(1, 0, 41)], bell: 42, clashOf: () => ({ ...fights(41), resolvedTs: 43 * 10 + 3 }), sight: () => 0, reads: () => true, ownTiles: [], turnOf });
  assert.equal(quietAfter.ahead(), 0);

  // another viewer of the page: the former viewer's village is not this one's (the memory is emptied) …
  const two = createTraces();
  const lookV = (viewer, ownTiles) => two.look({ provinces: [env(1, 0, 40)], bell: 42, viewer, clashOf: () => raid, sight: () => 0, reads: () => true, ownTiles }).map(t => [t.tile, t.own]);
  assert.deepEqual([lookV('A', ['1,0,22']), lookV('B', []), lookV('B', [])], [[[22, true]], [], []]);
  // …and so is another world's
  const worlds = createTraces();
  assert.deepEqual(worlds.look({ provinces: [env(1, 0, 40, 1, { world: 'W1' })], bell: 42, clashOf: () => raid, sight: () => 0, reads: () => true, ownTiles: ['1,0,22'] }).length, 1);
  assert.deepEqual(worlds.look({ provinces: [env(1, 0, 40, 1, { world: 'W2' })], bell: 42, clashOf: () => raid, sight: () => 0, reads: () => true, ownTiles: [] }), []);
});
