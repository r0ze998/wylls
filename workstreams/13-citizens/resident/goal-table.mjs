// ⑬ resident: the GOALS table, on its own (p2-w4-ai-residents-live-soak, 2026-12-23). It was part of goals.mjs, whose
// planning code reads the S1 world's rules (../world/rules.mjs → the gateway's agent runner and quota → its chain client →
// @solana/web3.js): the local brain's goals (local/winaware.mjs), which only read this table, could not be imported in a
// checkout without node_modules — the key-free devnet job runs with no npm install. goals.mjs re-exports it; the values
// are unchanged. No import: nothing here reaches a file, a socket or a key.
export const GOALS = Object.freeze({
  'village-first': Object.freeze({ growth: 1.0, use: 0.2, planDepth: 2, reserve: 60, patienceBells: 6, words: 'grow my own village first; trade stock I do not need for what my next buildings lack' }),
  'surplus-use': Object.freeze({ growth: 0.35, use: 1.0, planDepth: 1, reserve: 40, patienceBells: 24, words: 'put stock I do not need to use where it is needed, without starving my own village' }),
});
