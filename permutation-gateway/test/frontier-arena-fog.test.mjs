// AI General arena, round c (owner Q-V703-3 (b), 2026-12-11): fog of war on a General's world proxy — the sight the
// operator AI uses for its own view (own villages + its nation's held provinces, hosts left out, the page's survey),
// applied per province: reads of a province out of sight are 404 FoggedOut, the diff socket is refused, aggregate reads
// pass. BUILT, NOT LIVE-VERIFIED: a herald stand-in here (fake `me`/`control` for the sight; a loopback stand-in server
// for the proxy, 41534–41535 only). No key, no chain.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { readFileSync } from 'node:fs';
import { createGeneralSight, FOG_RINGS_OPEN, provinceOfPath, SIGHT_TTL_MS } from '../src/frontier/arena/fog-sight.mjs';
import { createWorldProxy } from '../src/frontier/local-play-launcher.mjs';

const WALLET = '5fQPsn8hoaVddFG26cWQ5QFdqxWtUPNaZ9zH2E6LYzFn';
/** A herald stand-in: the General (nation 2) has one village at (3,0) tile 12; its nation also holds (7,-2). */
const herald = ({ joined = true, control = true } = {}) => {
  const calls = [];
  return {
    calls,
    me: async w => { calls.push(['me', w]); return joined ? { ok: true, citizen: { faction: 2 }, holdings: [{ p: 3, q: 0, tile: 12, tier: 0 }], record: { hosts: [] } } : { ok: true, citizen: null, holdings: [] }; },
    control: async () => { calls.push(['control']); return control ? { ok: true, control: { provinces: [{ p: 7, q: -2, control: 2 }, { p: -9, q: 9, control: 4 }] } } : { ok: false }; },
  };
};

test('the sight: own village and own nation\'s provinces in sight; another nation\'s far province, not; cached for SIGHT_TTL_MS', async () => {
  let t = 0;
  const h = herald();
  const s = createGeneralSight({ wallet: WALLET, herald: h, now: () => t });
  const sight = await s.sight();
  assert.ok(sight.has('3,0'), 'the village\'s own province');
  assert.ok(sight.has('7,-2'), 'a province its nation holds');
  assert.ok(!sight.has('-9,9'), 'another nation\'s province, far away');
  assert.ok(!sight.has('40,40'));
  assert.equal(await s.allows('/h/province/3,0/latest'), true);
  assert.equal(await s.allows('/h/keep/-9,9.json'), false);
  assert.equal(await s.allows('/h/season'), true, 'aggregate reads pass');
  assert.equal(await s.allows(`/h/me/${WALLET}`), true);
  const n = h.calls.length; await s.sight(); assert.equal(h.calls.length, n, 'cached');
  t += SIGHT_TTL_MS; await s.sight(); assert.ok(h.calls.length > n, 're-read after the TTL');
  // not joined: nothing in sight; no control snapshot: own villages only
  assert.equal((await createGeneralSight({ wallet: WALLET, herald: herald({ joined: false }) }).sight()).size, 0);
  const noCtl = await createGeneralSight({ wallet: WALLET, herald: herald({ control: false }) }).sight();
  assert.ok(noCtl.has('3,0') && !noCtl.has('7,-2'));
  // an unreadable herald shows nothing
  assert.equal(await createGeneralSight({ wallet: WALLET, herald: { me: async () => { throw new Error('down'); }, control: async () => ({}) } }).allows('/h/province/3,0/latest'), false);
  assert.deepEqual([provinceOfPath('/h/province/-3,4/latest'), provinceOfPath('/h/keep/5,-1.json'), provinceOfPath('/h/province/x/latest'), provinceOfPath('/h/overview2/3/latest.bin')], [{ p: -3, q: 4 }, { p: 5, q: -1 }, null, null]);
});

test('the fog ring constant is the operator AI\'s (local-play-operator-march.mjs WIDE_FIRST_RING, read as source)', () => {
  const src = readFileSync(new URL('../src/frontier/local-play-operator-march.mjs', import.meta.url), 'utf8');
  assert.match(src, new RegExp(`^export const WIDE_FIRST_RING = ${FOG_RINGS_OPEN};$`, 'm'));
});

test('the proxy with a fog: an out-of-sight province read is 404 FoggedOut (never reaches the herald), in sight and aggregates pass, the socket is refused', async t => {
  const seen = [];
  const up = http.createServer((req, res) => { seen.push(req.url); res.writeHead(200, { 'content-type': 'application/json' }); res.end('{"herald":true}'); });
  await new Promise(r => up.listen(41535, '127.0.0.1', r));
  t.after(() => new Promise(r => { up.closeAllConnections(); up.close(r); }));
  // (F-D1, fix-703-fd: the proxy asks the sight per province — `has(p, q)` — and the General's own key — `wallet`)
  const fog = { wallet: WALLET, has: async (p, q) => !(p === 9 && q === 9) };
  const x = createWorldProxy({ port: 41534, targetPort: 41535, launcherPort: 41502, fog });
  await new Promise(r => x.listen(41534, '127.0.0.1', r));
  t.after(() => x.closeNow());
  const get = p => fetch(`http://127.0.0.1:41534${p}`);
  const r1 = await get('/h/province/9,9/latest');
  assert.deepEqual([r1.status, (await r1.json()).error], [404, 'FoggedOut']);
  assert.equal((await get('/h/keep/9,9.json')).status, 404);
  assert.equal((await get('/h/province/3,0/latest')).status, 200);
  assert.equal((await get('/h/status')).status, 200);
  assert.deepEqual(seen, ['/h/province/3,0/latest', '/h/status'], 'the fogged reads never reached the herald');
  const status = await new Promise(resolve => {
    const req = http.request({ host: '127.0.0.1', port: 41534, path: '/h/ws', headers: { connection: 'Upgrade', upgrade: 'websocket', origin: 'http://localhost:41502', 'sec-websocket-key': 'dGhlIHNhbXBsZSBub25jZQ==', 'sec-websocket-version': '13' } });
    req.on('response', res => { resolve(res.statusCode); res.resume(); });
    req.on('upgrade', () => resolve(101));
    req.on('error', () => resolve('error'));
    req.end();
  });
  assert.equal(status, 403, 'no live diff stream for a fogged General');
});
