// item 25-3 Privy spike — choosing the provider. The ONLY place the Privy app id is used.
//
// `config` comes from the spike server's GET /spike-config.json. The server reads the app id from the environment
// variable WYLLS_PRIVY_APP_ID (filled through Grok's secure input, Q-I25-3-1) and never from a file in the repo, a
// URL, argv or a log. Without it the page runs the mock (mock-privy.mjs): no app id, no network.
import { createMockPrivy } from './mock-privy.mjs';

export async function loadProvider(config, { onPrompt } = {}) {
  if (config?.provider === 'privy') {
    // ┌──────────────────────────────────────────────────────────────────────────────────────────────────────────┐
    // │ THE PRIVY APP ID GOES HERE: `config.appId` (from WYLLS_PRIVY_APP_ID on the spike server).                │
    // │ Second half of the spike (not in this PR — needs the app id and an npm dependency):                      │
    // │   import Privy, { LocalStorage } from '@privy-io/js-sdk-core';                                           │
    // │   const privy = new Privy({ appId: config.appId, clientId: config.clientId, storage: new LocalStorage() }); │
    // │   …email OTP login, create the Solana embedded wallet, then register it with the page as a Wallet        │
    // │   Standard wallet (the mock's `login()` shows the exact shape web/wallet.mjs needs).                     │
    // │ The page's CSP must then allow Privy's origins: serve.mjs `spikeCsp({ privy: true })`.                   │
    // └──────────────────────────────────────────────────────────────────────────────────────────────────────────┘
    throw Object.assign(new Error('the Privy SDK is not bundled in this spike (first half); see docs/frontier/PRIVY-SPIKE.md'), { code: 'PrivySdkNotBundled' });
  }
  return createMockPrivy({ onPrompt });
}
