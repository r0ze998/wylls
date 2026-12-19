// item 25-3 Privy spike — the LOCAL spike server. Off unless asked: it starts only with the flag `--privy-spike` and an
// explicit `--port`, binds 127.0.0.1 only, and serves three things:
//   /                    the spike page (spikes/privy/index.html)
//   /spike/<file>        this directory's files
//   /permutation-server/web/<path>  permutation-server/web (read-only): the page imports the REAL web/wallet.mjs and
//                        session.mjs, by the same relative paths that work in Node (../../../permutation-server/web/…)
//   /spike-config.json   { provider: 'mock' | 'privy', appId? }
//
// The Privy app id: ONLY from the environment variable WYLLS_PRIVY_APP_ID (Grok's secure input, owner question
// Q-I25-3-1). Never argv (visible in `ps`), never a file in the repo, never printed: the log says "set" or "unset".
// Without it the page runs the mock provider and the CSP is exactly the herald's page policy (WEB_CSP).
//   node permutation-gateway/spikes/privy/serve.mjs --privy-spike --port 41201
import http from 'node:http';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const WEB = path.resolve(HERE, '../../../permutation-server/web');

/** frontier-node/crates/herald/src/server.rs WEB_CSP, byte for byte (pinned by test/privy-spike.test.mjs). */
export const WEB_CSP = "default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; worker-src 'self'; connect-src 'self'; img-src 'self' data:; style-src 'self'; object-src 'none'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'";

/**
 * What Privy's embedded wallet needs added (https://docs.privy.io/security/implementation-guide/content-security-policy,
 * read 2026-12-07). WalletConnect / Coinbase walletlink origins are left out: they serve EXTERNAL wallets, which the
 * page already reaches through the Wallet Standard. Privy's page also asks `style-src 'unsafe-inline'` and
 * `img-src blob:`: added only in the privy variant, and listed as a risk in docs/frontier/PRIVY-SPIKE.md.
 */
export const PRIVY_CSP_ADD = Object.freeze({
  'script-src': ['https://challenges.cloudflare.com'],
  'connect-src': ['https://auth.privy.io', 'https://*.rpc.privy.systems'],
  'frame-src': ['https://auth.privy.io', 'https://challenges.cloudflare.com'],
  'child-src': ['https://auth.privy.io'],
  'style-src': ["'unsafe-inline'"],
  'img-src': ['blob:'],
});

/** The spike page's CSP: WEB_CSP, plus PRIVY_CSP_ADD when `privy`. */
export function spikeCsp({ privy = false } = {}) {
  if (!privy) return WEB_CSP;
  const dirs = new Map(WEB_CSP.split(';').map(s => s.trim()).filter(Boolean).map(s => { const [k, ...v] = s.split(/\s+/); return [k, v]; }));
  for (const [k, add] of Object.entries(PRIVY_CSP_ADD)) dirs.set(k, [...(dirs.get(k) ?? ["'self'"]), ...add]);
  return [...dirs].map(([k, v]) => `${k} ${v.join(' ')}`).join('; ');
}

/** argv → `{ok, port}` or `{ok:false, error}`. The flag is required; so is an explicit port. */
export function parseArgs(argv) {
  if (!argv.includes('--privy-spike')) return { ok: false, error: 'the Privy spike server is off: pass --privy-spike' };
  const i = argv.indexOf('--port');
  const port = i >= 0 ? Number(argv[i + 1]) : NaN;
  if (!Number.isInteger(port) || port < 1024 || port > 65535) return { ok: false, error: 'pass --port <1024–65535>' };
  for (const a of argv) if (/app.?id/i.test(a)) return { ok: false, error: 'the app id comes only from the environment (WYLLS_PRIVY_APP_ID), never argv' };
  return { ok: true, port };
}

/** The page's config answer. The app id is in it only when set (the browser needs it to talk to Privy). */
export function configOf(appId) {
  const id = typeof appId === 'string' ? appId.trim() : '';
  return id ? { provider: 'privy', appId: id } : { provider: 'mock' };
}

const TYPES = { '.html': 'text/html; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png' };

/** A file under `root` for a URL path, or null (no `..`, no dot files, no backslash). */
export function safeFile(root, rel) {
  let p;
  try { p = decodeURIComponent(rel); } catch { return null; }
  if (!p || p.includes('\\') || p.includes('\0') || p.split('/').some(s => s === '..' || s.startsWith('.'))) return null;
  const full = path.resolve(root, p);
  return full.startsWith(root + path.sep) ? full : null;
}

/** The one line the CLI prints: says whether the app id is set, never the id. */
export const startLine = s => `privy spike: ${s.url}  provider=${s.provider}  privy app id: ${s.provider === 'privy' ? 'set (not shown)' : 'unset (mock)'}`;

/** Start the server: resolves `{server, url, provider, close()}`. */
export function startSpikeServer({ port, appId = process.env.WYLLS_PRIVY_APP_ID, host = '127.0.0.1' } = {}) {
  const config = configOf(appId);
  const csp = spikeCsp({ privy: config.provider === 'privy' });
  const base = { 'x-content-type-options': 'nosniff', 'referrer-policy': 'no-referrer', 'x-frame-options': 'DENY', 'cache-control': 'no-store', connection: 'close' };
  const server = http.createServer(async (req, res) => {
    const send = (status, type, body) => { res.writeHead(status, { ...base, 'content-security-policy': csp, 'content-type': type }); res.end(body); };
    if (req.method !== 'GET') return send(405, 'text/plain', 'GET only');
    const url = new URL(req.url, 'http://x');
    let file = null;
    if (url.pathname === '/') file = path.join(HERE, 'index.html');
    else if (url.pathname === '/spike-config.json') return send(200, 'application/json', JSON.stringify(config));
    else if (url.pathname.startsWith('/spike/')) file = safeFile(HERE, url.pathname.slice(7));
    else if (url.pathname.startsWith('/permutation-server/web/')) file = safeFile(WEB, url.pathname.slice('/permutation-server/web/'.length));
    if (!file) return send(404, 'text/plain', 'not found');
    try { send(200, TYPES[path.extname(file)] ?? 'application/octet-stream', await readFile(file)); } catch { send(404, 'text/plain', 'not found'); }
  });
  return new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(port, host, () => {
      const url = `http://${host}:${server.address().port}/`;
      resolve({ server, url, provider: config.provider, close: () => new Promise(r => { server.close(() => r()); server.closeAllConnections(); }) });
    });
  });
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const a = parseArgs(process.argv.slice(2));
  if (!a.ok) { console.error(a.error); process.exit(2); }
  console.log(startLine(await startSpikeServer({ port: a.port })));
}
