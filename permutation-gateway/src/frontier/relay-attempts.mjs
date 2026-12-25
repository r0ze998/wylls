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
