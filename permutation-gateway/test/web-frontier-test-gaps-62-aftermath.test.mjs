// test-gaps-62 (manager-1800, 12-10): what CI let through in lazy-budget-2 (#646), the lazy battle aftermath.
// fx/aftermath-load.mjs keeps the bus events heard before the chunk is in and loads it at the first battle; a failed
// load is retried at most AFTERMATH_RETRIES times, AFTERMATH_RETRY_MS apart at the most. Held here, with a stub chunk
// (no real aftermath module, no timers run, no network):
//   - the numbers (15 s, 3 retries, 64 kept events), as literals;
//   - a `battle` / `aftermath` event starts the load by itself (no explicit load() call), a bell or turn:known does not;
//   - a bell and a turn:known are kept as the latest only; at most EARLY_MAX events are kept (the newest);
//   - off() while the chunk is loading: nothing is installed when it arrives;
//   - the demo's aftermath sample (fx/demo.mjs) asks for the chunk when it is not in yet;
//   - the build's and the bundle check's guards for the chunk (demo/build.mjs, demo/check.mjs: the demo job only);
//   - the generated ABI modules (client/src/frontier, incl. #646's abi-v2-log-kinds.mjs) are fresh from
//     frontier-abi/vectors and their web/sdk copies match: the suite that checks this (test/web-sdk.test.mjs) is a key
//     test, so CI never ran it.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { AFTERMATH_RETRIES, AFTERMATH_RETRY_MS, EARLY_MAX, installAftermathLazy } from '../../permutation-server/web/frontier/fx/aftermath-load.mjs';

const src = f => readFileSync(new URL(f, import.meta.url), 'utf8');

function busOf() {
  const on = new Map();
  return {
    on(type, fn) { const l = on.get(type) ?? []; l.push(fn); on.set(type, l); return () => { const k = l.indexOf(fn); if (k >= 0) l.splice(k, 1); }; },
    emit(type, p) { for (const fn of [...(on.get(type) ?? [])]) fn(p); },
    count: () => [...on.values()].reduce((a, l) => a + l.length, 0),
  };
}
/** A loader whose chunk comes when `arrive()` is called; `got` holds what installAftermath was handed. */
function stubChunk() {
  const got = [];
  let arrive = null, loads = 0;
  const mod = { installAftermath: (fx, { early }) => { got.push(early.map(e => ({ type: e.type, p: e.p }))); return { book: { stub: true }, off() {} }; } };
  const load = () => { loads++; return new Promise(r => { arrive = () => r(mod); }); };
  return { got, load, arrive: () => arrive?.(), loads: () => loads };
}
const quiet = { idle: false, timer: () => null, clear: () => {}, target: null };
const fxOf = () => ({ clock: { now: () => 12.5 } });

test('the retry numbers and the kept-event cap are the ones the loader documents (15 s, 3 retries, 64 events)', () => {
  assert.equal(AFTERMATH_RETRY_MS, 15_000);
  assert.equal(AFTERMATH_RETRIES, 3);
  assert.equal(EARLY_MAX, 64);
});

test('a battle or an aftermath on the bus starts the load by itself; a bell or turn:known does not', async () => {
  for (const kind of ['battle', 'aftermath']) {
    const bus = busOf(), c = stubChunk();
    const h = installAftermathLazy(fxOf(), { bus, load: c.load, ...quiet });
    bus.emit('bell', { bell: 3 }); bus.emit('turn:known', { turn: 3 });
    await Promise.resolve();
    assert.equal(c.loads(), 0, 'a bell / turn:known alone loads nothing');
    bus.emit(kind, { scene: { p: 1 } });
    await new Promise(r => setImmediate(r));
    assert.equal(c.loads(), 1, `${kind}: the chunk is asked for at once`);
    c.arrive();
    await new Promise(r => setImmediate(r));
    assert.ok(h.book?.stub, `${kind}: installed`);
  }
});

test('kept before the chunk: a bell and a turn:known only as the latest; at most EARLY_MAX events, the newest', async () => {
  const bus = busOf(), c = stubChunk();
  const h = installAftermathLazy(fxOf(), { bus, load: c.load, ...quiet });
  for (let b = 1; b <= 4; b++) { bus.emit('bell', { bell: b }); bus.emit('turn:known', { turn: b }); }
  for (let k = 0; k < EARLY_MAX + 6; k++) bus.emit('battle', { k });
  await new Promise(r => setImmediate(r));
  assert.equal(c.loads(), 1, 'one load while it is pending');
  c.arrive();
  await new Promise(r => setImmediate(r));
  assert.ok(h.book);
  const early = c.got[0];
  assert.equal(early.length, EARLY_MAX, 'capped');
  assert.deepEqual(early.at(-1), { type: 'battle', p: { k: EARLY_MAX + 5 } }, 'the newest kept');
  assert.equal(early.filter(e => e.type === 'battle').length, EARLY_MAX, 'the oldest dropped first (the bells came first)');
  // (without the cap: the four latest-only bells would not be the reason — check them apart, below the cap)
  const bus2 = busOf(), c2 = stubChunk();
  installAftermathLazy(fxOf(), { bus: bus2, load: c2.load, ...quiet });
  for (let b = 1; b <= 4; b++) { bus2.emit('bell', { bell: b }); bus2.emit('turn:known', { turn: b }); }
  bus2.emit('battle', { k: 0 });
  await new Promise(r => setImmediate(r));
  c2.arrive();
  await new Promise(r => setImmediate(r));
  assert.deepEqual(c2.got[0], [{ type: 'bell', p: { bell: 4 } }, { type: 'turn:known', p: { turn: 4 } }, { type: 'battle', p: { k: 0 } }]);
});

test('off() while the chunk is loading: nothing is installed when it arrives, and the bus is let go', async () => {
  const bus = busOf(), c = stubChunk();
  const h = installAftermathLazy(fxOf(), { bus, load: c.load, ...quiet });
  bus.emit('battle', {});
  await new Promise(r => setImmediate(r));
  assert.equal(c.loads(), 1);
  h.off();
  assert.equal(bus.count(), 0, 'no listener left');
  c.arrive();
  await new Promise(r => setImmediate(r));
  assert.equal(c.got.length, 0, 'installAftermath never called');
  assert.equal(h.book, null);
});

test('the demo\'s aftermath sample asks for the chunk when it is not in yet (and lays nothing meanwhile)', async () => {
  const { SAMPLES } = await import('../../permutation-server/web/frontier/fx/demo.mjs');
  let asked = 0;
  const fx = { aftermath: { book: null, load: () => { asked++; return new Promise(() => {}); } }, play() { throw new Error('nothing laid before the chunk'); } };
  SAMPLES.aftermath.run({ at: { q: 0, r: 0 } }, fx);
  assert.equal(asked, 1);
});

test('the demo build and its bundle check hold the aftermath chunk (demo job only; held here as their source lines)', () => {
  const build = src('../demo/build.mjs'), check = src('../demo/check.mjs');
  assert.match(build, /if \(filled !== 1\) throw new Error\(`walletless demo: the battle aftermath's retry slot/);
  assert.match(build, /if \(lazy\.length !== 1 \|\| !\/\^chunk-\[A-Z0-9\]\+\\\.mjs\$\/\.test\(lazy\[0\]\)\) throw/);
  assert.match(check, /check\(eagerHas\.length === 0 && lazyHas\.length === 1, `the battle aftermath is in a dynamic chunk/);
  assert.match(check, /check\(slot === 0 && named\.size === 1 && lazyHas\.includes\(\[\.\.\.named\]\[0\]\)/);
  assert.match(check, /check\(hits\.length === 0, `the log table's test vectors are not in the first-load script/);
});

test('generated ABI modules are fresh from frontier-abi/vectors (abi-v2-log-kinds.mjs included) and web/sdk/frontier copies them', async () => {
  const S = await import('../scripts/sync-web-sdk.mjs');
  const want = S.expectedAbi();
  assert.ok(want.has('abi-v2-log-kinds.mjs'), '#646\'s vector-free log table is generated');
  for (const [file, text] of want) {
    assert.equal(readFileSync(S.FRONTIER_SOURCE_DIR + file, 'utf8'), text, `client/src/frontier/${file} is stale: node permutation-gateway/scripts/sync-web-sdk.mjs`);
    const web = readFileSync(S.WEB_FRONTIER_DIR + file, 'utf8');
    assert.ok(web.endsWith(text), `web/sdk/frontier/${file} is not its source under the header`);
  }
  const kinds = JSON.parse(readFileSync(S.ABI_VECTORS_DIR + 'v2/logs.json', 'utf8')).kinds;
  const { LOG_KINDS } = await import('../../permutation-server/web/sdk/frontier/abi-v2-log-kinds.mjs');
  assert.deepEqual(LOG_KINDS.kinds.map(k => Object.keys(k).sort().join()), kinds.map(() => 'key,kind,name,payload'), 'only the four fields flog.mjs reads (no vectors)');
});
