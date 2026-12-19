// The bridge from the walletless demo into the real world (item 25 slice 2; r0ze 2026-12-07 14:20, Q1 b: the operator
// pays the Join; Q2 a: no wallet is shown until a payment or prize moment). Pure: no DOM, no storage, no network.
//
// The demo (permutation-gateway/demo) keeps its own guest key as it is. That key is the page's TEST Dev Wallet with a
// FIXED seed (screens/world.mjs DEV_SEED, the same for every guest, in the open source): it identifies nobody and is
// worth nothing, so it never leaves the demo. What the "Join the real world" press carries is two choices the guest
// already made, in the address's fragment (never sent to any server, removed from the address bar on arrival):
//   lang    'ja' | 'en'         the language the guest played in
//   nation  0..5                the nation the guest played (the real page shows it chosen; one press changes it)
// Everything else stays behind: the demo's Dev Wallet seed and name, its in-game key seed, the save (the world's inputs),
// the demo world id, the result, the guest's village or anything of the demo world (NEVER_CARRIED). The real world
// makes its own device key at its own Join (item 25-1 / 25-3), unrelated to the demo's.
//
// The real page reads the fragment once (readArrival) and, on a world where the operator pays the Join (Q1 b), offers a
// Join without a wallet. Until item 25-1's relay endpoint answers (it is not merged: SPONSOR_PATH is this slice's stub of
// it), the guest sees that the walletless Join is not open yet, and a wallet only behind "Join with a wallet instead".

/** The fragment's key and value that mark an arrival from the demo: `#wylls-from=demo&nation=2&lang=en`. */
export const ARRIVAL_KEY = 'wylls-from', ARRIVAL_FROM = 'demo';
/** What the bridge carries (the fragment's other keys), and nothing else. */
export const CARRIED = Object.freeze(['lang', 'nation']);
/** What stays in the demo (documentation and a test's checklist: none of it may appear in a bridge address). */
export const NEVER_CARRIED = Object.freeze(['ps-dev-wallet', 'ps-wallet', 'ps-fsession', 'wylls-demo-save', 'worldId', 'result', 'village']);
const LANGS = new Set(['ja', 'en']);
const NATIONS = 6;
const isNation = n => Number.isInteger(n) && n >= 0 && n < NATIONS;

/**
 * The real world's address, when the demo was given one: an absolute `https:` URL without user name or password, as a
 * string without its fragment. Anything else (empty, http:, javascript:, relative, unparsable) → null: no button.
 */
export function realWorldUrl(live) {
  const s = String(live ?? '').trim();
  if (!/^https:\/\//i.test(s)) return null;
  let u;
  try { u = new URL(s); } catch { return null; }
  if (u.protocol !== 'https:' || u.username || u.password || !u.hostname) return null;
  u.hash = '';
  return u.href;
}

/**
 * The "Join the real world" address: the real world's address with the arrival fragment. `nation` and `lang` are left
 * out when they are not valid (the real page then asks as for anyone). null when there is no real world to go to.
 */
export function bridgeHref(live, { nation = null, lang = null } = {}) {
  const base = realWorldUrl(live);
  if (!base) return null;
  const q = new URLSearchParams();
  q.set(ARRIVAL_KEY, ARRIVAL_FROM);
  if (isNation(nation)) q.set('nation', String(nation));
  if (LANGS.has(lang)) q.set('lang', lang);
  return `${base}#${q.toString()}`;
}

/**
 * An arrival from the demo, read from a fragment (`location.hash`, with or without its `#`):
 * `{from: 'demo', nation: 0..5 | null, lang: 'ja' | 'en' | null}`, or null when the fragment is not one. Strict: an
 * unknown key, a repeated key or a value out of range makes the whole fragment not an arrival (it is then left alone).
 */
export function readArrival(hash) {
  const s = String(hash ?? '').replace(/^#/, '');
  if (!s || s.length > 120) return null;
  let q;
  try { q = new URLSearchParams(s); } catch { return null; }
  const keys = [...q.keys()];
  if (new Set(keys).size !== keys.length) return null;
  if (q.get(ARRIVAL_KEY) !== ARRIVAL_FROM) return null;
  if (keys.some(k => k !== ARRIVAL_KEY && !CARRIED.includes(k))) return null;
  let nation = null, lang = null;
  if (q.has('nation')) {
    const t = q.get('nation');
    if (!/^[0-5]$/.test(t)) return null;
    nation = Number(t);
  }
  if (q.has('lang')) {
    if (!LANGS.has(q.get('lang'))) return null;
    lang = q.get('lang');
  }
  return { from: ARRIVAL_FROM, nation, lang };
}

/** The page's address without the arrival fragment (for history.replaceState: a copied or reloaded address carries nothing). */
export function withoutArrival(href) {
  try { const u = new URL(String(href)); u.hash = ''; return u.href; } catch { return String(href ?? ''); }
}

/**
 * The operator-paid Join's status on the relay (item 25-1, Q1 b). STUB of this slice: item 25-1 is not merged and its
 * endpoint is not fixed yet, so this is the one place to align with it (Q-I25-2-1). Expected answer:
 * `GET {relay}/f/join/sponsor` → `{ok: true, open: boolean, left?: number}` (left = Joins the operator still pays today).
 */
export const SPONSOR_PATH = '/f/join/sponsor';
/**
 * Whether this page can send the walletless Join at all. false in this slice: the Join's signer (the device key, Q2 a)
 * and the relay's request shape come with item 25-1 / 25-3. While false the page does not ask SPONSOR_PATH and the
 * guest entry says the walletless Join is not open yet (the wallet stays one press away).
 */
export const GUEST_JOIN_READY = false;

/**
 * `{open, left, code}` from the relay. `request` is fchainio.mjs `request` (method, path) → its answer shape. Any
 * failure (no relay, 404 because the endpoint does not exist yet, network, a malformed answer) is "not open": the
 * guest is never sent into a Join that the operator would not pay.
 */
export async function sponsorStatus(request) {
  let r;
  try { r = await request('GET', SPONSOR_PATH); } catch { return { open: false, left: null, code: 'network' }; }
  // (the relay's code is shown on the page as a data attribute only, and only as a plain word)
  if (!r || !r.ok) return { open: false, left: null, code: /^[A-Za-z0-9]{1,40}$/.test(String(r?.code ?? '')) ? String(r.code) : 'Unavailable' };
  const left = Number.isInteger(r.left) && r.left >= 0 ? r.left : null;
  const open = r.open === true && left !== 0;
  return { open, left, code: open ? null : (left === 0 ? 'SponsorCapReached' : 'SponsorClosed') };
}

/**
 * The nation screen's guest entry: shown to a viewer who arrived from the demo, on the play page of a real world
 * (not the demo, not local play), without a wallet, before joining. `sponsor` is sponsorStatus's last answer (null:
 * not asked yet). `walletShown`: the guest pressed "Join with a wallet instead".
 * → `{show, nation, open, asking, why, walletShown}`.
 */
export function guestEntry({ arrival = null, mode = 'play', sample = null, localPlay = null, wallet = null, joined = false, sponsor = null, walletShown = false, ready = GUEST_JOIN_READY } = {}) {
  const show = !!arrival && arrival.from === ARRIVAL_FROM && mode === 'play' && !sample && !localPlay && !wallet && !joined;
  if (!show) return { show: false };
  return {
    show: true,
    nation: isNation(arrival.nation) ? arrival.nation : null,
    asking: ready && sponsor === null,
    open: ready && !!sponsor?.open,
    why: !ready ? 'NotYet' : sponsor && !sponsor.open ? sponsor.code : null,
    walletShown: !!walletShown,
  };
}
