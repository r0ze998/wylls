#!/usr/bin/env node
// CLI entry point for the 24/7 multi-resident AI supervisor (World 4 / devnet).
// Pure supervisor logic lives in ./ai-supervisor-lib.mjs (zero child_process imports).
import { spawn } from 'node:child_process';
import {
  AiSupervisor,
  loadSupervisorConfig,
  parseCliArgs,
  writeHealthSummaryAtomic,
} from './ai-supervisor-lib.mjs';

export * from './ai-supervisor-lib.mjs';

async function main() {
  const args = parseCliArgs(process.argv.slice(2));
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

  while (true) {
    const { stopped } = supervisor.tick();
    if (stopped) break;
    await new Promise((r) => setTimeout(r, config.pollIntervalMs));
  }
}

main().catch((err) => {
  process.stderr.write(`ai-supervisor error: ${err?.message ?? err}\n`);
  process.exit(1);
});
