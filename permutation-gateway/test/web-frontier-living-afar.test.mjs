// The living map from afar — the armies (permutation-server/web/frontier/living/afar.mjs, and the hosts that stand as
// living/facts.mjs lists them for it): stepping back past the tile view, a host stays where it stood, as the map's
// own flag of the tile view; the viewer's own march keeps its road; and nothing is told of a host on a tile the
// viewer does not see.
//
// What these tests hold:
//   - the far flag IS the map's flag of the tile view: its sizes are read together with the map's own source;
//   - which hosts have a flag: the viewer's own, wherever they stand; another's only where the viewer sees its tile
//     (the list of living/facts.mjs, and the cast again — web-frontier-living-actors.test.mjs holds the cast's part);
//   - a world with more hosts on unseen tiles paints the very same far pictures, call for call;
//   - a road is drawn of the viewer's own march alone.
// What they do not hold: how a flag LOOKS to a person (its colours are compared as values, its place as numbers),
// and anything of the map's own far marks (map/fmap.mjs, map/sprites.mjs).
// (This file runs the page's own modules: the key-free CI job leaves it out. Run it under the guard:
//   node --import ./permutation-gateway/screens/codex/no-key-node.mjs --test permutation-gateway/test/web-frontier-living-afar.test.mjs)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { BELL_SECS } from '../../permutation-server/web/frontier/clock.mjs';
import { hostId } from '../../permutation-server/web/frontier/faddr.mjs';
import { FACTION_COLORS } from '../../permutation-server/web/frontier/fi18n.mjs';
import { YOURS } from '../../permutation-server/web/frontier/map/chart.mjs';
import { marchTagText } from '../../permutation-server/web/frontier/map/hostmarks.mjs';
import { placePoint } from '../../permutation-server/web/frontier/map/opening.mjs';
import { castOf } from '../../permutation-server/web/frontier/living/actors.mjs';
import { FLAG, farFlags, paintAfar, paintFarFlags, paintFarWords, shareOn } from '../../permutation-server/web/frontier/living/afar.mjs';
import { SEEN_MAX_AGE, readFacts } from '../../permutation-server/web/frontier/living/facts.mjs';
import { marchPoint } from '../../permutation-server/web/frontier/living/paint.mjs';

const fix = v => +Number(v).toFixed(6);
const GOLD = '#f3d58a', BRASS = '#c9a24a';
/**
 * A context that keeps every call with the look it was made under (what it fills and strokes with, the line's width
 * and dashes, the opacity, the face), as a canvas would hold them through `save` and `restore`.
 */
function recorder() {
  const calls = [], stack = [];
  let look = { fillStyle: '', strokeStyle: '', lineWidth: 1, globalAlpha: 1, font: '', dash: [] };
  const own = { calls, measureText: text => ({ width: String(text).length * 7 }), createRadialGradient: () => ({ addColorStop() {} }),
    save() { stack.push({ ...look, dash: [...look.dash] }); }, restore() { if (stack.length) look = stack.pop(); },
    setLineDash(d) { look.dash = [...d]; }, getLineDash: () => [...look.dash] };
  return new Proxy({}, {
    get: (_, k) => (Object.hasOwn(own, k) ? own[k] : Object.hasOwn(look, k) ? look[k] : typeof k === 'string' ? (...a) => { calls.push({ op: k, a, fill: look.fillStyle, stroke: look.strokeStyle, width: look.lineWidth, alpha: look.globalAlpha, font: look.font, dash: [...look.dash] }); } : undefined),
    set: (_, k, v) => { if (Object.hasOwn(look, k)) look[k] = v; return true; },
  });
}
const texts = g => g.calls.filter(c => c.op === 'fillText').map(c => ({ text: c.a[0], x: fix(c.a[1]), y: fix(c.a[2]) }));
/** Every stroke made, with the colour, the width in screen px at `zoom`, and whether the line was dashed. */
const strokes = (g, zoom) => g.calls.filter(c => c.op === 'stroke').map(c => ({ colour: c.stroke, width: fix(c.width * zoom), dashed: c.dash.length > 0 }));

const NOW = 42 * BELL_SECS + 150, BELL = 42;
const base = { now: NOW, bell: BELL, turnShare: 0.25, genesisTs: 0 };
const AT = tile => ({ p: 2, q: 0, tile });
/** A host that stands, as living/facts.mjs lists it. */
const stands = (id, tile, more = {}) => ({ id, p: 2, q: 0, tile, faction: 2, unit: 0, troops: 400, stamina: 90, own: false, ready: false, home: false, garrison: false, forming: false, order: 3, ...more });
const mine = (id, tile, more = {}) => stands(id, tile, { faction: 0, own: true, order: -1, stamina: 120, troops: 600, ...more });

test('the far flag is the map\'s own flag of the tile view: its sizes, its face, its place under the tile\'s middle and the colours of its stamina are the ones the map\'s source has', () => {
  const src = readFileSync(new URL('../../permutation-server/web/frontier/map/sprites.mjs', import.meta.url), 'utf8');
  const flags = src.slice(src.indexOf('  flags(ctx, hosts, zoom) {'), src.indexOf('  /**\n   * The labels of the last tile view painted'));
  assert.ok(flags.length > 500, 'the map\'s flag painter is found');
  // (each line of the map's painter that a size of the far flag is taken from: when the map's flag changes, this
  // fails, and the far flag is to be changed with it)
  for (const [line, what] of [
    [`const k = 1 / zoom, w = ${FLAG.w} * k, h = ${FLAG.h} * k;`, 'its width and height'],
    [`const x = g.cx - w / 2 + i * (w + ${FLAG.gap} * k), y = figures ? g.cy - RADIUS * 0.95 - h : g.cy + ${FLAG.drop} * k;`, 'the gap between two flags of a hex, and its top under the hex\'s middle'],
    [`ctx.roundRect?.(x - ${FLAG.back} * k, y - ${FLAG.back} * k, w + ${2 * FLAG.back} * k, h + ${FLAG.foot} * k, 6 * k); ctx.fillStyle = '#1a1d22'; ctx.fill();`, 'its dark back'],
    [`ctx.fillStyle = '#fffaf0'; ctx.font = \`700 \${${FLAG.font} * k}px system-ui, sans-serif\`;`, 'its face'],
    ['ctx.fillText(`\\u2694${t}`, x + w / 2 - (g.n > 1 ? 5 * k : 0), y + h / 2 + 0.5 * k);', 'its figures and where they are written'],
    [`ctx.fillRect(x, y + h + 1.5 * k, w, ${FLAG.bar} * k);`, 'the stamina\'s bar'],
    ["ctx.fillStyle = g.stamina < 40 ? '#e0533d' : g.stamina < 74 ? '#e0a83d' : '#5fbf6a';", 'the bar\'s colours'],
    ["const fill = FACTION_COLORS[g.f] ?? '#8a8f86';", 'the nation\'s colour'],
  ]) assert.ok(flags.includes(line), `the map's flag has ${what} as the far flag takes it: ${line}`);
});

test('one flag for the hosts of one nation on one tile, the viewer\'s own apart; a host of another nation on a village of its own has none; the flags of a tile stand in a stable order', () => {
  const cast = castOf({ ...base, standing: [
    mine('21', 9), mine('22', 9, { troops: 100, stamina: 50, ready: true }),                        // the viewer's own, two on one tile
    stands('31', 9, { faction: 0, troops: 250 }),                                                  // the viewer's nation, another player's: a flag of its own
    stands('32', 9), stands('33', 9, { troops: 200, stamina: 30, order: 1 }),                       // Cinder, two on that tile
    stands('34', 20, { garrison: true }),                                                          // on a village of its own nation: no flag
    mine('23', 7, { home: true, garrison: true, troops: 300 }),                                    // the viewer's own at home: a flag all the same
    stands('35', 30, { forming: true, troops: 500 }),                                              // still forming
    stands('36', 31, { troops: 0 }),                                                               // nothing to count
  ] });
  const flags = farFlags(cast);
  assert.deepEqual(flags.map(f => [f.at.tile, f.faction, f.own, f.n, f.troops, f.stamina, f.ready, f.home, f.state, f.i]), [
    [30, 2, false, 1, 500, 90, false, false, 'forming', 0],
    [7, 0, true, 1, 300, 120, false, true, null, 0],
    [9, 0, true, 2, 700, 50, true, false, null, 0],
    [9, 2, false, 2, 600, 30, false, false, null, 1],
    [9, 0, false, 1, 250, 90, false, false, null, 2],
  ]);
  for (const f of flags) { const c = placePoint(f.at); assert.deepEqual([fix(f.x), fix(f.y)], [fix(c.x), fix(c.y)], 'at the middle of its tile'); assert.equal('order' in f, false); }
  assert.deepEqual(flags.find(f => f.at.tile === 9 && f.own).hosts, ['host:21', 'host:22']);
  // the same hosts in another order of the cast give the same flags
  assert.deepEqual(farFlags([...cast].reverse()).map(f => [f.id, f.i, f.n, f.troops]), flags.map(f => [f.id, f.i, f.n, f.troops]));
  // the viewer's own that are forming, sealed on their destination, or open and waiting: a flag each, of that state
  const road = [{ q: 0, r: 0 }, { q: 1, r: 0 }, { q: 2, r: 0 }];
  const waiting = castOf({ ...base,
    hosts: [{ id: '54', p: 2, q: 0, tile: 9, unit: 0, troops: 300, faction: 0, forming: true, fromBell: BELL + 1 }],
    marches: [
      { host: '52', unit: 0, troops: 300, hexes: road, departBell: BELL - 2, arriveBell: BELL, arrived: true, open: false, dest: AT(30), faction: 0 },
      { host: '53', unit: 0, troops: null, hexes: road, departBell: BELL - 2, arriveBell: BELL, arrived: true, open: true, stage: 'revealing', dest: AT(31), faction: 0 },
      { host: '51', unit: 0, troops: 300, hexes: road, departBell: BELL, arriveBell: BELL + 2, arrived: false, share: 0.4, faction: 0 },
    ] });
  assert.deepEqual(farFlags(waiting).map(f => [f.at.tile, f.state, f.own, f.troops]), [[30, 'sealed', true, 300], [31, 'waiting', true, 0], [9, 'forming', true, 300]], 'and a march on the road has no flag: its road is its mark');
  assert.deepEqual(farFlags([]), []); assert.deepEqual(farFlags(null), []);
});

test('at the middle distance a flag is written where the map\'s own flag stands: its figures at the tile\'s middle across, its top four screen px under it; the viewer\'s own has the gold rim, and the brass pip only when it can be ordered', () => {
  for (const zoom of [0.42, 0.33]) {
    const k = 1 / zoom, c9 = placePoint(AT(9)), c7 = placePoint(AT(7)), c30 = placePoint(AT(30));
    const cast = castOf({ ...base, standing: [mine('21', 9, { ready: true }), stands('32', 9), stands('33', 9, { troops: 1300 }), mine('23', 7, { home: true, garrison: true, troops: 300, stamina: 20 }), stands('35', 30, { forming: true, troops: 12000, stamina: null })] });
    const g = recorder(), drawn = [], taken = [];
    const n = paintFarFlags(g, cast, { zoom, lod: 'province', drawn, pass: { block: (ax, ay, box) => taken.push({ ax: fix(ax), ay: fix(ay), x: fix(box.x), y: fix(box.y), w: fix(box.w), h: fix(box.h) }) } });
    assert.equal(n, 4);
    // (`shift`: a flag of more than one host has its figures five px to the left, for the dot that counts them)
    const w = FLAG.w * k, h = FLAG.h * k, mid = (c, i, drop, shift = 0) => ({ x: fix(c.x - w / 2 + i * (w + FLAG.gap * k) + w / 2 - shift * k), y: fix(c.y + drop * k + h / 2 + 0.5 * k) });
    // (two hosts of Cinder on one tile: their troops together)
    assert.deepEqual(texts(g), [
      { text: '⚔12k', ...mid(c30, 0, FLAG.drop) },
      { text: '⚔300', ...mid(c7, 0, FLAG.home) },
      { text: '⚔600', ...mid(c9, 0, FLAG.drop) },
      { text: '⚔1.7k', ...mid(c9, 1, FLAG.drop, 5) },
      { text: '2', x: fix(c9.x - w / 2 + (w + FLAG.gap * k) + w - k), y: fix(c9.y + FLAG.drop * k + 1.5 * k) },
    ], `zoom ${zoom}`);
    for (const c of g.calls.filter(x => x.op === 'fillText')) assert.equal(c.font, `700 ${FLAG.font * k}px system-ui, sans-serif`);
    // the bodies: each in its nation's colour, on a dark back
    const bodies = g.calls.filter(c => c.op === 'roundRect');
    assert.equal(bodies.length, 8, 'a back and a body for each of four flags');
    const fills = g.calls.filter(c => c.op === 'fill').map(c => c.fill);
    assert.deepEqual(fills.filter(f => f === FACTION_COLORS[0]).length, 2); assert.deepEqual(fills.filter(f => f === FACTION_COLORS[2]).length, 2);
    // rims: the viewer's own two in gold, whole; the forming one pale and dashed; the standing host of another nation none
    assert.deepEqual(strokes(g, zoom), [{ colour: '#fffaf0', width: 1.2, dashed: true }, { colour: GOLD, width: FLAG.rim, dashed: false }, { colour: GOLD, width: FLAG.rim, dashed: false }]);
    // the pip: one, by the flag of the host that can be ordered (the one at home is spent)
    assert.equal(fills.filter(f => f === BRASS).length, 1);
    // the stamina's bar: of each flag whose record says it — a track and what is left, in the colour of how much
    const bars = g.calls.filter(c => c.op === 'fillRect').map(c => ({ w: fix(c.a[2] * zoom), h: fix(c.a[3] * zoom), fill: c.fill }));
    assert.deepEqual(bars, [
      { w: FLAG.w, h: FLAG.bar, fill: 'rgba(255,255,255,.18)' }, { w: fix(FLAG.w * 20 / 120), h: FLAG.bar, fill: '#e0533d' },
      { w: FLAG.w, h: FLAG.bar, fill: 'rgba(255,255,255,.18)' }, { w: FLAG.w, h: FLAG.bar, fill: '#5fbf6a' },
      { w: FLAG.w, h: FLAG.bar, fill: 'rgba(255,255,255,.18)' }, { w: fix(FLAG.w * 90 / 120), h: FLAG.bar, fill: '#5fbf6a' },
    ], 'the forming host, whose stamina no record says, has no bar');
    // what the picture says it drew, and the room each flag takes in the frame's label pass
    assert.deepEqual(drawn.map(d => [d.part, d.form, d.at.tile, d.text, d.own, d.n, d.troops, d.ready, d.state]), [
      ['far:host', 'flag', 30, '⚔12k', false, 1, 12000, false, 'forming'], ['far:host', 'flag', 7, '⚔300', true, 1, 300, false, null],
      ['far:host', 'flag', 9, '⚔600', true, 1, 600, true, null], ['far:host', 'flag', 9, '⚔1.7k', false, 2, 1700, false, null]]);
    assert.deepEqual(taken.map(b => [b.w, b.h]), Array(4).fill([fix((FLAG.w + 2 * FLAG.back) * k), fix((FLAG.h + FLAG.foot) * k)]));
    assert.deepEqual(taken.map(b => [b.ax, b.ay]), [c30, c7, c9, c9].map(c => [fix(c.x), fix(c.y)]), 'each box belongs to its tile\'s middle');
    for (const [i, d] of drawn.entries()) assert.deepEqual([fix(d.x - FLAG.back * k), fix(d.y - FLAG.back * k)], [taken[i].x, taken[i].y]);
  }
});

test('two tiles that lie side by side are closer than a flag is wide: a flag that would lie on another hangs a row lower or higher, under its own tile\'s middle across — no flag lies on a flag, and the viewer\'s own keep their places first', () => {
  // (seen on the sample world, 2026-11-24: the flag of a host at the gates lay on the flag of the hosts in the village)
  const boxesOf = (cast, zoom) => { const taken = [], drawn = []; paintFarFlags(recorder(), cast, { zoom, lod: 'province', drawn, pass: { block: (ax, ay, box) => taken.push({ ...box }) } }); return { taken, drawn }; };
  const lie = (a, b) => a.x < b.x + b.w - 1e-9 && a.x + a.w > b.x + 1e-9 && a.y < b.y + b.h - 1e-9 && a.y + a.h > b.y + 1e-9;
  for (const zoom of [0.45, 0.42, 0.36, 0.31]) {
    const k = 1 / zoom, pitch = (FLAG.h + FLAG.foot + 2) * k;
    // tiles 1 and 7 of a province lie side by side (the sample's scene: a host at the gates, two in the village)
    const pair = boxesOf(castOf({ ...base, standing: [mine('21', 1, { ready: true }), mine('22', 7, { home: true, garrison: true }), mine('23', 7, { home: true, garrison: true, troops: 100 })] }), zoom);
    assert.equal(pair.taken.length, 2);
    assert.equal(lie(pair.taken[0], pair.taken[1]), false, `zoom ${zoom}: the two flags do not lie on each other`);
    const [gate, home] = [pair.drawn.find(d => d.at.tile === 1), pair.drawn.find(d => d.at.tile === 7)];
    assert.equal(gate.row, undefined, 'the first placed keeps its own row');
    assert.equal(home.row, 1, 'the other hangs one row lower');
    assert.equal(fix(home.y), fix(placePoint(AT(7)).y + FLAG.home * k + pitch));
    assert.equal(fix(home.x), fix(placePoint(AT(7)).x - FLAG.w * k / 2), 'and is still under its own tile across');
    // a skirmish at the gates: five flags on three tiles that touch (two nations on two of them) — no two lie on each other
    const skirmish = [mine('21', 7, { home: true, garrison: true }), mine('22', 1), stands('61', 1), stands('62', 8, { faction: 4 }), stands('63', 8)];
    const all = boxesOf(castOf({ ...base, standing: skirmish }), zoom);
    assert.equal(all.taken.length, 5);
    for (let i = 0; i < all.taken.length; i++) for (let j = i + 1; j < all.taken.length; j++) assert.equal(lie(all.taken[i], all.taken[j]), false, `zoom ${zoom}: flags ${i} and ${j}`);
    // the flags of ONE tile stay side by side, in one row — two hosts that met on a tile are read as a pair —: on
    // tile 1 the viewer's own and Cinder's, on tile 8 Cinder's and Fjordal's... each pair a flag's width and the
    // gap apart, at one height, whatever row the tile's flags hang in
    for (const tile of [1, 8]) {
      const [a, b] = all.drawn.filter(d => d.at.tile === tile);
      assert.deepEqual([fix(b.x - a.x), fix(b.y - a.y), a.row, fix(a.x)], [fix((FLAG.w + FLAG.gap) * k), 0, b.row, fix(placePoint(AT(tile)).x - FLAG.w * k / 2)], `zoom ${zoom}, tile ${tile}`);
    }
    // a tile with a flag of the viewer's own is placed before a tile without, and of two such the one higher and
    // farther left first: tile 1 keeps its row, the village (tile 7) hangs one lower, tile 8 — which has none of
    // the viewer's own — two lower
    assert.deepEqual([1, 7, 8].map(tile => all.drawn.find(d => d.at.tile === tile).row ?? 0), [0, 1, 2], `zoom ${zoom}`);
    // a row that hangs away from its tile is tied to it by a thin line, with a dot on the tile: two rows hang away here
    const tied = recorder();
    paintFarFlags(tied, castOf({ ...base, standing: skirmish }), { zoom, lod: 'province' });
    const leads = tied.calls.filter((c, i, all) => c.op === 'stroke' && all[i - 1]?.op === 'lineTo' && all[i - 2]?.op === 'moveTo' && all[i - 3]?.op === 'beginPath' && c.dash.length === 0).map((c, i, list) => ({ width: fix(c.width * zoom) }));
    assert.deepEqual(leads.map(l => l.width), [2.8, 1.2, 2.8, 1.2], 'two thin lines, each dark under pale');
    for (const tile of [7, 8]) { const c = placePoint(AT(tile)); assert.equal(tied.calls.filter(x => x.op === 'arc' && fix(x.a[0]) === fix(c.x) && fix(x.a[1]) === fix(c.y)).length, 2, `a dot on tile ${tile}`); }
    const alone = recorder();
    paintFarFlags(alone, castOf({ ...base, standing: [stands('31', 30)] }), { zoom, lod: 'province' });
    assert.deepEqual(alone.calls.filter(c => c.op === 'lineTo'), [], 'no thin line of a flag in its own row');
    // a village of the viewer's own hangs every flag of its tile under its picture: a host of another nation that
    // stands there with the viewer's own is beside it, not on the village's picture
    const siege = boxesOf(castOf({ ...base, standing: [mine('21', 7, { home: true, garrison: true }), stands('61', 7)] }), zoom).drawn;
    assert.deepEqual(siege.map(d => fix(d.y)), Array(2).fill(fix(placePoint(AT(7)).y + FLAG.home * k)));
    // a crowd too thick for the rows a flag is tried in: every flag is still drawn (none is dropped, none merged) —
    // such a flag stays in its own row, as the map's own flags of the tile view do
    const crowd = [1, 7, 2, 8, 0, 6, 3].flatMap((tile, i) => [stands(`8${i}`, tile, { faction: 2 }), stands(`9${i}`, tile, { faction: 4 }), mine(`7${i}`, tile)]);
    const thick = boxesOf(castOf({ ...base, standing: crowd }), zoom);
    assert.equal(thick.drawn.length, 21);
    assert.deepEqual(thick.drawn.flatMap(d => d.hosts).sort(), castOf({ ...base, standing: crowd }).map(a => a.id).sort());
    for (const d of thick.drawn) assert.ok(d.row === undefined || Math.abs(d.row) <= 3, 'never more than three rows from its own');
    // and a flag that stands alone is never moved
    assert.equal(boxesOf(castOf({ ...base, standing: [stands('31', 30)] }), zoom).drawn[0].row, undefined);
  }
});

test('on the world chart a host is a pennon — no figures, no bar, no pip —, the viewer\'s own rimmed in gold; a host still forming has none', () => {
  const zoom = 0.2, k = 1 / zoom;
  const cast = castOf({ ...base, standing: [mine('21', 9, { ready: true }), stands('32', 9), stands('35', 30, { forming: true })] });
  const g = recorder(), drawn = [];
  assert.equal(paintFarFlags(g, cast, { zoom, lod: 'world', drawn }), 2);
  assert.deepEqual(texts(g), []);
  assert.deepEqual(g.calls.filter(c => c.op === 'fillRect' || c.op === 'roundRect'), []);
  assert.equal(g.calls.filter(c => c.op === 'fill' && c.fill === BRASS).length, 0);
  const c9 = placePoint(AT(9));
  assert.deepEqual(drawn.map(d => [d.part, d.form, d.at.tile, d.own, fix(d.x), fix(d.y)]), [['far:host', 'pennon', 9, true, fix(c9.x), fix(c9.y)], ['far:host', 'pennon', 9, false, fix(c9.x + 7 * k), fix(c9.y)]]);
  // the cloths: each filled in its nation's colour; gold is stroked for the viewer's own alone (its pole and its cloth's rim)
  const fills = g.calls.filter(c => c.op === 'fill').map(c => c.fill);
  assert.equal(fills.filter(f => f === FACTION_COLORS[0]).length, 1); assert.equal(fills.filter(f => f === FACTION_COLORS[2]).length, 1);
  assert.equal(strokes(g, zoom).filter(s => s.colour === GOLD).length, 2);
  // and under the viewer's own alone a gold disc at its foot (the rim round so small a cloth is hardly seen)
  assert.equal(fills.filter(f => f === GOLD).length, 1);
  // nothing is painted without a canvas, or at no zoom
  assert.equal(paintFarFlags(null, cast, { zoom, lod: 'world' }), 0); assert.equal(paintFarFlags(recorder(), cast, { zoom: 0, lod: 'world' }), 0);
});

test('a world with more hosts on tiles the viewer does not see paints the very same far pictures, call for call — flags, pennons, the ground\'s marks', () => {
  const seen = [mine('21', 9), stands('31', 20), stands('32', 20, { faction: 4 }), stands('33', 44)];
  const more = [stands('41', 21), stands('42', 21, { faction: 5, troops: 9000 }), stands('43', 45, { forming: true }), { ...stands('44', 20), p: 3 }, { ...stands('45', 9), q: 1 }];
  for (const level of [0, 1, 2]) {
    const sight = (p, q, tile) => (p === 2 && q === 0 && [9, 20, 44].includes(tile) ? 3 : level);
    const a = castOf({ ...base, sight, standing: seen }), b = castOf({ ...base, sight, standing: [...seen, ...more] });
    for (const [lod, zoom] of [['province', 0.42], ['world', 0.2]]) {
      const ga = recorder(), gb = recorder(), da = [], db = [];
      paintFarFlags(ga, a, { zoom, lod, drawn: da }); paintFarFlags(gb, b, { zoom, lod, drawn: db });
      assert.ok(ga.calls.length > 10, 'something is painted');
      assert.deepEqual(gb.calls, ga.calls, `level ${level}, ${lod}: the label canvas`);
      assert.deepEqual(db, da);
      const ha = recorder(), hb = recorder(), ea = [], eb = [];
      paintAfar(ha, { zoom, lod, still: true }, a, { drawn: ea }); paintAfar(hb, { zoom, lod, still: true }, b, { drawn: eb });
      assert.deepEqual(hb.calls, ha.calls, `level ${level}, ${lod}: the ground`);
      assert.deepEqual(eb, ea);
    }
    // and the hosts that are seen are all there
    const d = []; paintFarFlags(recorder(), b, { zoom: 0.42, lod: 'province', drawn: d });
    assert.deepEqual(d.flatMap(x => x.hosts).sort(), ['host:21', 'host:31', 'host:32', 'host:33']);
  }
});

test('the viewer\'s own march from afar: its road, in ink where it has been and in gold over ink where it still goes, its end ringed, an arrowhead where the map\'s own marker walks — and a road of no one else', () => {
  const road = [{ q: 0, r: 0 }, { q: 1, r: 0 }, { q: 2, r: 0 }, { q: 3, r: -1 }];
  const march = share => ({ host: '51', unit: 0, troops: 300, hexes: road, departBell: BELL - 1, arriveBell: BELL + 2, arrived: false, share, faction: 0 });
  for (const [lod, zoom] of [['province', 0.42], ['world', 0.2]]) {
    for (const share of [0, 0.4, 1]) {
      const cast = castOf({ ...base, marches: [march(share)] }), g = recorder(), drawn = [];
      assert.equal(paintAfar(g, { zoom, lod, still: true }, cast, { drawn }), 1);
      const at = marchPoint(cast[0]);
      assert.deepEqual(drawn.map(d => [d.id, d.part, fix(d.x), fix(d.y)]), [['march:51', 'far:march', fix(at.x), fix(at.y)]], `${lod}, share ${share}: its arrowhead is where the near marker is`);
      const s = strokes(g, zoom);
      assert.ok(s.some(x => x.colour === YOURS.gold), 'the viewer\'s gold');
      assert.equal(s.filter(x => x.colour === YOURS.gold && x.dashed).length, lod === 'province' ? 1 : 0, 'what is ahead is dashed at the middle distance alone');
      // the arrowhead is filled in the nation's colour, once
      assert.equal(g.calls.filter(c => c.op === 'fill').length, 1);
      // the road's end is ringed: two strokes of one circle about the last tile's middle
      const end = placePoint({ p: 0, q: 0, tile: 0 }), last = drawn[0].end;
      assert.ok(Number.isFinite(last.x) && Number.isFinite(last.y) && end);
      assert.equal(g.calls.filter(c => c.op === 'arc' && fix(c.a[0]) === fix(last.x) && fix(c.a[1]) === fix(last.y)).length, 2);
    }
  }
  // the arrowhead moves along the road with the march
  const xs = [0.1, 0.5, 0.9].map(share => { const d = []; paintAfar(recorder(), { zoom: 0.42, lod: 'province', still: true }, castOf({ ...base, marches: [march(share)] }), { drawn: d }); return d[0].share; });
  assert.ok(xs[0] < xs[1] && xs[1] < xs[2], `shares along the road: ${xs}`);
  // a march without a road, one that has arrived, one that is not the viewer's own: no road. (The cast makes no
  // march of another's — the painter is asked all the same, with an actor made by hand)
  for (const cast of [castOf({ ...base, marches: [{ ...march(0.4), hexes: [road[0]] }] }), castOf({ ...base, marches: [{ ...march(1), arrived: true, open: false, dest: AT(30) }] }), [{ ...castOf({ ...base, marches: [march(0.4)] })[0], own: false }]]) {
    const g = recorder(), drawn = [];
    assert.equal(paintAfar(g, { zoom: 0.42, lod: 'province', still: true }, cast, { drawn }), 0);
    assert.deepEqual(g.calls.filter(c => c.op === 'stroke' || c.op === 'fill'), []);
  }
  // and another nation's departure is still a mark at the place it left: no line leaves it
  const seal = castOf({ ...base, departures: [{ host: '900', p: 2, q: 0, tile: 20, faction: 2, troops: 900, arriveBell: BELL + 2 }] }), gs = recorder(), ds = [];
  paintAfar(gs, { zoom: 0.2, lod: 'world', still: true }, seal, { drawn: ds });
  assert.deepEqual(ds.map(d => d.part), ['far:seal']);
  assert.deepEqual(gs.calls.filter(c => c.op === 'lineTo' || c.op === 'moveTo'), [], 'no line');
});

test('how far along a path a point lies: the share of its length at the nearest place of it', () => {
  const path = { pts: [{ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 10, y: 30 }], len: [0, 10, 40], total: 40 };
  assert.equal(shareOn(path, { x: 0, y: 0 }), 0); assert.equal(shareOn(path, { x: 10, y: 30 }), 1);
  assert.equal(shareOn(path, { x: 5, y: 0 }), 0.125); assert.equal(shareOn(path, { x: 10, y: 15 }), 0.625);
  assert.equal(shareOn(path, { x: 12, y: 15 }), 0.625, 'a point beside the path: the nearest place of it');
  assert.equal(shareOn({ pts: [{ x: 0, y: 0 }], len: [0], total: 0 }, { x: 3, y: 3 }), 0);
});

test('the line of the viewer\'s own march from afar is the map\'s own line of the tile view, at the middle distance alone', () => {
  const road = [{ q: 0, r: 0 }, { q: 1, r: 0 }, { q: 2, r: 0 }];
  const cast = castOf({ ...base, marches: [{ host: '51', unit: 0, troops: 300, hexes: road, departBell: BELL, arriveBell: BELL + 2, arrived: false, share: 0.4, faction: 0 }],
    departures: [{ host: '900', p: 2, q: 0, tile: 20, faction: 2, troops: 900, arriveBell: BELL + 2 }], standing: [stands('31', 20)] });
  const g = recorder(), drawn = [];
  assert.equal(paintFarWords(g, cast, { zoom: 0.42, lod: 'province', drawn }), 1);
  assert.deepEqual(texts(g).map(t => t.text), [marchTagText(BELL + 2)]);
  assert.deepEqual(drawn, [{ id: 'march:51', part: 'far:tag', text: marchTagText(BELL + 2) }]);
  const gw = recorder();
  assert.equal(paintFarWords(gw, cast, { zoom: 0.2, lod: 'world' }), 0); assert.deepEqual(gw.calls, []);
  // no line of anything else: a seal and a host of another nation have no words here
  assert.equal(paintFarWords(recorder(), cast.filter(a => a.kind !== 'march'), { zoom: 0.42, lod: 'province' }), 0);
});

// ------------------------------------------------------------------ the list the page's records give (living/facts.mjs)
/** A page's records, as living/facts.mjs reads them: the chain's clock, the Provinces the page holds, the rings' overviews. */
function page({ sight = () => 3, rows = [], own = [], provinces = [], departures = [], chronicle = [] } = {}) {
  const fs = { chain: { now: () => NOW, rate: 1 }, clock: { genesisTs: 0, window: () => BELL_SECS, margin: 60 }, chronicle, overviews: new Map(), provinces: new Map(), holdings: [], marches: [], life: new Map(), s1: null };
  for (const pv of provinces) fs.provinces.set(`${pv.p},${pv.q}`, { bell: pv.bell ?? BELL, province: { p: pv.p, q: pv.q, entries: pv.entries, sites: pv.sites ?? Array(12).fill(-1) } });
  const model = { survey: { levelOf: sight, board: { hosts: rows, marches: [], lead: null, work: null, nowBell: BELL }, ownHosts: new Set(own) }, viewerFaction: 0, s1: null, people: () => ({ departures }) };
  return { fs, model };
}
/** A roster entry, as a decoded Province holds one (troops in thousandths). */
const entry = (id, tile, more = {}) => ({ id, state: 1, tile, faction: 2, unit: 0, troops: 400000, staminaValue: 90, fromBell: 0, ...more });
/** A row of the board's own hosts (map/board.mjs ownHostRows). */
const row = (id, tile, more = {}) => ({ id, p: 2, q: 0, tile, unit: 0, troops: 600, state: 1, standing: true, forming: false, sealed: false, stamina: 120, readyBell: 0, fromBell: 0, home: false, ...more });

test('the hosts that stand, as the page\'s records give them: the viewer\'s own from the board\'s rows, wherever they stand; another\'s from the Provinces the page holds, only on a tile the viewer sees', () => {
  const entries = [entry('31', 20), entry('32', 21, { faction: 4, troops: 1250999 }), entry('21', 9, { faction: 0 }), entry('0', 0, { state: 0, troops: 0 }), entry('33', 22, { state: 3 }), entry('34', 23, { state: 2, fromBell: BELL + 1 }), entry('35', 24, { state: 2, fromBell: BELL }), entry('36', 25, { troops: 999 })];
  const { fs, model } = page({ rows: [row('21', 9, { home: true }), row('22', 30, { standing: false, forming: true, state: 2 }), row('23', 31, { standing: false, sealed: true, state: 3 }), row('24', 32, { stamina: 10 })], provinces: [{ p: 2, q: 0, entries }] });
  const list = readFacts(fs, model).standing;
  assert.deepEqual(list.map(h => [h.id, h.own, h.tile, h.faction, h.troops, h.stamina, h.ready, h.home, h.garrison, h.forming, h.order]), [
    ['21', true, 9, 0, 600, 120, true, true, true, false, -1],
    ['24', true, 32, 0, 600, 10, false, false, false, false, -1],                 // spent: it stands, and cannot be ordered
    ['31', false, 20, 2, 400, 90, false, false, false, false, 0],
    ['32', false, 21, 4, 1250, 90, false, false, false, false, 1],
    ['34', false, 23, 2, 400, 90, false, false, false, true, 5],                  // mustered for the next turn: forming
    ['35', false, 24, 2, 400, 90, false, false, false, false, 6],                 // mustered for this turn: it stands
  ], 'not: an empty place of the roster, a host that has set out, a host with no whole troop, the viewer\'s own a second time, the viewer\'s own that forms or is on the road');
  // out of sight, at each level that is not "in sight", asked of the tile by its province and its number
  for (const level of [0, 1, 2]) {
    const one = page({ sight: (p, q, tile) => (p === 2 && q === 0 && tile === 20 ? level : 3), rows: [row('21', 9)], provinces: [{ p: 2, q: 0, entries }, { p: 3, q: 0, entries: [entry('61', 20)] }, { p: 2, q: 1, entries: [entry('62', 20)] }] });
    assert.deepEqual(readFacts(one.fs, one.model).standing.map(h => h.id), ['21', '32', '34', '35', '61', '62'], `level ${level}: the host on the unseen tile alone is left out`);
    const none = page({ sight: () => level, rows: [row('21', 9)], provinces: [{ p: 2, q: 0, entries }] });
    assert.deepEqual(readFacts(none.fs, none.model).standing.map(h => h.id), ['21'], `level ${level} everywhere: the viewer's own alone`);
  }
  // the viewer's own host is the viewer's own by the board's rows AND by the survey's own list of its hosts: an
  // entry of a roster with such a number is never told as another's
  const known = page({ own: ['31'], provinces: [{ p: 2, q: 0, entries }] });
  assert.deepEqual(readFacts(known.fs, known.model).standing.map(h => [h.id, h.own]), [['32', false], ['21', false], ['34', false], ['35', false]], 'here no row says 21 is the viewer\'s own: it is told as a host of its nation that is seen, in the roster\'s order; 31 is the survey\'s, and is not told as another\'s');
});

test('a host on a village of its own nation is marked so (the map\'s flags leave it to the village\'s plate); a Province read some turns ago tells nothing of now', () => {
  // (the tile of each site, as a decoded Province holds it: a typed array — the page's own. A list is read as well)
  for (const sites of [Uint8Array.from([20, 21, 40, 41, 42, 43, 44, 45, 46, 47, 48, 49]), [20, 21, 40, 41, 42, 43, 44, 45, 46, 47, 48, 49]]) {
    const { fs, model } = page({ provinces: [{ p: 2, q: 0, sites, entries: [entry('31', 20), entry('32', 21), entry('33', 22)] }] });
    // (site 0, on tile 20, is Cinder's; site 1, on tile 21, is Fjordal's — by the rings' overview)
    fs.overviews.set(2, { provinces: [{ p: 2, q: 0, sites: [1, 1, ...Array(10).fill(0)], owners: [2, 5, ...Array(10).fill(255)] }] });
    assert.deepEqual(readFacts(fs, model).standing.map(h => [h.id, h.garrison]), [['31', true], ['32', false], ['33', false]]);
    // the Province's own mirror of a site is read before the overview — as the map's tile model names a village's
    // holder —: a village the overview does not list is Cinder's by its mirror; one that is held by another nation
    // there, or is no village any more (state 0, or 3: taken down), is not the host's own
    const mirrored = held => { const x = page({ provinces: [{ p: 2, q: 0, sites, entries: [entry('31', 20), entry('32', 21)] }] }); x.fs.provinces.get('2,0').province.siteMirror = held; return readFacts(x.fs, x.model).standing.map(h => h.garrison); };
    const none = { state: 0, tier: 0, faction: 6 };
    assert.deepEqual(mirrored([{ state: 1, tier: 2, faction: 2 }, { state: 1, tier: 0, faction: 2 }, ...Array(10).fill(none)]), [true, true]);
    assert.deepEqual(mirrored([{ state: 1, tier: 2, faction: 5 }, { state: 3, tier: 0, faction: 2 }, ...Array(10).fill(none)]), [false, false]);
    assert.deepEqual(mirrored([none, { state: 1, tier: 0, faction: 7 }, ...Array(10).fill(none)]), [false, false]);
  }
  const sites = [20, 21, ...Array(10).fill(-1)];
  // the record's turn: this one and the one before are told; an older one is not (SEEN_MAX_AGE)
  assert.equal(SEEN_MAX_AGE, 1);
  for (const [bell, told] of [[BELL, true], [BELL - 1, true], [BELL - 2, false], [BELL - 40, false], [undefined, true]]) {
    const old = page({ rows: [row('21', 9)], provinces: [{ p: 2, q: 0, entries: [entry('31', 20)] }] });
    old.fs.provinces.get('2,0').bell = bell;
    assert.deepEqual(readFacts(old.fs, old.model).standing.map(h => h.id), told ? ['21', '31'] : ['21'], `a Province of turn ${bell}`);
  }
  // no records at all: no list, and no error
  const bare = page();
  assert.deepEqual(readFacts(bare.fs, bare.model).standing, []);
  bare.fs.provinces.set('9,9', { bell: BELL, province: null }); bare.fs.provinces.set('8,8', null);
  assert.deepEqual(readFacts(bare.fs, bare.model).standing, []);
});

test('a host the public log says has set out no longer stands on the tile it left, whatever its roster still says: its seal is its mark there, not a flag as well', () => {
  // (seen on the sample world, 2026-11-24: a flag and the mark of a departure for one host on one tile)
  // (hosts of the village on site 0 of province (2, 0), which the rings' overview says is Cinder's: a host's number
  // names its village — faddr.mjs —, and the page asks the overviews whose that village is)
  const H = seq => hostId({ p: 2, q: 0, site: 0, gen: 0, seq }).toString();
  const entries = [entry(H(1), 20), entry(H(2), 21), entry(H(3), 22), entry(H(4), 23)];
  const leave = (host, tile, arrive) => ({ record: { name: 'DEPART', host_id: host, origin_p: 2, origin_q: 0, origin_tile: tile, dep_mass: 400000, depart_bell: arrive - 2, arrive_bell: arrive } });
  const cinder = fs => fs.overviews.set(2, { provinces: [{ p: 2, q: 0, sites: [1, ...Array(11).fill(0)], owners: [2, ...Array(11).fill(255)] }] });
  const { fs, model } = page({ provinces: [{ p: 2, q: 0, entries }],
    // 1 is on the road; 2 has arrived this turn, somewhere, sealed (its record is in the public log); 4 left tile 40 — its roster holds it on tile 23, where it arrived
    departures: [{ host: H(1), p: 2, q: 0, tile: 20, faction: 2, troops: 400, arriveBell: BELL + 1 }],
    chronicle: [leave(H(2), 21, BELL), leave(H(4), 40, BELL - 1)] });
  cinder(fs);
  const facts = readFacts(fs, model);
  assert.deepEqual(facts.due.map(d => d.host), [H(2), H(4)], 'the two marches whose turn has come are read from the public log');
  assert.deepEqual(facts.standing.map(h => h.id), [H(3), H(4)], '1 and 2 have set out from the tiles their roster shows them on');
  // their seals are their marks: one actor a host
  const cast = castOf(facts);
  assert.deepEqual(cast.map(a => a.id).sort(), [`host:${H(3)}`, `host:${H(4)}`, `seal:${H(1)}`, `seal:${H(2)}`].sort());
  // without those records each stands, as its roster says
  const calm = page({ provinces: [{ p: 2, q: 0, entries }] });
  cinder(calm.fs);
  assert.deepEqual(readFacts(calm.fs, calm.model).standing.map(h => h.id), [H(1), H(2), H(3), H(4)]);
  // a host whose seal has been opened lies on the tile it arrived on, opened, until the board shows the host itself.
  // From afar the board's hosts are the flags: once the roster holds it there — and the viewer sees that tile —, it
  // is a flag, and no opened seal beside it (seen on the sample world, 2026-11-24: both on one tile)
  const opened = held => {
    const x = page({ provinces: [{ p: 2, q: 0, entries: held ? [entry(H(5), 30)] : [] }], chronicle: [leave(H(5), 40, BELL), { record: { name: 'REVEAL', host_id: H(5), arrive: BELL, p: 2, q: 0, tile: 30 } }] });
    cinder(x.fs);
    return x;
  };
  const before = opened(false), after = opened(true);
  assert.deepEqual(castOf(readFacts(before.fs, before.model)).map(a => a.id), [`landed:${H(5)}`], 'not in the roster yet: its opened seal');
  assert.deepEqual(castOf(readFacts(after.fs, after.model)).map(a => a.id), [`host:${H(5)}`], 'the roster holds it: its flag, and no opened seal as well');
  // (near, the map's own tokens say whether the board shows a host: with tokens that do not name it, the opened seal
  // stays — that is the tile view's rule, unchanged)
  assert.deepEqual(castOf(readFacts(after.fs, after.model, { tokens: [] })).map(a => a.id).sort(), [`host:${H(5)}`, `landed:${H(5)}`].sort());
  assert.deepEqual(castOf(readFacts(after.fs, after.model, { tokens: [{ hosts: [H(5)] }] })).map(a => a.id), [`host:${H(5)}`]);
});

test('from the page\'s records to the far picture: a host added on an unseen tile changes nothing of what is drawn', () => {
  const entries = [entry('31', 20), entry('32', 21, { faction: 4 })], hidden = [entry('41', 40), entry('42', 41, { faction: 5, troops: 9000000 })];
  for (const level of [0, 1, 2]) {
    const sight = (p, q, tile) => (p === 2 && q === 0 && tile < 30 ? 3 : level);
    const a = page({ sight, rows: [row('21', 9)], provinces: [{ p: 2, q: 0, entries }] }), b = page({ sight, rows: [row('21', 9)], provinces: [{ p: 2, q: 0, entries: [...entries, ...hidden] }, { p: 3, q: 0, entries: [entry('43', 5)] }] });
    const ca = castOf(readFacts(a.fs, a.model)), cb = castOf(readFacts(b.fs, b.model));
    assert.deepEqual(cb, ca, `level ${level}: the cast`);
    assert.deepEqual(ca.filter(x => x.kind === 'host').map(x => x.id), ['host:21', 'host:31', 'host:32']);
    for (const [lod, zoom] of [['province', 0.42], ['world', 0.2]]) {
      const ga = recorder(), gb = recorder();
      paintFarFlags(ga, ca, { zoom, lod }); paintFarFlags(gb, cb, { zoom, lod });
      assert.deepEqual(gb.calls, ga.calls, `level ${level}, ${lod}`);
    }
  }
});
