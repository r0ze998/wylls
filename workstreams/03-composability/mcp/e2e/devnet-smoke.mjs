#!/usr/bin/env node
// (mcp-devnet, owner OK r0ze 2026-12-07 18:55) Smoke test of a running PUBLIC server in front of the devnet herald,
// through its loopback URL or its https tunnel URL. Read-only: every probe is a public read or a refusal; it revokes
// nothing and needs no key file (only the token of a key issued for the smoke, read from a file, never printed).
//
//   node e2e/devnet-smoke.mjs --url https://<mcp host> --token-file <file> \
//        [--expect-program GGFRJr9…] [--expect-cluster devnet] [--out <transcript.jsonl>]
//
// Exit 0 when every check passes, 1 otherwise. The transcript redacts the token. Unlike e2e/public-verify.mjs (a
// loopback verifier that also drives the rate limit and revokes the key), this one is safe to point at the live server.
import { parseArgs } from 'node:util';
import { readFileSync, writeFileSync } from 'node:fs';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';

const { values: v } = parseArgs({ options: { url: { type: 'string' }, 'token-file': { type: 'string' }, 'expect-program': { type: 'string' }, 'expect-cluster': { type: 'string' }, out: { type: 'string' } }, strict: true });
if (!v.url || !v['token-file']) { console.error('usage: devnet-smoke.mjs --url <base> --token-file <file> [--expect-program <id>] [--expect-cluster devnet] [--out <file>]'); process.exit(64); }
const base = v.url.replace(/\/$/, '');
const url = new URL(`${base}/public/mcp`);
const token = readFileSync(v['token-file'], 'utf8').trim();
const auth = { authorization: `Bearer ${token}` };
const rows = [];
let pass = 0; let fail = 0;
const redact = s => String(s).replaceAll(token, '[token]');
const check = (id, what, ok, detail = {}) => { rows.push({ id, what, result: ok ? 'PASS' : 'FAIL', ...JSON.parse(redact(JSON.stringify(detail))) }); ok ? pass++ : fail++; console.log(`${ok ? 'PASS' : 'FAIL'} ${id} ${what}`); };
const post = async (body, headers = {}) => {
  const r = await fetch(url, { method: 'POST', headers: { 'content-type': 'application/json', accept: 'application/json, text/event-stream', ...headers }, body: JSON.stringify(body) });
  const t = await r.text();
  let j = null; try { j = t ? JSON.parse(t) : null; } catch { j = { raw: t.slice(0, 200) }; }
  return { status: r.status, www: r.headers.get('www-authenticate'), body: j };
};
const sleep = ms => new Promise(r => setTimeout(r, ms));

// A — refusals first (they spend none of the key's budget)
const none = await post({ jsonrpc: '2.0', id: 1, method: 'tools/list' });
check('A1', 'no key → 401 with the wylls-public realm', none.status === 401 && /realm="wylls-public"/.test(String(none.www)), { status: none.status, www: none.www });
const forged = await post({ jsonrpc: '2.0', id: 1, method: 'tools/list' }, { authorization: `Bearer ${token.slice(0, -2)}${token.endsWith('AA') ? 'BB' : 'AA'}` });
check('A2', 'same key id, wrong secret → 401', forged.status === 401, { status: forged.status, message: forged.body?.error?.message });
const evilOrigin = await post({ jsonrpc: '2.0', id: 1, method: 'tools/list' }, { ...auth, origin: 'https://evil.example' });
check('A3', 'a foreign browser Origin → 403', evilOrigin.status === 403, { status: evilOrigin.status });
const get = await fetch(url);
check('A4', 'GET /public/mcp → 405 (no stream, no CORS)', get.status === 405, { status: get.status });
const owner = await fetch(`${base}/mcp`, { method: 'POST' });
const as = await fetch(`${base}/.well-known/oauth-authorization-server`);
check('A5', 'no owner endpoint, no authorization server (404)', owner.status === 404 && as.status === 404, { mcp: owner.status, as: as.status });

// B — the official SDK client with the key, every read tool once
const client = new Client({ name: 'wylls-devnet-smoke', version: '0.1.0' });
await client.connect(new StreamableHTTPClientTransport(url, { requestInit: { headers: auth } }));
check('B1', 'SDK client initializes with the key', client.getServerVersion()?.name === 'wylls-mcp-public', { server: client.getServerVersion() });
const { tools } = await client.listTools();
check('B2', 'tools/list = the 6 public read tools, all readOnlyHint, none destructive', tools.length === 6 && tools.every(t => t.annotations?.readOnlyHint === true && t.annotations?.destructiveHint === false), { tools: tools.map(t => t.name) });
const season = await client.callTool({ name: 'get_world_season', arguments: {} });
const rec = season.structuredContent?.record ?? {};
check('B3', 'get_world_season reads the world record', season.isError === false && /^\d+$/.test(String(season.structuredContent?.season)), { season: season.structuredContent?.season, cluster: rec.cluster, programId: rec.programId });
if (v['expect-program']) check('B4', 'the record\'s program = the expected program', rec.programId === v['expect-program'], { programId: rec.programId });
if (v['expect-cluster']) check('B5', 'the record\'s cluster = the expected cluster', rec.cluster === v['expect-cluster'], { cluster: rec.cluster });
// a result or a clean, coded refusal (NotFound for a file the herald has not published) — never a crash or a bare error
const okOrCoded = r => r.isError === false || typeof r.structuredContent?.error?.code === 'string';
for (const [id, name, args] of [['B6', 'get_standings', {}], ['B7', 'get_nations', {}], ['B8', 'get_sieges', {}], ['B9', 'get_season_final', {}], ['B10', 'get_public_holding', { p: 0, q: 0, site: 0 }]]) {
  const r = await client.callTool({ name, arguments: args });
  const size = JSON.stringify(r.structuredContent ?? {}).length;
  check(id, `${name} answers (a result or a coded refusal)`, okOrCoded(r), { isError: r.isError, code: r.structuredContent?.error?.code ?? null, bytes: size });
}
await sleep(2000);
let threw = null;
try { await client.callTool({ name: 'send_caravan', arguments: { planId: 'p', requestId: 'aaaaaaaa' } }); } catch (e) { threw = e.message; }
check('C1', 'no write tool: send_caravan is unknown here', /unknown tool/.test(String(threw)), { error: threw });
const bad = await client.callTool({ name: 'get_public_holding', arguments: { p: 0, q: 0, site: 0, extra: 1 } }).catch(e => ({ thrown: e.message }));
check('C2', 'bad arguments are refused clearly', Boolean(bad.thrown) || bad.isError === true, { error: bad.thrown ?? bad.structuredContent?.error ?? null });
await client.close();

if (v.out) writeFileSync(v.out, rows.map(r => JSON.stringify(r)).join('\n') + '\n', { mode: 0o644 });
console.log(`${pass} pass, ${fail} fail`);
process.exit(fail ? 1 : 0);
