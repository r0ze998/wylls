// The hosts of the cast as flags from afar — the rules (permutation-server/web/frontier/living/farflags.mjs): which
// hosts of the cast make a flag, in what order the flags of one tile sit, which carry the map's own mark of how their
// nation stands to the viewer's, where they sit across their tile, and in which row a tile's flags hang.
//
// What these tests hold:
//   - a flag is made of the hosts that are in the cast, and of nothing else: a host that is no actor — one the viewer
//     does not see — changes no flag, no count and no order;
//   - one flag for the hosts of one nation on one tile, the viewer's own apart, those that do not stand yet apart;
//   - the flags of one tile sit in the roster's order, as the map's own flags of the tile view do;
//   - which flags carry a mark: another's alone, an ally's or a foe's alone, as the relation handed in says it (the
//     relation itself — map/relation.mjs — is the far painter's test's: it loads the page);
//   - where the flags of one tile sit across — a flag with a mark wider at its left, the room after a flag with a
//     count's dot wider — and where a tile's row hangs when it would lie on another's, with numbers written out here
//     (not taken from the part);
//   - the far flag's sizes — and the two colours it is written with — are the ones the map's own flag painter has,
//     read from the map's source as text; the far painter's own source names the same two colours and puts the map's
//     own mark in the flag's pocket; and the map's own pill of a host marks an ally and a foe alone, as here.
// What they do not hold: how a flag is PAINTED (web-frontier-living-afar.test.mjs, which loads the painter and is
// outside the key-free CI job), and how it looks to a person.
// This file loads living/farflags.mjs and living/actors.mjs alone — neither loads the page —, and reads four of the
// page's sources as text: it is one of the tests the key-free CI job runs.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { TILES, castOf } from '../../permutation-server/web/frontier/living/actors.mjs';
import { FLAG, FLAG_MARK, FLAG_ROWS, MARKED, TILES as FLAG_TILES, flagGap, flagTroops, flagWidth, flagsOf, hangFlags, seatsOf, staminaColour } from '../../permutation-server/web/frontier/living/farflags.mjs';

// (a survey that sees every tile: with none handed in, the cast shows nothing of another's — living/actors.mjs)
const base = { now: 25350, bell: 42, turnShare: 0.25, genesisTs: 0, sight: () => 3 };
/** A board of this test's own: a tile's middle from its numbers alone (two tiles a number apart lie 76 px apart, as two hexes side by side do). */
const pointOf = at => ({ x: at.p * 10000 + (at.tile % 10) * 76, y: at.q * 10000 + Math.floor(at.tile / 10) * 66 });
/** A host that stands, as living/facts.mjs lists it. */
const stands = (id, tile, more = {}) => ({ id, p: 2, q: 0, tile, faction: 2, unit: 0, troops: 400, stamina: 90, own: false, ready: false, home: false, garrison: false, forming: false, order: 0, ...more });
const mine = (id, tile, more = {}) => stands(id, tile, { faction: 0, own: true, stamina: 120, troops: 600, ...more });
const row = f => [f.at.tile, f.faction, f.own, f.n, f.troops, f.stamina, f.ready, f.home, f.state, f.i];

test('the far flag has the sizes of the map\'s own flag of the tile view — read from the map\'s source —, and a Province has as many tiles as the cast takes it to have', () => {
  const src = readFileSync(new URL('../../permutation-server/web/frontier/map/sprites.mjs', import.meta.url), 'utf8');
  const flags = src.slice(src.indexOf('  flags(ctx, hosts, zoom) {'), src.indexOf('  /**\n   * The labels of the last tile view painted'));
  assert.ok(flags.length > 500, 'the map\'s flag painter is found');
  // (each line of the map's painter that a size of the far flag is taken from: when the map's flag changes, this
  // fails, and the far flag is to be changed with it)
  for (const [line, what] of [
    [`const k = 1 / zoom, w = ${FLAG.w} * k, h = ${FLAG.h} * k;`, 'its width and height'],
    [`const x = g.cx - w / 2 + i * (w + ${FLAG.gap} * k), y = figures ? g.cy - RADIUS * 0.95 - h : g.cy + ${FLAG.drop} * k;`, 'the gap between two flags of a hex, and its top under the hex\'s middle'],
    [`ctx.roundRect?.(x - ${FLAG.back} * k, y - ${FLAG.back} * k, w + ${2 * FLAG.back} * k, h + ${FLAG.foot} * k, 6 * k); ctx.fillStyle = '#1a1d22'; ctx.fill();`, 'its dark back'],
    ["const fill = FACTION_COLORS[g.f] ?? '#8a8f86';", 'its colour: the nation\'s'],
    // (until the second merge of the main line this file held the face by a text that the map's painter has twice — for
    // the figures and for the number in the dot —, and so did not see the main line change the figures' colour)
    ["const on = NATION_ON[g.f] ?? '#fffaf0';", 'the colour of what is written on it: the nation\'s "on" colour, ivory where no nation is said'],
    [`ctx.fillStyle = on; ctx.font = \`700 \${${FLAG.font} * k}px system-ui, sans-serif\`;`, 'its face, in that colour'],
    ['if (g.arriving) { ctx.setLineDash([3 * k, 2 * k]); ctx.strokeStyle = on; ctx.lineWidth = 1.2 * k; ctx.stroke(); ctx.setLineDash([]); }', 'the dashed rim of one that has arrived and is not decided, in that colour'],
    [`ctx.fillStyle = '#fffaf0'; ctx.font = \`700 \${${FLAG.font} * k}px system-ui, sans-serif\`; ctx.fillText(String(g.n), x + w - 1 * k, y + 1.5 * k);`, 'the number of its hosts, ivory in its dark dot'],
    ['ctx.fillText(`\\u2694${t}`, x + w / 2 - (g.n > 1 ? 5 * k : 0), y + h / 2 + 0.5 * k);', 'its figures and where they are written'],
    [`ctx.fillRect(x, y + h + 1.5 * k, w, ${FLAG.bar} * k);`, 'the stamina\'s bar'],
    ["ctx.fillStyle = g.stamina < 40 ? '#e0533d' : g.stamina < 74 ? '#e0a83d' : '#5fbf6a';", 'the bar\'s colours'],
    ["const t = g.troops <= 0 ? '?' : g.troops >= 1000 ? `${(g.troops / 1000).toFixed(g.troops >= 10000 ? 0 : 1)}k` : String(g.troops);", 'how the troops are said'],
  ]) assert.ok(flags.includes(line), `the map's flag has ${what} as the far flag takes it: ${line}`);
  // (and the far flag's own painter — living/afar.mjs, which this file does not load — takes the same two colours: held
  // here as text, because the test that runs that painter is outside the key-free CI job)
  const afar = readFileSync(new URL('../../permutation-server/web/frontier/living/afar.mjs', import.meta.url), 'utf8');
  for (const [line, what] of [
    ["const colour = FACTION_COLORS[f.faction] ?? '#8a8f86', gold = '#f3d58a';", 'its colour'],
    ["const on = NATION_ON[f.faction] ?? '#fffaf0';", 'the colour of what is written on it'],
    ['g.fillStyle = on; g.font = `700 ${FLAG.font * k}px system-ui, sans-serif`;', 'its face'],
    ['g.strokeStyle = f.own ? gold : on;', 'the dashed rim of one that is not the viewer\'s own'],
  ]) assert.ok(afar.includes(line), `the far flag's painter has ${what} as the map's own flag has it: ${line}`);
  assert.deepEqual({ ...FLAG }, { w: 44, h: 15, gap: 3, drop: 4, home: 12, back: 1.5, foot: 7, bar: 3, font: 12, rim: 1.6, pennon: 12 });
  assert.ok(Object.isFrozen(FLAG) && Object.isFrozen(FLAG_ROWS));
  // the mark another nation's flag carries: the map's own (map/relation.mjs paintRelationBadge), 13 across in a pocket
  // 18 wide at the flag's left, its middle 8 from the flag's left edge; the figures stay in the middle of the map's own
  // flag in it (FARVIEW-2.ja.md 6-2, the picture the owner answered: shots/farview2/mock-trace-shapes.svg). Held here
  // as text, as the colours are
  assert.deepEqual({ ...FLAG_MARK }, { pocket: 18, size: 13, at: 8, afterDot: 10 });
  assert.ok(Object.isFrozen(FLAG_MARK) && Object.isFrozen(MARKED));
  for (const [line, what] of [
    ['if (f.rel) paintRelationBadge(g, f.rel, x + FLAG_MARK.at * k, y + h / 2, FLAG_MARK.size * k, { k });', 'the map\'s own mark in the pocket at its left, half way down'],
    ['g.fillText?.(text, body + wb / 2 - (f.n > 1 ? 5 * k : 0), y + h / 2 + 0.5 * k);', 'its figures in the middle of the map\'s own flag in it, where the map writes them'],
  ]) assert.ok(afar.includes(line), `the far flag's painter has ${what}: ${line}`);
  // (which relations are marked: an ally's and a foe's, as on the map's own pill of a host — its rule, read from the
  // map's source)
  const units = readFileSync(new URL('../../permutation-server/web/frontier/people/units.mjs', import.meta.url), 'utf8');
  assert.ok(units.includes("const RELATION_MARKED = rel => rel === 'ally' || rel === 'hostile';"), 'the map\'s own pill marks an ally and a foe alone');
  assert.deepEqual([...MARKED], ['ally', 'hostile']);
  assert.deepEqual([...FLAG_ROWS], [0, 1, -1, 2, -2, 3, -3], 'its own row first, then one lower, one higher, …, never more than three away');
  // the troops and the stamina's colour, as the map's own flag says them
  assert.deepEqual([0, -5, 1, 950, 999, 1000, 1249, 1250, 9949, 10000, 12499, 12500].map(flagTroops), ['?', '?', '1', '950', '999', '1.0k', '1.2k', '1.3k', '9.9k', '10k', '12k', '13k']);
  assert.deepEqual([0, 39, 39.9, 40, 73, 73.9, 74, 120].map(staminaColour), ['#e0533d', '#e0533d', '#e0533d', '#e0a83d', '#e0a83d', '#e0a83d', '#5fbf6a', '#5fbf6a']);
  // (living/actors.mjs reads no other part: its number of tiles is held to the page's own here)
  const geo = readFileSync(new URL('../../permutation-server/web/frontier/fgeo.mjs', import.meta.url), 'utf8');
  assert.ok(geo.includes(`export const PROVINCE_TILES = ${TILES};`), 'fgeo.mjs PROVINCE_TILES');
});

test('one flag for the hosts of one nation on one tile — the viewer\'s own apart, those that do not stand yet apart —; a host of another player on a village of its own nation has none, nor has one with nothing to count', () => {
  const cast = castOf({ ...base, standing: [
    stands('33', 9, { troops: 200, stamina: 30, order: 0 }),                                       // Cinder, first in the roster
    mine('21', 9, { order: 1 }), mine('22', 9, { troops: 100, stamina: 50, ready: true, order: 3 }), // the viewer's own, two on that tile
    stands('31', 9, { faction: 0, troops: 250, order: 2 }),                                        // the viewer's nation, another player's: a flag of its own
    stands('32', 9, { order: 4 }),                                                                 // Cinder again: with the first
    stands('34', 20, { garrison: true, order: 5 }),                                                // on a village of its own nation: no flag
    mine('23', 7, { home: true, garrison: true, troops: 300, order: 6 }),                          // the viewer's own at home: a flag all the same
    stands('35', 30, { forming: true, troops: 500, order: 7 }),                                    // still forming
    stands('36', 31, { troops: 0, order: 8 }),                                                     // nothing to count
  ] });
  const flags = flagsOf(cast, pointOf);
  assert.deepEqual(flags.map(row), [
    [30, 2, false, 1, 500, 90, false, false, 'forming', 0],
    [7, 0, true, 1, 300, 120, false, true, null, 0],
    [9, 2, false, 2, 600, 30, false, false, null, 0],
    [9, 0, true, 2, 700, 50, true, false, null, 1],
    [9, 0, false, 1, 250, 90, false, false, null, 2],
  ]);
  for (const f of flags) { const c = pointOf(f.at); assert.deepEqual([f.x, f.y, f.tile], [c.x, c.y, `${f.at.p},${f.at.q},${f.at.tile}`], 'at the middle of its tile'); assert.equal('order' in f, false, 'a flag carries no place in a roster'); }
  assert.deepEqual(flags.find(f => f.at.tile === 9 && f.own).hosts, ['host:21', 'host:22']);
  assert.deepEqual(flags.find(f => f.at.tile === 9 && f.faction === 2).hosts.slice().sort(), ['host:32', 'host:33']);
  // the same hosts in another order of the cast give the same flags; each flag has an id of its own
  assert.deepEqual(flagsOf([...cast].reverse(), pointOf).map(f => [f.id, f.i, f.n, f.troops, f.stamina]), flags.map(f => [f.id, f.i, f.n, f.troops, f.stamina]));
  assert.ok(flags.every(f => typeof f.id === 'string') && new Set(flags.map(f => f.id)).size === flags.length, 'an id each');
  // a host that forms and a host that stands, of one nation on one tile: two flags, each with its own troops
  const mixed = flagsOf(castOf({ ...base, standing: [stands('41', 12, { order: 0 }), stands('42', 12, { forming: true, troops: 300, order: 1 }), stands('43', 12, { troops: 150, order: 2 })] }), pointOf);
  assert.deepEqual(mixed.map(row), [[12, 2, false, 2, 550, 90, false, false, null, 0], [12, 2, false, 1, 300, 90, false, false, 'forming', 1]]);
  // a flag of the viewer's own can be ordered when ONE of its hosts can — whichever of them it is
  for (const ready of [[true, false], [false, true]]) assert.equal(flagsOf(castOf({ ...base, standing: [mine('21', 9, { ready: ready[0], order: 0 }), mine('22', 9, { ready: ready[1], order: 1 })] }), pointOf)[0].ready, true, `ready: ${ready}`);
  assert.equal(flagsOf(castOf({ ...base, standing: [mine('21', 9, { order: 0 }), mine('22', 9, { order: 1 })] }), pointOf)[0].ready, false);
  // …and is "at home" when one of them is (the facts say that of each host on the viewer's own village)
  for (const home of [[true, false], [false, true]]) assert.equal(flagsOf(castOf({ ...base, standing: [mine('21', 9, { home: home[0], order: 0 }), mine('22', 9, { home: home[1], order: 1 })] }), pointOf)[0].home, true, `home: ${home}`);
  // the stamina of a flag is the weakest's that a record says; with none said, none
  const tired = flagsOf(castOf({ ...base, standing: [stands('41', 12, { stamina: null }), stands('42', 12, { stamina: 55, order: 1 }), stands('43', 13, { stamina: null, order: 2 })] }), pointOf);
  assert.deepEqual(tired.map(f => [f.at.tile, f.stamina]), [[12, 55], [13, null]]);
  // one troop is a troop to count
  assert.deepEqual(flagsOf(castOf({ ...base, standing: [stands('41', 12, { troops: 1 })] }), pointOf).map(f => [f.at.tile, f.troops]), [[12, 1]]);
  // the viewer's own that are forming, sealed on their destination, or open and waiting: a flag each, of that state —
  // and a march on the road has none: its road is its mark
  const road = [{ q: 0, r: 0 }, { q: 1, r: 0 }, { q: 2, r: 0 }], AT = tile => ({ p: 2, q: 0, tile });
  const waiting = castOf({ ...base,
    hosts: [{ id: '54', p: 2, q: 0, tile: 9, unit: 0, troops: 300, faction: 0, forming: true, fromBell: base.bell + 1 }],
    marches: [
      { host: '52', unit: 0, troops: 300, hexes: road, departBell: base.bell - 2, arriveBell: base.bell, arrived: true, open: false, dest: AT(30), faction: 0 },
      { host: '53', unit: 0, troops: null, hexes: road, departBell: base.bell - 2, arriveBell: base.bell, arrived: true, open: true, stage: 'revealing', dest: AT(31), faction: 0 },
      { host: '51', unit: 0, troops: 300, hexes: road, departBell: base.bell, arriveBell: base.bell + 2, arrived: false, share: 0.4, faction: 0 },
    ] });
  assert.deepEqual(flagsOf(waiting, pointOf).map(f => [f.at.tile, f.state, f.own, f.troops, f.hosts]), [[30, 'sealed', true, 300, ['await:52']], [31, 'waiting', true, 0, ['pending:53']], [9, 'forming', true, 300, ['forming:54']]]);
  // nothing of another's march, seal or arrival: only the viewer's own make such a flag (actors made by hand: the cast makes none)
  assert.deepEqual(flagsOf(waiting.map(a => ({ ...a, own: false })), pointOf), []);
  // a place that is none, a board that has no point for it, a board that fails: no flag, and no error
  assert.deepEqual(flagsOf([], pointOf), []); assert.deepEqual(flagsOf(null, pointOf), []);
  assert.deepEqual(flagsOf(cast, () => null), []); assert.deepEqual(flagsOf(cast, () => ({ x: NaN, y: 0 })), []);
  assert.deepEqual(flagsOf(cast, () => { throw new Error('no board'); }), []); assert.deepEqual(flagsOf(cast), []);
  assert.deepEqual(flagsOf([{ id: 'host:1', kind: 'host', own: true, faction: 0, place: { p: 2, q: 0 }, troops: 5 }, { id: 'host:2', kind: 'host', own: true, faction: 0, troops: 5 }], pointOf), []);
  // a tile that is none — a number outside a Province's tiles —: no flag, of the viewer's own that forms or has
  // arrived too (the board gives the Province's middle for such a number: a flag there would stand on a tile its
  // host is not on); the first and the last tile of a Province are tiles
  assert.equal(FLAG_TILES, TILES);
  const march = (host, tile, more = {}) => ({ host, unit: 0, troops: 300, hexes: [{ q: 0, r: 0 }, { q: 1, r: 0 }], departBell: 40, arriveBell: 42, arrived: true, open: false, dest: { p: 2, q: 0, tile }, faction: 0, ...more });
  const forms = (id, tile) => ({ id, p: 2, q: 0, tile, unit: 0, troops: 300, faction: 0, forming: true, fromBell: 43 });
  const off = castOf({ ...base, hosts: [forms('54', TILES), forms('55', -1)], marches: [march('52', TILES), march('53', 99, { open: true, stage: 'revealing' })] });
  assert.deepEqual(off.map(a => a.kind).sort(), ['await', 'forming', 'forming', 'pending'], 'the cast holds them');
  assert.deepEqual(flagsOf(off, pointOf), []);
  const ends = castOf({ ...base, hosts: [forms('54', 0)], marches: [march('52', TILES - 1), march('53', 0, { open: true, stage: 'revealing' })] });
  assert.deepEqual(flagsOf(ends, pointOf).map(f => [f.at.tile, f.state]).sort(), [[0, 'forming'], [0, 'waiting'], [TILES - 1, 'sealed']]);
  // (two of the viewer's own with no place in a roster on one tile — one that forms, one that has arrived —: in one
  // order whatever the cast's, by the state they are in)
  const seated = list => flagsOf(list, pointOf).map(f => [f.at.tile, f.state, f.i]);
  assert.deepEqual(seated(ends), [[0, 'forming', 0], [0, 'waiting', 1], [TILES - 1, 'sealed', 0]]);
  assert.deepEqual(seated([...ends].reverse()), seated(ends));
  assert.deepEqual(flagsOf([{ id: 'host:1', kind: 'host', own: true, faction: 0, place: { p: 2, q: 0, tile: TILES }, troops: 5 }, { id: 'host:2', kind: 'host', own: true, faction: 0, place: { p: 2, q: 0, tile: -1 }, troops: 5 }], pointOf), [], 'a standing host made by hand with such a number: none either');
  // …nor one whose numbers are not whole, though a board gives a point for them (this test's own does)
  for (const place of [{ p: 2.5, q: 0, tile: 9 }, { p: 2, q: 0.5, tile: 9 }, { p: 2, q: 0, tile: 9.5 }]) {
    assert.ok(Number.isFinite(pointOf(place).x) && Number.isFinite(pointOf(place).y));
    assert.deepEqual(flagsOf([{ id: 'host:1', kind: 'host', own: true, faction: 0, place, troops: 5 }], pointOf), [], JSON.stringify(place));
  }
});

test('the flags of one tile sit in the roster\'s order, as the map\'s own flags of the tile view do — by the first host of each; the viewer\'s own that is in no roster yet sits last', () => {
  const seats = standing => flagsOf(castOf({ ...base, standing }), pointOf).map(f => `${f.own ? 'own' : `n${f.faction}`}:${f.troops}@${f.i}`);
  // (the tile view wrote ⚔200 | ⚔600 for a host of Cinder that is before the viewer's own in the roster: so do the far flags)
  assert.deepEqual(seats([stands('61', 9, { troops: 200, order: 0 }), mine('21', 9, { order: 1 })]), ['n2:200@0', 'own:600@1']);
  assert.deepEqual(seats([stands('61', 9, { troops: 200, order: 1 }), mine('21', 9, { order: 0 })]), ['own:600@0', 'n2:200@1']);
  // three nations: each flag where its FIRST host is in the roster
  assert.deepEqual(seats([stands('61', 9, { faction: 4, order: 0 }), stands('62', 9, { faction: 2, order: 1 }), stands('63', 9, { faction: 4, order: 2, troops: 100 }), stands('64', 9, { faction: 1, order: 3 })]), ['n4:500@0', 'n2:400@1', 'n1:400@2']);
  // hosts with one place in the order (the cast never gives that — it counts the order again —; actors made by hand): the viewer's own first, then by nation
  const tie = viewer => [['host:61', 4, false], ['host:21', viewer, true], ['host:62', 2, false]].map(([id, faction, own]) => ({ id, kind: 'host', own, faction, place: { p: 2, q: 0, tile: 9 }, troops: 100, stamina: null, order: 0, garrison: false, forming: false }));
  assert.deepEqual(flagsOf(tie(0), pointOf).map(f => (f.own ? 'own' : `n${f.faction}`)), ['own', 'n2', 'n4']);
  // (the viewer's own first whatever its nation's number: of nation 3, between Cinder and Fjordal, too)
  assert.deepEqual(flagsOf(tie(3), pointOf).map(f => (f.own ? 'own' : `n${f.faction}`)), ['own', 'n2', 'n4']);
  // the cast counts the order again among the hosts that are actors: a host out of sight leaves no gap, and changes no seat
  const sight = (p, q, tile) => (tile === 40 ? 2 : 3);
  const withHidden = castOf({ ...base, sight, standing: [stands('90', 40, { order: 0 }), stands('61', 9, { troops: 200, order: 1 }), stands('91', 40, { faction: 5, order: 2 }), mine('21', 9, { order: 3 }), stands('92', 40, { order: 4 })] });
  const without = castOf({ ...base, sight, standing: [stands('61', 9, { troops: 200, order: 0 }), mine('21', 9, { order: 1 })] });
  assert.deepEqual(withHidden, without, 'the cast is the same, field for field');
  assert.deepEqual(withHidden.filter(a => a.kind === 'host').map(a => [a.id, a.order]).sort(), [['host:21', 1], ['host:61', 0]]);
  assert.deepEqual(flagsOf(withHidden, pointOf), flagsOf(without, pointOf));
  // the viewer's own that the cast holds with no place in a roster — one that has arrived (sealed, or open and
  // waiting), one that forms —: AFTER the hosts of its tile that have one, as the map's own flags tell an arrival
  // (seen on the sample world, 2026-11-24: ⚔200 | ⚔600 near, for a host of Cinder and the viewer's own that had
  // just arrived on its tile)
  const road = [{ q: 0, r: 0 }, { q: 1, r: 0 }], here = { p: 2, q: 0, tile: 9 };
  const arrived = more => castOf({ ...base, standing: [stands('61', 9, { troops: 200, order: 0 })], marches: [{ host: '53', unit: 0, troops: 600, hexes: road, departBell: base.bell - 2, arriveBell: base.bell, arrived: true, dest: here, faction: 0, ...more }] });
  assert.deepEqual(flagsOf(arrived({ open: true, stage: 'revealing' }), pointOf).map(f => [f.state, f.own, f.troops, f.i]), [[null, false, 200, 0], ['waiting', true, 600, 1]]);
  assert.deepEqual(flagsOf(arrived({ open: false }), pointOf).map(f => [f.state, f.own, f.troops, f.i]), [[null, false, 200, 0], ['sealed', true, 600, 1]]);
  const forming = castOf({ ...base, hosts: [{ id: '54', p: 2, q: 0, tile: 9, unit: 0, troops: 300, faction: 0, forming: true, fromBell: base.bell + 1 }], standing: [stands('61', 9, { order: 0 }), stands('62', 9, { faction: 4, order: 7 })] });
  assert.deepEqual(flagsOf(forming, pointOf).map(f => [f.state, f.own, f.faction, f.i]), [[null, false, 2, 0], [null, false, 4, 1], ['forming', true, 0, 2]]);
});

test('another nation\'s flag carries the mark its relation there gives it — an ally\'s or a foe\'s alone —; the viewer\'s own, and a flag whose relation is none or cannot be asked, carry none', () => {
  // (a relation of this test's own, by nation: the viewer's own nation (0) an ally — the map's rule: a nation is
  // never hostile to itself —, Cinder (2) a foe, Fjordal (4) an ally, nation 1 'neutral', nation 3 nothing, nation 5
  // a relation that fails; a host of no nation 'neutral', as the map's own relationOf says of one)
  const asked = [];
  const relationOf = f => { asked.push(f); if (f.faction === 5) throw new Error('no relations read'); return { 0: 'ally', 1: 'neutral', 2: 'hostile', 3: null, 4: 'ally' }[f.faction] ?? 'neutral'; };
  const cast = castOf({ ...base, standing: [
    mine('21', 9, { order: 0 }), stands('31', 9, { faction: 0, troops: 250, order: 1 }), stands('61', 9, { order: 2 }), stands('62', 9, { order: 3 }),
    stands('41', 3, { faction: 4, order: 4 }), stands('42', 4, { faction: 1, order: 5 }), stands('43', 5, { faction: 3, order: 6 }),
    stands('44', 6, { faction: 5, order: 7 }), stands('45', 7, { faction: null, order: 8 }),
  ] });
  const flags = flagsOf(cast, pointOf, { relationOf });
  assert.deepEqual(flags.map(f => [f.at.tile, f.faction, f.own, f.n, f.rel]), [
    [3, 4, false, 1, 'ally'], [4, 1, false, 1, null], [5, 3, false, 1, null], [6, 5, false, 1, null], [7, null, false, 1, null],
    [9, 0, true, 1, null], [9, 0, false, 1, 'ally'], [9, 2, false, 2, 'hostile'],
  ]);
  // asked of another's flags alone, once each, with its nation and the tile it stands on — a copy: what the relation
  // does with it is not the flag's
  assert.deepEqual(asked.map(f => [f.faction, f.at.p, f.at.q, f.at.tile]), [[4, 2, 0, 3], [1, 2, 0, 4], [3, 2, 0, 5], [5, 2, 0, 6], [null, 2, 0, 7], [0, 2, 0, 9], [2, 2, 0, 9]]);
  asked[0].at.tile = 99;
  assert.equal(flags[0].at.tile, 3);
  // with no relation handed in, none carries a mark; nor where the relation says the viewer's own of another's, or nothing
  for (const how of [{}, { relationOf: null }, { relationOf: () => 'own' }, { relationOf: () => undefined }, { relationOf: () => 'HOSTILE' }]) {
    assert.deepEqual(flagsOf(cast, pointOf, how).map(f => f.rel), Array(8).fill(null), JSON.stringify(Object.keys(how)));
  }
  // the marks change nothing else of a flag: its hosts, counts, troops, state and place in its tile's order
  const plain = flagsOf(cast, pointOf), strip = f => { const { rel, left, body, ...rest } = f; return rest; };
  assert.deepEqual(flags.map(strip), plain.map(strip));
});

test('where the flags of one tile sit across, screen px from the tile\'s middle: the first one\'s own flag centred on the tile — a mark\'s pocket to the left of it —, each next one after the one before and the room after it, wider after a flag with the dot that counts its hosts', () => {
  const f = (rel = null, n = 1) => ({ rel, n });
  // (a flag is 44 wide, 62 with a mark; the room after it is 3, and 10 after a flag of more than one host)
  assert.deepEqual([flagWidth(f()), flagWidth(f('hostile')), flagWidth(f('ally', 3)), flagWidth(null)], [44, 62, 62, 44]);
  assert.deepEqual([flagGap(f()), flagGap(f('ally')), flagGap(f(null, 2)), flagGap(f('hostile', 5)), flagGap(null)], [3, 3, 10, 10, 3]);
  // with no marks and no dots, the map's own: flag i at i × 47 from the first, whose middle is the tile's
  assert.deepEqual(seatsOf([f(), f(), f()]), [{ left: -22, body: -22 }, { left: 25, body: 25 }, { left: 72, body: 72 }]);
  // the viewer's own and a foe's flag of two hosts on one tile (as the far painter's test has tile 9): the foe's flag
  // begins where the map's own second flag would, its own flag in it 18 further right
  assert.deepEqual(seatsOf([f(), f('hostile', 2)]), [{ left: -22, body: -22 }, { left: 25, body: 43 }]);
  // a first flag with a mark grows to the LEFT: its own flag, and its figures, stay over the tile's middle; the next
  // flag after it and the room after its dot
  assert.deepEqual(seatsOf([f('hostile', 2), f()]), [{ left: -40, body: -22 }, { left: 32, body: 32 }]);
  // a later flag's own flag is further right than the map's own by 18 for each flag with a mark from the second to
  // itself, and by 7 for each flag with a dot before it
  const shift = flags => seatsOf(flags).map((s, i) => s.body - (-22 + 47 * i));
  assert.deepEqual(shift([f(), f('hostile', 2), f('ally')]), [0, 18, 43]);
  assert.deepEqual(shift([f('ally'), f(), f('hostile')]), [0, 0, 18]);
  assert.deepEqual(shift([f(null, 3), f(null, 2), f()]), [0, 7, 14]);
  assert.deepEqual(seatsOf([]), []); assert.deepEqual(seatsOf(null), []);
  // the flags of the cast are seated so, tile by tile: each tile's first flag from its own middle
  const relationOf = g => ({ 2: 'hostile', 4: 'ally' })[g.faction] ?? null;
  const cast = castOf({ ...base, standing: [mine('21', 9, { order: 0 }), stands('61', 9, { order: 1 }), stands('62', 9, { order: 2 }), stands('41', 8, { faction: 4, order: 3 }), mine('22', 8, { order: 4 })] });
  assert.deepEqual(flagsOf(cast, pointOf, { relationOf }).map(g => [g.at.tile, g.own ? 'own' : g.rel, g.left, g.body]), [[8, 'ally', -40, -22], [8, 'own', 25, 25], [9, 'own', -22, -22], [9, 'hostile', 25, 43]]);
  assert.deepEqual(flagsOf(cast, pointOf).map(g => [g.at.tile, g.left, g.body]), [[8, -22, -22], [8, 25, 25], [9, -22, -22], [9, 25, 25]]);
});

test('where a tile\'s row of flags hangs: its own row when free; else one row lower, one higher, …; a tile with a flag of the viewer\'s own is placed first; with no row free it keeps its own', () => {
  // (screen px = world px here: k 1. A flag is 44 × 15, its back 1.5 wider all round and 7 more below: a row's room is
  // 47 wide for one flag and 22 high, from 2.5 under the tile's middle; rows are 24 apart)
  const flag = (tile, x, y, more = {}) => ({ id: `flag:${tile}`, tile, x, y, own: false, home: false, ...more });
  const hang = flags => { const { drops, ties } = hangFlags(flags, 1); return { rows: Object.fromEntries([...drops].map(([t, d]) => [t, [d.row, d.y]])), ties }; };
  // alone: its own row, 4 px under the tile's middle; a village of the viewer's own: 12 px under
  assert.deepEqual(hang([flag('a', 0, 0)]), { rows: { a: [0, 4] }, ties: [] });
  assert.deepEqual(hang([flag('a', 0, 0, { own: true, home: true })]), { rows: { a: [0, 12] }, ties: [] });
  // (one flag of a village's tile is the viewer's own at home: the whole row hangs under the village's picture)
  assert.deepEqual(hang([flag('a', 0, 0, { own: true, home: true }), flag('a', 0, 0)]).rows, { a: [0, 12] });
  // two tiles side by side, 40 px apart: the second would lie on the first — it hangs one row lower (4 + 24), tied
  // to its tile: from the tile's middle to the row's top (2.5 + 24)
  assert.deepEqual(hang([flag('a', 0, 0), flag('b', 40, 0)]), { rows: { a: [0, 4], b: [1, 28] }, ties: [{ tile: 'b', x: 40, y: 0, to: 26.5 }] });
  // 47 px apart they touch and do not lie on each other: both keep their own row
  assert.deepEqual(hang([flag('a', 0, 0), flag('b', 47, 0)]).rows, { a: [0, 4], b: [0, 4] });
  assert.deepEqual(hang([flag('a', 0, 0), flag('b', 46.9, 0)]).rows.b[0], 1);
  // a tile lower on the picture by a row's height and more does not lie on it either (22 high from 2.5)
  assert.deepEqual(hang([flag('a', 0, 0), flag('b', 10, 22)]).rows, { a: [0, 4], b: [0, 4] });
  assert.deepEqual(hang([flag('a', 0, 0), flag('b', 10, 21.9)]).rows.b[0], 1);
  // the one higher on the picture is placed first; of two as high, the one farther left
  assert.deepEqual(hang([flag('b', 10, 5), flag('a', 0, 0)]).rows, { a: [0, 4], b: [1, 28] });
  assert.deepEqual(hang([flag('b', 10, 0), flag('a', 0, 0)]).rows, { a: [0, 4], b: [1, 28] });
  // …but a tile with a flag of the viewer's own before any other, wherever it lies: it keeps its row, the other moves
  // (here a row higher: b's row, 5 px lower on the picture, reaches into the row under a's own)
  assert.deepEqual(hang([flag('a', 0, 0), flag('b', 10, 5, { own: true })]).rows, { b: [0, 4], a: [-1, -20] });
  assert.deepEqual(hang([flag('a', 0, 0), flag('b', 10, 5), flag('b', 10, 5, { own: true })]).rows, { b: [0, 4], a: [-1, -20] }, 'one flag of the tile being the viewer\'s own is enough');
  assert.deepEqual(hang([flag('a', 0, 0), flag('b', 10, 5, { own: true }), flag('b', 10, 5)]).rows, { b: [0, 4], a: [-1, -20] }, '…whichever of the tile\'s flags it is');
  assert.deepEqual(hang([flag('a', 0, 0), flag('a', 0, 0, { own: true, home: true })]).rows, { a: [0, 12] }, 'and a village\'s row hangs under its picture whichever of its flags is the one at home');
  assert.deepEqual(hang([flag('a', 0, 0), flag('b', 10, 0, { own: true })]).rows, { b: [0, 4], a: [1, 28] }, 'as high on the picture: the other hangs a row lower');
  // the room of a tile with two flags is two flags and the gap wide (94 from 23.5 left of its middle): a tile 60 to
  // its right lies on it, one 94 to its right does not
  assert.deepEqual(hang([flag('a', 0, 0, { own: true }), flag('a', 0, 0), flag('b', 60, 0)]).rows, { a: [0, 4], b: [1, 28] });
  assert.deepEqual(hang([flag('a', 0, 0, { own: true }), flag('a', 0, 0), flag('b', 94, 0)]).rows, { a: [0, 4], b: [0, 4] });
  // a row that hangs away is remembered where it HANGS: c, a row lower on the picture, would lie on b's hung row
  // and hangs a row lower itself
  assert.deepEqual(hang([flag('a', 0, 0, { own: true }), flag('b', 5, 0), flag('c', 8, 24)]).rows, { a: [0, 4], b: [1, 28], c: [1, 28] });
  // with the row below taken too, one row HIGHER (4 − 24): tied from the tile's middle to that row's foot (2.5 − 24 + 22)
  const up = hang([flag('a', 0, 0, { own: true }), flag('b', 10, 24, { own: true }), flag('c', 5, 0)]);
  assert.deepEqual(up.rows, { a: [0, 4], b: [0, 4], c: [-1, -20] });
  assert.deepEqual(up.ties, [{ tile: 'c', x: 5, y: 0, to: 0.5 }]);
  // then two lower, two higher, three lower, three higher — in that order
  const stack = ys => ys.map((y, i) => flag(`s${i}`, 0, y, { own: true }));
  assert.deepEqual(hang([...stack([0, 24, -24]), flag('c', 5, 0)]).rows.c, [2, 52]);
  assert.deepEqual(hang([...stack([0, 24, -24, 48]), flag('c', 5, 0)]).rows.c, [-2, -44]);
  assert.deepEqual(hang([...stack([0, 24, -24, 48, -48]), flag('c', 5, 0)]).rows.c, [3, 76]);
  assert.deepEqual(hang([...stack([0, 24, -24, 48, -48, 72]), flag('c', 5, 0)]).rows.c, [-3, -68]);
  assert.deepEqual(hang([...stack([0, 24, -24, 48, -48, 72]), flag('c', 5, 0)]).ties, [{ tile: 'c', x: 5, y: 0, to: -47.5 }]);
  // no row free in any of the seven: it stays in its own row, and is tied to nothing
  const full = hang([...stack([0, 24, -24, 48, -48, 72, -72]), flag('c', 5, 0)]);
  assert.deepEqual(full.rows.c, [0, 4]);
  assert.deepEqual(full.ties, []);
  // at another zoom every size is that many world px a screen px (k 2: the same picture twice as large)
  const twice = hangFlags([flag('a', 0, 0), flag('b', 80, 0)], 2);
  assert.deepEqual([...twice.drops], [['a', { y: 8, row: 0 }], ['b', { y: 56, row: 1 }]]);
  assert.deepEqual(twice.ties, [{ tile: 'b', x: 80, y: 0, to: 53 }]);
  // a flag with a mark is 18 wider, at its left: a row's room reaches that much further left (65 wide from 41.5 left
  // of its middle, for one such flag) — a tile 65 to its left touches it, one 64.9 to its left lies on it (and, as
  // high on the picture and farther left, is placed first)
  assert.deepEqual(hang([flag('a', 0, 0, { rel: 'hostile' }), flag('b', -65, 0)]).rows, { a: [0, 4], b: [0, 4] });
  assert.deepEqual(hang([flag('a', 0, 0, { rel: 'hostile' }), flag('b', -64.9, 0)]).rows, { b: [0, 4], a: [1, 28] });
  assert.deepEqual(hang([flag('a', 0, 0, { rel: 'ally' }), flag('b', -64.9, 0)]).ties, [{ tile: 'a', x: 0, y: 0, to: 26.5 }]);
  // …and its room still ends where the flag ends, at its right — the pocket counted in the LAST flag's width (from
  // 41.5 left of its middle to 23.5 right of it): a tile 47 to its right touches it, one 46.9 to its right lies on it
  assert.deepEqual(hang([flag('a', 0, 0, { rel: 'hostile' }), flag('b', 47, 0)]).rows, { a: [0, 4], b: [0, 4] });
  assert.deepEqual(hang([flag('a', 0, 0, { rel: 'hostile' }), flag('b', 46.9, 0)]).rows, { a: [0, 4], b: [1, 28] });
  // …and after a flag with the dot that counts its hosts the room is 10, not 3: a tile's two flags, the first of two
  // hosts, are 101 wide from 23.5 left of its middle — a tile 101 to its right touches the row, one 100.9 lies on it
  assert.deepEqual(hang([flag('a', 0, 0, { own: true, n: 2 }), flag('a', 0, 0), flag('b', 101, 0)]).rows, { a: [0, 4], b: [0, 4] });
  assert.deepEqual(hang([flag('a', 0, 0, { own: true, n: 2 }), flag('a', 0, 0), flag('b', 100.9, 0)]).rows, { a: [0, 4], b: [1, 28] });
  // (the dot of the LAST flag of a row reaches past it, as the map's own does: the row is as wide as its flags)
  assert.deepEqual(hang([flag('a', 0, 0, { own: true }), flag('a', 0, 0, { n: 2 }), flag('b', 94, 0)]).rows, { a: [0, 4], b: [0, 4] });
  // no flags, no zoom: nothing, and no error
  assert.deepEqual(hang([]), { rows: {}, ties: [] }); assert.deepEqual(hang(null), { rows: {}, ties: [] });
  for (const k of [0, -1, NaN, undefined]) { const none = hangFlags([flag('a', 0, 0)], k); assert.deepEqual([[...none.drops], none.ties], [[], []], String(k)); }
});

test('a row of flags keeps clear of the marks of the ground it is handed (a battle\'s trace, a departure, an opened seal) as of another row: it hangs a row lower or higher, tied to its tile — except its own tile\'s mark, which its own row in its own place may lie under', () => {
  // (screen px = world px here: k 1. A row's room for one flag: 47 wide from 23.5 left of its tile's middle, 22 high
  // from 2.5 under it; rows are 24 apart. A mark is a box, world px, and the tile it marks)
  const flag = (tile, x, y, more = {}) => ({ id: `flag:${tile}`, tile, x, y, own: false, home: false, ...more });
  const hang = (flags, blocks, k = 1) => { const { drops, ties } = hangFlags(flags, k, { blocks }); return { rows: Object.fromEntries([...drops].map(([t, d]) => [t, [d.row, d.y]])), ties }; };
  const mark = (x, y, w, h, tile = 'z') => ({ x, y, w, h, tile });
  // another tile's mark under where the row would hang: the row hangs one lower, tied to its tile as for a row
  assert.deepEqual(hang([flag('a', 0, 0)], [mark(10, 10, 8, 8)]), { rows: { a: [1, 28] }, ties: [{ tile: 'a', x: 0, y: 0, to: 26.5 }] });
  // the viewer's own row too: it is placed first among the rows, but not before the marks
  assert.deepEqual(hang([flag('a', 0, 0, { own: true })], [mark(10, 10, 8, 8)]).rows, { a: [1, 28] });
  // a mark that touches the row's room and does not reach into it is none for it: at its right edge, under its foot,
  // over its top (a battle's trace over the tile's middle — its box from 18.2 over the middle to 2.2 under — is so)
  for (const m of [mark(23.5, 10, 8, 8), mark(-31.5, 10, 8, 8), mark(-5, 24.5, 8, 8), mark(-5, -10, 8, 12.5), mark(-10.2, -18.2, 20.4, 20.4)]) assert.deepEqual(hang([flag('a', 0, 0)], [m]).rows, { a: [0, 4] }, JSON.stringify(m));
  assert.deepEqual(hang([flag('a', 0, 0)], [mark(23.4, 10, 8, 8)]).rows.a[0], 1);
  // the tile's OWN mark does not move its row from its own place: an opened seal on the tile's middle (its box from
  // 11.6 over to 11.6 under it) lies under the row — the flags of a tile hang under its middle by the map's own rule —;
  // the same box of another tile, or of no tile said, moves it
  const seal = (tile = 'a') => mark(-11.6, -11.6, 23.2, 23.2, tile);
  assert.deepEqual(hang([flag('a', 0, 0)], [seal()]), { rows: { a: [0, 4] }, ties: [] });
  assert.deepEqual(hang([flag('a', 0, 0)], [seal('b')]).rows, { a: [1, 28] });
  assert.deepEqual(hang([flag('a', 0, 0)], [seal(null)]).rows, { a: [1, 28] });
  assert.deepEqual(hang([flag('a', 0, 0)], [{ x: -11.6, y: -11.6, w: 23.2, h: 23.2 }]).rows, { a: [1, 28] }, 'a mark that says no tile marks none');
  // …but a row of the tile that hangs AWAY keeps clear of its own tile's mark as of any: a's own place and the row
  // below are taken (b, c: the viewer's own, placed first); the row above would lie on a's own trace (from 18 over its
  // middle to 2 under): it hangs two lower — without that mark it would have hung one higher
  const crowd = [flag('b', 10, 0, { own: true }), flag('c', 10, 24, { own: true }), flag('a', 0, 0)];
  assert.deepEqual(hang(crowd, []).rows.a, [-1, -20]);
  assert.deepEqual(hang(crowd, [mark(-5, -18, 10, 20, 'a')]).rows.a, [2, 52]);
  assert.deepEqual(hang(crowd, [mark(-5, -18, 10, 20, 'a')]).ties.find(t => t.tile === 'a'), { tile: 'a', x: 0, y: 0, to: 50.5 });
  // a row keeps clear of the marks and of the rows placed before it together: here its own place and the row below
  // hold another tile's marks, the row above another tile's row — two lower
  assert.deepEqual(hang([flag('b', 0, -24, { own: true }), flag('a', 0, 0)], [mark(0, 10, 4, 4), mark(0, 34, 4, 4)]).rows, { b: [0, 4], a: [2, 52] });
  // no row free of the marks in any of the seven: it stays in its own place, tied to nothing (as in a crowd of rows)
  const wall = hang([flag('a', 0, 0)], [mark(-5, -100, 10, 220)]);
  assert.deepEqual(wall, { rows: { a: [0, 4] }, ties: [] });
  // a mark is world px: at k 2 the row's room is twice as large (from 5 under the middle, 44 high) and the marks are
  // not — one 50 under the middle lies under it no more, one 48 under does
  assert.deepEqual(hang([flag('a', 0, 0)], [mark(0, 50, 4, 4)], 2).rows, { a: [0, 8] });
  assert.deepEqual(hang([flag('a', 0, 0)], [mark(0, 48, 4, 4)], 2).rows, { a: [1, 56] });
  // no marks — none handed, an empty list, marks of no numbers — hangs every row as without them
  const scene = [flag('a', 0, 0, { own: true }), flag('b', 5, 0), flag('c', 8, 24)], plain = hangFlags(scene, 1);
  for (const blocks of [undefined, null, [], [null, {}, { x: 1, y: 2 }, { x: NaN, y: 0, w: 4, h: 4 }, { x: 0, y: 0, w: Infinity, h: 4 }, { x: 0, y: 0, w: 4, h: Infinity }]]) {
    const { drops, ties } = hangFlags(scene, 1, { blocks });
    assert.deepEqual([[...drops], ties], [[...plain.drops], plain.ties], String(blocks && JSON.stringify(blocks)));
  }
  assert.deepEqual([...hangFlags(scene, 1, undefined).drops], [...plain.drops]);
});

test('from the cast to the flags on a board: the flags of ONE tile stay side by side in one row, tiles that touch do not lie on each other, and every host of the cast that makes a flag is in exactly one — with the marks of a relation as without them', () => {
  // (a relation of this test's own: Cinder (2) a foe, Fjordal (4) an ally)
  const marking = g => ({ 2: 'hostile', 4: 'ally' })[g.faction] ?? null;
  for (const relationOf of [null, marking]) for (const zoom of [0.45, 0.42, 0.36, 0.31]) {
    const k = 1 / zoom, how = `zoom ${zoom}${relationOf ? ', marked' : ''}`;
    // a skirmish at the gates: the viewer's own at home (tile 7), its own and Cinder's on tile 6, Fjordal's and Cinder's on tile 8
    const cast = castOf({ ...base, standing: [mine('21', 7, { home: true, garrison: true, order: 0 }), mine('22', 6, { order: 1 }), stands('61', 6, { order: 2 }), stands('62', 8, { faction: 4, order: 3 }), stands('63', 8, { order: 4 })] });
    const flags = flagsOf(cast, pointOf, { relationOf }), { drops, ties } = hangFlags(flags, k);
    assert.equal(flags.length, 5);
    assert.deepEqual(flags.map(f => f.rel), relationOf ? [null, 'hostile', null, 'ally', 'hostile'] : Array(5).fill(null), how);
    // (each flag's box, from this test's own seats: across its tile the first one's own flag centred on the tile's
    // middle, a mark's pocket of 18 to the left of it, each next one after the one before — 44 wide, 62 with a mark —
    // and the room after it — 3, and 10 after a flag of more than one host —; its dark back 1.5 wider all round and 7
    // more below)
    const next = new Map();
    const boxes = flags.map(f => {
      const w = 44 + (f.rel ? 18 : 0), left = next.has(f.tile) ? next.get(f.tile) : -22 - (f.rel ? 18 : 0);
      next.set(f.tile, left + w + (f.n > 1 ? 10 : 3));
      assert.deepEqual([f.left, f.body], [left, left + (f.rel ? 18 : 0)], `${how}: where ${f.id} sits`);
      return { x: f.x + (left - 1.5) * k, y: f.y + drops.get(f.tile).y - 1.5 * k, w: (w + 3) * k, h: 22 * k };
    });
    const lie = (a, b) => a.x < b.x + b.w - 1e-9 && a.x + a.w > b.x + 1e-9 && a.y < b.y + b.h - 1e-9 && a.y + a.h > b.y + 1e-9;
    for (let i = 0; i < boxes.length; i++) for (let j = i + 1; j < boxes.length; j++) assert.equal(lie(boxes[i], boxes[j]), false, `${how}: flags ${flags[i].id} and ${flags[j].id}`);
    // the two tiles with a flag of the viewer's own first — the one farther left before the other: tile 6 keeps its
    // row, the village (tile 7) hangs one lower —, then tile 8: its own row lies on tile 6's two flags, the row below
    // on the village's, and it hangs one row higher (on this test's board the three lie on one line)
    assert.deepEqual(['2,0,6', '2,0,7', '2,0,8'].map(t => drops.get(t).row), [0, 1, -1], how);
    assert.deepEqual(ties.map(t => t.tile), ['2,0,7', '2,0,8']);
    // every host that makes a flag is in exactly one flag
    assert.deepEqual(flags.flatMap(f => f.hosts).sort(), cast.map(a => a.id).sort());
    // a crowd too thick for the rows a flag is tried in: no flag is dropped and none merged
    const crowd = [1, 7, 2, 8, 0, 6, 3].flatMap((tile, i) => [stands(`8${i}`, tile, { faction: 2, order: 3 * i }), stands(`9${i}`, tile, { faction: 4, order: 3 * i + 1 }), mine(`7${i}`, tile, { order: 3 * i + 2 })]);
    const thick = flagsOf(castOf({ ...base, standing: crowd }), pointOf, { relationOf }), hung = hangFlags(thick, k);
    assert.equal(thick.length, 21);
    assert.deepEqual(thick.flatMap(f => f.hosts).sort(), crowd.map(h => `host:${h.id}`).sort());
    for (const d of hung.drops.values()) assert.ok(Math.abs(d.row) <= 3, 'never more than three rows from its own');
  }
});
