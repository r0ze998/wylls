// (2026-12-25, launch) The smoke pass over a running public server (e2e/world4-smoke.mjs), itself put to the test: against
// a stand-in on this machine. KEY-FREE: test/play-fixture.mjs, no world, no chain.
//   S1 a healthy dry-run server: every check passes, and not one order reaches the gateway
//   S2 a server that plays for real: nothing is submitted; play off or --reads-only: the same
//   S3 a server that only claims to be in dry run: the pass fails at the first order and sends no second one
//   S4 what must fail does: no world tools, an answer without its age, no server, another world than expected
//   S5 a world behind its clock: a warning, a failure over --max-behind
//   S6 a limit is waited out; a key is never in the report
//   S7 a whole pass fits a stranger's limits (no key): both the code's defaults and World 4's, waiting only as told
//   S9 the server goes away half way: the pass ends with its report
//   S10 a used-up day, a pause, a key wanted: a warning, not a fault; another world than expected: no order at all
//   S11 the last line never says "nothing was sent" after an order that may have left
//   S8 the command line: http only on this machine, one target, whole numbers
import test from 'node:test';
import assert from 'node:assert/strict';
import { smoke, smokeUrl, standIn, main, playLine } from '../e2e/world4-smoke.mjs';

const real = (...a) => globalThis.fetch(...a);
const failed = r => r.rows.filter(x => x.result === 'FAIL').map(x => x.id);
const row = (r, id) => r.rows.find(x => x.id === id);
const nap = async () => {};
/** A `fetch` that notes every tool called and may change the answer of one. */
function spy(change = {}) {
  const tools = [];
  return { tools, fetch: async (url, init) => {
    const m = JSON.parse(init.body), name = m.method === 'tools/call' ? m.params.name : m.method;
    tools.push(name);
    const res = await real(url, init);
    if (!change[name]) return res;
    const body = await res.json();
    return new Response(JSON.stringify(change[name](body) ?? body), { status: res.status, headers: res.headers });
  } };
}
async function pass(o = {}, more = {}) {
  const s = await standIn(o);
  try { return { ...(await smoke({ url: s.url, wait: nap, ...more })), posts: s.gw.posts() }; } finally { await s.close(); }
}

test('S1 a healthy dry-run server: every check passes, and not one order reaches the gateway', async () => {
  const r = await pass();
  assert.deepEqual([r.ok, failed(r), r.play.tested, r.posts], [true, [], true, []]);
  assert.deepEqual(['C5', 'C6', 'C7', 'C8', 'T1'].map(id => row(r, id)?.result), Array(5).fill('PASS'));
  assert.equal(r.asOf.turnsBehind, 1);
});

test('S2 a server that plays for real, or not at all: nothing is submitted', async () => {
  for (const [o, more, why] of [[{ mode: 'on' }, {}, /mode is "on"/], [{ mode: 'off' }, {}, /lists no play tools/], [{}, { readsOnly: true }, /reads-only/]]) {
    const w = spy(), r = await pass(o, { ...more, fetch: w.fetch });
    assert.deepEqual([r.ok, r.play.tested, r.posts], [true, false, []]);
    assert.match(row(r, 'C0').detail, why);
    assert.ok(!w.tools.some(t => t.startsWith('submit_')), JSON.stringify(o));
  }
});

test('S3 a server that only claims to be in dry run: the pass fails at the first order and sends no second one', async () => {
  const w = spy({ get_play_info: b => { b.result.structuredContent.server.mode = 'dry-run'; } });
  const r = await pass({ mode: 'on' }, { fetch: w.fetch });
  assert.deepEqual([r.ok, failed(r)[0]], [false, 'C5']);
  // (the first submit is the one with bytes that are no transaction: refused by the server before any gateway request)
  assert.deepEqual([w.tools.filter(t => t.startsWith('submit_')).length, r.posts.length], [2, 1]);
});

test('S4 what must fail does', async () => {
  const noAge = await pass({}, { fetch: spy({ get_nations: b => { delete b.result.structuredContent.asOf; } }).fetch });
  assert.deepEqual(failed(noAge), ['B5']);
  const old = await pass({}, { fetch: spy({ 'tools/list': b => { b.result.tools = b.result.tools.filter(t => t.name !== 'get_world_guide'); }, initialize: b => { b.result.instructions = 'read-only'; } }).fetch });
  assert.deepEqual(failed(old), ['A2', 'A3']);
  // (the server as it was before 2026-12-25: codes instead of names. The pass goes on to its end and says so)
  const codes = await pass({}, { fetch: spy({ get_map_view: b => { const o = b.result?.structuredContent; if (!o) return; o.province = { keep: o.keep }; delete o.keep; } }).fetch });
  assert.deepEqual([failed(codes), codes.play.tested], [['B9b'], true]);
  const other = await pass({}, { expect: { cluster: 'mainnet-beta', world: '999' } });
  assert.deepEqual(failed(other), ['W-cluster', 'W-world']);
  const s = await standIn(); await s.close();
  assert.deepEqual(failed(await smoke({ url: s.url, wait: nap })), ['A1']);
});

test('S5 a world behind its clock: a warning, a failure over --max-behind', async () => {
  const r = await pass({ turn: 90 });
  assert.deepEqual([r.ok, row(r, 'T1').result], [true, 'WARN']);
  assert.match(row(r, 'T1').detail, /settled through turn 30, clock at 90: 60 behind/);
  assert.deepEqual(failed(await pass({ turn: 90 }, { maxBehind: 10 })), ['T1']);
  assert.equal((await pass({ turn: 90 }, { maxBehind: 60 })).ok, true);
});

test('S6 a limit is waited out; a key is never in the report', async () => {
  const s = await standIn(), waits = [];
  let first = true;
  const f = async (url, init) => {
    if (first && init.body.includes('get_standings')) { first = false; return new Response('{}', { status: 429, headers: { 'retry-after': '2' } }); }
    // (the stand-in keeps no keys: the key is looked at here and not passed on)
    const { authorization, ...headers } = init.headers;
    assert.equal(authorization, 'Bearer tok-123');
    const res = await real(url, { ...init, headers }), body = await res.text();
    return new Response(init.body.includes('"get_world_status"') ? body.replace('"cluster":"devnet"', '"cluster":"tok-123"') : body, { status: res.status, headers: res.headers });
  };
  try {
    const r = await smoke({ url: s.url, token: 'tok-123', fetch: f, wait: async ms => { waits.push(ms); }, expect: { cluster: 'x' } });
    assert.deepEqual([waits, row(r, 'B4').result, JSON.stringify(r).includes('tok-123')], [[2000], 'PASS', false]);
  } finally { await s.close(); }
});

test('S7 a whole pass fits a stranger\'s limits', async () => {
  for (const publicLimits of [{ anonRate: { burst: 10, everySecs: 3 }, anonPerDay: 500 }, { anonRate: { burst: 30, everySecs: 1 }, anonPerDay: 3_000 }]) {
    const s = await standIn({ publicLimits });
    let waited = 0;
    try {
      const r = await smoke({ url: s.url, wait: async ms => { waited += ms; s.server.clock.t += ms; } });
      assert.deepEqual([failed(r), r.play.tested, waited > 0], [[], true, true]);
      assert.ok(waited < 150_000, `${waited / 1000} s of waiting`);
    } finally { await s.close(); }
  }
});

test('S8 the command line: http only on this machine, one target, whole numbers', async () => {
  assert.equal(smokeUrl('http://127.0.0.1:9'), 'http://127.0.0.1:9/public/mcp');
  assert.equal(smokeUrl('https://mcp.example/public/mcp'), 'https://mcp.example/public/mcp');
  for (const bad of ['http://mcp.example', 'ftp://127.0.0.1', 'https://a:b@mcp.example', 'https://mcp.example/?k=1', 'nonsense']) assert.equal(smokeUrl(bad), null, bad);
  const quiet = { out() {}, err() {} };
  for (const argv of [[], ['--url', 'http://mcp.example'], ['--url', 'http://127.0.0.1:9', '--stand-in'], ['--stand-in', '--max-behind', '-1'], ['--stand-in', '--max-behind', ''], ['--nope']]) assert.equal(await main(argv, quiet), 64, argv.join(' '));
  assert.equal(await main(['--stand-in'], quiet), 0);
});

test('S9 the server goes away half way: the pass ends with its report', async () => {
  for (const from of ['tools/list', 'get_play_info', 'submit_signed_village']) {
    let gone = false;
    const r = await pass({}, { fetch: async (url, init) => { gone ||= init.body.includes(`"${from}"`); if (gone) throw Object.assign(new TypeError('fetch failed'), { cause: { code: 'ECONNREFUSED' } }); return real(url, init); } });
    assert.equal(r.ok, false, from);
    assert.ok(r.rows.some(x => x.result === 'FAIL' && /ECONNREFUSED/.test(x.detail ?? '')), from);
  }
});

test('S10 a used-up day, a pause or a key wanted is a warning; another world than expected gets no order', async () => {
  const s = await standIn();
  try {
    const runs = [];
    for (let i = 0; i < 3; i++) runs.push(await smoke({ url: s.url, wait: async ms => { s.server.clock.t += ms; } }));
    assert.deepEqual(runs.map(r => [r.ok, row(r, 'C5').result]), [[true, 'PASS'], [true, 'PASS'], [true, 'WARN']], 'two entries a day from one address');
    assert.match(row(runs[2], 'C5').detail, /PlayDailyCap/);
  } finally { await s.close(); }
  const refuse = code => ({ submit_signed_entry: b => { if (b.result) b.result = { isError: true, structuredContent: { ok: false, error: { code, message: 'x', sent: false } } }; } });
  for (const code of ['WritesPaused', 'KeyRequired', 'TooManySessions']) assert.deepEqual([failed(await pass({}, { fetch: spy(refuse(code)).fetch })), code], [[], code]);
  assert.deepEqual(failed(await pass({}, { fetch: spy(refuse('InternalError')).fetch })), ['C5']);
  const w = spy(), other = await pass({}, { expect: { world: '999' }, fetch: w.fetch });
  assert.deepEqual([failed(other), other.play.tested, w.tools.some(t => t.startsWith('submit_'))], [['W-world'], false, false]);
  const noId = await pass({}, { fetch: spy({ get_world_status: b => { delete b.result.structuredContent.world.programId; }, get_play_info: b => { delete b.result.structuredContent.world.program; } }).fetch });
  assert.deepEqual([failed(noId)[0], noId.play.tested], ['C2', false]);
});

test('S11 the last line never says "nothing was sent" after an order that may have left', async () => {
  assert.match(playLine(await pass()), /nothing was sent/);
  const lied = await pass({ mode: 'on' }, { fetch: spy({ get_play_info: b => { b.result.structuredContent.server.mode = 'dry-run'; } }).fetch });
  assert.match(playLine(lied), /MAY HAVE LEFT/);
  assert.match(playLine(await pass({ mode: 'off' })), /not tested/);
});
