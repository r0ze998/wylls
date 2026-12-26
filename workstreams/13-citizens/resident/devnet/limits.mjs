// The limits of a resident on devnet (launch-lane3, 2026-12-26), on their own: the brain's numbers, no file, no socket, no key.
// As locally, one decision a turn; the day's actions also inside its own sends of a day. But NO LIMIT ON ITS LIFE: the 500
// decisions of ../limits.mjs are for a resident whose owner extends them by a signed command, and this one has none. World 4
// has no end: its residents had used them up after some days, and then ended at every new start. What bounds a resident here
// is counted by the day — its own sends and SOL (transport.mjs createBudget), the operator's caps, the voice's budget — and
// the operator's HALT file stops it.
import { LOCAL_LIMITS } from '../local/brain.mjs';

export const devnetLimits = maxSendsDay => Object.freeze({ ...LOCAL_LIMITS, maxTurns: Infinity, actionsPerDay: Math.min(LOCAL_LIMITS.actionsPerDay, maxSendsDay) });
