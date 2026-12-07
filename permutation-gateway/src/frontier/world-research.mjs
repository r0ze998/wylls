// World goal ② "world-first technology" (design 01 §4.2/§5/§7, plan docs/design/win-conditions/02-research-plan.ja.md;
// owner r0ze 2026-11-25 08:56 JST: every Q-RS-1..10 recommendation). The judge is a pure function of public chain state,
// the flag keeps' pattern (world-goals.mjs): read only, anyone who reads the same accounts gets the same answer.
//
//   read      the world's research record and the six nations' (7 accounts; web/frontier/flocalplay-research.mjs
//             decoders) — and, for the contribution ledger, the PSR1 receipts the program logs on every pledge.
//   posting   the techs of the world's era (≤ the rule's open eras) that no nation knows yet; its sha256 (the canonical
//             JSON of the table, the costs and the rule) is published with it.
//   achieve   per tech, the nation(s) with the earliest learned bell in their own records — the same bell is a tie
//             (design 01 §3.2) — checked against the world record's first bell and first nations. A mismatch STOPS
//             the judge for that tech with the reason (`ResearchMismatch`), it never guesses.
//   points    per citizen, the science it pledged to that tech (receipts up to the learn), summed, then ÷ 10 rounded
//             down (Q-RS-10 (d)). Operator AI residents earn points and titles like people, no money (Q17 (b)).
//   prize     (SIMULATED, no money moves) the science vault = 20 % of what the passes paid into the prize (design 01 §7.2;
//             the kinds not built yet go to hegemony); one achievement pays 5 % (era 1), 10 % (era 2), 20 % (era 3) of it,
//             split as the flag keeps' (world-goals.mjs splitPrize: eligible persons by points).
//   eras 2/3  (owner r0ze 2026-12-05 12:35, every Q-ERA recommendation) under rule V2 — reached by the authority's one-way
//             V1 → V2 switch (Q-ERA-4 (b)) — every era is open at 300 / 8,000 / 20,000 (Q-ERA-1 (c)); a nation is world
//             first for at most 2 techs per era and the first passes to the next nation (Q-ERA-2 (b)): the world
//             record, not the earliest learner, names the first, checked to be learners of that bell within the cap;
//             "science path complete" (Q-ERA-3 (b)) = the first nation(s) to know 3 era-3 techs, a title and a
//             chronicle line, no prize and no win (`pathOf`, `chronicleOf`).
//   fog       Q-RS-9 (1) (b): every nation's KNOWN techs and the world-first records are public; the pledged totals
//             ("how far") are given for the asking nation only (`viewOf(…, nation)`), the flag keeps' line.
import { createHash } from 'node:crypto';
import { NATIONS, TECHS, TECH_COUNT, EFFECT_LIVE, costOf, firstsInEra, othersDiscounting, refusalOf, researchParams, decodeResearchReceipt } from '../../../permutation-server/web/frontier/flocalplay-research.mjs';
import { FLAG_KEEPS_DEFAULTS, splitPrize, units } from './world-goals.mjs';

export const RESEARCH_RULESET = 'research-v1';
/** The judge's rules (owner-accepted defaults of design 01 §7; `memberBells` as the flag keeps'). */
export const RESEARCH_DEFAULTS = Object.freeze({
  memberBells: FLAG_KEEPS_DEFAULTS.memberBells,
  // (§7.2: hegemony 40 %, science 20 %, construction 20 %, exploration 20 %; the two not built yet go to hegemony → 80 / 20)
  prize: Object.freeze({ ...FLAG_KEEPS_DEFAULTS.prize, scienceBps: 2000, hegemonyBpsWithScience: 8000, payoutBpsByEra: Object.freeze([500, 1000, 2000]) }),
});

const hex = b => Buffer.from(b).toString('hex');
const sha256 = s => hex(createHash('sha256').update(s).digest());
const isNation = n => Number.isInteger(n) && n >= 0 && n < NATIONS;

/** The posting of the world's era: `{era, techs: [{id, key, era, cost}], hash}` (cost: the first nation's, undiscounted). */
export function postingOf(world) {
  const P = researchParams(world.rule);
  const techs = TECHS.filter(t => t.era <= world.era && t.era <= P.openEras && world.techs[t.id].firstBell === null)
    .map(t => ({ id: t.id, key: t.key, era: t.era, cost: costOf(t.id, 0, world.rule) }));
  const posting = { kind: 'world-first-tech', ruleset: RESEARCH_RULESET, rule: world.rule, era: world.era, techs: techs.map(t => [t.id, t.cost]) };
  return { era: world.era, techs, hash: sha256(JSON.stringify(posting)) };
}

/**
 * The world firsts: `[{tech, key, era, bell, nations}]` (nations sorted), from the nations' own learned bells, checked
 * against the world record. → `{firsts, problems: [{tech, why}], switchBell}`.
 *
 * Without a cap (V1) the first is the earliest learner (a same-bell tie: all of them). With Q-ERA-2 (b)'s cap (V2) an
 * earlier learner may have been past its cap, so the world record names the first: it must be learners of that very
 * bell, no earlier learner may have been within its cap then (by the world's own record of firsts), and the named
 * nations must have been within the cap at that bell. A tech learned only by capped nations has no first yet (open).
 *
 * The switch (Q-ERA-4 (b), V1 → V2, one way): the program checks the cap only when a nation learns, under the rule of
 * that moment (`ResearchWorld::learn`, frontier-abi research.rs), so the firsts taken under V1 stay — a nation may hold
 * 3+ firsts of an era from V1 — and they count toward the cap after the switch. The judge mirrors that: every learn
 * before the switch bell `switchBell` is read under V1, every one after under V2, one AT the switch bell under either
 * (the bell does not order the switch against learns in it). `switchBell` is the RULE receipt's bell (the caller's);
 * without it (null) the judge accepts the record when SOME switch bell explains it (every V2 world was V1 first; a
 * world switched before any learn is plain V2) and returns the bell it used (null: before or after every learn).
 */
export function firstsOf(world, nations, { switchBell = null } = {}) {
  const cap = researchParams(world.rule).firstCapPerEra;
  const rows = [];
  for (let t = 0; t < TECH_COUNT; t++) {
    const learned = nations.filter(Boolean).map(n => ({ nation: n.nation, bell: n.techs[t].learnedBell })).filter(x => x.bell !== null);
    const w = world.techs[t];
    if (!learned.length) {
      rows.push((w.firstBell !== null || w.knownBy.length) ? { problem: 'ResearchMismatch: the world record names a learner no nation record has' } : {});
      continue;
    }
    const known = learned.map(x => x.nation).sort((a, b) => a - b);
    if (JSON.stringify(w.knownBy) !== JSON.stringify(known)) { rows.push({ problem: 'ResearchMismatch: the world record and the nations\' records disagree' }); continue; }
    rows.push({ learned });
  }
  if (!cap) return judgeAt(world, rows, Infinity, 0);
  if (Number.isInteger(switchBell)) return judgeAt(world, rows, switchBell, cap);
  // (no RULE receipt: every bell a learn or a first happened at, and "before / after them all", is a candidate switch)
  const bells = new Set([-Infinity, Infinity]);
  for (const r of rows) for (const x of r.learned ?? []) bells.add(x.bell);
  let best = null;
  for (const s of [...bells].sort((a, b) => a - b)) {
    const j = judgeAt(world, rows, s, cap);
    if (!j.problems.length) return j;
    if (!best || j.problems.length < best.problems.length) best = j;
  }
  return best;
}

/** `firstsOf` for one switch bell `s` (−∞: V2 from the start; +∞: no learn after the switch, or V1). */
function judgeAt(world, rows, s, cap) {
  const firsts = [], problems = [];
  // the nation's firsts of `era` other than tech `t` at bells `test(bell)` (the world record's, as the program counts)
  const firstsAt = (n, era, t, test) => world.techs.filter(r => TECHS[r.id].era === era && r.id !== t && r.firstBell !== null && test(r.firstBell) && r.firstNations.includes(n)).length;
  const v1 = (w, learned) => {
    const bell = Math.min(...learned.map(x => x.bell));
    const at = learned.filter(x => x.bell === bell).map(x => x.nation).sort((a, b) => a - b);
    return w.firstBell === bell && JSON.stringify(w.firstNations) === JSON.stringify(at);
  };
  const v2 = (w, learned, t, era) => {
    const at = learned.filter(x => x.bell === w.firstBell).map(x => x.nation);
    // an earlier learner would have been first: under V1 (before the switch) always, under V2 if within its cap then
    const earlierFree = learned.some(x => x.bell < w.firstBell && (x.bell < s || firstsAt(x.nation, era, t, b => b <= x.bell) < cap));
    // each named nation was within the cap when it learned: fewer than `cap` firsts before this bell, and this bell's
    // firsts (this one included) do not take it past the cap
    const within = n => firstsAt(n, era, t, b => b < w.firstBell) < cap && firstsAt(n, era, t, b => b <= w.firstBell) + 1 <= cap;
    return w.firstNations.length > 0 && w.firstNations.every(n => at.includes(n)) && !earlierFree && w.firstNations.every(within);
  };
  for (let t = 0; t < TECH_COUNT; t++) {
    const r = rows[t];
    if (r.problem) { problems.push({ tech: t, why: r.problem }); continue; }
    if (!r.learned) continue;
    const w = world.techs[t], era = TECHS[t].era;
    if (w.firstBell === null) {
      // (every learner so far was past its cap: the first is still open — impossible for a learn before the switch)
      if (cap && r.learned.some(x => x.bell < s)) problems.push({ tech: t, why: 'ResearchMismatch: a tech learned under V1 has no world first' });
      else if (!cap) problems.push({ tech: t, why: 'ResearchMismatch: the world record and the nations\' records disagree' });
      continue;
    }
    const ok = w.firstBell < s ? v1(w, r.learned) : w.firstBell > s ? v2(w, r.learned, t, era) : (v1(w, r.learned) || v2(w, r.learned, t, era));
    if (!ok) {
      problems.push({ tech: t, why: cap ? 'ResearchMismatch: the world record\'s first is not a learner of its bell within the cap' : 'ResearchMismatch: the world record and the nations\' records disagree' });
      continue;
    }
    firsts.push({ tech: t, key: TECHS[t].key, era, bell: w.firstBell, nations: [...w.firstNations].sort((a, b) => a - b) });
  }
  return { firsts, problems, switchBell: cap && Number.isFinite(s) ? s : null };
}

/**
 * Q-ERA-3 (b): "science path complete" — the nations that first knew the rule's `pathTechs` techs of `pathEra`, from
 * their own learned bells, checked against the world record. → `{bell, nations, title}` or null (nobody yet, or a rule
 * without it). A title and a chronicle line only: no prize, no win.
 */
export function pathOf(world, nations) {
  const P = researchParams(world.rule);
  if (!P.pathTechs) return null;
  const done = nations.filter(Boolean).map(n => {
    const bells = TECHS.filter(t => t.era === P.pathEra).map(t => n.techs[t.id].learnedBell).filter(b => b !== null).sort((a, b) => a - b);
    return { nation: n.nation, bell: bells.length >= P.pathTechs ? bells[P.pathTechs - 1] : null };
  }).filter(x => x.bell !== null);
  if (!done.length) return world.path ? { bell: world.path.bell, nations: world.path.nations, title: 'science-path-complete', problem: 'ResearchMismatch: the world record\'s science path names nations no record supports' } : null;
  const bell = Math.min(...done.map(x => x.bell));
  const at = done.filter(x => x.bell === bell).map(x => x.nation).sort((a, b) => a - b);
  if (!world.path || world.path.bell !== bell || JSON.stringify(world.path.nations) !== JSON.stringify(at)) return { bell, nations: at, title: 'science-path-complete', problem: 'ResearchMismatch: the world record\'s science path disagrees' };
  return { bell, nations: at, title: 'science-path-complete' };
}

/**
 * The research lines for the chronicle (oldest first): each world first, each era opening, the science path (Q-ERA-3
 * (b)). `{bell, kind: 'growth', what: 'first'|'era'|'path', tech?, era?, nations}`; the page words them.
 */
export function chronicleOf(world, firsts, path) {
  const out = firsts.map(f => ({ bell: f.bell, kind: 'growth', what: 'first', tech: f.tech, era: f.era, nations: f.nations }));
  for (let e = 2; e <= 3; e++) if (world.eraBell?.[e - 1] !== null && world.eraBell?.[e - 1] !== undefined && researchParams(world.rule).openEras >= e) out.push({ bell: world.eraBell[e - 1], kind: 'growth', what: 'era', era: e, nations: [] });
  if (path && !path.problem) out.push({ bell: path.bell, kind: 'growth', what: 'path', era: researchParams(world.rule).pathEra, nations: path.nations });
  return out.sort((a, b) => a.bell - b.bell);
}

/**
 * What a viewer of nation `viewer` (or null: a spectator) may see — Q-RS-9 (1) (b). → `{era, eraBell, startBell, paused,
 * techs: [{id, key, era, open, firstBell, firstNations, knownBy, mine?: {known, pledged, cost, left, learnedBell,
 * refusal}}]}`.
 */
export function viewOf(world, nations, viewer = null, { bell = null } = {}) {
  const mine = isNation(viewer) ? nations[viewer] : null;
  const P = researchParams(world.rule);
  return {
    era: world.era, eraBell: world.eraBell, startBell: world.startBell, paused: world.paused, rule: world.rule, openEras: P.openEras,
    // (Q-ERA-2 (b): the cap of world firsts per nation per era, 0 = none; Q-ERA-3 (b): the science path, null = nobody yet)
    firstCap: P.firstCapPerEra, path: world.path ?? null, pathTechs: P.pathTechs,
    techs: TECHS.map(t => {
      const w = world.techs[t.id];
      const row = { id: t.id, key: t.key, era: t.era, open: t.era <= world.era && t.era <= P.openEras, firstBell: w.firstBell, firstNations: w.firstNations, knownBy: w.knownBy, base: costOf(t.id, 0, world.rule), effectLive: EFFECT_LIVE[t.id] };
      if (mine) {
        const others = othersDiscounting(w, viewer, bell);
        const cost = costOf(t.id, others, world.rule), m = mine.techs[t.id];
        // (Q-ERA-2 (b): learning it now would not be a world first — the first is open but this nation holds the era's cap)
        const capped = P.firstCapPerEra > 0 && w.firstBell === null && firstsInEra(world.techs, viewer, t.era) >= P.firstCapPerEra;
        row.mine = { known: m.known, pledged: m.pledged, cost, left: m.known ? 0 : Math.max(0, cost - m.pledged), learnedBell: m.learnedBell, refusal: refusalOf(t.id, world.era, mine.known, world.rule), ...(P.firstCapPerEra ? { capped } : {}) };
      }
      return row;
    }),
  };
}

/** The tech the operator AI pledges to (plan §8): of the techs its nation may pledge, the least left to pay; ties the lower id. */
export function aiTechOf(view) {
  const open = (view?.techs ?? []).filter(t => t.mine && t.mine.refusal === null);
  if (!open.length) return null;
  open.sort((a, b) => a.mine.left - b.mine.left || a.id - b.id);
  return open[0];
}

/** The PSR1 receipts of transaction logs (`Program data: <b64> <b64>` lines). */
export function receiptsOfLogs(logs) {
  const out = [];
  for (const line of Array.isArray(logs) ? logs : []) {
    const m = /^Program data: (\S+) (\S+)$/.exec(String(line));
    if (!m) continue;
    try { const r = decodeResearchReceipt([new Uint8Array(Buffer.from(m[1], 'base64')), new Uint8Array(Buffer.from(m[2], 'base64'))]); if (r) out.push(r); } catch { /* not a receipt */ }
  }
  return out;
}

/**
 * Points of an achieved tech: the pledge receipts of `tech` by the achieving nation(s), at or before `bell`, summed per
 * citizen then ÷ 10 (rounded down). `citizenWallet(citizen bytes)` → wallet or null. → Map(wallet → {nation, points,
 * science, lines}).
 */
export function pointsOfReceipts(receipts, { tech, nations, bell, citizenWallet }) {
  const sum = new Map();
  for (const r of receipts) {
    if (r.kind !== 'pledge' || r.tech !== tech || !nations.includes(r.nation) || r.bell > bell) continue;
    const wallet = citizenWallet(r.citizen) ?? `citizen:${hex(r.citizen)}`;
    const w = sum.get(wallet) ?? { nation: r.nation, science: 0, lines: [] };
    w.science += r.amount; w.lines.push({ kind: 'pledge', tech, amount: r.amount, bell: r.bell });
    sum.set(wallet, w);
  }
  const out = new Map();
  for (const [wallet, w] of sum) out.set(wallet, { ...w, points: Math.floor(w.science / researchParams(1).sciencePerPoint) });
  return out;
}

/** The SIMULATED science vault before an achievement: 20 % of what the person members' passes paid in, less paid out. */
export function scienceVault({ people, paidOut = 0n, rules = RESEARCH_DEFAULTS }) {
  const P = rules.prize;
  const inflow = BigInt(people) * BigInt(P.passFee) * BigInt(P.prizeBps) / 10_000n * BigInt(P.scienceBps) / 10_000n;
  return inflow > paidOut ? inflow - paidOut : 0n;
}

/**
 * Settle one world first: the points, the members, the simulated vault and its split. → the history entry (BigInts as
 * decimal strings). The prize ledger shape follows the flag keeps' (and permutation-prize's AttestAchieve inputs:
 * the kind, the goal (tech), the winning nations, the bell, the evidence hash = sha256 of this entry's judged facts).
 */
export function settleFirst({ first, receipts, members, operators = [], externals = [], paidOut = 0n, citizenWallet, rules = RESEARCH_DEFAULTS }) {
  const points = pointsOfReceipts(receipts, { tech: first.tech, nations: first.nations, bell: first.bell, citizenWallet });
  const tagged = members.map(m => ({ ...m, operator: operators.includes(m.wallet), external: externals.includes(m.wallet) }));
  const people = tagged.filter(m => !m.operator && !m.external).length;
  const vault = scienceVault({ people, paidOut, rules });
  const payoutBps = rules.prize.payoutBpsByEra[first.era - 1];
  const split = splitPrize({ vault, nations: first.nations, members: tagged, points, bell: first.bell, rules: { ...rules, prize: { ...rules.prize, payoutBps } } });
  const facts = { kind: 'science', ruleset: RESEARCH_RULESET, tech: first.tech, era: first.era, bell: first.bell, nations: first.nations };
  return {
    kind: 'science', goal: first.key, tech: first.tech, era: first.era, bell: first.bell, nations: first.nations,
    attest: { kind: 'science', goalId: first.tech, nations: first.nations, bell: first.bell, evidenceHash: sha256(JSON.stringify(facts)) },
    ledger: [...points].map(([wallet, w]) => ({ wallet, nation: w.nation, points: w.points, science: w.science, operator: operators.includes(wallet), lines: w.lines })),
    prize: { simulated: true, asset: rules.prize.asset, decimals: rules.prize.decimals, people, payoutBps, vaultBefore: vault, payout: split.payout, nationPart: split.nationPart, paid: split.paid, returned: split.returned, vaultAfter: vault - split.paid,
      rows: split.rows.map(r => ({ ...r, amountText: units(r.amount) })) },
  };
}

/**
 * One step of the research judge over its kept state `st` (null at first) and a reading `{world, nations, switchBell?}`
 * taken at or after the chain clock's bell `bell` (`switchBell`: the bell of the world's RULE receipt, V1 → V2, when the
 * caller found it; see `firstsOf`). → `{state, fresh: [first]}`: the world firsts not yet in the history whose bell has
 * CLOSED (`first.bell < bell`); the caller settles each, which needs the receipts.
 *
 * (fix-b3-firsts, loop-play-507 B3: the chain's world record adds every nation that learns at the first bell to its
 *  first nations — a same-bell tie, frontier-abi world_index/research.rs `learn` — and the program stamps a learn with
 *  the clock's bell (permutation-frontier proc/wide_research.rs `now_bell`), so a first's nations are final only once
 *  the clock has passed that bell. A first settled while its bell was still open lost the nations that tied later in
 *  the same bell. `bell` must be the clock bell read BEFORE the reading; without it nothing is settled.)
 */
export function researchStep(st, { world, nations, switchBell = null }, { bell = null } = {}) {
  const state = st ?? { history: [] };
  const { firsts, problems } = firstsOf(world, nations, { switchBell });
  const path = pathOf(world, nations);
  if (path?.problem) problems.push({ tech: null, why: path.problem });
  const done = new Set(state.history.map(h => h.tech));
  const closed = f => Number.isSafeInteger(bell) && f.bell < bell;
  return { state, fresh: firsts.filter(f => !done.has(f.tech) && closed(f)).sort((a, b) => a.bell - b.bell || a.tech - b.tech), firsts, problems, posting: postingOf(world), path: path && !path.problem ? path : null, chronicle: chronicleOf(world, firsts, path) };
}
