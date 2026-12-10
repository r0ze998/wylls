// item 25-3 Privy spike — a MOCK of what Privy's embedded Solana wallet looks like to our page: after a (fake) login a
// Wallet Standard wallet is registered with the standard's two events, exactly as an extension or Privy's own
// Wallet Standard registration would. web/wallet.mjs then lists and connects it unchanged.
//
// It runs with NO app id and NO network. The key is a memory-only non-extractable Ed25519 CryptoKey (gone on reload),
// standing in for the embedded wallet's key that Privy keeps outside the page. Signatures are real Ed25519 so the
// page's own checks (session.mjs verify, fchainio sameMessage) run for real.
//
// What the real provider must match (docs/frontier/PRIVY-SPIKE.md §4): `standard:connect`, `solana:signMessage`
// returning the 64-byte raw signature over the exact message bytes, `solana:signTransaction` with
// `supportedTransactionVersions` including 'legacy', and `chains` including the page's chain ('solana:devnet').
import { encode as toBase58 } from '../../../permutation-server/web/sdk/base58.mjs';
import { parseTransaction, wireTransaction } from '../../../permutation-server/web/sdk/solana-tx.mjs';

export const MOCK_NAME = 'Privy (mock, no app id)';
const ICON = 'data:image/svg+xml;base64,' + btoa('<svg xmlns="http://www.w3.org/2000/svg" width="32" height="32"><rect width="32" height="32" rx="6" fill="#222"/><text x="16" y="22" font-size="16" text-anchor="middle" fill="#fff">P</text></svg>');
const ED25519 = { name: 'Ed25519' };

/**
 * `createMockPrivy({chains, onPrompt})` → `{login(email), logout(), wallet, prompts}`. `onPrompt(kind)` is told each
 * time the real provider would show the player a confirmation (connect / signMessage / signTransaction): the spike
 * counts them to show the wallet appears only at join-type moments.
 */
export function createMockPrivy({ chains = ['solana:devnet', 'solana:localnet'], onPrompt = () => {}, target = globalThis.window } = {}) {
  let key = null; let account = null; let user = null; let wallet = null;
  const listeners = new Set();
  const emit = props => { for (const f of listeners) { try { f(props); } catch { /* ignore */ } } };
  const sign = async bytes => new Uint8Array(await crypto.subtle.sign(ED25519, key.privateKey, Uint8Array.from(bytes)));
  const needKey = () => { if (!key) throw Object.assign(new Error('not logged in'), { code: 4100 }); };

  function makeWallet() {
    return {
      version: '1.0.0', name: MOCK_NAME, icon: ICON, chains: Object.freeze([...chains]),
      get accounts() { return account ? [account] : []; },
      features: {
        'standard:connect': { version: '1.0.0', connect: async () => { needKey(); onPrompt('connect'); return { accounts: [account] }; } },
        'standard:disconnect': { version: '1.0.0', disconnect: async () => {} },
        'standard:events': { version: '1.0.0', on: (ev, f) => { if (ev !== 'change') return () => {}; listeners.add(f); return () => listeners.delete(f); } },
        'solana:signMessage': {
          version: '1.0.0',
          signMessage: async (...inputs) => { needKey(); onPrompt('signMessage'); return Promise.all(inputs.map(async ({ message }) => { const m = Uint8Array.from(message); return { signedMessage: m, signature: await sign(m) }; })); },
        },
        'solana:signTransaction': {
          version: '1.0.0', supportedTransactionVersions: Object.freeze(['legacy', 0]),
          signTransaction: async (...inputs) => {
            needKey(); onPrompt('signTransaction');
            return Promise.all(inputs.map(async ({ transaction }) => {
              const t = parseTransaction(transaction);
              const i = t.signers.indexOf(account.address);
              if (i < 0) throw new Error('the embedded wallet is not a signer of this transaction');
              const sigs = t.signatures.slice(); sigs[i] = await sign(t.message);
              return { signedTransaction: wireTransaction(t.message, sigs) };
            }));
          },
        },
      },
    };
  }

  return {
    get user() { return user; },
    get wallet() { return wallet; },
    /** Fake "login with email": makes the embedded wallet and registers it with the page (Wallet Standard events). */
    async login(email = 'player@example.invalid') {
      if (key) return wallet;
      key = await crypto.subtle.generateKey(ED25519, false, ['sign', 'verify']);
      const raw = new Uint8Array(await crypto.subtle.exportKey('raw', key.publicKey));
      account = Object.freeze({ address: toBase58(raw), publicKey: raw, chains: Object.freeze([...chains]), features: Object.freeze(['solana:signMessage', 'solana:signTransaction']) });
      user = Object.freeze({ id: 'mock-user', email });
      wallet = makeWallet();
      const register = api => api.register(wallet);
      // the standard's two directions: answer `app-ready` (page loaded first) and announce `register-wallet`
      target?.addEventListener?.('wallet-standard:app-ready', e => register(e.detail));
      target?.dispatchEvent?.(new CustomEvent('wallet-standard:register-wallet', { bubbles: false, cancelable: false, detail: register }));
      return wallet;
    },
    logout() { key = null; account = null; user = null; emit({ accounts: [] }); },
  };
}
