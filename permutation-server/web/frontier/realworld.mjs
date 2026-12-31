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
 * The operator-paid Join's status on the relay (item 25-1, Q1 b; permutation-gateway routes/relay.mjs, join-sponsor.mjs
 * `publicView`): `GET {relay}/f/sponsor/join` → `{on: false}` or `{on: true, available, requireGuest, firstVillage?:
 * {on, available}}` (available = today's caps still have room).
 */
export const SPONSOR_PATH = '/f/sponsor/join';
/** The browser key's name among the page's keys (fbrowserkey.mjs): the guest entry is its door, so it is not counted or listed as a key app. */
export const BROWSER_KEY_NAME = 'WYLLS browser key';
/**
 * How many key apps the page found that can be used here (`list`: its key list, web/wallet.mjs `list`), the browser key apart; null before the page listed them.
 * (launch-lane7, 2026-12-30: one that cannot, `why`, is not counted: a visitor who had no other was asked to choose a key, saw theirs greyed out, and could not begin)
 */
export const keyAppCount = list => (Array.isArray(list) ? list.filter(w => w?.name !== BROWSER_KEY_NAME && !w?.why).length : null);
/** What this page's own keys are called where the browser keeps the name of the key used last (web/wallet.mjs, fephemeral-wallet.mjs, hud/coopboard-local.mjs): none of them is somebody's app. */
const PAGE_KEY = /^(?:WYLLS browser key|Dev Wallet \(localnet\)|Local Play .*)$/;
/**
 * (launch-lane7, 2026-12-30) WHO USED A KEY APP OF THEIR OWN HERE AND COMES BACK WITHOUT IT, while no other can be used: `{name, why}`; null for everybody else. `last`: the name this browser keeps
 * (web/wallet.mjs lastWalletName). `why`: 'gone' = the page does not find the app, 'net' = it is not on this world's network, 'no' = it cannot be used for another reason.
 * They were offered a newcomer's start: one press gave them a second village, the page opened with that one from then on, and no key led back to the first.
 * (2026-12-31) By the demo's link (`arrival`) that start came also while an app could be used, their own (locked) or another, or came later. There such a person is told of too: `any` true; `why` null: it is their own app that can be used.
 * Without the link they are asked for a key, as before.
 */
export function appBefore(list, last, arrival = null) {
  const can = keyAppCount(list);
  if (!last || PAGE_KEY.test(last) || can === null || (can && arrival?.from !== ARRIVAL_FROM)) return null;
  // (an app may be there twice under one name, once for another chain; web/wallet.mjs `unsupported`, in the page's language: only the network's reason names a network)
  const whys = list.filter(w => w?.name === last).map(w => w.why);
  return { name: last, why: !whys.length ? 'gone' : whys.some(w => !w) ? null : whys.some(w => /solana:/.test(w)) ? 'net' : 'no', ...(can ? { any: true } : {}) };
}
/**
 * (launch-lane7, 2026-12-31) Whether after a refused start `r` (the relay's answer, frontier/fchainio.mjs request) the key has no village for certain: the relay's own "no" before it sends. Not where nobody can say — no answer,
 * one of a server in between, the relay's "not known", the same bytes a second time —, and not where the "no" is that this key has had a start already: there may be a village.
 */
export const nothingLeft = r => r?.ok === false && r.sent !== true && !/^(?:Duplicate|AlreadyProcessed|AlreadyDone|Sponsor(?:Wallet|Guest)Limit)$|AlreadyJoined$/.test(r.code)
  && (/^(?:Sponsor|OperatorLowFunds$)/.test(r.code) || (r.httpStatus >= 400 && r.httpStatus < 500));
/**
 * Whether this page can send the walletless Join at all (p2-w4-guest-join-jp-audit, r0ze 2026-12-24 Q-P2F5-1 (a),
 * Q-P1AO-6): true — the Join's signer is the browser key (fbrowserkey.mjs) and the relay's request is the page's
 * ordinary operator-paid Join (controller.mjs `guest-join`). It is OPEN only on a world whose verified gateway pays the
 * Join AND the first village (`guestEntry`'s `ready`, from fdevnetplay.mjs `sponsoredVillage`) and whose relay says
 * today's caps have room (`sponsorStatus`).
 */
export const GUEST_JOIN_READY = true;

/**
 * `{open, left, code}` from the relay. `request` is fchainio.mjs `request` (method, path) → its answer shape. Any
 * failure (no relay, 404, network, a malformed answer) is "not open": the guest is never sent into a Join that the
 * operator would not pay. Open needs the Join AND the first village paid today (a player without SOL cannot place a
 * village the operator does not pay), and no device proof asked that this page does not send.
 * (launch-lane3, 2026-12-26) While the places are taken, `retryAt` (unix seconds) says when one opens at the latest: the
 * relay's own `retryAt` where it names one, else `resetsAt`, the end of the operator's day; absent when it says neither.
 */
export async function sponsorStatus(request) {
  let r;
  try { r = await request('GET', SPONSOR_PATH); } catch { return { open: false, left: null, code: 'network' }; }
  // (the relay's code is shown on the page as a data attribute only, and only as a plain word)
  // (launch-lane3: `unread`: a server in front of the relay, or the relay itself, could not answer now — a restart: 502
  //  `RelayUnavailable`, 504 `RelayTimeout`, … —: no word on the start. A herald without a relay, `NoRelay`, is closed)
  if (!r || !r.ok) return { open: false, left: null, code: /^[A-Za-z0-9]{1,40}$/.test(String(r?.code ?? '')) ? String(r.code) : 'Unavailable',
    ...((r?.httpStatus === 429 || r?.httpStatus >= 500) && r.code !== 'NoRelay' ? { unread: true } : {}) };
  if (r.on !== true || r.requireGuest === true || r.firstVillage?.on !== true) return { open: false, left: null, code: 'SponsorClosed' };
  const open = r.available === true && r.firstVillage.available === true, at = [r.retryAt, r.resetsAt].find(Number.isSafeInteger);
  return { open, left: null, code: open ? null : 'SponsorCapReached', ...(open || at === undefined ? {} : { retryAt: at }) };
}
/** Whether `s` (sponsorStatus) is no answer of the relay: the read failed, so "can I start?" is not known — not "closed". */
export const sponsorUnread = s => !!s && s.open !== true && (s.unread === true || /^(network|Unavailable|Request\w+)$/.test(s.code ?? ''));
/** After how long the start screen asks again by itself (ms); null: it does not (open, not asked yet, or closed by the operator). */
export const sponsorAgainMs = s => (sponsorUnread(s) ? 30_000 : s?.code === 'SponsorCapReached' ? 300_000 : null);

/**
 * The nation screen's guest entry: shown on the play page of a real world (not the demo, not local play), without a
 * wallet, before joining — to a viewer who arrived from the demo, and (p2-w4-guest-join-jp-audit) to a viewer with no
 * key app that can be used here (`wallets` 0) on a world whose gateway pays the Join and the first village (`sponsored`): there the
 * nation screen offers Start at once instead of a dead end. `sponsor` is sponsorStatus's last answer (null: not asked
 * yet). `walletShown`: the guest pressed "Join with your own key instead". `ready`: this world's Join can be sent
 * without a wallet (GUEST_JOIN_READY and the gateway's sponsorship; tests pass it).
 * `before`: who comes back without their own key app (`appBefore`, until they ask to begin anew) is no newcomer, from the demo either, where a visitor without an app can start or where
 * the gateway has not said yet whether one can (`pending`) → `{show: false, back: before}`.
 * → `{show, nation, open, asking, why, walletShown, arrived, wallets}`, and with it `retryAt` (when a place opens at the
 * latest) or `unread: true` (the relay's word could not be read) where sponsorStatus says so.
 */
export function guestEntry({ arrival = null, mode = 'play', sample = null, localPlay = null, wallet = null, joined = false, sponsor = null, walletShown = false, sponsored = false, wallets = null, before = null, pending = false, ready = GUEST_JOIN_READY && sponsored === true } = {}) {
  const arrived = !!arrival && arrival.from === ARRIVAL_FROM;
  const outside = mode === 'play' && !sample && !localPlay && !wallet && !joined;
  if (outside && before && (ready || pending)) return { show: false, back: before };
  const show = (arrived || (ready && wallets === 0)) && outside;
  if (!show) return { show: false };
  return {
    show: true,
    nation: arrived && isNation(arrival.nation) ? arrival.nation : null,
    asking: ready && sponsor === null,
    open: ready && !!sponsor?.open,
    why: !ready ? 'NotYet' : sponsor && !sponsor.open ? sponsor.code : null,
    walletShown: !!walletShown,
    arrived,
    wallets: Number.isInteger(wallets) ? wallets : null,
    ...(ready && !sponsor?.open && Number.isSafeInteger(sponsor?.retryAt) ? { retryAt: sponsor.retryAt } : {}),
    ...(ready && sponsorUnread(sponsor) ? { unread: true } : {}),
  };
}
