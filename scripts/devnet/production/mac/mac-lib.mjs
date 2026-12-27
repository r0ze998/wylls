// What mac-jobs.mjs writes: the launchd jobs of a world on a Mac, made from the settings. No child process, no network, no key, and no
// file is written: test/mac-lib.test.mjs runs in the key-free CI job.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { KEEPER_WORDS, keeperKnows } from '../release-files.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url)), DEVNET = path.resolve(HERE, '../..');
const NODE = '/opt/homebrew/opt/node@20/bin/node', LABEL = (world, n) => `local.wylls.w${world}.${n}`;
const PATHS = '/opt/homebrew/opt/node@20/bin:/opt/homebrew/bin:/usr/bin:/bin:/usr/sbin:/sbin';
const NET = 'https://api.devnet.solana.com/';
export const stop = (m) => { throw Object.assign(new Error(m), { stop: true }); };

const xml = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
/** A job → the text of its property list. Only the few kinds of value that a job has. */
export function plist(job) {
  const v = (x, pad) => typeof x === 'boolean' ? `<${x}/>` : typeof x === 'number' ? `<integer>${x}</integer>` : typeof x === 'string' ? `<string>${xml(x)}</string>`
    : Array.isArray(x) ? `<array>\n${x.map((y) => `${pad}  ${v(y, `${pad}  `)}\n`).join('')}${pad}</array>`
      : `<dict>\n${Object.entries(x).map(([k, y]) => `${pad}  <key>${xml(k)}</key>\n${pad}  ${v(y, `${pad}  `)}\n`).join('')}${pad}</dict>`;
  return `<?xml version="1.0" encoding="UTF-8"?>\n<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">\n<plist version="1.0">\n${v(job, '')}\n</plist>\n`;
}

/** The settings → [job]. `exists` is asked for every file a job needs; `knows` for the keeper program; `note` hears what a person should know about them. */
export function jobsOf(c, { home = os.homedir(), exists = fs.existsSync, read = (f) => fs.readFileSync(f, 'utf8'), knows = keeperKnows, note = () => {} } = {}) {
  const at = (p) => String(p).replace(/^~(?=\/|$)/, home), out = [];
  if (JSON.stringify({ ...c, _: 0 }).includes('CHANGE-ME')) stop('the settings still say CHANGE-ME');
  if (!Number.isInteger(c.world) || !exists(path.join(DEVNET, 'worlds', `world-${c.world}.json`))) stop('"world" must be the number of a world in scripts/devnet/worlds/');
  const profile = JSON.parse(fs.readFileSync(path.join(DEVNET, 'worlds', `world-${c.world}.json`), 'utf8'));
  const services = JSON.parse(fs.readFileSync(path.resolve(DEVNET, 'worlds', profile.profile), 'utf8')).services;
  const herald = `http://${services.herald.listen}`, run = at(c.runDir ?? stop('"runDir" is missing')), logs = at(c.logDir ?? stop('"logDir" is missing'));
  const need = (f) => (path.isAbsolute(f) && exists(f) ? f : stop(`not there: ${f}`));
  need(run); need(logs);
  const job = (name, cmd, { files = 8192, unless = [], only = [], wait = [], cwd = run, keep = true, env = {}, more = {} } = {}) => out.push({
    Label: LABEL(c.world, name),
    ProgramArguments: ['/bin/zsh', path.join(HERE, 'mac-job.sh'), name, run, '--files', String(files), ...unless.flatMap((t) => ['--unless', t]), ...only, ...wait.flatMap((u) => ['--wait', u]), '--', ...cmd],
    WorkingDirectory: cwd, EnvironmentVariables: { PATH: PATHS, HOME: home, ...env }, RunAtLoad: true,
    // 0 = it stayed away on purpose (mac-job.sh). ThrottleInterval: at most one start in 30 s
    ...(keep ? { KeepAlive: { SuccessfulExit: false }, ThrottleInterval: 30 } : {}),
    StandardOutPath: path.join(logs, `launchd-w${c.world}-${name}.log`), StandardErrorPath: path.join(logs, `launchd-w${c.world}-${name}.log`), ...more });
  const loop = (n) => need(path.join(run, c.loops?.[n] ?? stop(`"loops" does not name the ${n} loop`)));
  const alive = `${herald}/h/status`;
  job('herald', ['/bin/zsh', loop('herald')], { files: 65536, unless: [path.basename(loop('herald')), `${run}/bin/frontier-herald `] });
  // the keeper's own count of its money goes beside its journal, and the herald gives it on when it is told where. The loop is the person's own file: only read
  const keeper = path.join(run, 'bin/frontier-keeper'), known = knows(keeper);
  if (known.report && !/^[^#\n]*--keeper-health\s/m.test(read(loop('herald')))) note(`the keeper counts the days its money lasts, and nobody hears of it: in ${loop('herald')} the herald needs --keeper-health ${run}/keeper-a/keeper.journal.sqlite.health.json`);
  // (on the public RPC the herald reads less than a keeper with its own writes: the page would fall hours behind. No address goes into the note)
  const host = (f, re) => (exists(f) ? re.exec(read(f))?.[1] ?? null : null), toml = path.join(run, 'keeper-a/keeper.toml');
  const [writes, reads] = [host(toml, /^[ \t]*rpc[ \t]*=[ \t]*\[\s*"https?:\/\/([^/?#"\s]+)/m), host(loop('herald'), /^[^#\n]*--rpc[= ]\s*["']?https?:\/\/([^/?#\s"'\\]+)/m)];
  if (writes && reads && writes !== reads) note(`the herald (${loop('herald')}, --rpc) does not ask the same RPC as the keeper (${toml}, rpc). On the public RPC it cannot follow a keeper that has one of its own, and the page falls hours behind: give both the same`);
  // (the keeper's own loop gives up after five quick deaths. Without the keeper the world stands still, so its job starts that anew, for ever.
  // The keeper from before the repair lies in the same place under the same name: with SOL in its wallets it spends them and does not catch up)
  if (!known.ownReserve) note(`${keeper} is not there or an older keeper, from before the repair: its job starts nothing as long as that is so`);
  job('keeper', ['/bin/zsh', loop('keeper')], { files: 16384, unless: [path.basename(loop('keeper')), `${keeper} `], only: ['--again', '--knows', keeper, KEEPER_WORDS.ownReserve], wait: [NET, alive] });
  job('world-goals', ['/bin/zsh', loop('world-goals')], { unless: [path.basename(loop('world-goals')), `--dir ${run}/world-goals-${c.world}`], wait: [NET, alive] });
  job('gateway', ['/bin/zsh', loop('gateway')], { files: 16384, unless: [path.basename(loop('gateway')), `--port ${services.relay.port} `], wait: [NET, alive] });
  if (c.quickTunnel) job('tunnel', ['/bin/zsh', path.join(HERE, 'mac-tunnel.sh'), run, services.herald.listen.split(':').pop(), LABEL(c.world, 'herald')], { unless: [`--url ${herald}`], wait: [NET, alive] });
  // what the watch must ask about besides the world itself: whatever else is started here
  const asks = [];
  if (c.residents) {
    const src = need(at(c.residents.checkout)), f = need(at(c.residents.config)), program = read(need(path.join(src, 'scripts/devnet/ai-supervisor.mjs')));
    // the owner's own stop (the file HALT) is no failure: the supervisor stays up while the file is there. Once it is gone it ends with this
    // number, and not with 0, which launchd takes for "leave it alone"
    const halt = program.includes('--stay-on-halt=') ? ['--stay-on-halt=75'] : [];
    if (!halt.length) note(`the residents' program in ${c.residents.checkout} is an older one: when you stop the residents with the file HALT it ends, the watch tells you that as an alarm, and to go on you must start its job yourself (launchctl kickstart)`);
    job('residents', [NODE, 'scripts/devnet/ai-supervisor.mjs', '--config', f, ...halt], { unless: [`ai-supervisor.mjs --config ${f}`], wait: [NET, alive, `http://127.0.0.1:${services.relay.port}/`], cwd: src });
    const r = JSON.parse(read(f)); if (r.stateRoot) asks.push(['--supervisor', r.healthSummaryPath ? path.resolve(r.stateRoot, r.healthSummaryPath) : path.join(r.stateRoot, 'supervisor-health.json')]); // (as in ai-supervisor-lib.mjs)
  }
  if (c.mcp) {
    const f = need(at(c.mcp.env)), s = need(path.join(at(c.mcp.checkout), 'workstreams/03-composability/mcp/deploy/devnet/run-devnet-mcp.sh'));
    job('mcp', ['/bin/bash', s, f], { unless: [`run-devnet-mcp.sh ${f}`], wait: [alive], cwd: path.resolve(path.dirname(s), '../..') }); asks.push(['--mcp-env', f, '--mcp-host']);
  }
  if (c.keepAwake) job('awake', ['/usr/bin/caffeinate', '-i', '-s']);
  // the watch looks once every five minutes. After the move it stays off with the rest: it looks at THIS machine's programs, and the server has its own
  if (c.watch) {
    const src = at(c.watch.checkout), s = need(path.join(src, 'scripts/devnet/world-watch-loop.sh')), args = String(c.watch.args ?? '').split(/\s+/).filter(Boolean).map(at);
    for (const [flag, file, other] of asks) if (!args.includes(flag) && !args.includes(other)) args.push(flag, file);
    // (what has no job here is not missed as a program, or no setting would end that alarm. A dead tunnel still shows: the page does not open)
    for (const [part, name, asked] of [[c.residents, 'residents', '--supervisor'], [c.quickTunnel, 'tunnel']]) if (!part && !args.includes(asked) && profile.processes?.some((p) => p.key === name)) args.push('--without', name);
    const cut = args.find((a) => /\s/.test(a)); if (cut) stop(`the watch's options are split at spaces, so this path cannot be one of them: ${cut}`);
    job('watch', ['/bin/zsh', s], { cwd: src, keep: false, env: { WORLD: String(c.world), ONCE: '1', WATCH_ARGS: args.join(' ') }, more: { StartInterval: 300 } });
  }
  return out;
}
