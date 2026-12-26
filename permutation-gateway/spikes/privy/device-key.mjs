// item 25-3 Privy spike — the DEVICE SESSION KEY (owner decision Q2 a: the embedded wallet appears only at
// join / payment / prize moments; every in-game action is signed by a key that belongs to this device).
//
// Unlike web/frontier/fsession.mjs (the seed is sha256("PS/frontier-session/v1" ‖ a wallet signature), kept as hex in
// localStorage, so the same wallet makes the same key on every device), this key is RANDOM and NON-EXTRACTABLE:
// `crypto.subtle.generateKey('Ed25519', extractable = false)`, the CryptoKey object kept in IndexedDB by structured
// clone (the same technique as web/frontier/flocalplay-keystore.mjs). No key byte is ever in JavaScript; a page script
// of the same origin can still USE it while the page runs (that is what non-extractable means).
//
// The on-chain side already supports it: the Citizen's `session` (Join data, or SetSession signed by the wallet,
// expiry ≤ now + 30 days) may be any Ed25519 public key; frontier-abi player_prologue accepts `actor == session`.
//
// Spike only: database `wylls-privy-spike-v1`, never the game's own stores.
import { encode as toBase58 } from '../../../permutation-server/web/sdk/base58.mjs';

const DB = 'wylls-privy-spike-v1';
const STORE = 'device-keys';
const ED25519 = { name: 'Ed25519' };

/** `<cluster>:<program>:<world>:<wallet>` — one device key per wallet per world. */
export const scopeKey = ({ cluster, programId, worldId, wallet }) => `${cluster}:${programId}:${worldId}:${wallet}`;

function open(idb = globalThis.indexedDB) {
  return new Promise((resolve, reject) => {
    if (!idb) { reject(Object.assign(new Error('IndexedDB unavailable'), { code: 'NoIndexedDB' })); return; }
    const req = idb.open(DB, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}
function tx(db, mode, fn) {
  return new Promise((resolve, reject) => {
    const t = db.transaction(STORE, mode);
    const out = fn(t.objectStore(STORE));
    t.oncomplete = () => resolve(out?.result);
    t.onerror = () => reject(t.error);
  });
}

async function handleOf(rec) {
  const raw = new Uint8Array(await crypto.subtle.exportKey('raw', rec.publicKey));
  return Object.freeze({
    publicKey: toBase58(raw),
    publicKeyBytes: raw,
    createdAt: rec.createdAt,
    extractable: rec.privateKey.extractable,
    sign: async bytes => new Uint8Array(await crypto.subtle.sign(ED25519, rec.privateKey, Uint8Array.from(bytes))),
  });
}

/** This device's key for `scope`, made (and kept) on first use. `{publicKey, publicKeyBytes, sign, created}`. */
export async function getOrCreate(scope) {
  const id = scopeKey(scope);
  const db = await open();
  try {
    const kept = await tx(db, 'readonly', s => s.get(id));
    if (kept?.privateKey) return { ...(await handleOf(kept)), created: false };
    const pair = await crypto.subtle.generateKey(ED25519, false, ['sign', 'verify']);
    const rec = { privateKey: pair.privateKey, publicKey: pair.publicKey, createdAt: Date.now() };
    await tx(db, 'readwrite', s => s.put(rec, id));
    return { ...(await handleOf(rec)), created: true };
  } finally { db.close(); }
}

/** Forget this device's key for `scope` (the Citizen's on-chain session must then be replaced by SetSession). */
export async function forget(scope) {
  const db = await open();
  try { await tx(db, 'readwrite', s => s.delete(scopeKey(scope))); } finally { db.close(); }
}
