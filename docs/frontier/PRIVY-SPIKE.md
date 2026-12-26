# Privy spike: walletless entry, item 25 slice 3 (first half)

Status: first half, 2026-12-07. A local spike page that runs **without a Privy app id** (mock provider), plus this
comparison. The second half (the real Privy SDK, with the app id) waits for owner question **Q-I25-3-1**.

Owner decision **Q2 a** (2026-12-07 14:20): the first embedded-wallet trial is Privy, behind the Wallet Standard. The
wallet appears only at join, payment and prize moments. Every in-game action is signed by a **device session key**.
Related: Q1 b (the operator pays devnet Join fees, with a daily cap; item 25-1).

The design page these decisions cite ("Wylls 設計比較：ウォレットを見せない入口と収益の組み立て") is **not in the
repository**. This spike follows the decisions as written in the inbox note, and the code (code wins over docs).

## 1. Approaches compared

Researched 2026-12-07 on npm, GitHub and the vendors' public docs. "Size" is bundlephobia's min+gzip size for the
version shown, else npm's unpacked size.

| Approach | Package (latest) | Licence | Size | React needed? | Shows up in `getWallets()` itself? | How it fits Q2 a |
|---|---|---|---|---|---|---|
| **A. Privy embedded wallet, behind our own Wallet Standard wrapper** | `@privy-io/js-sdk-core` 0.82.0 | Apache-2.0 on npm; no public source repo | 107.6 KB min+gz (1.12 MB unpacked) | no (peer: viem) | **no**: Privy only *reads* `getWallets()` to find external wallets | good: we wrap its provider (`provider.request({method:'signMessage', params:{message: base64}})`) in the exact object `mock-privy.mjs` shows, and `web/wallet.mjs` takes it unchanged |
| A′. Privy React SDK | `@privy-io/react-auth` 3.52.2 | Apache-2.0 on npm; no public source repo | 652.7 KB min+gz (3.46.0) | **yes** (react 18/19) | no: `PrivyStandardWallet` exists but is handed out only by the hook `useStandardWallets()`, never registered | poor: our pages are plain ES modules with no React |
| **B. Privy server wallets + session signers** | `@privy-io/node` 0.43.0 | Apache-2.0 (public repo `privy-io/node-sdk`) | server only | no | n/a | poor for in-game actions: a "session signer" is a **P-256 authorization key**, and Privy's enclave does the ed25519 signing. Every action becomes a round trip to Privy (latency, rate limits, vendor uptime), and our on-chain `session` field is never used |
| **C. Turnkey** (non-Privy) | `@turnkey/sdk-browser` 8.10.0 (+ `@turnkey/solana`) | Apache-2.0, public source (`tkhq/sdk`) | 103.5 KB min+gz (8.9.0) | no | no | similar to A, with open source. Its `IndexedDbStamper` session also authorizes calls to Turnkey's API; it is not an on-chain key |
| C′. Phantom Connect (non-Privy) | `@phantom/browser-sdk` 2.0.5 | MIT on GitHub (no licence field on npm) | 139.5 KB min+gz | no | no (it reads `getWallets()`) | same shape as A, needs an app id from Phantom's portal |
| D. No vendor: our own device key only | none (WebCrypto) | ours | 0 | no | n/a | covers **in-game actions** only. Join, payment and prize still need a wallet, and that is what A/B/C are for |

Also checked and set aside: Web3Auth / MetaMask Embedded (`@web3auth/modal` 11.5.1, 574.9 KB min+gz, React peer),
Dynamic (`@dynamic-labs/sdk-react-core`, React, 11.6 MB unpacked) and Para (`@getpara/web-sdk` 3.31.0; its React SDK
needs wallet-adapter). None of them registers a Wallet Standard wallet.

**Recommendation: A + D.** Use Privy's plain-JS client (`js-sdk-core`) only at the wallet moments, wrapped as a
Wallet Standard wallet so `web/wallet.mjs` is not changed. In-game actions use our own non-extractable device key,
already supported on-chain as the Citizen's `session`. B is not needed. C (Turnkey) is the fallback if Privy's
closed-source client or its CSP needs turn out to be unacceptable.

OSS references read:
- [privy-io/examples](https://github.com/privy-io/examples): `privy-vanilla-starter` (plain JS on js-sdk-core: `new Privy({appId, clientId, storage})`, mounts the wallet iframe itself, signs through `getSolanaProvider().request`), and `examples/privy-next-solana` (React `useSignMessage`, `toSolanaWalletConnectors()` for external wallets).
- [privy-io/node-sdk](https://github.com/privy-io/node-sdk) (server wallets, signers).
- [wallet-standard/wallet-standard](https://github.com/wallet-standard/wallet-standard): the registration events `web/wallet.mjs` follows.
- [tkhq/sdk](https://github.com/tkhq/sdk) (Turnkey, `@turnkey/indexed-db-stamper`).
- [phantom/phantom-connect-sdk](https://github.com/phantom/phantom-connect-sdk).
- Privy docs: [CSP](https://docs.privy.io/security/implementation-guide/content-security-policy), [Solana sign a message](https://docs.privy.io/wallets/using-wallets/solana/sign-a-message), [session signers](https://docs.privy.io/wallets/using-wallets/session-signers/overview), [app clients / allowed origins](https://docs.privy.io/basics/get-started/dashboard/app-clients).

## 2. Our side: what a wallet must satisfy (`permutation-server/web/wallet.mjs`)

`unsupported(w, chain)` refuses a wallet unless **all** of these hold, checked in this order:
1. `features['standard:connect'].connect` is a function.
2. `features['solana:signTransaction'].signTransaction` is a function.
3. `supportedTransactionVersions` includes `'legacy'`. Every message the page builds is legacy (`sdk/solana-tx.mjs`
   `compileMessage`; the devnet depart message too).
4. `features['solana:signMessage'].signMessage` is a function.
5. `w.chains` includes the page's chain (`solana:devnet` for a devnet world, from `chainOf(cluster)`).

`connect` then needs an account (from `connect()`'s answer or `w.accounts`) whose `address` is a string, and whose
`chains` and `features` lists, when present, contain the chain and both sign features. Discovery is the standard's
two events (`wallet-standard:register-wallet` / `wallet-standard:app-ready`). A Privy wrapper must therefore
**register itself** through these events; Privy does not do this on its own.

The spike shows the mock passes 1–5 and connects through the real `wallet.mjs` (§6).

## 3. Signature shape: what we expect and what Privy returns

| Where | What is signed | What our code checks |
|---|---|---|
| On-chain, every player instruction (`frontier-abi` `player_prologue`) | the **legacy transaction message bytes** (plain Solana Ed25519 transaction signatures) | `actor` and `payer` must both be signers. `actor` is the Citizen's `wallet`, or its `session` key while unexpired (`SessionExpired`). `SetSession` takes the wallet only. Join (0x30) carries `session, session_expiry` as **data** (≤ now + 30 days) and needs the wallet and payer to sign |
| `wallet.mjs` `signTransaction` → `chainio.mjs` / `fchainio.mjs` | the legacy wire transaction; the wallet fills its own slot | the message must come back byte-identical (`sameMessage`) |
| `wallet.mjs` `signMessage` → `fsession.derive` | the fixed printable-ASCII key text | `signedMessage` must **equal** the text (`WalletAlteredMessage`), and the 64-byte signature must verify against the wallet address. The key seed is `sha256("PS/frontier-session/v1" ‖ signature)`, so it relies on **deterministic** Ed25519 |
| `fagent.signCommand` (agent commands), `people/profile.mjs` (profiles) | `PREFIX + canonical(command)` etc. | the signature must be 64 raw bytes |
| Gateway devnet routes (`permutation-gateway/src/frontier/devnet-play-act.mjs`) | the page's signed transaction | **exactly one signer**, which is both fee payer and actor |

What Privy returns: React's `useSignMessage` gives `{signature: Uint8Array}`. The plain-JS provider, REST and Node give
a **base64 string**. Privy's docs do not state "raw 64-byte Ed25519 over the exact bytes, no prefix". That is the
standard `solana:signMessage` meaning and very likely true, but it is **unverified until the second half**. The wrapper
must decode base64 to bytes, return `signedMessage` as the exact bytes asked, and the spike's checks (§6, step 6) must
then pass against the real wallet. Legacy-transaction support in Privy's Solana `signTransaction` is also unverified.

## 4. CSP

Today every game page uses the herald's `WEB_CSP` (`frontier-node/crates/herald/src/server.rs`; the launcher and
citizens pages use the same family):
`default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; worker-src 'self'; connect-src 'self'; img-src 'self' data:; style-src 'self'; object-src 'none'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'`

Privy's embedded wallet runs in an iframe from `auth.privy.io`. From Privy's CSP page, the minimum to add (the spike's
`PRIVY_CSP_ADD`):

| Directive | Add |
|---|---|
| `script-src` | `https://challenges.cloudflare.com` (Turnstile bot check) |
| `connect-src` | `https://auth.privy.io`, `https://*.rpc.privy.systems` |
| `frame-src` | `https://auth.privy.io`, `https://challenges.cloudflare.com` |
| `child-src` | `https://auth.privy.io` |
| `style-src` | `'unsafe-inline'` ← loosens our policy |
| `img-src` | `blob:` |

The WalletConnect and Coinbase walletlink origins on Privy's list are left out: they serve *external* wallets, which
the page already reaches through the Wallet Standard. Optional extras (hCaptcha, Telegram, a custom `privy.<domain>`)
are not needed for email login.

**Recommendation:** do not loosen the game page. Because of Q2 a the wallet is needed only at join, payment and
prize. Put those moments on a small **entry page** with its own relaxed CSP (the spike's `spikeCsp({privy:true})`),
and leave the game page under `WEB_CSP` (in-game actions use the device key, with no Privy code on the page). The
entry page and the game page are same-origin, so the device key in IndexedDB is shared.

## 5. Device session key (Q2 a)

- **Key:** `crypto.subtle.generateKey('Ed25519', extractable = false)`. The `CryptoKey` is kept in IndexedDB by
  structured clone (the same technique as `flocalplay-keystore.mjs`; references: builderz-labs/mission-control
  device-identity, element-web pickling). No key byte is ever in JavaScript.
- **Registration:** at Join, the embedded wallet signs **once**; the Join data carries the device key's public key as
  `session`, with expiry ≤ 30 days. The operator relay is the fee payer and adds its signature after checking the
  wallet's (Q1 b).
- **Play:** each action is a legacy transaction with signers `[payer = operator relay, actor = device key]`. No wallet.
- **New device, or after the 30-day expiry:** one wallet moment, `SetSession` (wallet as actor) with the new device
  key.

How this differs from today's code:
- `fsession.mjs` makes a **wallet-derived** key (the seed comes from the wallet's signature of a fixed text, kept as
  hex in `localStorage`): the same on every device, and backed up as hex. A device key is random, non-extractable and
  per device. It also does not rely on Privy's signatures being deterministic.
- The devnet page today makes **no** session key: the wallet signs and pays for every command (`fdevnetplay.mjs`,
  PLAY-DEVNET §2). Q2 a reverses that, and it needs the gateway's devnet routes to accept **two signers** (relay payer
  + device-key actor) instead of exactly one.

## 6. The spike (this PR)

Files: `permutation-gateway/spikes/privy/`. Nothing in `permutation-server/web` or the herald changed.

| File | What |
|---|---|
| `serve.mjs` | local server, **off unless `--privy-spike` and an explicit `--port`**, 127.0.0.1 only. Serves the page, its files and `permutation-server/web` read-only (the page imports the **real** `wallet.mjs`, `session.mjs` and `frontier/fsession.mjs`). CSP = herald `WEB_CSP` with no app id; `+ PRIVY_CSP_ADD` with one |
| `provider.mjs` | **the one place the Privy app id goes** (`config.appId`, boxed comment). With an id it throws `PrivySdkNotBundled` in this half |
| `mock-privy.mjs` | the mock embedded wallet: fake login, then a Wallet Standard registration of a memory-only non-extractable Ed25519 key |
| `device-key.mjs` | the device session key (§5) |
| `txshape.mjs` | Join-shaped and action-shaped legacy messages (signer layout only; placeholder program, not the real encoding) |
| `index.html`, `spike.css`, `spike.mjs` | the page; `?auto=1` runs every step |

Run: `node permutation-gateway/spikes/privy/serve.mjs --privy-spike --port 41201`, then open the printed URL.
**Where the app id goes:** set the environment variable `WYLLS_PRIVY_APP_ID` for that command, through Grok's secure
input only. The server reads it from the environment, never from argv (which it refuses), a file or a URL, and its
log says only "set (not shown)".

Results (headless Chromium, `--mute-audio`, mock provider): **17/17 checks pass**, and 17/17 again after a reload.
There were 0 requests to other origins and 0 CSP violations under the unchanged `WEB_CSP`. The checks show:
- `wallet.mjs` discovers the wallet and `unsupported()` finds no reason to refuse it on `solana:devnet`.
- The device key is non-extractable and comes back from IndexedDB.
- Join has signers [operator, wallet]: the wallet returned the message unchanged and its Ed25519 signature is over the
  legacy message bytes; the payer slot was left empty; all signatures verify after the relay co-signs. **Join cost
  exactly 1 wallet prompt.**
- 5 actions were signed by the device key and the relay, with **0 wallet prompts**.
- `signMessage` gives 64 raw bytes over the exact text; `fsession.derive` accepts it, and two signatures give the same
  key.

Node test: `permutation-gateway/test/privy-spike.test.mjs`, 6 tests, key-free. They cover the flag and port gate,
argv refusing the app id, `WEB_CSP` pinned to the herald's string byte for byte, the Privy CSP additions,
path-traversal refusal, and that the id is never baked into the page or the log line.

## 7. Risks

1. **Closed-source client.** Privy's browser packages have no public source repository, although npm says Apache-2.0.
   We would vendor a bundle we cannot review line by line (Turnkey's is open).
2. **CSP loosening.** `style-src 'unsafe-inline'` and a third-party iframe and script (Cloudflare Turnstile). Keep them
   on the entry page only (§4).
3. **Bundle and tooling.** Our pages have no bundler. js-sdk-core (≈108 KB min+gz, peer viem) would have to be
   pre-bundled to one ESM file and vendored, like `scripts/vendor-noble.mjs`.
4. **Vendor dependency at the wallet moments.** Join, payment and prize need Privy's servers and dashboard (allowed
   origins must list each page origin: localhost, the devnet tunnel, and Pages if used). In-game play does not.
5. **Unverified signature details** (§3): base64 vs bytes, no prefix, legacy transactions, deterministic signatures
   (only `fsession`'s derivation needs the last).
6. **One session per Citizen.** On-chain there is one `session`, so a second device's `SetSession` replaces the first
   device's key (Q-I25-3-2).
7. **Who pays for actions.** Each action's payer must sign. Q1 b covers Join; a device key holds no SOL (Q-I25-3-3).
8. **Same-origin script can use the device key** while the page runs (non-extractable ≠ unusable). This is the same
   exposure as today's `localStorage` hex seed, minus exfiltration. The key's power is bounded by what a session may
   do on-chain (no prize claim, no token moves).

## 8. Second half (after Q-I25-3-1)

1. Vendor `@privy-io/js-sdk-core` as one ESM bundle. Fill `provider.mjs` with email-OTP login, the Solana embedded
   wallet, and a Wallet Standard wrapper (base64 ↔ bytes) registered via the standard's events.
2. Run the same 17 checks against the real wallet, and record which unverified points in §3 hold.
3. Measure the entry page's CSP, cold-load size and time.
4. Then decide (owner) between keeping Privy and switching to the Turnkey fallback.

## 9. Doc ↔ code discrepancies found

- The design page cited by the inbox note is not in the repository (it could not be checked).
- `web/wallet.mjs` header: "the only two things a wallet ever signs here — the free message that makes the session
  key … and the Register / Claim transactions (… the gateway pays every fee, so the wallet needs no SOL)". The
  frontier page's wallet also signs agent commands (`fagent.mjs`) and profiles (`app.mjs` → `people/profile.mjs`), and
  on devnet it signs and **pays for** every command (`fdevnetplay.mjs`).
- `frontier/fsession.mjs` header: "Join registers the key's public key in the Citizen … the key then signs every
  player action except Join and SetSession". On devnet `fdevnetplay.mjs` registers the **wallet itself** as the
  session ("no in-game key is made"). Both are code; the header describes the local/demo path only.
- Inbox Q2 a says "device session key". The existing in-game key (`fsession.mjs`) is **wallet-derived** and the same
  on every device, so not a device key.
