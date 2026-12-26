// THE BROWSER KEY (p2-w4-guest-join-jp-audit, r0ze 2026-12-24: Q-P2F5-1 (a), Q-P1AO-6) — how a visitor with no key app
// starts on a devnet world: this browser makes the player's key itself and keeps it.
//
// DEVNET ONLY, test SOL only. Refused for every other cluster at creation (`browserKeyAllowed`): it holds no funds and
// is never asked to pay — the operator's relay pays the Join, the first village and the fee of the listed acts
// (permutation-gateway join-sponsor.mjs, devnet-play-act.mjs `sponsoredSubmit`), each inside the operator's daily caps.
//
// Two Ed25519 keys per (page origin, program, Season account), used and kept as CryptoKey objects that can never be exported
// (`extractable = false`), in this browser's IndexedDB (database `wylls-browser-key-v1`, through flocalplay-keystore.mjs
// `openKeyStore`): no private-key byte is in localStorage, in a URL or in the console, and none in JavaScript but at the two
// moments of the recovery file (below).
//   own   the player's key: the Citizen's authority. It signs the Join and the first village (the relay's pool payer
//         pays), offered to the page as an ordinary Wallet Standard wallet, so the page's existing Join / first-village
//         path is used unchanged.
//   play  the Citizen's SESSION key, named in the Join. It signs the fee-paid acts as the actor (fsponsored-act.mjs:
//         the relay refuses a fee-paid act signed by the authority itself).
// A reload, or a new tab of the same origin, finds the same keys: the player's village is the same. Clearing the
// site's data loses them for good, unless the player saved the recovery file.
//
// THE COPY FOR THE RECOVERY FILE (launch-lane3; r0ze's yes of 2026-12-26 to a file with the village's key, in place of "no
// backup by design", 2026-12-24). At the start `own` is made as two objects of one key: the locked one above, which signs, and a copy that CAN be
// exported. It lies beside the record until a file saved from it was read back (frecovery-key.mjs), then it goes. `play` never has one. As
// long as it is there, a script of this page's origin could carry the key away and not only use it, and whoever sits at this browser
// could save the file: the page's origin must hold nothing but the game. A browser that cannot make or keep the copy starts as before, without a file;
// and so does every browser in a world whose gateway says that it has a prize (`keepCopies`): r0ze's yes was given for a village on which no money hangs.
//
// What non-extractable does not do: a script of the same origin may USE the keys while the page runs. That is the
// same trust as the page itself, and why this is for a devnet test world only.
import { parseTransaction, wireTransaction } from '../sdk/solana-tx.mjs';
import { decode as fromBase58, encode as toBase58 } from '../sdk/base58.mjs';
import { openKeyStore, storedPrivateKeyOk } from './flocalplay-keystore.mjs';
import { BROWSER_KEY_NAME } from './realworld.mjs';

/** The name the page's key list and "last used" memory know it by (a proper name: not translated). */
export { BROWSER_KEY_NAME };
export const BROWSER_KEY_DB = 'wylls-browser-key-v1';
export const BROWSER_KEY_SCHEMA = 'frontier-browser-key-v1';
export const BROWSER_KEY_CHAIN = 'solana:devnet';
const STORE = 'wallets';
const ED25519 = 'Ed25519';
/** What lies beside the record of `scope` for one of its villages: `copy` (the key that can be exported) and `file` (what became of its file: 'none' | 'checked' | 'came'). Fixed for good, like the record: villages are kept under these names. */
export const besideKey = (scope, what, address) => `${scope}#${what}|${address}`;
export const COPY_SCHEMA = 'frontier-browser-copy-v1', FILE_SCHEMA = 'frontier-browser-file-v1';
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

/** Whether `privateKey` is the key of `publicKey`: it signs one fixed text, which is no transaction and nothing else. */
async function fits(subtle, privateKey, publicKey) {
  const text = new TextEncoder().encode('WYLLS: is this the same key?');
  try { return await subtle.verify(ED25519, publicKey, await subtle.sign(ED25519, privateKey, text), text) === true; } catch { return false; }
}
/** One key as two objects: the locked one and the copy. Between the two its bytes are outside only encrypted, with a key of this one moment that cannot be exported either. Throws where a browser cannot. */
async function twice(subtle) {
  const made = await subtle.generateKey(ED25519, true, ['sign', 'verify']), once = await subtle.generateKey({ name: 'AES-GCM', length: 256 }, false, ['wrapKey', 'unwrapKey']);
  const how = { name: 'AES-GCM', iv: globalThis.crypto.getRandomValues(new Uint8Array(12)) };
  const privateKey = await subtle.unwrapKey('pkcs8', await subtle.wrapKey('pkcs8', made.privateKey, once, how), once, how, ED25519, false, ['sign']);
  if (!storedPrivateKeyOk(privateKey) || !await fits(subtle, privateKey, made.publicKey)) throw new TypeError('no copy');
  return [{ privateKey, publicKey: made.publicKey }, made.privateKey];
}
/** A new key: `{pair: {privateKey, publicKey, address}, copy}`; `copy` null unless asked for (`copied`) and possible. */
async function generate(subtle, copied = false) {
  let pair = null, copy = null;
  if (copied) try { [pair, copy] = await twice(subtle); } catch { /* no file for this village: made as it always was */ }
  // extractable = false: the private key cannot be exported, wrapped or read; only `sign` may use it
  try { pair ??= await subtle.generateKey(ED25519, false, ['sign', 'verify']); } catch { fail('NoEd25519', 'this browser cannot make an Ed25519 key'); }
  const raw = new Uint8Array(await subtle.exportKey('raw', pair.publicKey));
  if (raw.length !== 32) fail('NoEd25519', 'unexpected public key');
  return { pair: { privateKey: pair.privateKey, publicKey: pair.publicKey, address: toBase58(raw) }, copy };
}
/** The record of one village's two keys, as `load` takes it. */
const recordOf = (own, play) => ({ schema: BROWSER_KEY_SCHEMA, cluster: 'devnet', devnet_only: true, own, play, savedAt: Date.now() });

/**
 * Two new keys, KEPT before anybody gets their address: written only if nothing is there yet (another tab may have started
 * meanwhile), with the copy in the same transaction, then read again: what is there is what the page goes on with. A copy
 * that cannot be kept, or does not come back as this key, costs the file and not the start.
 */
async function begin(store, scope, subtle, copied) {
  const { pair: own, copy } = await generate(subtle, copied), { pair: play } = await generate(subtle), at = w => besideKey(scope, w, own.address);
  const none = { [at('file')]: { schema: FILE_SCHEMA, state: 'none', at: Date.now() } }, first = more => store.change(STORE, [scope], ([v]) => (v === null ? { [scope]: recordOf(own, play), ...more } : null));
  try {
    const kept = !!copy && await first({ [at('copy')]: { schema: COPY_SCHEMA, address: own.address, key: copy, savedAt: Date.now() } }).then(() => true, () => false);
    if (!kept) await first(none);
    const there = await load(store, scope, subtle);
    if (kept && there?.own.address === own.address && !await fits(subtle, (await store.get(STORE, at('copy')))?.key, own.publicKey)) await store.change(STORE, [scope], () => ({ ...none, [at('copy')]: null }));
    return there ?? fail('NoIndexedDB');
  } catch { fail('NoIndexedDB', 'this browser could not keep the key'); }
}

/** What the part of the page that comes with a recovery file is handed (frecovery-key.mjs `use`). `open`: the store all of it lies in. */
export const RECOVERY_PARTS = Object.freeze({ open: (idb = globalThis.indexedDB) => openKeyStore({ idb, db: BROWSER_KEY_DB }), load, generate, fits, recordOf, besideKey, fromBase58, STORE, COPY_SCHEMA, FILE_SCHEMA });

let copies = true;
/** Whether a village that starts in this page gets the copy for its recovery file. controller.mjs says it at the press, by what the world's gateway says of a prize. */
export const keepCopies = on => { copies = on; };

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
export function openBrowserKey({ cluster, scope, create = true, copied = copies, idb = globalThis.indexedDB, subtle = globalThis.crypto?.subtle } = {}) {
  const allowed = browserKeyAllowed({ cluster });
  if (!allowed.ok) return Promise.reject(Object.assign(new Error('a browser key is for a devnet world only'), { code: allowed.code }));
  if (typeof scope !== 'string' || !scope.startsWith('browser-key:')) return Promise.reject(Object.assign(new Error('BrowserKeyScope'), { code: 'BrowserKeyScope' }));
  if (live) return live.scope === scope ? Promise.resolve(live) : Promise.reject(Object.assign(new Error('this page already holds another world\'s browser key'), { code: 'BrowserKeyScope' }));
  if (opening && opening.scope === scope && (opening.create || !create)) return opening.p;
  const p = make({ scope, create, copied, idb, subtle }).then(h => { if (h && !live) live = h; return h ? live : null; }).finally(() => { if (opening?.p === p) opening = null; });
  opening = { scope, create, p };
  return p;
}

async function make({ scope, create, copied, idb, subtle }) {
  if (!subtle?.generateKey || !subtle.sign) fail('NoEd25519', 'this browser cannot make an Ed25519 key');
  const store = await openKeyStore({ idb, db: BROWSER_KEY_DB });
  let kept, reused = true;
  try {
    kept = await load(store, scope, subtle);
    if (!kept) {
      if (!create) return null;
      reused = false;
      kept = await begin(store, scope, subtle, copied);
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
