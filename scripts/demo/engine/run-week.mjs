#!/usr/bin/env node
// One local season-week command for the quotable-moment engine.
//
//   node scripts/demo/engine/run-week.mjs --out <abs dir> --free --no-world --record
//   node scripts/demo/engine/run-week.mjs --out <abs dir> --free --print-plan
//   node scripts/demo/engine/run-week.mjs --out <abs dir> --provider openai-compat --base-url https://host/v1 \
//        --model gpt-4o --allow-paid-model
//
// --free / --provider mock writes a promise log through the resident's own mock provider and commit.mjs,
// then the detector and the draft. It does not start a chain and does not call a paid API.
// Without --no-world the command starts scripts/play-local.sh (demo clock, operator war, two external residents)
// and the resident clients. A remote model also needs WYLLS_ENGINE_PAID=1, so a flag alone does not spend.
import { spawn } from 'node:child_process';
import { mkdirSync, writeFileSync, appendFileSync, readFileSync, existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { parseArgs, playLocalArgs, residentArgs, assignNations, detect, draftsMarkdown, goalsSnapshot, SEASON_WEEK_TURNS } from './lib.mjs';
import { simulateResident } from './simulate.mjs';
import { recordSpectate } from './clip.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');
const delay = ms => new Promise(r => setTimeout(r, ms));

function writeResident(out, id, lines) {
  const dir = path.join(out, 'residents', id);
  mkdirSync(dir, { recursive: true });
  writeFileSync(path.join(dir, 'decisions.jsonl'), lines.map(l => JSON.stringify(l)).join('\n') + '\n');
  return dir;
}

async function pipeline({ opts, residents, goals, source, clipNote }) {
  const report = detect({ residents, goals, week: opts.week });
  let clip = null;
  if (opts.record) {
    const file = path.join(opts.out, 'clips', 'spectator.mp4');
    clip = await recordSpectate({ out: file, seconds: opts.clipSeconds });
    for (const ev of report.events) if (ev.visible) ev.clip = path.relative(opts.out, clip);
  }
  writeFileSync(path.join(opts.out, 'events.json'), `${JSON.stringify(report, null, 2)}\n`);
  writeFileSync(path.join(opts.out, 'drafts.md'), draftsMarkdown(report, { source }));
  const manifest = { schema: 'wylls-engine-run/1', test_only: true, onchain: false, localTestWorld: true, week: opts.week, provider: opts.provider, models: opts.models, turns: opts.turns, speed: opts.speed, minutes: opts.minutes, windowTurns: opts.windowTurns, seasonWeekTurns: SEASON_WEEK_TURNS, source, clip, clipNote: clipNote ?? null, paid: false };
  writeFileSync(path.join(opts.out, 'manifest.json'), `${JSON.stringify(manifest, null, 2)}\n`);
  console.log(`engine: ${report.events.length} event(s), ${report.top.length} in the top, ${opts.out}`);
  return report.events.length ? 0 : 1;
}

async function freePipeline(opts) {
  const nations = assignNations(opts.week, opts.models.length);
  const residents = [];
  for (let i = 0; i < opts.models.length; i++) {
    const sim = await simulateResident({ model: opts.models[i], nation: nations[i], turns: Math.min(opts.turns, 16), maxCalls: opts.maxCalls });
    const id = `${opts.models[i]}-${i}`;
    writeResident(opts.out, id, sim.lines);
    residents.push(sim);
  }
  return pipeline({
    opts, residents, goals: [],
    source: 'free dry-run: mock provider and commit.mjs, no chain',
    clipNote: 'No herald was attached, so the mp4 is the spectator page in clean mode (HUD hidden) on its art-preview chart, not a keep changing hands. A running world is the same command without --no-world, which needs the local-play binaries. Point clip.mjs at that spectator URL to frame a keep.',
  });
}

async function startWorld(opts) {
  if (opts.allowPaidModel && process.env.WYLLS_ENGINE_PAID !== '1') {
    console.error('engine: refusing to start a paid provider without WYLLS_ENGINE_PAID=1 in the environment');
    return 64;
  }
  const { createKeyFile } = await import('../../../workstreams/03-composability/mcp/examples/external-resident/key.mjs');
  const nations = assignNations(opts.week, Math.min(2, opts.models.length));
  const addresses = [];
  const keys = [];
  for (let i = 0; i < nations.length; i++) {
    const file = path.join(opts.out, 'keys', `resident-${i}.json`);
    mkdirSync(path.dirname(file), { recursive: true });
    const made = existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : null;
    const key = made?.address ? { address: made.address, file } : createKeyFile(file);
    addresses.push(key.address);
    keys.push(file);
  }
  const args = playLocalArgs({ port: opts.port, speed: opts.speed, minutes: opts.minutes, ai: opts.ai, external: addresses });
  const logPath = path.join(opts.out, 'play-local.out');
  const errPath = path.join(opts.out, 'play-local.err');
  writeFileSync(logPath, '');
  const child = spawn('bash', args, { cwd: ROOT, stdio: ['ignore', 'pipe', 'pipe'] });
  const sink = (file, stream) => { stream.on('data', buf => appendFileSync(file, buf)); };
  sink(logPath, child.stdout); sink(errPath, child.stderr);
  const origin = `http://localhost:${opts.port}`;
  let up = false;
  for (let i = 0; i < 60 && child.exitCode === null; i++) {
    try { if (await fetch(origin, { signal: AbortSignal.timeout(1000) }).then(r => r.ok).catch(() => false)) { up = true; break; } } catch { /* not yet */ }
    await delay(1000);
  }
  if (!up) {
    const err = existsSync(errPath) ? readFileSync(errPath, 'utf8').slice(-800) : '';
    console.error(`engine: play-local did not answer on ${origin}. ${err}`);
    try { child.kill('SIGTERM'); } catch { /* gone */ }
    return child.exitCode ?? 1;
  }
  console.error(`engine: launcher is up at ${origin}. Press "Start a new world" on that page. Residents wait to be admitted. This is a local test world, not an on-chain one.`);
  const heraldGuess = opts.port + 6;
  const goalsUrl = `${origin}/goals-world/${heraldGuess}/goals/state`;
  const kids = nations.map((nation, i) => spawn(process.execPath, residentArgs({
    launcher: origin, key: keys[i], dir: path.join(opts.out, 'residents', `${opts.models[i] ?? 'model'}-${i}`), nation,
    mcp: null, goalsUrl, provider: opts.provider, model: opts.model, baseUrl: opts.baseUrl, maxCalls: opts.maxCalls, allowPaidModel: opts.allowPaidModel,
  }), { cwd: ROOT, stdio: ['ignore', 'pipe', 'pipe'] }));
  for (const k of kids) { k.stdout?.on('data', () => {}); k.stderr?.on('data', b => process.stderr.write(b)); }
  const goalsFile = path.join(opts.out, 'goals.jsonl');
  const stopAt = Date.now() + opts.minutes * 60 * 1000;
  while (Date.now() < stopAt && child.exitCode === null) {
    try {
      const r = await fetch(goalsUrl, { signal: AbortSignal.timeout(2000) });
      if (r.ok) { const snap = goalsSnapshot(await r.json()); if (snap?.bell !== null && snap?.bell !== undefined) appendFileSync(goalsFile, `${JSON.stringify(snap)}\n`); if (snap && snap.bell >= opts.turns) break; }
    } catch { /* judge not up yet, or the herald port is not port+6 */ }
    await delay(5000);
  }
  for (const k of kids) { try { k.kill('SIGTERM'); } catch { /* gone */ } }
  try { child.kill('SIGTERM'); } catch { /* gone */ }
  const { residents, goals } = (await import('./lib.mjs')).loadRun(opts.out);
  if (!residents.length) { console.error('engine: the world ended with no decision log'); return 1; }
  return pipeline({ opts, residents, goals, source: 'local play-local demo world (TEST). Not on chain.' });
}

export async function main(argv = process.argv.slice(2)) {
  let opts;
  try { opts = parseArgs(argv); } catch (e) { console.error(`engine: ${e.message}`); return e.code === 'PaidRefused' ? 64 : 2; }
  if (opts.allowPaidModel && process.env.WYLLS_ENGINE_PAID !== '1' && !opts.printPlan) {
    console.error('engine: refusing to start a paid provider without WYLLS_ENGINE_PAID=1');
    return 64;
  }
  const nations = assignNations(opts.week, Math.min(2, opts.models.length));
  if (opts.printPlan) {
    const plan = {
      playLocal: playLocalArgs({ port: opts.port, speed: opts.speed, minutes: opts.minutes, ai: opts.ai, external: nations.map((_, i) => `<address ${i}>`) }),
      windowTurns: opts.windowTurns, seasonWeekTurns: SEASON_WEEK_TURNS,
      shortOfWeek: opts.windowTurns < opts.turns ? `×${opts.speed} for ${opts.minutes} min covers about ${opts.windowTurns} turns, not ${opts.turns}` : null,
      provider: opts.provider, paid: opts.allowPaidModel, nations,
    };
    console.log(JSON.stringify(plan, null, 2));
    return 0;
  }
  mkdirSync(opts.out, { recursive: true });
  if (opts.noWorld) return freePipeline(opts);
  return startWorld(opts);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  process.exitCode = await main().catch(e => { console.error(`engine: ${e?.message ?? e}`); return 1; });
}
