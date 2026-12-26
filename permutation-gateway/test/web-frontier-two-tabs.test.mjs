// launch-lane3 (2026-12-26, found by the checker of lane 3): TWO TABS OF ONE BROWSER, one kept book of sealed marches
// (web/frontier/flocalplay-keystore.mjs openSealedBook, fsealedbook.mjs). The book was read once per tab and then
// written whole: the march of one tab was gone with the other tab's next write — its destination, its stance, the
// opening half of its seal, and, for a march nobody had an answer for yet, the promise that the page finds out.
// KEY-FREE: IndexedDB is a Map, the book's key an object of the right shape that encrypts nothing, "encryption" a label
// around the text (which key, which record name, which number) that the way back checks. No signature, no network.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as KS from '../../permutation-server/web/frontier/flocalplay-keystore.mjs';
import * as book from '../../permutation-server/web/frontier/marchbook.mjs';
import { mergeLists } from '../../permutation-server/web/frontier/fsealedbook.mjs';
import { createSponsoredMarchSender, use } from '../../permutation-server/web/frontier/fguest-march.mjs';
import { SPONSORED_MARCH_PARTS } from '../../permutation-server/web/frontier/fguest-act.mjs';
import { devnetMarchLane } from '../../permutation-server/web/frontier/flocalplay-march.mjs';
import { hostId, seasonAddresses } from '../../permutation-server/web/frontier/faddr.mjs';
import { encode } from '../../permutation-server/web/sdk/base58.mjs';

use(SPONSORED_MARCH_PARTS);   // (as the page does once that file is here)

/** IndexedDB as far as openKeyStore uses it, over Maps that outlive a "tab". A transaction's requests run in order, and no other transaction's come between them. */
function browser() {
  const stores = new Map(), line = { last: Promise.resolve() };
  const tick = () => new Promise(r => setImmediate(r));
  return { stores, idb: { open() {
    const r = {};
    queueMicrotask(() => {
      r.result = { objectStoreNames: { contains: s => stores.has(s) }, createObjectStore: s => { stores.set(s, new Map()); }, close() {},
        transaction(s) {
          const tx = {}, todo = [];
          const req = f => { const q = {}; todo.push(() => { q.result = f(); q.onsuccess?.(); }); return q; };
          tx.objectStore = () => ({ get: k => req(() => stores.get(s).get(k)), put: (v, k) => req(() => { stores.get(s).set(k, v); }), delete: k => req(() => { stores.get(s).delete(k); }) });
          line.last = line.last.then(async () => { await tick(); while (todo.length) { todo.shift()(); await tick(); } tx.oncomplete?.(); });
          return tx;
        } };
      r.onupgradeneeded?.(); r.onsuccess?.();
    });
    return r;
  } } };
}
/** The stand-in for the book's cipher: `gate` (a test's) holds an encryption back, so another tab can write in between. */
function cipher(gate = { wait: null }) {
  let made = 0;
  const label = (key, a) => JSON.stringify([key.id, new TextDecoder().decode(a.additionalData), [...a.iv]]);
  return {
    generateKey: async () => ({ id: ++made, type: 'secret', extractable: false, algorithm: { name: 'AES-GCM' }, usages: ['encrypt', 'decrypt'] }),
    encrypt: async (a, key, bytes) => { const text = new TextDecoder().decode(bytes); if (gate.wait) await gate.wait(); return new TextEncoder().encode(`${label(key, a)}\n${text}`); },
    decrypt: async (a, key, bytes) => { const [head, ...rest] = new TextDecoder().decode(bytes).split('\n'); if (head !== label(key, a)) throw new Error('not this key, record or number'); return new TextEncoder().encode(rest.join('\n')); },
  };
}
const SCOPE = 'devnet-play-book:P:S', WHO = 'Wallet1', KEY = 'ps-fmarch:devnet:P:4:Wallet1';
let drawn = 0;
const random = n => { const b = new Uint8Array(n); new DataView(b.buffer).setUint32(0, ++drawn); return b; };
/** One tab: its own connection, its own memory, the browser's one store. */
async function tab(b, { subtle = b.subtle } = {}) {
  const store = await KS.openKeyStore({ idb: b.idb, db: 'wylls-devnet-play-v1' });
  const bk = await KS.openSealedBook(store, SCOPE, WHO, { subtle, random });
  return { store, ...bk, list: () => book.loadBook(bk.storage, KEY), save: l => book.saveBook(bk.storage, KEY, l),
    seal(e) { this.save(book.addSealed(this.list(), e)); }, mark(e, p) { this.save(book.mark(this.list(), e, p)); } };
}
const world = gate => ({ ...browser(), subtle: cipher(gate) });
/** Wait until `f()` is something (never for good: a step that does not come is this test's failure). */
async function until(f) { for (let i = 0; i < 2_000; i++) { const v = f(); if (v) return v; await new Promise(r => setImmediate(r)); } assert.fail('it never came'); }
let salt = 0;
/** A sealed march of `host`: every seal has its own root (its salt is drawn afresh). */
const sealed = (host, over = {}) => book.entryOf({ host: BigInt(host), transitSlot: 0, departBell: 32, arriveBell: 34, holding: 'H', plain: new Uint8Array(37).fill(Number(BigInt(host) & 0xffn)), salt: new Uint8Array(32).fill(++salt), commit: new Uint8Array(32).fill(1), sealRoot: new Uint8Array(32).fill(100 + salt), ctHash: new Uint8Array(32), round: 1, tip: 5n, ...over }, () => 0);
const states = l => Object.fromEntries(l.map(e => [e.host, e.state]));
const reloaded = async b => (await tab(b)).list();

test('a march sent in one tab is still there after another tab, opened before it, has sent its own', async () => {
  const b = world(), A = await tab(b), B = await tab(b), one = sealed(1), two = sealed(2, { transitSlot: 1 });
  A.seal(one); await A.flush(); A.mark(one, { state: 'sent', signature: 'x1' }); await A.flush();
  B.seal(two); await B.flush(); B.mark(two, { state: 'sent', signature: 'x2' }); await B.flush();
  const kept = await reloaded(b);
  assert.deepEqual(states(kept), { 1: 'sent', 2: 'sent' });
  // the opening half of the first one is whole: its destination and stance can be read, its seal can be opened
  assert.deepEqual([kept.find(e => e.host === '1').plain_b64, kept.find(e => e.host === '1').salt_b64], [one.plain_b64, one.salt_b64]);
  assert.deepEqual(states(B.list()), { 1: 'sent', 2: 'sent' }, 'the second tab knows the first one\'s march since its own write');
  await A.flush(); assert.deepEqual(states(A.list()), { 1: 'sent', 2: 'sent' }, 'and the first tab the second one\'s, the next time it asks');
});

test('both tabs write at the same moment: whoever comes second takes the other\'s march in and writes again', async () => {
  let open; const gate = { wait: () => new Promise(r => { open = r; }) }, b = world(), A = await tab(b), slow = { ...b.subtle, ...(({ encrypt }) => ({ encrypt }))(cipher(gate)) };
  const B = await tab(b, { subtle: slow }), one = sealed(1), two = sealed(2, { transitSlot: 1 });
  B.seal(two);                                             // B has read the empty book and is encrypting its own…
  await until(() => open);
  A.seal(one); await A.flush();                            // …while A's march is written
  gate.wait = null; open(); await B.flush();
  assert.deepEqual(states(await reloaded(b)), { 1: 'sealed', 2: 'sealed' });
});

test('many writes of three tabs in any order: no march that was sent is ever lost, and every tab ends with the same book', async () => {
  let seed = 7; const dice = n => { seed = (seed * 1103515245 + 12345) % 2147483648; return Math.floor(seed / 65536) % n; };
  for (let round = 0; round < 12; round++) {
    const gate = { wait: async () => { for (let i = dice(4); i > 0; i--) await new Promise(r => setImmediate(r)); } }, b = world(gate), tabs = [await tab(b), await tab(b), await tab(b)], sent = new Set();
    for (let i = 1; i <= 24; i++) {
      const t = tabs[dice(3)], mine = t.list().filter(e => e.state === 'sealed' || e.state === 'sent');
      if (dice(3) && mine.length) { const e = mine[dice(mine.length)]; t.mark(e, { state: e.state === 'sealed' ? 'sent' : 'landed' }); sent.add(e.host); }
      else t.seal(sealed(i, { transitSlot: i % 4, arriveBell: 40 + i }));
      if (!dice(3)) await new Promise(r => setImmediate(r));
    }
    for (const t of tabs) await t.flush();
    for (const t of tabs) await t.flush();
    const kept = states(await reloaded(b));
    for (const h of sent) assert.ok(['sent', 'landed'].includes(kept[h]), `round ${round}: march ${h} is ${kept[h]}`);
    for (const t of tabs) assert.deepEqual(states(t.list()), kept, `round ${round}`);
  }
});

test('a march nobody has an answer for yet stays held in both tabs, whatever the other one writes', async () => {
  const b = world(), A = await tab(b), one = sealed(1);
  A.seal(one); A.mark(one, { state: 'sent', posted: { by: 'mine', at: 5, height: '1150' } }); await A.flush();
  const B = await tab(b), two = sealed(2, { transitSlot: 1 });
  assert.deepEqual(B.list().map(e => [e.host, e.state, e.posted]), [['1', 'sent', { by: 'mine', at: 5, height: '1150' }]], 'a tab opened later finds it');
  B.seal(two); B.mark(two, { state: 'landed' }); await B.flush();
  assert.deepEqual((await reloaded(b)).find(e => e.host === '1').posted, { by: 'mine', at: 5, height: '1150' });
});

test('one march changed in both tabs: the later stage stands; a send taken back by its own tab is taken back; a new tab never takes back a send', async () => {
  const both = async (a, c, before = { state: 'sent' }) => {
    const b = world(), A = await tab(b), e = sealed(1); A.seal(e); A.mark(e, before); await A.flush();
    const B = await tab(b); A.mark(e, a); B.mark(e, c); await A.flush(); await B.flush(); await A.flush();
    const [k] = await reloaded(b); assert.deepEqual([A.list()[0].state, B.list()[0].state], [k.state, k.state]); return k.failure ? `${k.state} ${k.failure}` : k.mismatch ? `${k.state} mismatch` : k.state;
  };
  assert.equal(await both({ state: 'landed' }, { state: 'failed', failure: 'SponsoredMarchNever' }), 'landed');
  assert.equal(await both({ state: 'failed', failure: 'SponsoredMarchNever' }, { state: 'landed' }), 'landed');
  assert.equal(await both({ state: 'landed' }, { state: 'settled' }), 'settled');
  assert.equal(await both({ state: 'settled' }, { state: 'revealing' }, { state: 'landed' }), 'settled');
  assert.equal(await both({ state: 'landed' }, { state: 'failed', mismatch: true }), 'failed mismatch');
  // the tab that seals is about to send; a tab opened meanwhile lets go what "was never sent": the send stands
  assert.equal(await both({ state: 'sent', posted: { by: 'm' } }, { state: 'failed', failure: 'NotSent' }, { state: 'sealed' }), 'sent');
  assert.equal(await both({ state: 'failed', failure: 'NotSent' }, { state: 'sent' }, { state: 'sealed' }), 'sent');
  // refused before the send: the same tab takes its "sent" back, and nobody else has touched it
  const b = world(), A = await tab(b), B = await tab(b), e = sealed(1);
  A.seal(e); A.mark(e, { state: 'sent' }); await A.flush(); await B.flush();
  A.mark(e, { state: 'sealed', posted: undefined }); A.mark(e, { state: 'failed', failure: 'RateLimited' }); await A.flush(); await B.flush();
  assert.deepEqual([(await reloaded(b))[0].state, B.list()[0].state], ['failed', 'failed']);
});

test('the same army sealed in both tabs: two seals, two entries, and a mark finds its own', async () => {
  const b = world(), A = await tab(b), B = await tab(b), mine = sealed(1), other = sealed(1);
  A.seal(mine); A.mark(mine, { state: 'sent' }); await A.flush();
  B.seal(other); await B.flush();
  assert.deepEqual(B.list().map(e => [e.sealRoot_hex === mine.sealRoot_hex, e.state]), [[true, 'sent'], [false, 'sealed']]);
  B.mark(other, { state: 'failed', failure: 'LocalMarchHeld' }); await B.flush(); await A.flush();
  assert.deepEqual(A.list().map(e => [e.sealRoot_hex === mine.sealRoot_hex, e.state]), [[true, 'sent'], [false, 'failed']], 'the refusal of the second never touches the first');
  for (const l of [B.list(), B.list().reverse()]) assert.throws(() => book.addSealed(l, sealed(1)), /already sent/, 'no third seal while one is under way, wherever it stands in the list');
  A.mark(mine, { state: 'failed', failure: 'TransactionFailed' }); await A.flush(); await B.flush();
  const again = sealed(1); B.seal(again); await B.flush();
  assert.deepEqual((await reloaded(b)).map(e => [e.sealRoot_hex === again.sealRoot_hex, e.state]), [[true, 'sealed']], 'a new seal takes the place of both that never can be');
});

test('a book in the old form opens as it is, and a tab with an older page that writes its whole copy does not cost a march under way', async () => {
  const b = world(), first = await tab(b), one = sealed(1), two = sealed(2, { transitSlot: 1 });
  first.seal(one); first.mark(one, { state: 'sent' }); await first.flush();
  // the record is still what it was before this change: a number and the encrypted list of [name, text]
  const at = KS.bookScope(SCOPE, WHO), rec = b.stores.get('secrets').get(at), key = b.stores.get('secrets').get(`${at}#key`);
  assert.deepEqual(Object.keys(rec).sort(), ['data', 'iv']); assert.equal(rec.iv.length, 12);
  const old = async list => { const iv = random(12); b.stores.get('secrets').set(at, { iv, data: await b.subtle.encrypt({ iv, additionalData: new TextEncoder().encode(at) }, key, new TextEncoder().encode(JSON.stringify([[KEY, JSON.stringify(list)]]))) }); };
  await old([{ ...one, state: 'landed' }]);
  assert.deepEqual(states(await reloaded(b)), { 1: 'landed' });
  await old([two]);                                        // an older page: read before the first march, written after it
  await first.flush();
  assert.deepEqual(states(await reloaded(b)), { 1: 'sent', 2: 'sealed' }, 'put back by the tab that knows it');
});

test('what no longer matters may go: a finished march let go by one tab does not come back from the other', async () => {
  const b = world(), A = await tab(b), done = sealed(1), one = sealed(2, { transitSlot: 1 });
  A.seal(done); A.mark(done, { state: 'settled' }); A.seal(one); A.mark(one, { state: 'landed' }); await A.flush();
  const B = await tab(b); assert.equal(B.list().length, 2);
  A.save(A.list().filter(e => e.host !== '1')); await A.flush(); await B.flush();
  assert.deepEqual([states(B.list()), states(await reloaded(b))], [{ 2: 'landed' }, { 2: 'landed' }]);
});

test('the boundary departures kept in the same book: each tab\'s are kept, a signature is never lost', async () => {
  const b = world(), A = await tab(b), B = await tab(b), LIST = 'ps-devnet-depart', put = (t, l) => t.storage.set(LIST, JSON.stringify(l)), get = t => JSON.parse(t.storage.get(LIST) ?? '[]');
  put(A, [{ host: '1', commit: 'aa', signature: null }]); await A.flush(); await B.flush();
  put(A, [{ host: '1', commit: 'aa', signature: 'sig' }]); put(B, [...get(B), { host: '2', commit: 'bb', signature: null }]);
  await A.flush(); await B.flush(); await A.flush();
  for (const t of [A, B, await tab(b)]) assert.deepEqual(get(t).map(e => [e.commit, e.signature]).sort(), [['aa', 'sig'], ['bb', null]]);
});

test('two tabs opened at the same moment in a new browser: one key for the book, and both can read it', async () => {
  const b = world(), [A, B] = await Promise.all([tab(b), tab(b)]);
  A.seal(sealed(1)); B.seal(sealed(2, { transitSlot: 1 })); await A.flush(); await B.flush();
  assert.deepEqual(states(await reloaded(b)), { 1: 'sealed', 2: 'sealed' });
});

test('a book that cannot be read or written is said, never papered over', async () => {
  const b = world(), A = await tab(b); A.seal(sealed(1)); await A.flush();
  const at = KS.bookScope(SCOPE, WHO), good = b.stores.get('secrets').get(at);
  b.stores.get('secrets').set(at, { iv: random(12), data: good.data });
  await assert.rejects(tab(b), e => e.code === 'StoredBookInvalid');
  await assert.rejects(A.flush(), e => e.code === 'StoredBookInvalid', 'a tab that meets it later does not write over it');
  assert.equal(b.stores.get('secrets').get(at).data, good.data);
  // the record gone altogether (the site's data was cleared): what this tab still holds is written again
  const c = world(), C = await tab(c), e = sealed(3); C.seal(e); C.mark(e, { state: 'sent' }); await C.flush();
  c.stores.get('secrets').delete(at); await C.flush(); assert.deepEqual(states(C.list()), { 3: 'sent' });
  assert.deepEqual(states(await reloaded(c)), { 3: 'sent' });
});

test('one march, something new about it in both tabs: the send\'s name on the chain and the look\'s own note are both kept', () => {
  const before = { host: '1', sealRoot_hex: 'r', state: 'sent', posted: { by: 'mine', at: 5, height: '9' } };
  const named = { ...before, signature: 'chain' }, looked = { ...before, posted: { ...before.posted, over: { at: 7, slot: 3 } } };
  for (const [m, t] of [[named, looked], [looked, named]]) { const [e] = mergeLists([before], [m], [t]); assert.deepEqual([e.state, e.signature, e.posted.by], ['sent', 'chain', 'mine']); }
  const [e] = mergeLists([before], [{ ...before, state: 'failed', failure: 'SponsoredMarchNever' }], [{ ...named, state: 'landed' }]);
  assert.deepEqual([e.state, e.signature, 'failure' in e], ['landed', 'chain', false]);
});

// ------------------------------------------------------------------ the sender (fguest-march.mjs) over the two tabs' books
const PROGRAM = encode(new Uint8Array(32).fill(0x61)), OWNER = encode(new Uint8Array(32).fill(0x77)), HASH = 'c3'.repeat(32), VILLAGE = { p: 2, q: 0, site: 2 }, HOST = hostId({ ...VILLAGE, gen: 0, seq: 1 });
const ME = Object.freeze({ address: OWNER, programId: PROGRAM, seasonAddress: seasonAddresses(PROGRAM, '4').season, cluster: 'devnet' });
/** The operator's relay as the sender meets it: `march` (a test's) answers the one POST; every POST is counted. */
function relay(march) {
  const r = { t: 1_000_000, posts: [], post: async (_o, path, b) => (path.endsWith('/context') ? { wallet: b.wallet, blockhash: { hash: encode(new Uint8Array(32).fill(0x66)), last_valid_block_height: '1150', context_slot: '90' }, fee_payer: encode(new Uint8Array(32).fill(0x55)) } : { signature: b.signature, status: 'pending' }) };
  r.march = async (_o, b) => { r.posts.push(b); return march(b); };
  return r;
}
let session = 0;
const senderOf = (t, r) => { const signer = { address: OWNER, destroyed: false }, key = { address: encode(new Uint8Array(32).fill(0x20 + ++session)), sign: async () => new Uint8Array(64).fill(session) };
  return createSponsoredMarchSender({ allowed: () => ({ ok: true, relay: 'https://world.example' }), on: () => true, identity: () => ME, rulesetHash: () => HASH, signer: () => signer, session: () => key,
    lane: devnetMarchLane('4'), storage: t.storage, bookKey: KEY, flush: t.flush, post: r.post, postMarch: r.march, wait: async () => {}, tries: 2, now: () => r.t }); };
/** What fmarch.mjs sendMarch does with a sealed march: kept first, then submitted, then its answer written. */
async function press(t, s, { slot = 0 } = {}) {
  const f = { host_id: HOST, commit: new Uint8Array(32).fill(++salt), seal: new Uint8Array(165).fill(salt), arrive_bell: 34, tip: 5n, transit_slot: slot };
  const intent = SPONSORED_MARCH_PARTS.localMarchIntentOf(f, VILLAGE, VILLAGE), e = sealed(HOST, { transitSlot: slot, commit: f.commit, sealRoot: Uint8Array.from(SPONSORED_MARCH_PARTS.localMarchBinding(intent).seal_root.match(/../g).map(x => parseInt(x, 16))) });
  t.seal(e);
  const r = await s.depsFor({ holding: VILLAGE, province: VILLAGE }).submit({ name: 'Depart', fields: f });
  if (!r.ok && r.code !== 'network') t.mark(e, { state: 'failed', failure: r.code });
  if (r.ok) t.mark(e, { state: 'sent', signature: r.signature });
  await t.flush(); return { ...r, e };
}
const onItsWay = e => ({ latestSlot: 5, transits: [{ host: e.host, transitSlot: e.transitSlot, arriveBell: e.arriveBell, sealRoot: e.sealRoot_hex }] });
const lost = () => { throw Object.assign(new Error('x'), { code: 'LocalMarchNoAnswer' }); };

test('the same army pressed in two tabs at the same moment: at most one order leaves this browser, and nothing is left held for the other', async () => {
  for (let round = 0; round < 6; round++) {
    let turn = round; const gate = { wait: async () => { for (let i = (turn = (turn * 7 + 3) % 5); i > 0; i--) await new Promise(r => setImmediate(r)); } };
    const b = world(gate), A = await tab(b), B = await tab(b), r = relay(lost), [a, c] = await Promise.all([press(A, senderOf(A, r)), press(B, senderOf(B, r))]);
    assert.ok(r.posts.length <= 1, `round ${round}: ${r.posts.length} orders left`);
    assert.deepEqual([a, c].filter(x => x.code === 'LocalMarchHeld').length, 2 - r.posts.length, 'the other says that an order is out already');
    await A.flush(); await B.flush();
    assert.equal(A.list().filter(e => e.state === 'sent').length, r.posts.length);
    assert.deepEqual(A.list().map(e => [e.sealRoot_hex, e.state]), B.list().map(e => [e.sealRoot_hex, e.state]));
  }
});

test('an army sent in one tab cannot be sent from the other, whose page was open before; a second army can', async () => {
  const b = world(), A = await tab(b), B = await tab(b), r = relay(lost), sa = senderOf(A, r), sb = senderOf(B, r);
  await press(A, sa); assert.equal(r.posts.length, 1);
  await B.flush();                                          // (the page reads its book again at every reading: controller.mjs devnetBookNow)
  assert.equal(sb.held(HOST).length, 1, 'the other tab knows that this army\'s order is not answered yet');
  assert.throws(() => B.seal(sealed(HOST)), /already sent/);
  assert.equal(r.posts.length, 1);
});

test('what one tab finds out about a march, the other one, which had said "not known", says too — once', async () => {
  const b = world(), A = await tab(b), r = relay(lost), sa = senderOf(A, r), p = await press(A, sa);
  assert.deepEqual([p.code, p.sent], ['network', true]);
  const B = await tab(b), sb = senderOf(B, r);
  assert.deepEqual((await sb.look(onItsWay(p.e))).map(x => x.state), ['landed'], 'the tab opened later finds the army on its way');
  await B.flush(); await A.flush();
  assert.deepEqual(await sa.look({ latestSlot: 5, transits: [] }), [{ name: p.held, host: p.e.host, state: 'landed' }], 'the first tab, by the name it gave the order');
  assert.deepEqual([await sa.look({ latestSlot: 6, transits: [] }), await sb.look({ latestSlot: 6, transits: [] })], [[], []]);
});

test('… also when it came back after the arrival: the end one tab has read is what the other one says, not "on its way"', async () => {
  const b = world(), A = await tab(b), r = relay(lost), sa = senderOf(A, r), p = await press(A, sa), stands = { p: 3, q: 1, tile: 9 }, name = p.held, host = p.e.host;
  const end = { latestSlot: 5, transits: [], seals: [{ host, outcome: 1, code: 0, bell: 35 }], hosts: [{ id: host, province: [3, 1], tile: 9 }] };
  const B = await tab(b), sb = senderOf(B, r); assert.deepEqual((await sb.look(end, { nowBell: 36 })).map(x => [x.state, x.outcome]), [['arrived', 1]]);
  await B.flush(); await A.flush();
  assert.deepEqual(await sa.look({ latestSlot: 5, transits: [], hosts: end.hosts }, { nowBell: 36 }), [{ name, host, state: 'arrived', outcome: 1, stands }], 'from the book, though this tab\'s record is older');
  // (the other tab's list of marches had it on its way and then over, with no word of its end: this tab reads that in its own record)
  const c = world(), C = await tab(c), q = await press(C, senderOf(C, r)), D = await tab(c), sd = senderOf(D, r); assert.deepEqual(await sd.look({ latestSlot: 5, transits: [] }), []);
  C.mark(q.e, { state: 'settled' }); await C.flush(); await D.flush();
  assert.deepEqual((await sd.look({ ...end, seals: [{ ...end.seals[0], host: q.e.host, outcome: 7 }], hosts: [] }, { nowBell: 36 })).map(x => [x.state, x.outcome, x.stands]), [['arrived', 7, null]]);
});

test('a march refused before it left is not told in the other tab as if something had been out', async () => {
  let answer; const b = world(), A = await tab(b), B = await tab(b), r = relay(() => new Promise((_, no) => { answer = no; })), sa = senderOf(A, r), sb = senderOf(B, r), p = press(A, sa);
  await until(() => answer);
  await B.flush(); assert.deepEqual([await sb.look({ latestSlot: 5, transits: [] }), sb.held(null).length], [[], 1]);
  answer(Object.assign(new Error('x'), { code: 'RateLimited', refused: true, status: 429 })); await p; await B.flush();
  assert.deepEqual([await sb.look({ latestSlot: 6, transits: [] }), sb.held(null).length, B.list()[0].failure], [[], 0, 'RateLimited']);
});

test('the page reads the book again at every reading of its marches and at every look, so a tab that comes to the front shows what the other one did', () => {
  const src = readFileSync(new URL('../../permutation-server/web/frontier/controller.mjs', import.meta.url), 'utf8'), body = (from, to) => src.slice(src.indexOf(from), src.indexOf(to, src.indexOf(from)));
  assert.match(body('async function devnetBookNow() {', '\n}\n'), /await b\?\.flush\(\)\.catch\(\(\) => \{\}\);\n  return b\?\.wallet ===/);
  assert.match(body('async function readMarches() {', 'const store = marchStore();'), /if \(devnetPlay\) await devnetBookNow\(\)/);
  assert.match(body('async function guestMarchLook(record) {', '\n}\n'), /const s = await devnetMarchSenderNow\(\)[^\n]*\n  if \(!s\?\.guest\) return;\n  s\.sender\.look\(record, /);
  assert.match(src, /visibilitychange/);
});
