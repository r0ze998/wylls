#!/usr/bin/env node
// A small stand-in for systemd, for rehearse.mjs: `systemctl` on a machine that is one directory (WYLLS_REHEARSAL_ROOT). It reads
// the unit files that install.sh put there and really does what they say: EnvironmentFile, LoadCredential, StateDirectory, every
// ExecStartPre, then ExecStart as a process of its own, and a oneshot's ExecStopPost. Paths of the server are turned into paths under the directory.
// NOT done, and so not proven: users and groups, the hardening lines, Restart=, timers firing, boot. Those need a real server.
// `dies UNIT` is no command of systemd's: the unit's program is killed, and the unit is where Restart= puts it, in the pause before its
// next start. As with systemd, a start in that pause only waits for its end, and a stop ends it.
import { spawn, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseUnit } from '../../unit-lint.mjs';
import { parseEnv } from '../../vps-release.mjs';

const ROOT = process.env.WYLLS_REHEARSAL_ROOT, HERE = path.dirname(fileURLToPath(import.meta.url));
const RUN = path.join(ROOT, '.units'), LOG = path.join(ROOT, '.log');
const rec = (u) => { try { return JSON.parse(fs.readFileSync(path.join(RUN, `${u}.json`), 'utf8')); } catch { return {}; } };
const save = (u, r) => { fs.mkdirSync(RUN, { recursive: true }); fs.writeFileSync(path.join(RUN, `${u}.json`), JSON.stringify(r)); };
const alive = (pid) => { try { process.kill(pid, 0); return !/^Z/.test(spawnSync('ps', ['-o', 'stat=', '-p', String(pid)], { encoding: 'utf8' }).stdout.trim() || 'Z'); } catch { return false; } };
const active = (u) => { const r = rec(u); return r.flag === true || (r.pid > 0 && alive(r.pid)); };
const note = (u, what) => fs.appendFileSync(path.join(ROOT, '.starts.jsonl'), `${JSON.stringify({ at: Date.now(), unit: u, what })}\n`);

/** A server path in any text → its place under ROOT. /etc/wylls files are read through copies whose own paths are turned too. */
function here(text) {
  return String(text).replace(/(?<![\w.\-/])\/(opt\/wylls|usr\/local\/lib\/wylls|etc\/wylls|var\/lib\/wylls|var\/log\/wylls|run\/wylls|run\/credentials)(?=[/\s"',:;]|$)/g, (m, p) => path.join(ROOT, p === 'etc/wylls' ? '.etc' : p))
    .replace(/\/usr\/bin\/systemctl\b/g, fileURLToPath(import.meta.url)).replace(/\/usr\/bin\/journalctl\b|\/bin\/chown\b/g, '/usr/bin/true');
}
function copies() {
  const from = path.join(ROOT, 'etc/wylls'), to = path.join(ROOT, '.etc');
  fs.rmSync(to, { recursive: true, force: true }); fs.mkdirSync(to);
  for (const e of fs.readdirSync(from, { withFileTypes: true })) if (e.isFile()) fs.writeFileSync(path.join(to, e.name), here(fs.readFileSync(path.join(from, e.name), 'utf8')), { mode: 0o600 });
  fs.symlinkSync(path.join(from, 'credentials'), path.join(to, 'credentials'));
}
/** One Exec line → argv, as systemd splits it: quotes, ${VAR} = one word's part, $VAR = as many words as it holds, $$ = $. */
function words(line, env, unit) {
  const out = [];
  for (const [w] of line.matchAll(/(?:[^\s"']+|"[^"]*"|'[^']*')+/g)) {
    if (/^\$[A-Z_][A-Z0-9_]*$/.test(w)) { out.push(...String(env[w.slice(1)] ?? '').split(/\s+/).filter(Boolean)); continue; }
    out.push(w.replace(/["']/g, (q, i, all) => (/^(["']).*\1$/s.test(all) && i > 0 && i < all.length - 1 ? q : '')).replace(/\$\$|\$\{([A-Z_][A-Z0-9_]*)\}/g, (m, k) => (k ? env[k] ?? '' : '$')).replace(/%d/g, `/run/credentials/${unit}`).replace(/%n/g, unit));
  }
  return out.map(here);
}
function pins(argv) { // /usr/bin/sha256sum --check: here, because the list names the server's paths
  for (const l of fs.readFileSync(argv.at(-1), 'utf8').split('\n').filter(Boolean)) {
    const f = here(l.slice(66));
    if (createHash('sha256').update(fs.readFileSync(f)).digest('hex') !== l.slice(0, 64)) { console.error(`${f}: FAILED`); return 1; }
  }
  return 0;
}
/** A oneshot's end stays visible until its next start, as with systemd. */
const ended = (unit, ok) => { save(unit, ok ? { ended: true } : { failed: 'exit-code', ended: true }); return ok ? 0 : 1; };
/** Under the unit's own UMask, as systemd does it: a file that another service must read is only readable when its writer says so. */
function start(unit) { const before = process.umask(); try { return startUnit(unit); } finally { process.umask(before); } }
function startUnit(unit) {
  if (active(unit)) return 0;
  if (rec(unit).waits) { console.error(`${unit} waits for its next start, and this start with it`); return 1; }
  if (!unit.startsWith('wylls-') || unit.endsWith('.timer')) { save(unit, { flag: true }); note(unit, 'flag'); return 0; }
  const file = path.join(ROOT, 'etc/systemd/system', unit);
  if (!fs.existsSync(file)) { console.error(`Unit ${unit} not found.`); return 5; }
  const s = parseUnit(fs.readFileSync(file, 'utf8')).sections.Service;
  copies(); fs.mkdirSync(LOG, { recursive: true });
  const log = fs.openSync(path.join(LOG, `${unit}.log`), 'a'), one = (k) => s[k]?.at(-1);
  let env = {};
  for (const f of s.EnvironmentFile ?? []) { const p = path.join(ROOT, f.replace(/^-/, '')); if (fs.existsSync(p)) env = { ...env, ...parseEnv(fs.readFileSync(p, 'utf8')) }; else if (!f.startsWith('-')) { fs.writeSync(log, `no ${f}\n`); return 1; } }
  for (const c of s.LoadCredential ?? []) {
    const [name, from] = c.split(':'), d = path.join(ROOT, 'run/credentials', unit);
    if (!fs.existsSync(path.join(ROOT, from))) { fs.writeSync(log, `no credential ${from}\n`); return 1; }
    fs.mkdirSync(d, { recursive: true }); fs.rmSync(path.join(d, name), { force: true });
    fs.copyFileSync(path.join(ROOT, from), path.join(d, name)); fs.chmodSync(path.join(d, name), 0o400);
  }
  for (const [k, base] of [['StateDirectory', 'var/lib'], ['LogsDirectory', 'var/log'], ['RuntimeDirectory', 'run']]) for (const d of (s[k] ?? []).flatMap((x) => x.split(' '))) fs.mkdirSync(path.join(ROOT, base, d), { recursive: true });
  const envs = { PATH: process.env.PATH, HOME: ROOT, LANG: 'C', NODE_OPTIONS: process.env.WYLLS_REHEARSAL_NODE_OPTIONS, WYLLS_ROOT: ROOT };
  for (const [k, v] of Object.entries(process.env)) if (k.startsWith('WYLLS_REHEARSAL_')) envs[k] = v;
  for (const [k, v] of Object.entries(env)) envs[k] = here(v);
  if (one('UMask')) process.umask(Number.parseInt(one('UMask'), 8)); // (what the unit starts inherits it)
  const opt = { cwd: here(one('WorkingDirectory') ?? '/var/lib/wylls'), env: envs, stdio: ['ignore', log, log] };
  const cut = (l) => { const m = /^([-+!@:]*)(.*)$/s.exec(l); return [m[1], words(m[2], env, unit)]; };
  /** However a oneshot ends, also when it never came to its ExecStart. */
  const post = () => { for (const l of s.ExecStopPost ?? []) { const [, argv] = cut(l); spawnSync(argv[0], argv.slice(1), opt); } };
  for (const l of s.ExecStartPre ?? []) {
    const [how, argv] = cut(l);
    let code; try { code = argv[0] === '/usr/bin/sha256sum' ? pins(argv) : spawnSync(argv[0], argv.slice(1), opt).status; } catch (e) { fs.writeSync(log, `${e.message}\n`); code = 1; }
    if (code !== 0 && !how.includes('-')) { fs.writeSync(log, `ExecStartPre=${argv[0]} ended with ${code}\n`); note(unit, 'refused'); if (one('Type') !== 'oneshot') return 1; post(); return ended(unit, false); }
  }
  const [, argv] = cut(s.ExecStart.at(-1));
  // the one replaced program: the gateway would derive the paying wallets from its seed, and no key is ever made here
  const gw = argv.findIndex((a) => a.endsWith('/permutation-gateway/src/frontier/server.mjs'));
  if (gw >= 0) argv.splice(gw, 1, path.join(HERE, 'gateway-stand-in.mjs'), argv[gw]);
  if (one('Type') === 'oneshot') {
    const code = spawnSync(argv[0], argv.slice(1), opt).status;
    post(); note(unit, `ended ${code}`); return ended(unit, code === 0 || (s.SuccessExitStatus ?? []).includes(String(code)));
  }
  const c = spawn(argv[0], argv.slice(1), { ...opt, detached: true });
  c.on('error', (e) => { fs.writeSync(log, `${e.message}\n`); });
  if (c.pid) { save(unit, { pid: c.pid }); note(unit, 'started'); }
  c.unref(); return 0;
}
async function stop(unit) {
  const r = rec(unit);
  if (r.pid > 0 && alive(r.pid)) {
    process.kill(r.pid, 'SIGTERM');
    for (let i = 0; i < 100 && alive(r.pid); i++) await new Promise((x) => { setTimeout(x, 100); });
    if (alive(r.pid)) { process.kill(r.pid, 'SIGKILL'); note(unit, 'killed'); }
  }
  if (r.pid || r.flag) note(unit, 'stopped');
  save(unit, {}); return 0;
}
process.on('uncaughtException', (e) => { fs.mkdirSync(LOG, { recursive: true }); fs.appendFileSync(path.join(LOG, 'mini-systemctl.log'), `${process.argv.slice(2).join(' ')}: ${e.stack}\n`); process.exit(1); });
const args = process.argv.slice(2), cmd = args.find((a) => !a.startsWith('-')), units = args.filter((a) => /\.(service|timer)$/.test(a));
let code = 0; const boots = (u) => path.join(ROOT, '.enabled', u); // (what would start at the next boot)
if (cmd === 'enable' || cmd === 'disable') for (const u of units) { fs.mkdirSync(path.dirname(boots(u)), { recursive: true }); if (cmd === 'enable') fs.writeFileSync(boots(u), ''); else fs.rmSync(boots(u), { force: true }); }
if (cmd === 'is-active') { const on = units.every(active); console.log(on ? 'active' : units.some((u) => rec(u).waits) ? 'activating' : 'inactive'); code = on ? 0 : 3; }
else if (cmd === 'is-enabled') { const yes = units.every((u) => fs.existsSync(boots(u))); console.log(yes ? 'enabled' : 'disabled'); code = yes ? 0 : 1; }
else if (cmd === 'show') console.log(units.map((u) => { const have = fs.existsSync(path.join(ROOT, 'etc/systemd/system', u)), on = active(u), r = rec(u); return `Id=${u}\nLoadState=${have ? 'loaded' : 'not-found'}\nActiveState=${on ? 'active' : r.waits ? 'activating' : r.failed ? 'failed' : 'inactive'}\nSubState=${on ? 'running' : r.waits ? 'auto-restart' : r.failed ? 'failed' : 'dead'}\nResult=${r.failed ?? 'success'}\nNRestarts=0\nExecMainExitTimestampMonotonic=${r.ended ? 1 : 0}`; }).join('\n\n'));
else if (cmd === 'start' || (cmd === 'enable' && args.includes('--now'))) for (const u of units) code ||= start(u);
else if (cmd === 'stop' || (cmd === 'disable' && args.includes('--now'))) for (const u of units) code ||= await stop(u);
else if (cmd === 'dies') for (const u of units) { const r = rec(u); if (r.pid > 0 && alive(r.pid)) process.kill(r.pid, 'SIGKILL'); save(u, { waits: true }); note(u, 'died'); }
else if (cmd === 'restart') for (const u of units) { await stop(u); code ||= start(u); }
process.exitCode = code;
