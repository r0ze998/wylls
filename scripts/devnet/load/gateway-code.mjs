// gateway-code: the gateway's REAL cap and failover code, loaded key-free and without node_modules
// (p2-w4-load-cutover-harness-1223).
//
// The harness must test the code the live World 4 gateway runs, not a copy of its rules. Two of the modules it needs
// cannot be imported as they are in the key-free CI job (`devnet-dry-run`: no `npm ci`), because their import chain
// reaches @solana/web3.js:
//
//   permutation-gateway/src/frontier/join-sponsor.mjs   (JoinSponsorBook: daily / wallet / network / guest caps)
//   permutation-gateway/src/guards.mjs                  (RateLimiter, addressBucket, clientIp)
//
// Both use that chain for two names only: `LAMPORTS_PER_SOL` (a constant) and `RouteError` (a 10-line class in
// routes/errors.mjs, whose own imports are the chain). So this loader reads the two source files, replaces EXACTLY
// those import lines with the stand-ins below, and imports the result from a `data:` URL: every other byte that runs
// is the repository's. (The book's address-tags.mjs has no such chain: that file itself runs, by its whole URL.) If an
// import line of either file ever changes, the loader throws (it never guesses), and the harness test `the loader runs the
// gateway's own source` fails until this file is updated.
//
// permutation-gateway/src/frontier/rpc-fallback.mjs has no imports and is imported directly.
//
// Nothing here generates, derives or uses a key; nothing is written to disk.
import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { fileURLToPath, pathToFileURL } from 'node:url';

export * as rpcFallback from '../../../permutation-gateway/src/frontier/rpc-fallback.mjs';

export const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');
const GW = path.join(REPO_ROOT, 'permutation-gateway/src');

/** routes/errors.mjs `RouteError`, verbatim (the class body is compared with the source at load). */
const ROUTE_ERROR_CLASS = `export class RouteError extends Error {
  constructor(status, message, code = null, extra = {}) {
    super(message);
    this.status = status;
    this.code = code;
    this.extra = extra;
  }
}`;

const dataUrl = src => `data:text/javascript;base64,${Buffer.from(src, 'utf8').toString('base64')}`;
const sha256 = s => createHash('sha256').update(s).digest('hex');

/** Replace one exact import line (it must be there once); the list of every other import line must be `allowed`. */
function transplant(file, src, swaps, allowed) {
  let out = src;
  for (const [line, to] of swaps) {
    const n = out.split(line).length - 1;
    if (n !== 1) throw new Error(`gateway-code: ${file} no longer has the import line \`${line}\` exactly once (found ${n}); update scripts/devnet/load/gateway-code.mjs`);
    out = out.replace(line, to);
  }
  const left = [...out.matchAll(/^import\s[^\n]*$/gm)].map(m => m[0]);
  for (const l of left) {
    if (!allowed.some(a => l === a || l.startsWith(a))) throw new Error(`gateway-code: ${file} has an import this loader does not know: \`${l}\`; update scripts/devnet/load/gateway-code.mjs`);
  }
  return out;
}

let loaded = null;

/**
 * → `{JoinSponsorBook, sponsorJoinLimits, sponsorJoinConfigProblems, operatorDay, ipTag, DEVNET_WORST, SPONSOR_*,
 *     RateLimiter, addressBucket, clientIp, RouteError, errorResponse, sources}`.
 * `sources`: the repository files that ran, with their sha256 (written into every report).
 */
export async function loadGatewayCode() {
  if (loaded) return loaded;
  const read = rel => fs.readFileSync(path.join(GW, rel), 'utf8');
  const errorsSrc = read('routes/errors.mjs');
  if (!errorsSrc.includes(ROUTE_ERROR_CLASS)) throw new Error('gateway-code: routes/errors.mjs RouteError changed; update ROUTE_ERROR_CLASS in scripts/devnet/load/gateway-code.mjs');
  const errorsUrl = dataUrl(`${ROUTE_ERROR_CLASS}\n`);
  const guardsSrc = read('guards.mjs');
  const guardsUrl = dataUrl(transplant('guards.mjs', guardsSrc, [
    ["import { LAMPORTS_PER_SOL } from '@solana/web3.js';", 'const LAMPORTS_PER_SOL = 1_000_000_000;'],
    ["import { RouteError } from './routes/errors.mjs';", `import { RouteError } from '${errorsUrl}';`],
  ], ["import { isIP } from 'node:net';", "import { RouteError } from 'data:"]));
  const bookSrc = read('frontier/join-sponsor.mjs');
  const bookUrl = dataUrl(transplant('frontier/join-sponsor.mjs', bookSrc, [
    ["import { isSecret, newSecret, put, sortKeys, tagOf } from './address-tags.mjs';", `import { isSecret, newSecret, put, sortKeys, tagOf } from '${pathToFileURL(path.join(GW, 'frontier/address-tags.mjs')).href}';`],
    ["import { addressBucket } from '../guards.mjs';", `import { addressBucket } from '${guardsUrl}';`],
    ["import { RouteError } from '../routes/errors.mjs';", `import { RouteError } from '${errorsUrl}';`],
  ], ["import { createHash } from 'node:crypto';", "import { isSecret, newSecret, put, sortKeys, tagOf } from 'file:", "import { addressBucket } from 'data:", "import { RouteError } from 'data:"]));
  const [errors, guards, book] = await Promise.all([import(errorsUrl), import(guardsUrl), import(bookUrl)]);
  const { RouteError } = errors;
  /** routes/errors.mjs `errorResponse` for a RouteError (the only kind the mock gateway throws), as the source has it. */
  const want = "if (e instanceof RouteError) return { status: e.status, body: { error: e.message, code: e.code, ...e.extra }, log: e.status >= 500, ...(e.headers ? { headers: e.headers } : {}) };";
  if (!errorsSrc.includes(want)) throw new Error('gateway-code: routes/errors.mjs errorResponse changed; update scripts/devnet/load/gateway-code.mjs');
  const errorResponse = e => {
    if (e instanceof RouteError) return { status: e.status, body: { error: e.message, code: e.code, ...e.extra }, log: e.status >= 500, ...(e.headers ? { headers: e.headers } : {}) };
    return { status: 500, body: { error: 'internal error', code: null }, log: true };
  };
  loaded = Object.freeze({
    ...book, RateLimiter: guards.RateLimiter, addressBucket: guards.addressBucket, clientIp: guards.clientIp,
    IP_LIMITS: guards.IP_LIMITS, SIGNER_LIMITS: guards.SIGNER_LIMITS, RouteError, errorResponse,
    sources: Object.freeze([
      ['permutation-gateway/src/frontier/join-sponsor.mjs', bookSrc], ['permutation-gateway/src/frontier/address-tags.mjs', read('frontier/address-tags.mjs')],
      ['permutation-gateway/src/guards.mjs', guardsSrc],
      ['permutation-gateway/src/routes/errors.mjs', errorsSrc],
      ['permutation-gateway/src/frontier/rpc-fallback.mjs', read('frontier/rpc-fallback.mjs')],
    ].map(([file, src]) => Object.freeze({ file, sha256: sha256(src) }))),
  });
  return loaded;
}

/**
 * The public listener's per-address limits of the routes the soak drives, read from the gateway's source text
 * (app.mjs FRONTIER_IP_LIMITS and routes/devnet-play.mjs DEVNET_PLAY_IP_LIMITS; neither file can be imported without
 * node_modules). A route whose line is missing or unreadable throws.
 */
export function publicRouteLimits() {
  const app = fs.readFileSync(path.join(GW, 'frontier/app.mjs'), 'utf8');
  const play = fs.readFileSync(path.join(GW, 'frontier/routes/devnet-play.mjs'), 'utf8');
  const pick = (src, key, file) => {
    const at = src.indexOf(`${key}: { burst: `);
    const m = at < 0 ? null : /^: \{ burst: ([0-9_]+), perSecond: ([0-9./ ]+) \}/.exec(src.slice(at + key.length));
    if (!m) throw new Error(`gateway-code: no limit line for ${key} in ${file}; update scripts/devnet/load/gateway-code.mjs`);
    const [a, b] = m[2].split('/').map(s => Number(s.trim()));
    return Object.freeze({ burst: Number(m[1].replaceAll('_', '')), perSecond: b ? a / b : a });
  };
  return Object.freeze({
    'GET /f/season': pick(app, "'GET /f/season'", 'app.mjs'),
    'GET /f/sponsor/join': pick(app, "'GET /f/sponsor/join'", 'app.mjs'),
    'POST /f/join': pick(app, "'POST /f/join'", 'app.mjs'),
    'POST /f/relay': pick(app, "'POST /f/relay'", 'app.mjs'),
    'POST /f/devnet-play/act/sponsored': pick(play, '[DEVNET_SPONSORED_ACT_ROUTE]', 'routes/devnet-play.mjs'),
  });
}
