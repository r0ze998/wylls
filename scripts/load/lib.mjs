// v1-load-test: the pieces of the local load harness (scripts/load/README.md). Node built-ins only (no new
// dependency): node:http with a keep-alive Agent per virtual client, a raw RFC 6455 client over node:net (Node 20
// has no global WebSocket). The process samples (`ps`/`lsof`) are in sample.mjs.
//
// SAFETY: every target goes through guardTarget(): loopback only, ports 41826–41829 only (this harness's range),
// and never a port of the running devnet stack or of r0ze's local world, whatever range is passed.
import http from 'node:http';
import net from 'node:net';
import { randomBytes, createHash } from 'node:crypto';

export const HARNESS_PORTS = Object.freeze([41826, 41829]);
/** Ports never loaded, whatever --ports says: World 3 herald/gateway/keeper, r0ze's world, the play-local block. */
export const NEVER = Object.freeze([41130, 41133, 41140, 41150, [41900, 41999]]);
const LOOPBACK = new Set(['127.0.0.1', 'localhost', '[::1]', '::1']);

const inRange = (p, r) => (Array.isArray(r) ? p >= r[0] && p <= r[1] : p === r);

/** Throws unless `url` is http(s) on loopback and its port is inside `ports` and outside NEVER. */
export function guardTarget(url, { ports = HARNESS_PORTS } = {}) {
  const u = new URL(url);
  if (!['http:', 'ws:'].includes(u.protocol)) throw new Error(`${url}: http/ws on loopback only`);
  if (!LOOPBACK.has(u.hostname)) throw new Error(`${url}: loopback only (this harness never loads another host)`);
  const port = Number(u.port || 80);
  if (NEVER.some(r => inRange(port, r))) throw new Error(`${url}: port ${port} belongs to a running service (never loaded)`);
  if (!inRange(port, ports)) throw new Error(`${url}: port ${port} is outside ${ports.join('-')}`);
  return u;
}

/** Nearest-rank percentiles of `xs` (numbers): {n, p50, p95, p99, max, mean}. */
export function summarize(xs, ps = [50, 95, 99]) {
  const s = Float64Array.from(xs).sort();
  const n = s.length;
  const out = { n };
  for (const p of ps) out[`p${p}`] = n ? round(s[Math.min(n - 1, Math.max(0, Math.ceil((p / 100) * n) - 1))]) : null;
  out.max = n ? round(s[n - 1]) : null;
  out.mean = n ? round(s.reduce((a, b) => a + b, 0) / n) : null;
  return out;
}
const round = x => Math.round(x * 100) / 100;

/** Latencies and statuses by route label. */
export class Recorder {
  constructor() { this.routes = new Map(); }
  add(label, ms, status, extra = {}) {
    let r = this.routes.get(label);
    if (!r) this.routes.set(label, (r = { ms: [], status: {}, codes: {}, retryAfter: {} }));
    r.ms.push(ms);
    r.status[status] = (r.status[status] ?? 0) + 1;
    if (extra.code) r.codes[extra.code] = (r.codes[extra.code] ?? 0) + 1;
    if (extra.retryAfter !== undefined && extra.retryAfter !== null) r.retryAfter[extra.retryAfter] = (r.retryAfter[extra.retryAfter] ?? 0) + 1;
  }
  summary() {
    const out = {};
    let all = [], n = 0, bad = 0, limited = 0, fails = 0;
    for (const [k, r] of this.routes) {
      const total = r.ms.length;
      const errors = Object.entries(r.status).filter(([s]) => !(Number(s) >= 200 && Number(s) < 400)).reduce((a, [, c]) => a + c, 0);
      out[k] = { ...summarize(r.ms), status: r.status, codes: r.codes, retryAfter: r.retryAfter, errorRate: total ? round((errors / total) * 100) : 0 };
      all = all.concat(r.ms);
      n += total;
      bad += errors;
      limited += r.status[429] ?? 0;
      fails += Object.entries(r.status).filter(([s]) => Number(s) >= 500 || s === '0').reduce((a, [, c]) => a + c, 0);
    }
    // errors = every status outside 2xx/3xx (the gateway's 400s for made-up bodies included); limited = 429;
    // failed = 5xx + transport errors (status 0)
    return { all: { ...summarize(all), errors: bad, limited, failed: fails, errorRate: n ? round((bad / n) * 100) : 0, failedRate: n ? round((fails / n) * 100) : 0 }, routes: out };
  }
}

/** The pretend client address of virtual client `i` (RFC 2544 benchmark range 198.18.0.0/15: never a real host). */
export function xffAddress(i) {
  const n = (i % 131_070) + 1;
  return `198.${18 + (n >> 16)}.${(n >> 8) & 255}.${n & 255}`;
}

/** `'10,50,200'` → [10, 50, 200] (each > 0, ≤ 2,000). */
export function rampSteps(s) {
  const out = String(s).split(',').map(x => Number(x.trim()));
  if (!out.length || out.some(x => !Number.isInteger(x) || x < 1 || x > 2_000)) throw new Error(`--steps ${s}: comma-separated client counts 1..2000`);
  return out;
}

/** One HTTP request; resolves {status, ms, bytes, headers, body?} (never rejects: status 0 + error on failure). */
export function request(agent, url, { method = 'GET', headers = {}, body = null, keepBody = false, timeoutMs = 30_000 } = {}) {
  return new Promise(resolve => {
    const t0 = performance.now();
    let bytes = 0;
    const chunks = [];
    const req = http.request(url, { method, agent, headers: body ? { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(body), ...headers } : headers }, res => {
      res.on('data', c => { bytes += c.length; if (keepBody) chunks.push(c); });
      res.on('end', () => resolve({ status: res.statusCode, ms: performance.now() - t0, bytes, headers: res.headers, body: keepBody ? Buffer.concat(chunks).toString('utf8') : null }));
      res.on('error', e => resolve({ status: 0, ms: performance.now() - t0, bytes, error: e.code ?? e.message }));
    });
    req.setTimeout(timeoutMs, () => req.destroy(Object.assign(new Error('timeout'), { code: 'TIMEOUT' })));
    req.on('error', e => resolve({ status: 0, ms: performance.now() - t0, bytes, error: e.code ?? e.message }));
    if (body) req.write(body);
    req.end();
  });
}

/** The `code` / `error` field of a JSON refusal body, if any. */
export function refusalCode(body) {
  try {
    const v = JSON.parse(body);
    if (v?.error?.data?.reason) return `${v.error.code}:${v.error.data.reason}`;
    return v?.code ?? v?.error?.code ?? (typeof v?.error === 'string' ? v.error : null);
  } catch { return null; }
}

// ------------------------------------------------------------------ RFC 6455 (client side)

/** A client frame (masked, FIN set). */
export function wsFrame(payload, { opcode = 1, mask = randomBytes(4) } = {}) {
  const p = Buffer.isBuffer(payload) ? payload : Buffer.from(String(payload));
  const len = p.length;
  const head = len < 126 ? Buffer.from([0x80 | opcode, 0x80 | len])
    : len < 65_536 ? Buffer.from([0x80 | opcode, 0x80 | 126, len >> 8, len & 255])
      : Buffer.concat([Buffer.from([0x80 | opcode, 0x80 | 127]), (() => { const b = Buffer.alloc(8); b.writeBigUInt64BE(BigInt(len)); return b; })()]);
  const body = Buffer.alloc(len);
  for (let i = 0; i < len; i++) body[i] = p[i] ^ mask[i & 3];
  return Buffer.concat([head, Buffer.from(mask), body]);
}

/** Frames at the start of `buf`: {frames: [{opcode, payload}], rest} (server frames: unmasked; masked ones decoded too). */
export function wsParse(buf) {
  const frames = [];
  let o = 0;
  for (;;) {
    if (buf.length - o < 2) break;
    const b0 = buf[o], b1 = buf[o + 1];
    let len = b1 & 0x7f, h = 2;
    if (len === 126) { if (buf.length - o < 4) break; len = buf.readUInt16BE(o + 2); h = 4; }
    else if (len === 127) { if (buf.length - o < 10) break; len = Number(buf.readBigUInt64BE(o + 2)); h = 10; }
    const masked = (b1 & 0x80) !== 0;
    const mh = masked ? 4 : 0;
    if (buf.length - o < h + mh + len) break;
    let payload = buf.subarray(o + h + mh, o + h + mh + len);
    if (masked) { const m = buf.subarray(o + h, o + h + 4); payload = Buffer.from(payload.map((x, i) => x ^ m[i & 3])); }
    frames.push({ fin: (b0 & 0x80) !== 0, opcode: b0 & 0x0f, payload });
    o += h + mh + len;
  }
  return { frames, rest: buf.subarray(o) };
}

export const wsAccept = key => createHash('sha1').update(`${key}258EAFA5-E914-47DA-95CA-C5AB0DC85B11`).digest('base64');

/**
 * Open `ws://…path`: resolves {status, ms, socket?, code?, messages: [], close()}; text messages land in
 * `messages` (parsed JSON when possible), pings are answered.
 */
export function wsOpen(url, { headers = {}, timeoutMs = 10_000 } = {}) {
  const u = new URL(url);
  return new Promise(resolve => {
    const t0 = performance.now();
    const key = randomBytes(16).toString('base64');
    const s = net.connect(Number(u.port), u.hostname);
    let buf = Buffer.alloc(0), open = false, done = false;
    const out = { status: 0, ms: 0, messages: [], closed: false, socket: s, close() { if (!s.destroyed) { try { s.write(wsFrame(Buffer.from([0x03, 0xe8]), { opcode: 8 })); } catch {} s.end(); setTimeout(() => s.destroy(), 200).unref(); } } };
    const finish = extra => { if (done) return; done = true; Object.assign(out, extra, { ms: performance.now() - t0 }); resolve(out); };
    s.setTimeout(timeoutMs, () => { if (!open) { finish({ status: 0, error: 'TIMEOUT' }); s.destroy(); } });
    s.on('connect', () => {
      const hdr = { Host: u.host, Upgrade: 'websocket', Connection: 'Upgrade', 'Sec-WebSocket-Key': key, 'Sec-WebSocket-Version': '13', ...headers };
      s.write(`GET ${u.pathname}${u.search} HTTP/1.1\r\n${Object.entries(hdr).map(([k, v]) => `${k}: ${v}`).join('\r\n')}\r\n\r\n`);
    });
    s.on('data', c => {
      buf = Buffer.concat([buf, c]);
      if (!open) {
        const end = buf.indexOf('\r\n\r\n');
        if (end < 0) return;
        const head = buf.subarray(0, end).toString('latin1');
        const status = Number(/^HTTP\/1\.1 (\d{3})/.exec(head)?.[1] ?? 0);
        const body = buf.subarray(end + 4).toString('utf8');
        if (status !== 101) { finish({ status, code: refusalCode(body) ?? refusalCode(body.slice(body.indexOf('{'))) }); s.destroy(); return; }
        if (!head.toLowerCase().includes(`sec-websocket-accept: ${wsAccept(key).toLowerCase()}`)) { finish({ status, error: 'BadAccept' }); s.destroy(); return; }
        open = true;
        s.setTimeout(0);
        buf = buf.subarray(end + 4);
        finish({ status });
      }
      const { frames, rest } = wsParse(buf);
      buf = rest;
      for (const f of frames) {
        if (f.opcode === 9) s.write(wsFrame(f.payload, { opcode: 10 }));
        else if (f.opcode === 8) { out.closed = true; s.end(); }
        else if (f.opcode === 1) { const t = f.payload.toString('utf8'); try { out.messages.push(JSON.parse(t)); } catch { out.messages.push(t); } }
      }
    });
    s.on('error', e => { out.closed = true; finish({ status: 0, error: e.code ?? e.message }); });
    s.on('close', () => { out.closed = true; finish({ status: 0, error: 'Closed' }); });
  });
}

export const wsSend = (ws, obj) => ws.socket.write(wsFrame(JSON.stringify(obj)));

export const sleep = ms => new Promise(r => setTimeout(r, ms));
export const agentFor = (n = 6) => new http.Agent({ keepAlive: true, maxSockets: n });
