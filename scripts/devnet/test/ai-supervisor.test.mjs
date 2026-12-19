// Key-free unit tests for scripts/devnet/ai-supervisor.mjs (Public Persistent World v1 Pillar 3).
// Zero keys generated or read, zero network calls.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync, existsSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  AiSupervisor,
  HEALTH_SCHEMA,
  LAMPORTS_PER_SOL,
  buildResidentArgs,
  classifyExitReason,
  computeBackoffMs,
  evaluateSpendCaps,
  operatorDayJst,
  parseCliArgs,
  validateConfig,
} from '../ai-supervisor-lib.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const EXAMPLE_CFG_PATH = path.resolve(HERE, '../world4-ai-residents.example.json');

function mkTmp() {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'wylls-ai-sup-'));
  return { dir, done: () => rmSync(dir, { recursive: true, force: true }) };
}

function makeFakeChild(pid) {
  const ee = new EventEmitter();
  ee.pid = pid;
  ee.killed = false;
  ee.stdout = new EventEmitter();
  ee.stderr = new EventEmitter();
  ee.kill = (sig) => {
    ee.killed = true;
    ee.lastKillSignal = sig;
  };
  return ee;
}

function baseConfig(stateRoot, overrides = {}) {
  return validateConfig({
    world: 'devnet-world4',
    gateway: 'https://world.wylls.xyz/gw',
    herald: 'https://world.wylls.xyz',
    expectProgram: 'GGFRJr9dwzq5g4Dj4w1gN9DdSwhVz1McfUGtekiECMrr',
    expectSeason: '5iDH2fZy6jstCpHRvnVxAKY5xqnS63ohAyayvVNPLBHJ',
    stateRoot,
    backoff: {
      initialMs: 1000,
      maxMs: 8000,
      multiplier: 2,
      stableResetMs: 60_000,
      maxConsecutiveFailures: 3,
    },
    fleetCaps: {
      maxTotalSendsDay: 100,
      maxTotalSolDay: 0.05,
      maxTotalInferenceUsdDay: 1.0,
    },
    residents: [
      { id: 'res-a', nation: 0, maxSendsDay: 40, maxSolDay: 0.02, maxInferenceUsdDay: 0.5 },
      { id: 'res-b', nation: 1, maxSendsDay: 40, maxSolDay: 0.02, maxInferenceUsdDay: 0.5 },
    ],
    ...overrides,
  });
}

test('validateConfig accepts valid config and rejects placeholders, insecure URLs, ceiling violations, and duplicate keys', () => {
  const tmp = mkTmp();
  try {
    const cfg = baseConfig(tmp.dir);
    assert.equal(cfg.residents.length, 2);
    assert.equal(cfg.residents[0].maxLamportsDay, Math.round(0.02 * LAMPORTS_PER_SOL));

    // Rejects remote http
    assert.throws(() => baseConfig(tmp.dir, { gateway: 'http://world.wylls.xyz/gw' }), /gateway/);
    // Allows localhost http
    assert.doesNotThrow(() => baseConfig(tmp.dir, { gateway: 'http://127.0.0.1:41920/gw', herald: 'http://localhost:41920' }));
    // Rejects placeholder
    assert.throws(() => baseConfig(tmp.dir, { gateway: 'https://<WORLD4_HOST>/gw' }), /gateway/);
    // Rejects relative stateRoot
    assert.throws(() => baseConfig('relative/path'), /stateRoot/);
    // Rejects nation out of 0..5
    assert.throws(() => baseConfig(tmp.dir, { residents: [{ id: 'bad', nation: 6 }] }), /nation/);
    // Rejects exceeding HARD_CEILINGS.maxSendsDay
    assert.throws(() => baseConfig(tmp.dir, { residents: [{ id: 'bad', nation: 0, maxSendsDay: 201 }] }), /maxSendsDay/);
    // Rejects exceeding HARD_CEILINGS.maxSolDay
    assert.throws(() => baseConfig(tmp.dir, { residents: [{ id: 'bad', nation: 0, maxSolDay: 0.2 }] }), /maxSolDay/);
    // Rejects duplicate resident IDs
    assert.throws(() => baseConfig(tmp.dir, { residents: [{ id: 'dup', nation: 0 }, { id: 'dup', nation: 1 }] }), /Duplicate resident id/);
    // Rejects shared key paths
    assert.throws(() => baseConfig(tmp.dir, {
      residents: [
        { id: 'r1', nation: 0, keyPath: 'shared.json' },
        { id: 'r2', nation: 1, keyPath: 'shared.json' },
      ],
    }), /duplicate key path/);
  } finally {
    tmp.done();
  }
});

test('world4-ai-residents.example.json template parses cleanly, covers all 6 nations, and fits within 400 acts/day per-IP cap', () => {
  const raw = JSON.parse(readFileSync(EXAMPLE_CFG_PATH, 'utf8'));
  // Raw template has placeholders, so validateConfig must refuse running it directly.
  assert.throws(() => validateConfig(raw), /gateway/);

  const tmp = mkTmp();
  try {
    const filled = {
      ...raw,
      gateway: 'https://world.wylls.xyz/gw',
      herald: 'https://world.wylls.xyz',
      expectProgram: 'GGFRJr9dwzq5g4Dj4w1gN9DdSwhVz1McfUGtekiECMrr',
      expectSeason: '5iDH2fZy6jstCpHRvnVxAKY5xqnS63ohAyayvVNPLBHJ',
      stateRoot: tmp.dir,
    };
    const cfg = validateConfig(filled);
    assert.equal(cfg.residents.length, 6);
    assert.deepEqual(cfg.residents.map((r) => r.nation).sort(), [0, 1, 2, 3, 4, 5]);
    const sumSends = cfg.residents.reduce((s, r) => s + r.maxSendsDay, 0);
    assert.ok(sumSends <= 400, `expected sum of resident sends (${sumSends}) <= 400 per-IP cap`);
    assert.ok(cfg.fleetCaps.maxTotalSendsDay <= 400);
  } finally {
    tmp.done();
  }
});

test('computeBackoffMs and classifyExitReason handle exponential growth, cap, fatal, and pause reasons', () => {
  const b = { initialMs: 1000, maxMs: 5000, multiplier: 2, stableResetMs: 60_000, maxConsecutiveFailures: 5 };
  assert.equal(computeBackoffMs(0, b), 0);
  assert.equal(computeBackoffMs(1, b), 1000);
  assert.equal(computeBackoffMs(2, b), 2000);
  assert.equal(computeBackoffMs(3, b), 4000);
  assert.equal(computeBackoffMs(4, b), 5000);
  assert.equal(computeBackoffMs(9, b), 5000);

  assert.equal(classifyExitReason('Error: DevnetNotOperatorPaid').kind, 'fatal');
  assert.equal(classifyExitReason('SponsorActSessionExpired').kind, 'fatal');
  assert.equal(classifyExitReason('OperatorLowFunds').kind, 'pause');
  assert.equal(classifyExitReason('RateLimited').kind, 'pause');
  assert.equal(classifyExitReason('ECONNRESET').kind, 'transient');
});

test('evaluateSpendCaps enforces per-resident SOL/sends/inference caps, fleet caps, and JST day rollover', () => {
  const tmp = mkTmp();
  try {
    const cfg = baseConfig(tmp.dir);
    const nowMs = Date.UTC(2026, 11, 19, 10, 0, 0); // 19:00 JST on 2026-12-19
    const { day, endsAtMs } = operatorDayJst(nowMs);
    assert.equal(day, '2026-12-19');

    mkdirSync(cfg.residents[0].dir, { recursive: true });
    mkdirSync(cfg.residents[1].dir, { recursive: true });

    // Resident A hits its 0.02 SOL cap; Resident B is fine.
    writeFileSync(path.join(cfg.residents[0].dir, 'devnet-budget.json'), JSON.stringify({ day, sends: 10, lamports: 20_000_000 }));
    writeFileSync(path.join(cfg.residents[1].dir, 'devnet-budget.json'), JSON.stringify({ day, sends: 5, lamports: 5_000_000 }));

    let ev = evaluateSpendCaps(cfg, nowMs);
    assert.match(ev.perResident.get('res-a').capReason, /daily SOL cap/);
    assert.equal(ev.perResident.get('res-b').capReason, null);
    assert.equal(ev.fleetCapReason, null);

    // Resident B hits inference cap ($0.50).
    writeFileSync(path.join(cfg.residents[1].dir, 'inference-budget.json'), JSON.stringify({ day, usd: 0.5 }));
    ev = evaluateSpendCaps(cfg, nowMs);
    assert.match(ev.perResident.get('res-b').capReason, /daily inference cap/);

    // Fleet SOL cap (0.05 SOL total) trips when aggregate reaches 50_000_000 lamports.
    writeFileSync(path.join(cfg.residents[1].dir, 'devnet-budget.json'), JSON.stringify({ day, sends: 5, lamports: 30_000_000 }));
    ev = evaluateSpendCaps(cfg, nowMs);
    assert.match(ev.fleetCapReason, /fleet daily SOL cap/);

    // Next JST day resets all caps cleanly.
    const nextDayEv = evaluateSpendCaps(cfg, endsAtMs + 1000);
    assert.equal(nextDayEv.day, '2026-12-20');
    assert.equal(nextDayEv.fleetCapReason, null);
    assert.equal(nextDayEv.perResident.get('res-a').capReason, null);
    assert.equal(nextDayEv.perResident.get('res-b').capReason, null);
  } finally {
    tmp.done();
  }
});

test('AiSupervisor lifecycle: spawn, backoff restart, fatal halt, spend-cap pause + JST resume, HALT stop, and atomic health JSON', () => {
  const tmp = mkTmp();
  try {
    let nowMs = Date.UTC(2026, 11, 19, 14, 0, 0); // 23:00 JST on 2026-12-19
    const spawned = [];
    let nextPid = 1000;
    const spawnFn = (execPath, args) => {
      const child = makeFakeChild(nextPid++);
      spawned.push({ execPath, args, child });
      return child;
    };

    const cfg = baseConfig(tmp.dir);
    const sup = new AiSupervisor(cfg, { now: () => nowMs, spawnFn });

    // Tick 1: spawns both residents and writes health JSON.
    const t1 = sup.tick();
    assert.equal(t1.stopped, false);
    assert.equal(spawned.length, 2);
    assert.equal(t1.summary.schema, HEALTH_SCHEMA);
    assert.equal(t1.summary.fleet.running, 2);
    assert.ok(existsSync(cfg.healthSummaryPath));
    const written = JSON.parse(readFileSync(cfg.healthSummaryPath, 'utf8'));
    assert.equal(written.fleet.running, 2);

    // Verify CLI args include --expect-program and --expect-season.
    const args0 = buildResidentArgs(cfg, cfg.residents[0], '/fake/client.mjs');
    assert.ok(args0.includes('--expect-program'));
    assert.ok(args0.includes('--expect-season'));

    // Crash resident A with transient error -> enters backing_off (1000ms).
    const childA1 = spawned[0].child;
    childA1.stderr.emit('data', 'ECONNRESET');
    childA1.emit('exit', 1, null);

    // Before 1000ms: still backing off, not respawned.
    nowMs += 500;
    let t = sup.tick();
    assert.equal(spawned.length, 2);
    assert.equal(t.summary.fleet.backingOff, 1);

    // At 1000ms: respawns resident A.
    nowMs += 500;
    t = sup.tick();
    assert.equal(spawned.length, 3);
    assert.equal(t.summary.fleet.running, 2);

    // Resident B emits fatal error -> enters halted_fatal and does NOT respawn.
    const childB1 = spawned[1].child;
    childB1.stderr.emit('data', 'DevnetNotOperatorPaid');
    childB1.emit('exit', 1, null);
    nowMs += 10_000;
    t = sup.tick();
    assert.equal(spawned.length, 3);
    assert.equal(t.summary.fleet.haltedFatal, 1);

    // Resident A hits daily SOL cap -> paused_cap + HALT file written + SIGTERM sent.
    const { day, endsAtMs } = operatorDayJst(nowMs);
    writeFileSync(path.join(cfg.residents[0].dir, 'devnet-budget.json'), JSON.stringify({ day, sends: 12, lamports: 25_000_000 }));
    t = sup.tick();
    assert.equal(t.summary.fleet.pausedCap, 1);
    assert.ok(existsSync(path.join(cfg.residents[0].dir, 'HALT')));
    assert.equal(spawned[2].child.killed, true);
    spawned[2].child.emit('exit', 0, 'SIGTERM');

    // Cross JST midnight -> cap clears, HALT removed, resident A respawns.
    nowMs = endsAtMs + 5000;
    t = sup.tick();
    assert.equal(t.summary.fleet.pausedCap, 0);
    assert.equal(t.summary.fleet.running, 1);
    assert.equal(spawned.length, 4);
    assert.equal(existsSync(path.join(cfg.residents[0].dir, 'HALT')), false);

    // Global stop file -> stops all running residents cleanly.
    writeFileSync(cfg.stopFile, 'stop\n');
    t = sup.tick();
    assert.equal(t.stopped, true);
    assert.equal(spawned[3].child.killed, true);
    assert.equal(t.summary.fleet.stopped, 1);
  } finally {
    tmp.done();
  }
});

test('parseCliArgs parses --config, --check, --summary-json and rejects unknown flags', () => {
  assert.deepEqual(parseCliArgs(['--config', '/tmp/c.json', '--check']), {
    config: '/tmp/c.json',
    check: true,
    summaryJson: false,
  });
  assert.throws(() => parseCliArgs(['--check']), /Missing required --config/);
  assert.throws(() => parseCliArgs(['--config', '/tmp/c.json', '--bogus']), /Unknown argument/);
});
