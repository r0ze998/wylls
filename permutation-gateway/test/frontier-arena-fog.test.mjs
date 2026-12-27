// AI General arena, round c (owner Q-V703-3 (b), 2026-12-11): fog of war on a General's world proxy — the sight the
// operator AI uses for its own view (own villages + its nation's held provinces, hosts left out, the page's survey),
// applied per province: reads of a province out of sight are 404 FoggedOut, the diff socket is refused, aggregate reads
// pass. BUILT, NOT LIVE-VERIFIED: a herald stand-in here (fake `me`/`control` for the sight; a loopback stand-in server
// for the proxy, on ports the OS assigns). No key, no chain.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { readFileSync } from 'node:fs';
import { createGeneralSight, FOG_RINGS_OPEN, provinceOfPath, SIGHT_TTL_MS } from '../src/frontier/arena/fog-sight.mjs';
import { homeNation, ringProvinces } from '../../permutation-server/web/frontier/fgeo.mjs';
import { createWorldProxy } from '../src/frontier/local-play-launcher.mjs';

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

/**
 * The provinces `publicHomes` reads for a first home (external-resident/public.mjs): rings 2..heartlandMaxRing whose
 * `homeNation` is `faction`. `place` is home.mjs `seasonPlace` (placement 0 → the wedge). The fog test does not import
 * the planner; the source pin below holds those two rules to this loop.
 */
function pageHeartland(season, faction) {
  const cq = season?.conquestParams ?? season ?? {};
  const placement = Number(cq.placement ?? 0);
  const place = placement === 0 ? undefined : { placement: placement === 2 ? 1 : placement, heartlandMaxRing: Number(cq.heartlandMaxRing ?? 3), genesisSeed: season?.genesisSeed ?? cq.genesisSeed };
  const hmr = Number(place?.heartlandMaxRing ?? season?.conquestParams?.heartlandMaxRing ?? 3);
  const out = [];
  for (let r = 2; r <= hmr; r++) for (const pr of ringProvinces(r)) if (homeNation(pr.p, pr.q, place) === faction) out.push(`${pr.p},${pr.q}`);
  return out.sort();
}

test('Q-V703b-1 (a): a joined General with no village sees its own nation\'s heartland home provinces (the page\'s set), and a General with a village does not', async () => {
  const homeSrc = readFileSync(new URL('../../permutation-server/web/frontier/home.mjs', import.meta.url), 'utf8');
  const publicSrc = readFileSync(new URL('../../workstreams/03-composability/mcp/examples/external-resident/public.mjs', import.meta.url), 'utf8');
  assert.match(homeSrc, /if \(placement === 0\) return undefined/);
  assert.match(homeSrc, /placement: placement === 2 \? 1 : placement, heartlandMaxRing: Number\(cq\.heartlandMaxRing \?\? 3\)/);
  // (publicHomes makes its list of provinces first — the rings and the nation — and then reads those of the list, and no others)
  assert.match(publicSrc, /for \(let r = 2; r <= hmr; r\+\+\) for \(let p = -r; p <= r; p\+\+\) for \(let q = -r; q <= r; q\+\+\) if \(ringOf\(p, q\) === r && homeNation\(p, q, place\) === faction\) at\.push\(\{ p, q, r \}\);/);
  assert.match(publicSrc, /for \(const \{ p, q \} of at\) \{/);
  const faction = 2;
  const season = { conquestParams: { placement: 0, heartlandMaxRing: 3 } };
  const expect = pageHeartland(season, faction);
  assert.deepEqual(expect, ['-2,1', '-2,2', '-3,1', '-3,2', '-3,3']);
  const villageLess = {
    me: async () => ({ ok: true, citizen: { faction }, holdings: [] }),
    control: async () => ({ ok: false }),
    season: async () => ({ ok: true, season }),
  };
  const sight = await createGeneralSight({ wallet: WALLET, herald: villageLess }).sight();
  assert.deepEqual([...sight].sort(), expect, 'the page\'s heartland provinces, and no others');
  const other = ringProvinces(2).map(pr => `${pr.p},${pr.q}`).find(k => !expect.includes(k));
  assert.ok(other);
  const gate = createGeneralSight({ wallet: WALLET, herald: villageLess });
  const [p, q] = expect[0].split(',').map(Number);
  assert.equal(await gate.allows(`/h/province/${p},${q}/latest`), true);
  assert.equal(await gate.allows(`/h/province/${other}/latest`), false, 'another nation\'s heartland province stays fogged');
  assert.deepEqual([...(await createGeneralSight({ wallet: WALLET, herald: villageLess }).sight())].sort(), expect, 'deterministic');
  // a village (not in this nation's heartland): those provinces stay out
  const withVillage = {
    me: async () => ({ ok: true, citizen: { faction }, holdings: [{ p: 3, q: 0, tile: 12, tier: 0 }] }),
    control: async () => ({ ok: false }),
    season: async () => ({ ok: true, season }),
  };
  const vs = await createGeneralSight({ wallet: WALLET, herald: withVillage }).sight();
  assert.ok(expect.every(k => !vs.has(k)), 'a General who already has a village is not handed the heartland');
  // not joined, or a season that cannot be read: nothing extra
  const unjoined = { me: async () => ({ ok: true, citizen: null, holdings: [] }), control: async () => ({ ok: false }), season: async () => ({ ok: true, season }) };
  assert.equal((await createGeneralSight({ wallet: WALLET, herald: unjoined }).sight()).size, 0);
  const down = { me: async () => ({ ok: true, citizen: { faction }, holdings: [] }), control: async () => ({ ok: false }), season: async () => { throw new Error('down'); } };
  assert.equal((await createGeneralSight({ wallet: WALLET, herald: down }).sight()).size, 0);
  // dispersed placement: the page's set, which is not the wedge set
  const dispersed = { conquestParams: { placement: 1, heartlandMaxRing: 3 }, genesisSeed: new Uint8Array(32).fill(1) };
  const dExpect = pageHeartland(dispersed, faction);
  assert.notDeepEqual(dExpect, expect);
  assert.ok(dExpect.length > 0);
  const dh = { me: async () => ({ ok: true, citizen: { faction }, holdings: [] }), control: async () => ({ ok: false }), season: async () => ({ ok: true, season: dispersed }) };
  assert.deepEqual([...(await createGeneralSight({ wallet: WALLET, herald: dh }).sight())].sort(), dExpect);
  // a held province outside the heartland stays in sight together with the home candidates; another nation's does not
  const held = {
    me: async () => ({ ok: true, citizen: { faction }, holdings: [] }),
    control: async () => ({ ok: true, control: { provinces: [{ p: 7, q: -2, control: faction }, { p: -9, q: 9, control: 4 }] } }),
    season: async () => ({ ok: true, season }),
  };
  const hs = await createGeneralSight({ wallet: WALLET, herald: held }).sight();
  assert.ok(hs.has('7,-2') && !hs.has('-9,9'));
  assert.ok(expect.every(k => hs.has(k)));
});

test('the fog ring constant is the operator AI\'s (local-play-operator-march.mjs WIDE_FIRST_RING, read as source)', () => {
  const src = readFileSync(new URL('../src/frontier/local-play-operator-march.mjs', import.meta.url), 'utf8');
  assert.match(src, new RegExp(`^export const WIDE_FIRST_RING = ${FOG_RINGS_OPEN};$`, 'm'));
});

test('the proxy with a fog: an out-of-sight province read is 404 FoggedOut (never reaches the herald), in sight and aggregates pass, the socket is refused', async t => {
  const seen = [];
  const up = http.createServer((req, res) => { seen.push(req.url); res.writeHead(200, { 'content-type': 'application/json' }); res.end('{"herald":true}'); });
  const UP = await listenAny(up);
  t.after(() => new Promise(r => { up.closeAllConnections(); up.close(r); }));
  // (F-D1, fix-703-fd: the proxy asks the sight per province — `has(p, q)` — and the General's own key — `wallet`)
  const fog = { wallet: WALLET, has: async (p, q) => !(p === 9 && q === 9) };
  const x = createWorldProxy({ port: 0, targetPort: UP, launcherPort: 41502, fog });
  const PROXY = await listenAny(x);
  t.after(() => x.closeNow());
  const get = p => pfetch(PROXY, p);
  const r1 = await get('/h/province/9,9/latest');
  assert.deepEqual([r1.status, (await r1.json()).error], [404, 'FoggedOut']);
  assert.equal((await get('/h/keep/9,9.json')).status, 404);
  assert.equal((await get('/h/province/3,0/latest')).status, 200);
  assert.equal((await get('/h/status')).status, 200);
  assert.deepEqual(seen, ['/h/province/3,0/latest', '/h/status'], 'the fogged reads never reached the herald');
  const status = await new Promise(resolve => {
    const req = http.request({ host: '127.0.0.1', port: PROXY, path: '/h/ws', headers: { ...PROXY_HOST, connection: 'Upgrade', upgrade: 'websocket', origin: 'http://localhost:41502', 'sec-websocket-key': 'dGhlIHNhbXBsZSBub25jZQ==', 'sec-websocket-version': '13' } });
    req.on('response', res => { resolve(res.statusCode); res.resume(); });
    req.on('upgrade', () => resolve(101));
    req.on('error', () => resolve('error'));
    req.end();
  });
  assert.equal(status, 403, 'no live diff stream for a fogged General');
});
