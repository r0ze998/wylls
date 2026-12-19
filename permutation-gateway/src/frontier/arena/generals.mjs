// AI General arena, Phase 1 (owner directive 2026-12-11 00:36, inbox 2026-12-11-0036-r0ze-ai-marketplace.md):
// the 将軍証 (General ID) register of a LOCAL TEST arena — register → admit → (play) → record.
//
// An AI General is an external AI resident (⑤ option B, local-play-external-residents.mjs) that its creator hosts
// and runs (MCP / own process, own play key; the model stays with the creator). This register is the operator's
// local file; nothing here signs, funds or sends anything, and nothing here is a price or a sale (Phase 2/3 are
// design only: docs/frontier/ai-agents/AI-GENERALS-MARKET.md).
//
//   將軍証 (General ID) = { schema, id, creator, playKey, persona, personaDigest, version, versions[], status, … }
//   id = "G-" + base32(sha256(canonical({schema, creator, playKey})))[0..12]   — anyone can re-compute it
//   personaDigest = sha256(canonical(persona))                                — a change of persona is a new version
//
// Every number marked ★ is NOT an owner decision (Q-AIM-n in reports/ai-marketplace-p1.md); it sits here as a
// named constant so an answer is a one-line change.
import { decode, encode } from '../../../../permutation-server/web/sdk/base58.mjs';
import { EXTERNAL_RESIDENTS_MAX } from '../local-play-external-residents.mjs';
import { digestHex, shortId } from './canonical.mjs';

export const GENERAL_ID_SCHEMA = 'wylls-general-id-v1';
export const GENERAL_REGISTER_SCHEMA = 'wylls-general-register-v1';

export const GENERAL_LIMITS = Object.freeze({
  /** ★ Lux-style daily submission cap: new registrations + persona/version updates per creator per UTC day (Kaggle Lux AI: 5/day). Q-AIM-4 */
  submissionsPerDay: 5,
  /** ★ admitted (playing) Generals per creator at one time. Q-AIM-5 */
  activePerCreator: 3,
  /** Generals one world takes: the launcher's external-resident slots (EXTERNAL_RESIDENTS_MAX, ports per slot). */
  perWorld: EXTERNAL_RESIDENTS_MAX,
  /** ★ after a persona change the General waits this long before it is admitted again (change-of-contents cool-down). Q-AIM-6 */
  changeCooldownMs: 6 * 60 * 60 * 1000,
  nameMax: 24, mottoMax: 80, styleMax: 120, creatorMax: 32, modelMax: 60,
});

/**
 * Words the public surface never shows (owner decision 5: a 100 % Web2 surface). Persona text is shown in the
 * 戦績ホール, so a persona carrying one is refused at registration. Lower-cased, matched as substrings (JA) or words (EN).
 */
export const SURFACE_BANNED = Object.freeze({
  en: ['crypto', 'nft', 'wallet', 'blockchain', 'chain', 'gas', 'token', 'mint', 'web3', 'solana', 'airdrop', 'onchain', 'on-chain', 'usdc', 'sol',
    // (verify-pr703: the plain inflections and the coin names the first list let through — "NFTs", "wallets", "minted", "bitcoin")
    'cryptos', 'cryptocurrency', 'cryptocurrencies', 'nfts', 'wallets', 'blockchains', 'chains', 'gasless', 'tokens', 'tokenized', 'tokenised',
    'mints', 'minted', 'minting', 'airdrops', 'bitcoin', 'btc', 'ethereum', 'eth', 'defi', 'dao', 'staking', 'lamport', 'lamports'],
  ja: ['ウォレット', 'チェーン', 'ブロックチェーン', '暗号資産', '仮想通貨', 'ガス代', 'トークン', 'ミント', 'エアドロップ',
    'ウオレット', 'クリプト', '暗号通貨', 'ガスレス', 'ガス料', 'ガス手数料', 'ビットコイン', 'イーサリアム', 'ソラナ', 'メタマスク', 'エヌエフティー'],
});

/** The first banned word in `text`, or null. */
export function bannedWordIn(text) {
  // (verify-pr703: NFKC folds full-width letters and half-width kana — "ＮＦＴ", "ｳｫﾚｯﾄ" — and zero-width characters are dropped)
  const s = String(text ?? '').normalize('NFKC').replace(/[\u200b-\u200d\u2060\ufeff\u00ad]/g, '').toLowerCase();
  for (const w of SURFACE_BANNED.ja) if (s.includes(w)) return w;
  const words = s.split(/[^a-z0-9]+/).filter(Boolean);
  for (const w of SURFACE_BANNED.en) if (w.includes('-') ? s.includes(w) : words.includes(w)) return w;
  return null;
}

export class GeneralError extends Error {
  constructor(code, message) { super(message); this.code = code; }
}
const bad = (code, m) => { throw new GeneralError(code, m); };

const isPlayKey = s => { try { return typeof s === 'string' && s.length <= 44 && decode(s).length === 32 && encode(decode(s)) === s; } catch { return false; } };
const CREATOR = /^[a-z0-9][a-z0-9_-]{1,31}$/;
const day = ms => Math.floor(ms / 86_400_000);
const clean = (s, max, field) => {
  if (typeof s !== 'string') bad('BadPersona', `${field} must be text`);
  const t = s.normalize('NFC').trim();
  if (!t.length && field === 'name') bad('BadPersona', 'name is required');
  if ([...t].length > max) bad('BadPersona', `${field}: at most ${max} characters`);
  if (/[\u0000-\u001f\u007f<>]/.test(t)) bad('BadPersona', `${field}: no control characters or angle brackets`);
  if (/https?:|www\./i.test(t)) bad('BadPersona', `${field}: no links`);
  const w = bannedWordIn(t);
  if (w) bad('SurfaceWord', `${field}: "${w}" is not shown on the public surface (owner decision 5)`);
  return t;
};

/**
 * The persona as stored and digested: `{name, motto, style, model}` (trimmed, NFC). `model` (owner Q-V703-4 (c),
 * 2026-12-11): the creator's declaration of the model behind the General — name and version, e.g. "gemma-4-26b q4 v3"
 * ('' = undeclared). It is part of the persona digest, so declaring a different model is a new version: the General is
 * marked as changed (contentsChangedAt, cool-down) and its rating goes back to provisional (Q-AIM-6). A declaration,
 * not a proof: the model itself stays with its creator.
 */
export function normalisePersona(p) {
  if (!p || typeof p !== 'object') bad('BadPersona', 'persona is required');
  return { name: clean(p.name, GENERAL_LIMITS.nameMax, 'name'), motto: clean(p.motto ?? '', GENERAL_LIMITS.mottoMax, 'motto'), style: clean(p.style ?? '', GENERAL_LIMITS.styleMax, 'style'),
    model: clean(p.model ?? '', GENERAL_LIMITS.modelMax, 'model') };
}

/** The General ID of `creator`'s play key (deterministic: the same pair always has the same ID). */
export const generalIdOf = (creator, playKey) => `G-${shortId(digestHex({ schema: GENERAL_ID_SCHEMA, creator, playKey }), 12)}`;

/** An empty register (the operator's local file). */
export const emptyRegister = () => ({ schema: GENERAL_REGISTER_SCHEMA, test_only: true, generals: {}, submissions: {} });

function checkRegister(reg) {
  if (!reg || reg.schema !== GENERAL_REGISTER_SCHEMA || typeof reg.generals !== 'object' || typeof reg.submissions !== 'object') bad('BadRegister', 'not a General register');
}

/** Counts one submission of `creator` on `now`'s UTC day; refuses past the daily cap. */
function spendSubmission(reg, creator, now) {
  const d = day(now), s = reg.submissions[creator];
  const used = s && s.day === d ? s.used : 0;
  if (used >= GENERAL_LIMITS.submissionsPerDay) bad('SubmissionCap', `${creator}: ${GENERAL_LIMITS.submissionsPerDay} submissions a day (UTC); next at ${new Date((d + 1) * 86_400_000).toISOString()}`);
  reg.submissions[creator] = { day: d, used: used + 1 };
}

/**
 * Register a new General, or a new version of one (same creator and play key, a changed persona).
 * → the General ID record. Throws GeneralError {code} on a refusal (nothing changed).
 */
export function registerGeneral(reg, { creator, playKey, persona, now = Date.now() }) {
  checkRegister(reg);
  if (typeof creator !== 'string' || !CREATOR.test(creator)) bad('BadCreator', 'creator: 2–32 of a–z 0–9 _ - (a handle, not a name or an address)');
  if (!isPlayKey(playKey)) bad('BadPlayKey', 'playKey: the General\'s public play key (base58, 32 bytes)');
  const p = normalisePersona(persona), personaDigest = digestHex(p), id = generalIdOf(creator, playKey);
  for (const g of Object.values(reg.generals)) if (g.playKey === playKey && g.id !== id) bad('PlayKeyTaken', 'this play key belongs to another creator\'s General');
  const prior = reg.generals[id];
  if (prior && prior.personaDigest === personaDigest) return prior;   // the same submission again: no change, no count
  if (prior?.status === 'retired') bad('Retired', `${id} is retired`);
  spendSubmission(reg, creator, now);
  const version = (prior?.version ?? 0) + 1;
  const g = {
    schema: GENERAL_ID_SCHEMA, id, creator, playKey, persona: p, personaDigest, version,
    versions: [...(prior?.versions ?? []), { version, personaDigest, at: now }],
    registeredAt: prior?.registeredAt ?? now,
    // a persona change takes an admitted General out of play until it is admitted again (the change-of-contents flag)
    status: 'registered',
    ...(prior ? { contentsChangedAt: now } : {}),
    // (Q-F703T-1 (a)) the last world this General started in survives a new version: idle time is about play, not the persona
    ...(prior?.lastWorldStartedAt !== undefined ? { lastWorldStartedAt: prior.lastWorldStartedAt } : {}),
  };
  reg.generals[id] = g;
  return g;
}

/**
 * Admit a registered General to the arena. Refusals: unknown, retired/suspended, already admitted, the creator's
 * active cap, the change-of-contents cool-down. → the record (status 'admitted').
 */
export function admitGeneral(reg, id, { now = Date.now() } = {}) {
  checkRegister(reg);
  const g = reg.generals[id];
  if (!g) bad('UnknownGeneral', `${id} is not registered`);
  if (g.status === 'admitted') return g;
  if (g.status !== 'registered') bad('NotAdmissible', `${id} is ${g.status}`);
  const active = Object.values(reg.generals).filter(x => x.creator === g.creator && x.status === 'admitted').length;
  if (active >= GENERAL_LIMITS.activePerCreator) bad('CreatorCap', `${g.creator} already has ${active} Generals in play`);
  if (g.contentsChangedAt && now - g.contentsChangedAt < GENERAL_LIMITS.changeCooldownMs) bad('ChangeCooldown', `${id} changed its persona; admissible from ${new Date(g.contentsChangedAt + GENERAL_LIMITS.changeCooldownMs).toISOString()}`);
  // (owner Q-AIM-17, 2026-12-11: one automated smoke match of THIS version before admission; no manual persona review)
  if (g.smoke?.version !== g.version) bad('SmokeMatchRequired', `${id} v${g.version} has not passed its smoke match (it plays one in a free slot of the next arena world; then ai-general.mjs smoke-pass)`);
  g.status = 'admitted'; g.admittedAt = now;
  return g;
}

/** ★ What a smoke match must show (Q-AIM-17): a checked card of the current version, tier A or B, at least one action, not flagged. */
export const SMOKE = Object.freeze({ minActs: 1 });

/**
 * Record a passed smoke match from a CHECKED 戦績カード (record.mjs checkCard: the caller re-checked it against the
 * world's node). Refused by name when it is not this General's current version, not A/B, has no action or is flagged.
 */
export function recordSmoke(reg, id, card, { now = Date.now() } = {}) {
  checkRegister(reg);
  const g = reg.generals[id];
  if (!g) bad('UnknownGeneral', `${id} is not registered`);
  if (card?.general !== id || card.player !== g.playKey) bad('SmokeNotThisGeneral', 'the card is not this General\'s');
  if (card.generalVersion !== g.version || card.personaDigest !== g.personaDigest) bad('SmokeOldVersion', `the card is of v${card.generalVersion}, the General is v${g.version}`);
  if (card.tier !== 'A' && card.tier !== 'B') bad('SmokeNotVerified', `the card is tier ${card.tier ?? '?'} (A or B needed)`);
  if (card.lines?.[0]?.kind !== 'joined' || card.checks?.lines?.[0]?.ok === false) bad('SmokeNotJoined', 'the General did not join the world');
  if (!(card.fairPlay?.acts >= SMOKE.minActs) || card.fairPlay.flagged) bad('SmokeNoPlay', `at least ${SMOKE.minActs} action(s) and not flagged for timeouts`);
  g.smoke = { version: g.version, cardId: card.id, world: card.match?.world ?? null, at: now };
  return g;
}

/** Suspend (operator: fair-play breach) or retire (creator) a General. */
export function setGeneralStatus(reg, id, status, { now = Date.now(), reason = '' } = {}) {
  checkRegister(reg);
  const g = reg.generals[id];
  if (!g) bad('UnknownGeneral', `${id} is not registered`);
  if (!['suspended', 'retired', 'registered'].includes(status)) bad('BadStatus', status);
  if (g.status === 'retired') bad('Retired', `${id} is retired`);
  g.status = status; g.statusAt = now; if (reason) g.statusReason = String(reason).slice(0, 200);
  return g;
}

/**
 * Record that each General in `lineup` started a world at `now` (`lastWorldStartedAt`). A later call with an earlier
 * clock does not move the mark backward. Unknown ids are skipped. → how many marks were written.
 * (owner Q-F703T-1 (a), literal Q-R703-2 (a), 2026-12-18: longest-idle selection reads this, not admission time.)
 */
export function noteWorldStart(reg, lineup, { now = Date.now() } = {}) {
  checkRegister(reg);
  let n = 0;
  for (const x of lineup ?? []) {
    const g = reg.generals[x?.id];
    if (!g) continue;
    if (g.lastWorldStartedAt !== undefined && !(now >= g.lastWorldStartedAt)) continue;
    g.lastWorldStartedAt = now;
    n++;
  }
  return n;
}

/** Never started a world: longer idle than any recorded start. Ties fall through to admission time, then id. */
const idleAt = g => (Number.isFinite(g.lastWorldStartedAt) ? g.lastWorldStartedAt : -1);

/**
 * The Generals one world takes, at most `perWorld`, never two of one creator in one world (two Generals of one
 * creator in one world could only farm each other). → [{id, playKey, creator, smoke?}], in this order:
 *   1. (owner Q-R703-2 (a) / Q-F703T-2 (a), 2026-12-18) when a General waits for its trial (smoke) match and its
 *      creator has fewer than `activePerCreator` admitted Generals, ONE slot is that trial: the oldest-waiting
 *      eligible candidate (oldest registration first). A creator already at the cap is skipped for this reserved
 *      slot — that trial could not be admitted (CreatorCap);
 *   2. admitted Generals, longest idle first (Q-F703T-1 (a): `lastWorldStartedAt` from noteWorldStart; never started
 *      sorts first; the same start time breaks by oldest admission, then id);
 *   3. any slot still free: more trial candidates, oldest registration first.
 * A trial candidate (Q-AIM-17): registered, its current version not yet smoke-passed, out of the change cool-down.
 * Its card is marked smoke and never rated.
 */
export function arenaLineup(reg, { perWorld = GENERAL_LIMITS.perWorld, now = Date.now() } = {}) {
  checkRegister(reg);
  const out = [], creators = new Set(), byId = (a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
  const byAge = at => (a, b) => a[at] - b[at] || byId(a, b);
  const take = (g, extra = {}) => { if (out.length >= perWorld || creators.has(g.creator)) return; creators.add(g.creator); out.push({ id: g.id, playKey: g.playKey, creator: g.creator, ...extra }); };
  const trials = Object.values(reg.generals).filter(x => x.status === 'registered' && x.smoke?.version !== x.version
    && !(x.contentsChangedAt && now - x.contentsChangedAt < GENERAL_LIMITS.changeCooldownMs)).sort(byAge('registeredAt'));
  const admitted = Object.values(reg.generals).filter(x => x.status === 'admitted').sort((a, b) => idleAt(a) - idleAt(b) || a.admittedAt - b.admittedAt || byId(a, b));
  const admittedCount = new Map();
  for (const g of admitted) admittedCount.set(g.creator, (admittedCount.get(g.creator) ?? 0) + 1);
  const reserved = trials.find(g => (admittedCount.get(g.creator) ?? 0) < GENERAL_LIMITS.activePerCreator);
  if (reserved) take(reserved, { smoke: true });
  for (const g of admitted) take(g);
  for (const g of trials) take(g, { smoke: true });
  return out;
}

/** The public face of a General ID (no play key: the hall shows the General, not its key). */
// (owner Q-AIM-21, 2026-12-11: keep both — the General carries AI-AGENTS-PLAN F6's declaration badges, each card its A/B/C.
//  Phase 1 earns only "declared" (registration IS the declaration); "committedRationales" and "verifiedPolicy" are not built)
export const DECLARATION_BADGES = Object.freeze(['declared', 'committedRationales', 'verifiedPolicy']);
export const publicGeneral = g => ({ id: g.id, creator: g.creator, persona: g.persona, personaDigest: g.personaDigest, version: g.version, status: g.status, registeredAt: g.registeredAt,
  badges: ['declared'], ...(g.contentsChangedAt ? { contentsChangedAt: g.contentsChangedAt } : {}) });
