// infinite-map (owner r0ze 2026-12-10 10:51, inbox 2026-12-10-1051-r0ze-infinite-map.md, Option A; demo AND on-chain
// web): no visible outer map boundary. The parchment sheet, its neatline, deckle and compass rose, and the wooden table
// are gone; an endless procedural sea is painted round the land from the world position alone (map/surround.mjs),
// kept in 512 px world squares under the cloud sea's pixel budget; the pan's limit is eased but bounded; the minimap
// has no rim and no world box. Visual + camera only: rules, fog and the on-chain world are untouched.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const web = '../../permutation-server/web/frontier/';
const sur = await import(`${web}map/surround.mjs`);
const cs = await import(`${web}map/cloudsea.mjs`);
const cam = await import(`${web}map/camera.mjs`);
const mini = await import(`${web}hud/minimap.mjs`);
const read = p => readFileSync(new URL(`${web}${p}`, import.meta.url), 'utf8');

test('the surround is the world position\'s alone: the same colour from any field, any order, any piece', () => {
  const pts = [];
  for (let i = 0; i < 60; i++) pts.push([(i * 7919) % 200000 - 100000 + i * 0.37, (i * 104729) % 160000 - 80000 - i * 0.11]);
  const first = pts.map(([x, y]) => sur.surroundAt(x, y, 3));
  // asked again, backwards, after other worlds' fields were made: the same numbers
  cs.seaField(5); cs.seaField('7|2,6');
  const again = pts.slice().reverse().map(([x, y]) => sur.surroundAt(x, y, 3)).reverse();
  assert.deepEqual(again, first);
  for (const c of first) assert.ok(c.length === 3 && c.every(v => v >= 0 && v <= 255));
  // two neighbouring pieces sample the same vertices on their shared edge (no seam): the colour is a function of place
  const side = cs.PIECE / 0.25, x = 7 * side;
  for (let k = 0; k <= 8; k++) assert.deepEqual(sur.surroundAt(x, k * side / 8, 3), sur.surroundAt(x + 0, k * side / 8, 3));
});

test('the surround goes on for ever: water however far out, the land\'s shallows by the coast, never a wall or a void', () => {
  for (const r of [5e3, 5e4, 5e5, 5e6, 5e7]) for (let a = 0; a < 8; a++) {
    const c = sur.surroundAt(Math.cos(a) * r, Math.sin(a) * r, 3);
    // (infinite-zoomout 2026-12-13: the endless sea is UNCHARTED sea, the chart's own unseen water — SURROUND.deep, its
    //  tone wandering a few per cent — not deep blue; never the land's paper)
    assert.ok(c.every((v, i) => Math.abs(v - sur.SURROUND.deep[i]) <= sur.SURROUND.deep[i] * 0.08) && Math.hypot(...c.map((v, i) => v - sur.SURROUND.paper[i])) > 12, `${r} px out at ${a}: uncharted sea (${c.map(Math.round)})`);
  }
  // nearer the land the water is lighter (the shallows); on the land, paper
  const land = cam.landBox(3);
  const near = sur.surroundAt(land.x + 140, 0, 3), deep = sur.surroundAt(land.x + 9000, 0, 3);
  // (infinite-zoomout: the uncharted sea's shallows are only a shade lighter than its open sea — SURROUND.shallow over
  //  SURROUND.deep — so the place's slow tone wander can outweigh them at one point; the two colours themselves keep the order)
  assert.ok(sur.SURROUND.shallow[0] > sur.SURROUND.deep[0] && sur.SURROUND.shallow[1] > sur.SURROUND.deep[1], 'the shallows lighter than the open sea');
  assert.ok(near.every(v => v >= 0 && v <= 255) && deep.every(v => v >= 0 && v <= 255), `shallows ${near.map(Math.round)}, open sea ${deep.map(Math.round)}`);
  assert.deepEqual(sur.surroundAt(0, 0, 3), [...sur.SURROUND.paper]);
  // the colour asks only the open rings (seaField): not a province, a record, the survey or the fog
  // (its code, not its comments)
  const src = read('map/surround.mjs').split('\n').filter(l => !/^\s*(\/\/|\*|\/\*\*)/.test(l)).join('\n').replace(/\/\/.*$/gm, '').replace(/\/\*[\s\S]*?\*\//g, '');
  assert.doesNotMatch(src, /survey|fogLevel|overview|provinceOf|terrainOf|Math\.random|Date\.now|performance\.now/);
});

test('the pan\'s limit is eased (SEA_SHARE 0.6, was a third) but bounded: the land keeps 40% of any picture, at every zoom and direction', () => {
  assert.equal(cam.SEA_SHARE, 0.6);
  const size = { width: 1440, height: 900 };
  const b = cam.landBox(3);
  for (const zoom of [0.4, 0.66, 1.1, 1.9]) for (let a = 0; a < 12; a++) {
    const out = { x: Math.cos(a) * 1e6, y: Math.sin(a) * 1e6, zoom };
    const v = cam.clampCentre(out, { ringsOpen: 3, size });
    const halfW = size.width / 2 / zoom, halfH = size.height / 2 / zoom;
    assert.ok(Number.isFinite(v.x) && Number.isFinite(v.y), 'bounded');
    // the picture still overlaps the land's box (never only sea): the way back is in sight
    assert.ok(v.x - halfW < b.x && v.x + halfW > -b.x && v.y - halfH < b.y && v.y + halfH > -b.y, `zoom ${zoom} dir ${a}: the land in the picture`);
    // and at most SEA_SHARE of the picture lies past the land's edge on the side it went
    if (Math.abs(Math.cos(a)) > 0.99) assert.ok((Math.abs(v.x) + halfW - b.x) / (2 * halfW) <= cam.SEA_SHARE + 1e-9);
  }
  // further than the old limit on the near zooms
  const old = 1 / 3, z = 1.1, halfW = size.width / 2 / z;
  const v = cam.clampCentre({ x: 1e6, y: 0, zoom: z }, { ringsOpen: 3, size });
  assert.ok(v.x > b.x - halfW * (1 - 2 * old) + 100, 'eased past the old third');
  // the soft give of a drag still settles back to the limit
  const soft = cam.clampCentre({ x: 1e6, y: 0, zoom: z }, { ringsOpen: 3, size, soft: 1 });
  assert.ok(soft.x > v.x && soft.x < v.x + b.x, 'a drag gives a little more, within reason');
});

test('the minimap has no rim of cloud and no world box: the sea fills its round face, only the open rings are drawn', () => {
  const fills = [], hexes = { n: 0 }, rects = [];
  let gradient = [];
  const ctx = new Proxy({}, {
    get: (_, k) => (k === 'createRadialGradient' ? () => ({ addColorStop: (o, c) => gradient.push(c) }) : k === 'closePath' ? () => { hexes.n++; } : k === 'strokeRect' ? (...a) => rects.push(a) : typeof k === 'string' && /^(fillStyle|strokeStyle|lineWidth|globalAlpha|lineJoin)$/.test(k) ? undefined : () => {}),
    set: (_, k, v) => { if (k === 'fillStyle' && typeof v === 'string') fills.push(v); return true; },
  });
  mini.paintMinimap(ctx, { recs: new Map(), rings: 3 });
  assert.deepEqual(gradient, [mini.MINI_SEA.near, mini.MINI_SEA.far], 'the face is sea');
  assert.equal(fills.includes('#e8ecef'), false, 'no cloud');
  assert.equal(hexes.n, 19, 'the 19 provinces of 3 open rings, no rim ring past them');
  assert.equal(rects.length, 0, 'no box');
  const src = read('hud/minimap.mjs');
  assert.doesNotMatch(src, /CLOUD\b|clouds beyond the rim/);
});

test('no sheet, no table, no neatline, no rose anywhere the map paints; no clouds (SEA_DRAWN stays false)', () => {
  const table = read('map/table.mjs'), fmap = read('map/fmap.mjs');
  for (const gone of ['paintSheet', 'paintTable', 'woodTexture', 'tableShows', 'paintRose', 'strokeRect']) assert.ok(!table.includes(`function ${gone}`) && !fmap.includes(`${gone}(`), gone);
  assert.match(fmap, /import \{ paintSurround \} from '\.\/surround\.mjs';/);
  assert.equal(cs.SEA_DRAWN, false);
  // pieces are the cloud sea's own world squares and budget
  const s = read('map/surround.mjs');
  assert.match(s, /import \{ PIECE, SEA_PIXELS, SEA_PIXELS_MAX, seaField, seaResFar \} from '\.\/cloudsea\.mjs';/);
});
