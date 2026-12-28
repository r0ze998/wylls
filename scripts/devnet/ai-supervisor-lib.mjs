#!/usr/bin/env node
// 24/7 multi-resident AI supervisor for Wylls Public Persistent World v1 (devnet).
// Supervises one or more external residents (workstreams/13-citizens/resident/devnet/client.mjs)
// with exponential restart backoff, fatal-exit halting, per-resident + fleet daily SOL &
// inference spend cap enforcement (JST operator day), and atomic JSON health summaries.
//
// (p2-ai-residents-chronicle) A resident may carry an `archetype` (a personality: expansionist | fortifier | scholar |
// raider — workstreams/13-citizens/resident/personality.mjs) and with it a chronicle VOICE (narrator.mjs). The voice
// is a template's — no model, no cost — unless the resident's `maxInferenceUsdDay` AND `fleetCaps.maxTotalInferenceUsdDay`
// are both above 0; then the resident is handed `effectiveInferenceUsdDay` (its own cap, never more than its share of the
// fleet cap) as a hard daily budget it enforces itself before every call. The caps here stay the second line: a
// resident whose recorded inference spend reaches its cap is paused as before.
//
// (launch lane 3) A resident with `"marches": true` also marches, while the world's operator pays marches: it is handed `--marches`,
// and with `maxMarchesDay` its own number a day (`--max-marches-day`; without it, the resident's own). Off unless it is written.
//
// Zero keys are generated, read, or logged here: each resident manages its own key files
// via --key / --session-key / --new-key.
//
// Usage:
//   node scripts/devnet/ai-supervisor.mjs --config scripts/devnet/world4-ai-residents.json
//   node scripts/devnet/ai-supervisor.mjs --config <path> --check
//   node scripts/devnet/ai-supervisor.mjs --config <path> --summary-json

import {
  existsSync,
  mkdirSync,
  readFileSync,
  renameSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { ARCHETYPE_NAMES } from '../../workstreams/13-citizens/resident/personality.mjs';

export const HEALTH_SCHEMA = 'wylls-ai-supervisor-health-v1';
export const LAMPORTS_PER_SOL = 1_000_000_000;
const JST_OFFSET_MS = 9 * 60 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;

export const HARD_CEILINGS = Object.freeze({
  maxSendsDay: 200,
  maxSolDay: 0.1,
  minGapMs: 5_000,
  maxResidents: 24,
  maxInferenceUsdDay: 50,
  maxMarchesDay: 10, // (the resident's own limit, MARCH_LIMITS.perDayMax in resident/local/war.mjs: more, and it would refuse to start)
});

export const DEFAULT_BACKOFF = Object.freeze({
  initialMs: 5_000,
  maxMs: 300_000,
  multiplier: 2,
  stableResetMs: 120_000,
  maxConsecutiveFailures: 10,
});

export const FATAL_REASONS = Object.freeze([
  'DevnetNotOperatorPaid',
  'SponsorJoinOff',
  'SponsorActOff',
  'SponsorVillageUsed',
  'SponsorActNotSession',
  'SponsorActSessionExpired',
  'ResidentNotOperatorPaid',
  'ExpectProgramMismatch',
  'ExpectSeasonMismatch',
  // (it has made all the decisions of its life, `maxTurns` of workstreams/13-citizens/resident/limits.mjs. It remembers the count: started again it ends at once)
  'max-turns',
]);

export const PAUSE_REASONS = Object.freeze([
  'OperatorLowFunds',
  'RateLimited',
  'DailyCapReached',
]);

/** What a resident says when it stopped for a HALT file in its folder (resident/devnet/client.mjs): a person's stop, no failure. */
export const HALT_REASON = 'halted-by-operator';
/** What this supervisor wrote into a HALT of its own for a day's limit, until 2026-12-26. Such a one may be left over; any other is a person's. */
export const OLD_PAUSE = /^(?:resident|fleet) (?:daily \w+|inference) cap .*\n$/;

/**
 * Operator day boundaries in JST (UTC+9), matching transport.mjs operatorDay().
 */
export function operatorDayJst(nowMs = Date.now()) {
  const jstMs = nowMs + JST_OFFSET_MS;
  const dayIndex = Math.floor(jstMs / DAY_MS);
  const startsAtMs = dayIndex * DAY_MS - JST_OFFSET_MS;
  const endsAtMs = startsAtMs + DAY_MS;
  const d = new Date(startsAtMs + JST_OFFSET_MS);
  const yyyy = d.getUTCFullYear();
  const mm = String(d.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(d.getUTCDate()).padStart(2, '0');
  return { day: `${yyyy}-${mm}-${dd}`, startsAtMs, endsAtMs };
}

function isAllowedEndpointUrl(raw) {
  if (typeof raw !== 'string' || !raw.trim()) return false;
  let u;
  try {
    u = new URL(raw);
  } catch {
    return false;
  }
  if (u.protocol === 'https:') return true;
  if (u.protocol === 'http:' && (u.hostname === '127.0.0.1' || u.hostname === 'localhost')) {
    return true;
  }
  return false;
}

function hasPlaceholder(str) {
  return typeof str === 'string' && /<[A-Z0-9_]+>/.test(str);
}

/**
 * Validates and normalizes a supervisor config object. Throws on any invalid field.
 */
export function validateConfig(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    throw new Error('Config must be a JSON object');
  }
  if (!isAllowedEndpointUrl(raw.gateway) || hasPlaceholder(raw.gateway)) {
    throw new Error('Config gateway must be an https URL (or http on localhost/127.0.0.1) without placeholders');
  }
  if (!isAllowedEndpointUrl(raw.herald) || hasPlaceholder(raw.herald)) {
    throw new Error('Config herald must be an https URL (or http on localhost/127.0.0.1) without placeholders');
  }
  if (typeof raw.stateRoot !== 'string' || !path.isAbsolute(raw.stateRoot) || hasPlaceholder(raw.stateRoot)) {
    throw new Error('Config stateRoot must be an absolute path without placeholders');
  }
  if (raw.expectProgram !== undefined && (typeof raw.expectProgram !== 'string' || !raw.expectProgram.trim() || hasPlaceholder(raw.expectProgram))) {
    throw new Error('Config expectProgram must be a non-empty string without placeholders');
  }
  if (raw.expectSeason !== undefined && (typeof raw.expectSeason !== 'string' || !raw.expectSeason.trim() || hasPlaceholder(raw.expectSeason))) {
    throw new Error('Config expectSeason must be a non-empty string without placeholders');
  }

  const backoffRaw = raw.backoff ?? {};
  const backoff = {
    initialMs: backoffRaw.initialMs ?? DEFAULT_BACKOFF.initialMs,
    maxMs: backoffRaw.maxMs ?? DEFAULT_BACKOFF.maxMs,
    multiplier: backoffRaw.multiplier ?? DEFAULT_BACKOFF.multiplier,
    stableResetMs: backoffRaw.stableResetMs ?? DEFAULT_BACKOFF.stableResetMs,
    maxConsecutiveFailures: backoffRaw.maxConsecutiveFailures ?? DEFAULT_BACKOFF.maxConsecutiveFailures,
  };
  if (!(backoff.initialMs > 0) || !(backoff.maxMs >= backoff.initialMs)) {
    throw new Error('Invalid backoff.initialMs / backoff.maxMs');
  }
  if (!(backoff.multiplier >= 1)) {
    throw new Error('Invalid backoff.multiplier (must be >= 1)');
  }
  if (!(backoff.stableResetMs >= 0) || !Number.isInteger(backoff.maxConsecutiveFailures) || backoff.maxConsecutiveFailures < 1) {
    throw new Error('Invalid backoff.stableResetMs or backoff.maxConsecutiveFailures');
  }

  const fleetRaw = raw.fleetCaps ?? {};
  const fleetCaps = {
    maxTotalSendsDay: fleetRaw.maxTotalSendsDay ?? 400,
    maxTotalSolDay: fleetRaw.maxTotalSolDay ?? 0.3,
    maxTotalInferenceUsdDay: fleetRaw.maxTotalInferenceUsdDay ?? 0,
  };
  if (!Number.isInteger(fleetCaps.maxTotalSendsDay) || fleetCaps.maxTotalSendsDay < 1) {
    throw new Error('fleetCaps.maxTotalSendsDay must be a positive integer');
  }
  if (typeof fleetCaps.maxTotalSolDay !== 'number' || !Number.isFinite(fleetCaps.maxTotalSolDay) || fleetCaps.maxTotalSolDay <= 0) {
    throw new Error('fleetCaps.maxTotalSolDay must be a positive number');
  }
  if (typeof fleetCaps.maxTotalInferenceUsdDay !== 'number' || !Number.isFinite(fleetCaps.maxTotalInferenceUsdDay) || fleetCaps.maxTotalInferenceUsdDay < 0) {
    throw new Error('fleetCaps.maxTotalInferenceUsdDay must be a non-negative number');
  }

  if (!Array.isArray(raw.residents) || raw.residents.length === 0) {
    throw new Error('Config residents must be a non-empty array');
  }
  if (raw.residents.length > HARD_CEILINGS.maxResidents) {
    throw new Error(`Config residents exceeds HARD_CEILINGS.maxResidents (${HARD_CEILINGS.maxResidents})`);
  }

  const seenIds = new Set();
  const seenKeys = new Set();
  const residents = raw.residents.map((r, idx) => {
    if (!r || typeof r !== 'object') throw new Error(`residents[${idx}] must be an object`);
    if (typeof r.id !== 'string' || !/^[a-zA-Z0-9._-]+$/.test(r.id)) {
      throw new Error(`residents[${idx}].id must match /^[a-zA-Z0-9._-]+$/`);
    }
    if (seenIds.has(r.id)) throw new Error(`Duplicate resident id: ${r.id}`);
    seenIds.add(r.id);

    if (!Number.isInteger(r.nation) || r.nation < 0 || r.nation > 5) {
      throw new Error(`Resident ${r.id}: nation must be an integer 0..5`);
    }
    const maxSendsDay = r.maxSendsDay ?? 48;
    const maxSolDay = r.maxSolDay ?? 0.02;
    const maxInferenceUsdDay = r.maxInferenceUsdDay ?? 0;
    const minGapMs = r.minGapMs ?? 20_000;
    const cadenceMs = r.cadenceMs ?? 15_000;

    if (!Number.isInteger(maxSendsDay) || maxSendsDay < 1 || maxSendsDay > HARD_CEILINGS.maxSendsDay) {
      throw new Error(`Resident ${r.id}: maxSendsDay must be 1..${HARD_CEILINGS.maxSendsDay}`);
    }
    if (typeof maxSolDay !== 'number' || !Number.isFinite(maxSolDay) || maxSolDay <= 0 || maxSolDay > HARD_CEILINGS.maxSolDay) {
      throw new Error(`Resident ${r.id}: maxSolDay must be > 0 and <= ${HARD_CEILINGS.maxSolDay}`);
    }
    if (typeof maxInferenceUsdDay !== 'number' || !Number.isFinite(maxInferenceUsdDay) || maxInferenceUsdDay < 0 || maxInferenceUsdDay > HARD_CEILINGS.maxInferenceUsdDay) {
      throw new Error(`Resident ${r.id}: maxInferenceUsdDay must be 0..${HARD_CEILINGS.maxInferenceUsdDay}`);
    }
    if (!Number.isInteger(minGapMs) || minGapMs < HARD_CEILINGS.minGapMs) {
      throw new Error(`Resident ${r.id}: minGapMs must be >= ${HARD_CEILINGS.minGapMs}`);
    }
    if (!Number.isInteger(cadenceMs) || cadenceMs < 1_000) {
      throw new Error(`Resident ${r.id}: cadenceMs must be >= 1000`);
    }

    if (r.archetype !== undefined && r.archetype !== null && !ARCHETYPE_NAMES.includes(r.archetype)) {
      throw new Error(`Resident ${r.id}: archetype must be one of ${ARCHETYPE_NAMES.join(', ')}`);
    }

    const marches = r.marches === undefined ? false : r.marches;
    if (typeof marches !== 'boolean') throw new Error(`Resident ${r.id}: marches must be true or false`);
    if (r.maxMarchesDay !== undefined) {
      if (!Number.isInteger(r.maxMarchesDay) || r.maxMarchesDay < 1 || r.maxMarchesDay > HARD_CEILINGS.maxMarchesDay) {
        throw new Error(`Resident ${r.id}: maxMarchesDay must be 1..${HARD_CEILINGS.maxMarchesDay}`);
      }
      if (!marches) throw new Error(`Resident ${r.id}: maxMarchesDay goes with marches: true`);
    }

    const dir = r.dir ? path.resolve(raw.stateRoot, r.dir) : path.join(raw.stateRoot, r.id);
    const keyPath = r.keyPath ? path.resolve(raw.stateRoot, r.keyPath) : path.join(dir, 'wallet.json');
    const sessionKeyPath = r.sessionKeyPath ? path.resolve(raw.stateRoot, r.sessionKeyPath) : path.join(dir, 'session.json');

    for (const kp of [keyPath, sessionKeyPath]) {
      if (seenKeys.has(kp)) throw new Error(`Resident ${r.id}: duplicate key path ${kp}`);
      seenKeys.add(kp);
    }

    return {
      id: r.id,
      nation: r.nation,
      goal: r.goal ?? 'village-first',
      archetype: r.archetype ?? null,
      enabled: r.enabled !== false,
      newKey: r.newKey !== false,
      maxSendsDay,
      maxSolDay,
      maxLamportsDay: Math.round(maxSolDay * LAMPORTS_PER_SOL),
      maxInferenceUsdDay,
      minGapMs,
      cadenceMs,
      marches,
      maxMarchesDay: r.maxMarchesDay ?? null,
      dir,
      keyPath,
      sessionKeyPath,
    };
  });

  if (raw.narratorModel !== undefined && (typeof raw.narratorModel !== 'string' || !/^[a-z0-9.-]+$/.test(raw.narratorModel))) {
    throw new Error('narratorModel must be a model id (the resident refuses one whose price it does not know)');
  }

  const healthSummaryPath = raw.healthSummaryPath
    ? path.resolve(raw.stateRoot, raw.healthSummaryPath)
    : path.join(raw.stateRoot, 'supervisor-health.json');
  const stopFile = raw.stopFile
    ? path.resolve(raw.stateRoot, raw.stopFile)
    : path.join(raw.stateRoot, 'HALT');
  const pollIntervalMs = raw.pollIntervalMs ?? 5_000;
  if (!Number.isInteger(pollIntervalMs) || pollIntervalMs < 100) {
    throw new Error('pollIntervalMs must be an integer >= 100');
  }

  return {
    world: raw.world ?? 'devnet',
    gateway: raw.gateway,
    herald: raw.herald,
    expectProgram: raw.expectProgram ?? null,
    expectSeason: raw.expectSeason ?? null,
    narratorModel: raw.narratorModel ?? null,
    stateRoot: raw.stateRoot,
    healthSummaryPath,
    stopFile,
    pollIntervalMs,
    backoff,
    fleetCaps: {
      ...fleetCaps,
      maxTotalLamportsDay: Math.round(fleetCaps.maxTotalSolDay * LAMPORTS_PER_SOL),
    },
    residents,
  };
}

/** `clientScript`: the resident's program, which must know every option that these settings make the supervisor pass. */
export function loadSupervisorConfig(configPath, clientScript = DEFAULT_CLIENT_SCRIPT) {
  const config = validateConfig(JSON.parse(readFileSync(configPath, 'utf8')));
  const marcher = config.residents.find((r) => r.enabled && r.marches);
  // (an unknown option ends the resident at once, every time: it would neither march nor do anything else)
  if (marcher && !readFileSync(clientScript, 'utf8').includes("'marches'")) {
    throw new Error(`Resident ${marcher.id}: marches is true, but the resident program of this release does not know --marches and would never start. Write "marches": false until a release has it`);
  }
  return config;
}

/**
 * Exponential backoff delay for the Nth consecutive failure (1-indexed).
 */
export function computeBackoffMs(consecutiveFailures, backoff = DEFAULT_BACKOFF) {
  if (consecutiveFailures <= 0) return 0;
  const raw = backoff.initialMs * Math.pow(backoff.multiplier, consecutiveFailures - 1);
  return Math.min(backoff.maxMs, Math.round(raw));
}

/**
 * Inspects a resident's last output line / error string for a person's stop, then for fatal or pause reasons.
 */
export function classifyExitReason(text) {
  if (!text || typeof text !== 'string') return { kind: 'transient', reason: null };
  if (text.includes(HALT_REASON)) return { kind: 'operator', reason: HALT_REASON };
  for (const r of FATAL_REASONS) {
    if (text.includes(r)) return { kind: 'fatal', reason: r };
  }
  for (const r of PAUSE_REASONS) {
    if (text.includes(r)) return { kind: 'pause', reason: r };
  }
  return { kind: 'transient', reason: null };
}

/**
 * Reads a resident's devnet-budget.json and optional inference-budget.json for the given JST operator day.
 */
export function readResidentDailySpend(residentDir, day) {
  let sends = 0;
  let lamports = 0;
  let inferenceUsd = 0;

  const devnetPath = path.join(residentDir, 'devnet-budget.json');
  if (existsSync(devnetPath)) {
    try {
      const b = JSON.parse(readFileSync(devnetPath, 'utf8'));
      if (b && b.day === day) {
        if (Number.isFinite(b.sends)) sends = Math.max(0, b.sends);
        if (Number.isFinite(b.lamports)) lamports = Math.max(0, b.lamports);
      }
    } catch {
      // Ignore partial/corrupt read; next poll will retry.
    }
  }

  const infPath = path.join(residentDir, 'inference-budget.json');
  if (existsSync(infPath)) {
    try {
      const b = JSON.parse(readFileSync(infPath, 'utf8'));
      if (b && b.day === day && Number.isFinite(b.usd)) {
        inferenceUsd = Math.max(0, b.usd);
      }
    } catch {
      // Ignore partial/corrupt read.
    }
  }

  return {
    day,
    sends,
    lamports,
    sol: lamports / LAMPORTS_PER_SOL,
    inferenceUsd,
  };
}

/** A resident's latest chronicle line (`voice-latest.json`, narrator.mjs), or null: `{bell, kind, by, en, ja}`. */
export function readResidentVoice(residentDir) {
  const f = path.join(residentDir, 'voice-latest.json');
  if (!existsSync(f)) return null;
  try {
    const v = JSON.parse(readFileSync(f, 'utf8'));
    if (!v || typeof v.en !== 'string' || typeof v.ja !== 'string') return null;
    return { bell: Number.isInteger(v.bell) ? v.bell : null, kind: typeof v.kind === 'string' ? v.kind : null, by: v.by === 'model' ? 'model' : 'template', en: v.en.slice(0, 200), ja: v.ja.slice(0, 200) };
  } catch {
    return null;
  }
}

/**
 * Checks per-resident and fleet daily spend caps. Returns { day, dayEndsAtMs, perResident, fleetCapReason, totals }.
 */
export function evaluateSpendCaps(config, nowMs = Date.now()) {
  const { day, endsAtMs } = operatorDayJst(nowMs);
  const perResident = new Map();
  let totalSends = 0;
  let totalLamports = 0;
  let totalInferenceUsd = 0;

  for (const r of config.residents) {
    const spend = readResidentDailySpend(r.dir, day);
    totalSends += spend.sends;
    totalLamports += spend.lamports;
    totalInferenceUsd += spend.inferenceUsd;

    let capReason = null;
    if (spend.sends >= r.maxSendsDay) {
      capReason = `resident daily sends cap (${spend.sends}/${r.maxSendsDay})`;
    } else if (spend.lamports >= r.maxLamportsDay) {
      capReason = `resident daily SOL cap (${spend.sol.toFixed(6)}/${r.maxSolDay} SOL)`;
    } else if (r.maxInferenceUsdDay > 0 && spend.inferenceUsd >= r.maxInferenceUsdDay) {
      capReason = `resident daily inference cap ($${spend.inferenceUsd.toFixed(4)}/$${r.maxInferenceUsdDay})`;
    } else if (r.maxInferenceUsdDay === 0 && spend.inferenceUsd > 0) {
      capReason = `resident inference cap is $0 (spent $${spend.inferenceUsd.toFixed(4)})`;
    }

    perResident.set(r.id, { spend, capReason });
  }

  let fleetCapReason = null;
  if (totalSends >= config.fleetCaps.maxTotalSendsDay) {
    fleetCapReason = `fleet daily sends cap (${totalSends}/${config.fleetCaps.maxTotalSendsDay})`;
  } else if (totalLamports >= config.fleetCaps.maxTotalLamportsDay) {
    fleetCapReason = `fleet daily SOL cap (${(totalLamports / LAMPORTS_PER_SOL).toFixed(6)}/${config.fleetCaps.maxTotalSolDay} SOL)`;
  } else if (
    config.fleetCaps.maxTotalInferenceUsdDay > 0 &&
    totalInferenceUsd >= config.fleetCaps.maxTotalInferenceUsdDay
  ) {
    fleetCapReason = `fleet daily inference cap ($${totalInferenceUsd.toFixed(4)}/$${config.fleetCaps.maxTotalInferenceUsdDay})`;
  } else if (config.fleetCaps.maxTotalInferenceUsdDay === 0 && totalInferenceUsd > 0) {
    fleetCapReason = `fleet inference cap is $0 (spent $${totalInferenceUsd.toFixed(4)})`;
  }

  return {
    day,
    dayEndsAtMs: endsAtMs,
    perResident,
    fleetCapReason,
    totals: {
      sends: totalSends,
      lamports: totalLamports,
      sol: totalLamports / LAMPORTS_PER_SOL,
      inferenceUsd: totalInferenceUsd,
    },
  };
}

/**
 * The daily inference budget (USD) a resident is handed: its own cap, never more than an equal share of the fleet cap
 * among the enabled residents that have one. 0 (no model is ever called) when either cap is 0 or the resident has no
 * archetype. The shares add up to at most the fleet cap, and a resident stops strictly under its share: the fleet cap
 * is never reached by the voice.
 */
export function effectiveInferenceUsdDay(config, resident) {
  const fleet = config.fleetCaps?.maxTotalInferenceUsdDay ?? 0;
  if (!resident.archetype || !(resident.maxInferenceUsdDay > 0) || !(fleet > 0)) return 0;
  const sharers = config.residents.filter(r => r.enabled && r.archetype && r.maxInferenceUsdDay > 0).length || 1;
  return Math.floor(Math.min(resident.maxInferenceUsdDay, fleet / sharers) * 1e6) / 1e6;
}

/**
 * Builds the CLI arguments for workstreams/13-citizens/resident/devnet/client.mjs.
 */
export function buildResidentArgs(config, resident, clientScriptPath) {
  const args = [
    clientScriptPath,
    '--gateway', config.gateway,
    '--herald', config.herald,
    '--key', resident.keyPath,
    '--session-key', resident.sessionKeyPath,
    '--dir', resident.dir,
    '--nation', String(resident.nation),
    '--goal', resident.goal,
    '--max-sends-day', String(resident.maxSendsDay),
    '--max-sol-day', String(resident.maxSolDay),
    '--min-gap-ms', String(resident.minGapMs),
    '--cadence-ms', String(resident.cadenceMs),
  ];
  if (resident.newKey) args.push('--new-key');
  if (resident.marches) args.push('--marches', ...(resident.maxMarchesDay == null ? [] : ['--max-marches-day', String(resident.maxMarchesDay)]));
  // (off by default: a resident without an archetype gets the arguments it always got)
  if (resident.archetype) {
    args.push('--archetype', resident.archetype);
    const usd = effectiveInferenceUsdDay(config, resident);
    if (usd > 0) {
      args.push('--max-inference-usd-day', String(usd));
      if (config.narratorModel) args.push('--narrator-model', config.narratorModel);
    }
  }
  if (config.expectProgram) args.push('--expect-program', config.expectProgram);
  if (config.expectSeason) args.push('--expect-season', config.expectSeason);
  return args;
}

export function writeHealthSummaryAtomic(filePath, summary) {
  mkdirSync(path.dirname(filePath), { recursive: true });
  const tmpPath = `${filePath}.tmp.${process.pid}`;
  writeFileSync(tmpPath, JSON.stringify(summary, null, 2) + '\n', 'utf8');
  renameSync(tmpPath, filePath);
}

const DEFAULT_CLIENT_SCRIPT = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  '../../workstreams/13-citizens/resident/devnet/client.mjs',
);

export class AiSupervisor {
  constructor(config, opts = {}) {
    this.config = config;
    this.now = opts.now ?? (() => Date.now());
    if (typeof opts.spawnFn !== 'function') throw new Error('AiSupervisor requires opts.spawnFn');
    this.spawnFn = opts.spawnFn;
    this.execPath = opts.execPath ?? process.execPath;
    this.clientScriptPath = opts.clientScriptPath ?? DEFAULT_CLIENT_SCRIPT;
    this.stopping = false;
    this.slots = new Map();

    for (const r of config.residents) {
      this.slots.set(r.id, {
        resident: r,
        state: r.enabled ? 'idle' : 'disabled',
        child: null,
        pid: null,
        startedAtMs: null,
        restarts: 0,
        consecutiveFailures: 0,
        nextRestartAtMs: null,
        lastExitCode: null,
        lastSignal: null,
        lastReason: null,
        lastOutputSnippet: '',
        stopWhy: null,
        capPausedUntilMs: null,
        capReason: null,
      });
    }
  }

  /**
   * HALT in a resident's folder is a person's stop: this supervisor writes none and takes none away. A pause for a day's limit needs none (the
   * limits are looked at anew at every tick), and could not be told from a person's stop any more once the folder was copied to another
   * machine. Only what an older version left of its own pauses goes.
   */
  _halted(resident) {
    const file = path.join(resident.dir, 'HALT');
    if (!existsSync(file)) return false;
    try { if (OLD_PAUSE.test(readFileSync(file, 'utf8'))) { rmSync(file); return false; } } catch { /* not ours to read or to remove: a person's */ }
    return true;
  }

  _pauseForCap(slot, reason, untilMs) {
    slot.capReason = reason;
    slot.capPausedUntilMs = untilMs;
    slot.state = 'paused_cap';
    slot.nextRestartAtMs = untilMs;
    if (slot.child && !slot.child.killed) {
      try { slot.child.kill('SIGTERM'); } catch {}
    }
  }

  _clearCapPauseIfExpired(slot, nowMs) {
    if (slot.state !== 'paused_cap') return;
    if (slot.capPausedUntilMs !== null && nowMs >= slot.capPausedUntilMs) {
      slot.capPausedUntilMs = null;
      slot.capReason = null;
      slot.nextRestartAtMs = null;
      slot.state = 'idle';
    }
  }

  _spawnSlot(slot) {
    const r = slot.resident;
    mkdirSync(r.dir, { recursive: true });

    const args = buildResidentArgs(this.config, r, this.clientScriptPath);
    const child = this.spawnFn(this.execPath, args, {
      stdio: ['ignore', 'pipe', 'pipe'],
      env: { ...process.env },
    });

    slot.child = child;
    slot.pid = child.pid ?? null;
    slot.startedAtMs = this.now();
    slot.state = 'running';
    slot.nextRestartAtMs = null;
    slot.lastOutputSnippet = '';
    slot.stopWhy = null;

    // (why it ends stands in its `stop` line. The line after that one lists every order of its life, and pushes it out of what is kept here)
    const recordChunk = (chunk) => {
      const s = slot.lastOutputSnippet + String(chunk);
      slot.stopWhy = /"step":"stop","why":"([^"]{1,300})"/.exec(s)?.[1] ?? slot.stopWhy;
      slot.lastOutputSnippet = s.slice(-1024);
    };
    if (child.stdout) child.stdout.on('data', recordChunk);
    if (child.stderr) child.stderr.on('data', recordChunk);

    child.on('exit', (code, signal) => {
      const endedAtMs = this.now();
      const ranMs = slot.startedAtMs !== null ? endedAtMs - slot.startedAtMs : 0;
      slot.child = null;
      slot.pid = null;
      slot.lastExitCode = code;
      slot.lastSignal = signal;

      if (this.stopping) {
        slot.state = 'stopped';
        return;
      }
      if (slot.state === 'paused_cap') {
        return;
      }

      const classified = classifyExitReason(`${slot.stopWhy ?? ''}\n${slot.lastOutputSnippet}`);
      slot.lastReason = classified.reason ?? slot.stopWhy ?? (code === 0 ? 'clean_exit' : `exit_${code ?? signal}`);

      if (classified.kind === 'operator') {
        // (the next tick looks whether the file is still there)
        slot.state = 'halted_operator';
        slot.consecutiveFailures = 0;
        slot.nextRestartAtMs = null;
        return;
      }

      if (classified.kind === 'fatal') {
        slot.state = 'halted_fatal';
        slot.nextRestartAtMs = null;
        return;
      }

      if (classified.kind === 'pause') {
        slot.state = 'backing_off';
        slot.nextRestartAtMs = endedAtMs + 30 * 60 * 1000;
        return;
      }

      if (ranMs >= this.config.backoff.stableResetMs) {
        slot.consecutiveFailures = 0;
      }

      slot.consecutiveFailures += 1;
      slot.restarts += 1;

      if (slot.consecutiveFailures > this.config.backoff.maxConsecutiveFailures) {
        slot.state = 'halted_fatal';
        slot.lastReason = `max_consecutive_failures (${this.config.backoff.maxConsecutiveFailures}): ${slot.lastReason}`;
        slot.nextRestartAtMs = null;
        return;
      }

      const delayMs = computeBackoffMs(slot.consecutiveFailures, this.config.backoff);
      slot.state = 'backing_off';
      slot.nextRestartAtMs = endedAtMs + delayMs;
    });
  }

  /**
   * Single supervisor tick: checks stopFile, evaluates daily spend caps, spawns/restarts ready residents,
   * and writes the atomic health summary JSON.
   */
  tick() {
    const nowMs = this.now();

    if (existsSync(this.config.stopFile)) {
      this.stopAll();
      const summary = this.buildHealthSummary(nowMs);
      writeHealthSummaryAtomic(this.config.healthSummaryPath, summary);
      return { stopped: true, summary };
    }

    const spendEval = evaluateSpendCaps(this.config, nowMs);

    for (const slot of this.slots.values()) {
      if (slot.state === 'disabled' || slot.state === 'halted_fatal') continue;

      // HALT for this one resident: it stops by itself at its next look, and nobody starts it while the file is there.
      if (!slot.child && this._halted(slot.resident)) {
        Object.assign(slot, { state: 'halted_operator', nextRestartAtMs: null, capPausedUntilMs: null, capReason: null });
        continue;
      }
      if (slot.state === 'halted_operator') slot.state = 'idle';

      this._clearCapPauseIfExpired(slot, nowMs);

      const resEval = spendEval.perResident.get(slot.resident.id);
      const effectiveCap = spendEval.fleetCapReason ?? resEval?.capReason ?? null;

      if (effectiveCap) {
        if (slot.state !== 'paused_cap' || slot.capReason !== effectiveCap) {
          this._pauseForCap(slot, effectiveCap, spendEval.dayEndsAtMs);
        }
        continue;
      }

      if (slot.state === 'paused_cap') {
        slot.capPausedUntilMs = null;
        slot.capReason = null;
        slot.nextRestartAtMs = null;
        slot.state = 'idle';
      }

      if (slot.child) continue; // running, or told to stop and still ending: never a second one beside it
      if (slot.state === 'idle') {
        this._spawnSlot(slot);
      } else if (slot.state === 'backing_off' && slot.nextRestartAtMs !== null && nowMs >= slot.nextRestartAtMs) {
        this._spawnSlot(slot);
      }
    }

    const summary = this.buildHealthSummary(nowMs, spendEval);
    writeHealthSummaryAtomic(this.config.healthSummaryPath, summary);
    return { stopped: false, summary };
  }

  stopAll() {
    this.stopping = true;
    for (const slot of this.slots.values()) {
      if (slot.child && !slot.child.killed) {
        try { slot.child.kill('SIGTERM'); } catch {}
      }
      if (slot.state !== 'disabled' && slot.state !== 'halted_fatal') {
        slot.state = 'stopped';
      }
    }
  }

  buildHealthSummary(nowMs = this.now(), spendEval = evaluateSpendCaps(this.config, nowMs)) {
    const counts = {
      totalResidents: this.slots.size,
      running: 0,
      pausedCap: 0,
      backingOff: 0,
      haltedFatal: 0,
      haltedOperator: 0,
      disabled: 0,
      stopped: 0,
      idle: 0,
    };

    const residents = [];
    for (const slot of this.slots.values()) {
      if (slot.state === 'running') counts.running += 1;
      else if (slot.state === 'paused_cap') counts.pausedCap += 1;
      else if (slot.state === 'backing_off') counts.backingOff += 1;
      else if (slot.state === 'halted_fatal') counts.haltedFatal += 1;
      else if (slot.state === 'halted_operator') counts.haltedOperator += 1;
      else if (slot.state === 'disabled') counts.disabled += 1;
      else if (slot.state === 'stopped') counts.stopped += 1;
      else counts.idle += 1;

      const resEval = spendEval.perResident.get(slot.resident.id);
      const spend = resEval?.spend ?? { sends: 0, lamports: 0, sol: 0, inferenceUsd: 0 };

      residents.push({
        id: slot.resident.id,
        nation: slot.resident.nation,
        goal: slot.resident.goal,
        archetype: slot.resident.archetype,
        voice: slot.resident.archetype ? readResidentVoice(slot.resident.dir) : null,
        state: slot.state,
        pid: slot.pid,
        restarts: slot.restarts,
        consecutiveFailures: slot.consecutiveFailures,
        nextRestartAt: slot.nextRestartAtMs ? new Date(slot.nextRestartAtMs).toISOString() : null,
        lastExitCode: slot.lastExitCode,
        lastReason: slot.lastReason,
        sendsToday: spend.sends,
        maxSendsDay: slot.resident.maxSendsDay,
        lamportsToday: spend.lamports,
        solToday: Number(spend.sol.toFixed(6)),
        maxSolDay: slot.resident.maxSolDay,
        inferenceUsdToday: Number(spend.inferenceUsd.toFixed(4)),
        maxInferenceUsdDay: slot.resident.maxInferenceUsdDay,
        inferenceBudgetUsdDay: effectiveInferenceUsdDay(this.config, slot.resident),
        capReason: slot.capReason,
      });
    }

    return {
      schema: HEALTH_SCHEMA,
      updatedAt: new Date(nowMs).toISOString(),
      operatorDay: spendEval.day,
      operatorDayEndsAt: new Date(spendEval.dayEndsAtMs).toISOString(),
      world: {
        name: this.config.world,
        gateway: this.config.gateway,
        herald: this.config.herald,
        expectProgram: this.config.expectProgram,
        expectSeason: this.config.expectSeason,
      },
      fleet: {
        ...counts,
        totalSendsToday: spendEval.totals.sends,
        maxTotalSendsDay: this.config.fleetCaps.maxTotalSendsDay,
        totalLamportsToday: spendEval.totals.lamports,
        totalSolToday: Number(spendEval.totals.sol.toFixed(6)),
        maxTotalSolDay: this.config.fleetCaps.maxTotalSolDay,
        totalInferenceUsdToday: Number(spendEval.totals.inferenceUsd.toFixed(4)),
        maxTotalInferenceUsdDay: this.config.fleetCaps.maxTotalInferenceUsdDay,
        fleetCapHit: spendEval.fleetCapReason,
      },
      residents,
    };
  }
}

/** For the log: a line for each resident that is not as it was at the last look (`seen`: id → how it was, kept here). */
export function changesOf(summary, seen) {
  return summary.residents.filter((r) => { const is = `${r.state} ${r.pid} ${r.lastReason}`; if (seen.get(r.id) === is) return false; seen.set(r.id, is); return true; })
    .map((r) => `${summary.updatedAt} ${r.id}: ${r.state}${!r.lastReason ? '' : r.state === 'running' ? `, after ${r.lastReason}` : ` (${r.lastReason})`}`);
}

export function parseCliArgs(argv) {
  const out = { config: null, check: false, summaryJson: false };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--config') out.config = argv[++i];
    else if (a === '--check') out.check = true;
    else if (a === '--summary-json') out.summaryJson = true;
    else throw new Error(`Unknown argument: ${a}`);
  }
  if (!out.config) throw new Error('Missing required --config <path>');
  return out;
}

