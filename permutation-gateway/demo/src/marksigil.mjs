// ux245-marks (owner Q-UX245-1 (a), r0ze 2026-12-07 18:57): the nation's sigil on a map mark. One definition for the goal
// card (goalhud.mjs: the flag castles, the caravan / aid dots) and for the path effects' chunk (pathfx-lazy.mjs:
// economyfx.mjs the great-work site, pathexplore.mjs the unexplored marker's standard). Pure strings from fixed tables.
import { sigilPath } from '../../../permutation-server/web/frontier/people/avatar.mjs';
import { NATION_DARK, NATION_ON } from '../../../permutation-server/web/frontier/palette.mjs';

/**
 * A nation is never told by colour alone (palette.mjs): every map mark the goal card places carries its nation's sigil
 * (people/avatar.mjs sigilPath — circle, triangle, square, diamond, cross, hexagon, as the plates, banners and crests) in
 * NATION_ON on the nation's colour, so the six read apart in gray too (ux24-5-marks: Borealis/Fjordal fills differ by Δ3
 * in luma). `n` not a nation (0–5): nothing.
 */
export function markSigil(n, x, y, r) {
  if (!Number.isInteger(n) || n < 0 || n > 5) return '';
  return `<path class="dg-sigil" data-sigil="${n}" transform="translate(${x} ${y})" d="${sigilPath(n, r)}" fill="${NATION_ON[n]}" stroke="${NATION_DARK[n]}" stroke-width=".5"/>`;
}
