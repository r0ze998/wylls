// The walletless demo's WAR-mode PERSONA AIs (solo MVP PR 3, owner r0ze 2026-12-12 18:03 JST, wylls-solo-mvp-handoff.md §3
// "PR 3"): six characters — the Oathkeeper, the Opportunist, the Backstabber, the Avenger, the Expander, the Mediator —
// five of which are dealt to the five AI nations of a solo match (one is missing each match: a clue for PR 5's guess pin).
// PURE, as demopact.mjs: no world, no clock, no DOM, no Math.random. The world (screens/personaworld.mjs, attached with the
// pacts) keeps the minds, feeds them the events and asks these functions; every roll it passes in comes from the world seed.
//
// Prior art looked at (the 09:45 rule): Unciv's NextTurnAutomation / DiplomacyAutomation (github.com/yairm210/Unciv
// core/src/com/unciv/logic/automation/civilization/: an opinion number per pair built from modifiers — "declared friendship
// +", "betrayed us −", "you destroyed our city −" — with a personality per leader (Personality.kt: weights such as
// `declareWar`, `loyal`, `aggressive`) that bias the same decisions), freeciv's AI diplomacy (github.com/freeciv/freeciv
// ai/default/daidiplomacy.c: `pplayer->ai_common.love[]`, love up when gifted / allied, down when attacked; "countdown"
// to war against the player that is winning the space race — dai_diplomacy_actions: "Stop the space race"), and
// Civilization's "stop the runaway leader" pattern (the same daidiplomacy.c's war on the spaceship leader). Taken here:
// one OPINION number per pair from named deltas (Unciv/freeciv love), the persona as a set of WEIGHTS over the same
// decisions (Unciv Personality), and a coalition against the nation near a win (freeciv's space-race countdown) — over all
// five win paths, not only one.
//
// What this module decides (the world does the moves):
//   deal         dealPersonas: 5 of the 6 personas, no repeats, to the 5 AI nations from a seeded roll.
//   opinion      opinion[a][b] ∈ [-100, 100], 0 at the start, moved by the handoff's deltas (OPINION); an Avenger betrayed
//                by b holds −100 for b to the end (a grudge).
//   threat       pathThreat / threatsOf / leaderOf: each nation's level on each win path — 'rising' (frac ≥ 0.5), 'near'
//                (frac ≥ 0.75, or the path's own near step), 'check' (the last step / the hold counting down). Exported
//                for PR 4's banners and map pulses: the same `frac` as goalhud.mjs raceModel / standingsModel (demowar.mjs
//                pathFracs, which is that frac).
//   betray       betrayalU: U = gain × 30 + thinness × 20 − opinion × 0.5 + betrayBias; wantsBetray: U > 50 inside the
//                persona's window (else T ≥ 41), never from the last bell (T60) on.
//   answer       wantsAccept / wantsExtend: opinion + a seeded roll against the persona's threshold, the leader's
//                coalition pulling either way.
//   exile        exileVoteOf (the T45 vote: the lowest opinion, or the nation near a win) and demodiplo.mjs exileTally.
//   phrases      PHRASES (the handoff's twelve, JA/EN) + EMOJI; phraseFor / replyTo: what a persona says, seeded.

import { EMOJI, NATIONS, SHARE_PCTS, tally } from './demopact.mjs';
import { pathFracs } from './demowar.mjs';
import { PATH_KEYS } from './demowin.mjs';

export { EMOJI };

/** The six personas, in the handoff's order. */
export const PERSONA_IDS = Object.freeze(['oathkeeper', 'opportunist', 'backstabber', 'avenger', 'expander', 'mediator']);

/**
 * The persona numbers (handoff PR 3's starting values, then tuned on `goal-playtest.mjs --war --paths all --world-seeds
 * 1..40` — reports/solo-war-p3.md has the before/after). The handoff's own keys:
 *   acceptAlly     the score an offer must reach (opinion + a roll of ±ROLL): higher = harder to win over.
 *   offerAlly      the chance a look offers a pact.
 *   betrayBias     added to the betrayal utility U (−999: never).
 *   punishTraitor  the opinion lost of a nation that betrayed a third nation.
 *   stopLeader     the chance it joins the coalition against a nation near a win.
 *   extend         the chance it says yes to extending an alliance.
 *   followStrongest (the Opportunist) offers to and favours the strongest nation; betrayWindow (the Backstabber)
 *   [T from, T to]; grudge (the Avenger) keeps −100 for a betrayer; quietUntil (the Expander) no pacts before this T;
 *   offersTruce (the Mediator) offers truces to nations at war with it.
 *   earlyFrom      (judge-lines, owner Q-JL-2 (b) 2026-12-15 19:34; the Opportunist and the Backstabber) the T from which it
 *                  may betray while some other nation is near a win ('near' / 'check') — before its own window opens.
 * The war's own (not in the handoff; the moves the castle waves made before — liveworld goalWave, off in war):
 *   captureFrom    the T from which it marches on castles it does not hold (null: never — it only retakes its own).
 *   marchEvery     turns between two of its military looks.
 */
export const PERSONA = Object.freeze({
  oathkeeper: Object.freeze({ acceptAlly: 10, offerAlly: 0.30, betrayBias: -999, punishTraitor: 60, stopLeader: 0.6, extend: 0.9, captureFrom: null, marchEvery: 5 }),
  opportunist: Object.freeze({ acceptAlly: 0, offerAlly: 0.25, betrayBias: 35, punishTraitor: 10, stopLeader: 0.8, extend: 0.5, followStrongest: true, earlyFrom: 30, captureFrom: 45, marchEvery: 5 }),
  backstabber: Object.freeze({ acceptAlly: -10, offerAlly: 0.45, betrayBias: 45, punishTraitor: 0, stopLeader: 0.4, extend: 0.8, betrayWindow: Object.freeze([41, 59]), earlyFrom: 30, captureFrom: 41, marchEvery: 4 }),
  avenger: Object.freeze({ acceptAlly: 5, offerAlly: 0.20, betrayBias: 10, punishTraitor: 40, stopLeader: 0.5, extend: 0.7, grudge: true, captureFrom: null, marchEvery: 4 }),
  expander: Object.freeze({ acceptAlly: 30, offerAlly: 0.05, betrayBias: 15, punishTraitor: 10, stopLeader: 0.3, extend: 0.4, quietUntil: 30, captureFrom: 30, marchEvery: 4 }),
  mediator: Object.freeze({ acceptAlly: 0, offerAlly: 0.30, betrayBias: -20, punishTraitor: 30, stopLeader: 1.0, extend: 0.8, offersTruce: true, captureFrom: null, marchEvery: 6 }),
});

/**
 * (Pot PR 3, spec ch.3 「1×3設計」 + ch.6's Pot PR 3 row 「性格ごとに取り分（20／35／50）と総取りを比べて、守るか破るかを決める。
 * 相手の履行率も判断に入れる」; owner Q-POT2-2 (a) and Q-POT2-5 (a), 2026-12-13 21:41) THE AI'S SHARE DECISIONS, replacing
 * Pot PR 2's first-cut offer weights. Deterministic: the world passes the seeded rolls in; no LLM, no Math.random.
 *
 * Prior art looked at (the 09:45 rule): freeciv's AI treaty evaluation (github.com/freeciv/freeciv ai/default/daidiplomacy.c
 * dai_goldequiv_clause: every clause of a treaty is valued in gold for this AI, summed, and the treaty is taken when the sum
 * is ≥ 0 — an alliance clause is worth less, or refused, from a player it does not trust), Unciv's trade evaluation
 * (github.com/yairm210/Unciv core/src/com/unciv/logic/trade/TradeEvaluation.kt isTradeAcceptable / evaluateBuyCost: each
 * item's value to each side, "we don't trust you" modifiers from the diplomacy manager), and its DiplomacyAutomation.kt
 * (wantsToSignDeclarationOfFrienship: motivation points summed from opinion, threat and the other civ's record). Taken
 * here: a share is VALUED in the pot's own unit (% of the pot) for this AI — what it expects to receive from the partner's
 * promise minus what it expects to pay on its own — next to the old opinion score, and the partner's SHOWN fulfilment rate
 * (the masked card, maskedRep — the number the page shows) discounts what its promise is worth (freeciv's trust).
 *
 * The share's expected value (shareValue, in % of the pot): a share pays only if the war is DECIDED while the alliance still
 * stands, and every alliance ends at the T60 last bell (Q-POT2-2 (a)) — so `pay` = P(decided before T60) by the highest
 * threat level on the board now (POT_MIND.decide; 37/240 matches were decided before T60 in Pot PR 2's measurement, none
 * before T45), lower for an alliance that runs out before T45 (it needs an extension), 0 from T60. Then:
 *   value(pct) = pct × pay × (P(partner wins) × keep(partner) − P(I win) × keep(me))
 * — P(… wins): the threat fracs squared and normalised (winChances); keep(partner) = its shown rate / 100 (unknownRate for a
 * seat with no rate: the player's 0 matches); keep(me) = the persona's own intent to pay (PERSONA_SHARE.keep: the
 * Backstabber 0 — a promise it means to break costs it nothing). A strong nation loses by promising; a weak one gains.
 *
 *   OFFER  (shareOffer) each share's utility = taste[i] + lure × SHARE_PULL[pct] (a bigger share is accepted more often) +
 *          potX × value(pct) + noise × (roll − 50) / 50; the highest wins (ties: the lower share).
 *   ACCEPT (acceptScore, kind 'ally' with a share) adds shareX × SHARE_PULL[pct] × keep(proposer) / keep(unknown) (the
 *          share as a signal, discounted by the proposer's record), rateX × (its rate − unknownRate) (the record itself)
 *          and potX × value(pct) (the share against going alone for the whole prize).
 *   BREAK  (breakPot → betrayalU's `pot`) breaking voids my promise (saved = pct × pay × P(I win)) and the partner's to me
 *          (lost = pct × pay × P(partner wins) × keep(partner)), and costs my shown rate (rep = the points one more broken
 *          alliance takes off maskedRep × the turns left to T60 / repTurns — fewer offers will come): pot = breakX ×
 *          (saved − lost) − repX × rep. The windows stay (wantsBetray: the Oathkeeper never; the Backstabber T41–59; no one
 *          from T60).
 */
export const SHARE_PULL = Object.freeze({ 20: -12, 35: 0, 50: 12 });
export const POT_MIND = Object.freeze({
  /** P(the war is decided before the last bell) by the highest threat level of any nation now. */
  decide: Object.freeze({ none: 0.08, rising: 0.12, near: 0.3, check: 0.55 }),
  /** No war is decided before this turn; an alliance whose end comes before it pays only if extended (× extendLate). */
  decideFrom: 45, extendLate: 0.6,
  /** The fulfilment rate assumed for a seat that shows none (0 matches). */
  unknownRate: 70,
  /** Win chances: max(frac, winFloor) ^ winPow, normalised. */
  winPow: 2, winFloor: 0.05,
  /** A break's cost in the shown rate weighs (turns left to the last bell) / repTurns. */
  repTurns: 20,
});
/**
 * The personas' share weights (keys above): keep (its own intent to pay, 0..1), taste (points for 20 / 35 / 50), lure,
 * noise, shareX, rateX, potX (points per % of the pot), repX (points per rate point a break costs), breakX.
 *   oathkeeper   pays what it promises (keep 1), leans to the fair 35, trusts records most, a break would cost it most.
 *   opportunist  moved most by a big share (shareX 1.5) and by the pot; cheap offers; a break costs it little.
 *   backstabber  LURES with 50 (lure 0.6, taste +2, keep 0: its promise costs it nothing); does not care about records.
 *   avenger      standard; trusts records; a break costs it.
 *   expander     cheap offers (it wants the land); medium.
 *   mediator     fair offers, trusts records, a break costs it.
 */
export const PERSONA_SHARE = Object.freeze({
  oathkeeper: Object.freeze({ keep: 1, taste: Object.freeze([-4, 6, 0]), lure: 0.2, noise: 8, shareX: 0.5, rateX: 0.6, potX: 1, repX: 4, breakX: 0 }),
  opportunist: Object.freeze({ keep: 0.6, taste: Object.freeze([4, 0, -6]), lure: 0.3, noise: 8, shareX: 1.5, rateX: 0.2, potX: 1.5, repX: 1.5, breakX: 1.5 }),
  backstabber: Object.freeze({ keep: 0, taste: Object.freeze([-6, 0, 2]), lure: 0.6, noise: 8, shareX: 0.75, rateX: 0.1, potX: 1, repX: 0.5, breakX: 1.5 }),
  avenger: Object.freeze({ keep: 0.9, taste: Object.freeze([0, 4, 0]), lure: 0.3, noise: 8, shareX: 1, rateX: 0.6, potX: 1, repX: 2.5, breakX: 0.5 }),
  expander: Object.freeze({ keep: 0.85, taste: Object.freeze([6, 0, -6]), lure: 0.2, noise: 8, shareX: 1, rateX: 0.3, potX: 1, repX: 2, breakX: 1 }),
  mediator: Object.freeze({ keep: 0.95, taste: Object.freeze([-4, 6, 0]), lure: 0.4, noise: 8, shareX: 1, rateX: 0.5, potX: 1, repX: 3, breakX: 0.5 }),
});
/** How sure a promise is from a seat showing `rate` (null: unknownRate). */
export const keepOf = rate => (Number.isInteger(rate) ? rate : POT_MIND.unknownRate) / 100;
/** Every nation's chance to win, from the threats' fracs (threatsOf): max(frac, floor)^winPow, normalised. */
export function winChances(threats) {
  const w = Array.from({ length: NATIONS }, (_, n) => Math.max(POT_MIND.winFloor, threats?.[n]?.frac ?? 0) ** POT_MIND.winPow);
  const sum = w.reduce((a, b) => a + b, 0);
  return w.map(x => x / sum);
}
/** P(a share promised at match turn T pays): the board's highest level's decide chance; × extendLate if it ends before decideFrom; 0 from the last bell. */
export function payChance(T, threats, { lastBell = 60, allyBells = 20 } = {}) {
  if (!Number.isInteger(T) || T >= lastBell) return 0;
  const top = (threats ?? []).reduce((a, t) => (rank(t?.level) > rank(a) ? t.level : a), null);
  const d = POT_MIND.decide[top ?? 'none'];
  return Math.min(T + allyBells, lastBell) >= POT_MIND.decideFrom ? d : d * POT_MIND.extendLate;
}
/** A share's expected value for me in % of the pot: pct × pay × (pOther × keepOther − pSelf × keepSelf). */
export const shareValue = (pct, { pSelf = 0, pOther = 0, keepOther = 1, keepSelf = 1, pay = 0 } = {}) => pct * pay * (pOther * keepOther - pSelf * keepSelf);
/**
 * The share persona `id` offers to a seat: `pSelf` / `pTo` (winChances), `rateTo` (the target's shown rate), `pay`
 * (payChance), `rolls` (three seeded 0..100, one a share). → `{share, u: [u20, u35, u50]}` (u rounded to 0.1); an unknown
 * persona: 35.
 */
export function shareOffer(id, { pSelf = 0, pTo = 0, rateTo = null, pay = 0, rolls = [50, 50, 50] } = {}) {
  const w = PERSONA_SHARE[id];
  if (!w) return { share: 35, u: [0, 0, 0] };
  const u = SHARE_PCTS.map((pct, i) => Math.round(10 * (w.taste[i] + w.lure * SHARE_PULL[pct]
    + w.potX * shareValue(pct, { pSelf, pOther: pTo, keepOther: keepOf(rateTo), keepSelf: w.keep, pay })
    + w.noise * ((Math.trunc(rolls[i] ?? 50) - 50) / 50))) / 10);
  let best = 0;
  for (let i = 1; i < u.length; i++) if (u[i] > u[best]) best = i;
  return { share: SHARE_PCTS[best], u };
}
/** (kept for callers of Pot PR 2's API) The share with no board known: shareOffer with even chances and three rolls from one. */
export const shareChoice = (id, roll = 0) => shareOffer(id, { rolls: [0, 1, 2].map(i => (Math.abs(Math.trunc(roll)) * (7 + 13 * i) + 31 * i) % 101) }).share;
/** The points one more broken alliance takes off a seat's shown rate (maskedRep with broke + 1); 0 with no rate. */
export function rateDrop(past, row) {
  const now = maskedRep(past, row).rate;
  const after = maskedRep(past, { fulfilled: row?.fulfilled ?? 0, broke: (row?.broke ?? 0) + 1 }).rate;
  return now === null || after === null ? 0 : now - after;
}
/**
 * Breaking an alliance of share `pct` (the keep/break pot term): `pSelf` / `pPartner` (winChances), `ratePartner` (its shown
 * rate), `pay` (payChance now), `drop` (rateDrop), T. → `{saved, lost, rep, pot}`: pot = breakX × (saved − lost) − repX × rep.
 */
export function breakPot(id, { pct = null, pSelf = 0, pPartner = 0, ratePartner = null, pay = 0, drop = 0, T = 0, lastBell = 60 } = {}) {
  const w = PERSONA_SHARE[id];
  if (!w) return { saved: 0, lost: 0, rep: 0, pot: 0 };
  const s = SHARE_PCTS.includes(pct) ? pct : 0;
  const saved = s * pay * pSelf, lost = s * pay * pPartner * keepOf(ratePartner), rep = drop * Math.max(0, lastBell - T) / POT_MIND.repTurns;
  return { saved, lost, rep, pot: w.breakX * (saved - lost) - w.repX * rep };
}

/**
 * (Pot PR 2 → Pot PR 5's masked card, owner Q-2 (a) 2026-12-13 18:29) THE ONE CONFIG of the solo MVP's SIMULATED PAST
 * of each persona: its alliance fulfilment rate (whole %, [lo, hi]) and matches played ([lo, hi], every persona the
 * same). The ranges OVERLAP so a rate does not name its persona; each match draws a seat's numbers inside them from the
 * world seed (the per-match jitter: the same seed, the same numbers). The player's own seat has no past (0 matches, no rate).
 */
export const PERSONA_REP = Object.freeze({
  rate: Object.freeze({
    oathkeeper: Object.freeze([85, 98]), mediator: Object.freeze([75, 92]), avenger: Object.freeze([70, 90]),
    expander: Object.freeze([65, 88]), opportunist: Object.freeze([55, 80]), backstabber: Object.freeze([45, 75]),
  }),
  matches: Object.freeze([8, 40]),
  /**
   * (Pot PR 5, Q-POT5-2 ★) The alliances a simulated past match formed, for the weight of the past against this match's
   * ended alliances (maskedRep): a seat of M matches had M × formedPerMatch alliances behind its rate. 2 ≈ what an AI nation
   * forms in a match (Pot PR 2's 240 headless matches: 461–607 per persona over 240 → 1.9–2.5).
   */
  formedPerMatch: 2,
});

/**
 * (Pot PR 5, spec ch.3 「仮面の札」, Q-POT5-2 ★) The MASKED SEAT's numbers now: `past` = the seat's simulated past
 * (`{rate, matches}`, the record's `pact.rep[n]`), `row` = this match's tally (`pact.fulfil[n]`, demopact.mjs tally) — the
 * alliances of THIS match that have ENDED join the past (an alliance still standing moves nothing yet):
 *   rate = (past rate × past alliances + fulfilled) ÷ (past alliances + fulfilled + broke), whole %; past alliances =
 *          matches × formedPerMatch. With nothing ended, exactly the past rate.
 *   matches = the past matches while the match runs; +1 once it is over (`over`) — this match is then one more played.
 * A seat with 0 matches shows NO rate (spec: 「0戦の席は『0戦』と出し、履行率は出さない」) — the player's own seat while the
 * match runs; at the end it has 1 match and this match's rate (null when it formed no alliance). → `{rate, matches, ended}`.
 */
export function maskedRep(past, row = null, { over = false } = {}) {
  const pm = Number.isInteger(past?.matches) && past.matches > 0 ? past.matches : 0;
  const pr = pm > 0 && Number.isInteger(past?.rate) ? past.rate : null;
  const f = Number.isInteger(row?.fulfilled) ? row.fulfilled : 0, b = Number.isInteger(row?.broke) ? row.broke : 0;
  const matches = pm + (over ? 1 : 0);
  if (matches === 0) return { rate: null, matches: 0, ended: f + b };
  const pa = pr === null ? 0 : pm * PERSONA_REP.formedPerMatch, den = pa + f + b;
  return { rate: den > 0 ? Math.round(((pr === null ? 0 : (pr * pa) / 100) + f) * 100 / den) : null, matches, ended: f + b };
}

/**
 * (Pot PR 5, the Mask-Off's 履行率の変化) Every seat's masked numbers through the match, from the full pact log: a step at
 * each turn an alliance ENDED (a betrayal, a run-out, the last bell) and the match's end (`end`: the result's bell — the
 * standing alliances end, matches +1). `past[n]`: the record's `pact.rep`. `posted`: the match's first bell (T = bell − posted).
 * → `[{nation, from: {rate, matches}, to: {rate, matches}, steps: [{T, rate, matches, why}]}]` × NATIONS — `steps[0]` is T0
 * (the past), the last is the end. `why`: 'start' | 'betray' | 'kept' (an alliance ended without this seat betraying it,
 * incl. the partner's betrayal) | 'end'. Pure; the same log, the same steps.
 */
export function repHistory(past, log, { posted = 0, end = null } = {}) {
  const L = log ?? [], out = [];
  const ends = new Set(['betray', 'expire', 'last-bell']);
  const at = [];
  L.forEach((x, i) => { if (ends.has(x.kind) && (x.kind !== 'expire' || x.pact !== undefined) && (x.kind === 'last-bell' || x.what === 'ally')) at.push(i); });
  for (let n = 0; n < NATIONS; n++) out.push({ nation: n, from: maskedRep(past?.[n] ?? null), to: null, steps: [{ T: 0, ...pick(maskedRep(past?.[n] ?? null)), why: 'start' }] });
  let last = new Array(NATIONS).fill(null).map(() => ({ fulfilled: 0, broke: 0 }));
  for (const i of at) {
    const rows = tally(L.slice(0, i + 1)), x = L[i];
    for (let n = 0; n < NATIONS; n++) {
      const r = rows[n];
      if (r.fulfilled === last[n].fulfilled && r.broke === last[n].broke) continue;
      const why = r.broke > last[n].broke ? 'betray' : 'kept';
      out[n].steps.push({ T: x.bell - posted, ...pick(maskedRep(past?.[n] ?? null, r)), why });
    }
    last = rows.map(r => ({ fulfilled: r.fulfilled, broke: r.broke }));
  }
  const fin = tally(L, { over: end !== null });
  for (let n = 0; n < NATIONS; n++) {
    const to = maskedRep(past?.[n] ?? null, fin[n], { over: end !== null });
    if (end !== null) out[n].steps.push({ T: end - posted, ...pick(to), why: 'end' });
    out[n].to = pick(to);
  }
  return out;
}
const pick = r => ({ rate: r.rate, matches: r.matches });
/**
 * A seat's simulated past: `{rate, matches}` for persona `id` from two rolls (`roll(k)` → 0..k−1, the world's seeded pick).
 * No persona (the player): `{rate: null, matches: 0}` — "0 matches" and no rate (spec ch.3 仮面の札).
 */
export function simulatedRep(id, roll) {
  const r = PERSONA_REP.rate[id];
  if (!r) return { rate: null, matches: 0 };
  const [mlo, mhi] = PERSONA_REP.matches;
  return { rate: r[0] + roll(r[1] - r[0] + 1, 'rate'), matches: mlo + roll(mhi - mlo + 1, 'matches') };
}

/** The personas' names: Japanese, and English as the reveal says them. */
export const PERSONA_NAMES = Object.freeze({
  en: Object.freeze({ oathkeeper: 'The Oathkeeper', opportunist: 'The Opportunist', backstabber: 'The Backstabber', avenger: 'The Avenger', expander: 'The Expander', mediator: 'The Mediator' }),
  ja: Object.freeze({ oathkeeper: '誓約者', opportunist: '日和見', backstabber: '裏切り者', avenger: '復讐者', expander: '拡張家', mediator: '調停者' }),
});

/** The opinion deltas (handoff PR 3). */
export const OPINION = Object.freeze({
  /** An alliance made: both +15. Each turn of a standing alliance: both +2. */
  pact: 15, allyTurn: 2,
  /** A gift: +1 per 10 (troops or food), at most +20 a gift. */
  giftPer10: 1, giftMax: 20,
  /** A joint attack: the partner came +20, did not come −30. */
  jointCame: 20, jointMissed: -30,
  /** Damage taken: −1 per 10 troops lost, at most −40 a turn (a pair). A flag castle taken: −50. */
  lossPer10: -1, lossTurnMax: -40, castle: -50,
  /** Betrayed: −100 (the Avenger keeps it). A common enemy (both lost troops to the same nation in one turn): +10. */
  betrayed: -100, commonEnemy: 10,
  /** The bounds. */
  min: -100, max: 100,
});

/** The betrayal utility's weights and the line it must pass (handoff PR 3). */
export const BETRAY = Object.freeze({ gainX: 30, thinX: 20, opinionX: 0.5, over: 50, from: 41 });

/** The threat levels' lines (handoff PR 4's table; `near` / `check` exported for its banners). */
export const THREAT = Object.freeze({
  /** frac ≥ rising: 'rising'; ≥ near: 'near'. */
  rising: 0.5, near: 0.75,
  /** The great work: ≥ economyCheck done is 'check' (the last caravans). */
  economyCheck: 0.9,
  /** The marker: held more than half is 'near'; ≤ holdLeft turns of its hold left is 'check'. */
  holdLeft: 5,
  /** The council: chosen once is 'near'; the next council within sessionIn turns is 'check'. */
  sessionIn: 5,
});
export const LEVELS = Object.freeze([null, 'rising', 'near', 'check']);
const rank = l => LEVELS.indexOf(l ?? null);

/** The roll of an offer's answer (± this) — the score is opinion + roll. */
export const ROLL = 25;

/** The twelve set phrases (handoff PR 3), Japanese and English; phrase k is [k − 1]. No phrase says "I am human / AI". */
export const PHRASES = Object.freeze({
  ja: Object.freeze(['同盟しよう', 'あの国を一緒に叩こう', '信じて', '約束は守る', '裏切ったな', '助けて', '了解', '次はお前だ', '断る', '停戦しよう', '首位を止めよう', 'ありがとう']),
  en: Object.freeze(['Alliance?', "Let's hit them together", 'Trust me', 'I keep my word', 'You betrayed me', 'Help', 'OK', "You're next", 'No', 'Truce?', 'Stop the leader', 'Thanks']),
});
/** Phrase numbers by meaning. */
export const P = Object.freeze({ ally: 1, hit: 2, trust: 3, word: 4, betrayed: 5, help: 6, ok: 7, next: 8, no: 9, truce: 10, stop: 11, thanks: 12 });

/** A phrase's words (a number 1..12, or an emoji as it is). */
export const phraseText = (phrase, l = 'en') => (Number.isInteger(phrase) ? (PHRASES[l] ?? PHRASES.en)[phrase - 1] ?? '' : EMOJI.includes(phrase) ? phrase : '');

// ------------------------------------------------------------------ the deal
/** A seeded roll for tests and tools: `seedRand(seed)(k)` → 0..k−1 (mulberry32). The world uses its own seeded pick. */
export function seedRand(seed) {
  let a = (Number(seed) >>> 0) || 0x9e3779b9;
  return k => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    const x = ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    return k > 0 ? Math.floor(x * k) : 0;
  };
}

/**
 * The solo deal: the six personas shuffled by `rand` (rand(k) → 0..k−1), the first five to the five AI nations in nation
 * order — no repeats, one missing. → an array of NATIONS: the player's slot null.
 */
export function dealPersonas(player, rand) {
  const ids = [...PERSONA_IDS];
  for (let i = ids.length - 1; i > 0; i--) { const j = rand(i + 1); [ids[i], ids[j]] = [ids[j], ids[i]]; }
  const out = new Array(NATIONS).fill(null);
  let k = 0;
  for (let n = 0; n < NATIONS; n++) if (n !== player) out[n] = ids[k++];
  return out;
}
/** The persona dealt to nobody this match. */
export const missingPersona = personas => PERSONA_IDS.find(id => !personas.includes(id)) ?? null;

// ------------------------------------------------------------------ opinions
/** Fresh minds: `personas[n]` (null: the player); opinion[a][b] = 0; no grudges. */
export function createMinds(personas) {
  return { personas: [...personas], opinion: Array.from({ length: NATIONS }, () => new Array(NATIONS).fill(0)), grudge: Array.from({ length: NATIONS }, () => new Set()) };
}
const clamp = v => Math.max(OPINION.min, Math.min(OPINION.max, Math.round(v)));
/** opinion[a][b] moved by d (an Avenger's grudge stays at −100). */
export function addOpinion(m, a, b, d) {
  if (a === b || !(a >= 0 && a < NATIONS) || !(b >= 0 && b < NATIONS)) return;
  if (m.grudge[a].has(b)) { m.opinion[a][b] = OPINION.min; return; }
  m.opinion[a][b] = clamp(m.opinion[a][b] + d);
}
export const opinionOf = (m, a, b) => m.opinion[a]?.[b] ?? 0;

/**
 * One event into the minds (the pact log's kinds and the world's own):
 *   {kind: 'pact', a, b}               an alliance made: both +15;
 *   {kind: 'ally-turn', a, b}           a turn of a standing alliance: both +2;
 *   {kind: 'gift', a, b, troops, goods} b of a: +1 per 10, ≤ +20;
 *   {kind: 'joint-came' | 'joint-missed', a, b}   a (who offered) of b (who accepted): +20 / −30;
 *   {kind: 'castle', from, to}          to (who lost its castle) of from: −50 (an Avenger: a grudge);
 *   {kind: 'betray', a, b}              b (betrayed) of a: −100 (an Avenger: a grudge, −100 to the end); every third nation
 *                                       of a: −punishTraitor (its persona's; the player: none) — not when the betrayed was
 *                                       exiled (`mark: 0`: no mark, no blame).
 */
export function opinionEvent(m, ev) {
  const { kind, a, b } = ev;
  if (kind === 'pact') { addOpinion(m, a, b, OPINION.pact); addOpinion(m, b, a, OPINION.pact); }
  else if (kind === 'ally-turn') { addOpinion(m, a, b, OPINION.allyTurn); addOpinion(m, b, a, OPINION.allyTurn); }
  else if (kind === 'gift') addOpinion(m, b, a, Math.min(OPINION.giftMax, Math.floor(((Number(ev.troops) || 0) + (Number(ev.goods) || 0)) / 10) * OPINION.giftPer10));
  else if (kind === 'joint-came') addOpinion(m, a, b, OPINION.jointCame);
  else if (kind === 'joint-missed' && !ev.betrayed) addOpinion(m, a, b, OPINION.jointMissed);
  else if (kind === 'castle') {
    addOpinion(m, ev.to, ev.from, OPINION.castle);
    // (the Avenger hunts whoever took its castle to the end, as a betrayer)
    if (PERSONA[m.personas[ev.to]]?.grudge && ev.from >= 0 && ev.from < NATIONS) { m.grudge[ev.to].add(ev.from); m.opinion[ev.to][ev.from] = OPINION.min; }
  }
  else if (kind === 'betray') {
    addOpinion(m, b, a, OPINION.betrayed);
    if (PERSONA[m.personas[b]]?.grudge) { m.grudge[b].add(a); m.opinion[b][a] = OPINION.min; }
    // (breaking a pact with an exiled nation carries no mark, and the others do not hold it against the breaker)
    if (ev.mark !== 0) for (let c = 0; c < NATIONS; c++) if (c !== a && c !== b) addOpinion(m, c, a, -(PERSONA[m.personas[c]]?.punishTraitor ?? 0));
  }
}

/**
 * A turn's damage into the minds: `losses` = `[{from, to, troops}]` (who lost how many to whom this turn). Each victim of
 * a pair −1 per 10 troops, at most −40 a turn; two victims of the same nation in the same turn +10 each other.
 */
export function lossTurn(m, losses) {
  const by = new Map();
  for (const x of losses ?? []) {
    if (!(x.troops > 0) || x.from === x.to) continue;
    const k = `${x.from}>${x.to}`;
    by.set(k, { from: x.from, to: x.to, troops: (by.get(k)?.troops ?? 0) + x.troops });
  }
  const victims = new Map();
  for (const x of by.values()) {
    addOpinion(m, x.to, x.from, Math.max(OPINION.lossTurnMax, Math.floor(x.troops / 10) * OPINION.lossPer10));
    victims.set(x.from, [...(victims.get(x.from) ?? []), x.to]);
  }
  for (const vs of victims.values()) for (const a of vs) for (const b of vs) if (a !== b) addOpinion(m, a, b, OPINION.commonEnemy);
}

// ------------------------------------------------------------------ threats (the five paths; PR 4 reuses these)
/**
 * One path's level for one nation: `x` = a demowar.mjs pathFracs row (`{path, frac, k?, need?, held?, hold?}`), `g` = the
 * goal record (for the territory's hold count and the council's next session), `bell` = now. → null | 'rising' | 'near' | 'check'.
 *   territory    check: holds the need's castles (the last ones counting down); near: frac ≥ 0.75, or need − 1 held long.
 *   science      check: one tech short and its research over half (`sciPart`, the world's; the page has none) — or none
 *                short; near: one tech short (2/3). Announced (`hold`): check, only the hold of its castle is missing.
 *   economy      check: ≥ 90 %; near: ≥ 75 %.
 *   exploration  check: ≤ holdLeft turns of the hold left; near: more than half held.
 *   diplomacy    check: chosen once and the next council within sessionIn turns; near: chosen once.
 */
export function pathThreat(x, { g = null, bell = null, sciPart = null, nation = null } = {}) {
  if (!x || !(x.frac > 0)) return null;
  const f = x.frac;
  let near = f >= THREAT.near, check = f >= 1;
  if (x.path === 'territory') {
    const pr = (g?.progress ?? []).find(y => y.nation === nation), need = x.need ?? 0;
    if (need > 0 && (x.k ?? 0) >= need) check = true;
    if (need > 0 && (pr?.capturedLong ?? 0) >= need - 1 && need > 1) near = true;
  } else if (x.path === 'science') {
    const need = x.need ?? 3;
    if ((x.k ?? 0) >= need - 1) { near = true; if ((sciPart !== null && sciPart >= 0.5) || x.hold > 0) check = true; }
  } else if (x.path === 'economy') {
    if (f >= THREAT.economyCheck) check = true;
  } else if (x.path === 'exploration') {
    const hold = x.hold ?? 0, held = x.held ?? 0;
    if (hold > 0 && held * 2 > hold) near = true;
    if (hold > 0 && held > 0 && hold - held <= THREAT.holdLeft) check = true;
  } else if (x.path === 'diplomacy') {
    near = true;
    const next = g?.diplomacy?.nextSession;
    if (Number.isInteger(next) && Number.isInteger(bell) && next - bell <= THREAT.sessionIn) check = true;
  }
  return check ? 'check' : near ? 'near' : f >= THREAT.rising ? 'rising' : null;
}

/**
 * Every nation's threat (pure, from the goal record `g` at `bell`): `[{nation, level, path, frac, paths: [{path, frac,
 * level}]}]` — `level`/`path`: the highest level over its paths (then the higher frac, then PATH_KEYS order).
 * `sciPart[n]`: the world's share of the research toward nation n's next tech (optional).
 */
export function threatsOf(g, bell, { sciPart = null } = {}) {
  const out = [];
  for (let n = 0; n < NATIONS; n++) {
    const paths = pathFracs(g, n).map(x => ({ path: x.path, frac: x.frac, level: pathThreat(x, { g, bell, nation: n, sciPart: x.path === 'science' && sciPart ? sciPart[n] ?? null : null }) }));
    const top = [...paths].sort((a, b) => rank(b.level) - rank(a.level) || b.frac - a.frac || PATH_KEYS.indexOf(a.path) - PATH_KEYS.indexOf(b.path))[0] ?? null;
    out.push({ nation: n, level: top?.level ?? null, path: top?.path ?? null, frac: top?.frac ?? 0, paths });
  }
  return out;
}

/** The nation the others stop: the highest level of 'near' or 'check' (then the higher frac, then the lower nation), or null. */
export function leaderOf(threats, { not = null } = {}) {
  return [...(threats ?? [])].filter(t => rank(t.level) >= rank('near') && t.nation !== not)
    .sort((a, b) => rank(b.level) - rank(a.level) || b.frac - a.frac || a.nation - b.nation)[0] ?? null;
}
/** Whether a level is 'near' or above. */
export const isNear = l => rank(l) >= rank('near');

/** The strongest nation by its best path's frac (then the lower nation), among `among` (nations). */
export function strongestOf(threats, among) {
  return [...(threats ?? [])].filter(t => among.includes(t.nation)).sort((a, b) => b.frac - a.frac || a.nation - b.nation)[0]?.nation ?? null;
}

// ------------------------------------------------------------------ decisions
/** The betrayal utility (handoff PR 3): gain × 30 + thinness × 20 − opinion × 0.5 + betrayBias (+ Pot PR 3's `pot`: breakPot). gain, thin ∈ [0, 1]. */
export const betrayalU = ({ gain = 0, thin = 0, opinion = 0, bias = 0, pot = 0 }) => gain * BETRAY.gainX + thin * BETRAY.thinX - opinion * BETRAY.opinionX + bias + pot;

/**
 * Whether persona `id` betrays at match turn T with utility U: U > 50 inside its window (else T ≥ 41), never from `lastBell`
 * on. `near` (judge-lines, owner Q-JL-2 (b)): another nation is near a win — a persona with `earlyFrom` may then betray from
 * that T (a match an early path decides before T41 had no betrayal at all).
 */
export function wantsBetray(id, { T, U, lastBell = 60, near = false }) {
  const p = PERSONA[id];
  if (!p || p.betrayBias <= -999 || !Number.isInteger(T) || T >= lastBell) return false;
  const [lo0, hi] = p.betrayWindow ?? [BETRAY.from, lastBell - 1];
  const lo = near && Number.isInteger(p.earlyFrom) ? Math.min(lo0, p.earlyFrom) : lo0;
  return T >= lo && T <= hi && U > BETRAY.over;
}

/**
 * Whether persona `id` takes an offer of `kind` from `from`: opinion + roll (±ROLL, the world's seeded roll in
 * [−ROLL, ROLL]) + the coalition's pull ≥ acceptAlly. `leader`: the nation near a win (or null); `stop`: whether this AI
 * joined the coalition against it; `strongest`: the strongest other nation (the Opportunist's favourite); `T`.
 */
export function acceptScore(id, { kind = 'ally', opinion = 0, roll = 0, leader = null, stop = false, from, strongest = null, T = 0, share = null, rate = null, pSelf = 0, pFrom = 0, pay = 0 }) {
  const p = PERSONA[id];
  if (!p) return -Infinity;
  let s = opinion + roll;
  // (Pot PR 3: an alliance's share, weighed against going alone — PERSONA_SHARE: the share as a signal discounted by the
  //  proposer's shown rate, the rate itself, and the share's expected value in the pot)
  const w = PERSONA_SHARE[id];
  if (kind === 'ally' && w && SHARE_PULL[share] !== undefined) {
    const keep = keepOf(rate);
    s += Math.round(w.shareX * SHARE_PULL[share] * keep / keepOf(null) + w.rateX * ((Number.isInteger(rate) ? rate : POT_MIND.unknownRate) - POT_MIND.unknownRate)
      + w.potX * shareValue(share, { pSelf, pOther: pFrom, keepOther: keep, keepSelf: w.keep, pay }));
  }
  if (kind === 'truce') s += 15;
  if (kind === 'joint') s += 10;
  if (p.quietUntil && T < p.quietUntil) s -= 40;
  if (p.followStrongest && from === strongest) s += 25;
  if (leader !== null && stop) s += from === leader ? (p.followStrongest ? 0 : -45) : 15;
  return s;
}
export const wantsAccept = (id, o) => acceptScore(id, o) >= (PERSONA[id]?.acceptAlly ?? Infinity);

/** Whether persona `id` says yes to an alliance's extension: its `extend` chance (roll 0..99), not with a nation it stops, not below −20. */
export function wantsExtend(id, { roll = 0, opinion = 0, partnerIsLeader = false, stop = false }) {
  const p = PERSONA[id];
  if (!p || opinion < -20 || (partnerIsLeader && stop)) return false;
  return roll < Math.round(p.extend * 100);
}

/**
 * Who persona `id` (nation n) offers a pact to now, or null: `open` = the nations it may offer to (no pact, no mark); the
 * Opportunist the strongest; while stopping a leader, never the leader; else the highest opinion (+ `jitter`, then the
 * lower nation).
 * The kind: a truce for the Mediator toward a nation it has fought (opinion < 0), else an alliance.
 */
export function offerChoice(m, n, { open, leader = null, stop = false, strongest = null, T = 0, jitter = null }) {
  const id = m.personas[n], p = PERSONA[id];
  if (!p || (p.quietUntil && T < p.quietUntil)) return null;
  let list = open.filter(x => x !== n && !(stop && x === leader));
  if (!list.length) return null;
  if (p.followStrongest && strongest !== null && list.includes(strongest)) list = [strongest];
  // (`jitter[x]`: the world's seeded 0..9 a nation — equal opinions do not always fall to the lowest nation)
  const score = x => opinionOf(m, n, x) + (jitter?.[x] ?? 0);
  const to = [...list].sort((a, b) => score(b) - score(a) || a - b)[0];
  if (opinionOf(m, n, to) < -30 && !p.offersTruce) return null;
  return { to, kind: p.offersTruce && opinionOf(m, n, to) < 0 ? 'truce' : 'ally' };
}

/** A nation's vote at the T45 exile vote (AI): the nation near a win (not itself) if any, else its lowest opinion (then the lower nation). */
export function exileVoteOf(m, n, { leader = null } = {}) {
  if (leader !== null && leader !== n) return leader;
  const others = Array.from({ length: NATIONS }, (_, x) => x).filter(x => x !== n);
  return others.sort((a, b) => opinionOf(m, n, a) - opinionOf(m, n, b) || a - b)[0];
}

/** An answer's reply delay: 1 or 2 turns (r: the world's seeded roll, any integer). */
export const replyDelay = r => 1 + (Math.abs(Math.trunc(r)) % 2);

// ------------------------------------------------------------------ phrases
/**
 * What persona `id` says (a phrase number or an emoji) in a situation, seeded by `roll` (0..99):
 *   offer-ally, offer-truce, offer-joint, accept, decline, betrayed, stop, thanks, came, missed, help.
 */
export function phraseFor(id, what, roll = 0) {
  const r = Math.abs(Math.trunc(roll)) % 100;
  switch (what) {
    case 'offer-ally': return id === 'backstabber' && r < 50 ? P.trust : P.ally;
    case 'offer-truce': return P.truce;
    case 'offer-joint': return P.hit;
    case 'accept': return id === 'oathkeeper' ? P.word : id === 'backstabber' ? P.trust : r < 50 ? P.ok : '🤝';
    case 'decline': return id === 'expander' && r < 50 ? '👎' : P.no;
    case 'betrayed': return id === 'avenger' ? P.next : r < 50 ? P.betrayed : '😠';
    case 'stop': return P.stop;
    case 'thanks': return r < 50 ? P.thanks : '🙏';
    case 'came': return id === 'oathkeeper' ? P.word : '👍';
    case 'missed': return '👎';
    case 'help': return P.help;
    default: return null;
  }
}

/**
 * Persona `id`'s answer to a phrase `said` by another nation (seeded `roll` 0..99): `opinion` of the speaker, `allied`
 * (a pact with it), `stop` (in the coalition against a leader), `leader` (whether the speaker is that leader). → a phrase /
 * emoji, or null (no answer).
 */
export function replyTo(id, said, { roll = 0, opinion = 0, allied = false, stop = false, leader = false } = {}) {
  const r = Math.abs(Math.trunc(roll)) % 100, warm = opinion >= 10 || allied;
  switch (said) {
    case P.ally: case P.truce: return null;   // (an offer's words: the offer itself is answered)
    case P.hit: return warm && !leader ? P.ok : P.no;
    case P.trust: return id === 'oathkeeper' ? (warm ? P.word : '👎') : id === 'backstabber' ? P.trust : warm ? '👍' : r < 50 ? '👎' : null;
    case P.word: return warm ? (id === 'oathkeeper' ? P.word : '👍') : id === 'avenger' ? '😠' : null;
    case P.betrayed: return id === 'backstabber' ? (r < 50 ? P.trust : null) : id === 'avenger' ? P.next : r < 50 ? '😠' : null;
    case P.help: return allied ? P.ok : warm && r < 50 ? '🙏' : P.no;
    case P.ok: case P.thanks: return warm && r < 50 ? '👍' : null;
    case P.next: return id === 'avenger' || id === 'expander' ? P.next : '😠';
    case P.no: return r < 30 ? '👎' : null;
    case P.stop: return leader ? P.no : stop || id === 'mediator' ? P.ok : id === 'opportunist' ? (r < 50 ? P.ok : null) : r < 30 ? '👍' : null;
    case '👍': case '🤝': case '🙏': return warm ? '👍' : null;
    case '👎': case '😠': case '⚔️': return id === 'avenger' || id === 'expander' ? '⚔️' : opinion < 0 ? '😠' : null;
    default: return null;
  }
}
