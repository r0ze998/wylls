// The living map's cast (permutation-server/web/frontier/living/actors.mjs): one record, one actor; no record, no
// actor; nothing of another nation's march but where it left, how large it was and the turn it arrives.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { castOf, evidenceOf, newTrainings, buildStage, BUILD_STAGES, SEAL_FIELDS, SIGHT } from '../../permutation-server/web/frontier/living/actors.mjs';

const NOW = 1_800_000_000, BELL = 42;
const base = { now: NOW, bell: BELL, turnShare: 0.25 };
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
  assert.deepEqual(castOf({ ...base, builds, sight: () => SIGHT - 1 }), [], 'out of sight: not in the cast');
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
  assert.deepEqual(castOf({ ...base, departures, sight: () => 2 }), []);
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

test('a host that is forming fills its ring through the turn before it stands; a formed host is no actor', () => {
  const hosts = [{ id: '11', p: 2, q: 0, tile: 1, unit: 0, troops: 300, faction: 0, forming: true, fromBell: BELL + 1 }, { id: '12', p: 2, q: 0, tile: 9, unit: 0, troops: 600, faction: 0, forming: false, fromBell: BELL - 5 }];
  const cast = castOf({ ...base, hosts });
  assert.deepEqual(cast.map(a => a.id), ['forming:11']);
  assert.equal(cast[0].share, 0.25); assert.equal(cast[0].turnsLeft, 1);
  assert.equal(castOf({ ...base, turnShare: 0.9, hosts })[0].share, 0.9);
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

test('the same facts give the same cast, own first, and every actor names its record', () => {
  const facts = { ...base,
    builds: [{ own: false, p: 1, q: 1, site: 4, tile: 20, slot: 0, item: 1, share: 0.5, doneAt: NOW + 900, bell: 40 }, { own: true, ...village, slot: 0, item: 0, share: 0.4, doneAt: NOW + 1500 }],
    departures: [{ host: '900', p: 1, q: 1, tile: 20, faction: 2, troops: 900, arriveBell: BELL + 2 }] };
  const a = castOf(facts), b = castOf(structuredClone(facts));
  assert.deepEqual(a, b);
  assert.equal(a[0].own, true);
  for (const e of evidenceOf(a)) assert.ok(typeof e.evidence?.record === 'string' && e.evidence.record.length > 0, `${e.id} names a record`);
  assert.deepEqual(castOf(), [], 'no facts, no cast');
});
