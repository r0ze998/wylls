// AI General arena, Phase 1: the public leaderboard and the 戦績ホール (Hall of Records) as ONE static JSON file —
// what the read-only hall page (permutation-server/web/frontier/hall.html, loaded only when opened) shows.
//
// Owner decisions 4 and 5: the hall is the public showcase of Generals' records and of the looks (cosmetics) their
// creators chose to show there — the map keeps Q3 (a), looks drawn on their owner's screen only; the surface has
// no crypto / wallet / chain / gas word (generals.mjs SURFACE_BANNED; checked over the whole file here), and no
// price: test phase, play coins only, nothing in the hall is for sale.
//
// Each card in the file carries its body, so the page re-computes every card ID (sha256 of the canonical body) and
// shows a card whose ID does not match as altered. A third party with a node of the world re-checks the lines
// themselves with `scripts/ai-general.mjs check-card` (record.mjs checkCard).
import { COSMETICS, COSMETIC_SLOTS } from '../../../../permutation-server/web/frontier/fcosmetics.mjs';
import { bannedWordIn, publicGeneral } from './generals.mjs';
import { cardBody, cardId, matchScore, TIERS } from './record.mjs';
import { leaderboard, rateCards, RATING } from './rating.mjs';

export const HALL_SCHEMA = 'wylls-hall-v1';

/** A creator's hall showcase: the looks shown on the General's hall card (never on the map). → normalised or throws. */
export function normaliseShowcase(s) {
  const out = {};
  for (const slot of COSMETIC_SLOTS) {
    const v = s?.[slot] ?? null;
    if (v !== null && !COSMETICS[slot].includes(v)) throw new Error(`showcase.${slot}: ${v} is not a look (${COSMETICS[slot].join(', ')})`);
    out[slot] = v;
  }
  return out;
}

/** Every string in `v` (keys and values) that carries a surface-banned word: [] when the file is clean. */
export function surfaceProblems(v, path = '$') {
  const out = [];
  const visit = (x, p) => {
    if (typeof x === 'string') { const w = bannedWordIn(x); if (w) out.push(`${p}: "${w}"`); }
    else if (Array.isArray(x)) x.forEach((y, i) => visit(y, `${p}[${i}]`));
    else if (x && typeof x === 'object') for (const [k, y] of Object.entries(x)) { const w = bannedWordIn(k); if (w) out.push(`${p}.${k} (key): "${w}"`); visit(y, `${p}.${k}`); }
  };
  visit(v, path);
  return out;
}

/** Fields of a card a public file may carry under neutral names: `player` → `checkKey`, `proof` stays (record IDs). */
const publicCard = (c, score) => {
  const b = cardBody(c);
  // (owner Q-V703-5: the season verifier report's sha256 is in the public file, so a third party tells B from C;
  //  Q-V703-7 (a): checkKey, match.season and the proofs stay in the file for re-checks — the page never shows them)
  const sv = c.checks?.seasonVerifier;
  return { id: c.id, tier: c.tier, tierMeaning: TIERS[c.tier], rated: c.tier === 'A' && !c.fairPlay?.flagged && c.match?.smoke !== true /* (verify-703-delta: as rating.mjs ratedTier — a flagged or smoke A card is not rated) */, points: score.total, score,
    verifierReport: sv?.pass === true && typeof sv.reportDigest === 'string' ? { sha256: sv.reportDigest, season: sv.season ?? null } : null, body: { ...b, player: undefined, checkKey: b.player }, linesChecked: (c.checks?.lines ?? []).map(x => x.ok) };
};

/**
 * (verify-pr703) What the hall takes from a card FILE before it rates it — the file's own `tier` is somebody's word, so
 * the parts the hall can hold itself are held here; a card that fails is refused by name (the export stops):
 *   - the ID is the digest of the body (an edited line without a new ID);
 *   - the card's General is in the register and the card's play key is THAT General's (a card naming one General over
 *     another player's key and lines);
 *   - no card twice, no General twice in one match, and no record (`proof`) under two cards of one General (the same
 *     records re-issued as a second match).
 * It does not re-derive the lines: that needs the world's node (`ai-general.mjs check-card`).
 */
export function hallCardProblems(register, cards) {
  const out = [], ids = new Set(), inMatch = new Set(), proofs = new Map();
  for (const c of cards) {
    const say = why => out.push(`${c?.id ?? '?'}: ${why}`);
    let id = null;
    try { id = cardId(c); } catch { /* not a card */ }
    if (id === null || id !== c.id) { say('the ID does not match the contents'); continue; }
    const g = register.generals?.[c.general];
    if (!g) say('its General is not in the register');
    else if (g.playKey !== c.player) say('its play key is not its General\'s');
    if (ids.has(c.id)) say('listed twice'); ids.add(c.id);
    const m = `${c.general}@${c.match?.world}`;
    if (inMatch.has(m) && !out.at(-1)?.endsWith('listed twice')) say(`a second card of ${c.general} in match ${c.match?.world}`); inMatch.add(m);
    for (const p of new Set((c.lines ?? []).flatMap(l => l.proof ?? []))) {
      const k = `${c.general}|${p}`, first = proofs.get(k);
      if (first !== undefined && first !== c.id) { say(`a record already on card ${first}`); break; }
      proofs.set(k, c.id);
    }
  }
  return out;
}

/**
 * The hall file from the register and the checked cards. `now`: the export time; `params`: prize-params.json (the
 * PROVISIONAL point weights). Throws when any string of the result would put a banned word on the surface.
 */
export function buildHall({ register, cards, params, now = Date.now(), opts = RATING }) {
  const gens = register.generals;
  const refused = hallCardProblems(register, cards);
  if (refused.length) throw new Error(`hall: cards refused: ${refused.slice(0, 5).join('; ')}`);
  const creatorOf = id => gens[id]?.creator ?? `?${id}`;
  const { rows, excluded } = rateCards(cards, { creatorOf, params, opts, asOf: now });
  const board = leaderboard(rows, opts);
  const generals = Object.values(gens).filter(g => g.status !== 'registered' || rows.has(g.id)).map(g => ({
    ...publicGeneral(g), showcase: normaliseShowcase(g.showcase ?? {}),
    standing: board.find(b => b.id === g.id) ?? null,
  })).sort((a, b) => (a.id < b.id ? -1 : 1));
  const hall = {
    schema: HALL_SCHEMA, generatedAt: now, testArena: true,
    notice: {
      ja: 'テスト用アリーナの記録です。プレイ用コインのみ・実際のお金は使いません。掲載内容は販売していません。',
      en: 'Records of the local test arena. Play coins only, no real money. Nothing here is for sale.',
    },
    rules: { ...Object.fromEntries(Object.entries(opts)), pointWeights: { capture: params.contribution.capture.points, reinforcementPer100: params.contribution.reinforcement.pointsPer100Troops, reinforcementMaxPerProvince: params.contribution.reinforcement.maxPerProvince } },
    leaderboard: board,
    generals,
    cards: [...cards].sort((a, b) => (b.match.endedAt ?? 0) - (a.match.endedAt ?? 0) || (a.id < b.id ? -1 : 1)).map(c => publicCard(c, matchScore(c, params))),
    excludedPairings: excluded,
  };
  const problems = surfaceProblems(hall);
  if (problems.length) throw new Error(`hall: surface words: ${problems.slice(0, 5).join('; ')}`);
  return hall;
}

/** Set the looks a General's creator shows in the hall (never on the map: COSMETICS-OWNER-ONLY.md stays as it is). */
export function setShowcase(register, id, looks) {
  const g = register.generals?.[id];
  if (!g) throw new Error(`${id} is not registered`);
  g.showcase = normaliseShowcase(looks);
  return g;
}
