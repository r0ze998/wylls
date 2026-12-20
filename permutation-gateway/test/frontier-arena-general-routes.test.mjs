// AI General arena, F-D1 (verify-703-delta; owner Q-V703-3 (b); r0ze 2026-12-18 Q-R703-3 (a) → fix-703-fd): a General's
// world proxy is DENY-BY-DEFAULT — only arena/general-routes.mjs's routes pass, each by its fog rule (the operator AI's
// view); everything else is refused before it reaches the herald or the relay.
//   1. the herald's whole Rust route table (server.rs, cqroutes.rs, chat.rs, creation.rs, read as source) is covered:
//      each route is allowed with a rule or named in DENIED — a new herald route fails here until it gets one;
//   2. a walk of EVERY herald route through the real proxy (createWorldProxy) with the General's real sight
//      (fog-sight.mjs over a herald stand-in): denied ones answer 404 GeneralRouteDenied and never reach upstream;
//      each allowed one is fogged by its rule (in sight / own key → passed, else 404 FoggedOut);
//   3. leak attempts (events, another player's /h/me, a clash in sight, path tricks, sockets, a POST read whose
//      answer names a province out of sight) are refused.
// Loopback only, on ports the OS assigns (were fixed 41825 proxy, 41826 herald stand-in, 41827 relay stand-in);
// 41828 is the launcher's Origin (never bound).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { readFileSync } from 'node:fs';
import { DENIED, GENERAL_ROUTES, generalRoute, provincesNamedIn } from '../src/frontier/arena/general-routes.mjs';
import { createGeneralSight } from '../src/frontier/arena/fog-sight.mjs';
import { createWorldProxy, WORLD_CHAT_POST_ROUTES, WORLD_FOG_ANSWER_MAX, WORLD_GET_ROUTES, WORLD_POST_ROUTES } from '../src/frontier/local-play-launcher.mjs';

const ME = '5fQPsn8hoaVddFG26cWQ5QFdqxWtUPNaZ9zH2E6LYzFn';
const OTHER = 'Huo2c3sYvHa3b3Y55qaiZGGL7UKCr8R9nTQpqSoRnJxJ';
const LAUNCHER = 41828;   // (the launcher's Origin only, never bound)
let PROXY = 0, HERALD = 0, RELAY = 0;   // (assigned by listenAny below)

// (fixed-port flake: a fixed loopback port in 32768–60999 can already be held by a port-0 socket of a parallel test
//  file on Linux, whose ephemeral range is 32768–60999, which gives EADDRINUSE.) Stand-ins listen on port 0. The proxy
//  checks the Host header against the port it was made with (local-play-launcher.mjs createWorldProxy), so it is made
//  with port 0, listens on port 0, and every request carries Host 127.0.0.1:0.
const listenAny = server => new Promise((res, rej) => { server.once('error', rej); server.listen(0, '127.0.0.1', () => res(server.address().port)); });
const PROXY_HOST = { host: '127.0.0.1:0' };
/** Request through the proxy at port, with the Host header the proxy expects. */
async function pfetch(port, p, { method = 'GET', headers = {}, body } = {}) {
  return new Promise((resolve, reject) => {
    const req = http.request({ host: '127.0.0.1', port, method, path: p, agent: false, headers: { ...PROXY_HOST, ...headers } }, res => {
      const chunks = [];
      res.on('data', c => chunks.push(c));
      res.on('end', () => { const buf = Buffer.concat(chunks); resolve({ status: res.statusCode, headers: res.headers, text: async () => buf.toString('utf8'), json: async () => JSON.parse(buf.toString('utf8')) }); });
    });
    req.on('error', reject);
    if (body !== undefined) req.write(body);
    req.end();
  });
}
const ORIGIN = `http://127.0.0.1:${LAUNCHER}`;
/** The General (nation 2): a village at (3,0); its nation also holds (7,-2); nation 4 holds (-9,9), far away. */
const heraldReads = { me: async w => (w === ME ? { ok: true, citizen: { faction: 2 }, holdings: [{ p: 3, q: 0, tile: 12, tier: 0 }], record: { hosts: [] } } : { ok: true, citizen: null, holdings: [] }),
  control: async () => ({ ok: true, control: { provinces: [{ p: 7, q: -2, control: 2 }, { p: -9, q: 9, control: 4 }] } }) };

/** Every `.route("path", get|post|any(` of the herald crate's routers, read as source. */
function heraldRouteTable() {
  const dir = new URL('../../frontier-node/crates/herald/src/', import.meta.url);
  const out = [];
  for (const f of ['server.rs', 'cqroutes.rs', 'chat.rs', 'creation.rs']) {
    const src = readFileSync(new URL(f, dir), 'utf8');
    for (const m of src.matchAll(/\.route\(\s*"([^"]+)",\s*(get|post|any)\(/g)) out.push({ path: m[1], method: m[2].toUpperCase(), file: f });
  }
  return out;
}
const SAMPLE = { pq: '3,0', bell: 'latest', d: '128', ring: '128', file: 'latest.bin', wallet: ME, citizen: ME, r: '3', pqs: '3,0,1', hash: 'ab'.repeat(32) };
const BY_PATH = { '/h/keep/{file}': '/h/keep/3,0.json', '/h/holding/{file}': '/h/holding/3,0,1.json', '/h/sieges/{file}': '/h/sieges/latest.json', '/h/conquest/{file}': '/h/conquest/1.json', '/h/standings/{file}': '/h/standings/latest.json' };
const sampleOf = p => BY_PATH[p] ?? p.replace(/\{(\*?)([a-z]+)\}/g, (_, star, k) => SAMPLE[k] ?? 'x');

test('F-D1: every herald route is classified — allowed with a fog rule, or denied with a reason (a new route fails here)', () => {
  const table = heraldRouteTable().filter(r => r.path.startsWith('/h/'));
  assert.ok(table.length >= 40, `the herald's route table was read (${table.length})`);
  const unclassified = [], both = [];
  for (const r of table) {
    const allowed = generalRoute(r.method, sampleOf(r.path)) !== null;
    const denied = Object.hasOwn(DENIED, r.path);
    if (!allowed && !denied) unclassified.push(`${r.method} ${r.path} (${r.file})`);
    if (allowed && denied) both.push(r.path);
  }
  assert.deepEqual(unclassified, [], 'give each a rule in arena/general-routes.mjs (GENERAL_ROUTES or DENIED)');
  assert.deepEqual(both, []);
  for (const k of Object.keys(DENIED)) assert.ok(table.some(r => r.path === k), `DENIED names a real herald route: ${k}`);
  // the proxy's relay routes: each is the General's own (allowed) — the relay holds them to its wallet and caps
  for (const r of WORLD_POST_ROUTES) assert.ok(['own-order', 'own-read-in-sight'].includes(generalRoute('POST', r)?.rule), r);
  for (const r of WORLD_GET_ROUTES) assert.equal(generalRoute('GET', r)?.rule, 'own-relay', r);
  for (const r of WORLD_CHAT_POST_ROUTES) assert.equal(generalRoute('POST', r)?.rule, 'own-nation', r);
  // every allowed route has one of the named rules, and no allowed GET is a herald route the page cannot fog
  for (const r of GENERAL_ROUTES) assert.ok(['public', 'aggregate', 'own-wallet', 'sight', 'own-relay', 'own-order', 'own-read-in-sight', 'own-nation'].includes(r.rule), r.name);
  assert.equal(generalRoute('GET', '/h/events'), null);
  assert.equal(generalRoute('POST', '/h/season'), null, 'by method too');
  assert.deepEqual(generalRoute('HEAD', '/h/keep/-1,2.json'), { name: 'keep', rule: 'sight', p: -1, q: 2 });
});

test('F-D1: the proxy walk — every herald route, through the real proxy with the General\'s sight: denied never reach the herald, allowed are fogged by their rule', async t => {
  const upSeen = [], relaySeen = [];
  let relayAnswer = { status: 200, body: '{}', headers: {} };
  const up = http.createServer((req, res) => { upSeen.push(`${req.method} ${req.url}`); req.resume(); res.writeHead(200, { 'content-type': 'application/json' }); res.end('{"herald":true}'); });
  const rl = http.createServer((req, res) => { relaySeen.push(`${req.method} ${req.url}`); req.resume(); req.on('end', () => { res.writeHead(relayAnswer.status, { 'content-type': 'application/json', ...relayAnswer.headers }); res.end(relayAnswer.body); }); });
  HERALD = await listenAny(up);
  RELAY = await listenAny(rl);
  t.after(() => new Promise(r => { up.closeAllConnections(); up.close(() => { rl.closeAllConnections(); rl.close(r); }); }));
  const fog = createGeneralSight({ wallet: ME, herald: heraldReads });
  const x = createWorldProxy({ port: 0, targetPort: HERALD, launcherPort: LAUNCHER, relayPort: RELAY, fog });
  PROXY = await listenAny(x);
  t.after(() => x.closeNow());
  const get = (p, method = 'GET') => pfetch(PROXY, p, { method, headers: { connection: 'close' } });
  const post = (p, body = '{}') => pfetch(PROXY, p, { method: 'POST', headers: { origin: ORIGIN, 'content-type': 'application/json', connection: 'close' }, body });
  const code = async r => { const b = await r.text(); try { return JSON.parse(b).error ?? null; } catch { return null; } };

  // 1. every GET herald route with its sample path
  const walked = [];
  for (const r of heraldRouteTable().filter(r => r.path.startsWith('/h/') && r.method === 'GET')) {
    const p = sampleOf(r.path), before = upSeen.length, rule = generalRoute('GET', p);
    const res = await get(p);
    const c = await code(res);
    if (!rule) {
      // (refused by the General's allow-list, or already by the proxy's own page-route rule — both before any upstream)
      assert.ok(res.status === 404 && ['GeneralRouteDenied', 'WorldRouteDenied'].includes(c), `${p} → ${res.status} ${c}`);
      assert.equal(upSeen.length, before, `${p} never reached the herald`);
    } else {
      // samples: own key, own province (3,0) — in sight
      assert.equal(res.status, 200, `${p} (${rule.rule})`);
    }
    walked.push(p);
  }
  assert.ok(walked.length >= 35);
  // 2. each allowed read fogged by its rule
  const fogged = async (p, want) => { const before = upSeen.length; const r = await get(p); const c = await code(r); if (want === 200) assert.equal(r.status, 200, p); else { assert.deepEqual([r.status, c], [404, want], p); assert.equal(upSeen.length, before, `${p} never reached the herald`); } };
  await fogged('/h/province/3,0/latest', 200);          // own village's province
  await fogged('/h/province/7,-2/latest', 200);         // its nation's province
  await fogged('/h/province/-9,9/latest', 'FoggedOut'); // another nation's, far away
  await fogged('/h/province/40,40/12', 'FoggedOut');
  await fogged('/h/keep/7,-2.json', 200);
  await fogged('/h/keep/-9,9.json', 'FoggedOut');
  await fogged(`/h/me/${ME}`, 200);
  await fogged(`/h/me/${OTHER}`, 'FoggedOut');          // another player's villages and hosts
  for (const p of ['/h/season', '/h/status', '/h/control/latest.bin', '/h/overview2/128/latest.bin', '/h/chat/info', '/h/province/3,0/latest']) assert.equal((await get(p, 'HEAD')).status, 200, `HEAD ${p}`);
  assert.equal((await get('/gw/f/local-play/info')).status, 200);
  assert.deepEqual(relaySeen.splice(0), ['GET /f/local-play/info']);

  // 3. leak attempts
  const before = upSeen.length;
  for (const p of ['/h/events', '/h/events?after=0', '/h/clash/3,0/latest', '/h/clash/-9,9/latest', '/h/holding/-9,9,1.json', '/h/bell/1/region/3',
    '/h/world/wide/page?after=', '/h/world/wide/route?at=1', '/h/sieges/latest.json', '/h/roster/128/latest.bin', '/h/overview/128/latest.bin',
    '/h/province/3,0', '/h/province/3,0/latest/x', '/h/keep/3,0', '/h/me', '/h/me/' + ME + '/x', '/H/events', '/h/Events', '/h/season/final.json',
    '/frontier/', '/gw/f/local-play/act/status', '/h/chat/admin/reports', '/h/province/99999999999999999999,0/latest']) {
    const r = await get(p); assert.equal(r.status === 404 || r.status === 400, true, `${p} → ${r.status}`); await r.text();
  }
  for (const p of ['/h/province/3,0/../../events', '/h/season/../events', '/h//events', '/h/./events', '/h/%65vents']) {
    const r = await get(p); assert.ok([400, 404].includes(r.status), `${p} → ${r.status}`); await r.text();
  }
  for (const p of ['/h/events', '/h/season', '/h/me/' + ME]) { const r = await post(p); assert.equal(r.status, 404, `POST ${p}`); await r.text(); }
  const pre = await pfetch(PROXY, '/h/events', { method: 'OPTIONS', headers: { origin: ORIGIN, 'access-control-request-method': 'POST', connection: 'close' } });
  assert.equal(pre.status, 404); await pre.text();
  assert.equal(upSeen.length, before, 'not one leak attempt reached the herald');
  for (const route of ['/h/ws', '/h/chat/ws']) {
    const status = await new Promise(resolve => {
      const req = http.request({ host: '127.0.0.1', port: PROXY, path: route, headers: { ...PROXY_HOST, connection: 'Upgrade', upgrade: 'websocket', origin: ORIGIN, 'sec-websocket-key': 'dGhlIHNhbXBsZSBub25jZQ==', 'sec-websocket-version': '13' } });
      req.on('response', res => { resolve(res.statusCode); res.resume(); });
      req.on('upgrade', (res, sock) => { sock.destroy(); resolve(101); });
      req.on('error', () => resolve('error'));
      req.end();
    });
    assert.equal(status, 403, `${route}: no live stream for a General`);
  }

  // 4. the relay's POST reads: the answer passes only when every province it names is in sight
  relayAnswer = { status: 200, body: JSON.stringify({ schema: 's', route: [{ key: 'k', p: '3', q: '0' }, { key: 'k2', p: 7, q: -2 }] }), headers: {} };
  let r = await post('/gw/f/expedition/preview');
  assert.equal(r.status, 200); assert.equal(JSON.parse(await r.text()).route.length, 2, 'in sight: passed whole');
  relayAnswer = { status: 200, body: JSON.stringify({ schema: 's', route: [{ key: 'k', p: 3, q: 0 }, { key: 'far', p: '-9', q: '9' }] }), headers: {} };
  r = await post('/gw/f/expedition/preview');
  assert.deepEqual([r.status, await code(r)], [404, 'FoggedOut'], 'one province out of sight: nothing of the answer');
  relayAnswer = { status: 200, body: JSON.stringify({ siege: { city: { p: 40, q: 40 } }, orders: [] }), headers: {} };
  r = await post('/gw/f/local-play/conquest/orders');
  assert.deepEqual([r.status, await code(r)], [404, 'FoggedOut']);
  relayAnswer = { status: 200, body: JSON.stringify({ orders: [], siege: null }), headers: {} };
  r = await post('/gw/f/local-play/conquest/orders'); assert.equal(r.status, 200); await r.text();
  relayAnswer = { status: 200, body: 'not json {', headers: {} };
  r = await post('/gw/f/expedition/preview'); assert.deepEqual([r.status, await code(r)], [404, 'FoggedOut'], 'unreadable: not passed unread');
  relayAnswer = { status: 200, body: JSON.stringify({ p: 3, q: 0 }), headers: { 'content-encoding': 'gzip' } };
  r = await post('/gw/f/expedition/preview'); assert.deepEqual([r.status, await code(r)], [404, 'FoggedOut'], 'compressed: not read, not passed');
  relayAnswer = { status: 200, body: JSON.stringify({ pad: 'x'.repeat(WORLD_FOG_ANSWER_MAX) }), headers: {} };
  r = await post('/gw/f/expedition/preview'); assert.deepEqual([r.status, await code(r)], [404, 'FoggedOut'], 'too long to read');
  // an action route (own order) is passed on as it is: the relay holds it to the wallet and the caps
  relayAnswer = { status: 200, body: '{"ok":true}', headers: {} };
  r = await post('/gw/f/local-play/act/context'); assert.equal(r.status, 200); await r.text();
  assert.ok(relaySeen.includes('POST /f/local-play/act/context'));
});

test('F-D1: without a fog (the person, operator residents) the proxy is as before — /h/events and the others pass', async t => {
  const seen = [];
  const up = http.createServer((req, res) => { seen.push(req.url); res.writeHead(200, { 'content-type': 'application/json' }); res.end('{}'); });
  HERALD = await listenAny(up);
  t.after(() => new Promise(r => { up.closeAllConnections(); up.close(r); }));
  const x = createWorldProxy({ port: 0, targetPort: HERALD, launcherPort: LAUNCHER });
  PROXY = await listenAny(x);
  t.after(() => x.closeNow());
  for (const p of ['/h/events', `/h/me/${OTHER}`, '/h/clash/-9,9/latest']) assert.equal((await pfetch(PROXY, p, { headers: { connection: 'close' } })).status, 200, p);
  assert.deepEqual(seen, ['/h/events', `/h/me/${OTHER}`, '/h/clash/-9,9/latest']);
});

test('F-D1: provincesNamedIn reads {p, q} anywhere (numbers or decimal strings); too deep or malformed → not in sight', () => {
  assert.deepEqual(provincesNamedIn({ a: [{ p: 1, q: -2 }, { x: { p: '3', q: '-4' } }], p: 5 }), [{ p: 1, q: -2 }, { p: 3, q: -4 }]);
  assert.ok(Number.isNaN(provincesNamedIn({ p: 'x', q: 1 })[0].p));
  let deep = { p: 1, q: 1 }; for (let i = 0; i < 40; i++) deep = { d: deep };
  assert.ok(provincesNamedIn(deep).some(x => Number.isNaN(x.p)));
});
