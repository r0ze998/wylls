// (2026-12-25, launch) KEY-FREE helpers of the abuse tests: junk callers next to honest ones, in VIRTUAL time. No timer, no
// socket, no network, no key: the real public handler (createPublicHandler) is called with a request that is a stream of its
// own and a plain response object, the clock is the simulation's, and a gateway that takes 200 ms takes 200 virtual ms. Half
// an hour of traffic runs in seconds and gives the same numbers every time.
import { Readable } from 'node:stream';
import { createGatewayClient, createPlay } from '../src/public-play.mjs';
import { createPublicHandler, createPublicMcp, PUBLIC_PATH } from '../src/public-mcp.mjs';
import { PublicReader, PUBLIC_TOOLS, WORLD_TOOLS } from '../src/public-tools.mjs';
import { fakeHerald, gatewayInfo, worldRecord, GATEWAY, HERALD, PROGRAM } from './play-fixture.mjs';

/** Virtual time: `at(ms, fn)`, `sleep(ms)`, `run(ms)` plays every event of the next `ms` in order. */
export function virtualTime(t0 = Date.UTC(2026, 11, 25, 3, 0, 0)) {
  let t = t0, seq = 0;
  const heap = [];
  const less = (a, b) => a.when < b.when || (a.when === b.when && a.seq < b.seq);
  const push = x => { heap.push(x); for (let i = heap.length - 1; i > 0;) { const p = (i - 1) >> 1; if (!less(heap[i], heap[p])) break; [heap[i], heap[p]] = [heap[p], heap[i]]; i = p; } };
  const pop = () => {
    const top = heap[0], last = heap.pop();
    if (heap.length) { heap[0] = last; for (let i = 0; ;) { const l = 2 * i + 1, r = l + 1; let m = i; if (l < heap.length && less(heap[l], heap[m])) m = l; if (r < heap.length && less(heap[r], heap[m])) m = r; if (m === i) break; [heap[i], heap[m]] = [heap[m], heap[i]]; i = m; } }
    return top;
  };
  const at = (when, fn) => push({ when, seq: seq++, fn });
  const turn = () => new Promise(r => setImmediate(r));
  return {
    now: () => t,
    at: (ms, fn) => at(t + ms, fn),
    sleep: ms => new Promise(r => at(t + ms, r)),
    async run(ms) {
      const until = t + ms;
      await turn();
      while (heap.length && heap[0].when <= until) { const e = pop(); t = Math.max(t, e.when); e.fn(); await turn(); }
      t = until;
    },
  };
}

/**
 * The public server without a socket. `from(address, {session, token})` → a caller: `rpc(method, params)`, `tool(name, args)`,
 * `open()` (initialize; keeps the session). The address reaches the server as the proxy's X-Forwarded-For entry.
 * `request({body})`: a text, or an async generator function that sends the body piece by piece.
 */
export function socketlessServer({ time, gate = null, gatewayFetch = null, state = { record: worldRecord() }, keys = null, anonymous = true, limits = {}, audit = null, world = true, more = {} }) {
  const herald = fakeHerald(state);
  const fetch = gatewayFetch ?? judgingGateway({ time }).fetch;
  const reader = new PublicReader({ herald, base: HERALD, fetch, now: time.now, expect: { programId: PROGRAM, cluster: 'devnet' } });
  const play = gate ? createPlay({ reader, gate, gateway: createGatewayClient({ base: GATEWAY, fetch }), now: time.now }) : null;
  const mcp = createPublicMcp({ reader, tools: world ? [...PUBLIC_TOOLS, ...WORLD_TOOLS] : PUBLIC_TOOLS, play });
  const handler = createPublicHandler({ mcp, keys, anonymous, allowedHosts: ['127.0.0.1'], now: time.now, limits, audit, trustProxy: true, ...more });
  let id = 0;
  async function request({ address, session = null, token = null, method = 'POST', path = PUBLIC_PATH, body = '', headers = {} }) {
    const pieces = typeof body === 'function' ? body : async function* () { if (body.length) yield Buffer.from(body); };
    const req = Object.assign(Readable.from(pieces()), { method, url: path, socket: { remoteAddress: '127.0.0.1' },
      headers: { host: '127.0.0.1', 'content-type': 'application/json', 'x-forwarded-for': address, ...(session ? { 'mcp-session-id': session } : {}), ...(token ? { authorization: `Bearer ${token}` } : {}), ...headers } });
    const finish = [];
    const res = { statusCode: 0, headers: {}, text: '', writeHead(s, h = {}) { this.statusCode = s; Object.assign(this.headers, h); return this; }, setHeader(k, v) { this.headers[k] = v; },
      once(e, f) { if (e === 'finish') finish.push(f); return this; }, on() { return this; }, write(c) { this.text += c; return true; }, end(c) { if (c) this.text += c; for (const f of finish) f(); } };
    await handler(req, res);
    return { status: res.statusCode, headers: res.headers, body: res.text ? JSON.parse(res.text) : null };
  }
  const from = (address, { session = null, token = null, meta = null } = {}) => {
    const c = {
      address, session,
      rpc: (method, params) => request({ address, session: c.session, token, body: JSON.stringify({ jsonrpc: '2.0', id: ++id, method, ...(params ? { params: { ...params, ...(meta ? { _meta: meta } : {}) } } : {}) }) }),
      async tool(name, args = {}) { const r = await c.rpc('tools/call', { name, arguments: args }); return { ...r, out: r.body?.result?.structuredContent ?? null, code: r.body?.result?.structuredContent?.error?.code ?? r.body?.error?.data?.reason ?? null }; },
      async open() { const r = await c.rpc('initialize', { protocolVersion: '2025-11-25', capabilities: {}, clientInfo: { name: 'sim', version: '1' } }); if (r.headers['mcp-session-id']) c.session = r.headers['mcp-session-id']; return r; },
    };
    return c;
  };
  return { request, from, handler, mcp, reader, gate };
}

/** An answer whose body is already there (no stream, no timer): the simulation's clock stays the only clock. */
const light = (status, body) => ({ status, ok: status >= 200 && status < 300, text: async () => JSON.stringify(body), json: async () => body });
const WRITES = ['/f/join', '/f/relay', '/f/devnet-play/act/sponsored'];

/**
 * A gateway that, like the real one, takes a player's transaction and refuses a stranger's fake one BEFORE it sends
 * anything (400 BadSignature). `good(tx)`: whether the transaction is a real player's; `latencyMs`: how long an answer to a
 * write takes (virtual); `answer({path, body})`: another answer for a write, or null. `counts`: what reached it.
 */
export function judgingGateway({ time, good = () => false, latencyMs = 200, answer = null, info = gatewayInfo() }) {
  const o = { latencyMs, answer };
  const counts = { taken: 0, refused: 0, now: 0, most: 0 };
  const fetch = async (url, init = {}) => {
    const u = new URL(url), body = init.body ? JSON.parse(init.body) : null;
    if (u.origin === HERALD) return u.pathname === '/h/status' ? light(200, { live: [1, Math.floor(time.now() / 1000)], provinces: 7, events: 3 }) : light(404, { code: 'NotFound' });
    if (u.pathname === '/f/devnet-play/act/context') return light(200, info);
    if (init.method !== 'POST' || !WRITES.includes(u.pathname)) return light(404, { code: 'NotFound' });
    counts.now++; counts.most = Math.max(counts.most, counts.now);
    await time.sleep(o.latencyMs);
    counts.now--;
    const other = o.answer?.({ path: u.pathname, body });
    if (other) return light(other.status, other.body);
    if (good(body.transaction_b64 ?? body.tx)) { counts.taken++; return light(200, { ok: true, status: 'submitted', signature: 'S'.repeat(88) }); }
    counts.refused++;
    return light(400, { error: 'relay refused: the authority\'s signature is missing or invalid', code: 'BadSignature' });
  };
  return { fetch, counts, o };
}

/**
 * One write of an honest AI, as the local bridge sends it (src/play-remote.mjs): a new session when the server does not know
 * its own; when the server says "wait N seconds" (30 at most) it waits and asks again, twice; any other refusal ends the try.
 * -> {ok, code, message, waitedMs, tries}
 */
export async function honestWrite(time, caller, name, args) {
  const t0 = time.now();
  if (!caller.session) await caller.open();
  let waits = 0, reopened = false;
  for (let tries = 1; ; tries++) {
    const r = await caller.tool(name, args);
    const e = r.out?.error, end = o => ({ waitedMs: time.now() - t0, tries, ...o });
    if (r.out?.status === 200) return end({ ok: true, code: null, message: null });
    if (e?.code === 'SessionUnknown' && !reopened) { reopened = true; await caller.open(); continue; }
    if (e?.code === 'PlayRateLimited' && e.retryAfterSecs <= 30 && waits < 2) { waits++; await time.sleep(e.retryAfterSecs * 1000); continue; }
    return end({ ok: false, code: e?.code ?? r.out?.body?.code ?? `HTTP ${r.status}`, message: e?.message ?? null });
  }
}
