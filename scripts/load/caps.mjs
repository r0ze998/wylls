#!/usr/bin/env node
// v1-load-test: where each documented limit of the LOCAL stack (scripts/load/stack.mjs) actually triggers —
// how many requests pass before the first refusal, its status, code and headers. One probe per limit; each uses its
// own pretend client address (198.18.x.y / 2001:db8::, never a real host) so probes do not share buckets.
//
//   node scripts/load/caps.mjs --run DIR [--only name,name] [--out FILE.json] [--skip-ws-total] [--slow-secs 35]
import { readFileSync, writeFileSync } from 'node:fs';
import net from 'node:net';
import path from 'node:path';
import { agentFor, guardTarget, refusalCode, request, sleep, wsOpen } from './lib.mjs';

const args = process.argv.slice(2);
const opt = (k, d) => { const i = args.indexOf(`--${k}`); return i >= 0 ? args[i + 1] : d; };
const run = opt('run');
if (!run) { console.error('usage: caps.mjs --run DIR [--only a,b] [--out FILE] [--skip-ws-total] [--slow-secs 35]'); process.exit(64); }
const H = String(guardTarget('http://127.0.0.1:41826')).replace(/\/$/, '');
const G = String(guardTarget('http://127.0.0.1:41827')).replace(/\/$/, '');
const M = String(guardTarget('http://127.0.0.1:41829')).replace(/\/$/, '');
const only = opt('only') ? new Set(opt('only').split(',')) : null;
const keys = (() => { try { return readFileSync(path.join(run, 'mcp-key.txt'), 'utf8').trim().split('\n'); } catch { return []; } })();

/** Fire `n` requests with `conc` in flight; returns them in send order: {status, code, retryAfter, ms}. */
async function burst(n, conc, mk) {
  const agent = agentFor(conc), out = new Array(n);
  let next = 0;
  await Promise.all(Array.from({ length: conc }, async () => {
    for (let i = next++; i < n; i = next++) {
      const [url, o] = mk(i);
      const r = await request(agent, url, { ...o, keepBody: true });
      out[i] = { status: r.status, code: r.status >= 400 ? refusalCode(r.body ?? '') : null, retryAfter: r.headers?.['retry-after'] ?? null, ms: r.ms, error: r.error };
    }
  }));
  agent.destroy();
  return out;
}
const tally = rs => rs.reduce((m, r) => { const k = `${r.status}${r.code ? ` ${r.code}` : ''}`; m[k] = (m[k] ?? 0) + 1; return m; }, {});
const passed = rs => rs.filter(r => r.status !== 429 && r.status !== 503).length;
const firstRefusal = rs => rs.find(r => r.status === 429 || r.status === 503 || r.status === 413) ?? null;

const PROBES = {
  // ---------------------------------------------------------------- herald
  async 'herald-read'() {
    const h = { 'X-Forwarded-For': '198.18.9.1' };
    const a = await burst(900, 30, () => [`${H}/h/season`, { headers: h }]);
    await sleep(1_000);
    const b = await burst(200, 30, () => [`${H}/h/season`, { headers: h }]);
    return { documented: 'none before this PR (v1-ops-prep §2); this PR: 600 then 60/s per address', passedOf900: passed(a), first: firstRefusal(a), tally: tally(a), afterOneSecondPassedOf200: passed(b) };
  },
  async 'herald-read-ipv6-64'() {
    const a = await burst(700, 30, i => [`${H}/h/season`, { headers: { 'X-Forwarded-For': `2001:db8:9:9::${(i % 50) + 1}` } }]);
    return { documented: 'this PR: one bucket per /64', passedOf700From50AddressesOfOne64: passed(a), tally: tally(a) };
  },
  async 'herald-read-loopback'() {
    const a = await burst(900, 30, () => [`${H}/h/season`, {}]);
    return { documented: 'loopback exempt (AI residents, MCP, judges)', passedOf900: passed(a), tally: tally(a) };
  },
  async 'herald-read-static'() {
    const a = await burst(900, 30, () => [`${H}/frontier/app.mjs`, { headers: { 'X-Forwarded-For': '198.18.9.3', 'Accept-Encoding': 'gzip' } }]);
    return { documented: 'static /frontier/* is not limited (no limit anywhere)', passedOf900: passed(a), tally: tally(a) };
  },
  async 'herald-ws-per-ip'() {
    const res = [];
    for (const [name, h] of [['xff', { 'X-Forwarded-For': '198.18.9.4' }], ['no-xff (loopback)', {}]]) {
      const socks = [];
      for (let i = 0; i < 70; i++) socks.push(await wsOpen(`ws://127.0.0.1:41826/h/ws`, { headers: h }));
      res.push({ client: name, open: socks.filter(s => s.status === 101).length, refusals: tally(socks.filter(s => s.status !== 101).map(s => ({ status: s.status, code: s.code }))) });
      for (const s of socks) s.close();
      await sleep(500);
    }
    return { documented: 'WS_PER_CLIENT 64 per address (server.rs:90)', res };
  },
  async 'herald-ws-total'() {
    if (args.includes('--skip-ws-total')) return { skipped: true };
    const socks = [];
    const t0 = Date.now();
    for (let i = 0; i < 8_210; i++) socks.push(wsOpen(`ws://127.0.0.1:41826/h/ws`, { headers: { 'X-Forwarded-For': `198.19.${(i >> 6) >> 8}.${((i >> 6) & 255)}` } }));
    const all = await Promise.all(socks);
    const open = all.filter(s => s.status === 101).length;
    const pidsList = JSON.parse(readFileSync(path.join(run, 'pids.json'), 'utf8'));
    const { psSample, socketCount } = await import('./sample.mjs');
    const herald = pidsList.find(p => p.name === 'herald').pid;
    const ps = (await psSample([herald]))[herald];
    const sockets = await socketCount(herald);
    for (const s of all) s.close();
    await sleep(2_000);
    const after = (await psSample([herald]))[herald];
    return { documented: 'WsCfg::max_sockets 8,192 (ws.rs:329), 503 TooManySockets', attempted: all.length, open, refusals: tally(all.filter(s => s.status !== 101).map(s => ({ status: s.status, code: s.code ?? s.error }))), secs: (Date.now() - t0) / 1000,
      heraldRssMbWithSocketsOpen: ps?.rssMb, heraldCpu: ps?.cpu, heraldTcpSockets: sockets, heraldRssMbAfterClose: after?.rssMb };
  },
  async 'herald-chat-post'() {
    const h = { 'X-Forwarded-For': '198.18.9.5', Origin: 'http://127.0.0.1:41826' };
    const a = await burst(40, 1, () => [`${H}/h/chat/post`, { method: 'POST', headers: h, body: '{}' }]);
    return { documented: 'chat POST 30 then 1/s per address (chat.rs:97-98)', passedOf40: passed(a), first: firstRefusal(a), tally: tally(a) };
  },
  async 'herald-chat-ws-per-ip'() {
    const socks = [];
    for (let i = 0; i < 20; i++) socks.push(await wsOpen(`ws://127.0.0.1:41826/h/chat/ws`, { headers: { 'X-Forwarded-For': '198.18.9.6' } }));
    const r = { documented: 'chat sockets 16 per address (chat.rs:94-95)', open: socks.filter(s => s.status === 101).length, refusals: tally(socks.filter(s => s.status !== 101).map(s => ({ status: s.status, code: s.code ?? s.error }))) };
    for (const s of socks) s.close();
    return r;
  },
  async 'herald-bodies'() {
    const big = n => JSON.stringify({ x: 'a'.repeat(n) });
    const agent = agentFor(1);
    const gw = await request(agent, `${H}/gw/f/join`, { method: 'POST', headers: { 'X-Forwarded-For': '198.18.9.7' }, body: big(70 << 10), keepBody: true });
    const gwOk = await request(agent, `${H}/gw/f/join`, { method: 'POST', headers: { 'X-Forwarded-For': '198.18.9.7' }, body: big(60 << 10), keepBody: true });
    const gwHuge = await request(agent, `${H}/gw/f/join`, { method: 'POST', headers: { 'X-Forwarded-For': '198.18.9.10' }, body: big(3 << 20), keepBody: true });
    // (a fresh socket: the 413 above closes its connection)
    const cors = await request(agentFor(1), `${H}/h/season`, { headers: { 'X-Forwarded-For': '198.18.9.10', Origin: 'https://example.com' } });
    const chat = await request(agent, `${H}/h/chat/post`, { method: 'POST', headers: { 'X-Forwarded-For': '198.18.9.8', Origin: 'http://127.0.0.1:41826' }, body: big(9 << 10), keepBody: true });
    agent.destroy();
    return { documented: '/gw body 64 KiB (server.rs:92), chat body 8 KiB (chat.rs:92)', gw70KiB: [gw.status, refusalCode(gw.body ?? '')], gw60KiB: [gwOk.status, refusalCode(gwOk.body ?? '')], gw3MiB: [gwHuge.status, refusalCode(gwHuge.body ?? '') ?? (gwHuge.body ?? '').slice(0, 80)],
      hSeasonCorsHeader: cors.headers?.['access-control-allow-origin'] ?? null, chat9KiB: [chat.status, refusalCode(chat.body ?? '')] };
  },
  async 'herald-slow-headers'() {
    const secs = Number(opt('slow-secs', '35'));
    const probe = port => new Promise(resolve => {
      const s = net.connect(port, '127.0.0.1');
      const t0 = Date.now();
      s.on('connect', () => s.write('GET /h/season HTTP/1.1\r\nHost: 127.0.0.1\r\n'));
      let data = '';
      s.on('data', c => { data += c; });
      const done = how => { resolve({ port, closedAfterSecs: how === 'open' ? null : Math.round((Date.now() - t0) / 100) / 10, how, answer: data.split('\r\n')[0] || null }); s.destroy(); };
      s.on('close', () => done('closed'));
      setTimeout(() => done('open'), secs * 1000);
    });
    const r = await Promise.all([41826, 41827, 41829].map(probe));
    return { documented: 'herald: header timeout 10 s remote / 120 s loopback (--header-timeout; this probe is loopback); gateway: request timeout 15 s (checked every 30 s); MCP: header 10 s, request 15 s, checked every 1 s (v1-herald-harden)', waitedSecs: secs, byPort: { herald: r[0], gateway: r[1], mcp: r[2] } };
  },
  async 'herald-idle-connections'() {
    const n = Number(opt('idle', '3000'));
    const socks = await Promise.all(Array.from({ length: n }, () => new Promise(resolve => { const s = net.connect(41826, '127.0.0.1'); s.on('connect', () => resolve(s)); s.on('error', () => resolve(null)); })));
    await sleep(1_500);
    const alive = socks.filter(s => s && !s.destroyed).length;
    const agent = agentFor(1);
    const still = await request(agent, `${H}/h/season`, { headers: { 'X-Forwarded-For': '198.18.9.9' } });
    agent.destroy();
    for (const s of socks) s?.destroy();
    return { documented: 'at most 16,384 HTTP connections (--max-connections; v1-herald-harden); idle ones close after the header timeout', opened: n, aliveAfter1_5s: alive, aRequestStillServed: still.status, ms: Math.round(still.ms) };
  },
  // ---------------------------------------------------------------- gateway (through the herald's /gw, strict mode)
  async 'gateway-ip-buckets'() {
    const routes = [['POST /f/join', 15, '{}', 'burst 10, 0.2/s'], ['POST /f/relay', 45, '{"tx":"AA=="}', 'burst 40, 2/s'], ['GET /f/quota', 25, null, 'burst 20, 2/s'], ['GET /f/season', 25, null, 'burst 20, 2/s'],
      ['POST /f/nudge', 15, '{}', 'burst 10, 0.5/s'], ['POST /f/reveal', 16, '{}', 'burst 12, 0.5/s'], ['GET /f/residents', 8, null, 'burst 5, 0.2/s']];
    const out = [];
    let ip = 20;
    for (const [key, n, body, doc] of routes) {
      const [method, p] = key.split(' ');
      const h = { 'X-Forwarded-For': `198.18.10.${ip++}` };
      const a = await burst(n, 1, () => [`${H}/gw${p}${p === '/f/quota' ? '?wallet=11111111111111111111111111111111' : ''}`, { method, headers: h, body }]);
      out.push({ route: key, documented: doc, sent: n, passed: passed(a), first: firstRefusal(a), tally: tally(a) });
    }
    return { documented: 'FRONTIER_IP_LIMITS (gateway app.mjs:89)', out };
  },
  async 'gateway-unattributed'() {
    // no X-Forwarded-For at the herald → the herald forwards 127.0.0.1 → strict mode: one shared bucket
    const a = await burst(12, 1, () => [`${H}/gw/f/join`, { method: 'POST', body: '{}' }]);
    const direct = await burst(12, 1, () => [`${G}/f/join`, { method: 'POST', body: '{}' }]);
    return { documented: 'strict (--public-proxy xff): herald-forwarded loopback = one shared "unattributed" bucket; a bot on the public port directly = exempt', viaHeraldNoXffPassedOf12: passed(a), first: firstRefusal(a), directLoopbackPassedOf12: passed(direct) };
  },
  async 'gateway-ipv6-64'() {
    const a = await burst(12, 1, i => [`${H}/gw/f/join`, { method: 'POST', headers: { 'X-Forwarded-For': `2001:db8:10:10::${i + 1}` }, body: '{}' }]);
    return { documented: 'IPv6 per /64 (guards.mjs addressBucket)', passedOf12From12AddressesOfOne64: passed(a), tally: tally(a) };
  },
  // ---------------------------------------------------------------- public MCP
  async 'mcp-key'() {
    if (!keys.length) return { skipped: 'no MCP key' };
    const call = i => [`${M}/public/mcp`, { method: 'POST', headers: { Authorization: `Bearer ${keys[0]}`, Accept: 'application/json, text/event-stream', 'X-Forwarded-For': '198.18.11.1' },
      body: JSON.stringify({ jsonrpc: '2.0', id: i, method: 'tools/call', params: { name: 'get_world_season', arguments: {} } }) }];
    const a = await burst(36, 1, call);
    return { documented: 'per key 30 then 1/s (PUBLIC_DEFAULTS keyRate), 429 with retry-after', passedOf36: passed(a), first: firstRefusal(a), tally: tally(a) };
  },
  async 'mcp-global'() {
    if (keys.length < 10) return { skipped: `needs 10 keys (stack.mjs --mcp-keys 10); have ${keys.length}` };
    await sleep(5_000); // (the global bucket full again: 200 at 50/s)
    const per = 30, use = keys.slice(1, 9);
    const a = await burst(use.length * per, 64, i => [`${M}/public/mcp`, { method: 'POST', headers: { Authorization: `Bearer ${use[i % use.length]}`, Accept: 'application/json, text/event-stream' },
      body: JSON.stringify({ jsonrpc: '2.0', id: i, method: 'tools/call', params: { name: 'get_world_season', arguments: {} } }) }]);
    return { documented: 'global 200 then 50/s (globalRate)', sent: a.length, passed: passed(a), first: firstRefusal(a), tally: tally(a) };
  },
  async 'mcp-body'() {
    if (keys.length < 10) return { skipped: 'needs 10 keys (stack.mjs --mcp-keys 10)' };
    await sleep(5_000);
    const agent = agentFor(1);
    const r = await request(agent, `${M}/public/mcp`, { method: 'POST', headers: { Authorization: `Bearer ${keys[9]}`, Accept: 'application/json, text/event-stream' }, keepBody: true,
      body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'get_world_season', arguments: { pad: 'a'.repeat(17 << 10) } } }) });
    agent.destroy();
    return { documented: 'body 16 KiB', status: r.status, code: refusalCode(r.body ?? ''), body: (r.body ?? '').slice(0, 160) };
  },
};

const out = {};
for (const [name, f] of Object.entries(PROBES)) {
  if (only && !only.has(name)) continue;
  const t0 = Date.now();
  try { out[name] = await f(); } catch (e) { out[name] = { error: String(e?.stack ?? e) }; }
  out[name].probeSecs = Math.round((Date.now() - t0) / 100) / 10;
  console.log(JSON.stringify({ [name]: out[name] }));
}
if (opt('out')) writeFileSync(opt('out'), `${JSON.stringify(out, null, 1)}\n`);
