#!/usr/bin/env node
// v1-load-test: ramps of simulated clients against the LOCAL stack of scripts/load/stack.mjs (README.md).
//
//   node scripts/load/loadgen.mjs --scenario spectators|flood|gateway|mcp --run DIR [--steps 10,50,200] [--secs 20]
//        [--ips many|one|none] [--rate-x 1] [--out FILE.json]
//
// Scenarios (one virtual client = one keep-alive Agent of 6 sockets, like a browser, and its own X-Forwarded-For):
//   spectators  the page's load (index + assets + the first /h/* reads), one WS /h/ws with a `sub`, then the page's
//               steady /h/* mix (reports/herald-load-50.md capture: ~80 requests/min) × --rate-x
//   flood       closed loop: every client asks /h/* reads back to back (the most one address can push)
//   gateway     through the herald's /gw: per client POST /f/join at its documented steady rate (0.2/s), POST /f/relay
//               (2/s) and GET /f/quota (2/s), each × --rate-x (1 = exactly at the cap, 2 = twice it)
//   mcp         closed loop: public MCP tools/call (get_world_season / get_standings / get_nations), the keys of DIR
//               shared round robin, own X-Forwarded-For (the MCP trusts the right-most entry)
// --ips: many = client i is 198.18.x.y (i), one = every client 198.18.0.1, none = no X-Forwarded-For (loopback).
// Targets go through lib.guardTarget (loopback, 41826–41829 only).
import { readFileSync, writeFileSync, existsSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Recorder, agentFor, guardTarget, rampSteps, refusalCode, request, sleep, wsOpen, wsSend, xffAddress } from './lib.mjs';
import { sampler } from './sample.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const args = process.argv.slice(2);
const opt = (k, d) => { const i = args.indexOf(`--${k}`); return i >= 0 ? args[i + 1] : d; };
const scenario = opt('scenario', 'spectators');
const run = opt('run');
const steps = rampSteps(opt('steps', '10,50,200'));
const secs = Number(opt('secs', '20'));
const ips = opt('ips', 'many');
const rateX = Number(opt('rate-x', '1'));
const HERALD = String(guardTarget(opt('herald', 'http://127.0.0.1:41826'))).replace(/\/$/, '');
const MCP = String(guardTarget(opt('mcp', 'http://127.0.0.1:41829'))).replace(/\/$/, '');
if (!run || !['spectators', 'flood', 'gateway', 'mcp'].includes(scenario) || !['many', 'one', 'none'].includes(ips)) {
  console.error('usage: loadgen.mjs --scenario spectators|flood|gateway|mcp --run DIR [--steps 10,50,200] [--secs 20] [--ips many|one|none] [--rate-x 1] [--out FILE]');
  process.exit(64);
}
const pids = existsSync(path.join(run, 'pids.json')) ? JSON.parse(readFileSync(path.join(run, 'pids.json'), 'utf8')) : [];
const xff = i => (ips === 'none' ? {} : { 'X-Forwarded-For': ips === 'one' ? '198.18.0.1' : xffAddress(i) });

// ------------------------------------------------------------------ the page's reads (fixture paths)
// After the fixture's last event (669) a cursor read is an empty page, as a page that is caught up.
const PROVINCES = ['2,0', '2,-1', '3,0', '3,-1', '3,-2', '4,-1', '4,-2'];
const RINGS = [2, 3, 4];
const FIRST = ['/h/season', '/h/status', '/h/world', ...RINGS.map(r => `/h/overview2/${r}/latest.bin`), ...RINGS.map(r => `/h/roster/${r}/latest.bin`),
  '/h/standings/latest.json', '/h/keep/2,0.json', '/h/keep/3,0.json', '/h/conquest/0.json', '/h/conquest/1.json', '/h/events?after=600'];
/** The steady mix per page per minute (herald-load-50 capture 2026-11-23, rounded). The fixture writes no
 *  caravans/structures/nations files (404 NotYet), so their 3 × 3.1/min read the keep and conquest files instead. */
const MIX = [['/h/events?after=669', 27.4], ['province', 5.1], ['/h/me/11111111111111111111111111111111', 3.1], ['/h/keep/2,0.json', 3.1], ['/h/keep/3,0.json', 3.1],
  ['/h/conquest/0.json', 3.1], ['/h/conquest/1.json', 3.1], ['/h/standings/latest.json', 3], ['/h/control/latest.bin', 3], ['/h/season', 2.6], ['/h/world/wide', 2],
  ...RINGS.map(r => [`/h/roster/${r}/latest.bin`, 1.6]), ...RINGS.map(r => [`/h/overview2/${r}/latest.bin`, 0.8])];
const MIX_PER_MIN = MIX.reduce((a, [, w]) => a + w, 0);
const FLOOD = ['/h/season', '/h/events?after=669', '/h/province/3,0/latest', '/h/overview2/3/latest.bin', '/h/standings/latest.json', '/h/keep/2,0.json'];
const label = p => p.replace(/\/h\/keep\/[^/]+/, '/h/keep/*').replace(/\/h\/conquest\/[^/]+/, '/h/conquest/*').replace(/\/h\/province\/[^/]+/, '/h/province/*').replace(/\/(overview2|roster)\/\d+/, '/$1/*').replace(/\?.*$/, '');

function pageAssets() {
  const dir = path.join(ROOT, 'permutation-server/web/frontier');
  const html = readFileSync(path.join(dir, 'index.html'), 'utf8');
  const refs = [...html.matchAll(/(?:src|href)="([^"#]+)"/g)].map(m => m[1]).filter(r => !r.startsWith('http') && r !== './');
  const mods = readdirSync(dir).filter(n => n.endsWith('.mjs')).sort().slice(0, 60);
  return ['/frontier/', ...new Set([...refs, ...mods].map(r => `/frontier/${r.replace(/^\.\//, '')}`))];
}

async function get(rec, agent, url, lab, headers) {
  const r = await request(agent, url, { headers: { 'Accept-Encoding': 'gzip', ...headers }, keepBody: true });
  rec.add(lab, r.ms, r.status, { code: r.status >= 400 ? refusalCode(r.body ?? '') ?? r.error : r.error, retryAfter: r.headers?.['retry-after'] });
  return r;
}

// ------------------------------------------------------------------ one virtual client per scenario
async function spectator(i, rec, until, ws) {
  const agent = agentFor(6), h = xff(i);
  try {
    for (const a of pageAssets()) await get(rec, agent, `${HERALD}${a}`, 'asset', h);
    await Promise.all(FIRST.map(p => get(rec, agent, `${HERALD}${p}`, label(p), h)));
    const sock = await wsOpen(`${HERALD.replace('http', 'ws')}/h/ws`, { headers: h });
    ws.attempts++;
    ws.ms.push(sock.ms);
    if (sock.status === 101) { ws.open++; wsSend(sock, { op: 'sub', provinces: [[3, 0]], rings: [3], bells: true }); ws.sockets.push(sock); }
    else ws.refused[sock.code ?? sock.error ?? sock.status] = (ws.refused[sock.code ?? sock.error ?? sock.status] ?? 0) + 1;
    const gap = 60_000 / (MIX_PER_MIN * rateX);
    while (Date.now() < until) {
      let x = Math.random() * MIX_PER_MIN, p = MIX[0][0];
      for (const [q, w] of MIX) { if ((x -= w) <= 0) { p = q; break; } }
      if (p === 'province') p = `/h/province/${PROVINCES[i % PROVINCES.length]}/latest`;
      await get(rec, agent, `${HERALD}${p}`, label(p), h);
      await sleep(gap * (0.5 + Math.random()));
    }
  } finally { agent.destroy(); }
}

async function flooder(i, rec, until) {
  const agent = agentFor(1), h = xff(i);
  try { for (let k = i; Date.now() < until; k++) { const p = FLOOD[k % FLOOD.length]; await get(rec, agent, `${HERALD}${p}`, label(p), h); } } finally { agent.destroy(); }
}

const GW = [['POST /f/join', 0.2, '{}'], ['POST /f/relay', 2, '{"tx":"AA=="}'], ['GET /f/quota', 2, null]];
async function gatewayClient(i, rec, until) {
  const agent = agentFor(6), h = xff(i);
  try {
    await Promise.all(GW.map(async ([key, rate, body]) => {
      const [method, p] = key.split(' ');
      const url = `${HERALD}/gw${p}${p === '/f/quota' ? '?wallet=11111111111111111111111111111111' : ''}`;
      // start a random fraction of a period in, then exactly rate × rate-x per second
      await sleep(Math.random() * (1000 / (rate * rateX)));
      for (let next = Date.now(); Date.now() < until; next += 1000 / (rate * rateX)) {
        const r = await request(agent, url, { method, headers: h, body, keepBody: true });
        rec.add(key, r.ms, r.status, { code: r.status === 429 ? refusalCode(r.body ?? '') : null, retryAfter: r.headers?.['retry-after'] });
        await sleep(Math.max(0, next + 1000 / (rate * rateX) - Date.now()));
      }
    }));
  } finally { agent.destroy(); }
}

const TOOLS = ['get_world_season', 'get_standings', 'get_nations'];
async function mcpClient(i, rec, until, keys) {
  const agent = agentFor(1), h = { ...xff(i), Authorization: `Bearer ${keys[i % keys.length]}`, Accept: 'application/json, text/event-stream' };
  try {
    for (let k = 0; Date.now() < until; k++) {
      const name = TOOLS[k % TOOLS.length];
      const r = await request(agent, `${MCP}/public/mcp`, { method: 'POST', headers: h, keepBody: true, body: JSON.stringify({ jsonrpc: '2.0', id: k, method: 'tools/call', params: { name, arguments: {} } }) });
      let st = r.status;
      if (st === 200 && /"isError":true/.test(r.body ?? '')) st = 'toolError';
      rec.add(name, r.ms, st, { code: r.status >= 400 ? refusalCode(r.body ?? '') : null, retryAfter: r.headers?.['retry-after'] });
      if (r.status === 429) await sleep(Number(r.headers?.['retry-after'] ?? 1) * 1000);
    }
  } finally { agent.destroy(); }
}

// ------------------------------------------------------------------ ramp
const keys = scenario === 'mcp' ? readFileSync(path.join(run, 'mcp-key.txt'), 'utf8').trim().split('\n') : [];
const results = { scenario, ips, rateX, secs, at: new Date().toISOString(), steps: [] };
for (const n of steps) {
  const rec = new Recorder();
  const ws = { attempts: 0, open: 0, refused: {}, ms: [], sockets: [] };
  const s = sampler(pids.map(p => p.pid), { everyMs: 2_000 });
  const t0 = Date.now(), until = t0 + secs * 1000;
  const loop = (async () => { const lag = []; let t = performance.now(); while (Date.now() < until) { await sleep(100); const now = performance.now(); lag.push(now - t - 100); t = now; } return lag; })();
  await Promise.all(Array.from({ length: n }, (_, i) => (scenario === 'spectators' ? spectator(i, rec, until, ws) : scenario === 'flood' ? flooder(i, rec, until)
    : scenario === 'gateway' ? gatewayClient(i, rec, until) : mcpClient(i, rec, until, keys))));
  const wall = (Date.now() - t0) / 1000;
  const lag = await loop;
  const proc = await s.stop();
  const wsOpenAtEnd = ws.sockets.filter(x => !x.closed).length;
  const wsAcks = ws.sockets.filter(x => x.messages.some(m => m?.op === 'subscribed')).length;
  for (const x of ws.sockets) x.close();
  const sum = rec.summary();
  const byName = Object.fromEntries(pids.map(p => [p.name, proc[p.pid]]));
  const row = { clients: n, wallSecs: Math.round(wall * 10) / 10, rps: Math.round((sum.all.n / wall) * 10) / 10, ...sum, processes: byName,
    generatorLoopLagP99: lag.length ? Math.round(lag.sort((a, b) => a - b)[Math.floor(lag.length * 0.99)]) : null,
    ws: scenario === 'spectators' ? { attempts: ws.attempts, open: ws.open, openAtEnd: wsOpenAtEnd, subscribedAcks: wsAcks, refused: ws.refused, connectP95: ws.ms.length ? Math.round(ws.ms.sort((a, b) => a - b)[Math.floor(ws.ms.length * 0.95)]) : null } : undefined };
  results.steps.push(row);
  console.log(JSON.stringify({ clients: n, rps: row.rps, all: sum.all, ws: row.ws, processes: byName, loopLagP99: row.generatorLoopLagP99 }));
  await sleep(3_000);
}
if (opt('out')) writeFileSync(opt('out'), `${JSON.stringify(results, null, 1)}\n`);
