// (fix-lp70, owner r0ze 2026-12-07 Q-LP70-3 (a); loop-play70 N-3) The doctrine's bonus in the page's words, from the ONE
// doctrine table (fdoctrine.mjs DOCTRINES_V3, pinned to permutation-rules doctrine.rs): the banners said only the
// doctrine's name and the stance buttons only "Brace beats Assault"; that Aster's Brace deals +10 %, Cinder's arrival +5 %
// (its Assault +10.25 %) and Dunmar's Flank +5 % showed only in the stance table of a near-even fight.
//   doctrineBonusLine(faction)  one short line for the nation's banner (the join picker's line under the banners)
//   drillTag(faction, stance)   the short tag on the nation's drilled stance button ('' on every other button)
import { L } from '../../lang.mjs';
import { STANCES as STANCE_TEXT } from '../fi18n.mjs';
import { STANCES } from '../seal.mjs';
import { DOCTRINES_V3, BPS_ONE, doctrineDealtBps } from '../fdoctrine.mjs';

/** A multiplier in basis points as a signed percent change: 11_000 → "+10", 11_025 → "+10.25", 7_500 → "−25". */
export function pctText(bps) {
  const v = Math.round(((bps - BPS_ONE) / 100) * 100) / 100;
  return v < 0 ? `−${String(-v)}` : `+${String(v)}`;
}

/**
 * The nation's drilled stance with the damage it deals there on the arrival turn (the chain's `dealt_bps(Stance, true)`,
 * the number the march forecast sends): `{stance, bps}`, or null for a doctrine without a drill.
 */
export function drillOf(faction) {
  const d = DOCTRINES_V3[faction];
  if (!d?.drill) return null;
  return { stance: d.drill.stance, bps: doctrineDealtBps(faction, d.drill.stance, true) };
}

/** The short tag of the drilled stance's button: 「教義 +10%」, '' for any other stance or nation. */
export function drillTag(faction, stance) {
  const dr = Number.isInteger(faction) ? drillOf(faction) : null;
  return dr && dr.stance === stance && dr.bps !== BPS_ONE ? L`教義 ${pctText(dr.bps)}%` : '';
}

/**
 * One short line of what the doctrine changes, with its numbers: the drilled stance, the arrival turn, the march's time
 * and the walls' stone, each only where it differs from × 1.0; a doctrine with none of them says so. '' outside A..F.
 */
export function doctrineBonusLine(faction) {
  const d = DOCTRINES_V3[faction];
  if (!d) return '';
  const parts = [];
  const dr = d.drill, arrival = d.arrivalBps !== BPS_ONE;
  if (dr && arrival) parts.push(L`到着のターンに与える損害 ${pctText(d.arrivalBps)}%（${STANCE_TEXT[STANCES[dr.stance]]}なら ${pctText(doctrineDealtBps(faction, dr.stance, true))}%）`);
  else if (dr) parts.push(L`${STANCE_TEXT[STANCES[dr.stance]]}で与える損害 ${pctText(dr.bps)}%`);
  else if (arrival) parts.push(L`到着のターンに与える損害 ${pctText(d.arrivalBps)}%`);
  if (d.travelBps !== BPS_ONE) parts.push(L`進軍の時間 ${pctText(d.travelBps)}%`);
  if (d.wallCostBps !== BPS_ONE) parts.push(L`城壁の石 ${pctText(d.wallCostBps)}%`);
  return parts.length ? L`教義の効果：${parts.join(L`・`)}` : L`教義の効果：数値の上乗せはありません`;
}
