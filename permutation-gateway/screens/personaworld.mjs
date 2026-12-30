// The war's PERSONA AIs in the sample world (solo MVP PR 3; the rules: screens/demopersona.mjs). Attached with the pacts
// (screens/pactworld.mjs attachPacts) and so built into the same lazily fetched file, frontier/demo-pacts.js (?war=1
// only): the classic page's first load carries none of it.
//
// What the world does here, every npc step of the match: it deals the personas (5 of 6, from the world seed), feeds the
// minds (the pact log, the turn's battle losses, castles taken, the alliances standing), finds the nation near a win on
// any of the five paths (demopersona.mjs threatsOf / leaderOf over the goal record — the card's own frac), and then lets
// each AI nation act as its persona: answer offers (1–2 turns later), offer pacts and joint attacks (to the player and
// to each other), say yes or no to extensions, betray inside its window, march — on the castles of the nation near a
// win, on its caravan road, on the marker, on a grudge, to retake its own castle, or (the land-hungry personas) on castles
// it does not hold —, and speak in the twelve set phrases. At T45 (the second council) it holds the EXILE VOTE. The
// periodic castle waves (liveworld goalWave) stay off in war: these marches are the AI's military.
//
// Determinism: every roll is the world's seeded `pick` (no Math.random); the player's acts come only through
// POST /gw/f/sample/pact — a save replays the same match.
import * as PA from './demopact.mjs';
import * as PE from './demopersona.mjs';
import { exileTally } from './demodiplo.mjs';
import { favours } from './demowin.mjs';
import { tileHex, hexDistance } from '../../permutation-server/web/frontier/fgeo.mjs';

const NATIONS = PA.NATIONS, key = (p, q) => `${p},${q}`;

/** The marches' numbers (the war's own; tuned on goal-playtest --war, reports/solo-war-p3.md). */
export const PERSONA_WAR = Object.freeze({
  /** A march's troops at most: base + perTurn × T (the AI's budget grows over the match, as the waves did). */
  marchBase: 100, marchPerTurn: 3,
  /** Troops wanted against a defence: defenders × overBps / 10 000 + overAdd, at least minTroops. */
  overBps: 13_000, overAdd: 40, minTroops: 100,
  /** Persona hosts a nation keeps in the field at most (the rest of its hosts are its village's own). */
  maxHosts: 5,
  /** The first military look (T) and diplomacy looks every `lookEvery` turns. */
  marchFrom: 8, lookEvery: 3,
  /** An AI's joint attack on a leader's castle: arriving this many turns ahead. */
  jointLead: 5,
  /** The marker's holder is contested from this many turns of its hold (an expedition walks there in several marches). */
  markerFrom: 4,
  /** The great work furthest on is blocked on its road from this share (the others are not). */
  roadFrom: 0.85,
  /** (the council) The chance a persona other than the Mediator withholds its vote from a nation it stops. */
  withholdPct: 50,
  /** A marker contest may take this many times a march's budget (the holder's expedition is 300 strong). */
  markerX: 2,
  /** (r0ze 2026-12-27, "as recommended" — early wins, F2) A nation whose own flag castle was taken comes for it with more than
   *  a march's budget: up to `homeTroops` in all for one loss, `homeTroopsLeader` when the taker holds `homeLeader` castles
   *  of others, until turn `homeUntil`. A budget of 124 troops at T8 took back no castle, and nobody answered an early rush. */
  homeTroops: 400, homeTroopsLeader: 600, homeLeader: 3, homeUntil: 45,
  /** (r0ze 2026-12-29: science is won by holding the own flag castle after the announcement, demoscience.mjs announcedOf) An army against
   *  such a castle: `[least, most]`, drawn for each, whatever stands there — the nations come together, one alone need not be enough. (One
   *  number for all let a hundred men more in the castle decide too much: 800 held it against armies of 700 in 22 % of the matches, 900 in 47 %.) */
  scienceTroops: Object.freeze([400, 1_100]),
  /** What an AI nation keeps on its own flag castle from one tech before the announcement on, and the most of it that one march brings. */
  scienceGuard: 1_050, scienceGuardStep: 600,
});

/**
 * `ctx`: the world's (as attachPacts gets it, with `rec` — the goal record now); `PACT`: the pacts' state; `jointMarch`:
 * attachPacts's own (an AI partner of a joint attack marches). → the hooks attachPacts calls.
 */
/** (seat-carve) At most this many orders of one nation a turn wait in the queue (the 13th is refused OrderCap). */
export const ORDER_CAP = 12;

export function attachPersonas(ctx, PACT, { jointMarch, actAs = null }) {
  const { WAR, GOAL, R, hostId, provinces, pick, put } = ctx, { ES, MILLI } = R;
  /** The marches' numbers: PERSONA_WAR, under a measurement's `war.persona` overrides (goal-playtest --war-json). */
  const PW = { ...PERSONA_WAR, ...(WAR.persona && typeof WAR.persona === 'object' ? WAR.persona : {}) };
  const S = { minds: null, personas: null, rep: null, cursor: 0, losses: [], holders: null, intents: [], stop: new Map(), leader: null, said: new Set(),
    exile: { done: false, player: null, result: null }, homeUsed: new Map(), counting: [], hosts: new Map(), contest: new Map(), road: null, seq: new Map(), log: [], threats: null, pot: null, weigh: [] };
  const roll = (n, ...k) => pick(n, 'persona', ...k);
  // (seat-carve, from #745) A rival seat a ruler was brought into (the local bridge, mcp/tab-mcp.mjs): not played by its
  // persona. The set stays empty unless a saved POST {op:'hold'} asked for it, so a match with no bridge is the same match.
  const held = new Set();
  const box = [];
  // (online-match, from #761) An online match's people (ctx.seats(): the same set on every browser; empty in a solo war).
  // `born`: the people the match started with — a person who leaves is still a person at the Mask-Off; `were`: who
  // claimed a held seat ('agent' / 'human'), kept after a release; `exileBy`: a held seat's or a person's exile vote.
  // (#761 also had `resume`/`playerAuto` — the persona taking over "the viewer's" nation — but the viewer differs per
  //  browser, so every browser would have given a different nation to it; a person who leaves is `release`d instead.)
  const were = new Map(), exileBy = new Map();
  let born = null;
  const seatSet = () => (ctx.seats ? ctx.seats() : new Set());
  const isHumanNation = n => { const s = seatSet(); return s.size ? s.has(n) : n === GOAL.player; };
  const ruledHuman = n => (born ? born.has(n) : n === GOAL.player);
  // (a person released on their own browser — a lost link — is the built-in ruler's there too: that page stops playing)
  const isAi = n => n >= 0 && n < NATIONS && !isHumanNation(n) && !held.has(n) && (n !== GOAL.player || (born !== null && !seatSet().has(n)));
  const villageOf = n => ctx.homeOf?.(n) ?? ctx.all().find(H => H.npc && H.faction === n) ?? null;
  const allied = (a, b, bell) => !!PA.pactOf(PACT, a, b, bell);

  /**
   * (D-solo-war-p3-1: PR 1's pace jitter, owner Q-SW1-1 (a), for science) An AI nation that favours science waits its
   * 0..paceJitter turns (liveworld warDelay: the same seeded pick) before it pledges — but its village kept making science
   * meanwhile and pledged the whole stock at the end of the wait, so every science nation still learned at the same turn
   * (Borealis and Ember shared T65 in most matches). Its science made during the wait is dropped, as the other paths'
   * budgets do not grow while they wait (liveworld econStep).
   */
  function scienceWait(b, t, T) {
    if (!(WAR.paceJitter > 0)) return;
    for (const H of ctx.all()) {
      if (!H.npc || !isAi(H.faction) || !favours(H.faction, 'science') || T >= pick(WAR.paceJitter + 1, 'war-pace', H.faction)) continue;
      R.settleTiered(H, Math.floor(t));
      H.stores[R.RES.Science].value = 0;
    }
  }
  /** The deal, once the match has a player and a posting. */
  function init() {
    if (S.minds || GOAL.posted === null) return;
    const skip = seatSet();
    if (skip.size) {
      // (online-match) every person's seat is skipped, the rest dealt in seat order from one seeded shuffle — the same on
      // every browser, whoever is looking (dealPersonas deals around the one viewer)
      const ids = [...PE.PERSONA_IDS];
      for (let i = ids.length - 1; i > 0; i--) { const j = roll(i + 1, 'deal', i + 1); [ids[i], ids[j]] = [ids[j], ids[i]]; }
      S.personas = new Array(NATIONS).fill(null);
      let k = 0;
      for (let n = 0; n < NATIONS; n++) if (!skip.has(n)) S.personas[n] = ids[k++];
      born = new Set(skip);
    } else if (GOAL.player !== null) S.personas = PE.dealPersonas(GOAL.player, k => roll(k, 'deal', k));
    else return;
    S.minds = PE.createMinds(S.personas);
    // (Pot PR 2: each seat's simulated past — fulfilment rate and matches played, PE.PERSONA_REP — drawn once from the seed)
    S.rep = S.personas.map((id, n) => PE.simulatedRep(id, (k, w) => roll(k, 'rep', n, w)));
  }
  const say = (from, to, phrase, b) => { if (phrase !== null && phrase !== undefined) PA.say(PACT, { from, to, phrase, bell: b }); };
  const later = (at, x) => S.intents.push({ at, ...x });

  // ---------------------------------------------------------------- what the world looks like this turn
  /** One pass over the land: every nation's standing troops, the troops on each tile, where each persona host is. */
  function survey() {
    const troops = new Array(NATIONS).fill(0), at = new Map(), where = new Map();
    for (const pv of provinces.values()) for (const e of pv.entries) {
      if (e.state !== ES.ROSTER || e.troops <= 0 || !(e.faction >= 0 && e.faction < NATIONS)) continue;
      const k = Math.floor(e.troops / MILLI);
      troops[e.faction] += k;
      const tk = `${pv.p},${pv.q},${e.tile}`, m = at.get(tk) ?? new Array(NATIONS).fill(0);
      m[e.faction] += k; at.set(tk, m);
      if (S.hosts.has(String(e.id))) where.set(String(e.id), { pv, e });
    }
    for (const id of [...S.hosts.keys()]) if (!where.has(id)) S.hosts.delete(id);
    return { troops, at, where };
  }
  /** The troops standing on a tile that would fight nation n (not its own, not its pact partners'). */
  const foesAt = (W, n, d, b) => (W.at.get(`${d.p},${d.q},${d.tile}`) ?? []).reduce((s, k, f) => s + (f !== n && !allied(n, f, b) ? k : 0), 0);
  const budget = T => PW.marchBase + PW.marchPerTurn * Math.max(0, T);
  const want = foes => Math.max(PW.minTroops, Math.ceil((foes * PW.overBps) / 10_000) + (foes > 0 ? PW.overAdd : 0));

  /**
   * Nation n's own flag castle as `d`, taken from it: what is left of the army it may send for it beside the budget
   * (PERSONA_WAR.homeTroops): `{key, left}`; `left` 0 for any other place and from turn `homeUntil` on.
   */
  function homeArmy(g, n, d, T) {
    const castles = g.castles ?? [], own = castles.find(c => c.nation === n && c.holder !== n && c.p === d.p && c.q === d.q && c.tile === d.tile);
    if (!own || T >= PW.homeUntil) return { key: null, left: 0 };
    const k = `${n}@${own.since}`, taken = castles.filter(c => c.holder === own.holder && c.nation !== c.holder).length;
    return { key: k, left: (taken >= PW.homeLeader ? PW.homeTroopsLeader : PW.homeTroops) - (S.homeUsed.get(k) ?? 0) };
  }

  /** A march of nation n's persona host (an idle one at home, else a new one) on `dest` with `troops`. → the march's answer. */
  function send(W, n, dest, troops, b, t, what) {
    const H = villageOf(n);
    if (!H || !dest) return { ok: false, code: 'NoVillage' };
    const pv = provinces.get(key(H.p, H.q));
    let e = null, id = null;
    for (const [hid, x] of W.where) if (x.e.faction === n && x.pv === pv && x.e.tile === H.tile && !ctx.inTransit(H, x.e.id)) { e = x.e; id = x.e.id; break; }
    // (F2: pikes against a nation with strong troops — liveworld.mjs answerUnit; an idle host at home is armed anew)
    const unit = ctx.answerUnit?.(n, dest, f => allied(n, f, b)) ?? 0;
    if (e) {
      if (e.unit !== unit) { e.unit = unit; pv.rosterEpoch++; }
      if (e.troops < troops * MILLI) { e.troops = troops * MILLI; e.staminaValue = R.STAMINA_CAP; e.staminaBell = b; pv.rosterEpoch++; }
    } else {
      const mine = [...S.hosts.values()].filter(x => x === n).length;
      const roster = pv.entries.filter(x => x.state === ES.ROSTER || x.state === ES.MUSTER_PENDING);
      if (mine >= PW.maxHosts || roster.length >= R.PROVINCE_HOST_CAP || roster.filter(x => x.faction === n).length >= R.FACTION_RESIDENT_CAP || !pv.entries.some(x => x.state === ES.FREE) || !H.transit.some(x => !x)) {
        S.log.push({ kind: 'march', bell: b, nation: n, what, dest, ok: false, code: 'Full' });
        return { ok: false, code: 'Full' };
      }
      const seq = (S.seq.get(n) ?? 0) + 1;
      S.seq.set(n, seq);
      id = hostId({ p: H.p, q: H.q, site: H.site, gen: 0, seq: 1_000 + seq });
      const i = put(pv, { id, faction: n, unit, tile: H.tile, state: ES.ROSTER, troops: troops * MILLI, staminaValue: R.STAMINA_CAP, staminaBell: b, dealtBps: R.dealtBps(n, false), readyBell: b, fromBell: b });
      pv.rosterEpoch++;
      e = pv.entries[i];
      S.hosts.set(String(id), n);
      W.where.set(String(id), { pv, e });
    }
    const r = ctx.scriptMarch(H, id, pv, e, { p: dest.p, q: dest.q, tile: dest.tile }, b, t);
    S.log.push({ kind: 'march', bell: b, nation: n, what, dest: { p: dest.p, q: dest.q, tile: dest.tile }, troops, ok: r.ok, code: r.code ?? null, arrive: r.arrive ?? null });
    return r;
  }

  // ---------------------------------------------------------------- the minds
  /** The pact log since the last look, the turn's losses, the castles taken, a turn of every alliance → the opinions. */
  function feed(g, b) {
    const m = S.minds;
    for (; S.cursor < PACT.log.length; S.cursor++) {
      const x = PACT.log[S.cursor];
      if (x.kind === 'pact' || x.kind === 'gift' || x.kind === 'joint-came' || x.kind === 'joint-missed') PE.opinionEvent(m, x);
      else if (x.kind === 'betray') PE.opinionEvent(m, { kind: 'betray', a: x.a, b: x.b, mark: x.mark });
      // (reactions: the AI betrayed answers; an AI given a gift thanks; a joint attack's offerer says how it went)
      if (x.kind === 'betray' && isAi(x.b)) later(b + PE.replyDelay(roll(2, 'rb', x.bell, x.a, x.b)), { what: 'say', from: x.b, to: x.a, phrase: PE.phraseFor(S.personas[x.b], 'betrayed', roll(100, 'pb', x.bell, x.b)) });
      if (x.kind === 'gift' && isAi(x.b)) later(b + PE.replyDelay(roll(2, 'rg', x.bell, x.a)), { what: 'say', from: x.b, to: x.a, phrase: PE.phraseFor(S.personas[x.b], 'thanks', roll(100, 'pg', x.bell, x.b)) });
      if ((x.kind === 'joint-came' || x.kind === 'joint-missed') && isAi(x.a)) say(x.a, x.b, PE.phraseFor(S.personas[x.a], x.kind === 'joint-came' ? 'came' : 'missed', roll(100, 'pj', x.joint)), b);
    }
    PE.lossTurn(m, S.losses.splice(0));
    const now = (g.castles ?? []).map(c => c.holder);
    if (S.holders) now.forEach((h, i) => {
      const was = S.holders[i];
      if (h === was || !(h >= 0 && h < NATIONS)) return;
      if (was >= 0 && was < NATIONS) {
        PE.opinionEvent(m, { kind: 'castle', from: h, to: was });
        // (an AI that lost a castle asks its allies for help)
        if (isAi(was)) for (const p of PACT.pacts) if (p.kind === 'ally' && b < p.end && (p.a === was || p.b === was)) { say(was, p.a === was ? p.b : p.a, PE.P.help, b); break; }
      }
    });
    S.holders = now;
    for (const p of PACT.pacts) if (p.kind === 'ally' && b < p.end && b > p.from) PE.opinionEvent(m, { kind: 'ally-turn', a: p.a, b: p.b });
  }
  /**
   * The nations near a win and who stops them: every AI rolls its `stopLeader` chance once for each nation at 'near' or
   * 'check' (again when its level rises). `S.leader` = the top one (demopersona leaderOf); `S.stop[n]` = the nations n
   * stops. The marker's holder (held ≥ markerFrom turns) is a target of its own: an expedition takes turns to walk there.
   */
  function coalition(g, b) {
    S.threats = PE.threatsOf(g, b);
    if (S.road === null) S.road = S.threats.filter(t => (t.paths.find(y => y.path === 'economy')?.frac ?? 0) >= PW.roadFrom).sort((a, c) => c.frac - a.frac || a.nation - c.nation)[0]?.nation ?? null;
    const L = PE.leaderOf(S.threats);
    S.leader = L ? { nation: L.nation, level: L.level, path: L.path } : null;
    const x = g.exploration, marker = x?.holder ?? null;
    const hot = S.threats.filter(t => PE.isNear(t.level)).map(t => ({ nation: t.nation, level: t.level }));
    if (marker !== null && (x.held ?? 0) >= PW.markerFrom && !hot.some(t => t.nation === marker)) hot.push({ nation: marker, level: 'marker' });
    for (let n = 0; n < NATIONS; n++) {
      if (!isAi(n)) continue;
      const p = PE.PERSONA[S.personas[n]], was = S.stop.get(n) ?? new Map(), now = new Map();
      for (const h of hot) {
        if (h.nation === n) continue;
        const k = `${h.nation}:${h.level}`;
        const yes = was.has(h.nation) && was.get(h.nation).k === k ? was.get(h.nation).yes : roll(100, 'stop', n, h.nation, h.level, b) < Math.round(p.stopLeader * 100);
        now.set(h.nation, { k, yes });
        // (the Mediator and the Opportunist rally the others, once a nation)
        const said = `${n}>${h.nation}`;
        if (yes && h.level !== 'marker' && (S.personas[n] === 'mediator' || S.personas[n] === 'opportunist') && !S.said.has(said)) { S.said.add(said); say(n, null, PE.P.stop, b); }
      }
      S.stop.set(n, now);
    }
  }
  /** The nations AI n stops now, the top threat first. */
  const stops = n => S.threats ? [...(S.stop.get(n) ?? [])].filter(([, v]) => v.yes).map(([x]) => x).sort((a, c) => (S.threats[c].level === 'check') - (S.threats[a].level === 'check') || S.threats[c].frac - S.threats[a].frac || a - c) : [];
  /** The nation AI n stops first (or null): the one it turns down, votes out and will not extend with. */
  const stopping = n => stops(n).find(x => PE.isNear(S.threats[x].level)) ?? null;
  const strongest = n => PE.strongestOf(S.threats, Array.from({ length: NATIONS }, (_, x) => x).filter(x => x !== n));

  // ---------------------------------------------------------------- answers, extensions, offers, betrayals
  /** AI n's answer to each offer addressed to it, 1–2 turns after it came. */
  function answers(n, b, t, T) {
    for (const o of [...PACT.offers]) {
      if (o.to !== n || b < o.bell + PE.replyDelay(pick(2, 'pact-delay', o.id, o.bell))) continue;
      const id = S.personas[n], L = stopping(n);
      // (Pot PR 3: the share weighed against going alone for the whole prize, with the proposer's SHOWN rate — the masked card's number)
      const P = S.pot, base = { kind: o.kind, opinion: PE.opinionOf(S.minds, n, o.from), roll: roll(2 * PE.ROLL + 1, 'yes', o.id) - PE.ROLL, leader: L, stop: L !== null, from: o.from, strongest: strongest(n), T, share: o.share ?? null };
      const yes = PE.wantsAccept(id, { ...base, rate: P.shown[o.from], pSelf: P.win[n], pFrom: P.win[o.from], pay: P.pay });
      const r = PA.answer(PACT, { id: o.id, by: n, yes, bell: b });
      if (!r.ok) continue;
      // (the measurement: did the pot and the record turn this answer? — the same answer without them)
      if (o.kind === 'ally') S.weigh.push({ what: 'answer', bell: b, nation: n, from: o.from, share: o.share ?? null, yes, flip: yes !== PE.wantsAccept(id, base) });
      say(n, o.from, PE.phraseFor(id, yes ? 'accept' : 'decline', roll(100, 'pa', o.id)), b);
      if (r.joint) jointMarch(r.joint, b, t);
    }
  }
  /** The AI members' answers to the alliances that ask "extend?" this turn. */
  function extensions(asks, b) {
    for (const p of asks) for (const n of [p.a, p.b]) {
      if (!isAi(n)) continue;
      const other = n === p.a ? p.b : p.a, L = stopping(n);
      if (PE.wantsExtend(S.personas[n], { roll: roll(100, 'ext', p.id, n), opinion: PE.opinionOf(S.minds, n, other), partnerIsLeader: L === other, stop: L !== null })) PA.extend(PACT, { id: p.id, by: n, bell: b });
    }
  }
  /** The castle a betrayal (or the leader's fall) would give nation n: the partner's own flag castle when n can take it now. */
  function castleGain(W, g, n, m, b, T) {
    const c = (g.castles ?? []).find(x => x.nation === m && x.holder === m);
    if (!c) return null;
    const foes = (W.at.get(`${c.p},${c.q},${c.tile}`) ?? [])[m] ?? 0;
    return want(foes) <= budget(T) ? c : null;
  }
  /** AI n weighs each pact it has (handoff PR 3's U), betrays at most one a look; the betrayer then marches on the partner's castle. */
  function betrayals(W, g, n, b, t, T) {
    const id = S.personas[n], p = PE.PERSONA[id];
    if (!p || p.betrayBias <= -999 || T >= PACT.lastBell) return;
    for (const pact of PACT.pacts.filter(x => b < x.end && (x.a === n || x.b === n))) {
      const m = pact.a === n ? pact.b : pact.a, L = S.threats[m];
      const c = (p.captureFrom !== null && T >= p.captureFrom) || S.minds.grudge[n].has(m) ? castleGain(W, g, n, m, b, T) : null;
      let gain = c ? 1 : 0;
      if (PE.isNear(L?.level)) gain = Math.max(gain, L.level === 'check' ? 1 : 0.7);
      if (PA.exileLeft(PACT, m, b)) gain = Math.max(gain, 0.5);
      if (p.followStrongest && strongest(n) !== m) gain = Math.max(gain, 0.4);
      // (a partner ahead in the race: the backstabber's "for a win path" — handoff 勝ち筋のために)
      const fr = x => S.threats?.[x]?.frac ?? 0;
      if (fr(m) > fr(n)) gain = Math.max(gain, 0.5);
      const mine = W.troops[n], theirs = W.troops[m], thin = mine + theirs > 0 ? mine / (mine + theirs) : 0;
      // (Pot PR 3: the pot term — a break voids both promises and costs my shown rate)
      const P = S.pot, bp = PE.breakPot(id, { pct: pact.share ?? null, pSelf: P.win[n], pPartner: P.win[m], ratePartner: P.shown[m], pay: P.pay, drop: PE.rateDrop(S.rep[n], P.rows[n]), T, lastBell: PACT.lastBell });
      const U = PE.betrayalU({ gain, thin, opinion: PE.opinionOf(S.minds, n, m), bias: p.betrayBias, pot: bp.pot });
      // (judge-lines, owner Q-JL-2 (b): another nation near a win opens the early window of a persona with `earlyFrom`)
      const near = (S.threats ?? []).some((x, k) => k !== n && PE.isNear(x?.level));
      const wants = PE.wantsBetray(id, { T, U, lastBell: PACT.lastBell, near });
      if (wants !== PE.wantsBetray(id, { T, U: U - bp.pot, lastBell: PACT.lastBell, near })) S.weigh.push({ what: 'break', bell: b, nation: n, partner: m, share: pact.share ?? null, pot: Math.round(bp.pot * 10) / 10, flip: true, broke: wants });
      if (!wants) continue;
      const r = PA.betray(PACT, { id: pact.id, by: n, bell: b });
      if (!r.ok) continue;
      S.log.push({ kind: 'betray', bell: b, nation: n, partner: m, U: Math.round(U), gain, thin: Math.round(thin * 100) / 100, share: pact.share ?? null, pot: Math.round(bp.pot * 10) / 10 });
      if (c) send(W, n, c, Math.min(budget(T), want(foesAt(W, n, c, b))), b, t, 'betray');
      return;
    }
  }
  /** AI n's offer of a look (its `offerAlly` chance), sent 1–2 turns later; while stopping a leader on the castles, a joint attack with an ally. */
  function offers(g, n, b, T) {
    const id = S.personas[n], p = PE.PERSONA[id];
    if (T < PACT.allyFrom || T >= PACT.lastBell || PA.traitorLeft(PACT, n, b)) return;
    const L = stopping(n);
    if (L !== null && PE.isNear(S.threats[L].paths.find(y => y.path === 'territory')?.level)) {
      const ally = PACT.pacts.find(x => x.kind === 'ally' && b < x.end && (x.a === n || x.b === n) && (x.a === n ? x.b : x.a) !== L);
      const target = (g.progress ?? []).find(x => x.nation === L)?.castles?.[0];
      const castle = target ? (g.castles ?? []).find(c => c.p === target.p && c.q === target.q && c.tile === target.tile) : null;
      if (ally && castle && roll(100, 'joint', n, b) < 50) {
        const to = ally.a === n ? ally.b : ally.a;
        const r = PA.offer(PACT, { from: n, to, kind: 'joint', bell: b, castle: castle.nation, arrive: b + PW.jointLead, castles: GOAL.castles.map(c => c.nation) });
        if (r.ok) { say(n, to, PE.phraseFor(id, 'offer-joint', roll(100, 'pj', n, b)), b); return; }
      }
    }
    if (roll(100, 'offer', n, b) >= Math.round(p.offerAlly * 100)) return;
    const open = Array.from({ length: NATIONS }, (_, x) => x).filter(x => x !== n && !PA.pactOf(PACT, n, x, b) && !PA.traitorLeft(PACT, x, b));
    const c = PE.offerChoice(S.minds, n, { open, leader: L, stop: L !== null, strongest: strongest(n), T, jitter: Array.from({ length: NATIONS }, (_, x) => roll(10, 'oj', n, x, b)) });
    if (c) later(b + PE.replyDelay(roll(2, 'od', n, b)) - 1, { what: 'offer', from: n, to: c.to, kind: c.kind });
  }
  /** The intents due: an offer made (with its words), a phrase said. */
  function due(b) {
    for (const x of S.intents.filter(y => y.at <= b)) {
      S.intents.splice(S.intents.indexOf(x), 1);
      if (x.what === 'offer') {
        // (Pot PR 3: the persona's share for this target — its value against going alone for the whole prize, the target's shown rate — three
        //  seeded rolls an offer, demopersona shareOffer)
        const P = S.pot, so = x.kind === 'ally' ? PE.shareOffer(S.personas[x.from], { pSelf: P.win[x.from], pTo: P.win[x.to], rateTo: P.shown[x.to], pay: P.pay, rolls: [0, 1, 2].map(i => roll(101, 'share', x.from, x.to, b, i)) }) : null;
        const share = so ? so.share : null;
        const r = PA.offer(PACT, { from: x.from, to: x.to, kind: x.kind, bell: b, share });
        if (r.ok) say(x.from, x.to, PE.phraseFor(S.personas[x.from], x.kind === 'truce' ? 'offer-truce' : 'offer-ally', roll(100, 'po', r.offer.id)), b);
      } else if (x.what === 'say' && !PACT.ended) say(x.from, x.to, x.phrase, b);
    }
  }

  // ---------------------------------------------------------------- marches
  /** The nations that hold their own flag castle with their science announced: their count runs (demoscience.mjs announcedOf). */
  const counting = g => (g.science?.announced ?? []).filter(x => x.from !== null).map(x => x.nation);
  /** The places AI n would march on now, best first: `[{p, q, tile, what}]`. */
  function targets(g, n, b, T) {
    const out = [], id = S.personas[n], p = PE.PERSONA[id], castles = g.castles ?? [], own = castles.find(c => c.nation === n), sci = g.science;
    const pair = c => c.holder !== null && c.holder !== undefined && c.holder !== n && allied(n, c.holder, b);
    // (its own science one tech short of the announcement, or announced: its own castle comes first)
    if (sci?.rules.holdBells > 0 && sci.known[n] >= sci.rules.need - 1 && own && !pair(own)) out.push({ p: own.p, q: own.q, tile: own.tile, what: own.holder === n ? 'guard-science' : 'retake-science' });
    for (const L of stops(n)) {
      if (allied(n, L, b)) continue;
      const th = S.threats[L], lv = path => th.paths.find(y => y.path === path)?.level ?? null;
      if (lv('territory') === 'check') for (const c of (g.progress ?? []).find(x => x.nation === L)?.castles ?? []) out.push({ p: c.p, q: c.q, tile: c.tile, what: 'stop' });
      // (a caravan road: only the great work that reached roadFrom first in the match — the coalition's one economy
      //  target. A host on every road from 'near' on froze every great work at 75 %; on every road at 'check', the nearer
      //  site always won the race; on the furthest-on road, both sites ended blocked — the blockers stay)
      if (S.road === L) { const r = (g.economy?.roads ?? []).find(x => x.nation === L); if (r && !r.blocked?.length && !S.log.some(x => x.what === 'stop-road' && x.ok && x.arrive >= b && x.dest.p === r.mid.p && x.dest.q === r.mid.q && x.dest.tile === r.mid.tile)) out.push({ ...r.mid, what: 'stop-road' }); }
      const mk = g.exploration?.marker;
      if (mk && g.exploration.holder === L) out.push({ p: mk.p, q: mk.q, tile: mk.tile, what: 'stop-marker' });
      // (science stands on the nation's own flag castle once it is announced, and on nothing before; the council never does: the
      //  coalition stops them with pacts and the exile vote)
      if (counting(g).includes(L)) { const c = castles.find(x => x.nation === L); out.push({ p: c.p, q: c.q, tile: c.tile, what: 'stop-science' }); }
    }
    for (const c of castles) if (S.minds.grudge[n].has(c.holder) && !pair(c)) out.push({ p: c.p, q: c.q, tile: c.tile, what: 'grudge' });
    if (own && own.holder !== n && own.holder !== null && !pair(own)) out.push({ p: own.p, q: own.q, tile: own.tile, what: 'retake' });
    if (p.captureFrom !== null && T >= p.captureFrom) {
      const H = villageOf(n), home = H && tileHex(H.p, H.q, H.tile);
      const d = c => { const h = tileHex(c.p, c.q, c.tile); return home ? hexDistance(h.q, h.r, home.q, home.r) : 0; };
      for (const c of castles.filter(x => x.holder !== n && !pair(x) && x.nation !== n).sort((a, c2) => d(a) - d(c2) || a.nation - c2.nation)) out.push({ p: c.p, q: c.q, tile: c.tile, what: 'capture' });
    }
    return out;
  }
  /** AI n's military look: the first target its budget can take that a march reaches. */
  function march(W, g, n, b, t, T) {
    const seen = new Set();
    for (const d of targets(g, n, b, T)) {
      // (the marker is far — out of one march's reach: an expedition that walks its legs there, the world's own contest
      //  host — liveworld exploreSend, which its exploreStep walks; one in the field a nation)
      if (d.what === 'stop-marker') {
        if (typeof ctx.xs !== 'function' || (S.contest.get(n) ?? -99) > b - 12) continue;
        const H = villageOf(n), troops = Math.min(budget(T) * PW.markerX, want(foesAt(W, n, d, b)));
        if (!H) continue;
        S.contest.set(n, b);
        const id = ctx.xs(H, troops, b, t, 'contest');
        S.log.push({ kind: 'march', bell: b, nation: n, what: d.what, dest: { p: d.p, q: d.q, tile: d.tile }, troops, ok: !!id, code: id ? null : 'Full', arrive: null });
        return;
      }
      const k = `${d.p},${d.q},${d.tile}`;
      if (seen.has(k)) continue;
      seen.add(k);
      // (a host of its own already there — standing or on the way — is enough; its science's castle wants scienceGuard men)
      const has = (W.at.get(k) ?? [])[n] ?? 0, guard = d.what === 'guard-science', siege = d.what === 'stop-science', [least, most] = PW.scienceTroops;
      if (has > 0 && !(guard && has < PW.scienceGuard)) continue;
      if (S.log.some(x => x.kind === 'march' && x.ok && x.nation === n && x.arrive >= b && `${x.dest.p},${x.dest.q},${x.dest.tile}` === k)) continue;
      const home = homeArmy(g, n, d, T);
      const troops = guard ? Math.max(PW.minTroops, Math.min(PW.scienceGuard - has, PW.scienceGuardStep)) : siege ? least + roll(most - least + 1, 'siege', n, b) : want(foesAt(W, n, d, b));
      if (!guard && !siege && troops > Math.max(budget(T), home.left)) continue;
      const r = send(W, n, d, troops, b, t, d.what);
      if (r.ok && home.left > 0 && troops > budget(T)) S.homeUsed.set(home.key, (S.homeUsed.get(home.key) ?? 0) + troops);
      if (r.ok || r.code === 'Full') return;
    }
  }

  // ---------------------------------------------------------------- the exile vote (T45, with the second council)
  function exileVote(b, T) {
    if (S.exile.done || T < (WAR.exileAt ?? 45)) return;
    S.exile.done = true;
    const votes = {};
    // (an AI names the nation near a win when it is in the coalition against it, else the one it likes least)
    for (let n = 0; n < NATIONS; n++) votes[n] = isAi(n) ? PE.exileVoteOf(S.minds, n, { leader: stopping(n) }) : exileBy.has(n) ? exileBy.get(n) : seatSet().size || born ? null : (S.exile.player ?? null);
    const r = exileTally(votes, { need: 3 });
    S.exile.result = { bell: b, votes, counts: r.counts, exiled: r.exiled, tied: r.tied };
    PACT.log.push({ kind: 'exile-vote', bell: b, a: null, b: r.exiled, votes: { ...votes }, counts: [...r.counts], tied: r.tied });
    if (r.exiled !== null) PA.exile(PACT, { nation: r.exiled, bell: b, votes: [...r.counts] });
  }

  /**
   * (Pot PR 3) What every AI sees of the pot this turn: each nation's win chance (demopersona winChances over the threats),
   * this match's tally, each seat's SHOWN rate (maskedRep: the simulated past + this match's ended alliances — the same
   * number the masked card shows; the player's seat: none while the match runs) and the chance a share pays (payChance).
   */
  function potView(T) {
    const rows = PA.tally(PACT.log);
    S.pot = { win: PE.winChances(S.threats), rows, shown: rows.map((r, n) => PE.maskedRep(S.rep?.[n] ?? null, r).rate), pay: PE.payChance(T, S.threats, { lastBell: PACT.lastBell, allyBells: PACT.rules.allyBells }) };
  }

  // (online-match) a person's own orders also come this way: the exile vote and the village's build / train / harvest / muster / plot
  const DO = new Set(['march', 'offer', 'accept', 'decline', 'extend', 'betray', 'say', 'joint', 'gift', 'vote', 'build', 'train', 'harvest', 'muster', 'plot']);
  const whole = n => Number.isInteger(n);
  /** (seat-carve) A held seat's order, cleaned, or null. No free text: numbers and a closed `do` / `kind` only. */
  function seatOrder(body) {
    if (!body || !DO.has(body.do)) return null;
    const to = body.to;
    if (body.do === 'march') {
      if (!whole(body.p) || !whole(body.q) || !whole(body.tile) || body.tile < 0) return null;
      const troops = body.troops === undefined ? null : body.troops;
      if (troops !== null && (!whole(troops) || troops < 100 || troops > 30000)) return null;
      return { do: 'march', p: body.p, q: body.q, tile: body.tile, ...(troops !== null ? { troops } : {}) };
    }
    if (body.do === 'offer') {
      if (!whole(to) || to < 0 || to >= NATIONS) return null;
      if (body.kind === 'ally') return [20, 35, 50].includes(body.share_pct) ? { do: 'offer', kind: 'ally', to, share_pct: body.share_pct } : null;
      if (body.kind === 'truce') return body.share_pct === undefined ? { do: 'offer', kind: 'truce', to } : null;
      return null;
    }
    if (body.do === 'joint') {
      if (!whole(to) || !whole(body.castle) || !whole(body.arrive)) return null;
      return { do: 'joint', to, castle: body.castle, arrive: body.arrive };
    }
    if (body.do === 'accept' || body.do === 'decline') return whole(body.offer) ? { do: body.do, offer: body.offer } : null;
    if (body.do === 'extend' || body.do === 'betray') {
      if (!whole(to) && !whole(body.pact)) return null;
      return { do: body.do, ...(whole(to) ? { to } : {}), ...(whole(body.pact) ? { pact: body.pact } : {}) };
    }
    if (body.do === 'say') {
      if (!whole(body.phrase) || body.phrase < 1 || body.phrase > 12) return null;
      if (to !== undefined && to !== null && (!whole(to) || to < 0 || to >= NATIONS)) return null;
      return { do: 'say', phrase: body.phrase, ...(whole(to) ? { to } : {}) };
    }
    if (body.do === 'gift') {
      if (!whole(to)) return null;
      const troops = whole(body.troops) ? body.troops : 0, goods = whole(body.goods) ? body.goods : 0;
      if (troops < 0 || goods < 0 || (troops === 0 && goods === 0)) return null;
      return { do: 'gift', to, troops, goods };
    }
    // (online-match) the exile vote and a person's village orders: numbers only, in range
    const small = (x, lo, hi) => whole(x) && x >= lo && x <= hi;
    if (body.do === 'vote') return small(to, 0, NATIONS - 1) ? { do: 'vote', to } : null;
    if (body.do === 'build') return small(body.item, 0, 63) ? { do: 'build', item: body.item } : null;
    if (body.do === 'train') return small(body.unit, 0, 15) && small(body.n, 1, 10_000) ? { do: 'train', unit: body.unit, n: body.n } : null;
    if (body.do === 'harvest') return { do: 'harvest' };
    if (body.do === 'muster') return small(body.unit, 0, 15) && small(body.troops, 1, 1_000_000) && small(body.tile, 0, 255) ? { do: 'muster', unit: body.unit, troops: body.troops, tile: body.tile } : null;
    if (body.do === 'plot') {
      if (!small(body.item, 0, 63)) return null;
      return body.best === true ? { do: 'plot', item: body.item, best: true } : (whole(body.p) && whole(body.q) && small(body.tile, 0, 255) ? { do: 'plot', item: body.item, p: body.p, q: body.q, tile: body.tile } : null);
    }
    return null;
  }
  /**
   * The exile vote of nation `me` — the viewer's own (POST op 'vote'), a held seat's or, in an online match, any person's
   * (queued, applied on the step). Open from allyFrom until the vote; may be changed. Every browser stores a person's vote
   * the same way, whoever is looking (`exileBy`); the viewer's own also stays `S.exile.player` (the record's `mine`).
   */
  function castVote(me, to, b, dry = false) {
    const T = b - GOAL.posted;
    if (S.exile.done || T >= (WAR.exileAt ?? 45)) return { ok: false, code: 'VoteClosed', why: { en: PA.WHY.en.VoteClosed(), ja: PA.WHY.ja.VoteClosed() } };
    if (T < PACT.allyFrom) return { ok: false, code: 'TooEarly', why: { en: PA.WHY.en.TooEarly({ from: PACT.allyFrom }), ja: PA.WHY.ja.TooEarly({ from: PACT.allyFrom }) } };
    if (!(Number.isInteger(to) && to >= 0 && to < NATIONS)) return { ok: false, code: 'BadData', why: { en: PA.WHY.en.BadData(), ja: PA.WHY.ja.BadData() } };
    if (to === me) return { ok: false, code: 'Self', why: { en: PA.WHY.en.Self(), ja: PA.WHY.ja.Self() } };
    const online = seatSet().size > 0;
    if (me !== GOAL.player && !held.has(me) && !(online && isHumanNation(me))) return { ok: false, code: 'BadData', why: { en: PA.WHY.en.BadData(), ja: PA.WHY.ja.BadData() } };
    // (room-order-checks) `dry`: the checks only — nothing is written (a person's pre-check before the order is queued)
    if (dry) return { ok: true, vote: to, dry: true };
    if (me === GOAL.player) S.exile.player = to;
    if (me !== GOAL.player || online) exileBy.set(me, to);
    return { ok: true, vote: to, at: GOAL.posted + (WAR.exileAt ?? 45) };
  }
  /**
   * (seat-pace, Q-V753-1 b) A held seat marches at the built-in rulers' pace: not before turn PW.marchFrom (8), and at
   * most one march every SEAT_EVERY turns — the fastest persona's `marchEvery` (4; the others look every 5 or 6). A
   * march order counts when the queue takes it (the turn it was sent), as a persona's look counts when it happens. →
   * the first turn a held seat's march order is taken again.
   */
  const SEAT_EVERY = Math.min(...Object.values(PE.PERSONA).map(x => x.marchEvery));
  function nextMarch(n) {
    let last = null;
    for (const x of box) if (x.nation === n && x.body.do === 'march' && (last === null || x.turn > last)) last = x.turn;
    return last === null ? PW.marchFrom : Math.max(PW.marchFrom, last + SEAT_EVERY);
  }
  /**
   * (seat-carve) The queue's own checks of one order, READ-ONLY: who may order nation n, the order's shape, this turn's
   * ORDER_CAP and a held seat's march pace. → `{ok: true, o (the cleaned order), turn}` or the refusal.
   */
  // (room-inflight, D-verify-pr776-2) `more`: the asker's own orders still on their way to the room's clock (sent, not yet
  // answered), counted with the queue against ORDER_CAP — the pre-check only (pactworld check); the queue itself passes 0
  function queueCheck(n, body, bell, person = false, more = 0) {
    // (online-match) `person`: a person's own order in an online match (op live / for) — their nation must be a person's
    if (!(held.has(n) || (person && seatSet().size > 0 && isHumanNation(n)))) return { ok: false, code: 'BadData' };
    const o = seatOrder(body);
    if (!o) return { ok: false, code: 'BadData' };
    const turn = GOAL.posted === null ? 0 : bell - GOAL.posted;
    // (room-order-checks, owner Q-OF-1 a: the refusal carries the cap and its words, EN + JA)
    if (box.filter(x => x.nation === n && x.turn === turn && !x.done).length + more >= ORDER_CAP) return { ok: false, code: 'OrderCap', cap: ORDER_CAP, why: { en: PA.WHY.en.OrderCap({ cap: ORDER_CAP }), ja: PA.WHY.ja.OrderCap({ cap: ORDER_CAP }) } };
    // (seat-pace) the built-in rulers' march pace: TooEarly before turn 8, Cooldown inside the 4 turns after a march
    // (online-match merge: for a seat a ruler was brought into only — a person's own march in an online match is a
    //  player's march, unpaced, as in the solo war)
    if (o.do === 'march' && held.has(n)) {
      const next = nextMarch(n);
      if (turn < next) return { ok: false, code: turn < PW.marchFrom ? 'TooEarly' : 'Cooldown', nextMarchTurn: next };
    }
    return { ok: true, o, turn };
  }
  /** (seat-carve) Apply a held seat's queued orders whose bell has come, on this step, before the personas act. */
  function flush(W, b, t, T) {
    for (const x of box) {
      if (x.done || x.at > b) continue;
      x.done = true;
      if (x.body.do === 'march') {
        const troops = Math.max(PW.minTroops, Math.min(budget(T), x.body.troops ?? budget(T)));
        send(W, x.nation, { p: x.body.p, q: x.body.q, tile: x.body.tile }, troops, b, t, 'seat');
      } else if (x.body.do === 'vote') x.result = castVote(x.nation, x.body.to, b);
      else if (x.body.do === 'build' || x.body.do === 'train' || x.body.do === 'harvest' || x.body.do === 'muster' || x.body.do === 'plot') x.result = ctx.liveAct?.(x.nation, x.body, t) ?? { ok: false, code: 'BadData' };
      else if (actAs) x.result = actAs(x.nation, x.body, b, t);
    }
  }

  return {
    /** The personas' turn (after demopact step: `out` its asks). */
    step(b, t, out) {
      init();
      if (!S.minds || PACT.ended) return;
      const T = b - GOAL.posted;
      scienceWait(b, t, T);
      // (verify-solo-war-p3: the record AS OF THIS STEP's time `t`, not the wall clock's now — the clock may be called
      //  seconds or many turns after the step's own time (a page under a slow frame, a reload's replay in one jump), and
      //  the record at "now" then carried a later turn's hold counts and council countdown into this turn's threats: the
      //  same seed played a different match, by how often the clock was called)
      const g = ctx.rec(t);
      feed(g, b);
      coalition(g, b);
      potView(T);
      exileVote(b, T);
      extensions(out.asks, b);
      due(b);
      // (a nation's count begins — announced, or its castle taken back —: every nation that stops it looks this turn, whenever its own look was due)
      const W = survey(), counts = counting(g), alarm = counts.filter(n => !S.counting.includes(n));
      S.counting = counts;
      if (box.length) flush(W, b, t, T);
      for (let n = 0; n < NATIONS; n++) {
        if (!isAi(n)) continue;
        answers(n, b, t, T);
        if ((T + roll(PW.lookEvery, 'look', n)) % PW.lookEvery === 0) { betrayals(W, g, n, b, t, T); offers(g, n, b, T); }
        const every = PE.PERSONA[S.personas[n]].marchEvery;
        if (T >= PW.marchFrom && ((T + roll(every, 'march', n)) % every === 0 || stops(n).some(L => alarm.includes(L)))) march(W, g, n, b, t, T);
      }
    },
    /** (resolve) The standing troops of every nation's hosts in a province before the kernel's write-back. */
    before(pv) {
      const m = new Map();
      for (const e of pv.entries) if (e.state === ES.ROSTER && e.faction >= 0 && e.faction < NATIONS) m.set(String(e.id), { f: e.faction, tile: e.tile, troops: e.troops });
      return m;
    },
    /** (resolve) The losses of the turn, nation to nation: on each tile a nation's loss goes evenly to the other nations there. */
    after(pv, b, before, recs) {
      if (!before || !S.minds) return;
      const lost = new Map(), there = new Map();
      const add = (tile, f) => { const s = there.get(tile) ?? new Set(); s.add(f); there.set(tile, s); };
      for (const [id, x] of before) {
        add(x.tile, x.f);
        const e = pv.entries.find(y => String(y.id) === id && y.state === ES.ROSTER);
        const k = Math.floor((x.troops - (e ? e.troops : 0)) / MILLI);
        if (k > 0) lost.set(`${x.tile}:${x.f}`, (lost.get(`${x.tile}:${x.f}`) ?? 0) + k);
      }
      for (const r of recs ?? []) if (r && r.faction >= 0 && r.faction < NATIONS) add(r.tile, r.faction);
      for (const [k, troops] of lost) {
        const [tile, f] = k.split(':').map(Number), foes = [...(there.get(tile) ?? [])].filter(x => x !== f);
        for (const x of foes) S.losses.push({ from: x, to: f, troops: troops / foes.length });
      }
    },
    /** The player's phrase to `to` (or everyone): the AI nations addressed answer 1–2 turns later, as their personas would. */
    heard(from, to, phrase, b) {
      if (!S.minds) return;
      const list = to === null ? Array.from({ length: NATIONS }, (_, x) => x).filter(x => isAi(x) && roll(100, 'all', x, b) < 40) : isAi(to) ? [to] : [];
      for (const n of list) {
        const L = stopping(n);
        const r = PE.replyTo(S.personas[n], phrase, { roll: roll(100, 'reply', n, b), opinion: PE.opinionOf(S.minds, n, from), allied: allied(n, from, b), stop: L !== null, leader: L === from });
        if (r !== null) later(b + PE.replyDelay(roll(2, 'rd', n, b)), { what: 'say', from: n, to: from, phrase: r });
      }
    },
    /**
     * (the council, liveworld diploVoteOf) AI nation n's council vote: its own choice `v` (demodiplo aiVoteOf, from the
     * aid it got), unless n is in the coalition against v — then the Mediator names nobody (handoff: "勝利に近い国に反対票";
     * a vote against is a vote withheld, the council has no negative vote), another persona with `withholdPct` % (one
     * seeded roll a pair: it keeps its stance). Every persona withholding left the council 4 % of the matches, the
     * Mediator alone 30 % (reports/solo-war-p3.md).
     */
    councilVote(n, v) {
      if (!S.minds || !isAi(n) || v === null || v === undefined) return v;
      return stops(n).includes(v) && (S.personas[n] === 'mediator' || roll(100, 'withhold', n, v) < PW.withholdPct) ? null : v;
    },
    /** The player's exile vote (POST op 'vote' `{to}`): open from allyFrom until the vote; may be changed. */
    /** The player's exile vote (POST op 'vote' `{to}`): open from allyFrom until the vote; may be changed. (castVote) */
    vote: castVote,
    /** The record's part (the goal record's `pact`): the exile vote; the personas only once the match is over. */
    record(b) {
      const at = GOAL.posted === null ? null : GOAL.posted + (WAR.exileAt ?? 45);
      return { // (r0ze 2026-12-27, F2) the army a nation may send for its own castle, for the page's sentence about it (goalwords-late.mjs)
        home: { troops: PW.homeTroops, leader: PW.homeTroopsLeader, castles: PW.homeLeader, until: PW.homeUntil },
        siege: [...PW.scienceTroops],   // (r0ze 2026-12-29) and the least and the most one army brings against a nation that has announced its science
        exileVote: { at, mine: S.exile.player, result: S.exile.result ? { ...S.exile.result, votes: { ...S.exile.result.votes }, counts: [...S.exile.result.counts] } : null },
        // (Pot PR 2: every seat's simulated past — `{rate, matches}`; the player's {null, 0} — the offer line's and PR 5's mask)
        ...(S.rep ? { rep: S.rep.map(x => ({ ...x })) } : {}),
        ...(GOAL.result && S.personas ? { personas: [...S.personas] } : {}),
        // (seat-carve) Who ruled each seat, only once the match is over AND only when a seat was held (the Mask-Off's
        // "Outside AI"): a match with no bridge keeps the record it always had, byte for byte.
        // (online-match) and in an online match: every person 'human' (a person who left too), the rest as above
        ...(GOAL.result && (held.size || were.size || born) ? { rulers: Array.from({ length: NATIONS }, (_, n) => (ruledHuman(n) ? 'human' : held.has(n) ? 'agent' : (were.get(n) ?? 'builtin'))) } : {}) };
    },
    /** (solo-war-p5) The threats of this turn's step (demopersona threatsOf), or null before the first: the result screen's near / check marks. */
    threats: () => S.threats,
    /** A nation's persona — only once the match is over (hidden during the match: PR 5's guess). */
    persona: n => (GOAL.result && S.personas ? S.personas[n] ?? null : null),
    /** (tests and the playtest) The minds and the personas' own log, read after the match (or by a test of its own world). */
    debug: () => ({ weigh: S.weigh, personas: S.personas, opinion: S.minds?.opinion.map(r => [...r]), grudge: S.minds?.grudge.map(s => [...s]), leader: S.leader, stop: Object.fromEntries([...S.stop].map(([n, m]) => [n, stops(n)])), log: S.log, exile: S.exile, ...(held.size ? { held: [...held] } : {}) }),
    /** (seat-carve) Claim rival seat `n` for a ruler brought in from outside: that seat's persona stops. Idempotent. */
    hold(n, kind = 'agent') {
      if (!Number.isInteger(n) || n < 0 || n >= NATIONS || n === GOAL.player || isHumanNation(n)) return { ok: false, code: 'BadData' };
      held.add(n);
      were.set(n, kind === 'human' ? 'human' : 'agent');
      return { ok: true, nation: n };
    },
    /** (online-match) Seat `n` goes back to its built-in ruler: a held seat, or a person who left. Who sat there is kept for the Mask-Off; nothing is logged. */
    release(n) {
      if (!Number.isInteger(n) || n < 0 || n >= NATIONS || (!held.has(n) && !(seatSet().size && isHumanNation(n)))) return { ok: false, code: 'BadData' };
      held.delete(n);
      ctx.releaseSeat?.(n);
      if (S.personas && !S.personas[n]) {
        const id = PE.PERSONA_IDS.find(x => !S.personas.includes(x)) ?? null;
        if (id) { S.personas[n] = id; if (S.minds?.personas) S.minds.personas[n] = id; }
      }
      return { ok: true, nation: n };
    },
    /** (seat-carve) Queue one order of a held seat. Applied on the next turn step with the other rulers, not on arrival. */
    queue(n, body, bell, person = false) {
      const c = queueCheck(n, body, bell, person);
      if (!c.ok) return c;
      const { o, turn } = c;
      box.push({ nation: n, turn, at: bell, body: o, done: false });
      return { ok: true, queued: true, ...(o.do === 'march' && held.has(n) ? { nextMarchTurn: nextMarch(n) } : {}) };
    },
    /** (room-order-checks) The queue's checks of a person's / held seat's order, read-only (queueCheck). */
    queueCheck,
    /**
     * (room-queue-sum, owner Q-ROC-1 (a)) Nation n's orders of the turn at `bell` still in the queue (not yet applied), in
     * the queue's order — the ones ORDER_CAP counts —: copies of the cleaned orders, for the pre-check (pactworld check).
     */
    queued(n, bell) {
      const turn = GOAL.posted === null ? 0 : bell - GOAL.posted;
      return box.filter(x => x.nation === n && x.turn === turn && !x.done).map(x => ({ ...x.body }));
    },
    /**
     * (room-inflight, D-verify-pr776-2) Nation n's queued orders the turn step refused (`x.result` not ok), oldest first:
     * `{i (its place in the queue — the same on every browser), turn, do, code, why?}`. Read-only: the room's page says
     * each to the person once (a refusal at the step is never silent). A march has no result here (it is sent, not judged).
     */
    refusals(n) {
      const out = [];
      box.forEach((x, i) => {
        if (x.nation !== n || !x.done || !x.result || x.result.ok) return;
        const w = x.result.why && typeof x.result.why === 'object' ? { why: { en: String(x.result.why.en ?? ''), ja: String(x.result.why.ja ?? x.result.why.en ?? '') } } : {};
        out.push({ i, turn: x.turn, do: x.body.do, code: typeof x.result.code === 'string' ? x.result.code : 'BadData', ...w });
      });
      return out;
    },
    /** (room-order-checks) The exile vote's checks, read-only: the refusal, or `{ok: true, dry: true}`. */
    voteCheck: (me, to, b) => castVote(me, to, b, true),
    /**
     * (seat-pace) The march pace of rival seat n, for that seat's own view (the bridge's get_match_state): the first turn
     * its march order is taken, and the rule's two numbers. The same shape for every rival seat, held or not (an unheld
     * seat has sent no seat march, so its answer is the rule's first turn). Null for the player's own nation or before the start.
     */
    pace(n) {
      if (!Number.isInteger(n) || n < 0 || n >= NATIONS || n === GOAL.player || GOAL.posted === null) return null;
      return { nextMarchTurn: nextMarch(n), marchFrom: PW.marchFrom, marchEvery: SEAT_EVERY };
    },
  };
}
