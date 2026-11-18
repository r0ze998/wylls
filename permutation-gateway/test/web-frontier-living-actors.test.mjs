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
  assert.equal(first.worker, true); assert.equal(first.stage, 1); assert.equal(first.left, 1500);
  assert.deepEqual(first.evidence, { record: 'Holding.queue', slot: 0, doneAt: NOW + 1500 });
  assert.equal(second.worker, false); assert.equal(second.share, 0); assert.equal(second.stage, 0);
});

test('the scaffold\'s stages follow the share of the time gone', () => {
  assert.deepEqual([0, 0.24, 0.25, 0.5, 0.75, 0.99, 1, 2, -1].map(buildStage), [0, 0, 1, 2, 3, 3, 3, 3, 0]);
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
