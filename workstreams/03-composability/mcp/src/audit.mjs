// (2026-11-20, ③ public exposure) The audit log: one JSON line per HTTP request, for abuse investigation and quota
// disputes. Off unless a file is configured (WYLLS_MCP_AUDIT / WYLLS_MCP_PUBLIC_AUDIT).
//
// What a line holds: time, which server, method + path (no query; a path the server does not serve is "(other)"), status, duration, who (a kind and an id that is
// not a secret: a public key's id, or a salted hash of an owner link's id), the client address as a salted hash (or
// nothing), the JSON-RPC method, the tool name, the outcome (ok, or the tool's error code) and the answer's size.
// What a line NEVER holds: the Authorization header, a token, a code, a signature, a request body, tool arguments, an
// owner's wallet address, a raw IP address, a query string. (A wallet is public on chain, but tying a connection's
// network address to a wallet is exactly what the log must not make easy.)
//
// The salt is random per process unless one is configured: by default hashes cannot be linked across restarts. (The
// public server configures one per world: worldSaltFile / loadWorldSalt below, src/public-world.mjs.)
// The file is rotated once to `<file>.1` past `maxBytes`, so at most two files exist.
// Retention (MCP-6, owner 2026-12-02; `retentionDays`, off when null — the public server's setting decides, 14 days on
// a public origin): at start and then at most once an hour, a rotated file last written before the cut-off is deleted,
// and lines of the live file older than the cut-off are dropped (the file is rewritten through a 0600 temp file and a
// rename). A line whose time cannot be read is dropped with the old ones. A retention failure never fails a request.
import { appendFileSync, renameSync, statSync, readFileSync, writeFileSync, unlinkSync, chmodSync } from 'node:fs';
import { createHmac, randomBytes } from 'node:crypto';
import { isIP } from 'node:net';

const OUTCOME = /^[A-Za-z][A-Za-z0-9_]{0,47}$/;
const TOOL = /^[a-z][a-z0-9_]{0,63}$/;
const RPC = /^[a-z][a-zA-Z/_]{0,47}$/;

export const RETENTION_CHECK_MS = 60 * 60_000;

/**
 * Drops what is older than `cutoff` (ms) from an audit file and its rotated `<file>.1`. → {removedFile, droppedLines}.
 * Lines are JSON with `t` (ISO time); the kept lines are written back in order. Nothing is touched when nothing is old.
 */
export function pruneAudit(file, cutoff) {
  const out = { removedFile: false, droppedLines: 0 };
  try { if (statSync(`${file}.1`).mtimeMs < cutoff) { unlinkSync(`${file}.1`); out.removedFile = true; } } catch { /* no rotated file */ }
  let text;
  try { text = readFileSync(file, 'utf8'); } catch { return out; }
  const lines = text.split('\n').filter(l => l !== '');
  const fresh = l => { try { const t = Date.parse(JSON.parse(l).t); return Number.isFinite(t) && t >= cutoff; } catch { return false; } };
  const kept = lines.filter(fresh);
  if (kept.length === lines.length) return out;
  const tmp = `${file}.${process.pid}.tmp`;
  writeFileSync(tmp, kept.map(l => `${l}\n`).join(''), { mode: 0o600 });
  renameSync(tmp, file);
  out.droppedLines = lines.length - kept.length;
  return out;
}

/**
 * (Q-RECS-7 (1), r0ze 2026-12-02 omakase, MCP-6) The audit salt fixed PER WORLD: a 0600 file beside the audit log, named
 * by the program and the world record's address (`<audit>.salt.<program>.<world>`), made once with 32 random bytes and
 * read again on every start for that world — hashes link across restarts within one world and never across worlds. The
 * operator destroys it (deleting the file) when the world is retired; a new file starts unlinkable hashes.
 * → the file's path. Names are base58 addresses; anything else is refused (no path tricks).
 */
export function worldSaltFile(auditFile, programId, worldAddress) {
  const ok = x => typeof x === 'string' && /^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(x);
  if (!auditFile || !ok(programId) || !ok(worldAddress)) throw new Error('world salt: an audit file and base58 program / world addresses are needed');
  return `${auditFile}.salt.${programId}.${worldAddress}`;
}
/** The salt in `file` (made 0600 when absent; a file readable by group or others is set back to 0600). → hex text. */
export function loadWorldSalt(file) {
  try { writeFileSync(file, randomBytes(32).toString('hex'), { mode: 0o600, flag: 'wx' }); } catch (e) { if (e?.code !== 'EEXIST') throw e; }
  if ((statSync(file).mode & 0o077) !== 0) chmodSync(file, 0o600);
  const s = readFileSync(file, 'utf8').trim();
  if (!/^[0-9a-f]{64}$/.test(s)) throw new Error('world salt: the salt file is not 64 hex characters');
  return s;
}

export function createAudit({ file = null, write = null, salt = null, ip = 'hash', maxBytes = 10 * 1024 * 1024, now = Date.now, server = 'owner', retentionDays = null } = {}) {
  if (!file && !write) return null;
  if (!['hash', 'off'].includes(ip)) throw new Error('audit ip: hash or off');
  if (retentionDays !== null && !(Number.isInteger(retentionDays) && retentionDays >= 1 && retentionDays <= 366)) throw new Error('audit retention: null or 1 to 366 days');
  const key = salt ? Buffer.from(String(salt)) : randomBytes(32);
  const hash = v => createHmac('sha256', key).update(String(v)).digest('hex').slice(0, 16);
  let size = 0;
  if (file) { try { size = statSync(file).size; } catch { size = 0; } }
  // (MCP-6) retention: only for a file this audit owns, only when asked for
  let prunedAt = -Infinity;
  const retain = () => {
    if (retentionDays === null || !file || now() - prunedAt < RETENTION_CHECK_MS) return;
    prunedAt = now();
    try { pruneAudit(file, now() - retentionDays * 86_400_000); try { size = statSync(file).size; } catch { size = 0; } } catch { /* retention never fails a request */ }
  };
  retain();
  const out = write ?? (line => {
    retain();
    if (size + line.length > maxBytes && size > 0) { try { renameSync(file, `${file}.1`); } catch { /* the next append starts a new file anyway */ } size = 0; }
    appendFileSync(file, line, { mode: 0o600 });
    size += line.length;
  });
  return {
    hash,
    /**
     * @param {object} e  {route, status, ms, who?: {kind, id?, linkId?}, addr?, rpc?, tool?, outcome?, bytes?}
     */
    record(e) {
      const who = e.who ? { kind: String(e.who.kind), ...(e.who.id ? { id: String(e.who.id).slice(0, 32) } : {}), ...(e.who.linkId ? { id: `l:${hash(`link:${e.who.linkId}`)}` } : {}) } : { kind: 'none' };
      const line = {
        t: new Date(now()).toISOString(),
        srv: server,
        route: String(e.route ?? '').slice(0, 80),
        status: Number(e.status) || 0,
        ms: Math.max(0, Math.round(Number(e.ms) || 0)),
        who,
        ...(ip === 'hash' && e.addr ? { addr: hash(`addr:${e.addr}`) } : {}),
        ...(e.rpc && RPC.test(e.rpc) ? { rpc: e.rpc } : {}),
        ...(e.tool && TOOL.test(e.tool) ? { tool: e.tool } : e.tool ? { tool: '(unknown)' } : {}),
        ...(e.outcome && OUTCOME.test(e.outcome) ? { outcome: e.outcome } : {}),
        ...(Number.isInteger(e.bytes) ? { bytes: e.bytes } : {}),
      };
      try { out(`${JSON.stringify(line)}\n`); } catch { /* an audit failure never fails a request */ }
    },
  };
}

/**
 * Wraps a request handler so that every request is recorded when it finishes. The route code fills `req.wyllsAudit`
 * ({who, rpc, tool, outcome}) as it learns them; the wrapper adds route, status, duration, size and address.
 */
export function audited(handler, audit, { addressOf = req => req.socket?.remoteAddress ?? null, now = Date.now, paths = null } = {}) {
  if (!audit) return handler;
  // (2026-11-20, verify-pr114) Only the server's own paths are written; any other path is the client's free text (a
  // wallet in `/h/me/<wallet>` sent to the wrong server, a key pasted into a URL) and is recorded as "(other)".
  const known = paths ? new Set(paths) : null;
  return async function (req, res) {
    const t0 = now();
    req.wyllsAudit = {};
    let bytes = 0;
    const end = res.end.bind(res);
    res.end = (chunk, ...rest) => { if (chunk) bytes += Buffer.byteLength(chunk); return end(chunk, ...rest); };
    res.once('finish', () => {
      let path = '';
      try { path = new URL(req.url, 'http://x').pathname; } catch { path = '(unparseable)'; }
      if (known && !known.has(path) && path !== '(unparseable)') path = '(other)';
      audit.record({ route: `${req.method} ${path}`, status: res.statusCode, ms: now() - t0, addr: addressOf(req), bytes, ...req.wyllsAudit });
    });
    return handler(req, res);
  };
}

/**
 * The client's address. Without a trusted proxy: the socket's peer. With one (`trustProxy`): the right-most
 * X-Forwarded-For entry — the one the operator's own proxy appended; entries to its left are the client's to write
 * and are never trusted. A missing header, or a right-most entry that is not an IP address (v1-ops-gaps G-8: before,
 * any string of up to 64 characters was taken, so a proxy that passed a client-written value through let one caller
 * pick a fresh bucket per request), falls back to the peer — as the gateway does (frontier/app.mjs clientAddress).
 */
export function clientAddress(req, trustProxy = false) {
  const peer = req.socket?.remoteAddress ?? 'unknown';
  if (!trustProxy) return peer;
  const header = req.headers?.['x-forwarded-for'];
  const xff = Array.isArray(header) ? header.at(-1) : header;
  if (typeof xff !== 'string' || !xff.trim()) return peer;
  const last = xff.split(',').map(s => s.trim()).filter(Boolean).pop();
  return last && isIP(last) ? last : peer;
}

/**
 * The limit bucket of an address, like the gateway's (permutation-gateway/src/guards.mjs addressBucket, copied: the
 * MCP package does not depend on the gateway's): an IPv4 address as it is (also when written IPv4-mapped), an IPv6
 * address by its /64 (one site or device gets a whole /64, so one bucket per address would be one per request).
 */
export function addressBucket(ip) {
  const a = String(ip).toLowerCase();
  if (isIP(a) !== 6) return a;
  if (a.startsWith('::ffff:') && isIP(a.slice(7)) === 4) return a.slice(7);
  const [head, tail] = a.split('::');
  const groups = s => (s ? s.split(':').flatMap(g => (g.includes('.') ? ['0', '0'] : [g])) : []);
  const h = groups(head);
  const all = tail === undefined ? h : [...h, ...Array(8 - h.length - groups(tail).length).fill('0'), ...groups(tail)];
  return `${all.slice(0, 4).map(g => g.replace(/^0+(?=.)/, '')).join(':')}::/64`;
}

/** The rate-limit key of a request: addressBucket(clientAddress(req, trustProxy)). The audit keeps the address. */
export const clientBucket = (req, trustProxy = false) => addressBucket(clientAddress(req, trustProxy));
