// The MATCH turn (war-turn-dial, owner r0ze 2026-12-13 08:01 JST, inbox 2026-12-13-0801-r0ze-all-approved.md §4.1).
//
// The walletless demo's war is a 75-turn match that begins when the player founds the first village: the goal is "posted"
// at that turn, and the match turn is T = turn − posted (permutation-gateway/screens/demowar.mjs matchTurn; the war strip's
// own count). The sample world itself stands at turn 40-something then, and the page said that turn: the dial read
// "Turn 43", then "44" right after the first village. In the war the page now says T wherever it names a turn — the dial
// as "T/75", and 「開始前」 / "Before start" until the first village — and the classic demo and every real world say the
// world's own turn as before. DISPLAY ONLY: no order, record or rule reads anything here.
//
// The page is told once, by the demo's goal card (demo/src/goalhud.mjs, from the goal record it already reads: `posted` and
// the war's `rules.matchBells` — posted is not worked out a second time). No other page sets a match.

import { fmtNum, setTurnSlot } from '../lang.mjs';

/** null: no match (the classic demo, a real world) | {known, posted, of}. `known` false: a war whose record is not read yet. */
let M = null;
/** The page's match (see `M`). */
export const matchState = () => M;

/**
 * Tell the page its match: `null` (none) or `{known = true, posted, of}` — `posted` the turn the match began at (null
 * before the first village), `of` its length in turns. → true when that changed what the page says.
 */
export function setMatch(m) {
  const next = m ? { known: m.known !== false, posted: Number.isInteger(m.posted) ? m.posted : null, of: Number.isInteger(m.of) && m.of > 0 ? m.of : null } : null;
  if (next === null ? M === null : M !== null && M.known === next.known && M.posted === next.posted && M.of === next.of) return false;
  M = next;
  setTurnSlot(M ? turnNo : null);
  return true;
}

/** The match turn of world turn `bell`: bell − posted; null without a match, before it began, or for a turn before it. */
export const matchTurnOf = (bell, m = M) => (m && Number.isInteger(m.posted) && Number.isInteger(bell) && bell >= m.posted ? bell - m.posted : null);

const DIGITS = /^(?:\d{1,3}(?:,\d{3})+|\d+)$/;
/**
 * What a text prints where it names turn `v` (a whole number, or one already written out by fmtNum): without a match `v`
 * itself, untouched; in a match its match turn, and 「—」 for a turn that has none (before the match). Anything else as it is
 * (a word, a dash, a turn already said).
 */
export function turnNo(v, m = M) {
  const n = typeof v === 'number' ? v : typeof v === 'string' && DIGITS.test(v) ? Number(v.replaceAll(',', '')) : null;
  if (n === null || !Number.isInteger(n)) return v;
  if (!m) return v;
  const T = matchTurnOf(n, m);
  return T === null ? '—' : fmtNum(T);
}

/** The dial's chip (clock.mjs bellChip) with the page's match on it; any chip as it is without a match or a turn. */
export const matchChip = (chip, m = M) => (m && chip && chip.bell !== null && chip.bell !== undefined && !chip.beforeGenesis ? { ...chip, match: m } : chip);

/**
 * What the dial says of a chip's turn: null without a match (the dial says the world's turn), else
 * `{state: 'unknown'}` (the war's record is not read yet), `{state: 'before'}` (no first village yet) or
 * `{state: 'on', T, of, text}` — text "T/75"; T stands at the match's length once it is past it.
 */
export function chipMatch(chip) {
  const m = chip?.match;
  if (!m) return null;
  if (!m.known) return { state: 'unknown' };
  const T0 = matchTurnOf(chip.bell, m);
  if (T0 === null) return { state: 'before' };
  const T = m.of === null ? T0 : Math.min(T0, m.of);
  return { state: 'on', T, of: m.of, text: m.of === null ? fmtNum(T) : `${fmtNum(T)}/${fmtNum(m.of)}` };
}

/**
 * (vln-followups, Q-VLN-4 (a)) The turns war match `m` (matchState) has left at world turn `bell`: its whole
 * length before the first village, 0 once it is over; null without a known match, a length or a turn.
 */
export function warTurnsLeftOf(m, bell) {
  if (!m || m.known === false || !Number.isInteger(m.of)) return null;
  if (!Number.isInteger(m.posted)) return m.of;
  if (!Number.isInteger(bell)) return null;
  return Math.max(0, Math.min(m.of, m.posted + m.of - bell));
}
