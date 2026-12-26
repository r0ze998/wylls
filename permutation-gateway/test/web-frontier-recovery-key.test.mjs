// launch-lane3 (2026-12-26): WHAT A BROWSER KEEPS OF A VILLAGE'S KEY FOR ITS RECOVERY FILE: the copy made at the start (web/frontier/
// fbrowserkey.mjs), and the steps with the store after that (frecovery-key.mjs). What is kept under these names is kept for good, so the
// names and the forms are written out here.
// KEY-FREE: every key is an object with a number, its "bytes" are a pattern of that number, a "signature" is a label that the check reads
// again. IndexedDB is a Map that outlives a tab. No key is made, opened or asked to sign; no network. (scripts/ci/scan-node-key-tests.mjs
// lists every file that names the locked half of a pair, a stand-in too: so this one runs in the key-tests job, and the form of the file and
// the screen, web-frontier-recovery-file and -recovery-ui, in the key-free ones.)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { encode } from '../../permutation-server/web/sdk/base58.mjs';
import * as BK from '../../permutation-server/web/frontier/fbrowserkey.mjs';
import * as BK2 from '../../permutation-server/web/frontier/fbrowserkey.mjs?tab=2';
import * as RK from '../../permutation-server/web/frontier/frecovery-key.mjs';
import { readRecovery, writeRecovery } from '../../permutation-server/web/frontier/frecovery.mjs';

const PROGRAM = 'Program'.repeat(6), SEASON = 'Season4'.repeat(6), PAGE = 'https://world4.example';
const SCOPE = `browser-key:${PAGE}|${PROGRAM}|${SEASON}`, HEAD = [0x30, 0x2e, 2, 1, 0, 0x30, 5, 6, 3, 0x2b, 0x65, 0x70, 4, 0x22, 4, 0x20];
const same = (a, b) => a.length === b.length && a.every((x, i) => x === b[i]), zeros = b => b.every(x => x === 0);
const inner = id => Uint8Array.from({ length: 32 }, (_, i) => (id * 31 + i * 7 + 5) & 255), outer = id => Uint8Array.from({ length: 32 }, (_, i) => (id * 17 + i * 3 + 1) & 255), addressOf = id => encode(outer(id));

/** The browser's cryptography, as far as these files use it. `off`: what this one cannot do; `seen`: every array with a key's bytes that was outside. */
function cryptography({ off = [], wrong = {} } = {}) {
  let last = 0; const seen = [], once = [], ids = () => Array.from({ length: last + 90 }, (_, i) => i + 1);
  const secret = (id, extractable) => ({ type: 'private', extractable, algorithm: { name: 'Ed25519' }, usages: ['sign'], id }), open = id => ({ type: 'public', extractable: true, algorithm: { name: 'Ed25519' }, usages: ['verify'], id });
  const all = {
    generateKey: async (a, extractable, usages) => { if (a.name === 'AES-GCM') { const k = { type: 'secret', extractable, usages, id: ++last }; once.push(k); return k; } last++; return { privateKey: secret(last, extractable), publicKey: open(last) }; },
    sign: async (a, k, b) => { if (k.type !== 'private') throw new TypeError('no private key'); return new TextEncoder().encode(JSON.stringify([k.id, [...b]])); },
    verify: async (a, k, s, b) => new TextDecoder().decode(s) === JSON.stringify([k.id, [...b]]),
    exportKey: async (f, k) => { if (f === 'raw' && k.type === 'public') return outer(k.id).buffer; if (f !== 'pkcs8' || !k.extractable) throw new Error('InvalidAccessError'); const b = Uint8Array.from([...HEAD, ...inner(k.id)]); seen.push(b); return b.buffer; },
    importKey: async (f, b, a, extractable, usages) => { if (f === 'raw') { if (b.length !== 32) throw new Error('DataError'); const id = ids().find(i => same(outer(i), b)) ?? 0; return open(id); } seen.push(b); const id = ids().find(i => same(inner(i), b.subarray(16))) ?? 0; return { ...secret(id, extractable), usages }; },
    wrapKey: async (f, k, by, how) => { assert.ok(k.extractable && by.extractable === false && how.iv.length === 12); return { f, id: k.id, by: by.id, iv: [...how.iv] }; },
    unwrapKey: async (f, w, by, how, a, extractable, usages) => { assert.deepEqual([w.f, w.by, w.iv], [f, by.id, [...how.iv]]); return { ...secret(wrong.id ?? w.id, wrong.extractable ?? extractable), usages }; },
  };
  for (const o of off) all[o] = async () => { throw new Error(`NotSupportedError ${o}`); };
  return { ...all, seen, once, made: () => last };
}
/** The browser's store: Maps that outlive a tab; one transaction after another, all of it or nothing. `refuse(value)`: it cannot be kept; `garble(value)`: how it comes back; `closeAfter`: so many writing transactions are done, then the page is gone. */
function browser({ refuse = () => false, garble = v => v, closeAfter = Infinity } = {}) {
  const stores = new Map(), line = { last: Promise.resolve() }, count = { writes: 0 }, tick = () => new Promise(r => setImmediate(r)), b = { stores, count, refuse, garble, closeAfter };
  b.idb = { open(name, version) {
    assert.equal(name, 'wylls-browser-key-v1'); assert.equal(version, 1, 'an older page can open it only with the number it knows');
    const r = {};
    queueMicrotask(() => {
      r.result = { objectStoreNames: { contains: s => stores.has(s) }, createObjectStore: s => { stores.set(s, new Map()); }, close() {},
        transaction(s, mode) {
          const tx = {}, todo = [], undo = new Map(stores.get(s)); let gone = false;
          const req = f => { const q = {}; todo.push(() => { q.result = f(); q.onsuccess?.(); }); return q; };
          tx.abort = () => { gone = true; };
          tx.objectStore = () => ({ get: k => req(() => { const v = stores.get(s).get(k); return v === undefined ? v : b.garble(v, k); }), put: (v, k) => { if (b.refuse(v, k)) throw new Error('DataCloneError'); return req(() => { stores.get(s).set(k, v); }); }, delete: k => req(() => { stores.get(s).delete(k); }) });
          line.last = line.last.then(async () => {
            await tick(); if (mode === 'readwrite' && count.writes >= b.closeAfter) return;   // (the page is gone: neither done nor failed)
            while (todo.length && !gone) { todo.shift()(); await tick(); }
            if (gone) { stores.set(s, undo); tx.onabort?.(); return; }
            if (mode === 'readwrite') count.writes++; tx.oncomplete?.();
          });
          return tx;
        } };
      if (!stores.size) r.onupgradeneeded?.(); r.onsuccess?.();
    });
    return r;
  } };
  b.at = k => stores.get('wallets')?.get(k); b.keys = () => [...(stores.get('wallets')?.keys() ?? [])].map(k => k.replace(SCOPE, '')).sort();
  return b;
}
const start = (b, c, page = BK, over = {}) => page.openBrowserKey({ cluster: 'devnet', scope: SCOPE, idb: b.idb, subtle: c, ...over });
/** The same browser, a page newly loaded: nothing of the old one's memory. */
const load = async (b, c, over = {}) => { BK.forgetBrowserKeyHandle(); return start(b, c, BK, { create: false, ...over }); };
const recovery = (b, c) => { RK.use({ ...BK.RECOVERY_PARTS, open: () => BK.RECOVERY_PARTS.open(b.idb) }, c); return RK; };
/** What the page before this feature read (6374bfee0, fbrowserkey.mjs `load`), over the record it knows, the one it knew. */
const older = b => { const v = b.at(SCOPE), pair = p => p.privateKey.type === 'private' && p.privateKey.extractable === false && p.privateKey.usages.join() === 'sign' && p.publicKey.type === 'public' && p.address === addressOf(p.publicKey.id);
  return v === undefined ? null : v.schema === 'frontier-browser-key-v1' && v.cluster === 'devnet' && pair(v.own) && pair(v.play) && v.own.address !== v.play.address ? v.own.address : 'refused'; };
const begun = async (over = {}, c = cryptography()) => { BK.forgetBrowserKeyHandle(); const b = browser(over), k = await start(b, c); return { b, c, k, A: k.address, R: recovery(b, c) }; };
const file = async (R, address) => { const key = await R.copyBytes(SCOPE, address); try { return await writeRecovery({ cluster: 'devnet', program: PROGRAM, season: SEASON, number: 4, village: address, page: PAGE }, key); } finally { key.fill(0); } };

test('a start keeps the village\'s two keys as ever, locked, and beside them the copy its file is made of; both in one step', async () => {
  const { b, c, k, A } = await begun();
  assert.deepEqual(b.keys(), ['', `#copy|${A}`]); assert.equal(b.count.writes, 1);
  const v = b.at(SCOPE), copy = b.at(`${SCOPE}#copy|${A}`);
  assert.deepEqual(Object.keys(v).sort(), ['cluster', 'devnet_only', 'own', 'play', 'savedAt', 'schema']); for (const p of [v.own, v.play]) assert.deepEqual(Object.keys(p).sort(), ['address', 'privateKey', 'publicKey'], 'the form an older page takes: the copy is not in it');
  for (const p of [v.own, v.play]) assert.deepEqual([p.privateKey.extractable, p.privateKey.usages], [false, ['sign']]); assert.equal(older(b), A);
  assert.deepEqual([copy.schema, copy.address, copy.key.extractable, copy.key.id], ['frontier-browser-copy-v1', A, true, v.own.publicKey.id]);
  assert.equal(c.seen.length, 0, 'no byte of a key was outside'); assert.deepEqual(c.once.map(x => [x.extractable, x.usages]), [[false, ['wrapKey', 'unwrapKey']]]);
  assert.deepEqual(JSON.parse(JSON.stringify(k)), { name: k.name, address: A, session: v.play.address });
  const again = await load(b, c); assert.deepEqual([again.address, again.session.address, again.reused], [A, v.play.address, true]); assert.equal(b.count.writes, 1, 'looking writes nothing');
});

test('a browser that cannot make the copy, or not of the same key, starts all the same: with a key that was never open, and a word that there is no file', async () => {
  for (const [what, how] of Object.entries({ 'no wrapping': { off: ['wrapKey'] }, 'no unwrapping': { off: ['unwrapKey'] }, 'another key came back': { wrong: { id: 77 } }, 'it came back open': { wrong: { extractable: true } } })) {
    const c = cryptography(how), { b, A, R } = await begun({}, c);
    assert.deepEqual(b.keys(), ['', `#file|${A}`], what); assert.equal(older(b), A); assert.equal((await R.fileState(SCOPE, A)).state, 'none');
    assert.equal(b.at(SCOPE).own.publicKey.id > 2, true, 'made anew, locked from its first moment'); assert.equal(await R.copyBytes(SCOPE, A), null);
  }
  BK.forgetBrowserKeyHandle(); await assert.rejects(start(browser(), cryptography({ off: ['generateKey'] })), e => e.code === 'NoEd25519');
});

test('where the gateway says that the world has a prize the page asks for no copy: the key is locked from its first moment, and there is a word that there is no file', async () => {
  for (const [ask, over] of [[() => BK.keepCopies(false), {}], [() => {}, { copied: false }]]) try {
    ask(); BK.forgetBrowserKeyHandle(); const b = browser(), c = cryptography(), { address: A } = await start(b, c, BK, over), R = recovery(b, c);
    assert.deepEqual([b.keys(), b.count.writes], [['', `#file|${A}`], 1]); assert.equal(older(b), A); assert.deepEqual([c.once.length, c.seen.length, c.made()], [0, 0, 2], 'two keys made, neither wrapped nor written out');
    assert.equal((await R.fileState(SCOPE, A)).state, 'none'); assert.equal(await R.copyBytes(SCOPE, A), null); assert.equal((await load(b, c)).address, A);
  } finally { BK.keepCopies(true); }
  assert.deepEqual((await begun()).b.keys().map(k => k.replace(/\|.*/, '')), ['', '#copy'], 'and with the next word it is made again');
});

test('a browser that cannot keep the copy, or gives something else back, keeps the keys alone; one that keeps nothing starts nothing', async () => {
  const open = v => v?.key?.extractable === true;
  { const { b, A, R } = await begun({ refuse: open }); assert.deepEqual(b.keys(), ['', `#file|${A}`]); assert.equal((await R.fileState(SCOPE, A)).state, 'none'); assert.equal(older(b), A); }
  for (const garble of [v => (open(v) ? { ...v, key: {} } : v), v => (open(v) ? { ...v, key: { ...v.key, id: 99 } } : v), v => (open(v) ? null : v)]) { const { b, A, R } = await begun({ garble }); assert.deepEqual(b.keys(), ['', `#file|${A}`]); assert.equal((await R.fileState(SCOPE, A)).state, 'none'); }
  for (const how of [{ refuse: () => true }, { garble: v => ({ ...v, own: null }) }, { garble: () => undefined }]) {
    const b = browser(how); BK.forgetBrowserKeyHandle(); await assert.rejects(start(b, cryptography()), e => e.code === 'NoIndexedDB'); assert.equal(BK.currentBrowserKey(), null);
  }
});

test('two tabs that start at the same moment: one village, one key, one copy; the second goes on with what the first kept', async () => {
  for (let i = 0; i < 4; i++) {
    BK.forgetBrowserKeyHandle(); BK2.forgetBrowserKeyHandle(); const b = browser(), c = cryptography();
    const [x, y] = await Promise.all([start(b, c, i % 2 ? BK : BK2), start(b, c, i % 2 ? BK2 : BK)]);
    assert.equal(x.address, y.address); assert.equal(x.session.address, y.session.address); assert.deepEqual(b.keys(), ['', `#copy|${x.address}`]); assert.equal(older(b), x.address);
  }
  // (the first one could not keep a copy: the second does not add one for a village it did not start)
  BK.forgetBrowserKeyHandle(); BK2.forgetBrowserKeyHandle(); const b = browser({ refuse: v => v?.key?.id === 1 }), c = cryptography(), [x, y] = await Promise.all([start(b, c), start(b, c, BK2)]);
  assert.equal(x.address, y.address); assert.equal(b.keys().length, 2);
});

test('the page closed after any step: the next one finds the village, and either its copy or the word what became of its file', async () => {
  const steps = [async s => { s.A = (await start(s.b, s.c)).address; }, async s => { await s.R.fileChecked(SCOPE, s.A); }, async s => { const f = await s.R.pairOf(inner(60), addressOf(60)); await s.R.openVillage(SCOPE, addressOf(60), { was: { address: s.A, bad: false }, seen: { p: 1 }, pair: f }); },
    async s => { await s.R.openVillage(SCOPE, s.A, { was: { address: addressOf(60), bad: false } }); }];
  for (const [what, how, writes] of [['a copy', {}, 4], ['no copy kept', { refuse: v => v?.key?.extractable === true }, 4], ['a copy that came back wrong', { garble: v => (v?.key?.extractable ? { ...v, key: {} } : v) }, 5]]) {
    let last = 0;
    for (let n = 0; n <= writes + 1; n++) {
      BK.forgetBrowserKeyHandle(); const c = cryptography(), b = browser({ ...how, closeAfter: n }), s = { b, c, R: recovery(b, c) }; let done = false;
      const all = (async () => { for (const f of steps) await f(s); done = true; })(); for (let i = 0; i < 600 && !done; i++) await new Promise(r => setImmediate(r));
      last = b.count.writes; b.closeAfter = Infinity; if (done) await all;
      const k = await load(b, c), R = recovery(b, c); if (n === 0) { assert.equal(k, null); continue; }
      assert.equal(older(b), k.address, `${what} ${n}`); const at = await R.villages(SCOPE); assert.deepEqual(at.open, { address: k.address, bad: false });
      for (const a of [k.address, ...at.also.map(x => x.address)]) assert.notEqual((await R.fileState(SCOPE, a)).state, 'before', `${what}, closed after ${n}: ${a}`);
    }
    assert.ok(last <= writes, `${what}: ${last}`);
  }
});

test('the file of a village is its own key; it opens the same village elsewhere; and no byte of the key stays behind', async () => {
  const { c, A, R, b } = await begun(), bytes = await file(R, A);
  assert.ok(new TextDecoder().decode(bytes).includes(`village ${A}`)); const other = browser(), R2 = recovery(other, c), f = await readRecovery(bytes.slice());
  assert.deepEqual(f.key, inner(b.at(SCOPE).own.publicKey.id)); const pair = await R2.pairOf(f.key, f.village); assert.ok(zeros(f.key));
  assert.deepEqual([pair.privateKey.extractable, pair.privateKey.usages, pair.address], [false, ['sign'], A]); assert.ok(c.seen.length >= 2 && c.seen.every(zeros), 'what the browser gave out and took in is overwritten');
  assert.equal(await R2.openVillage(SCOPE, A, { was: null, pair }), true); assert.deepEqual(other.keys(), ['', '#also', `#file|${A}`]); assert.equal(older(other), A);
  const k = await load(other, c); assert.equal(k.address, A); assert.notEqual(k.session.address, b.at(SCOPE).play.address, 'an order key of its own'); assert.equal((await R2.fileState(SCOPE, A)).state, 'came');
  // the key of another village, a damaged one, an address that is none: nothing
  for (const [key, a] of [[inner(3), addressOf(4)], [new Uint8Array(32), A], [inner(3), 'short'], [inner(3), encode(new Uint8Array(31).fill(9))]]) { assert.equal(await R2.pairOf(key, a), null); assert.ok(zeros(key)); }
  const no = cryptography({ off: ['importKey'] }), key = inner(3); await assert.rejects(recovery(other, no).pairOf(key, addressOf(3)), /NotSupported/); assert.ok(zeros(key));
});

test('a file is written only from a copy that is this village\'s key', async () => {
  const { b, R, A } = await begun(), at = `${SCOPE}#copy|${A}`, was = b.at(at);
  for (const bad of [{ ...was, key: { ...was.key, id: 55 } }, { ...was, key: null }, { ...was, key: b.at(SCOPE).play.privateKey }]) { b.stores.get('wallets').set(at, bad); assert.equal(await R.copyBytes(SCOPE, A), null); }
  b.stores.get('wallets').set(at, was); assert.equal((await R.copyBytes(SCOPE, A)).length, 32); assert.equal(await R.copyBytes(SCOPE, addressOf(9)), null);
});

test('once the file was read back the copy goes, and the word stays; a second tab that checks it as well changes nothing', async () => {
  const { b, R, A } = await begun(); assert.equal((await R.fileState(SCOPE, A)).state, 'copy');
  assert.equal(await R.fileChecked(SCOPE, addressOf(9)), false); assert.deepEqual(b.keys(), ['', `#copy|${A}`]);
  const writes = b.count.writes; assert.equal(await R.fileChecked(SCOPE, A), true); assert.equal(b.count.writes, writes + 1); assert.deepEqual(b.keys(), ['', `#file|${A}`]);
  const f = await R.fileState(SCOPE, A); assert.equal(f.state, 'checked'); assert.ok(Date.now() - f.at < 60_000); assert.equal(await R.fileChecked(SCOPE, A), false); assert.equal((await R.fileState(SCOPE, A)).at, f.at);
  assert.equal(older(b), A); b.stores.get('wallets').delete(`${SCOPE}#file|${A}`); assert.equal((await R.fileState(SCOPE, A)).state, 'before', 'a village from before this feature');
});

test('two villages in one browser: the one that was open is put aside whole, with its own copy; each file is its own village\'s; the way back changes nothing', async () => {
  const { b, c, R, A } = await begun(), a = b.at(SCOPE), B = addressOf(60), seen = { p: -3, q: 7, site: 2, nation: 1 };
  assert.equal(await R.openVillage(SCOPE, B, { was: { address: A, bad: false }, seen, pair: await R.pairOf(inner(60), B) }), true);
  assert.equal(older(b), B); assert.deepEqual(await R.villages(SCOPE), { open: { address: B, bad: false }, also: [{ address: A, seen }] }); assert.ok(b.keys().includes(`#copy|${A}`));
  assert.deepEqual((await readRecovery(await file(R, A))).village, A); assert.equal(await R.copyBytes(SCOPE, B), null, 'B has no copy here, and never gets A\'s');
  assert.equal((await load(b, c)).address, B); const bRecord = b.at(SCOPE);
  assert.equal(await R.openVillage(SCOPE, A, { was: { address: B, bad: false } }), true); const back = b.at(SCOPE); assert.deepEqual([back.own, back.play], [a.own, a.play], 'the same order key too: the world still knows it');
  assert.deepEqual((await R.villages(SCOPE)).also.map(x => x.address), [B]); assert.equal(await R.fileChecked(SCOPE, A), true); assert.equal((await R.fileState(SCOPE, B)).state, 'came');
  // B's file again: B is here already, put aside, and is opened as it was, not made anew
  assert.equal(await R.openVillage(SCOPE, B, { was: { address: A, bad: false }, pair: await R.pairOf(inner(60), B) }), true); assert.equal(b.at(SCOPE).play, bRecord.play); assert.deepEqual((await R.villages(SCOPE)).also.map(x => x.address), [A]);
  // a third one: nobody is lost, the last one put aside comes first
  assert.equal(await R.openVillage(SCOPE, addressOf(61), { was: { address: B, bad: false }, pair: await R.pairOf(inner(61), addressOf(61)) }), true); assert.deepEqual((await R.villages(SCOPE)).also.map(x => x.address), [B, A]);
});

test('a village is opened only from where the player saw the browser: another tab opened another one meanwhile, or none is there', async () => {
  const { b, R, A } = await begun(), B = addressOf(60), pair = await R.pairOf(inner(60), B), before = b.keys();
  for (const was of [null, { address: B, bad: false }, { address: null, bad: true }]) assert.equal(await R.openVillage(SCOPE, B, { was, pair }), false, JSON.stringify(was));
  assert.equal(await R.openVillage(SCOPE, A, { was: { address: A, bad: false }, pair }), false, 'open already'); assert.equal(await R.openVillage(SCOPE, B, { was: { address: A, bad: false } }), false, 'not here');
  assert.deepEqual(b.keys(), before); assert.equal(older(b), A); const e = browser(), E = recovery(e, cryptography()); assert.equal(await E.openVillage(SCOPE, B, { was: { address: A, bad: false }, pair }), false); assert.deepEqual(e.keys(), []);
  assert.deepEqual(await E.villages(SCOPE), { open: null, also: [] });
});

test('a record that is none of this page\'s never blocks a good file, and is kept as it was; a list of a newer page is left alone', async () => {
  const { b, c, R, A } = await begun(), B = addressOf(60), good = b.at(SCOPE), pair = await R.pairOf(inner(60), B);
  for (const bad of [{ schema: 'other' }, { ...good, own: { ...good.own, address: B } }, { ...good, play: null }, { ...good, own: { ...good.own, privateKey: { ...good.own.privateKey, extractable: true } } }]) {
    b.stores.get('wallets').clear(); b.stores.get('wallets').set(SCOPE, bad); await assert.rejects(load(b, c), e => e.code === 'StoredKeyInvalid');
    const { open } = await R.villages(SCOPE); assert.deepEqual(open, { address: bad.own?.address ?? null, bad: true }); assert.equal(await R.openVillage(SCOPE, B, { was: open, pair }), true);
    assert.equal(older(b), B); const aside = b.keys().filter(k => k.startsWith('#bad|')); assert.equal(aside.length, 1); assert.equal(b.at(SCOPE + aside[0]), bad); assert.deepEqual((await R.villages(SCOPE)).also, []);
  }
  b.stores.get('wallets').clear(); b.stores.get('wallets').set(SCOPE, good); const newer = { schema: 'frontier-browser-also-v2', list: 5 }; b.stores.get('wallets').set(`${SCOPE}#also`, newer);
  await assert.rejects(R.villages(SCOPE), e => e.code === 'RecoveryNewer'); await assert.rejects(R.openVillage(SCOPE, B, { was: { address: A, bad: false }, pair })); assert.equal(b.at(`${SCOPE}#also`), newer); assert.equal(older(b), A);
});
