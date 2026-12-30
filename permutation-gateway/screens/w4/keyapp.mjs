// A VISITOR'S OWN KEY APP, AS A STAND-IN (launch-lane7, 2026-12-30), for the checks of World 4's start screen that run without a browser (../../test/web-frontier-come-back.test.mjs).
// It says what the Wallet Standard asks an app to say: a name, the network it is on, what it can do, and an address made of one repeated byte. It holds no key: asked to sign, it refuses and counts the
// request. (It stands here and not in the test, as ../ws07/nokey-page.mjs does for the screen checks: scripts/ci/scan-node-key-tests.mjs takes a test that writes the names of the two signing features for one
// that signs, and no key-free job would run it. This file is part of what is reviewed of the test.)
import { encode } from '../../client/src/base58.mjs';

/**
 * `keyApp('Phantom', { net, trusts })` → the app, with the test's own handles: `move(net)` changes its network and tells a page it is joined to, as an app does (`change`, with its list of accounts);
 * `asked` what it was asked (`connect`, `silent`), `signs` how often it was asked to sign. `trusts`: it answers a page it knows without a window of its own.
 */
export function keyApp(name, { net = 'devnet', trusts = true, byte = 0x41 } = {}) {
  const account = Object.freeze({ address: encode(new Uint8Array(32).fill(byte)), publicKey: new Uint8Array(32).fill(byte), chains: [], features: [] }), told = new Set(), refuse = async () => { app.signs++; throw new Error('a stand-in: it has no key'); };
  const app = {
    version: '1.0.0', name, icon: '', chains: [`solana:${net}`], accounts: [], asked: [], signs: 0, address: account.address,
    features: {
      'standard:connect': { version: '1.0.0', connect: async how => { app.asked.push(how?.silent ? 'silent' : 'connect'); if (how?.silent && !trusts) return { accounts: [] }; app.accounts = [account]; return { accounts: app.accounts }; } },
      'standard:events': { version: '1.0.0', on: (_what, f) => { told.add(f); return () => told.delete(f); } },
      'solana:signTransaction': { version: '1.0.0', supportedTransactionVersions: ['legacy', 0], signTransaction: refuse },
      'solana:signMessage': { version: '1.0.0', signMessage: refuse },
    },
    move(to) { app.chains = [`solana:${to}`]; app.accounts = to === 'devnet' ? [account] : []; for (const f of told) f({ chains: app.chains, accounts: app.accounts }); },
  };
  return app;
}
