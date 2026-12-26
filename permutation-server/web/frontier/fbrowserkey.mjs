// THE BROWSER KEY (p2-w4-guest-join-jp-audit, r0ze 2026-12-24: Q-P2F5-1 (a), Q-P1AO-6) — how a visitor with no key app
// starts on a devnet world: this browser makes the player's key itself and keeps it.
//
// DEVNET ONLY, test SOL only. Refused for every other cluster at creation (`browserKeyAllowed`): it holds no funds and
// is never asked to pay — the operator's relay pays the Join, the first village and the fee of the listed acts
// (permutation-gateway join-sponsor.mjs, devnet-play-act.mjs `sponsoredSubmit`), each inside the operator's daily caps.
//
// Two Ed25519 keys per (page origin, program, Season account), both made with `crypto.subtle.generateKey('Ed25519',
// extractable = false)` and kept as CryptoKey objects in this browser's IndexedDB (database `wylls-browser-key-v1`,
// through flocalplay-keystore.mjs `openKeyStore`): no seed and no private-key byte is ever in JavaScript, in
// localStorage, in a URL or in the console; neither key can be exported, before or after a reload.
//   own   the player's key: the Citizen's authority. It signs the Join and the first village (the relay's pool payer
//         pays), offered to the page as an ordinary Wallet Standard wallet, so the page's existing Join / first-village
//         path is used unchanged.
//   play  the Citizen's SESSION key, named in the Join. It signs the fee-paid acts as the actor (fsponsored-act.mjs:
//         the relay refuses a fee-paid act signed by the authority itself).
// A reload, or a new tab of the same origin, finds the same keys: the player's village is the same. Clearing the
// site's data loses them for good (there is no backup by design in this slice: devnet, a test world).
//
// What non-extractable does not do: a script of the same origin may USE the keys while the page runs. That is the
// same trust as the page itself, and why this is for a devnet test world only.
import { parseTransaction, wireTransaction } from '../sdk/solana-tx.mjs';
import { encode as toBase58 } from '../sdk/base58.mjs';
import { openKeyStore, storedPrivateKeyOk } from './flocalplay-keystore.mjs';
import { BROWSER_KEY_NAME } from './realworld.mjs';

/** The name the page's key list and "last used" memory know it by (a proper name: not translated). */
export { BROWSER_KEY_NAME };
export const BROWSER_KEY_DB = 'wylls-browser-key-v1';
export const BROWSER_KEY_SCHEMA = 'frontier-browser-key-v1';
export const BROWSER_KEY_CHAIN = 'solana:devnet';
const STORE = 'wallets';
const ED25519 = 'Ed25519';
const ICON = `data:image/svg+xml;base64,${globalThis.btoa?.('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32"><rect width="32" height="32" rx="7" fill="#213f34"/><circle cx="12" cy="16" r="5" fill="none" stroke="#f3d27a" stroke-width="3"/><path d="M17 16h10M23 16v4" stroke="#f3d27a" stroke-width="3" stroke-linecap="round"/></svg>') ?? ''}`;

const fail = (code, message) => { throw Object.assign(new Error(message ?? code), { code }); };

/** May a browser key be made or used here? `{ok: true}` or `{ok: false, code}` — devnet only. */
export function browserKeyAllowed({ cluster } = {}) {
  return cluster === 'devnet' ? { ok: true } : { ok: false, code: 'BrowserKeyCluster' };
}

/** The scope of one world's browser key: the page's origin, the program and the Season account (all exact). */
export function browserKeyScope({ origin, programId, seasonAddress } = {}) {
  if (![origin, programId, seasonAddress].every(x => typeof x === 'string' && x.length > 0 && !x.includes('|'))) fail('BrowserKeyScope');
  return `browser-key:${origin}|${programId}|${seasonAddress}`;
}

const pairOk = p => !!p && typeof p === 'object' && storedPrivateKeyOk(p.privateKey) && p.publicKey?.type === 'public' && typeof p.address === 'string';

/** What is kept for `scope`, checked: `{own, play}` (each `{privateKey, publicKey, address}`) or null. A record that is not exactly what this module writes is refused (`StoredKeyInvalid`), never used and never repaired. */
async function load(store, scope, subtle) {
  const v = await store.get(STORE, scope);
  if (v === null || v === undefined) return null;
  if (typeof v !== 'object' || v.schema !== BROWSER_KEY_SCHEMA || v.cluster !== 'devnet' || !pairOk(v.own) || !pairOk(v.play)) fail('StoredKeyInvalid', 'the kept browser key is not one this page made');
  for (const p of [v.own, v.play]) {
    const raw = new Uint8Array(await subtle.exportKey('raw', p.publicKey));
    if (raw.length !== 32 || toBase58(raw) !== p.address) fail('StoredKeyInvalid', 'the kept browser key does not match its address');
  }
  if (v.own.address === v.play.address) fail('StoredKeyInvalid', 'the kept browser key is not one this page made');
  return { own: v.own, play: v.play };
}

async function generate(subtle) {
  let pair;
  // extractable = false: the private key cannot be exported, wrapped or read; only `sign` may use it
  try { pair = await subtle.generateKey(ED25519, false, ['sign', 'verify']); } catch { fail('NoEd25519', 'this browser cannot make an Ed25519 key'); }
  const raw = new Uint8Array(await subtle.exportKey('raw', pair.publicKey));
  if (raw.length !== 32) fail('NoEd25519', 'unexpected public key');
  return { privateKey: pair.privateKey, publicKey: pair.publicKey, address: toBase58(raw) };
}

let live = null;      // the page's one browser key (a handle), or null
let opening = null;   // {scope, create, p}: the open under way, shared by callers that ask for the same meanwhile

/** The page's browser key handle, or null. It carries public addresses and signing functions, never a key's bytes. */
export const currentBrowserKey = () => live;

/**
 * The browser key of `scope`: `{name, address, publicKey, session: {address, sign(bytes)}, wallet, reused, announce(target), toJSON()}`.
 * `create: false` only looks for a kept one (→ null when there is none: a first-time visitor's browser makes nothing
 * until the visitor presses Start). Throws a coded error: `BrowserKeyCluster` (not devnet), `NoEd25519`, `NoIndexedDB`
 * (this browser keeps nothing here — a private window), `StoredKeyInvalid`.
 */
export function openBrowserKey({ cluster, scope, create = true, idb = globalThis.indexedDB, subtle = globalThis.crypto?.subtle } = {}) {
  const allowed = browserKeyAllowed({ cluster });
  if (!allowed.ok) return Promise.reject(Object.assign(new Error('a browser key is for a devnet world only'), { code: allowed.code }));
  if (typeof scope !== 'string' || !scope.startsWith('browser-key:')) return Promise.reject(Object.assign(new Error('BrowserKeyScope'), { code: 'BrowserKeyScope' }));
  if (live) return live.scope === scope ? Promise.resolve(live) : Promise.reject(Object.assign(new Error('this page already holds another world\'s browser key'), { code: 'BrowserKeyScope' }));
  if (opening && opening.scope === scope && (opening.create || !create)) return opening.p;
  const p = make({ scope, create, idb, subtle }).then(h => { if (h && !live) live = h; return h ? live : null; }).finally(() => { if (opening?.p === p) opening = null; });
  opening = { scope, create, p };
  return p;
}

async function make({ scope, create, idb, subtle }) {
  if (!subtle?.generateKey || !subtle.sign) fail('NoEd25519', 'this browser cannot make an Ed25519 key');
  const store = await openKeyStore({ idb, db: BROWSER_KEY_DB });
  let kept, reused = true;
  try {
    kept = await load(store, scope, subtle);
    if (!kept) {
      if (!create) return null;
      reused = false;
      kept = { own: await generate(subtle), play: await generate(subtle) };
      // (kept BEFORE the address is handed to anyone: a key that could not be kept is never used for a Join)
      try { await store.put(STORE, scope, { schema: BROWSER_KEY_SCHEMA, cluster: 'devnet', devnet_only: true, own: kept.own, play: kept.play, savedAt: Date.now() }); }
      catch { fail('NoIndexedDB', 'this browser could not keep the key'); }
    }
  } finally { try { store.close(); } catch { /* closed */ } }
  const address = kept.own.address, publicKey = new Uint8Array(await subtle.exportKey('raw', kept.own.publicKey));
  const ownKey = kept.own.privateKey, playKey = kept.play.privateKey, playAddress = kept.play.address;
  const sign = async (key, bytes) => new Uint8Array(await subtle.sign(ED25519, key, bytes));
  const account = Object.freeze({ address, publicKey: Uint8Array.from(publicKey), chains: Object.freeze([BROWSER_KEY_CHAIN]), features: Object.freeze(['solana:signTransaction', 'solana:signMessage']) });
  const mine = input => {
    if (input?.account !== undefined && input.account?.address !== address) fail('BrowserKeyAccount', 'not this key\'s account');
    if (input?.chain !== undefined && input.chain !== BROWSER_KEY_CHAIN) fail('BrowserKeyCluster', 'this key signs for devnet only');
  };
  const wallet = Object.freeze({
    version: '1.0.0', name: BROWSER_KEY_NAME, icon: ICON, chains: Object.freeze([BROWSER_KEY_CHAIN]), accounts: Object.freeze([account]),
    features: Object.freeze({
      'standard:connect': Object.freeze({ version: '1.0.0', connect: async () => ({ accounts: [account] }) }),
      'standard:disconnect': Object.freeze({ version: '1.0.0', disconnect: async () => {} }),
      'standard:events': Object.freeze({ version: '1.0.0', on: () => () => {} }),
      'solana:signTransaction': Object.freeze({
        version: '1.0.0', supportedTransactionVersions: Object.freeze(['legacy']),
        signTransaction: async (...inputs) => {
          const out = [];
          for (const input of inputs) {
            mine(input);
            // one snapshot of the caller's bytes: what is parsed, signed and returned is the same transaction
            const tx = parseTransaction(Uint8Array.from(input.transaction));
            const i = tx.signers.indexOf(address);
            if (i < 0) fail('BrowserKeyNotSigner', 'this key is not a signer of this transaction');
            const signatures = tx.signatures.slice();
            signatures[i] = await sign(ownKey, tx.message);
            out.push({ signedTransaction: wireTransaction(tx.message, signatures) });
          }
          return out;
        },
      }),
      'solana:signMessage': Object.freeze({
        version: '1.0.0',
        signMessage: async (...inputs) => {
          const out = [];
          for (const input of inputs) {
            mine(input);
            const message = Uint8Array.from(input.message);
            out.push({ signedMessage: Uint8Array.from(message), signature: await sign(ownKey, message) });
          }
          return out;
        },
      }),
    }),
  });
  let announced = false;
  return Object.freeze({
    name: BROWSER_KEY_NAME, scope, address, wallet, reused,
    get publicKey() { return Uint8Array.from(publicKey); },
    /** The Citizen's session key: its public address, and its signature of a message's bytes (the fee-paid acts). */
    session: Object.freeze({ address: playAddress, sign: async bytes => sign(playKey, Uint8Array.from(bytes)) }),
    /** Offer the key to the page through the Wallet Standard's own events (once), so web/wallet.mjs lists it like any other. */
    announce(target = globalThis.window) {
      if (announced) return;
      if (!target?.addEventListener || !target.dispatchEvent) fail('BrowserKeyNoPage', 'no page to offer the key to');
      announced = true;
      const register = api => { try { api?.register?.(wallet); } catch { /* the page's registry refused: nothing offered */ } };
      target.addEventListener('wallet-standard:app-ready', e => register(e.detail));
      const Event = target.CustomEvent ?? globalThis.CustomEvent;
      target.dispatchEvent(new Event('wallet-standard:register-wallet', { detail: register }));
    },
    /** What may be logged: the name and the two public addresses, nothing else. */
    toJSON() { return { name: BROWSER_KEY_NAME, address, session: playAddress }; },
  });
}

/** TEST seam: forget this page's handle (the kept keys stay). */
export function forgetBrowserKeyHandle() { live = null; opening = null; }
