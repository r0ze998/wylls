// The clash report and "verify in this browser" (web design §4.3, §7.9;
// contract §5.11 ResolveFromInputs, §6 CLASH, §8.4 `/h/clash`, §9.5).
//
// A report is read from the herald (`/h/clash/{P},{Q}/{bell}`): the
// ClashInputs bytes after the resolve, the seed and its anchor, the digests
// the program logged. The page trusts none of the herald's decoded JSON for
// what it verifies. "Verify in this browser" re-runs the clash with the
// rules kernel (frontier.wasm) and checks, step by step:
//   kernel     the module's ruleset hash is the season's;
//   seed       the seed is THE anchor's: A from the BellAnchor bytes (or the
//              archive entry), S = the first round at or after A + W(b) + Δ,
//              a SeedCache of round S with that A (or the archive's seed);
//   inputs     the ClashInputs bytes are this province-bell's and resolved;
//   recompute  the kernel input rebuilt from the Province bytes before the
//              resolve and the ClashInputs bytes (§5.11), resolved by the
//              kernel; the page re-hashes the kernel's outcome itself;
//   digest     the outcome digest equals the one the Province recorded after
//              the resolve (its own bytes), else the CLASH log's;
//   fates      every present arrival's fate and troops in the ClashInputs
//              fate table (written by the program) equal the kernel's.
// Green only when every step passes; red when the digest, the fates or the
// seed disagree; grey ("could not check") when something is missing.
//
// The kernel input is built by the kernel's own `resolve_from_inputs` when
// the module answers it, else by `buildClashArgs` below, a transcription of
// the §5.11 text (the herald's `Provisional` builder follows the same text).
// The report names the builder it used. The codec of the `resolve_clash`
// export (frontier-wasm `ClashArgs` / `ClashOut`, borsh) is here, pinned
// against the recorded native call in frontier-wasm/vectors/wasm-vectors.json
// by web-frontier-practice.test.mjs.
import { html, raw } from '../../util.mjs';
import { sigChip, roughAt } from '../hud/keephand.mjs';
import { UNIT_STATS, keepArrival } from '../hud/rulebook.mjs';
import { icon } from '../hud/icons.mjs';
import { L, fmtNum } from '../../lang.mjs';
import { sha256 } from '../../sdk/sha256.mjs';
import { toHex, fromBase64 } from '../../sdk/bytes.mjs';
import { Writer, Reader, OK } from '../wasm.mjs';
import { decode as decodeAccount } from '../fcodec.mjs';
import { hostId } from '../faddr.mjs';
import { regionOf } from '../fgeo.mjs';
import { seedRound, bellEnd, dayOf } from '../clock.mjs';
import { factionName, unitCount, UNITS as UNIT_TEXT, STANCES as STANCE_TEXT, FATES as FATE_TEXT, VERDICTS } from '../fi18n.mjs';
import { UNIT_ORDER } from '../fland.mjs';
import { swatch } from './shell.mjs';
import { personChip } from '../people/ui.mjs';
import { cardHead, fold, chip, lossBar, label, ring } from './parts.mjs';
import { tileName, tileWhat, provinceName } from '../hud/place.mjs';
import { leaderFigure } from '../people/leaders.mjs';
import { playerFace } from '../people/faces.mjs';
import { sideOutcome, verdictKey } from '../people/outcome.mjs';
import { keepDefenders } from '../people/battle.mjs';
import { garrisonsIn } from '../hud/firstbattle.mjs';

// ------------------------------------------------------------------ the resolve_clash codec (borsh)
/** Postures in borsh order: Stance(Hold|Assault|Flank|Brace), then Disarray. */
export const POSTURES = Object.freeze(['Hold', 'Assault', 'Flank', 'Brace', 'Disarray']);
export const DISARRAY = 4;
/** Fates in borsh order (ClashInputs `fate` = index + 1). */
export const FATE_KINDS = Object.freeze(['Stays', 'Withdrew', 'Bounced', 'Retreated', 'Destroyed']);
/** The camp garrison's id (`u64::MAX − gen`, §5.11 and the herald's builder). */
export const campId = gen => 0xffffffffffffffffn - BigInt(gen >>> 0);
/** NEUTRAL faction (camps, Free Cities). */
export const NEUTRAL = 6;
/** A host's (and a garrison's) troop cap, milli-troops (`host::MAX_HOST_TROOPS`). */
export const MAX_HOST_TROOPS = 30_000_000;
/** Garrisons a clash takes (`clash::MAX_GARRISONS`); the camp only below it. */
export const MAX_GARRISONS = 12;
/** Milli-troops per whole troop (a camp stores whole troops). */
export const MILLI = 1000;
/** Doctrine multipliers are stored with 0 reading as 1.0 (the program's `bps`). */
const bpsOf = v => (v === 0 ? 10_000 : v);
export const PROVINCE_TILES = 61;
export const SITES = 12;
/** Entries a Province stores (`Occupancy::STORAGE`). */
export const STORAGE = 56;
const NO_BELL = 0xffffffff;
const OUTCOME_DOMAIN = 'frontier/clash-outcome';

const writePosture = (w, p) => (p === DISARRAY ? w.u8(1) : w.u8(0).u8(p));
const readPosture = r => (r.u8() === 1 ? DISARRAY : r.u8());
function writeFighter(w, f) {
  w.u64(f.id).u8(f.faction).u8(f.unit).u32(f.troops).u16(f.stamina).u8(f.tile);
  writePosture(w, f.posture);
  if (f.retreatBps === null || f.retreatBps === undefined) w.u8(0); else w.u8(1).u32(f.retreatBps);
  return w.u32(f.dealtBps);
}
const readFighter = r => ({ id: r.u64(), faction: r.u8(), unit: r.u8(), troops: r.u32(), stamina: r.u16(), tile: r.u8(), posture: readPosture(r), retreatBps: r.option(x => x.u32()), dealtBps: r.u32() });
const writeGarrison = (w, g) => { w.u64(g.id).u8(g.faction).u8(g.tile).u32(g.troops).bool(g.walls); return writePosture(w, g.posture); };
const readGarrison = r => ({ id: r.u64(), faction: r.u8(), tile: r.u8(), troops: r.u32(), walls: r.bool(), posture: readPosture(r) });

/** `ClashArgs` → the borsh input of `resolve_clash`. */
export function encodeClashArgs(a) {
  const w = new Writer();
  w.i32(a.province.p).i32(a.province.q).u32(a.bell).fixed(a.seed, 32);
  for (const t of a.terrain.terrain) w.u8(t);
  for (const x of a.terrain.resource) { if (x === null || x === undefined) w.u8(0); else w.u8(1).u8(x); }
  w.fixed(a.terrain.sites, SITES).u8(a.terrain.siteCount);
  w.vec(a.residents, writeFighter).vec(a.garrisons, writeGarrison).vec(a.arrivals, writeFighter);
  w.u64(a.relations ?? 0n);
  return w.fixed(a.occupancy.pending, 8).u8(a.occupancy.storageFree).bytes();
}

/** The borsh input of `resolve_clash` → `ClashArgs` (the recorded vector's reader). */
export function decodeClashArgs(bytes) {
  const r = new Reader(bytes);
  const province = { p: r.i32(), q: r.i32() }, bell = r.u32(), seed = r.fixed(32);
  const terrain = { terrain: Array.from({ length: PROVINCE_TILES }, () => r.u8()), resource: Array.from({ length: PROVINCE_TILES }, () => r.option(x => x.u8())), sites: Array.from(r.fixed(SITES)), siteCount: r.u8() };
  const out = { province, bell, seed, terrain, residents: r.vec(readFighter), garrisons: r.vec(readGarrison), arrivals: r.vec(readFighter), relations: r.u64(), occupancy: { pending: Array.from(r.fixed(8)), storageFree: r.u8() } };
  r.end();
  return out;
}

function writeOutcome(w, o) {
  w.i32(o.province.p).i32(o.province.q).u32(o.bell);
  w.vec(o.fighters, (x, f) => {
    x.u64(f.id).bool(f.arrival).u32(f.troops).u16(f.stamina).u8(FATE_KINDS.indexOf(f.fate.kind));
    if (f.fate.kind === 'Stays' || f.fate.kind === 'Withdrew') x.u8(f.fate.tile);
    x.bool(f.engaged);
  });
  w.vec(o.garrisons, (x, g) => x.u64(g.id).u32(g.troops).bool(g.attackersHold).u8(g.holders).bool(g.defenderPresent));
  return w.u32(o.engagements);
}
function readOutcome(r) {
  const province = { p: r.i32(), q: r.i32() }, bell = r.u32();
  const fighters = r.vec(x => {
    const f = { id: x.u64(), arrival: x.bool(), troops: x.u32(), stamina: x.u16() };
    const k = FATE_KINDS[x.u8()];
    if (!k) throw new Error('borsh: fate');
    f.fate = k === 'Stays' || k === 'Withdrew' ? { kind: k, tile: x.u8() } : { kind: k };
    f.engaged = x.bool();
    return f;
  });
  const garrisons = r.vec(x => ({ id: x.u64(), troops: x.u32(), attackersHold: x.bool(), holders: x.u8(), defenderPresent: x.bool() }));
  return { province, bell, fighters, garrisons, engagements: r.u32() };
}

/** The borsh answer of `resolve_clash` → `{outcome, digest}` (digest hex). */
export function decodeClashOut(bytes) {
  const r = new Reader(bytes);
  const outcome = readOutcome(r);
  const digest = toHex(r.fixed(32));
  r.end();
  return { outcome, digest };
}

/** `ClashOutcome::digest` recomputed by the page: sha256("frontier/clash-outcome" ‖ borsh(outcome)). */
export const outcomeDigest = outcome => toHex(sha256(OUTCOME_DOMAIN, writeOutcome(new Writer(), outcome).bytes()));

/**
 * Resolve `args` in the kernel: `{ok: true, outcome, digest}`, or
 * `{ok: false, why, kernelCode?, arg?, reason?}` (a refusal names the
 * kernel's code). The page re-hashes the outcome itself; a different hash is
 * `CodecMismatch`. Verification reasons are `why` (texts: `codeText`), not
 * failure codes of an action (fi18n.failureText).
 */
export function resolveArgs(kernel, args) {
  const r = kernel.call('resolve_clash', encodeClashArgs(args));
  if (!r.ok) return { ok: false, why: r.status === 2 ? 'Refused' : 'BadInput', arg: r.arg, kernelCode: r.code, reason: r.reason };
  const out = decodeClashOut(r.value);
  if (outcomeDigest(out.outcome) !== out.digest) return { ok: false, why: 'CodecMismatch' };
  return { ok: true, ...out };
}

// ------------------------------------------------------------------ the §5.11 builder
const hexOf = b => (typeof b === 'string' ? b.toLowerCase() : toHex(b));

/**
 * The kernel input of ResolveFromInputs (contract §5.11) from the Province
 * bytes before the resolve and the ClashInputs bytes (both decoded by
 * fcodec), for `bell` and `seed` — the program's `model::build` as the
 * native readers transcribe it (fclient `clash_model`, pinned against it by
 * the `clash_model` vectors): residents in state 1 with `from_bell ≤ bell`
 * at their values at the bell, fighting at Hold, `dealt` 0 reading 1.0;
 * garrisons from the site mirror (pending changes with a non-zero delta of
 * earlier bells must be settled) capped at MAX_HOST_TROOPS, with walls
 * effective at the bell; the camp, if present and fewer than MAX_GARRISONS
 * garrisons stand, as a NEUTRAL garrison of `troops × 1,000` (capped);
 * the present arrival records with their revealed stance and retreat
 * ("never" = 0); residents and arrivals in id order; relations from the
 * Province; the storage room from the entry states. `{ok: true, args,
 * certain}` — `certain` is false whenever the day's camp check runs at this
 * bell (`day(bell) ≥ next_check_day`: the program may spawn or respawn the
 * camp first, I-56; this builder does not model it) — or `{ok: false, why,
 * detail}`.
 */
export function buildClashArgs({ province: pv, inputs: ci, bell, seed }) {
  if (ci.p !== pv.p || ci.q !== pv.q || ci.bell !== bell) return { ok: false, why: 'WrongKey', detail: 'inputs and province are different province-bells' };
  const residents = [], garrisons = [], arrivals = [];
  const pending = [0, 0, 0, 0, 0, 0, 0, 0];
  let used = 0;
  for (const e of pv.entries) {
    if (e.state === 1) {
      used++;
      if (e.fromBell > bell) continue;
      // Host::values_at: a pending change issued before this bell must have been settled.
      if (e.pendOp >= 1 && e.pendOp <= 4 && bell > e.pendBell) return { ok: false, why: 'Unsettled', detail: `host ${e.id}` };
      if (e.unit >= UNIT_ORDER.length) return { ok: false, why: 'BadUnit', detail: `host ${e.id}` };
      const stamina = bell <= e.staminaBell ? e.staminaValue : Math.min(120, e.staminaValue + (bell - e.staminaBell));
      residents.push({ id: BigInt(e.id), faction: e.faction, unit: e.unit, troops: e.troops, stamina, tile: e.tile, posture: 0, retreatBps: null, dealtBps: bpsOf(e.dealtBps) });
    } else if (e.state === 2) {
      used++;
      if (e.faction < 8) pending[e.faction] = Math.min(255, pending[e.faction] + 1);
    } else if (e.state === 3) used++;
  }
  for (let i = 0; i < Math.min(pv.siteCount, SITES); i++) {
    const m = pv.siteMirror[i];
    if (m.state !== 1) continue;
    // GarrisonState::at: a pending change (delta ≠ 0) of an earlier bell must have been settled.
    for (const [pb, d] of [[m.pend0Bell, m.pend0Delta], [m.pend1Bell, m.pend1Delta]]) {
      if (pb !== NO_BELL && Number(d ?? 0) !== 0 && pb < bell) return { ok: false, why: 'Unsettled', detail: `garrison ${i}` };
    }
    const walls = m.wallsCommitted > 0 || [[m.wallItem0Bell, m.wallItem0Delta], [m.wallItem1Bell, m.wallItem1Delta]].some(([eff, d]) => d > 0 && eff !== NO_BELL && eff <= bell);
    garrisons.push({ id: hostId({ p: pv.p, q: pv.q, site: i, gen: m.gen, seq: 0 }), faction: m.faction, tile: pv.sites[i], troops: Math.min(m.garrison, MAX_HOST_TROOPS), walls, posture: 0 });
  }
  if (pv.camp.state === 1 && garrisons.length < MAX_GARRISONS) {
    garrisons.push({ id: campId(pv.camp.gen), faction: NEUTRAL, tile: pv.camp.tile, troops: Math.min(pv.camp.troops * MILLI, MAX_HOST_TROOPS), walls: false, posture: 0 });
  }
  for (const a of ci.arrivals) {
    if (a.present !== 1) continue;
    if (a.unit >= UNIT_ORDER.length || a.stance > 3) return { ok: false, why: 'BadRecord', detail: `arrival ${a.hostId}` };
    arrivals.push({ id: BigInt(a.hostId), faction: a.faction, unit: a.unit, troops: a.troops, stamina: a.stamina, tile: a.tile, posture: a.stance, retreatBps: a.retreat === 0 ? null : a.retreat, dealtBps: bpsOf(a.dealt) });
  }
  // The kernel takes residents and arrivals in id order.
  const byId = (x, y) => (x.id < y.id ? -1 : x.id > y.id ? 1 : 0);
  residents.sort(byId);
  arrivals.sort(byId);
  const terrain = {
    terrain: Array.from(pv.terrain),
    resource: Array.from(pv.resource, x => (x === 0 ? null : x - 1)),
    sites: Array.from(pv.sites),
    siteCount: pv.siteCount,
  };
  // The day's check runs at the first resolve (or skip) of a day with day ≥ next_check_day.
  const certain = dayOf(bell) < (pv.camp.nextCheckDay ?? 0);
  return {
    ok: true, certain,
    args: { province: { p: pv.p, q: pv.q }, bell, seed: Uint8Array.from(seed), terrain, residents, garrisons, arrivals,
      relations: BigInt(pv.relations ?? 0n), occupancy: { pending, storageFree: Math.max(0, STORAGE - used) } },
  };
}

/** The borsh input the page offers the kernel's own builder: (Province bytes, ClashInputs bytes, bell, seed). */
export const fromInputsRequest = ({ provinceBytes, inputsBytes, bell, seed }) =>
  new Writer().bytesVec(provinceBytes).bytesVec(inputsBytes).u32(bell).fixed(seed, 32).bytes();

// ------------------------------------------------------------------ the seed of THE anchor
/**
 * THE anchor's seed for (bell, region) from the herald's bell-region answer
 * (`{record, anchor}`, the anchor decoded from its bytes) and the season
 * clock: `{ok: true, a, s, seed (hex), source: {cache: nonce} | {archive}}`
 * or `{ok: false, why}`. Only a SeedCache whose round is S = seed_round(A +
 * W(bell) + Δ) and whose A is THE anchor's counts; after archiving, the
 * archive entry's seed.
 */
export function anchorSeed(clock, bell, bellRegion) {
  const j = bellRegion?.record;
  if (!j) return { ok: false, why: 'NoBellRecord' };
  let a = bellRegion.anchor ? Number(bellRegion.anchor.a) : null;
  if (a === null && j.archived && j.archive?.aOff !== undefined && j.archive?.aOff !== null) a = bellEnd(clock.genesisTs, bell) + Number(j.archive.aOff);
  if (a === null) return { ok: false, why: 'NoAnchor' };
  const s = seedRound(clock.drand, a + clock.window(bell), clock.margin);
  if (j.archived && typeof j.archive?.seed === 'string') return { ok: true, a, s, seed: j.archive.seed.toLowerCase(), source: { archive: true } };
  // The cache must name THE anchor's A (a cache without one is not trusted).
  const c = (j.caches ?? []).find(x => String(x.round) === String(s) && x.A !== undefined && x.A !== null && Number(x.A) === a && typeof x.seed === 'string');
  return c ? { ok: true, a, s, seed: c.seed.toLowerCase(), source: { cache: c.nonce } } : { ok: false, why: 'SeedNotReady', a, s };
}

// ------------------------------------------------------------------ verify in this browser
export const VERIFY_STEPS = Object.freeze(['kernel', 'seed', 'inputs', 'recompute', 'digest', 'fates']);

/**
 * Verify one clash in this browser. `deps = {herald, kernel (or a thunk
 * that loads it), clock (seasonClock), season (decoded)}`; `clash` = the
 * herald's `clash()` answer `{report, inputs}` for (p, q, bell). Answer:
 * `{result: 'match'|'mismatch'|'unchecked', steps: {id: {ok: true|false|null,
 * why?, detail?}}, args?, outcome?, digest?, builder?}`. Never rejects.
 * `kernelRuleset` (hex, optional): the ruleset hash the page's kernel must answer for this Season when it is not the
 * Season's own — a LOCAL coexist world's page runs the S1 kernel under the one alias of flocalplay-lane.mjs
 * `kernelRulesetFor` (the caller passes that function's answer; fix-loop14, LP14-4: the page loaded that kernel by
 * the alias and this check then compared it with the Season's hash itself, so every clash of a `--coexist` world
 * answered 「確かめられませんでした」 at the first step, RulesetMismatch). Absent: the Season's hash, as before.
 */
export async function verifyClash({ p, q, bell, clash, herald, kernel, clock, season, kernelRuleset = null }) {
  const steps = Object.fromEntries(VERIFY_STEPS.map(id => [id, { ok: null }]));
  const out = { result: 'unchecked', steps, args: null, outcome: null, digest: null, builder: null, seed: null };
  const done = () => {
    const vals = VERIFY_STEPS.map(id => steps[id].ok);
    if (vals.every(v => v === true)) out.result = 'match';
    else if ((steps.digest.ok === false || steps.fates.ok === false) && out.certain !== false) out.result = 'mismatch';
    else if (steps.seed.ok === false && steps.seed.why === 'SeedMismatch') out.result = 'mismatch';
    else out.result = 'unchecked';
    return out;
  };
  try {
    // kernel: the module and the season run the same rules.
    let k = null;
    try { k = typeof kernel === 'function' ? await kernel() : kernel; } catch (e) { steps.kernel = { ok: null, why: e?.code ?? 'NoWasm' }; }
    if (k) {
      const want = typeof kernelRuleset === 'string' && /^[0-9a-f]{64}$/.test(kernelRuleset) ? kernelRuleset : season?.rulesetHash ? hexOf(season.rulesetHash) : null;
      steps.kernel = want && k.rulesetHash() !== want ? { ok: false, why: 'RulesetMismatch' } : { ok: true };
    }
    // seed: THE anchor's S round.
    const report = clash?.report ?? {};
    const br = await herald.bellRegion(bell, regionOf(p, q));
    const sd = br.ok ? anchorSeed(clock, bell, br) : { ok: false, why: br.code ?? 'NoBellRecord' };
    if (!sd.ok) steps.seed = { ok: null, why: sd.why };
    else if (typeof report.seed === 'string' && report.seed.toLowerCase() !== sd.seed) steps.seed = { ok: false, why: 'SeedMismatch' };
    else if (report.anchor?.A !== undefined && report.anchor?.A !== null && Number(report.anchor.A) !== sd.a) steps.seed = { ok: false, why: 'SeedMismatch' };
    else steps.seed = { ok: true, detail: sd };
    out.seed = sd.ok ? sd : null;
    // inputs: this province-bell's, resolved.
    const ci = clash?.inputs ?? null;
    if (!ci) steps.inputs = { ok: null, why: 'NoInputs' };
    else if (ci.p !== p || ci.q !== q || ci.bell !== bell) steps.inputs = { ok: false, why: 'WrongKey' };
    else if (!(ci.flags & 2)) steps.inputs = { ok: null, why: 'NotResolved' };
    else steps.inputs = { ok: true };
    // recompute: the kernel input rebuilt, resolved by the kernel.
    const pvB64 = report.province_before_b64 ?? null;
    if (!k || steps.kernel.ok !== true || !sd.ok || steps.inputs.ok !== true) steps.recompute = { ok: null, why: 'Prerequisite' };
    else if (!pvB64) steps.recompute = { ok: null, why: 'NoProvinceBefore' };
    else {
      const pvBytes = fromBase64(pvB64);
      let pv = null;
      try { pv = decodeAccount('Province', pvBytes, { seasonId: season?.seasonId }); } catch (e) { steps.recompute = { ok: null, why: e.code ?? 'BadRecord' }; }
      if (pv && (pv.p !== p || pv.q !== q || pv.resolvedNext !== bell)) steps.recompute = { ok: null, why: 'WrongProvinceBefore' };
      else if (pv) {
        const seed = Uint8Array.from(sd.seed.match(/../g), x => parseInt(x, 16));
        // The kernel's own builder first (frontier-wasm resolve_from_inputs), else the §5.11 transcription.
        const own = k.call('resolve_from_inputs', fromInputsRequest({ provinceBytes: pvBytes, inputsBytes: fromBase64(report.inputs_b64), bell, seed }));
        let res = null;
        if (own.ok && own.status === undefined) {
          try { const d = decodeClashOut(own.value); res = outcomeDigest(d.outcome) === d.digest ? { ok: true, ...d } : { ok: false, why: 'CodecMismatch' }; } catch { res = null; }
          if (res) { out.builder = 'kernel'; out.certain = true; }
        }
        if (res?.ok) {
          // The page's own transcription too (W6-D): its args drive "what if", and it is kept only when it agrees with the kernel's builder.
          const b = buildClashArgs({ province: pv, inputs: ci, bell, seed });
          const mine = b.ok ? resolveArgs(k, b.args) : null;
          out.pageBuilder = mine?.ok && mine.digest === res.digest ? 'agrees' : b.ok && b.certain === false ? 'uncertain' : 'differs';
          if (out.pageBuilder === 'agrees') out.args = b.args;
        }
        if (!res) {
          const b = buildClashArgs({ province: pv, inputs: ci, bell, seed });
          if (!b.ok) res = { ok: false, why: b.why };
          else {
            out.args = b.args; out.certain = b.certain; out.builder = 'page';
            res = resolveArgs(k, b.args);
          }
        }
        if (res.ok) { steps.recompute = { ok: true }; out.outcome = res.outcome; out.digest = res.digest; } else steps.recompute = { ok: null, why: res.why };
      }
    }
    // digest: the Province's own record after the resolve, else the CLASH log's.
    if (out.digest) {
      const env = await herald.province(p, q, bell);
      const post = env.ok ? env.province : null;
      if (post && post.resolveSummary?.bell === bell) {
        steps.digest = hexOf(post.lastDigest) === out.digest ? { ok: true, detail: 'province' } : { ok: false, why: 'DigestMismatch', detail: 'province' };
      } else if (typeof report.outcomeDigest === 'string') {
        steps.digest = report.outcomeDigest.toLowerCase() === out.digest ? { ok: true, detail: 'log' } : { ok: false, why: 'DigestMismatch', detail: 'log' };
      } else steps.digest = { ok: null, why: 'NoDigest' };
    } else steps.digest = { ok: null, why: 'Prerequisite' };
    // fates: the program's fate table against the kernel's outcome.
    if (out.outcome && ci) {
      const bad = [];
      for (const a of ci.arrivals.filter(x => x.present === 1)) {
        const f = out.outcome.fighters.find(x => x.arrival && x.id === BigInt(a.hostId));
        if (!f || FATE_KINDS.indexOf(f.fate.kind) + 1 !== a.fate || f.troops !== a.troopsAfter) bad.push(String(a.hostId));
      }
      steps.fates = bad.length ? { ok: false, why: 'FateMismatch', detail: bad } : { ok: true };
    } else steps.fates = { ok: null, why: 'Prerequisite' };
  } catch (e) {
    out.error = String(e?.message ?? e);
  }
  return done();
}

// ------------------------------------------------------------------ the report's rows
const troopsOf = milli => Math.floor(Number(milli) / 1000);
const unitName = u => UNIT_TEXT[UNIT_ORDER[u]] ?? `#${u}`;
const postureName = p => STANCE_TEXT[POSTURES[p]] ?? '';

/**
 * Rows of a resolved clash: `[{id, kind: 'resident'|'arrival'|'garrison'|'camp',
 * faction, unit?, before, after, stamina?, posture, fate?, tile?, engaged?,
 * walls?, mine}]` (troops in whole troops), sides first by faction.
 * `mine(id)` marks the viewer's own hosts and holdings.
 */
export function outcomeRows(args, outcome, mine = () => false) {
  const rows = [];
  const res = new Map(outcome.fighters.map(f => [`${f.arrival ? 'a' : 'r'}${f.id}`, f]));
  for (const [kind, list] of [['resident', args.residents], ['arrival', args.arrivals]]) {
    for (const f of list) {
      const r = res.get(`${kind === 'arrival' ? 'a' : 'r'}${f.id}`);
      rows.push({ id: String(f.id), kind, faction: f.faction, unit: f.unit, before: troopsOf(f.troops), after: r ? troopsOf(r.troops) : null, stamina: r?.stamina ?? null,
        posture: f.posture, retreatBps: f.retreatBps, fate: r?.fate.kind ?? null, tile: r?.fate.tile ?? f.tile, engaged: !!r?.engaged, mine: !!mine(f.id) });
    }
  }
  const gres = new Map(outcome.garrisons.map(g => [String(g.id), g]));
  for (const g of args.garrisons) {
    const r = gres.get(String(g.id)), camp = g.faction === NEUTRAL;
    // (fix-loop32, LP32 BREAK-4: a camp is cleared when no troops are left OR the attackers hold its tile — the
    //  program's write-back, frontier-abi clash_model.rs `whole == 0 || gr.attackers_hold`, and the sample world's
    //  screens/rules.mjs. The record's rows say 500 → 0 and 勝利 for such a camp; the recomputed rows said the camp
    //  stayed with what its garrison had left, and the verified report flipped to 持ちこたえた)
    // (fix-loop26, loop-play26 BREAK-2: a camp cleared that way keeps what it had left as `left`, so that the report
    //  says it was cleared with troops still standing — renderCleared —: live, 400 vs 271, the kernel's camp kept 197)
    const cleared = !!r && g.troops > 0 && (r.troops === 0 || (camp && !!r.attackersHold));
    rows.push({ id: String(g.id), kind: camp ? 'camp' : 'garrison', faction: g.faction, before: troopsOf(g.troops), after: r ? (camp && cleared ? 0 : troopsOf(r.troops)) : null,
      posture: g.posture, walls: g.walls, tile: g.tile, fate: cleared ? 'Destroyed' : null, mine: !!mine(g.id),
      ...(camp && cleared ? { cleared: true, left: troopsOf(r.troops) } : {}) });
  }
  return rows.sort((a, b) => a.faction - b.faction || ['garrison', 'camp', 'resident', 'arrival'].indexOf(a.kind) - ['garrison', 'camp', 'resident', 'arrival'].indexOf(b.kind));
}

/** A keep's garrison id in a clash's outcome: `KEEP_GARRISON_ID_BASE − gen` (frontier-abi v2 kernel `keep`: u64::MAX − 65536). */
const KEEP_GARRISON_ID_BASE = 0xFFFF_FFFF_FFFE_FFFFn;
/** A camp's garrison id: u64::MAX − gen (frontier-abi clash_model `Camp::id`). */
const CAMP_ID_BASE = 0xFFFF_FFFF_FFFF_FFFFn;
/**
 * The record's rows with what the kernel recomputed laid over what the page could not read (`after` null): used only
 * when the recomputed outcome IS the chain's record (the digests match) and the page's own transcription of the
 * inputs is not kept (it does not cover a conquest keep's defenders, so `args` is null and `outcomeRows` cannot be
 * built). A keep's defenders are the outcome's garrison `KEEP_GARRISON_ID_BASE − gen`, a camp `u64::MAX − gen`, a
 * village's garrison its own id; a host is the fighter of its id. Rows that already say what was left are unchanged.
 * (Seen on the local test chain, 2026-10-11: after 「一致」 the report of a march on a keep still stamped 確認待ち and
 * read 「結果はまだ確かめていません」, because the keep's defenders after the turn were in no record the page held.)
 */
export function rowsWithOutcome(rows, outcome, before = null) {
  if (!outcome || !Array.isArray(rows)) return rows;
  const fighters = new Map((outcome.fighters ?? []).map(f => [`${f.arrival ? 'a' : 'r'}${String(f.id)}`, f]));
  const garrisons = new Map((outcome.garrisons ?? []).map(g => [String(g.id), g]));
  const big = v => { try { return BigInt(v ?? 0); } catch { return 0n; } };
  return rows.map(r => {
    // (fix-loop26: a camp whose tile the attackers hold is cleared — as outcomeRows —; said with what it had left even
    //  when the Province after the turn already gave 0: live, 400 vs 271, the kernel's camp kept 197.659 troops)
    if (r.kind === 'camp' && !r.cleared) {
      const g = garrisons.get(String(CAMP_ID_BASE - big(before?.camp?.gen)));
      if (g?.attackersHold) return { ...r, after: 0, fate: 'Destroyed', cleared: true, left: Math.min(troopsOf(g.troops), r.before) };
    }
    if (r.after !== null && r.after !== undefined) return r;
    if (r.kind === 'arrival' || r.kind === 'resident') {
      const f = fighters.get(`${r.kind === 'arrival' ? 'a' : 'r'}${r.id}`);
      return f ? { ...r, after: Math.min(troopsOf(f.troops), r.before), fate: f.fate?.kind ?? r.fate, tile: Number.isInteger(f.fate?.tile) ? f.fate.tile : r.tile } : r;
    }
    const id = r.keep ? String(KEEP_GARRISON_ID_BASE - big(before?.keep?.gen)) : r.kind === 'camp' ? String(CAMP_ID_BASE - big(before?.camp?.gen)) : String(r.id);
    const g = garrisons.get(id);
    if (!g) return r;
    // (fix-loop32: a camp whose tile the attackers hold is cleared, as in outcomeRows)
    const left = r.kind === 'camp' && g.attackersHold ? 0 : Math.min(troopsOf(g.troops), r.before);
    return { ...r, after: left, fate: left === 0 && r.before > 0 ? 'Destroyed' : r.fate };
  });
}

/**
 * (fix-loop14, LP14-4) Whether the records the page holds leave a side's "after" unknown before the check: a host that
 * stood on the tile (or a keep's defenders) when a later turn has been resolved there since, so the Province now is no
 * longer the Province after that turn (app.mjs openReport gives `after` null). The report then read 「316 → —」 and
 * 「あなたの損害：— / 316」 until the player pressed the check; the page runs the same check by itself for such a
 * report (app.mjs openReport), once, and a report whose record is whole waits for the player's press as before.
 */
export function outcomeUnknown(r, mine = () => false) {
  if (!r?.clash || r.verify) return false;
  return recordRows({ inputs: r.clash.inputs, before: r.before ?? null, after: r.after ?? null, destroyed: r.destroyed ?? null }, mine).some(x => x.after === null || x.after === undefined);
}

/** Rows before verification, from the ClashInputs bytes alone (the arrivals the program wrote). */
export function inputRows(ci, mine = () => false) {
  return (ci?.arrivals ?? []).filter(a => a.present === 1).map(a => ({
    id: String(a.hostId), kind: 'arrival', faction: a.faction, unit: a.unit, before: troopsOf(a.troops), after: a.fate ? troopsOf(a.troopsAfter) : null,
    posture: a.stance, retreatBps: a.retreat || null, fate: FATE_KINDS[a.fate - 1] ?? null, tile: a.tile, mine: !!mine(a.hostId),
  })).sort((a, b) => a.faction - b.faction);
}

/**
 * Rows before verification, from the public records the page already holds (the capture of 2026-10-10: the report
 * of a clash at the viewer's own village showed only the attackers, "one nation clashed", while the replay of the
 * same clash showed the viewer's losses): the arrivals as the program wrote them (ClashInputs), and on the tiles
 * where they fought the hosts, the garrison and the camp that stood there in the Province before the bell
 * (`before`: the report's `province_before_b64`), with what is left of each in the Province after it (`after`: given
 * only when that bell's clash is the last one resolved, so nothing later is counted; null leaves "after" unknown).
 * A host that is no longer in the Province's roster after the bell is counted as lost only when it is not there at
 * all; one that has left on a march since is counted with the troops it left with.
 */
export function recordRows({ inputs, before = null, after = null, destroyed = null }, mine = () => false) {
  const rows = inputRows(inputs, mine);
  if (!before) return rows;
  const tiles = new Set(rows.map(r => r.tile));
  const arrived = new Set(rows.map(r => r.id));
  // a conquest keep's own defenders (the Province's `keep`) fight whoever of another nation is on the keep's tile: a
  // host that arrives there, and a host that already stood there before the turn. The turns after the arrival of a
  // march on a keep are records with no arrival in them: the keep's tile is a tile of the clash all the same. (Seen on
  // the local test chain, 2026-10-11: the report of the turn in which a host beat a keep's last defenders read
  // 「戦った軍勢はいません」, no nation, no losses, and then 「一致」.)
  const kd = keepDefenders(before, after, [...(inputs?.arrivals ?? []).filter(a => a.present === 1), ...(before.entries ?? []).filter(e => e.state === 1 && !arrived.has(String(e.id)))]);
  if (kd) tiles.add(kd.tile);
  const then = new Map((after?.entries ?? []).filter(e => e.state >= 1 && e.state <= 3).map(e => [String(e.id), e]));
  const stood = (before.entries ?? []).filter(e => e.state === 1 && tiles.has(e.tile) && !arrived.has(String(e.id)));
  // (a host that is gone from the roster was destroyed in the clash only as far as the Province's own count of the
  // destroyed (`destroyed`: its resolve summary) covers it: one dissolved since is not said to have fallen)
  const gone = stood.filter(e => !then.has(String(e.id))).length, fell = rows.filter(r => r.fate === 'Destroyed').length;
  const lostKnown = !!after && (gone === 0 || (Number.isInteger(destroyed) && destroyed >= fell + gone));
  for (const e of stood) {
    const now = then.get(String(e.id));
    const known = !!after && (!!now || lostKnown);
    rows.push({ id: String(e.id), kind: 'resident', faction: e.faction, unit: e.unit ?? 0, before: troopsOf(e.troops), after: known ? (now ? Math.min(troopsOf(now.troops), troopsOf(e.troops)) : 0) : null,
      posture: 0, retreatBps: null, fate: known ? (now ? 'Stays' : 'Destroyed') : null, tile: e.tile, mine: !!mine(e.id) });
  }
  const sites = Array.from(before.sites ?? []);
  (before.siteMirror ?? []).forEach((m, j) => {
    if (!m || m.state !== 1 || !tiles.has(sites[j]) || troopsOf(m.garrison) <= 0) return;
    const id = hostId({ p: before.p, q: before.q, site: j, gen: m.gen, seq: 0 });
    // (never more than stood there: a garrison raised since the clash is not a negative loss)
    const left = after?.siteMirror?.[j] ? Math.min(troopsOf(after.siteMirror[j].garrison), troopsOf(m.garrison)) : null;
    rows.push({ id: String(id), kind: 'garrison', faction: m.faction, before: troopsOf(m.garrison), after: left, posture: 3, tile: sites[j], fate: left === 0 ? 'Destroyed' : null, mine: !!mine(id) });
  });
  // (fix-loop26, loop-play26 BREAK-1: a camp in a province of MAX_GARRISONS holdings sits the turn out — the rule's own
  //  `camp.present() && garrisons.len() < MAX_GARRISONS`, as buildClashArgs above — so it is no side of the clash. Listed
  //  as one, it read "Held: the enemy is still on the field too", Barbarian camp 196→196, for a turn nobody fought;
  //  noFightOf says why instead)
  if (before.camp?.state === 1 && tiles.has(before.camp.tile) && garrisonsIn(before) < MAX_GARRISONS) {
    const left = after ? (after.camp?.state === 1 ? Number(after.camp.troops) : 0) : null;
    rows.push({ id: 'camp', kind: 'camp', faction: NEUTRAL, before: Number(before.camp.troops), after: left, posture: 0, tile: before.camp.tile, fate: left === 0 ? 'Destroyed' : null, mine: false });
  }
  if (kd) rows.push({ id: 'keep', kind: 'garrison', faction: kd.side.faction, before: kd.side.before, after: kd.side.after, posture: 3, tile: kd.tile, fate: kd.side.after === 0 ? 'Destroyed' : null, mine: false, keep: true });
  return rows.sort((a, b) => a.faction - b.faction || ['garrison', 'camp', 'resident', 'arrival'].indexOf(a.kind) - ['garrison', 'camp', 'resident', 'arrival'].indexOf(b.kind));
}

/**
 * (fix-loop26) The rows a report `r` (FS.report) shows: the recomputed outcome's once verified, else the records'
 * (recordRows), with what a matching recomputation said laid over them (rowsWithOutcome). `render` and app.mjs ask this.
 */
export function reportRows(r, mine = () => false) {
  const v = r?.verify;
  const recRows = () => recordRows({ inputs: r?.clash?.inputs, before: r?.before ?? null, after: r?.after ?? null, destroyed: r?.destroyed ?? null }, mine);
  return v?.outcome && v.args ? outcomeRows(v.args, v.outcome, mine) : v?.outcome && v.result === 'match' ? rowsWithOutcome(recRows(), v.outcome, r?.before ?? null) : recRows();
}

/**
 * (fix-loop26, loop-play26 BREAK-1 / Q-LP26-1 rec (a)) Whether the viewer's own arrival in report `r` met no battle, and
 * why: `{noFight, cause: 'garrisons' | 'none', garrisons, campTroops}` or null (it fought, or it is no arrival of the
 * viewer's). 'garrisons': the camp stood on the arrival tile in a province of MAX_GARRISONS holdings (the Province
 * before the turn, the report's own copy), so it sat the turn out — `noFight` unless another side stood on that tile.
 * 'none': the CLASH record (or the recomputation) counts no engagement and no other side is on the arrival tile.
 */
export function noFightOf(r, rows) {
  const own = (rows ?? []).filter(x => x.mine && x.kind === 'arrival');
  if (!own.length) return null;
  const tiles = new Set(own.map(x => x.tile).filter(Number.isInteger));
  const foes = rows.some(x => !x.mine && x.faction !== own[0].faction && (!tiles.size || !Number.isInteger(x.tile) || tiles.has(x.tile)));
  const raw = r?.verify?.outcome?.engagements ?? r?.clash?.report?.decoded?.engagements;
  const eng = raw === null || raw === undefined ? null : Number(raw);
  const pv = r?.before ?? null;
  if (pv?.camp?.state === 1 && tiles.has(pv.camp.tile) && garrisonsIn(pv) >= MAX_GARRISONS) {
    return { noFight: !foes, cause: 'garrisons', garrisons: garrisonsIn(pv), campTroops: Number(pv.camp.troops) };
  }
  if (eng === 0 && !foes) return { noFight: true, cause: 'none', garrisons: null, campTroops: null };
  return null;
}

/** (fix-loop26, BREAK-2) The line that says a camp was cleared with troops left: the attackers held its tile (outcomeRows). */
function renderCleared(rows) {
  const c = (rows ?? []).find(x => x.kind === 'camp' && x.cleared && x.left > 0);
  if (!c) return '';
  return html`<p class="muted report-cleared" data-report-cleared="1">${L`野営地は制圧されました。戦いの後も野営地の兵は ${fmtNum(c.left)} 残っていましたが、攻め手がそのマスを押さえたため、野営地は消えました（攻め手にマスを押さえられた野営地は、兵が残っていても制圧されます）。`}</p>`;
}

/** (fix-loop26) The line that says a turn had no battle, and why (noFightOf). */
function renderNoFight(nf) {
  if (!nf) return '';
  const camp = nf.cause === 'garrisons' ? L`野営地は戦いに加わりませんでした。この州には村が ${fmtNum(nf.garrisons)} 立っていて、野営地が戦うのは州の村が ${fmtNum(MAX_GARRISONS)} 未満のときだけです。` : '';
  const none = nf.noFight ? L`このターン、あなたの軍勢が着いたマスでは戦いがありませんでした。兵は失っていません。` : '';
  return html`<p class="notice report-nofight" role="status" data-report-nofight="${nf.cause}">${icon('alert')}<span>${camp}${none}</span></p>`;
}

// ------------------------------------------------------------------ the headline
/** Stances that beat another (the triangle): Assault > Flank > Brace > Assault. */
const BEATS = { 1: 2, 2: 3, 3: 1 };
const lossOf = r => (r.after === null ? 0 : Math.max(0, r.before - r.after));

/**
 * The headline of a clash for the viewer (UI plan D1): `{mine, lost, before,
 * result: 'won'|'held'|'fell'|'turned'|'none', reached, fates, role, foe}`
 * from the rows; `mine` false for a spectator (then `leader` is the faction
 * with the most troops left on the field, or null). `role` says whether the
 * viewer arrived ('attack') or was there ('defend'); `foe` what became of
 * the other side, so that the headline agrees with the numbers under it
 * (UX design 11.13): 'none' (the rows name no other side), 'stays' (some of
 * it holds the field), 'camp' (a barbarian camp with nothing left),
 * 'destroyed' (nothing left of it), 'left' (it has troops but did not stay).
 */
export function summaryOf(rows) {
  const own = rows.filter(r => r.mine);
  const known = rows.every(r => r.after !== null);
  if (!own.length) {
    const left = new Map();
    for (const r of rows) if (r.after !== null && r.kind !== 'camp' && (r.fate === null || r.fate === 'Stays')) left.set(r.faction, (left.get(r.faction) ?? 0) + r.after);
    let leader = null, best = 0;
    for (const [f, n] of left) if (n > best) { best = n; leader = f; }
    return { mine: false, known, leader, lost: rows.reduce((a, r) => a + lossOf(r), 0), factions: new Set(rows.map(r => r.faction)).size };
  }
  const lost = own.reduce((a, r) => a + lossOf(r), 0), before = own.reduce((a, r) => a + r.before, 0);
  const arrivals = own.filter(r => r.kind === 'arrival');
  const reached = arrivals.length ? arrivals.some(r => r.fate === 'Stays') : null;
  // (the other side is who the viewer's hosts met: the other nations' rows on the tiles the viewer's own rows are on. A
  // host of a third nation that arrived on another tile of the province in the same turn fought nobody here — the play
  // of 2026-10-11 read 「持ちこたえた：相手も戦場に残っている」 under a camp that was cleared, because a neighbour's host had
  // arrived elsewhere in the province, while the battle on the map said 勝利. Rows that name no tile count as before.)
  const met = new Set(own.map(r => r.tile).filter(Number.isInteger));
  const foes = rows.filter(r => !r.mine && r.faction !== own[0].faction && (!met.size || !Number.isInteger(r.tile) || met.has(r.tile)));
  // what became of each side: the one function the battle on the map asks too (people/outcome.mjs), so the stamp
  // here, the title across the map and the tags under the losses say one thing of one result
  const ownOut = sideOutcome(own), foeOut = foes.length ? sideOutcome(foes) : undefined;
  const result = !known || ownOut === null ? 'none' : ownOut === 'Destroyed' ? 'fell' : ownOut !== 'Stays' ? 'turned' : foeOut === 'Stays' ? 'held' : 'won';
  const foe = !foes.length ? 'none' : foeOut === null ? 'unknown' : foeOut === 'Stays' ? 'stays' : foeOut !== 'Destroyed' ? 'left' : foes.every(r => r.kind === 'camp') ? 'camp' : 'destroyed';
  // (`lostKnown`: what was left of every one of the viewer's own rows is known. A host that stood where it fought, in a
  // report opened after later turns, is not read from any record the page holds until the clash is verified: its losses
  // are then not said as 0)
  return { mine: true, known, lost, lostKnown: own.every(r => r.after !== null), before, result, reached, fates: own.map(r => r.fate).filter(Boolean), faction: own[0].faction, role: arrivals.length ? 'attack' : 'defend', foe, own: ownOut, other: foeOut };
}

/**
 * Per-tile detail (UI plan D2, spec §7.9): `[{tile, sides: [{faction, lost,
 * dealt, stance, mine}], edges: [{winner, loser}], retaliation}]` — `dealt`
 * is the losses of the other sides on that tile (the rules share them out;
 * the rows do not say who struck whom), `edges` the stance matches the
 * triangle favours, `retaliation` the losses the attackers took on a tile a
 * garrison or a camp defended.
 */
export function tileDetail(rows) {
  const tiles = new Map();
  for (const r of rows) {
    if (r.tile === undefined || r.tile === null || r.after === null) continue;
    const t = tiles.get(r.tile) ?? { tile: r.tile, rows: [] };
    t.rows.push(r);
    tiles.set(r.tile, t);
  }
  const out = [];
  for (const t of tiles.values()) {
    const by = new Map();
    for (const r of t.rows) {
      const s = by.get(r.faction) ?? { faction: r.faction, lost: 0, before: 0, stance: null, mine: false };
      s.lost += lossOf(r); s.before += r.before; s.mine ||= r.mine;
      if ((r.kind === 'arrival' || r.kind === 'resident') && s.stance === null) s.stance = r.posture;
      by.set(r.faction, s);
    }
    if (by.size < 2) continue;
    const sides = [...by.values()];
    const total = sides.reduce((a, s) => a + s.lost, 0);
    for (const s of sides) s.dealt = total - s.lost;
    const edges = [];
    for (const a of sides) for (const b of sides) if (a !== b && BEATS[a.stance] === b.stance) edges.push({ winner: a.faction, loser: b.faction, stance: a.stance, against: b.stance });
    const held = t.rows.filter(r => r.kind === 'garrison' || r.kind === 'camp');
    const retaliation = held.length ? t.rows.filter(r => r.kind === 'arrival' && !held.some(h => h.faction === r.faction)).reduce((a, r) => a + lossOf(r), 0) : 0;
    // (a keep always fights behind walls: clash.rs `keep::garrison`; its row carries `keep`, not `walls`)
    out.push({ tile: t.tile, sides, edges, retaliation, walls: held.some(h => h.walls || h.keep) });
  }
  return out.sort((a, b) => a.tile - b.tile);
}

/**
 * Why the viewer's march did not stay on the tile it reached (the UI check of 2026-10-26: a report read 「撤退」 over
 * 87 left against 88, with no word of why): `{tile, own: {troops, strength, unit}, foe: {faction, camp, troops,
 * strength}, close, walls, retreated, keepLeft}` or null. The tile goes to the side with the most strength left after
 * the clash (troops × strength per troop; a garrison, a keep or a camp fights at 10), a tie to the side that was
 * already there (clash.rs, "one side holds the field"). `close`: the two within a tenth of each other, a gap the
 * roll (±10%) can turn. `keepLeft`: the keep's defenders after the clash when the tile was a keep's (they do not
 * regrow), else null. For a host of the viewer's that left the tile with troops (`summaryOf` result 'turned'): one
 * that arrived, or one that already stood there and lost the tile to the keep's defenders in a later turn of the
 * contest (the live check of 2026-10-26: 60 → 52 against the keep's 60 → 53 on the contest's fifth turn).
 */
export function fieldWhy(rows, sum) {
  if (!sum?.mine || sum.result !== 'turned') return null;
  const own = rows.filter(r => r.mine && (r.kind === 'arrival' || r.kind === 'resident') && r.after !== null);
  if (!own.length) return null;
  const retreated = own.every(r => r.fate === 'Retreated');
  const tile = own[0].tile;
  const strength = r => (r.kind === 'garrison' || r.kind === 'camp' ? 10 : UNIT_STATS[r.unit]?.strength ?? 0);
  const mineHere = own.filter(r => r.tile === tile);
  const foes = rows.filter(r => !r.mine && r.faction !== own[0].faction && r.tile === tile && r.after !== null && r.after > 0 && (r.fate === null || r.fate === 'Stays'));
  if (!foes.length && !retreated) return null;
  const sumOf = xs => xs.reduce((a, r) => a + r.after, 0);
  const strOf = xs => xs.reduce((a, r) => a + r.after * strength(r), 0);
  const ownStr = strOf(mineHere), foeStr = strOf(foes);
  const lead = foes.reduce((a, r) => (r.after * strength(r) > a.after * strength(a) ? r : a), foes[0] ?? { faction: null, kind: null, after: 0 });
  const keep = foes.find(r => r.keep) ?? null;
  return {
    tile, retreated,
    own: { troops: sumOf(mineHere), strength: ownStr, unit: mineHere[0].unit },
    foe: { faction: lead.faction, camp: lead.kind === 'camp', troops: sumOf(foes), strength: foeStr },
    close: Math.abs(ownStr - foeStr) <= 0.1 * Math.max(ownStr, foeStr, 1),
    walls: foes.some(r => r.walls || r.keep),
    keepLeft: keep ? keep.after : null,
  };
}

// ------------------------------------------------------------------ rendering
const KIND_TEXT = { resident: () => L`駐留`, arrival: () => L`到着`, garrison: () => L`守備隊`, camp: () => L`蛮族の野営地` };
// (the steps and their refusals stand under the report's "proof details": the words of the proof — 乱数, 要約 — may be said there)
const STEP_TEXT = {
  kernel: () => L`ルールがこの世界のものと同じ`,
  seed: () => L`乱数がこのターンの公開乱数のもの`,
  inputs: () => L`衝突の入力がこの州とこのターンのもの`,
  recompute: () => L`このブラウザで衝突を計算し直した`,
  digest: () => L`結果の要約がチェーンの記録と一致`,
  fates: () => L`到着した軍勢の結果がチェーンの記録と一致`,
};
const CODE_TEXT = {
  NoWasm: () => L`ルールを読み込めません`,
  RulesetMismatch: () => L`読み込んだルールがこの世界のものと違います`,
  NoBellRecord: () => L`このターンの記録をまだ読めません`,
  NoAnchor: () => L`このターンの公開乱数の記録がありません`,
  SeedNotReady: () => L`このターンの乱数がまだありません`,
  SeedMismatch: () => L`報告の乱数が公開乱数のものと違います`,
  NoInputs: () => L`衝突の入力がありません`,
  NotResolved: () => L`衝突はまだ決着していません`,
  WrongKey: () => L`入力が別の州かターンのものです`,
  NoProvinceBefore: () => L`決着前の州の記録が報告にありません（記録の配信待ち）`,
  WrongProvinceBefore: () => L`決着前の州の記録がこのターンのものではありません`,
  Unsettled: () => L`前のターンの変更がまだ反映されていない記録です`,
  Refused: () => L`ルールが入力を受け付けませんでした`,
  BadInput: () => L`ルールが入力を読めませんでした`,
  BadUnit: () => L`記録に知らない兵種があります`,
  BadRecord: () => L`記録を読めませんでした`,
  CodecMismatch: () => L`結果の読み取りが一致しません`,
  DigestMismatch: () => L`結果の要約がチェーンの記録と違います`,
  FateMismatch: () => L`到着した軍勢の結果がチェーンの記録と違います`,
  NoDigest: () => L`比べるチェーンの記録がありません`,
  Prerequisite: () => L`前の確認が済んでいません`,
};
export const codeText = why => CODE_TEXT[why]?.() ?? String(why ?? '');

/** The verification's headline. */
export function resultText(v) {
  if (!v) return '';
  if (v.result === 'match') return L`一致：このブラウザで計算し直した結果はチェーンの記録と同じです`;
  if (v.result === 'mismatch') return L`不一致：計算し直した結果がチェーンの記録と違います`;
  return L`確かめられませんでした（足りない記録があります）`;
}

function rowHtml(r, ownerOf = null) {
  const stance = r.kind === 'arrival' || r.kind === 'resident' ? postureName(r.posture) : r.walls ? L`城壁あり` : '';
  const fate = r.fate ? FATE_TEXT[r.fate] ?? r.fate : r.kind === 'garrison' || r.kind === 'camp' ? L`守った` : '—';
  const who = ownerOf && r.kind !== 'camp' ? ownerOf(r.id) : null;
  return html`<tr class="${r.mine ? 'mine' : ''}"><th scope="row">${who ? raw(personChip(who, r.faction, { size: 30, own: !!r.mine })) : ''}${swatch(r.faction)}${factionName(r.faction)} · ${KIND_TEXT[r.kind]()}${r.unit !== undefined ? html` · ${unitName(r.unit)}` : ''}${r.mine ? html` <span class="mine-mark">${L`（あなた）`}</span>` : ''}</th>
    <td>${fmtNum(r.before)} → ${r.after === null ? '—' : fmtNum(r.after)}</td><td>${stance}</td><td>${fate}</td></tr>`;
}

/** The fighters table (shared with practice results). */
export function renderRows(rows, caption, ownerOf = null) {
  if (!rows.length) return html`<p class="muted">${L`戦った軍勢はいません`}</p>`;
  return html`<table class="stores"><caption class="visually-hidden">${caption}</caption>
    <thead><tr><th scope="col">${L`軍勢`}</th><th scope="col">${L`兵（前 → 後）`}</th><th scope="col">${L`構え`}</th><th scope="col">${L`結果`}</th></tr></thead>
    <tbody>${rows.map(r => rowHtml(r, ownerOf))}</tbody></table>`;
}

/**
 * The sides of a clash for the troop bars: `[{faction, camp, mine, before,
 * after, lost}]` — one per nation (the barbarians' camp is its own side),
 * the viewer's first, then by troops before the clash. `after` is null while
 * a row's troops after are not known.
 */
export function sidesOf(rows) {
  const by = new Map();
  for (const r of rows) {
    const key = r.kind === 'camp' ? 'camp' : `f${r.faction}`;
    const s = by.get(key) ?? { faction: r.faction, camp: r.kind === 'camp', mine: false, before: 0, after: 0, known: true, ownBefore: 0, ownAfter: 0, ownKnown: true, others: 0 };
    s.before += r.before; s.mine ||= r.mine;
    if (r.after === null) s.known = false; else s.after += r.after;
    // (fix-loop40, loop-play40 nit-2: the side is the whole nation — "Fjordal (you) 680 → 616" summed the other Fjordal
    //  villages' hosts with the player's 300, under "Your losses: 64 of 300". The player's own part is kept apart)
    if (r.mine) { s.ownBefore += r.before; if (r.after === null) s.ownKnown = false; else s.ownAfter += r.after; } else s.others++;
    by.set(key, s);
  }
  return [...by.values()].map(s => ({ faction: s.faction, camp: s.camp, mine: s.mine, before: s.before, after: s.known ? s.after : null, lost: s.known ? Math.max(0, s.before - s.after) : null,
    // `own` (only on a side of the viewer's that also holds other hosts of the nation): the viewer's own hosts' part
    ...(s.mine && s.others > 0 ? { own: { before: s.ownBefore, after: s.ownKnown ? s.ownAfter : null } } : {}) }))
    .sort((a, b) => Number(b.mine) - Number(a.mine) || b.before - a.before);
}

/** (nit-2) Under a side that is the viewer's whole nation: the viewer's own hosts' part of it. */
const ownPart = s => (s.own ? html`<span class="side-own muted" data-own-before="${s.own.before}">${L`うちあなたの軍勢 ${fmtNum(s.own.before)} → ${s.own.after === null ? '—' : fmtNum(s.own.after)}`}</span>` : '');
/** The troop bars: each side before and after, the loss between them. */
export function renderSides(rows) {
  const sides = sidesOf(rows);
  if (!sides.length) return html`<p class="muted">${L`戦った軍勢はいません`}</p>`;
  const max = Math.max(1, ...sides.map(s => s.before));
  return html`<ul class="sides">${sides.map(s => html`<li class="side${s.mine ? ' mine' : ''}">
    <span class="side-who">${s.camp ? html`${swatch(NEUTRAL)}${KIND_TEXT.camp()}` : html`${swatch(s.faction)}${factionName(s.faction)}`}${s.mine ? html` <span class="mine-mark">${s.own ? L`（あなたの国の全軍勢）` : L`（あなた）`}</span>` : ''}</span>
    ${lossBar(s.before, s.after, max, s.mine ? 'bar-own' : 'bar-foe')}
    <span class="side-n"><span class="side-ba">${fmtNum(s.before)} → ${s.after === null ? '—' : fmtNum(s.after)}</span>${s.lost ? html`<strong class="side-lost">−${fmtNum(s.lost)}</strong>` : ''}</span>${ownPart(s)}</li>`)}</ul>`;
}

/**
 * The two main sides face to face (the viewer's first, then the largest): each side's face, the
 * character of its nation (the viewer's own in the gold ring; a camp has its tent), the troops
 * before and after, the loss, a bar. Further
 * sides follow as bars under it.
 */
export function renderVersus(rows) {
  const sides = sidesOf(rows);
  if (!sides.length) return html`<p class="muted">${L`戦った軍勢はいません`}</p>`;
  const max = Math.max(1, ...sides.map(s => s.before));
  const face = s => (s.camp || !(s.faction >= 0 && s.faction < 6) ? html`<span class="vs-face vs-camp">${icon('tent')}</span>` : html`<span class="vs-face">${raw(playerFace(s.faction, { size: 56, own: !!s.mine }))}</span>`);
  const block = (s, cls) => html`<div class="vs-side ${cls}${s.mine ? ' mine' : ''}">${face(s)}
    <div class="vs-text"><span class="vs-who">${s.camp ? KIND_TEXT.camp() : html`${swatch(s.faction)}${factionName(s.faction)}`}${s.mine ? html`<span class="mine-mark">${s.own ? L`（あなたの国の全軍勢）` : L`（あなた）`}</span>` : ''}</span>
      <span class="vs-n"><span class="side-ba">${fmtNum(s.before)} → ${s.after === null ? '—' : fmtNum(s.after)}</span>${s.lost ? html`<strong class="side-lost">−${fmtNum(s.lost)}</strong>` : ''}</span>${ownPart(s)}</div>
    ${lossBar(s.before, s.after, max, s.mine ? 'bar-own' : 'bar-foe')}</div>`;
  const [a, b, ...rest] = sides;
  return html`<div class="versus-band${b ? '' : ' vs-one'}">${block(a, 'vs-a')}${b ? html`<span class="vs-mark" aria-hidden="true">${icon('swords')}</span>${block(b, 'vs-b')}` : ''}</div>
    ${rest.length ? html`<ul class="sides sides-rest">${rest.map(s => html`<li class="side${s.mine ? ' mine' : ''}">
      <span class="side-who">${s.camp ? html`${swatch(NEUTRAL)}${KIND_TEXT.camp()}` : html`${swatch(s.faction)}${factionName(s.faction)}`}</span>
      ${lossBar(s.before, s.after, max, 'bar-foe')}
      <span class="side-n"><span class="side-ba">${fmtNum(s.before)} → ${s.after === null ? '—' : fmtNum(s.after)}</span>${s.lost ? html`<strong class="side-lost">−${fmtNum(s.lost)}</strong>` : ''}</span></li>`)}</ul>` : ''}`;
}

function renderSteps(v) {
  return html`<ol class="list">${VERIFY_STEPS.map(id => {
    const s = v.steps[id];
    const mark = s.ok === true ? L`済` : s.ok === false ? L`違う` : L`未確認`;
    return html`<li><strong>${mark}</strong> ${STEP_TEXT[id]()}${s.why ? html` <span class="muted">${codeText(s.why)}</span>` : ''}</li>`;
  })}</ol>`;
}

/**
 * The keep a clash was fought over, or null: `r.keep` is the province's
 * /h/keep record (app.mjs openReport), and the clash counts when a side
 * stood on the keep's tile. `{holder, contender, progress, required, taken}`:
 * the contest as it stands now (`live`: the controller's keep, when it has
 * one) and the capture the clash's contest ended in, if it did.
 */
export function keepStake(r, rows, live = null) {
  const k = r?.keep;
  if (!k || !Number.isInteger(k.tile) || !Number.isInteger(k.holder) || !rows.some(x => x.tile === k.tile)) return null;
  const contests = Array.isArray(k.contests) ? k.contests : [];
  const fought = contests.find(c => c.from - 1 <= r.bell && r.bell <= (c.to ?? Infinity));
  const taken = fought?.outcome === 'taken' ? (k.captures ?? []).find(c => c.bell === fought.to) ?? null : null;
  const running = contests.find(c => c.outcome === 'running') ?? null;
  const contender = Number.isInteger(live?.contender) && live.contender >= 0 && live.contender < 6 ? live.contender : live ? null : running?.contender ?? null;
  const required = Number(live?.requiredBells);
  return { holder: Number.isInteger(live?.holder) ? live.holder : k.holder, contender, progress: contender === null ? null : Number(live?.progress ?? running?.progress ?? 0),
    required: Number.isFinite(required) && required > 0 ? required : null, taken };
}

/** One line on what the clash was for, with the way to the keep panel (the province's inspector). */
function renderStake(r, stake) {
  if (!stake) return '';
  const holder = factionName(stake.holder);
  return html`<p class="report-keep">${icon('flag')}${stake.contender !== null && stake.required !== null
    // (fix-loop14, LP14-5: the count is the BESIEGER's, and the line named only the holder — 「いまの保持者 アステル、奪取まで
    //  41/72 ターン」 read as if the holder were capturing its own keep. The besieger is named with its count)
    ? L`この戦いは州 ${r.p},${r.q} の砦をめぐるものです：いまの保持者 ${holder}。${factionName(stake.contender)}が包囲中：${fmtNum(stake.progress)}/${fmtNum(stake.required)} ターン（すべて満たすと奪取）`
    : L`この戦いは州 ${r.p},${r.q} の砦をめぐるものです：いまの保持者 ${holder}`}${stake.taken ? html` · ${L`第${fmtNum(stake.taken.bell)}ターンに ${factionName(stake.taken.to)} が ${factionName(stake.taken.from)} から奪った`}` : ''}
    <button type="button" class="btn small" data-act="goto" data-p="${r.p}" data-q="${r.q}">${L`砦を見る`}</button></p>`;
}

/**
 * The report as a document (UX design 8.3: a wide parchment card over the
 * map): the outcome as a stamp, the troop bars before and after, the
 * leader's line, "replay" and "see on the map"; the rows, the tiles and the
 * proof on demand. `FS.report = {p, q, bell, loading?, error?, clash?,
 * keep?, verify?, verifying?}`; `mine(id)` marks the viewer's own; `whatIf` offers
 * the practice "what if" (not on the spectator page: it has no own hosts).
 */
/**
 * What was forecast beside what happened (docs/design/uplift/02-CORE-FLOW): for each arrival of the viewer's in this
 * clash whose seal this device kept a forecast for (hud/forecastbook.mjs), the range the card showed (予測, dashed)
 * and what the record says now (確定, a solid stamp). A row without a kept forecast is not shown: nothing is made up
 * after the fact. Before the outcome is known the result column says so.
 */
export function renderPrediction(rows, bell, forecastOf) {
  if (typeof forecastOf !== 'function') return '';
  const items = rows.filter(x => x.mine && x.kind === 'arrival').map(x => ({ x, f: forecastOf(x.id, bell) })).filter(o => o.f);
  if (!items.length) return '';
  const range = f => (f.min === f.max ? fmtNum(f.min) : L`${fmtNum(f.min)}〜${fmtNum(f.max)}`);
  return html`<section class="rep-predict" aria-label="${L`予測と確定`}">
    <table class="rp-table"><thead><tr><th></th><th><span class="state-tag state-forecast">${L`予測`}</span> ${L`出発時`}</th><th><span class="state-tag state-done">${L`確定`}</span> ${L`ターン ${fmtNum(bell)}`}</th></tr></thead>
    <tbody>${items.map(({ x, f }) => html`<tr><th>${L`残る兵`}</th><td>${range(f)}</td><td><strong>${x.after === null ? L`確かめると出ます` : fmtNum(x.after)}</strong>${x.after !== null && (x.after < f.min || x.after > f.max) ? html` <span class="rp-out">${L`予測の幅の外`}</span>` : ''}</td></tr>`)}</tbody></table>
    <p class="muted rp-note">${L`予測は、出発したときにこの端末がルールで試した幅です。確定は、チェーンの記録の数です。`}</p></section>`;
}

export function render(FS, mine = () => false, { whatIf = true, ownerOf = null, forecastOf = null } = {}) {
  const r = FS.report;
  if (!r) return '';
  // the place by a name, the turn once (the chip beside the title): no coordinates and no second number in the title
  const title = L`衝突の報告：${provinceName(FS, r.p, r.q)}`;
  // (the kind of paper small above, the place large: 「衝突の報告：ラマールの町のある州」 broke in the middle of the place on a
  // phone. The way out of the paper goes back to what was under it — the drawer's own × closes the drawer — so it says
  // 戻る: two buttons both called 閉じる did different things, 07-HUD-TEXT-FX)
  const close = html`<button type="button" class="btn small quiet report-x" data-act="report-close">${icon('return')}${L`戻る`}</button>`;
  const head = html`<header class="doc-head"><span class="doc-titles"><h3 id="report-title"><span class="doc-kicker">${L`衝突の報告`}</span><span class="doc-place">${provinceName(FS, r.p, r.q)}</span></h3></span>${chip(html`${icon('bell')}${L`ターン ${fmtNum(r.bell)}`}`)}${close}</header>`;
  if (r.loading) return html`<section aria-labelledby="report-title" class="report doc">${head}<div class="wait-row">${ring(null)}<p class="muted">${L`読み込み中…`}</p></div></section>`;
  // (fix-loop5, L5-6: a clash of other nations whose place is out of sight now is not read under the fog of a local world)
  if (r.hidden) return html`<section aria-labelledby="report-title" class="report doc">${head}<p class="notice" role="status" data-report-hidden="1">${L`この場所はいま見えていません。ほかの国どうしの衝突の報告は、その場所が見えているあいだだけ開けます。`}</p>
    <div class="actions"><button type="button" class="btn" data-act="goto" data-p="${r.p}" data-q="${r.q}">${L`地図で見る`}</button></div></section>`;
  // (2026-11-17, ⑦: a report that could not be read is not the end of the way: the same request can be made again from
  //  here — app `report-open` → openReport, which keeps its own checks of the world and of the last request — and the
  //  place can still be gone to. It said only that it could not be read, with 戻る: the person had to find the entry
  //  again. Not read is not "no clash": said as that.)
  if (r.error) return html`<section aria-labelledby="report-title" class="report doc">${head}<p class="notice error" role="alert">${L`報告を読めませんでした（${r.error}）`}</p>
    <p class="muted">${L`戦いがなかったという意味ではありません。もう一度読み込めます。`}</p>
    <div class="actions"><button type="button" class="btn primary" data-act="report-open" data-p="${r.p}" data-q="${r.q}" data-bell="${r.bell}">${icon('return')}${L`もう一度読み込む`}</button>
      <button type="button" class="btn" data-act="goto" data-p="${r.p}" data-q="${r.q}">${L`地図で見る`}</button></div></section>`;
  const rep = r.clash?.report ?? {};
  const v = r.verify;
  // (before verification: the records the page holds, the viewer's own side among them: recordRows)
  // (verified, but the page's own transcription of the inputs is not kept — a keep's defenders —: the record's rows, with
  // what the kernel recomputed and the chain's record confirmed laid over what the page could not read: rowsWithOutcome)
  const rows = reportRows(r, mine);
  const nf = noFightOf(r, rows);
  const seed = v?.seed;
  // a conquest season (the film's scene 5): what is recomputed here is said in words, and the record's own reference —
  // its slot, and its transaction signature when the herald's clash view carries one — is printed, never made up.
  // (The herald serves `sig` at the top level of /h/clash/{p},{q}/{turn}: the signature of the transaction that logged
  // the CLASH record, in the form of the keep file's `captures[].sig` (codex/submission-ux 4c2aba5d, 2026-10-11).
  // herald.mjs `clash()` hands that JSON over whole as `clash.report`, so it is `rep.sig` here; `signature` is read
  // too. A herald built before that change sends neither, and the line is left out.)
  const cq = Number(FS.season?.programVersion ?? 0) >= 3 && !FS.sample;
  const recSig = typeof rep.sig === 'string' ? rep.sig : typeof rep.signature === 'string' ? rep.signature : null;
  const provenance = html`<dl class="facts">
    <div class="row"><dt>${L`乱数のラウンド`}</dt><dd>${seed ? fmtNum(seed.s) : '—'}</dd></div>
    <div class="row"><dt>${L`ビーコン`}</dt><dd>${rep.anchor?.key ?? '—'}</dd></div>
    <div class="row"><dt>${L`乱数の記録`}</dt><dd>${rep.cache?.key ?? rep.archive?.key ?? '—'}</dd></div>
    <div class="row"><dt>${L`入力の要約`}</dt><dd><code>${String(rep.inputDigest ?? '—').slice(0, 16)}</code></dd></div>
    <div class="row"><dt>${L`結果の要約`}</dt><dd><code>${String(rep.outcomeDigest ?? '—').slice(0, 16)}</code></dd></div>
    <div class="row"><dt>${L`交戦`}</dt><dd>${fmtNum(v?.outcome?.engagements ?? rep.decoded?.engagements ?? 0)}</dd></div>
    ${cq && Number.isFinite(Number(rep.slot)) && rep.slot !== null && rep.slot !== undefined ? html`<div class="row"><dt>${L`記録のスロット`}</dt><dd>${fmtNum(Number(rep.slot))}</dd></div>` : ''}</dl>
    ${cq && recSig ? html`<p class="rep-ref">${sigChip(recSig, { label: L`戦いの記録の署名` })}</p>` : ''}`;
  const verdict = v ? html`<p class="notice ${v.result === 'match' ? 'ok' : v.result === 'mismatch' ? 'error' : 'unchecked'}" role="status" data-verify-result="${v.result}">${cq && v.result === 'match' ? html`<span class="rep-match">${L`一致`}</span>` : ''}<span>${resultText(v)}</span></p>${v.result === 'match' && nf?.noFight ? html`<p class="muted rep-match-nofight" data-match-nofight="1">${L`この「一致」は、戦いのなかったターンの記録を計算し直したものです。戦いの確かめではありません。`}</p>` : ''}` : '';
  const steps = v ? html`${renderSteps(v)}${v.builder === 'page' ? html`<p class="muted">${L`入力は、このページが決められた手順どおりに組み立てました。`}</p>` : ''}` : '';
  const tiles = tileDetail(rows);
  return html`<section aria-labelledby="report-title" class="report doc">${head}
    <h4 class="visually-hidden">${L`兵の前と後`}</h4>
    ${renderVersus(rows)}
    ${renderPrediction(rows, r.bell, forecastOf)}
    ${renderStake(r, keepStake(r, rows, FS.conquest?.keeps?.get?.(`${r.p},${r.q}`) ?? null))}
    <div class="doc-cols">
      <div class="doc-col">${renderHeadline(summaryOf(rows), r)}${renderNoFight(nf)}${renderCleared(rows)}${renderSpoils(rep.demoCamp)}${renderWhy(fieldWhy(rows, summaryOf(rows)), FS, r)}</div>
      <div class="doc-col">
        ${FS.sample ? html`<p class="muted report-sample">${L`見本の世界の報告です。数はこの見本の世界が計算したもので、チェーンの記録ではありません。`}</p>` : ''}
        ${v?.outcome ? '' : r.before ? html`<p class="muted">${L`確かめる前は、記録にある数を表示しています（到着の結果と、ターンの前後の州の記録）。`}</p>` : FS.sample ? '' : html`<p class="muted">${L`確かめる前は、チェーンに記録された到着の結果だけを表示しています。`}</p>`}
        ${fold('rep-rows', L`軍勢ごとの内訳`, renderRows(rows, title, ownerOf))}
        ${tiles.length ? fold('rep-tiles', L`マスごとの戦い`, renderTiles(tiles, FS, r)) : ''}
        <details class="report-proof fold" data-fold="rep-proof"><summary><span class="fold-sum">${L`検証の詳細`}</span>${icon('chevron', 'fold-mark')}</summary><div class="fold-body">${provenance}${steps}</div></details>
      </div>
    </div>
    <footer class="doc-foot">${cq ? html`<p class="rep-recheck">${icon('check')}<span><strong>${L`戦い：公開された記録から、このブラウザで計算し直します`}</strong>${Number.isFinite(Number(rep.slot)) && rep.slot !== null && rep.slot !== undefined ? html` <span class="muted">${L`（記録のスロット ${fmtNum(Number(rep.slot))}）`}</span>` : ''}</span></p>` : ''}<div class="actions"><button type="button" class="btn" data-act="report-verify" ${raw(r.verifying ? 'disabled' : '')}>${icon('check')}${r.verifying ? L`照合しています…` : L`このブラウザで確かめる`}</button>
      ${whatIf ? html`<button type="button" class="btn" data-act="report-whatif" ${raw(v?.args ? '' : 'disabled')}>${icon('swords')}${L`練習で試す（もしも）`}</button>` : ''}</div>
      ${verdict}
      ${whatIf && !v?.args ? html`<p class="muted">${v?.result === 'match' ? (rows.some(x => x.keep) ? L`「練習で試す」は、この戦いでは使えません（砦の守備兵がいる戦いは、まだ練習に写せません）。` : L`「練習で試す」は、この戦いでは使えません。`) : L`「練習で試す」は、このブラウザで確かめた後に使えます。`}</p>` : ''}</footer>
  </section>`;
}

/**
 * The viewer's outcome in a word and a line that agree with the numbers under them (UX design 11.13; the words are
 * fi18n.mjs VERDICTS, the ones the battle on the map shows): `{key, tone, text}` from `summaryOf`'s summary — `key` the
 * word (VERDICTS), `tone` the stamp's colour class (won | held | fell | turned | none | watch).
 *   壊滅 when nothing of the viewer's remains; 撤退 when none of it stayed; 持ちこたえた when both sides hold the field;
 *   勝利 when the other side does not: it was destroyed, it was a camp now cleared, or it left;
 *   撃退 when the viewer was there first and the attackers left with troops; and, when the rows name no other side
 *   (before the clash is verified only the arrivals are known), no claim about one: the viewer's hosts stayed.
 */
export function verdictOf(sum) {
  if (!sum?.mine) return { key: 'watch', tone: 'watch', text: '' };
  // the word: people/outcome.mjs verdictKey, the one the battle's title on the map asks
  const key = sum.result === 'none' ? 'none' : verdictKey({ own: sum.own, foe: sum.other, role: sum.role });
  if (key === 'none') return { key, tone: 'none', text: L`結果はまだ確かめていません` };
  if (key === 'fell') return { key, tone: 'fell', text: L`壊滅：あなたの兵は残らなかった` };
  if (key === 'turned') return { key, tone: 'turned', text: L`撤退：戦場には残らなかった` };
  if (key === 'repelled') return { key, tone: 'won', text: L`撃退：攻め手は退いた` };
  if (key === 'won') return { key, tone: 'won', text: sum.foe === 'camp' ? L`勝利：野営地を制圧した` : sum.foe === 'destroyed' ? L`勝利：相手は壊滅した` : L`勝利：相手は退いた` };
  if (key === 'arrived') return { key, tone: 'held', text: L`行き先に着き、戦場に残った` };
  return { key: 'held', tone: 'held', text: sum.foe === 'none' ? L`戦場に残った` : L`持ちこたえた：相手も戦場に残っている` };
}

/** The nation's words on a result (UI plan F1; no named speaker: DECISIONS ZP3): the viewer's nation, or the side that held the field. */
const NATION_LINE = {
  won: () => L`見事な勝利だ。この地の名は、今日の我らのものだ。`,
  held: () => L`よく踏みとどまった。次のターンで押し返そう。`,
  turned: () => L`退くのも兵法のうちだ。兵は残った。`,
  fell: () => L`痛い負けだ。だが辺境は広い。立て直そう。`,
  none: () => L`結末はまだ分からぬ。確かめてから語ろう。`,
  // (arrived: only the arrival is known, no other side is named; the line claims no more than the stamp)
  arrived: () => L`たどり着いた。この地を守り抜こう。`,
  watch: () => L`この地はわれらのものだ。`,
};
/** The line under a verdict: one per stamp word, so the nation never says more (or less) than the stamp. */
const LINE_OF = { won: 'won', repelled: 'won', held: 'held', arrived: 'arrived', turned: 'turned', fell: 'fell', none: 'none' };
function leaderLine(f, key) {
  if (!Number.isInteger(f) || f < 0 || f > 5) return '';
  return html`<p class="report-leader"><span class="report-fig">${raw(leaderFigure(f))}</span><span><q>${NATION_LINE[key]()}</q> <span class="muted">— ${factionName(f)}</span></span></p>`;
}

/** The outcome stamp: a word pressed on the paper (its tone is a class; the word says it too). */
export const stamp = (key, tone = key) => html`<p class="stamp stamp-${tone}"><span class="stamp-in">${VERDICTS[key]}</span></p>`;

/** The headline: the stamp, the viewer's result and losses, whether the march got there, the leader's line; replay and map buttons. */
function renderHeadline(sum, r) {
  // (2026-11-17, ⑦: the replay is read while the report stays open — app playAsked: reading, or not loaded with the
  //  report kept and the same button to read again)
  const playState = r.playing ? html`<p class="muted" role="status">${L`戦いを読み込んでいます…`}</p>`
    : r.playFailed ? html`<p class="notice error" role="alert">${L`戦いを読み込めませんでした。報告はそのまま残しています。もう一度押すと読み直します。`}</p>` : '';
  const buttons = html`<div class="actions"><button type="button" class="btn primary" data-act="battle-play" data-p="${r.p}" data-q="${r.q}" data-bell="${r.bell}">${icon('play')}${L`戦いを再生`}</button>
    <button type="button" class="btn" data-act="goto" data-p="${r.p}" data-q="${r.q}">${L`地図で見る`}</button></div>${playState}`;
  if (!sum.mine) {
    return html`<div class="report-head report-head-watch">${stamp('watch')}<p class="report-result"><strong>${sum.leader !== null ? html`${swatch(sum.leader)}${L`${factionName(sum.leader)}が戦場に残った`}` : L`${fmtNum(sum.factions)}つの国がぶつかった`}</strong></p>
      <p class="muted">${L`全体の損害 ${fmtNum(sum.lost)}`}</p>${sum.leader !== null ? leaderLine(sum.leader, 'watch') : ''}${buttons}</div>`;
  }
  const vd = verdictOf(sum);
  // (whether the march got there is said beside the losses, unless the headline already says it; the hosts' results
  // under it, unless they are all 戦場に残った and the headline said that too. The nation's line follows the stamp's word:
  // a report stamped 着いた, with no other side named yet, had the nation cry 「見事な勝利だ」, 07-HUD-TEXT-FX)
  const fates = [...new Set(sum.fates)];
  const saidFates = fates.length === 1 && fates[0] === 'Stays' && (vd.key === 'arrived' || vd.key === 'held');
  return html`<div class="report-head report-${sum.result}">${stamp(vd.key, vd.tone)}<p class="report-result"><strong>${vd.text}</strong></p>
    <p>${L`あなたの損害 ${sum.lostKnown === false ? '—' : fmtNum(sum.lost)} / ${fmtNum(sum.before)}`}${sum.reached === null || vd.key === 'arrived' ? '' : sum.reached ? html` · ${L`行き先に着いた`}` : html` · ${L`行き先に残れなかった`}`}</p>
    ${fates.length && !saidFates ? html`<p class="muted">${fates.map(f => FATE_TEXT[f] ?? f).join(' · ')}</p>` : ''}${leaderLine(sum.faction, LINE_OF[vd.key] ?? 'none')}${buttons}</div>`;
}

/**
 * (walletless demo, demo-npc-camps) The loot of a bandit camp the viewer's host cleared in this clash: the sample world's
 * report record carries it (`demoCamp`, web/frontier/democamps.mjs); a real report never does. What went into the village's
 * stores (a full store takes less), and when the camp comes back.
 */
export function renderSpoils(c) {
  if (!c || c.v !== 1 || !c.winner?.viewer || !c.loot) return '';
  const got = c.loot, full = c.full ?? got;
  const short = ['food', 'ore', 'gold'].some(k => Number(got[k]) < Number(full[k]));
  return html`<div class="report-spoils notice ok" data-demo-spoils="1"><p><strong>${L`戦利品：食料 +${fmtNum(got.food)}・鉱石 +${fmtNum(got.ore)}・金 +${fmtNum(got.gold)}`}</strong></p>
    <p class="muted">${short ? L`村の蔵がいっぱいの分は受け取れませんでした。` : L`村の蔵に入りました。`}${Number.isInteger(c.backAt) ? L`野営地はターン ${fmtNum(c.backAt)} 以降、そのマスが空いていれば、もっと強くなって戻ってきます。` : ''}</p></div>`;
}

/**
 * Why the march was turned back, in the report's own numbers (`fieldWhy`): the rule that decides who stays, the two
 * sides' strength left, whether the gap was one the roll can turn, what the walls and the terrain did, and — on a
 * keep, whose defenders do not regrow — how many it would take next time (rulebook.mjs keepArrival).
 */
function renderWhy(w, FS, r) {
  if (!w) return '';
  if (w.retreated) return html`<div class="report-why"><p>${L`退く条件（相手が自分の決めた倍率より強い）に当たったため、戦わずに村へ戻りました。兵は失っていません。`}</p></div>`;
  const foe = w.foe.camp ? L`蛮族の野営地` : factionName(w.foe.faction);
  const what = tileWhat(FS, r.p, r.q, w.tile);
  const rough = roughAt(FS, r.p, r.q, w.tile) && !!what.terrain;
  const next = w.keepLeft !== null ? keepArrival({ unit: w.own.unit, troops: 100, keepTroops: w.keepLeft, rough: roughAt(FS, r.p, r.q, w.tile) }).need : null;
  return html`<div class="report-why">
    <p><strong>${L`なぜ残れなかったか`}</strong></p>
    <p>${L`マスに残るのは、戦いの後に強さ（兵 × 1 人の強さ）が多く残った側です。同じなら、そこにいた側が残ります。`}</p>
    <p>${L`残った強さは、あなた ${fmtNum(w.own.strength)}（兵 ${fmtNum(w.own.troops)}）、${foe} ${fmtNum(w.foe.strength)}（兵 ${fmtNum(w.foe.troops)}）で、${foe}が上でした。`}${w.close ? L`差はわずかで、運の揺れ（±10%）で入れ替わりうる差でした。` : ''}</p>
    ${w.walls ? html`<p>${L`城壁のある守備兵への攻めは、2/3 に減ります。`}</p>` : ''}
    ${rough ? html`<p>${L`${what.terrain}のマスでは、そこにいた側への攻めがさらに 0.8 倍になります。`}</p>` : ''}
    ${next ? html`<p>${L`砦の守備兵は増えません（いま ${fmtNum(w.keepLeft)}）。次は ${unitCount(UNIT_ORDER[w.own.unit], next)} 以上で向かえば、運が悪くても砦のマスに残れる見込みです。`}</p>` : ''}
  </div>`;
}

/** Per-tile detail: who fought where, losses taken and dealt, the stance edge, the defenders' retaliation. */
function renderTiles(list, FS = null, r = null) {
  if (!list.length) return '';
  return html`<section class="report-tiles" aria-labelledby="report-tiles-title"><h4 id="report-tiles-title" class="visually-hidden">${L`マスごとの戦い`}</h4><ul class="list">${list.map(t => html`<li>
    <strong>${r ? tileName(FS, r.p, r.q, t.tile) : L`土地`}</strong>${t.walls ? html` <span class="muted">${L`城壁あり`}</span>` : ''}
    <ul class="report-sides">${t.sides.map(s => html`<li class="${s.mine ? 'mine' : ''}">${swatch(s.faction)}${factionName(s.faction)}${s.stance !== null ? html` · ${postureName(s.stance)}` : ''} — ${L`受けた損害 ${fmtNum(s.lost)} · 与えた損害 ${fmtNum(s.dealt)}`}</li>`)}</ul>
    ${t.edges.map(e => html`<p class="report-edge">${icon('sword')}${L`${factionName(e.winner)}の${postureName(e.stance)}が${postureName(e.against)}に有利`}</p>`)}
    ${t.retaliation ? html`<p class="muted">${L`守り手の反撃で攻め手が ${fmtNum(t.retaliation)} を失った`}</p>` : ''}</li>`)}</ul>
    <p class="muted">${L`与えた損害は、そのマスで相手側が失った兵の合計です（誰が誰を討ったかは記録にありません）。`}</p></section>`;
}

/** How many report links stand in sight before the fold. */
export const LINKS_SHOWN = 3;
/** The report links of resolved clashes: `[{p, q, bell}]` → a short list of rows (the rest behind a fold). */
export function renderLinks(list, title, { id = 'reports-title', key = 'reports', FS = null } = {}) {
  if (!list.length) return '';
  const rowOf = x => html`<li><button type="button" class="doc-row" data-act="report-open" data-p="${x.p}" data-q="${x.q}" data-bell="${x.bell}">${icon('scroll')}<span class="doc-row-t">${L`${provinceName(FS, x.p, x.q)} · ターン ${fmtNum(x.bell)}`}${x.mine ? html` <span class="muted">${L`（あなた）`}</span>` : ''}</span>${icon('chevron', 'doc-row-go')}</button></li>`;
  const first = list.slice(0, LINKS_SHOWN), rest = list.slice(LINKS_SHOWN);
  return html`<section class="vcard" aria-labelledby="${id}">${cardHead({ id, ic: 'scroll', title })}
    <ul class="doc-rows">${first.map(rowOf)}</ul>
    ${rest.length ? fold(key, L`もっと見る（${fmtNum(rest.length)}）`, html`<ul class="doc-rows">${rest.map(rowOf)}</ul>`) : ''}</section>`;
}

/** Resolved clashes from the chronicle (CLASH records), newest first, distinct, at most `limit`. */
export function clashesFrom(chronicle, limit = 12) {
  const out = [];
  for (let i = (chronicle ?? []).length - 1; i >= 0 && out.length < limit; i--) {
    const r = chronicle[i].record;
    // (a CLASH record with no engagement is a turn nobody fought in: not a clash to report)
    if (r.name !== 'CLASH' || Number(r.engagements ?? 1) === 0) continue;
    if (!out.some(x => x.p === r.p && x.q === r.q && x.bell === r.bell)) out.push({ p: r.p, q: r.q, bell: r.bell });
  }
  return out;
}
