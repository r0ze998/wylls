// The big building sprites (village-bld-art, owner r0ze 2026-12-08 20:15): permutation-server/web/frontier/art/buildings2.
// The manifest is what the page reads to draw them (which file, the cell's anchor, the pixels' box, the effect points):
// this pins that it and the files agree, that the set is complete, and that it stays small. Art only: no page code here.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const DIR = new URL('../../permutation-server/web/frontier/art/buildings2/', import.meta.url);
const M = JSON.parse(readFileSync(new URL('manifest.json', DIR), 'utf8'));
const SIZES = ['@0.5x', '@1x', '@2x'];
const sizeOf = (s, f) => statSync(new URL(`${s}/${f}`, DIR)).size;
const inCell = (box, cell) => box[0] >= 0 && box[1] >= 0 && box[2] <= cell[0] && box[3] <= cell[1] && box[0] < box[2] && box[1] < box[3];
const FX = new Set(['flag', 'smoke', 'light', 'sails', 'timer']);

test('buildings2: every tile building of the rules (items 0-5) has three tiers in two layouts', () => {
  assert.deepEqual(M.kinds, ['farm', 'lumber', 'quarry', 'mine', 'mint', 'library']);
  assert.deepEqual(M.items, { farm: 0, lumber: 1, quarry: 2, mine: 3, mint: 4, library: 5 });
  assert.equal(M.buildings.length, 36);
  for (const kind of M.kinds) for (const tier of [1, 2, 3]) for (const variant of ['a', 'b']) {
    const e = M.buildings.find(b => b.id === `${kind}_${tier}_${variant}`);
    assert.ok(e, `${kind}_${tier}_${variant}`);
    assert.equal(e.kind, kind); assert.equal(e.item, M.items[kind]); assert.equal(e.tier, tier); assert.equal(e.variant, variant);
  }
});

test('buildings2: each sprite is one tile cell with its anchor, a box inside the cell, and its files at three sizes', () => {
  const all = [...M.buildings, ...M.plots, ...M.extras.sprites];
  for (const e of all) {
    assert.deepEqual(e.cell, [88, 104], e.id); assert.deepEqual(e.anchor, [44, 62], e.id);
    assert.ok(inCell(e.box, e.cell), `${e.id} box`); assert.ok(inCell(e.solid, e.cell), `${e.id} solid`);
    // (drawn whole inside its cell: a margin of a pixel on every side, so nothing is cut at the cell's edge)
    assert.ok(e.box[0] > 0 && e.box[1] > 0 && e.box[2] < 88 && e.box[3] < 104, `${e.id} touches its cell's edge`);
    for (const s of SIZES) assert.equal(sizeOf(s, e.file), e.bytes[s], `${e.id} ${s}`);
    for (const f of e.fx) { assert.ok(FX.has(f.kind), `${e.id} fx ${f.kind}`); assert.ok(f.at[0] >= 0 && f.at[0] <= 88 && f.at[1] >= 0 && f.at[1] <= 104, `${e.id} fx point`); }
  }
  // BIG at the normal zoom (the owner's bar): every building covers at least half of its hex's width, also at tier 1
  for (const e of M.buildings) assert.ok(e.solid[2] - e.solid[0] >= 44, `${e.id} is ${e.solid[2] - e.solid[0]} px wide`);
});

test('buildings2: no nation colour is baked in — every building has a pole for the owner\'s pennant', () => {
  for (const e of M.buildings) assert.equal(e.fx.filter(f => f.kind === 'flag').length, 1, e.id);
});

test('buildings2: a higher tier is a larger picture (more structures, taller)', () => {
  const area = e => (e.solid[2] - e.solid[0]) * (e.solid[3] - e.solid[1]);
  for (const kind of M.kinds) for (const variant of ['a', 'b']) {
    const [t1, t2, t3] = [1, 2, 3].map(t => M.buildings.find(b => b.id === `${kind}_${t}_${variant}`));
    assert.ok(area(t3) > area(t1), `${kind} ${variant}: tier 3 ${area(t3)} vs tier 1 ${area(t1)}`);
    // (within 2 px: the lumber camp's height is its wood's, and a tree's height is drawn by lot)
    assert.ok(t3.top >= Math.max(t1.top, t2.top) - 2, `${kind} ${variant}: tier 3 is no lower than the others`);
    assert.ok(t3.fx.length >= t1.fx.length, `${kind} ${variant}: tier 3 has at least tier 1's effect points`);
  }
});

test('buildings2: the windmills turn only as an effect — a still picture, and a base with sail frames for it', () => {
  for (const e of M.buildings) {
    const sails = e.fx.filter(f => f.kind === 'sails');
    if (e.kind === 'farm' && e.tier >= 2) {
      assert.equal(sails.length, 1, e.id); assert.ok(M.sails[sails[0].set], e.id);
      assert.ok(e.base && existsSync(new URL(`@1x/${e.base.file}`, DIR)), `${e.id} base`);
      for (const s of SIZES) assert.equal(sizeOf(s, e.base.file), e.base.bytes[s]);
    } else { assert.equal(sails.length, 0, e.id); assert.equal(e.base, undefined, e.id); }
  }
  for (const set of ['s', 'l']) {
    const S = M.sails[set];
    assert.equal(S.frames.length, 6); assert.deepEqual(S.frames.map(f => f.frame), [0, 1, 2, 3, 4, 5]);
    for (const f of S.frames) { assert.ok(inCell(f.box, S.cell)); assert.ok(S.hub[0] >= f.box[0] && S.hub[0] <= f.box[2] && S.hub[1] >= f.box[1] && S.hub[1] <= f.box[3], `${f.id}: the hub is inside the frame`); }
  }
});

test('buildings2: the village\'s outskirts grow in four stages and leave the village\'s own place empty', () => {
  const G = M.growth;
  assert.deepEqual(G.cell, { w: 176, h: 208, anchor: [88, 124] });
  assert.equal(G.stages.length, 8);
  for (const v of ['a', 'b']) {
    const st = [1, 2, 3, 4].map(n => G.stages.find(e => e.id === `grow_${n}_${v}`));
    assert.deepEqual(st.map(e => e.minBuildings), [1, 3, 5, 7]);
    const area = e => (e.box[2] - e.box[0]) * (e.box[3] - e.box[1]);
    for (let i = 1; i < 4; i++) { assert.ok(area(st[i]) >= area(st[i - 1]), `${v}: stage ${i + 1} is no smaller`); assert.ok(st[i].bytes['@1x'] > st[i - 1].bytes['@1x'], `${v}: stage ${i + 1} has more in it`); }
    // nothing in front of the village: the picture ends above the row a hex radius below the village's ground centre
    for (const e of st) { assert.ok(inCell(e.box, [176, 208]), e.id); assert.ok(e.box[3] <= 124 + 44 * 0.76, `${e.id} reaches ${e.box[3]}`); }
  }
});

test('buildings2: the folder is exactly the manifest\'s files, and small (lazy art: nothing of it is in a bundle)', () => {
  const want = new Set([...M.buildings, ...M.plots, ...M.extras.sprites, ...M.growth.stages].map(e => e.file));
  for (const e of M.buildings) if (e.base) want.add(e.base.file);
  for (const S of Object.values(M.sails)) for (const f of S.frames) want.add(f.file);
  for (const s of SIZES) {
    assert.deepEqual(readdirSync(fileURLToPath(new URL(`${s}/`, DIR))).sort(), [...want].sort(), s);
    assert.equal([...want].reduce((n, f) => n + sizeOf(s, f), 0), M.bytes[s], s);
  }
  assert.ok(M.bytes['@1x'] < 160 * 1024, `@1x ${M.bytes['@1x']}`);
  assert.ok(M.bytes['@2x'] < 360 * 1024, `@2x ${M.bytes['@2x']}`);
  assert.ok(Object.values(M.tileHash).filter(Number.isInteger).every(n => n >= 500 && n <= 599), 'salts 500..599');
});
