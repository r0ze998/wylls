// The living map's flora (workstream 07, living/detail/): more kinds of what grows and stands on the land.
//
// The owner's words (2026-11-19): "アイテムも、増やして欲しい。城や森とか街とかなど civ7 参考にして増やして" — more
// kinds of thing on the map: castles, woods, towns. This file is the woods and the open country.
//
// What the map had: a wood of two kinds of tree (a fir and a round crown, three pictures of each), a mountain, and on
// open land nothing that stands. So every wood was the same wood, and a meadow, a plain and a hill were ground with
// small marks on it (the third check of the photographs: "open ground is emptier than before").
// What is here:
//
//   kinds of tree      spruce, fir, pine (conifers); oak, beech, birch, poplar, willow, elm, thorn (broadleaf); a sapling
//   kinds of bush      a juniper, a thicket, gorse in flower, the grey-green scrub of the plain
//   kinds of rock      a crag (grey on the hills, sandstone on the plain), a boulder
//   on the water       reeds along a shore
//
// What was drawn first and changed after the fourth independent check of the photographs (2026-11-19): a dead tree
// that still stood (a blasted landmark: blight, fire or a battle — an event no record holds; taken out); a
// flat-crowned tree of the dry plain (a savanna's tree on a map of birch and spruce; an elm now); scrub with bare
// twigs through it (a heap of brushwood, a dead campfire); crags of squared, flat-topped blocks, each on a pad of
// green turf whatever ground it stood on (dressed stone, standing stones, a quarry's marker; pasted on); reeds on a
// dark disc (a fishing spot's marker); spruces half as tall again as the map's own firs (a town under giants); three
// trees on one tile of plain (a grove: another terrain than its treeless neighbours). And after the fifth check
// (2026-11-19): a tree toward a tile's top or an upper corner (its crown over a border's line, a tree on the point
// where three tiles meet: a boundary tree); reeds at the edge next to a village's (they stood on its field) and half
// as tall again as its houses; the trees of a wood before a village that stands in it (a bare trunk under its
// palisade); two crags of one picture in neighbouring hexes, as light as the mountains' rock.
//
// And after the owner's choice of 2026-11-20 ("森と地面を見分けやすく": at the distance the page opens at, one wood
// could not be told from another and nothing of this showed on the ground — the fifth, the sixth and the seventh
// check): a stand is one kind of wood (four trees in five of it are the tree it is named for; a stand was a list of
// conifers and a list of crowns shared out by each tile's own number, so every wood was a mixed wood); the stands lie
// in an order that runs from the darkest to the lightest, and each kind's green stands well apart from the next; a
// tree's stand is the country's at the tree's own place, so two stands meet along a line of their own and not along
// a hex's edge; each kind lays its own floor under it. Redrawn: the juniper (two or three dark flames: a cypress, a
// planted tree), the thicket, the gorse and the scrub (three or four rounds of one size in a row: a length of hedge),
// the crag (a large lump over lesser ones: a stone table), the pine (a round crown on a stem: a broadleaf), the
// birch, and the four pictures of the spruce, the poplar and the boulder (nearly one picture).
// And after the twelfth check (2026-11-20; that first drawing made the woods tellable and each of them poorer — "a
// field of identical teal spikes: a plantation", "four kinds of tree before, two now", hard bands where two stands
// met): three trees in five of a stand are its own and the rest three or four other kinds, of other shapes; five
// stands, the fir's folded into the spruce's; the stands grow into one another over a wider band; a tree stands a
// little off the place the map gave it, and some are old and larger; the spruce is a green, a step lighter than the
// map's fir. Redrawn again: the juniper (crystals), the thicket, the crag (a ridge tent), the boulder, the thorn and
// the sapling (four of one picture). No poplar on open land (an avenue's tree); a wide low thing keeps to its
// corner, off the lanes.
// And after the thirteenth check (2026-11-20; the woods could be told apart at every size, and three things stood
// against it: the wood of spruces still darker than before the feature, a column of leaf on the skyline of the
// leafy woods, the two woods of the sample "two terrain kinds"): the spruce and the pine lighter and greener, fewer
// of the map's dark firs among the spruces; a few conifers among the oaks and the beeches; the poplar out of every
// stand and drawn again — a slender tree on a stem, at the water only; the thorn, the juniper, the willow and the
// scrub greener.
// And on the owner's word of 2026-11-20, twice. First ("明るくする", after the fourteenth and the fifteenth check —
// the wood of spruces was still read as darker than the map's own had been): the spruce, the pine and the thorn a
// step lighter and warmer, and few of the map's dark firs left among them. Then ("はい、直す", after the seventeenth
// — those few firs were "off-hue blots, another art set" in a wood that now "reads young and thin", and a pine was
// "an oak on a red stem"): a fir of this file's own where the map's stood — the broad cone of a wood of conifers,
// in the spruce's green a step darker, one tree in five of a wood of spruces —, and the pine's green half the way
// back to what it was.
// And a third time that day ("はい、直す" again, after the eighteenth — the firs were right, "the pine complaint
// stands: change the pine's crown shape, not more colour", and the fir's four pictures were "near-twins"): the pine
// drawn anew, its needles in pads on its boughs and the trunk bare between them (`PINE_SHAPES`, `pad`); the fir's
// four made four trees (`FIR_SHAPES`). The nineteenth check kept both — a wood of pines is told from a wood of oaks
// at a glance now — and left the pine these: its top pad is "one flat lens capping the stem, the same on every
// tree" (alone and close, a bonsai; above other trees, an umbrella); its four are too alike; its tufts are drawn
// like the ground's grass; a wood of it is the darkest of the five.
// And a fourth ("はい、直す", after the nineteenth): the pine's top two unequal clumps, domed, the greater off the
// trunk's middle; its four set out unlike; its needles short sprays from points; the shade under its clumps a
// third of what it was. The twentieth check: better, mostly alone and close ("a storybook Scots pine"; a bonsai
// to one in four, where it was two in five), no rule broken at the distance the page opens at, a wood of spruces
// the darkest of the five now — and at that distance nothing a player would notice. What it left is at `pine`;
// the owner's word on it, that day: "ここで止める" — the wood is mended no further.
//
//   a wood             its trees stand about the places the map gave them (`map/relief.mjs woodOf`); which kind of
//                      tree each is, the stand at its own place says (a slow noise across the country, in the order
//                      spruce, pine, oak, beech, birch — from the darkest wood to the lightest; under a mountain a
//                      wood turns to conifers), with willows where it meets water and a thicket where it meets open
//                      land; under each tree the floor its kind lays (`FLOOR`)
//   open land          a tree, a thicket, a crag: few — one tree at most to a tile —, and only on a tile that
//                      carries nothing else; never in the tile's middle (a host stands there) nor on the lanes from
//                      the middle to its edges (an army walks them); a tree well to the middle's side and so low on
//                      its tile that its crown ends at the tile's own upper edge (no crown over a border's line or
//                      on the point where three tiles meet); nothing at a corner next to a village or to a site's
//                      ring of stones
//   the shore          reeds strung along an edge of water toward land, in the shallows
//
// Nothing here stands for a record. A tree, a bush, a rock and reeds are the land's own; none is a thing somebody
// made, cut, stored or left (no stump, no stack, no standing stone, no ruin: those would claim work, a store or a
// site the records do not hold). The terrain a tile is stays readable: a wood is a tile full of trees under its own
// shade, open land has two or three at most.
//
// Every picture is drawn as the relief's own are (map/relief.mjs: no outline, forms that turn from light on the upper
// left to shade on the lower right) and finished by the relief's detail (living/detail/relief.mjs: leaf masses and
// needles by the size on screen). Each is the same every time: its numbers come from its kind and its variant.
// The approach (the record: workstreams/07-player-experience/living-map/ITEMS.ja.md): species as parameters of two
// forms (a crown of rounds, a conifer of tiers), a table of stands by a slow noise, kinds chosen by a hash of the
// place — after the open-source projects read for this. What tells one kind of wood from another at a small size was
// measured on their pictures (ITEMS.ja.md, chapter 12): the ground or shade under a stand first, then the canopy's
// hue and how light it is, its saturation, how densely it stands; a silhouette alone tells little; a kind that ends
// on a tile's edge reads as another terrain. No code or art of theirs is here.
import { FLATTEN, RADIUS } from '../../../map.mjs';
import { L2 } from '../../map/survey.mjs';
import { GROUND_PALETTE } from '../../map/relief.mjs';
import { hash32, rng } from './noise.mjs';
import { RELIEF_DETAIL, tint } from './relief.mjs';
import { slowAt, takesScatter } from './ground.mjs';

/** In the far bitmaps' keys and (through the land's own signature) the ground's: change it when what stands changes. */
export const FLORA_SIG = 'flora-11';
/** How many pictures each kind has. */
export const FLORA_VARIANTS = 4;

const { fir: FIR, leaf: LEAF, rock: ROCK, turf: TURF } = GROUND_PALETTE;
const rgb = hex => { const n = parseInt(hex.slice(1), 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; };
const tone = (hex, d) => `rgb(${rgb(hex).map((v, i) => Math.max(0, Math.min(255, Math.round(v + d[i])))).join(',')})`;
const shift = (pal, d) => Object.freeze(Object.fromEntries(Object.entries(pal).map(([k, v]) => [k, tone(v, d)])));
const lerp = (a, b, k) => a + (b - a) * k;

/** The barks. */
const BARK = Object.freeze({
  brown: Object.freeze({ lit: '#6f5a3c', shade: '#3f3020' }),
  // (a pine's: the one warm colour in a wood of pines — it is what tells the stand from afar. A red-brown, not an
  // orange: as orange as it was first drawn, a wood of pines had "a rusty speckle" — the twelfth check)
  // (and browner again after the thirteenth: on plain ground the stems were salmon still)
  red: Object.freeze({ lit: '#8f6040', shade: '#553724' }),
  white: Object.freeze({ lit: '#f1eee4', shade: '#b4b0a4' }),
  grey: Object.freeze({ lit: '#9a9488', shade: '#57514a' }),
});
const pal = (lit, mid, shade, deep) => Object.freeze({ lit, mid, shade, deep });
/**
 * The greens. Each kind of tree has its own: the spruce's fresh green and its fir's darker one, the pine's greyer
 * and the oak's warmer ones — a spruce, a pine and an oak about as light as one another —, then the beech's and the
 * birch's light yellow-green, each a clear step lighter. (Each was first a small step off the relief's two greens,
 * ten or twenty of 255: seven checks of the photographs in a row could not tell one wood from another at the
 * distance the page opens at. Then they stood far apart in how light they were, from a dark spruce up: the woods
 * were told apart, and the wood of spruces was found darker than the map's own wood had been, three checks running.
 * On 2026-11-20 the owner chose the lighter conifers — and with them woods that are less unlike: a spruce, a pine
 * and an oak are told by their shapes and stems now.)
 * What keeps a light crown from standing out of a dark wood like a ball (the fourth check: "tennis balls") is the
 * stand, not the colour: a wood is of one kind and of its neighbours in this order (`STANDS`), so a light tree
 * stands among light ones.
 */
const GREEN = Object.freeze({
  // (a spruce a step lighter than the map's own fir, and a green, not a teal: as dark and as blue as it was first
  // drawn, a wood of spruces was "the darkest, coldest, heaviest thing on the map" — the twelfth check. Its blue a
  // third and more under its green: a quarter under, the spires were still teal beside the map's firs. And lighter
  // again after the thirteenth check: with the map's dark firs among them a wood of spruces was still "darker than
  // before the feature, the darkest natural block on the map")
  // (and once more, and warmer, on the owner's word of 2026-11-20 — "make it lighter", the woods then less unlike
  // one another. The fourteenth check had read the spires as "the same dark green" still. Counted in the
  // photographs, the wood was by then no darker than the map's own had been — its pixels 98 of 255 on average
  // against 95 —, but bluer and duller: a fifth more blue in it, an eighth less colour. So every tone a step up,
  // the shaded ones most, and the blue taken down: a spruce is as light as a pine and an oak now, and told from
  // them by its shape)
  spruce: pal('#72aa58', '#4c843e', '#3a6834', '#284c28'),
  // (the fir of this file's own: the spruce's green, every tone of it a seventh darker — halfway from the map's own
  // fir to the spruce. The map's fir is the ground art's blue-black; once the spruces round it were made lighter and
  // warmer, the few of them left in a wood were "off-hue blots: another art set" — the seventeenth check)
  silverfir: pal('#61914b', '#417035', '#31582c', '#224122'),
  // (a grey-green of its own: in the spruce's blue-green a juniper was "baby spruces", or crystals — the twelfth
  // check. And no paler than a wood's shade, and a green: grey and pale it was "a heap of pebbles" from the distance
  // the page opens at, and a pale lump at the foot of a dark wood — the thirteenth)
  juniper: pal('#76905e', '#526e42', '#3c5433', '#2a3e26'),
  // (a pine no lighter than an oak: as pale as it was first drawn — a silver green — the pines where a wood of firs
  // turns to one of oaks, or under a mountain, stood out of both: seen in the photographs, 2026-11-20. And a green:
  // grey-dark, the pines of a wood were "dull, dusty trees" that added weight to it, and the crowns of other trees
  // among them were light balls — the thirteenth check)
  // (a step up with the spruce, 2026-11-20 — and half of that step taken back the same day, on the owner's word:
  // lifted the whole step it had the oak's own hue and its lightness, "an oak on a red stem" — the seventeenth
  // check; the pine's lifting "was not the complaint". Each tone is the middle of what it was before that day
  // ('#80a85c', '#547842', '#3c5a34', '#283e24') and what the whole step made it ('#84aa54', '#5a803c', '#466636',
  // '#324a28'): greyer and a little cooler than an oak's, its shade darker. By the numbers only: the eighteenth
  // check could not see the half step — "the pine complaint stands". A pine is told from an oak by its stem and
  // its shape, not by its green)
  pine: pal('#82a958', '#577c3f', '#416035', '#2d4426'),
  // (an oak's green is a green: as olive as it was first drawn, an oak by itself was "browner than the grass it
  // stands on, dry", and a wood of oaks sank into the hills — the twelfth check)
  oak: pal('#86a84e', '#5a8438', '#42642c', '#2c4620'),
  beech: pal('#94b85a', '#689240', '#4c7234', '#345228'),
  // (a birch a step over the meadow's green and no lighter: paler, a wood of birches was an orchard in blossom.
  // Its shade no darker than this: a birch's crown is thin, the light comes through it — with a dark shade the
  // leaf in the shade of each round was a dark dot on a pale one, seen at the closest view, 2026-11-20)
  birch: pal('#aac66e', '#7ca052', '#628444', '#4e6c3a'),
  // (a poplar's green as warm as a beech's: with more blue in it, a column among oaks was the one cool tree of the wood)
  poplar: pal('#90b04e', '#648c3c', '#486c30', '#314e24'),
  // (a willow's green is a green too: greyed to a silver it was "the one grey tree in a green set, frosted or dying"
  // — and "the palest, greyest tree" still after the first greening: the thirteenth check)
  willow: pal('#94b85c', '#6c9448', '#50763a', '#38582c'),
  // (a thorn as dark as the pines it stands among: in the map's own bright leaf-green, a step down, it was "the one
  // bright-green tree among the spruces" — the thirteenth check)
  // (a step up with them, 2026-11-20, and still no lighter than a spruce: left as it was it would be the dark round
  // among spires that are lighter now)
  thorn: pal('#6c9244', '#4e7834', '#3a5c2a', '#27401e'),
  elm: pal('#7c9e4a', '#587c38', '#3f5e2b', '#2b4320'),
  // (a thicket no greener than the ground it grows on — as green as the woods' crowns it was "the most saturated
  // thing on a dull ground", the sixth check — and no paler than a wood's shade: pale, the bushes at the foot of a
  // dark wood were the tennis balls again, in the undergrowth — the twelfth check)
  thicket: pal('#6e8a48', '#506a36', '#3a502a', '#27381e'),
  bramble: pal('#627c40', '#465e30', '#334626', '#22321b'),
  gorse: shift(FIR, [10, 12, -8]),
  // (the plain's scrub: a living green greyed a little, not the dry ochre of dead brush — and not so grey that it
  // is pebbles)
  scrub: Object.freeze({ lit: '#88a056', mid: '#6a8040', shade: '#526634', deep: '#3c4c28' }),
});
/** The green of each kind of tree, the relief's own for its fir: for whoever checks that the stands' order runs from dark to light (a test, a bench). */
export const TREE_GREENS = Object.freeze({ fir: FIR, spruce: GREEN.spruce, silverfir: GREEN.silverfir, pine: GREEN.pine, oak: GREEN.oak, beech: GREEN.beech, birch: GREEN.birch, poplar: GREEN.poplar, willow: GREEN.willow, elm: GREEN.elm, thorn: GREEN.thorn });
/** The grass that grows up a rock's foot: the meadow's and the hill's green, the plain's dry gold (living/detail/ground.mjs has the same). */
const BLADES = Object.freeze({ green: Object.freeze(['#4f7a33', '#5e8a39', '#446d2d']), dry: Object.freeze(['#9a8a47', '#a99853', '#84763a']) });
// (a shade under the mountains' own rock, and the plain's stone under the straw's light: as light as the massifs a
// crag was "the brightest thing on its ground", the fifth check)
// (and greyer than both were: a taupe slab was a ridge tent, a tan one canvas — the twelfth check)
const STONE = Object.freeze({ top: '#a5a096', lit: '#8c877c', mid: '#75716a', shade: '#605c55', deep: '#47443f' });
const SANDSTONE = Object.freeze({ top: '#b9ae93', lit: '#a2977c', mid: '#8b8169', shade: '#736a56', deep: '#575041' });

// ------------------------------------------------------------------ the forms
const poly = (g, pts, fill) => { g.beginPath(); pts.forEach(([px, py], i) => (i ? g.lineTo(px, py) : g.moveTo(px, py))); g.closePath(); g.fillStyle = fill; g.fill(); };
const grade = (g, x0, y0, x1, y1, stops) => {
  const gr = g.createLinearGradient?.(x0, y0, x1, y1);
  if (!gr?.addColorStop) return stops[Math.floor(stops.length / 2)][1];
  for (const [k, c] of stops) gr.addColorStop(k, c);
  return gr;
};
/**
 * The dark where a thing meets the ground: a soft flat round about its foot. A dark of no colour of its own (a green
 * dark under a rock on the straw of a plain was a pad of turf the rock had brought with it).
 */
function foot(g, x, y, u, r = 0.2, a = 0.42) {
  if (!g.ellipse || !g.createRadialGradient) return;
  const gr = g.createRadialGradient(0, 0, 0.1, 0, 0, 1);
  gr.addColorStop(0, `rgba(26,26,16,${a * 0.86})`); gr.addColorStop(1, 'rgba(26,26,16,0)');
  g.save(); g.translate(x + 0.02 * u, y); g.scale(r * u, r * u * 0.42); g.fillStyle = gr; g.beginPath(); g.arc(0, 0, 1, 0, Math.PI * 2); g.fill(); g.restore();
}
/** A trunk from the foot (x, y) to `top`, `w0` wide at the foot and `w1` at the top (half widths), leaning `lean` to the right at its top. */
function trunk(g, x, y, top, w0, w1, bark, lean = 0) {
  poly(g, [[x - w0, y], [x + w0, y], [x + lean + w1, top], [x + lean - w1, top]], grade(g, x - w0, 0, x + w0, 0, [[0, bark.lit], [0.45, bark.lit], [1, bark.shade]]));
}
/**
 * A crown of rounds about (x, cy), `r` the measure its rounds are given in (`lobes`: `[dx, dy, s]` each): dark under
 * it, every round lit from the upper left and soft at its rim, then the relief's own leaf (masses, rim, flecks).
 * `half`: how far from x the crown may reach (units of u); `flat`: how much flatter than round it is drawn.
 */
// (`under`: the dark under the rounds — the crown's deepest green; a loose, light crown says a lighter one)
function crown(g, x, cy, r, lobes, c, { u, v, n = 0, half = 0.292, flat = 1, under = c.deep }) {
  g.save();
  if (flat !== 1) { g.translate(x, cy); g.scale(1, flat); g.translate(-x, -cy); }
  g.fillStyle = under; g.beginPath();
  for (const [dx, dy, s] of lobes) { g.moveTo(x + dx * r + s * r * 1.03, cy + dy * r + 0.03 * u); g.arc(x + dx * r, cy + dy * r + 0.03 * u, s * r * 1.03, 0, Math.PI * 2); }
  g.fill();
  for (const [dx, dy, s] of lobes) {
    const lx = x + dx * r, ly = cy + dy * r, lr = s * r;
    const gr = g.createRadialGradient?.(lx - lr * 0.38, ly - lr * 0.42, lr * 0.06, lx, ly, lr);
    if (gr?.addColorStop) { gr.addColorStop(0, c.lit); gr.addColorStop(0.5, c.mid); gr.addColorStop(0.86, c.shade); gr.addColorStop(1, tint(c.shade, 0)); }
    g.fillStyle = gr?.addColorStop ? gr : c.mid;
    g.beginPath(); g.arc(lx, ly, lr, 0, Math.PI * 2); g.fill();
  }
  RELIEF_DETAIL.leaf(g, { u, x, y: cy, cy, r, lobes, c, v: v + n * 17, half });
  g.restore();
}
/** Rounds about an ellipse (`ax` by `ay`, units of the crown's r) and `core` large ones in its middle: the lower ones first. */
function ringOf(R, { n, ax, ay, s0, s1, core = 1 }) {
  const out = [], a0 = R() * Math.PI * 2;
  for (let i = 0; i < n; i++) { const a = a0 + (i / n) * Math.PI * 2 + (R() - 0.5) * 0.5; out.push([Math.cos(a) * ax * (0.52 + R() * 0.16), Math.sin(a) * ay * (0.5 + R() * 0.16), s0 + R() * (s1 - s0)]); }
  for (let i = 0; i < core; i++) out.push([(R() - 0.5) * 0.24 * ax, (R() - 0.5) * 0.2 * ay - 0.06, 0.9 + R() * 0.14]);
  return out.sort((p, q) => q[1] - p[1]);
}
/**
 * A conifer of tiers, its foot at (x, y): `h` high and `w` half as wide at its lowest tier (units of u), `n` tiers,
 * each `keep` as wide as the one below would make it at the top. As the relief's own fir is laid, and finished by
 * the relief's needles.
 */
// (`lean`: how far to the right its tip stands off its foot (units of u); `sway`: how far each tier's boughs reach
// farther on the one side than on the other, by turns (a share of the tier's width) — a tree that is the mirror of
// itself, four times at four sizes, was "one picture in four sizes", the seventh check; `bare`: how much of its
// height from the ground is bare stem, as on a tree grown in a stand's shade)
function tiers(g, x, y, u, c, { h, w, n, v, taper = 0.6, stem = 0.09, lean = 0, sway = 0, bare = 0 }) {
  const H = h * u, W = w * u, low = Math.max(0.06, bare) * u;
  const mid = k => x + lean * u * k;
  if (bare > 0.06) poly(g, [[x - 0.018 * u, y], [x + 0.018 * u, y], [mid(bare / h) + 0.013 * u, y - low - 0.04 * u], [mid(bare / h) - 0.013 * u, y - low - 0.04 * u]], grade(g, x - 0.02 * u, 0, x + 0.02 * u, 0, [[0, BARK.brown.lit], [1, BARK.brown.shade]]));
  else { g.fillStyle = BARK.brown.shade; g.fillRect(x - 0.02 * u, y - stem * u, 0.04 * u, stem * u); }
  for (let i = 0; i < n; i++) {
    const k0 = i / n, k1 = (i + 1.55) / n;
    const yb = y - low - (H - low) * k0 * 0.86, yt = y - Math.min(H, low + (H - low) * Math.min(1, k1 * 0.92)), ww = W * (1 - k0 * taper);
    const ty = i === n - 1 ? y - H : yt;
    // (where this tier hangs: under the stem at its own height; its two sides unlike)
    const cx = mid((y - yb) / H), tx = mid((y - ty) / H), side = (i + v) % 2 ? 1 : -1, wl = ww * (1 + side * sway), wr = ww * (1 - side * sway);
    const skirt = () => { g.beginPath(); g.moveTo(tx, ty); g.quadraticCurveTo(cx - wl * 0.42, lerp(ty, yb, 0.62), cx - wl, yb); g.quadraticCurveTo(cx - wl * 0.5, yb + 0.05 * u, cx, yb + 0.022 * u); g.quadraticCurveTo(cx + wr * 0.5, yb + 0.05 * u, cx + wr, yb); g.quadraticCurveTo(cx + wr * 0.42, lerp(ty, yb, 0.62), tx, ty); g.closePath(); };
    skirt(); g.fillStyle = grade(g, cx - wl, 0, cx + wr, 0, [[0, c.lit], [0.3, c.lit], [0.52, c.mid], [0.8, c.shade], [1, c.deep]]); g.fill();
    // (the dark under the tier above and along this tier's own hem: a quarter and a fifth. A third each, they were
    // most of what made a wood of spires a dark one — every tier dark at its top and at its foot)
    skirt(); g.fillStyle = grade(g, 0, ty, 0, yb + 0.05 * u, [[0, 'rgba(8,22,12,.24)'], [0.34, 'rgba(8,22,12,0)'], [0.8, 'rgba(8,22,12,0)'], [1, 'rgba(8,22,12,.2)']]); g.fill();
    // (the relief's needles are laid about one middle, as wide as the tier's narrower side: none stands out of it)
    RELIEF_DETAIL.fir(g, { u, x: cx, ty, yb, ww: Math.min(wl, wr), c, i, tiers: n, v });
  }
}
/** A low bush: a few rounds sitting on the ground about (x, y), `r` their measure (px). */
function bush(g, x, y, r, c, R, { u, v, n = 0 }) {
  const lobes = [[-0.62 + (R() - 0.5) * 0.2, 0.1, 0.7 + R() * 0.14], [0.6 + (R() - 0.5) * 0.2, 0.14, 0.64 + R() * 0.14], [(R() - 0.5) * 0.3, -0.34, 0.84 + R() * 0.14]].sort((p, q) => q[1] - p[1]);
  crown(g, x, y - r * 0.62, r, lobes, c, { u, v, n, half: 9 });
}
/**
 * A pad of a pine's needles: a mass of them on a bough, the middle of its underside at (x, y), `w` half as wide and
 * `h` high (px). Its upper outline is a few humps of unlike heights with a dip between each two (`humps`: `[where
 * along the pad (−1 … 1), how high (of h)]` each); its two ends are unlike, each its own thickness; its underside is
 * nowhere level — it sags, more at one place than at another. It turns from the light on its upper left to shade on
 * its lower right, a little darker toward its underside. From the size a tree's boughs are drawn at, sprays of
 * needles stand out of its outline — short strokes that radiate from one point: a whorl seen from its side —,
 * whorls seen end-on lie on its face as small stars, and a few sprays hang under it, where they will: a pine's
 * outline bristles, a leafy crown's is a row of rounds. `out`: the side its outer end lies to (±1; 0: it lies on
 * the tree's top) — that end hangs by `droop` (px). `R`: the tree's own numbers.
 * (As it was first drawn — the seventh round —: its ends alike and its underside level, "a neat lens"; its needles
 * tufts of three strokes that fanned up from one foot, "drawn like the ground's grass tufts: sods of grass on
 * sticks"; "an even row of teeth" hanging under it; a third of a dark laid along its underside, which made a wood
 * of pines "the darkest of the five" — the nineteenth check.)
 */
function pad(g, x, y, w, h, c, R, { u, humps, out = 0, droop = 0 }) {
  const sag = (px) => (out ? Math.max(0, (out * (px - x)) / w) * droop : 0);
  const at = (k, up) => { const px = x + k * w; return [px, y - up * h + sag(px)]; };
  // its upper outline, from its left end over its humps to its right end (the outline is drawn through the middles
  // of these points' joins, so a hump is set a little higher than it comes out)
  // (a dip between two humps goes well down: with shallow ones a pad was a plate with a comb on it — seen in the
  // world at the closest view, 2026-11-20)
  const ridge = [at(-1, 0.1 + R() * 0.16)];
  humps.forEach(([k, hh], i) => { if (i) { const [k0, h0] = humps[i - 1]; ridge.push(at((k0 + k) / 2, Math.min(h0, hh) * (0.38 + R() * 0.14))); } ridge.push(at(k, hh * 1.2)); });
  ridge.push(at(1, 0.1 + R() * 0.16));
  const all = [...ridge, at(0.8, -0.02 - R() * 0.05), at(0.3 + (R() - 0.5) * 0.24, -0.08 - R() * 0.09), at(-0.3 + (R() - 0.5) * 0.24, -0.07 - R() * 0.09), at(-0.8, -0.02 - R() * 0.05)];
  const outline = () => {
    const n = all.length, mid = i => [(all[i % n][0] + all[(i + 1) % n][0]) / 2, (all[i % n][1] + all[(i + 1) % n][1]) / 2];
    g.beginPath();
    if (!g.quadraticCurveTo) { all.forEach(([px, py], i) => (i ? g.lineTo(px, py) : g.moveTo(px, py))); g.closePath(); return; }
    const m0 = mid(n - 1); g.moveTo(m0[0], m0[1]);
    for (let i = 0; i < n; i++) { const q = mid(i); g.quadraticCurveTo(all[i][0], all[i][1], q[0], q[1]); }
    g.closePath();
  };
  // (most of it in the light and the half light, its deepest green at its lower right end only; and along its
  // underside — the needles there hang in the pad's own shade — a seventh of a dark and no more. With its shade
  // from the middle on, its deepest green over its last quarter and a third of a dark along its underside — as the
  // seventh round had it, on every pad of every tree — a wood of pines was "the darkest of the five": the
  // nineteenth check, and the count of its pixels on the bench: 94.8 of 255 against an oak wood's 96.3)
  outline(); g.fillStyle = grade(g, x - w * 0.8, y - h, x + w * 0.7, y + h * 0.14, [[0, c.lit], [0.44, c.mid], [0.88, c.shade], [1, c.deep]]); g.fill();
  outline(); g.fillStyle = grade(g, 0, y - h * 0.62, 0, y + h * 0.16, [[0, 'rgba(10,26,12,0)'], [0.52, 'rgba(10,26,12,0)'], [1, 'rgba(10,26,12,.1)']]); g.fill();
  // each hump a mass of its own: the light on its upper left
  if (g.ellipse) for (const [k, hh] of humps) { const [hx, hy] = at(k - 0.1, hh * 0.62); g.fillStyle = tint(c.lit, 0.34); g.beginPath(); g.ellipse(hx, hy, w * 0.2, h * hh * 0.2, -0.2, 0, Math.PI * 2); g.fill(); }
  if (!g.stroke || u < 30) return;
  g.save(); g.lineCap = 'round';
  const fine = u >= 60, lw = Math.max(0.6, 0.009 * u);
  /** A spray of needles: `n` short strokes that radiate from (px, py) about the way `dir`, over `spread` radians. */
  const spray = (px, py, len, dir, spread, n, colour) => {
    g.strokeStyle = colour;
    for (let i = 0; i < n; i++) {
      const a = dir + ((i + 0.5 + (R() - 0.5) * 0.6) / n - 0.5) * spread, l = len * (0.7 + R() * 0.5);
      g.lineWidth = lw * (0.8 + R() * 0.4);
      g.beginPath(); g.moveTo(px, py); g.lineTo(px + Math.cos(a) * l, py + Math.sin(a) * l); g.stroke();
    }
  };
  // along its upper outline: sprays that stand out of it, each half a whorl turned outward — wide and short, light
  // where the light falls (a blade of grass is long and stands close to its fellows: these are neither)
  for (let j = 0, m = fine ? 10 : 6; j < m; j++) {
    const t = ((j + 0.2 + R() * 0.6) / m) * (ridge.length - 1), i = Math.min(ridge.length - 2, Math.floor(t)), f = t - i;
    const px = lerp(ridge[i][0], ridge[i + 1][0], f), py = lerp(ridge[i][1], ridge[i + 1][1], f) + h * 0.16, k = (px - x) / w;
    spray(px, py, h * (0.15 + R() * 0.09), -Math.PI / 2 + k * 0.9, 2.5, fine ? 5 : 4, k < -0.25 ? c.lit : k < 0.35 ? c.mid : c.shade);
  }
  // on its face: whorls seen end-on, small stars — light ones toward the light, dark ones turned from it
  for (let j = 0, m = fine ? 5 : 2; j < m; j++) {
    const k = -0.7 + R() * 1.4, px = x + k * w * 0.78, py = y - h * (0.22 + R() * 0.34) + sag(px);
    spray(px, py, h * (0.09 + R() * 0.05), R() * Math.PI * 2, Math.PI * 2, 6, k < 0.05 ? tint(c.lit, 0.62) : tint(c.deep, 0.42));
  }
  // under it: two or three sprays that hang, where they will (an even row of strokes was a row of teeth)
  for (let j = 0, m = 2 + (R() < 0.5 ? 1 : 0); j < m; j++) {
    const k = -0.75 + R() * 1.5, px = x + k * w, py = y + h * 0.03 + sag(px);
    spray(px, py, h * (0.12 + R() * 0.08), Math.PI / 2 + k * 0.5, 1.5, 3, tint(c.deep, 0.5));
  }
  g.restore();
}
const hump = (...h) => Object.freeze(h.map(Object.freeze));
/**
 * A pine's four pictures. `stem`: how tall its trunk is; `lean`: how far its top stands to the side it leans to
 * (hex radii of the tree's own scale — every measure here is). `crown`: the two clumps of needles of its top — the
 * greater first, which sits on the trunk's end and off its middle, then the lesser, beside the greater on its other
 * side and lower, on a short limb of its own: `[dx: how far toward the side the tree leans to (+) or from it (−) of
 * the trunk's end, dy: how far over (+) or under (−) it, w: half its width, h: its height, humps]`. `boughs`: the
 * pads on its boughs lower down, the highest first — `[k: where on the trunk the bough leaves (0 its foot … 1 its
 * top), dir: toward the side the tree leans to (1) or from it (−1), reach: how far out the bough goes, rise: how far
 * up, w, h, humps]`. A hump: `[where along the pad (−1 … 1), how high (of h)]`.
 *
 * What the table is held to (a test reads it, through `pineLayout`): a crown of two unequal clumps, domed — each
 * about twice as wide as it is high —, the lesser no wider than two thirds of the greater and lower than it, the two
 * touching: one crown, heavier on one side; one or two boughs under it with a flat pad each, and between the crown
 * and a bough's pad a gap in which the trunk goes on bare; two boughs of one tree leave to opposite sides and not at
 * one height; every pad of two or three humps of unlike heights; a pine stands taller than it is wide (a wide flat
 * crown on a short stem was the savanna's tree, twice); and no two of the four are set out alike — which side the
 * greater clump sits to and where the boughs leave is each picture's own.
 * (As the seventh round had it: one pad on the trunk's end, in its middle, on every tree — "one flat lens capping
 * the stem, the same on all four": alone and close "a bonsai", over other trees "an umbrella", in a wood "saucers";
 * a left and a right pad under it; "pictures 1 and 3 are mirror twins" — the nineteenth check.)
 */
export const PINE_SHAPES = Object.freeze([
  // (the clumps as large as these: a third smaller — as they were first set out — a pine was a few tufts on a long
  // stem, and a wood of pines more of "a wood on stilts" than before: seen on the bench, 2026-11-20)
  { stem: 0.56, lean: 0.018, crown: [[0.055, -0.012, 0.2, 0.185, hump([-0.5, 0.62], [0.05, 1], [0.6, 0.66])], [-0.17, -0.075, 0.125, 0.115, hump([-0.35, 1], [0.45, 0.66])]], boughs: [[0.44, 1, 0.09, 0.035, 0.15, 0.115, hump([-0.45, 0.7], [0.3, 1])], [0.32, -1, 0.1, 0.03, 0.14, 0.1, hump([-0.3, 1], [0.5, 0.65])]] },
  { stem: 0.5, lean: 0.05, crown: [[-0.04, -0.008, 0.195, 0.18, hump([-0.55, 0.6], [-0.05, 1], [0.55, 0.72])], [0.15, -0.06, 0.12, 0.11, hump([-0.4, 0.68], [0.3, 1])]], boughs: [[0.4, -1, 0.1, 0.04, 0.15, 0.115, hump([-0.5, 0.65], [0.1, 1], [0.62, 0.7])]] },
  { stem: 0.57, lean: 0.03, crown: [[-0.03, -0.01, 0.185, 0.175, hump([-0.5, 0.7], [0.1, 1], [0.6, 0.6])], [0.14, -0.05, 0.11, 0.1, hump([-0.3, 0.7], [0.35, 1])]], boughs: [[0.42, 1, 0.1, 0.03, 0.155, 0.115, hump([-0.5, 0.6], [-0.05, 1], [0.55, 0.72])]] },
  { stem: 0.47, lean: 0.07, crown: [[0.02, -0.01, 0.2, 0.19, hump([-0.55, 0.7], [0, 1], [0.6, 0.62])], [-0.17, -0.07, 0.1, 0.095, hump([-0.3, 1], [0.4, 0.7])]], boughs: [[0.34, -1, 0.12, 0.035, 0.13, 0.1, hump([-0.4, 0.7], [0.3, 1])]] },
].map(p => Object.freeze({ ...p, crown: Object.freeze(p.crown.map(Object.freeze)), boughs: Object.freeze(p.boughs.map(Object.freeze)) })));
/**
 * Where the parts of pine `v` lie, as its painter sets them out: hex radii of the tree's own scale, x from its foot
 * to the right and y above it. `side`: the side it leans to (±1); `lean`: where its top stands; `stem`: how tall its
 * trunk is; `crown`: its two clumps, the greater first; `limb`: the short limb that carries the lesser clump, from
 * (bx, by) on the trunk to (ex, ey); `boughs`: each from (bx, by) on the trunk to its end (ex, ey), with its `pad`.
 * A pad or a clump: the middle of its underside (x, y), `w` half its width, `h` its height, its `humps`, and `out` —
 * the side its outer end lies to (0: the greater clump's, which lies on the trunk's end).
 */
export function pineLayout(v) {
  const i = ((v % PINE_SHAPES.length) + PINE_SHAPES.length) % PINE_SHAPES.length, P = PINE_SHAPES[i], side = i % 2 ? 1 : -1, lean = side * P.lean;
  const boughs = P.boughs.map(([k, dir, reach, rise, w, h, humps]) => {
    const out = side * dir, bx = lean * k, by = P.stem * k, ex = bx + out * reach, ey = by + rise;
    return { bx, by, ex, ey, pad: { x: ex + out * w * 0.36, y: ey + 0.004, w, h, humps, out } };
  });
  const clump = ([dx, dy, w, h, humps], greater) => ({ x: lean + side * dx, y: P.stem + dy, w, h, humps, out: greater ? 0 : side * (dx > 0 ? 1 : -1) });
  const crown = [clump(P.crown[0], true), clump(P.crown[1], false)], lesser = crown[1], k = (P.stem - 0.1) / P.stem;
  return { side, lean, stem: P.stem, crown, limb: { bx: lean * k, by: P.stem - 0.1, ex: lesser.x - lesser.out * lesser.w * 0.3, ey: lesser.y - 0.004 }, boughs };
}
/**
 * A fir's four pictures, as `tiers` is given them: `h` how tall, `w` half as wide at its lowest tier (hex radii of
 * the tree's own scale), `n` tiers, `taper`, `lean`, `sway`, and `bare` — how much of its height from the ground is
 * bare stem (none said: its skirts reach the ground).
 *
 * What the table is held to (a test reads it): four trees and not four sizes of one — no two of as many tiers, the
 * tallest a third taller than the shortest and more, the broadest a quarter broader than the narrowest and more,
 * two with their skirts to the ground and two on a bare stem —, and every one broader than the broadest spruce.
 */
export const FIR_SHAPES = Object.freeze([
  { h: 0.66, w: 0.2, n: 4, taper: 0.62, lean: 0.01, sway: 0.08 },
  { h: 0.54, w: 0.235, n: 3, taper: 0.5, lean: -0.014, sway: 0.1 },
  { h: 0.76, w: 0.2, n: 6, taper: 0.7, lean: 0.02, sway: 0.06, bare: 0.1 },
  { h: 0.62, w: 0.18, n: 5, taper: 0.6, lean: -0.03, sway: 0.18, bare: 0.16 },
].map(Object.freeze));

// ------------------------------------------------------------------ the kinds
const stream = (kind, v) => rng(hash32(v, kind, 211));
const PAINT = {
  // ---- conifers
  /**
   * A spruce: a narrow spire of many short tiers; no taller than the map's own fir may be (half as tall again, a town
   * stood under giants). Its four are four trees — a slim one, a fuller and shorter one, the tallest with a tip that
   * leans, and one grown in the stand's shade, bare a quarter of the way up — and none is the mirror of itself.
   */
  spruce(g, x, y, u, v) {
    // (unlike enough to be told in a wood: the squat one has four broad tiers to the slim one's six and the tallest
    // one's seven narrow ones — "the same cone repeated", the twelfth check, of four that differed by a tenth)
    const S = [{ h: 0.76, w: 0.122, n: 6, taper: 0.72, lean: -0.012, sway: 0.08 }, { h: 0.6, w: 0.168, n: 4, taper: 0.56, lean: 0.018, sway: 0.12 }, { h: 0.82, w: 0.112, n: 7, taper: 0.76, lean: 0.036, sway: 0.06 }, { h: 0.7, w: 0.142, n: 5, taper: 0.64, lean: -0.024, sway: 0.1, bare: 0.24 }][v];
    foot(g, x, y, u, 0.17);
    tiers(g, x, y, u, GREEN.spruce, { ...S, v });
  },
  /**
   * A fir (a silver fir): the broad cone of a wood of conifers — as wide as the map's own fir and of as few tiers,
   * wide skirts —, in the spruce's green a step darker. Its four are four trees (`FIR_SHAPES`): a full one, its skirts down
   * to the ground; a squat one, the broadest, of three tiers; an old tall one of six, its lowest boughs gone and a
   * little of its stem bare; a narrower one grown in the stand's shade, its two sides unlike, leaning, on a bare
   * stem.
   * (What stood here before was the map's own fir, the ground art's blue-black cone: the one dark, wide tree of a
   * wood whose spruces had been made lighter and slimmer. Few were left — one tree in sixteen —, and those few were
   * "off-hue blots, another art set", while the wood round them "reads young and thin: slim same-green spires on
   * visible trunks, bare ground between" — the seventeenth check. This is that tree drawn in the wood's own green.
   * Its four were first four sizes of one cone, all to the ground: "near-twins: at the closest view one cone
   * repeats and looks stamped", "trunkless like game pieces" — the eighteenth.)
   */
  silverfir(g, x, y, u, v) {
    foot(g, x, y, u, 0.2);
    tiers(g, x, y, u, GREEN.silverfir, { ...FIR_SHAPES[v], v });
  },
  /**
   * A juniper: a low bush that spreads — wider than it is tall —, its sprays standing out of its back to unlike
   * heights, a dusty blue-green no darker than a wood's shade. (Two or three dark flames standing close were drawn
   * before: a cypress — a planted tree —, alone on its tile and the darkest thing on it, the seventh check. And first
   * of all a column of tiers on a stem: a small spruce.)
   */
  juniper(g, x, y, u, v) {
    const R = stream(2, v), c = GREEN.juniper, side = v % 2 ? 1 : -1;
    // (each hump of the bush: how far to the side of its foot, how far behind (−) or before (+), how wide (half),
    // how high — units of u; the highest off the middle, no two alike)
    // (none taller than it is wide: the tall one of a clump was "two stubby flames" still — the twelfth check)
    const humps = [
      [[-0.1, -0.012, 0.06, 0.075], [0.02, -0.02, 0.082, 0.108], [0.13, -0.006, 0.056, 0.07], [-0.03, 0.012, 0.066, 0.058], [0.09, 0.016, 0.05, 0.048]],
      [[0.12, -0.014, 0.066, 0.078], [-0.01, -0.016, 0.086, 0.1], [-0.15, -0.004, 0.056, 0.064], [0.05, 0.014, 0.07, 0.054], [-0.09, 0.016, 0.054, 0.044], [0.19, 0.01, 0.04, 0.04]],
      [[-0.07, -0.014, 0.076, 0.104], [0.06, -0.01, 0.07, 0.084], [0, 0.014, 0.07, 0.058], [0.15, 0.008, 0.046, 0.044]],
      [[0, -0.016, 0.096, 0.094], [-0.13, -0.004, 0.06, 0.07], [0.13, -0.002, 0.066, 0.074], [-0.05, 0.016, 0.066, 0.05], [0.07, 0.018, 0.054, 0.044]],
    ][v];
    foot(g, x, y, u, 0.26, 0.34);
    if (!g.bezierCurveTo) return;
    const at = humps.map(([dx, dy, w, h], i) => ({ hx: x + side * dx * u + (R() - 0.5) * 0.01 * u, hy: y + dy * u, w: w * u, h: h * u * (0.94 + R() * 0.12), lean: (R() - 0.5) * 0.02 * u, i })).sort((p, q) => p.hy - q.hy);
    for (const f of at) {
      // one hump: a dense mass of leaf to the ground, broad at its foot, its top a round and off its middle (a thin
      // pointed one was a cypress; pointed ones with pointed tips at their sides, for a day, the leaves of an aloe;
      // smooth ones with a few strokes on them, crystals or eggs)
      const top = [f.hx + f.lean, f.hy - f.h];
      g.beginPath(); g.moveTo(f.hx - f.w * 0.94, f.hy - f.h * 0.02);
      g.bezierCurveTo(f.hx - f.w * 1.22, f.hy - f.h * 0.5, f.hx - f.w * 0.84 + f.lean, f.hy - f.h * 0.98, top[0] - f.w * 0.3, top[1] + f.h * 0.02);
      g.quadraticCurveTo(top[0], top[1] - f.h * 0.04, top[0] + f.w * 0.3, top[1] + f.h * 0.02);
      g.bezierCurveTo(f.hx + f.w * 0.84 + f.lean, f.hy - f.h * 0.98, f.hx + f.w * 1.22, f.hy - f.h * 0.5, f.hx + f.w * 0.94, f.hy - f.h * 0.02);
      g.quadraticCurveTo(f.hx, f.hy + f.h * 0.06, f.hx - f.w * 0.94, f.hy - f.h * 0.02);
      g.closePath();
      g.fillStyle = grade(g, f.hx - f.w, f.hy - f.h, f.hx + f.w * 0.8, f.hy, [[0, c.lit], [0.34, c.mid], [0.74, c.shade], [1, c.deep]]); g.fill();
      if (!g.stroke) continue;
      g.save(); g.lineCap = 'round';
      // its edge: sprays of leaf that stand out of its outline all round its back, each its own length — the outline
      // of a bush is a feathered one; a clean one is a stone's
      const m = u >= 30 ? 11 : 6;
      g.lineWidth = Math.max(0.7, f.w * 0.15);
      for (let i = 0; i < m; i++) {
        const a = Math.PI * (1.08 + ((i + R() * 0.7) / m) * 0.84), ex = f.hx + f.lean * 0.7 + Math.cos(a) * f.w * 1.0, ey = f.hy + Math.sin(a) * f.h * 0.94, len = f.h * (0.1 + R() * 0.12);
        g.strokeStyle = Math.cos(a) < -0.2 ? c.lit : Math.cos(a) < 0.4 ? c.mid : c.shade;
        g.beginPath(); g.moveTo(ex - Math.cos(a) * f.w * 0.16, ey - Math.sin(a) * f.h * 0.16); g.lineTo(ex + Math.cos(a) * len * 0.5, ey + Math.sin(a) * len - len * 0.3); g.stroke();
      }
      // and the sprays on it: short strokes that rise with it, light where the light falls and dark on the other side
      const n = u >= 30 ? 9 : 3;
      g.lineWidth = Math.max(0.7, f.w * 0.12);
      for (let i = 0; i < n; i++) {
        const k = 0.14 + (i / n) * 0.66 + R() * 0.05, off = (R() - 0.5) * 1.5 * (1 - k * 0.6), sx = f.hx + off * f.w + f.lean * k, sy = f.hy - f.h * k;
        g.strokeStyle = off < -0.1 ? tint(c.lit, 0.8) : off < 0.2 ? tint(c.shade, 0.7) : tint(c.deep, 0.62);
        g.beginPath(); g.moveTo(sx, sy); g.lineTo(sx + off * f.w * 0.2 + f.lean * 0.2, sy - f.h * (0.14 + R() * 0.08)); g.stroke();
      }
      g.restore();
    }
  },
  /**
   * A pine: a tall bare trunk, red where the light falls on it, and its needles in clumps and pads, as a pine carries
   * them: on its top a crown of two unequal clumps, domed — the greater over the trunk's end and off its middle, the
   * lesser beside and below it on a short limb —, one or two flat pads on boughs lower down, and between the pads
   * and the crown a clear gap in which the trunk goes on. Its four (`PINE_SHAPES`): unlike in height, in how far they
   * lean, in how many boughs they have, and in how they are set out against their lean.
   * (Drawn before, in this order: a crown as flat as a table — the savanna's tree; for a day, four or five small
   * flat pads to a tree — a wood of them was a table of dark discs; one dark round crown on a stem — from the
   * distance the page opens at, a broadleaf with a long trunk; a broad crown of rounds, flat-topped, with one bough
   * and a lesser round of needles below it — drawn with a leafy tree's rounds and a leafy tree's leaf, it was "an oak
   * on a red stem" through two checks, the seventeenth and the eighteenth, whatever its green: "change the pine's
   * crown shape — flatter, separate pads, more gaps —, not more colour". These pads are not those of the second
   * drawing: two or three to a tree and large, each a mass of humps and no disc, bristling with needles, in a
   * green as light as an oak's.)
   * (The nineteenth check, of this drawing with one flat pad on its top: "it says pine, and is plainly not an oak"
   * — kept. Not solved then: the top pad one neat lens on the stem's end, the same on all four — "a bonsai" when a
   * pine is seen alone and close, "an umbrella" where only its top shows over other trees; pictures 1 and 3 mirror
   * twins; the tufts the ground's grass tufts over again. The crown of two clumps and the sprays are what was made
   * of that.)
   * (The twentieth check, of this one: better alone and close, the lens and the row of teeth gone, the needles no
   * longer grass; no rule broken. Left as they are, on the owner's word — "ここで止める", 2026-11-20: the wood's
   * mending ends with this drawing —: in a wood of pines the bare stems show more, the clumps being smaller than
   * the pads were; on pictures 1 and 2 the lesser clump reads as a pom apart on its limb; the three pictures of
   * one bough carry it on the LEFT, all three, and 3 and 4 have one crown — the four were held unlike against
   * their lean, which changes side from picture to picture, and not on the canvas; and a spray stands straight up
   * on every top.)
   */
  pine(g, x, y, u, v) {
    const R = stream(3, v), c = GREEN.pine, T = pineLayout(v);
    foot(g, x, y, u, 0.2);
    // its boughs, and the limb of its crown's lesser clump: each leaves the trunk and rises a little to where its
    // pad lies (the trunk is drawn over their roots)
    for (const b of [...T.boughs, T.limb]) poly(g, [[x + b.bx * u, y - (b.by - 0.012) * u], [x + b.ex * u, y - (b.ey - 0.007) * u], [x + b.ex * u, y - (b.ey + 0.007) * u], [x + b.bx * u, y - (b.by + 0.014) * u]], BARK.red.shade);
    trunk(g, x, y, y - T.stem * u, 0.03 * u, 0.018 * u, BARK.red, T.lean * u);
    // the pads: the lowest first; then the crown — its lesser clump, and the greater over the trunk's end
    for (const p of [...T.boughs.map(b => b.pad).reverse(), T.crown[1], T.crown[0]]) pad(g, x + p.x * u, y - p.y * u, p.w * u, p.h * u, c, R, { u, humps: p.humps, out: p.out, droop: p.out ? 0.014 * u : 0 });
  },
  // ---- broadleaf
  /** An oak: wider than it is tall, on a short thick trunk whose boughs show under the crown. */
  oak(g, x, y, u, v) {
    // (its crown stands clear of the ground: sitting on it, an oak was a large bush)
    // (its four: a broad one, a rounder one that leans, the broadest and lowest, one with its weight to a side)
    const R = stream(5, v), side = v % 2 ? 1 : -1;
    const r = ([0.19, 0.172, 0.2, 0.18][v] + R() * 0.012) * u, cy = y - ([0.34, 0.37, 0.32, 0.36][v] + R() * 0.02) * u, lean = side * [0.008, 0.03, 0.016, 0.042][v] * u;
    foot(g, x, y, u, 0.3);
    trunk(g, x, y, cy + r * 0.2, 0.042 * u, 0.03 * u, BARK.brown, lean * 0.5);
    // two boughs that leave the trunk low and go up into the crown
    trunk(g, x - 0.012 * u, y - 0.1 * u, cy + r * 0.1, 0.016 * u, 0.01 * u, BARK.brown, -side * 0.11 * u + lean);
    trunk(g, x + 0.012 * u, y - 0.12 * u, cy, 0.014 * u, 0.009 * u, BARK.brown, side * 0.13 * u + lean);
    crown(g, x + lean, cy, r, ringOf(R, { n: 7, ax: [1.55, 1.38, 1.6, 1.46][v], ay: [0.72, 0.86, 0.66, 0.78][v], s0: 0.5, s1: 0.7, core: 2 }), GREEN.oak, { u, v, n: 5, half: 0.44 - Math.abs(lean) / u });
  },
  /** A beech: a tall narrow crown high on a long smooth grey trunk. */
  beech(g, x, y, u, v) {
    const R = stream(6, v), side = v % 2 ? 1 : -1;
    const r = ([0.148, 0.136, 0.158, 0.142][v] + R() * 0.01) * u, cy = y - ([0.43, 0.47, 0.41, 0.45][v] + R() * 0.02) * u, lean = side * [0.006, 0.02, 0.012, 0.03][v] * u;
    foot(g, x, y, u, 0.19);
    trunk(g, x, y, cy, 0.026 * u, 0.017 * u, BARK.grey, lean);
    crown(g, x + lean, cy, r, ringOf(R, { n: 7, ax: [0.8, 0.74, 0.88, 0.78][v], ay: [1.42, 1.5, 1.3, 1.46][v], s0: 0.5, s1: 0.66, core: 2 }), GREEN.beech, { u, v, n: 6, half: 0.26 - Math.abs(lean) / u });
  },
  /**
   * A birch: a thin white trunk — two from one foot now and then — under a light, loose crown, taller than wide, that
   * hangs at its sides and lets the trunk show through. (A small dark round on a white stem was drawn before, darkened
   * after the fourth check so that it should not stand out of a dark wood: it no longer told a birch wood from any
   * other. A birch is light; it stands among birches — `STANDS`.)
   */
  birch(g, x, y, u, v) {
    const R = stream(7, v), c = GREEN.birch;
    foot(g, x, y, u, 0.15, 0.34);
    // [where its foot stands off the tree's, how far its top leans, how tall against the tree's own]
    const stems = v === 2 ? [[-0.03, -0.075, 0.9], [0.028, 0.062, 1]] : [[0, [0.022, -0.036, 0, 0.046][v], 1]];
    stems.forEach(([off, tilt, tall], j) => {
      const sx = x + off * u, lean = tilt * u, r = ([0.128, 0.14, 0.112, 0.122][v] + R() * 0.008) * u, cy = y - ([0.42, 0.38, 0.43, 0.47][v] + R() * 0.02) * u * tall, lx = sx + lean, top = cy - r * 0.9, half = 0.29 - Math.abs(lx - x) / u;
      // (its rounds drawn taller than wide: leaf that hangs. As rounds they were balls on a stick)
      const droop = 1.28, lobes = ringOf(R, { n: 8, ax: 0.92, ay: 1.36 / droop, s0: 0.4, s1: 0.54, core: 1 });
      // (what hangs lowest: a small round below the crown at either side)
      const hang = [[-0.84 - R() * 0.1, (1.08 + R() * 0.2) / droop, 0.3], [0.8 + R() * 0.1, (0.98 + R() * 0.3) / droop, 0.28]];
      // the rounds behind the trunk, the trunk, the rounds before it
      const back = [...hang, ...lobes.filter((l, i) => i % 2 === 0)].sort((p, q) => q[1] - p[1]), front = lobes.filter((l, i) => i % 2 === 1);
      crown(g, lx, cy, r, back, c, { u, v: v + j * 3, n: 7, half, under: c.shade, flat: droop });
      trunk(g, sx, y, top, 0.016 * u, 0.007 * u, BARK.white, lean);
      // its marks: short dark bars across the white
      g.fillStyle = 'rgba(46,40,34,.6)';
      for (let i = 0; i < 6; i++) { const k = 0.08 + i * 0.13 + R() * 0.05, bw = lerp(0.016, 0.008, k) * u; g.fillRect(sx + lean * k - bw * (R() < 0.5 ? 1 : 0.2), lerp(y, top, k), bw * 0.9, Math.max(0.7, 0.008 * u)); }
      crown(g, lx, cy, r, front, c, { u, v: v + 1 + j * 3, n: 8, half, under: c.shade, flat: droop });
    });
  },
  /**
   * A poplar of the waterside (an aspen): a slender tree — a narrow crown, taller than wide, high on a thin pale stem
   * that shows for a third of its height and more. Its four: unlike in height, in girth and in how far they lean.
   * (A column of leaf from the ground up was drawn before, rounds stacked one over another: a clipped tree, "a stack
   * of green balls", the planted tree of an avenue — the twelfth and the thirteenth check.)
   */
  poplar(g, x, y, u, v) {
    const R = stream(8, v), side = v % 2 ? 1 : -1;
    // (its crown near twice as tall as it is wide: a small round one high on a long stem was a balloon on a stick)
    const r = ([0.12, 0.13, 0.11, 0.125][v] + R() * 0.006) * u, cy = y - ([0.46, 0.34, 0.5, 0.42][v] + R() * 0.012) * u, lean = side * [0.008, 0.026, 0.014, 0.036][v] * u;
    foot(g, x, y, u, 0.15, 0.36);
    trunk(g, x, y, cy + r * 0.4, 0.02 * u, 0.012 * u, BARK.grey, lean);
    crown(g, x + lean, cy, r, ringOf(R, { n: 9, ax: [0.6, 0.66, 0.56, 0.62][v], ay: [1.9, 1.7, 2.1, 1.8][v], s0: 0.42, s1: 0.6, core: 2 }), GREEN.poplar, { u, v, n: 9, half: 0.22 - Math.abs(lean) / u });
  },
  /** A willow: a round crown whose leaf hangs in strands. */
  willow(g, x, y, u, v) {
    const R = stream(9, v), r = (0.19 + R() * 0.02) * u, cy = y - (0.31 + R() * 0.02) * u, c = GREEN.willow;
    foot(g, x, y, u, 0.25);
    trunk(g, x, y, cy, 0.034 * u, 0.024 * u, BARK.brown, (R() - 0.5) * 0.05 * u);
    const lobes = ringOf(R, { n: 6, ax: 1.16, ay: 0.8, s0: 0.56, s1: 0.74, core: 2 });
    // the strands behind the crown's foot: they hang from its lower rim
    const strands = (from, to, shade) => {
      for (let i = from; i < to; i++) {
        const k = (i + 0.5 + (R() - 0.5) * 0.6) / 9, sx = x + (k * 2 - 1) * r * 1.3, sy = cy + r * (0.2 + (1 - Math.abs(k * 2 - 1)) * 0.3), len = (0.11 + R() * 0.08) * u, w = Math.max(0.8, 0.02 * u);
        poly(g, [[sx - w, sy], [sx + w, sy], [sx + w * 0.5 + (k - 0.5) * 0.03 * u, sy + len], [sx - w * 0.2 + (k - 0.5) * 0.03 * u, sy + len * 0.94]], shade ? c.shade : k < 0.45 ? c.mid : c.shade);
      }
    };
    strands(0, 9, true);
    crown(g, x, cy, r, lobes, c, { u, v, n: 10, half: 0.36 });
    strands(1, 8, false);
  },
  /**
   * A thorn: small, dense and dark on a short leaning stem, its crown a little heavier on the side it leans to. (A
   * flat crown swept far to one side on a long bare stem was tried: the savanna's tree again, small.)
   */
  // (its four: unlike in girth, in height and in how far they lean; one of them broad and low, one small on a longer
  // stem — four of one picture were left from the first drawing, the twelfth check)
  thorn(g, x, y, u, v) {
    const R = stream(10, v), side = v % 2 ? 1 : -1, r = ([0.1, 0.118, 0.086, 0.106][v] + R() * 0.008) * u, lean = side * [0.03, 0.055, 0.016, 0.07][v] * u, top = y - [0.13, 0.11, 0.19, 0.15][v] * u, wide = [1, 1.2, 0.9, 1.08][v];
    foot(g, x, y, u, 0.18);
    trunk(g, x, y, top, 0.022 * u, 0.015 * u, BARK.brown, lean);
    const lobes = [[side * 0.86 * wide, 0.3, 0.46], [-side * 0.56 * wide, 0.26, 0.5], [side * 0.5 * wide, -0.1, 0.62], [-side * 0.2 * wide, -0.2, 0.6], [side * 0.14, -0.56 / wide, 0.6]].sort((p, q) => q[1] - p[1]);
    crown(g, x + lean, top - 0.07 * u, r, lobes, GREEN.thorn, { u, v, n: 11, half: 0.28 - Math.abs(lean) / u });
  },
  /**
   * An elm: its trunk forks low into limbs that spread as they rise, and its crown is widest at the top (a vase).
   * The tree of the plain and of the meadow's edge. (A flat crown on a bare forked trunk was drawn first for the
   * plain: a savanna's tree, on a map that has birch and spruce.)
   */
  elm(g, x, y, u, v) {
    const R = stream(11, v), r = (0.165 + R() * 0.02) * u, top = y - (0.31 + R() * 0.03) * u, lean = (R() - 0.5) * 0.04 * u, c = GREEN.elm;
    foot(g, x, y, u, 0.27, 0.38);
    const fork = lerp(y, top, 0.42);
    trunk(g, x, y, fork, 0.032 * u, 0.025 * u, BARK.brown, lean * 0.4);
    trunk(g, x + lean * 0.4 - 0.008 * u, fork, top, 0.014 * u, 0.009 * u, BARK.brown, -0.085 * u);
    trunk(g, x + lean * 0.4 + 0.008 * u, fork, top, 0.014 * u, 0.009 * u, BARK.brown, 0.09 * u);
    trunk(g, x + lean * 0.4, fork, top - 0.02 * u, 0.012 * u, 0.008 * u, BARK.brown, lean * 0.3);
    // (its rounds: a wide upper row over a narrower lower one)
    const lobes = [[-0.62, 0.42, 0.46 + R() * 0.06], [0.6, 0.44, 0.44 + R() * 0.06], [-1.02, -0.06, 0.52 + R() * 0.08], [1.0, -0.02, 0.5 + R() * 0.08], [0, 0.16, 0.62], [-0.42, -0.4, 0.62 + R() * 0.08], [0.44, -0.44, 0.6 + R() * 0.08], [0.02, -0.66, 0.6 + R() * 0.06]];
    crown(g, x + lean, top - 0.085 * u, r, lobes, c, { u, v, n: 12, half: 0.42 });
  },
  /** A young tree: a thin stem most of its height, and a few leaves at its top. */
  // (its four: a short one, a tall thin one whose leaf stands in two tufts one over the other, a bushy one, one that
  // leans — and none a round on a stick: four of one picture, each a ball on a stem, were lollipops, the twelfth check)
  sapling(g, x, y, u, v) {
    const R = stream(12, v), r = [0.05, 0.042, 0.06, 0.048][v] * u, cy = y - [0.22, 0.3, 0.17, 0.25][v] * u, lean = [0.008, -0.012, 0.004, 0.034][v] * u, c = v % 2 ? GREEN.elm : GREEN.oak;
    foot(g, x, y, u, 0.08, 0.28);
    trunk(g, x, y, cy, 0.008 * u, 0.005 * u, BARK.brown, lean);
    // (its leaf no lighter than an oak's or an elm's: a young tree stands at the rim of every wood, a dark one too)
    // (its leaf: a few small masses up its stem, unlike on its two sides — a tuft lower down on the taller ones)
    const leaf = [
      [[0.7, 0.5, 0.5], [-0.8, 0.2, 0.56], [0.2, -0.5, 0.7]],
      [[0.6, 0.3, 0.5], [-0.5, -0.3, 0.6], [0.1, -1.0, 0.56]],
      [[0.9, 0.5, 0.56], [-0.9, 0.4, 0.6], [0.3, -0.1, 0.7], [-0.3, -0.5, 0.66], [0.2, -0.9, 0.5]],
      [[0.8, 0.3, 0.5], [-0.4, 0.1, 0.56], [0.5, -0.6, 0.62]],
    ][v];
    if (v === 1) crown(g, x + lean * 0.5 - 0.03 * u, cy + 0.11 * u, r * 0.8, [[0, 0, 0.8], [-0.8, 0.3, 0.5]], c, { u, v: v + 4, n: 13, half: 9 });
    crown(g, x + lean, cy - r * 0.2, r, leaf, c, { u, v, n: 13, half: 9 });
  },
  // ---- bushes
  /**
   * A thicket: bushes grown into one another — a clump with a back and a front, its rounds unlike in size, its
   * highest mass off its middle, a spray or two arching out of it. Its four are four shapes: a mound, a long one high
   * at one end, a large one with a lesser clump off it, a broad low one. (Three or four rounds of one size side by
   * side were drawn before: a length of hedge, the seventh check.)
   */
  thicket(g, x, y, u, v) {
    const R = stream(14, v), side = v % 2 ? 1 : -1;
    foot(g, x, y, u, 0.3, 0.36);
    // (each bush: how far to the side of the clump's foot, how far behind (−) or before (+) it, how large — units of
    // u. One large mass behind, lesser ones before it and to its sides, a third and a fifth of its size: bushes of
    // nearly one size, set a pixel or two behind one another, were still a short row of three or four round bushes
    // on the map, and two of the four shapes were long and low — the twelfth check)
    const shape = [
      [[0, -0.05, 0.1], [-0.115, 0, 0.068], [0.105, 0.012, 0.058], [-0.02, 0.04, 0.044]],
      [[-0.04, -0.045, 0.105], [0.105, -0.01, 0.072], [0.02, 0.036, 0.052]],
      [[0.05, -0.05, 0.098], [-0.085, -0.018, 0.082], [0.135, 0.02, 0.048], [-0.02, 0.042, 0.048]],
      [[0, -0.04, 0.102], [0.12, 0.006, 0.064], [-0.12, 0.012, 0.058]],
    ][v];
    const at = shape.map(([dx, dy, r], i) => [x + side * dx * u + (R() - 0.5) * 0.012 * u, y + dy * u, r * u * (0.96 + R() * 0.08), i]).sort((p, q) => p[1] - q[1]);
    for (const [bx, by, r, i] of at) bush(g, bx, by, r, i % 3 === 1 ? GREEN.bramble : GREEN.thicket, R, { u, v: v + i, n: 14 });
    // its sprays: stems that arch out of its top and its sides, a leaf or two on each — at every size the map shows
    // it at: its outline is ragged, not three rounds
    if (g.stroke && u >= 12) {
      const [tx, ty, tr] = at.reduce((best, b) => (b[2] > best[2] ? b : best), at[0]);
      g.save(); g.lineCap = 'round';
      // (short ones: as long as a third of the clump's height they stood up out of it like feelers — seen on the
      // bench, 2026-11-20)
      for (let i = 0; i < 5; i++) {
        const dir = i % 2 ? -side : side, sx = tx + dir * tr * (0.1 + R() * 0.7), sy = ty - tr * (1.3 + R() * 0.5), len = (0.03 + R() * 0.03) * u, ex = sx + dir * len * (0.7 + R() * 0.4), ey = sy - len * (0.1 + R() * 0.4);
        g.strokeStyle = GREEN.bramble.shade; g.lineWidth = Math.max(0.7, 0.009 * u);
        g.beginPath(); g.moveTo(sx, sy + tr * 0.3); g.quadraticCurveTo(sx + dir * len * 0.2, ey - len * 0.3, ex, ey); g.stroke();
        if (g.ellipse) for (const k of [0.55, 1]) { g.fillStyle = k === 1 ? GREEN.thicket.lit : GREEN.thicket.mid; g.beginPath(); g.ellipse(lerp(sx, ex, k), lerp(sy, ey, k) - (k < 1 ? len * 0.16 : 0), Math.max(1, 0.017 * u), Math.max(0.7, 0.01 * u), dir * 0.5, 0, Math.PI * 2); g.fill(); }
      }
      g.restore();
    }
  },
  /** Gorse: a low dark bush in yellow flower. */
  gorse(g, x, y, u, v) {
    const R = stream(15, v);
    foot(g, x, y, u, 0.22, 0.36);
    // (its four are four shapes, none a row: three rounds of one size side by side were a length of hedge, as the
    // thicket's were — each bush: how far to the side, how far behind (−) or before (+), how large, units of u)
    const shape = [
      [[-0.07, -0.012, 0.064], [0.06, 0.004, 0.074], [0, -0.034, 0.054]],
      [[0.09, -0.008, 0.056], [-0.03, -0.022, 0.08], [-0.12, 0.008, 0.048], [0.03, 0.018, 0.046]],
      [[-0.04, -0.016, 0.084], [0.08, 0.006, 0.05]],
      [[0, -0.03, 0.06], [-0.1, -0.004, 0.07], [0.1, 0, 0.062], [0.02, 0.02, 0.048]],
    ][v];
    const at = shape.map(([dx, dy, r]) => [x + dx * u, y + dy * u, r * u]).sort((p, q) => p[1] - q[1]);
    at.forEach(([bx, by, r], i) => bush(g, bx, by, r, GREEN.gorse, R, { u, v: v + i, n: 15 }));
    if (u >= 30 && g.ellipse) for (let i = 0; i < 16; i++) {
      const a = Math.PI * (0.9 + R() * 1.2), d = R() * 0.12 * u, fx = x + Math.cos(a) * d * 1.3, fy = y - 0.05 * u + Math.sin(a) * d * 0.5 - 0.02 * u, fr = Math.max(0.7, 0.008 * u);
      g.fillStyle = i % 3 ? '#e6c64a' : '#f2dc7a'; g.beginPath(); g.ellipse(fx, fy, fr * 1.2, fr, 0, 0, Math.PI * 2); g.fill();
    }
  },
  /**
   * The scrub of the plain: a low grey-green bush, living, a few sprigs standing out of it. (Bare brown twigs through
   * an ochre bush were drawn first: a heap of brushwood, the fourth check — or a fire gone out.)
   */
  scrub(g, x, y, u, v) {
    const R = stream(16, v);
    foot(g, x, y, u, 0.2, 0.3);
    // (four shapes, none a row of three alike: at the distance the page opens at such a row was grey pebbles)
    const shape = [
      [[-0.07, 0, 0.05], [0.062, -0.004, 0.058], [-0.006, -0.022, 0.044]],
      [[0.03, -0.02, 0.066], [-0.09, -0.002, 0.046], [0.11, 0.008, 0.04]],
      [[-0.05, -0.012, 0.062], [0.05, 0.01, 0.046], [0.13, -0.006, 0.036], [-0.13, 0.012, 0.034]],
      [[0.01, -0.016, 0.07], [-0.08, 0.012, 0.042]],
    ][v];
    const at = shape.map(([dx, dy, r]) => [x + dx * u, y + dy * u, r * u]).sort((p, q) => p[1] - q[1]);
    at.forEach(([bx, by, r], i) => bush(g, bx, by, r, GREEN.scrub, R, { u, v: v + i, n: 16 }));
    if (g.stroke && u >= 26) {
      g.save(); g.lineCap = 'round'; g.lineWidth = Math.max(0.6, 0.008 * u);
      for (let i = 0; i < 5; i++) { const sx = x + (R() - 0.5) * 0.2 * u, a = (R() - 0.5) * 0.7, len = (0.035 + R() * 0.03) * u, sy = y - (0.07 + R() * 0.025) * u; g.strokeStyle = i % 2 ? GREEN.scrub.lit : GREEN.scrub.mid; g.beginPath(); g.moveTo(sx, sy); g.lineTo(sx + Math.sin(a) * len, sy - Math.cos(a) * len); g.stroke(); }
      g.restore();
    }
  },
  // ---- rock
  crag(g, x, y, u, v) { outcrop(g, x, y, u, v, STONE, 17, BLADES.green, 0.4); },
  sandcrag(g, x, y, u, v) { outcrop(g, x, y, u, v, SANDSTONE, 18, BLADES.dry, 0); },
  /**
   * A boulder, half sunk in the ground. Its four: one by itself; one and a lesser one beside it; one split in two,
   * the dark of the cleft between its halves; a low broad one with a stone or two before it. (One stone, or one and a
   * lesser one, four times: "nearly one picture", the seventh check.)
   */
  boulder(g, x, y, u, v) {
    const R = stream(19, v), side = v % 2 ? 1 : -1;
    // (large enough to be seen from the distance the page opens at: a third smaller, the four were "four
    // near-identical tiny stones" there — the twelfth check)
    const w = [0.112, 0.096, 0.094, 0.14][v] * u;
    foot(g, x, y, u, 0.14 + w / u, 0.4);
    if (v === 0) lump(g, x, y, w, w * (0.76 + R() * 0.12), STONE, R, u, 0.5);
    else if (v === 1) { lump(g, x + side * (w + 0.03 * u), y - 0.004 * u, w * (0.5 + R() * 0.14), w * (0.34 + R() * 0.14), STONE, R, u, 0.4); lump(g, x - side * 0.02 * u, y, w, w * (0.6 + R() * 0.2), STONE, R, u, 0.5); }
    else if (v === 2) {
      // two halves of one stone, leaning apart: the greater, the lesser, and the dark between them
      lump(g, x - side * w * 0.62, y, w * 0.78, w * (0.74 + R() * 0.1), STONE, R, u, 0.4);
      lump(g, x + side * w * 0.66, y + 0.004 * u, w * 0.6, w * (0.56 + R() * 0.1), STONE, R, u, 0.3);
      poly(g, [[x - side * w * 0.02, y - w * 0.5], [x + side * w * 0.14, y - w * 0.38], [x + side * w * 0.1, y + 0.004 * u], [x - side * w * 0.04, y + 0.004 * u]], tint(STONE.deep, 0.62));
    } else {
      lump(g, x, y, w, w * (0.4 + R() * 0.08), STONE, R, u, 0.6);
      lump(g, x - side * w * 0.9, y + 0.012 * u, w * 0.3, w * 0.2, STONE, R, u, 0);
      lump(g, x + side * w * 0.5, y + 0.018 * u, w * 0.22, w * 0.15, STONE, R, u, 0);
    }
    grass(g, x, y + (v === 3 ? 0.02 * u : 0), u, w * 1.5, R, BLADES.green, 5);
  },
  // ---- at a shore
  /**
   * Reeds: a stand of stems in the shallows, some with their dark heads; the water's line light at their feet. (On a
   * dark disc, as they were first drawn, a stand was a token set on the lake: a marker.)
   */
  reeds(g, x, y, u, v) {
    const R = stream(20, v), n = 8 + Math.floor(R() * 5);
    if (!g.stroke) return;
    g.save(); g.lineCap = 'round';
    // their reflections: short darker strokes under the water's line
    g.strokeStyle = 'rgba(26,52,50,.2)'; g.lineWidth = Math.max(0.6, 0.014 * u);
    for (let i = 0; i < 5; i++) { const rx = x + (i / 4 - 0.5) * 0.2 * u + (R() - 0.5) * 0.03 * u; g.beginPath(); g.moveTo(rx, y + 0.008 * u); g.lineTo(rx + (R() - 0.5) * 0.01 * u, y + (0.03 + R() * 0.025) * u); g.stroke(); }
    const tips = [];
    for (let i = 0; i < n; i++) {
      const bx = x + (R() - 0.5) * 0.24 * u, h = (0.2 + R() * 0.2) * u, lean = (R() - 0.5) * 0.12 * u + (bx - x) * 0.3;
      g.strokeStyle = ['#7d8f45', '#93a358', '#5e7236', '#869a4c'][Math.floor(R() * 4)]; g.lineWidth = Math.max(0.6, 0.012 * u) * (0.8 + R() * 0.6);
      g.beginPath(); g.moveTo(bx, y + R() * 0.008 * u); g.quadraticCurveTo(bx + lean * 0.25, y - h * 0.6, bx + lean, y - h); g.stroke();
      tips.push([bx + lean, y - h, h]);
    }
    // a leaf or two bent over
    for (let i = 0; i < 2; i++) { const bx = x + (R() - 0.5) * 0.2 * u, h = (0.16 + R() * 0.08) * u, d = (i ? 1 : -1) * (0.08 + R() * 0.05) * u; g.strokeStyle = '#6c8040'; g.lineWidth = Math.max(0.6, 0.011 * u); g.beginPath(); g.moveTo(bx, y); g.quadraticCurveTo(bx + d * 0.3, y - h * 1.2, bx + d, y - h * 0.62); g.stroke(); }
    // the water's line at their feet: two short lights
    g.strokeStyle = 'rgba(220,238,232,.4)'; g.lineWidth = Math.max(0.6, 0.008 * u);
    for (const k of [-0.6, 0.5]) { const lx = x + k * 0.12 * u; g.beginPath(); g.moveTo(lx - 0.035 * u, y + 0.006 * u); g.lineTo(lx + 0.035 * u, y + 0.006 * u); g.stroke(); }
    g.restore();
    // the heads: on the taller stems
    if (g.ellipse) tips.sort((a, b) => b[2] - a[2]).slice(0, 3 + (v % 2)).forEach(([tx, ty]) => {
      const rx = Math.max(0.8, 0.012 * u), ry = Math.max(1.6, 0.034 * u);
      g.fillStyle = '#4f361f'; g.beginPath(); g.ellipse(tx, ty + ry * 0.9, rx, ry, 0, 0, Math.PI * 2); g.fill();
      g.fillStyle = 'rgba(150,110,66,.7)'; g.beginPath(); g.ellipse(tx - rx * 0.35, ty + ry * 0.8, rx * 0.4, ry * 0.7, 0, 0, Math.PI * 2); g.fill();
    });
  },
};
/**
 * One stone lying in the ground, its foot's middle at (x, y): `w` half as wide, `h` high. A lump, not a block: its
 * outline a handful of points about the upper half of a round, each its own distance out, joined by curves; lit from
 * the upper left, a darker facet down its right, a bed of the rock across it. No two alike: `R` is its own stream.
 * `moss`: how often moss grows on its top.
 */
function lump(g, x, y, w, h, pal, R, u, moss = 0) {
  const m = 6, pts = [];
  for (let i = 0; i <= m; i++) {
    const a = Math.PI + (i / m) * Math.PI, k = i === 0 || i === m ? 1 : 0.8 + R() * 0.3;
    pts.push([x + Math.cos(a) * w * (i === 0 || i === m ? 1 : 0.82 + R() * 0.22), y + Math.sin(a) * h * k]);
  }
  const path = () => {
    g.beginPath(); g.moveTo(pts[0][0], pts[0][1]);
    for (let i = 1; i < pts.length - 1; i++) { const nx = (pts[i][0] + pts[i + 1][0]) / 2, ny = (pts[i][1] + pts[i + 1][1]) / 2; g.quadraticCurveTo(pts[i][0], pts[i][1], nx, ny); }
    g.lineTo(pts[m][0], pts[m][1]); g.quadraticCurveTo(x, y + h * 0.16, pts[0][0], pts[0][1]); g.closePath();
  };
  path(); g.fillStyle = grade(g, x - w, y - h, x + w * 0.7, y, [[0, pal.top], [0.3, pal.lit], [0.68, pal.mid], [1, pal.shade]]); g.fill();
  // its shaded facet: from a point of its top down to its foot on the right
  const k = 3 + Math.floor(R() * 2), top = pts[k];
  g.beginPath(); g.moveTo(top[0], top[1]);
  for (let i = k + 1; i < pts.length - 1; i++) { const nx = (pts[i][0] + pts[i + 1][0]) / 2, ny = (pts[i][1] + pts[i + 1][1]) / 2; g.quadraticCurveTo(pts[i][0], pts[i][1], nx, ny); }
  g.lineTo(pts[m][0], pts[m][1]); g.lineTo(x + w * (0.1 + R() * 0.3), y + h * 0.06); g.closePath();
  g.fillStyle = tint(pal.deep, 0.5); g.fill();
  // the light on its top; a bed across its lit face (a slanting crack, not a level course)
  poly(g, [pts[1], pts[2], pts[3], [lerp(pts[3][0], x, 0.4), lerp(pts[3][1], y, 0.3)], [lerp(pts[1][0], x, 0.3), lerp(pts[1][1], y, 0.2)]], tint(pal.top, 0.46));
  if (g.stroke && w >= 4) { g.strokeStyle = tint(pal.deep, 0.34); g.lineWidth = Math.max(0.5, w * 0.03); g.beginPath(); g.moveTo(x - w * (0.7 + R() * 0.2), y - h * (0.2 + R() * 0.2)); g.lineTo(x + w * (0.02 + R() * 0.2), y - h * (0.34 + R() * 0.3)); g.stroke(); }
  if (g.ellipse && R() < moss) { g.fillStyle = tint(TURF.mid, 0.5); g.beginPath(); g.ellipse(lerp(pts[2][0], pts[3][0], 0.5), lerp(pts[2][1], pts[3][1], 0.5) + h * 0.08, w * 0.3, h * 0.1, -0.3, 0, Math.PI * 2); g.fill(); }
}
/** The grass that grows up a thing's foot at (x, y): `n` short blades across `span` px, in the ground's own colours. */
function grass(g, x, y, u, span, R, cols, n) {
  if (!g.stroke || u < 22) return;
  g.save(); g.lineCap = 'round';
  for (let i = 0; i < n; i++) {
    const bx = x + ((i + R()) / n - 0.5) * 2 * span, hgt = (0.022 + R() * 0.03) * u, lean = (R() - 0.5) * 0.02 * u;
    g.strokeStyle = cols[i % cols.length]; g.lineWidth = Math.max(0.6, 0.007 * u);
    g.beginPath(); g.moveTo(bx, y + 0.004 * u); g.lineTo(bx + lean, y - hgt); g.stroke();
  }
  g.restore();
}
/**
 * One bed of rock that dips into the ground: it comes out of the turf at its low end, its back rises at a low slant
 * to a crest `h` high and breaks off there in a short steep face — toward `dip` (1: to the right, −1: to the left).
 * Three planes, lit from the upper left: its back the lightest (it looks up at the sky), its flank toward the eye in
 * half shade with the rock's beds running across it as its back does, its face in the light or turned from it.
 * (x, y): the middle of its foot; `w`: half its length (px). `R`: its own numbers.
 */
function slab(g, x, y, w, h, dip, pal, R, u, moss) {
  const L = [x - dip * w, y], C = [x + dip * w * (0.3 + R() * 0.2), y - h], T = [x + dip * w * (0.84 + R() * 0.16), y + h * 0.04];
  /** How far its far edge lies behind its near one, as the eye sees it. */
  const d = w * 0.3;
  // the near edge of its back, from the low end to the crest: it rises in steps, where one bed ends on the next —
  // a straight run from end to crest was a ramp, a lean-to
  const m = 4, near = [L];
  for (let i = 1; i < m; i++) { const k = i / m, step = i % 2 ? 0.1 : -0.06; near.push([lerp(L[0], C[0], k) + (R() - 0.5) * 0.1 * w, lerp(L[1], C[1], Math.min(1, Math.pow(k, 0.8) + step + (R() - 0.5) * 0.08))]); }
  near.push(C);
  // (the crest is blunt: a second point a little down its face)
  const C1 = [C[0] + dip * w * (0.1 + R() * 0.08), C[1] + h * (0.06 + R() * 0.1)];
  const far = near.map(([px, py], i) => [px + dip * w * 0.05 * (i / m), py - d * Math.min(1, (i / m) * 1.25)]);
  const C2 = far[m], B = [lerp(C1[0], T[0], 0.46 + R() * 0.2) + dip * w * 0.05, lerp(C1[1], T[1], 0.4 + R() * 0.2)], T2 = [T[0] + dip * w * 0.04, T[1] - d * 0.8];
  /** A closed outline through `pts`, its corners rounded as weather rounds a rock's (`k`: how far toward the corner a curve runs before it turns). */
  const round = (pts) => {
    const n = pts.length, mid = i => [(pts[i % n][0] + pts[(i + 1) % n][0]) / 2, (pts[i % n][1] + pts[(i + 1) % n][1]) / 2];
    g.beginPath();
    if (!g.quadraticCurveTo) { pts.forEach(([px, py], i) => (i ? g.lineTo(px, py) : g.moveTo(px, py))); g.closePath(); return; }
    const m0 = mid(n - 1); g.moveTo(m0[0], m0[1]);
    for (let i = 0; i < n; i++) { const q = mid(i); g.quadraticCurveTo(pts[i][0], pts[i][1], q[0], q[1]); }
    g.closePath();
  };
  // its flank, toward the eye
  round([...near, C1, B, T, [x + dip * w * 0.2, y + h * 0.16], [x - dip * w * 0.5, y + h * 0.12]]);
  g.fillStyle = grade(g, 0, y - h, 0, y + h * 0.1, [[0, pal.mid], [0.62, pal.shade], [1, pal.deep]]); g.fill();
  // (the flank is not one flat face: a joint runs down it from the back, and the rock beyond the joint — toward the
  // face — stands a little in its own shade)
  { const p = near[2], foot = [lerp(p[0], T[0], 0.3), y + h * 0.1]; poly(g, [p, C, C1, B, [lerp(B[0], T[0], 0.5), lerp(B[1], T[1], 0.5)], foot], tint(pal.deep, 0.22)); }
  // the beds across it: each runs from the ground up to the face, as the back does
  if (g.stroke && w >= 5) {
    g.save(); g.lineCap = 'round'; g.lineWidth = Math.max(0.5, w * 0.022); g.strokeStyle = tint(pal.deep, 0.34);
    for (const s0 of [0.36, 0.62, 0.84]) { const s = s0 + (R() - 0.5) * 0.08, a = [lerp(L[0], T[0], s), lerp(L[1], T[1], s)], b = [lerp(C1[0], T[0], s), lerp(C1[1], T[1], s)]; g.beginPath(); g.moveTo(lerp(a[0], b[0], 0.12), lerp(a[1], b[1], 0.12)); g.lineTo(lerp(a[0], b[0], 0.9), lerp(a[1], b[1], 0.9)); g.stroke(); }
    g.restore();
  }
  // its face: where the beds break off
  poly(g, [C, C2, T2, T, B, C1], dip > 0 ? grade(g, C[0], C[1], T2[0], T[1], [[0, pal.shade], [1, pal.deep]]) : grade(g, T2[0], T[1], C[0], C[1], [[0, pal.top], [0.5, pal.lit], [1, pal.mid]]));
  // its back: the lightest plane
  round([...near, ...far.slice(1).reverse()]);
  g.fillStyle = grade(g, C2[0], C2[1], L[0], L[1], [[0, pal.top], [0.55, pal.lit], [1, pal.mid]]); g.fill();
  // (the dark of a step, where one bed ends on the next)
  { const p = near[1], q = far[1]; poly(g, [[p[0], p[1]], [lerp(p[0], q[0], 0.9), lerp(p[1], q[1], 0.9)], [lerp(p[0], q[0], 0.9) - dip * w * 0.07, lerp(p[1], q[1], 0.9) + h * 0.04], [p[0] - dip * w * 0.06, p[1] + h * 0.06]], tint(pal.deep, 0.3)); }
  if (g.ellipse && R() < moss) { const p = near[2], q = far[2]; g.fillStyle = tint(TURF.mid, 0.5); g.beginPath(); g.ellipse((p[0] + q[0]) / 2 - dip * w * 0.1, (p[1] + q[1]) / 2, w * 0.18, Math.max(0.6, d * 0.14), -dip * 0.3, 0, Math.PI * 2); g.fill(); }
}
/**
 * An outcrop: the ground's own rock breaking its surface in beds that all dip one way — the largest off the middle,
 * lesser ones behind and before it —, a few fallen stones at the foot of their faces, the grass of the ground it
 * lies in grown up its low end (`blades`: that ground's colours). All low: wider than tall, nothing upright, nothing
 * squared, nothing standing on anything. (Lumps were drawn before, a large one among lesser: where the large one
 * stood over the small it was "a stone table" — a dolmen, a mushroom —, the seventh check. And first of all blocks
 * with flat tops on a pad of green turf: dressed stone, standing stones, a quarry's marker, the fourth check.)
 */
function outcrop(g, x, y, u, v, pal, n0, blades, moss) {
  const R = stream(n0, v), dip = v % 2 ? 1 : -1;
  foot(g, x, y, u, 0.36, 0.4);
  // (each bed: how far toward the dip of the outcrop's foot, how far behind (−) or before (+) it, half its length,
  // how high against that — units of u)
  // (ledges, one behind another: the one at the back short and the highest, a longer and lower one before it, a
  // lesser one before that — the outcrop steps up toward its back. One long bed that was the highest by far, with
  // lesser ones at its ends, was "one clean ridge: a ridge tent, an upturned boat" — the twelfth check. And none
  // longer than a third of a hex radius to either side: half as long again, an outcrop pressed on the lanes)
  const beds = [
    [[0.06, -0.03, 0.12, 0.64], [-0.03, 0, 0.17, 0.36], [0.12, 0.022, 0.07, 0.4]],
    [[0.02, -0.028, 0.14, 0.5], [-0.08, 0.002, 0.15, 0.3], [0.08, 0.024, 0.085, 0.34], [-0.19, 0.016, 0.045, 0.4]],
    [[0.08, -0.026, 0.105, 0.68], [0, 0, 0.16, 0.4], [-0.15, 0.018, 0.05, 0.42]],
    [[-0.09, -0.022, 0.115, 0.42], [0.06, -0.006, 0.145, 0.34], [-0.02, 0.022, 0.095, 0.3]],
  ][v];
  for (const [dx, dy, w, k] of [...beds].sort((a, b) => a[1] - b[1])) slab(g, x + dip * dx * u, y + dy * u, w * u, w * u * k * (0.92 + R() * 0.16), dip, pal, R, u, moss);
  // what has fallen from the faces: small stones before them
  if (u >= 26) for (let i = 0; i < 3 + (v % 2); i++) { const pw = (0.012 + R() * 0.012) * u; lump(g, x + dip * (0.06 + R() * 0.2) * u, y + (0.026 + R() * 0.02) * u, pw, pw * (0.5 + R() * 0.3), pal, R, u, 0); }
  grass(g, x - dip * 0.12 * u, y + 0.008 * u, u, 0.18 * u, R, blades, 8);
}

/** The boxes the pictures need about their feet (units of u, as map/relief.mjs RELIEF.tree). */
const BOX = Object.freeze({
  tree: Object.freeze({ left: 0.3, right: 0.3, top: 0.78, bottom: 0.1 }),
  tall: Object.freeze({ left: 0.24, right: 0.24, top: 0.9, bottom: 0.1 }),
  wide: Object.freeze({ left: 0.46, right: 0.46, top: 0.72, bottom: 0.14 }),
  pine: Object.freeze({ left: 0.36, right: 0.36, top: 0.92, bottom: 0.1 }),
  low: Object.freeze({ left: 0.4, right: 0.4, top: 0.4, bottom: 0.14 }),
  rock: Object.freeze({ left: 0.46, right: 0.46, top: 0.34, bottom: 0.17 }),
  reed: Object.freeze({ left: 0.3, right: 0.3, top: 0.5, bottom: 0.1 }),
});
const BOX_OF = Object.freeze({ spruce: 'tall', silverfir: 'tree', pine: 'pine', oak: 'wide', beech: 'tree', birch: 'tree', poplar: 'tall', willow: 'wide', elm: 'wide', thorn: 'tree', sapling: 'tree', juniper: 'low', thicket: 'low', gorse: 'low', scrub: 'low', crag: 'rock', sandcrag: 'rock', boulder: 'low', reeds: 'reed' });
/** The kinds that are trees: one of them at most stands on a tile of open land (two were a grove: another terrain). */
export const TREES = Object.freeze(['spruce', 'silverfir', 'pine', 'oak', 'beech', 'birch', 'poplar', 'willow', 'elm', 'thorn']);
/** The kinds, in the order of a bench's rows. */
export const FLORA = Object.freeze(Object.keys(BOX_OF));
/**
 * Paint one of the kinds with its foot at (x, y): `u` the hex radius of its own scale (a tree of a wood is drawn at
 * about 0.86 of the board's), `variant` 0 … FLORA_VARIANTS − 1.
 */
export function paintFlora(g, x, y, u, { kind = 'oak', variant = 0 } = {}) {
  const paint = PAINT[kind];
  if (!paint || !g?.save || !(u > 0)) return false;
  const v = ((variant % FLORA_VARIANTS) + FLORA_VARIANTS) % FLORA_VARIANTS;
  g.save(); g.lineJoin = 'round'; g.lineCap = 'round';
  paint(g, x, y, u, v);
  g.restore();
  return true;
}
/** What `map/relief.mjs setReliefKinds` is given: every kind's painter, box and number of variants. */
export const FLORA_KINDS = Object.freeze(Object.fromEntries(FLORA.map(kind => [kind, Object.freeze({ paint: (g, x, y, u, o) => paintFlora(g, x, y, u, { kind, variant: o?.variant ?? 0 }), box: BOX[BOX_OF[kind]], variants: FLORA_VARIANTS })])));

// ------------------------------------------------------------------ where they stand: a wood
const EDGE_DIRS = [[0, -1], [-1, 0], [-1, 1], [0, 1], [1, 0], [1, -1]];
/** The six ways out of a hex as unit vectors on the board before its flattening (the order of EDGE_DIRS), and how far its edge lies from its middle (hex radii). */
const AWAY = Object.freeze(EDGE_DIRS.map(([dq, dr]) => { const x = Math.sqrt(3) * (dq + dr / 2), y = 1.5 * dr, d = Math.hypot(x, y); return Object.freeze([x / d, y / d]); }));
const APOTHEM = Math.sqrt(3) / 2;
/**
 * The stands: what a wood is made of. Each is one kind of wood — `mix`: of which kinds its trees are, `[kind, share]`,
 * the first the most by far: three trees in five of it, or the spruce and the fir together in the first —, and
 * `open`: what share of the wood's places it leaves empty (a wood of pines or of birches is an airy one: its floor
 * shows between its stems). 'silverfir' is this file's fir; the relief's own 'fir' is in no stand any more.
 *
 * The order is the order of the stands across the country, and it runs from the darkest wood to the lightest: spruce
 * and fir (green spires, a broader and darker cone among them), pine (green crowns on red-brown stems), oak (broad
 * green crowns) — these three about as light as one another since 2026-11-20 —, beech, birch (a light green on
 * white stems).
 *
 * A wood is still a wood of several trees: two trees in five of a stand are other kinds — other shapes: a round crown
 * among spires, a column among crowns —, taken from the stands next to it in the order, none much lighter than the
 * stand's own (light crowns among dark ones were "tennis balls", the fourth check).
 *
 * What a stand was before, and what each did:
 *  - a list of conifers and a list of crowns, every tree keeping the class the map had given it. The map gives a wood
 *    between a third and three quarters of conifers by its tile's own number, so a "spruce wood" was two thirds birch
 *    on one tile and a "birch wood" half conifers on the next: six stands on paper and one wood in the picture — "the
 *    woods cannot be told apart", the fifth, the sixth and the seventh check;
 *  - then four trees in five of one kind, six stands: woods that could be told apart, and of which each had lost its
 *    variety — "before, four kinds of tree in these two woods; now two" —, a wood of spruces that was "a field of
 *    identical teal spikes, evenly spaced: a plantation", stands that sat "as five hard bands", and a stand of firs
 *    that nobody could tell from the stand of spruces beside it: the twelfth check. The fir's stand is the spruce's
 *    now (five stands), and the stands grow into one another over a wider band.
 */
// (the relief's own round crown — 'leaf' — is in no stand: three checks in a row read it as a cabbage. Nor is its
// fir, since the seventeenth: below.)
export const STANDS = Object.freeze([
  // (no oak among the spruces: its crown is a fifth lighter than a spire, and a light round among dark spires was
  // the tennis ball of the fourth check again — seen on the bench, 2026-11-20; the round crown of a wood of
  // spruces is the thorn's, as dark as a pine. And no pine among the birches, for the same reason the other way
  // round: a dark flat crown over a wood of light ones stood on it like a lid)
  // (after the thirteenth check: fewer of the map's dark firs among the spruces — the wood was still darker than
  // before the feature —; a few conifers among the oaks and the beeches — the one wood all spires and the other all
  // round crowns were "two terrain kinds" —; and no poplar in any stand: a column over the crowns of a wood was "a
  // thin spike above the canopy", a clipped tree. It stands at the water only)
  // (on the owner's word of 2026-11-20 — the conifers' wood lighter —: about one tree in sixteen of it is the map's
  // dark fir, where it was one in five; the others of those are spruces. At one in ten the sample world's north
  // wood still had twelve firs among its sixty-five trees — a wood's trees are few, and the dark ones are what is
  // counted)
  // (and after the seventeenth check, the same day and on the owner's word again: the map's own dark fir is in no
  // stand. Where it stood stands this file's fir — `silverfir`, the spruce's green a step darker —, and more of
  // them among the spruces than the map's firs had been at the last: one tree in five, each half as broad again
  // as a spruce — the wood of slim spires alone "reads young and thin". The wood's pines and thorns are the trees
  // they were: the firs took their places from the spruces' share. Counted in the photographs, the sample world's
  // north wood is as light with them as it was without: 107 of 255 on average against 108, and fewer of its pixels
  // are dark — the map's blue-black cones were what was dark in it)
  Object.freeze({ name: 'spruce', open: 0.06, mix: Object.freeze([['spruce', 0.5], ['silverfir', 0.2], ['pine', 0.15], ['thorn', 0.15]]) }),
  Object.freeze({ name: 'pine', open: 0.2, mix: Object.freeze([['pine', 0.6], ['oak', 0.12], ['silverfir', 0.1], ['elm', 0.1], ['thorn', 0.08]]) }),
  Object.freeze({ name: 'oak', open: 0.1, mix: Object.freeze([['oak', 0.56], ['elm', 0.13], ['beech', 0.11], ['thorn', 0.08], ['pine', 0.07], ['silverfir', 0.05]]) }),
  Object.freeze({ name: 'beech', open: 0.05, mix: Object.freeze([['beech', 0.6], ['oak', 0.14], ['birch', 0.1], ['elm', 0.08], ['pine', 0.08]]) }),
  Object.freeze({ name: 'birch', open: 0.14, mix: Object.freeze([['birch', 0.6], ['beech', 0.16], ['oak', 0.12], ['elm', 0.12]]) }),
]);
/** How a kind's size stands to the relief's own tree of the same place. */
const SIZE = Object.freeze({ spruce: 1, silverfir: 1, pine: 1, oak: 1, beech: 1.02, birch: 0.96, poplar: 1, willow: 1, elm: 1, thorn: 0.9, sapling: 0.9, juniper: 1, thicket: 0.92, gorse: 0.86, scrub: 0.86, crag: 0.92, sandcrag: 0.9, boulder: 1, reeds: 0.95 });
/** How fast the stands change across the country (noise px a world px): a stand is a few hexes across. */
export const STAND_PACE = 0.085;
/**
 * Where one stand ends and the next begins: how far a tree may choose off its own place in the order of the stands
 * (a share of the whole order) — two stands grow into one another over a band about a hex wide, they do not meet at
 * a line. (Over a band a third as wide, a stand "flipped to the next within a fifth of a tile": the twelfth check.)
 */
export const STAND_BLEND = 0.13;
/**
 * A wood's trees are not set out in rows: how far each stands off the place the map gave it (hex radii, either way:
 * `off` to its side, `up` behind or before it), what share of them are old — a little larger than the rest —, and
 * how much larger. (The map sets a wood's trees in seven rows, each place pushed about a little. Under round crowns
 * of many sizes that is not seen; narrow spires of one size on those places were "evenly spaced: a palisade, a
 * forestry plantation" — the twelfth check. Farther behind or before than to the side: the rows lie a quarter of a
 * hex radius apart, and moved a fifth of that either way they still showed as stripes across a wide wood — seen on
 * the bench, 2026-11-20.)
 */
export const WOOD_LOOSE = Object.freeze({ off: 0.055, up: 0.09, old: 0.12, larger: 1.1 });
/**
 * What the land beside a wood does to it: under a mountain a wood turns to conifers (`mountain`: by how much of the
 * way a tree at the mountain's own edge is drawn toward the dark end of the order — the conifers are its first two
 * fifths); a tree at the far side of the tile is the tree it would be without the mountain, so the wood changes
 * across the tile and not at its edge. (By the dry plain a wood turned to pine and oak, as long as a stand was its
 * tile's: said tree by tree it gave a wood of spruces three pines at its rim — seen in the photographs, 2026-11-20;
 * taken out.)
 */
export const STAND_NEAR = Object.freeze({ mountain: 0.72 });
/** A wood's rim toward open land: how deep the band is in which it thins (hex radii from the edge), what share of that band's trees are missing, what share of the trees near it are young, how often each of an edge's three places carries a bush or a young tree. */
export const WOOD_RIM = Object.freeze({ band: 0.2, gone: 0.36, young: 0.34, fringe: 0.56 });
/** What share of a wood's trees are young (smaller) anywhere in it. */
export const WOOD_YOUNG = 0.18;
/**
 * How many firs — the broad, darker cones — one tile of a wood has at the most: a further one is the stand's own
 * tree. (A stand says what share of its trees are firs, and a tile has some twenty-five trees: chance gives a tile
 * now and then twice its share. As long as the firs were the map's own blue-black ones, six of them on one tile —
 * a tile of the sample world's north wood — were a dark clump in a wood that the owner had asked to be made
 * lighter, 2026-11-20; two a tile were let stand then. This file's fir is a step darker than a spruce and no more:
 * three in ten of a tile's trees may be firs.)
 */
export const WOOD_FIRS = 7;
/** Round a village in a wood: how far before the tile's middle (hex radii, on the board before its flattening) a tree may still stand. */
export const WOOD_FRONT = 0.1;
const pick = (table, k) => { let acc = 0; for (const [name, share] of table) { acc += share; if (k < acc) return name; } return table[table.length - 1][0]; };
/** Where in the order of the stands world point (x, y) lies: 0 (the darkest wood) … 1 (the lightest), the same over a few hexes. */
export const standValue = (x, y) => slowAt(x, y, STAND_PACE, 61, 17);
const standOf = v => STANDS[Math.max(0, Math.min(STANDS.length - 1, Math.floor(v * STANDS.length)))];
/** The stand of the wood at world point (x, y). */
export const standAt = (x, y) => standOf(standValue(x, y));
/** A wood's rim toward water: how far inside the edge a tree is the water's (hex radii), how often it is, and how often of those a willow (the rest poplars). */
export const WOOD_WET = Object.freeze({ band: 0.3, share: 0.6, willow: 0.7 });

/**
 * A wood's trees by their kinds (map/sprites.mjs `woodKinds`): `trees` as `map/relief.mjs woodOf` gives them (each
 * keeps its place and its size; which kind of tree it is, the stand at its own place says — a conifer or a crown as
 * the stand is, not as the list had it), `t` the tile, `nameAt(q, r)` the kind of land of a hex. An airy stand
 * leaves some places empty; where the wood meets water its nearest trees are willows; where it meets open land it
 * thins, and a thicket, a sapling or a thorn stands at its rim. The same wood every time.
 * `valueAt(x, y)`: where in the order of the stands a world point lies (a bench says its own).
 */
export function woodKinds(t, trees, { nameAt = () => null, ring = false, valueAt = standValue } = {}) {
  if (!t || !Array.isArray(trees)) return trees;
  const near = EDGE_DIRS.map(([dq, dr]) => nameAt(t.q + dq, t.r + dr));
  const open = near.map(nb => !!nb && nb !== 'forest' && nb !== 'water' && nb !== 'mountain' && nb !== 'cloud');
  // (how near a place on the tile lies to land of one kind: 1 at an edge beyond which it lies, 0 at the edge across)
  const toward = (name, ux, uy) => { let best = 0; AWAY.forEach(([ax, ay], e) => { if (near[e] === name) best = Math.max(best, 1 - (APOTHEM - (ux * ax + uy * ay)) / (2 * APOTHEM)); }); return Math.min(1, best); };
  // (a village in the wood: the map draws the wood first and the village over it, so a tree before the village's
  // middle is under its picture but for its foot — a bare trunk stood out below the palisade, "a trunk with no crown",
  // the fifth check. The wood stands behind such a village and to its sides, not before it)
  // (a village, a camp, a free city: every site that is held carries a picture drawn over the wood)
  const village = ring && (t.state === 1 || t.state === 2 || t.state === 5);
  const out = [];
  let conifers = 0, firs = 0;
  trees.forEach((tr, i) => {
    const K = rng(hash32(t.q * 31 + i, t.r, 223)), a = K(), b = K(), c = K(), d = K(), e2 = K(), f = K(), h = K(), jx = K(), jy = K(), age = K();
    // (where it stands: off the map's own place for it, a little — the map's places are rows)
    const ux = tr.x + (jx - 0.5) * 2 * WOOD_LOOSE.off, uy = tr.y / FLATTEN + (jy - 0.5) * 2 * WOOD_LOOSE.up;
    if (village && uy > WOOD_FRONT) return;
    // (how near the wood's rim toward open land this tree stands, in hex radii: the wood thins there, and its trees
    // are younger — a wood that ends in a wall of full-grown trees along a hex's edge draws the grid)
    let rim = Infinity;
    AWAY.forEach(([ax, ay], e) => { if (open[e]) rim = Math.min(rim, APOTHEM - (ux * ax + uy * ay)); });
    if (!ring && rim < WOOD_RIM.band && c < WOOD_RIM.gone) return;
    // (the stand is the country's at the tree's own place — not its tile's: where two stands meet, the line between
    // them runs through the hexes as it likes, and a tile is no "tile of birch" beside a "tile of spruce": that would
    // be two terrains —, and the ground's beside it: under a mountain a wood turns to conifers)
    let w = valueAt(t.x + ux * RADIUS, t.y + uy * FLATTEN * RADIUS);
    w *= 1 - STAND_NEAR.mountain * toward('mountain', ux, uy);
    const stand = standOf(w + (f - 0.5) * STAND_BLEND);
    if (h < stand.open) return;
    let kind = pick(stand.mix, a);
    // (the firs: a few a tile and no more — `WOOD_FIRS`)
    if (kind === 'silverfir' && ++firs > WOOD_FIRS) kind = stand.name;
    // (a willow where a tree stands at the water)
    if (b < WOOD_WET.share && AWAY.some(([ax, ay], e) => near[e] === 'water' && APOTHEM - (ux * ax + uy * ay) < WOOD_WET.band)) kind = b < WOOD_WET.share * WOOD_WET.willow ? 'willow' : 'poplar';
    const young = d < (rim < WOOD_RIM.band * 1.6 ? WOOD_RIM.young : WOOD_YOUNG), old = !young && age < WOOD_LOOSE.old;
    if (kind === 'silverfir' || kind === 'spruce' || kind === 'pine') conifers++;
    // (an old tree is larger, but no larger than the wood's largest are anyway: no tree stands over a town's tower)
    out.push({ ...tr, x: ux, y: uy * FLATTEN, kind, s: tr.s * (SIZE[kind] ?? 1) * (young ? 0.6 + e2 * 0.16 : old ? Math.max(1, Math.min(WOOD_LOOSE.larger, 1 / tr.s)) : 1), variant: Math.floor(K() * FLORA_VARIANTS) });
  });
  // the rim toward open land: a thicket, a sapling, a thorn — a juniper where the wood is of conifers —, at unlike
  // depths inside the edge (two at one depth along every open edge were a row: the grid again)
  const dark = conifers * 2 > out.length;
  if (!ring) AWAY.forEach(([ax, ay], e) => {
    const nb = near[e];
    if (!nb || nb === 'forest' || nb === 'water' || nb === 'mountain' || nb === 'cloud') return;
    const K = rng(hash32(t.q * 7 + e, t.r * 13 + e, 227));
    // (two places an edge, each anywhere along it and at its own depth; the second not beside the first, and never a
    // second young tree: three small trees at even steps along an edge were a planted row — seen 2026-11-20)
    let first = null;
    for (let j = 0; j < 2; j++) {
      const go = K(), along = (K() - 0.5) * 0.8, d = APOTHEM - 0.05 - K() * 0.2, x = ax * d - ay * along, y = (ay * d + ax * along) * FLATTEN, s = 0.8 + K() * 0.2, which = K(), variant = Math.floor(K() * FLORA_VARIANTS);
      if (go > WOOD_RIM.fringe || (first && Math.abs(along - first.along) < 0.24)) continue;
      let kind = pick(dark ? [['thicket', 0.4], ['juniper', 0.3], ['sapling', 0.3]] : [['thicket', 0.46], ['sapling', 0.24], ['thorn', 0.3]], which);
      if (first && first.kind !== 'thicket' && kind !== 'thicket') kind = 'thicket';
      first ??= { along, kind };
      // (`rim`: it is the rim's own, not one of the wood's trees)
      out.push({ x, y, s, kind, variant, rim: true });
    }
  });
  out.sort((a, b) => a.y - b.y || a.x - b.x);
  return out;
}

// ------------------------------------------------------------------ a wood's floor, by its stand
/**
 * What lies under each kind of tree, as a soft light or dark about its foot (`[rgb, alpha, how wide in hex radii of
 * the tree's own scale]`): a birch stands in sunlit grass, a beech in its own copper leaves, an oak in brown ones, a
 * pine on pale needles and sand, a spruce in a cool dark. The floor is what shows of a stand between its stems and
 * at its rim — the stand's colour from afar as much as its crowns are. No kind named: the map's own floor.
 */
export const FLOOR = Object.freeze({
  birch: Object.freeze(['154,180,88', 0.34, 0.36]),
  poplar: Object.freeze(['138,170,84', 0.24, 0.3]),
  willow: Object.freeze(['132,166,92', 0.22, 0.34]),
  beech: Object.freeze(['150,106,58', 0.32, 0.38]),
  oak: Object.freeze(['118,100,54', 0.24, 0.4]),
  elm: Object.freeze(['118,108,58', 0.18, 0.36]),
  pine: Object.freeze(['174,146,98', 0.32, 0.36]),
  // (moss: a green lighter than the map's own shade under a wood — a cool dark was laid here first, under a wood
  // that was already the darkest thing on the map: the twelfth check. Lighter again with the spruces, 2026-11-20)
  spruce: Object.freeze(['92,128,66', 0.26, 0.34]),
  // (under a fir the spruces' moss: it stands among them)
  silverfir: Object.freeze(['92,128,66', 0.26, 0.34]),
});
/**
 * Lay the floors of the woods of `tiles` through `g` (world px): under each tree what its kind lays (`FLOOR`), then
 * every tree's own shadow once more, to its lower right (the map laid them before the floor; they lie on it).
 * A tile's trees are read from `t.wood`, where the map keeps what `woodKinds` gave it. `muted(t)`: a tile out of
 * sight has a fainter floor. Returns how many floors were laid.
 */
export function woodFloor(g, tiles, { muted = () => false } = {}) {
  if (!g?.arc || !g.scale || !g.createRadialGradient || !tiles?.length) return 0;
  // (one fill a kind and one for the shadows, each a round of radius 1 that is moved and sized to its tree: a wood
  // has some twenty trees a tile, and a fill made anew for every one of them was most of this pass's time)
  const fills = new Map(), floorOf = (kind) => {
    if (!fills.has(kind)) { const [rgb, a] = FLOOR[kind], gr = g.createRadialGradient(0, 0, 0.1, 0, 0, 1); gr.addColorStop(0, `rgba(${rgb},${a})`); gr.addColorStop(0.6, `rgba(${rgb},${(a * 0.5).toFixed(3)})`); gr.addColorStop(1, `rgba(${rgb},0)`); fills.set(kind, gr); }
    return fills.get(kind);
  };
  const shadow = g.createRadialGradient(0, 0, 0.15, 0, 0, 1);
  shadow.addColorStop(0, 'rgba(18,38,20,.36)'); shadow.addColorStop(1, 'rgba(18,38,20,0)');
  let laid = 0;
  g.save();
  for (const t of tiles) {
    if (!t || t.name !== 'forest' || t.cloud || !Array.isArray(t.wood)) continue;
    const own = [];
    g.globalAlpha = muted(t) ? 0.5 : 1;
    for (const tr of t.wood) {
      if (!FLOOR[tr.kind]) continue;
      const rx = FLOOR[tr.kind][2] * tr.s * RADIUS;
      g.save(); g.translate(t.x + tr.x * RADIUS, t.y + tr.y * RADIUS); g.scale(rx, rx * 0.5); g.fillStyle = floorOf(tr.kind); g.beginPath(); g.arc(0, 0, 1, 0, Math.PI * 2); g.fill(); g.restore();
      own.push(tr); laid++;
    }
    // (their shadows, over the floor: as map/relief.mjs paintWoodFloor lays them)
    for (const tr of own) {
      const rx = (CAST[tr.kind] ?? 0.24) * tr.s * RADIUS;
      g.save(); g.translate(t.x + (tr.x + 0.1 * tr.s) * RADIUS, t.y + (tr.y + 0.03 * tr.s) * RADIUS); g.rotate(0.2); g.scale(rx, rx * 0.44); g.fillStyle = shadow; g.beginPath(); g.arc(0, 0, 1, 0, Math.PI * 2); g.fill(); g.restore();
    }
  }
  g.restore();
  return laid;
}

// ------------------------------------------------------------------ where they stand: open land and the shore
/**
 * What stands on open land, by its kind: how often a tile has something at all where the country is as wooded as on
 * average (`chance`), how often a second and a third thing with it (`more`, `most`), and what: `[kind, share, low]`
 * (`low`: it may stand before the tile's middle too — a tall thing stands behind it or well to its side).
 */
export const OPEN = Object.freeze({
  // (no poplar on open land: a column of leaf standing by itself in a meadow is an avenue's tree, a planted one —
  // the twelfth check. It stands in woods, among crowns)
  grassland: Object.freeze({ chance: 0.5, more: 0.42, most: 0.3, mix: Object.freeze([['oak', 0.18], ['beech', 0.11], ['birch', 0.14], ['elm', 0.13], ['thorn', 0.1], ['thicket', 0.2, true], ['sapling', 0.07, true], ['boulder', 0.07, true]]) }),
  plains: Object.freeze({ chance: 0.4, more: 0.3, most: 0.2, mix: Object.freeze([['elm', 0.16], ['oak', 0.06], ['thorn', 0.14], ['scrub', 0.4, true], ['sandcrag', 0.16, true], ['juniper', 0.08, true]]) }),
  // (no tree on a hill: one stood alone on an open slope through two checks — a landmark —, whatever said how
  // wooded the country was; a hill's own are its rocks, its juniper and its gorse)
  hills: Object.freeze({ chance: 0.56, more: 0.4, most: 0.25, mix: Object.freeze([['crag', 0.3, true], ['juniper', 0.22, true], ['gorse', 0.24, true], ['boulder', 0.14, true], ['thicket', 0.1, true]]) }),
});
/**
 * Reeds: how often an edge of water toward land carries them (`chance`), how far inside the water's hex they stand
 * (`inside`: hex radii from the edge — the shallows), how far apart along the edge the stands of one fringe are
 * (`step`), and what share of a fringe's places is a gap (`gap`). A fringe is three or four small stands strung
 * along the edge (two stands a lake, each by itself, were tokens set on the water: the fourth check).
 */
// (`off`: at an edge next to a site's edge, how far past the edge's middle, away from the site, a stand must lie)
export const SHORE = Object.freeze({ chance: 0.56, inside: Object.freeze([0.1, 0.2]), step: 0.2, gap: 0.2, off: 0.03 });
/** How often a tree at a corner by the water is a willow (a meadow's). */
export const WILLOW = 0.6;
/** How far over its own tile's upper edge the top of a tree's picture may reach (hex radii, on screen). */
export const TREE_OVER = 0.12;
/** How fast the country turns from open to wooded and back (noise px a world px). */
export const PARK_PACE = 0.11;
/** From how wooded a stretch of open country is (0 … 1, as that noise says) a tree may stand on it. */
export const PARK_TREES = 0.5;
/**
 * Where on a tile a thing may stand, as the six corners of the hex (unit vectors before the flattening, and whether a
 * tall thing may stand there). The lanes from the middle to the edges' middles stay free between them.
 *
 * A tree stands toward one of the two lower corners at the tile's sides and nowhere else: well to the side of the
 * middle, and so low on its tile that its crown ends under the tile's own upper edges. Toward the top or an upper
 * corner its crown stood over those edges and over the point where three tiles meet — over a border's line where one
 * runs there (its dashes crossed the crown), and as a tree planted on a boundary: the fifth check. Low things — a
 * bush, a rock — stand toward any corner.
 */
const CORNERS = Object.freeze([-90, -30, 30, 90, 150, -150].map((deg) => { const a = (deg * Math.PI) / 180; return Object.freeze({ x: Math.cos(a), y: Math.sin(a), tall: deg === 30 || deg === 150, e: deg }); }));
/** The low things that are wide, and where toward a corner such a thing stands: how far it may turn off the corner's own line (radians, the whole spread), from how far out, over what span (hex radii). */
const WIDE = new Set(['crag', 'sandcrag', 'thicket']);
export const WIDE_AT = Object.freeze({ turn: 0.2, from: 0.6, span: 0.1 });
/** Which two edges (indices of EDGE_DIRS) a corner lies between. */
const CORNER_EDGES = Object.freeze(CORNERS.map(c => AWAY.map(([ax, ay], e) => [ax * c.x + ay * c.y, e]).sort((p, q) => q[0] - p[0]).slice(0, 2).map(p => p[1])));

const usedSets = new WeakMap();
const usedOf = (use) => {
  if (!use || typeof use !== 'object') return null;
  let hit = usedSets.get(use);
  // (the map makes the land's use anew when it changes: one set a Map, made again when its size has changed)
  if (!hit || hit.size !== (use.size ?? 0)) { const set = new Set(); for (const e of use.values?.() ?? []) for (const u of e.list ?? []) set.add(u.t); hit = { size: use.size ?? 0, set }; usedSets.set(use, hit); }
  return hit.set;
};
const stands = new Map();
/**
 * What stands on tile `t` besides (map/sprites.mjs `landStanding`): `[{x, y, s, kind, variant}]`, x and y from the
 * tile's middle in hex radii (y flattened as the ground is), back to front — or null. On a tile of meadow, plain or
 * hill the viewer has surveyed that carries nothing else (no site, road, river, camp, field or yard) and is not next
 * to the viewer's own village (whose picture and whose character stand on its neighbours); on water, reeds at an
 * edge toward land. `nameAt(q, r)`: the kind of land of a hex; `paints(q, r)`: whether the picture paints it;
 * `use`: the land's use; `tileAt(q, r)`: a hex's tile. The same list every time.
 */
export function landStanding(t, { nameAt = () => null, paints = () => true, use = null, tileAt = () => null } = {}) {
  if (!t || t.cloud || !(t.lv >= L2) || t.site !== undefined) return null;
  const used = usedOf(use);
  if (!takesScatter(t, used)) return null;
  const table = OPEN[t.name];
  if (!table && t.name !== 'water') return null;
  // (what lies beyond each edge: the viewer's own village, nothing painted — the survey's fringe counts as that: its
  // ground fades into the chart's paper —, a site (another's village, a ring of stones nobody holds: its picture
  // reaches over its tile's edge, and a ring's stones must be seen), water, land)
  const near = EDGE_DIRS.map(([dq, dr]) => { const q = t.q + dq, r = t.r + dr, nb = tileAt(q, r), name = nameAt(q, r); return nb?.hero && nb.state === 1 ? 'H' : name === null || name === undefined || name === 'cloud' || !paints(q, r) || nb?.fringe ? '-' : nb && nb.site !== undefined ? 'S' : name === 'water' ? 'w' : 'l'; }).join('');
  if (near.includes('H')) return null;
  const key = `${t.q},${t.r}|${t.name}|${near}`;
  if (stands.has(key)) return stands.get(key);
  const K = rng(hash32(t.q, t.r, 229)), out = [];
  if (t.name === 'water') {
    AWAY.forEach(([ax, ay], e) => {
      // (toward open land only: a village's picture — its fields, its ring — reaches over its tile's edge onto the
      // water's, and reeds there stood on a field)
      if (near[e] !== 'l') return;
      // (every number of the edge is drawn whether its fringe grows or not: an edge's reeds are its own)
      const k = K(), m = 3 + Math.floor(K() * 2), start = (K() - 0.5) * 0.16, picks = Array.from({ length: 4 }, () => [K(), K(), K(), K()]);
      const wooded = slowAt(t.x + ax * RADIUS, t.y + ay * RADIUS * FLATTEN, PARK_PACE, 9, 141);
      // (at an edge next to a site's: only the half of the fringe that lies away from the site — a village's fields
      // lie round it and reach onto the water's tile at that corner, and reeds stood at the end of a field. Seen in
      // the photographs, 2026-11-19. None at all there took the reeds off every lake a village stands by: the sixth
      // check — "for the shore, more items went backwards". `toward`: for each such neighbour, which way along this
      // edge it lies)
      const toward = [(e + 1) % 6, (e + 5) % 6].filter(n => near[n] === 'S').map(n => -ay * AWAY[n][0] + ax * AWAY[n][1]);
      if (toward.length === 2) return;
      if (k > SHORE.chance * (0.5 + wooded)) return;
      for (let j = 0; j < m; j++) {
        const [a1, a2, a3, a4] = picks[j];
        if (a4 < SHORE.gap) continue;
        const along = start + (j - (m - 1) / 2) * SHORE.step + (a1 - 0.5) * 0.08, d = APOTHEM - lerp(SHORE.inside[0], SHORE.inside[1], a2);
        if (toward.some(s => along * s > -SHORE.off)) continue;
        // (no taller than a house's eaves: half as tall again, reeds stood over the roofs of the town at their shore)
        out.push({ x: ax * d - ay * along, y: (ay * d + ax * along) * FLATTEN, s: 0.36 + a3 * 0.26, kind: 'reeds', variant: (Math.floor(a3 * 97) + j) % FLORA_VARIANTS });
      }
    });
  } else {
    const wooded = slowAt(t.x, t.y, PARK_PACE, 9, 141), drift = slowAt(t.x, t.y, 0.3, 201, 77);
    let n = 0;
    if (K() < table.chance * (0.2 + 1.6 * wooded)) { n = 1; if (K() < table.more * (0.4 + wooded)) { n = 2; if (K() < table.most) n = 3; } }
    // (a corner next to an edge beyond which nothing is painted stays free — a tree there stood on the chart's paper
    // — and so does a corner next to a site: a crown there stood before a village or hemmed in a ring of stones)
    const free = CORNERS.map((c, i) => i).filter(i => CORNER_EDGES[i].every(e => near[e] !== '-' && near[e] !== 'S'));
    const lows = table.mix.filter(m => m[2]), seen = new Map();
    let tree = false;
    for (let j = 0; j < n && free.length; j++) {
      // (the kinds drift as the small things do: one stretch of country has oaks, the next birches)
      let p = (drift + (K() - 0.5) * 0.5 + 1) % 1, kind = table.mix[table.mix.length - 1][0], low = false;
      for (const [name, share, isLow] of table.mix) { if (p < share) { kind = name; low = !!isLow; break; } p -= share; }
      const again = K();
      // (one tree at most to a tile: a second thing is a bush or a rock — two trees were a grove, another terrain.
      // And a tree stands in company: where the country is as wooded as on average or more — parkland, a tree on
      // tile after tile —; in open country what stands is a bush or a rock. One tree alone on a bare hill was a
      // landmark: the fifth and the sixth check)
      if (!low && (tree || wooded < PARK_TREES)) { if (!lows.length) continue; kind = lows[Math.floor(again * lows.length)][0]; low = true; }
      const can = free.filter(i => low || CORNERS[i].tall);
      if (!can.length) continue;
      const ci = can[Math.floor(K() * can.length)], c = CORNERS[ci];
      free.splice(free.indexOf(ci), 1);
      // (a meadow's tree at a corner by the water is, more often than not, a willow)
      const wet = K();
      if (!low && t.name === 'grassland' && CORNER_EDGES[ci].some(e => near[e] === 'w') && wet < WILLOW) kind = 'willow';
      if (!low) tree = true;
      // (well inside the tile: a crown at a hex's corner stood on the lines that meet there)
      // (a wide thing — an outcrop, a thicket — stands nearer its corner's own line and farther out than a narrow
      // one may: the lanes run a twelfth of a turn to either side of that line, and an outcrop a third of a hex
      // radius wide that stood halfway out and well off the line "pressed on the lanes" — the twelfth check)
      const wide = WIDE.has(kind), t0 = K(), r0 = K();
      const turn = (t0 - 0.5) * (wide ? WIDE_AT.turn : 0.44), rad = wide ? WIDE_AT.from + r0 * WIDE_AT.span : 0.5 + r0 * 0.18, cx = c.x * Math.cos(turn) - c.y * Math.sin(turn), cy = c.x * Math.sin(turn) + c.y * Math.cos(turn);
      // (no two of a kind on a tile are one picture: the second takes the next. And no two tiles side by side begin
      // with one picture: a tile's first is one of three by a number no neighbour shares — the hexes fall into three
      // sets none of which touches itself —, the fourth now and then. Two crags of one picture in neighbouring hexes
      // were "the same slab cluster twice", the fifth check)
      const size = (0.84 + K() * 0.22) * (SIZE[kind] ?? 1), drawn = K() < 0.2 ? 3 : (((t.q - t.r) % 3) + 3) % 3, was = seen.get(kind), variant = was ? (was.first + was.n) % FLORA_VARIANTS : drawn;
      seen.set(kind, was ? { first: was.first, n: was.n + 1 } : { first: drawn, n: 1 });
      let px = cx * rad, py = cy * rad;
      if (!low) {
        // (a tree's foot so far before the middle, by the tree's own height, that its crown ends at its tile's
        // upper edge — over it by `TREE_OVER` at most; and not nearer the lane to the lower edge than it stood)
        const reach = (BOX[BOX_OF[kind]]?.top ?? 0.8) * size, edge = FLATTEN * (1 - (Math.abs(px) / (Math.sqrt(3) / 2)) * 0.5), need = Math.min(0.5, (reach - edge - TREE_OVER) / FLATTEN);
        if (py < need) { py = need; if (Math.abs(px) < py * 1.04) px = (px < 0 ? -1 : 1) * py * 1.04; }
      }
      out.push({ x: px, y: py * FLATTEN, s: size, kind, variant });
    }
  }
  out.sort((a, b) => a.y - b.y || a.x - b.x);
  const list = out.length ? Object.freeze(out) : null;
  stands.set(key, list);
  if (stands.size > 6000) stands.delete(stands.keys().next().value);
  return list;
}

// ------------------------------------------------------------------ their shadows, on the ground
/** How wide a kind's shadow on the ground is (hex radii of its own scale): nothing for what stands in water. */
const CAST = Object.freeze({ spruce: 0.2, silverfir: 0.24, pine: 0.24, oak: 0.34, beech: 0.24, birch: 0.2, poplar: 0.17, willow: 0.32, elm: 0.3, thorn: 0.2, sapling: 0.08, juniper: 0.16, thicket: 0.3, gorse: 0.22, scrub: 0.2, crag: 0.32, sandcrag: 0.3, boulder: 0.2, reeds: 0 });
/** The dark of a shadow on each kind of ground: the meadow's and the hill's green dark, the plain's brown (a green shadow on straw was a stain). */
const SHADOW = Object.freeze({ plains: '54,42,16' });
/**
 * The shadows of what stands on open land, laid on the ground of `tiles` through `g` (world px): each thing's own,
 * to its lower right, soft to its edge — as a wood's trees have theirs (map/relief.mjs paintWoodFloor). Called where
 * the land's detail is laid (a province's ground, made once). The options as `landStanding`'s; `muted(t)`: a tile out
 * of sight has a fainter one. Returns how many were laid.
 */
export function floraGround(g, tiles, { nameAt, paints, use, tileAt, muted = () => false, standing = landStanding } = {}) {
  if (!g?.ellipse || !g.createRadialGradient || !tiles?.length) return 0;
  let laid = 0;
  for (const t of tiles) {
    // (`standing`: what says what stands on a tile — `landStanding`, or the caller's own over it: the living map's
    // keeps what stands off a keep's tile)
    const list = standing(t, { nameAt, paints, use, tileAt });
    if (!list) continue;
    for (const pc of list) {
      const w = CAST[pc.kind] ?? 0;
      if (!(w > 0)) continue;
      const rx = w * pc.s * RADIUS, tx = t.x + (pc.x + 0.1 * pc.s) * RADIUS, ty = t.y + (pc.y + 0.03 * pc.s) * RADIUS, a = muted(t) ? 0.2 : 0.36, dark = SHADOW[t.name] ?? '18,38,20';
      const gr = g.createRadialGradient(0, 0, rx * 0.15, 0, 0, rx);
      gr.addColorStop(0, `rgba(${dark},${a})`); gr.addColorStop(1, `rgba(${dark},0)`);
      g.save(); g.translate(tx, ty); g.rotate(0.2); g.scale(1, 0.44); g.fillStyle = gr; g.beginPath(); g.ellipse(0, 0, rx, rx, 0, 0, Math.PI * 2); g.fill(); g.restore();
      laid++;
    }
  }
  return laid;
}
