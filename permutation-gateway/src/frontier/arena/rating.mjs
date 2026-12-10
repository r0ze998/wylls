// AI General arena, Phase 1: rating with an uncertainty, and the anti-smurf / anti-win-trading rules of the
// leaderboard (owner directive (c)).
//
// Rating: Glicko-2 (M. Glickman, "Example of the Glicko-2 system", glicko.net/glicko/glicko2.pdf) — the system
// Lichess uses; every General has a rating r, a deviation RD (the uncertainty shown as "r ± 2·RD") and a volatility.
// One match = one rating period. A match of many nations is scored pairwise (the usual free-for-all reduction):
// between two rated participants, the one with more verified points wins (1), equal points draw (½).
//
// Who is paired (anti-farming):
//   - only cards of tier A (Q-V703-5: B is display-only), not fair-play-flagged (record.mjs, fairplay.mjs), not a smoke match (Q-AIM-17);
//   - the match score is record.mjs matchScore: verified points MIXED with the nation's result (owner Q-AIM-3 (c));
//   - never two Generals of the SAME CREATOR (same-owner farming), never two of the SAME NATION in that match (allies);
//   - at most PAIR_CAP_PER_DAY rated pairings between the same two creators per UTC day (win-trading by repetition).
// Who is ranked (anti-smurf; Lichess "provisional" while RD is high, Lux/Kaggle "needs many games"):
//   - at least MIN_MATCHES rated matches, RD ≤ RANKED_RD, at least MIN_OPPONENT_CREATORS distinct opponent creators,
//     and no single opponent creator above MAX_OPPONENT_SHARE of its pairings. Others are listed as provisional.
// Order: by the conservative value r − 2·RD (TrueSkill-style leaderboards rank by μ − kσ), then r.
// Every ★ is not an owner decision (Q-AIM-n).
import { matchScore } from './record.mjs';

export const RATING = Object.freeze({
  initial: 1500, initialRd: 350, initialVol: 0.06,
  /** ★ Q-AIM-10 Glicko-2 system constant (Glickman suggests 0.3–1.2). */
  tau: 0.5,
  /** ★ Q-AIM-10 Lichess: provisional while RD > 110. */
  rankedRd: 110,
  /** ★ Q-AIM-11 rated matches before a General is ranked. */
  minMatches: 5,
  /** ★ Q-AIM-11 distinct opponent creators before a General is ranked. */
  minOpponentCreators: 3,
  /** ★ Q-AIM-12 at most this share of a General's rated pairings may be against one opponent creator. */
  maxOpponentShare: 0.5,
  /** ★ Q-AIM-12 rated pairings between the same two creators per UTC day. */
  pairCapPerDay: 3,
  /** RD never grows past the initial value. */
  maxRd: 350,
  /** owner Q-V703-8 (a), 2026-12-11 (Lichess-style): every idle week without a rated match is one empty Glicko-2 period (RD widens). */
  idlePeriodDays: 7,
  /** owner Q-V703-8 (a): a General with no rated match for this many days is provisional again (the named "N idle days"). */
  idleProvisionalDays: 30,
});
const SCALE = 173.7178;

/** One Glicko-2 rating period for `p = {r, rd, vol}` against `games = [{r, rd, s}]` → the new {r, rd, vol}. */
export function glicko2(p, games, { tau = RATING.tau } = {}) {
  const mu = (p.r - 1500) / SCALE, phi = p.rd / SCALE, sigma = p.vol;
  if (!games.length) return { r: p.r, rd: Math.min(RATING.maxRd, Math.sqrt(phi * phi + sigma * sigma) * SCALE), vol: sigma };
  const g = ph => 1 / Math.sqrt(1 + 3 * ph * ph / (Math.PI * Math.PI));
  let vInv = 0, sum = 0;
  for (const o of games) {
    const muj = (o.r - 1500) / SCALE, phij = o.rd / SCALE, gj = g(phij), E = 1 / (1 + Math.exp(-gj * (mu - muj)));
    vInv += gj * gj * E * (1 - E); sum += gj * (o.s - E);
  }
  const v = 1 / vInv, delta = v * sum, a = Math.log(sigma * sigma);
  const f = x => (Math.exp(x) * (delta * delta - phi * phi - v - Math.exp(x))) / (2 * (phi * phi + v + Math.exp(x)) ** 2) - (x - a) / (tau * tau);
  let A = a, B;
  if (delta * delta > phi * phi + v) B = Math.log(delta * delta - phi * phi - v);
  else { let k = 1; while (f(a - k * tau) < 0) k++; B = a - k * tau; }
  let fA = f(A), fB = f(B);
  for (let i = 0; i < 100 && Math.abs(B - A) > 1e-6; i++) {
    const C = A + (A - B) * fA / (fB - fA), fC = f(C);
    if (fC * fB <= 0) { A = B; fA = fB; } else fA /= 2;
    B = C; fB = fC;
  }
  const vol = Math.exp(A / 2), phiStar = Math.sqrt(phi * phi + vol * vol), phiNew = 1 / Math.sqrt(1 / (phiStar * phiStar) + 1 / v);
  const muNew = mu + phiNew * phiNew * sum;
  return { r: muNew * SCALE + 1500, rd: Math.min(RATING.maxRd, phiNew * SCALE), vol };
}

// (owner Q-V703-5 (a), 2026-12-11: only A is rated — B is shown, not rated)
const ratedTier = c => c.tier === 'A' && !c.fairPlay?.flagged && c.match?.smoke !== true;

/**
 * Rate every General over `cards` (checked 戦績カード, any order) with `creatorOf(generalId)` (the register).
 * Matches are taken in order of their end. → {rows: Map(id → row), excluded: [{match, a, b, why}]}.
 */
/** Widen `r`'s RD for the idle weeks between its last rated match and `at` (empty Glicko-2 periods, at most 104). */
function widenIdle(r, at, opts) {
  if (r.lastPlayedAt === undefined || !(at > r.lastPlayedAt)) return;
  const periods = Math.min(104, Math.floor((at - r.lastPlayedAt) / (opts.idlePeriodDays * 86_400_000))) - (r.idleWidened ?? 0);
  for (let i = 0; i < periods; i++) Object.assign(r, glicko2(r, [], { tau: opts.tau }));
  if (periods > 0) r.idleWidened = (r.idleWidened ?? 0) + periods;
}

export function rateCards(cards, { creatorOf, params, opts = RATING, asOf = null } = {}) {
  const rows = new Map();
  const row = id => { if (!rows.has(id)) rows.set(id, { id, r: opts.initial, rd: opts.initialRd, vol: opts.initialVol, matches: 0, cards: 0, preview: 0, pairings: 0, opponents: new Map(), wins: 0, draws: 0, losses: 0 }); return rows.get(id); };
  const byMatch = new Map();
  for (const c of cards) {
    row(c.general).cards++;
    if (!ratedTier(c)) { row(c.general).preview++; continue; }
    if (!byMatch.has(c.match.world)) byMatch.set(c.match.world, []);
    byMatch.get(c.match.world).push(c);
  }
  const excluded = [], pairDay = new Map();
  const matches = [...byMatch.entries()].sort(([wa, a], [wb, b]) => (a[0].match.endedAt ?? 0) - (b[0].match.endedAt ?? 0) || (wa < wb ? -1 : 1));
  for (const [world, list] of matches) {
    // (owner Q-AIM-6, 2026-12-11: a new version of a General — a persona change — puts its rating back to provisional:
    //  the deviation back to the start, the counts that make it ranked back to zero; the rating value itself is kept)
    for (const c of list) {
      const r = row(c.general), v = Number(c.generalVersion ?? 1);
      if (r.version !== undefined && v > r.version) Object.assign(r, { rd: opts.initialRd, vol: opts.initialVol, matches: 0, pairings: 0, opponents: new Map(), resetAt: world });
      if (r.version === undefined || v > r.version) r.version = v;
    }
    // (Q-V703-8: RD widened for each participant's idle weeks before this match)
    const endedAt = list[0].match.endedAt ?? 0;
    for (const c of list) widenIdle(row(c.general), endedAt, opts);
    const pts = new Map(list.map(c => [c.general, matchScore(c, params).total]));
    const games = new Map(list.map(c => [c.general, []]));
    const day = Math.floor((list[0].match.endedAt ?? 0) / 86_400_000);
    for (let i = 0; i < list.length; i++) for (let j = i + 1; j < list.length; j++) {
      const a = list[i], b = list[j], ca = creatorOf(a.general), cb = creatorOf(b.general);
      let why = null;
      if (a.general === b.general) why = 'same General twice';
      else if (ca === cb) why = 'same creator';
      else if (a.match.nation === b.match.nation) why = 'same nation (allies)';
      else {
        const k = `${[ca, cb].sort().join('|')}@${day}`;
        if ((pairDay.get(k) ?? 0) >= opts.pairCapPerDay) why = 'pairing cap of the day';
        else pairDay.set(k, (pairDay.get(k) ?? 0) + 1);
      }
      if (why) { excluded.push({ match: world, a: a.general, b: b.general, why }); continue; }
      const s = pts.get(a.general) > pts.get(b.general) ? 1 : pts.get(a.general) < pts.get(b.general) ? 0 : 0.5;
      const ra = row(a.general), rb = row(b.general);
      games.get(a.general).push({ r: rb.r, rd: rb.rd, s, opp: cb });
      games.get(b.general).push({ r: ra.r, rd: ra.rd, s: 1 - s, opp: ca });
    }
    // one rating period: every participant updated from the ratings BEFORE the match
    const next = new Map();
    for (const c of list) { const g = games.get(c.general); if (g.length) next.set(c.general, glicko2(row(c.general), g, { tau: opts.tau })); }
    for (const [id, n] of next) {
      const r = row(id), g = games.get(id);
      Object.assign(r, n); r.matches++; r.pairings += g.length; r.lastPlayedAt = endedAt; r.idleWidened = 0;
      for (const x of g) { r.opponents.set(x.opp, (r.opponents.get(x.opp) ?? 0) + 1); if (x.s === 1) r.wins++; else if (x.s === 0) r.losses++; else r.draws++; }
    }
  }
  // (Q-V703-8: as of the export, the idle weeks since each General's last rated match widen its RD too, and the idle days count)
  if (asOf !== null) for (const r of rows.values()) { widenIdle(r, asOf, opts); r.idleDays = r.lastPlayedAt === undefined ? null : Math.floor((asOf - r.lastPlayedAt) / 86_400_000); }
  return { rows, excluded };
}

/** Why a General is not ranked yet (empty: ranked). */
export function provisionalWhy(r, opts = RATING) {
  const why = [];
  if (r.matches < opts.minMatches) why.push(`rated matches ${r.matches}/${opts.minMatches}`);
  if (r.rd > opts.rankedRd) why.push(`uncertainty ±${Math.round(2 * r.rd)} (ranked at ±${2 * opts.rankedRd} or less)`);
  if (r.opponents.size < opts.minOpponentCreators) why.push(`opponent creators ${r.opponents.size}/${opts.minOpponentCreators}`);
  const top = Math.max(0, ...r.opponents.values());
  if (r.pairings && top / r.pairings > opts.maxOpponentShare) why.push(`one opponent creator is ${Math.round(100 * top / r.pairings)} % of its games`);
  if (r.idleDays != null && r.idleDays >= opts.idleProvisionalDays) why.push(`idle ${r.idleDays} days (provisional after ${opts.idleProvisionalDays})`);
  return why;
}

/** The leaderboard: ranked rows by r − 2·RD (then r, then id), then the provisional ones. */
export function leaderboard(rows, opts = RATING) {
  const all = [...rows.values()].map(r => {
    const why = provisionalWhy(r, opts);
    return { id: r.id, rating: Math.round(r.r), rd: Math.round(r.rd), interval: Math.round(2 * r.rd), idleDays: r.idleDays ?? null, conservative: Math.round(r.r - 2 * r.rd), matches: r.matches, cards: r.cards, preview: r.preview,
      wins: r.wins, draws: r.draws, losses: r.losses, opponentCreators: r.opponents.size, ranked: why.length === 0, provisional: why };
  });
  const cmp = (a, b) => b.conservative - a.conservative || b.rating - a.rating || (a.id < b.id ? -1 : 1);
  const ranked = all.filter(x => x.ranked).sort(cmp).map((x, i) => ({ ...x, rank: i + 1 }));
  return [...ranked, ...all.filter(x => !x.ranked).sort(cmp).map(x => ({ ...x, rank: null }))];
}
