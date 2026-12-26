// THE ENCRYPTED BOOK of sealed marches, one for all tabs of this browser (opened through flocalplay-keystore.mjs
// `openSealedBook`, which loads this file with the first book: a visitor without one never asks for it).
//
// One IndexedDB record holds the whole book. Until 2026-12-26 a tab read it once and then wrote its own copy over it: with
// two tabs open the march of one was gone with the other's next write (launch-lane3, found by its checker). Now every
// write is a MERGE: what another tab wrote since this one last looked is taken in, entry by entry, and the result is put
// only if the record is still the one just read (`swap`, one transaction) — else the same once more. So no tab writes over
// something it has not seen. The record's form is unchanged: `{iv, data}`, a fresh number per write.
const AES = 'AES-GCM', STORE = 'secrets';
const text = new TextEncoder(), untext = new TextDecoder();
const fail = (code, message) => { throw Object.assign(new Error(message), { code }); };
const storedAesKeyOk = k => !!k && typeof k === 'object' && k.type === 'secret' && k.extractable === false && k.algorithm?.name === AES
  && Array.isArray(k.usages) && k.usages.length === 2 && k.usages.includes('encrypt') && k.usages.includes('decrypt');

// ------------------------------------------------------------------ two versions of one list
/** An entry by its seal (the salt is drawn afresh, so no two seals are alike); a boundary departure by its commitment. */
const idOf = e => e?.sealRoot_hex ?? e?.commit ?? JSON.stringify(e);
/** How much is known of a march (marchbook.mjs STATES), for one changed in both tabs. What the chain showed stands above what a tab concluded, and "it never left this browser" — said of a seal no tab seemed to be sending — below a send. */
const RANK = { sealed: 0, sent: 2, landed: 4, revealing: 5, revealed: 6, settled: 7 };
const rank = e => (e?.state === 'failed' ? (e.mismatch ? 8 : e.failure === 'NotSent' ? 1 : 3) : RANK[e?.state] ?? (e?.signature ? 1 : 0));
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
/** One entry changed in both tabs: the one that knows more, with what only the other one knew of the send (its name, when it was posted). */
const richer = (m, t) => { const [hi, lo] = rank(m) >= rank(t) ? [m, t] : [t, m]; return { ...(lo?.posted ? { posted: lo.posted } : {}), ...(lo?.signature ? { signature: lo.signature } : {}), ...hi }; };
/**
 * One list out of two: `mine` (this tab's) and `theirs` (what is kept now), both grown from `base` (what this tab last read
 * or wrote). Changed on one side only: that change — also a send its own tab took back. Changed on both: the one that
 * knows more. On one side only: new there, or let go on the other — and only what never left or is over may be let go.
 */
export function mergeLists(base, mine, theirs) {
  const by = l => new Map(l.map(e => [idOf(e), e])), B = by(base), M = by(mine), T = by(theirs), out = [];
  for (const id of new Set([...T.keys(), ...M.keys()])) {
    const b = B.get(id), m = M.get(id), t = T.get(id);
    if (m && t) out.push(same(m, b) ? t : same(t, b) ? m : richer(m, t));
    else if (!b || !same(m ?? t, b) || !['sealed', 'failed', 'settled'].includes(b.state)) out.push(m ?? t);
  }
  return out;
}
const listOf = s => { try { const v = JSON.parse(s ?? '[]'); return Array.isArray(v) ? v : null; } catch { return null; } };
/** The same for one named text of the book; one that is no list goes by the tab that changed it. (A list is merged also when this tab changed nothing: a page from before this file writes its whole copy, and a march under way that it did not know is put back.) */
function mergeTexts(base, mine, theirs) {
  const l = mine === theirs ? [null] : [base, mine, theirs].map(listOf);
  if (l.every(Boolean)) return JSON.stringify(mergeLists(...l));
  return theirs === undefined || (mine !== undefined && mine !== base) ? mine : theirs;
}

// ------------------------------------------------------------------ the book
/**
 * The book kept under `key` → `{storage, flush}`:
 *   storage  the march book's synchronous shape (`get(k)`, `set(k, v)`): reads come from this tab's memory; every `set` is
 *            kept (encrypted) in order, after the previous one
 *   flush()  once it resolves, every write so far is kept AND what another tab had written by then is in this tab's memory;
 *            rejects with the first failure of any write
 */
export async function openSealedBook(store, key, { subtle = globalThis.crypto?.subtle, random = n => globalThis.crypto.getRandomValues(new Uint8Array(n)) } = {}) {
  const ad = text.encode(key);
  let aes = await store.get(STORE, `${key}#key`);
  if (aes === null || aes === undefined) {
    // extractable = false: the book's key can encrypt and decrypt here, and can never be read or exported
    aes = await subtle.generateKey({ name: AES, length: 256 }, false, ['encrypt', 'decrypt']);
    // (two tabs opened at the same moment: the key kept first is the book's, for both)
    if (!await store.swap(STORE, `${key}#key`, kept => kept === null, aes)) aes = await store.get(STORE, `${key}#key`);
  }
  if (!storedAesKeyOk(aes)) fail('StoredKeyInvalid', 'the kept book key is not one this page made');
  const memory = new Map();
  let base = new Map(), seen = null;   // what is kept, as this tab last read or wrote it: its texts, and the record
  const isSeen = rec => (rec === null || seen === null ? rec === seen : rec.iv instanceof Uint8Array && rec.iv.every((x, i) => x === seen.iv[i]));
  const read = async rec => {
    if (!(rec.iv instanceof Uint8Array) || rec.iv.length !== 12 || !(rec.data instanceof Uint8Array)) fail('StoredBookInvalid', 'the kept march book is not one this page wrote');
    let plain, entries;
    try { plain = untext.decode(await subtle.decrypt({ name: AES, iv: rec.iv, additionalData: ad }, aes, rec.data)); } catch { fail('StoredBookInvalid', 'the kept march book cannot be opened'); }
    try { entries = JSON.parse(plain); } catch { entries = null; }
    if (!Array.isArray(entries) || !entries.every(e => Array.isArray(e) && e.length === 2 && typeof e[0] === 'string' && typeof e[1] === 'string')) fail('StoredBookInvalid', 'the kept march book cannot be read');
    return new Map(entries);
  };
  const sync = async () => {
    for (;;) {
      const rec = await store.get(STORE, key) ?? null;
      if (!isSeen(rec)) {
        // (a record that is gone — the site's data was cleared — says nothing of the marches: this tab writes them again)
        const theirs = rec === null ? new Map() : await read(rec);
        for (const k of rec === null ? [] : new Set([...memory.keys(), ...theirs.keys()])) memory.set(k, mergeTexts(base.get(k), memory.get(k), theirs.get(k)));
        base = theirs; seen = rec;
      }
      if (memory.size === base.size && [...memory].every(([k, v]) => base.get(k) === v)) return;
      const mine = new Map(memory), iv = random(12);
      const next = { iv, data: new Uint8Array(await subtle.encrypt({ name: AES, iv, additionalData: ad }, aes, text.encode(JSON.stringify([...mine])))) };
      if (await store.swap(STORE, key, isSeen, next)) { base = mine; seen = next; return; }
    }
  };
  await sync();
  let chain = Promise.resolve(), failure = null;
  const write = () => (chain = chain.then(sync).catch(e => { failure ??= e; }));
  const storage = Object.freeze({ get: k => (memory.has(k) ? memory.get(k) : null), set: (k, v) => { memory.set(k, String(v)); write(); return true; } });
  return { storage, flush: async () => { await write(); if (failure) throw failure; } };
}
