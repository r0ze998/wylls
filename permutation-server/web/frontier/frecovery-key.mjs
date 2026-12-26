// THE RECOVERY FILE (復元ファイル): THE KEY IN IT, AND WHAT THIS BROWSER KEEPS OF ITS VILLAGES (launch-lane3, 2026-12-26; r0ze's
// yes of that day to a file). frecovery.mjs is the form of the file, frecovery-ui.mjs what the player sees; this is what lies
// between them and the browser's store of keys (fbrowserkey.mjs, whose own parts are handed to it: `use`).
//
// Beside the record of a world's open village (`<scope>`, its form unchanged, so an older page opens the same village) lie, in the same store,
//   <scope>#copy|<address>   the copy of that village's key that can be exported: from its start until a saved file was read back;
//   <scope>#file|<address>   what became of its file: 'checked', 'came' (this browser got the village from one), 'none' (none could be made; or the world has a prize).
//                            Neither of the two: the village is older than this feature;
//   <scope>#also             the other villages of this browser in this world, both keys locked, with where each was last seen;
//   <scope>#bad|<time>       a record of the open village that is none this page wrote, put aside as it was.
// Every step that changes two of them is ONE transaction, so a page that is closed in between leaves the one state or the
// other; every such step names the open village it was decided for, and does nothing when another tab opened another one meanwhile.
// NO KEY IS EVER DELETED here but the copy, and that one only after its file was read back. A village's order key (`play`) is never in a file and never copied.
//
// THE BYTES of a village's key are in this page's memory at two moments: while its file is written (`copyBytes`) and while
// one is read (`pairOf`). Both hand them on as bytes, never as text, and what held them is filled with zeros.
const HEAD = Uint8Array.of(0x30, 0x2e, 2, 1, 0, 0x30, 5, 6, 3, 0x2b, 0x65, 0x70, 4, 0x22, 4, 0x20);   // an Ed25519 key as PKCS #8: this, then its 32 bytes
const ED25519 = 'Ed25519', ALSO_SCHEMA = 'frontier-browser-also-v1';

let p, subtle;
/** Handed over once (fbrowserkey.mjs RECOVERY_PARTS): `{open, load, generate, fits, recordOf, besideKey, fromBase58, STORE, COPY_SCHEMA, FILE_SCHEMA}`. `crypto`: a test's stand-in. */
export function use(parts, crypto = globalThis.crypto?.subtle) { p = parts; subtle = crypto; }

/** `f(store)` over the browser's store of keys, closed afterwards. */
async function kept(f) { const s = await p.open(); try { return await f(s); } finally { try { s.close(); } catch { /* closed */ } } }
const word = state => ({ schema: p.FILE_SCHEMA, state, at: Date.now() });
/** The list under `#also`. One of a form this page does not know (a newer page's) is left alone: nothing is opened or put aside then. */
const others = v => { if (v === null) return []; if (v.schema !== ALSO_SCHEMA || !Array.isArray(v.list)) throw Object.assign(new Error('a newer page keeps villages here'), { code: 'RecoveryNewer' }); return v.list; };

/** What there is of a file for the village of `address`: `{state: 'copy' (one can be saved) | 'checked' | 'came' | 'none' | 'before' (older than this feature), at}`. */
export const fileState = (scope, address) => kept(async s => {
  const at = w => s.get(p.STORE, p.besideKey(scope, w, address)), c = await at('copy'), f = await at('file');
  return c ? { state: 'copy', at: c.savedAt ?? null } : { state: f?.state ?? 'before', at: f?.at ?? null };
});

/** The 32 bytes of that village's key, out of its copy, which has to sign once and be accepted by the village's own address; null when there is no such copy (another tab had its file checked) or it is not this village's. The caller overwrites them. */
export const copyBytes = (scope, address) => kept(async s => {
  const key = (await s.get(p.STORE, p.besideKey(scope, 'copy', address)))?.key;
  if (!key || !await p.fits(subtle, key, await subtle.importKey('raw', p.fromBase58(address), ED25519, true, ['verify']))) return null;
  const all = new Uint8Array(await subtle.exportKey('pkcs8', key));
  try { return all.length === 48 && HEAD.every((b, i) => all[i] === b) ? all.slice(16) : null; } finally { all.fill(0); }
});

/** The saved file was read back and is this village's: its copy goes and the word comes, in one. → whether there was one to let go. */
export const fileChecked = (scope, address) => {
  const copy = p.besideKey(scope, 'copy', address), file = p.besideKey(scope, 'file', address);
  return kept(s => s.change(p.STORE, [copy], ([c]) => (c ? { [copy]: null, [file]: word('checked') } : null)));
};

/** The key in a file, locked: `{privateKey, publicKey, address}`; null when it is not the key of `address` (it signs once, and that address has to accept it). `key` is overwritten. Throws where the browser knows no such keys. */
export async function pairOf(key, address) {
  const all = new Uint8Array(48);
  try {
    all.set(HEAD); all.set(key, 16);
    const raw = p.fromBase58(address); if (raw.length !== 32) return null;
    const privateKey = await subtle.importKey('pkcs8', all, ED25519, false, ['sign']), publicKey = await subtle.importKey('raw', raw, ED25519, true, ['verify']);
    return await p.fits(subtle, privateKey, publicKey) ? { privateKey, publicKey, address } : null;
  } finally { all.fill(0); key.fill(0); }
}

/**
 * The villages of this browser in this world: `open`: `{address, bad}` or null (`bad`: a record that is none this page wrote; it opens
 * nothing), `also`: `[{address, seen}]`, the last one put aside first.
 */
export const villages = scope => kept(async s => {
  const v = await s.get(p.STORE, scope), good = v !== null && await p.load(s, scope, subtle).then(Boolean, () => false);
  return { open: v === null ? null : { address: v.own?.address ?? null, bad: !good }, also: others(await s.get(p.STORE, `${scope}#also`)).map(x => ({ address: x.own?.address ?? null, seen: x.seen ?? null })).filter(x => x.address).reverse() };
});

/**
 * Another village becomes the open one: the one of a file (`pair`, from `pairOf`; it gets an order key of its own), or one put aside
 * earlier (`address` alone). The one that was open is put aside with `seen` (where it stands: the page's to say, or null). `was`: `villages(scope).open` as the
 * player saw it. → whether it was done; false when another tab opened another village meanwhile, or that one is not here.
 */
export async function openVillage(scope, address, { was, seen = null, pair = null }) {
  const play = pair ? (await p.generate(subtle)).pair : null, also = `${scope}#also`;
  return kept(s => s.change(p.STORE, [scope, also], ([v, w]) => {
    if (v === null ? was !== null : was === null || (v.own?.address ?? null) !== was.address) return null;
    const list = others(w), here = list.find(x => x.own?.address === address), next = here ?? (pair ? { own: pair, play } : null);
    if (!next || (v !== null && !was.bad && was.address === address)) return null;
    const rest = list.filter(x => x !== here), aside = v === null || was.bad ? rest : [...rest, { own: v.own, play: v.play, seen, at: Date.now() }];
    return { [scope]: p.recordOf(next.own, next.play), [also]: { schema: ALSO_SCHEMA, list: aside }, ...(was?.bad ? { [`${scope}#bad|${Date.now()}`]: v } : {}), ...(here ? {} : { [p.besideKey(scope, 'file', address)]: word('came') }) };
  }));
}
