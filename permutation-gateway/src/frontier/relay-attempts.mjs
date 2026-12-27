// The words of the relay's signed-attempt records (state.relayPending), in one place because two files must agree on
// them: routes/relay.mjs writes a record before its bytes leave and closes it with the chain's final answer; config.mjs
// checks every record before a saved gateway may start again. Each had its own list once, and they drifted: the relay
// learned `expired` (a dropped send, proven by agent/fate.mjs; Q-RPB-2 (a)), the loader did not, and one dropped send
// kept a restarted gateway down. A new outcome goes here and nowhere else.
// No import on purpose: the loader runs before any route code is loaded (see config.mjs quotaBurst).

/** Written before the send → the RPC took it → the chain's answer is final. */
export const RELAY_STATUSES = Object.freeze(['unknown', 'submitted', 'finalized']);

/** The final answers of agent/fate.mjs `fateOf`. Its `pending` and `unknown` are not answers: the record stays open. */
export const RELAY_OUTCOMES = Object.freeze(['landed', 'failed', 'expired']);

/** Blocks a signed transaction can live after its blockhash was issued (Solana: 150). */
export const TX_LIFETIME_BLOCKS = 150;
/** How long a closed record is kept past the last block its transaction could land in: about a day of 0.4 s blocks. */
export const CLOSED_KEEP_BLOCKS = 216_000;

export const isOpen = attempt => attempt.status !== 'finalized';
/** The records whose outcome is not known yet. */
export const openAttempts = attempts => Object.values(attempts ?? {}).filter(isOpen);
/** A village: placed, or asked for. */
export const isVillage = a => a.kind === 'PlaceHome' || a.kind === 'FileTicket';
/** A village whose rent this relay's payer paid (what a first village costs; an act moves nothing beyond its fee). */
export const isPaidVillage = a => isVillage(a) && a.moved !== '0';
/**
 * Such a village, sent by a gateway that kept no receipt of it (before 2026-12-26): not closed yet, or closed as never landed
 * with nothing given back. The operator pays a wallet's first village once, so its player had it paid zero times, for good.
 * `gaveBack` says that somebody has looked (routes/relay.mjs `placeFree`); a newer record has it, or its receipt, from the start.
 */
export const isOldVillage = a => isPaidVillage(a) && String(a.quotaKey).startsWith('citizen:') && a.sponsored === undefined && a.gaveBack === undefined
  && (isOpen(a) || a.outcome === 'expired');
/** The fee payers that wait for such an outcome. A record from before the per-payer records names none (it blocks all). */
export const busyPayers = attempts => new Set(openAttempts(attempts).map(a => a.feePayer).filter(Boolean));

/**
 * A slot the transaction cannot have landed before, for `fateOf`'s history proof. Records hold the one read before the
 * send; an old record has none, nor has one whose read failed (a limited RPC). Then it follows from the lifetime: the
 * transaction can only be in the last TX_LIFETIME_BLOCKS blocks up to its last valid height, and a slot's number is
 * never below the height of the block in it. Twice the lifetime is taken, to be on the safe side of any off-by-one.
 */
export const landingFloor = attempt => (Number.isSafeInteger(attempt.slotFloor) ? attempt.slotFloor
  : Number.isSafeInteger(attempt.lastValidBlockHeight) ? Math.max(0, attempt.lastValidBlockHeight - 2 * TX_LIFETIME_BLOCKS) : null);

/**
 * Drop closed records whose transaction is long past its lifetime; an open one is never dropped. `expiry`: the last valid
 * height of a transaction being sent NOW, so the chain is at least at `expiry - TX_LIFETIME_BLOCKS`. The record's job was
 * to refuse the same bytes again, and the chain itself refuses them once their blockhash is that old. An old first village
 * stays until somebody has looked whether its place is free. → how many went.
 */
export function pruneClosed(attempts, expiry, keep = CLOSED_KEEP_BLOCKS) {
  if (!Number.isSafeInteger(expiry)) return 0;
  let n = 0;
  for (const [key, a] of Object.entries(attempts)) {
    if (!isOpen(a) && !isOldVillage(a) && Number.isSafeInteger(a.lastValidBlockHeight) && a.lastValidBlockHeight + keep < expiry - TX_LIFETIME_BLOCKS) { delete attempts[key]; n++; }
  }
  return n;
}
