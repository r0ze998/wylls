// ⑬ resident: its DEFAULT LIMITS, on their own (p2-w4-ai-residents-live-soak, 2026-12-23). They were part of resident.mjs,
// which also holds the resident's key and its agent ledger (→ permutation-gateway config / ledger → @solana/web3.js): the
// local brain (local/brain.mjs), which only reads these numbers, could not be imported in a checkout without
// node_modules — the key-free devnet job runs with no npm install. resident.mjs re-exports them; the values are unchanged.
// No import: nothing here reaches a file, a socket or a key.
export const DEFAULT_LIMITS = Object.freeze({
  wakeEveryBells: 3,        // the shortest gap between two decisions
  pulseBells: 36,           // decide at least this often while anything is possible
  idleBackoffMaxBells: 24,  // each "wait" doubles the gap up to this
  maxTurns: 500,            // decisions in this resident's life; then it stops
  actionsPerDay: 12,        // game actions a game day (the world's own bucket and quota apply as well)
  messagesPerDay: 8,        // board posts a game day (the board's own limit is 40)
  maxRetries: 2,            // new attempts of a send the world refused for a passing reason
  retryBackoffBells: 2,
  providerDeadlineMs: 2000,
  maxOutputTokens: 200,
  providerFailuresBeforePause: 3,
  giveAwayPerDay: 400,      // units sent to others a day, trades and gifts together
  giftPerDay: 150,          // of which given with nothing back
  siblingPerDay: 200,       // units to residents of the same owner, even trades only
  requestCooldownBells: 36, // after a decline or a broken promise, do not ask that party for that good again so soon
});
