// The living map's detail on the land (workstream 07, living/detail/): what lies on the ground of a tile besides its
// baked sprite. The map calls `landDetail` where it bakes a province's ground (map/sprites.mjs `landDetail`), so what
// is drawn there is part of the still ground and costs a moving frame nothing; and `landOver` where it paints a
// picture of the ground that is kept (the still layer of a resting camera, the apron of a travelling one).
//
// Why: the land's sprite is 176 px across at its largest, and a province's ground is kept at two pixels a world px.
// At the view the page opens at that bitmap is shown a little larger than it is made; at the closest view more than
// twice as large, and a meadow is one soft green with a few blurred dots. The sprite stays (it is the land's colour
// and its light); over it are laid
//
//   mottle    slow changes of tone across the whole country (a smooth noise that does not repeat within three tiles,
//             anchored to the world so it runs across tile and province edges): the land is not one flat tint a tile
//   grain     a fine tooth, one texel a pixel of the bitmap: an enlarged sprite has no pixel-sized detail of its own
//   scatter   small things that grow or lie on that kind of land — tufts, flowers, stones, bushes, dry grass, ferns,
//             mushrooms, lily pads — at places a Poisson-disc sampling gives, anchored to the world and not to the
//             hexes (one set of places repeated across the country, so the scatter runs over a hex's edge as the land
//             does and draws no grid; a tile is the same every time it is drawn), thick in one patch of the country
//             and bare in the next, each kind in drifts of its own (slow noises anchored to the world say how thick,
//             which kind and which colour of flower), darker where the ground under them lies in shade, and laid from
//             the back of the picture to the front
//   crops     on a tile that carries fields (map/landuse.mjs): the plants standing in their rows, the hedges in leaf
//
// in the hand of the ground art: no ink line, soft fills, light from the upper left, the colours of the ground art
// (map/relief.mjs GROUND_PALETTE). Nothing here stands for a record: these are the land's own, like the sprite's
// tufts, and say nothing about what anyone does. The scatter is left off the tiles that carry a picture of something
// that IS a record (a village, a field, a yard, a road, a river, a camp, a relic), and the crops only draw more
// finely the fields the map has already drawn there. No goods and no tools: no sheaf (the map's own sign for a
// village's stores), no ore, no sack, nothing a reader could take for a store or for work being done.
//
// One layer. The land's sprites carry low things of their own: tufts, flowers and stones painted into the sprite
// itself (art/terrain) and once more as a layer over it (art/props). Shown larger than they were made they are soft
// blots under the detail's own, two kinds of focus on one ground and twice the marks. While this detail is set the
// map leaves the layer out (`LAND_OWNS_LOW`: map/sprites.mjs `landOwnsLow`) and draws the sprite with the marks of
// its top face painted out (`landCalm`: the face reduced and enlarged again — its colour and its light stay, its
// specks are gone), and the scatter is the land's only low things.
//
// Where the scatter keeps clear (`CLEAR`): a border's line, the shore, the rim where the survey fades into the chart,
// the ring of a site nobody holds. Everywhere else it runs to the hex's edge and over it.
//
// Twice, and the same both times. In the bitmap of a province (`landDetail`) the things are laid once at the bitmap's
// own fineness: that is what a frame that keeps no picture shows, and what every view shows where the bitmap is as
// fine as the screen. Where the bitmap is shown larger than it was made (`landOver`), the same things are laid over
// it once more for the screen's own pixels, each exactly on its softer self. Both lay copies from a sheet of the
// things' pictures made for that fineness (one copy a thing; a thing's picture is one of VARIANTS of its kind, chosen
// by the thing's own number), `landOver` into a picture that is kept, so it costs a resting frame nothing and a
// travelling one only when its apron is made again.
//
// The approach (the record: workstreams/07-player-experience/living-map/DETAIL.ja.md): the sprite as the colour base,
// noise blended over it and seeded scatter in depth order, as the open-source projects read for this do it
// (redblobgames/mapgen2 `noisyFill`: noise with soft-light; Azgaar/Fantasy-Map-Generator relief icons: Poisson points
// sorted by their foot, each an instance of one of a few drawn symbols; wesnoth terrain builder: a hash of the
// location chooses the variant). No code of theirs is here.
import { FLATTEN, RADIUS, hexPoints } from '../../../map.mjs';
import { L2 } from '../../map/survey.mjs';
import { GROUND_PALETTE } from '../../map/relief.mjs';
import { fieldPlan, paintMine, paintQuarry, paintTimber } from '../../map/landuse.mjs';
import { hash32, rng, noiseTile } from './noise.mjs';

/** In the key of every ground bitmap that carries this detail: change it when what is drawn changes. */
export const LAND_DETAIL_SIG = 'land-13';
/** While this detail is set, the land's sprites' own low things are left out of the ground (map/sprites.mjs `landOwnsLow`). */
export const LAND_OWNS_LOW = true;
/** Painting out a sprite's own small marks (`landCalm`): the face is reduced to one px for every `by` world px and enlarged again, and laid back this far (world px) inside the face's edge. */
// (the meadow's and the plain's sprites only: a hill's sprite is its mounds, painted in it, and the water's marks are its glints)
export const CALM = Object.freeze({ by: 9, inset: 0.4, lands: Object.freeze(['grassland', 'plains']) });
/** The mottle: its tile (px, one a world px), how far its greys stand from the middle grey, how strongly it is laid. */
export const MOTTLE = Object.freeze({ size: 256, cells: 4, octaves: 3, swing: 52, alpha: 0.2 });
/** The grain: its tile (px, one a bitmap px), how far its greys stand from the middle grey, how strongly it is laid. */
export const GRAIN = Object.freeze({ size: 128, swing: 16, alpha: 0.85 });
/**
 * Per kind of land: how far apart the scattered things are (world px), what share of the places is used where the
 * land is sown as thick as it is on average, and how often each thing is chosen: `[kind, share]`, or `[kind, share,
 * 'even']` for a kind that lies singly, anywhere (a stone, a fallen trunk: a patch of nothing but stones is a heap
 * someone tipped there). The others grow in drifts, and the order of a mix is the order of the drifts across the
 * country: neighbours in the list are neighbours on the land.
 */
export const SCATTER = Object.freeze({
  // (a meadow: grass in drifts with bare ground between them, a drift of flowers here and there, a bush, a stone.
  // Sown twice as thick and evenly it was a carpet: wallpaper, the second check called it)
  // (`patches`: stretches of the country that are one thing, sown thick — a meadow in flower, a stand of tall grass,
  // a field of tussocks: `[kind, share, keep, size]`. A patch is a round of its own (`patchAt`): the country is laid
  // out in cells, a cell holds a patch `share` of the time, about `size` hex radii in radius, a little drawn out,
  // thick in its middle (`keep` of the places carry the kind) and thinning to its rim. The third check: with the
  // land's own soft marks gone and the scatter thin, a meadow was "a lawn", emptier than before. — First a patch was
  // where a slow noise was over a mark: along a narrow ridge of that noise a patch was a trail of clusters, the third
  // and the fourth check, and no thinning of its rim made a ridge a round)
  // (`under`: the sward — the ground's own fine marks, short blades a shade lighter or darker than the ground, from a
  // closer set of places: `r` their spacing, `keep` the share used where the country is thickest, `thin` the share of
  // that where it is barest. The third check: the detail was "sparse crisp stamps on blurred paint"; with a sward the
  // ground itself is as crisp as what stands on it, and a hex between two drifts is not empty)
  // (few flowers in the mix itself: a kind of the mix grows where the slow noise of the kinds is in its band, and the
  // band of a small share is a narrow one — clusters of flowers along it were "a trail", the third and the fourth
  // check. A meadow's flowers are its patches')
  // (tall grass and tussocks stand loose in their patch, under half of its places: sown as thick as flowers are, a
  // hex of tall grass was dark clumps to its edges and through its middle — "a seventh terrain, a special tile", the
  // fifth check; and a plain's patch of tussocks was one tuft at even spacing, a carpet again)
  // (a patch is a drift across the country, larger than a hex and drawn out: as large as a hex or smaller — its size
  // until the twelfth check — a patch that happened to lie in one hex was "a flower tile", and from the distance the
  // page opens at none was seen at all. About as much of the land lies in patches as before: fewer of them, larger)
  grassland: Object.freeze({ r: 6.0, keep: 0.42, mix: Object.freeze([['flowers', 0.03], ['tuft', 0.72], ['bush', 0.05], ['earth', 0.15], ['stone', 0.05, 'even']]), patches: Object.freeze([['flowers', 0.44, 0.86, 1.4], ['tall', 0.26, 0.44, 1.1]]), under: Object.freeze({ kind: 'sward', r: 3.1, keep: 0.8, thin: 0.3 }) }),
  plains: Object.freeze({ r: 6.6, keep: 0.44, mix: Object.freeze([['shrub', 0.05], ['dry', 0.7], ['earth', 0.18], ['sandstone', 0.07, 'even']]), patches: Object.freeze([['dry', 0.44, 0.6, 1.4]]), under: Object.freeze({ kind: 'straw', r: 3.3, keep: 0.76, thin: 0.3 }) }),
  // (a hill's sward is never thin: a hill between two drifts was "a dozen ticks on blurred paint", unfinished — the fourth check)
  hills: Object.freeze({ r: 7.0, keep: 0.5, mix: Object.freeze([['flowers', 0.03], ['tuft', 0.73], ['bush', 0.08], ['stone', 0.16, 'even']]), patches: Object.freeze([['flowers', 0.4, 0.8, 1.35], ['tall', 0.24, 0.4, 1.1]]), under: Object.freeze({ kind: 'sward', r: 3.2, keep: 0.9, thin: 0.56 }) }),
  forest: Object.freeze({ r: 7.4, keep: 0.42, mix: Object.freeze([['mushroom', 0.08], ['fern', 0.6], ['tuft', 0.15], ['log', 0.07, 'even'], ['stone', 0.1, 'even']]) }),
  mountain: Object.freeze({ r: 8.4, keep: 0.36, mix: Object.freeze([['tuft', 0.4], ['stone', 0.6]]) }),
  // (water: lily pads, few. Its glints are the water art's own)
  water: Object.freeze({ r: 13, keep: 0.1, mix: Object.freeze([['pad', 1]]) }),
});
/**
 * How unevenly the land is sown: where it is thinnest a place is used `thin` times as often as on average, where it
 * is thickest `thin + span` times (never more than always); `jitter`: how far a thing may choose off its drift's kind.
 * How fast each of the slow noises changes across the country (noise px a world px): `wide` and `near`, the two that
 * say how thick together (`share`: how much of the say the wide one has) — a stretch of land is a little fuller or
 * barer than the next, and within a hex there are two or three drifts with bare ground between them —, `kind` which
 * kind grows, `hue` which colour of flower.
 */
export const DRIFT = Object.freeze({ thin: 0.06, span: 1.88, jitter: 0.34, wide: 0.5, near: 1.3, share: 0.28, kind: 0.7, hue: 0.17 });
/** How many pictures each kind of thing has: a thing's own number chooses one. */
export const VARIANTS = 16;
/** The flowers, by their colour (white, yellow, pink, blue, orange): a mix names `flowers`, and the place's own colour says which of these grows there. */
export const FLOWERS = Object.freeze(['daisy', 'buttercup', 'campion', 'bluebell', 'marigold']);
/** The kinds of thing, in the order of their rows on a sheet of pictures. */
export const KINDS = Object.freeze(['tuft', 'dry', 'fern', ...FLOWERS, 'stone', 'sandstone', 'bush', 'shrub', 'earth', 'log', 'mushroom', 'pad', 'tall', 'sward', 'straw']);
/**
 * How far a kind's pictures reach from their foot (world px): `[left, up, right, down]`. No picture of the kind draws
 * outside it, and it is no wider than they need (a kind has VARIANTS pictures and no others: the test measures them).
 */
export const CELL = Object.freeze({
  tuft: Object.freeze([2.8, 4.6, 3.0, 1.3]),
  dry: Object.freeze([3.4, 4.6, 2.8, 1.3]),
  fern: Object.freeze([3.6, 4.7, 3.5, 1.4]),
  daisy: Object.freeze([3.6, 3.4, 3.8, 1.6]),
  buttercup: Object.freeze([3.5, 3.0, 3.7, 1.5]),
  campion: Object.freeze([2.9, 3.0, 3.4, 1.2]),
  bluebell: Object.freeze([2.8, 3.1, 3.5, 1.5]),
  marigold: Object.freeze([2.9, 2.9, 3.4, 1.2]),
  stone: Object.freeze([3.4, 2.4, 4.3, 2.2]),
  sandstone: Object.freeze([3.0, 2.4, 4.0, 2.2]),
  bush: Object.freeze([3.8, 4.7, 4.8, 1.7]),
  shrub: Object.freeze([2.3, 3.5, 3.6, 1.5]),
  earth: Object.freeze([5.6, 3.0, 5.6, 3.0]),
  log: Object.freeze([4.9, 2.7, 6.1, 2.3]),
  mushroom: Object.freeze([3.7, 3.4, 3.7, 1.5]),
  pad: Object.freeze([4.4, 2.3, 4.8, 3.0]),
  tall: Object.freeze([4.7, 6.6, 4.7, 1.7]),
  sward: Object.freeze([1.9, 2.8, 1.9, 0.6]),
  straw: Object.freeze([2.1, 3.3, 2.0, 0.6]),
});
/** The layers' own numbers (each layer its own stream: a later layer never moves an earlier one). */
const LAYER = Object.freeze({ place: 11, thing: 23, picture: 41, crop: 53, patch: 67, under: 71, dense: 83 });
/** How wide the rim of a patch is, in the noise's own measure: over it the patch thins out to the country round it. */
/** A patch's cells (world px a side, on the board before its flattening), and from how far into a patch it is at its full (`patchAt`'s 0 … 1: below it, toward the rim, it thins). */
export const PATCH_CELL = RADIUS * 4;
export const PATCH_CORE = 0.5;
/** How much longer than wide a patch is drawn out, along a slant of its own: the least and the most. */
export const PATCH_LONG = Object.freeze([1.3, 2.5]);
/** How far from a tile's middle (hex radii, on the board before its flattening) a patch's tall grass keeps. */
export const PATCH_MIDDLE = 0.36;
/**
 * The corner of the board's hexes nearest a point (both on the board before its flattening: a hex's middle lies at
 * √3·R·(q + r/2), 1.5·R·r, its corners a radius from it — at its top and bottom and to either side of them).
 */
export function cornerNear(x, y) {
  const [q, r] = hexOf(x, y), hx = Math.sqrt(3) * RADIUS * (q + r / 2), hy = 1.5 * RADIUS * r;
  let best = [hx, hy - RADIUS], near = Infinity;
  for (let k = 0; k < 6; k++) {
    const a = Math.PI / 6 + (k * Math.PI) / 3, vx = hx + RADIUS * Math.cos(a), vy = hy + RADIUS * Math.sin(a), d = (vx - x) * (vx - x) + (vy - y) * (vy - y);
    if (d < near) { near = d; best = [vx, vy]; }
  }
  return best;
}
/** The hex of the board a point lies in (the point on the board before its flattening): `[q, r]`. */
function hexOf(x, y) {
  const rf = y / (1.5 * RADIUS), qf = x / (Math.sqrt(3) * RADIUS) - rf / 2, sf = -qf - rf;
  let q = Math.round(qf), r = Math.round(rf);
  const s = Math.round(sf), dq = Math.abs(q - qf), dr = Math.abs(r - rf), ds = Math.abs(s - sf);
  if (dq > dr && dq > ds) q = -r - s; else if (dr > ds) r = -q - s;
  return [q, r];
}
/**
 * A patch is a drift across the country, seen where it lies across hexes. Where its core lies in one hex and hardly
 * in the next — the other hexes about its middle are a lake, a field, a village, a site nobody holds, land of another
 * kind — what it sowed gathered in that one hex: "a flower tile" beside a keep, through four checks of the
 * photographs, wherever in the hex the patch's middle was put. So a hex lays what its patches sow by how the cores
 * lie on the hexes round it (`coreShare`): at its full where, beyond one of the edges a patch may run on over, the
 * next hex lies in a core at least `full` times as much as this hex does; not at all where none does `none` times as
 * much — the hex is then the meadow it would be without patches —; between the two, as much thinner. A hex that lies
 * in no core, at a patch's rim only, lays that rim as it is.
 * (Told by the hexes and not by the patch: two patches side by side, each mostly in a hex of its own, are one drift
 * across both — the west hills of the sample world —, and a rule that asked each patch for two hexes took one away.)
 */
export const PATCH_ACROSS = Object.freeze({ none: 0.15, full: 0.4 });
/** How thick (0 … 1) a hex lays a patch whose cores lie on `own` of it and on `next` of the next hex over an edge the patch may cross — the one of those hexes they lie on most. */
export const acrossOf = (own, next) => (own > 0 ? Math.max(0, Math.min(1, (next / own - PATCH_ACROSS.none) / (PATCH_ACROSS.full - PATCH_ACROSS.none))) : 1);
/** Where a hex is read for `coreShare` (hex radii from its middle): its middle, six points round it, twelve farther out. */
const COVER_AT = Object.freeze([[0, 0], ...Array.from({ length: 6 }, (_, k) => [0.45 * Math.cos((k * Math.PI) / 3), 0.45 * Math.sin((k * Math.PI) / 3)]), ...Array.from({ length: 12 }, (_, k) => [0.78 * Math.cos(Math.PI / 12 + (k * Math.PI) / 6), 0.78 * Math.sin(Math.PI / 12 + (k * Math.PI) / 6)])]);
const covers = new Map();
/**
 * What share of hex (q, r) of the board lies in the core of a patch of one layer (`patchAt` at `PATCH_CORE` or over
 * it): 0 … 1, read at COVER_AT's points of the hex. `layer`, `share`, `size` as `patchAt`'s. Kept: it is the same
 * every time, whatever stands on the land.
 */
export function coreShare(q, r, layer, share, size) {
  const key = `${layer}|${share}|${size}|${q},${r}`;
  let v = covers.get(key);
  if (v === undefined) {
    const hx = Math.sqrt(3) * RADIUS * (q + r / 2), hy = 1.5 * RADIUS * r;
    let n = 0;
    for (const [dx, dy] of COVER_AT) if (patchAt(hx + dx * RADIUS, (hy + dy * RADIUS) * FLATTEN, layer, share, size) >= PATCH_CORE) n++;
    if (covers.size > 40000) covers.clear();
    covers.set(key, (v = n / COVER_AT.length));
  }
  return v;
}
/**
 * How far inside a patch world point (x, y) lies: 0 outside every patch, toward 1 at a patch's middle. `layer`: which
 * patches (a land's j-th kind has its own); `share`: how often a cell holds one; `size`: its radius in hex radii
 * (each a little smaller or larger, and drawn out up to twice as long as wide along a slant of its own).
 */
export function patchAt(x, y, layer, share, size) {
  const G = PATCH_CELL, uy = y / FLATTEN, cx = Math.floor(x / G), cy = Math.floor(uy / G);
  let best = 0;
  for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) {
    const K = rng(hash32(cx + i, cy + j, 401 + layer * 17));
    if (K() >= share) continue;
    // (a patch's middle lies on a corner of the board's hexes — where three of them meet: about any other point a
    // patch a hex wide could lie in one hex and fill it "wall to wall", a flower tile, as the one beside a keep did
    // through the thirteenth and the fourteenth check; about a corner it lies across three)
    const [px, py] = cornerNear((cx + i + 0.18 + K() * 0.64) * G, (cy + j + 0.18 + K() * 0.64) * G), r = size * RADIUS * (0.72 + K() * 0.56), long = PATCH_LONG[0] + K() * (PATCH_LONG[1] - PATCH_LONG[0]), turn = K() * Math.PI;
    const ex = x - px, ey = uy - py, c = Math.cos(turn), s = Math.sin(turn), a = (ex * c + ey * s) / long, b = -ex * s + ey * c, d2 = (a * a + b * b) / (r * r);
    if (d2 < 1) best = Math.max(best, 1 - d2);
  }
  return best;
}
/**
 * How far from an edge of the hex beyond which a patch does not run on it has thinned to nothing … to its full (hex
 * radii: a band). A patch runs on over an edge beyond which the land is of this tile's kind and takes what a patch
 * sows; it thins toward land of another kind, and toward a field, a village or a road of its own kind (to such an
 * edge at its full, a patch was cut to the hex's shape: a tile of another colour, the fourth check).
 */
export const PATCH_FADE = 0.62;
/** Over how many of a hex's six edges a patch must be free to run on for the hex to carry it at its full: with fewer, as much thinner. */
// (three: with four, the hexes of a strip of hills two hexes wide — each free over three edges — carried their patches a quarter thinner)
export const PATCH_POCKET = 3;
/** In the core of a patch of flowers: what share of the sward's own places carry flowers too. */
export const PATCH_DENSE = 0.24;
/**
 * A patch from afar, where it is asked for (`setPatchHaze`: it is left out otherwise — below, at `hazeOn`): under
 * each thing a patch has sown lies a soft dab of the patch's own tone — the lighter, fresher
 * green of a meadow in flower, the deeper green of a stand of tall grass, the pale straw of the plain's dry grass —
 * `[rgb, how strong at its middle, how wide, how high]` (world px). The dabs of a patch run into one another; where
 * the patch thins — toward its rim, toward land of another kind, about a tile's middle — so do they: the haze has the
 * patch's own shape and no edge of its own. It is what a patch is at the distance the page opens at, where a flower's
 * head is less than a pixel and a patch was not seen at all (the seventh check: "no difference on the ground").
 * In the ground's own hues only, never in a flower's colour: a soft red, yellow or blue lying on the land is a
 * nation's colour here — the map's sign for whose the land is.
 */
export const HAZE = Object.freeze({
  // (how strong: a dab is two things' spacing wide, so where a patch is at its full four or five lie over one
  // another and the ground is about a third of the way to the haze's colour — a meadow in flower —, a quarter of
  // the way for the plain's dry grass. Dabs a third narrower and stronger at their middles gave the same paint in
  // spots: at the distance the page opens at a patch was a sprinkle of dots still, and the twelfth check saw no haze
  // at any distance. A stand of tall grass is laid weaker: a hex darker than its neighbours is another terrain — the
  // fifth check)
  // (a meadow in flower a step stronger after the thirteenth check, which saw its tone "only by switching between
  // the two" pictures — with it and without. Not a nation's colour: the white nation's land is washed blue-grey.
  // Since the fourteenth check a patch's core is sown about twice as thick (`PATCH_DENSE`), so there twice as many
  // dabs lie over one another and the core is lighter than its rim: the tone thins outward as the flowers do)
  flowers: Object.freeze(['208,222,136', 0.27, 11.5, 6.9]),
  tall: Object.freeze(['44,84,36', 0.2, 12, 7.2]),
  dry: Object.freeze(['232,224,188', 0.24, 12, 7.2]),
});
const HAZES = Object.freeze(Object.keys(HAZE));
// (left out unless asked for. Since a patch's core is sown thick a meadow in flower is seen at the distance the page
// opens at by its flowers alone, and the fifteenth check, shown the same hills with the tone and without, read the
// ones without as flowers and the ones with as "bleached": the tone turned the yellow heads to cream, and lifted a
// nation's own wash where it lay under a patch — a marked tile)
let hazeOn = false;
/** Lay the patches' hazes (for comparing the two: the living map's `?haze=1`), or leave them out as they are left unless asked for. */
export function setPatchHaze(on) { hazeOn = on === true; }
/** The sward grows in clumps: how fast the fine noise that says where changes (noise px a world px), what share of the land it leaves barer, and how much of the sward stays there. */
export const SWARD_CLUMP = Object.freeze({ pace: 2.3, bare: 0.4, thin: 0.22 });
/** A thing's foot keeps this far inside its hex's edge where nothing asks for more (world px): just off the grid's line. */
export const INSET = RADIUS * 0.03;
/**
 * Where the scatter keeps clear, in hex radii: of an edge a border's line runs along; of an edge with water beyond
 * (the shore's own band); of an edge beyond which the land is not painted (the rim where the survey fades into the
 * chart: a tuft there stood on paper); of the middle of a site nobody holds (its ring of stones).
 */
// (the rim: half a radius. At a third, sprigs still lay where the paint had begun to fade — "on paper", the fifth check)
export const CLEAR = Object.freeze({ border: 0.15, shore: 0.2, rim: 0.5, site: 0.62 });
/** The set of places the scatter is laid at: a square of the world `size` px wide, repeated; found through squares `bucket` px wide. */
export const POINTS = Object.freeze({ size: 256, bucket: 32, tries: 10 });
/**
 * The second pass (`landOver`): from how much larger than it was made a province's bitmap is shown (`from`; below it
 * the bitmap is as fine as the screen); while the camera travels a new sheet of pictures is made only from `travel`
 * (a zoom passes through finenesses it does not stay at); how many sheets of pictures are kept; how many tiles'
 * lists; how many tiles' crops.
 */
export const CRISP = Object.freeze({ from: 1.08, travel: 1.3, sheets: 9, tiles: 3000, crops: 24 });
/**
 * A thing in shade: how much darker than its land's usual ground the ground under it must be for the first and the
 * second step of shade (shares of the usual), and how dark each step lays over the thing's picture.
 */
export const SHADE = Object.freeze({ under: Object.freeze([0.9, 0.76]), dark: Object.freeze([0, 0.17, 0.32]), tint: '20,28,22' });

const { rock: ROCK } = GROUND_PALETTE;
const COLOURS = Object.freeze({
  // (grass: the meadow's own greens, a step either way — lighter it stood off the ground it grows from)
  tuft: Object.freeze(['#4f7a33', '#5e8a39', '#6a943e', '#446d2d']),
  // (dry grass of the plains: the plain's own olive gold, a step off it either way — paler it read as bone)
  dry: Object.freeze(['#9a8a47', '#a99853', '#84763a', '#8f8e4c']),
  fern: Object.freeze(['#2f5a2e', '#3d6e36', '#254a27', '#4c7f3e']),
  /** Tall grass: the meadow's greens a step darker (it stands in its own shade), and the straw of its heads. */
  tall: Object.freeze(['#416d2c', '#4d7b33', '#5a8839', '#386026']),
  seed: '#b9b46c',
  /** The sward's blades: the ground's own green and straw, a shade lighter and a shade darker, thin (they are the ground's surface: they do not stand off it). */
  sward: Object.freeze(['rgba(118,160,72,.62)', 'rgba(52,92,38,.5)', 'rgba(100,146,62,.56)', 'rgba(40,76,32,.44)']),
  straw: Object.freeze(['rgba(196,180,108,.62)', 'rgba(118,104,54,.5)', 'rgba(178,162,94,.56)', 'rgba(98,88,46,.44)']),
  /** The flowers' heads, in the order of FLOWERS. */
  // (the white a cream, a step under the stones of a site's ring: as white as those, a meadow's daisies were the same
  // white dots as the ring that marks a site, and brighter — the fourth check)
  flowers: Object.freeze(['#e2dcc2', '#ecce62', '#e2a1b0', '#a3b7e3', '#eaac5a']),
  /** A bush in leaf: the greens of the woods' own crowns (lighter it read as a cabbage). */
  bush: Object.freeze([Object.freeze({ lit: '#6f9044', mid: '#557634', shade: '#40602a', deep: '#304a22' }), Object.freeze({ lit: '#688a44', mid: '#4f7033', shade: '#3c5a29', deep: '#2d4520' })]),
  /** A dry shrub of the plains: the plain's own straw, greyed (greener it was a cabbage in a plot). */
  shrub: Object.freeze({ lit: '#a39a66', mid: '#878053', shade: '#6c6642', deep: '#565134' }),
  cap: Object.freeze(['#b5533a', '#c9a26a', '#a8643c', '#d8c9a6']),
});
const EDGE_DIRS = [[0, -1], [-1, 0], [-1, 1], [0, 1], [1, 0], [1, -1]];
/** The map's own painters of the land's use besides fields (map/landuse.mjs). */
const USE_PAINT = Object.freeze({ timber: paintTimber, quarry: paintQuarry, mine: paintMine });

const spare = (w, h) => (typeof OffscreenCanvas !== 'undefined' ? new OffscreenCanvas(w, h) : typeof document !== 'undefined' ? Object.assign(document.createElement('canvas'), { width: w, height: h }) : null);
/** A square of greys from `values` (0..1): `mid ± swing`, opaque. Null where no canvas can be made or read. */
function greys(size, values, swing) {
  const cv = spare(size, size), g = cv?.getContext?.('2d');
  if (!g?.createImageData) return null;
  const im = g.createImageData(size, size);
  for (let i = 0; i < values.length; i++) {
    const v = Math.max(0, Math.min(255, Math.round(128 + (values[i] - 0.5) * 2 * swing)));
    im.data[i * 4] = im.data[i * 4 + 1] = im.data[i * 4 + 2] = v; im.data[i * 4 + 3] = 255;
  }
  g.putImageData(im, 0, 0);
  return cv;
}
let mottleCv, grainCv;
const mottleTile = () => (mottleCv !== undefined ? mottleCv : (mottleCv = (() => {
  // (stretched to its whole range: a few octaves of value noise keep to the middle)
  const v = noiseTile(MOTTLE.size, { cells: MOTTLE.cells, octaves: MOTTLE.octaves, from: 7001 });
  let lo = 1, hi = 0; for (const x of v) { if (x < lo) lo = x; if (x > hi) hi = x; }
  for (let i = 0; i < v.length; i++) v[i] = (v[i] - lo) / Math.max(1e-6, hi - lo);
  return greys(MOTTLE.size, v, MOTTLE.swing);
})()));
const grainTile = () => (grainCv !== undefined ? grainCv : (grainCv = (() => {
  const R = rng(9001), v = new Float32Array(GRAIN.size * GRAIN.size);
  for (let i = 0; i < v.length; i++) v[i] = (R() + R()) / 2;   // (two throws: fewer extremes than one)
  return greys(GRAIN.size, v, GRAIN.swing);
})()));

// ------------------------------------------------------------------ how thick, and which kind: two slow noises
const FIELD_SIZE = 256;
let driftFields = null;
/** The two fields, each a tile of FIELD_SIZE² values spread evenly over 0..1 (a share of a mix is then that share of the land). */
function drifts() {
  if (driftFields) return driftFields;
  const even = (cells, from) => {
    const v = noiseTile(FIELD_SIZE, { cells, octaves: 2, from }), sorted = Float32Array.from(v).sort(), out = new Float32Array(v.length);
    for (let i = 0; i < v.length; i++) {
      let lo = 0, hi = sorted.length;
      while (lo < hi) { const mid = (lo + hi) >> 1; if (sorted[mid] < v[i]) lo = mid + 1; else hi = mid; }
      out[i] = lo / sorted.length;
    }
    return out;
  };
  return (driftFields = { thick: even(6, 7101), kind: even(8, 7102), near: even(7, 7103) });
}
const fieldAt = (tile, x, y) => { const n = FIELD_SIZE, xi = ((Math.floor(x) % n) + n) % n, yi = ((Math.floor(y) % n) + n) % n; return tile[yi * n + xi]; };
/**
 * How thickly the land is sown at world point (x, y): 0 (bare) … 1 (thickest). Two noises together, a wide one and a
 * near one (their repeats do not fall together within many screens), spread evenly over 0..1 again.
 */
export const thickAt = (x, y) => {
  const F = drifts(), a = DRIFT.share, u = a * fieldAt(F.thick, x * DRIFT.wide + 31, y * DRIFT.wide + 57) + (1 - a) * fieldAt(F.near, x * DRIFT.near + 5, y * DRIFT.near + 83);
  // (a weighted mean of two even numbers lies oftener in the middle: this spreads it evenly again)
  return u < a ? (u * u) / (2 * a * (1 - a)) : u <= 1 - a ? (u - a / 2) / (1 - a) : 1 - ((1 - u) * (1 - u)) / (2 * a * (1 - a));
};
/**
 * A slow noise across the country at world point (x, y): 0 … 1, spread evenly, changing `pace` noise px a world px
 * (0.1: the same over a few hexes); `ox`, `oy`: which part of the field is read (two readers that should not agree
 * read different parts). For what belongs to a stretch of country and not to a hex: living/detail/flora.mjs.
 */
export const slowAt = (x, y, pace = 0.1, ox = 0, oy = 0) => fieldAt(drifts().thick, x * pace + ox, y * pace + oy);
/** Which of a mix's drifts lies at world point (x, y): 0 … 1, the same over a patch of a hex or so. */
export const driftAt = (x, y) => fieldAt(drifts().kind, x * DRIFT.kind + 113, y * DRIFT.kind + 7);
/** Which colour the flowers are at world point (x, y): 0 … FLOWERS.length − 1, the same over a patch (a meadow's flowers stand in drifts of one colour). */
// (read more slowly than the drifts themselves: a drift of flowers is of one colour, and the next drift of another)
export const hueAt = (x, y) => Math.min(FLOWERS.length - 1, Math.floor(fieldAt(drifts().thick, x * DRIFT.hue + 171, y * DRIFT.hue + 193) * FLOWERS.length));

// ------------------------------------------------------------------ the places: one set, repeated across the world
const pointTiles = new Map();
/** No places: what a spacing that is no number of at least a world px is given. */
const NO_PLACES = Object.freeze({ pts: new Float32Array(0), buckets: Object.freeze(Array.from({ length: (POINTS.size / POINTS.bucket) ** 2 }, () => Object.freeze([]))), r: 0 });
/**
 * The places for a spacing of `r` world px: a square of the world POINTS.size wide, sampled so that no two places are
 * nearer than `r` — across the square's own edges too, so it can be laid side by side without a seam (Bridson's
 * Poisson-disc sampling on a torus) — `{pts: Float32Array [x, y, …], buckets: [[index, …], …]}`. The same every time.
 * A spacing that is no number, or below a world px, has none (`NO_PLACES`).
 */
export function pointTile(r) {
  // (with no number the search below never ends — no place is ever too near —, and a spacing toward 0 asks for more
  // places than any picture holds: a table that lost its spacing would have stopped the page)
  if (!(r >= 1 && r < Infinity)) return NO_PLACES;
  const key = Math.round(r * 100);
  const had = pointTiles.get(key);
  if (had) return had;
  const n = POINTS.size, R = rng(hash32(key, 7, LAYER.place)), gw = Math.ceil((n * Math.SQRT2) / r), cell = n / gw;
  const grid = new Int32Array(gw * gw).fill(-1), pts = [], active = [];
  const wrap = v => ((v % n) + n) % n, mod = i => ((i % gw) + gw) % gw;
  const free = (x, y) => {
    const gx = Math.floor(x / cell), gy = Math.floor(y / cell);
    for (let j = -2; j <= 2; j++) for (let i = -2; i <= 2; i++) {
      const q = grid[mod(gy + j) * gw + mod(gx + i)];
      if (q < 0) continue;
      let dx = Math.abs(pts[q * 2] - x), dy = Math.abs(pts[q * 2 + 1] - y);
      if (dx > n / 2) dx = n - dx;
      if (dy > n / 2) dy = n - dy;
      if (dx * dx + dy * dy < r * r) return false;
    }
    return true;
  };
  const add = (x, y) => { grid[Math.min(gw - 1, Math.floor(y / cell)) * gw + Math.min(gw - 1, Math.floor(x / cell))] = pts.length / 2; active.push(pts.length / 2); pts.push(x, y); };
  add(R() * n, R() * n);
  while (active.length) {
    const ai = Math.floor(R() * active.length), a = active[ai];
    let placed = false;
    for (let t = 0; t < POINTS.tries && !placed; t++) {
      const ang = R() * Math.PI * 2, d = r * (1 + R()), x = wrap(pts[a * 2] + Math.cos(ang) * d), y = wrap(pts[a * 2 + 1] + Math.sin(ang) * d);
      if (free(x, y)) { add(x, y); placed = true; }
    }
    if (!placed) { active[ai] = active[active.length - 1]; active.pop(); }
  }
  const bw = n / POINTS.bucket, buckets = Array.from({ length: bw * bw }, () => []);
  for (let i = 0; i < pts.length / 2; i++) buckets[Math.min(bw - 1, Math.floor(pts[i * 2 + 1] / POINTS.bucket)) * bw + Math.min(bw - 1, Math.floor(pts[i * 2] / POINTS.bucket))].push(i);
  const tile = { pts: Float32Array.from(pts), buckets, r };
  pointTiles.set(key, tile);
  return tile;
}
/** The six ways out of a hex (EDGE_DIRS), as unit vectors on the board before its flattening, and how far its edge lies from its middle. */
const EDGE_OUT = Object.freeze({
  away: Object.freeze(EDGE_DIRS.map(([dq, dr]) => { const x = Math.sqrt(3) * (dq + dr / 2), y = 1.5 * dr, d = Math.hypot(x, y); return Object.freeze([x / d, y / d]); })),
  apothem: (RADIUS * Math.sqrt(3)) / 2,
});

/** Whether (px, py) lies inside the convex polygon `pts` (given clockwise, as hexPoints gives a hex). */
export function inside(pts, px, py) {
  for (let i = 0; i < pts.length; i++) {
    const [ax, ay] = pts[i], [bx, by] = pts[(i + 1) % pts.length];
    if ((bx - ax) * (py - ay) - (by - ay) * (px - ax) < 0) return false;
  }
  return true;
}

/** A site nobody holds: a tile that carries a site which is no village, no camp and no free city (the map draws its ring of stones). */
const vacantSite = t => t.site !== undefined && t.state !== 1 && t.state !== 2 && t.state !== 5;
/**
 * Whether the middle tile of a first-ring Province is land like any other in this season. The map's painter draws a
 * Seat's camp there unless the season says its rings 0–1 are ordinary land (map/sprites.mjs centreLand, which the
 * page sets from the season's own record: map/world.mjs centreIsLand — the main line's, since this detail was
 * written). Whoever puts the detail on the map hands that word over (living/index.mjs); without it: a camp, as before.
 */
let centreFree = () => false;
export function setCentreFree(fn) { centreFree = typeof fn === 'function' ? fn : () => false; }
const seatAt = t => { if (!(t.centre && t.ring === 1)) return false; try { return centreFree() !== true; } catch { return true; } };
/**
 * Whether a tile's ground takes the scatter: land or open water the viewer has painted, with nothing of its own on it
 * (a site nobody holds takes it round its ring: `scatterOf` keeps the ring clear).
 * `used`: the tiles that carry a picture of the land's use (fields, a yard, a quarry, a mine).
 */
export function takesScatter(t, used = null) {
  // (not the survey's fringe: its ground is painted, and fades into the chart's paper across the tile — what was
  // scattered there stood on the paper)
  if (!t || t.cloud || !(t.lv >= L2) || !SCATTER[t.name]) return false;
  if ((t.site !== undefined && !vacantSite(t)) || t.river || t.road || t.camp || t.relic || t.waystone || seatAt(t)) return false;
  return !used?.has(t);
}

/**
 * What is scattered on tile `t`: `[{x, y, kind, v}]` in world px, back to front; `v` (0..VARIANTS−1) which picture of
 * its kind each is. The same list every time. The places are the world's (`pointTile`): those that lie in this hex.
 * `clear`: how far the scatter keeps from each of the hex's six edges (world px, in the order of the six ways out:
 * north-west … — `EDGE_DIRS`), where something asks for more than INSET. `open(dq, dr)`: whether the neighbour that
 * way is water too (a water tile keeps what floats on it off its coast). `same(e)`: whether a patch runs on over the
 * tile's e-th edge — the land beyond it is this tile's kind and carries what a patch sows.
 */
export function scatterOf(t, { open = () => true, clear = null, same = () => true } = {}) {
  const S = SCATTER[t.name];
  if (!S) return [];
  // (the edges beyond which the land is another kind: a patch thins toward them)
  const others = S.patches ? EDGE_OUT.away.map((v, e) => (same(e) ? null : v)) : null;
  // (a hex over none of whose edges a patch runs on carries none: thinned toward all six, a patch was a round of
  // flowers in the middle of one hex among fields — "a flower tile", the twelfth check. A patch is seen where it
  // lies across two hexes or more)
  const patches = others?.some(o => !o) ? S.patches : null;
  // (and a hex in a pocket — a patch may run on over one or two of its edges only — carries it thin: sown thick, the
  // one free hex beside a keep was filled "wall to wall" inside its own border, a flower tile still — the thirteenth
  // check. `PATCH_POCKET`: over how many edges a patch must be free to run on for the hex to carry it at its full)
  const pocket = others ? Math.min(1, others.filter(o => !o).length / PATCH_POCKET) : 1;
  // (and a patch is a drift across hexes: each of the tile's patches — the j-th kind — is laid as thick as its cores
  // lie on the next hex over an edge it may cross as they do on this one: `PATCH_ACROSS`. The hexes are the board's
  // own, found from where the tile lies)
  const land = Object.keys(SCATTER).indexOf(t.name), [q0, r0] = hexOf(t.x, t.y / FLATTEN);
  const across = patches ? patches.map(([, share, , size], j) => {
    const own = coreShare(q0, r0, land * 7 + j, share, size);
    if (!(own > 0)) return 1;
    let next = 0;
    EDGE_DIRS.forEach(([dq, dr], e) => { if (!others[e]) next = Math.max(next, coreShare(q0 + dq, r0 + dr, land * 7 + j, share, size)); });
    return acrossOf(own, next);
  }) : null;
  const coast = t.name === 'water' && EDGE_DIRS.some(([dq, dr]) => !open(dq, dr));
  const hex = hexPoints(t.x, t.y, coast ? RADIUS * 0.46 : INSET), xs = hex.map(p => p[0]), ys = hex.map(p => p[1]);
  const x0 = Math.min(...xs), y0 = Math.min(...ys), x1 = Math.max(...xs), y1 = Math.max(...ys);
  const tile = pointTile(S.r), n = POINTS.size, B = POINTS.bucket, bw = n / B;
  // (a site nobody holds: its ring of stones stands in a hole the sward keeps out of, and no thing lies on its tile
  // at all — between the ring's hole and the clear band along a border only a thin strip was left, and the sprigs in
  // it stood in a row along the tile's edge: "planted hedgerows", the fifth check)
  const site = vacantSite(t), hole = site ? CLEAR.site * RADIUS : 0;
  const out = [];
  // (`dense`: the tile's patch of flowers, where one of its places lies in that patch's core — `[layer, share, size, how thick the tile lays it: across[j]]`)
  let dense = null;
  if (!site) for (let by = Math.floor(y0 / B); by <= Math.floor(y1 / B); by++) for (let bx = Math.floor(x0 / B); bx <= Math.floor(x1 / B); bx++) {
    const cx = Math.floor(bx / bw), cy = Math.floor(by / bw);
    for (const i of tile.buckets[(((by % bw) + bw) % bw) * bw + (((bx % bw) + bw) % bw)]) {
      const x = tile.pts[i * 2] + cx * n, y = tile.pts[i * 2 + 1] + cy * n;
      if (x < x0 || x > x1 || y < y0 || y > y1 || !inside(hex, x, y)) continue;
      const dx = x - t.x, dy = (y - t.y) / FLATTEN;
      // (clear of an edge that asks for it: how far the place lies from that edge, on the board before its flattening)
      if (clear && EDGE_OUT.away.some(([ax, ay], e) => clear[e] > 0 && EDGE_OUT.apothem - (dx * ax + dy * ay) < clear[e])) continue;
      const K = rng(hash32(i + cx * 8191, cy * 131 + land, LAYER.thing));
      // (a patch of one thing, sown thick: a meadow in flower, tall grass, tussocks — its own stream of numbers, so
      // the country round it is the country it would be without the patch)
      if (patches) {
        const P = rng(hash32(i + cx * 8191, cy * 131 + land, LAYER.patch));
        let own = null;
        // (a patch has no edge of its own: it thins over a band at its rim, and toward an edge of the hex beyond which
        // the land is another kind — a patch that filled one hex of meadow among plains to its six edges was a tile
        // of another colour, the fourth check: a bonus tile)
        let fade = 1;
        for (const o of others) if (o) fade = Math.min(fade, (EDGE_OUT.apothem - (dx * o[0] + dy * o[1])) / (PATCH_FADE * RADIUS));
        patches.some(([name, share, keep, size], j) => {
          // (tall grass keeps off the tile's middle: a host stands there, and clumps as tall as its feet stood on
          // the spot — the sixth check)
          if (name === 'tall' && Math.hypot(dx, dy) < PATCH_MIDDLE * RADIUS) return false;
          const in0 = patchAt(x, y, land * 7 + j, share, size);
          if (in0 <= 0) return false;
          if (name === 'flowers' && in0 >= PATCH_CORE) dense = [land * 7 + j, share, size, across[j]];
          if (P() < Math.min(1, in0 / PATCH_CORE) * keep * Math.max(0, Math.min(1, fade)) * pocket * across[j]) own = name;
          return true;
        });
        // (`haze`: which patch sowed it — the patch's tone is laid under it: `HAZE`)
        if (own) { out.push({ x, y, kind: own === 'flowers' ? FLOWERS[hueAt(x, y)] : own, v: Math.floor(P() * VARIANTS), haze: own }); continue; }
      }
      // (thick here and bare there: the country is not sown evenly)
      if (K() > S.keep * (DRIFT.thin + DRIFT.span * thickAt(x, y))) continue;
      // (what lies singly lies anywhere, as often as its share; the rest grows in drifts: the place's own drift, a
      // little off it either way, read along the kinds that drift)
      const one = K(), off = K();
      let kind = null, acc = 0;
      for (const [name, share, how] of S.mix) if (how === 'even') { acc += share; if (one < acc) { kind = name; break; } }
      if (!kind) {
        let pick = Math.max(0, Math.min(0.9999, driftAt(x, y) + (off - 0.5) * DRIFT.jitter)) * (1 - acc);
        for (const [name, share, how] of S.mix) { if (how === 'even') continue; kind = name; if (pick < share) break; pick -= share; }
      }
      // (flowers stand in drifts of one colour: the flower of the colour that grows here)
      if (kind === 'flowers') kind = FLOWERS[hueAt(x, y)];
      out.push({ x, y, kind, v: Math.floor(K() * VARIANTS) });
    }
  }
  // ---- the sward: the ground's own fine marks, from a closer set of places of its own (`under`). Thicker where the
  // country is, as the things are, and never none: it is the ground's surface, not things on it
  if (S.under) {
    const U = S.under, ut = pointTile(U.r);
    for (let by = Math.floor(y0 / B); by <= Math.floor(y1 / B); by++) for (let bx = Math.floor(x0 / B); bx <= Math.floor(x1 / B); bx++) {
      const cx = Math.floor(bx / bw), cy = Math.floor(by / bw);
      for (const i of ut.buckets[(((by % bw) + bw) % bw) * bw + (((bx % bw) + bw) % bw)]) {
        const x = ut.pts[i * 2] + cx * n, y = ut.pts[i * 2 + 1] + cy * n;
        if (x < x0 || x > x1 || y < y0 || y > y1 || !inside(hex, x, y)) continue;
        const dx = x - t.x, dy = (y - t.y) / FLATTEN;
        if (hole > 0 && Math.hypot(dx, dy) < hole) continue;
        if (clear && EDGE_OUT.away.some(([ax, ay], e) => clear[e] > 0 && EDGE_OUT.apothem - (dx * ax + dy * ay) < clear[e])) continue;
        // (the core of a patch of flowers is sown thick: there some of the sward's own places — a closer set than the
        // things' — carry flowers too. A meadow in flower is a mass from afar, not a sprinkle: with the things' places
        // alone a patch was "about twenty specks of a pixel or two over four hexes", the fourteenth check. Toward its
        // rim the patch is sown as it was, so it thins outward from its middle)
        if (dense && patchAt(x, y, dense[0], dense[1], dense[2]) >= PATCH_CORE) {
          const D = rng(hash32(i + cx * 8191, cy * 131 + land, LAYER.dense));
          let fade = 1;
          for (const o of others) if (o) fade = Math.min(fade, (EDGE_OUT.apothem - (dx * o[0] + dy * o[1])) / (PATCH_FADE * RADIUS));
          // (`under`: it lies at one of the sward's places, not at one of the things': nearer its neighbours than a thing is)
          if (D() < PATCH_DENSE * Math.max(0, Math.min(1, fade)) * pocket * dense[3]) { out.push({ x, y, kind: FLOWERS[hueAt(x, y)], v: Math.floor(D() * VARIANTS), haze: 'flowers', under: true }); continue; }
        }
        const K = rng(hash32(i + cx * 8191, cy * 131 + land, LAYER.under));
        // (in clumps: a fine noise of its own leaves small bare spots between them — sown evenly the sward was a
        // carpet of one mark, the fourth check)
        const clump = slowAt(x, y, SWARD_CLUMP.pace, 811, 643) < SWARD_CLUMP.bare ? SWARD_CLUMP.thin : 1;
        if (K() > U.keep * (U.thin + (1 - U.thin) * thickAt(x, y)) * clump) continue;
        out.push({ x, y, kind: U.kind, v: Math.floor(K() * VARIANTS) });
      }
    }
  }
  out.sort((a, b) => a.y - b.y || a.x - b.x);
  return out;
}

// ------------------------------------------------------------------ the things
/**
 * A tuft: blades standing close from one foot, the tallest in the middle; returns the tips of the two tallest (for
 * what a kind sets on them). (Three or four blades spread wide were drawn first: they read as a three-pronged sprig.)
 */
const blades = (g, x, y, R, cols, s, lean = 0) => {
  // (no taller than a house's door is high: beside the gate a tuft four px tall was as tall as the doors)
  const n = 5 + Math.floor(R() * 4), h = (1.9 + R() * 1.3) * s, tips = [];
  g.fillStyle = 'rgba(26,44,18,.2)'; g.beginPath(); g.ellipse(x + 0.3 * s, y + 0.16 * s, 1.6 * s, 0.55 * s, 0, 0, Math.PI * 2); g.fill();
  for (let i = 0; i < n; i++) {
    const k = i / (n - 1) - 0.5, a = k * 1.05 + (R() - 0.5) * 0.28 + lean, len = h * (1 - Math.abs(k) * 0.55) * (0.74 + R() * 0.5);
    const tx = x + k * 1.5 * s + Math.sin(a) * len, ty = y - Math.cos(a) * len * 0.92;
    g.strokeStyle = cols[Math.floor(R() * cols.length)]; g.lineWidth = (0.4 + R() * 0.26) * s;
    g.beginPath(); g.moveTo(x + k * 1.5 * s, y); g.quadraticCurveTo(x + k * 1.5 * s + Math.sin(a) * len * 0.3, y - len * 0.62, tx, ty); g.stroke();
    tips.push([tx, ty, len]);
  }
  return tips.sort((a, b) => b[2] - a[2]).slice(0, 2);
};
/**
 * A mark of the sward. Not one mark: by its own number a single blade, a pair leaning apart, a few side by side, a
 * bent blade with a shorter one, or a fleck lying flat — unlike in size. (Two to four straight blades, every mark,
 * were "one three-blade shape in two or three sizes": a carpet, the fourth check.)
 */
const sward = (g, x, y, R, s, cols) => {
  const form = R(), k = 0.7 + R() * 0.8, pick = () => cols[Math.floor(R() * cols.length)];
  const blade = (bx, h, lean, w) => { g.strokeStyle = pick(); g.lineWidth = w * s; g.beginPath(); g.moveTo(bx, y); g.lineTo(bx + lean, y - h); g.stroke(); };
  if (form < 0.22) blade(x, (0.9 + R() * 0.9) * s * k, (R() - 0.5) * 0.7 * s, 0.3 + R() * 0.12);
  // (a pair from one foot, leaning apart, unlike in length: two upright strokes side by side were a stitch, and a few of them in a row a seam)
  else if (form < 0.44) { const sp = (0.5 + R() * 0.5) * s; blade(x, (0.9 + R() * 0.7) * s * k, -sp * (0.7 + R() * 0.6), 0.26 + R() * 0.1); blade(x, (0.5 + R() * 0.6) * s * k, sp, 0.26 + R() * 0.1); }
  else if (form < 0.7) {
    // a few from one foot, fanned, the middle ones the taller (side by side and upright they were the teeth of a comb)
    const n = 3 + Math.floor(R() * 2);
    for (let i = 0; i < n; i++) { const f = i / (n - 1) - 0.5; blade(x + f * 0.5 * s, (0.6 + R() * 0.7 + (0.5 - Math.abs(f)) * 0.7) * s * k, f * 1.5 * s + (R() - 0.5) * 0.3 * s, 0.24 + R() * 0.14); }
  } else if (form < 0.88) {
    // a blade bent over, a shorter one at its foot
    const side = R() < 0.5 ? -1 : 1, h = (1.0 + R() * 0.7) * s * k;
    g.strokeStyle = pick(); g.lineWidth = (0.26 + R() * 0.1) * s; g.beginPath(); g.moveTo(x, y); g.quadraticCurveTo(x + side * 0.2 * s, y - h, x + side * (0.8 + R() * 0.5) * s, y - h * 0.62); g.stroke();
    blade(x - side * 0.3 * s, h * 0.5, -side * 0.2 * s, 0.24);
  } else {
    // a fleck: a leaf lying flat
    const a = (R() - 0.5) * 1.2, len = (0.5 + R() * 0.5) * s * k;
    g.strokeStyle = pick(); g.lineWidth = (0.3 + R() * 0.14) * s; g.beginPath(); g.moveTo(x - Math.cos(a) * len, y - 0.3 * s - Math.sin(a) * len * 0.5); g.lineTo(x + Math.cos(a) * len, y - 0.3 * s + Math.sin(a) * len * 0.5); g.stroke();
  }
};
/**
 * A rounded form lit from the upper left: light where the light falls, turning to shade toward the lower right, and
 * no dark rim on its lit side (a rim all round reads as a hole in the meadow, not as a thing standing on it).
 */
const form = (g, x, y, rx, ry, pal) => {
  const gr = g.createRadialGradient?.(x - rx * 0.36, y - ry * 0.46, rx * 0.08, x - rx * 0.3, y - ry * 0.4, rx * 1.75);
  if (gr?.addColorStop) { gr.addColorStop(0, pal.lit); gr.addColorStop(0.36, pal.mid); gr.addColorStop(0.76, pal.shade); gr.addColorStop(1, pal.deep); g.fillStyle = gr; } else g.fillStyle = pal.mid;
  g.beginPath(); g.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2); g.fill();
};
// (soft to its rim: a flat dark ellipse under a bush was "a hard dark shadow", the third check — an edge of its own)
const shade = (g, x, y, rx, ry, a) => {
  const gr = g.createRadialGradient?.(0, 0, 0.16, 0, 0, 1);
  if (!gr?.addColorStop) { g.fillStyle = `rgba(22,26,14,${a})`; g.beginPath(); g.ellipse(x, y, rx, ry, 0.2, 0, Math.PI * 2); g.fill(); return; }
  gr.addColorStop(0, `rgba(22,26,14,${Math.min(1, a * 1.3)})`); gr.addColorStop(0.55, `rgba(22,26,14,${a * 0.7})`); gr.addColorStop(1, 'rgba(22,26,14,0)');
  g.save(); g.translate(x, y); g.scale(rx, ry); g.fillStyle = gr; g.beginPath(); g.arc(0, 0, 1, 0, Math.PI * 2); g.fill(); g.restore();
};
const dab = (g, x, y, rx, ry, rot, fill) => { g.fillStyle = fill; g.beginPath(); g.ellipse(x, y, rx, ry, rot, 0, Math.PI * 2); g.fill(); };
/** A stone of the land (see `stone` below): the rock of the mountains, a step under their lit face (as light as that it was the lightest mark on a hillside, and read as litter). */
const STONE = Object.freeze({ lit: ROCK.lit, mid: '#857c6b', shade: ROCK.mid, deep: ROCK.shade, top: 'rgba(206,198,178,.24)' });
/** A stone of the plains: the plain's own ochre, greyed (the mountains' grey rock on that yellow ground read as blue pebbles). */
const SANDSTONE = Object.freeze({ lit: '#b4a57c', mid: '#9b8c66', shade: '#7e7051', deep: '#5e533c', top: 'rgba(226,212,170,.26)' });
/** A stone lying in the grass, one in three with a smaller one beside it; `moss`: how often moss grows on it. */
/**
 * One stone as a lump: its outline a handful of points about a round, each its own distance out, joined by curves
 * (no oval: three checks in a row counted the same grey oval across a plain), lit from the upper left with a darker
 * facet down its lower right.
 */
const pebble = (g, x, y, rx, ry, R, pal) => {
  const m = 7, a0 = R() * Math.PI * 2, pts = [];
  for (let i = 0; i < m; i++) { const a = a0 + (i / m) * Math.PI * 2, k = 0.72 + R() * 0.36; pts.push([x + Math.cos(a) * rx * k, y + Math.sin(a) * ry * (Math.sin(a) > 0.2 ? Math.min(k, 0.84) : k)]); }
  const path = (from = 0, to = m) => {
    const mid = (i) => [(pts[i % m][0] + pts[(i + 1) % m][0]) / 2, (pts[i % m][1] + pts[(i + 1) % m][1]) / 2];
    g.beginPath(); g.moveTo(...mid(from));
    for (let i = from + 1; i <= to; i++) { const p = pts[i % m], q = mid(i); g.quadraticCurveTo(p[0], p[1], q[0], q[1]); }
  };
  const gr = g.createRadialGradient?.(x - rx * 0.36, y - ry * 0.46, rx * 0.08, x - rx * 0.3, y - ry * 0.4, rx * 1.75);
  if (gr?.addColorStop) { gr.addColorStop(0, pal.lit); gr.addColorStop(0.36, pal.mid); gr.addColorStop(0.76, pal.shade); gr.addColorStop(1, pal.deep); g.fillStyle = gr; } else g.fillStyle = pal.mid;
  path(); g.closePath(); g.fill();
  // its facet in shade: the part of its outline that faces the lower right, closed across the stone
  let k0 = 0;
  for (let i = 0; i < m; i++) { const a = a0 + (i / m) * Math.PI * 2; if (Math.cos(a - 0.6) > Math.cos(a0 + (k0 / m) * Math.PI * 2 - 0.6)) k0 = i; }
  path(k0 + m - 1, k0 + m + 1); g.lineTo(x + rx * (0.05 + R() * 0.2), y - ry * (0.1 + R() * 0.2)); g.closePath();
  // (a share of the alpha it is drawn at: set to 1 after, a stone drawn under a fainter alpha had the rest of itself
  // at full strength)
  const a = g.globalAlpha;
  g.fillStyle = pal.deep; g.globalAlpha = a * 0.46; g.fill(); g.globalAlpha = a;
};
const stone = (g, x, y, R, s, pal, moss) => {
  const rx = (0.9 + R() * 1.2) * s, ry = rx * (0.5 + R() * 0.26);
  shade(g, x + rx * 0.45, y + ry * 0.4, rx * 1.15, ry * 0.7, 0.24);
  // (a lesser stone against it, behind or beside: one in two)
  const two = R() < 0.5, side = R() < 0.5 ? -1 : 1, r2 = rx * (0.4 + R() * 0.2);
  if (two) { shade(g, x + side * rx * 0.9 + r2 * 0.4, y + 0.3 * s, r2 * 1.1, r2 * 0.45, 0.2); pebble(g, x + side * rx * 0.92, y - ry * 0.2 + 0.1 * s, r2, r2 * (0.56 + R() * 0.2), R, pal); }
  pebble(g, x, y - ry * 0.35, rx, ry, R, pal);
  // (its top catches a little light; moss on some; the grass comes up its foot)
  dab(g, x - rx * 0.26, y - ry * 0.7, rx * 0.36, ry * 0.22, -0.3, pal.top);
  if (R() < moss) dab(g, x + rx * 0.16, y - ry * 0.84, rx * 0.36, ry * 0.22, 0.2, 'rgba(92,128,60,.6)');
  g.strokeStyle = moss > 0 ? 'rgba(74,116,48,.8)' : 'rgba(150,134,70,.8)'; g.lineWidth = 0.28 * s;
  for (let i = 0; i < 3; i++) { const bx = x + (i - 1) * rx * 0.7 + (R() - 0.5) * 0.3 * s, h = (0.5 + R() * 0.5) * s; g.beginPath(); g.moveTo(bx, y + ry * 0.5); g.lineTo(bx + (R() - 0.5) * 0.4 * s, y + ry * 0.5 - h); g.stroke(); }
};

/**
 * A clump of leaf: a tall mass, a lower one beside it and a small one before them, unlike in size (three alike in a
 * dome read as a cabbage), the dark where they meet, a few leaves picked out.
 */
const clump = (g, x, y, r, R, pal) => {
  const side = R() < 0.5 ? -1 : 1;
  shade(g, x + r * 0.4, y + r * 0.1, r * 1.1, r * 0.34, 0.2);
  const parts = [[side * (0.5 + R() * 0.14), -0.4, 0.5 + R() * 0.1], [-side * (0.1 + R() * 0.16), -0.74, 0.74 + R() * 0.12], [-side * (0.44 + R() * 0.2), -0.28, 0.4 + R() * 0.1]];
  for (const [dx, dy, k] of parts) form(g, x + dx * r, y + dy * r, r * k, r * k * 0.9, pal);
  // (the dark where two masses meet; leaves in the light, leaves in the shade)
  dab(g, x + side * 0.22 * r, y - 0.36 * r, r * 0.16, r * 0.3, side * 0.3, 'rgba(26,46,22,.34)');
  for (let i = 0; i < 4; i++) { const a = Math.PI * (1.0 + R() * 0.7), d = R() * 0.6; dab(g, x - side * 0.12 * r + Math.cos(a) * d * r, y - r * 0.8 + Math.sin(a) * d * r * 0.6, r * (0.1 + R() * 0.05), r * (0.055 + R() * 0.03), -0.5, 'rgba(190,216,128,.26)'); }
  for (let i = 0; i < 3; i++) dab(g, x + (R() - 0.3) * 0.8 * r, y - (0.08 + R() * 0.4) * r, r * (0.11 + R() * 0.05), r * (0.06 + R() * 0.03), 0.4, 'rgba(30,52,24,.3)');
};

/**
 * A patch of flowers of one colour: the plants' own green under them, then the heads — few or many, close or loose
 * (never three alone: three pale dots are a face) — each with its own small shade, a speck in the middle of the
 * larger ones. (One size of patch, set down twenty times on a meadow, was confetti.)
 */
// (not one patch set down again and again: a patch is, by its own number, two or three heads by themselves, a loose
// handful, or a drift of a dozen drawn out along its own slant, its heads of two sizes — the fourth check counted "one
// cluster stamp repeated", and a row of them was a trail)
export const FLOWER_HEAD = 1.3;
const flowers = colour => (g, x, y, R, s) => {
  const size = R(), n = size < 0.3 ? 2 + Math.floor(R() * 2) : size < 0.72 ? 4 + Math.floor(R() * 3) : 7 + Math.floor(R() * 4);
  const long = 1 + R() * (n > 6 ? 0.9 : 0.4), turn = (R() - 0.5) * 1.8, reach = Math.min(3.0, (0.8 + R() * 0.4 + n * 0.14)) * s, small = R() < 0.5;
  // (the leaves they stand in: a soft dark-green bed, so the heads are flowers of a plant and not dots on the ground)
  shade(g, x + 0.2 * s, y - 0.7 * s, reach * 1.06, reach * 0.56, 0.13);
  blades(g, x, y, R, COLOURS.tuft, s * 0.6);
  const ct = Math.cos(turn), st = Math.sin(turn);
  for (let i = 0; i < n; i++) {
    const a = R() * Math.PI * 2, d = Math.sqrt(R()) * reach, ex = Math.cos(a) * d, ey = Math.sin(a) * d / long;
    // (`FLOWER_HEAD`: how much larger a head is than it was first drawn — at the distance the page opens at a head
    // was under a pixel, and a meadow in flower "a sprinkle you must search for": the twelfth and the thirteenth check)
    const fx = x + ex * ct - ey * st, fy = y - 0.9 * s + (ex * st + ey * ct) * 0.55, r = (small ? 0.26 + R() * 0.2 : 0.32 + R() * 0.3) * FLOWER_HEAD * s * (i % 3 === 2 ? 0.74 : 1);
    g.fillStyle = 'rgba(30,44,20,.3)'; g.beginPath(); g.arc(fx + 0.2 * s, fy + 0.24 * s, r, 0, Math.PI * 2); g.fill();
    g.fillStyle = colour; g.beginPath(); g.arc(fx, fy, r, 0, Math.PI * 2); g.fill();
    if (r > 0.52 * FLOWER_HEAD * s) { g.fillStyle = 'rgba(150,104,30,.55)'; g.beginPath(); g.arc(fx, fy, r * 0.32, 0, Math.PI * 2); g.fill(); }
  }
};
const THINGS = {
  tuft: (g, x, y, R, s) => { blades(g, x, y, R, COLOURS.tuft, s); },
  dry: (g, x, y, R, s) => {
    // dry grass: its two tallest stalks carry a head, a little paler than the stalk
    for (const [tx, ty] of blades(g, x, y, R, COLOURS.dry, s * 1.04, (R() - 0.5) * 0.4)) dab(g, tx, ty, 0.26 * s, 0.52 * s, (R() - 0.5) * 0.8, '#b9a862');
  },
  fern: (g, x, y, R, s) => { blades(g, x, y, R, COLOURS.fern, s * 1.12, (R() - 0.5) * 0.3); },
  // the sward: two to four short blades, no shade of their own
  sward: (g, x, y, R, s) => sward(g, x, y, R, s, COLOURS.sward),
  straw: (g, x, y, R, s) => sward(g, x, y, R, s, COLOURS.straw),
  // tall grass: two tufts grown together, half as tall again as the meadow's, its tallest stalks in seed
  tall: (g, x, y, R, s) => {
    blades(g, x - 0.9 * s, y - 0.3 * s, R, COLOURS.tall, s * 1.25, -0.08);
    for (const [tx, ty] of blades(g, x + 0.7 * s, y, R, COLOURS.tall, s * 1.5, (R() - 0.5) * 0.3)) dab(g, tx, ty, 0.24 * s, 0.56 * s, (R() - 0.5) * 0.7, COLOURS.seed);
  },
  ...Object.fromEntries(FLOWERS.map((name, i) => [name, flowers(COLOURS.flowers[i])])),
  stone: (g, x, y, R, s) => stone(g, x, y, R, s, STONE, 0.34),
  sandstone: (g, x, y, R, s) => stone(g, x, y, R, s, SANDSTONE, 0),
  bush: (g, x, y, R, s) => { clump(g, x, y, (1.7 + R() * 1.1) * s, R, COLOURS.bush[R() < 0.5 ? 0 : 1]); },
  shrub: (g, x, y, R, s) => {
    // a low dry shrub of the plains: bare twigs, a little dusty leaf low among them
    const r = (1.3 + R() * 0.7) * s, n = 4 + Math.floor(R() * 3);
    shade(g, x + r * 0.4, y + r * 0.1, r * 1.1, r * 0.34, 0.18);
    for (const [dx, dy, k] of [[-0.3, -0.34, 0.42 + R() * 0.1], [0.34, -0.3, 0.36 + R() * 0.1]]) form(g, x + dx * r, y + dy * r, r * k, r * k * 0.8, COLOURS.shrub);
    g.strokeStyle = 'rgba(96,78,44,.7)'; g.lineWidth = 0.28 * s;
    for (let i = 0; i < n; i++) { const k = (i / (n - 1) - 0.5) * 1.9 + (R() - 0.5) * 0.3, h = r * (0.8 + R() * 0.6); g.beginPath(); g.moveTo(x + k * r * 0.2, y); g.quadraticCurveTo(x + k * r * 0.5, y - h * 0.6, x + k * r * 0.8, y - h); g.stroke(); }
  },
  earth: (g, x, y, R, s) => {
    // a worn patch: the soil under the grass, soft at its rim
    const rx = (2.2 + R() * 2.4) * s, ry = rx * 0.5, gr = g.createRadialGradient?.(x, y, rx * 0.1, x, y, rx);
    if (!gr?.addColorStop) return;
    gr.addColorStop(0, 'rgba(126,100,60,.28)'); gr.addColorStop(1, 'rgba(126,100,60,0)');
    g.save(); g.translate(x, y); g.scale(1, ry / rx); g.translate(-x, -y); g.fillStyle = gr; g.beginPath(); g.arc(x, y, rx, 0, Math.PI * 2); g.fill(); g.restore();
  },
  log: (g, x, y, R, s) => {
    // a trunk long fallen: weathered, rounded at both ends, the stub of a bough, moss along its back. No sawn face
    // and no rings (a pale, clean end is a cut log: timber someone felled, and no record says so)
    const len = (3.4 + R() * 2.2) * s, a = (R() - 0.5) * 0.9, dx = Math.cos(a) * len, dy = Math.sin(a) * len * 0.5;
    shade(g, x + 0.6 * s, y + 0.7 * s, len * 0.9, 0.9 * s, 0.22);
    g.lineCap = 'round';
    g.strokeStyle = '#46341f'; g.lineWidth = 1.6 * s; g.beginPath(); g.moveTo(x - dx / 2, y - dy / 2); g.lineTo(x + dx / 2, y + dy / 2); g.stroke();
    g.strokeStyle = '#6c5335'; g.lineWidth = 0.6 * s; g.beginPath(); g.moveTo(x - dx * 0.4, y - dy * 0.4 - 0.4 * s); g.lineTo(x + dx * 0.4, y + dy * 0.4 - 0.4 * s); g.stroke();
    const k = (R() - 0.5) * 0.5;
    g.strokeStyle = '#46341f'; g.lineWidth = 0.6 * s; g.beginPath(); g.moveTo(x + dx * k, y + dy * k - 0.5 * s); g.lineTo(x + dx * k - 0.7 * s, y + dy * k - 1.5 * s); g.stroke();
    dab(g, x - dx * 0.18, y - dy * 0.18 - 0.62 * s, len * 0.17, 0.34 * s, a * 0.5, 'rgba(104,140,62,.6)');
    dab(g, x + dx * 0.24, y + dy * 0.24 - 0.56 * s, len * 0.1, 0.28 * s, a * 0.5, 'rgba(92,128,60,.5)');
  },
  mushroom: (g, x, y, R, s) => {
    // two to four on the wood's floor: a pale stem, a cap darker at its edge, a light on it
    const c = COLOURS.cap[Math.floor(R() * COLOURS.cap.length)], n = 2 + Math.floor(R() * 3);
    for (let i = 0; i < n; i++) {
      const mx = x + (i - (n - 1) / 2) * 1.5 * s + (R() - 0.5) * 0.6 * s, my = y + (R() - 0.5) * 0.9 * s, h = (0.9 + R() * 0.7) * s, r = (0.62 + R() * 0.4) * s;
      dab(g, mx + 0.3 * s, my + 0.1 * s, r * 0.9, r * 0.34, 0, 'rgba(18,30,14,.26)');
      g.strokeStyle = '#d9cfb6'; g.lineWidth = 0.42 * s; g.beginPath(); g.moveTo(mx, my); g.lineTo(mx, my - h); g.stroke();
      g.fillStyle = c; g.beginPath(); g.ellipse(mx, my - h, r, r * 0.62, 0, Math.PI, 0); g.fill();
      g.fillStyle = 'rgba(40,20,10,.26)'; g.beginPath(); g.ellipse(mx, my - h, r, r * 0.18, 0, 0, Math.PI * 2); g.fill();
      dab(g, mx - r * 0.34, my - h - r * 0.34, r * 0.24, r * 0.14, -0.4, 'rgba(255,244,220,.5)');
    }
  },
  // (no ripples: the water's own art has its glints. Arcs of light were laid on it first — an arc over a shorter arc
  // is a brow over a mouth, and a small lake grew a face —, then strokes; either way they stood beside the art's own
  // glints as a second kind of mark on one water)
  pad: (g, x, y, R, s) => {
    const n = 2 + Math.floor(R() * 2);
    for (let i = 0; i < n; i++) {
      const px = x + (R() - 0.5) * 5 * s, py = y + (R() - 0.5) * 2.4 * s, r = (0.9 + R() * 0.6) * s;
      g.fillStyle = 'rgba(20,50,50,.25)'; g.beginPath(); g.ellipse(px + 0.3 * s, py + 0.3 * s, r, r * 0.55, 0, 0, Math.PI * 2); g.fill();
      g.fillStyle = i % 2 ? '#5f9a4c' : '#6fa652'; g.beginPath(); g.ellipse(px, py, r, r * 0.55, 0, 0.5, Math.PI * 2); g.fill();
      dab(g, px - r * 0.3, py - r * 0.14, r * 0.34, r * 0.14, -0.2, 'rgba(196,226,150,.34)');
    }
  },
};
/** A number of a kind's own, from its name (not its place in KINDS: a kind added later does not change the others' pictures). */
const KIND_SEED = Object.freeze(Object.fromEntries(KINDS.map(k => [k, [...k].reduce((h, ch) => (h * 31 + ch.charCodeAt(0)) % 65521, 7)])));
/** The things too fine for a bitmap coarser than this many px a world px: left off there (the same places are kept for the rest). */
const FINE = new Set(['tuft', 'dry', 'fern', ...FLOWERS, 'mushroom', 'pad', 'earth', 'tall', 'sward', 'straw']);
/** By a kind's place in KINDS: whether it is a flower (a flower does not grow in deep shade: none is laid there). */
const IS_FLOWER = Object.freeze(KINDS.map(k => FLOWERS.includes(k)));

/**
 * Draw picture `v` of `kind` with its foot at (x, y), through `g` whose units are world px. The same picture for the
 * same kind and number, whatever draws it: a sheet of pictures, a bench, the apron of a mountain.
 */
export function paintThing(g, kind, v, x, y) {
  const paint = THINGS[kind];
  if (!paint || !g?.ellipse) return false;
  const R = rng(hash32(KIND_SEED[kind], v, LAYER.picture)), s = 0.9 + R() * 0.3;
  // (the context is given back as it was lent: a fallen trunk's round ends were the caller's line ends after it)
  g.save();
  paint(g, x, y, R, s, v);
  g.restore();
  return true;
}

// ------------------------------------------------------------------ a tile's list, kept
const lists = new Map();
/**
 * How far the scatter of land tile `t` keeps from each of its six edges (world px; 0: only INSET), by what lies
 * beyond the edge and along it: land that is not painted (the survey's rim), water (the shore), a border's line.
 */
export function clearOf(t, nameAt = () => null, paints = () => true) {
  return EDGE_DIRS.map(([dq, dr], e) => {
    if (t.name === 'water') return 0;
    const nb = nameAt(t.q + dq, t.r + dr);
    let c = nb === 'cloud' || !paints(t.q + dq, t.r + dr) ? CLEAR.rim : nb === 'water' ? CLEAR.shore : 0;
    if (t.wash?.edges?.[e]) c = Math.max(c, CLEAR.border);
    return c * RADIUS;
  });
}
/**
 * A tile's scatter, kept by the hex, its kind of land, what its edges ask for and (water) which neighbours are water:
 * `{n, xy, kind, v, shade}` — `shade` each thing's step of shade (0 none), read from the ground under it when the
 * tile's province was last baked (`shadeTiles`); 0 until then.
 */
function listOf(t, nameAt, paints, takes = null) {
  // (`mask`: the edges beyond which the land is of this tile's own kind — water's coast; `soft`: of those, the edges
  // beyond which the land also carries what a patch sows — no field, village, road or keep there, and no site nobody
  // holds: over such an edge a patch of one thing runs on, toward every other it thins, and by the hexes beyond such
  // edges it is told whether a patch lies across hexes here (`PATCH_ACROSS`). `takes(q, r)`: whether a hex's ground
  // carries what a patch sows, where the caller knows the hexes' tiles (`takesOf`); without it every tile of this
  // kind does)
  let mask = 0, soft = 0;
  EDGE_DIRS.forEach(([dq, dr], e) => { if (nameAt(t.q + dq, t.r + dr) === t.name) { mask |= 1 << e; if (!takes || takes(t.q + dq, t.r + dr)) soft |= 1 << e; } });
  const clear = clearOf(t, nameAt, paints);
  const key = `${t.q},${t.r}|${t.name}|${mask}.${soft}|${clear.map(c => Math.round(c)).join('.')}|${t.site !== undefined ? `s${t.state ?? ''}` : ''}`;
  let hit = lists.get(key);
  if (hit) { lists.delete(key); lists.set(key, hit); return hit; }
  const list = scatterOf(t, { clear, open: (dq, dr) => (mask >> EDGE_DIRS.findIndex(d => d[0] === dq && d[1] === dr)) & 1, same: e => (soft >> e) & 1 });
  // (`haze`: 0, or which patch sowed the thing — its place in HAZES and one)
  hit = { n: list.length, xy: new Float32Array(list.length * 2), kind: new Uint8Array(list.length), v: new Uint8Array(list.length), shade: new Uint8Array(list.length), haze: new Uint8Array(list.length) };
  list.forEach((it, i) => { hit.xy[i * 2] = it.x; hit.xy[i * 2 + 1] = it.y; hit.kind[i] = KINDS.indexOf(it.kind); hit.v[i] = it.v; hit.haze[i] = it.haze ? HAZES.indexOf(it.haze) + 1 : 0; });
  lists.set(key, hit);
  while (lists.size > CRISP.tiles) lists.delete(lists.keys().next().value);
  return hit;
}
const usedOf = use => { const used = new Set(); for (const e of use?.values?.() ?? []) for (const u of e.list ?? []) used.add(u.t); return used; };

/** The step of shade of a thing whose ground is `share` as light as its land's usual ground: 0, 1 or 2. */
export const shadeStep = share => (share < SHADE.under[1] ? 2 : share < SHADE.under[0] ? 1 : 0);
/**
 * Read, from a province's bitmap `g` (transform `m`: px a world px and where the world's origin lies), how light the
 * ground is under each thing of `tiles`, and set each thing's step of shade: against the usual lightness of the
 * ground under the things of its kind of land in this bitmap (their median). A thing on the shaded side of a
 * hill, under a wood's crowns or in a mountain's shadow is then drawn darker, as the ground it stands on is.
 * One reading of the bitmap; nothing is read where the context cannot be read. Returns how many things it set.
 */
function shadeTiles(g, m, tiles, used, nameAt, paints, takes = null) {
  const cv = g.canvas, res = m.a;
  if (!cv?.width || !g.getImageData) return 0;
  const want = [];
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const t of tiles) {
    if (!takesScatter(t, used) || t.name === 'water') continue;
    const L = listOf(t, nameAt, paints, takes);
    if (!L.n) continue;
    want.push([t, L]);
    for (let i = 0; i < L.n; i++) { const px = L.xy[i * 2] * res + m.e, py = L.xy[i * 2 + 1] * res + m.f; if (px < x0) x0 = px; if (px > x1) x1 = px; if (py < y0) y0 = py; if (py > y1) y1 = py; }
  }
  if (!want.length) return 0;
  const pad = Math.ceil(2 * res) + 1;
  const bx = Math.max(0, Math.floor(x0) - pad), by = Math.max(0, Math.floor(y0) - pad), bw = Math.min(cv.width, Math.ceil(x1) + pad + 1) - bx, bh = Math.min(cv.height, Math.ceil(y1) + pad + 1) - by;
  if (!(bw > 0 && bh > 0)) return 0;
  let data = null;
  try { data = g.getImageData(bx, by, bw, bh).data; } catch { return 0; }
  // (how light the ground is about a point: nine readings a world px and a half apart)
  const step = Math.max(1, Math.round(1.5 * res));
  const lightAt = (px, py) => {
    let sum = 0, n = 0;
    for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) {
      const xx = Math.round(px) - bx + i * step, yy = Math.round(py) - by + j * step;
      if (xx < 0 || yy < 0 || xx >= bw || yy >= bh) continue;
      const o = (yy * bw + xx) * 4;
      if (data[o + 3] < 200) continue;
      sum += 0.299 * data[o] + 0.587 * data[o + 1] + 0.114 * data[o + 2]; n++;
    }
    return n ? sum / n : -1;
  };
  const byLand = new Map(), lights = [];
  for (const [t, L] of want) {
    const row = new Float32Array(L.n);
    for (let i = 0; i < L.n; i++) row[i] = lightAt(L.xy[i * 2] * res + m.e, L.xy[i * 2 + 1] * res + m.f);
    lights.push(row);
    const all = byLand.get(t.name) ?? byLand.set(t.name, []).get(t.name);
    for (const v of row) if (v >= 0) all.push(v);
  }
  const usual = new Map();
  for (const [name, all] of byLand) { all.sort((a, b) => a - b); usual.set(name, all.length ? all[all.length >> 1] : 0); }
  let set = 0;
  want.forEach(([t, L], k) => {
    const u = usual.get(t.name) || 0;
    for (let i = 0; i < L.n; i++) { L.shade[i] = u > 0 && lights[k][i] >= 0 ? shadeStep(lights[k][i] / u) : 0; set++; }
  });
  return set;
}

// ------------------------------------------------------------------ fields, drawn more finely
/** How each crop of map/landuse.mjs CROPS stands in its rows: `[light, dark, width]` (world px). */
const CROP_ROWS = Object.freeze([
  ['rgba(255,246,196,.44)', 'rgba(122,92,24,.3)', 0.8],    // ripe corn
  ['rgba(216,242,150,.46)', 'rgba(38,72,22,.32)', 0.95],   // greens
  ['rgba(226,186,134,.34)', 'rgba(66,42,20,.3)', 0.55],    // ploughed: the ridge of each furrow
  ['rgba(255,250,214,.4)', 'rgba(130,108,52,.28)', 0.75],  // straw
  ['rgba(250,232,150,.4)', 'rgba(118,90,22,.3)', 0.8],     // barley
  ['rgba(196,232,132,.44)', 'rgba(34,66,20,.32)', 0.9],    // young greens
]);
/** How much of a field's detail shows at this distance from its tile's middle (in hex radii, the ground's own flattening undone): the field melts into the grass round it. */
export const fieldFade = d => Math.max(0, Math.min(1, (0.8 - d) / 0.36));
/**
 * The plants of a tile of fields (centre x, y; the tile's `seed` of map/landuse.mjs), through `g` in world px: in each
 * parcel four rows between its furrows, light where a plant stands and dark beside it, every row with lengths of
 * plant and of gap of its own (rows of even dots were drawn first: they read as knitting); the hedges as bands of leaf.
 */
export function paintCrops(g, x, y, seed, alpha = 1) {
  if (!g?.setLineDash || !g.createLinearGradient) return 0;
  const { at, parcels, W, cols, rows, D } = fieldPlan(x, y, seed), R = rng(hash32(seed, 0, LAYER.crop));
  const far = (px, py) => Math.hypot(px - x, (py - y) / FLATTEN) / RADIUS;
  /** A stroke from a to b whose colour fades with the field. */
  const run = (a, b, rgb, peak, dx = 0, dy = 0) => {
    const gr = g.createLinearGradient(a[0], a[1], b[0], b[1]);
    let any = false;
    for (let i = 0; i <= 4; i++) { const k = i / 4, f = fieldFade(far(a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k)); if (f > 0) any = true; gr.addColorStop(k, rgb.replace(/[\d.]+\)$/, `${(peak * f * alpha).toFixed(3)})`)); }
    if (!any) return 0;
    g.strokeStyle = gr; g.beginPath(); g.moveTo(a[0] + dx, a[1] + dy); g.lineTo(b[0] + dx, b[1] + dy); g.stroke();
    return 1;
  };
  const peakOf = rgb => Number(/([\d.]+)\)$/.exec(rgb)?.[1] ?? 1);
  let drawn = 0;
  g.save();
  g.lineCap = 'round';
  for (const p of parcels) {
    const [light, dark, lw] = CROP_ROWS[p.crop] ?? CROP_ROWS[0];
    for (let k = 0; k < 4; k++) {
      const fx = p.x0 + (W * (k + 0.5)) / 4 + (R() - 0.5) * 0.5, a = at(fx, p.y0 + 0.5 + R() * 0.9), b = at(fx, p.y1 - 0.5 - R() * 0.9);
      g.setLineDash([0.3 + R() * 0.9, 0.5 + R() * 1.1, 0.2 + R() * 0.7, 0.6 + R() * 1.3]);
      g.lineDashOffset = R() * 3; g.lineWidth = lw * (0.85 + R() * 0.3);
      drawn += run(a, b, dark, peakOf(dark), 0.28, 0.3);
      drawn += run(a, b, light, peakOf(light));
    }
  }
  // the hedges between the parcels: one low band of leaf, dark along its foot and lit along its top, unbroken (a row
  // of small crowns was drawn first, evenly enough to read as a chain laid across the field)
  g.setLineDash([]); g.lineDashOffset = 0;
  const hedge = (a, b) => { g.lineWidth = 1.5; drawn += run(a, b, 'rgba(34,58,26,.4)', 0.4, 0.22, 0.26); g.lineWidth = 0.7; drawn += run(a, b, 'rgba(150,186,90,.36)', 0.36, -0.2, -0.3); };
  for (let a = -cols / 2; a <= cols / 2; a += 2) hedge(at(a * W, -rows * D), at(a * W, rows * D));
  hedge(at((-cols / 2) * W, 0), at((cols / 2) * W, 0));
  g.setLineDash([]);
  g.restore();
  return drawn;
}

// ------------------------------------------------------------------ the sheets of pictures
const sheets = new Map();
/**
 * The sheet of pictures for `res` px a world px at step `level` of shade: every kind a row, every variant a cell,
 * each drawn once at that fineness and (from step 1) darkened as its ground is: `{cv, rows: [{y, w, h, fx, fy}],
 * res, level}` (`fx`, `fy`: where a thing's foot lies in its cell), or null where no spare canvas can be made. The
 * last few are kept.
 */
export function sheetFor(res, level = 0) {
  const key = Math.round(res * 64) * 4 + level;
  const had = sheets.get(key);
  if (had !== undefined) { sheets.delete(key); sheets.set(key, had); return had; }
  let sheet = null;
  if (level > 0) {
    // (in shade: a copy of the sheet in the light, the dark of the ground's own shade over what is drawn on it and
    // over nothing else. A copy and one fill: the pictures are drawn once a fineness, not once a step of shade)
    const lit = sheetFor(res, 0), cv = lit && SHADE.dark[level] > 0 ? spare(lit.cv.width, lit.cv.height) : null, g = cv?.getContext?.('2d');
    if (g?.drawImage) {
      g.drawImage(lit.cv, 0, 0);
      g.globalCompositeOperation = 'source-atop'; g.fillStyle = `rgba(${SHADE.tint},${SHADE.dark[level]})`; g.fillRect(0, 0, cv.width, cv.height);
      g.globalCompositeOperation = 'source-over';
      sheet = { cv, rows: lit.rows, res, level };
    } else sheet = lit;
  } else {
    const rows = [];
    let y = 0, wide = 0;
    for (const kind of KINDS) {
      const [l, u, r, d] = CELL[kind], w = Math.ceil((l + r) * res) + 2, h = Math.ceil((u + d) * res) + 2;
      rows.push({ y, w, h, fx: 1 + l * res, fy: 1 + u * res });
      y += h; wide = Math.max(wide, w * VARIANTS);
    }
    const cv = wide > 0 && y > 0 && wide * y < 6_000_000 ? spare(wide, y) : null, g = cv?.getContext?.('2d');
    if (g?.ellipse && g.clip) {
      g.lineCap = 'round'; g.lineJoin = 'round';
      KINDS.forEach((kind, k) => {
        const row = rows[k];
        for (let v = 0; v < VARIANTS; v++) {
          g.save();
          g.beginPath(); g.rect(v * row.w, row.y, row.w, row.h); g.clip();
          g.setTransform(res, 0, 0, res, v * row.w + row.fx, row.y + row.fy);
          paintThing(g, kind, v, 0, 0);
          g.restore();
        }
      });
      sheet = { cv, rows, res, level: 0 };
    }
  }
  sheets.set(key, sheet);
  while (sheets.size > CRISP.sheets) sheets.delete(sheets.keys().next().value);
  return sheet;
}

/**
 * Lay the scatter of `tiles` through `ctx`, one copy a thing from the sheets for `res`, pixel for pixel, the rows of
 * tiles from the back to the front. `m`: the context's transform (px a world px, no turn); it is set aside while the
 * copies are laid. `alphaOf(t)`: how strongly a tile's things are laid; `fine`: the fine kinds too.
 */
function lay(ctx, m, tiles, { used, nameAt, paints, takes = null, alphaOf = () => 1, fine = true }) {
  const res = m.a, S = [null, null, null];
  let laid = 0;
  const order = [...tiles].sort((a, b) => a.y - b.y || a.x - b.x);
  ctx.save();
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  for (const t of order) {
    if (!takesScatter(t, used)) continue;
    const L = listOf(t, nameAt, paints, takes);
    ctx.globalAlpha = alphaOf(t);
    for (let i = 0; i < L.n; i++) {
      if (!fine && FINE.has(KINDS[L.kind[i]])) continue;
      const lv = L.shade[i];
      // (no flower in deep shade: a bright head there was the one thing in the hollow the shade did not reach)
      if (lv === 2 && IS_FLOWER[L.kind[i]]) continue;
      const sheet = (S[lv] ??= sheetFor(res, lv));
      if (!sheet) continue;
      const row = sheet.rows[L.kind[i]];
      ctx.drawImage(sheet.cv, L.v[i] * row.w, row.y, row.w, row.h, Math.round(L.xy[i * 2] * res + m.e - row.fx), Math.round(L.xy[i * 2 + 1] * res + m.f - row.fy), row.w, row.h);
      laid++;
    }
  }
  ctx.restore();
  return laid;
}
/**
 * Lay the hazes of the patches of `tiles` through `g` (world px): under each thing a patch has sown, the patch's own
 * tone (`HAZE`), soft to its rim. Before the things themselves, in a province's bitmap: a haze is soft, and the
 * bitmap shown larger than it was made shows it as it is. None in deep shade. Returns how many were laid.
 */
function hazes(g, tiles, { used, nameAt, paints, takes = null, alphaOf = () => 1 }) {
  if (!hazeOn || !g.createRadialGradient || !g.arc || !g.scale) return 0;
  const grads = HAZES.map((name) => {
    const [rgb, a] = HAZE[name], gr = g.createRadialGradient(0, 0, 0.08, 0, 0, 1);
    if (!gr?.addColorStop) return null;
    gr.addColorStop(0, `rgba(${rgb},${a})`); gr.addColorStop(0.5, `rgba(${rgb},${(a * 0.6).toFixed(3)})`); gr.addColorStop(1, `rgba(${rgb},0)`);
    return gr;
  });
  let laid = 0;
  g.save();
  for (const t of tiles) {
    if (!takesScatter(t, used) || t.name === 'water') continue;
    const L = listOf(t, nameAt, paints, takes);
    let any = false;
    for (let i = 0; i < L.n; i++) {
      const hz = L.haze[i], gr = hz ? grads[hz - 1] : null;
      if (!gr || L.shade[i] === 2) continue;
      if (!any) { g.globalAlpha = alphaOf(t); any = true; }
      const [, , rx, ry] = HAZE[HAZES[hz - 1]];
      g.save(); g.translate(L.xy[i * 2], L.xy[i * 2 + 1] - 1); g.scale(rx, ry); g.fillStyle = gr; g.beginPath(); g.arc(0, 0, 1, 0, Math.PI * 2); g.fill(); g.restore();
      laid++;
    }
  }
  g.restore();
  return laid;
}
/** A context's transform if it only scales evenly and moves (px a world px in `a`), else null. */
const plain = ctx => { const m = ctx?.getTransform?.(); return m && m.a > 0 && Math.abs(m.b) < 1e-9 && Math.abs(m.c) < 1e-9 && Math.abs(m.d - m.a) < 1e-6 ? m : null; };

// ------------------------------------------------------------------ the first pass: in a province's bitmap
/**
 * Lay the detail on the ground of `tiles` (the map's tile objects: `{q, r, x, y, name, lv, fringe, …}`), through `g`
 * whose units are world px. `use`: the land use of the picture (Map of province → `{list: [{t, kind, seed}]}`),
 * `muted(t)`: the tile is surveyed but out of sight (its detail is quieter), `nameAt(q, r)`: the kind of land of a
 * hex, `paints(q, r)`: whether a hex is land the viewer's picture paints (the scatter keeps off the rim where it is
 * not), `kept`: `g` is a province's own bitmap, made once (the ground under each thing is read from it then, for the
 * thing's shade; a context that is painted with every frame is not read).
 * Context-tolerant: with no gradients, no image data or no transform to read, less or nothing is drawn; nothing throws.
 */
export function landDetail(g, tiles, { use = null, muted = () => false, nameAt = () => null, paints: painted = () => true, tileAt = null, kept = false, bare = null } = {}) {
  if (!g?.save || !tiles?.length) return 0;
  // (`bare(t)`: a tile that takes no scatter though nothing of its own says so — something stands on it that the
  // tile does not carry: a province's keep. What was scattered round a keep's foot lay in a row along its tile's edge)
  // (`tileAt(q, r)`: a hex's tile, where the caller has it. The survey's fringe is painted land that fades into the
  // chart's paper across the tile: for the scatter it is the rim — what stood at the edge toward it stood in the fade)
  const paints = tileAt ? (q, r) => painted(q, r) && !tileAt(q, r)?.fringe : painted;
  const m0 = g.getTransform?.(), res = m0 && Number.isFinite(m0.a) ? Math.hypot(m0.a, m0.b) : 0;
  if (!(res > 0)) return 0;
  const land = tiles.filter(t => t && !t.cloud && (t.lv >= L2 || t.fringe) && SCATTER[t.name] && t.name !== 'water');
  // ---- mottle and grain: over the land's own hexes only (a blend lays its colour on bare pixels too)
  if (land.length && g.createPattern && g.clip) {
    g.save();
    g.beginPath();
    for (const t of land) { hexPoints(t.x, t.y, 0).forEach(([px, py], j) => (j ? g.lineTo(px, py) : g.moveTo(px, py))); g.closePath(); }
    g.clip();
    const xs = land.map(t => t.x), ys = land.map(t => t.y), x0 = Math.min(...xs) - RADIUS, y0 = Math.min(...ys) - RADIUS, w = Math.max(...xs) - x0 + RADIUS, h = Math.max(...ys) - y0 + RADIUS;
    try {
      const mt = mottleTile(), mp = mt ? g.createPattern(mt, 'repeat') : null;
      if (mp) { g.globalCompositeOperation = 'overlay'; g.globalAlpha = MOTTLE.alpha; g.fillStyle = mp; g.fillRect(x0, y0, w, h); }
      // (the grain is a pixel's own: finer than a pixel of the bitmap it would be lost, and it is left off a coarse one)
      const gt = res >= 1.5 ? grainTile() : null, gp = gt ? g.createPattern(gt, 'repeat') : null;
      if (gp?.setTransform && typeof DOMMatrix !== 'undefined') {
        gp.setTransform(new DOMMatrix().scale(1 / res));
        g.globalCompositeOperation = 'soft-light'; g.globalAlpha = GRAIN.alpha; g.fillStyle = gp; g.fillRect(x0, y0, w, h);
      }
    } catch { /* a context without patterns or blends: the land as it was */ }
    g.restore();
  }
  if (res < 0.9 || !g.ellipse) return 0;
  // ---- the fields' plants, and what lies on a yard, a quarry and a mine, where the bitmap is fine enough for them
  const own = new Set(tiles);
  if (res >= 1.5) for (const e of use?.values?.() ?? []) for (const u of e.list ?? []) {
    if (!own.has(u.t)) continue;
    if (u.kind === 'field') paintCrops(g, u.t.x, u.t.y, u.seed, muted(u.t) ? 0.5 : 1);
    else if (WORKS[u.kind]) { g.save(); g.lineCap = 'round'; if (muted(u.t)) g.globalAlpha = 0.55; WORKS[u.kind](g, u.t.x, u.t.y, u.seed); g.restore(); }
  }
  // ---- scatter: every tile's own things, darker where their ground is, the whole picture from back to front
  const m = plain(g), used = usedOf(use);
  if (!m || !g.drawImage) return 0;
  if (bare) for (const t of tiles) if (t && bare(t)) used.add(t);
  const takes = takesOf(tileAt, used, bare);
  if (kept) shadeTiles(g, m, tiles, used, nameAt, paints, takes);
  // (the patches' hazes under everything that is scattered: what a patch is from afar)
  hazes(g, tiles, { used, nameAt, paints, takes, alphaOf: t => (muted(t) ? 0.45 : 1) });
  return lay(g, m, tiles, { used, nameAt, paints, takes, alphaOf: t => (muted(t) ? 0.45 : 1), fine: res >= 1.5 });
}
/**
 * Whether a hex's ground carries what a patch sows, for a tile's neighbours (`listOf`): `tileAt(q, r)` a hex's tile
 * where the caller has it, `used` the tiles that carry the land's use, `bare(t)` the caller's own word that a tile
 * takes no scatter. A site nobody holds does not carry it: its tile
 * takes the sward and no thing (`scatterOf`). Counted as carrying — as it was through the fifteenth check — a patch
 * ran at its full to that tile's edge and stopped there, and the one free hex between two such sites and a lake was
 * "a flower tile". A hex whose tile is not known carries it (its kind of land is all that is known of it). Null
 * without `tileAt`. The first pass and the second are given the same answers: a tile's list is one list.
 */
const takesOf = (tileAt, used, bare) => (tileAt ? (q, r) => { const nb = tileAt(q, r); return !nb || (takesScatter(nb, used) && !bare?.(nb) && !vacantSite(nb)); } : null);

// ------------------------------------------------------------------ the second pass: for the screen's own pixels
/**
 * Lay the scatter and the land's use once more for the screen's own pixels, over a picture of the ground that is
 * kept: `ctx` carries the picture's world transform (device px a world px, no turn), `made` is how many px a world px
 * the provinces' bitmaps under it were made at. Where those are as fine as the picture, nothing is drawn: they are
 * the picture. `passing`: the camera is on its way. The other options as `landDetail`'s. Returns how many things
 * were laid.
 *
 * Only on land in the viewer's sight. In a province's bitmap the survey lies over the detail (land out of sight is
 * muted, the survey's rim fades into the chart); what is laid here lies over the survey, so it is left off that land,
 * which keeps its softer, quieter self.
 */
export function landOver(ctx, tiles, { made = 2, use = null, nameAt = () => null, paints: painted = () => true, tileAt = null, passing = false, bare = null } = {}) {
  if (!ctx?.drawImage || !tiles?.length) return 0;
  const paints = tileAt ? (q, r) => painted(q, r) && !tileAt(q, r)?.fringe : painted;
  const m = plain(ctx), res = m?.a ?? 0;
  if (!m || !(res > made * CRISP.from)) return 0;
  // (a camera on its way: a pan keeps its fineness, and the sheet made for the resting picture serves it; a zoom passes
  // through finenesses it does not stay at, and a sheet is made for one of those only where the bitmap shows much softer)
  if (passing && res <= made * CRISP.travel && !sheets.get(Math.round(res * 64) * 4)) return 0;
  const W = ctx.canvas?.width ?? 0, H = ctx.canvas?.height ?? 0;
  if (!(W > 0 && H > 0)) return 0;
  // (the part of the world this picture shows, a tile's reach wider)
  const x0 = -m.e / res - RADIUS, y0 = -m.f / res - RADIUS, x1 = (W - m.e) / res + RADIUS, y1 = (H - m.f) / res + RADIUS;
  const seen = tiles.filter(t => t && !t.cloud && t.lv > L2 && t.x > x0 && t.x < x1 && t.y > y0 && t.y < y1);
  if (!seen.length) return 0;
  let laid = 0;
  // ---- the land's use: a tile's own picture of it, made once for this fineness (the fields' plants; a yard, a
  // quarry and a mine as the map paints them, and what a nearer look expects of each)
  const own = new Set(seen);
  ctx.save();
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  for (const e of use?.values?.() ?? []) for (const u of e.list ?? []) {
    if (!own.has(u.t)) continue;
    const c = useTile(u.t, u.kind, u.seed, res);
    if (c) { ctx.drawImage(c.cv, Math.round((u.t.x + c.x) * res + m.e) - 1, Math.round((u.t.y + c.y) * res + m.f) - 1); laid++; }
  }
  ctx.restore();
  // ---- the scatter
  const used = usedOf(use);
  if (bare) for (const t of seen) if (bare(t)) used.add(t);
  return laid + lay(ctx, m, seen, { used, nameAt, paints, takes: takesOf(tileAt, used, bare) });
}

// ------------------------------------------------------------------ the sprite's own small marks, painted out
const calmed = new WeakMap();
/**
 * A land sprite with the small marks of its own top face painted out — the tufts, flowers and stones that lie in the
 * sprite's own picture (art/terrain) and are soft blots under the detail's own where the ground is shown larger than
 * it was made. The face is reduced to a px for every CALM.by world px and enlarged again, and that is laid back
 * inside the face: its colour, its light and its edge stay, its specks are gone. `at`: `{w, h, cx, cy, k, land}` —
 * the sprite's size, the middle of its top face in it, how many of its px a world px is, and the kind of land it is a
 * picture of (only CALM.lands are calmed); `hole`: a round part about the middle left as it is (world px: the cleared
 * ground of a site). Returns a canvas of `at`'s size, kept by the sprite for that size and that hole; null where the
 * sprite is to be drawn as it is (another kind of land, or no canvas can be made).
 */
export function landCalm(img, at, hole = 0) {
  if (!img || !(at?.w > 0) || !(at.h > 0) || !(at.k > 0) || !CALM.lands.includes(at.land)) return null;
  let by = calmed.get(img);
  if (!by) calmed.set(img, (by = new Map()));
  const { w, h, cx, cy, k } = at;
  // (kept under the size it is asked for as well as the hole: while a sprite of one size loads, the same sprite of
  // another size stands in for it — map/sprites.mjs `image` — and is asked for at the size it stands in for. Kept
  // under the hole alone, the first size it was asked for was what it gave at every size after)
  const key = [w, h, cx, cy, k, Math.round(hole * 8)].join(' ');
  if (by.has(key)) return by.get(key);
  const n = Math.max(2, Math.round(CALM.by * k)), sw = Math.max(2, Math.ceil(w / n)), sh = Math.max(2, Math.ceil(h / n));
  const cv = spare(w, h), g = cv?.getContext?.('2d'), small = spare(sw, sh), sg = small?.getContext?.('2d');
  let out = null;
  if (g?.clip && sg?.clip && g.drawImage) {
    const face = (c, sx, sy, inset) => {
      c.beginPath();
      hexPoints(0, 0, inset).forEach(([px, py], i) => { const x = (cx + px * k) * sx, y = (cy + py * k) * sy; if (i) c.lineTo(x, y); else c.moveTo(x, y); });
      c.closePath();
    };
    try {
      g.drawImage(img, 0, 0, w, h);
      // (only the face's own colours feed the reduction: nothing of the tile's side, nothing of its bare corners)
      sg.save(); face(sg, sw / w, sh / h, 0); sg.clip(); sg.drawImage(img, 0, 0, sw, sh); sg.restore();
      g.save();
      face(g, 1, 1, CALM.inset);
      // (the cleared ground of a site keeps its own picture: the hole is cut out of what is laid back)
      if (hole > 0 && g.ellipse) { g.moveTo(cx + hole * k, cy); g.ellipse(cx, cy, hole * k, hole * k * FLATTEN, 0, 0, Math.PI * 2, true); g.clip('evenodd'); } else g.clip();
      g.imageSmoothingEnabled = true; g.imageSmoothingQuality = 'high';
      g.drawImage(small, 0, 0, sw, sh, 0, 0, w, h);
      g.restore();
      out = cv;
    } catch { out = null; }
  }
  by.set(key, out);
  return out;
}

const useTiles = new Map();
/** A hex's box about its middle (world px): `[left, top, right, bottom]`. */
const HEX_BOX = (() => { const p = hexPoints(0, 0, 0), xs = p.map(q => q[0]), ys = p.map(q => q[1]); return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)]; })();
/**
 * What a nearer look expects of a yard, a quarry and a mine (map/landuse.mjs paints each about the tile's middle at
 * fixed world sizes; these lie on those pictures). Only what the thing is made of: no goods, no tools, nothing that
 * says work is being done (ore in the cart, a pick against the frame and a log on the sawhorse were drawn first, and
 * the independent check read them, rightly, as stores and work that no record carries).
 */
const WORKS = {
  timber: (g, x, y) => {
    // the bark of the stacked logs (the map's own picture has their ends)
    g.strokeStyle = 'rgba(46,30,14,.5)'; g.lineWidth = 0.3;
    for (let i = 0; i < 3; i++) for (let j = 0; j < 3 - i; j++) { const lx = x - 8 + j * 6 + i * 3, ly = y + 2 - i * 4.2; g.beginPath(); g.ellipse(lx, ly, 0.9, 0.6, 0, 0, Math.PI * 2); g.stroke(); }
  },
  quarry: (g, x, y) => {
    // the joints of the cut faces, a light on each step's edge
    for (const [dx, dy, w, h] of [[-16, -6, 30, 7], [-13, 1, 26, 6], [-9, 7, 20, 5]]) {
      g.strokeStyle = 'rgba(96,84,60,.42)'; g.lineWidth = 0.3;
      for (let k = 1; k < Math.round(w / 5); k++) { const px = x + dx + k * 5 + (k % 2 ? 0.8 : -0.6); g.beginPath(); g.moveTo(px, y + dy - 2 * ((px - x - dx) / w) + 0.6); g.lineTo(px, y + dy + h - 2 * ((px - x - dx) / w) - 1.8); g.stroke(); }
      g.strokeStyle = 'rgba(255,250,234,.7)'; g.beginPath(); g.moveTo(x + dx + 0.4, y + dy + 0.5); g.lineTo(x + dx + w - 0.4, y + dy - 1.5); g.stroke();
    }
  },
  mine: (g, x, y, seed) => {
    // the bank the adit is driven into: a low mound of earth and turf behind the frame, lit from the upper left (the
    // map's own picture is a frame standing on open grass: a door with nothing behind it), and the map's own picture
    // once more over it
    if (g.bezierCurveTo && g.createLinearGradient) {
      shade(g, x - 2, y + 4.2, 15, 3.4, 0.2);
      const bank = () => { g.beginPath(); g.moveTo(x - 21, y + 4); g.bezierCurveTo(x - 18, y - 6, x - 12, y - 13.5, x - 5, y - 13.5); g.bezierCurveTo(x + 3, y - 13.5, x + 7, y - 5, x + 10, y + 4); g.closePath(); };
      const up = g.createLinearGradient(x, y - 13.5, x, y + 4);
      up.addColorStop(0, '#7a8c4a'); up.addColorStop(0.5, '#6d7a44'); up.addColorStop(1, '#6b5d3f');
      bank(); g.fillStyle = up; g.fill();
      const side = g.createLinearGradient(x - 21, y, x + 10, y);
      side.addColorStop(0, 'rgba(255,246,214,.16)'); side.addColorStop(0.45, 'rgba(255,246,214,0)'); side.addColorStop(0.6, 'rgba(20,16,10,0)'); side.addColorStop(1, 'rgba(20,16,10,.3)');
      bank(); g.fillStyle = side; g.fill();
      paintMine(g, x, y, seed);
    }
    // the adit goes into the hill: dark at its back, the day on its floor, a second frame inside the first (the map's
    // own picture is a black opening in a frame seen from the front: it read as a missing picture); the planks of the
    // frame; the sleepers of the rail
    const mouth = () => { g.beginPath(); g.moveTo(x - 9, y + 3); g.lineTo(x - 9, y - 5); g.quadraticCurveTo(x - 5, y - 9, x - 1, y - 5); g.lineTo(x - 1, y + 3); g.closePath(); };
    const gr = g.createLinearGradient?.(x - 5, y - 8, x - 5, y + 3);
    if (gr?.addColorStop) { gr.addColorStop(0, '#0f0c09'); gr.addColorStop(0.55, '#1d1610'); gr.addColorStop(1, '#4a3a27'); mouth(); g.fillStyle = gr; g.fill(); }
    g.strokeStyle = 'rgba(132,102,62,.55)'; g.lineWidth = 0.55;
    g.beginPath(); g.moveTo(x - 7.4, y + 2.6); g.lineTo(x - 7.4, y - 3.6); g.quadraticCurveTo(x - 5, y - 6.2, x - 2.6, y - 3.6); g.lineTo(x - 2.6, y + 2.6); g.stroke();
    g.strokeStyle = 'rgba(92,70,42,.4)'; g.lineWidth = 0.4;
    g.beginPath(); g.moveTo(x - 6.2, y + 2.2); g.lineTo(x - 6.2, y - 2.6); g.quadraticCurveTo(x - 5, y - 4.2, x - 3.8, y - 2.6); g.lineTo(x - 3.8, y + 2.2); g.stroke();
    g.strokeStyle = 'rgba(92,64,34,.6)'; g.lineWidth = 0.3;
    for (const px of [-10.6, -9.4, -0.6, 0.6]) { g.beginPath(); g.moveTo(x + px, y + 3); g.lineTo(x + px, y - 5.6); g.stroke(); }
    g.strokeStyle = 'rgba(52,40,24,.7)'; g.lineWidth = 0.5;
    for (let k = 0; k < 6; k++) { const t = k / 5.4, px = x - 4 + t * 20, py = y + 4.4 + t * 5; g.beginPath(); g.moveTo(px - 0.5, py - 0.4); g.lineTo(px + 0.5, py + 2.4); g.stroke(); }
  },
};
/**
 * One tile's land use as a bitmap for `res` px a world px: `{cv, x, y}` (its corner from the tile's middle, world px;
 * the bitmap has a pixel of margin), or null for a kind that has none. Fields: their plants (the fields themselves
 * stay the bitmap's under it: their rim melts into the grass, and painted twice it would melt twice). A yard, a
 * quarry, a mine: the map's own picture once more, pixel for pixel on its softer self, and what lies on it. The last
 * few are kept.
 */
function useTile(t, kind, seed, res) {
  const key = `${t.q},${t.r}|${kind}|${seed}|${Math.round(res * 64)}`;
  const had = useTiles.get(key);
  if (had !== undefined) { useTiles.delete(key); useTiles.set(key, had); return had; }
  const paint = kind === 'field' ? null : USE_PAINT[kind];
  let out = null;
  if (kind === 'field' || paint) {
    const [l, u, r, d] = HEX_BOX, cv = spare(Math.ceil((r - l) * res) + 2, Math.ceil((d - u) * res) + 2), g = cv?.getContext?.('2d');
    if (g?.setLineDash && g.ellipse) {
      g.setTransform(res, 0, 0, res, 1 - (t.x + l) * res, 1 - (t.y + u) * res);
      g.lineCap = 'round';
      if (paint) { paint(g, t.x, t.y, seed); WORKS[kind]?.(g, t.x, t.y, seed); } else paintCrops(g, t.x, t.y, seed);
      out = { cv, x: l, y: u };
    }
  }
  useTiles.set(key, out);
  while (useTiles.size > CRISP.crops) useTiles.delete(useTiles.keys().next().value);
  return out;
}
