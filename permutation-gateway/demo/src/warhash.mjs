// The war's RESULT NUMBER (solo MVP PR 6, owner r0ze 2026-12-12 18:03 JST, wylls-solo-mvp-handoff.md §0-2 and §3 "PR 6
// 結果ハッシュ"): one SHA-256 over the match's record — the world it was played in, its seed, the player, the turn the match
// began, the inputs exactly as the save keeps them (save.mjs: every POST with its clock reading and answer digest, and the
// "seen" moment) and the end the world judged. The same inputs in the same world with the same seed give the same number
// (the world is deterministic: save.mjs replays it from these very inputs). Phase 1's room server is to recompute a match
// from the same record with frontier.wasm and settle the entry-fee prize pool on it (permutation-chain src/payout.rs,
// processor/settlement.rs; permutation-prize src/goals.rs), Phase 1.5 to engrave it — THIS BUILD SENDS IT NOWHERE: it is
// made in the page and shown as "War #2841" (never as a "hash" on a player surface).
//
// Not save.mjs digest(): that is a 32-bit FNV-1a for the replay's own check, too weak for a settlement key.
//
// canonical(x): JSON with every object's keys in code-point order (fixed, whatever order they were written in), arrays
// in their order, a bigint as the text "123n" (save.mjs digest's own form), a Uint8Array as its byte list, undefined
// object fields left out (as JSON.stringify), and no number that JSON cannot carry (NaN / ±Infinity throw: a record
// with one is broken, not hashed).
//
// Pure apart from crypto.subtle (the browser's and Node's own WebCrypto: the same bytes give the same digest in both).

/** The record's format. */
export const WAR_HASH_V = 1;
/** "War #N": N = the first 6 hex digits of the hash, mod WAR_NO_MOD. */
export const WAR_NO_MOD = 10_000;

/** The canonical text of a JSON-like value (see above). */
export function canonical(x) {
  if (x === null) return 'null';
  if (typeof x === 'bigint') return JSON.stringify(`${x}n`);
  if (typeof x === 'number') { if (!Number.isFinite(x)) throw new TypeError(`canonical: ${x} is no JSON number`); return JSON.stringify(x); }
  if (typeof x === 'string' || typeof x === 'boolean') return JSON.stringify(x);
  if (x instanceof Uint8Array) return canonical(Array.from(x));
  if (Array.isArray(x)) return `[${x.map(v => (v === undefined || typeof v === 'function' ? 'null' : canonical(v))).join(',')}]`;
  if (typeof x === 'object') {
    const keys = Object.keys(x).filter(k => x[k] !== undefined && typeof x[k] !== 'function').sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
    return `{${keys.map(k => `${JSON.stringify(k)}:${canonical(x[k])}`).join(',')}}`;
  }
  throw new TypeError(`canonical: ${typeof x} is no JSON value`);
}

const nat = x => (Number.isInteger(x) ? x : null);
/**
 * The match's record. `world`: the save's world id (the build's world id, the war and its seed: boot.mjs SAVE_WORLD);
 * `seed`; `player` / `posted`: the goal record's; `inputs`: the save's events AS SAVED (save.mjs: the record does not
 * re-shape them); `result`: the goal record's result → end `{bell, winners, paths, ranks}` (ranks: the world's own
 * time-up ranking, or null when a path won).
 */
export function warRecord({ world, seed, player, posted, inputs, result }) {
  if (!result || !Number.isInteger(result.bell)) throw new TypeError('warRecord: no result yet');
  return {
    v: WAR_HASH_V, world: String(world), seed: nat(seed), player: nat(player), posted: nat(posted),
    inputs: Array.isArray(inputs) ? inputs : [],
    end: {
      bell: result.bell,
      winners: Array.isArray(result.nations) ? [...result.nations] : [],
      paths: Array.isArray(result.paths) ? result.paths.map(p => ({ path: p.path, nations: [...(p.nations ?? [])] })) : [],
      ranks: Array.isArray(result.ranks) ? result.ranks.map(r => ({ nation: r.nation, rank: r.rank })) : null,
    },
  };
}

const hex = buf => Array.from(new Uint8Array(buf), b => b.toString(16).padStart(2, '0')).join('');
/** SHA-256 (hex) of the record's canonical text, UTF-8. `subtle`: WebCrypto's (the browser's or Node's, the same). */
export async function warHash(record, subtle = globalThis.crypto?.subtle) {
  if (!subtle) throw new Error('warHash: no WebCrypto');
  return hex(await subtle.digest('SHA-256', new TextEncoder().encode(canonical(record))));
}
/** The number players see: "War #N". */
export const warNumber = hash => parseInt(String(hash).slice(0, 6), 16) % WAR_NO_MOD;
