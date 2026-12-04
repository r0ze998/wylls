// The living map's cast (permutation-server/web/frontier/living/actors.mjs): one record, one actor; no record, no
// actor; nothing of another nation's march but where it left, how large it was and the turn it arrives.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { castOf, dueSeals, evidenceOf, newOpenings, newTrainings, buildStage, BORDER_FIELDS, BUILD_STAGES, HOST_FIELDS, LANDED_FIELDS, OPENING_FIELDS, SEAL_FIELDS, SEAL_GRACE, SIGHT, TILES, TRACE_FIELDS, UNRESOLVED } from '../../permutation-server/web/frontier/living/actors.mjs';
import { PIPELINE } from '../../permutation-server/web/frontier/clock.mjs';
import { PROVINCE_TILES } from '../../permutation-server/web/frontier/fgeo.mjs';
import { L3 } from '../../permutation-server/web/frontier/map/survey.mjs';

const NOW = 1_800_000_000, BELL = 42;
/**
 * The facts every test here starts from: a moment, a turn, and a survey that sees every tile — where no survey is
 * handed in the cast shows nothing of another's (its own test below), so a test of anything else hands one in.
 */
const SEEN = () => 3;
const base = { now: NOW, bell: BELL, turnShare: 0.25, sight: SEEN };
/**
 * Every survey level at which a tile is NOT in sight (map/survey.mjs: 0 the cloud sea, 1 a chart never seen, 2 seen
 * before and not now; 3 is in sight). "Out of sight" is tried at each of them: a rule that held at level 2 alone would
 * tell of a host on land the viewer has never seen (the independent check of 2026-11-23, in the afternoon).
 */
const UNSEEN = Object.freeze([0, 1, 2]);
/**
 * A survey in which ONE tile — tile `T` of province (`P`, `Q`) — is at `level`, and every other tile at `rest` (in
 * sight, where nothing is said). "Out of sight" is asked of a tile by its province AND its number: a rule that
 * asked the province alone, or the number alone, would tell of a host on a tile the viewer does not see (the
 * fifth check, 2026-11-23, and its re-check: both slips passed while every tile here was at one level).
 */
const only = (P, Q, T, level, rest = 3) => (p, q, tile) => (p === P && q === Q && tile === T ? level : rest);
const village = { p: 2, q: 0, site: 3, tile: 7 };

test('a building in the viewer\'s queue is one actor with one worker; one that waits has none; one that is done is gone', () => {
  const cast = castOf({ ...base, builds: [
    { own: true, ...village, slot: 0, item: 0, queued: false, share: 0.4, doneAt: NOW + 1500, faction: 0 },
    { own: true, ...village, slot: 1, item: 2, queued: true, share: 0, doneAt: NOW + 6000, faction: 0 },
    { own: true, ...village, slot: 2, item: 1, queued: false, share: 1, doneAt: NOW - 1, faction: 0 },
  ] });
  assert.deepEqual(cast.map(a => a.id), ['build:2,0,3:0', 'build:2,0,3:1']);
  const [first, second] = cast;
  assert.equal(first.worker, true); assert.equal(first.stage, 2); assert.equal(first.left, 1500);
  assert.deepEqual(first.evidence, { record: 'Holding.queue', slot: 0, doneAt: NOW + 1500 });
  assert.equal(second.worker, false); assert.equal(second.share, 0); assert.equal(second.stage, 0);
});

test('a building carries the turn it is done in; an item that waits carries its place in the line, and one being built has none', () => {
  const cast = castOf({ ...base, builds: [
    { own: true, ...village, slot: 1, item: 0, queued: false, share: 0.4, doneAt: NOW + 1500, doneBell: 44, faction: 0 },
    { own: true, ...village, slot: 0, item: 2, queued: true, share: 0, doneAt: NOW + 6000, doneBell: 52, order: 1, faction: 0 },
    { own: true, ...village, slot: 2, item: 1, queued: true, share: 0, doneAt: NOW + 9000, doneBell: 57, order: 2, faction: 0 },
  ] });
  const by = Object.fromEntries(cast.map(a => [a.slot, a]));
  assert.deepEqual([by[1].doneBell, by[1].order], [44, 0], 'the one being built: no place in a line (whatever the record says)');
  assert.deepEqual([by[0].doneBell, by[0].order], [52, 1]);
  assert.deepEqual([by[2].doneBell, by[2].order], [57, 2]);
  // a record without them says nothing of either
  const [bare] = castOf({ ...base, builds: [{ own: true, ...village, slot: 0, item: 0, queued: true, share: 0, doneAt: NOW + 10, faction: 0 }] });
  assert.deepEqual([bare.doneBell, bare.order], [null, 0]);
});

test('the viewer\'s own workshops are one actor that says how fast they run and what holds them back; no reading, no actor', () => {
  const w = { ...village, faction: 0, copies: 2, bps: 7500, state: 'short', lacking: ['Ore'], perHour: 6000, dormant: false, dryBell: null, dryInput: null, t0: NOW - 500 };
  const [a] = castOf({ ...base, workshop: w });
  assert.equal(a.id, 'workshop:2,0,3'); assert.equal(a.kind, 'workshop'); assert.equal(a.own, true);
  assert.deepEqual([a.copies, a.bps, a.state, a.lacking, a.perHour], [2, 7500, 'short', ['Ore'], 6000]);
  assert.deepEqual(a.evidence, { record: 'Holding.production+stores', settledAt: NOW - 500, arms: 6000 });
  assert.notEqual(a.lacking, w.lacking, 'the actor keeps its own list');
  // at full speed the reading may say the turn an input runs dry
  const [full] = castOf({ ...base, workshop: { ...w, bps: 10000, state: 'full', lacking: [], perHour: 8000, dryBell: 47, dryInput: 'Ore' } });
  assert.deepEqual([full.state, full.dryBell, full.dryInput], ['full', 47, 'Ore']);
  assert.deepEqual(castOf({ ...base, workshop: null }), []);
  assert.deepEqual(castOf({ ...base, workshop: { ...w, copies: 0 } }), []);
  assert.deepEqual(castOf({ ...base, workshop: { ...w, state: 'burning' } }), [], 'a state the cast does not know is not shown');
});

test('a threat at the gates is one actor a village: who stands there, how many, and where each is seen — nothing about where anyone goes', () => {
  const threat = { ...village, stances: true, by: [{ faction: 2, troops: 300, x: 910, y: -340 }, { faction: 2, troops: 200, x: 850, y: -300 }, { faction: 5, troops: 400, x: 930, y: -360 }] };
  const [a] = castOf({ ...base, viewerFaction: 0, threats: [threat] });
  assert.equal(a.id, 'threat:2,0,3'); assert.equal(a.kind, 'threat'); assert.equal(a.own, true);
  assert.deepEqual(a.factions, [2, 5]);
  assert.equal(a.troops, 900);
  assert.deepEqual(a.at, [{ x: 910, y: -340, faction: 2, troops: 300 }, { x: 850, y: -300, faction: 2, troops: 200 }, { x: 930, y: -360, faction: 5, troops: 400 }]);
  assert.deepEqual(a.evidence, { record: 'Province.entries+nations.json', hosts: 3 });
  assert.deepEqual(Object.keys(a).sort(), ['at', 'evidence', 'faction', 'factions', 'id', 'kind', 'own', 'place', 'troops'], 'no road, no heading, no arrival');
  // a season without stances names only the hosts' own record; no hosts, no actor
  assert.equal(castOf({ ...base, threats: [{ ...threat, stances: false }] })[0].evidence.record, 'Province.entries');
  assert.deepEqual(castOf({ ...base, threats: [{ ...village, by: [] }] }), []);
});

test('no actor is made of a count of hosts in a province: such a count takes in hosts the viewer does not see', () => {
  // (the third critique round: a pennon with the overview's count stood in a province's middle — it told of armies on
  // tiles the near view hides, and not where any host stands. Facts that carry such counts make no actor)
  const cast = castOf({ ...base, hostsAfar: [{ p: 2, q: 0, counts: [3, 0, 1, 0, 0, 0], bell: 41 }, { p: 2, q: -1, counts: [0, 2], bell: 40 }], overviews: [{ p: 2, q: 0, hosts: [3, 0, 1, 0, 0, 0] }] });
  assert.deepEqual(cast, []);
  // and no kind of actor stands for a whole province: every actor has a tile, a road or figures of its own
  const every = castOf({ ...base,
    builds: [{ own: true, p: 2, q: 0, site: 3, tile: 7, slot: 0, item: 0, queued: false, share: 0.5, doneAt: base.now + 600, doneBell: BELL + 1, faction: 0 }],
    reserve: { p: 2, q: 0, site: 3, tile: 7, faction: 0, units: [{ unit: 0, n: 300 }] },
    departures: [{ host: '900', p: 2, q: 0, tile: 20, faction: 2, troops: 900, arriveBell: BELL + 2 }] });
  for (const a of every) assert.ok(a.kind !== 'hosts' && (Number.isInteger(a.place?.tile) || a.hexes?.length > 0), `${a.id}: a place of its own`);
  assert.ok(every.length >= 3);
});

test('the scaffold\'s stages follow the share of the time gone', () => {
  // (a building being built is never the staked plot, stage 0: that is the look of an item that waits its turn)
  assert.deepEqual([0, 0.24, 0.25, 0.34, 0.5, 0.67, 0.99, 1, 2, -1].map(buildStage), [1, 1, 1, 2, 2, 3, 3, 3, 3, 1]);
  const [waits] = castOf({ ...base, builds: [{ own: true, ...village, slot: 1, item: 2, queued: true, share: 0.9, doneAt: NOW + 6000, faction: 0 }] });
  assert.equal(waits.stage, 0, 'whatever share its record carries');
  assert.equal(BUILD_STAGES, 4);
});

test('another village\'s work shows only in sight, and names the BUILD record', () => {
  const builds = [{ own: false, p: 1, q: 1, site: 4, tile: 20, slot: 0, item: 1, queued: false, share: 0.5, doneAt: NOW + 900, bell: 40, faction: 2 }];
  assert.equal(SIGHT, 3, 'in sight is the survey\'s level 3');
  for (const level of UNSEEN) assert.deepEqual(castOf({ ...base, builds, sight: () => level }), [], `out of sight (level ${level}): not in the cast`);
  // (that village's own tile out of sight, and every other tile of its province in sight: not in the cast; that
  // tile alone in sight: there)
  for (const level of UNSEEN) assert.deepEqual([castOf({ ...base, builds, sight: only(1, 1, 20, level) }).length, castOf({ ...base, builds, sight: only(1, 1, 20, 3, level) }).length], [0, 1], `its tile alone at level ${level}, and its tile alone in sight`);
  const [a] = castOf({ ...base, builds, sight: () => SIGHT });
  assert.equal(a.own, false);
  assert.deepEqual(a.evidence, { record: 'BUILD', bell: 40, doneAt: NOW + 900 });
});

test('another nation\'s departure is a seal: origin, size, arrival turn — and no field that points anywhere', () => {
  const departures = [{ host: '900', p: 1, q: 1, tile: 20, faction: 2, troops: 900, arriveBell: BELL + 2, dest: { p: 2, q: 0, tile: 7 }, route: [1, 2, 3], heading: 4, speed: 9 }];
  const [seal] = castOf({ ...base, departures });
  assert.deepEqual(Object.keys(seal), [...SEAL_FIELDS], 'exactly the listed fields');
  assert.deepEqual(seal.place, { p: 1, q: 1, tile: 20 }, 'where it left from');
  const text = JSON.stringify(seal);
  for (const word of ['dest', 'route', 'heading', 'speed', 'hexes', 'path', 'dirs', 'share']) assert.ok(!text.includes(`"${word}"`), `no "${word}" in a seal`);
  assert.deepEqual(seal.evidence, { record: 'DEPART', host: '900', arriveBell: BELL + 2 });
  // out of sight: no seal; its arrival turn come: no seal (the turn opens it)
  for (const level of UNSEEN) assert.deepEqual(castOf({ ...base, departures, sight: () => level }), [], `level ${level}`);
  // (out of sight is the TILE it left being out of sight: with every other tile of that province in sight — the
  // tiles beside it, the tile of that number in another province — there is no seal; with that tile alone in
  // sight there is. The re-check of the fifth check asked the province's sight, and a seal lay over a place the
  // viewer did not see wherever any tile of its province was seen)
  for (const level of UNSEEN) {
    assert.deepEqual(castOf({ ...base, departures, sight: only(1, 1, 20, level) }), [], `the place it left alone at level ${level}`);
    assert.deepEqual(castOf({ ...base, departures, sight: only(1, 1, 20, 3, level) }).map(a => a.id), ['seal:900'], `the place it left alone in sight (all else at level ${level})`);
    for (const [P, Q, T] of [[1, 1, 21], [2, 0, 20], [1, 1, undefined]]) assert.equal(castOf({ ...base, departures, sight: only(P, Q, T, level) }).length, 1, `another tile out of sight (${P}, ${Q}, ${T}) at level ${level}`);
  }
  assert.deepEqual(castOf({ ...base, bell: BELL + 2, departures }), []);
});

test('the viewer\'s own march is a march, never also a seal; a march that has arrived or has no road is no actor', () => {
  const hexes = [{ q: 0, r: 0 }, { q: 1, r: 0 }, { q: 2, r: 0 }];
  const cast = castOf({ ...base,
    marches: [{ host: '7', hexes, departBell: BELL - 1, arriveBell: BELL + 1, share: 0.5, arrived: false, faction: 0 }, { host: '8', hexes, departBell: BELL - 3, arriveBell: BELL, share: 1, arrived: true }, { host: '9', hexes: [], departBell: BELL, arriveBell: BELL + 2, share: 0 }],
    departures: [{ host: '7', p: 2, q: 0, tile: 7, faction: 0, troops: 600, arriveBell: BELL + 1 }] });
  assert.deepEqual(cast.map(a => a.id), ['march:7']);
  assert.equal(cast[0].hexes.length, 3);
  // the marching host's own kind is carried when the record says it (the column that sets off is of that kind);
  // a record that does not say it gives none, never a guess
  assert.equal(cast[0].unit, null);
  // so is its number (the line over the column says who marches and how many), and whether the viewer's own
  // character leads it; a record that says neither leaves them unsaid
  const [said] = castOf({ ...base, marches: [{ host: '7', unit: 0, troops: 300, lead: true, hexes, departBell: BELL, arriveBell: BELL + 2, share: 0, arrived: false, faction: 0 }] });
  assert.deepEqual([said.unit, said.troops, said.lead], [0, 300, true]);
  const [unsaid] = castOf({ ...base, marches: [{ host: '7', hexes, departBell: BELL, arriveBell: BELL + 2, share: 0, arrived: false, faction: 0 }] });
  assert.deepEqual([unsaid.unit, unsaid.troops, unsaid.lead], [null, null, false]);
  const [horse] = castOf({ ...base, marches: [{ host: '7', unit: 3, hexes, departBell: BELL, arriveBell: BELL + 2, share: 0, arrived: false, faction: 0 }] });
  assert.equal(horse.unit, 3);
});

test('a seal whose arrival turn has come stays where it left, due, until a record opens it — and still points nowhere', () => {
  // (the record carries what could point somewhere — as a list a later layer makes might —: none of it is the seal's.
  // Until the first check of unit 3a this list carried nothing of the kind, and a seal laid on `dest` passed)
  const due = [{ host: '900', p: 1, q: 1, tile: 20, faction: 2, troops: 900, arriveBell: BELL, opened: null, dest: { p: 2, q: 0, tile: 7 }, to: { p: 2, q: 0, tile: 7 }, route: [1, 2, 3], hexes: [{ q: 1, r: 1 }], heading: 4, speed: 9 }];
  const [seal] = castOf({ ...base, due });
  assert.deepEqual(Object.keys(seal), [...SEAL_FIELDS], 'exactly the listed fields');
  assert.equal(seal.due, true);
  assert.deepEqual(seal.place, { p: 1, q: 1, tile: 20 }, 'where it left from: it has arrived somewhere, and nothing says where');
  assert.deepEqual(seal, { id: 'seal:900', kind: 'seal', own: false, faction: 2, place: { p: 1, q: 1, tile: 20 }, troops: 900, arriveBell: BELL, due: true, evidence: { record: 'DEPART', host: '900', arriveBell: BELL } }, 'all of it');
  const text = JSON.stringify(seal);
  for (const word of ['dest', 'route', 'heading', 'speed', 'hexes', 'path', 'dirs', 'share', 'opened', 'to']) assert.ok(!text.includes(`"${word}"`), `no "${word}" in a seal`);
  // a seal on the road is not due
  assert.equal(castOf({ ...base, departures: [{ ...due[0], arriveBell: BELL + 1 }] })[0].due, false);
  // opened: no seal where it left (its opening is told once, as news). Out of sight: none
  assert.deepEqual(castOf({ ...base, due: [{ ...due[0], opened: { p: 2, q: 0, tile: 12, bell: BELL } }] }).filter(a => a.kind === 'seal'), []);
  for (const level of UNSEEN) assert.deepEqual(castOf({ ...base, due, sight: () => level }), [], `level ${level}`);
  // (and out of sight is that TILE out of sight — the place it left, tile 20 of province (1, 1) —, whatever else of
  // its province is seen; that tile alone in sight: its seal lies there)
  for (const level of UNSEEN) {
    assert.deepEqual(castOf({ ...base, due, sight: only(1, 1, 20, level) }), [], `the place it left alone at level ${level}`);
    assert.deepEqual(castOf({ ...base, due, sight: only(1, 1, 20, 3, level) }).map(a => a.id), ['seal:900'], `the place it left alone in sight (all else at level ${level})`);
  }
  // the turn after: the round that ended its turn opens it within the first part of the next — it is kept that long
  const late = [{ ...due[0], arriveBell: BELL - 1 }];
  assert.equal(castOf({ ...base, turnShare: SEAL_GRACE - 0.05, due: late }).length, 1);
  assert.deepEqual(castOf({ ...base, turnShare: SEAL_GRACE + 0.05, due: late }), [], 'unopened past that: nothing is known of it, and nothing is said');
  assert.deepEqual(castOf({ ...base, turnShare: 0, due: [{ ...due[0], arriveBell: BELL - 2 }] }), []);
  // (that first part is a QUARTER of the turn, by the number: kept through 0.24 of it, gone from 0.25. Until
  // 2026-11-23 the two lines above were all — they follow the constant wherever it goes, and a seal that was off
  // the board the moment its turn ended, or lay for nine tenths of the next, passed)
  assert.equal(SEAL_GRACE, 0.25);
  assert.deepEqual([0, 0.1, 0.24, 0.25, 0.26, 0.9].map(turnShare => castOf({ ...base, turnShare, due: late }).length), [1, 1, 1, 0, 0, 0]);
  // one seal a host, and never the viewer's own
  assert.equal(castOf({ ...base, departures: [{ ...due[0], arriveBell: BELL + 1 }], due }).length, 1);
  assert.deepEqual(castOf({ ...base, due, hosts: [{ id: '900', p: 2, q: 0, tile: 3, unit: 0, troops: 900, faction: 0, forming: false, fromBell: BELL - 9 }] }), []);
});

test('the public log says where a march left and, once it is opened, where it arrived: DEPART and REVEAL', () => {
  const depart = (host, arrive, o = {}) => ({ record: { name: 'DEPART', host_id: host, origin_p: 1, origin_q: 1, origin_tile: 20, depart_bell: arrive - 2, arrive_bell: arrive, dep_mass: 900, ...o } });
  const reveal = (host, arrive, tile) => ({ name: 'REVEAL', p: 2, q: 0, arrive, faction: 2, i: 0, host_id: host, tile, stance: 0 });
  const factionOf = h => (h === '77' ? null : 2);
  const log = [depart(900n, BELL), depart(901n, BELL - 1), depart(902n, BELL - 2), depart(904n, BELL - 3), depart(903n, BELL + 1), depart(77n, BELL), reveal(901n, BELL - 1, 12), reveal(900n, BELL - 5, 9)];
  const due = dueSeals(log, BELL, { factionOf });
  assert.deepEqual(due.map(d => d.host), ['900', '901', '902'], 'the arrivals of this turn and of the two before (a turn\'s clashes are decided in the turn after next); older ones are gone, later ones are on the road, a host of nobody\'s village is not told');
  assert.deepEqual(due[0], { host: '900', p: 1, q: 1, tile: 20, faction: 2, troops: 900, arriveBell: BELL, opened: null }, 'sealed: where it left, how large, when — and no word of where it went (a reveal of an older march of the same host does not open this one)');
  assert.deepEqual(due[1].opened, { p: 2, q: 0, tile: 12, bell: BELL - 1 });
  assert.deepEqual(dueSeals(log, BELL, { factionOf, back: 1 }).map(d => d.host), ['900', '901']);
  assert.deepEqual(dueSeals(log, null, { factionOf }), []);
  assert.deepEqual(dueSeals(null, BELL), []);
});

test('another nation\'s host whose seal is open lies on the tile it arrived on until the map shows it or its turn\'s draw is past — only in sight, and with no word of where it came from', () => {
  const opened = { p: 2, q: 0, tile: 12, bell: BELL - 1 };
  const due = [{ host: '901', p: 1, q: 1, tile: 20, faction: 2, troops: 900, arriveBell: BELL - 1, opened, decideBell: BELL + 1, waitShare: 0.4, standing: false, over: false }];
  const [landed] = castOf({ ...base, due });
  assert.deepEqual(Object.keys(landed), [...LANDED_FIELDS], 'exactly the listed fields');
  assert.deepEqual([landed.id, landed.kind, landed.own, landed.faction, landed.troops, landed.arriveBell, landed.earliest, landed.share], ['landed:901', 'landed', false, 2, 900, BELL - 1, BELL + 1, 0.4]);
  assert.deepEqual(landed.place, { p: 2, q: 0, tile: 12 }, 'the tile its public REVEAL record names');
  assert.deepEqual(landed.evidence, { record: 'REVEAL', host: '901', arriveBell: BELL - 1 });
  // nothing in it says where the host left from, or points anywhere
  const text = JSON.stringify(landed);
  assert.ok(!text.includes('"tile":20'), 'not the tile it left');
  for (const word of ['from', 'origin', 'dest', 'route', 'heading', 'speed', 'hexes', 'path', 'dirs', 'to', 'stance']) assert.ok(!text.includes(`"${word}"`), `no "${word}" in a host that has arrived`);
  // where the viewer does not see the tile it arrived on: nothing (whatever is seen of the place it left)
  // (at every level short of sight: the cloud sea, a chart never seen, land seen before)
  // (the host left province (1, 1) and arrived in province (2, 0): the tile asked is THAT tile — its province and its
  // number. Every other tile in sight, and it alone not: nothing. Until 2026-11-23 the tiles were told apart here by
  // their number alone, and the fifth check asked the sight of the tile of that number in the province the host
  // LEFT — a leak of where a sealed host went — without a test noticing)
  for (const level of UNSEEN) assert.deepEqual(castOf({ ...base, due, sight: only(2, 0, 12, level) }), [], `the tile it arrived on at level ${level}`);
  // (and it is the tile it ARRIVED on that is asked, in its own province: the place it left being out of sight
  // changes nothing; nor does the tile of the same number in the province it left, nor the next tile of the province
  // it arrived in)
  for (const level of UNSEEN) for (const [P, Q, T] of [[1, 1, 20], [1, 1, 12], [2, 0, 13], [2, 0, 20]]) assert.deepEqual(castOf({ ...base, due, sight: only(P, Q, T, level) }).map(a => a.id), ['landed:901'], `tile ${T} of province (${P}, ${Q}) at level ${level}`);
  // (seen: that tile alone in sight, and nothing else — it lies there)
  for (const level of UNSEEN) assert.deepEqual(castOf({ ...base, due, sight: only(2, 0, 12, 3, level) }).map(a => a.id), ['landed:901'], `everything but the tile it arrived on at level ${level}`);
  // the map itself shows the host (the Province holds it): the map's token is the host, and the opened seal is gone
  assert.deepEqual(castOf({ ...base, due: [{ ...due[0], standing: true }] }), []);
  // the draw of its arrival turn is past: nothing more is known of it here
  assert.deepEqual(castOf({ ...base, due: [{ ...due[0], over: true }] }), []);
  // still sealed: a seal where it left, no host anywhere. The viewer's own: the board's to tell
  assert.deepEqual(castOf({ ...base, due: [{ ...due[0], opened: null, arriveBell: BELL }] }).map(a => a.kind), ['seal']);
  assert.deepEqual(castOf({ ...base, due, marches: [{ host: '901', hexes: [], arriveBell: BELL - 1, arrived: true }] }), []);
  // the page does not hold the season's figures: it lies there all the same, with no turn named and no ring filled
  const [bare] = castOf({ ...base, due: [{ host: '901', p: 1, q: 1, tile: 20, faction: 2, troops: 900, arriveBell: BELL - 1, opened }] });
  assert.deepEqual([bare.kind, bare.earliest, bare.share], ['landed', null, null]);
});

test('an opening is news once; it says where the host arrived only where the viewer sees that tile, and never tells the viewer\'s own', () => {
  const due = [{ host: '900', p: 1, q: 1, tile: 20, faction: 2, troops: 900, arriveBell: BELL, opened: { p: 2, q: 0, tile: 12, bell: BELL } }, { host: '901', p: 1, q: 1, tile: 21, faction: 3, troops: 200, arriveBell: BELL, opened: null }];
  const seen = new Set();
  const [o] = newOpenings({ ...base, due }, { seen });
  assert.deepEqual(Object.keys(o), [...OPENING_FIELDS], 'exactly the listed fields');
  assert.deepEqual([o.host, o.faction, o.troops, o.bell], ['900', 2, 900, BELL]);
  assert.deepEqual(o.from, { p: 1, q: 1, tile: 20 }); assert.deepEqual(o.to, { p: 2, q: 0, tile: 12 });
  assert.deepEqual(o.evidence, { record: 'REVEAL', host: '900', arriveBell: BELL });
  assert.deepEqual(newOpenings({ ...base, due }, { seen }), [], 'not twice; a seal that is not open is no news');
  // … and the shut seal was not marked as told: its opening is still to come, and is news when its record is read —
  // the first then not again
  const then = [due[0], { ...due[1], opened: { p: 2, q: 0, tile: 30, bell: BELL } }];
  assert.deepEqual(newOpenings({ ...base, due: then }, { seen }).map(x => [x.host, x.to]), [['901', { p: 2, q: 0, tile: 30 }]], 'the seal that was shut is told when it is opened');
  // (what is remembered is the MARCH — the host and the turn it arrived in —, not the host: the test after this one)
  // it arrived where the viewer does not see: the seal is open, and nothing is said of where
  // (at every level short of sight. The host left province (1, 1) and arrived in province (2, 0): the tile asked is
  // the tile it ARRIVED on — its province and its number —, whatever else is in sight)
  for (const level of UNSEEN) {
    const far = newOpenings({ ...base, due, sight: only(2, 0, 12, level) }, { seen: new Set() });
    assert.equal(far.length, 1, `level ${level}`); assert.equal(far[0].to, null, `level ${level}: no tile`);
    assert.ok(!JSON.stringify(far[0]).includes('12'), `level ${level}: the tile it arrived on is nowhere in it`);
    assert.deepEqual(far[0], { host: '900', faction: 2, troops: 900, from: { p: 1, q: 1, tile: 20 }, to: null, bell: BELL, evidence: { record: 'REVEAL', host: '900', arriveBell: BELL } }, `level ${level}: all it says`);
    // (other tiles out of sight change nothing: the tile of the same number in the province it left, the next tile
    // of the province it arrived in — the tile it arrived on is in sight, and is told)
    for (const [P, Q, T] of [[1, 1, 12], [2, 0, 13], [2, 0, 20]]) assert.deepEqual(newOpenings({ ...base, due, sight: only(P, Q, T, level) }, { seen: new Set() }).map(x => x.to), [{ p: 2, q: 0, tile: 12 }], `tile ${T} of province (${P}, ${Q}) at level ${level}`);
  }
  // it left from where the viewer does not see: the viewer never saw the seal, and its opening is not told
  for (const level of UNSEEN) {
    const blind = new Set();
    assert.deepEqual(newOpenings({ ...base, due, sight: only(1, 1, 20, level) }, { seen: blind }), [], `level ${level}`);
    assert.deepEqual(newOpenings({ ...base, due }, { seen: blind }), [], `level ${level}: nor later, when the place has come into sight`);
    // (the place asked is the place it LEFT, in its own province: tile 20 of the province it arrived in is another tile)
    assert.equal(newOpenings({ ...base, due, sight: only(2, 0, 20, level) }, { seen: new Set() }).length, 1, `tile 20 of the other province at level ${level}`);
  }
  // the viewer's own march is the board's to tell
  assert.deepEqual(newOpenings({ ...base, due, marches: [{ host: '900', hexes: [], arriveBell: BELL, arrived: true }] }, { seen: new Set() }), []);
});

test('what is told once is a MARCH — a host and the turn it arrived in —, not a host: a host that marches again is opened again, and that is news again; two hosts opened in one turn are both told; and no march is told twice in the turns its record stays in the list', () => {
  // (until 2026-11-24 what was remembered was the HOST: of a host that marched a second time while the page stayed
  // open — a host can, some thirty turns on; the sample world's neighbours do — nothing was told, and the page
  // played no opening: its seal went, and the opened seal was on its tile at once. The fifth check of these tests
  // found it, 2026-11-23, and it was seen on the sample world's page the next morning: UNSEAL.ja.md 6-13)
  const march = (host, arrive, to = 12, more = {}) => ({ host, p: 1, q: 1, tile: 20, faction: 2, troops: 900, arriveBell: arrive, opened: to === null ? null : { p: 2, q: 0, tile: to, bell: arrive }, ...more });
  const seen = new Set(), told = (due, bell = BELL) => newOpenings({ ...base, bell, due }, { seen }).map(o => [o.host, o.bell, o.to?.tile ?? null, o.troops]);
  // the first march of host 900 is opened in turn 42 …
  assert.deepEqual(told([march('900', BELL)]), [['900', BELL, 12, 900]]);
  // … and is not told again while its record stays in the list: at the next look, and in the two turns after
  for (const bell of [BELL, BELL + 1, BELL + 2]) assert.deepEqual(told([march('900', BELL)], bell), [], `read again in turn ${bell}`);
  // thirty-one turns on the same host is on its way again: shut, its seal is no news …
  assert.deepEqual(told([march('900', BELL + 31, null)], BELL + 31), []);
  // … and when THAT seal is opened it is news: the opening of that march — its turn, its numbers, where it left and
  // where it arrived
  const second = newOpenings({ ...base, bell: BELL + 32, due: [march('900', BELL + 31, 14, { troops: 700, tile: 9 })] }, { seen });
  assert.deepEqual(second, [{ host: '900', faction: 2, troops: 700, from: { p: 1, q: 1, tile: 9 }, to: { p: 2, q: 0, tile: 14 }, bell: BELL + 31, evidence: { record: 'REVEAL', host: '900', arriveBell: BELL + 31 } }]);
  assert.deepEqual(told([march('900', BELL + 31, 14)], BELL + 32), [], 'that march once, too');
  // a third march; and with the record of each of the three read once more, none is news
  assert.deepEqual(told([march('900', BELL + 64)], BELL + 64), [['900', BELL + 64, 12, 900]]);
  for (const arrive of [BELL, BELL + 31, BELL + 64]) assert.deepEqual(told([march('900', arrive)], arrive + 1), [], `the march of turn ${arrive}, read again`);
  // two hosts whose seals are opened in ONE turn are both told — what is remembered is not the turn alone —, and a
  // third the look after, alone
  assert.deepEqual(told([march('910', BELL), march('911', BELL)]), [['910', BELL, 12, 900], ['911', BELL, 12, 900]]);
  assert.deepEqual(told([march('910', BELL), march('911', BELL), march('912', BELL)]), [['912', BELL, 12, 900]]);
  // a march that was not told — its seal left from a place out of sight — is not told later, when that place has
  // come into sight; the NEXT march of that host, from a place in sight, is
  const blind = new Set();
  assert.deepEqual(newOpenings({ ...base, due: [march('920', BELL)], sight: only(1, 1, 20, 2) }, { seen: blind }), []);
  assert.deepEqual(newOpenings({ ...base, due: [march('920', BELL)] }, { seen: blind }), []);
  assert.deepEqual(newOpenings({ ...base, bell: BELL + 31, due: [march('920', BELL + 31)] }, { seen: blind }).map(o => [o.host, o.bell]), [['920', BELL + 31]]);
  // and a march that was not told because it was among the viewer's own — the board's to tell — is not told later
  // as another nation's, when it is no longer among them; nor does it keep the host's next march from being told
  // where that one is not among them (lists a test makes)
  const own = new Set(), mine = { marches: [{ host: '930', hexes: [], arriveBell: BELL, arrived: true }] };
  assert.deepEqual(newOpenings({ ...base, ...mine, due: [march('930', BELL)] }, { seen: own }), []);
  assert.deepEqual(newOpenings({ ...base, due: [march('930', BELL)] }, { seen: own }), [], 'not later, when the board has dropped it');
  assert.deepEqual(newOpenings({ ...base, bell: BELL + 31, due: [march('930', BELL + 31)] }, { seen: own }).map(o => [o.host, o.bell]), [['930', BELL + 31]]);
  // (the check of the mending, 2026-11-24, and what its rewrites passed.) The turn is remembered whole: a march 128
  // turns after one that was told is news …
  assert.deepEqual(told([march('900', BELL + 128)], BELL + 128), [['900', BELL + 128, 12, 900]]);
  // … and the host and the turn are two things: host 12 in turn 3 and host 1 in turn 23 are not one memory
  const two = new Set();
  assert.deepEqual([newOpenings({ ...base, bell: 3, due: [march('12', 3)] }, { seen: two }), newOpenings({ ...base, bell: 23, due: [march('1', 23)] }, { seen: two })].map(x => x.map(o => [o.host, o.bell])), [[['12', 3]], [['1', 23]]]);
  // an opening that was told without its tile — the tile out of sight — is not told a second time when that tile
  // comes into sight
  const far = new Set();
  assert.deepEqual(newOpenings({ ...base, due: [march('950', BELL)], sight: only(2, 0, 12, 2) }, { seen: far }).map(o => o.to), [null]);
  assert.deepEqual(newOpenings({ ...base, due: [march('950', BELL)] }, { seen: far }), [], 'not again, with its place');
});

test('what is hidden stays hidden of a host\'s LATER march as of its first: where it arrived is said only where the viewer sees that tile, and one that left a place out of sight is not told — also of a host whose earlier march was told with its tile', () => {
  // (the check of the mending, 2026-11-24: no test told a host's later march that arrives out of sight or leaves a
  // place out of sight. A rule that named the tile of every later march of a host it had told before — or told a
  // later march from a place out of sight — passed)
  const march = (host, arrive, to, tile = 20) => ({ host, p: 1, q: 1, tile, faction: 2, troops: 900, arriveBell: arrive, opened: { p: 2, q: 0, tile: to, bell: arrive } });
  for (const level of UNSEEN) {
    const seen = new Set();
    // its first march: left a place in sight, arrived on a tile in sight — told with its tile
    assert.deepEqual(newOpenings({ ...base, due: [march('960', BELL, 12)] }, { seen }).map(o => o.to), [{ p: 2, q: 0, tile: 12 }], `level ${level}`);
    // its second arrives on tile 14, which the viewer does not see: the seal is open, and nothing is said of where
    const later = newOpenings({ ...base, bell: BELL + 31, due: [march('960', BELL + 31, 14)], sight: only(2, 0, 14, level) }, { seen });
    assert.deepEqual(later, [{ host: '960', faction: 2, troops: 900, from: { p: 1, q: 1, tile: 20 }, to: null, bell: BELL + 31, evidence: { record: 'REVEAL', host: '960', arriveBell: BELL + 31 } }], `level ${level}: all it says`);
    assert.ok(!JSON.stringify(later).includes('14'), `level ${level}: the tile it arrived on is nowhere in it`);
    // its third leaves tile 9, which the viewer does not see: it is not told — nor a fourth from there, read in the
    // turn after its own
    assert.deepEqual(newOpenings({ ...base, bell: BELL + 62, due: [march('960', BELL + 62, 12, 9)], sight: only(1, 1, 9, level) }, { seen }), [], `level ${level}: a later march from a place out of sight`);
    assert.deepEqual(newOpenings({ ...base, bell: BELL + 94, due: [march('960', BELL + 93, 12, 9)], sight: only(1, 1, 9, level) }, { seen }), [], `level ${level}: and the one after`);
    // (and the cast shows no seal over that place, on the road or with its turn come)
    const from9 = { host: '960', p: 1, q: 1, tile: 9, faction: 2, troops: 900, arriveBell: BELL + 62 };
    assert.deepEqual([castOf({ ...base, bell: BELL + 61, departures: [from9], sight: only(1, 1, 9, level) }), castOf({ ...base, bell: BELL + 62, due: [{ ...from9, opened: null }], sight: only(1, 1, 9, level) })], [[], []], `level ${level}: no seal over it`);
  }
});

test('the viewer\'s own march that has arrived stands sealed on its destination until the board opens it, then waits for its turn to be resolved', () => {
  const hexes = [{ q: 0, r: 0 }, { q: 1, r: 0 }, { q: 2, r: 0 }], dest = { p: 2, q: 0, tile: 12 };
  const m = { host: '8', unit: 0, troops: 600, lead: true, hexes, departBell: BELL - 2, arriveBell: BELL, share: 1, arrived: true, faction: 0, dest };
  const [wait] = castOf({ ...base, marches: [{ ...m, open: false, stage: 'open' }] });
  assert.deepEqual([wait.id, wait.kind, wait.own, wait.unit, wait.troops, wait.lead], ['await:8', 'await', true, 0, 600, true]);
  assert.deepEqual(wait.place, dest);
  assert.deepEqual(wait.evidence, { record: 'marchbook', host: '8', arriveBell: BELL, open: false });
  // open: it waits. Where the facts do not say until when (the page does not hold the season's figures), its ring
  // fills with the turn it arrived in and no turn is named
  const [pend] = castOf({ ...base, marches: [{ ...m, open: true, stage: 'open' }] });
  assert.deepEqual([pend.id, pend.kind, pend.stage, pend.share, pend.earliest], ['pending:8', 'pending', 'open', 0.25, null]);
  assert.deepEqual(pend.place, dest);
  assert.deepEqual(pend.evidence, { record: 'ArrivalSlot+pipeline', host: '8', arriveBell: BELL, stage: 'open' });
  // the turn over: every stage of the pipeline before the last is still a wait, the ring full
  for (const stage of UNRESOLVED) {
    const [a] = castOf({ ...base, bell: BELL + 1, marches: [{ ...m, open: true, stage }] });
    assert.deepEqual([a.kind, a.stage, a.share], ['pending', stage, 1]);
  }
  // where they do: the earliest turn its clashes can be decided in is carried (the turn after next, with a reveal
  // window of one turn), and the ring fills with the whole of that wait — not with the turn it arrived in, which
  // would promise the outcome a turn too soon
  const [known] = castOf({ ...base, marches: [{ ...m, open: true, stage: 'open', decideBell: BELL + 2, waitShare: 0.12 }] });
  assert.deepEqual([known.earliest, known.share, known.evidence.earliest], [BELL + 2, 0.12, BELL + 2]);
  const [later] = castOf({ ...base, bell: BELL + 1, marches: [{ ...m, open: true, stage: 'revealing', decideBell: BELL + 2, waitShare: 0.6 }] });
  assert.deepEqual([later.stage, later.earliest, later.share], ['revealing', BELL + 2, 0.6]);
  assert.equal(castOf({ ...base, marches: [{ ...m, open: true, stage: 'open', decideBell: BELL + 2, waitShare: 7 }] })[0].share, 1);
  // resolved: no actor (what happened is told by its own record). A stage that was not read: nothing is claimed
  assert.deepEqual(castOf({ ...base, bell: BELL + 1, marches: [{ ...m, open: true, stage: 'resolved' }] }), []);
  assert.deepEqual(castOf({ ...base, marches: [{ ...m, open: true, stage: null }] }), []);
  // no word of "fighting" anywhere in what it carries
  assert.ok(!/fight|battle|clash/i.test(JSON.stringify([wait, pend])));
});

test('a host that is forming fills its ring through the turn before it stands; a formed host of that list is no actor', () => {
  // (the hosts that stand are told by another list, `standing`: the tests below)
  const hosts = [{ id: '11', p: 2, q: 0, tile: 1, unit: 0, troops: 300, faction: 0, forming: true, fromBell: BELL + 1 }, { id: '12', p: 2, q: 0, tile: 9, unit: 0, troops: 600, faction: 0, forming: false, fromBell: BELL - 5 }];
  const cast = castOf({ ...base, hosts });
  assert.deepEqual(cast.map(a => a.id), ['forming:11']);
  assert.equal(cast[0].share, 0.25); assert.equal(cast[0].turnsLeft, 1);
  assert.equal(castOf({ ...base, turnShare: 0.9, hosts })[0].share, 0.9);
});

/** A host that stands, as living/facts.mjs lists it (`standing`): the viewer's own with `own`, any other without. */
const stands = (id, tile, more = {}) => ({ id, p: 2, q: 0, tile, faction: 2, unit: 0, troops: 400, stamina: 90, own: false, ready: false, home: false, garrison: false, forming: false, order: 3, ...more });

test('a host that stands is one actor on its tile: the viewer\'s own wherever it stands, another\'s only where the viewer sees that tile — and it carries no field that points anywhere', () => {
  const mine = stands('21', 9, { faction: 0, own: true, ready: true, home: true, garrison: true, troops: 600, stamina: 120, order: 0 }), theirs = stands('31', 20);
  const cast = castOf({ ...base, standing: [mine, theirs] });
  assert.deepEqual(cast.map(a => a.id), ['host:21', 'host:31'], 'own first');
  for (const a of cast) assert.deepEqual(Object.keys(a).sort(), [...HOST_FIELDS].sort(), `${a.id}: these fields and no other`);
  assert.deepEqual(cast[0], { id: 'host:21', kind: 'host', own: true, faction: 0, place: { p: 2, q: 0, tile: 9 }, unit: 0, troops: 600, stamina: 120, ready: true, home: true, garrison: true, forming: false, order: 0, evidence: { record: 'Province.entries', host: '21' } });
  assert.deepEqual(cast[1], { id: 'host:31', kind: 'host', own: false, faction: 2, place: { p: 2, q: 0, tile: 20 }, unit: 0, troops: 400, stamina: 90, ready: false, home: false, garrison: false, forming: false, order: 1, evidence: { record: 'Province.entries', host: '31' } });
  // `order`: the hosts' places among those that are actors, Province by Province, in the order the facts carry —
  // counted from 0 with no gap, whatever numbers the facts have (a number that is none counts as the first)
  const places = standing => castOf({ ...base, standing }).map(a => [a.id, a.order]);
  assert.deepEqual(places([stands('31', 20, { order: 5 }), stands('32', 21, { order: 2 }), stands('33', 22, { order: 9 })]), [['host:31', 1], ['host:32', 0], ['host:33', 2]]);
  assert.deepEqual(places([stands('31', 20, { order: 7 }), { ...stands('32', 21, { order: 4 }), p: 3 }, stands('33', 22, { order: 1 })]), [['host:31', 1], ['host:32', 0], ['host:33', 0]], 'each Province counts its own');
  assert.deepEqual(places([stands('31', 20, { order: undefined }), stands('32', 21, { order: -4 }), stands('33', 22, { order: 0.5 }), stands('34', 23, { order: 1 })]), [['host:31', 0], ['host:32', 1], ['host:33', 2], ['host:34', 3]]);
  // the viewer's own that has arrived, its seal open, and is in no roster yet: it is there by its open seal, and says so
  assert.deepEqual(castOf({ ...base, standing: [stands('22', 30, { faction: 0, own: true, arrived: true })] })[0].evidence, { record: 'ArrivalSlot', host: '22' });
  assert.deepEqual(castOf({ ...base, standing: [stands('31', 30, { arrived: true })] })[0].evidence, { record: 'Province.entries', host: '31' }, 'said of the viewer\'s own alone');
  assert.equal('arrived' in castOf({ ...base, standing: [stands('22', 30, { faction: 0, own: true, arrived: true })] })[0], false);
  // (what a list might say of another's host beyond that is not carried: whether it can be ordered, or is at home, is the viewer's own business)
  const told = castOf({ ...base, standing: [stands('31', 20, { ready: true, home: true, forming: true, dest: { p: 9, q: 9, tile: 1 }, hexes: [{ q: 1, r: 1 }], to: 'x', route: [1, 2] })] })[0];
  assert.deepEqual([told.ready, told.home, told.forming], [false, false, true]);
  for (const k of ['dest', 'hexes', 'to', 'route', 'from', 'heading', 'path']) assert.equal(k in told, false, `no ${k}`);
  // out of sight — at every level that is not "in sight", asked of the tile by its province AND its number —: no
  // actor of another's host, and the viewer's own all the same
  for (const level of UNSEEN) {
    const hidden = castOf({ ...base, sight: only(2, 0, 20, level), standing: [mine, theirs, stands('32', 21), { ...stands('33', 20), p: 1 }, { ...stands('34', 20), q: 1 }] });
    assert.deepEqual(hidden.map(a => a.id), ['host:21', 'host:32', 'host:33', 'host:34'], `level ${level}: the host on the unseen tile alone is left out`);
    assert.deepEqual(castOf({ ...base, sight: () => level, standing: [mine, theirs] }).map(a => a.id), ['host:21'], `level ${level} everywhere: the viewer's own stays`);
    // "another's" is every host that is not the viewer's OWN: a host of the viewer's own nation that another player
    // leads is out of sight like any other (the map's own tokens hide it there too: map/sprites.mjs `hidden`)
    const ally = stands('61', 20, { faction: 0 });
    assert.deepEqual(castOf({ ...base, viewerFaction: 0, sight: only(2, 0, 20, level), standing: [mine, ally] }).map(a => a.id), ['host:21'], `level ${level}: a host of the viewer's nation, not the viewer's own, on the unseen tile`);
    assert.deepEqual(castOf({ ...base, viewerFaction: 0, sight: () => level, standing: [ally] }), []);
  }
  assert.deepEqual(castOf({ ...base, viewerFaction: 0, standing: [stands('61', 20, { faction: 0 })] }).map(a => [a.id, a.own]), [['host:61', false]], 'in sight it is an actor, and not the viewer\'s own');
  // a tile is one of the Province's tiles (0 to 60): a number that is none is no place, the viewer's own or not
  assert.equal(TILES, 61);
  assert.deepEqual(castOf({ ...base, standing: [stands('31', 60), stands('32', 0), stands('33', 61), stands('34', -1), stands('35', 4096), stands('36', 61, { own: true, faction: 0 }), stands('37', 2.5)] }).map(a => a.id), ['host:31', 'host:32']);
  // a list that says of another's host that it is the viewer's own would show it: `own` is the board's word alone
  // (living/facts.mjs sets it from the board's own records) — said here so that the rule is read where it is held
  assert.deepEqual(castOf({ ...base, sight: () => 0, standing: [stands('31', 20, { own: true })] }).map(a => a.id), ['host:31']);
  // a host without a tile is no actor
  assert.deepEqual(castOf({ ...base, standing: [{ ...stands('35', 20), tile: null }, { ...stands('36', 20), p: undefined }] }), []);
});

test('a world with more hosts on tiles the viewer does not see gives the very same cast: nothing of them is carried, not even a count', () => {
  const seen = [stands('21', 9, { faction: 0, own: true, order: 0 }), stands('31', 20, { order: 1 }), stands('32', 20, { faction: 4, order: 2 }), stands('33', 44, { order: 3 })];
  for (const level of UNSEEN) {
    const sight = (p, q, tile) => (p === 2 && q === 0 && [9, 20, 44].includes(tile) ? 3 : level);
    const a = castOf({ ...base, sight, standing: seen });
    const b = castOf({ ...base, sight, standing: [...seen, stands('41', 21), stands('42', 21, { faction: 5, troops: 9000 }), stands('43', 45, { forming: true }), { ...stands('44', 20), p: 3 }, { ...stands('45', 9), q: 1, garrison: true }] });
    assert.deepEqual(b, a, `level ${level}`);
    assert.deepEqual(a.map(x => x.id), ['host:21', 'host:31', 'host:32', 'host:33']);
    // …nor a gap in the order of the hosts that are seen: unseen hosts that are BETWEEN them in the list the facts
    // carry (their places 1, 3 and 5 among 0 to 6) leave the cast as it is
    const between = castOf({ ...base, sight, standing: [stands('21', 9, { faction: 0, own: true, order: 0 }), stands('41', 21, { order: 1 }), stands('31', 20, { order: 2 }), stands('42', 21, { faction: 0, order: 3 }), stands('32', 20, { faction: 4, order: 4 }), stands('43', 45, { order: 5 }), stands('33', 44, { order: 6 })] });
    assert.deepEqual(between, a, `level ${level}: unseen hosts between the seen ones`);
    assert.deepEqual(between.map(x => x.order), [0, 1, 2, 3]);
  }
});

test('a host that has an actor of its own — on the road, arrived and waiting, or forming — is not also a host that stands', () => {
  // (a roster the page read a moment ago may still show a host where it left: map/board.mjs ownHostRows)
  const road = [{ q: 0, r: 0 }, { q: 1, r: 0 }, { q: 2, r: 0 }], dest = { p: 2, q: 0, tile: 30 };
  const standing = [stands('51', 9, { faction: 0, own: true }), stands('52', 9, { faction: 0, own: true }), stands('53', 9, { faction: 0, own: true }), stands('54', 9, { faction: 0, own: true }), stands('55', 9, { faction: 0, own: true })];
  const cast = castOf({ ...base, standing,
    hosts: [{ id: '54', p: 2, q: 0, tile: 9, unit: 0, troops: 300, faction: 0, forming: true, fromBell: BELL + 1 }],
    marches: [
      { host: '51', unit: 0, troops: 300, hexes: road, departBell: BELL, arriveBell: BELL + 2, arrived: false, share: 0.4, faction: 0 },
      { host: '52', unit: 0, troops: 300, hexes: road, departBell: BELL - 2, arriveBell: BELL, arrived: true, open: false, dest, faction: 0 },
      { host: '53', unit: 0, troops: 300, hexes: road, departBell: BELL - 2, arriveBell: BELL, arrived: true, open: true, stage: 'revealing', dest, faction: 0 },
    ] });
  assert.deepEqual(cast.map(a => a.id), ['await:52', 'forming:54', 'host:55', 'march:51', 'pending:53']);
  // a march that is resolved has no actor: its host, where the roster holds it, stands again
  const after = castOf({ ...base, standing: [stands('53', 30, { faction: 0, own: true })], marches: [{ host: '53', unit: 0, troops: 300, hexes: road, departBell: BELL - 4, arriveBell: BELL - 2, arrived: true, open: true, stage: 'resolved', dest, faction: 0 }] });
  assert.deepEqual(after.map(a => a.id), ['host:53']);
  // and another nation's host with the same number as a march of the viewer's is not one of the viewer's: ids are
  // whole, and the list says whose a host is
  assert.deepEqual(castOf({ ...base, standing: [stands('510', 9)], marches: [{ host: '51', unit: 0, troops: 300, hexes: road, departBell: BELL, arriveBell: BELL + 2, arrived: false, share: 0.4, faction: 0 }] }).map(a => a.id), ['march:51', 'host:510']);
});

test('the reserve is one actor while there are troops in it', () => {
  assert.deepEqual(castOf({ ...base, reserve: { ...village, faction: 0, units: [{ unit: 0, n: 0 }] } }), []);
  const [r] = castOf({ ...base, reserve: { ...village, faction: 0, units: [{ unit: 0, n: 300 }, { unit: 6, n: 100 }, { unit: 2, n: 0 }] } });
  assert.equal(r.total, 400); assert.deepEqual(r.units, [{ unit: 0, n: 300 }, { unit: 6, n: 100 }]);
});

test('a training is news once: fresh and unseen, then never again', () => {
  const seen = new Set();
  const trains = [{ seq: 10, p: 2, q: 0, site: 3, unit: 0, n: 300, at: NOW - 30 }, { seq: 4, p: 2, q: 0, site: 3, unit: 0, n: 100, at: NOW - 5000 }];
  assert.deepEqual(newTrainings(trains, { now: NOW, seen }).map(t => t.seq), ['10'], 'the fresh one only');
  assert.deepEqual(newTrainings(trains, { now: NOW + 5, seen }), [], 'not twice');
  assert.equal(seen.size, 2, 'the old one is seen too: it never plays later');
});

test('what the cast copies from the page is the page\'s: the tiles of a province, the survey\'s "in sight", the stages of a turn before its last', () => {
  assert.equal(TILES, PROVINCE_TILES);
  assert.equal(SIGHT, L3);
  assert.deepEqual([...UNRESOLVED], PIPELINE.slice(0, -1));
  assert.equal(UNRESOLVED.length, 5);
});

test('every actor of the viewer\'s own village, whole: a building, an item that waits, the reserve, the workshops, a host that forms — each field, and no other', () => {
  const cast = castOf({ ...base,
    builds: [
      { own: true, ...village, slot: 1, item: 2, queued: false, share: 0.4, doneAt: NOW + 1500, doneBell: 44, order: 7, faction: 0 },
      { own: true, ...village, slot: 0, item: 5, queued: true, share: 0.9, doneAt: NOW + 6000, doneBell: 52, order: 2, faction: 0 },
    ],
    reserve: { ...village, faction: 0, units: [{ unit: 0, n: 300 }, { unit: 6, n: 1 }, { unit: 2, n: 0 }] },
    workshop: { ...village, faction: 0, copies: 1, bps: 0, state: 'cold', lacking: ['Ore', 'Wood'], perHour: 0, dormant: 1, dryBell: null, dryInput: null, t0: NOW - 500 },
    hosts: [{ id: '11', p: 2, q: 0, tile: 1, unit: 4, troops: 300, faction: 0, forming: true, fromBell: BELL + 1 }] });
  const place = { p: 2, q: 0, site: 3, tile: 7 };
  assert.deepEqual(cast, [
    { id: 'build:2,0,3:0', kind: 'build', own: true, faction: 0, place, slot: 0, item: 5, queued: true, share: 0, stage: 0, left: 6000, doneAt: NOW + 6000, doneBell: 52, order: 2, worker: false, evidence: { record: 'Holding.queue', slot: 0, doneAt: NOW + 6000 } },
    { id: 'build:2,0,3:1', kind: 'build', own: true, faction: 0, place, slot: 1, item: 2, queued: false, share: 0.4, stage: 2, left: 1500, doneAt: NOW + 1500, doneBell: 44, order: 0, worker: true, evidence: { record: 'Holding.queue', slot: 1, doneAt: NOW + 1500 } },
    { id: 'forming:11', kind: 'forming', own: true, faction: 0, place: { p: 2, q: 0, tile: 1 }, unit: 4, troops: 300, fromBell: BELL + 1, turnsLeft: 1, share: 0.25, evidence: { record: 'Province.entries', host: '11', state: 'forming', fromBell: BELL + 1 } },
    { id: 'reserve:2,0,3', kind: 'reserve', own: true, faction: 0, place, units: [{ unit: 0, n: 300 }, { unit: 6, n: 1 }], total: 301, evidence: { record: 'Holding.reserve' } },
    { id: 'workshop:2,0,3', kind: 'workshop', own: true, faction: 0, place, copies: 1, bps: 0, state: 'cold', lacking: ['Ore', 'Wood'], perHour: 0, dormant: true, dryBell: null, dryInput: null, evidence: { record: 'Holding.production+stores', settledAt: NOW - 500, arms: 0 } },
  ]);
  // a record that says less: what it does not say is not made up (no site: the tile names the place)
  const bare = castOf({ now: NOW, bell: BELL, sight: SEEN,
    builds: [{ own: true, p: 2, q: 0, tile: 7, doneAt: NOW + 1 }, { own: false, p: 1, q: 1, site: 4, tile: 20, doneAt: NOW + 900 }],
    reserve: { p: 2, q: 0, site: 3, units: [{ unit: 0, n: 5 }] },
    workshop: { p: 2, q: 0, site: 3, copies: 3, bps: 10000, state: 'full', perHour: 12000 },
    hosts: [{ id: 12, p: 2, q: 0, tile: 9, forming: true, fromBell: BELL + 2 }, { id: 13, p: 2, q: 0, tile: 9, forming: true, fromBell: BELL - 3 }] });
  assert.deepEqual(bare, [
    { id: 'build:2,0,t7:0', kind: 'build', own: true, faction: null, place: { p: 2, q: 0, site: undefined, tile: 7 }, slot: 0, item: null, queued: false, share: 0, stage: 1, left: 1, doneAt: NOW + 1, doneBell: null, order: 0, worker: true, evidence: { record: 'Holding.queue', slot: 0, doneAt: NOW + 1 } },
    { id: 'forming:12', kind: 'forming', own: true, faction: null, place: { p: 2, q: 0, tile: 9 }, unit: undefined, troops: undefined, fromBell: BELL + 2, turnsLeft: 2, share: 0, evidence: { record: 'Province.entries', host: '12', state: 'forming', fromBell: BELL + 2 } },
    { id: 'forming:13', kind: 'forming', own: true, faction: null, place: { p: 2, q: 0, tile: 9 }, unit: undefined, troops: undefined, fromBell: BELL - 3, turnsLeft: 0, share: 0, evidence: { record: 'Province.entries', host: '13', state: 'forming', fromBell: BELL - 3 } },
    { id: 'reserve:2,0,3', kind: 'reserve', own: true, faction: null, place: { p: 2, q: 0, site: 3, tile: null }, units: [{ unit: 0, n: 5 }], total: 5, evidence: { record: 'Holding.reserve' } },
    { id: 'workshop:2,0,3', kind: 'workshop', own: true, faction: null, place: { p: 2, q: 0, site: 3, tile: null }, copies: 3, bps: 10000, state: 'full', lacking: [], perHour: 12000, dormant: false, dryBell: null, dryInput: null, evidence: { record: 'Holding.production+stores', settledAt: null, arms: 12000 } },
    { id: 'build:1,1,4:0', kind: 'build', own: false, faction: null, place: { p: 1, q: 1, site: 4, tile: 20 }, slot: 0, item: null, queued: false, share: 0, stage: 1, left: 900, doneAt: NOW + 900, doneBell: null, order: 0, worker: true, evidence: { record: 'BUILD', bell: null, doneAt: NOW + 900 } },
  ]);
  // (the viewer's own village is placed by its site where its record says no tile; another's work that names no tile
  // is nowhere the survey could be asked of, and is no actor: the test of that below)
  assert.deepEqual(castOf({ now: NOW, bell: BELL, sight: SEEN, builds: [{ own: false, p: 1, q: 1, site: 4, doneAt: NOW + 900 }, { own: true, p: 2, q: 0, site: 3, doneAt: NOW + 900 }] }).map(a => a.id), ['build:2,0,3:0']);
  // a building is done at its second — at that second it is the village's, and no actor
  assert.deepEqual(castOf({ ...base, builds: [{ own: true, ...village, slot: 0, doneAt: NOW }] }), []);
  // a host that forms in this very turn fills its ring with the turn; where the turn's share is not said, the ring is empty
  assert.deepEqual([castOf({ ...base, hosts: [{ id: '14', p: 2, q: 0, tile: 9, forming: true, fromBell: BELL }] })[0].share, castOf({ now: NOW, bell: BELL, hosts: [{ id: '14', p: 2, q: 0, tile: 9, forming: true, fromBell: BELL + 1 }] })[0].share], [0.25, 0]);
  // each of the three states the reading knows is shown
  for (const state of ['full', 'short', 'cold']) assert.equal(castOf({ ...base, workshop: { ...village, copies: 1, state } })[0].state, state);
  // a reserve of one soldier is a reserve; a host that forms the turn after next has an empty ring, however far this turn has run
  assert.equal(castOf({ ...base, reserve: { ...village, units: [{ unit: 2, n: 1 }] } })[0].total, 1);
  assert.equal(castOf({ ...base, turnShare: 0.9, hosts: [{ id: '15', p: 2, q: 0, tile: 9, forming: true, fromBell: BELL + 2 }] })[0].share, 0);
  // where the facts say neither the moment nor the turn, they are the world's first: what is done later, or arrives later, is there
  assert.deepEqual(castOf({ sight: SEEN, builds: [{ own: true, p: 2, q: 0, site: 3, doneAt: 1 }], departures: [{ host: '1', p: 1, q: 1, tile: 1, arriveBell: 1 }] }).map(a => a.id), ['build:2,0,3:0', 'seal:1']);
});

test('every actor of the viewer\'s own march, whole: on the road, arrived and sealed, opened and waiting — and a march that is on the road is nothing else', () => {
  const hexes = [{ q: 0, r: 0, x: 9 }, { q: 1, r: 0 }], dest = { p: 2, q: 0, tile: 12, site: 5 };
  const m = { host: 7n, unit: 0, troops: '300', lead: 1, hexes, departBell: BELL - 1, arriveBell: BELL + 1, share: 1.5, arrived: false, faction: 0, dest, open: false, stage: 'open' };
  const road = [{ q: 0, r: 0 }, { q: 1, r: 0 }];
  assert.deepEqual(castOf({ ...base, marches: [m] }), [
    { id: 'march:7', kind: 'march', own: true, faction: 0, unit: 0, troops: 300, lead: true, hexes: road, share: 1, departBell: BELL - 1, arriveBell: BELL + 1, evidence: { record: 'marchbook+Holding.transit', host: '7', arriveBell: BELL + 1 } },
  ], 'on the road: a march and nothing else, whatever the record says of its end; a road of two tiles is a road');
  assert.deepEqual(castOf({ ...base, marches: [{ ...m, hexes: [{ q: 0, r: 0 }] }, { ...m, host: '8', hexes: undefined }] }), [], 'one tile, or none, is no road');
  assert.deepEqual(castOf({ ...base, marches: [{ host: '7', hexes }] })[0], { id: 'march:7', kind: 'march', own: true, faction: null, unit: null, troops: null, lead: false, hexes: road, share: 0, departBell: undefined, arriveBell: undefined, evidence: { record: 'marchbook+Holding.transit', host: '7', arriveBell: undefined } });
  assert.equal(castOf({ ...base, marches: [{ ...m, troops: 0 }] })[0].troops, null, 'no number is not "0 troops"');
  assert.equal(castOf({ ...base, marches: [{ ...m, troops: 1 }] })[0].troops, 1);
  // arrived, its seal shut
  const there = { p: 2, q: 0, tile: 12 };
  assert.deepEqual(castOf({ ...base, marches: [{ ...m, arrived: true, arriveBell: BELL }] }), [
    { id: 'await:7', kind: 'await', own: true, faction: 0, unit: 0, troops: 300, lead: true, place: there, hexes: road, arriveBell: BELL, evidence: { record: 'marchbook', host: '7', arriveBell: BELL, open: false } },
  ]);
  assert.deepEqual(castOf({ ...base, marches: [{ ...m, arrived: true, arriveBell: BELL, hexes: undefined }] })[0].hexes, []);
  // opened: it waits
  assert.deepEqual(castOf({ ...base, marches: [{ ...m, arrived: true, arriveBell: BELL, open: true, stage: 'revealing', decideBell: BELL + 2, waitShare: 0.3 }] }), [
    { id: 'pending:7', kind: 'pending', own: true, faction: 0, unit: 0, troops: 300, lead: true, place: there, arriveBell: BELL, stage: 'revealing', earliest: BELL + 2, share: 0.3, evidence: { record: 'ArrivalSlot+pipeline', host: '7', arriveBell: BELL, stage: 'revealing', earliest: BELL + 2 } },
  ]);
  // (where the facts say neither the wait nor how far the turn has run, the ring of the turn it arrived in is empty)
  assert.equal(castOf({ now: NOW, bell: BELL, marches: [{ ...m, arrived: true, arriveBell: BELL, open: true, stage: 'open' }] })[0].share, 0);
  // a destination that is no place — a province and a tile, whole numbers each — is no actor, sealed or open
  for (const bad of [{ p: 2.5, q: 0, tile: 12 }, { p: 2, q: null, tile: 12 }, { p: 2, q: 0, tile: '12' }, { p: 2, q: 0 }, null]) {
    assert.deepEqual(castOf({ ...base, marches: [{ ...m, arrived: true, dest: bad }, { ...m, host: '9', arrived: true, open: true, dest: bad }] }), [], JSON.stringify(bad));
  }
});

test('another nation\'s seal and its opened host, whole — and what a record does not say is not made up', () => {
  const d = { host: 900n, p: 1, q: 1, tile: 20, faction: 2, troops: 900, arriveBell: BELL + 2 };
  assert.deepEqual(castOf({ ...base, departures: [d] }), [{ id: 'seal:900', kind: 'seal', own: false, faction: 2, place: { p: 1, q: 1, tile: 20 }, troops: 900, arriveBell: BELL + 2, due: false, evidence: { record: 'DEPART', host: '900', arriveBell: BELL + 2 } }]);
  assert.deepEqual(castOf({ ...base, due: [{ ...d, arriveBell: BELL, opened: null }] }), [{ id: 'seal:900', kind: 'seal', own: false, faction: 2, place: { p: 1, q: 1, tile: 20 }, troops: 900, arriveBell: BELL, due: true, evidence: { record: 'DEPART', host: '900', arriveBell: BELL } }]);
  assert.deepEqual(castOf({ ...base, departures: [{ host: '901', p: 1, q: 1, tile: 20, arriveBell: BELL + 1 }] })[0], { id: 'seal:901', kind: 'seal', own: false, faction: null, place: { p: 1, q: 1, tile: 20 }, troops: 0, arriveBell: BELL + 1, due: false, evidence: { record: 'DEPART', host: '901', arriveBell: BELL + 1 } });
  // one seal a host: the same march listed twice among those whose turn has come is one seal
  assert.deepEqual(castOf({ ...base, due: [{ ...d, arriveBell: BELL, opened: null }, { ...d, arriveBell: BELL, opened: null }] }).map(a => a.id), ['seal:900']);
  // a seal of the turn before is kept through the first part of this one also where the facts do not say how far the turn has run
  assert.equal(castOf({ now: NOW, bell: BELL, sight: SEEN, due: [{ ...d, arriveBell: BELL - 1, opened: null }] }).length, 1);
  // opened: the host lies on the tile its record names
  const opened = { p: 2, q: 0, tile: 12, bell: BELL - 1 };
  assert.deepEqual(castOf({ ...base, due: [{ ...d, arriveBell: BELL - 1, opened, decideBell: BELL + 1, waitShare: 1.4 }] }), [{ id: 'landed:900', kind: 'landed', own: false, faction: 2, place: { p: 2, q: 0, tile: 12 }, troops: 900, arriveBell: BELL - 1, earliest: BELL + 1, share: 1, evidence: { record: 'REVEAL', host: '900', arriveBell: BELL - 1 } }]);
  assert.deepEqual(castOf({ ...base, due: [{ host: '902', p: 1, q: 1, tile: 20, arriveBell: BELL - 1, opened }] })[0], { id: 'landed:902', kind: 'landed', own: false, faction: null, place: { p: 2, q: 0, tile: 12 }, troops: 0, arriveBell: BELL - 1, earliest: null, share: null, evidence: { record: 'REVEAL', host: '902', arriveBell: BELL - 1 } });
  // a record that names no tile — a province and a tile, whole numbers each — puts no host anywhere, and its opening names no place
  for (const bad of [{ p: 2.5, q: 0, tile: 12 }, { p: 2, q: 'x', tile: 12 }, { p: 2, q: 0, tile: null }, { p: 2, q: 0 }]) {
    assert.deepEqual(castOf({ ...base, due: [{ ...d, arriveBell: BELL - 1, opened: bad }] }), [], JSON.stringify(bad));
    assert.deepEqual(newOpenings({ ...base, due: [{ ...d, arriveBell: BELL, opened: bad }] }, { seen: new Set() }).map(o => o.to), [null], JSON.stringify(bad));
  }
  assert.equal(newOpenings({ ...base, due: [{ host: '903', p: 1, q: 1, tile: 20, arriveBell: BELL, opened }] }, { seen: new Set() })[0].troops, 0);
});

test('a nation\'s border and a battle\'s trace, whole: public records and the page\'s memory — no sight is asked, and neither carries more than it should', () => {
  const b = { nation: 2, theirs: 0, ours: 1, land: ['1,1', 12], capital: '1,1', votes: [3, 1], strength: 9000 };
  const [border] = castOf({ ...base, sight: () => 0, borders: [b] });
  assert.deepEqual(border, { id: 'border:2', kind: 'border', own: false, faction: 2, theirs: 0, ours: 1, land: ['1,1', '12'], evidence: { record: 'control+nations.json', provinces: 2 } });
  assert.deepEqual(Object.keys(border), [...BORDER_FIELDS], 'exactly the listed fields');
  assert.notEqual(border.land, b.land, 'the actor keeps its own list');
  // what makes no border: no nation, a stance that is none of the three, no land
  for (const bad of [{ ...b, nation: null }, { ...b, nation: 2.5 }, { ...b, nation: '2' }, { ...b, theirs: 3 }, { ...b, theirs: -1 }, { ...b, theirs: '0' }, { ...b, theirs: undefined }, { ...b, ours: 3 }, { ...b, ours: null }, { ...b, land: [] }, { ...b, land: undefined }, null]) {
    assert.deepEqual(castOf({ ...base, borders: [bad] }), [], JSON.stringify(bad));
  }
  for (const [theirs, ours] of [[0, 0], [1, 2], [2, 1], [2, 2]]) assert.deepEqual([castOf({ ...base, borders: [{ ...b, theirs, ours }] })[0].theirs, castOf({ ...base, borders: [{ ...b, theirs, ours }] })[0].ours], [theirs, ours]);
  assert.deepEqual(castOf({ ...base, borders: [{ ...b, nation: 0, land: ['0,0'] }] }).map(a => [a.id, a.evidence.provinces]), [['border:0', 1]]);

  const t = { p: 2, q: 0, tile: 12, bell: 40, age: 1, own: 1, faction: 3, host: '9', winner: 2 };
  const [trace] = castOf({ ...base, sight: () => 0, traces: [t] });
  assert.deepEqual(trace, { id: 'trace:2,0,12', kind: 'trace', own: true, faction: null, place: { p: 2, q: 0, tile: 12 }, bell: 40, age: 1, evidence: { record: 'ClashInputs', p: 2, q: 0, bell: 40 } });
  assert.deepEqual(Object.keys(trace), [...TRACE_FIELDS], 'exactly the listed fields: no nation, no host');
  assert.equal(castOf({ ...base, traces: [{ ...t, own: undefined }] })[0].own, false);
  // what makes no trace: a place, a turn or an age that is no whole number, a tile that is none of the province's, an age before the fight
  for (const bad of [{ ...t, p: 2.5 }, { ...t, q: null }, { ...t, tile: '12' }, { ...t, bell: undefined }, { ...t, age: 0.5 }, { ...t, tile: -1 }, { ...t, tile: 61 }, { ...t, age: -1 }, null]) {
    assert.deepEqual(castOf({ ...base, traces: [bad] }), [], JSON.stringify(bad));
  }
  assert.deepEqual(castOf({ ...base, traces: [{ ...t, tile: 0, age: 0 }, { ...t, tile: 60 }] }).map(a => [a.id, a.age]), [['trace:2,0,0', 0], ['trace:2,0,60', 1]]);
});

test('a caravan and a threat at the gates, whole', () => {
  const hexes = [{ q: 0, r: 0, x: 1 }, { q: 1, r: 0 }, { q: 2, r: 0 }, { q: 3, r: 0 }, { q: 4, r: 0 }], cargo = [0, 0, 0, 200, 0, 0, 0, 0];
  const c = { key: '77:3', ownerTag: 77n, seq: 3, own: 1, faction: 0, cargo, hexes, secs: [180, 360, 540, 720], depart: 1000, arriveTs: 1720, arriveBell: 3, to: { p: 2, q: 0, tile: 7, kind: 'village', site: 3, name: 'x' } };
  const [cart] = castOf({ now: 1270, bell: 1, genesisTs: 400, carts: [c] });
  assert.deepEqual(cart, { id: 'cart:77:3', kind: 'cart', own: true, faction: 0, cargo: [0, 0, 0, 200, 0, 0, 0, 0], hexes: [{ q: 0, r: 0 }, { q: 1, r: 0 }, { q: 2, r: 0 }, { q: 3, r: 0 }, { q: 4, r: 0 }], k: 1, f: 0.5,
    marks: [{ bell: 2, k: 3, f: 1 / 3 }], arriveBell: 3, to: { p: 2, q: 0, tile: 7, kind: 'village', site: 3 }, evidence: { record: 'caravans.json', ownerTag: '77', seq: 3, arriveTs: 1720 } });
  assert.notEqual(cart.cargo, cargo, 'the actor keeps its own list');
  // a record that says less; and the turns along the road are counted from the world's first second (0 where it is not said)
  const [bare] = castOf({ now: 1270, bell: 1, carts: [{ key: '78:1', ownerTag: '78', seq: 1, hexes, secs: [180, 360, 540, 720], depart: 1000, arriveTs: 1720, to: { p: 2, q: 0, tile: 44 } }] });
  assert.deepEqual(bare, { id: 'cart:78:1', kind: 'cart', own: false, faction: null, cargo: [], hexes: cart.hexes, k: 1, f: 0.5,
    marks: [{ bell: 2, k: 1, f: 20 / 180 }], arriveBell: null, to: { p: 2, q: 0, tile: 44, kind: null, site: null }, evidence: { record: 'caravans.json', ownerTag: '78', seq: 1, arriveTs: 1720 } });
  // a site that is no whole number is no site
  assert.equal(castOf({ now: 1270, bell: 1, carts: [{ ...c, to: { ...c.to, site: '3' } }] })[0].to.site, null);

  const threat = { ...village, stances: true, by: [{ faction: 5, troops: 400, x: 930, y: -360, host: '9', dest: 1 }, { faction: 2, x: 850, y: -300 }] };
  assert.deepEqual(castOf({ ...base, viewerFaction: 0, threats: [threat] }), [
    { id: 'threat:2,0,3', kind: 'threat', own: true, faction: 0, place: { p: 2, q: 0, site: 3, tile: 7 }, factions: [2, 5], troops: 400, at: [{ x: 930, y: -360, faction: 5, troops: 400 }, { x: 850, y: -300, faction: 2, troops: undefined }], evidence: { record: 'Province.entries+nations.json', hosts: 2 } },
  ]);
  // one host at the gates is a threat; the viewer's nation and the village's tile are said only where the facts say them
  assert.deepEqual(castOf({ ...base, threats: [{ p: 2, q: 0, site: 3, by: [{ faction: 4, troops: 100, x: 1, y: 2 }] }] }), [
    { id: 'threat:2,0,3', kind: 'threat', own: true, faction: null, place: { p: 2, q: 0, site: 3, tile: null }, factions: [4], troops: 100, at: [{ x: 1, y: 2, faction: 4, troops: 100 }], evidence: { record: 'Province.entries', hosts: 1 } },
  ]);
  assert.deepEqual(castOf({ ...base, threats: [{ ...village, by: [{ faction: 11, troops: 1 }, { faction: 3, troops: 1 }, { faction: 11, troops: 1 }] }] })[0].factions, [3, 11], 'by number, each once');
});

test('the order of a cast: the viewer\'s own first, then by name — whatever order the facts come in; and the evidence of a cast, whole', () => {
  const hexes = [{ q: 0, r: 0 }, { q: 1, r: 0 }];
  const facts = { ...base,
    departures: [{ host: '900', p: 1, q: 1, tile: 20, faction: 2, troops: 900, arriveBell: BELL + 2 }, { host: '100', p: 1, q: 1, tile: 21, faction: 3, troops: 100, arriveBell: BELL + 1 }],
    standing: [stands('33', 22, { order: 1 }), stands('31', 20, { order: 1 }), stands('32', 21, { order: 1 })],
    marches: [{ host: '7', hexes, arriveBell: BELL + 1 }],
    reserve: { ...village, units: [{ unit: 0, n: 300 }] },
    builds: [{ own: true, ...village, slot: 0, doneAt: NOW + 10 }] };
  const cast = castOf(facts);
  assert.deepEqual(cast.map(a => a.id), ['build:2,0,3:0', 'march:7', 'reserve:2,0,3', 'host:31', 'host:32', 'host:33', 'seal:100', 'seal:900']);
  // (hosts that the facts place alike take their places by their names)
  assert.deepEqual(cast.filter(a => a.kind === 'host').map(a => a.order), [0, 1, 2]);
  assert.deepEqual(evidenceOf(cast.slice(0, 3)), [
    { id: 'build:2,0,3:0', kind: 'build', own: true, place: { p: 2, q: 0, site: 3, tile: 7 }, evidence: { record: 'Holding.queue', slot: 0, doneAt: NOW + 10 } },
    { id: 'march:7', kind: 'march', own: true, place: null, evidence: { record: 'marchbook+Holding.transit', host: '7', arriveBell: BELL + 1 } },
    { id: 'reserve:2,0,3', kind: 'reserve', own: true, place: { p: 2, q: 0, site: 3, tile: 7 }, evidence: { record: 'Holding.reserve' } },
  ]);
});

test('a host that stands, the rest: a place is a province and a tile, whole numbers each; no troops are no troops, and a stamina that is no number is not said', () => {
  for (const bad of [{ q: 0.5 }, { q: undefined }, { p: '2' }, { tile: 20.5 }]) assert.deepEqual(castOf({ ...base, standing: [{ ...stands('38', 20), ...bad }] }), [], JSON.stringify(bad));
  const [a] = castOf({ ...base, standing: [stands('39', 20, { troops: 0, stamina: NaN, unit: 2.5, order: -4 })] });
  assert.deepEqual([a.troops, a.stamina, a.unit, a.order], [0, null, null, 0]);
  assert.equal(castOf({ ...base, standing: [stands('39', 20, { troops: -5 })] })[0].troops, 0);
  // (no troops are 0 troops, to the sign: a record that says −0 is told as 0 — the second check of unit 3a)
  assert.ok(Object.is(castOf({ ...base, standing: [stands('39', 20, { troops: -0 })] })[0].troops, 0));
  assert.equal(castOf({ ...base, standing: [stands('39', 20, { troops: '250' })] })[0].troops, 250);
  assert.equal(castOf({ ...base, standing: [stands('39', 20, { troops: 1 })] })[0].troops, 1);
  // a host whose place in the roster is not said stands first: before one that is said to be second, whatever their names
  assert.deepEqual(castOf({ ...base, standing: [stands('31', 20, { order: 1 }), stands('32', 21, { order: undefined })] }).map(a => [a.id, a.order]), [['host:31', 1], ['host:32', 0]]);
});

test('the public log, the rest: only its own kinds of record are read, a reveal names a whole place, a nation is one of the six, one march a host', () => {
  const depart = (host, arrive, o = {}) => ({ name: 'DEPART', host_id: host, origin_p: 1, origin_q: 1, origin_tile: 20, depart_bell: arrive - 2, arrive_bell: arrive, dep_mass: 900, ...o });
  const reveal = (host, arrive, o = {}) => ({ name: 'REVEAL', p: 2, q: 0, arrive, host_id: host, tile: 12, ...o });
  // records of other kinds that carry the same fields open nothing and tell of nothing
  const others = [{ name: 'CLASH', p: 2, q: 0, arrive: BELL, host_id: 900n, tile: 12 }, { name: 'TRAIN', host_id: 950n, origin_p: 1, origin_q: 1, origin_tile: 20, arrive_bell: BELL, dep_mass: 5 }];
  assert.deepEqual(dueSeals([depart(900n, BELL), ...others], BELL, { factionOf: () => 2 }), [{ host: '900', p: 1, q: 1, tile: 20, faction: 2, troops: 900, arriveBell: BELL, opened: null }]);
  // a reveal that names no whole place opens nothing
  // (what is not there is not 0: a place that is not said is not Province 0, nor tile 0)
  for (const bad of [{ p: 2.5 }, { q: null }, { tile: undefined }, { tile: 'x' }, { p: '' }, { q: false }, { tile: true }]) assert.equal(dueSeals([depart(900n, BELL), reveal(900n, BELL, bad)], BELL, { factionOf: () => 2 })[0].opened, null, JSON.stringify(bad));
  assert.deepEqual(dueSeals([depart(900n, BELL), reveal(900n, BELL, { p: 0, q: 0, tile: 0 })], BELL, { factionOf: () => 2 })[0].opened, { p: 0, q: 0, tile: 0, bell: BELL }, 'Province 0 and tile 0 are places, where they are said');
  assert.deepEqual(dueSeals([depart(900n, BELL), reveal(900n, BELL)], BELL, { factionOf: () => 2 })[0].opened, { p: 2, q: 0, tile: 12, bell: BELL });
  // a nation is one of the six
  for (const f of [0, 5]) assert.equal(dueSeals([depart(900n, BELL)], BELL, { factionOf: () => f }).length, 1, `nation ${f}`);
  for (const f of [-1, 6, 2.5, '2', null, undefined]) assert.deepEqual(dueSeals([depart(900n, BELL)], BELL, { factionOf: () => f }), [], `nation ${f}`);
  assert.deepEqual(dueSeals([depart(900n, BELL)], BELL), [], 'with nobody to say whose a host is, none is told');
  // one march a host: the first the log holds among those of these turns
  assert.deepEqual(dueSeals([depart(905n, BELL - 1), depart(905n, BELL)], BELL, { factionOf: () => 2 }).map(d => [d.host, d.arriveBell]), [['905', BELL - 1]]);
  // a record without its size is a march of no known size; two turns back are kept where it is not said how many
  assert.equal(dueSeals([depart(906n, BELL, { dep_mass: undefined })], BELL, { factionOf: () => 2 })[0].troops, 0);
  assert.deepEqual(dueSeals([depart(907n, BELL - 2), depart(908n, BELL - 3)], BELL, { factionOf: () => 2 }).map(d => d.host), ['907']);
  assert.deepEqual(dueSeals([depart(907n, BELL - 2)], BELL, { factionOf: () => 2, back: 0 }), []);
});

test('a training, the rest: news for a quarter of an hour, whole — and a record a few seconds ahead of the page\'s clock is news too', () => {
  const t = (seq, at) => ({ seq, p: 2, q: 0, site: 3, unit: 1, n: 300, at, more: 'x' });
  assert.deepEqual(newTrainings([t(10, NOW - 30)], { now: NOW }), [{ seq: '10', p: 2, q: 0, site: 3, unit: 1, n: 300 }]);
  const told = at => newTrainings([t(1, at)], { now: NOW }).length;
  assert.deepEqual([NOW - 900, NOW - 901, NOW, NOW + 5, NOW + 6].map(told), [1, 0, 1, 1, 0]);
  assert.equal(newTrainings([t(1, NOW - 100)], { now: NOW, fresh: 60 }).length, 0);
  assert.deepEqual([newTrainings([t(1, 5)]).length, newTrainings([t(1, 6)]).length], [1, 0], 'where the moment is not said it is the world\'s first second');
  assert.deepEqual(newTrainings(), []);
});

test('the same facts give the same cast, own first, and every actor names its record', () => {
  const facts = { ...base,
    builds: [{ own: false, p: 1, q: 1, site: 4, tile: 20, slot: 0, item: 1, share: 0.5, doneAt: NOW + 900, bell: 40 }, { own: true, ...village, slot: 0, item: 0, share: 0.4, doneAt: NOW + 1500 }],
    departures: [{ host: '900', p: 1, q: 1, tile: 20, faction: 2, troops: 900, arriveBell: BELL + 2 }] };
  const a = castOf(facts), b = castOf({ ...structuredClone({ ...facts, sight: null }), sight: SEEN });
  assert.deepEqual(a, b);
  assert.equal(a[0].own, true);
  for (const e of evidenceOf(a)) assert.ok(typeof e.evidence?.record === 'string' && e.evidence.record.length > 0, `${e.id} names a record`);
  assert.deepEqual(castOf(), [], 'no facts, no cast');
});

/** Tiles that are none: nothing, no number, not whole, a number as a word or of another kind, out of the Province's 61. */
const NO_TILE = Object.freeze([null, undefined, NaN, 20.5, '20', 20n, -1, 61, Infinity, {}]);
const named = v => `${typeof v} ${String(v)}`;

test('a thing of another\'s at a place that is no tile of a Province is not in the cast, and the survey is not asked of it — asked without a tile, the map\'s survey answers for the best-seen tile of the whole Province', () => {
  // (the first check of unit 3a. Where living/facts.mjs does not know another village's tile it gives its work
  // `tile: null`: with a survey that says "in sight" of the Province, that scaffold was in the cast — and from afar
  // it was drawn in the Province's middle)
  const others = (place, more = {}) => ({
    builds: [{ own: false, p: 1, q: 1, site: 4, tile: 20, ...place, slot: 0, item: 1, queued: false, share: 0.5, doneAt: NOW + 900, bell: 40 }],
    standing: [{ ...stands('31', 20), p: 1, q: 1, ...place }],
    departures: [{ host: '900', p: 1, q: 1, tile: 20, ...place, faction: 2, troops: 900, arriveBell: BELL + 2 }],
    due: [{ host: '901', p: 1, q: 1, tile: 20, ...place, faction: 2, troops: 900, arriveBell: BELL, opened: null }, { host: '902', p: 1, q: 1, tile: 21, faction: 2, troops: 900, arriveBell: BELL - 1, opened: { p: 2, q: 0, tile: 12, ...place, bell: BELL - 1 } }],
    ...more });
  // (in their places, each of them is there, and the survey was asked of each tile)
  const seen = [], see = (p, q, t) => { seen.push(t); return 3; };
  assert.deepEqual(castOf({ ...base, sight: see, ...others({}) }).map(a => a.id), ['build:1,1,4:0', 'host:31', 'landed:902', 'seal:900', 'seal:901']);
  assert.deepEqual(seen, [20, 20, 20, 20, 12]);
  for (const place of [...NO_TILE.map(tile => ({ tile })), { p: 1.5 }, { p: '1' }, { p: null }, { q: undefined }, { q: NaN }, { q: 1n }]) {
    const asked = [], sight = (p, q, t) => { asked.push([p, q, t]); return 3; }, say = JSON.stringify(Object.entries(place).map(([k, v]) => [k, named(v)]));
    assert.deepEqual(castOf({ ...base, sight, ...others(place) }), [], say);
    assert.deepEqual(asked, [], `${say}: the survey is not asked`);
    // an opening from a place that is none is not told; of a host that arrived on a place that is none, no place is told
    const from = { host: '903', p: 1, q: 1, tile: 20, ...place, faction: 2, troops: 900, arriveBell: BELL, opened: { p: 2, q: 0, tile: 12, bell: BELL } };
    assert.deepEqual([newOpenings({ ...base, sight, due: [from] }, { seen: new Set() }), asked], [[], []], say);
    const to = { host: '904', p: 1, q: 1, tile: 20, faction: 2, troops: 900, arriveBell: BELL, opened: { p: 2, q: 0, tile: 12, ...place, bell: BELL } };
    assert.deepEqual([newOpenings({ ...base, sight, due: [to] }, { seen: new Set() }).map(o => o.to), asked], [[null], [[1, 1, 20]]], say);
  }
  // the first and the last tile of a Province are tiles
  for (const tile of [0, 60]) assert.equal(castOf({ ...base, ...others({ tile }) }).length, 5, `tile ${tile}`);
  // the viewer's own is not asked of at all: its village's work is placed by its site, whatever its tile says
  const asked = [];
  assert.deepEqual(castOf({ ...base, sight: (...at) => { asked.push(at); return 0; }, builds: [{ own: true, ...village, tile: null, slot: 0, doneAt: NOW + 10 }], reserve: { ...village, tile: undefined, units: [{ unit: 0, n: 5 }] }, standing: [stands('21', 9, { faction: 0, own: true })] }).map(a => a.id), ['build:2,0,3:0', 'host:21', 'reserve:2,0,3']);
  assert.deepEqual(asked, []);
});

test('a survey that gives no number of a tile — nothing, a word, a thing — has not seen it: nothing of another\'s is there, and the viewer\'s own is', () => {
  // (the first check of unit 3a: `undefined < 3` is false, and so was "out of sight" — a survey that answered
  // nothing showed everything)
  const facts = { ...base,
    builds: [{ own: false, p: 1, q: 1, site: 4, tile: 20, slot: 0, item: 1, queued: false, share: 0.5, doneAt: NOW + 900, bell: 40 }, { own: true, ...village, slot: 0, item: 0, share: 0.4, doneAt: NOW + 1500 }],
    standing: [stands('31', 20), stands('21', 9, { faction: 0, own: true })],
    departures: [{ host: '900', p: 1, q: 1, tile: 20, faction: 2, troops: 900, arriveBell: BELL + 2 }],
    due: [{ host: '901', p: 1, q: 1, tile: 21, faction: 2, troops: 900, arriveBell: BELL, opened: null }, { host: '902', p: 1, q: 1, tile: 22, faction: 2, troops: 900, arriveBell: BELL - 1, opened: { p: 2, q: 0, tile: 12, bell: BELL - 1 } }] };
  const own = ['build:2,0,3:0', 'host:21'], all = [...own, 'build:1,1,4:0', 'host:31', 'landed:902', 'seal:900', 'seal:901'];
  assert.deepEqual(castOf(facts).map(a => a.id), all, 'a survey that sees every tile: all of them');
  for (const answer of [undefined, null, NaN, '3', 'seen', true, {}, [3], 3n, () => 3]) {
    assert.deepEqual(castOf({ ...facts, sight: () => answer }).map(a => a.id), own, named(answer));
    assert.deepEqual(newOpenings({ ...facts, sight: () => answer }, { seen: new Set() }), [], named(answer));
  }
  // a number is a number: from 3 up it is in sight, below it is not
  for (const [answer, ids] of [[3, all], [4, all], [Infinity, all], [2.999, own], [0, own], [-Infinity, own]]) assert.deepEqual(castOf({ ...facts, sight: () => answer }).map(a => a.id), ids, named(answer));
  // …and one tile's answer is that tile's: a survey that knows a number for one place and none for the rest shows that place alone
  const one = (P, Q, T) => (p, q, tile) => (p === P && q === Q && tile === T ? 3 : undefined);
  assert.deepEqual([one(1, 1, 20), one(1, 1, 21), one(2, 0, 12), one(2, 0, 20)].map(sight => castOf({ ...facts, sight }).map(a => a.id).filter(id => !own.includes(id))), [['build:1,1,4:0', 'seal:900'], ['seal:901'], ['landed:902'], ['host:31']]);
  // with no survey to ask — none handed in, or something that is no survey — nothing is known to be seen, and
  // nothing of another's is shown: the cast of a caller that forgot its survey is the viewer's own, not everyone's
  // (until the first check of unit 3a it was everyone's)
  const { sight: _all, ...unasked } = facts;
  assert.deepEqual([castOf(unasked).map(a => a.id), newOpenings(unasked, { seen: new Set() })], [own, []], 'no survey handed in');
  for (const sight of [null, undefined, 3, 'sight', {}, [SEEN], true]) {
    assert.deepEqual(castOf({ ...facts, sight }).map(a => a.id), own, named(sight));
    assert.deepEqual(newOpenings({ ...facts, sight }, { seen: new Set() }), [], named(sight));
  }
  // (what is not asked of the survey is there all the same: a caravan, a border, a trace — public, or the memory's to judge)
  const open = { carts: [{ key: '77:3', ownerTag: '77', seq: 3, hexes: [{ q: 0, r: 0 }, { q: 1, r: 0 }], secs: [5000], depart: NOW - 1000, arriveTs: NOW + 4000 }], borders: [{ nation: 2, theirs: 0, ours: 1, land: ['1,1'] }], traces: [{ p: 2, q: 0, tile: 12, bell: 40, age: 1 }] };
  assert.deepEqual(castOf({ ...unasked, ...open }).map(a => a.id), [...own, 'border:2', 'cart:77:3', 'trace:2,0,12']);
  // a survey that throws is its caller's to catch: no cast is made of half an answer
  assert.throws(() => castOf({ ...facts, sight: () => { throw new Error('no survey'); } }), /no survey/);
});

test('what a seal, a host that has arrived and an opening carry of their record is plain — one of the six nations or none, a size to the soldier or 0, a turn — and a record the facts carry twice is one actor', () => {
  const d = { host: '900', p: 1, q: 1, tile: 20, faction: 2, troops: 257, arriveBell: BELL + 2 }, opened = { p: 2, q: 0, tile: 12, bell: BELL - 1 };
  const three = more => [castOf({ ...base, departures: [{ ...d, ...more }] })[0], castOf({ ...base, due: [{ ...d, arriveBell: BELL - 1, opened, ...more }] })[0], newOpenings({ ...base, due: [{ ...d, arriveBell: BELL, opened, ...more }] }, { seen: new Set() })[0]];
  assert.deepEqual(three({}).map(a => [a.kind ?? 'opening', a.troops, a.faction]), [['seal', 257, 2], ['landed', 257, 2], ['opening', 257, 2]]);
  // a size is carried to the soldier, whatever it is — and each of the six nations by its number
  for (const troops of [1, 99, 257, 1001, 65_535, 4_000_000_000]) assert.deepEqual(three({ troops }).map(a => a.troops), [troops, troops, troops]);
  for (const faction of [0, 1, 5]) assert.deepEqual(three({ faction }).map(a => a.faction), [faction, faction, faction]);
  // what is no whole number is not carried: a size is 0 then, a nation none — and a nation is one of the six
  // (a thing is no number, also one that would read as one: a list of one number)
  for (const bad of [-5, 12.5, NaN, 'many', '', null, undefined, {}, [1, 2], [2], [257], true, Infinity]) assert.deepEqual(three({ troops: bad, faction: bad }).map(a => [a.troops, a.faction]), [[0, null], [0, null], [0, null]], named(bad));
  for (const faction of [6, 7, 255, -1]) assert.deepEqual(three({ faction }).map(a => a.faction), [null, null, null], `nation ${faction}`);
  // (a number written as text, or as a BigInt, is its number)
  assert.deepEqual(three({ troops: '257', faction: 2n }).map(a => [a.troops, a.faction]), [[257, 2], [257, 2], [257, 2]]);
  // a march on the road arrives in a turn — a whole number, after this one —, or it is no seal
  for (const arriveBell of [BELL + 0.5, BELL + 1.5, 'soon', null, undefined, NaN, {}, BELL, BELL - 1]) assert.deepEqual(castOf({ ...base, departures: [{ ...d, arriveBell }] }), [], named(arriveBell));
  assert.deepEqual([BELL + 1, String(BELL + 3), BigInt(BELL + 9)].map(arriveBell => castOf({ ...base, departures: [{ ...d, arriveBell }] })[0].arriveBell), [BELL + 1, BELL + 3, BELL + 9]);
  // a host that stands carries its nation the same way
  assert.deepEqual([2, 5, 6, -1, 'x', null, {}].map(faction => castOf({ ...base, standing: [stands('31', 20, { faction })] })[0].faction), [2, 5, null, null, null, null, null]);

  // a record the facts carry twice is one actor — the first —, whatever its kind
  const twice = castOf({ ...base,
    departures: [d, { ...d, troops: 999 }],
    standing: [stands('31', 20), stands('31', 21, { troops: 999 })],
    builds: [{ own: true, ...village, slot: 0, item: 0, share: 0.4, doneAt: NOW + 1500 }, { own: true, ...village, slot: 0, item: 5, share: 0.9, doneAt: NOW + 2500 }],
    hosts: [{ id: '11', p: 2, q: 0, tile: 1, unit: 0, troops: 300, faction: 0, forming: true, fromBell: BELL + 1 }, { id: '11', p: 2, q: 0, tile: 2, unit: 0, troops: 999, faction: 0, forming: true, fromBell: BELL + 1 }],
    marches: [{ host: '7', troops: 300, hexes: [{ q: 0, r: 0 }, { q: 1, r: 0 }], arriveBell: BELL + 1 }, { host: '7', troops: 999, hexes: [{ q: 0, r: 0 }, { q: 5, r: 0 }], arriveBell: BELL + 1 }],
    traces: [{ p: 2, q: 0, tile: 12, bell: 40, age: 1 }, { p: 2, q: 0, tile: 12, bell: 41, age: 0 }],
    borders: [{ nation: 2, theirs: 0, ours: 1, land: ['1,1'] }, { nation: 2, theirs: 2, ours: 2, land: ['9,9'] }],
    carts: [{ key: '77:3', ownerTag: '77', seq: 3, hexes: [{ q: 0, r: 0 }, { q: 1, r: 0 }], secs: [5000], depart: NOW - 1000, arriveTs: NOW + 4000 }, { key: '77:3', ownerTag: '78', seq: 3, hexes: [{ q: 0, r: 0 }, { q: 9, r: 0 }], secs: [5000], depart: NOW - 1000, arriveTs: NOW + 4000 }] });
  assert.deepEqual(twice.map(a => a.id), ['build:2,0,3:0', 'forming:11', 'march:7', 'border:2', 'cart:77:3', 'host:31', 'seal:900', 'trace:2,0,12']);
  assert.deepEqual([twice[0].item, twice[1].troops, twice[2].troops, twice[3].theirs, twice[4].evidence.ownerTag, twice[5].place.tile, twice[6].troops, twice[7].bell], [0, 300, 300, 0, '77', 20, 257, 40], 'the first of each');
  // (and a host told twice takes one place in its Province's order)
  assert.deepEqual(castOf({ ...base, standing: [stands('31', 20, { order: 0 }), stands('31', 20, { order: 1 }), stands('32', 21, { order: 2 })] }).map(a => [a.id, a.order]), [['host:31', 0], ['host:32', 1]]);
});

test('the public log, the last of it: a departure that does not say where it left has no place — not Province 0, tile 0 —, and no seal lies anywhere for it; the host it brought lies where its REVEAL record says all the same', () => {
  const depart = (host, arrive, o = {}) => ({ name: 'DEPART', host_id: host, origin_p: 1, origin_q: 1, origin_tile: 20, arrive_bell: arrive, dep_mass: 900, ...o });
  for (const gone of [{ origin_p: null }, { origin_q: undefined }, { origin_tile: null }, { origin_tile: '' }, { origin_p: false }, { origin_tile: 'x' }]) {
    const [due] = dueSeals([depart(900n, BELL, gone)], BELL, { factionOf: () => 2 });
    assert.equal([due.p, due.q, due.tile].filter(Number.isNaN).length, 1, JSON.stringify(gone));
    assert.deepEqual(castOf({ ...base, due: [due] }), [], JSON.stringify(gone));
    assert.deepEqual(newOpenings({ ...base, due: [{ ...due, opened: { p: 2, q: 0, tile: 12, bell: BELL } }] }, { seen: new Set() }), [], JSON.stringify(gone));
  }
  // Province 0 and tile 0 are places, where they are said
  assert.deepEqual(castOf({ ...base, due: dueSeals([depart(900n, BELL, { origin_p: 0, origin_q: 0, origin_tile: 0 })], BELL, { factionOf: () => 2 }) }).map(a => [a.id, a.place]), [['seal:900', { p: 0, q: 0, tile: 0 }]]);
  // opened, the host lies where its REVEAL record says, whatever its departure left unsaid
  const log = [depart(901n, BELL - 1, { origin_tile: null }), { name: 'REVEAL', p: 2, q: 0, arrive: BELL - 1, host_id: 901n, tile: 12 }];
  assert.deepEqual(castOf({ ...base, due: dueSeals(log, BELL, { factionOf: () => 2 }) }).map(a => [a.id, a.place]), [['landed:901', { p: 2, q: 0, tile: 12 }]]);
  // a size that is no whole number, or below nothing, is no known size; a size is carried to the soldier
  for (const dep_mass of [undefined, null, 'x', 12.5, -3, {}]) assert.equal(dueSeals([depart(902n, BELL, { dep_mass })], BELL, { factionOf: () => 2 })[0].troops, 0, named(dep_mass));
  assert.deepEqual([257, 257n, '257'].map(dep_mass => dueSeals([depart(903n, BELL, { dep_mass })], BELL, { factionOf: () => 2 })[0].troops), [257, 257, 257]);
});
