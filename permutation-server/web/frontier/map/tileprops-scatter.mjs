// On-tile props (tile-props, owner 2026-12-08 「タイルに乗っかるのもバリエーションあってもいいね」, and 18:30 on a first
// sheet 「小さいしあんまかわりばえしないね」: big, bold, a silhouette and a colour of its own per kind): which tile carries what.
// DECORATION ONLY: nothing here is a rule, a number, a reward or a site, and nothing is clickable. The same picture for
// every player: a tile's props come from its hex (q, r), its terrain and its biome alone — no clock, no random(), no viewer.
//
// The art is art/tileprops/@{0.5x,1x,2x}/<id>.webp, rendered by docs/frontier/art/tileprops/_src/tileprops3d.py in the
// tiles' own Blender pipeline; map/sprites.mjs draws it (flat things with the still ground, what stands with the props).
//
// How a tile is chosen (docs/frontier/TILE-PROPS.md has the comparison of approaches and the sources):
//   landmark   a big prop (ruin, crystals, camp, stone ring, fountain, vent, den, monolith, crag …) stands only on a tile
//              whose hash is the largest of its own and its six neighbours' — a Poisson-disc rule on the lattice: no two
//              landmarks ever touch, about one tile in seven is a candidate, and the terrain's share of those is kept.
//   tree       else, by a second hash: one great tree or a grove of three, of the terrain's species.
//   meadow     else, by a third hash: a drift of flowers lying flat on the ground.
//   wood       every forest: some of its trees are another species — the same one or two over a region of about
//              four tiles, so one wood is birch-bright, the next maple-red (the code-drawn firs and crowns stay the rest).
//   water      lilies on inland water, sea stacks beside land.
//   biome      tile-art's look of the land ('temperate' | 'sand' | 'snow' | 'ash' | 'mist' | 'swamp', its biomeAt(q, r)) picks
//              the set: cactus and palms on sand, snowed firs and ice on snow, vents and black glass on ash, lit
//              mushrooms and violet crystal in the mist. Without it every tile is 'temperate'.
// A village, a site, a road, a river, a relic, a path's art, a camp never carry props (the painter leaves those out);
// a tile with a host, a building plot, worked fields, the page's pins or the selection hides what stands on it.

/**
 * The tile workers' shared per-tile hash (tile-art's contract, inbox 2026-12-08-1850; each worker keeps its own copy):
 * 32 bits of the hex and a salt. tile-props owns salts 100..199 (tile-art 1..7, tile-edges 200..219).
 */
export function tileHash(q, r, salt) {
  let h = Math.imul(q | 0, 0x9E3779B1) ^ Math.imul(r | 0, 0x85EBCA77) ^ Math.imul(salt | 0, 0xC2B2AE3D);
  h ^= h >>> 15; h = Math.imul(h, 0x2C1B3C6D); h ^= h >>> 12; h = Math.imul(h, 0x297A2D39); h ^= h >>> 15;
  return h >>> 0;
}
const unit = (q, r, salt) => tileHash(q, r, salt) / 4294967296;
export const TILE_PROP_SALT = Object.freeze({ landmark: 100, keep: 101, tree: 102, meadow: 103, which: 104, wood: 105, region: 106, region2: 107, placeX: 108, placeY: 109, form: 110, other: 111, third: 112, coast: 113, outcrop: 114, fieldKind: 118, field: 132, fieldX: 133, fieldY: 134 });

/**
 * Every prop: `flat` lies on the ground (drawn with it), the rest stands. Names are the sprite files'. `box` is the
 * sprite's opaque part in @1x cell pixels [x0, y0, x1, y1] (printed by the art's export.sh): the painter copies only
 * that part of the 88 × 104 cell (a wood's trees are many, drawn on every moving frame).
 */
export const TILE_PROPS = Object.freeze({
  tree_oak: { box: [15, 4, 83, 72] },
  tree_maple: { box: [22, 12, 83, 66] },
  tree_ginkgo: { box: [24, 5, 83, 61] },
  tree_blossom: { box: [12, 9, 83, 71] },
  tree_birch: { box: [20, 5, 82, 62] },
  tree_poplar: { box: [32, 7, 81, 60] },
  tree_pine: { box: [21, 1, 83, 59] },
  tree_dead: { box: [17, 0, 83, 60] },
  crystal_blue: { box: [16, 14, 83, 72] },
  crystal_violet: { box: [17, 14, 83, 75] },
  crystal_amber: { box: [18, 14, 83, 74] },
  ruin_arch: { box: [12, 14, 83, 79] },
  ruin_tower: { box: [7, 13, 83, 78] },
  ruin_temple: { box: [4, 9, 83, 83] },
  monolith: { box: [9, 12, 80, 81] },
  stones: { box: [9, 8, 83, 81] },
  fountain: { box: [3, 22, 83, 81] },
  vent: { box: [6, 21, 85, 84] },
  campfire: { box: [12, 19, 82, 74] },
  camp: { box: [6, 19, 83, 75] },
  beastden: { box: [4, 18, 83, 79] },
  boulders: { box: [9, 21, 83, 76] },
  crag: { box: [12, 10, 81, 78] },
  mushrooms: { box: [12, 18, 83, 78] },
  berries: { box: [5, 29, 83, 80] },
  cactus: { box: [11, 11, 83, 65] },
  palms: { box: [0, 10, 84, 78] },
  snowpines: { box: [11, 8, 83, 72] },
  obsidian: { box: [15, 15, 83, 79] },
  glowshrooms: { box: [14, 18, 83, 72] },
  // (expansion 20:10, owner 19:59 「タイル、上のデザイン、演出。増やしていこう」)
  statue: { box: [18, 0, 83, 80] },
  windmill: { box: [15, 17, 83, 76] },
  obelisk: { box: [17, 3, 81, 77] },
  aqueduct: { box: [10, 22, 83, 71] },
  totem: { box: [20, 10, 80, 76] },
  dragonbones: { box: [9, 18, 83, 80] },
  geode: { box: [11, 23, 83, 79] },
  waterfall: { box: [12, 5, 83, 80] },
  hotspring: { box: [8, 15, 82, 82] },
  bazaar: { box: [12, 28, 83, 76] },
  shroomring: { box: [12, 16, 83, 75] },
  sunflowers: { box: [10, 8, 83, 79] },
  pumpkins: { box: [11, 32, 83, 81] },
  bamboo: { box: [20, 11, 83, 71] },
  icespires: { box: [16, 11, 83, 70] },
  lavaarch: { box: [5, 16, 83, 80] },
  shipwreck: { box: [6, 19, 83, 72] },
  meadow_red: { flat: true, box: [3, 26, 84, 82] },
  meadow_blue: { flat: true, box: [4, 25, 85, 83] },
  meadow_gold: { flat: true, box: [7, 25, 85, 82] },
  meadow_violet: { flat: true, box: [2, 26, 84, 83] },
  lilies: { flat: true, box: [6, 34, 78, 81] },
  reef: { box: [14, 25, 77, 77] },
  // (tiles-all: tile-art-3 #621's 17 big props — art/tileprops; boxes from its manifest, art/tile-art-3.manifest.json)
  lighthouse_ruin: { box: [9, 11, 83, 76] }, tidepools: { box: [8, 32, 80, 82] }, seaarch: { box: [2, 17, 85, 73] },
  mammoth: { box: [7, 31, 83, 79] }, icecave: { box: [5, 14, 83, 73] }, basalt: { box: [11, 9, 80, 75] }, embertree: { box: [13, 1, 83, 74] },
  giantlily: { box: [9, 35, 79, 84] }, sunkenshrine: { box: [9, 17, 83, 83] }, mangrove: { box: [14, 6, 83, 82] },
  millruin: { box: [6, 16, 83, 80] }, greatoak: { box: [7, 0, 83, 79] }, henge: { box: [7, 12, 83, 79] }, dolmen: { box: [5, 17, 83, 80] },
  mesa: { box: [11, 7, 85, 78] }, crystal_silver: { box: [15, 14, 83, 69] }, moonpool: { box: [6, 3, 79, 80] },
  // (tile-variety-6: crystal outcrops lying with the ground — CRYSTAL_FIELD;
  //  docs/frontier/art/tilevariety6/_src/outcrops6.py), and nobody's exploration marks — a cairn, a lone standing stone,
  //  plain survey stakes (props6.py; a nation's own stakes are the win-path art survey_<n>)
  cairn: { box: [17, 15, 76, 75] }, menhir: { box: [16, 12, 80, 70] }, stakes: { box: [11, 24, 83, 78] },
  outcrop_emerald: { flat: true, box: [10, 29, 83, 77] }, outcrop_rose: { flat: true, box: [10, 29, 83, 79] }, outcrop_smoke: { flat: true, box: [10, 29, 83, 78] },
});
/** (tiles-all) What stands on a landmark spot of open land that touches water, per biome (tile-art-3's coast props): taken with COAST_SHARE. */
export const TILE_PROP_COAST = Object.freeze({ temperate: { lighthouse_ruin: 3, tidepools: 2 }, sand: { tidepools: 3 } });
export const COAST_SHARE = 0.45;

/** Per terrain: the share of landmark candidates kept, the chance of a tree and of a meadow, and the weighted rosters. */
export const TILE_PROP_MIX = Object.freeze({
  grassland: { landmark: 1, tree: 0.18, meadow: 0.14,
    landmarks: { ruin_arch: 3, ruin_temple: 2, ruin_tower: 2, stones: 2, fountain: 2, camp: 2, campfire: 2, beastden: 1, monolith: 2, boulders: 2, mushrooms: 2, berries: 2, crystal_blue: 1,
      statue: 2, windmill: 3, aqueduct: 2, totem: 1, shroomring: 2, sunflowers: 3, bazaar: 2, waterfall: 1, millruin: 2, greatoak: 3, henge: 2, dolmen: 2, cairn: 2, menhir: 2, stakes: 1 },
    trees: { tree_oak: 4, tree_blossom: 3, tree_maple: 2, tree_ginkgo: 2, tree_birch: 3, tree_poplar: 2 }, meadows: { meadow_red: 3, meadow_blue: 3, meadow_gold: 2, meadow_violet: 3 } },
  plains: { landmark: 1, tree: 0.12, meadow: 0.1,
    landmarks: { ruin_temple: 3, ruin_arch: 2, ruin_tower: 2, stones: 2, monolith: 2, camp: 3, campfire: 2, crag: 3, boulders: 2, crystal_amber: 2, beastden: 1, berries: 1,
      windmill: 3, obelisk: 2, pumpkins: 3, sunflowers: 3, statue: 2, aqueduct: 2, bazaar: 2, dragonbones: 1, millruin: 3, henge: 2, dolmen: 3, cairn: 2, menhir: 2, stakes: 2 },
    trees: { tree_dead: 2, tree_poplar: 3, tree_oak: 2, tree_pine: 2, tree_ginkgo: 1 }, meadows: { meadow_gold: 3, meadow_red: 3 } },
  hills: { landmark: 1, tree: 0.12, meadow: 0.08,
    landmarks: { crystal_blue: 3, crystal_violet: 3, crystal_amber: 3, crag: 3, boulders: 2, vent: 2, monolith: 2, stones: 2, ruin_tower: 3, beastden: 2,
      geode: 3, waterfall: 4, dragonbones: 2, totem: 2, statue: 1, hotspring: 2, cairn: 3, menhir: 2 },
    trees: { tree_pine: 4, tree_birch: 2, tree_maple: 2, tree_dead: 1 }, meadows: { meadow_violet: 3, meadow_blue: 2 } },
  forest: { landmark: 0.45, tree: 0, meadow: 0,
    landmarks: { mushrooms: 4, crystal_violet: 2, ruin_tower: 2, monolith: 1, beastden: 2, tree_oak: 3, tree_blossom: 1, shroomring: 3, totem: 2, bamboo: 2, statue: 1 }, trees: {}, meadows: {} },
  water: { landmark: 0.55, tree: 0, meadow: 0, landmarks: { lilies: 5, reef: 3, shipwreck: 3, seaarch: 3 }, trees: {}, meadows: {} },
});
/**
 * Per biome (tile-art's look of the land; 'temperate' is the terrain's own mix above): what stands on its open land
 * (grassland, plains, hills) and in its woods instead, and the species its woods turn to.
 */
export const TILE_PROP_BIOME = Object.freeze({
  sand: { landmarks: { cactus: 5, palms: 3, crag: 3, ruin_temple: 2, ruin_arch: 2, camp: 2, beastden: 1, monolith: 1, crystal_amber: 2, obelisk: 4, dragonbones: 3, bazaar: 2, statue: 2, mesa: 4, stakes: 1 }, trees: { cactus: 3, palms: 2, tree_dead: 1 }, meadows: { meadow_gold: 1 }, meadow: 0.04, wood: ['tree_dead', null] },
  snow: { landmarks: { snowpines: 5, crystal_blue: 4, stones: 2, ruin_tower: 2, monolith: 2, boulders: 1, camp: 1, icespires: 5, hotspring: 3, totem: 1, mammoth: 3, icecave: 3, cairn: 3 }, trees: { snowpines: 4, tree_pine: 1, tree_dead: 1 }, meadows: {}, meadow: 0, wood: ['tree_pine', 'tree_dead', null] },
  ash: { landmarks: { vent: 5, obsidian: 5, crag: 2, ruin_tower: 2, beastden: 2, crystal_amber: 2, lavaarch: 5, dragonbones: 3, hotspring: 1, basalt: 4, embertree: 3 }, trees: { tree_dead: 3, obsidian: 1, embertree: 1 }, meadows: {}, meadow: 0, wood: ['tree_dead'] },
  mist: { landmarks: { glowshrooms: 5, crystal_silver: 4, moonpool: 3, monolith: 3, stones: 3, ruin_arch: 2, fountain: 2, shroomring: 4, geode: 3, bamboo: 3, statue: 2, menhir: 2 }, trees: { tree_blossom: 2, tree_poplar: 1, tree_dead: 1, glowshrooms: 1 }, meadows: { meadow_blue: 1 }, meadow: 0.1, wood: ['tree_poplar', 'tree_blossom', null] },
  // (tiles-all: tile-art's sixth biome, the swamp — bog trees, toadstools and old stones; verify-pr608/609: it had no set)
  swamp: { landmarks: { mushrooms: 4, shroomring: 3, tree_dead: 3, ruin_tower: 2, stones: 2, beastden: 2, glowshrooms: 2, bamboo: 2, totem: 1, sunkenshrine: 3, mangrove: 4, menhir: 1 }, trees: { tree_dead: 3, tree_poplar: 1, mushrooms: 1, mangrove: 2 }, meadows: {}, meadow: 0, wood: ['tree_dead', 'tree_poplar', null] },
});
export const TILE_BIOMES = Object.freeze(['temperate', 'sand', 'snow', 'ash', 'mist', 'swamp']);
/** The species a temperate wood's region may turn to (null: the wood stays firs and crowns), and how much of it turns. */
export const WOOD_ACCENTS = Object.freeze(['tree_birch', 'tree_maple', 'tree_ginkgo', 'tree_poplar', 'tree_pine', 'tree_birch', 'tree_maple', null]);
export const WOOD_SHARE = Object.freeze({ first: 0.3, second: 0.12, rare: 0.03, region: 4 });
/** A wood's sprite tree against the code-drawn tree it stands for: the sprite's scale per unit of that tree's size (a birch is three stems: smaller). */
export const WOOD_SCALE = Object.freeze({ tree_birch: 0.64, tree_poplar: 0.75, tree_blossom: 0.7, tree_dead: 0.8 });
/** Sizes (of the sprite's own cell; the sprites are made large: a landmark fills half to two thirds of its hex): a landmark, a great tree, a grove's piece, a wood's tree (times the code tree's size), a meadow. */
export const TILE_PROP_SIZE = Object.freeze({ landmark: 1, great: 1.12, grove: 0.62, wood: 0.8, meadow: 1, outcrop: 1 });

/**
 * (tile-variety-6, reports/tile-variety.md row 「水晶」, Q-TV-11 ★: visual only — the card keeps the land's own name)
 * Crystal country: rare patches of open land (grassland, plains, hills) where crystal outcrops break through the
 * ground. A patch is a cell of a jittered grid of `cell` tiles (each cell's seed point moved by its own hash; a tile
 * belongs to the nearest seed: organic edges, not squares); `share` of the cells are crystal country, each of one
 * colour (`kinds`); inside, `tile` of the open tiles that carry no landmark or tree lie under an outcrop. Outcrops are
 * FLAT props: baked into the province's still ground bitmap under units, marks and the selection (no per-frame cost).
 * No two ring props or holdings are involved: an outcrop has no ring shape and nothing reads it.
 * (The field's salts 132..134 were chosen among the free ones so that the walletless demo's fixed map — every player's
 *  home the same — shows crystal country on the land a new player has surveyed: five outcrops in two colours within
 *  four tiles of the village at turn 6 (with 115..117 the nearest was 14 tiles away, under fog). About 13 % of the map.)
 */
export const CRYSTAL_FIELD = Object.freeze({ cell: 5, share: 0.14, tile: 0.55, kinds: Object.freeze(['outcrop_emerald', 'outcrop_rose', 'outcrop_smoke']) });
/** The outcrop colour of crystal country at hex (q, r), or null where (q, r) is not in it. Pure: (q, r) alone. */
export function crystalFieldAt(q, r) {
  const N = CRYSTAL_FIELD.cell, cq = Math.floor(q / N), cr = Math.floor(r / N);
  let best = Infinity, bq = 0, br = 0;
  for (let dq = -1; dq <= 1; dq++) for (let dr = -1; dr <= 1; dr++) {
    const gq = cq + dq, gr = cr + dr;
    const sq = (gq + unit(gq, gr, TILE_PROP_SALT.fieldX)) * N, sr = (gr + unit(gq, gr, TILE_PROP_SALT.fieldY)) * N;
    const a = q - sq, b = r - sr, d = a * a + a * b + b * b;   // (hex distance², axial)
    if (d < best) { best = d; bq = gq; br = gr; }
  }
  if (unit(bq, br, TILE_PROP_SALT.field) >= CRYSTAL_FIELD.share) return null;
  const K = CRYSTAL_FIELD.kinds;
  return K[tileHash(bq, br, TILE_PROP_SALT.fieldKind) % K.length];
}

const DIRS = [[0, -1], [-1, 0], [-1, 1], [0, 1], [1, 0], [1, -1]];
const OPEN = new Set(['grassland', 'plains', 'hills']);
function weighted(table, u) {
  const ids = Object.keys(table);
  let total = 0; for (const id of ids) total += table[id];
  let x = u * total;
  for (const id of ids) { x -= table[id]; if (x < 0) return id; }
  return ids[ids.length - 1] ?? null;
}

/** Is (q, r) a landmark candidate: its hash the largest among itself and its six neighbours (no two candidates touch). */
export function landmarkSpot(q, r) {
  const mine = tileHash(q, r, TILE_PROP_SALT.landmark);
  for (const [dq, dr] of DIRS) if (tileHash(q + dq, r + dr, TILE_PROP_SALT.landmark) >= mine) return false;
  return true;
}

/** The species of tree `i` of the wood on (q, r) in `biome`: its sprite id, or null (the code-drawn tree stays). */
export function woodSpecies(q, r, i, biome = 'temperate') {
  const R = WOOD_SHARE.region, rq = Math.floor(q / R), rr = Math.floor(r / R), list = TILE_PROP_BIOME[biome]?.wood ?? WOOD_ACCENTS;
  const a = list[tileHash(rq, rr, TILE_PROP_SALT.region) % list.length];
  const b = list[tileHash(rq, rr, TILE_PROP_SALT.region2) % list.length];
  const u = unit(q * 31 + i, r * 17 - i, TILE_PROP_SALT.wood);
  if (u < WOOD_SHARE.rare) return biome !== 'temperate' && biome !== 'mist' ? 'tree_dead' : u < WOOD_SHARE.rare / 2 ? 'tree_blossom' : 'tree_dead';
  if (a && u < WOOD_SHARE.rare + WOOD_SHARE.first) return a;
  if (b && b !== a && u < WOOD_SHARE.rare + WOOD_SHARE.first + WOOD_SHARE.second) return b;
  return null;
}

/**
 * The props of hex (q, r) of terrain `name` ('grassland' | 'plains' | 'forest' | 'hills' | 'mountain' | 'water');
 * `nb(dq, dr)` → a neighbour's terrain name or null; `biome` tile-art's look of the land there (default 'temperate').
 * Returns null (nothing) or `{flat: [{id, x, y, s}], tall: [{id, x, y, s}], wood: (i) => {id, s} | null, clear}`: x, y
 * from the tile's middle in hex radii (y down the screen), s the sprite's scale; `wood` only on a forest (the species
 * of its tree i, s per unit of that tree's size); `clear` the radius round a forest's landmark that its own trees
 * leave free.
 */
export function tilePropsFor(q, r, name, nb = () => null, biome = 'temperate') {
  const base = TILE_PROP_MIX[name];
  if (!base) return null;
  const B = TILE_PROP_BIOME[biome] ?? null, open = OPEN.has(name);
  const landmarks = B && name !== 'water' ? B.landmarks : base.landmarks, trees = B && open ? B.trees : base.trees;
  const meadows = B && open ? B.meadows : base.meadows, meadowChance = B && open ? B.meadow : base.meadow;
  const flat = [], tall = [];
  let clear = 0, outcrop = null;
  const jx = (unit(q, r, TILE_PROP_SALT.placeX) - 0.5) * 0.12, jy = (unit(q, r, TILE_PROP_SALT.placeY) - 0.5) * 0.08;
  const which = unit(q, r, TILE_PROP_SALT.which);
  if (landmarkSpot(q, r) && unit(q, r, TILE_PROP_SALT.keep) < base.landmark) {
    let id = weighted(landmarks, which);
    const near = n => DIRS.some(([dq, dr]) => nb(dq, dr) === n);
    // a fire vent stands by the mountains (anywhere on ash land); lilies lie on inland water, sea stacks stand off a shore
    if (id === 'vent' && biome !== 'ash' && !near('mountain')) id = 'crag';
    if (name === 'water') { const land = DIRS.filter(([dq, dr]) => { const n = nb(dq, dr); return n && n !== 'water'; }).length; id = land >= 3 ? (biome === 'swamp' ? 'giantlily' : 'lilies') : land >= 1 ? (biome === 'swamp' && id === 'lilies' ? 'giantlily' : id) : null; }
    // (tiles-all: open land by the water — tile-art-3's lighthouse ruins and tide pools, per biome)
    else if (open && TILE_PROP_COAST[biome] && near('water') && unit(q, r, TILE_PROP_SALT.coast) < COAST_SHARE) id = weighted(TILE_PROP_COAST[biome], which);
    if (id) {
      const great = id.startsWith('tree_');
      const item = { id, x: jx, y: 0.04 + jy, s: great ? TILE_PROP_SIZE.great : TILE_PROP_SIZE.landmark };
      (TILE_PROPS[id].flat ? flat : tall).push(item);
      if (name === 'forest') clear = great ? 0.36 : 0.56;
    }
  } else if (open && unit(q, r, TILE_PROP_SALT.outcrop) < CRYSTAL_FIELD.tile && (outcrop = crystalFieldAt(q, r))) {
    // (tile-variety-6: crystal country — an outcrop lies on the tile instead of a tree or a meadow)
    flat.push({ id: outcrop, x: jx, y: 0.02 + jy, s: TILE_PROP_SIZE.outcrop });
  } else if (unit(q, r, TILE_PROP_SALT.tree) < base.tree) {
    const id = weighted(trees, which);
    if (!id.startsWith('tree_') || unit(q, r, TILE_PROP_SALT.form) < 0.55) tall.push({ id, x: jx, y: 0.06 + jy, s: id.startsWith('tree_') ? TILE_PROP_SIZE.great : TILE_PROP_SIZE.landmark * 0.86 });
    else {
      // a grove: three of a kind (one sometimes of the terrain's next species), back to front
      const picked = weighted(trees, unit(q, r, TILE_PROP_SALT.other)), other = picked.startsWith('tree_') ? picked : id;
      const s = TILE_PROP_SIZE.grove;
      tall.push({ id, x: -0.3 + jx, y: -0.2 + jy, s: s * 1.06 }, { id: unit(q, r, TILE_PROP_SALT.third) < 0.4 ? other : id, x: 0.32 + jx, y: -0.04 - jy, s }, { id, x: -0.06 - jx, y: 0.26 + jy, s: s * 0.94 });
    }
  } else if (unit(q, r, TILE_PROP_SALT.meadow) < meadowChance) {
    flat.push({ id: weighted(meadows, which), x: 0, y: 0, s: TILE_PROP_SIZE.meadow });
  }
  // (perf-tiles: a wood asks for the species of every tree on every frame — a pure function of (q, r, i, biome): kept)
  const species = [];
  const wood = name === 'forest' ? (i) => {
    if (i in species) return species[i];
    const id = woodSpecies(q, r, i, biome);
    return (species[i] = id ? Object.freeze({ id, s: WOOD_SCALE[id] ?? TILE_PROP_SIZE.wood }) : null);
  } : null;
  if (!flat.length && !tall.length && !wood) return null;
  return { flat, tall, wood, clear };
}
