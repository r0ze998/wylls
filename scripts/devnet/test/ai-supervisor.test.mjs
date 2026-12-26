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
  changesOf,
  classifyExitReason,
  computeBackoffMs,
  effectiveInferenceUsdDay,
  readResidentVoice,
  evaluateSpendCaps,
  loadSupervisorConfig,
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
    gateway: 'https://world.example/gw',
    herald: 'https://world.example',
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
    assert.throws(() => baseConfig(tmp.dir, { gateway: 'http://world.example/gw' }), /gateway/);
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
      gateway: 'https://world.example/gw',
      herald: 'https://world.example',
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
  // (a stop by HALT is a person's, also when an order was refused for good shortly before)
  assert.equal(classifyExitReason('{"step":"send","code":"SponsorActOff"}\n{"step":"stop","why":"halted-by-operator"}').kind, 'operator');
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

    // Resident A hits daily SOL cap -> paused_cap + SIGTERM sent.
    const { day, endsAtMs } = operatorDayJst(nowMs);
    writeFileSync(path.join(cfg.residents[0].dir, 'devnet-budget.json'), JSON.stringify({ day, sends: 12, lamports: 25_000_000 }));
    t = sup.tick();
    assert.equal(t.summary.fleet.pausedCap, 1);
    assert.equal(spawned[2].child.killed, true);
    spawned[2].child.emit('exit', 0, 'SIGTERM');

    // Cross JST midnight -> cap clears, resident A respawns.
    nowMs = endsAtMs + 5000;
    t = sup.tick();
    assert.equal(t.summary.fleet.pausedCap, 0);
    assert.equal(t.summary.fleet.running, 1);
    assert.equal(spawned.length, 4);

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

test('a resident that ends for good is not started again in vain, and the health file says why: also when its last line is long', () => {
  const tmp = mkTmp();
  try {
    let nowMs = Date.UTC(2026, 11, 26, 5, 0, 0), pid = 1; const spawned = [];
    const cfg = baseConfig(tmp.dir), sup = new AiSupervisor(cfg, { now: () => nowMs, spawnFn: () => { const c = makeFakeChild(pid++); spawned.push(c); return c; } });
    const line = (step, more) => `${JSON.stringify({ at: '2026-12-26T05:00:00.000Z', step, ...more })}\n`;
    // (as World 4's residents wrote it: every order of its life in the last line, 2,500 characters)
    const last = (why) => line('stopped', { why, decisions: 500, lines: Object.fromEntries(Array.from({ length: 120 }, (_, i) => [`b${400 + i}`, 'Harvest:landed'])) });
    assert.ok(last('done').length > 2500);
    const ends = (c, out, code = 0) => { for (const o of out) c.stdout.emit('data', Buffer.from(o)); c.emit('exit', code, null); };
    const of = (id) => sup.tick().summary.residents.find((r) => r.id === id), later = (ms) => { nowMs += ms; };
    sup.tick(); assert.equal(spawned.length, 2);
    // it has made as many decisions as its life has. (The number stands in its own memory: a new start ends at once)
    const long = last('done'); ends(spawned[0], [line('stop', { why: 'max-turns', decisions: 500 }) + long.slice(0, 1500), long.slice(1500)]);
    later(600_000); let a = of('res-a'); assert.deepEqual([a.state, a.lastReason, a.restarts, spawned.length], ['halted_fatal', 'max-turns', 0, 2]);
    // the operator does not pay for this wallet, in two pieces
    const [one, two] = ['"why":"the operator does not pay this for my wallet (SponsorVillage', 'Used); a devnet resident never pays"}\n'];
    ends(spawned[1], [`{"at":"x","step":"stop",${one}`, two, last('the operator …')]);
    later(600_000); const b = of('res-b'); assert.deepEqual([b.state, b.lastReason, spawned.length], ['halted_fatal', 'SponsorVillageUsed', 2]);
  } finally { tmp.done(); }
});

test('a resident that ends again and again is given up, and what it said last is kept', () => {
  const tmp = mkTmp();
  try {
    let nowMs = Date.UTC(2026, 11, 26, 5, 0, 0), pid = 1, child; const cfg = baseConfig(tmp.dir, { residents: [{ id: 'res-a', nation: 0 }] });
    const sup = new AiSupervisor(cfg, { now: () => nowMs, spawnFn: () => (child = makeFakeChild(pid++)) }), look = () => sup.tick().summary.residents[0], run = (out, code) => { sup.tick(); child.stdout.emit('data', out); child.emit('exit', code, null); const r = look(); nowMs += 60_000; return r; };
    // (what one run said is not taken for the next one's)
    assert.equal(run('{"step":"stop","why":"world-gone"}\n', 0).lastReason, 'world-gone'); assert.equal(run('Error: x', 1).lastReason, 'exit_1'); run('', 0);
    const end = run('{"step":"stop","why":"world-gone"}\n', 0); assert.deepEqual([end.state, end.lastReason], ['halted_fatal', 'max_consecutive_failures (3): world-gone']);
  } finally { tmp.done(); }
});

test('the log: one line when a resident starts, stops or gives up, and none while nothing changes', () => {
  const at = '2026-12-26T05:15:42.000Z', s = (...r) => ({ updatedAt: at, residents: r.map(([id, state, lastReason = null, pid = null]) => ({ id, state, lastReason, pid })) }), seen = new Map();
  assert.deepEqual(changesOf(s(['a', 'running', null, 1], ['b', 'disabled']), seen), [`${at} a: running`, `${at} b: disabled`]);
  assert.deepEqual(changesOf(s(['a', 'running', null, 1], ['b', 'disabled']), seen), []);
  assert.deepEqual(changesOf(s(['a', 'halted_fatal', 'max-turns'], ['b', 'disabled']), seen), [`${at} a: halted_fatal (max-turns)`]);
  assert.deepEqual(changesOf(s(['a', 'running', 'exit_1', 7], ['b', 'disabled']), seen), [`${at} a: running, after exit_1`]);
  assert.deepEqual(changesOf(s(['a', 'running', 'exit_1', 8], ['b', 'disabled']), seen), [`${at} a: running, after exit_1`], 'another process: it ended and began between two looks');
});

// (2026-12-26) HALT in the folder of ONE resident. Under the supervisor it did not hold: `halted-by-operator` counted as a passing failure, and
// the next start, a second later, removed the file.
function haltWorld() {
  const tmp = mkTmp();
  const clock = { ms: Date.UTC(2026, 11, 26, 3, 0, 0) };
  const started = [];
  const cfg = baseConfig(tmp.dir);
  const spawnFn = (_exec, args) => {
    const child = makeFakeChild(5000 + started.length);
    started.push({ id: path.basename(args[args.indexOf('--dir') + 1]), child });
    return child;
  };
  return {
    ...tmp, clock, started, cfg,
    halts: cfg.residents.map((r) => path.join(r.dir, 'HALT')),
    supervisor: () => new AiSupervisor(cfg, { now: () => clock.ms, spawnFn }),
    minute(sup) {
      let t = null;
      for (let i = 0; i < 60; i++) { clock.ms += 1000; t = sup.tick(); }
      return t.summary;
    },
  };
}
const stateOf = (summary, id) => summary.residents.find((r) => r.id === id);

test("the operator's HALT for one resident holds: nobody starts it while the file is there, a new supervisor neither; taken away, it plays on", () => {
  const w = haltWorld();
  try {
    const [halt] = w.halts;
    let sup = w.supervisor();
    sup.tick();
    assert.deepEqual(w.started.map((x) => x.id), ['res-a', 'res-b']);
    w.clock.ms += 3_600_000;
    writeFileSync(halt, ''); // `touch`
    assert.equal(sup.tick().summary.fleet.running, 2, 'it stops by itself, at its next look');
    assert.equal(w.started[0].child.killed, false);
    // what resident/devnet/client.mjs says and does then
    w.started[0].child.stdout.emit('data', '{"step":"stop","why":"halted-by-operator"}\n{"step":"stopped","why":"done"}\n');
    w.started[0].child.emit('exit', 0, null);
    let summary = w.minute(sup);
    assert.equal(w.started.length, 2, 'not started again');
    assert.equal(existsSync(halt), true, 'and the file stays');
    assert.deepEqual([summary.fleet.running, summary.fleet.haltedOperator, summary.fleet.haltedFatal, summary.fleet.backingOff, summary.fleet.idle], [1, 1, 0, 0, 0]);
    let a = stateOf(summary, 'res-a');
    assert.deepEqual([a.state, a.lastReason, a.consecutiveFailures, a.restarts, a.nextRestartAt], ['halted_operator', 'halted-by-operator', 0, 0, null], "a person's stop is no failure");

    // the supervisor itself is started again: only the other resident comes back
    sup = w.supervisor();
    w.minute(sup);
    assert.deepEqual(w.started.slice(2).map((x) => x.id), ['res-b']);
    assert.equal(existsSync(halt), true);

    // taken away: started at the next tick
    rmSync(halt);
    sup.tick();
    assert.deepEqual(w.started.slice(3).map((x) => x.id), ['res-a']);

    // a resident that fell over by itself while the file was there is not started again either
    writeFileSync(halt, 'stopped by hand\n');
    w.started[3].child.stderr.emit('data', 'ECONNRESET');
    w.started[3].child.emit('exit', 1, null);
    summary = w.minute(sup);
    a = stateOf(summary, 'res-a');
    assert.equal(w.started.length, 4);
    assert.equal(a.state, 'halted_operator');
    assert.equal(readFileSync(halt, 'utf8'), 'stopped by hand\n');
  } finally {
    w.done();
  }
});

test("a day's limit neither writes the operator's HALT nor ends it: that file is a person's", () => {
  const w = haltWorld();
  try {
    const [haltA, haltB] = w.halts;
    const sup = w.supervisor();
    sup.tick();
    assert.equal(w.started.length, 2);

    // a person stops B; then both reach the day's limit
    writeFileSync(haltB, 'by hand\n');
    const { day, endsAtMs } = operatorDayJst(w.clock.ms);
    for (const r of w.cfg.residents) writeFileSync(path.join(r.dir, 'devnet-budget.json'), JSON.stringify({ day, sends: 40, lamports: 0 }));
    assert.equal(sup.tick().summary.fleet.pausedCap, 2);
    for (const x of w.started) { assert.equal(x.child.killed, true); x.child.emit('exit', 0, 'SIGTERM'); }
    assert.equal(existsSync(haltA), false);
    assert.equal(readFileSync(haltB, 'utf8'), 'by hand\n', 'not written over');
    assert.deepEqual(sup.tick().summary.residents.map((r) => r.state), ['paused_cap', 'halted_operator']);

    // a person stops A too, in its pause (`touch`): the new day starts neither
    writeFileSync(haltA, '');
    w.clock.ms = endsAtMs + 5000;
    const { summary } = sup.tick();
    assert.equal(w.started.length, 2, 'the new day starts neither');
    assert.deepEqual(summary.residents.map((r) => [r.state, r.capReason]), [['halted_operator', null], ['halted_operator', null]]);
    assert.ok(existsSync(haltA) && existsSync(haltB));
    for (const h of w.halts) rmSync(h);
    sup.tick();
    assert.equal(w.started.length, 4, 'taken away: both');

    // the limit is reached while both still follow their last send, and a person stops B; then the new day begins, or the limit is gone before it
    for (const over of ['the new day', 'the limit is gone']) {
      rmSync(haltB, { force: true });
      sup.tick();
      const n = w.started.length;
      const today = operatorDayJst(w.clock.ms);
      const sent = (sends) => { for (const r of w.cfg.residents) writeFileSync(path.join(r.dir, 'devnet-budget.json'), JSON.stringify({ day: today.day, sends, lamports: 0 })); };
      sent(40);
      assert.equal(sup.tick().summary.fleet.pausedCap, 2);
      writeFileSync(haltB, 'by hand\n');
      if (over === 'the new day') w.clock.ms = today.endsAtMs + 5000;
      else sent(0);
      sup.tick();
      assert.equal(w.started.length, n, `${over}: none beside one that has not ended`);
      for (const x of w.started.slice(n - 2)) x.child.emit('exit', 0, null);
      assert.deepEqual(w.minute(sup).residents.map((r) => r.state), ['running', 'halted_operator'], over);
      assert.deepEqual(w.started.slice(n).map((x) => x.id), ['res-a'], over);
      assert.equal(readFileSync(haltB, 'utf8'), 'by hand\n');
    }
  } finally {
    w.done();
  }
});

test('an older supervisor wrote a HALT of its own for a day\'s limit: what is left of it goes, and nothing that a person wrote does', () => {
  const left = ['resident daily sends cap (40/40)', 'resident daily SOL cap (0.020000/0.02 SOL)', 'resident daily inference cap ($0.5000/$0.5)', 'resident inference cap is $0 (spent $0.0100)',
    'fleet daily sends cap (100/100)', 'fleet daily SOL cap (0.050000/0.05 SOL)', 'fleet daily inference cap ($1.0000/$1)'];
  for (const [text, stays] of [...left.map((l) => [`${l}\n`, false]), ['', true], ['stopped by hand\n', true], [`${left[0]}\nand by hand\n`, true]]) {
    const w = haltWorld();
    try {
      mkdirSync(w.cfg.residents[0].dir, { recursive: true });
      writeFileSync(w.halts[0], text);
      w.supervisor().tick();
      assert.deepEqual([w.started.map((x) => x.id), existsSync(w.halts[0])], [stays ? ['res-b'] : ['res-a', 'res-b'], stays], JSON.stringify(text));
    } finally {
      w.done();
    }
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

// ---- p2-ai-residents-chronicle: personalities and the bounded-cost chronicle voice ----

test('archetype: validated, off by default, and handed to the resident; the example gives World 4 four personalities at $0', () => {
  const tmp = mkTmp();
  try {
    const plain = baseConfig(tmp.dir);
    assert.deepEqual(plain.residents.map(r => r.archetype), [null, null]);
    const before = buildResidentArgs(plain, plain.residents[0], '/fake/client.mjs');
    assert.ok(!before.includes('--archetype') && !before.includes('--max-inference-usd-day') && !before.includes('--narrator-model'), 'no archetype: the arguments the resident always got');
    assert.throws(() => baseConfig(tmp.dir, { residents: [{ id: 'x', nation: 0, archetype: 'berserker' }] }), /archetype must be one of expansionist, fortifier, scholar, raider/);
    assert.throws(() => baseConfig(tmp.dir, { narratorModel: 'bad model!' }), /narratorModel/);

    const raw = JSON.parse(readFileSync(EXAMPLE_CFG_PATH, 'utf8'));
    const cfg = validateConfig({ ...raw, gateway: 'https://world.example/gw', herald: 'https://world.example', expectProgram: 'GGFRJr9dwzq5g4Dj4w1gN9DdSwhVz1McfUGtekiECMrr', expectSeason: '5iDH2fZy6jstCpHRvnVxAKY5xqnS63ohAyayvVNPLBHJ', stateRoot: tmp.dir });
    assert.deepEqual(new Set(cfg.residents.map(r => r.archetype)), new Set(['expansionist', 'fortifier', 'scholar', 'raider']), 'all four personalities are in World 4');
    assert.ok(cfg.residents.every(r => r.archetype), 'every nation has one');
    assert.equal(cfg.fleetCaps.maxTotalInferenceUsdDay, 0, 'the template spends nothing on inference');
    for (const r of cfg.residents) {
      assert.equal(effectiveInferenceUsdDay(cfg, r), 0);
      const args = buildResidentArgs(cfg, r, '/fake/client.mjs');
      assert.equal(args[args.indexOf('--archetype') + 1], r.archetype);
      assert.ok(!args.includes('--max-inference-usd-day'), '$0: the resident is not even told of a budget (template voice only)');
    }
  } finally {
    tmp.done();
  }
});

test('marches: off unless the settings say so; a wrong or half setting is refused before anything starts', () => {
  const tmp = mkTmp();
  try {
    const one = (r) => baseConfig(tmp.dir, { residents: [{ id: 'x', nation: 0, ...r }] }), args = (r) => { const c = one(r); return buildResidentArgs(c, c.residents[0], '/fake/client.mjs'); };
    const plain = args({});
    assert.ok(!plain.includes('--marches') && !plain.includes('--max-marches-day'), 'not named: the arguments the resident always got');
    assert.deepEqual(args({ marches: false }), plain);
    assert.deepEqual(args({ marches: true }), [...plain.slice(0, plain.indexOf('--new-key') + 1), '--marches', ...plain.slice(plain.indexOf('--new-key') + 1)], 'how many a day is then the resident\'s own choice');
    const four = args({ marches: true, maxMarchesDay: 3 }); assert.equal(four[four.indexOf('--marches') + 1], '--max-marches-day'); assert.equal(four[four.indexOf('--max-marches-day') + 1], '3');
    for (const marches of ['true', 1, null, 'yes']) assert.throws(() => one({ marches }), /x: marches must be true or false/, String(marches));
    for (const maxMarchesDay of [0, 11, 1.5, '3', null]) assert.throws(() => one({ marches: true, maxMarchesDay }), /x: maxMarchesDay must be 1\.\.10/, String(maxMarchesDay));
    // (the resident refuses a number without --marches, and would never start)
    for (const r of [{ maxMarchesDay: 3 }, { marches: false, maxMarchesDay: 3 }]) assert.throws(() => one(r), /x: maxMarchesDay goes with marches: true/);
    const example = validateConfig({ ...JSON.parse(readFileSync(EXAMPLE_CFG_PATH, 'utf8')), gateway: 'https://world.example/gw', herald: 'https://world.example', expectProgram: 'GGFRJr9dwzq5g4Dj4w1gN9DdSwhVz1McfUGtekiECMrr', expectSeason: 'x', stateRoot: tmp.dir });
    assert.ok(example.residents.every((r) => r.marches === false), 'the example opens nothing');
  } finally {
    tmp.done();
  }
});

test('marches: a resident of an older release does not know the option and would never start: --check says so, before anything runs', () => {
  const tmp = mkTmp();
  try {
    const cfg = path.join(tmp.dir, 'c.json'), knows = path.join(tmp.dir, 'knows.mjs'), older = path.join(tmp.dir, 'older.mjs');
    writeFileSync(knows, "const flags = new Set(['new-key', 'marches']);\n"); writeFileSync(older, "const flags = new Set(['new-key']); // no marches here\n");
    const load = (client, r) => { writeFileSync(cfg, JSON.stringify({ gateway: 'https://world.example/gw', herald: 'https://world.example', expectProgram: 'x', expectSeason: 'x', stateRoot: tmp.dir, residents: [{ id: 'a', nation: 0 }, { id: 'b', nation: 1, ...r }] })); return loadSupervisorConfig(cfg, client); };
    assert.equal(load(knows, { marches: true }).residents[1].marches, true);
    assert.throws(() => load(older, { marches: true }), /^Error: Resident b: marches is true, but the resident program of this release does not know --marches.*false/);
    for (const r of [{}, { marches: false }, { marches: true, enabled: false }]) assert.equal(load(older, r).residents.length, 2, 'nobody is started with it');
  } finally {
    tmp.done();
  }
});

test('inference budget handed to a resident: its own cap, never more than its share of the fleet cap, 0 when either is 0', () => {
  const tmp = mkTmp();
  try {
    const mk = (fleet, residents, extra = {}) => baseConfig(tmp.dir, { fleetCaps: { maxTotalSendsDay: 100, maxTotalSolDay: 0.05, maxTotalInferenceUsdDay: fleet }, residents, ...extra });
    const three = [
      { id: 'a', nation: 0, archetype: 'raider', maxInferenceUsdDay: 0.5 },
      { id: 'b', nation: 1, archetype: 'scholar', maxInferenceUsdDay: 0.1 },
      { id: 'c', nation: 2, archetype: 'fortifier', maxInferenceUsdDay: 0 },
      { id: 'd', nation: 3, maxInferenceUsdDay: 0.5 },
      { id: 'e', nation: 4, archetype: 'expansionist', maxInferenceUsdDay: 0.5, enabled: false },
    ];
    const cfg = mk(0.6, three, { narratorModel: 'claude-haiku-5-5' });
    const eff = Object.fromEntries(cfg.residents.map(r => [r.id, effectiveInferenceUsdDay(cfg, r)]));
    assert.deepEqual(eff, { a: 0.3, b: 0.1, c: 0, d: 0, e: 0.3 }, 'two enabled sharers: 0.6 / 2; a resident without an archetype or with a cap of 0 gets nothing');
    const enabledSum = cfg.residents.filter(r => r.enabled).reduce((s, r) => s + effectiveInferenceUsdDay(cfg, r), 0);
    assert.ok(enabledSum <= cfg.fleetCaps.maxTotalInferenceUsdDay, 'the shares never add up to more than the fleet cap');
    const argsA = buildResidentArgs(cfg, cfg.residents[0], '/fake/client.mjs');
    assert.equal(argsA[argsA.indexOf('--max-inference-usd-day') + 1], '0.3');
    assert.equal(argsA[argsA.indexOf('--narrator-model') + 1], 'claude-haiku-5-5');
    const argsC = buildResidentArgs(cfg, cfg.residents[2], '/fake/client.mjs');
    assert.ok(argsC.includes('--archetype') && !argsC.includes('--max-inference-usd-day') && !argsC.includes('--narrator-model'));
    // a fleet cap of 0 switches every model off, whatever the residents say
    const off = mk(0, three);
    for (const r of off.residents) assert.equal(effectiveInferenceUsdDay(off, r), 0, r.id);
    // many residents under a small fleet cap: each gets an equal share
    const six = mk(0.3, [0, 1, 2, 3, 4, 5].map(n => ({ id: `n${n}`, nation: n, archetype: 'scholar', maxInferenceUsdDay: 5 })));
    const shares = six.residents.map(r => effectiveInferenceUsdDay(six, r));
    assert.ok(shares.every(x => x > 0.0499 && x <= 0.05), JSON.stringify(shares));
    assert.ok(shares.reduce((x, y) => x + y, 0) <= 0.3, 'rounded down: never above the fleet cap');
  } finally {
    tmp.done();
  }
});

test('the supervisor still pauses a resident whose recorded inference spend reaches its cap, and shows each voice in the health summary', () => {
  const tmp = mkTmp();
  try {
    let nowMs = Date.UTC(2026, 11, 23, 3, 0, 0);
    const children = [];
    const cfg = baseConfig(tmp.dir, {
      fleetCaps: { maxTotalSendsDay: 100, maxTotalSolDay: 0.05, maxTotalInferenceUsdDay: 1 },
      residents: [
        { id: 'res-a', nation: 0, archetype: 'raider', maxInferenceUsdDay: 0.2 },
        { id: 'res-b', nation: 1, archetype: 'scholar', maxInferenceUsdDay: 0.2 },
        { id: 'res-c', nation: 2 },
      ],
    });
    const sup = new AiSupervisor(cfg, { now: () => nowMs, spawnFn: () => { const c = makeFakeChild(1000 + children.length); children.push(c); return c; } });
    const { day } = operatorDayJst(nowMs);
    for (const r of cfg.residents) mkdirSync(r.dir, { recursive: true });
    // res-a stayed under its cap (what its own narrator guarantees); res-b's file says the cap was reached
    writeFileSync(path.join(cfg.residents[0].dir, 'inference-budget.json'), JSON.stringify({ schema: 'ws13-inference-budget-v1', day, usd: 0.19 }));
    writeFileSync(path.join(cfg.residents[1].dir, 'inference-budget.json'), JSON.stringify({ schema: 'ws13-inference-budget-v1', day, usd: 0.2 }));
    writeFileSync(path.join(cfg.residents[0].dir, 'voice-latest.json'), JSON.stringify({ schema: 'ws13-voice-v1', bell: 77, kind: 'train', by: 'template', en: 'Aster trains 100 more spearmen. It is not for defence.', ja: 'アステルが槍兵をさらに 100。守るためではない。', usd: 0 }));
    writeFileSync(path.join(cfg.residents[2].dir, 'voice-latest.json'), '{broken');
    const { summary } = sup.tick();
    const by = Object.fromEntries(summary.residents.map(r => [r.id, r]));
    assert.equal(by['res-a'].state, 'running');
    assert.equal(by['res-b'].state, 'paused_cap');
    assert.match(by['res-b'].capReason, /resident daily inference cap/);
    assert.deepEqual([by['res-a'].archetype, by['res-b'].archetype, by['res-c'].archetype], ['raider', 'scholar', null]);
    assert.deepEqual(by['res-a'].voice, { bell: 77, kind: 'train', by: 'template', en: 'Aster trains 100 more spearmen. It is not for defence.', ja: 'アステルが槍兵をさらに 100。守るためではない。' });
    assert.equal(by['res-b'].voice, null, 'no line yet');
    assert.equal(by['res-c'].voice, null, 'a resident without an archetype has no voice');
    assert.deepEqual([by['res-a'].inferenceBudgetUsdDay, by['res-c'].inferenceBudgetUsdDay], [0.2, 0]);
    assert.equal(readResidentVoice(cfg.residents[2].dir), null, 'an unreadable voice file is no voice');
    assert.equal(summary.schema, HEALTH_SCHEMA);
    sup.stopAll();
  } finally {
    tmp.done();
  }
});
