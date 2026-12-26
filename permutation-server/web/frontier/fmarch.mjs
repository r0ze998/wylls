// The march: composer model, the send flow and the tracker (contract §5.11,
// §8.3, §9.1, §9.4; web design §7.6–§7.7). Pure functions over decoded
// accounts plus one orchestrated flow (`sendMarch`) whose every step is
// injected, so the node tests drive it without a browser.
//
// Composer: destination (P, Q, tile) → a path from the WASM planner (≤ 32
// steps, ≤ 4 provinces; the program re-checks it at Reveal) → the arrival
// bell in [max(depart + min_lead, earliest), depart + max_lead] → stance →
// retreat ratio from a list with "never" = 0 (I-27) → one of the **three
// tip presets** (tip_min, ⌈1.5 tip_min⌉, 2 tip_min: the relay sponsors no
// other, and there is no zero tip, I-08/I-51) → costs.
//
// Send: seal (worker, self-audit, T(arrive) from the season clock) → the
// marchbook entry saved **before** anything is signed (a march is not sent
// when this browser cannot keep its record) → Depart signed by the session
// key → relay → on chain. A refusal is final (the entry is marked failed
// and may be re-sealed); a lost answer keeps the entry and the tracker
// reconciles it with the Holding's transit records.
import { encodePath, pack, unpack, validate, STANCES, RETREAT_MAX_BPS, MAX_PATH_STEPS, PROVINCE_TILES } from './seal.mjs';
import { MAX_PATH_PROVINCES } from './fcaravan.mjs';
import { minTipLamports, tipPresets, tipPriorityMilli, departEscrow } from '../sdk/frontier/fees.mjs';
import * as book from './marchbook.mjs';
import { tileHex, hexDistance } from './fgeo.mjs';
import { planBounded } from './froute-bounded.mjs';
import { isFinal } from './fland.mjs';
import { earliestArrivalBell } from './fpacing.mjs';
import { againPart } from './fagain.mjs';

// ------------------------------------------------------------------ rules the composer pre-checks
/**
 * Rules constants the composer and the host panel use to explain a refusal
 * before sending (the program decides). Each is pinned against its Rust
 * definition by web-frontier-march.test.mjs: host.rs `STAMINA_CAP`,
 * travel.rs `MARCH_STAMINA_BASE`/`MARCH_STAMINA_PER_HEX`, the MilliTroops
 * scale (`MILLI`), host.rs `MIN_HOST_TROOPS`.
 */
export const RULES = Object.freeze({ STAMINA_CAP: 120, MARCH_STAMINA_BASE: 10, MARCH_STAMINA_PER_HEX: 2, MILLI: 1000, MIN_HOST_TROOPS: 100 });
/** Depart charges the stamina of a 32-step march whatever the sealed path (I-32): travel::march_stamina(32). */
export const DEPART_STAMINA_PROGRAM = RULES.MARCH_STAMINA_BASE + RULES.MARCH_STAMINA_PER_HEX * MAX_PATH_STEPS;
/** The departure's stamina this page's world charges — the program's, except in the walletless demo's war mode
 *  (solo-war-p2, owner Q-SW1-5 (a)): its goal record's `war.rules.departStamina`, set by setDepartStamina. A live
 *  binding: every module that imports it reads the world's number. */
export let DEPART_STAMINA = DEPART_STAMINA_PROGRAM;
/** (solo-war-p2) The world's departure stamina (a whole number 1..STAMINA_CAP; anything else: the program's). → the value now. */
export function setDepartStamina(v) { DEPART_STAMINA = Number.isInteger(v) && v >= 1 && v <= RULES.STAMINA_CAP ? v : DEPART_STAMINA_PROGRAM; return DEPART_STAMINA; }
/** Troops of an entry (MilliTroops) as whole troops, rounded down. */
export const troopsOf = milli => Math.floor(Number(milli) / RULES.MILLI);
/** Stamina of an entry at bell b (+1 per bell, capped): host.rs `Stamina::at`. */
export const staminaAt = (entry, b) => (b <= entry.staminaBell ? entry.staminaValue : Math.min(RULES.STAMINA_CAP, entry.staminaValue + (b - entry.staminaBell)));
/**
 * (fix-loop22, LP22-4) The stamina a march arrives with, as the chain counts it: Depart charges DEPART_STAMINA (the
 * longest path's, I-32 — the route is sealed, so never the planned route's cost) when it settles on the departure's
 * effective turn (host.rs `effective_bell` = the departure turn + 1, `settle` Spend: min(120, s + 1) − 74 stored there),
 * then the road refills it +1 a turn up to the arrival turn (frontier-abi clash_model.rs `arrival_stamina`; the same
 * arithmetic as hud/marchcard.mjs readyAgain). The forecast subtracted the planned route's cost from the stamina at the
 * arrival turn — 33 for a host of 75 marching 18 tiles, where the chain read 5 —, so it never saw the host arrive
 * exhausted (under ENGAGE_STAMINA, clash.rs `attacker_exhausted`) and said "holds the field 8/8" for a march that
 * retreated (loop-play22 keep march, 300 → 227). `departBell`: the turn the march is sent in (null: two turns before the
 * arrival, the least lead).
 */
export function arrivalStamina(h, departBell, arriveBell) {
  const b = Number.isInteger(departBell) ? departBell : arriveBell - 2;
  const spent = Math.max(0, staminaAt(h, b + 1) - DEPART_STAMINA);
  return Math.min(RULES.STAMINA_CAP, spent + Math.max(0, arriveBell - (b + 1)));
}

/** Stamina under which an arriving host fights exhausted (host.rs ENGAGE_STAMINA; clash.rs `attacker_exhausted`). */
export const ENGAGE_STAMINA = 20;

// ------------------------------------------------------------------ choices
/** The retreat list (§7.6, I-27): never = 0; otherwise withdraw if the frozen defenders exceed ratio × mine. */
export const RETREAT_CHOICES = Object.freeze([
  Object.freeze({ id: 'never', bps: 0 }),
  Object.freeze({ id: 'x2', bps: 20_000 }),
  Object.freeze({ id: 'x1.5', bps: 15_000 }),
  Object.freeze({ id: 'x1', bps: 10_000 }),
  Object.freeze({ id: 'x0.5', bps: 5_000 }),
  Object.freeze({ id: 'custom', bps: null }),
]);

/** retreat_bps of a choice (`custom` takes a ratio such as 1.25), or null when invalid. */
export function retreatBps(choice, ratio) {
  const c = RETREAT_CHOICES.find(x => x.id === choice);
  if (!c) return null;
  if (c.bps !== null) return c.bps;
  const r = Number(ratio);
  if (!Number.isFinite(r)) return null;
  const bps = Math.round(r * 10_000);
  return bps >= 1 && bps <= RETREAT_MAX_BPS ? bps : null;
}

/** The season's minimum tip (lamports, BigInt): §10.1 from the Season's own fields. */
export const seasonTipMin = season => minTipLamports(season.minRevealPriorityMilli, season.revealCuLimit, season.revealLoadedLimit);

/**
 * The three tip presets the composer offers (§9.4): `[{id, lamports,
 * priorityMilli}]` — Standard (tip_min), Decisive (⌈1.5 tip_min⌉), Maximum
 * (2 tip_min). No zero tip and no custom tip: the relay would refuse either.
 */
export function tipOptions(season) {
  const ids = ['standard', 'decisive', 'maximum'];
  return tipPresets(seasonTipMin(season)).map((lamports, i) => ({ id: ids[i], lamports, priorityMilli: tipPriorityMilli(lamports, season.revealCuLimit, season.revealLoadedLimit) }));
}

/** `{tip, marchFee, sealBond, total}` (BigInt lamports; moved from the sponsor into the Holding's escrow at Depart). */
export function marchCosts(season, tip) {
  return { tip: BigInt(tip), marchFee: BigInt(season.marchFee), sealBond: BigInt(season.sealBond), total: departEscrow({ MARCH_FEE: season.marchFee, SEAL_BOND: season.sealBond }, tip) };
}

/** The arrival bells a march departing at `departBell` may name: `{min, max}` (min also ≥ the planner's earliest bell). */
export function arrivalWindow(season, departBell, earliest = null) {
  const min = Math.max(departBell + Number(season.minLead), earliest ?? 0);
  return { min, max: departBell + Number(season.maxLead) };
}

// ------------------------------------------------------------------ the holding's transits
/** The first free transit record (state 0), or null. `left`: those that marches took since this holding was read (leftSlots below): named only when it shows no other. */
export const freeTransitSlot = (holding, left = []) => {
  const free = holding.transit.flatMap((t, i) => (t.state === 0 ? [i] : []));
  return free.find(i => !left.includes(i)) ?? free[0] ?? null;
};
/**
 * The transit records of this village that its OTHER armies took with marches of this browser whose arrival turn is not over, by its own book.
 * (launch-lane3 2026-12-26: a second army sent within seconds of the first named the record the first had just taken — the holding is read
 * again 1.5 s after a march has landed, from a herald that is a moment behind the chain — and was refused, `TransitState`. The same army is
 * not among them: a second press for it is the same march still, which the book refuses as already sent.)
 */
const leftSlots = (entries, m) => entries.filter(e => e.state !== 'failed' && e.arriveBell >= m.nowBell && e.holding === m.holdingAddress && e.host !== String(BigInt(m.host.id))).map(e => e.transitSlot);
/** Whether a host appears in a transit record in state 1–3 (I-44: it cannot Depart, Dissolve or Explore until settled). */
export const hostInTransit = (holding, hostId) => holding.transit.some(t => t.state >= 1 && t.state <= 3 && BigInt(t.hostId) === BigInt(hostId));

// ------------------------------------------------------------------ the path (WASM planner)
/**
 * Ask the kernel for a path from the host's tile to the destination:
 * `{ok, route: {dirs, pathLen, path, secs, hexes, provinces}}` or `{ok: false, code}`.
 * `seeds`: the season's ring seeds `[{ring, seed (hex)}]` (/h/season `rings`).
 * The secs are the unit's pace without the doctrine's travel bias (every
 * M1 doctrine's is ≤ 1.0). The earliest bell also depends on when Depart
 * lands: the page computes it for a departure DEPART_MARGIN_SECS later and
 * recomputes it at send time (sendMarch `earliestAtSend`).
 */
export function planRoute(kernel, { from, to, unit, seeds, blocked = [], closed = null }) {
  if (!kernel) return { ok: false, code: 'NoKernel' };
  const start = tileHex(from.p, from.q, from.tile), dest = tileHex(to.p, to.q, to.tile);
  if (!start || !dest) return { ok: false, code: 'BadTile' };
  // (fix-loop34, loop-play34 BREAK-1: the route goes AROUND land without a Province — the program reads every province
  //  of the path at Reveal and refuses an absent one — instead of through it, then being taken back with RouteNotOpen
  //  while the keep list called the keep reachable. Every page planner passes the same `closed` (map/world.mjs closedPlaceOf))
  if (typeof closed === 'function') blocked = [...blocked, ...closedRouteHexes(from, to, closed)];
  const r = kernel.call('plan_path', { start, dest, unit, blocked, seeds });
  if (!r.ok) return { ok: false, code: 'PlannerRefused', reason: r.reason ?? null };
  // (the kernel's planner checks the province limit only after choosing the fastest route: when that route crosses a
  //  fifth province or runs past 32 steps it answers none, though a slower legal one may exist — the bounded search
  //  keeps the limits in its state and its answer is checked by the kernel's own path_cost: froute-bounded.mjs)
  if (!r.value || r.value.provinces.length > MAX_PATH_PROVINCES || r.value.dirs.length > MAX_PATH_STEPS) {
    const b = planBounded(kernel, { from, to, unit, seeds, blocked });
    if (b.ok) return b;
    // (the search's budget spent: not known either way — never said as "no route")
    if (b.code === 'PlannerBudget') return { ok: false, code: 'PlannerBudget' };
    return { ok: false, code: r.value ? 'Path' : 'NoPath' };
  }
  return { ok: true, route: r.value };
}

/**
 * (fix-loop34) The tiles of every province a route from `from` to `to` could cross (within MAX_PATH_PROVINCES of both:
 * a route enters at most that many provinces) that `closed(p, q)` says has no Province, as planner hexes `{q, r}`.
 * The origin's and the destination's own provinces are never added (the card refuses a closed destination itself).
 */
export function closedRouteHexes(from, to, closed) {
  const out = [], R = MAX_PATH_PROVINCES;
  for (let dp = -R; dp <= R; dp++) for (let dq = -R; dq <= R; dq++) {
    const p = from.p + dp, q = from.q + dq;
    if (hexDistance(from.p, from.q, p, q) > R || hexDistance(to.p, to.q, p, q) > R) continue;
    if ((p === from.p && q === from.q) || (p === to.p && q === to.q)) continue;
    let shut = false;
    try { shut = !!closed(p, q); } catch { shut = false; }
    if (!shut) continue;
    for (let t = 0; t < PROVINCE_TILES; t++) { const h = tileHex(p, q, t); if (h) out.push({ q: h.q, r: h.r }); }
  }
  return out;
}

/**
 * Seconds the page adds to "now" when it computes the earliest arrival bell
 * (wave-3 review, W3-F): the program uses the Depart's own landing time, so
 * an earliest bell computed at compose time goes stale if the send is
 * delayed or lands a few seconds later across a bell boundary. The composer
 * and the send both assume a departure this much later.
 */
export const DEPART_MARGIN_SECS = 90;
/**
 * The margin on a clock that runs `rate` game seconds a second (1: the chain's own clock, where it is
 * DEPART_MARGIN_SECS). What the margin covers is the player's own time (sealing, signing, the relay, the landing),
 * and on a fast clock — a sample world — 90 game seconds are less of it than that takes (1.2 s when a turn lasts
 * 8 s): an order sealed for the earliest turn the card named reached the world after the toll and was refused there.
 * So the margin is never under DEPART_MARGIN_WALL seconds of the player's time, and never over half a turn.
 */
export const DEPART_MARGIN_WALL = 2;
export const departMargin = (rate = 1) => Math.min(300, Math.max(DEPART_MARGIN_SECS, DEPART_MARGIN_WALL * (Number.isFinite(Number(rate)) && Number(rate) > 1 ? Number(rate) : 1)));

/**
 * The earliest arrival bell of a route departing at chain time `departTs` (kernel), or null without a kernel.
 * `lead`: the Season's minimum arrival lead (fpacing.mjs `minLeadOf`; 2 when absent — every world before the pacing
 * bytes, where the wasm kernel answers as before). A world with lead 1 (world4-pacing-impl, Q-PM2-3) takes the same
 * arithmetic with its own lead (`earliestArrivalBell`), which the kernel module does not carry.
 */
export function earliestBell(kernel, { genesisTs, departTs, secs, lead = 2 }) {
  if (!kernel) return null;
  if (Number(lead) === 1) return earliestArrivalBell(genesisTs, departTs, secs, 1);
  const r = kernel.call('earliest_arrival_bell', { genesis_ts: genesisTs, depart_ts: Math.floor(departTs), secs });
  return r.ok ? r.value : null;
}

// ------------------------------------------------------------------ the check before sealing
/**
 * Everything the composer can check before it seals (the program checks it
 * all again): `m = {season, nowBell, resolvedNext, holding, host (Entry),
 * dest {p, q, tile}, route, earliest, arriveBell, stance, retreat: {choice,
 * ratio}, tip}` → `[code, …]` (empty = ready to seal). Codes are program
 * error names where the program has one.
 */
export function checkMarch(m) {
  const out = [];
  const add = c => { if (!out.includes(c)) out.push(c); };
  if (!m.holding || !isFinal(m.holding, m.province ?? null, m.now ?? 0, m.nowBell)) add('NotFinal');
  if (m.resolvedNext === null || m.resolvedNext === undefined || m.resolvedNext + 1 < m.nowBell) add('NotResident');
  const h = m.host;
  if (!h || h.state !== 1) add('HostBusy');
  else {
    if (h.pendOp !== 0) add('HostBusy');
    if (m.holding && hostInTransit(m.holding, h.id)) add('HostInTransit');
    if (m.nowBell < h.readyBell || staminaAt(h, m.nowBell) < DEPART_STAMINA) add('Cooldown');
  }
  if (m.holding && freeTransitSlot(m.holding) === null) add('TransitState');
  if (!m.dest || !(m.dest.tile >= 0 && m.dest.tile < PROVINCE_TILES)) add('NoDestination');
  // (B14, loop-play3: the program's Reveal needs the destination's Province; a march sealed for a place without one was
  //  accepted and never revealed. `destOpen` false: the page knows the place is not open land; unknown is not refused)
  else if (m.destOpen === false) add('DestinationNotOpen');
  // (2026-12-26, playtest problem 11: the program's Reveal refuses a march that ends on another nation's shielded village, and
  //  any march on one while the host's own village is shielded: the host comes home with half its troops, and nobody had
  //  said a word. `destShielded`: screens/march.mjs destShieldedOf; not known is not refused)
  else if (m.destShielded === 'theirs') add('Shielded');
  else if (m.destShielded === 'own') add('OwnShielded');
  if (!m.route) add('NoPath');
  else if (m.route.dirs.length < 1 || m.route.dirs.length > MAX_PATH_STEPS || m.route.provinces.length > MAX_PATH_PROVINCES) add('Path');
  const w = arrivalWindow(m.season, m.nowBell, m.earliest);
  if (!Number.isInteger(m.arriveBell) || m.arriveBell < w.min || m.arriveBell > w.max) add('ArrivalBell');
  // (fix-lp70, Q-LP70-1 (a): the sample world lets one arrival of a citizen into a province in a turn — screens/march.mjs
  //  arrivalTaken; refused here, before the seal, so the second host is never sealed to be routed)
  else if (m.arrivalTaken === true) add('ArrivalTaken');
  if (!(m.stance >= 0 && m.stance < STANCES.length)) add('Stance');
  if (retreatBps(m.retreat?.choice, m.retreat?.ratio) === null) add('Retreat');
  const presets = tipOptions(m.season).map(o => o.lamports);
  let tip = null;
  try { tip = BigInt(m.tip); } catch { tip = null; }
  if (tip === null || tip === 0n || tip < presets[0]) add('TipTooLow');
  else if (!presets.includes(tip)) add('TipNotPreset');
  return out;
}

/** The 37-byte plaintext of a checked march (validated as the program will). Throws on an invalid one. */
export function plaintextOf(m) {
  const p = encodePath(m.route.dirs);
  if (!p) throw new Error('path');
  const plain = pack({ version: 1, hostId: BigInt(m.host.id), arriveBell: m.arriveBell, destP: m.dest.p, destQ: m.dest.q, destTile: m.dest.tile,
    stance: m.stance, retreatBps: retreatBps(m.retreat.choice, m.retreat.ratio), pathLen: p.pathLen, path: p.path });
  const why = validate(unpack(plain), BigInt(m.host.id), m.arriveBell);
  if (why) throw new Error(`plaintext: ${why}`);
  return plain;
}

// ------------------------------------------------------------------ the send flow
export const SEND_STEPS = Object.freeze(['sealing', 'saved', 'sent', 'onChain']);

/**
 * Seal, save, sign, send, confirm. `m` as checkMarch plus `holdingAddress`,
 * `holdingKey {p, q, site}`; `deps`:
 *   seal(req) → sealMarch result; clock; publicKey (the season's beacon key);
 *   storage, bookKey; submit(req) → fplay.submit; track(sig) → fplay.track;
 *   accounts (fplay.accountsFor('Depart', …)); session (the signing key);
 *   onStep(step, detail); earliestAtSend() → the earliest arrival bell for a
 *   departure now + DEPART_MARGIN_SECS (null: unknown), checked again here
 * → `{ok, step, code?, signature?, entry}`. Never rejects.
 */
export async function sendMarch(m, deps) {
  const step = (s, d) => { try { deps.onStep?.(s, d); } catch { /* the UI's problem */ } };
  // The earliest bell again, for a departure at "now + margin" (the compose-time one may be stale).
  let fresh = null;
  try { fresh = (await deps.earliestAtSend?.()) ?? null; } catch { fresh = null; }
  if (fresh !== null && fresh > (m.earliest ?? 0)) m = { ...m, earliest: fresh };
  const problems = checkMarch(m);
  if (problems.length) return { ok: false, step: 'check', code: problems[0], problems, earliest: m.earliest ?? null };
  let plain;
  try { plain = plaintextOf(m); } catch (e) { return { ok: false, step: 'check', code: 'BadPlaintext', error: e.message }; }
  const transitSlot = freeTransitSlot(m.holding, leftSlots(book.loadBook(deps.storage, deps.bookKey), m));
  step('sealing');
  let s;
  try {
    s = await deps.seal({ plain, clock: deps.clock, publicKey: deps.publicKey, hostId: BigInt(m.host.id), arriveBell: m.arriveBell });
  } catch (e) {
    s = { ok: false, code: e?.code ?? 'SealFailed', error: String(e?.message ?? e) };
  }
  if (!s?.ok) return { ok: false, step: 'sealing', code: s?.code ?? 'SealFailed', error: s?.error };
  // The record first: a lost answer must never lose a sealed order (§9.1).
  let entry = book.entryOf({ host: BigInt(m.host.id), transitSlot, departBell: m.nowBell, arriveBell: m.arriveBell, holding: m.holdingAddress,
    plain, salt: s.salt, commit: s.commit, sealRoot: s.sealRoot, ctHash: s.ctHash, seal: s.seal, round: s.round, tip: BigInt(m.tip),
    route: m.route ?? null, origin: m.province && Number.isInteger(m.host?.tile) ? { p: m.province.p, q: m.province.q, tile: m.host.tile } : null });
  let current;
  try { current = book.addSealed(book.loadBook(deps.storage, deps.bookKey), entry); } catch (e) { return { ok: false, step: 'saved', code: 'AlreadySent', error: e.message }; }
  if (!book.saveBook(deps.storage, deps.bookKey, current)) return { ok: false, step: 'saved', code: 'NotSaved' };
  step('saved', entry);
  const save = patch => {
    current = book.mark(book.loadBook(deps.storage, deps.bookKey), entry, patch);
    book.saveBook(deps.storage, deps.bookKey, current);
    entry = current.find(e => book.sameEntry(e, entry)) ?? entry;
  };
  const r = await deps.submit({ name: 'Depart', accounts: deps.accounts, signer: { session: deps.session },
    fields: { host_id: BigInt(m.host.id), commit: s.commit, seal: s.seal, arrive_bell: m.arriveBell, tip: BigInt(m.tip), transit_slot: transitSlot } });
  if (!r.ok) {
    // Refused before sending (or by the relay): nothing is on chain; the entry may be re-sealed.
    // A lost answer ('network') may still land: the entry stays 'sealed' and reconciles later.
    if (r.code !== 'network') save({ state: 'failed', failure: r.code });
    return { ok: false, step: 'sent', code: r.code, error: r.error, ...(Number.isInteger(r.programCode) ? { programCode: r.programCode } : {}), ...againPart(r), ...(r.retry === false ? { retry: false } : {}), entry };
  }
  save({ state: 'sent', signature: r.signature });
  step('sent', r);
  const t = await deps.track(r.signature);
  if (!t.ok) {
    if (t.state === 'failed' || t.state === 'expired') save({ state: 'failed', failure: t.code });
    return { ok: false, step: 'onChain', code: t.code, programCode: t.programCode, signature: r.signature, entry };
  }
  save({ state: 'landed' });
  step('onChain', t);
  return { ok: true, step: 'onChain', signature: r.signature, slot: t.slot, entry };
}

// ------------------------------------------------------------------ a send across a turn rollover
/**
 * The two refusals of a Depart that a turn rollover between composing and
 * sending causes, by the program's error names (frontier-abi error.rs; proc
 * host.rs `depart`), with their numbers for an answer that carries only
 * `programCode`:
 *   ArrivalBell (31)  `arrive_bell` is outside [b + 2, b + 72] of the bell b the Depart lands in
 *                     (checkMarch says the same once the page's turn or earliest arrival moved)
 *   NotResident (26)  the origin province is not resolved through b − 2 yet (`resident_ok`)
 * Anything else is not transient: a lost answer (`network`, `Unconfirmed`) may still land and is never sent again.
 */
export const TRANSIENT_DEPART = Object.freeze({ ArrivalBell: 31, NotResident: 26 });
/** 'ArrivalBell' | 'NotResident' when a failed sendMarch answer is one of the rollover refusals, else null. */
export function transientMarchFailure(r) {
  if (!r || r.ok) return null;
  if (Object.hasOwn(TRANSIENT_DEPART, r.code ?? '')) return r.code;
  if (r.code === 'TransactionFailed' || r.code === 'SimulationFailed' || r.code === undefined || r.code === null)
    return Object.keys(TRANSIENT_DEPART).find(k => TRANSIENT_DEPART[k] === r.programCode) ?? null;
  return null;
}

/** A march is sent at most this many times, no new attempt later than RETRY_WINDOW_MS after the first refusal, RETRY_WAIT_MS apart. */
export const MARCH_ATTEMPTS = 3, RETRY_WINDOW_MS = 20_000, RETRY_WAIT_MS = 3_000;

/**
 * sendMarch, sent again when the turn rolled over under it (transientMarchFailure): the
 * earliest arrival is computed again, the arrival turn moves to the new window's first turn
 * unless the chosen one is still inside it (a later turn the player picked is kept), and the
 * march is sealed again (a seal is bound to its arrival turn). The route does not depend on
 * the turn, so it is not planned again. Destination, host, stance, retreat rule and tip are
 * never touched. Extra `deps`:
 *   refresh() → `{nowBell, now, resolvedNext, province}` read again (the origin province's envelope)
 *   nudge()   ask the keeper to catch the origin province up (NotResident only)
 *   wait(ms), nowMs() (tests), onRetry({attempt, kind, arriveBell, from, earliest})
 * → sendMarch's answer plus `{attempts, arriveBell, arriveFrom}`. Never rejects.
 */
export async function sendMarchRetrying(m, deps) {
  const wait = deps.wait ?? (ms => new Promise(res => setTimeout(res, ms)));
  const clock = deps.nowMs ?? (() => Date.now());
  const arriveFrom = m.arriveBell;
  let deadline = null;
  for (let attempt = 1; ; attempt++) {
    const r = await sendMarch(m, deps);
    const out = { ...r, attempts: attempt, arriveBell: m.arriveBell, arriveFrom };
    const kind = transientMarchFailure(r);
    if (r.ok || !kind) return out;
    deadline ??= clock() + RETRY_WINDOW_MS;
    if (attempt >= MARCH_ATTEMPTS || clock() >= deadline) return out;
    // an arrival turn that is not behind the window (none chosen, or past its end) is not a rollover: nothing to move
    if (kind === 'ArrivalBell' && (!Number.isInteger(m.arriveBell) || m.arriveBell > arrivalWindow(m.season, m.nowBell).max)) return out;
    if (kind === 'NotResident') { try { await deps.nudge?.(); } catch { /* the keeper catches up on its own too */ } }
    // the facts again; a lagging province is waited for inside the window, not spent as attempts
    for (;;) {
      await wait(RETRY_WAIT_MS);
      let fresh = null;
      try { fresh = await deps.refresh?.(); } catch { fresh = null; }
      if (fresh) m = { ...m, nowBell: fresh.nowBell ?? m.nowBell, now: fresh.now ?? m.now, resolvedNext: fresh.resolvedNext ?? m.resolvedNext, province: fresh.province ?? m.province };
      const lags = m.resolvedNext === null || m.resolvedNext === undefined || m.resolvedNext + 1 < m.nowBell;
      if (!lags || clock() + RETRY_WAIT_MS >= deadline) break;
    }
    let earliest = null;
    try { earliest = (await deps.earliestAtSend?.()) ?? null; } catch { earliest = null; }
    earliest = Math.max(earliest ?? 0, r.earliest ?? 0, m.earliest ?? 0) || null;
    const arriveBell = Math.max(m.arriveBell, arrivalWindow(m.season, m.nowBell, earliest).min);
    m = { ...m, earliest, arriveBell };
    try { deps.onRetry?.({ attempt: attempt + 1, kind, arriveBell, from: arriveFrom, earliest }); } catch { /* the UI's problem */ }
  }
}

// ------------------------------------------------------------------ the tracker
export const TRACKER_STEPS = Object.freeze(['departed', 'arrivalBell', 'anchored', 'revealed', 'resolved', 'settled']);

/**
 * The tracker of one march (§7.6): `{steps: [{id, state: 'done'|'now'|'next'}],
 * locked, route, outcome}`.
 *   entry   the marchbook entry, or null (another device: keepers reveal)
 *   transit the Holding's transit record for it, or null (free/unknown)
 *   nowBell, pipeline (clock.pipeline state of the arrival bell in its
 *   region: 'open'…'resolved'), slotPresent, settled {outcome} (TRANSIT_SETTLED)
 */
export function tracker({ entry = null, transit = null, nowBell, pipeline = null, slotPresent = false, settled = null }) {
  const arrive = transit?.arriveBell ?? entry?.arriveBell ?? null;
  const live = !!transit && transit.state >= 1 && transit.state <= 3;
  const done = {
    departed: live || !!settled || ['landed', 'revealing', 'revealed', 'settled'].includes(entry?.state),
    arrivalBell: arrive !== null && nowBell >= arrive,
    anchored: ['revealing', 'awaitingSeed', 'resolving', 'resolved'].includes(pipeline),
    revealed: slotPresent || entry?.state === 'revealed' || (!!settled && !['Routed', 'BouncedUnranked', 'BadSeal'].includes(settled.outcome)),
    resolved: pipeline === 'resolved' || !!settled,
    settled: !!settled || entry?.state === 'settled',
  };
  let seenNow = false;
  const steps = TRACKER_STEPS.map(id => {
    if (done[id]) return { id, state: 'done' };
    if (!seenNow) { seenNow = true; return { id, state: 'now' }; }
    return { id, state: 'next' };
  });
  // After the close without a slot the march is routed (or was refused a slot) unless a keeper revealed it.
  const closedUnrevealed = ['awaitingSeed', 'resolving', 'resolved'].includes(pipeline) && !done.revealed;
  const route = !entry ? 'keepers' : entry.state === 'revealing' || entry.attempts?.some(a => a.route === 'self') ? 'self' : 'keepers';
  return { steps, locked: live, route, arriveBell: arrive, closedUnrevealed, outcome: settled?.outcome ?? null, hint: book.trackerHint(entry) };
}

// ------------------------------------------------------------------ incoming arrivals (§7.7)
/**
 * Warnings for the viewer's holdings from public departures: for each
 * departure of another faction whose origin could reach one of the
 * holdings by its arrival bell (kernel `reachable`, optimistic: a "no" is
 * certain, a "yes" is only a warning), one line per (holding, bell): `{holding
 * {p, q, site}, bell, hosts, troops}`. `departures`: DEPART records
 * `{host_id, origin_p, origin_q, origin_tile, depart_bell, arrive_bell, dep_mass,
 * faction}`; `holdings`: `[{p, q, site, tile, shieldUntilBell?}]` (the shield bell of the village's site in
 * its Province, when the page holds it). Without a kernel: null
 * (the page says the warnings need the rules module).
 */
export function incomingWarnings({ kernel, departures = [], holdings = [], faction, genesisTs, nowBell, unitOf = () => 0 }) {
  if (!kernel) return null;
  const out = new Map();
  for (const d of departures) {
    if (d.faction === faction || d.arrive_bell < nowBell) continue;
    const origin = tileHex(d.origin_p, d.origin_q, d.origin_tile);
    for (const h of holdings) {
      const dest = tileHex(h.p, h.q, h.tile);
      if (!origin || !dest) continue;
      // a village under its founding shield cannot be marched on: the Reveal of such a march is refused `Shielded`
      // while the site's shield bell is later than the arrival bell (program reveal.rs; M1-CONTRACT 5.11). No
      // warning is raised for a turn the shield still covers.
      if (Number.isInteger(h.shieldUntilBell) && h.shieldUntilBell !== 0xffffffff && h.shieldUntilBell > d.arrive_bell) continue;
      const r = kernel.call('reachable', { origin, dest, genesis_ts: genesisTs, depart_ts: genesisTs + 600 * d.depart_bell, target_bell: d.arrive_bell, unit: unitOf(d) });
      if (!r.ok || !r.value) continue;
      const key = `${h.p},${h.q},${h.site}@${d.arrive_bell}`;
      const w = out.get(key) ?? { holding: { p: h.p, q: h.q, site: h.site }, bell: d.arrive_bell, hosts: 0, troops: 0 };
      w.hosts += 1;
      w.troops += troopsOf(d.dep_mass);
      out.set(key, w);
    }
  }
  return [...out.values()].sort((a, b) => a.bell - b.bell);
}
