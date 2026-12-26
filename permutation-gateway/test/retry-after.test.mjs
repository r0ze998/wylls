// v1-herald-harden: a `429 RateLimited` says when to come back. The bucket knows the time to its next token
// (RateLimiter.wait); check() puts it on the RouteError as `headers`, errorResponse passes them on, and the Frontier
// public listener writes them (`out.headers`). The herald's /gw proxy forwards a Retry-After of whole seconds
// (frontier-node/crates/herald/tests/conn_limits.rs C5). Key-free: no chain, no key, no socket.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Readable } from 'node:stream';
import { RateLimiter } from '../src/guards.mjs';
import { errorResponse, RouteError } from '../src/routes/errors.mjs';
import { createFrontierHandler, FRONTIER_IP_LIMITS } from '../src/frontier/app.mjs';

test('RateLimiter.wait: whole seconds to the next token, at least 1 when empty, 0 with a token', () => {
  let now = 0;
  const l = new RateLimiter({ now: () => now });
  const limit = { burst: 2, perSecond: 0.2 };
  assert.equal(l.wait('a', limit), 0, 'an unknown key has its burst');
  assert.equal(l.take('a', limit), true);
  assert.equal(l.wait('a', limit), 0, 'one token left');
  assert.equal(l.take('a', limit), true);
  assert.equal(l.take('a', limit), false);
  assert.equal(l.wait('a', limit), 5, '1 token at 0.2/s');
  now = 2_500;
  assert.equal(l.take('a', limit), false);
  assert.equal(l.wait('a', limit), 3, '0.5 token there: 2.5 s → 3');
  const fast = { burst: 1, perSecond: 50 };
  l.take('b', fast);
  l.take('b', fast);
  assert.equal(l.wait('b', fast), 1, 'never 0 while refused');
});

test('check() throws RateLimited with Retry-After; errorResponse keeps the body and adds the header', () => {
  const l = new RateLimiter({ now: () => 0 });
  const limit = { burst: 1, perSecond: 0.1 };
  l.check('k', limit);
  let e;
  try { l.check('k', limit); } catch (x) { e = x; }
  assert.ok(e instanceof RouteError);
  assert.deepEqual([e.status, e.code], [429, 'RateLimited']);
  const r = errorResponse(e);
  assert.deepEqual(r.body, { error: 'too many requests; slow down', code: 'RateLimited' }, 'the body is as before');
  assert.deepEqual(r.headers, { 'Retry-After': '10' });
  // any other RouteError: no headers key, as before
  assert.equal('headers' in errorResponse(new RouteError(429, 'slow down', 'FaucetBusy')), false);
});

/** One request through a handler (the gateway-fixtures `call` shape, without its keyed imports). */
async function call(handle, method, url, { ip = '127.0.0.1', headers = {} } = {}) {
  const req = Readable.from([]);
  Object.assign(req, { method, url, headers, socket: { remoteAddress: ip } });
  const res = { headers: {}, once() {}, off() {} };
  await new Promise(resolve => {
    res.writeHead = (status, h) => { res.status = status; Object.assign(res.headers, h); };
    res.end = data => { res.body = data; resolve(); };
    handle(req, res);
  });
  return { status: res.status, headers: res.headers, json: JSON.parse(Buffer.from(res.body).toString()) };
}

test('the Frontier public listener: the per-address 429 carries Retry-After; the answers before it do not', async () => {
  const ctx = {
    cfg: { cluster: 'localnet', heraldPeer: '127.0.0.1' },
    limiter: new RateLimiter(),
    keeperGuard: { count() {} },
    funds: { async check() {} },
    log() {},
  };
  const handle = createFrontierHandler(ctx, { surface: 'public', routes: { 'GET /f/season': async () => ({ body: { ok: true } }) } });
  const { burst, perSecond } = FRONTIER_IP_LIMITS['GET /f/season'];
  const via = { ip: '127.0.0.1', headers: { 'x-forwarded-for': '198.51.100.7' } };
  for (let i = 0; i < burst; i++) {
    const r = await call(handle, 'GET', '/f/season', via);
    assert.equal(r.status, 200, `read ${i}`);
    assert.equal(r.headers['Retry-After'], undefined);
  }
  const r = await call(handle, 'GET', '/f/season', via);
  assert.deepEqual([r.status, r.json.code], [429, 'RateLimited']);
  const wait = Number(r.headers['Retry-After']);
  assert.ok(Number.isInteger(wait) && wait >= 1 && wait <= Math.ceil(1 / perSecond), `Retry-After ${r.headers['Retry-After']}`);
  assert.equal(r.headers['Content-Type'], 'application/json');
  // another address has its own bucket; loopback (bots, the MCP, judges) is not limited
  assert.equal((await call(handle, 'GET', '/f/season', { ip: '127.0.0.1', headers: { 'x-forwarded-for': '198.51.100.8' } })).status, 200);
  for (let i = 0; i < burst + 3; i++) assert.equal((await call(handle, 'GET', '/f/season')).status, 200);
});
