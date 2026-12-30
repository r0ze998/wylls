// A march arrives whether or not its page is awake (lane 6, playtest check of 2026-12-26).
//
// A march is sealed, and the PAGE opened the seal in the few seconds after its arrival turn began. A tab in the back or a
// locked phone opened nothing: the program routs an arrival nobody opened, so half the troops were gone, without a fight.
// On the real network a keeper opens it. In the demo the world is its own keeper: the page leaves it what opens the seal
// as soon as the march is out (demo/src/boot.mjs), and the world opens it at the arrival turn's anchor, as it opens every
// other nation's (screens/liveworld.mjs). Keyless: the keyless viewer, no server, no browser.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createHeadlessMatch } from '../mcp/headless-match.mjs';
import * as W from '../screens/world.mjs';
import { kernel } from '../screens/kernel.mjs';
import { tileHex } from '../../permutation-server/web/frontier/fgeo.mjs';
import { pack, encodePath, commit, ctHash } from '../../permutation-server/web/frontier/seal.mjs';
import { toBase64 } from '../../permutation-server/web/sdk/bytes.mjs';
import * as book from '../../permutation-server/web/frontier/marchbook.mjs';

const KEEP = '/gw/f/sample/keep', { wallet: WALLET } = await W.viewer({ keyless: true });
let seq = 0;
/** A War with one host of 300 spearmen ready at home, and the nearest rival castle. */
async function ready({ seed = 1, nation = 4 } = {}) {
  const { live, port } = await createHeadlessMatch({ seed, nation });
  const step = async (orders = []) => { const r = await port.submit({ requestId: `lane6-asleep-${String(++seq).padStart(6, '0')}`, turn: port.state().match.turn, orders, commit: true }); assert.deepEqual(r.refused ?? [], []); };
  const v = port.state().you.village;
  await step([{ kind: 'train', unit: 0, n: 300 }, { kind: 'muster', unit: 0, troops: 300, tile: v.tile }]);
  await step();
  return { live, step, v, host: live.summary().me.hosts[0] };
}
/** The page's own march: sealed here, sent as the relay takes it. Returns what opens it (the body of POST /f/reveal). */
function depart({ live, v, host }, { slot = 0 } = {}) {
  const K = kernel(), RINGS = W.seasonRecord().rings.map(r => ({ ring: r.d, seed: r.seed })), start = tileHex(v.p, v.q, host.tile ?? v.tile);
  for (const c of live.goal().castles.filter(x => x.nation !== live.goal().player)) {
    const plan = K.call('plan_path', { start, dest: tileHex(c.p, c.q, c.tile), unit: 0, blocked: [], seeds: RINGS });
    if (!plan.ok || !plan.value) continue;
    const path = encodePath(plan.value.dirs), salt = Uint8Array.from({ length: 32 }, (_, i) => i + 1), seal = Uint8Array.from({ length: 165 }, (_, i) => (i ? i : 0x81));
    for (let arrive = live.turn() + 2; arrive < live.turn() + 12; arrive++) {
      const plain = pack({ version: 1, hostId: BigInt(host.id), arriveBell: arrive, destP: c.p, destQ: c.q, destTile: c.tile, stance: 0, retreatBps: 0, pathLen: path.pathLen, path: path.path });
      // (the first arrival turn the rules allow; the world judges the rest at the opening)
      if (!K.call('check_arrival_bell', { genesis_ts: W.GENESIS_TS, depart_ts: Math.floor(live.now()), secs: Math.ceil(plan.value.secs * 1.3), chosen: arrive }).ok) continue;
      const r = live.order('Depart', { host_id: BigInt(host.id), commit: commit(plain, salt), seal, arrive_bell: arrive, tip: 10n ** 9n, transit_slot: slot }, { p: v.p, q: v.q });
      assert.equal(r.ok, true, JSON.stringify(r));
      return { arrive, castle: c, body: { holding: live.herald(`/h/me/${WALLET}`, new URL(`http://x/h/me/${WALLET}`)).body.holdings[0].address, transit_slot: slot, plain_b64: toBase64(plain), salt_b64: toBase64(salt), ct_hash_b64: toBase64(ctHash(seal)) } };
    }
  }
  throw new Error('no castle within reach');
}
const outcome = (live, id) => live.records(-1).filter(x => x.kind === 34 && String(x.fields.host_id) === id)[0]?.fields ?? null;
const ROUTED = 6;

test('a march whose page sleeps through its arrival is opened by the world, and fights', async () => {
  const w = await ready(), m = depart(w);
  const kept = await w.live.relay('POST', KEEP, m.body);
  assert.equal(kept?.body?.ok, true, JSON.stringify(kept?.body));
  for (let k = 0; k < 14; k++) await w.step();   // the page asks for nothing more
  const f = outcome(w.live, w.host.id);
  assert.ok(f, 'the march is settled');
  assert.notEqual(f.outcome, ROUTED, 'it was let in');
  assert.ok(f.troops > 150_000, `${f.troops / 1000} of 300 left`);
  assert.equal(w.live.goal().routs, undefined, 'nobody was routed');
});

test('without it the program\'s own rule stands: an arrival nobody opened is routed, and told', async () => {
  const w = await ready();
  depart(w);
  for (let k = 0; k < 14; k++) await w.step();
  assert.equal(outcome(w.live, w.host.id).outcome, ROUTED);
  assert.equal(w.live.goal().routs?.[0]?.why, 'Unopened');
});

test('the page may still open it itself: the same battle, opened once', async () => {
  const run = async own => {
    const w = await ready(), m = depart(w);
    await w.live.relay('POST', KEEP, m.body);
    while (w.live.turn() < m.arrive) await w.step();
    if (own) { const r = await w.live.relay('POST', '/gw/f/reveal', m.body); assert.equal(r.status, 202); }
    for (let k = 0; k < 6; k++) await w.step();
    const f = outcome(w.live, w.host.id);
    return { w, told: [f.outcome, f.troops, w.live.goal().castles.find(c => c.nation === m.castle.nation).holder] };
  };
  const [a, b] = [await run(true), await run(false)];
  assert.deepEqual(a.told, b.told);
  assert.equal(a.w.live.reveals.filter(x => String(x.host) === a.w.host.id && x.ok).length, 1);
});

test('the world keeps only what opens a march that is out, and tells nobody of it before its time', async () => {
  const w = await ready();
  const none = await w.live.relay('POST', KEEP, { transit_slot: 0, plain_b64: '', salt_b64: '', ct_hash_b64: '' });
  assert.equal(none.body.ok, false);
  const m = depart(w), before = JSON.stringify([w.live.goal(), w.live.summary()], (k, v) => (typeof v === 'bigint' ? String(v) : v));
  const wrong = await w.live.relay('POST', KEEP, { ...m.body, salt_b64: toBase64(new Uint8Array(32)) });
  assert.equal(wrong.body.code, 'CommitMismatch');
  assert.equal((await w.live.relay('POST', KEEP, { ...m.body, transit_slot: 3 })).body.ok, false);
  assert.equal((await w.live.relay('POST', KEEP, null)).body.ok, false);
  const n = w.live.orders.length;
  assert.equal((await w.live.relay('POST', KEEP, m.body)).body.ok, true);
  assert.equal((await w.live.relay('POST', KEEP, m.body)).body.ok, true, 'left twice is left once');
  assert.equal(w.live.orders.length, n, 'it is no order of the player\'s');
  assert.equal(JSON.stringify([w.live.goal(), w.live.summary()], (k, v) => (typeof v === 'bigint' ? String(v) : v)), before, 'nothing on the page changes');
});

/** The page's own way of an order (demo/src/boot.mjs `route`, with what it does right after a march), cut out and run in front of a world: `serve` is the world's answer. */
function pageRoute({ live, storage, online = false, name = 'Depart' }) {
  const src = readFileSync(new URL('../demo/src/boot.mjs', import.meta.url), 'utf8'), from = src.indexOf('const KEEP_PATH = '), to = src.indexOf('async function serve(');
  assert.ok(from > 0 && to > from, 'the part is where it was');
  const inputs = [], log = { errors: [] }, SAVER = { post: (method, path, body, run) => { inputs.push({ method, path, body }); return run(); } };
  const route = new Function('ONLINE', 'GUEST', 'loadBook', 'revealMaterial', 'SAVER', 'ready', 'serve', 'log', `${src.slice(from, to)}; return route;`)(online, { store: () => storage }, book.loadBook, book.revealMaterial, SAVER, async () => ({ live }),
    // (the world writes every order it took into its list: screens/liveworld.mjs relay)
    async method => { if (method === 'POST') live.orders.push({ name, ok: true, turn: live.turn() }); return { status: 200, body: { ok: true } }; }, log);
  return { inputs, log, order: () => route('POST', new URL('http://x/wylls/gw/f/relay'), '{}'), look: () => route('GET', new URL('http://x/wylls/h/season')) };
}
/** This browser's storage with one march in the page's own book, under the page's own key. */
function browserWith(host, m, more = {}) {
  const s = {}, B = x => Uint8Array.from(Buffer.from(x, 'base64')), storage = Object.create({ getItem: k => s[k] ?? null });
  const entry = { ...book.entryOf({ host: host.id, transitSlot: m.body.transit_slot, departBell: 0, arriveBell: m.arrive, holding: m.body.holding, plain: B(m.body.plain_b64), salt: B(m.body.salt_b64), commit: new Uint8Array(32), sealRoot: new Uint8Array(32), ctHash: B(m.body.ct_hash_b64), round: 1, tip: '1' }), state: 'sent', ...more };
  s[book.bookKey({ cluster: 'sample', programId: 'p', seasonId: 1 }, WALLET)] = JSON.stringify([entry]);
  s['wylls-bgm:v1'] = '{}';
  for (const k of Object.keys(s)) storage[k] = s[k];
  return storage;
}

test('the page itself leaves a march with the world, from its own book: put to sleep right after, its army is let in', async () => {
  const w = await ready(), m = depart(w), page = pageRoute({ live: w.live, storage: browserWith(w.host, m) });
  assert.deepEqual(await page.look(), { status: 200, body: { ok: true } });
  assert.deepEqual(page.inputs, [], 'a look leaves nothing');
  assert.equal((await page.order()).body.ok, true);
  assert.deepEqual(page.inputs.map(x => [x.method, x.path]), [['POST', KEEP]]);
  await page.order();
  assert.deepEqual([page.inputs.length, page.log.errors], [1, []], 'once, and nothing went wrong');
  for (let k = 0; k < 14; k++) await w.step();   // the page asks for nothing more
  assert.notEqual(outcome(w.live, w.host.id).outcome, ROUTED);
  // a march that is over, one already opened, a room, or an order that was no march: nothing is left
  for (const [more, ...how] of [[{ state: 'revealed' }], [{ arriveBell: 1 }], [{}, { online: true }], [{}, { name: 'Harvest' }]]) {
    const x = await ready(), y = depart(x), p = pageRoute({ live: x.live, storage: browserWith(x.host, y, more), ...how[0] });
    await p.order();
    assert.deepEqual(p.inputs, [], JSON.stringify([more, how]));
  }
});

test('the demo page leaves it right after a march is sent: solo only, through the save\'s own input list', () => {
  const src = readFileSync(new URL('../demo/src/boot.mjs', import.meta.url), 'utf8');
  assert.match(src, /'\/gw\/f\/sample\/keep'/);
  assert.match(src, /await SAVER\.post\('POST', KEEP_PATH, body, \(\) => live\.relay\('POST', KEEP_PATH, JSON\.parse\(body\)\)\);/);
  assert.match(src, /if \(ONLINE \|\| live\.orders\.at\(-1\)\?\.name !== 'Depart'/);
});
