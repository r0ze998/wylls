#!/usr/bin/env node
// CLI entry point for the 24/7 multi-resident AI supervisor (World 4 / devnet).
// Pure supervisor logic lives in ./ai-supervisor-lib.mjs (zero child_process imports).
import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import {
  AiSupervisor,
  changesOf,
  loadSupervisorConfig,
  parseCliArgs,
  writeHealthSummaryAtomic,
} from './ai-supervisor-lib.mjs';

export * from './ai-supervisor-lib.mjs';

async function main() {
  // --stay-on-halt (the server's unit): while the stop file is there, stay up, start nobody, and go on writing the health file. A unit
  // that ends at once would look like a crash to systemd and to the watch. When the file is gone it ends: systemd starts it afresh.
  // --stay-on-halt=N (the Mac's job): the same, and it ends with N then. launchd starts only what did not end with 0
  const STAY = /^--stay-on-halt(?:=([1-9]\d?))?$/, stay = process.argv.map((a) => STAY.exec(a)).find(Boolean);
  const args = parseCliArgs(process.argv.slice(2).filter((a) => !STAY.test(a)));
  const config = loadSupervisorConfig(args.config);
  const supervisor = new AiSupervisor(config, { spawnFn: spawn });

  if (args.check || args.summaryJson) {
    const summary = supervisor.buildHealthSummary();
    process.stdout.write(JSON.stringify(summary, null, 2) + '\n');
    return;
  }

  const onSignal = () => {
    supervisor.stopAll();
    const summary = supervisor.buildHealthSummary();
    writeHealthSummaryAtomic(config.healthSummaryPath, summary);
    process.exit(0);
  };
  process.on('SIGINT', onSignal);
  process.on('SIGTERM', onSignal);

  let halted = false;
  const seen = new Map();
  while (true) {
    if (halted && !existsSync(config.stopFile)) { process.exitCode = Number(stay?.[1] ?? 0); break; }
    const { stopped, summary } = supervisor.tick();
    for (const line of changesOf(summary, seen)) console.log(line);
    if (stopped && !stay) break;
    halted ||= stopped;
    await new Promise((r) => setTimeout(r, config.pollIntervalMs));
  }
}

main().catch((err) => {
  process.stderr.write(`ai-supervisor error: ${err?.message ?? err}\n`);
  process.exit(1);
});
