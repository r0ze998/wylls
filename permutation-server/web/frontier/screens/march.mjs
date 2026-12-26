// The march composer's model (web design §7.6; contract §5.11, §8.3, §9.4,
// I-08, I-27, I-32): the choices a march offers — the retreat ratio from a
// list whose first choice is "never" (0), exactly the three tip presets (no
// zero tip), the four stances — the march under composition as the rules
// check reads it, and the route's line. The order itself is one document,
// written on the map: hud/marchcard.mjs. On the Marches screen this module
// only says how an order is started, or leads back to the one in progress.
import { activeHolding } from '../fstate.mjs';
import { html } from '../../util.mjs';
import { L, fmtNum } from '../../lang.mjs';
import { STANCES as STANCE_TEXT, unitCount } from '../fi18n.mjs';
import { STANCES } from '../seal.mjs';
import { RETREAT_CHOICES, tipOptions, arrivalWindow, earliestBell, DEPART_MARGIN_SECS, troopsOf } from '../fmarch.mjs';
import { minLeadOf } from '../fpacing.mjs';
import { UNIT_ORDER, holdingByRef, ticketTimes } from '../fland.mjs';
import { bellStart, bellAt, turnTermsOn, turnsFor, warTurnsLeft } from '../clock.mjs';
import { icon } from '../hud/icons.mjs';
import { PLACE, placeNow } from '../map/world.mjs';

/** The planner's answers that mean "no legal route" (fmarch.planRoute): the order card then offers the reach list (hud/marchcard.mjs). */
export const NO_ROUTE = Object.freeze(['NoPath', 'Path', 'PlannerBudget']);

const RETREAT_TEXT = {
  never: () => L`撤退しない`,
  x2: () => L`守り手が自軍の2倍を超えたら撤退`,
  'x1.5': () => L`守り手が自軍の1.5倍を超えたら撤退`,
  x1: () => L`守り手が自軍を超えたら撤退`,
  'x0.5': () => L`守り手が自軍の半分を超えたら撤退`,
  custom: () => L`倍率を指定する`,
};
const TIP_TEXT = { standard: () => L`標準`, decisive: () => L`確実`, maximum: () => L`最大` };

/** The composer's choices as the markup offers them (the tests read these). */

/** The minutes a route takes on foot (rounded up): said once, in the order's line about the arrival turn. */
export const routeMinutes = route => Math.ceil(Number(route?.secs ?? 0) / 60);

/**
 * How far the destination is, in one short line: 「4 マス先」 / "4 tiles away" (singular and plural forms). The
 * minutes of the way are not here: the order says them once, where it explains the arrival turn (UX design 11.13).
 */
export function routeLine(route) {
  const n = route.hexes;
  return n === 1 ? L`1 マス先` : L`${n} マス先`;
}

export function composerChoices(FS) {
  const season = FS.season;
  return {
    retreat: RETREAT_CHOICES.map(c => ({ id: c.id, bps: c.bps, text: RETREAT_TEXT[c.id]() })),
    tips: season ? tipOptions(season).map(o => ({ ...o, text: TIP_TEXT[o.id]() })) : [],
    stances: STANCES.map((s, i) => ({ value: i, id: s, text: STANCE_TEXT[s] })),
  };
}

/**
 * The draft's current arrival choice. An expired choice follows the first
 * reachable turn; a still-valid later choice stays put. Every surface and
 * the sender use this same value. Once sealing starts its timing is fixed.
 */
export function composerArrival(FS) {
  const c = FS.compose;
  if (!c || !FS.season) return null;
  if (c.sending && c.sendingArrival) return c.sendingArrival;
  const now = FS.chain?.now?.() ?? 0;
  const nowBell = FS.clock && FS.chain ? bellAt(FS.clock.genesisTs, now) ?? 0 : FS.nowBell ?? 0;
  const fresh = FS.clock && FS.kernel && c.route ? earliestBell(FS.kernel, {
    lead: minLeadOf(FS.season), genesisTs: FS.clock.genesisTs, departTs: now + DEPART_MARGIN_SECS, secs: c.route.secs,
  }) : null;
  const earliest = fresh ?? c.earliest ?? null;
  const w = arrivalWindow(FS.season, nowBell, earliest);
  return { ...w, value: Math.min(w.max, Math.max(w.min, c.arriveBell ?? w.min)), earliest, nowBell, now };
}

/**
 * B14 (loop-play3): whether the destination is open land (map/world.mjs placeNow): true / false, or undefined while the
 * page cannot tell (no destination, no season record). A march sealed for a place without a Province was accepted and
 * never revealed (the program's Reveal needs it); checkMarch refuses `false` as DestinationNotOpen.
 */
export function destOpenOf(FS, dest) {
  if (!dest || !Number.isInteger(dest.p) || !Number.isInteger(dest.q)) return undefined;
  const where = placeNow(FS, dest.p, dest.q);
  return where === null ? undefined : where === PLACE.open;
}

/**
 * (fix-lp70, owner r0ze 2026-12-07 Q-LP70-1 (a); loop-play70 BREAK-1) Whether another sealed march of the viewer's
 * already arrives in province (p, q) in turn `bell` — the page's own list of marches (FS.marches), `but` the host to
 * leave out. Only in the SAMPLE world (FS.sample: the walletless demo and the screens world): it lets one arrival of a
 * citizen into a province in a turn and refuses a second at its seal's opening (screens/liveworld.mjs `SIMPLER`,
 * QuotaRefused), and the program routes a march nobody revealed: the second host came home with half its troops, and the
 * page said nothing. The program itself ranks a citizen's arrivals and turns the smaller back unhurt: no check there.
 */
export function arrivalTaken(FS, at, bell, but = null) {
  if (!FS?.sample || !at || !Number.isInteger(at.p) || !Number.isInteger(at.q) || !Number.isInteger(bell)) return false;
  return (FS.marches ?? []).some(m => {
    const d = m?.dest ?? null, b = m?.entry?.arriveBell ?? m?.transit?.arriveBell ?? null;
    if (!d || d.p !== at.p || d.q !== at.q || b !== bell || m.facts?.pipeline === 'resolved') return false;
    return String(m.entry?.host ?? m.transit?.hostId ?? '') !== String(but ?? '\u0000');
  });
}
/**
 * The arrival turn to offer instead of a taken one: the first free turn after `bell` inside the window `w` ({min, max}),
 * else the latest free one before it; null when every turn of the window is taken.
 */
export function freeArrival(FS, at, bell, w, but = null) {
  if (!w || !Number.isInteger(bell)) return null;
  for (let b = bell + 1; b <= w.max; b++) if (!arrivalTaken(FS, at, b, but)) return b;
  for (let b = bell - 1; b >= w.min; b--) if (!arrivalTaken(FS, at, b, but)) return b;
  return null;
}

/**
 * (2026-12-26, playtest problem 11) Whether a march of `holding` that arrives at `dest` in turn `bell` would be refused at its
 * seal's opening for a shield (the program's Reveal, reveal.rs; the same in World 4 and in the demo): 'theirs' — the tile is
 * another nation's village and its shield outlasts that turn —, 'own' — the host's own village is still shielded then. Null:
 * neither, or the destination's province is not read. (A village long left alone has no shield of its own there; the
 * departure itself is its owner's action, so it never is that when its seal is opened.)
 */
export function destShieldedOf(FS, dest, holding, bell) {
  const pv = dest ? FS.provinces?.get(`${dest.p},${dest.q}`)?.province : null;
  if (!pv || !holding || !Number.isInteger(bell)) return null;
  const site = [...pv.sites].findIndex((t, i) => i < pv.siteCount && t === dest.tile), m = site < 0 ? null : pv.siteMirror?.[site];
  if (!m || m.state !== 1 || m.faction === holding.faction) return null;
  if (m.shieldUntilBell !== 0xffffffff && m.shieldUntilBell > bell) return 'theirs';
  return FS.clock && Number(holding.shieldUntil) > bellStart(FS.clock.genesisTs, bell) ? 'own' : null;
}

/**
 * (2026-12-26, playtest problem 2) The draft's host as its province has it NOW. The draft keeps the entry it was opened with: a
 * card left open over the turns of that host's own march judged the host by the stamina and the rest it had before it left, its
 * seal could be pressed, and the world refused the departure ("resting or short of stamina"; "not resolved yet" once the host
 * stood in another province). `{host}`: today's numbers for the draft; `{gone: true}`: the host no longer stands where the
 * draft starts, the draft is over; null: nothing to say (no draft, being sent or waiting to be sent, the province not read).
 */
export function draftHostNow(FS, c = FS.compose) {
  const pv = c?.host && c.origin && !c.sending && !c.pending ? FS.provinces?.get(`${c.origin.p},${c.origin.q}`)?.province : null;
  if (!pv) return null;
  const e = pv.entries.find(x => x && x.state >= 1 && x.state <= 3 && String(x.id) === String(c.host.id));
  return !e || e.tile !== c.host.tile ? { gone: true } : { host: { ...e, id: c.host.id, troops: troopsOf(e.troops) } };
}

/** The march under composition as checkMarch reads it. */
export function composerMarch(FS, arrival = composerArrival(FS)) {
  const c = FS.compose ?? {};
  const h = c.holding ? holdingByRef(FS.holdings,c.holding) : activeHolding(FS);
  const origin = c.origin ?? h;
  const env = origin ? FS.provinces?.get(`${origin.p},${origin.q}`) : null;
  const host = c.host ?? null;
  const arriveBell = arrival?.value ?? c.arriveBell ?? null;
  return {
    season: FS.season, nowBell: arrival?.nowBell ?? FS.nowBell ?? 0, resolvedNext: env?.province.resolvedNext ?? null, province: env?.province ?? null, now: arrival?.now ?? FS.chain?.now() ?? 0, holding: h ?? null, host,
    dest: c.dest ?? null, destOpen: destOpenOf(FS, c.dest), destShielded: destShieldedOf(FS, c.dest, h, arriveBell), route: c.route ?? null, earliest: arrival?.earliest ?? c.earliest ?? null, arriveBell,
    stance: c.stance ?? 0, retreat: { choice: c.retreat ?? 'never', ratio: c.ratio ?? null }, tip: c.tip ?? null,
    arrivalTaken: !!host && arrivalTaken(FS, c.dest, arriveBell, host.id),
  };
}

/**
 * A wait the card says, from game seconds. TEST-ONLY capture demo (`FS.localPlay.clockScale`, the launcher's checked word, 10..60):
 * the world's clock runs that many times faster, so 「約 37 分後」 in game minutes came about a minute later on the wall (trial 2,
 * 2026-11-14); there the wait is said in the wall's own time and named the test clock. Every other world: as it was.
 */
export function waitWords(FS, gameSecs) {
  // (Q-LPT-7 (a): in the War, in turns — clock.mjs turn terms. Counted as the dial counts turns when the page has its
  //  clock: the turn the wait ends in minus the turn it is now. verify-lp1215-nits: a result is drawn a little after its
  //  turn begins, and its length rounded up said "Result around turn 13 (in 7 turns)" on turn 7, for the first tenth of
  //  every turn; an arrival, at a turn's start, reads the same either way.)
  if (turnTermsOn()) {
    const now = FS?.chain?.now?.(), g = FS?.clock?.genesisTs;
    const to = Number.isFinite(now) && Number.isFinite(g) ? bellAt(g, now + gameSecs + 1e-6) : null, from = to === null ? null : bellAt(g, now);
    const n = Number.isInteger(to) && Number.isInteger(from) ? Math.max(1, to - from) : turnsFor(gameSecs);
    // (vln-followups, owner Q-VLN-4 (a): a wait longer than the war has left says so in words, not the number)
    const left = warTurnsLeft();
    return left !== null && n > left ? L`この戦争のあと` : L`${fmtNum(n)} ターン後`;
  }
  // (fix-loop22: and a --wide TEST world's stated clock — `FS.localPlay.wideLand.scale`, what app.mjs setTermsPace reads —:
  //  its order card said "in about 15 min" for 15 real seconds at ×60)
  const k = Number.isInteger(FS?.localPlay?.clockScale) ? FS.localPlay.clockScale : FS?.localPlay?.wideLand?.scale;
  if (!(Number.isInteger(k) && k > 1)) return L`約 ${fmtNum(Math.max(1, Math.round(gameSecs / 60)))} 分後`;
  const s = Math.max(1, gameSecs / k);
  return s < 90 ? L`試験の時計で約 ${fmtNum(Math.round(s))} 秒後` : L`試験の時計で約 ${fmtNum(Math.round(s / 60))} 分後`;
}

/**
 * (fix-loop15, LP15-9b) When a march over `route` sent now would arrive, as the order card will say it: `{bell,
 * inSecs}` — the first turn the walk can reach (the kernel's earliest_arrival_bell, with the composer's own departure
 * margin, inside the arrival window) and the game seconds until that turn begins — or null while the page cannot tell
 * (no clock, kernel or world record). A march arrives at the START of its arrival turn, never mid-turn: the walk's own
 * minutes (route.secs) are shorter than the wait, and a row that said them (「約 40 分」) stood beside an order card
 * that said 「約 48 分後」 for the same march.
 */
export function routeArrival(FS, route) {
  if (!FS?.clock || !FS.kernel || !FS.season || !route || !Number.isFinite(route.secs)) return null;
  const now = FS.chain?.now?.();
  if (!Number.isFinite(now)) return null;
  try {
    const earliest = earliestBell(FS.kernel, { lead: minLeadOf(FS.season), genesisTs: FS.clock.genesisTs, departTs: now + DEPART_MARGIN_SECS, secs: route.secs });
    if (!Number.isInteger(earliest)) return null;
    const bell = arrivalWindow(FS.season, bellAt(FS.clock.genesisTs, now) ?? 0, earliest).min;
    return Number.isInteger(bell) ? { bell, inSecs: Math.max(0, bellStart(FS.clock.genesisTs, bell) - now) } : null;
  } catch { return null; }
}

/** Arrival starts a shared turn; resolution follows its end and reveal window. */
export function marchTiming(FS, arriveBell) {
  if (!FS.clock || !Number.isInteger(arriveBell)) return null;
  const now = FS.chain?.now?.() ?? 0;
  const arrivalAt = bellStart(FS.clock.genesisTs, arriveBell);
  const resultAbout = ticketTimes(FS.clock, arriveBell).resultAbout;
  return { arrivalAt, resultAbout, arrivalIn: Math.max(0, arrivalAt - now), resultIn: Math.max(0, resultAbout - now) };
}

/**
 * The Marches screen's line about composing: an order in progress leads
 * back to its document on the map; otherwise how one is started.
 */
export function render(FS) {
  const c = FS.compose;
  if (!c?.host) return '';   // (ui-trim-1217, owner r0ze 2026-12-17: no how-to line while no order is being written)
  return html`<section class="vcard draft-card" aria-labelledby="march-title"><h3 id="march-title">${L`書きかけの命令：${unitCount(UNIT_ORDER[c.host.unit], c.host.troops)}`}</h3>
    <div class="actions"><button type="button" class="btn primary" data-act="sel-open">${icon('seal')}${L`命令を続ける`}</button><button type="button" class="btn quiet" data-act="compose-close">${L`やめる`}</button></div></section>`;
}
