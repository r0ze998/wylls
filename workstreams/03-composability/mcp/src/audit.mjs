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
// The file is rotated to `<file>.1` past `maxBytes`, the older ones to `.2`, `.3`… up to `files` (1 unless set).
//
// (2026-12-25) Line budget (`budget`, off unless given; the public server gives PUBLIC_AUDIT_BUDGET). A line per request lets
// whoever sends enough requests push everybody else's lines out of the files. With a budget one caller (a key, or a network:
// an IPv6 /48, an IPv4 address, a session of a listed shared address) has only so many lines, and so have all key holders
// together, all refused requests without a key and all others without one; what is over
// it is counted, and at most every ten minutes ONE summary line says how many requests were left out, by outcome, from how
// many callers, and who sent most (hashed like every address). `full: true` in a record (a play write that was taken, or may
// have been) is always written. Nothing here changes what a line may hold, but for `gone: true`: the caller hung up before
// its answer was sent.
// Retention (MCP-6, owner 2026-12-02; `retentionDays`, off when null — the public server's setting decides, 14 days on
// a public origin): at start and then at most once an hour, a rotated file last written before the cut-off is deleted,
// and lines of the live file older than the cut-off are dropped (the file is rewritten through a 0600 temp file and a
// rename). A line whose time cannot be read is dropped with the old ones. A retention failure never fails a request.
import { appendFileSync, renameSync, statSync, readFileSync, writeFileSync, unlinkSync, chmodSync } from 'node:fs';
import { createHmac, randomBytes } from 'node:crypto';
import { isIP } from 'node:net';
import { TokenBuckets, wideNetwork } from './rate-limit.mjs';

const OUTCOME = /^[A-Za-z][A-Za-z0-9_]{0,47}$/;
const TOOL = /^[a-z][a-z0-9_]{0,63}$/;
const RPC = /^[a-z][a-zA-Z/_]{0,47}$/;

export const RETENTION_CHECK_MS = 60 * 60_000;
export const MAX_ROTATED = 100;
/** The public server's line budget: per caller; all key holders (a crowd without keys leaves theirs alone); of the others all
 *  refused requests and all the rest; beyond its first `few` a caller leaves half of these to those who wrote little. An AI that plays every turn needs one line every 100 seconds. At most about 7 MB a day. */
export const PUBLIC_AUDIT_BUDGET = Object.freeze({
  caller: Object.freeze({ burst: 200, everySecs: 60 }), keys: Object.freeze({ burst: 10_000, everySecs: 10 }), refused: Object.freeze({ burst: 2_000, everySecs: 30 }), rest: Object.freeze({ burst: 20_000, everySecs: 5 }), few: Object.freeze({ burst: 10, everySecs: 600 }), summaryMs: 10 * 60_000,
});

/**
 * Drops what is older than `cutoff` (ms) from an audit file and its rotated files. → {removedFile, droppedLines}.
 * Lines are JSON with `t` (ISO time); the kept lines are written back in order. Nothing is touched when nothing is old.
 */
export function pruneAudit(file, cutoff) {
  const out = { removedFile: false, droppedLines: 0 };
  // (every number, not only the ones in use now: a file left from a larger `files` is as old as any other)
  for (let i = 1; i <= MAX_ROTATED; i++) try { if (statSync(`${file}.${i}`).mtimeMs < cutoff) { unlinkSync(`${file}.${i}`); out.removedFile = true; } } catch { /* no such file */ }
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

export function createAudit({ file = null, write = null, salt = null, ip = 'hash', maxBytes = 10 * 1024 * 1024, now = Date.now, server = 'owner', retentionDays = null, files = 1, budget = null, log = () => {} } = {}) {
  if (!file && !write) return null;
  if (!['hash', 'off'].includes(ip)) throw new Error('audit ip: hash or off');
  if (retentionDays !== null && !(Number.isInteger(retentionDays) && retentionDays >= 1 && retentionDays <= 366)) throw new Error('audit retention: null or 1 to 366 days');
  if (!(Number.isInteger(files) && files >= 1 && files <= MAX_ROTATED)) throw new Error(`audit files: 1 to ${MAX_ROTATED}`);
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
  const rotate = () => { for (let i = files; i >= 1; i--) try { renameSync(i === 1 ? file : `${file}.${i - 1}`, `${file}.${i}`); } catch { /* not there; the next append starts a new file anyway */ } };
  const out = write ?? (line => {
    retain();
    if (size + line.length > maxBytes && size > 0) { rotate(); size = 0; }
    appendFileSync(file, line, { mode: 0o600 });
    size += line.length;
  });
  // the line budget: what is over it is counted in `left` until the next summary
  const B = budget && { few: new TokenBuckets({ ...(budget.few ?? PUBLIC_AUDIT_BUDGET.few), now }), caller: new TokenBuckets({ ...budget.caller, now }), keys: new TokenBuckets({ ...budget.keys, now, maxKeys: 1 }), refused: new TokenBuckets({ ...budget.refused, now, maxKeys: 1 }), rest: new TokenBuckets({ ...budget.rest, now, maxKeys: 1 }) };
  let left = null;
  // an audit failure (a full disk) never fails a request; the operator reads it in the server's own log, at most every 10 minutes
  let lost = 0, toldAt = -Infinity;
  const say = o => {
    try { out(`${JSON.stringify(o)}\n`); } catch (e) {
      lost++;
      if (now() - toldAt >= 10 * 60_000) { toldAt = now(); log(`audit: ${lost} lines could not be written so far (${String(e?.code ?? 'error').slice(0, 40)}); requests are still answered`); }
      return;
    }
    if (lost) { log(`audit: lines are written again; ${lost} were lost`); lost = 0; toldAt = -Infinity; }
  };
  const flush = () => {
    if (!left) return;
    const l = left; left = null;
    const most = [...l.callers.values()].sort((a, b) => b.n - a.n).slice(0, 5);
    say({ t: new Date(now()).toISOString(), srv: server, route: '(summary)', since: new Date(l.since).toISOString(), leftOut: l.n, by: l.by, callers: l.callers.size, most });
  };
  /** Whether a request gets its own line; if not it is counted. */
  const itsOwnLine = e => {
    if (!B) return true;
    if (left && now() - left.since >= budget.summaryMs) flush();
    if (e.full) return true;
    const isKey = e.who?.kind === 'key';
    const id = isKey ? `k:${e.who.id}` : e.part ? `s:${e.addr}:${e.part}` : `a:${wideNetwork(addressBucket(e.addr ?? 'unknown'))}`;
    const refused = Number(e.status) >= 400 || (e.outcome !== undefined && e.outcome !== 'ok');
    const pool = B[isKey ? 'keys' : refused ? 'refused' : 'rest'];
    if (B.caller.take(id).ok) {
      const keep = isKey || B.few.take(id).ok ? 0 : Math.floor(pool.burst / 2);
      if (!pool.wait('all', keep + 1) && pool.take('all').ok) return true;
    }
    left ??= { since: now(), n: 0, by: {}, callers: new Map() };
    left.n++;
    const o = e.outcome && OUTCOME.test(e.outcome) ? e.outcome : `http${Number(e.status) || 0}`, k = Object.hasOwn(left.by, o) || Object.keys(left.by).length < 30 ? o : 'other';
    left.by[k] = (left.by[k] ?? 0) + 1;
    const c = left.callers.get(id);
    if (c) c.n++;
    else if (left.callers.size < 10_000) left.callers.set(id, { n: 1, ...(e.who?.kind === 'key' ? { id: String(e.who.id).slice(0, 32) } : ip === 'hash' && e.addr ? { addr: hash(`addr:${e.addr}`) } : {}) });
    return false;
  };
  return {
    hash,
    /** Writes the summary of what was left out so far (the server's stop calls it). */
    flush,
    /**
     * @param {object} e  {route, status, ms, who?: {kind, id?, linkId?}, addr?, rpc?, tool?, outcome?, bytes?, gone?, full?, part?}
     *   `part`: which of the people behind a shared address (its session); for the line budget only, never written
     */
    record(e) {
      if (!itsOwnLine(e)) return;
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
        ...(e.gone ? { gone: true } : {}),
      };
      say(line);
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
  // The requests of a connection that have no line yet. A caller may send several at once; an answer that waits behind another one never
  // has the connection, so it does not hear `close` when the caller hangs up. (One listener for all of them: from the eleventh on Node
  // writes a warning into the server's own log.)
  const waiting = new WeakMap();
  const onConnection = socket => {
    let all = waiting.get(socket);
    if (!all && typeof socket?.once === 'function') { waiting.set(socket, all = new Set()); socket.once('close', () => { for (const over of [...all]) over(); }); }
    return all;
  };
  return async function (req, res) {
    const t0 = now(), all = onConnection(req.socket);
    req.wyllsAudit = {};
    let bytes = 0, ended = false, gone = false, written = false;
    const end = res.end.bind(res);
    res.end = (chunk, ...rest) => { if (chunk) bytes += Buffer.byteLength(chunk); const r = end(chunk, ...rest); ended = true; if (gone) write(); return r; };
    const write = () => {
      if (written) return;
      written = true; all?.delete(over);
      let path = '';
      try { path = new URL(req.url, 'http://x').pathname; } catch { path = '(unparseable)'; }
      if (known && !known.has(path) && path !== '(unparseable)') path = '(other)';
      audit.record({ route: `${req.method} ${path}`, status: res.statusCode, ms: now() - t0, addr: addressOf(req), bytes, gone, ...req.wyllsAudit });
    };
    res.once('finish', write);
    // (2026-12-25) `finish` does not come when the caller has hung up. Its line waits for the handler, which still learns
    // what became of the request (a play write may have been taken).
    const over = () => { if (written) return; gone = true; if (ended) write(); };
    res.once('close', over); all?.add(over);
    try { return await handler(req, res); } finally { if (gone) write(); }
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
