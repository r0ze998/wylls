# Privy spike (item 25-3), local only

Off by default. `node permutation-gateway/spikes/privy/serve.mjs --privy-spike --port <port>` serves a page on
127.0.0.1 that runs a **mock** embedded wallet (no Privy app id, no network) through the real `web/wallet.mjs`, plus
the device-session-key flow of owner decision Q2 a. `?auto=1` runs every step.

The Privy app id goes in exactly one place: `provider.mjs` (`config.appId`), filled by the server from the
environment variable `WYLLS_PRIVY_APP_ID` (Grok's secure input only, never committed, never on argv, never logged).

Findings, comparison and risks: [docs/frontier/PRIVY-SPIKE.md](../../../docs/frontier/PRIVY-SPIKE.md).
