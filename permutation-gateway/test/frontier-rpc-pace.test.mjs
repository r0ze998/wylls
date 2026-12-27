// launch lane 2: the paced RPC of the devnet play routes (rpc-pace.mjs) — it stays under a limit, waits out a 429, merges
// waiting reads, tells a caller that cannot wait, and never queues or repeats a send. A clock and an RPC made of functions:
// no network, no process, no chain, nothing is signed.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createPacedRpc, paceOf, rpcOnce, RpcBusy, RPC_PACE, RPC_PUBLIC_PACE } from '../src/frontier/rpc-pace.mjs';

const flush = async () => { for (let i = 0; i < 20; i++) await Promise.resolve(); };
/**
 * A clock moved by hand, and an RPC that answers after 100 ms and allows `allow` calls of one method (and `allowAll` in all) per
 * window of `per` ms. `all`: it says the whole address is over; `vague`: it does not say what is. `w.mute(method, params)`: no answer.
 */
function world({ allow = Infinity, allowAll = Infinity, per = 10_000, all = false, vague = false, pace = {} } = {}) {
  const w = { t: 1_000_000, timers: [], calls: [], fail: null, seen: {}, win: -1, refused: 0, mute: null };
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
    const win = Math.floor(w.t / per); if (win !== w.win) { w.win = win; w.seen = {}; }
    if (w.mute?.(method, params)) return new Promise((ok, no) => later(() => no(new Error('timeout')), opts.timeoutMs));
    const n = w.seen[method] = (w.seen[method] ?? 0) + 1, whole = (w.seen.all = (w.seen.all ?? 0) + 1) > allowAll;
    return new Promise((ok, no) => later(() => {
      if (w.fail) return no(w.fail);
      if (n > allow || whole) { w.refused++; return no(Object.assign(new Error('429'), { limited: { ms: per, all: vague ? undefined : all || whole } })); }
      if (method === 'getMultipleAccounts') return ok({ result: { context: { slot: 7 }, value: params[0].map(a => (a === 'none' ? null : { owner: 'x', lamports: a.length, data: [a, 'base64'] })) } });
      if (method === 'getSignatureStatuses') return ok({ result: { context: { slot: 7 }, value: params[0].map(s => ({ slot: s.length })) } });
      return ok({ result: method });
    }, 100));
  };
  w.rpc = createPacedRpc({ call, now: () => w.t, later, pace });
  w.open = () => { allow = Infinity; };
  w.count = m => w.calls.filter(c => c.method === m).length;
  /** The most calls (of `m`) in any 10 s. */
  w.most = m => { const at = w.calls.filter(c => !m || c.method === m).map(c => c.t); let n = 0, i = 0; at.forEach((t, j) => { while (at[i] <= t - 10_000) i++; n = Math.max(n, j - i + 1); }); return n; };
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
  assert.ok(w.most() <= RPC_PUBLIC_PACE.perMethod, `${w.most()}`);
  // all methods together
  const v = world({ pace: RPC_PUBLIC_PACE });
  for (let i = 0; i < 150; i++) v.rpc(['getSlot', 'getBlockHeight', 'getEpochInfo'][i % 3], [], { deadline: v.t + 60_000 }).catch(() => {});
  await v.pass(60_000);
  assert.equal(v.calls.length, 150);
  assert.ok(v.most() <= RPC_PUBLIC_PACE.perAll, `${v.most()}`);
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

test('the clock may move on between two looks at it: what may go goes at once, in its order, and what can share a call does', async () => {
  let t = 1_000_000; const calls = [], answer = [];
  const rpc = createPacedRpc({ now: () => (t += 1), later: () => () => {}, pace: { maxMerged: 1, perMethod: 34 },
    call: (m, p) => new Promise(ok => { calls.push(m === 'getMultipleAccounts' ? p[0].join() : p[0]); answer.push(() => ok({ result: { context: { slot: 1 }, value: p[0].map(() => null) } })); }) });
  const asked = ['z', 'a', 'b'].map(x => rpc('getMultipleAccounts', accounts(x)));
  await flush(); assert.deepEqual(calls, ['z']);
  answer[0](); await flush(); assert.deepEqual(calls, ['z', 'a,b']);
  answer[1](); await Promise.all(asked);
  const places = []; for (const who of ['1st', '2nd', '3rd']) rpc.permit({ who }).then(() => places.push(who));
  await flush(); assert.deepEqual(places, ['1st', '2nd', '3rd']);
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
  await assert.rejects(places[0].send(['bytes']), /already used/);
  // what must be recorded first runs in the instant the bytes leave; when it fails they do not, and the place can still be used
  const v = world(), seen = [], p = await v.rpc.permit();
  await assert.rejects(p.send(['x'], () => { throw new Error('not saved'); }), /not saved/); assert.equal(v.calls.length, 0);
  const sent = p.send(['x'], () => seen.push(v.calls.length)); await v.pass(200); await sent;
  assert.deepEqual([seen, v.calls.length], [[0], 1]);
  // a 429 since the place was taken: nothing leaves, nothing is recorded, and it says when to come back
  const u = world({ allow: 1 }), [a, b, c] = await Promise.all([u.rpc.permit(), u.rpc.permit(), u.rpc.permit()]);
  a.send(['1']).catch(() => {}); b.send(['2']).catch(() => {}); await u.pass(150);
  await assert.rejects(c.send(['3'], () => assert.fail('recorded')), e => e instanceof RpcBusy && e.retryInMs > 9_000); assert.equal(u.count('sendTransaction'), 2);
  await assert.rejects(u.rpc.permit({ deadline: u.t + 3_000 }), RpcBusy);
});

test('few sends are under way at once, fewer still once the provider refused something: a refusal is met by few, and the next ones hear of it before they leave', async () => {
  const w = world({ allow: 10 }), out = [];
  const go = n => Promise.all(Array.from({ length: n }, () => w.rpc.permit({ deadline: w.t + 60_000 }))).then(ps => { for (const p of ps) p.send(['x'], () => {}, w.t + 60_000).then(() => out.push('sent'), e => out.push(e instanceof RpcBusy ? 'told' : 'unknown')); });
  go(16); await w.pass(50); assert.equal(w.calls.length, 4);
  await w.pass(1_000);
  const n = k => out.filter(x => x === k).length;
  assert.ok(n('sent') === 10 && n('unknown') <= 4 && n('told') === 6 - n('unknown') && w.calls.length === 10 + n('unknown'), out.join());
  w.open(); await w.pass(11_000); const from = w.calls.length;
  go(6); await w.pass(50); assert.equal(w.calls.length - from, 2, 'two at once now');
  await w.pass(30_000); assert.equal(w.calls.length - from, 6);
  // sends that get no answer hold nobody up: their slot is free after 3 s; and nobody waits here longer than they said
  const v = world(); v.mute = m => m === 'sendTransaction'; const at = v.t, told = [];
  for (let i = 0; i < 9; i++) v.rpc.permit().then(p => p.send(['x'], () => {}, at + 5_000)).catch(e => { if (e instanceof RpcBusy) told.push(v.t - at); });
  await v.pass(20_000);
  assert.deepEqual([v.calls.map(c => c.t - at), told], [[0, 0, 0, 0, 3_000, 3_000, 3_000, 3_000], [5_000]]);
});

test('a send counts from when it left, not from when its place was taken', async () => {
  const w = world({ pace: { perMethod: 10 } }), places = await Promise.all(Array.from({ length: 5 }, () => w.rpc.permit()));
  await w.pass(9_900); for (const p of places) p.send(['x']);
  await w.pass(300); for (let i = 0; i < 20; i++) w.rpc.permit({ deadline: w.t + 60_000 }).then(p => p.send(['y']));
  await w.pass(60_000); assert.equal(w.count('sendTransaction'), 25); assert.ok(w.most('sendTransaction') <= 10, `${w.most('sendTransaction')} in one window`);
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
    answer(429, '{"error":{"message":"Too many requests from your IP"}}'); assert.deepEqual((await thrown()).limited, { ms: null, all: true });
    answer(429, 'slow down'); assert.deepEqual((await thrown()).limited, { ms: null, all: undefined }, 'it does not say what is over');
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
  assert.ok(w.calls.length - from >= 40, `${w.calls.length - from} calls in the next 10 s (of ${RPC_PUBLIC_PACE.perAll} allowed)`);
  // a limit it does not know: the same
  const v = world({ allow: 0, all: true });
  const one = v.rpc('getSlot', [], { deadline: v.t + 60_000 }); await v.pass(150); v.open(); await v.pass(12_000); await one;
  const at = v.calls.length;
  for (let i = 0; i < 60; i++) v.rpc('getSlot', [], { deadline: v.t + 60_000 }).catch(() => {});
  await v.pass(10_000); assert.ok(v.calls.length - at >= 18, `${v.calls.length - at}`);
});

test('a refusal that does not say what is over closes everything, and teaches only what it can show', async () => {
  // nearly all calls were of one method: that one has the limit; the others are not held back by it for good
  const w = world({ allow: 30, vague: true }), ask = m => { w.rpc(m, [], { deadline: w.t + 60_000 }).catch(() => {}); };
  for (let i = 0; i < 40; i++) ask('getSlot');
  await w.pass(500); const n = w.calls.length; ask('getEpochInfo'); await w.pass(8_000); assert.equal(w.calls.length, n, 'closed for every method');
  await w.pass(30_000); w.calls.length = 0;
  for (let i = 0; i < 60; i++) ask(['getEpochInfo', 'getBlockHeight', 'getVersion'][i % 3]);
  await w.pass(3_000); assert.equal(w.calls.length, 60, 'the others go on without a pace');
});

test('a refused read of a block closes that method only, whatever the refusal leaves open; only one that names the address closes everything', async () => {
  for (const [vague, all, others] of [[true, false, 1], [false, false, 1], [false, true, 0]]) for (const dear of ['getBlock', 'getBlocksWithLimit']) {
    const w = world({ allow: 0, all, vague }), told = w.rpc(dear, [1], { deadline: w.t + 5_000 }).catch(e => e);
    await w.pass(200); assert.deepEqual([(await told).code, w.refused], ['RpcBusy', 1], dear);
    w.open(); const got = []; w.rpc('getAccountInfo', []).then(r => got.push(r), () => {}); w.rpc.permit({ who: 'a' }).then(p => p.send(['tx'])).then(r => got.push(r), () => {});
    await w.pass(300); assert.equal(got.length, others * 2, `${dear}, vague ${vague}, all ${all}`);
  }
  // (and on the public RPC they are kept few, so that it does not come to a refusal)
  const w = world({ allow: 6, pace: RPC_PUBLIC_PACE }); let n = 0;
  for (let i = 0; i < 30; i++) w.rpc('getBlock', [i], { deadline: w.t + 60_000, priority: 2 }).then(() => n++, () => {});
  await w.pass(60_000); assert.ok(n >= 15 && w.refused === 0 && w.most('getBlock') <= RPC_PUBLIC_PACE.perDear, `${n} answered, ${w.refused} refused, ${w.most('getBlock')} in 10 s`);
});

test('a provider that names no limits: many reads of blocks at once hold up no order, and all of them are answered', async () => {
  // (it allows 50 calls a second, and does not say of a refusal what is over)
  const w = world({ allowAll: 50, per: 1_000, vague: true, pace: paceOf('https://rpc.example/key') }), waited = []; let blocks = 0;
  for (let i = 0; i < 200; i++) w.rpc(['getBlock', 'getBlocksWithLimit'][i % 2], [i], { deadline: w.t + 60_000, priority: 2 }).then(() => blocks++, () => {});
  for (let i = 0; i < 20; i++) {
    const t = w.t, deadline = t + 60_000;
    w.rpc.permit({ deadline, priority: 1, who: `p${i}`, needs: ['simulateTransaction'] }).then(async place => {
      await w.rpc('simulateTransaction', [i], { deadline, priority: 3 }); await place.send([i]); waited.push(w.t - t);
    }).catch(() => {});
    await w.pass(500);
  }
  await w.pass(50_000);
  assert.ok(waited.length === 20 && Math.max(...waited) <= 1_000, `${waited.length} of 20 orders left, the slowest after ${Math.max(...waited)} ms`);
  assert.deepEqual([blocks, w.refused], [200, 0]);
  for (const m of ['getBlock', 'getBlocksWithLimit']) assert.ok(w.most(m) <= RPC_PACE.perDear, `${w.most(m)} ${m} in 10 s`);
});

test('a learned limit is tried again step by step, and rarely once a try was refused: the provider is hardly ever over its limit', async () => {
  const w = world({ allow: 40 }); let ok = 0;
  const step = async () => { for (let i = 0; i < 6; i++) w.rpc('getSlot', [], { deadline: w.t + 60_000 }).then(() => { ok++; }, () => {}); await w.pass(1_000); };   // (6 a second; the RPC takes 4)
  for (let i = 0; i < 300; i++) await step();
  const refused = w.refused, had = ok; for (let i = 0; i < 600; i++) await step();
  assert.ok(ok - had >= 600 * 4 * 0.6, `${ok - had} answers in ten minutes (of ${600 * 4})`);
  assert.ok(w.refused - refused <= 60, `${w.refused - refused} refusals in ten minutes`);
  // the limit is gone: the whole demand is served again after a while
  w.open(); for (let i = 0; i < 600; i++) await step(); const now = ok; for (let i = 0; i < 60; i++) await step();
  assert.ok(ok - now >= 60 * 6 - 12, `${ok - now} answers in the last minute`);
});

test('reads that get no answer do not hold up the reads after them', async () => {
  const w = world(); let mute = 2; w.mute = m => m === 'getMultipleAccounts' && mute-- > 0;
  const lost = []; for (const x of ['a', 'b']) { w.rpc('getMultipleAccounts', accounts(x)).catch(() => lost.push(w.t)); await flush(); }
  const at = w.t; let got = null; w.rpc('getBalance', ['c', { commitment: 'confirmed' }], { deadline: w.t + 12_000 }).then(() => { got = w.t - at; });
  await w.pass(15_000); assert.equal(got, 3_100, 'the third waits 3 s for one of the two, not 10'); assert.equal(lost.length, 2);
});

// ---- the line of orders: more orders than the RPC allows ---------------------------------------------------------------
/** One order as devnet-play-act.mjs places it: its accounts, its place, the payer's balance around one simulation, the send. */
async function order(w, who) {
  const line = w.t + 12_000, last = { deadline: w.t + 18_000, priority: 3 }, payer = ['payer', { commitment: 'confirmed' }];
  await w.rpc('getMultipleAccounts', accounts(who), { deadline: line, priority: 2, order: true });
  const place = await w.rpc.permit({ deadline: line, priority: 1, who, needs: ['simulateTransaction'] });
  try {
    await w.rpc('getBalance', payer, last); await w.rpc('simulateTransaction', [who], last); await w.rpc('getBalance', payer, last);
    await place.send([who], () => {}, last.deadline);
  } catch (e) { if (e instanceof RpcBusy) place.keep(e.retryInMs); throw e; }
  return w.t;
}
/** A player: orders, and when told to come back in N seconds does exactly that (`late`: this much later). → {at, waits, stood (how long before each "come back"), sent} */
async function player(w, who, { late = 0, tries = 6, sleep }) {
  const p = { at: w.t, waits: [], stood: [], sent: null };
  for (let k = 0; k < tries && p.sent === null; k++) {
    const from = w.t;
    try { p.sent = await order(w, who); } catch (e) { assert.ok(e instanceof RpcBusy, e.message); p.stood.push(w.t - from); const secs = Math.ceil(e.retryInMs / 1000); p.waits.push(secs); await sleep(secs * 1000 + late); }
  }
  return p;
}
const sleeper = w => ms => new Promise(r => w.timers.push({ at: w.t + ms, f: r }));
const PUBLIC = { allow: 40, allowAll: 100, pace: RPC_PUBLIC_PACE };

test('more orders than the RPC allows: each is told when its turn comes, and has it then; first come, first served; the RPC never says 429', async () => {
  const w = world(PUBLIC), sleep = sleeper(w), P = [];
  for (let i = 0; i < 240; i++) { P.push(player(w, `p${i}`, { sleep })); await w.pass(125); }   // (8 a second for 30 s; the RPC allows about 3)
  await w.pass(150_000);
  const all = await Promise.all(P), told = all.filter(p => p.waits.length);
  assert.equal(all.filter(p => p.sent !== null).length, 240); assert.equal(w.refused, 0); assert.equal(w.count('sendTransaction'), 240);
  assert.ok(told.length > 100, `${told.length} told to come back`);
  assert.ok(told.filter(p => p.waits.length === 1).length >= told.length * 0.95, `one wait was enough for ${told.filter(p => p.waits.length === 1).length} of ${told.length}`);
  // who must come back hears it soon, not after having waited in vain: those who will be here again before it are counted at once
  const stood = told.flatMap(p => p.stood); assert.ok(Math.max(...stood) <= 3_000, `${stood.filter(ms => ms > 3_000).length} of ${stood.length} stood more than 3 s for nothing`);
  // each goes within the time an order may wait here after the time it was told
  for (const p of told) assert.ok(p.sent - (p.at + p.waits.reduce((a, b) => a + b * 1000, 0)) <= 12_000 * (p.waits.length + 1) + 6_000);
  // those who stand are served as they came, and so are those who were told; a place free while these are away goes to whoever is there
  const late = l => { let top = -Infinity, m = 0; for (const p of l) { m = Math.max(m, top - p.sent); top = Math.max(top, p.sent); } return m; };
  assert.equal(late(all.filter(p => !p.waits.length)), 0); assert.ok(late(told) <= 2_000, `${late(told)} ms`);
  const last = Math.max(...all.map(p => p.sent)) - all[0].at;
  assert.ok(last < 100_000, `240 orders in ${last / 1000} s: the time those who went away left free was used`);
});

test('a place is kept, never held open: who comes back late still goes first, and who never comes back costs nobody anything', async () => {
  const w = world(PUBLIC), sleep = sleeper(w), P = [];
  for (let i = 0; i < 100; i++) P.push(player(w, `a${i}`, { sleep, tries: i % 2 ? 1 : 6, late: 6_000 }));   // (half of them never come back, the others 6 s late)
  await w.pass(100); for (let i = 0; i < 100; i++) P.push(player(w, `b${i}`, { sleep }));
  await w.pass(150_000);
  const all = await Promise.all(P), sent = (k, f) => all.filter((p, i) => (i < 100) === (k === 'a') && f(p, i));
  assert.equal(sent('a', (p, i) => i % 2 === 0 && p.sent !== null).length, 50); assert.equal(sent('b', p => p.sent !== null).length, 100);
  const mean = l => l.reduce((a, p) => a + p.sent, 0) / l.length;
  assert.ok(mean(sent('a', p => p.sent !== null)) < mean(sent('b', () => true)) - 5_000);
  // the sends never stopped while anybody was there to use them
  const at = w.calls.filter(c => c.method === 'sendTransaction').map(c => c.t), end = at.at(-1);
  for (let i = 1; i < at.length; i++) assert.ok(at[i] - at[i - 1] <= 12_000, `${at[i] - at[i - 1]} ms without a send, ${(end - at[i]) / 1000} s before the last`);
  // and all of it is forgotten
  await w.pass(130_000); assert.equal(w.rpc.stats().promised, 0);
  const t = w.t; order(w, 'later').then(() => {}); await w.pass(2_000); assert.equal(w.calls.at(-1).method, 'sendTransaction'); assert.ok(w.t - t <= 2_000);
});

test('a place that could not be used stays the player\'s; one player keeps three at most', async () => {
  const w = world({ allow: 0 }), P = [];
  w.rpc('getSlot', []).catch(() => {});
  for (let i = 0; i < 5; i++) P.push(await w.rpc.permit({ who: 'one' }));
  for (const p of P) p.keep(1_000);
  assert.equal(w.rpc.stats().promised, 3);
  // (used: nothing to keep)
  P[0].send(['x']).catch(() => {}); P[0].keep(1_000); assert.equal(w.rpc.stats().promised, 3);
  // the RPC is closed for sends: two wait; `one` came later than `two`, but its place is older
  P[1].send(['x']).catch(() => {}); await w.pass(200);
  const got = []; for (const who of ['two', 'one']) w.rpc.permit({ deadline: w.t + 60_000, who }).then(() => got.push(who));
  await w.pass(50); assert.deepEqual(got, []); await w.pass(15_000);
  assert.deepEqual(got, ['one', 'two']);
});

test('what became of an order can be asked while the line is full', async () => {
  const w = world(PUBLIC), sleep = sleeper(w); let seen = 0, refused = 0;
  for (let i = 0; i < 160; i++) {
    player(w, `p${i}`, { sleep }).catch(() => {});
    w.rpc('getSignatureStatuses', [[`s${i}`], { searchTransactionHistory: true }], { deadline: w.t + 12_000, priority: 2 }).then(() => { seen++; }, () => { refused++; });
    await w.pass(125);
  }
  await w.pass(12_000);
  assert.deepEqual([seen, refused], [160, 0]); assert.ok(w.count('getSignatureStatuses') <= 20, `${w.count('getSignatureStatuses')} calls for 160 questions`);
});

test('a flood of orders: what is kept of it has an end, and so has the queue; previews never take the room of orders', async () => {
  assert.deepEqual([RPC_PACE.maxAway, RPC_PACE.maxWaiting], [2_000, 5_000]);
  const pace = { ...RPC_PUBLIC_PACE, maxAway: 30, maxWaiting: 20 }, w = world({ ...PUBLIC, pace }), told = [];
  const order = who => w.rpc.permit({ deadline: w.t + 1_000, priority: 1, who, needs: ['simulateTransaction'] }).then(p => p, e => { told.push(e.retryInMs); return null; });
  for (let i = 0; i < 200; i++) { order(`F${i}`); if (i % 10 === 9) await w.pass(200); }
  await w.pass(2_000);
  assert.ok(told.length > 100); assert.ok(w.rpc.stats().promised <= 30, `${w.rpc.stats().promised} kept`);
  assert.ok(told.every(ms => ms >= 1_000 && ms <= 60_000), 'and everybody is told a time');
  // one that was told early still has its place
  await w.pass(told[0]); assert.ok(w.rpc.stats().promised < 30);
  // the queue: half of it for previews, the rest is there for orders
  const v = world({ ...PUBLIC, pace }); v.mute = () => true;
  const refusedAtOnce = async (n, o) => { let no = 0; for (let i = 0; i < n; i++) v.rpc('getSlot', [], { deadline: v.t + 9_000, ...o }).catch(e => { if (e instanceof RpcBusy) no++; }); await flush(); return no; };
  const none = await refusedAtOnce(12, { priority: 0 }); assert.equal(none, 0, 'under way, not waiting');
  assert.equal(await refusedAtOnce(15, { priority: 0 }), 5);
  assert.equal(await refusedAtOnce(12, { priority: 2 }), 2);
  assert.equal(v.rpc.stats().waiting, 20);
});
