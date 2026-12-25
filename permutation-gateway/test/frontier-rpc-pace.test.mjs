// launch lane 2: the paced RPC of the devnet play routes (rpc-pace.mjs) — it stays under a limit, waits out a 429, merges
// waiting reads, tells a caller that cannot wait, and never queues or repeats a send. A clock and an RPC made of functions:
// no network, no process, no chain, nothing is signed.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createPacedRpc, paceOf, rpcOnce, RpcBusy, RPC_PUBLIC_PACE } from '../src/frontier/rpc-pace.mjs';

const flush = async () => { for (let i = 0; i < 20; i++) await Promise.resolve(); };
/** A clock moved by hand, and an RPC that answers after 100 ms and allows `allow` calls of one method per 10 s window. */
function world({ allow = Infinity, all = false, pace = {} } = {}) {
  const w = { t: 1_000_000, timers: [], calls: [], fail: null, seen: {}, win: -1 };
  const later = (f, ms) => { const x = { at: w.t + ms, f }; w.timers.push(x); return () => { x.f = null; }; };
  w.pass = async ms => {
    const end = w.t + ms;
    for (;;) {
      await flush();
      const next = w.timers.filter(x => x.f && x.at <= end).sort((a, b) => a.at - b.at)[0];
      if (!next) break;
      w.t = Math.max(w.t, next.at); const f = next.f; next.f = null; f();
    }
    w.t = end; await flush();
  };
  const call = (method, params, opts) => {
    w.calls.push({ method, params, t: w.t, opts });
    const win = Math.floor(w.t / 10_000); if (win !== w.win) { w.win = win; w.seen = {}; }
    const n = w.seen[method] = (w.seen[method] ?? 0) + 1;
    return new Promise((ok, no) => later(() => {
      if (w.fail) return no(w.fail);
      if (n > allow) return no(Object.assign(new Error('429'), { limited: { ms: 10_000, all } }));
      if (method === 'getMultipleAccounts') return ok({ result: { context: { slot: 7 }, value: params[0].map(a => (a === 'none' ? null : { owner: 'x', lamports: a.length, data: [a, 'base64'] })) } });
      if (method === 'getSignatureStatuses') return ok({ result: { context: { slot: 7 }, value: params[0].map(s => ({ slot: s.length })) } });
      return ok({ result: method });
    }, 100));
  };
  w.rpc = createPacedRpc({ call, now: () => w.t, later, pace });
  w.open = () => { allow = Infinity; };
  w.count = m => w.calls.filter(c => c.method === m).length;
  return w;
}
const accounts = (...a) => [a, { encoding: 'base64', commitment: 'confirmed' }];

test('without a limit nothing waits, and an answer or an error comes back as it is', async () => {
  const w = world();
  const got = []; for (let i = 0; i < 10; i++) w.rpc('getSlot', []).then(r => got.push(r));
  await w.pass(100);
  assert.deepEqual([got.length, got[0], w.calls.length], [10, { result: 'getSlot' }, 10]);
  w.fail = new Error('down');
  await Promise.all([assert.rejects(w.rpc('getSlot', []), /down/), w.pass(100)]);
  assert.equal(w.calls.length, 11, 'a read that failed for another reason is not asked again');
});

test('the public limit is known by the host, and no window ever holds more', async () => {
  assert.deepEqual([paceOf('https://api.devnet.solana.com'), paceOf('https://rpc.example/key'), paceOf('x')], [RPC_PUBLIC_PACE, {}, {}]);
  assert.ok(RPC_PUBLIC_PACE.perMethod < 40 && RPC_PUBLIC_PACE.perAll < 100, 'the published limits are 40 and 100 per 10 s');
  const w = world({ allow: 40, pace: RPC_PUBLIC_PACE });
  let ok = 0; for (let i = 0; i < 100; i++) w.rpc('simulateTransaction', [i], { deadline: w.t + 60_000 }).then(() => { ok++; });
  await w.pass(60_000);
  assert.equal(ok, 100); assert.equal(w.rpc.stats().limited, 0);
  for (const c of w.calls) assert.ok(w.calls.filter(x => x.t >= c.t && x.t < c.t + 10_000).length <= 36);
  // all methods together
  const v = world({ pace: RPC_PUBLIC_PACE });
  for (let i = 0; i < 150; i++) v.rpc(['getSlot', 'getBlockHeight', 'getEpochInfo'][i % 3], [], { deadline: v.t + 60_000 }).catch(() => {});
  await v.pass(60_000);
  assert.equal(v.calls.length, 150);
  for (const c of v.calls) assert.ok(v.calls.filter(x => x.t >= c.t && x.t < c.t + 10_000).length <= 90);
});

test('a 429 closes the method for the time it names, the reads are asked again and all are answered; other methods go on', async () => {
  const w = world({ allow: 20 });
  let ok = 0, bad = 0; for (let i = 0; i < 30; i++) w.rpc('getSlot', [i], { deadline: w.t + 40_000 }).then(() => { ok++; }, () => { bad++; });
  await w.pass(200);
  const first = w.calls.length;
  let other = null; w.rpc('getEpochInfo', []).then(r => { other = r; });
  await w.pass(9_000);
  assert.equal(w.count('getSlot'), first, 'closed: nothing of it is asked'); assert.ok(other);
  await w.pass(31_000);
  assert.deepEqual([ok, bad], [30, 0]);
  // the address as a whole: everything waits
  const v = world({ allow: 0, all: true });
  v.rpc('getSlot', [], { deadline: v.t + 5_000 }).catch(() => {}); await v.pass(150);
  v.rpc('getEpochInfo', [], { deadline: v.t + 5_000 }).catch(() => {}); await v.pass(2_000);
  assert.equal(v.count('getEpochInfo'), 0);
});

test('a caller that cannot wait that long is told at once, with the time to come back; nothing is asked for it', async () => {
  const w = world({ allow: 0 });
  w.rpc('getSlot', [], { deadline: w.t + 60_000 }).catch(() => {}); await w.pass(100);
  let e; w.rpc('getSlot', [], { deadline: w.t + 4_000 }).catch(x => { e = x; }); await flush();
  assert.ok(e instanceof RpcBusy); assert.ok(e.retryInMs >= 9_900 && e.retryInMs <= 12_000, `${e.retryInMs}`);   // (10 s, behind the one already waiting)
  assert.equal(w.calls.length, 1);
  // one that waited in vain is let go too
  const v = world({ allow: 0 });
  let late; v.rpc('getSlot', [], { deadline: v.t + 12_000 }).catch(x => { late = x; });
  await v.pass(13_000);
  assert.ok(late instanceof RpcBusy);
});

test('reads that wait together leave as one call; each asker gets its own rows, and only reads that had not left yet', async () => {
  const w = world();
  const got = {};
  const ask = (k, m, p) => w.rpc(m, p).then(r => { got[k] = r.result.value; });
  ask('a', 'getMultipleAccounts', accounts('one', 'three')); ask('b', 'getMultipleAccounts', accounts('three'));   // two may be under way
  await flush(); assert.equal(w.calls.length, 2);
  ask('c', 'getMultipleAccounts', accounts('three', 'none')); ask('d', 'getBalance', ['seven77', { commitment: 'confirmed' }]); ask('e', 'getBalance', ['none', { commitment: 'confirmed' }]);
  ask('f', 'getMultipleAccounts', [['other'], { encoding: 'base64', commitment: 'finalized' }]);
  await w.pass(50); assert.equal(w.calls.length, 3, 'another commitment never shares; the rest waits and joins nothing under way');
  await w.pass(200);
  assert.equal(w.calls.length, 4);
  assert.deepEqual(w.calls[3].params, accounts('three', 'none', 'seven77'));
  assert.deepEqual([got.a.map(x => x.data[0]), got.c.map(x => x && x.data[0]), got.d, got.e], [['one', 'three'], ['three', null], 7, 0]);
  const s = []; for (const x of ['s', 'ss', 'sss', 'ssss']) w.rpc('getSignatureStatuses', [[x], { searchTransactionHistory: true }]).then(r => s.push([x.length, r.result.value[0].slot, r.result.value.length]));
  await w.pass(300);
  assert.equal(w.count('getSignatureStatuses'), 3); assert.deepEqual(s, [[1, 1, 1], [2, 2, 1], [3, 3, 1], [4, 4, 1]]);
});

test('a short or foreign answer to a merged read is no answer for anyone', async () => {
  const later = f => { const t = setTimeout(f, 1); return () => clearTimeout(t); };
  for (const [value, want] of [[[null], [null, null]], ['x', [null, null]]]) {
    let n = 0;
    const rpc = createPacedRpc({ later, pace: { maxMerged: 1 }, call: async (m, p) => { n++; await new Promise(r => setTimeout(r, 5)); return { result: { context: { slot: 1 }, value: n === 1 ? p[0].map(() => null) : value } }; } });
    const first = rpc('getMultipleAccounts', accounts('z'));
    const both = Promise.all([rpc('getMultipleAccounts', accounts('a')), rpc('getBalance', ['b', { commitment: 'confirmed' }])]);
    await first;
    assert.deepEqual((await both).map(r => r.result.value), want);
  }
});

test('a send: its place is paced and may be refused before anything happened; the send itself goes once, whatever the answer', async () => {
  const w = world({ allow: 5 });
  const places = [];
  for (let i = 0; i < 6; i++) w.rpc.permit({ deadline: w.t + 1_000 }).then(p => places.push(p));
  await w.pass(10);
  assert.equal(places.length, 6); assert.equal(w.calls.length, 0, 'a place asks nothing');
  const out = []; for (const p of places) p.send(['bytes']).then(r => out.push(r), e => out.push(e));
  await w.pass(30_000);
  assert.equal(w.count('sendTransaction'), 6, 'the sixth was refused with a 429 and is NOT sent again');
  assert.ok(out[5].limited);
  assert.throws(() => places[0].send(['bytes']), /already used/);
  // a 429 since the place was taken: it says so
  const v = world({ allow: 1 });
  const [a, b, c] = await Promise.all([v.rpc.permit(), v.rpc.permit(), v.rpc.permit()]);
  a.send(['1']).catch(() => {}); b.send(['2']).catch(() => {}); await v.pass(150);
  assert.equal(c.ok(), false); assert.ok(c.retryInMs() > 9_000);
  await assert.rejects(v.rpc.permit({ deadline: v.t + 3_000 }), RpcBusy);
});

test('orders go before previews', async () => {
  const w = world({ allow: 1 });
  w.rpc('getSlot', ['x'], { deadline: w.t + 60_000 }).catch(() => {}); w.rpc('getSlot', ['y'], { deadline: w.t + 60_000 }).catch(() => {});
  await w.pass(200);
  w.rpc('getSlot', ['preview'], { deadline: w.t + 60_000 }).catch(() => {}); w.rpc('getSlot', ['order'], { deadline: w.t + 60_000, priority: 1 }).catch(() => {});
  await w.pass(45_000);
  const seq = w.calls.map(c => c.params[0]);
  assert.ok(seq.indexOf('order') < seq.indexOf('preview'), seq.join());
});

test('rpcOnce: one attempt; a 429 says how long and for what; no error names the URL', async () => {
  const real = globalThis.fetch, url = 'https://rpc.example/secret-key';
  const answer = (status, body, headers = {}) => { globalThis.fetch = async () => new Response(body, { status, headers }); };
  try {
    answer(200, '{"result":5}'); assert.deepEqual(await rpcOnce(url, 'getSlot', []), { result: 5 });
    answer(200, '{"error":{"code":-1}}'); assert.deepEqual(await rpcOnce(url, 'getSlot', []), { error: { code: -1 } });
    const thrown = async () => { try { await rpcOnce(url, 'getSlot', []); } catch (e) { assert.ok(!`${e.message}${e.stack}`.includes('secret')); return e; } assert.fail('no throw'); };
    answer(429, '{"error":{"message":"Too many requests for a specific RPC call"}}', { 'retry-after': '10' }); assert.deepEqual((await thrown()).limited, { ms: 10_000, all: false });
    answer(429, 'slow down'); assert.deepEqual((await thrown()).limited, { ms: null, all: true });
    for (const [st, b] of [[500, ''], [200, 'not json'], [200, 'x'.repeat(2 * 1024 * 1024 + 1)]]) { answer(st, b); assert.equal((await thrown()).limited, null); }
    globalThis.fetch = async () => { throw new Error(`connect ${url}`); }; assert.equal((await thrown()).limited, null);
  } finally { globalThis.fetch = real; }
});

test('a 429 that others at the same address caused does not leave this queue crawling', async () => {
  // idle, then the first call meets a limit someone else used up; afterwards the provider takes everything again
  const w = world({ allow: 0, all: true, pace: RPC_PUBLIC_PACE });
  const first = w.rpc('getSlot', [], { deadline: w.t + 60_000 }); await w.pass(150);
  w.open();
  await w.pass(12_000); await first;
  const from = w.calls.length;
  for (let i = 0; i < 60; i++) w.rpc(['getSlot', 'getEpochInfo', 'getBlockHeight'][i % 3], [], { deadline: w.t + 60_000 }).catch(() => {});
  await w.pass(10_000);
  assert.ok(w.calls.length - from >= 40, `${w.calls.length - from} calls in the next 10 s (of 90 allowed)`);
  // a limit it does not know: the same
  const v = world({ allow: 0, all: true });
  const one = v.rpc('getSlot', [], { deadline: v.t + 60_000 }); await v.pass(150); v.open(); await v.pass(12_000); await one;
  const at = v.calls.length;
  for (let i = 0; i < 60; i++) v.rpc('getSlot', [], { deadline: v.t + 60_000 }).catch(() => {});
  await v.pass(10_000); assert.ok(v.calls.length - at >= 18, `${v.calls.length - at}`);
});
