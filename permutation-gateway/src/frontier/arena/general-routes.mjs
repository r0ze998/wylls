// AI General arena, F-D1 (verify-703-delta; owner Q-V703-3 (b) "Generals only read fog-filtered state, the operator
// AI's view"; r0ze 2026-12-18 Q-R703-3 (a) → manager brief fix-703-fd): a General's world proxy is DENY-BY-DEFAULT.
// Only the routes in this table pass, each with an explicit fog rule; every other path — a herald read not named here,
// a new herald route nobody classified yet, a relay route, a page file — is refused 404 `GeneralRouteDenied` and never
// reaches the herald. The test (frontier-arena-general-routes) reads the herald's Rust route table and the launcher's
// relay lists: a route that is neither allowed here nor named in DENIED fails until someone gives it a rule.
//
// The rules (what the proxy does; local-play-launcher.mjs createWorldProxy):
//   public       the world's clock and counters, the same for everyone, no position of anyone: passed;
//   aggregate    the nation-control snapshot and the ring overviews — read UNFOGGED by the operator AI's own target
//                finder (local-play-operator-march.mjs / local-play-goals-digest.mjs read herald.control and
//                herald.overview2), so the General's view is the operator AI's view, not more: passed;
//   own-wallet   `/h/me/<key>`: passed only for the General's own play key; any other key → 404 FoggedOut;
//   sight        a per-province read (`/h/province/P,Q/*`, `/h/keep/P,Q.json`): passed only while P,Q is in the
//                General's sight (fog-sight.mjs, survey level 3), else 404 FoggedOut (no last-known copy);
//   own-relay    the General's own relay's public pins (`/gw/f/local-play/info`): passed;
//   own-order    the relay's action routes (context / prepare / capability / submit / status): the relay is pinned to
//                the General's wallet and only forwards what that wallet signed; the arena caps are in the relay
//                (relay-caps.mjs, F-D2): passed;
//   own-read-in-sight  the relay's two POST reads (`/gw/f/expedition/preview`, `/gw/f/local-play/conquest/orders`):
//                pinned to the General's wallet by the relay, and their ANSWER is read by the proxy: every province
//                named in it ({p, q} anywhere in the JSON) must be in sight, else the whole answer is 404 FoggedOut;
//   own-nation   the nation chat's POSTs: each is signed by the wallet (or carries its signed read token) and the
//                herald answers only that wallet's own nation's channel: passed (the chat SOCKET stays refused, as the
//                herald's diff socket: a proxy cannot fog a live stream).
// Everything a human player's page also reads but a General may not (DENIED below, with why) stays refused on
// purpose: the page masks those on the device after reading them whole; a proxy cannot, so the General's view is
// smaller there, never larger ("a smaller sight, never a larger one").
//
// What stays visible on purpose (the public record a human player also sees): the clock (`/h/season`, `/h/status`),
// which nation holds which province and the ring overviews (`/h/control/*`, `/h/overview2/*` — the operator AI's
// documented exception), and the chat's on/off info. BUILT, NOT LIVE-VERIFIED (a herald stand-in in the tests).

/** One allowed route: `{name, method, re, rule}`; `re` captures P,Q for 'sight' and the key for 'own-wallet'. */
export const GENERAL_ROUTES = Object.freeze([
  { name: 'season', method: 'GET', re: /^\/h\/season$/, rule: 'public' },
  { name: 'status', method: 'GET', re: /^\/h\/status$/, rule: 'public' },
  { name: 'control', method: 'GET', re: /^\/h\/control\/[A-Za-z0-9_.-]+$/, rule: 'aggregate' },
  { name: 'overview2', method: 'GET', re: /^\/h\/overview2\/[0-9]+\/[A-Za-z0-9_.-]+$/, rule: 'aggregate' },
  { name: 'me', method: 'GET', re: /^\/h\/me\/([1-9A-HJ-NP-Za-km-z]{32,44})$/, rule: 'own-wallet' },
  { name: 'province', method: 'GET', re: /^\/h\/province\/(-?[0-9]+),(-?[0-9]+)\/[A-Za-z0-9_.-]+$/, rule: 'sight' },
  { name: 'keep', method: 'GET', re: /^\/h\/keep\/(-?[0-9]+),(-?[0-9]+)\.json$/, rule: 'sight' },
  { name: 'chat-info', method: 'GET', re: /^\/h\/chat\/info$/, rule: 'public' },
  { name: 'relay-info', method: 'GET', re: /^\/gw\/f\/local-play\/info$/, rule: 'own-relay' },
  { name: 'relay-order', method: 'POST', re: /^\/gw\/f\/local-play\/(?:depart|reveal|resident|conquest|act|march)\/(?:context|prepare|capability|submit|status)$/, rule: 'own-order' },
  { name: 'conquest-orders', method: 'POST', re: /^\/gw\/f\/local-play\/conquest\/orders$/, rule: 'own-read-in-sight' },
  { name: 'expedition-preview', method: 'POST', re: /^\/gw\/f\/expedition\/preview$/, rule: 'own-read-in-sight' },
  { name: 'chat-post', method: 'POST', re: /^\/h\/chat\/(?:post|read|report)$/, rule: 'own-nation' },
].map(r => Object.freeze(r)));

/**
 * The herald routes a General may NOT read, each with why (the test holds this list + GENERAL_ROUTES to cover the
 * herald's whole Rust route table). Patterns as the herald writes them.
 */
export const DENIED = Object.freeze({
  '/h/events': 'every record of every province, decoded: no per-province fog possible on a proxy',
  '/h/ws': 'the live diff stream of every province',
  '/h/chat/ws': 'a live stream (the chat POSTs stay open)',
  '/h/world': 'map layout + placement: not read by the operator AI; not needed to act',
  '/h/world/ring/{d}': 'map layout of a ring: not read by the operator AI',
  '/h/world/wide': 'the recorded wide world (every wide province)',
  '/h/world/wide/page': 'every wide province, paged',
  '/h/world/wide/route': 'exact wide captures at any coordinates',
  '/h/world/wide/territory': 'every captured territory tile',
  '/h/world/wide/territory/player/{citizen}': 'any player\'s territory',
  '/h/overview/{ring}/{file}': 'the v1 ring overview (per-province detail); the operator AI reads overview2',
  '/h/roster/{ring}/latest.bin': 'who lives where, every province of a ring',
  '/h/clash/{pq}/{bell}': 'a battle\'s inputs and fighters, any province',
  '/h/bell/{bell}/region/{r}': 'many provinces at once',
  '/h/grants': 'every Grant',
  '/h/wide-index/status': 'the wide index (every wide province)',
  '/h/wide-index/events': 'the wide index (every wide province)',
  '/h/sieges/{file}': 'every siege of a bell',
  '/h/siege/{pqs}/{file}': 'one siege, any province',
  '/h/holding/{file}': 'any village\'s record',
  '/h/conquest/{file}': 'every conquest of a day',
  '/h/standings/{file}': 'standings over every player',
  '/h/call/{file}': 'the conquest call (every province)',
  '/h/season/final.json': 'the final map',
  '/h/status/conquest': 'the conquest fold\'s alarms and counters',
  '/h/caravans.json': 'every caravan',
  '/h/structures.json': 'every structure',
  '/h/nations.json': 'every nation\'s record',
  '/h/chat/admin/reports': 'operator only',
  '/h/chat/admin/delete': 'operator only',
  '/h/chat/admin/dismiss': 'operator only',
  '/h/creation': 'creation records (TEST-ONLY feature)',
  '/h/creation/manifest/{hash}': 'creation records (TEST-ONLY feature)',
  '/h/creation/local-record': 'creation records (TEST-ONLY feature)',
});

/** `(method, path)` → `{name, rule, p?, q?, key?}` or null (refused: deny by default). HEAD is a GET. */
export function generalRoute(method, path) {
  const m = method === 'HEAD' ? 'GET' : method;
  for (const r of GENERAL_ROUTES) {
    if (r.method !== m) continue;
    const x = r.re.exec(path);
    if (!x) continue;
    if (r.rule === 'sight') {
      const p = Number(x[1]), q = Number(x[2]);
      if (!Number.isSafeInteger(p) || !Number.isSafeInteger(q)) return null;
      return { name: r.name, rule: r.rule, p, q };
    }
    if (r.rule === 'own-wallet') return { name: r.name, rule: r.rule, key: x[1] };
    return { name: r.name, rule: r.rule };
  }
  return null;
}

/** Every province named in a JSON answer: each object with integer-like `p` and `q` (numbers or decimal strings). */
export function provincesNamedIn(v, out = [], depth = 0) {
  if (v === null || typeof v !== 'object') return out;
  if (depth > 32) { out.push({ p: NaN, q: NaN }); return out; }   // (too deep to read: not in sight — fail closed)
  if (Array.isArray(v)) { for (const x of v) provincesNamedIn(x, out, depth + 1); return out; }
  if (Object.hasOwn(v, 'p') && Object.hasOwn(v, 'q')) {
    const n = x => (typeof x === 'number' || (typeof x === 'string' && /^-?[0-9]{1,19}$/.test(x))) ? Number(x) : NaN;
    out.push({ p: n(v.p), q: n(v.q) });
  }
  for (const k of Object.keys(v)) provincesNamedIn(v[k], out, depth + 1);
  return out;
}
