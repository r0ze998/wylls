#!/usr/bin/env node
// vps-release: build, stage, install, check, activate and roll back a WYLLS devnet release on a Linux x86_64 VPS
// (p1-vps-migration-blockers, Phase 1 pillar 3). It scripts docs/frontier/devnet/PRODUCTION-VPS-RUNBOOK.md §4 (build,
// pin), §6 (install), §12 (upgrade, rollback) so the steps are the same every time and can be rehearsed without a VPS.
//
// DEVNET ONLY. No key is read, made or printed; no RPC is called unless `preflight --rpc-genesis` is given (one
// read-only getGenesisHash per configured URL). Nothing is bought, deployed on chain or announced by this file.
// Every command takes --root DIR (default /): all paths below are then under DIR, so a whole install → activate →
// rollback cycle runs in a temp directory (scripts/devnet/test/vps-release.test.mjs does). --dry-run prints what a
// command would do and changes nothing.
//
//   node scripts/devnet/production/vps-release.mjs <command> [options]
//
//   build      (Linux x86_64 only) the two release builds of .github/workflows/linux-release.yml from a clean tree at
//              --commit C → --out DIR/wylls-linux-x86_64-<C>/ {bin/, COMMIT, BUILDINFO, SHA256SUMS}. Refuses another
//              OS / arch, a dirty tree, a HEAD that is not C, another rustc than frontier-node/rust-toolchain.toml.
//   stage      a release directory <root>/opt/wylls/releases/<C>/ {bin/, node/, src/, COMMIT, SHA256SUMS}:
//                --artefact DIR      the unpacked CI artefact / `build` output (its SHA256SUMS and COMMIT are checked)
//                --node-tarball F --node-shasums F   the official node-v20.x-linux-x64 tarball, checked against
//                                    nodejs.org's SHASUMS256.txt (verify that file's GPG signature yourself)
//                --cloudflared F --cloudflared-sha256 HEX   optional (wylls-tunnel.service)
//                --repo DIR --commit C   `git archive C` of SOURCE_PATHS (never the working tree)
//                --skip-npm          do not run `npm ci --ignore-scripts` (rehearsal only: preflight then fails)
//              Every regular file of bin/, node/bin/node and src/ is pinned in SHA256SUMS with its final absolute path
//              (/opt/wylls/releases/<C>/…), the list the units' ExecStartPre= checks (lint rule S3).
//   install    the unit and env templates → <root>/etc/systemd/system/, <root>/etc/wylls/ (--world 3|4 picks the
//              judge unit and env/world4/), alert-send.sh → <root>/usr/local/lib/wylls/. An existing env / credential
//              file is NEVER overwritten; a unit (or alert-send) that differs is first copied to
//              <root>/etc/wylls/backup/<stamp>/. Then `systemctl daemon-reload`. While another release runs, a unit
//              that is that release's own stays: `activate` changes it, together with the programs.
//   preflight  read-only checks of the installed host: units lint, no CHANGE-ME left, world.env = the world's profile,
//              RPC URL rules (https, no credentials, never a mainnet / testnet host; an EMPTY WYLLS_RPC_FALLBACK is
//              "no fallback", a WARN, since the herald of G-16 reads it so), keeper.toml's cluster = "devnet" (G-15:
//              the keeper then refuses every chain but devnet), credential file modes, the current release's sums and
//              x86_64 ELF binaries. A current release from before G-15 / G-16 (its own keeper.toml template has no
//              cluster line) FAILs on the two things its binaries refuse: the cluster key, an empty fallback.
//              Exit 1 on any FAIL.
//                --rpc-genesis       also ask every configured RPC URL its genesis hash (must be devnet's)
//   activate   --release C: verify the release's sums, put its own unit files (and root's two scripts) in the places of
//              the installed ones that differ (the old ones → <root>/etc/wylls/backup/<stamp>/), switch
//              <root>/opt/wylls/current atomically, `systemctl daemon-reload`, then restart the
//              running services one at a time in start order, each must be active again within --wait-s (default 60),
//              and the herald must answer: for that it gets longer, the longer its history is.
//              A unit that does not come back → units and link go back and the restarted units are restarted again
//              (automatic rollback; --no-auto-rollback keeps the failed state for inspection). The keeper is stopped,
//              its journal copied to /var/lib/wylls/keeper/backup/<stamp>-<from>/, then started (a newer keeper's
//              journal may not be readable by an older one).
//   rollback   [--to C]: back to the release before the last activate (or C), its unit files too, restarted the same way. The keeper
//              journal is NOT restored by itself (an old journal forgets what the newer keeper sent): the path of
//              the backup is printed; restoring it is the operator's decision (runbook §12).
//   status     the current and previous release, the releases on disk, the last history lines.
//
//   common:  --root DIR   --dry-run   --world 3|4   --systemctl CMD (default: systemctl when --root is /; under
//            another --root no service command runs unless --systemctl names a stand-in)   --json
//            --port-shift N (only with --root): the rehearsal's services listen N ports higher
//
// Compared (read 2026-12-23, see the runbook §15): Capistrano's releases/ + current symlink + rollback
// (github.com/capistrano/capistrano), Ansible's deploy_helper (same layout, keep_releases; github.com/ansible-collections/
// community.general), systemd-sysupdate A/B versions with boot counting (systemd.io), Nix profile generations
// (atomic link switch, `--rollback`). Taken: the Capistrano layout the runbook already uses + an atomic rename of the
// link (as Nix) + a health gate with automatic rollback (as sysupdate's "good" marking). Not taken: an agent on the
// host (Ansible), a new package format (sysupdate, Nix): this stays one dependency-free Node file run by root.
import { createHash } from 'node:crypto';
import { execFileSync, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { channelOf, holes } from '../alert.mjs';
import { loadWorld, parseArgs as watchArgs, readWallets } from '../world-watch.mjs';
import { nameProblem, servicePort } from './bootstrap/move-lib.mjs';
import { HOST_SCRIPTS, PAGE_DIR, UNIT_DIR, compareFiles, halfStages, keeperKnows, keeperReportFits, leftBehind, listFiles, pageProblems, putFiles, writeWhole } from './release-files.mjs';
import { lintUnit, parseUnit } from './unit-lint.mjs';

export { HOST_SCRIPTS, UNIT_DIR } from './release-files.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
export const REPO = path.resolve(HERE, '../../..');
export const DEVNET_GENESIS = 'EtWTRABZaYq6iMfeYKouRu166VU2xqa1wcaWoxPkrZBG';
/** The release's absolute home on the VPS (the units name it; SHA256SUMS names it). */
export const OPT = '/opt/wylls';
export const ETC = '/etc/wylls';
export const KEEPER_STATE = '/var/lib/wylls/keeper';
/** What the herald has read of the chain (findex/src/archive.rs). */
export const HISTORY = '/var/lib/wylls/herald/data/findex/archive';
/** The Rust binaries the units start (linux-release.yml builds exactly these). */
export const RUST_BINARIES = Object.freeze(['frontier-herald', 'frontier-keeper']);
export const BUILD_COMMANDS = Object.freeze([
  ['cargo', 'build', '--release', '--locked', '-p', 'herald', '--features', 'land-preview,wide-world-experimental,expedition-records-experimental', '--bin', 'frontier-herald'],
  ['cargo', 'build', '--release', '--locked', '-p', 'keeper', '--features', 'playable-lane', '--bin', 'frontier-keeper'],
]);
/** What `git archive` takes for src/ (runbook §4 step 3). */
export const SOURCE_PATHS = Object.freeze(['permutation-gateway', 'permutation-server/web', 'workstreams/03-composability/mcp', 'workstreams/13-citizens',
  'scripts/devnet', 'docs/frontier/devnet']);
/** Where `npm ci --ignore-scripts` runs inside src/. */
export const NPM_DIRS = Object.freeze(['permutation-gateway', 'workstreams/03-composability/mcp']);
/** Files the units execute from src/: each must exist in a staged release. */
export const ENTRY_POINTS = Object.freeze(['permutation-gateway/src/frontier/server.mjs', 'scripts/devnet/production/state-backup.mjs', 'scripts/devnet/production/args-from-env.mjs', 'permutation-gateway/src/frontier/devnet-world-goals.mjs',
  'permutation-gateway/src/frontier/devnet-world4-judges.mjs', 'scripts/devnet/world-watch.mjs', 'scripts/devnet/alert.mjs',
  'scripts/devnet/worlds/world-3.json', 'scripts/devnet/worlds/world-4.json', 'scripts/devnet/ai-supervisor.mjs',
  'scripts/devnet/production/status-view.mjs', 'workstreams/03-composability/mcp/bin/wylls-mcp-public.mjs',
  'workstreams/03-composability/mcp/deploy/devnet/run-devnet-mcp.sh',
  // the page the herald serves (--web) and its devnet test-version notice (owner Q-OPS-1 (a)): the module, its own sheet
  // (loaded by URL, so no import names it) and its English words — a release without them would show no disclaimer
  'permutation-server/web/frontier/index.html', 'permutation-server/web/frontier/devnetnotice.mjs', 'permutation-server/web/frontier/devnetnotice.css',
  'permutation-server/web/lang/en-frontier-live.mjs']);
/** Restart order (runbook §12). The tunnel and the status timer are left running. */
export const RESTART_ORDER = Object.freeze(['wylls-herald.service', 'wylls-keeper.service', 'wylls-world-goals.service', 'wylls-world4-judges.service',
  'wylls-gateway.service', 'wylls-mcp-public.service', 'wylls-ai-supervisor.service']);
export const WORLDS = Object.freeze({
  3: { profile: 'scripts/devnet/devnet-new-world-profile.json', skipUnits: ['wylls-world4-judges.service', 'wylls-backup.service', 'wylls-backup.timer'], envDir: null },
  4: { profile: 'scripts/devnet/devnet-world4-profile.json', skipUnits: ['wylls-world-goals.service'], envDir: 'world4' },
});
/** env template → [target under <root>, mode]. The operator token is generated on the host, never copied. */
export const ENV_TARGETS = Object.freeze({
  'world.env.example': [`${ETC}/world.env`, 0o640], 'herald.env.example': [`${ETC}/herald.env`, 0o640], 'gateway.env.example': [`${ETC}/gateway.env`, 0o640],
  'world-goals.env.example': [`${ETC}/world-goals.env`, 0o640], 'mcp-public.env.example': [`${ETC}/mcp-public.env`, 0o640],
  'ai-supervisor.env.example': [`${ETC}/ai-supervisor.env`, 0o640], 'status.env.example': [`${ETC}/status.env`, 0o640], 'tunnel.env.example': [`${ETC}/tunnel.env`, 0o640], 'backup.env.example': [`${ETC}/backup.env`, 0o640],
  'watch-wallets.json.example': [`${ETC}/watch-wallets.json`, 0o640], 'mcp-shared-ranges.txt.example': [`${ETC}/mcp-shared-ranges.txt`, 0o640],
  'rpc.env.example': [`${ETC}/credentials/rpc.env`, 0o400], 'keeper.toml.example': [`${ETC}/credentials/keeper.toml`, 0o400],
  'alert.env.example': [`${ETC}/credentials/alert.env`, 0o400],
});
const HEX40 = /^[0-9a-f]{40}$/;
const fail = (msg) => { throw Object.assign(new Error(msg), { code: 'VPS_RELEASE' }); };

// ---------- small pure helpers ----------

export { listFiles };

export const sha256File = (p) => createHash('sha256').update(fs.readFileSync(p)).digest('hex');
/** `<root>` + an absolute host path. */
export const under = (root, abs) => path.join(root, abs.replace(/^\/+/, ''));
const stampOf = (now = new Date()) => now.toISOString().replace(/[-:]/g, '').replace(/\.\d+Z$/, 'Z');

/** `sha256sum` text: `<hex>  <path>` lines → [[hex, path]]; throws on a malformed line. */
export function parseSums(text) {
  return String(text).split('\n').filter((l) => l !== '').map((l) => {
    const m = /^([0-9a-f]{64}) [ *](.+)$/.exec(l);
    if (!m) fail(`SHA256SUMS: not a sha256sum line: ${l.slice(0, 80)}`);
    return [m[1], m[2]];
  });
}

/** systemd EnvironmentFile text → {KEY: value} (comments and blank lines skipped; no quotes, no expansion). */
export function parseEnv(text) {
  const out = {};
  for (const l of String(text).split('\n')) {
    const m = /^([A-Za-z_][A-Za-z0-9_]*)=(.*)$/.exec(l);
    if (m && !/^\s*[#;]/.test(l)) out[m[1]] = m[2].trim();
  }
  return out;
}

/** An RPC URL as it may be printed: scheme + host; a path, query or credentials become `/…`. */
export function redactUrl(v) {
  let u;
  try { u = new URL(String(v)); } catch { return '(not a URL)'; }
  return `${u.protocol}//${u.host}${(u.pathname && u.pathname !== '/') || u.search || u.hash || u.username || u.password ? '/…' : ''}`;
}

/** Problems of a devnet RPC URL (empty = fine). Never quotes the URL. */
export function rpcUrlProblems(url) {
  if (/CHANGE-ME/.test(String(url))) return ['still the CHANGE-ME placeholder'];
  let u;
  try { u = new URL(String(url)); } catch { return ['not a URL']; }
  const out = [];
  if (u.protocol !== 'https:') out.push('https only');
  if (u.username || u.password) out.push('no user:pass in the URL');
  if (/mainnet|testnet/.test(u.hostname.toLowerCase())) out.push('its host names another cluster (mainnet / testnet): devnet only');
  return out;
}

/**
 * A top-level string key of keeper.toml (the lines before the first [table]), read as the keeper reads `cluster` /
 * `expected_genesis_hash` (frontier-node/crates/keeper/src/config.rs): trimmed, blank = not set → the value or null.
 */
export function tomlTopString(toml, key) {
  const top = String(toml).split(/^[ \t]*\[\[?[A-Za-z0-9_."' -]+\]\]?[ \t]*(?:#.*)?$/m)[0];
  const m = new RegExp(`^[ \\t]*${key}[ \\t]*=[ \\t]*(?:"([^"]*)"|'([^']*)')`, 'm').exec(top);
  const v = (m?.[1] ?? m?.[2] ?? '').trim();
  return v === '' ? null : v;
}

/**
 * keeper.toml's cluster guard (G-15, fclient::cluster::GenesisGate) as the VPS needs it: devnet and nothing else.
 * `cluster = "devnet"` (or expected_genesis_hash = devnet's hash) makes the keeper stop on any other chain; with
 * neither key it refuses only mainnet-beta, so testnet or a private chain would be served. → { ok, problems }.
 */
export function keeperClusterProblems(toml) {
  const cluster = tomlTopString(toml, 'cluster');
  const hash = tomlTopString(toml, 'expected_genesis_hash');
  const problems = [];
  if (cluster !== null && cluster !== 'devnet') problems.push(`cluster = "${cluster.slice(0, 20)}": devnet only (write cluster = "devnet")`);
  if (hash !== null && hash !== DEVNET_GENESIS) problems.push('expected_genesis_hash is not devnet\'s genesis hash: devnet only');
  if (cluster === null && hash === null) problems.push('no cluster = "devnet" line: without it the keeper refuses only mainnet-beta (testnet or any other chain would be served); add cluster = "devnet" (env/keeper.toml.example)');
  const ok = hash !== null ? 'expected_genesis_hash = devnet\'s: every rpc URL (loopback too) must answer it, or the keeper stops'
    : 'cluster = "devnet": every non-loopback rpc URL must answer devnet\'s genesis hash, or the keeper stops';
  return { ok, problems };
}

/**
 * Is release `relDir` one whose herald / keeper have G-15 / G-16 (the keeper knows `cluster`, the herald reads an empty
 * --rpc-fallback as none)? Read from the release's OWN keeper.toml template: stage takes src/ and the binaries from the
 * same commit, and the template names the cluster since the change that followed those two. → true | false | null
 * (the release has no such file: nothing can be said).
 */
export function releaseKnowsClusterGuard(relDir) {
  let t;
  try { t = fs.readFileSync(path.join(relDir, 'src/scripts/devnet/production/env/keeper.toml.example'), 'utf8'); } catch { return null; }
  return tomlTopString(t, 'cluster') === 'devnet';
}

/** The first bytes of an executable → {kind: 'elf-x86_64' | 'elf-other' | 'mach-o' | 'script' | 'unknown'}. */
export function binaryKind(p) {
  const b = Buffer.alloc(20);
  const fd = fs.openSync(p, 'r');
  try { fs.readSync(fd, b, 0, 20, 0); } finally { fs.closeSync(fd); }
  if (b.subarray(0, 4).equals(Buffer.from([0x7f, 0x45, 0x4c, 0x46]))) return b[4] === 2 && b[5] === 1 && b.readUInt16LE(18) === 62 ? 'elf-x86_64' : 'elf-other';
  if ([0xfeedfacf, 0xfeedface, 0xcafebabe].includes(b.readUInt32LE(0)) || [0xfeedfacf, 0xfeedface, 0xcafebabe].includes(b.readUInt32BE(0))) return 'mach-o';
  if (b.subarray(0, 2).toString('latin1') === '#!') return 'script';
  return 'unknown';
}

// ---------- the run context ----------

/** `o`: parsed options → the context every command takes (log lines collected in ctx.lines). */
export function context(o = {}) {
  const root = path.resolve(o.root ?? '/');
  const lines = [];
  const say = (level, key, detail) => { lines.push({ level, key, detail }); if (!o.quiet && !o.json) console.log(`${level.padEnd(4)} ${key.padEnd(22)} ${detail}`); };
  const realRoot = root === '/';
  const systemctl = o.systemctl ?? (realRoot ? 'systemctl' : null);
  /** Run a service command; → {status, stdout}. Under a rehearsal root without a stand-in nothing runs (status null). */
  const sc = (...args) => {
    if (o.dryRun || !systemctl) { say('PLAN', 'systemctl', `${args.join(' ')}${systemctl ? '' : ' (not run: no systemd under --root)'}`); return { status: null, stdout: '' }; }
    const r = (o.spawn ?? spawnSync)(systemctl, args, { encoding: 'utf8', timeout: Number(o.scTimeoutS ?? 120) * 1000 });
    return { status: r.status, stdout: String(r.stdout ?? '').trim() };
  };
  return { o, root, say, lines, sc, dry: Boolean(o.dryRun), now: o.now ?? (() => new Date()), sleep: o.sleep ?? ((ms) => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms)),
    p: (abs) => under(root, abs) };
}

const releasesDir = (ctx) => ctx.p(`${OPT}/releases`);
const currentLink = (ctx) => ctx.p(`${OPT}/current`);
const historyFile = (ctx) => path.join(releasesDir(ctx), '.history.jsonl');
/** The commit `current` points at, or null. */
export function currentRelease(ctx) {
  try { return path.basename(fs.readlinkSync(currentLink(ctx))); } catch { return null; }
}
export function readHistory(ctx) {
  try { return fs.readFileSync(historyFile(ctx), 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l)); } catch { return []; }
}
function addHistory(ctx, rec) {
  if (ctx.dry) return;
  fs.appendFileSync(historyFile(ctx), JSON.stringify({ at: ctx.now().toISOString(), ...rec }) + '\n');
}

// ---------- sums ----------

/** The files a release pins: bin/*, node/bin/node, src/** (regular files only). Relative to the release dir. */
export function pinnedFiles(relDir) {
  const out = [];
  if (fs.existsSync(path.join(relDir, 'bin'))) out.push(...listFiles(relDir, 'bin'));
  if (fs.existsSync(path.join(relDir, 'node/bin/node'))) out.push('node/bin/node');
  if (fs.existsSync(path.join(relDir, 'src'))) out.push(...listFiles(relDir, 'src'));
  return out;
}

/** Write <relDir>/SHA256SUMS naming the FINAL absolute paths (/opt/wylls/releases/<C>/…) → the number of files. */
export function writeSums(relDir, commit) {
  const files = pinnedFiles(relDir);
  const text = files.map((f) => `${sha256File(path.join(relDir, f))}  ${OPT}/releases/${commit}/${f.split(path.sep).join('/')}`).join('\n') + '\n';
  fs.writeFileSync(path.join(relDir, 'SHA256SUMS'), text, { mode: 0o644 });
  return files.length;
}

/**
 * Check <relDir>/SHA256SUMS against the files (paths mapped back under the rehearsal root) and that no pinned-area file
 * is missing from the list → {files, problems: [..]} (problems name paths, at most 10).
 */
export function verifySums(relDir, commit) {
  const problems = [];
  let sums;
  try { sums = parseSums(fs.readFileSync(path.join(relDir, 'SHA256SUMS'), 'utf8')); } catch (e) { return { files: 0, problems: [e.code === 'ENOENT' ? 'no SHA256SUMS' : e.message] }; }
  const prefix = `${OPT}/releases/${commit}/`;
  const listed = new Set();
  for (const [hex, p] of sums) {
    if (!p.startsWith(prefix) || p.includes('/../')) { problems.push(`a path outside the release: ${p.slice(0, 100)}`); continue; }
    const rel = p.slice(prefix.length);
    listed.add(rel);
    let got = null;
    try { got = sha256File(path.join(relDir, rel)); } catch { /* missing */ }
    if (got !== hex) problems.push(`${got === null ? 'missing' : 'changed'}: ${rel}`);
  }
  for (const f of pinnedFiles(relDir)) if (!listed.has(f.split(path.sep).join('/'))) problems.push(`not pinned: ${f}`);
  return { files: sums.length, problems: problems.slice(0, 10) };
}

// ---------- build ----------

export function build(ctx) {
  const { o, say } = ctx;
  const commit = o.commit;
  if (!HEX40.test(String(commit))) fail('build: --commit needs the full 40-hex commit');
  const repo = path.resolve(o.repo ?? REPO);
  const plat = o.platform ?? `${process.platform}-${process.arch}`;
  const out = path.resolve(o.out ?? path.join(repo, 'dist'), `wylls-linux-x86_64-${commit}`);
  const channel = /channel\s*=\s*"([^"]+)"/.exec(fs.readFileSync(path.join(repo, 'frontier-node/rust-toolchain.toml'), 'utf8'))?.[1];
  const steps = [...BUILD_COMMANDS.map((c) => `(cd frontier-node && ${c.join(' ')})`), `install -m 0755 frontier-node/target/release/{${RUST_BINARIES.join(',')}} ${out}/bin/`,
    `write ${out}/COMMIT, BUILDINFO, SHA256SUMS (relative bin/<name> paths)`];
  if (ctx.dry) { say('PLAN', 'build', `rustc ${channel}, target x86_64-unknown-linux-gnu, commit ${commit}`); for (const s of steps) say('PLAN', 'build', s); return { out, steps }; }
  if (plat !== 'linux-x64') fail(`build: this host is ${plat}; the release is built on Linux x86_64 only (the Mac's binaries are Mach-O arm64). Use the CI workflow linux-release.yml or run this on the VPS; --dry-run prints the steps`);
  const run = (cmd, args, cwd) => execFileSync(cmd, args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'inherit'] });
  if (run('git', ['rev-parse', 'HEAD'], repo).trim() !== commit) fail('build: HEAD is not --commit (check the commit out first)');
  if (run('git', ['status', '--porcelain', '--untracked-files=no'], repo).trim() !== '') fail('build: the tree has uncommitted changes');
  const rustc = run('rustc', ['--version'], path.join(repo, 'frontier-node')).trim();
  if (!rustc.includes(`rustc ${channel}`)) fail(`build: ${rustc}, frontier-node/rust-toolchain.toml pins ${channel}`);
  for (const c of BUILD_COMMANDS) execFileSync(c[0], c.slice(1), { cwd: path.join(repo, 'frontier-node'), stdio: 'inherit' });
  fs.mkdirSync(path.join(out, 'bin'), { recursive: true });
  for (const b of RUST_BINARIES) { fs.copyFileSync(path.join(repo, 'frontier-node/target/release', b), path.join(out, 'bin', b)); fs.chmodSync(path.join(out, 'bin', b), 0o755); }
  fs.writeFileSync(path.join(out, 'COMMIT'), commit + '\n');
  fs.writeFileSync(path.join(out, 'BUILDINFO'), [`commit ${commit}`, 'target x86_64-unknown-linux-gnu', rustc, `host ${os.release()}`, ...BUILD_COMMANDS.map((c) => c.join(' '))].join('\n') + '\n');
  fs.writeFileSync(path.join(out, 'SHA256SUMS'), RUST_BINARIES.map((b) => `${sha256File(path.join(out, 'bin', b))}  bin/${b}`).join('\n') + '\n');
  say('OK', 'build', out);
  return { out, steps };
}

// ---------- stage ----------

/**
 * The relative-import closure of the entry points inside `src` → {files: [relative paths], missing: [...]}. `missing`:
 * an entry or an imported file that is not there, or an import that leaves src/ (a path `git archive` did not take).
 */
export function importClosure(src, entries = ENTRY_POINTS) {
  const seen = new Set();
  const missing = [];
  const walk = (file) => {
    if (seen.has(file)) return;
    seen.add(file);
    if (!/\.(mjs|js)$/.test(file)) return;
    let text;
    try { text = fs.readFileSync(file, 'utf8'); } catch { missing.push(path.relative(src, file)); seen.delete(file); return; }
    for (const m of text.matchAll(/(?:^|[\s;])(?:import|export)\s[^'"`;]*?from\s*['"](\.{1,2}\/[^'"]+)['"]|(?:^|[\s;(=])import\s*\(?\s*['"](\.{1,2}\/[^'"]+)['"]/gm)) {
      const target = path.resolve(path.dirname(file), m[1] ?? m[2]);
      if (!target.startsWith(src + path.sep)) { missing.push(`${path.relative(src, file)} → outside src/: ${m[1] ?? m[2]}`); continue; }
      walk(target);
    }
  };
  for (const e of entries) { const f = path.join(src, e); if (!fs.existsSync(f)) missing.push(e); else walk(f); }
  return { files: [...seen].map((f) => path.relative(src, f)).sort(), missing: [...new Set(missing)] };
}
export const missingImports = (src, entries = ENTRY_POINTS) => importClosure(src, entries).missing;

export const stage = (ctx) => publicModes(() => stageNow(ctx));
function stageNow(ctx) {
  const { o, say } = ctx;
  const commit = o.commit;
  if (!HEX40.test(String(commit))) fail('stage: --commit needs the full 40-hex commit (the release is named by it)');
  const repo = path.resolve(o.repo ?? REPO);
  const rel = path.join(releasesDir(ctx), commit);
  if (fs.existsSync(rel)) fail(`stage: ${OPT}/releases/${commit} exists already (a release is never changed in place; remove it first if it was never activated)`);
  if (!o.artefact) fail('stage: --artefact DIR (the unpacked CI artefact or `build` output) is required');
  const art = path.resolve(o.artefact);
  // 1. the artefact: its own sums and commit
  const artSums = parseSums(fs.readFileSync(path.join(art, 'SHA256SUMS'), 'utf8'));
  for (const b of RUST_BINARIES) {
    const line = artSums.find(([, p]) => p === `bin/${b}`);
    if (!line) fail(`stage: the artefact's SHA256SUMS does not list bin/${b}`);
    if (sha256File(path.join(art, 'bin', b)) !== line[0]) fail(`stage: bin/${b} does not match the artefact's SHA256SUMS`);
  }
  const artCommit = fs.readFileSync(path.join(art, 'COMMIT'), 'utf8').trim();
  if (artCommit !== commit) fail(`stage: the artefact was built from ${artCommit}, not ${commit}`);
  say('OK', 'stage.artefact', `${RUST_BINARIES.join(', ')} match the artefact's SHA256SUMS; COMMIT ${commit.slice(0, 9)}`);
  // 2. node: the tarball against SHASUMS256.txt
  let nodeTar = null;
  if (o.nodeTarball) {
    nodeTar = path.resolve(o.nodeTarball);
    if (!o.nodeShasums) fail('stage: --node-tarball needs --node-shasums (nodejs.org SHASUMS256.txt)');
    const want = parseSums(fs.readFileSync(path.resolve(o.nodeShasums), 'utf8')).find(([, p]) => p === path.basename(nodeTar));
    if (!want) fail(`stage: ${path.basename(nodeTar)} is not listed in --node-shasums`);
    if (sha256File(nodeTar) !== want[0]) fail(`stage: ${path.basename(nodeTar)} does not match --node-shasums`);
    if (!/^node-v20\.\d+\.\d+-linux-x64\.tar\.(xz|gz)$/.test(path.basename(nodeTar)) && !o.anyNode) fail('stage: --node-tarball must be node-v20.x.y-linux-x64.tar.xz (the units run Node 20 on x86_64)');
    say('OK', 'stage.node', `${path.basename(nodeTar)} matches SHASUMS256.txt`);
  } else say('NOTE', 'stage.node', 'no --node-tarball: the release has no node/ (preflight will FAIL until one is staged)');
  // 3. cloudflared
  if (o.cloudflared) {
    if (!/^[0-9a-f]{64}$/.test(String(o.cloudflaredSha256))) fail('stage: --cloudflared needs --cloudflared-sha256 (the sha256 the GitHub release publishes)');
    if (sha256File(path.resolve(o.cloudflared)) !== o.cloudflaredSha256) fail('stage: --cloudflared does not match --cloudflared-sha256');
    say('OK', 'stage.cloudflared', 'matches the given sha256');
  }
  // 4. the source commit
  const git = (args, opt = {}) => execFileSync('git', ['-C', repo, ...args], { encoding: 'utf8', maxBuffer: 1 << 30, ...opt });
  if (git(['rev-parse', '--verify', `${commit}^{commit}`]).trim() !== commit) fail('stage: --commit is not a commit of --repo');
  const paths = o.paths ?? SOURCE_PATHS;
  if (ctx.dry) {
    say('PLAN', 'stage', `${OPT}/releases/${commit}: bin/ (${RUST_BINARIES.join(', ')}${o.cloudflared ? ', cloudflared' : ''}), node/, src/ = git archive ${commit.slice(0, 9)} ${paths.join(' ')}`);
    if (!o.skipNpm) for (const d of NPM_DIRS) say('PLAN', 'stage', `(cd src/${d} && npm ci --ignore-scripts)`);
    say('PLAN', 'stage', 'write COMMIT and SHA256SUMS (every file of bin/, node/bin/node, src/)');
    return { release: rel, dryRun: true };
  }
  // what a run left that was killed while it did this: over 100 MB each time, and nothing else would ever take it away
  for (const f of halfStages(releasesDir(ctx), stages).left) try { fs.rmSync(f, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 }); say('NOTE', 'stage', `${path.basename(f)} is removed: a run that was cut off had left it`); } catch (e) { say('WARN', 'stage', `${path.basename(f)} was left by a run that was cut off, and cannot be removed (${e.code ?? 'error'})`); }
  const tmp = `${rel}.staging-${process.pid}`;
  fs.mkdirSync(path.join(tmp, 'bin'), { recursive: true });
  try {
    for (const b of RUST_BINARIES) { fs.copyFileSync(path.join(art, 'bin', b), path.join(tmp, 'bin', b)); fs.chmodSync(path.join(tmp, 'bin', b), 0o755); }
    if (o.cloudflared) { fs.copyFileSync(path.resolve(o.cloudflared), path.join(tmp, 'bin/cloudflared')); fs.chmodSync(path.join(tmp, 'bin/cloudflared'), 0o755); }
    if (nodeTar) {
      fs.mkdirSync(path.join(tmp, 'node'));
      execFileSync('tar', ['-xf', nodeTar, '-C', path.join(tmp, 'node'), '--strip-components=1'], { stdio: ['ignore', 'ignore', 'inherit'] });
      if (!fs.existsSync(path.join(tmp, 'node/bin/node'))) fail('stage: the node tarball has no bin/node');
    }
    fs.mkdirSync(path.join(tmp, 'src'));
    // (through a file, not a pipe: a run of the tests died once of EPIPE here, tar being gone before all of the input was written)
    const tarFile = path.join(tmp, 'src.tar');
    git(['archive', '--format=tar', `--output=${path.resolve(tarFile)}`, commit, '--', ...paths]);
    execFileSync('tar', ['-xf', tarFile, '-C', path.join(tmp, 'src')], { stdio: ['ignore', 'ignore', 'inherit'] });
    fs.rmSync(tarFile);
    fs.writeFileSync(path.join(tmp, 'src/COMMIT'), commit + '\n');
    fs.writeFileSync(path.join(tmp, 'COMMIT'), commit + '\n');
    const miss = missingImports(path.join(tmp, 'src'), o.entries ?? ENTRY_POINTS);
    if (miss.length) fail(`stage: the archived source is not complete: ${miss.slice(0, 5).join('; ')}`);
    const page = pageProblems(path.join(tmp, 'src', PAGE_DIR));
    if (page.length) fail(`stage: nobody may be shown this page yet: ${page.join('; ')}. Put it right in the repository (${PAGE_DIR}), and make the release from that commit`);
    if (!o.skipNpm) {
      const node = path.join(tmp, 'node/bin/node');
      const npm = path.join(tmp, 'node/bin/npm');
      if (!fs.existsSync(npm)) fail('stage: npm ci needs the staged node (--node-tarball), or pass --skip-npm for a rehearsal');
      for (const d of NPM_DIRS) {
        const dir = path.join(tmp, 'src', d);
        // (rule 2026-12-09) never npm outside a directory that holds its own package.json
        if (!fs.existsSync(path.join(dir, 'package.json')) || !fs.existsSync(path.join(dir, 'package-lock.json'))) fail(`stage: src/${d} has no package.json / package-lock.json`);
        execFileSync(node, [npm, 'ci', '--ignore-scripts', '--no-audit', '--no-fund'], { cwd: dir, stdio: ['ignore', 'ignore', 'inherit'] });
      }
      say('OK', 'stage.npm', `npm ci --ignore-scripts in ${NPM_DIRS.join(', ')}`);
    } else say('NOTE', 'stage.npm', 'skipped (--skip-npm): rehearsal only, the Node services cannot start from this release');
    const n = writeSums(tmp, commit);
    fs.renameSync(tmp, rel);
    say('OK', 'stage', `${OPT}/releases/${commit} staged, ${n} files pinned in SHA256SUMS`);
    return { release: rel, files: n };
  } catch (e) { fs.rmSync(tmp, { recursive: true, force: true }); throw e; }
}

/** Is that number a run of this tool that is at work? (No answer from `ps`: then its directory is left alone.) */
const stages = (pid) => { if (pid === process.pid) return true; const r = spawnSync('ps', ['-o', 'command=', '-p', String(pid)], { encoding: 'utf8' }); return r.status === null || /vps-release/.test(r.stdout); };

/** `fn` under the usual umask, whatever the shell's is: the runbook sets `umask 077` for the tokens, and with it the services' own users could not enter the directories made here. (A secret gets its mode by chmod.) */
function publicModes(fn) { const before = process.umask(0o022); try { return fn(); } finally { process.umask(before); } }

// ---------- install (templates) ----------

export const install = (ctx) => publicModes(() => installNow(ctx));
function installNow(ctx) {
  const { o, say } = ctx;
  const world = WORLDS[o.world ?? 4];
  if (!world) fail('install: --world 3 or 4');
  const prod = path.resolve(o.templates ?? HERE);
  const stamp = stampOf(ctx.now());
  const backupDir = ctx.p(`${ETC}/backup/${stamp}`);
  const done = { units: [], env: [], kept: [], backedUp: [] };
  const mkdir = (abs, mode) => { if (!ctx.dry) { fs.mkdirSync(ctx.p(abs), { recursive: true, mode }); } };
  for (const [d, m] of [[UNIT_DIR, 0o755], [ETC, 0o750], [`${ETC}/credentials`, 0o700], [`${OPT}/releases`, 0o755], ...Object.values(HOST_SCRIPTS).map((t) => [path.dirname(t), 0o755])]) mkdir(d, m);
  // what belongs to the release that runs now (another one than these templates'): the units change with the programs, in `activate`
  const cur = currentRelease(ctx), running = new Set(cur ? compareFiles({ root: ctx.root, prod: prodOf(ctx, cur) })?.same : []);
  /** The repository's file in its place; one that differs is kept in the backup first → false when it was there already. */
  const put = (from, target, mode, key) => {
    const f = path.basename(target);
    const src = fs.readFileSync(path.join(prod, from));
    const dst = ctx.p(target);
    const old = fs.existsSync(dst) ? fs.readFileSync(dst) : null;
    if (old && old.equals(src)) { done.kept.push(f); return false; }
    if (old && running.has(f)) { done.kept.push(f); say('NOTE', key, `${f} stays the one of the release that runs (${cur.slice(0, 9)}): \`activate\` changes it, together with the programs`); return false; }
    if (old) { done.backedUp.push(f); if (!ctx.dry) { fs.mkdirSync(backupDir, { recursive: true }); fs.copyFileSync(dst, path.join(backupDir, f)); } }
    if (!ctx.dry) writeWhole(dst, src, mode);
    say(ctx.dry ? 'PLAN' : 'OK', key, `${f}${old ? ` (the old one → ${ETC}/backup/${stamp}/)` : ''}`);
    return true;
  };
  for (const f of fs.readdirSync(path.join(prod, 'systemd')).filter((x) => /^wylls-.*\.(service|timer)$/.test(x)).sort()) {
    if (world.skipUnits.includes(f)) { say('NOTE', 'install.unit', `${f} not installed for world ${o.world ?? 4}`); continue; }
    if (put(path.join('systemd', f), `${UNIT_DIR}/${f}`, 0o644, 'install.unit')) done.units.push(f);
  }
  for (const [f, target] of Object.entries(HOST_SCRIPTS)) put(f, target, 0o755, 'install.script');
  // a judge unit of the other world left from an earlier install would conflict: say so, never delete
  for (const f of world.skipUnits) if (fs.existsSync(ctx.p(`${UNIT_DIR}/${f}`))) say('WARN', 'install.unit', `${f} is installed from before: disable it (systemctl disable --now ${f}); it is another world's`);
  for (const [tpl, [target, mode]] of Object.entries(ENV_TARGETS)) {
    const worldTpl = world.envDir ? path.join(prod, 'env', world.envDir, tpl) : null;
    const src = worldTpl && fs.existsSync(worldTpl) ? worldTpl : path.join(prod, 'env', tpl);
    const dst = ctx.p(target);
    if (fs.existsSync(dst)) { done.kept.push(target); say('NOTE', 'install.env', `${target} exists: kept as it is (never overwritten)`); continue; }
    if (!ctx.dry) {
      writeWhole(dst, fs.readFileSync(src), mode); // (never half: what is there is kept as filled in)
      // root:wylls, the group of /etc/wylls (runbook §2): the watch opens mcp-public.env and watch-wallets.json itself
      if ((mode & 0o040) && (o.uid ?? process.getuid?.()) === 0) (o.chown ?? fs.chownSync)(dst, 0, fs.statSync(ctx.p(ETC)).gid);
    }
    done.env.push(target);
    say(ctx.dry ? 'PLAN' : 'OK', 'install.env', `${target} (0${mode.toString(8)}) from ${path.relative(prod, src)}: fill the CHANGE-ME lines`);
  }
  say('NOTE', 'install.todo', `generate on the host, never copy through a chat: umask 077; openssl rand -hex 32 > ${ETC}/credentials/gateway-operator.token`);
  say('NOTE', 'install.todo', `users, directories, firewall, cloudflared.yml, journald/logrotate: bootstrap/harden.sh and bootstrap/install.sh do these and the token (by hand: runbook §2, §3, §6)`);
  ctx.sc('daemon-reload');
  return done;
}

// ---------- preflight ----------

export async function preflight(ctx) {
  const { o, say } = ctx;
  const worldNo = o.world ?? 4;
  const world = WORLDS[worldNo];
  if (!world) fail('preflight: --world 3 or 4');
  let fails = 0;
  const bad = (key, detail) => { fails++; say('FAIL', key, detail); };
  const read = (abs) => { try { return fs.readFileSync(ctx.p(abs), 'utf8'); } catch { return null; } };

  // units: the house lint on what is installed
  const unitDir = ctx.p(UNIT_DIR);
  const units = fs.existsSync(unitDir) ? fs.readdirSync(unitDir).filter((f) => /^wylls-.*\.(service|timer)$/.test(f)).sort() : [];
  if (!units.length) bad('units', `no wylls-* unit in ${UNIT_DIR} (run install)`);
  const lint = units.flatMap((f) => lintUnit(f, parseUnit(fs.readFileSync(path.join(unitDir, f), 'utf8'))));
  if (lint.length) for (const p of lint.slice(0, 10)) bad('units.lint', `${p.rule} ${p.msg}`);
  else if (units.length) say('OK', 'units.lint', `${units.length} unit(s) lint clean`);
  const judges = units.filter((f) => f === 'wylls-world-goals.service' || f === 'wylls-world4-judges.service');
  if (judges.length === 2) bad('units.judge', 'both judge units are installed: one world per host (they write the same answer.json)');
  else if (judges.length === 1 && world.skipUnits.includes(judges[0])) bad('units.judge', `${judges[0]} is the other world's judge (this host is checked as world ${worldNo})`);

  // placeholders (file names only, never a value)
  const etc = ctx.p(ETC);
  const etcFiles = fs.existsSync(etc) ? listFiles(etc).filter((f) => !f.startsWith('backup' + path.sep)) : [];
  const left = [...etcFiles.map((f) => [`${ETC}/${f}`, path.join(etc, f)]), ...units.map((f) => [`${UNIT_DIR}/${f}`, path.join(unitDir, f)])]
    .filter(([, p]) => { try { return fs.readFileSync(p, 'utf8').split('\n').some((l) => !/^\s*#/.test(l) && /CHANGE-ME/.test(l)); } catch { return false; } }).map(([n]) => n);
  if (left.length) bad('placeholders', `CHANGE-ME left in: ${left.join(', ')}`);
  else say('OK', 'placeholders', 'no CHANGE-ME outside comments');

  // world.env against the profile of the release (or of this checkout)
  const env = parseEnv(read(`${ETC}/world.env`) ?? '');
  const cur = currentRelease(ctx);
  const relDir = cur ? path.join(releasesDir(ctx), cur) : null;
  const profPath = [relDir && path.join(relDir, 'src', world.profile), path.join(REPO, world.profile)].find((p) => p && fs.existsSync(p));
  const prof = JSON.parse(fs.readFileSync(profPath, 'utf8'));
  const portOf = (v) => /:(\d+)$/.exec(String(v ?? ''))?.[1];
  const want = { WYLLS_CLUSTER: 'devnet', WYLLS_PROGRAM: prof.programId, WYLLS_SEASON: String(prof.operator?.seasonId), HERALD_PORT: portOf(prof.services?.herald?.listen),
    GATEWAY_PORT: String(prof.services?.relay?.port), GATEWAY_PUBLIC_PORT: String(prof.services?.relay?.publicPort), KEEPER_API_PORT: portOf(prof.services?.keeperA?.api) };
  const diff = Object.entries(want).filter(([k, v]) => env[k] !== v).map(([k, v]) => `${k}=${env[k] ?? '(unset)'} (profile: ${v})`);
  if (prof.cluster !== 'devnet') bad('world.env', `the profile's cluster is ${prof.cluster}: devnet only`);
  if (diff.length) bad('world.env', `differs from ${world.profile}: ${diff.join('; ')}`);
  else say('OK', 'world.env', `world ${worldNo}: program ${String(prof.programId).slice(0, 8)}…, season ${want.WYLLS_SEASON}, ports as the profile`);
  if (env.WYLLS_RULESET_HASH && !/^[0-9a-f]{64}$/.test(env.WYLLS_RULESET_HASH)) bad('world.env', 'WYLLS_RULESET_HASH is not 64 hex');
  // the world's first transaction: a herald that starts with an empty store and is not given it begins wherever its RPC's memory begins, and
  // says that it has caught up
  const file = path.join('scripts/devnet/worlds', `world-${worldNo}.json`), { origin } = JSON.parse(fs.readFileSync([relDir && path.join(relDir, 'src', file), path.join(REPO, file)].find((p) => p && fs.existsSync(p)), 'utf8'));
  if (origin && env.HERALD_ORIGIN_ARGS !== `--origin ${origin.signature}`) bad('world.env', `HERALD_ORIGIN_ARGS is not \`--origin\` with the first transaction of world ${worldNo} (${file}): the herald could begin in the middle of the world's history and nobody would be told`);

  // RPC URLs: rpc.env and keeper.toml. Lines name a variable / position and scheme + host only.
  const rpcEnv = parseEnv(read(`${ETC}/credentials/rpc.env`) ?? '');
  const urls = []; // [label, url]
  if (!rpcEnv.WYLLS_RPC_PRIMARY) bad('rpc.env', 'WYLLS_RPC_PRIMARY is not set');
  else urls.push(['rpc.env WYLLS_RPC_PRIMARY', rpcEnv.WYLLS_RPC_PRIMARY]);
  const fbs = String(rpcEnv.WYLLS_RPC_FALLBACK ?? '').split(',').map((s) => s.trim()).filter(Boolean);
  fbs.forEach((u, i) => urls.push([`rpc.env WYLLS_RPC_FALLBACK #${i + 1}`, u]));
  const heraldUnit = units.includes('wylls-herald.service') ? fs.readFileSync(path.join(unitDir, 'wylls-herald.service'), 'utf8') : '';
  // G-16: an empty (blank, comma-only) value is "no fallback" for the herald too, as it always was for the gateway and
  // the world-4 judges. Only a release from BEFORE G-16 still has a herald that refuses the empty value.
  const guard = relDir ? releaseKnowsClusterGuard(relDir) : null;
  if (!fbs.length) {
    if (guard === false && /--rpc-fallback \$\{?WYLLS_RPC_FALLBACK\}?/.test(heraldUnit)) bad('rpc.env', 'WYLLS_RPC_FALLBACK is empty but wylls-herald.service passes --rpc-fallback ${WYLLS_RPC_FALLBACK} and the current release is from before G-16: its frontier-herald refuses an empty value and will not start (activate a newer release, or set a fallback)');
    else say('WARN', 'rpc.env', 'WYLLS_RPC_FALLBACK is empty: no fallback URL configured; the herald, the gateway and the world-4 judges read the primary alone');
  }
  if (fbs.length > 3) bad('rpc.env', `WYLLS_RPC_FALLBACK has ${fbs.length} URLs: the herald takes at most 3`);
  if (new Set([rpcEnv.WYLLS_RPC_PRIMARY, ...fbs]).size !== 1 + fbs.length) bad('rpc.env', 'the same URL is given twice (primary / fallback)');
  const toml = read(`${ETC}/credentials/keeper.toml`);
  if (toml === null) bad('keeper.toml', `${ETC}/credentials/keeper.toml is missing`);
  else {
    const m = /^\s*rpc\s*=\s*\[([^\]]*)\]/m.exec(toml);
    const raw = m ? [...m[1].matchAll(/"([^"]*)"/g)].map((x) => x[1]) : [];
    // G-16: the keeper drops blank entries after rpc[0] (a template whose fallback was left empty); a blank rpc[0] is refused
    const list = raw.map((u, i) => [i, u]).filter(([i, u]) => i === 0 || u.trim() !== '');
    if (!raw.length) bad('keeper.toml', 'no rpc = ["…"] line');
    else if (raw[0].trim() === '') bad('keeper.toml', 'rpc[0] is blank: the keeper has no chain without its primary');
    list.filter(([, u]) => u.trim() !== '').forEach(([i, u]) => urls.push([`keeper.toml rpc[${i}]`, u]));
    // On the public RPC the herald reads less than a keeper with its own writes. (Only the hosts: a key stands in the address or in a file of its own)
    const host = (u) => { try { return new URL(u).host; } catch { return null; } }, [writes, reads] = [host(raw[0]), host(rpcEnv.WYLLS_RPC_PRIMARY)];
    if (writes && reads && writes !== reads) {
      if (reads === 'api.devnet.solana.com') bad('keeper.toml', 'rpc[0] is an RPC of its own, but the herald reads the public one (rpc.env WYLLS_RPC_PRIMARY): it cannot follow such a keeper, and the page falls hours behind. Give both the same address');
      else say('WARN', 'keeper.toml', 'rpc[0] is with another provider than WYLLS_RPC_PRIMARY in rpc.env, which the herald reads: whichever is slower falls behind the other. Meant so? If not, give both the same address');
    }
    if (list.length < raw.length && guard === false) bad('keeper.toml', 'rpc has a blank fallback entry and the current release is from before G-16: its frontier-keeper does not drop it (remove the entry, or activate a newer release)');
    if (list.length === 1) say('WARN', 'keeper.toml', `rpc has one URL${raw.length > 1 ? ' (blank entries are dropped)' : ''}: the keeper runs without a fallback`);
    // G-15: devnet named in keeper.toml itself, so the keeper refuses every other chain (not only mainnet-beta)
    const kc = keeperClusterProblems(toml);
    for (const p of kc.problems) bad('keeper.cluster', p);
    if (!kc.problems.length) {
      if (guard === false) bad('keeper.cluster', 'keeper.toml names the cluster but the current release is from before G-15: its frontier-keeper refuses `cluster` / `expected_genesis_hash` as an unknown key and will not start (activate a newer release first)');
      else say('OK', 'keeper.cluster', kc.ok);
    }
    const fit = relDir && keeperReportFits(toml, keeperKnows(path.join(relDir, 'bin/frontier-keeper')));
    if (fit) (fit.level === 'FAIL' ? bad : (k, d) => say('WARN', k, d))('keeper.report', fit.why);
    const prog = /^\s*program\s*=\s*"([^"]*)"/m.exec(toml)?.[1];
    const season = /^\s*season\s*=\s*(\d+)/m.exec(toml)?.[1];
    if (prog !== prof.programId || season !== want.WYLLS_SEASON) bad('keeper.toml', `program / season are not world ${worldNo}'s (profile: ${String(prof.programId).slice(0, 8)}…, season ${want.WYLLS_SEASON})`);
  }
  let rpcBad = 0;
  for (const [label, u] of urls) { const p = rpcUrlProblems(u); if (p.length) { rpcBad++; bad('rpc.url', `${label}: ${p.join('; ')}`); } }
  if (urls.length && !rpcBad) say('OK', 'rpc.url', `${urls.length} URL(s): https, no credentials in the URL, no mainnet / testnet host (${[...new Set(urls.map(([, u]) => redactUrl(u)))].join(', ')})`);
  if (o.rpcGenesis && !rpcBad) {
    const f = o.fetch ?? globalThis.fetch;
    for (const [label, u] of urls.filter(([, u], i, a) => a.findIndex(([, v]) => v === u) === i)) {
      let g = null; let why = '';
      try {
        const r = await f(u, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'getGenesisHash', params: [] }), redirect: 'manual', signal: AbortSignal.timeout(15_000) });
        if (!r.ok) why = `HTTP ${r.status}`; else g = (await r.json())?.result ?? null;
      } catch (e) { why = e?.name === 'TimeoutError' ? 'timeout' : 'unreachable'; }
      if (g === DEVNET_GENESIS) say('OK', 'rpc.genesis', `${label}: devnet`);
      else bad('rpc.genesis', `${label}: ${g ? 'its genesis hash is NOT devnet (another cluster): never start a service with it' : `could not be asked (${why})`}`);
    }
  } else if (!o.rpcGenesis) say('NOTE', 'rpc.genesis', 'not asked (pass --rpc-genesis on the VPS: one read-only getGenesisHash per URL)');

  // credential files: owner-only
  const credDir = ctx.p(`${ETC}/credentials`);
  const creds = fs.existsSync(credDir) ? listFiles(credDir) : [];
  const loose = creds.filter((f) => (fs.statSync(path.join(credDir, f)).mode & 0o077) !== 0);
  if (loose.length) bad('credentials.mode', `readable by group / others: ${loose.map((f) => `${ETC}/credentials/${f}`).join(', ')} (chmod 0400)`);
  else if (creds.length) say('OK', 'credentials.mode', `${creds.length} file(s), owner-only`);
  for (const need of ['keeper.token', 'keeper.seed', 'relay-master.seed', 'gateway-operator.token']) if (!creds.includes(need)) say('WARN', 'credentials', `${ETC}/credentials/${need} is not there yet (cut-over step, runbook §11)`);

  // would anybody be told? (the channel is the operator's choice, Q-OPS-5: never a FAIL)
  try {
    const env = parseEnv(read(`${ETC}/credentials/alert.env`) ?? ''), { format } = channelOf(env);
    for (const h of holes(env)) say('WARN', h.key, `${ETC}/credentials/alert.env: ${h.text}`);
    if (format !== 'none') say('OK', 'alert', `channel: ${format} (prove it: scripts/devnet/alert.mjs --test --env-file ${ETC}/credentials/alert.env)`);
  } catch (e) { bad('alert', `${ETC}/credentials/alert.env: ${e.message}`); } // (never the address itself)
  // and is it THIS world that is watched? (a watch on world 3 is how world 4's freeze of 2026-12-21 went unseen)
  const statusEnv = parseEnv(read(`${ETC}/status.env`) ?? '');
  let watched = null;
  if (!statusEnv.WATCH_EXTRA_ARGS) bad('watch', `WATCH_EXTRA_ARGS is not set in ${ETC}/status.env${statusEnv.HEALTH_EXTRA_ARGS ? ': HEALTH_EXTRA_ARGS is of the older health.mjs and no longer read' : ''}: the watch would not start (copy the line from env/${world.envDir ? `${world.envDir}/` : ''}status.env.example)`);
  else try {
    const w = watchArgs([...statusEnv.WATCH_EXTRA_ARGS.split(/\s+/), '--state', 'given-by-the-unit']);
    if (String(w.world) !== String(worldNo)) bad('watch', `${ETC}/status.env watches world ${w.world}, this host is world ${worldNo}`);
    else say('OK', 'watch', `watches world ${worldNo}`);
    watched = w.publicHost;
  } catch (e) { bad('watch', `${ETC}/status.env WATCH_EXTRA_ARGS: ${e.message}`); }
  // the name that the world opens under is its own for good (nameProblem says why); whoever else gives it must give the same one
  const page = parseEnv(read(`${ETC}/mcp-public.env`) ?? '').WYLLS_MCP_PUBLIC_WORLD_URL, hostOf = (u) => { try { return new URL(u).hostname; } catch { return u; } };
  const given = String(parseEnv(read(`${ETC}/herald.env`) ?? '').HERALD_PUBLIC_HOST ?? '').toLowerCase().split(',').map((h) => h.trim()).filter(Boolean), filled = (h) => !/change-me/i.test(h), served = given.filter(filled);
  const named = [...served.map((h) => ['herald.env HERALD_PUBLIC_HOST', h]), ...(watched ? [['status.env --public-host', watched]] : []), ...(page ? [['mcp-public.env WYLLS_MCP_PUBLIC_WORLD_URL', hostOf(page)]] : [])].filter(([, h]) => filled(h));
  const misnamed = named.map(([where, h]) => [where, nameProblem(h, worldNo) || (!served.length || served.includes(h) ? '' : `${h} is not a name that the herald answers to (herald.env HERALD_PUBLIC_HOST)`)]).filter(([, why]) => why);
  if (!given.length) bad('names', `${ETC}/herald.env HERALD_PUBLIC_HOST is empty: the herald does not start without the name that the world opens under`);
  for (const [where, why] of misnamed) bad('names', `${ETC}/${where}: ${why}`);
  if (served.length && !misnamed.length) say('OK', 'names', `the world opens as ${served.join(', ')}`);
  const purseKeys = loadWorld(worldNo).funds.map((f) => f.key), listed = read(`${ETC}/watch-wallets.json`);
  let purses = null;
  if (listed !== null) try { purses = readWallets(listed, purseKeys); } catch (e) { bad('alert.wallets', `${ETC}/watch-wallets.json: ${e.message}`); }
  const unlisted = purseKeys.filter((k) => !purses?.[k]?.length);
  if (unlisted.length) say('WARN', 'alert.wallets', `${ETC}/watch-wallets.json lists no address for: ${unlisted.join(', ')} (nobody is told when that purse runs dry)`);
  const strange = relDir ? compareFiles({ root: ctx.root, prod: prodOf(ctx, cur) })?.other.map((x) => x.name).filter((x) => /\.(service|timer)$/.test(x)) ?? [] : [];
  if (strange.length) say('WARN', 'units.release', `not the current release's own: ${strange.join(', ')} (changed by hand, or an activate was cut off): its programs may not fit them; run install from that release`);
  for (const [f, target] of Object.entries(HOST_SCRIPTS)) {
    const want = fs.readFileSync(relDir && fs.existsSync(path.join(relDir, 'src/scripts/devnet/production', f)) ? path.join(relDir, 'src/scripts/devnet/production', f) : path.join(HERE, f), 'utf8');
    if (read(target) !== want) say('WARN', 'alert.script', `${target} is missing or not the release's: a release that fails its pin check could not raise its alert (run install)`);
    else for (const p of [path.dirname(target), target]) { const mode = fs.statSync(ctx.p(p)).mode & 0o777; if ((mode & 0o005) !== 0o005) say('WARN', 'alert.script', `${path.basename(target)} cannot be run by wylls-status (${p} is 0${mode.toString(8)}): chmod 0755 it`); }
  }

  // the release
  if (!cur) bad('release', `${OPT}/current does not exist (stage + activate a release)`);
  else {
    const v = verifySums(relDir, cur);
    if (v.problems.length) bad('release.sums', `${cur.slice(0, 9)}: ${v.problems.join('; ')}`);
    else say('OK', 'release.sums', `${cur.slice(0, 9)}: ${v.files} files match SHA256SUMS`);
    const needBins = [...RUST_BINARIES.map((b) => `bin/${b}`), 'node/bin/node', ...(units.includes('wylls-tunnel.service') ? ['bin/cloudflared'] : [])];
    for (const b of needBins) {
      const p = path.join(relDir, b);
      if (!fs.existsSync(p)) { bad('release.binary', `${b} is missing`); continue; }
      const kind = binaryKind(p);
      if (kind !== 'elf-x86_64' && !o.anyArch) bad('release.binary', `${b} is ${kind}, not an x86_64 Linux ELF${kind === 'mach-o' ? ' (a Mac binary does not run on the VPS)' : ''}`);
      else if ((fs.statSync(p).mode & 0o111) === 0) bad('release.binary', `${b} is not executable`);
    }
    for (const d of NPM_DIRS) if (!fs.existsSync(path.join(relDir, 'src', d, 'node_modules'))) bad('release.npm', `src/${d}/node_modules is missing (staged with --skip-npm?)`);
    const miss = ENTRY_POINTS.filter((e) => !fs.existsSync(path.join(relDir, 'src', e)));
    if (miss.length) bad('release.src', `missing: ${miss.join(', ')}`);
    for (const p of pageProblems(path.join(relDir, 'src', PAGE_DIR))) bad('release.page', `${p}. Make a release from a commit in which that is right`);
  }
  say(fails ? 'FAIL' : 'OK', 'preflight', fails ? `${fails} problem(s): do not start the services` : 'ready');
  return { ok: fails === 0, fails };
}

// ---------- activate / rollback ----------

const prodOf = (ctx, commit) => path.join(releasesDir(ctx), commit, 'src/scripts/devnet/production');

/**
 * What of the installed units and root's scripts is not `commit`'s own, and must become it together with the programs. Says what a person
 * must know: files that only one side has are left alone, and a changed tunnel is not restarted.
 */
function filesFor(ctx, commit) {
  const { say } = ctx, short = commit.slice(0, 9), c = compareFiles({ root: ctx.root, prod: prodOf(ctx, commit) });
  if (!c) { say('NOTE', 'units', `${short} has no unit files of its own: the installed ones stay`); return []; }
  if (!c.same.length && !c.other.length) return []; // (nothing is installed yet: `install`)
  for (const n of c.here) say('NOTE', 'units', `${n} stays installed, but ${short} does not have it: what it starts may be missing there (switch it off until a release has it again: systemctl disable --now ${n})`);
  for (const n of c.there.filter((x) => !WORLDS[ctx.o.world ?? 4].skipUnits.includes(x))) say('NOTE', 'units', `${short} has ${n}, which is not installed here: \`install\` from that release puts it there`);
  if (c.other.some((x) => x.name === 'wylls-tunnel.service')) say('NOTE', 'units', 'wylls-tunnel.service changes too but is not restarted, it would cut the players off for a moment: systemctl try-restart wylls-tunnel.service when it suits (one that is switched off stays off: the door stays closed)');
  if (ctx.dry) for (const x of c.other) say('PLAN', 'units', `${x.name}: ${short}'s own (the old one → ${ETC}/backup/)`);
  return c.other;
}
/** Those files, then the link, then systemd reads them again → undo(): the files as they were (the link is the caller's). Until its reload systemd goes by the old ones: cut off before the link moves, nothing has changed for the services, and the same command again does it all. */
function changeRelease(ctx, commit, other) {
  const backup = `${ETC}/backup/${stampOf(ctx.now())}`, undo = publicModes(() => putFiles(other, { root: ctx.root, backup: ctx.p(backup) }));
  for (const x of other) ctx.say('OK', 'units', `${x.name} is ${commit.slice(0, 9)}'s own now (the old one → ${backup}/)`);
  try { switchLink(ctx, commit); } catch (e) { undo(); throw e; }
  // (also when this run had nothing to replace: one before it may have put the files and been cut off here)
  ctx.sc('daemon-reload');
  return undo;
}

/** keeper.toml stays when the release changes. A line that `commit`'s keeper does not know would keep it from starting: said before anything is changed. */
function keeperFits(ctx, commit) {
  let toml; try { toml = fs.readFileSync(ctx.p(`${ETC}/credentials/keeper.toml`), 'utf8'); } catch (e) { if (['ENOENT', 'EACCES'].includes(e.code)) return; throw e; }
  const fit = keeperReportFits(toml, keeperKnows(path.join(releasesDir(ctx), commit, 'bin/frontier-keeper')));
  if (fit?.level === 'FAIL') fail(`${commit.slice(0, 9)}: ${fit.why} (${ETC}/credentials/keeper.toml). Nothing was changed`);
  if (fit) ctx.say('WARN', 'keeper.report', fit.why);
}

/** Point <root>/opt/wylls/current at releases/<commit> atomically (a new link renamed over the old one). */
export function switchLink(ctx, commit) {
  const link = currentLink(ctx);
  const tmp = `${link}.new`;
  fs.rmSync(tmp, { force: true });
  fs.symlinkSync(path.join('releases', commit), tmp);
  fs.renameSync(tmp, link);
}

const HERALD = 'wylls-herald.service';
/**
 * How long the herald may take to its first answer (s). As a rule it goes on from where it stopped and answers at once (0.1 s). One that cannot, on its first start
 * with a history that was brought along or under a release that does not take the old state, goes through its whole store before it opens its port:
 * 17 to 29 s for World 4's first 7,085 transactions on a busy Mac, 2026-12-27. More than four times that is waited for.
 */
export function heraldPatience(ctx) { let n = 0; try { n = JSON.parse(fs.readFileSync(ctx.p(`${HISTORY}/manifest.json`), 'utf8')).next_seq; } catch { /* an empty one */ } return 60 + Math.ceil(n / 100); }

/** Does the herald that was just started answer? Asked for `waitS` seconds at most, and no longer than it runs. (A host without a HERALD_PORT: nothing to ask.) */
function heraldAnswers(ctx, waitS) {
  let port; try { port = parseEnv(fs.readFileSync(ctx.p(`${ETC}/world.env`), 'utf8')).HERALD_PORT; } catch { /* no settings */ }
  if (!port) return true;
  const url = `http://127.0.0.1:${servicePort(Number(port), { real: ctx.root === '/', portShift: ctx.o.portShift })}/h/status`;
  const ask = `fetch('${url}', { signal: AbortSignal.timeout(5000) }).then((r) => process.exit(r.ok ? 0 : 1), () => process.exit(1))`;
  for (let t = 0, n = 0; t <= waitS; n += 1) {
    const began = ctx.now(); if ((ctx.o.spawn ?? spawnSync)(process.execPath, ['-e', ask]).status === 0) return true;
    t += 2 + Math.floor((ctx.now() - began) / 1000); // (the pause below, and the question itself: one that is taken and never answered lasts 5 s)
    if (ctx.sc('is-active', HERALD).status !== 0) return false;
    if (!n) ctx.say('NOTE', 'restart', `${HERALD} does not answer yet. One that cannot go on from where it stopped goes through its whole history before it answers (${waitS} s at most)`);
    ctx.sleep(2000);
  }
  return false;
}

/**
 * Restart the running units of RESTART_ORDER one at a time (and one that died and waits for systemd's next start: it is meant to run) → {restarted: [...], failed: unit | null, journalBackup}.
 * `must`: units to bring up even when they are not running now (a rollback: the units the failed upgrade restarted,
 * one of which is dead; `reset-failed` first: an older unit may have hit its start limit).
 */
function restartAll(ctx, { from, backupJournal, must = [] }) {
  const { o, say, sc } = ctx;
  const restarted = [];
  let journalBackup = null;
  for (const u of RESTART_ORDER) {
    const waitS = Number(o.waitS ?? (u === HERALD ? heraldPatience(ctx) : 60)), active = sc('is-active', u);
    if (active.status === null) { say('PLAN', 'restart', `${u}: restart if active, then wait until active (≤ ${waitS} s)`); continue; }
    // (no service gives up, and its pause may be 5 minutes: left alone it would start on this release unseen, the keeper on the only copy of its journal)
    const waits = active.stdout === 'activating';
    if (waits) say('NOTE', 'restart', `${u} had died and waited for its next start`);
    if (active.status !== 0 && !waits && !must.includes(u)) { const died = active.stdout === 'failed'; say(died ? 'WARN' : 'NOTE', 'restart', `${u} is not running (${active.stdout || 'inactive'}): left alone${died ? `. Nobody stopped it, it died: systemctl reset-failed ${u} && systemctl start ${u}` : ''}`); continue; }
    if (active.status !== 0) sc('reset-failed', u);
    if (u === 'wylls-keeper.service' && backupJournal) {
      sc('stop', u);
      journalBackup = backupKeeperJournal(ctx, from);
      sc('start', u);
    } else sc('restart', u);
    restarted.push(u);
    let ok = false;
    for (let t = 0; t <= waitS; t += 2) {
      if (sc('is-active', u).status === 0) { ok = true; break; }
      ctx.sleep(2000);
    }
    // a unit that is "active" for a moment and then dies: look once more after the settle time
    if (ok) { ctx.sleep(Number(o.settleMs ?? 3000)); ok = sc('is-active', u).status === 0; }
    // (the MCP server ends when it starts before the herald answers: a release that is all right would be taken back, and the one before it would fail in the same way)
    if (ok && u === HERALD) ok = heraldAnswers(ctx, waitS);
    if (!ok) { say('FAIL', 'restart', `${u} did not come back within ${waitS} s (journalctl -u ${u} -n 200)`); return { restarted, failed: u, journalBackup }; }
    say('OK', 'restart', `${u} active`);
  }
  return { restarted, failed: null, journalBackup };
}

/** Copy the stopped keeper's journal files to <keeper state>/backup/<stamp>-<from>/ → the absolute host path, or null. */
function backupKeeperJournal(ctx, from) {
  const dir = ctx.p(KEEPER_STATE);
  let files = [];
  try { files = fs.readdirSync(dir).filter((f) => /^keeper\.journal\.sqlite(-wal|-shm)?$/.test(f)); } catch { /* no state yet */ }
  if (!files.length) { ctx.say('NOTE', 'keeper.journal', 'no journal to back up'); return null; }
  const abs = `${KEEPER_STATE}/backup/${stampOf(ctx.now())}-${String(from ?? 'none').slice(0, 12)}`;
  fs.mkdirSync(ctx.p(abs), { recursive: true, mode: 0o700 });
  for (const f of files) fs.copyFileSync(path.join(dir, f), path.join(ctx.p(abs), f));
  ctx.say('OK', 'keeper.journal', `backed up (keeper stopped) → ${abs}`);
  return abs;
}

export function activate(ctx) {
  const { o, say } = ctx;
  const commit = o.release;
  if (!HEX40.test(String(commit))) fail('activate: --release needs the full 40-hex commit of a staged release');
  const rel = path.join(releasesDir(ctx), commit);
  if (!fs.existsSync(rel)) fail(`activate: ${OPT}/releases/${commit} is not staged`);
  const v = verifySums(rel, commit);
  if (v.problems.length) fail(`activate: the release does not match its SHA256SUMS (${v.problems.join('; ')}): not activated`);
  say('OK', 'activate.sums', `${v.files} files match SHA256SUMS`);
  const from = currentRelease(ctx);
  if (from === commit) { say('NOTE', 'activate', `${commit.slice(0, 9)} is the current release already: nothing switched, nothing restarted (was an activate cut off after the switch? \`rollback\`, then activate again)`); return { from, to: commit, switched: false, rolledBack: false }; }
  keeperFits(ctx, commit);
  const other = filesFor(ctx, commit);
  if (ctx.dry) {
    say('PLAN', 'activate', `${OPT}/current: ${from ? from.slice(0, 9) : '(none)'} → ${commit.slice(0, 9)} (ln -sfn + rename), then restart in order: ${RESTART_ORDER.join(' → ')}`);
    return { from, to: commit, switched: false, dryRun: true };
  }
  const undo = changeRelease(ctx, commit, other);
  addHistory(ctx, { action: 'activate', from, to: commit });
  say('OK', 'activate', `${OPT}/current → releases/${commit}${from ? ` (was ${from.slice(0, 9)})` : ''}`);
  const r = restartAll(ctx, { from, backupJournal: !o.noJournalBackup });
  if (r.failed && from && !o.noAutoRollback) {
    say('WARN', 'activate', `${r.failed} failed on ${commit.slice(0, 9)}: rolling back to ${from.slice(0, 9)}`);
    switchLink(ctx, from);
    let list = other.map((x) => x.name).join(', ');
    try {
      undo(); if (other.length) say('OK', 'units', `as they were: ${list}`);
      const rest = leftBehind({ root: ctx.root, failed: prodOf(ctx, commit), back: prodOf(ctx, from) }); list = rest.map((x) => x.name).join(', ');
      publicModes(() => putFiles(rest, { root: ctx.root, backup: ctx.p(`${ETC}/backup/${stampOf(ctx.now())}`) }));
      if (rest.length) say('OK', 'units', `${from.slice(0, 9)}'s own again: ${list} (an earlier activate, cut off, had put them)`);
    } catch (e) { say('FAIL', 'units', `could not be put back (${e.code ?? e.message}): ${list}. The old ones are in ${ETC}/backup/, the newest directory`); }
    ctx.sc('daemon-reload');
    addHistory(ctx, { action: 'auto-rollback', from: commit, to: from, failed: r.failed, journalBackup: r.journalBackup });
    const back = restartAll(ctx, { from: commit, backupJournal: false, must: r.restarted });
    if (r.journalBackup) say('NOTE', 'keeper.journal', `the pre-upgrade journal is at ${r.journalBackup}; it was NOT restored (restoring forgets what the newer keeper sent: runbook §12)`);
    say(back.failed ? 'FAIL' : 'OK', 'rollback', back.failed ? `${back.failed} did not come back on the old release either: needs a person` : `back on ${from.slice(0, 9)}`);
    return { from, to: commit, switched: false, rolledBack: true, failed: r.failed, rollbackFailed: back.failed, journalBackup: r.journalBackup };
  }
  if (r.failed) { addHistory(ctx, { action: 'activate-failed', release: commit, failed: r.failed }); return { from, to: commit, switched: true, rolledBack: false, failed: r.failed, journalBackup: r.journalBackup }; }
  if (r.journalBackup) addHistory(ctx, { action: 'journal-backup', release: commit, journalBackup: r.journalBackup });
  return { from, to: commit, switched: true, rolledBack: false, failed: null, restarted: r.restarted, journalBackup: r.journalBackup };
}

export function rollback(ctx) {
  const { o, say } = ctx;
  const cur = currentRelease(ctx);
  const hist = readHistory(ctx);
  const last = [...hist].reverse().find((h) => h.action === 'activate' && h.to === cur && h.from);
  const to = o.to ?? last?.from ?? null;
  if (!to) fail('rollback: no earlier release in the history (pass --to COMMIT)');
  if (!HEX40.test(String(to))) fail('rollback: --to needs the full 40-hex commit');
  if (to === cur) fail('rollback: that is the current release');
  const rel = path.join(releasesDir(ctx), to);
  if (!fs.existsSync(rel)) fail(`rollback: ${OPT}/releases/${to} is not on disk any more`);
  const v = verifySums(rel, to);
  if (v.problems.length) fail(`rollback: the old release does not match its SHA256SUMS (${v.problems.join('; ')})`);
  keeperFits(ctx, to);
  const other = filesFor(ctx, to);
  if (ctx.dry) { say('PLAN', 'rollback', `${OPT}/current: ${cur ? cur.slice(0, 9) : '(none)'} → ${to.slice(0, 9)}, then restart in order`); return { from: cur, to, dryRun: true }; }
  changeRelease(ctx, to, other);
  addHistory(ctx, { action: 'rollback', from: cur, to });
  say('OK', 'rollback', `${OPT}/current → releases/${to}${cur ? ` (was ${cur.slice(0, 9)})` : ''}`);
  // a unit the failed activate left dead (--no-auto-rollback) is brought up again on the old release
  const lastFail = [...hist].reverse().find((h) => h.action === 'activate-failed' && h.release === cur);
  const r = restartAll(ctx, { from: cur, backupJournal: false, must: lastFail ? [lastFail.failed] : [] });
  const jb = [...hist].reverse().find((h) => h.journalBackup)?.journalBackup;
  if (jb) say('NOTE', 'keeper.journal', `a journal backup from before the upgrade is at ${jb}; it is NOT restored by this tool (runbook §12: restore only if the old keeper cannot read the journal, and say so in the report)`);
  return { from: cur, to, failed: r.failed, restarted: r.restarted };
}

export function status(ctx) {
  const cur = currentRelease(ctx);
  const hist = readHistory(ctx);
  let releases = [];
  try { releases = fs.readdirSync(releasesDir(ctx)).filter((d) => HEX40.test(d)).sort(); } catch { /* none */ }
  const prev = [...hist].reverse().find((h) => h.action === 'activate' && h.to === cur)?.from ?? null;
  ctx.say('OK', 'status', `current ${cur ?? '(none)'}; previous ${prev ?? '(none)'}; ${releases.length} release(s) on disk`);
  for (const h of hist.slice(-5)) ctx.say('NOTE', 'history', `${h.at} ${h.action} ${h.from ? h.from.slice(0, 9) + ' → ' : ''}${(h.to ?? h.release ?? '').slice(0, 9)}${h.failed ? ` (failed: ${h.failed})` : ''}`);
  return { current: cur, previous: prev, releases, history: hist };
}

// ---------- CLI ----------

const FLAGS = { '--root': 'root', '--world': 'world', '--systemctl': 'systemctl', '--commit': 'commit', '--release': 'release', '--to': 'to', '--repo': 'repo', '--out': 'out',
  '--artefact': 'artefact', '--node-tarball': 'nodeTarball', '--node-shasums': 'nodeShasums', '--cloudflared': 'cloudflared', '--cloudflared-sha256': 'cloudflaredSha256',
  '--wait-s': 'waitS', '--port-shift': 'portShift', '--templates': 'templates' };
const BOOLS = { '--dry-run': 'dryRun', '--json': 'json', '--skip-npm': 'skipNpm', '--rpc-genesis': 'rpcGenesis', '--no-auto-rollback': 'noAutoRollback',
  '--no-journal-backup': 'noJournalBackup', '--any-arch': 'anyArch', '--any-node': 'anyNode' };
export const COMMANDS = Object.freeze({ build, stage, install, preflight, activate, rollback, status });

export function parseArgs(argv) {
  const [command, ...rest] = argv;
  if (!Object.hasOwn(COMMANDS, command ?? '')) fail(`usage: vps-release.mjs <${Object.keys(COMMANDS).join('|')}> [options] (see the header of this file)`);
  const o = { command };
  for (let i = 0; i < rest.length; i++) {
    const a = rest[i];
    if (BOOLS[a]) o[BOOLS[a]] = true;
    else if (FLAGS[a]) { if (rest[i + 1] === undefined) fail(`${a} needs a value`); o[FLAGS[a]] = rest[++i]; }
    else fail(`unknown option ${/^-/.test(a) ? a : '(a value without a flag)'}`);
  }
  if (o.world !== undefined) { o.world = Number(o.world); if (!WORLDS[o.world]) fail('--world 3 or 4'); }
  if (o.waitS !== undefined && !(Number(o.waitS) >= 2 && Number(o.waitS) <= 600)) fail('--wait-s 2..600');
  if (o.portShift !== undefined && (path.resolve(o.root ?? '/') === '/' || !(Number(o.portShift) > 0))) fail('--port-shift N is for a rehearsal under --root');
  return o;
}

// (realpath: a server starts this through the link /opt/wylls/current, and import.meta.url is always the real path)
if (process.argv[1] && [process.argv[1], realPath(process.argv[1])].some((p) => import.meta.url === pathToFileURL(p).href)) {
  let ctx = null;
  try {
    const o = parseArgs(process.argv.slice(2));
    ctx = context(o);
    const r = await COMMANDS[o.command](ctx);
    if (o.json) console.log(JSON.stringify({ command: o.command, result: r, lines: ctx.lines }, null, 1));
    const badEnd = (o.command === 'preflight' && !r.ok) || r?.failed || r?.rollbackFailed || r?.rolledBack;
    process.exit(badEnd ? 1 : 0);
  } catch (e) {
    console.error(`vps-release: ${e.code === 'VPS_RELEASE' ? e.message : e.stack ?? e}`);
    process.exit(e.code === 'VPS_RELEASE' ? 2 : 3);
  }
}
function realPath(p) { try { return fs.realpathSync(p); } catch { return p; } }
