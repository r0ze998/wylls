// Guided first bells (web design §7.11; DESIGN §2.3 with the restated times
// of O-M1-13: first holding about 11–21 minutes after the ticket, first clash
// report about 31–41 minutes after the departure). A pure state machine: its
// inputs are chain facts first — the Citizen and its land stage, the
// Holding's queue, reserve, explore record and transits, the Citizen's
// explore and arrival counters, the marches' pipeline states — and local
// flags only for what the chain cannot know ("seen" the welcome, a practice
// run, a report opened). So it survives a reload and a change of device (the
// seen flags then show again, which costs one tap). Steps never gate play:
// each one can be skipped and the whole card dismissed; the flags live in
// the season's UI preferences (`ps-fui:…`, field `dismissed`, contract §9.1).
//
// Also here: the adjacent-wedge ticket offer (contract §5.9 FileTicket: when
// the own wedge has no open site left, the program accepts sites in the
// adjacent wedges' outermost open ring; integ-W3 deferred item K11).
import { activeHolding } from './fstate.mjs';
import { SCOUT, CITIZEN, freeByWedge, homeWedge, ticketTimes, baseProduction, hostOfHolding, TIER_BONUS_PCT } from './fland.mjs';
import { seasonBase } from './fs1.mjs';
import { territoryEnabled, landClaimOn } from './territory.mjs';
import { ringOf, wedgeOf, provinceIndex } from './fgeo.mjs';
import { troopsOf } from './fmarch.mjs';

/** The steps, in order (design §7.11 table: 1–8). */
export const STEPS = Object.freeze(['welcome', 'join', 'build', 'scout', 'practice', 'march', 'report', 'done']);
/** Instant-home seasons teach the real game; a practice battle is never a prerequisite. */
// (pt-first-battle, owner 2026-11-26 15:48 Q-PT-2 "march first" is the conquest guide's order — screens/conquestguide.mjs
//  CONQUEST_STEPS, the guide of every playable-lane world: devnet and play-local. These two orders belong to worlds no
//  newcomer plays now — program version 2, and the sample world's territory preview — and are left as they were)
export const HOME_STEPS = Object.freeze(['join', 'build', 'scout', 'march', 'report', 'done']);
export const ARRIVAL_STEPS = Object.freeze(['join', 'build', 'train', 'muster', 'march', 'claim', 'done']);
/**
 * (fix-loop32, LP32 BREAK-3; r0ze's demo spec 2026-11-28 item 6 "the existing 6-step guide should point at this goal")
 * The walletless demo's goal world: the sixth step is taking a flag castle, not claiming a tile (the village card still
 * offers "Claim a tile"). The guide stood on 「領土の変化を見る」 for a whole game that was won or lost by castles.
 */
export const GOAL_STEPS = Object.freeze(['join', 'build', 'train', 'muster', 'march', 'castle', 'done']);

/**
 * The walletless demo's flag castles (its world record's `sample.goal.castles`: `[{nation, p, q, tile}]`), or null
 * elsewhere — and in a demo world that does not list them (the six steps are then ARRIVAL_STEPS, as before).
 */
export function demoCastles(FS) {
  const g = FS?.sample?.demo ? FS.sample.goal : null;
  return g?.kind === 'flag-castles' && Array.isArray(g.castles) && g.castles.length ? g.castles : null;
}
/**
 * (owner r0ze 2026-11-30 Q-LP38-1 (a)) The walletless demo's game result once it has one: 'won' | 'lost', else null. The
 * demo's goal card (demo/src/goalhud.mjs) sets `FS.demoEnded` from the goal record; the guide and "Things you can do" then
 * stop advising marches. Orders are not refused: the world goes on and only the advice stops. Null outside the demo.
 */
export function demoEnded(FS) {
  const s = FS?.sample?.demo ? FS.demoEnded?.state : null;
  return s === 'won' || s === 'lost' ? s : null;
}
/**
 * (2026-12-30) Whether the viewer's host `r` stands guard for a win by science: on its own flag castle, while the walletless demo's goal card says that
 * this castle decides it (`FS.demoGuard` {p, q, tile}: demo/src/goalhud.mjs guardPost). The to-do list, the waiting panel and the guide do not call such
 * a host idle: they sent it to other castles, and the count was gone. Only the advice: its own march button stays. False outside the demo.
 */
export function standsGuard(FS, r) {
  const c = FS?.sample?.demo ? FS.demoGuard : null;
  return !!c && !!r && r.p === c.p && r.q === c.q && r.tile === c.tile;
}
/**
 * Whether the viewer's nation holds a flag castle of another nation now (its tile's arrival-control owner): the world
 * record's own `holder` of the castle where it says one (verify-pr327: the page stops reading a castle's province once no
 * host of the viewer's is left there, so a castle lost in the clash that killed the last of them stayed "held" in the
 * page's copy of that province and the step never came back), else the page's reading of the province.
 */
export function holdsRivalCastle(FS, castles = demoCastles(FS)) {
  const me = FS?.citizen?.faction;
  if (!castles || !Number.isInteger(me)) return false;
  const holderOf = c => ('holder' in c ? c.holder : FS.provinces?.get?.(`${c.p},${c.q}`)?.sampleTerritory?.owners?.[c.tile]);
  return castles.some(c => c.nation !== me && holderOf(c) === me);
}
/**
 * (demo-design-batch, owner r0ze 2026-11-29 15:03 Q-LP33-2 "castles first") The flag castles the march card offers under
 * 「近くの行き先」: every castle the viewer's nation does not hold (a rival's, nobody's, and the viewer's own nation's
 * while a rival holds it — it counts for that rival, Q-LP33-1), as `{kind: 'castle', p, q, tile, nation, holder}` in the
 * record's order. [] outside the demo's goal world or before a nation is chosen. Pure.
 * (demo-phone-layout2, owner r0ze 2026-11-30 Q-LP37-5 c: the castles the viewer's nation holds too, `reinforce: true` —
 * a march there adds to its defenders; loop-play37 D-2: on a phone the goal card's "March here" was the only way to
 * reinforce a held castle, and notices lay over it)
 */
export function castleDestinations(FS, castles = demoCastles(FS)) {
  const me = FS?.citizen?.faction;
  if (!castles || !Number.isInteger(me)) return [];
  return castles.map(c => ({ kind: 'castle', p: c.p, q: c.q, tile: c.tile, nation: c.nation, holder: c.holder ?? null, ...(c.holder === me ? { reinforce: true } : {}) }));
}
/**
 * (fix-lp70, owner r0ze 2026-12-07 Q-LP70-2 (a); loop-play70 N-2) The march card's estimate of a flag castle out of sight:
 * the castle at `dest` (the demo's goal record), its holder and the holder's garrison on the castle's tile — read from the
 * castle province's record the way the goal card reads the guard of a castle the player holds (demo/src/goalhud.mjs
 * castleGuards) —, `{castle, holder, troops}` with `troops` null while that record is not held. Null for any other tile,
 * outside the demo, and for a castle the viewer's nation holds (a march there reinforces it). Only the garrison is said:
 * other hosts that may stand on the tile are not known here, so the forecast made from it is an estimate. Pure.
 */
export function castleEstimate(FS, dest) {
  const castles = demoCastles(FS), me = FS?.citizen?.faction;
  if (!castles || !dest || !Number.isInteger(me)) return null;
  const c = castles.find(x => x.p === dest.p && x.q === dest.q && x.tile === dest.tile);
  if (!c) return null;
  const holder = Number.isInteger(c.holder) ? c.holder : null;
  if (holder === me) return null;
  const prov = FS.provinces?.get?.(`${c.p},${c.q}`)?.province ?? null;
  if (!prov || !Array.isArray(prov.entries)) return { castle: c, holder, troops: null };
  const troops = holder === null ? 0 : prov.entries.filter(e => e && e.state === 1 && e.tile === c.tile && e.faction === holder).reduce((a, e) => a + troopsOf(e.troops), 0);
  return { castle: c, holder, troops };
}
/**
 * The castle province as the estimate counts it: on the castle's tile only the holder's garrison stands (every other
 * host there — unseen — is left out); the rest of the record as it is. A new object; the record is not changed. Pure.
 */
export function castleEstimateProvince(prov, est) {
  if (!prov || !est?.castle) return prov;
  const tile = est.castle.tile, holder = est.holder;
  return { ...prov, entries: (prov.entries ?? []).filter(e => !(e && e.tile === tile && (holder === null || e.faction !== holder))) };
}
/** The castles to take before the ones to reinforce, each part in its own order (Q-LP37-5 c). Pure. */
export const reinforceLast = list => [...list.filter(d => !d.reinforce), ...list.filter(d => d.reinforce)];
/**
 * Whether the castles stand ABOVE the camps in that list: from the guide's castle step on (the step itself, the guide done
 * or put away). Before it — the first march, the camp — they come after the camps (Q-LP32-1 (a): a camp first).
 */
export function castlesFirst(FS) {
  if (!demoCastles(FS)) return false;
  let st;
  try { st = onboardingState(factsOf(FS), FS.ui?.dismissed ?? [], FS.clock ?? null); } catch { return true; }
  return !!st.dismissed || st.current === 'castle' || st.current === 'done';
}
/** Local flags (in ps-fui `dismissed`). */
export const FLAG = Object.freeze({
  dismissed: 'onboarding',
  welcome: 'ob:welcome',
  practice: 'ob:practice',
  report: 'ob:report',
  exploreResult: 'ob:explore-result',
  // (pt-first-battle) this browser checked a real clash and saw 「一致」; it ran the practice battle's recompute to a match
  verified: 'ob:verified',
  practiceMatch: 'ob:practice-match',
  skip: id => `ob:skip:${id}`,
});
/** Minutes the waits take (O-M1-13, web design §6.3): [earliest, latest]. */
export const WAIT_MINUTES = Object.freeze({ ticket: [11, 21], explore: [11, 21], report: [31, 41] });

const NO_TICKET = 0xffffffff;
// A preview's capture history is optional external data, unlike decoded host
// accounts. A missing or malformed ID cannot count as this player's capture.
const capturedBy = (change, holding, faction) => {
  if (change?.to !== faction || !['arrival', 'battle'].includes(change?.reason) || change.hostId == null) return false;
  try { return hostOfHolding(change.hostId, holding); } catch { return false; }
};

/**
 * Chain facts for the state machine from the page's store (`FS` shape of
 * controller.mjs): `{citizen, stage, holding, scoutHost, marches}`.
 */
export function factsOf(FS) {
  const holding = activeHolding(FS) ?? null;
  const home = holding ? FS.provinces?.get?.(`${holding.p},${holding.q}`)?.province ?? null : null;
  const scoutHost = !!home && !!holding && (home.entries ?? []).some(e => e.state >= 1 && e.state <= 3 && e.unit === SCOUT && hostOfHolding(e.id, holding));
  const ownCombatHost = !!holding && [...(FS.provinces?.values?.() ?? [])].some(env => (env.province?.entries ?? []).some(e => e.state >= 1 && e.state <= 3 && e.unit < SCOUT && hostOfHolding(e.id, holding)));
  const trainedCombat = ownCombatHost || !!holding && (holding.reserve ?? []).slice(0, SCOUT).some(n => Number(n) >= 100);
  // (demo-claim-1: in a `landClaim` world the step is done by a claimed tile — the viewer's territory summary)
  const claimed = landClaimOn(FS) ? Number(FS.ownLand?.player?.tiles ?? 0) > 0 : territoryEnabled(FS) && (FS.holdings ?? []).some(h => [...(FS.provinces?.values?.() ?? [])].some(env =>
    [...(env.sampleTerritory?.history ?? []), ...(env.sampleTerritory?.changes ?? [])].some(change => capturedBy(change, h, FS.citizen?.faction))));
  const castles = territoryEnabled(FS) ? demoCastles(FS) : null;
  return { arrivalControl: territoryEnabled(FS), goalCastles: !!castles, castle: !!castles && holdsRivalCastle(FS, castles), trainedCombat, ownCombatHost, claimed, citizen: FS.citizen ?? null, stage: FS.land?.stage ?? (FS.citizen ? 'joined' : 'none'), holding, scoutHost, marches: FS.marches ?? [], programVersion: Number(FS.season?.programVersion ?? 1), now: FS.chain?.now?.() ?? 0 };
}

/**
 * A Holding has queued or finished a building: its queue holds an item, or
 * it produces more than its tier's base (a founded Hamlet already produces
 * the base: W6-D found the step ticked before any build).
 */
export function hasBuilt(h, now = 0) {
  if (!h) return false;
  // Lazy settlement may still leave the completed effect in the decoded queue.
  if ((h.queue ?? []).some(x => x && x.kind === 1 && Number(x.doneAt) > 0 && Number(x.doneAt) <= now)) return true;
  // (fix-lp83, loop-play83 LP83-5: the program clears FLAG_INTRO_BUILD_AVAILABLE — Holding flags bit 2 — when the first
  // building is queued (permutation-frontier proc/holding.rs); while it is still set nothing was ever built, whatever the
  // production says. An Aster village by a lake makes Food 41/h at join — over the Hamlet's base 40 — and the guide read
  // that as its first building: "Guide 2/6 Choose troops to train" over the card's "Choose your first building")
  if ((Number(h.flags ?? 0) & 2) !== 0) return false;
  // (on S1 the ore base is the village's terrain ore, fs1.mjs seasonBase: a village on hills makes more ore than the
  // tier's base before it builds anything; while the terrain is not known its ore says nothing either way)
  const tier = Number(h.tier ?? 0), base = seasonBase(baseProduction(tier), h, { bonusPct: TIER_BONUS_PCT[tier] ?? 0 });
  return (h.production ?? []).some((x, r) => base[r] !== null && BigInt(x) > (base[r] ?? 0n));
}
/** A Holding has Scouts trained or mustered. */
export const hasScouts = (h, scoutHost = false) => scoutHost || (!!h && Number(h.reserve?.[SCOUT] ?? 0) > 0);
/** An exploration was sent (the Citizen counts it; a pending one sits in the Holding). */
export const hasExplored = (c, h) => (!!c && Number(c.explores) > 0) || (!!h && h.explore?.state > 0);
/** A march left (Depart counts it in the Citizen; its transit sits in the Holding). */
export const hasMarched = (c, h) => (!!c && Number(c.arrivals) > 0) || (!!h && (h.transit ?? []).some(t => t.state >= 1));

/**
 * The card's state: `{steps: [{id, status: 'done'|'skipped'|'current'|'todo',
 * wait?}], current (id or null), dismissed, complete}`.
 * `facts = {citizen, stage, holding, scoutHost, marches}`; `flags` = the
 * `dismissed` list of ps-fui (strings); `clock` (seasonClock) for the waits.
 */
export function onboardingState(facts, flags = [], clock = null) {
  const f = new Set(flags);
  const c = facts.citizen, h = facts.holding;
  const stage = facts.stage ?? 'none';
  const instant = facts.programVersion >= 2 || facts.arrivalControl;
  const stepIds = facts.arrivalControl ? (facts.goalCastles ? GOAL_STEPS : ARRIVAL_STEPS) : instant ? HOME_STEPS : STEPS;
  const resolved = (facts.marches ?? []).some(m => m.facts?.pipeline === 'resolved');
  const done = {
    welcome: f.has(FLAG.welcome) || !!c,
    join: stage === 'provisional' || stage === 'final',
    build: hasBuilt(h, facts.now ?? 0) || (!instant && !!h?.queue?.some(x => Number(x?.doneAt) > 0)),
    scout: instant ? Number(c?.explores ?? 0) > 0 && !h?.explore?.state && f.has(FLAG.exploreResult) : hasExplored(c, h),
    practice: f.has(FLAG.practice),
    train: !!facts.trainedCombat || hasMarched(c, h),
    muster: !!facts.ownCombatHost || hasMarched(c, h),
    claim: !!facts.claimed,
    // (a flag castle of another nation held by the viewer's nation now: lost again, the step is the guide's step again)
    castle: !!facts.castle,
    march: hasMarched(c, h),
    report: f.has(FLAG.report),
  };
  const steps = [];
  let current = null;
  for (const id of stepIds.slice(0, -1)) {
    const status = done[id] ? 'done' : f.has(FLAG.skip(id)) ? 'skipped' : current === null ? 'current' : 'todo';
    if (status === 'current') current = id;
    steps.push({ id, status, wait: waitOf(id, { stage, citizen: c, holding: h, marches: facts.marches ?? [], resolved, clock }) });
  }
  const complete = current === null;
  steps.push({ id: 'done', status: complete ? 'current' : 'todo', wait: null });
  return { steps, current: complete ? 'done' : current, dismissed: f.has(FLAG.dismissed), complete };
}

/** What a step is waiting for, if anything: `{kind, at?, minutes}` (the card shows the expected time). */
function waitOf(id, { stage, citizen, holding, marches, resolved, clock }) {
  if (id === 'join' && stage === 'ticket' && citizen && citizen.ticketBell !== NO_TICKET) {
    const t = clock ? ticketTimes(clock, citizen.ticketBell) : null;
    return { kind: 'ticket', at: t?.resultAbout ?? null, minutes: WAIT_MINUTES.ticket };
  }
  if (id === 'scout' && holding?.explore?.state > 0) return { kind: 'explore', at: null, minutes: WAIT_MINUTES.explore };
  if (id === 'report') {
    const m = marches.find(x => x.facts?.pipeline && x.facts.pipeline !== 'resolved');
    if (m && !resolved) return { kind: 'report', pipeline: m.facts.pipeline, at: null, minutes: WAIT_MINUTES.report };
  }
  return null;
}

/** The flags list after one change (`add` or remove), as ps-fui stores it (≤ 64 strings). */
export function withFlag(flags, flag, add = true) {
  const set = new Set(flags ?? []);
  if (add) set.add(flag); else set.delete(flag);
  return [...set].slice(-64);
}

/** Flags after "show the guide again": the card and every skipped step return (seen flags stay). */
export const restoreFlags = flags => (flags ?? []).filter(x => x !== FLAG.dismissed && !x.startsWith('ob:skip:'));

/** The report the card offers at step 7: the first march of the viewer whose clash is resolved (`{p, q, bell}`), or null. */
export function reportOffer(marches) {
  for (const m of marches ?? []) {
    if (m.facts?.pipeline !== 'resolved' || !m.dest) continue;
    const bell = m.entry?.arriveBell ?? m.transit?.arriveBell;
    if (Number.isInteger(bell)) return { p: m.dest.p, q: m.dest.q, bell };
  }
  return null;
}

// ------------------------------------------------------------------ adjacent-wedge tickets (§5.9)
/** The two wedges next to wedge w. */
export const adjacentWedges = w => [(w + 5) % 6, (w + 1) % 6];

/**
 * Where a ticket may go when the home wedge is full: `{full, ring,
 * provinces: [{p, q, ring, wedge, free}]}`. `full` when the ring overviews
 * show no free site left in the faction's wedge (an upper bound: the
 * program decides on its folded counters, and refuses otherwise); then the
 * provinces of the adjacent wedges in the outermost open ring (`ringsOpen
 * − 1`) with a free site, nearest to the home wedge first.
 */
export function overflowProvinces(overviews, faction, ringsOpen) {
  const free = freeByWedge(overviews);
  const w = homeWedge(faction);
  if (!Number.isInteger(w) || free[w] > 0) return { full: false, ring: null, provinces: [] };
  const ring = Math.max(0, Number(ringsOpen) - 1);
  const wedges = adjacentWedges(w);
  const out = [];
  for (const ov of overviews.values()) {
    if (!ov?.provinces || ov.ring !== ring) continue;
    for (const pr of ov.provinces) {
      const pw = wedgeOf(pr.p, pr.q);
      if (!wedges.includes(pw)) continue;
      const n = pr.sites.filter((s, i) => (s === 0 || s === 3) && pr.owners[i] === 7).length;
      if (n > 0 && ringOf(pr.p, pr.q) === ring) out.push({ p: pr.p, q: pr.q, ring, wedge: pw, free: n });
    }
  }
  out.sort((a, b) => b.free - a.free || provinceIndex(a.p, a.q) - provinceIndex(b.p, b.q));
  return { full: true, ring, provinces: out };
}

/** Whether the Citizen has a first holding the onboarding no longer needs to explain (final). */
export const settled = c => !!c && (c.flags & CITIZEN.FIRST_FINAL) !== 0;
