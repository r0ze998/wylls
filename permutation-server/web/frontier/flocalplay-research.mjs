// RESEARCH — world goal ② "world-first technology" (owner r0ze 2026-11-25 08:56 JST: every Q-RS-1..10 recommendation of
// plan docs/design/win-conditions/02-research-plan.ja.md). The ONE builder the page (flocalplay-act.mjs, the wallet
// signs), the relay (gateway local-play-act.mjs, which rebuilds the stated intent byte for byte), the operator AI and the
// judge (gateway world-research.mjs) use, and the read-only views of the two research records.
//
// Source of truth: permutation-rules frontier/research.rs (the table, the V1 numbers, the village mask, the effects),
// frontier-abi world_index/research.rs (records, receipts), wide_ix.rs (wire), permutation-frontier proc/wide_research.rs.
//
//   pledge    [actor s] [payer s,w] [season r] [citizen w] [village w] [research world w] [nation research w]
//             data 0xDA ‖ 0xFF ‖ 0x01 ‖ 0x08 ‖ tech u8 ‖ amount u32 LE (whole science)
//   apply     [payer s,w] [season r] [research world r] [nation research r] [village w] [owner citizen w]
//             data 0xDC ‖ 0xFF ‖ 0x01 ‖ 0x10
//   settle    [payer s,w] [season r] [research world w] [nation research w]      data 0xDC ‖ 0xFF ‖ 0x01 ‖ 0x0F ‖ tech u8
//   start     [authority s,w] [season r] [research world w] [nation research w] × 6 [system]
//             data 0xDB ‖ 0xFF ‖ 0x01 ‖ 0x01 ‖ rule u8 ‖ start bell u32 LE      (the Season authority only)
//   set rule  [authority s] [season r] [research world w] [nation research w] × 6
//             data 0xDB ‖ 0xFF ‖ 0x01 ‖ 0x03 ‖ rule u8      (Q-ERA-4 (b): the Season authority, V1 → V2 only)
//   addresses with_seed(season, 'we' ‖ hex(sha256('PSF-RESEARCH-WORLD-v1')[..15]), program),
//             with_seed(season, 'wk' ‖ hex(sha256('PSF-RESEARCH-NATION-v1' ‖ faction)[..15]), program)
import { seasonAddresses, withSeed } from './faddr.mjs';
import { wideHoldingAddress } from './fwide.mjs';
import { wideProvinceAddress } from './flocalplay-wide.mjs';
import { ringPosition } from './map/wide.mjs';
import { setComputeUnitLimit, setComputeUnitPrice, setLoadedAccountsDataSizeLimit } from '../sdk/frontier/budgets.mjs';
import { compileMessage } from '../sdk/solana-tx.mjs';
import { toHex, utf8 } from '../sdk/bytes.mjs';
import { sha256 } from '../sdk/sha256.mjs';

export const RESEARCH_PLEDGE = 'ResearchPledge';
export const RESEARCH_APPLY = 'ResearchApply';
export const RESEARCH_ACTS = Object.freeze([RESEARCH_PLEDGE, RESEARCH_APPLY]);
export const RESEARCH_WORLD_BYTES = 256, NATION_RESEARCH_BYTES = 384;
/** The CU limit: the runtime's ceiling, as the territory claim (not measured on the SBF build yet). */
export const RESEARCH_CU = 1_400_000;
export const NO_BELL = 0xffffffff;
export const NATIONS = 6;
export const TECH_COUNT = 12;
const SYSTEM = '11111111111111111111111111111111';

const b = t => 1 << t;
/** The table (design 01 §5.2; ids are stored — never renumber). `effect` keys the card's text (lang tables). */
export const TECHS = Object.freeze([
  { id: 0, key: 'agriculture', era: 1, prereq: 0 },
  { id: 1, key: 'masonry', era: 1, prereq: 0 },
  { id: 2, key: 'bronze', era: 1, prereq: 0 },
  { id: 3, key: 'roads', era: 1, prereq: 0 },
  { id: 4, key: 'writing', era: 2, prereq: b(0) },
  { id: 5, key: 'wallcraft', era: 2, prereq: b(1) },
  { id: 6, key: 'iron', era: 2, prereq: b(2) },
  { id: 7, key: 'cartography', era: 2, prereq: b(3) },
  { id: 8, key: 'currency', era: 3, prereq: b(4) },
  { id: 9, key: 'fortification', era: 3, prereq: b(5) | b(6) },
  { id: 10, key: 'navigation', era: 3, prereq: b(7) },
  { id: 11, key: 'administration', era: 3, prereq: b(4) },
].map(Object.freeze));

/**
 * The numbers of research rule V1 (permutation-rules RESEARCH_V1, owner 2026-11-25 08:56): costs 300 / 800 / 2,000 by era
 * (Q-RS-7 (a)); −20 % per other nation that knows the tech, at most 3 (Q-RS-5 (a): the count at each pledge); no
 * headcount factor (Q-RS-4 (a)); the world's era steps when a nation knows 3 techs of it; V1 opens era 1 only (Q-RS-6
 * (a)); only science made after the start counts (Q-RS-3 (b)); 1 point per 10 science (Q-RS-10 (d)). Effects in bps:
 * agriculture food +10 %, masonry build time −10 %, bronze training ore −10 %, roads march and caravan time −5 % (Q-RI-1 (a),
 * owner 2026-11-25 12:04: live, through the existing speed knob — `speedBpsWith`, `roadsSecs`).
 */
export const RESEARCH_V1 = Object.freeze({
  eraCost: Object.freeze([300, 800, 2000]),
  discountBpsPerNation: 2000,
  discountMaxNations: 3,
  techsToAdvance: 3,
  openEras: 1,
  pledgeAfterStartOnly: true,
  agricultureFoodBps: 1000,
  masonryBuildBps: 1000,
  bronzeOreBps: 1000,
  roadsTravelBps: 500,
  ironDealtBps: 500,
  writingScienceBps: 1000,
  currencyGoldBps: 1000,
  administrationStoreBps: 1000,
  navigationSettlerBps: 1000,
  wallcraftSiegeBps: 1000,
  sciencePerPoint: 10,
  firstCapPerEra: 0,
  pathTechs: 0,
  pathEra: 3,
});

/**
 * Rule V2 (permutation-rules RESEARCH_V2; owner r0ze 2026-12-05 12:35, every Q-ERA recommendation): world 4's eras 2/3,
 * reached only by the one-way V1 → V2 switch (Q-ERA-4 (b)). Era 1 as V1; eras 2/3 cost 8,000 / 20,000 (Q-ERA-1 (c));
 * every era open; a nation is world first for at most 2 techs per era — the first passes to the next nation (Q-ERA-2
 * (b)); "science path complete" = the first nation to know 3 era-3 techs, a title and a chronicle line (Q-ERA-3 (b)).
 * Era-2/3 effects in force: iron (era23-impl), writing, currency, administration, navigation (era23-effects), wallcraft
 * cartography and fortification (era23-effects-2, owner Q-ERA-E-1 (a) / Q-ERA-E-3 (a) / Q-ERA-E-2 (b) + Q-ERA-E2-1 (a));
 * every era-2/3 effect is live (`EFFECT_LIVE`).
 */
export const RESEARCH_V2 = Object.freeze({ ...RESEARCH_V1, eraCost: Object.freeze([300, 8000, 20000]), openEras: 3, firstCapPerEra: 2, pathTechs: 3, pathEra: 3 });
/** The numbers of a world record's rule byte (1 V1, 2 V2; anything else: V1's, the page never guesses higher). */
export const researchParams = rule => (rule === 2 ? RESEARCH_V2 : RESEARCH_V1);
/**
 * Techs whose effect the program applies: the four era-1 ones; iron (+5 % damage dealt, attack and defence — Q-ERA-I1
 * (b), owner 2026-12-05 12:58: an army leaving, or a host standing at, a village whose techs include iron); writing
 * (science +10 %), currency (gold +10 %), administration (village store cap +10 %) and navigation (village founding cost
 * −10 %) — design note ERA-2-3-DESIGN §4.2, report era23-effects; wallcraft (a siege on a village that knows it needs
 * its bells × 1.1 rounded up, read at the declaration — owner Q-ERA-E-1 (a)) and cartography (page only: a village of the
 * viewer's, or of a nation-mate's, that knows it sees one tile further — Q-ERA-E-3 (a), map/survey.mjs SIGHT.cartography),
 * report era23-effects-2; fortification (a keep whose holder's village in its province knows it — registered on the keep
 * by WideResearchApply — needs its bells × 1.1 rounded up to be taken; owner Q-ERA-E-2 (b), Q-ERA-E2-1 (a)).
 */
export const EFFECT_LIVE_KEYS = Object.freeze(['iron', 'writing', 'currency', 'administration', 'navigation', 'wallcraft', 'cartography', 'fortification']);
export const EFFECT_LIVE = Object.freeze(TECHS.map(t => t.era === 1 || EFFECT_LIVE_KEYS.includes(t.key)));

/** The cost of tech `t` under rule `rule` when `others` other nations know it (rounded up), or null. */
export function costOf(t, others, rule = 1) {
  const tc = TECHS[t];
  if (!tc) return null;
  const P = researchParams(rule);
  const base = P.eraCost[tc.era - 1];
  const k = Math.min(Math.max(0, others | 0), P.discountMaxNations);
  const keep = Math.max(0, 10_000 - P.discountBpsPerNation * k);
  return Math.ceil((base * keep) / 10_000);
}
/** The cost of tech `t` under V1 (`costOf(t, others, 1)`). */
export const costV1 = (t, others) => costOf(t, others, 1);

/** Q-ERA-2 (b): the techs of `era` nation `nation` is (one of) the world's first for (a world view's tech rows). */
export const firstsInEra = (techs, nation, era) => (techs ?? []).filter(r => TECHS[r.id]?.era === era && (r.firstNations ?? []).includes(nation)).length;

/**
 * How many other nations discount a tech for `nation` at `bell` (the program's `ResearchWorld::others_discounting`):
 * every other nation that knows it, except — Q-VR232-1 (a), owner 2026-11-25 12:04 — the nations that learned it as the
 * world's first at this very bell (a same-bell tie is only for nations that paid the undiscounted price). `row` is a
 * decoded world record's tech row `{firstBell, firstNations, knownBy}`; `bell` null/undefined = the live count.
 */
export function othersDiscounting(row, nation, bell = null) {
  const same = bell !== null && bell !== undefined && row?.firstBell === bell;
  return (row?.knownBy ?? []).filter(n => n !== nation && !(same && (row.firstNations ?? []).includes(n))).length;
}

/** Why tech `t` cannot be pledged by a nation knowing `known` in world era `era` under rule `rule` (the program's order), or null. */
export function refusalOf(t, era, known, rule = 1) {
  const tc = TECHS[t];
  if (!tc) return 'UnknownTech';
  if (tc.era > era || tc.era > researchParams(rule).openEras) return 'EraClosed';
  if ((known & tc.prereq) !== tc.prereq) return 'Prereq';
  if (known & b(t)) return 'Known';
  return null;
}

/** The world's era after a nation that knows `known` learned (the kernel's era_after). */
export function eraAfter(era, known) {
  if (era >= 3) return era;
  const n = TECHS.filter(t => t.era === era && (known & b(t.id))).length;
  return n >= RESEARCH_V1.techsToAdvance ? era + 1 : era;
}

/** Village mask (Holding RSV_1258): techs bits 0–11, nation + 1 bits 12–14, the banked-science cut bit 15. */
export const HOLDING_RESEARCH_OFFSET = 1258;
export function villageMaskOf(holdingBytes) {
  if (!(holdingBytes instanceof Uint8Array) || holdingBytes.length < HOLDING_RESEARCH_OFFSET + 2) return null;
  const m = holdingBytes[HOLDING_RESEARCH_OFFSET] | (holdingBytes[HOLDING_RESEARCH_OFFSET + 1] << 8);
  const f = (m >> 12) & 7;
  return { techs: m & 0x0fff, nation: f === 0 || f > 6 ? null : f - 1, rebased: (m & 0x8000) !== 0 };
}
/** The techs in effect for a village of `faction` (gated by the stored nation: a captured village plays without them). */
export const effectiveTechs = (mask, faction) => (mask && mask.nation === faction ? mask.techs : 0);

/** Masonry: a build's seconds (rounded down); bronze: a training cost's ore (milli, rounded down); agriculture: food. */
export const buildSecsWith = (techs, secs) => (techs & b(1) ? Math.floor((secs * (10_000 - RESEARCH_V1.masonryBuildBps)) / 10_000) : secs);
export const trainOreWith = (techs, ore) => (techs & b(2) ? Math.floor((ore * (10_000 - RESEARCH_V1.bronzeOreBps)) / 10_000) : ore);
/**
 * Roads (Q-RI-1 (a)): a speed knob — the doctrine's march `travel_bps` or caravan `caravan_time_bps` — × 0.95, rounded
 * down, for a host or caravan leaving a village whose techs in effect include roads (the kernel's research::speed_bps).
 */
export const speedBpsWith = (techs, bps) => (techs & b(3) ? Math.floor((bps * (10_000 - RESEARCH_V1.roadsTravelBps)) / 10_000) : bps);
/**
 * A route's seconds as the page reads them with roads (the planner's secs carry no doctrine bias — every doctrine's is
 * ≤ 1.0 — so this is never below the program's research::march_secs: the earliest turn it gives is one the chain takes).
 */
export const roadsSecs = (techs, secs) => (techs & b(3) ? Math.floor((secs * (10_000 - RESEARCH_V1.roadsTravelBps)) / 10_000) : secs);
/** A planner route with roads applied to its secs (`rawSecs` keeps the planner's own), or the route unchanged. */
export const withRoads = (route, techs) => (route && Number.isFinite(route.secs) && (techs & b(3)) ? { ...route, secs: roadsSecs(techs, route.secs), rawSecs: route.secs } : route);
/** The techs in effect for a host leaving holding `h` (the herald's decoded holding, its non-enumerable researchMask). */
export const holdingTechs = (h, faction = h?.faction) => effectiveTechs(h?.researchMask ?? null, faction);
export const foodRateWith = (techs, prod) => (techs & b(0) ? prod + Math.floor((prod * RESEARCH_V1.agricultureFoodBps) / 10_000) : prod);
/**
 * The production multipliers (the kernel's research::prod_rate): gross production `prod` (milli/h) of resource index `r`
 * (RESOURCE_ORDER: 0 food, 5 gold, 6 science) with agriculture food +10 %, writing science +10 %, currency gold +10 %,
 * rounded down; any other resource unchanged.
 */
export function prodRateWith(techs, r, prod) {
  const bps = r === 0 && (techs & b(0)) ? RESEARCH_V1.agricultureFoodBps
    : r === 6 && (techs & b(4)) ? RESEARCH_V1.writingScienceBps
    : r === 5 && (techs & b(8)) ? RESEARCH_V1.currencyGoldBps : 0;
  return bps ? prod + Math.floor((prod * bps) / 10_000) : prod;
}
/** Administration (the kernel's research::store_cap): a store cap (any unit) +10 %, exact for every tier's cap. */
export const storeCapWith = (techs, cap) => (techs & b(11) ? cap + Math.floor((cap * RESEARCH_V1.administrationStoreBps) / 10_000) : cap);
/** Navigation (the kernel's research::settler_base): a settler base item (whole units) −10 %, rounded down. */
/** Wallcraft (Q-ERA-E-1 (a)): a siege's bells × 1.1 rounded UP when the besieged village's techs include it (rules siege_bells). */
export const siegeBellsWith = (techs, bells) => (techs & b(5) ? Math.floor((bells * (10_000 + RESEARCH_V1.wallcraftSiegeBps) + 9_999) / 10_000) : bells);
export const settlerBaseWith = (techs, base) => (techs & b(10) ? Math.floor((base * (10_000 - RESEARCH_V1.navigationSettlerBps)) / 10_000) : base);

// ---------------------------------------------------------------- addresses

export const researchWorldSeed = () => 'we' + toHex(sha256(utf8('PSF-RESEARCH-WORLD-v1')).slice(0, 15));
export const nationResearchSeed = f => 'wk' + toHex(sha256(utf8('PSF-RESEARCH-NATION-v1'), Uint8Array.of(f)).slice(0, 15));
export const researchWorldAddress = (seasonAddress, programId) => withSeed(seasonAddress, researchWorldSeed(), programId);
export const nationResearchAddress = (seasonAddress, programId, f) => withSeed(seasonAddress, nationResearchSeed(f), programId);

// ---------------------------------------------------------------- intents and instructions

const fail = code => { throw Object.assign(new Error(code), { code }); };
const check = (ok, code) => { if (!ok) fail(code); };
const exactKeys = (x, keys) => x !== null && typeof x === 'object' && !Array.isArray(x) && Object.keys(x).length === keys.length && keys.every(k => Object.hasOwn(x, k));
const int = (v, min, max) => Number.isInteger(v) && v >= min && v <= max;
const wideText = v => typeof v === 'string' && /^-?(0|[1-9][0-9]{0,17})$/.test(v);

/** A village of the subject: `{holding: {p, q, site}}` (the first home, a legacy village) or `{wide: {p, q, site}}` (decimal strings). */
function villageOf(subject, code) {
  if (Object.hasOwn(subject ?? {}, 'wide')) {
    const w = subject.wide;
    check(exactKeys(w, ['p', 'q', 'site']) && wideText(w.p) && wideText(w.q) && int(w.site, 0, 11), code);
    let r; try { r = ringPosition(BigInt(w.p), BigInt(w.q)).ring; } catch { fail(code); }
    check(r > 128n, code);
    return { wide: Object.freeze({ p: w.p, q: w.q, site: w.site }) };
  }
  const h = subject?.holding;
  check(exactKeys(h, ['p', 'q', 'site']) && Number.isSafeInteger(h.p) && Number.isSafeInteger(h.q) && int(h.site, 0, 11), code);
  let r; try { r = ringPosition(BigInt(h.p), BigInt(h.q)).ring; } catch { fail(code); }
  check(r <= 128n, 'LocalActWideHolding');
  return { holding: Object.freeze({ p: h.p, q: h.q, site: h.site }) };
}

/** The subject `{holding | wide, nation}`: one village and the wallet's nation (the program refuses another nation's record). */
function subjectOf(subject, code) {
  check(subject !== null && typeof subject === 'object' && Object.keys(subject).length === 2 && int(subject.nation, 0, NATIONS - 1), code);
  const { nation, ...rest } = subject;
  return Object.freeze({ ...villageOf(rest, code), nation });
}

/** The checked pledge intent `{name: 'ResearchPledge', subject: {holding | wide, nation}, fields: {tech, amount}}`. Throws a code. */
export function researchPledgeIntent(subject, fields, code = 'LocalActShape') {
  const s = subjectOf(subject, code);
  check(exactKeys(fields, ['tech', 'amount']) && int(fields.tech, 0, TECH_COUNT - 1) && int(fields.amount, 1, 0xffffffff), code);
  return Object.freeze({ name: RESEARCH_PLEDGE, subject: s, fields: Object.freeze({ tech: fields.tech, amount: fields.amount }) });
}

/** The checked apply intent `{name: 'ResearchApply', subject: {holding | wide, nation}, fields: {}}` (the wallet's own village). */
export function researchApplyIntent(subject, fields, code = 'LocalActShape') {
  check(exactKeys(fields ?? {}, []), code);
  return Object.freeze({ name: RESEARCH_APPLY, subject: subjectOf(subject, code), fields: Object.freeze({}) });
}

const villageAddress = (A, programId, s) => (s.wide ? wideHoldingAddress(A.season, programId, BigInt(s.wide.p), BigInt(s.wide.q), s.wide.site) : A.of('Holding', s.holding));

/** The 0xDA op 8 instruction of a pledge intent for `wallet` (actor and payer) of nation `faction`. */
export function researchPledgeInstruction(intent, { programId, seasonId, wallet, faction = intent.subject.nation }) {
  check(int(faction, 0, NATIONS - 1), 'LocalActShape');
  const A = seasonAddresses(programId, String(seasonId));
  const keys = [
    { pubkey: wallet, isSigner: true, isWritable: false },
    { pubkey: wallet, isSigner: true, isWritable: true },
    { pubkey: A.season, isSigner: false, isWritable: false },
    { pubkey: A.of('Citizen', { wallet }), isSigner: false, isWritable: true },
    { pubkey: villageAddress(A, programId, intent.subject), isSigner: false, isWritable: true },
    { pubkey: researchWorldAddress(A.season, programId), isSigner: false, isWritable: true },
    { pubkey: nationResearchAddress(A.season, programId, faction), isSigner: false, isWritable: true },
  ];
  const data = new Uint8Array(9), dv = new DataView(data.buffer);
  data.set([0xda, 0xff, 0x01, 0x08]); data[4] = intent.fields.tech; dv.setUint32(5, intent.fields.amount, true);
  return { programId, keys, data };
}

/** The village's own Province (a wide village's wide province, a legacy village's Province v2). */
const villageProvinceAddress = (A, programId, s) => (s.wide ? wideProvinceAddress(A.season, programId, BigInt(s.wide.p), BigInt(s.wide.q)) : A.of('Province', { p: s.holding.p, q: s.holding.q }));

/**
 * The 0xDC op 16 instruction (anyone pays; the village's owner Citizen is `ownerWallet`'s), with the village's own
 * Province last (fortification, owner Q-ERA-E2-1 (a): a village knowing it is registered on that province's keep when its
 * nation holds the keep; the same Apply re-registers after a keep changed hands).
 */
export function researchApplyInstruction(intent, { programId, seasonId, wallet, ownerWallet = wallet, faction = intent.subject.nation }) {
  check(int(faction, 0, NATIONS - 1), 'LocalActShape');
  const A = seasonAddresses(programId, String(seasonId));
  const keys = [
    { pubkey: wallet, isSigner: true, isWritable: true },
    { pubkey: A.season, isSigner: false, isWritable: false },
    { pubkey: researchWorldAddress(A.season, programId), isSigner: false, isWritable: false },
    { pubkey: nationResearchAddress(A.season, programId, faction), isSigner: false, isWritable: false },
    { pubkey: villageAddress(A, programId, intent.subject), isSigner: false, isWritable: true },
    { pubkey: A.of('Citizen', { wallet: ownerWallet }), isSigner: false, isWritable: true },
    { pubkey: villageProvinceAddress(A, programId, intent.subject), isSigner: false, isWritable: true },
  ];
  return { programId, keys, data: Uint8Array.of(0xdc, 0xff, 0x01, 0x10) };
}

/** The 0xDC op 15 instruction (anyone). */
export function researchSettleInstruction({ programId, seasonId, wallet, faction, tech }) {
  const A = seasonAddresses(programId, String(seasonId));
  return { programId, data: Uint8Array.of(0xdc, 0xff, 0x01, 0x0f, tech), keys: [
    { pubkey: wallet, isSigner: true, isWritable: true },
    { pubkey: A.season, isSigner: false, isWritable: false },
    { pubkey: researchWorldAddress(A.season, programId), isSigner: false, isWritable: true },
    { pubkey: nationResearchAddress(A.season, programId, faction), isSigner: false, isWritable: true },
  ] };
}

/** The 0xDB op 3 instruction (Q-ERA-4 (b): the Season authority switches V1 → V2; the program refuses anything else). */
export function setResearchRuleInstruction({ programId, seasonId, authority, rule = 2 }) {
  const A = seasonAddresses(programId, String(seasonId));
  return { programId, data: Uint8Array.of(0xdb, 0xff, 0x01, 0x03, rule), keys: [
    { pubkey: authority, isSigner: true, isWritable: false },
    { pubkey: A.season, isSigner: false, isWritable: false },
    { pubkey: researchWorldAddress(A.season, programId), isSigner: false, isWritable: true },
    ...Array.from({ length: NATIONS }, (_, f) => ({ pubkey: nationResearchAddress(A.season, programId, f), isSigner: false, isWritable: true })),
  ] };
}

/** The 0xDB op 1 instruction (the Season authority). */
export function startResearchInstruction({ programId, seasonId, authority, rule = 1, startBell }) {
  const A = seasonAddresses(programId, String(seasonId));
  const data = new Uint8Array(9), dv = new DataView(data.buffer);
  data.set([0xdb, 0xff, 0x01, 0x01]); data[4] = rule; dv.setUint32(5, startBell, true);
  return { programId, data, keys: [
    { pubkey: authority, isSigner: true, isWritable: true },
    { pubkey: A.season, isSigner: false, isWritable: false },
    { pubkey: researchWorldAddress(A.season, programId), isSigner: false, isWritable: true },
    ...Array.from({ length: NATIONS }, (_, f) => ({ pubkey: nationResearchAddress(A.season, programId, f), isSigner: false, isWritable: true })),
    { pubkey: SYSTEM, isSigner: false, isWritable: false },
  ] };
}

/** The whole message of a pledge or an apply intent (the wallet as fee payer). */
export function researchMessage(intent, { programId, seasonId, wallet, blockhash, loadedLimit }) {
  const ix = intent.name === RESEARCH_PLEDGE ? researchPledgeInstruction(intent, { programId, seasonId, wallet })
    : intent.name === RESEARCH_APPLY ? researchApplyInstruction(intent, { programId, seasonId, wallet }) : fail('LocalActNotAllowed');
  const prefix = [setComputeUnitLimit(RESEARCH_CU), setComputeUnitPrice(0n), setLoadedAccountsDataSizeLimit(loadedLimit)];
  return Uint8Array.from(compileMessage({ feePayer: wallet, recentBlockhash: blockhash, instructions: [...prefix, ix] }));
}

// ---------------------------------------------------------------- records (read-only views)

const u32 = (x, o) => new DataView(x.buffer, x.byteOffset).getUint32(o, true);
const u16 = (x, o) => new DataView(x.buffer, x.byteOffset).getUint16(o, true);
const u64 = (x, o) => new DataView(x.buffer, x.byteOffset).getBigUint64(o, true);
const i64 = (x, o) => new DataView(x.buffer, x.byteOffset).getBigInt64(o, true);
const magic = (x, m) => [...m].every((c, i) => x[i] === c.charCodeAt(0));
const bell = v => (v === NO_BELL ? null : v);
const nationsOf = mask => Array.from({ length: NATIONS }, (_, n) => n).filter(n => mask & (1 << n));

/** The world's research record (256 B, 'PSFXWRW1') → its view, or null. */
export function decodeResearchWorld(bytes) {
  if (!(bytes instanceof Uint8Array) || bytes.length !== RESEARCH_WORLD_BYTES || !magic(bytes, 'PSFXWRW1')) return null;
  const techs = [];
  for (let t = 0; t < TECH_COUNT; t++) techs.push({ id: t, firstBell: bell(u32(bytes, 80 + 4 * t)), firstNations: nationsOf(bytes[144 + t]), knownBy: nationsOf(bytes[160 + t]) });
  return {
    rule: bytes[18], paused: bytes[19] === 1, startBell: u32(bytes, 52), era: bytes[56], startTs: Number(i64(bytes, 60)),
    eraBell: [0, 1, 2].map(i => bell(u32(bytes, 68 + 4 * i))), learned: u32(bytes, 208), techs,
    // (Q-ERA-3 (b): the nations that completed the science path first, and that bell; reserved zeros before V2)
    path: bytes[216] ? { nations: nationsOf(bytes[216]), bell: u32(bytes, 212) } : null,
  };
}

/** A nation's research record (384 B, 'PSFXWRN1') → its view, or null. */
export function decodeNationResearch(bytes) {
  if (!(bytes instanceof Uint8Array) || bytes.length !== NATION_RESEARCH_BYTES || !magic(bytes, 'PSFXWRN1')) return null;
  const known = u16(bytes, 52), techs = [];
  for (let t = 0; t < TECH_COUNT; t++) techs.push({ id: t, known: (known & b(t)) !== 0, pledged: u32(bytes, 56 + 4 * t), firstPledgeBell: bell(u32(bytes, 120 + 4 * t)), learnedBell: bell(u32(bytes, 184 + 4 * t)) });
  return { rule: bytes[18], nation: bytes[19], known, techs, total: Number(u64(bytes, 248)), pledges: u32(bytes, 256) };
}

/** A research receipt (`Program data:` base64 of 'PSR1' ‖ 57 bytes) → its fields, or null. */
export const RECEIPT_KINDS = Object.freeze({ 1: 'pledge', 2: 'learn', 3: 'era', 4: 'start', 5: 'pause', 6: 'path', 7: 'rule' });
export function decodeResearchReceipt(parts) {
  // `parts`: the sol_log_data fields as Uint8Arrays (the log line is 'Program data: <b64 PSR1> <b64 body>')
  if (!Array.isArray(parts) || parts.length !== 2 || !magic(parts[0], 'PSR1') || parts[0].length !== 4 || parts[1].length !== 57) return null;
  const x = parts[1];
  if (x.subarray(53).some(v => v !== 0) || !RECEIPT_KINDS[x[0]]) return null;
  return { kind: RECEIPT_KINDS[x[0]], tech: x[1], nation: x[2], first: (x[3] & 1) === 1, capped: x[0] === 2 && (x[3] & 2) === 2, flags: x[3], bell: u32(x, 4), citizen: x.slice(8, 40), amount: u32(x, 40), total: u32(x, 44), cost: u32(x, 48), era: x[52] };
}
