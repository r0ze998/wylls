// AI General arena, Phase 1: the 戦績カード (record card) — one General's verifiable record of one match (one local
// TEST world), built on achievements.mjs (its ledger lines and `Deriver.verifyLine`).
//
//   body  = { schema, general, generalVersion, personaDigest, player, match: {world, season, nation, startedAt, endedAt},
//             lines: [{kind, p, q, nation, quantity, unit, bell, host, proof: [record ids]}], fairPlay }
//   id    = "R-" + base32(sha256(canonical(body)))[0..16]      — the card's ID: any change of the body changes it
//   card  = { ...body, id, checks: {lines: [{ok, problems}], seasonVerifier, checkedAt}, tier }
//
//   `player` is the General's public play key, `proof` the transaction signatures a line rests on: with them and a
//   node of that world, anyone re-derives every line (verifyCard → Deriver.verifyLine), as the prize ledger does.
//   The first line is always the participation line `joined` (the General's Citizen record exists in that world, in
//   that nation): a card without a capture still proves the General played.
//
// The 3-tier badge (owner directive (c)):
//   A  line-verifiable      every line, the participation line included, re-derives from the world's records
//   B  season verifier PASS not every line re-derived, but the world's season verifier (frontier-verify) PASSED
//                           on this world's season: `seasonVerifier = {pass: true, season, reportDigest}`
//   C  preview              neither: shown, never rated
// (The letters are the directive's; whether B should outrank A is Q-AIM-1.)
import { decodeAccount } from '../../../client/src/frontier/codec.mjs';
import { encode as base58 } from '../../../client/src/base58.mjs';
import { digestHex, shortId } from './canonical.mjs';
import { keepProvincesOf } from './world-io.mjs';

export const RECORD_CARD_SCHEMA = 'wylls-record-card-v1';
export const TIERS = Object.freeze({ A: 'line-verifiable', B: 'season-verifier-pass', C: 'preview' });
export const JOINED = 'joined';

/** A ledger line of achievements.mjs → the card's line (only the General's own lines are given here). */
export const cardLine = l => ({ kind: l.kind, p: l.province.p, q: l.province.q, nation: l.nation, quantity: l.quantity, unit: l.unit, bell: l.bell, host: String(l.host), proof: [...l.signatures] });

/** The participation line of `playKey` in `nation`. */
export const joinedLine = nation => ({ kind: JOINED, p: 0, q: 0, nation, quantity: 1, unit: 'match', bell: 0, host: '0', proof: [] });

/**
 * The card's body and ID. `general`: the General ID record (generals.mjs); `match`: {world, season, nation,
 * startedAt, endedAt} (world: the operator's name of the run; season: "<program id>:<season id>", as the verifier's report names it —
 * local TEST worlds reuse one program and season id, so in a local arena a B binds to the run only by the operator's
 * word: Q-AIM-2); `lines`: achievements.mjs lines (only those whose wallet is the General's play key are kept);
 * `fairPlay`: fairPlaySummary() of its events in the match; `match.result` (owner Q-AIM-3 (c)): the NATION's result —
 * `{keepsHeld, keepsTotal, goal}`: keeps the General's nation holds at the end / keeps opened (re-counted from the
 * world's Province accounts by checkCard), and the world-goal judge's word on the nation ('achieved' | 'missed' | null;
 * the flag-keeps judge runs off chain in the launcher, so this part is the operator's word, not re-derived).
 */
export function buildCard({ general, match, lines = [], fairPlay = null }) {
  if (!general?.id || !general.playKey) throw new Error('record card: a General ID record is required');
  if (typeof match?.world !== 'string' || !Number.isInteger(match.nation)) throw new Error('record card: match.world and match.nation');
  const own = lines.filter(l => l.wallet === general.playKey).map(cardLine)
    .sort((a, b) => a.bell - b.bell || a.kind.localeCompare(b.kind) || a.p - b.p || a.q - b.q || a.host.localeCompare(b.host));
  const body = {
    schema: RECORD_CARD_SCHEMA, general: general.id, generalVersion: general.version, personaDigest: general.personaDigest, player: general.playKey,
    match: { world: match.world, season: match.season ?? null, nation: match.nation, startedAt: match.startedAt ?? null, endedAt: match.endedAt ?? null,
      ...(match.result ? { result: nationResult(match.result) } : {}), ...(match.smoke === true ? { smoke: true } : {}) },
    lines: [joinedLine(match.nation), ...own],
    fairPlay: fairPlay ?? { acts: 0, timeouts: 0, noContext: 0, capped: 0, timeoutShare: 0, flagged: false },
  };
  return { ...body, id: cardId(body) };
}

/** The nation result as a card carries it (Q-AIM-3 (c)); throws on a malformed one. */
export function nationResult(r) {
  const { keepsHeld, keepsTotal, goal = null } = r ?? {};
  if (!Number.isInteger(keepsHeld) || !Number.isInteger(keepsTotal) || keepsHeld < 0 || keepsTotal < keepsHeld) throw new Error('record card: match.result keepsHeld / keepsTotal');
  if (goal !== null && goal !== 'achieved' && goal !== 'missed') throw new Error('record card: match.result.goal is achieved, missed or null');
  return { keepsHeld, keepsTotal, goal };
}

const BODY_KEYS = ['schema', 'general', 'generalVersion', 'personaDigest', 'player', 'match', 'lines', 'fairPlay'];
export const cardBody = card => Object.fromEntries(BODY_KEYS.map(k => [k, card[k]]));
export const cardId = body => `R-${shortId(digestHex(cardBody(body)), 16)}`;

/** The tier of a card from its checks (pure). */
export function tierOf(card, checks) {
  // (Q-AIM-3 (c): a card that carries its nation's result is A only when the land part re-counts too)
  const nationOk = !card.match.result || checks?.nation?.ok === true;
  if (checks?.lines?.length === card.lines.length && checks.lines.every(c => c.ok) && nationOk) return 'A';
  // (owner Q-V703-5 (a), 2026-12-11: a line the world's records REFUTE — re-read and found wrong, not merely unread —
  //  makes the card C whatever a season report says)
  if ((checks?.lines ?? []).some(c => c.refuted) || checks?.nation?.refuted) return 'C';
  const sv = checks?.seasonVerifier;
  if (sv?.pass === true && card.match.season !== null && sv.season === card.match.season && typeof sv.reportDigest === 'string' && /^[0-9a-f]{64}$/.test(sv.reportDigest)) return 'B';
  return 'C';
}

/** The participation line, re-derived: the play key's Citizen record exists and is in that nation. */
async function verifyJoined(deriver, player, line) {
  try {
    const at = deriver.addresses.citizen(player);
    const C = decodeAccount('Citizen', await deriver.io.account(at), { seasonId: deriver.addresses.seasonId, profile: deriver.profile });
    const problems = [];
    if (base58(C.WALLET) !== player) problems.push('the Citizen record is not the player\'s');
    if (Number(C.FACTION) !== line.nation) problems.push(`the Citizen is in nation ${C.FACTION}, not ${line.nation}`);
    return { ok: problems.length === 0, problems };
  } catch { return { ok: false, problems: ['the player\'s Citizen record is not readable in this world'] }; }
}

/** The land part of the nation result, re-counted from the world's keep Provinces (the goal part is the judge's word). */
async function verifyNation(deriver, card) {
  if (!deriver) return { ok: false, problems: ['not re-counted (no node of the world was read)'] };
  try {
    const provinces = await keepProvincesOf({ io: deriver.io, addresses: deriver.addresses, profile: deriver.profile });
    const held = provinces.filter(x => Number(x.province.KEEP[0].HOLDER) === card.match.nation).length;
    const r = card.match.result, problems = [];
    if (held !== r.keepsHeld) problems.push(`the nation holds ${held} keeps, not ${r.keepsHeld}`);
    if (provinces.length !== r.keepsTotal) problems.push(`${provinces.length} keeps are open, not ${r.keepsTotal}`);
    return problems.length === 0 ? { ok: true, problems } : { ok: false, problems, refuted: true };
  } catch { return { ok: false, problems: ['the keep Provinces are not readable'] }; }
}

/**
 * Check a card (any third party with a node of the world can run this): the ID re-computed from the body, every line
 * re-derived (`deriver`: an achievements.mjs Deriver over that world's records), the season verifier's word taken as
 * given (`seasonVerifier`: {pass, season, reportDigest} of a frontier-verify report the checker read itself: seasonVerifierOf).
 * → the card with `checks` and `tier` (a new object; the body and ID unchanged).
 */
export async function checkCard(card, { deriver = null, seasonVerifier = null, now = Date.now() } = {}) {
  const idOk = cardId(card) === card.id;
  const lines = [];
  for (const l of card.lines) {
    if (!idOk) { lines.push({ ok: false, problems: ['the card ID does not match its contents'] }); continue; }
    if (!deriver) { lines.push({ ok: false, problems: ['not re-derived (no node of the world was read)'] }); continue; }
    if (l.kind === JOINED) { const j = await verifyJoined(deriver, card.player, l); lines.push(j.ok ? j : { ...j, refuted: true }); continue; }
    const r = await deriver.verifyLine({ kind: l.kind, wallet: card.player, citizen: deriver.addresses.citizen(card.player), nation: l.nation, province: { p: l.p, q: l.q }, quantity: l.quantity, unit: l.unit, bell: l.bell, host: l.host, signatures: l.proof });
    lines.push(r.ok ? { ok: true, problems: r.problems } : { ok: false, problems: r.problems, refuted: true });
  }
  const nation = idOk && card.match.result ? await verifyNation(deriver, card) : null;
  const checks = { idOk, lines, ...(nation ? { nation } : {}), seasonVerifier: idOk ? seasonVerifier : null, checkedAt: now };
  return { ...card, checks, tier: idOk ? tierOf(card, checks) : 'C' };
}

/** PROVISIONAL points of a card under prize-params.json's contribution weights (verified lines only; C earns none). */
export function cardPoints(card, params) {
  if (card.tier !== 'A' && card.tier !== 'B') return 0;
  const c = params.contribution, per = new Map();
  let pts = 0;
  card.lines.forEach((l, i) => {
    if (card.tier === 'A' && !card.checks?.lines?.[i]?.ok) return;
    if (l.kind === 'capture' && c.capture.enabled) pts += c.capture.points;
    if (l.kind === 'reinforcement' && c.reinforcement.enabled) {
      const k = `${l.p},${l.q}`, used = per.get(k) ?? 0;
      const add = Math.min(Math.floor(l.quantity * c.reinforcement.pointsPer100Troops / 100), Math.max(0, c.reinforcement.maxPerProvince - used));
      per.set(k, used + add); pts += add;
    }
  });
  return pts;
}

/**
 * The season verifier's word from a frontier-verify JSON report (`frontier-verify … --json`, report.rs `json`):
 * {pass, season: "<program>:<season id>", reportDigest}. PASS only for verdict "PASS" from an unmutated build; reportDigest = sha256 of the
 * report's bytes, so the card names exactly the report it rests on.
 */
export function seasonVerifierOf(reportBytes, sha256hex) {
  let r;
  try { r = JSON.parse(Buffer.from(reportBytes).toString('utf8')); } catch { return { pass: false, season: null, reportDigest: sha256hex(reportBytes), problem: 'not a JSON report' }; }
  const season = typeof r?.program === 'string' && typeof r?.season === 'string' ? `${r.program}:${r.season}` : null;
  return { pass: r?.verdict === 'PASS' && r?.mutated_build !== true, season, reportDigest: sha256hex(reportBytes) };
}

/**
 * Owner Q-AIM-3 (c), 2026-12-11: what a match is worth for the rating — the General's verified points MIXED with its
 * nation's result, so raw aggression alone is not the metric. ★ weights (provisional, named here):
 *   score = cardPoints + round(landPoints · keepsHeld / keepsTotal) + (goal achieved ? goalPoints : 0)
 * A card without a nation result scores its points only; a C card scores nothing (it is never rated).
 */
export const MATCH_SCORE = Object.freeze({ landPoints: 20, goalPoints: 20 });
export function matchScore(card, params, weights = MATCH_SCORE) {
  const points = cardPoints(card, params);
  if (card.tier !== 'A' && card.tier !== 'B') return { points: 0, land: 0, goal: 0, total: 0 };
  const r = card.match.result;
  const land = r && r.keepsTotal > 0 ? Math.round(weights.landPoints * r.keepsHeld / r.keepsTotal) : 0;
  const goal = r?.goal === 'achieved' ? weights.goalPoints : 0;
  return { points, land, goal, total: points + land + goal };
}
