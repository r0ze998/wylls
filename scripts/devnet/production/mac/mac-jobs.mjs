#!/usr/bin/env node
// mac-jobs: writes launchd jobs, so that World 4 comes back by itself after this Mac was restarted. For the time until a server runs it.
//
//   node mac-jobs.mjs --settings mac.json --out DIR      writes the jobs into DIR and prints what a person does with them
//
// It installs NOTHING, starts nothing and stops nothing, and refuses to write into a LaunchAgents directory. README.md beside this file
// says what these jobs can and cannot do. Each job starts the loop script that the world is started with by hand today, so its
// options stay in one place; mac-job.sh in front of it keeps a second copy, and a world that has moved to the server, from starting.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { fileHoles } from '../../alert.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url)), DEVNET = path.resolve(HERE, '../..');
const NODE = '/opt/homebrew/opt/node@20/bin/node', LABEL = (world, n) => `local.wylls.w${world}.${n}`;
const PATHS = '/opt/homebrew/opt/node@20/bin:/opt/homebrew/bin:/usr/bin:/bin:/usr/sbin:/sbin';
const NET = 'https://api.devnet.solana.com/';
const stop = (m) => { throw Object.assign(new Error(m), { stop: true }); };

const xml = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
/** A job → the text of its property list. Only the few kinds of value that a job has. */
export function plist(job) {
  const v = (x, pad) => typeof x === 'boolean' ? `<${x}/>` : typeof x === 'number' ? `<integer>${x}</integer>` : typeof x === 'string' ? `<string>${xml(x)}</string>`
    : Array.isArray(x) ? `<array>\n${x.map((y) => `${pad}  ${v(y, `${pad}  `)}\n`).join('')}${pad}</array>`
      : `<dict>\n${Object.entries(x).map(([k, y]) => `${pad}  <key>${xml(k)}</key>\n${pad}  ${v(y, `${pad}  `)}\n`).join('')}${pad}</dict>`;
  return `<?xml version="1.0" encoding="UTF-8"?>\n<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">\n<plist version="1.0">\n${v(job, '')}\n</plist>\n`;
}

/** The settings → [job]. `exists` is asked for every file a job needs. */
export function jobsOf(c, { home = os.homedir(), exists = fs.existsSync } = {}) {
  const at = (p) => String(p).replace(/^~(?=\/|$)/, home), out = [];
  if (JSON.stringify({ ...c, _: 0 }).includes('CHANGE-ME')) stop('the settings still say CHANGE-ME');
  if (!Number.isInteger(c.world) || !exists(path.join(DEVNET, 'worlds', `world-${c.world}.json`))) stop('"world" must be the number of a world in scripts/devnet/worlds/');
  const profile = JSON.parse(fs.readFileSync(path.join(DEVNET, 'worlds', `world-${c.world}.json`), 'utf8'));
  const services = JSON.parse(fs.readFileSync(path.resolve(DEVNET, 'worlds', profile.profile), 'utf8')).services;
  const herald = `http://${services.herald.listen}`, run = at(c.runDir ?? stop('"runDir" is missing')), logs = at(c.logDir ?? stop('"logDir" is missing'));
  const need = (f) => (path.isAbsolute(f) && exists(f) ? f : stop(`not there: ${f}`));
  need(run); need(logs);
  const job = (name, cmd, { files = 8192, unless = [], wait = [], cwd = run, keep = true, env = {}, more = {} } = {}) => out.push({
    Label: LABEL(c.world, name),
    ProgramArguments: ['/bin/zsh', path.join(HERE, 'mac-job.sh'), name, run, '--files', String(files), ...unless.flatMap((t) => ['--unless', t]), ...wait.flatMap((u) => ['--wait', u]), '--', ...cmd],
    WorkingDirectory: cwd, EnvironmentVariables: { PATH: PATHS, HOME: home, ...env }, RunAtLoad: true,
    // 0 = it stayed away on purpose (mac-job.sh). ThrottleInterval: at most one start in 30 s
    ...(keep ? { KeepAlive: { SuccessfulExit: false }, ThrottleInterval: 30 } : {}),
    StandardOutPath: path.join(logs, `launchd-w${c.world}-${name}.log`), StandardErrorPath: path.join(logs, `launchd-w${c.world}-${name}.log`), ...more });
  const loop = (n) => need(path.join(run, c.loops?.[n] ?? stop(`"loops" does not name the ${n} loop`)));
  const alive = `${herald}/h/status`;
  job('herald', ['/bin/zsh', loop('herald')], { files: 65536, unless: [path.basename(loop('herald')), `${run}/bin/frontier-herald `] });
  // (the keeper's loop gives up on purpose after five quick deaths, "needs a person": launchd must not overrule that. The watch tells it)
  job('keeper', ['/bin/zsh', loop('keeper')], { files: 16384, unless: [path.basename(loop('keeper')), `${run}/bin/frontier-keeper `], wait: [NET, alive], keep: false });
  job('world-goals', ['/bin/zsh', loop('world-goals')], { unless: [path.basename(loop('world-goals')), `--dir ${run}/world-goals-${c.world}`], wait: [NET, alive] });
  job('gateway', ['/bin/zsh', loop('gateway')], { files: 16384, unless: [path.basename(loop('gateway')), `--port ${services.relay.port} `], wait: [NET, alive] });
  if (c.quickTunnel) job('tunnel', ['/bin/zsh', path.join(HERE, 'mac-tunnel.sh'), run, services.herald.listen.split(':').pop(), LABEL(c.world, 'herald')], { unless: [`--url ${herald}`], wait: [NET, alive] });
  if (c.residents) { const src = need(at(c.residents.checkout)), f = need(at(c.residents.config)); need(path.join(src, 'scripts/devnet/ai-supervisor.mjs')); job('residents', [NODE, 'scripts/devnet/ai-supervisor.mjs', '--config', f], { unless: [`ai-supervisor.mjs --config ${f}`], wait: [NET, alive, `http://127.0.0.1:${services.relay.port}/`], cwd: src }); }
  if (c.mcp) { const f = need(at(c.mcp.env)), s = need(path.join(at(c.mcp.checkout), 'workstreams/03-composability/mcp/deploy/devnet/run-devnet-mcp.sh')); job('mcp', ['/bin/bash', s, f], { unless: [`run-devnet-mcp.sh ${f}`], wait: [alive], cwd: path.resolve(path.dirname(s), '../..') }); }
  if (c.keepAwake) job('awake', ['/usr/bin/caffeinate', '-i', '-s']);
  // the watch looks once every five minutes. After the move it stays off with the rest: it looks at THIS machine's programs, and the server has its own
  if (c.watch) { const src = at(c.watch.checkout), s = need(path.join(src, 'scripts/devnet/world-watch-loop.sh')); job('watch', ['/bin/zsh', s], { cwd: src, keep: false, env: { WORLD: String(c.world), ONCE: '1', WATCH_ARGS: String(c.watch.args ?? '').split(/\s+/).map(at).join(' ').trim() }, more: { StartInterval: 300 } }); }
  return out;
}

export function main(argv) {
  const o = {}; for (let i = 0; i < argv.length; i += 2) { const k = { '--settings': 'settings', '--out': 'out' }[argv[i]]; if (!k || argv[i + 1] === undefined) stop('usage: mac-jobs.mjs --settings FILE --out DIR'); o[k] = argv[i + 1]; }
  if (!o.settings || !o.out) stop('usage: mac-jobs.mjs --settings FILE --out DIR');
  const dir = path.resolve(o.out);
  let real = dir; while (!fs.existsSync(real)) real = path.dirname(real);
  if (/\/Launch(Agents|Daemons)(\/|$)/i.test(`${dir}\n${fs.realpathSync(real)}`)) stop('this tool installs nothing: write the jobs somewhere else, look at them, then copy them yourself');
  let c; try { c = JSON.parse(fs.readFileSync(o.settings, 'utf8')); } catch (e) { stop(`the settings cannot be read (${e.code ?? 'not JSON'})`); }
  const jobs = jobsOf(c); fs.mkdirSync(dir, { recursive: true });
  for (const j of jobs) {
    const f = path.join(dir, `${j.Label}.plist`); fs.writeFileSync(f, plist(j));
    const r = spawnSync('/usr/bin/plutil', ['-lint', f], { encoding: 'utf8' }); if (r.status !== 0) stop(`plutil does not accept ${path.basename(f)}: ${r.stdout}${r.stderr}`);
    console.log(`OK   written   ${path.basename(f)}`);
  }
  // (the watch only looks; whom it tells stands in a file of its own, which is a secret and in no settings file of this tool)
  if (c.watch) for (const h of fileHoles(path.join(os.homedir(), '.wylls-watch', `world-${c.world}`, 'alert.env'))) console.log(`WARN ${h} (README.md, step 2)`);
  console.log(`\nNothing is installed. ${path.relative(process.cwd(), path.join(HERE, 'README.md'))} says how a person puts them in, and takes them out again.`);
  return 0;
}
const given = process.argv[1] && path.resolve(process.argv[1]);
if (given && [given, (() => { try { return fs.realpathSync(given); } catch { return given; } })()].includes(fileURLToPath(import.meta.url))) {
  try { process.exitCode = main(process.argv.slice(2)); } catch (e) { if (!e.stop) throw e; console.error(`STOP ${e.message}`); process.exitCode = 1; }
}
