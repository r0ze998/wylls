// Who plays in a scripted set, and in which table each stands. PURE: names only.
//
// The seven styles of styles.mjs stand for people who play: rates over them make the main tables. The players named here play
// ONE plan as well as a script can. A rate over them says how strong that plan is, not how people fare, so they have a table
// of their own and are left out of every measure "over all styles".

/** The quickest known way to a win, from the starting stores alone. A rush is a plan, not a proof: a slightly other one may win earlier. */
export const OPENINGS = Object.freeze({
  'opening-castles': 'all starting stores into spearmen, three hosts to the three nearest rival castles on turn 2, every later hundred as a guard',
  'opening-marker': 'a quarry, a lumber camp, 300 spearmen to the marker on turn 2 (the ruins on the way pay the great work), then carts',
  'opening-science': '100 spearmen to the marker on turn 2 (the ruins give science), libraries, every point of science given at once',
});
/** People who go for the marker honestly, from turn 4 at a person's pace, and use what the ruins give. */
export const EXPLORERS = Object.freeze({
  'explorer-project': 'holds the marker, builds four buildings, then full carts to the great work',
  'explorer-learner': 'holds the marker, libraries first, all science to the technology closest to done',
  'explorer-builder': 'holds the marker, everything else into buildings and troops',
});
export const PLAN_NAMES = Object.freeze([...Object.keys(OPENINGS), ...Object.keys(EXPLORERS)]);

/** 'control' (never acts) | 'opening' | 'explorer' | 'style' (everybody else, the Claude and the browser players too). */
export const groupOf = style => (style === 'afk' ? 'control' : Object.hasOwn(OPENINGS, style) ? 'opening' : Object.hasOwn(EXPLORERS, style) ? 'explorer' : 'style');
/** Whether a player is one of those "all styles" means. */
export const isPerson = style => groupOf(style) === 'style';
/** Whether a player carries out one of the plans above. */
export const isPlan = style => ['opening', 'explorer'].includes(groupOf(style));
/** The tree as this player's records name it: a plan's carry the digest of the plans' code in place of the styles' (describe.mjs). */
export const playedBy = (tree, style) => (isPlan(style) ? { ...tree, harness: tree.plans } : tree);
const ORDER = ['style', 'control', 'opening', 'explorer'];
/** Names by table, then by name. */
export const byGroup = (a, b) => ORDER.indexOf(groupOf(a)) - ORDER.indexOf(groupOf(b)) || (a < b ? -1 : a > b ? 1 : 0);
