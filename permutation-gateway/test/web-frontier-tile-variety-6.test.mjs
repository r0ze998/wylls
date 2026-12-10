// tile-variety-6 (owner r0ze 2026-12-08 19:59 「タイル、上のデザイン、演出。増やしていこう」, 23:32 「水のタイルもっと」; manager
// 12-10 brief): the rows of reports/tile-variety.md still open — crystal country (Q-TV-11 ★: visual only, the card keeps
// the land's own name), two more beaches per biome and the biome's own coast hills, nobody's exploration marks (cairn,
// lone standing stone, plain survey stakes) and the explorer's lighthouse on the coast only. DECORATION ONLY.
// Held here: the new sprites exist at three sizes; the biome coast pictures a look can name all exist; crystal country and its outcrops are a pure function of (q, r)
// (determinism, against an independent copy of the rule); outcrops lie FLAT (baked into the still ground, under units)
// and only on open land; the marks stand in open-land rosters; the new props' main colours keep the owner's prop rule (dE76 >= 20 from the six nation
// colours, normal vision); the exploration lighthouse stands only on a tile with water beside it.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { CRYSTAL_FIELD, TILE_PROPS, TILE_PROP_BIOME, TILE_PROP_MIX, TILE_PROP_SALT, crystalFieldAt, tilePropsFor } from '../../permutation-server/web/frontier/map/tileprops-scatter.mjs';
import { BIOMES, PICTURES, spriteOf } from '../../permutation-server/web/frontier/map/tilelook.mjs';
import { pathVarietyFromGoal } from '../../permutation-server/web/frontier/map/pathtiles-variety.mjs';
import { DIRECTIONS } from '../../permutation-server/web/frontier/fgeo.mjs';
import { NATION_FILL } from '../../permutation-server/web/frontier/palette.mjs';

const ART = new URL('../../permutation-server/web/frontier/art/', import.meta.url);
const src = f => readFileSync(new URL(f, import.meta.url), 'utf8');
const OUTCROPS = ['outcrop_emerald', 'outcrop_rose', 'outcrop_smoke'];
const MARKS = ['cairn', 'menhir', 'stakes'];
const NEW_PROPS = [...OUTCROPS, ...MARKS];
const span = 48;
const each = fn => { for (let q = -span; q < span; q++) for (let r = -span; r < span; r++) fn(q, r); };

test('every new prop and coast ground has its sprite at @0.5x, @1x and @2x; outcrops lie with the ground, marks stand', () => {
  for (const id of NEW_PROPS) {
    for (const sz of ['@0.5x', '@1x', '@2x']) assert.ok(existsSync(new URL(`tileprops/${sz}/${id}.webp`, ART)), `${id} ${sz}`);
    const b = TILE_PROPS[id]?.box;
    assert.ok(Array.isArray(b) && b.length === 4 && b[0] < b[2] && b[1] < b[3] && b[2] <= 88 && b[3] <= 104, `${id}: box ${b}`);
    assert.ok(b[2] - b[0] >= 55, `${id}: spread over the hex (${b[2] - b[0]} px of 88)`);
    assert.equal(!!TILE_PROPS[id].flat, OUTCROPS.includes(id), `${id}: ${OUTCROPS.includes(id) ? 'lies' : 'stands'}`);
  }
  assert.deepEqual([...CRYSTAL_FIELD.kinds], OUTCROPS);
  for (const b of BIOMES.filter(b => b !== 'mist')) for (const [kind, n] of Object.entries(PICTURES.biomeCoast)) for (let v = 1; v <= n; v++)
    for (const sz of ['@0.5x', '@1x', '@2x']) assert.ok(existsSync(new URL(`looks/${sz}/${b}_coast_${kind}_${v}.webp`, ART)), `${b}_coast_${kind}_${v} ${sz}`);
});

test('the biome coast: three beaches each for grassland and plains, two coast hills; the mist keeps its own shore', () => {
  assert.deepEqual({ ...PICTURES.biomeCoast }, { grassland: 3, plains: 3, hills: 2 });
  const seen = new Set();
  for (let n = 0; n < 12; n++) for (const kind of ['grassland', 'plains', 'hills']) seen.add(spriteOf({ b: 'sand', v: 1, n, own: true, coast: true }, kind));
  assert.deepEqual([...seen].sort(), ['sand_coast_grassland_1', 'sand_coast_grassland_2', 'sand_coast_grassland_3', 'sand_coast_hills_1', 'sand_coast_hills_2', 'sand_coast_plains_1', 'sand_coast_plains_2', 'sand_coast_plains_3']);
  assert.equal(spriteOf({ b: 'mist', v: 2, n: 5, own: true, coast: true }, 'hills'), 'mist_hills_3', 'the mist: no coast picture (n % 3 + 1)');
  assert.equal(spriteOf({ b: 'snow', v: 2, n: 5, own: true, coast: false }, 'hills'), 'snow_hills_3', 'inland: as before');
});

test('crystal country and its outcrops: the hex alone decides (no clock, no random, no viewer), the same every time', () => {
  const s = src('../../permutation-server/web/frontier/map/tileprops-scatter.mjs');
  assert.doesNotMatch(s, /Math\.random|Date\.|performance\.|globalThis|localStorage|navigator/);
  assert.doesNotMatch(s, /^import /m);
  const salts = Object.values(TILE_PROP_SALT);
  assert.ok(salts.every(x => x >= 100 && x <= 199) && new Set(salts).size === salts.length, 'salts in tile-props\' 100..199, one a use');
  const a = [], b = [];
  each((q, r) => a.push(crystalFieldAt(q, r)));
  each((q, r) => b.push(crystalFieldAt(q, r)));
  assert.deepEqual(a, b);
  // an independent copy of the rule (tile-art's shared hash contract + the jittered grid), compared over the whole span
  const H = (q, r, salt) => { let h = Math.imul(q | 0, 0x9E3779B1) ^ Math.imul(r | 0, 0x85EBCA77) ^ Math.imul(salt | 0, 0xC2B2AE3D); h ^= h >>> 15; h = Math.imul(h, 0x2C1B3C6D); h ^= h >>> 12; h = Math.imul(h, 0x297A2D39); h ^= h >>> 15; return h >>> 0; };
  const U = (q, r, s) => H(q, r, s) / 4294967296, N = CRYSTAL_FIELD.cell;
  const mine = (q, r) => { let best = Infinity, bq = 0, br = 0; for (let dq = -1; dq <= 1; dq++) for (let dr = -1; dr <= 1; dr++) { const gq = Math.floor(q / N) + dq, gr = Math.floor(r / N) + dr, x = q - (gq + U(gq, gr, 133)) * N, y = r - (gr + U(gq, gr, 134)) * N, d = x * x + x * y + y * y; if (d < best) { best = d; bq = gq; br = gr; } } return U(bq, br, 132) < CRYSTAL_FIELD.share ? CRYSTAL_FIELD.kinds[H(bq, br, 118) % 3] : null; };
  each((q, r) => assert.equal(crystalFieldAt(q, r), mine(q, r), `(${q}, ${r})`));
  for (const name of ['grassland', 'plains', 'hills', 'forest', 'water']) each((q, r) => assert.deepEqual(JSON.stringify(tilePropsFor(q, r, name)), JSON.stringify(tilePropsFor(q, r, name))));
});

test('crystal country is rare and in patches of one colour; outcrops only on open land inside it, lying flat', () => {
  let land = 0, field = 0, out = 0, open = 0;
  const kinds = new Map();
  each((q, r) => {
    const k = crystalFieldAt(q, r);
    land++; if (k) { field++; kinds.set(k, (kinds.get(k) ?? 0) + 1); }
    for (const name of ['grassland', 'plains', 'hills']) {
      open++;
      const p = tilePropsFor(q, r, name);
      const o = (p?.flat ?? []).filter(it => OUTCROPS.includes(it.id));
      assert.ok(!(p?.tall ?? []).some(it => OUTCROPS.includes(it.id)), 'an outcrop never stands');
      if (o.length) { out++; assert.equal(o.length, 1); assert.equal(o[0].id, k, `(${q}, ${r}): the outcrop is its country's colour`); }
    }
    for (const name of ['forest', 'water', 'mountain']) assert.ok(![...(tilePropsFor(q, r, name)?.flat ?? [])].some(it => OUTCROPS.includes(it.id)), `${name}: no outcrop`);
  });
  const share = field / land;
  assert.ok(share > 0.06 && share < 0.22, `crystal country is ${(100 * share).toFixed(1)} % of the map`);
  assert.equal(kinds.size, 3, 'all three colours occur');
  assert.ok(out / open > 0.03 && out / open < 0.12, `outcrops on ${(100 * out / open).toFixed(1)} % of open tiles`);
  // patches: most crystal tiles have a crystal neighbour of the same colour (no salt-and-pepper)
  let same = 0, tot = 0;
  each((q, r) => { const k = crystalFieldAt(q, r); if (!k) return; tot++; if (DIRECTIONS.some(([dq, dr]) => crystalFieldAt(q + dq, r + dr) === k)) same++; });
  assert.ok(same / tot > 0.97, `${(100 * same / tot).toFixed(1)} % of crystal tiles touch their own country`);
  assert.equal(CRYSTAL_FIELD.kinds.length, 3);
  // the demo's fixed map (round 30943232, nation 1: village at hex (-5, 17)): crystal country on land a new player has
  // surveyed — these open tiles (plains / grassland, read from the built demo's painter at turn 6) carry an outcrop
  const SURVEYED_OPEN = [['plains', -7, 15], ['grassland', -3, 17], ['grassland', -2, 17], ['grassland', -1, 17], ['grassland', -3, 18]];
  const got = SURVEYED_OPEN.map(([n, q, r]) => tilePropsFor(q, r, n)?.flat?.find(it => OUTCROPS.includes(it.id))?.id ?? null);
  assert.ok(got.every(Boolean), `outcrops near the demo's home: ${got}`);
  assert.equal(new Set(got).size, 2, 'two colours of crystal country in sight of the first village');
});

test('nobody\'s exploration marks stand in the open-land rosters, plain (no nation colour), never on water or in woods', () => {
  for (const id of MARKS) {
    const where = Object.entries(TILE_PROP_MIX).filter(([, m]) => id in m.landmarks).map(([k]) => k);
    assert.ok(where.length >= 2 && !where.includes('water') && !where.includes('forest'), `${id}: ${where}`);
  }
  assert.ok('cairn' in TILE_PROP_BIOME.snow.landmarks && 'menhir' in TILE_PROP_BIOME.mist.landmarks && 'stakes' in TILE_PROP_BIOME.sand.landmarks);
  const counts = Object.fromEntries(MARKS.map(m => [m, 0]));
  each((q, r) => { for (const name of ['grassland', 'plains', 'hills']) for (const it of tilePropsFor(q, r, name)?.tall ?? []) if (it.id in counts) counts[it.id]++; });
  for (const m of MARKS) assert.ok(counts[m] > 20, `${m} appears (${counts[m]})`);
  assert.match(src('../../docs/frontier/art/tilevariety6/_src/props6.py'), /a nation's own stakes are map\/pathtiles survey_<n>/);
});

// ---------------------------------------------------------------- the colour rule (owner 10:06 / 10:36, Q-DPR-1 (b))
const lin = v => { v /= 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; };
const lab = h => { const [r, g, b] = [1, 3, 5].map(i => lin(parseInt(h.slice(i, i + 2), 16))); const f = t => (t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116); const fx = f((0.4124564 * r + 0.3575761 * g + 0.1804375 * b) / 0.95047), fy = f(0.2126729 * r + 0.7151522 * g + 0.0721750 * b), fz = f((0.0193339 * r + 0.1191920 * g + 0.9503041 * b) / 1.08883); return [116 * fy - 16, 500 * (fx - fy), 200 * (fy - fz)]; };
const off = c => Math.min(...NATION_FILL.map(n => { const a = lab(c), b = lab(n); return Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]); }));

test('each new prop\'s MAIN colour (named from its real sprite) is dE76 >= 20 from all six nation colours, normal vision', () => {
  const table = JSON.parse(src('../../docs/frontier/art/tileprops/main-colours.json')).props;
  for (const id of NEW_PROPS) {
    const row = table[id];
    assert.ok(row && /^#[0-9a-f]{6}$/.test(row.main), `${id}: a main colour in the table`);
    assert.ok(!row.exempt, `${id}: not exempt`);
    assert.ok(off(row.main) >= 20, `${id}: main ${row.main} is dE ${off(row.main).toFixed(1)}`);
  }
  const doc = src('../../docs/frontier/TILE-PROPS.md');
  for (const id of NEW_PROPS) assert.match(doc, new RegExp(`\\b${id}\\b`), `${id} in the doc's table`);
  // the outcrops are the landmark crystals recoloured (outcrops6.py): the generator names each outcrop's source and shift
  const py = src('../../docs/frontier/art/tilevariety6/_src/outcrops6.py');
  for (const id of OUTCROPS) assert.match(py, new RegExp(`"${id}": \\("crystal_(blue|violet|amber)", -?\\d+`), id);
});

// ---------------------------------------------------------------- the explorer's lighthouse: coast only
test('the exploration path\'s lighthouse stands only on a tile with water beside it; inland the path shows its other looks', () => {
  const castles = [], sites = [];
  const g = { turn: 100, castles, progress: [], arriving: [], science: { known: [0, 0, 0, 0, 0, 0] }, economy: { sites, caravans: [] },
    exploration: { marker: { p: -1, q: -1, tile: 53 }, holder: 1, held: 60, rules: { holdBells: 60 }, legs: [] },
    diplomacy: { rules: { needStreak: 2 }, earned: [0, 0, 0, 0, 0, 0], aidGiven: [0, 0, 0, 0, 0, 0], sessions: [], truces: [], caravans: [], streak: null } };
  const inland = pathVarietyFromGoal(g);
  assert.equal(inland.length, 6);
  assert.ok(!inland.some(e => e.id === 'v_exp_lighthouse'), 'no coast: no lighthouse');
  const all = pathVarietyFromGoal(g, { coast: () => true });
  assert.ok(all.some(e => e.id === 'v_exp_lighthouse'), 'by the water: the lighthouse');
  // one coast tile at a time: a lighthouse, when it stands, stands on that tile and nowhere else
  const k = t => `${t.p},${t.q},${t.tile}`;
  let stood = 0;
  for (const target of all) {
    const one = pathVarietyFromGoal(g, { coast: t => k(t) === k(target) });
    for (const e of one) if (e.id === 'v_exp_lighthouse') { assert.equal(k(e), k(target)); stood++; }
  }
  assert.ok(stood >= 1, 'some single coast tile takes the lighthouse');
});
