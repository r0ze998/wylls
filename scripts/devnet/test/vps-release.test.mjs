// p1-vps-migration-blockers: scripts/devnet/production/vps-release.mjs — the Linux x86_64 VPS build / stage / install /
// preflight / activate / rollback tool, rehearsed without a VPS. Key-free and offline: every path is under a temp
// --root, the "repository" is a tiny temp git repo, the binaries are 20-byte stand-ins with real ELF / Mach-O headers,
// systemctl is an injected function (nothing is spawned for it), the RPC of --rpc-genesis is an injected fetch. One
// port of this machine is bound for a moment (a made-up herald), no network is used, no real key or URL appears (the
// "secret" below is made up).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawn, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { BUILD_COMMANDS, DEVNET_GENESIS, ENTRY_POINTS, ENV_TARGETS, HOST_SCRIPTS, NPM_DIRS, OPT, REPO, RESTART_ORDER, RUST_BINARIES, SOURCE_PATHS, WORLDS, activate, binaryKind, build,
  context, currentRelease, importClosure, install, keeperClusterProblems, parseArgs, parseEnv, parseSums, preflight, readHistory, redactUrl, releaseKnowsClusterGuard,
  rollback, rpcUrlProblems, stage, status, tomlTopString, verifySums, writeSums } from '../production/vps-release.mjs';
import { DEVNET_GENESIS_HASH } from '../production/unit-lint.mjs';
import { bringUp, main as move, tools as moveTools } from '../production/bootstrap/world-move.mjs';
import { madeUpBundle } from '../production/bootstrap/rehearsal/made-up-state.mjs';

const TOOL = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'production', 'vps-release.mjs');
const PROD = path.dirname(TOOL);
const SECRET = 'MADEUPKEY0123456789';
const PRIMARY = `https://devnet.provider.example/v2/${SECRET}`;
const PUBLIC = 'https://api.devnet.solana.com';
const MAINNET_GENESIS = '5eykt4UsFv8P8NJdTREpY1vzqKqZKvdpKuc147dw2N9d';
const sha = (b) => createHash('sha256').update(b).digest('hex');

/** 20 bytes with a real header: an x86_64 little-endian ELF, an aarch64 ELF, or a Mach-O arm64 magic. */
const elf = (machine = 62, tail = '') => { const b = Buffer.alloc(20); Buffer.from([0x7f, 0x45, 0x4c, 0x46, 2, 1, 1]).copy(b); b.writeUInt16LE(2, 16); b.writeUInt16LE(machine, 18); return Buffer.concat([b, Buffer.from(tail)]); };
const MACHO = (() => { const b = Buffer.alloc(20); b.writeUInt32LE(0xfeedfacf, 0); return b; })();

const tmp = [];
const mk = (name) => { const d = fs.mkdtempSync(path.join(os.tmpdir(), `vps-release-${name}-`)); tmp.push(d); return d; };
test.after(() => { for (const d of tmp) fs.rmSync(d, { recursive: true, force: true }); });

/** A temp git repo with two commits of a small tree shaped like the release's source → {repo, c1, c2}. */
function makeRepo() {
  const repo = mk('repo');
  const git = (...a) => execFileSync('git', ['-C', repo, '-c', 'user.name=t', '-c', 'user.email=t@example.invalid', '-c', 'commit.gpgsign=false', ...a], { encoding: 'utf8' }).trim();
  const w = (f, t) => { fs.mkdirSync(path.dirname(path.join(repo, f)), { recursive: true }); fs.writeFileSync(path.join(repo, f), t); };
  git('init', '-q');
  w('svc/main.mjs', "import { x } from './lib/x.mjs';\nexport const y = x;\n");
  w('svc/lib/x.mjs', 'export const x = 1;\n');
  w('svc/page/index.html', '<!doctype html>\n');
  w('scripts/devnet/devnet-world4-profile.json', fs.readFileSync(path.join(REPO, 'scripts/devnet/devnet-world4-profile.json')));
  w('scripts/devnet/devnet-new-world-profile.json', fs.readFileSync(path.join(REPO, 'scripts/devnet/devnet-new-world-profile.json')));
  w('not-shipped/secret-notes.txt', 'never in a release\n');
  git('add', 'svc', 'scripts', 'not-shipped'); git('commit', '-q', '-m', 'one');
  const c1 = git('rev-parse', 'HEAD');
  w('svc/lib/x.mjs', 'export const x = 2;\n');
  git('add', 'svc/lib/x.mjs'); git('commit', '-q', '-m', 'two');
  return { repo, c1, c2: git('rev-parse', 'HEAD'), w, git };
}
const PATHS = ['svc', 'scripts/devnet'];
const ENTRIES = ['svc/main.mjs'];

/** An artefact dir as linux-release.yml / `build` writes it. */
function makeArtefact(commit, { herald = elf(62, 'herald'), keeper = elf(62, 'keeper') } = {}) {
  const d = mk('artefact');
  fs.mkdirSync(path.join(d, 'bin'));
  fs.writeFileSync(path.join(d, 'bin/frontier-herald'), herald, { mode: 0o755 });
  fs.writeFileSync(path.join(d, 'bin/frontier-keeper'), keeper, { mode: 0o755 });
  fs.writeFileSync(path.join(d, 'SHA256SUMS'), `${sha(herald)}  bin/frontier-herald\n${sha(keeper)}  bin/frontier-keeper\n`);
  fs.writeFileSync(path.join(d, 'COMMIT'), commit + '\n');
  return d;
}
/** A stand-in node tarball (bin/node = an x86_64 ELF header) + its SHASUMS256.txt. */
function makeNode(node = elf(62, 'node')) {
  const d = mk('node');
  const name = 'node-v20.19.4-linux-x64';
  fs.mkdirSync(path.join(d, name, 'bin'), { recursive: true });
  fs.writeFileSync(path.join(d, name, 'bin/node'), node, { mode: 0o755 });
  const tarball = path.join(d, `${name}.tar.gz`);
  execFileSync('tar', ['-czf', tarball, '-C', d, name]);
  const shasums = path.join(d, 'SHASUMS256.txt');
  fs.writeFileSync(shasums, `${'0'.repeat(64)}  node-v20.19.4-darwin-arm64.tar.gz\n${sha(fs.readFileSync(tarball))}  ${name}.tar.gz\n`);
  return { tarball, shasums };
}

/** A stand-in systemctl: `active` = the set of running units; `failOn(release)` = units that die on that release. */
function fakeSystemd(root, { active = RESTART_ORDER.filter((u) => u !== 'wylls-world-goals.service'), dieOn = {} } = {}) {
  const calls = [];
  const up = new Set(active), boots = new Set(active), waits = new Set(); // boots: starts at every boot; waits: died, and systemd starts it again in some minutes
  const cur = () => { try { return path.basename(fs.readlinkSync(path.join(root, 'opt/wylls/current'))); } catch { return null; } };
  const spawn = (cmd, args) => {
    calls.push(args.join(' '));
    const [verb] = args, unit = args.at(-1), begins = verb === 'start' || (verb === 'enable' && args.includes('--now')), ends = verb === 'stop' || (verb === 'disable' && args.includes('--now'));
    if (verb === 'is-active') return { status: up.has(unit) ? 0 : 3, stdout: up.has(unit) ? 'active' : waits.has(unit) ? 'activating' : 'failed' };
    if (verb === 'is-enabled') return { status: boots.has(unit) ? 0 : 1, stdout: boots.has(unit) ? 'enabled' : 'disabled' };
    if (verb === 'enable') boots.add(unit); if (verb === 'disable') boots.delete(unit);
    if (begins && waits.has(unit)) return { status: 1, stdout: '' }; // (such a start only waits for the end of the pause: service_start() in systemd says EAGAIN)
    if (ends || verb === 'restart') waits.delete(unit);
    if (ends) up.delete(unit);
    // a process started while `current` is a release it dies on does not stay up (the old process ran on until then)
    if (begins || verb === 'restart') { if ((dieOn[cur()] ?? []).includes(unit)) up.delete(unit); else up.add(unit); }
    return { status: 0, stdout: '' };
  };
  return { spawn, calls, up, boots, waits };
}
const ctxOf = (root, o = {}) => context({ root, quiet: true, sleep: () => {}, ...o });
const levels = (ctx, level) => ctx.lines.filter((l) => l.level === level).map((l) => `${l.key}: ${l.detail}`);

/** Stage commit `c` of a makeRepo() into root (rehearsal: no npm). */
function stageOne(root, r, c, extra = {}) {
  const node = makeNode();
  const ctx = ctxOf(root, { commit: c, repo: r.repo, artefact: makeArtefact(c), nodeTarball: node.tarball, nodeShasums: node.shasums, skipNpm: true, paths: PATHS, entries: ENTRIES, ...extra });
  return { ctx, res: stage(ctx) };
}

/** Fill an installed world-4 /etc/wylls so preflight has nothing to say. */
function fillConfig(root, { fallback = PUBLIC, primary = PRIMARY } = {}) {
  const edit = (rel, f) => { const p = path.join(root, rel); const mode = fs.statSync(p).mode & 0o777; fs.chmodSync(p, 0o600); fs.writeFileSync(p, f(fs.readFileSync(p, 'utf8'))); fs.chmodSync(p, mode); };
  edit('etc/wylls/world.env', (t) => t.replace('CHANGE-ME-64-hex-ruleset-hash', 'ab'.repeat(32)));
  edit('etc/wylls/herald.env', (t) => t.replace('world4.CHANGE-ME.example', 'world4.example.org'));
  edit('etc/wylls/status.env', (t) => t.replace('world4.CHANGE-ME.example', 'world4.example.org'));
  edit('etc/wylls/mcp-public.env', (t) => t.replace('mcp.CHANGE-ME.example', 'mcp.example.org'));
  edit('etc/wylls/credentials/rpc.env', (t) => t.replace(/^WYLLS_RPC_PRIMARY=.*$/m, `WYLLS_RPC_PRIMARY=${primary}`).replace(/^WYLLS_RPC_FALLBACK=.*$/m, `WYLLS_RPC_FALLBACK=${fallback}`));
  edit('etc/wylls/credentials/keeper.toml', (t) => t.replace(/^program = .*$/m, 'program = "Eei9CDjPgNPd7wiKv5egHt48XsUHS5ajGbbzM27KmXes"').replace(/^season = .*$/m, 'season = 4')
    .replace(/^rpc = .*$/m, `rpc = ["${primary}", "${PUBLIC}"]`).replace('api = "127.0.0.1:41150"', 'api = "127.0.0.1:41250"'));
}

test('the tool pins what the repository ships: build commands = linux-release.yml, units, templates, entry points, source closure', () => {
  const wf = fs.readFileSync(path.join(REPO, '.github/workflows/linux-release.yml'), 'utf8');
  for (const c of BUILD_COMMANDS) assert.ok(wf.includes(`run: ${c.join(' ')}`), `linux-release.yml builds with: ${c.join(' ')}`);
  assert.deepEqual([...RUST_BINARIES], ['frontier-herald', 'frontier-keeper']);
  const units = fs.readdirSync(path.join(PROD, 'systemd'));
  for (const u of RESTART_ORDER) assert.ok(units.includes(u), u);
  assert.ok(!RESTART_ORDER.includes('wylls-tunnel.service'), 'the tunnel keeps running through an upgrade');
  for (const u of units.filter((x) => x.endsWith('.service') && !x.includes('@') && !/tunnel|status|backup/.test(x))) assert.ok(RESTART_ORDER.includes(u), `${u} is restarted on an upgrade`);
  assert.ok(RESTART_ORDER.indexOf('wylls-herald.service') < RESTART_ORDER.indexOf('wylls-keeper.service') && RESTART_ORDER.indexOf('wylls-keeper.service') < RESTART_ORDER.indexOf('wylls-gateway.service'));
  for (const t of Object.keys(ENV_TARGETS)) assert.ok(fs.existsSync(path.join(PROD, 'env', t)), t);
  assert.ok(!Object.keys(ENV_TARGETS).some((t) => /token|seed/.test(t)), 'a token / seed is never copied from a template');
  for (const w of Object.values(WORLDS)) { assert.ok(fs.existsSync(path.join(REPO, w.profile))); for (const u of w.skipUnits) assert.ok(units.includes(u)); }
  for (const f of fs.readdirSync(path.join(PROD, 'env/world4')).filter((x) => x.endsWith('.example'))) assert.ok(Object.hasOwn(ENV_TARGETS, f), `env/world4/${f} has a target`);
  // every file the units run from src/, and everything those files import, is inside what `git archive` takes
  const c = importClosure(REPO, ENTRY_POINTS);
  assert.deepEqual(c.missing, []);
  assert.ok(c.files.length > 50);
  assert.deepEqual(c.files.filter((f) => !SOURCE_PATHS.some((p) => f.startsWith(p + '/'))), [], 'an import outside SOURCE_PATHS would be missing on the VPS');
  for (const d of NPM_DIRS) assert.ok(fs.existsSync(path.join(REPO, d, 'package-lock.json')) && SOURCE_PATHS.some((p) => d === p || d.startsWith(p + '/')), d);
  // the units' src/ files are entry points here
  for (const u of units.filter((x) => x.endsWith('.service'))) for (const m of fs.readFileSync(path.join(PROD, 'systemd', u), 'utf8').matchAll(/\/opt\/wylls\/current\/src\/(\S+\.(?:mjs|sh))/g)) assert.ok(ENTRY_POINTS.includes(m[1]), `${u}: ${m[1]}`);
});

test('the devnet test-version notice ships with every release and is switched on by the VPS herald (cluster devnet)', () => {
  const NOTICE = ['permutation-server/web/frontier/devnetnotice.mjs', 'permutation-server/web/frontier/devnetnotice.css', 'permutation-server/web/lang/en-frontier-live.mjs',
    'permutation-server/web/frontier/index.html'];
  for (const f of NOTICE) { assert.ok(ENTRY_POINTS.includes(f), `${f}: stage refuses a release without it, preflight names it`); assert.ok(fs.existsSync(path.join(REPO, f)), f); }
  // the page loads the module with its own tag; the module loads its sheet beside itself
  const index = fs.readFileSync(path.join(REPO, NOTICE[3]), 'utf8');
  assert.equal(index.split('<script type="module" src="devnetnotice.mjs"></script>').length, 2, 'one tag in frontier/index.html');
  const mod = fs.readFileSync(path.join(REPO, NOTICE[0]), 'utf8');
  assert.match(mod, /new URL\('devnetnotice\.css', import\.meta\.url\)/);
  assert.match(mod, /noticeOn = \(fs = FS, g = globalThis\) => !g\.__wyllsDemo && fs\?\.pin\?\.cluster === 'devnet' && !fs\?\.localPlay/, 'shown when the pinned world is on devnet');
  // … and the VPS herald names that cluster and serves the release's page: the notice is on for world 3 and world 4 alike
  const herald = fs.readFileSync(path.join(PROD, 'systemd/wylls-herald.service'), 'utf8');
  assert.match(herald, /^ExecStart=.* --source rpc --cluster devnet .* --web \/opt\/wylls\/current\/src\/permutation-server\/web /m);
  assert.ok(SOURCE_PATHS.includes('permutation-server/web'));
  // the notice's import closure is inside the archived page
  const c = importClosure(REPO, [NOTICE[0]]);
  assert.deepEqual(c.missing, []);
  assert.ok(c.files.includes('permutation-server/web/lang/en-frontier-live.mjs') && c.files.every((f) => f.startsWith('permutation-server/web/')));
});

test('helpers: sums, env, URL redaction and rules, binary kinds', () => {
  assert.deepEqual(parseSums(`${'a'.repeat(64)}  bin/x\n${'b'.repeat(64)} *y z\n`), [['a'.repeat(64), 'bin/x'], ['b'.repeat(64), 'y z']]);
  assert.throws(() => parseSums('nonsense\n'), /not a sha256sum line/);
  assert.deepEqual(parseEnv('# c\nA=1\n B=2\nC= x y \n;D=3\nE=\n'), { A: '1', C: 'x y', E: '' });
  assert.equal(redactUrl(PRIMARY), 'https://devnet.provider.example/…');
  assert.equal(redactUrl(PUBLIC), PUBLIC);
  assert.equal(redactUrl('nope'), '(not a URL)');
  assert.deepEqual(rpcUrlProblems(PRIMARY), []);
  assert.deepEqual(rpcUrlProblems('http://devnet.provider.example'), ['https only']);
  assert.deepEqual(rpcUrlProblems(`https://u:${SECRET}@devnet.provider.example`), ['no user:pass in the URL']);
  for (const u of ['https://api.mainnet-beta.solana.com', 'https://api.testnet.solana.com', `https://mainnet.provider.example/${SECRET}`]) {
    const p = rpcUrlProblems(u);
    assert.equal(p.length, 1); assert.match(p[0], /another cluster/); assert.ok(!p[0].includes(SECRET));
  }
  assert.deepEqual(rpcUrlProblems('https://CHANGE-ME-devnet-provider.example/CHANGE-ME-path'), ['still the CHANGE-ME placeholder']);
  const d = mk('kinds');
  const w = (n, b) => { const p = path.join(d, n); fs.writeFileSync(p, b); return p; };
  assert.equal(binaryKind(w('a', elf(62))), 'elf-x86_64');
  assert.equal(binaryKind(w('b', elf(183))), 'elf-other');
  assert.equal(binaryKind(w('c', MACHO)), 'mach-o');
  assert.equal(binaryKind(w('d', '#!/bin/sh\necho hi\n')), 'script');
  assert.equal(binaryKind(w('e', 'x')), 'unknown');
});

test('build: Linux x86_64 only (the Mac is refused with the reason); --dry-run prints the two cargo commands and builds nothing', () => {
  const c = 'a'.repeat(40);
  const dry = ctxOf(mk('b'), { commit: c, dryRun: true, platform: 'darwin-arm64' });
  const r = build(dry);
  assert.equal(r.steps.length, 4);
  for (const cmd of BUILD_COMMANDS) assert.ok(r.steps.some((s) => s.includes(cmd.join(' '))));
  assert.ok(levels(dry, 'PLAN').some((l) => /rustc 1\.\d+\.\d+, target x86_64-unknown-linux-gnu/.test(l)));
  assert.throws(() => build(ctxOf(mk('b'), { commit: c, platform: 'darwin-arm64' })), /darwin-arm64; the release is built on Linux x86_64 only/);
  assert.throws(() => build(ctxOf(mk('b'), { commit: c, platform: 'linux-arm64' })), /Linux x86_64 only/);
  assert.throws(() => build(ctxOf(mk('b'), { commit: 'abc' })), /full 40-hex/);
});

test('stage: artefact sums + COMMIT, node tarball vs SHASUMS256.txt, git archive of the commit only, every file pinned by absolute path', () => {
  const r = makeRepo();
  const root = mk('root');
  const { res, ctx } = stageOne(root, r, r.c1);
  const rel = path.join(root, 'opt/wylls/releases', r.c1);
  assert.equal(res.release, rel);
  assert.equal(fs.readFileSync(path.join(rel, 'COMMIT'), 'utf8').trim(), r.c1);
  assert.equal(fs.readFileSync(path.join(rel, 'src/svc/lib/x.mjs'), 'utf8'), 'export const x = 1;\n', 'the commit\'s tree, not the working tree (HEAD is c2)');
  assert.ok(!fs.existsSync(path.join(rel, 'src/not-shipped')), 'only the listed paths are archived');
  assert.equal(binaryKind(path.join(rel, 'node/bin/node')), 'elf-x86_64');
  const sums = parseSums(fs.readFileSync(path.join(rel, 'SHA256SUMS'), 'utf8'));
  assert.ok(sums.every(([, p]) => p.startsWith(`${OPT}/releases/${r.c1}/`)), 'final absolute paths, not the rehearsal root');
  for (const f of ['bin/frontier-herald', 'bin/frontier-keeper', 'node/bin/node', 'src/svc/main.mjs', 'src/svc/page/index.html', 'src/COMMIT']) assert.ok(sums.some(([, p]) => p.endsWith(`/${f}`)), `${f} is pinned`);
  assert.deepEqual(verifySums(rel, r.c1).problems, []);
  assert.ok(levels(ctx, 'NOTE').some((l) => /skipped \(--skip-npm\)/.test(l)));
  // never twice, never in place
  assert.throws(() => stageOne(root, r, r.c1), /exists already/);
  // refusals leave nothing behind
  const bad = (name, extra, re) => {
    const rt = mk('root');
    assert.throws(() => stageOne(rt, r, r.c2, extra), re, name);
    const left = fs.existsSync(path.join(rt, 'opt/wylls/releases')) ? fs.readdirSync(path.join(rt, 'opt/wylls/releases')) : [];
    assert.deepEqual(left, [], `${name}: no partial release`);
  };
  const tampered = makeArtefact(r.c2); fs.appendFileSync(path.join(tampered, 'bin/frontier-keeper'), 'x');
  bad('tampered binary', { artefact: tampered }, /bin\/frontier-keeper does not match the artefact's SHA256SUMS/);
  bad('another commit\'s artefact', { artefact: makeArtefact(r.c1) }, /the artefact was built from/);
  const n = makeNode(); fs.appendFileSync(n.tarball, 'x');
  bad('tampered node', { nodeTarball: n.tarball, nodeShasums: n.shasums }, /does not match --node-shasums/);
  const n2 = makeNode(); const mac = path.join(path.dirname(n2.tarball), 'node-v20.19.4-darwin-arm64.tar.gz'); fs.copyFileSync(n2.tarball, mac);
  fs.writeFileSync(n2.shasums, `${sha(fs.readFileSync(mac))}  ${path.basename(mac)}\n`);
  bad('a Mac node', { nodeTarball: mac, nodeShasums: n2.shasums }, /must be node-v20\.x\.y-linux-x64/);
  bad('cloudflared without its sum', { cloudflared: n.tarball }, /needs --cloudflared-sha256/);
  bad('an entry the archive lacks', { entries: ['svc/main.mjs', 'svc/missing.mjs'] }, /not complete: svc\/missing\.mjs/);
  bad('an import that leaves src/', { paths: ['svc/main.mjs', 'scripts/devnet'] }, /not complete: svc\/lib\/x\.mjs/);
  bad('npm without the staged npm', { skipNpm: false }, /npm ci needs the staged node/);
  assert.throws(() => stageOne(mk('root'), r, 'f'.repeat(40)), /./, 'a commit the repo does not have');
  assert.throws(() => stageOne(mk('root'), r, r.c1.slice(0, 9)), /full 40-hex/);
  // --dry-run stages nothing
  const dryRoot = mk('root');
  const dry = stageOne(dryRoot, r, r.c2, { dryRun: true });
  assert.equal(dry.res.dryRun, true);
  assert.ok(!fs.existsSync(path.join(dryRoot, 'opt')));
});

test('install: world 4 gets its env set and judge unit; an existing env file is never overwritten; a changed unit is backed up', () => {
  const root = mk('root');
  const first = install(ctxOf(root, { world: 4 }));
  const unitDir = path.join(root, 'etc/systemd/system');
  assert.ok(fs.existsSync(path.join(unitDir, 'wylls-world4-judges.service')));
  assert.ok(!fs.existsSync(path.join(unitDir, 'wylls-world-goals.service')), 'world 3\'s judge is not installed on a world-4 host');
  assert.equal(first.units.length, fs.readdirSync(path.join(PROD, 'systemd')).length - 1);
  const world = parseEnv(fs.readFileSync(path.join(root, 'etc/wylls/world.env'), 'utf8'));
  assert.equal(world.WYLLS_SEASON, '4'); assert.equal(world.HERALD_PORT, '41240'); assert.equal(world.WYLLS_PROGRAM, 'Eei9CDjPgNPd7wiKv5egHt48XsUHS5ajGbbzM27KmXes');
  assert.equal(parseEnv(fs.readFileSync(path.join(root, 'etc/wylls/gateway.env'), 'utf8')).GATEWAY_EXTRA_ARGS, '--devnet-play-research');
  // (p2-vps-gateway-sponsor-parity) world 4 keeps the live gateway's operator-paid switches and caps, on one line
  assert.equal(parseEnv(fs.readFileSync(path.join(root, 'etc/wylls/gateway.env'), 'utf8')).GATEWAY_SPONSOR_ARGS,
    '--sponsor-join --sponsor-first-village --sponsor-acts --sponsor-join-daily-count 60 --sponsor-join-daily-sol 0.3 --sponsor-join-per-wallet 1 --sponsor-join-per-ip 3 --sponsor-join-per-guest 1 --sponsor-acts-daily-count 2000 --sponsor-acts-per-wallet 200 --sponsor-acts-per-ip 400');
  assert.match(fs.readFileSync(path.join(unitDir, 'wylls-gateway.service'), 'utf8'), /^ExecStart=.* --cluster devnet .* \$GATEWAY_SPONSOR_ARGS \$GATEWAY_EXTRA_ARGS$/m);
  assert.match(fs.readFileSync(path.join(root, 'etc/wylls/status.env'), 'utf8'), /^WATCH_EXTRA_ARGS=--world 4 .*--rpc-url-env WYLLS_RPC_PRIMARY --rpc-fallback-public$/m);
  for (const f of ['rpc.env', 'keeper.toml', 'alert.env']) assert.equal(fs.statSync(path.join(root, 'etc/wylls/credentials', f)).mode & 0o777, 0o400, f);
  for (const f of ['world.env', 'watch-wallets.json']) assert.equal(fs.statSync(path.join(root, 'etc/wylls', f)).mode & 0o777, 0o640, f);
  assert.ok(!fs.existsSync(path.join(root, 'etc/wylls/credentials/gateway-operator.token')), 'never made from a template');
  // second run: the operator's edits stay; a unit that was edited is backed up before it is replaced
  fillConfig(root);
  const edited = fs.readFileSync(path.join(root, 'etc/wylls/credentials/rpc.env'), 'utf8');
  fs.appendFileSync(path.join(unitDir, 'wylls-herald.service'), '# local edit\n');
  const again = ctxOf(root, { world: 4, now: () => new Date('2026-12-24T01:02:03Z') });
  const second = install(again);
  assert.equal(fs.readFileSync(path.join(root, 'etc/wylls/credentials/rpc.env'), 'utf8'), edited);
  assert.deepEqual(second.env, []);
  assert.deepEqual(second.units, ['wylls-herald.service']);
  assert.match(fs.readFileSync(path.join(root, 'etc/wylls/backup/20261224T010203Z/wylls-herald.service'), 'utf8'), /# local edit/);
  assert.ok(!JSON.stringify(again.lines).includes(SECRET));
  // world 3: the generic set
  const r3 = mk('root');
  install(ctxOf(r3, { world: 3 }));
  assert.ok(fs.existsSync(path.join(r3, 'etc/systemd/system/wylls-world-goals.service')) && !fs.existsSync(path.join(r3, 'etc/systemd/system/wylls-world4-judges.service')));
  assert.equal(parseEnv(fs.readFileSync(path.join(r3, 'etc/wylls/gateway.env'), 'utf8')).GATEWAY_EXTRA_ARGS, '');
  assert.equal(parseEnv(fs.readFileSync(path.join(r3, 'etc/wylls/gateway.env'), 'utf8')).GATEWAY_SPONSOR_ARGS, '', 'world 3: sponsorship stays off');
  // --dry-run writes nothing
  const dry = mk('root');
  install(ctxOf(dry, { world: 4, dryRun: true }));
  assert.deepEqual(fs.readdirSync(dry), []);
});

test('install: the last-resort sender lands outside the release; the settings the watch opens itself belong to the group of /etc/wylls', () => {
  assert.deepEqual(HOST_SCRIPTS, { 'alert-send.sh': '/usr/local/lib/wylls/alert-send', 'backup-gather.sh': '/usr/local/lib/wylls/backup-gather' });
  const root = mk('root'), sender = path.join(root, 'usr/local/lib/wylls/alert-send');
  // as root (stand-ins for the user id and for chown): /etc/wylls is root:wylls 0750 on the host (runbook §2)
  const owned = [], gid = () => fs.statSync(path.join(root, 'etc/wylls')).gid;
  install(ctxOf(root, { world: 4, uid: 0, chown: (f, u, g) => owned.push([path.relative(root, f), u, g === gid()]) }));
  const want = Object.values(ENV_TARGETS).filter(([, mode]) => mode === 0o640).map(([t]) => [t.slice(1), 0, true]);
  assert.deepEqual(owned, want, 'every setting is root:<group of /etc/wylls>; no credential is');
  assert.ok(want.some(([f]) => f === 'etc/wylls/watch-wallets.json') && want.some(([f]) => f === 'etc/wylls/mcp-public.env'), 'the two files wylls-status opens itself');
  assert.equal(fs.statSync(sender).mode & 0o777, 0o755);
  assert.equal(fs.readFileSync(sender, 'utf8'), fs.readFileSync(path.join(PROD, 'alert-send.sh'), 'utf8'));
  // an edited one is backed up, then replaced; the same one is left alone
  fs.appendFileSync(sender, '# local edit\n');
  const again = install(ctxOf(root, { world: 4, now: () => new Date('2026-12-24T01:02:03Z') }));
  assert.deepEqual([again.backedUp, again.units], [['alert-send'], []]);
  assert.match(fs.readFileSync(path.join(root, 'etc/wylls/backup/20261224T010203Z/alert-send'), 'utf8'), /# local edit/);
  assert.ok(install(ctxOf(root, { world: 4 })).kept.includes('alert-send'));
  // without root nothing changes owner (a rehearsal)
  const plain = mk('root'), none = [];
  install(ctxOf(plain, { world: 4, uid: 501, chown: () => none.push(1) }));
  assert.deepEqual(none, []);
});

test('a run that was killed while it put a release together left it half: the next one takes that away and says so; one that is at work keeps its own', () => {
  const root = mk('root'), r = makeRepo(), dir = path.join(root, 'opt/wylls/releases'), ended = spawnSync('true').pid;
  const half = path.join(dir, `${r.c1}.staging-${ended}`), works = path.join(dir, `${r.c2}.staging-${process.pid}`); for (const d of [half, works]) { fs.mkdirSync(path.join(d, 'src'), { recursive: true }); fs.writeFileSync(path.join(d, 'src/x'), 'x'); }
  const { ctx } = stageOne(root, r, r.c1);
  assert.deepEqual(fs.readdirSync(dir).sort(), [r.c1, path.basename(works)].sort()); assert.ok(levels(ctx, 'NOTE').some((l) => l.includes(`${path.basename(half)} is removed`)), JSON.stringify(ctx.lines));
});

test('install under `umask 077` (the runbook sets it when it makes the tokens): what other users must enter stays open to them', async () => {
  const root = mk('root'), before = process.umask(0o077);
  try { install(ctxOf(root, { world: 4 })); } finally { process.umask(before); }
  const mode = (f) => (fs.statSync(path.join(root, f)).mode & 0o777).toString(8);
  assert.deepEqual(['usr/local/lib/wylls', 'usr/local/lib/wylls/alert-send', 'opt/wylls', 'opt/wylls/releases', 'etc/systemd/system', 'etc/wylls', 'etc/wylls/credentials'].map(mode), ['755', '755', '755', '755', '755', '750', '700']);
  // the release itself: every service's user reads and enters it
  const r = makeRepo(), rr = mk('root'), node = makeNode();
  const release = ctxOf(rr, { commit: r.c1, repo: r.repo, artefact: makeArtefact(r.c1), nodeTarball: node.tarball, nodeShasums: node.shasums, skipNpm: true, paths: PATHS, entries: ENTRIES }), mask = process.umask(0o077);
  try { stage(release); } finally { process.umask(mask); }
  const shut = [], walk = (d) => { for (const e of fs.readdirSync(d, { withFileTypes: true })) { const f = path.join(d, e.name), need = e.isDirectory() ? 0o005 : 0o004; if ((fs.statSync(f).mode & need) !== need) shut.push(path.relative(rr, f)); if (e.isDirectory()) walk(f); } };
  walk(path.join(rr, 'opt')); assert.deepEqual(shut, []);
  // a directory that was there keeps the mode its owner gave it
  fs.chmodSync(path.join(root, 'etc/wylls'), 0o700); install(ctxOf(root, { world: 4 })); assert.equal(mode('etc/wylls'), '700');
  // and preflight, which runs as root and could read it anyway, says when the sender's own user cannot
  const host = readyHost().root, dir = path.join(host, 'usr/local/lib/wylls');
  const said = async () => { const ctx = ctxOf(host, { world: 4 }); await preflight(ctx); return levels(ctx, 'WARN').filter((l) => l.startsWith('alert.script')); };
  assert.deepEqual(await said(), []);
  fs.chmodSync(dir, 0o700); assert.match((await said()).join(), /alert-send cannot be run by wylls-status \(\/usr\/local\/lib\/wylls is 0700\)/);
  fs.chmodSync(dir, 0o755); fs.chmodSync(path.join(dir, 'alert-send'), 0o700); assert.match((await said()).join(), /alert-send is 0700/);
});

test('preflight: the watch must name THIS world: settings from before world-watch.mjs, another world, a typo and no settings are all a stop', async () => {
  const { root } = readyHost(), file = path.join(root, 'etc/wylls/status.env'), good = fs.readFileSync(file, 'utf8');
  const look = async (text, world = 4) => { if (text === null) fs.rmSync(file); else fs.writeFileSync(file, text); const ctx = ctxOf(root, { world }); const { ok } = await preflight(ctx); return { ok, fails: levels(ctx, 'FAIL').filter((l) => l.startsWith('watch')), oks: levels(ctx, 'OK').filter((l) => l.startsWith('watch')) }; };
  const ready = await look(good);
  assert.deepEqual([ready.ok, ready.fails, ready.oks.length], [true, [], 1]);
  for (const [text, why] of [
    [good.replace('WATCH_EXTRA_ARGS=', 'HEALTH_EXTRA_ARGS='), /WATCH_EXTRA_ARGS is not set.*HEALTH_EXTRA_ARGS.*no longer read/],
    [good.replace('--world 4', '--world 3'), /watches world 3, this host is world 4/],
    [good.replace('--world 4 ', ''), /--world is required/],
    [good.replace('--wallets', '--walets'), /unknown argument --walets/],
    [null, /WATCH_EXTRA_ARGS is not set/],
  ]) { const r = await look(text); assert.equal(r.ok, false); assert.match(r.fails.join('\n'), why); }
  assert.match((await look(good, 3)).fails.join(), /watches world 4, this host is world 3/);
});

test('preflight: a world has a name of its own, with its number in it, and every settings file names the same one', async () => {
  const { root } = readyHost(), at = (f) => path.join(root, 'etc/wylls', f), good = Object.fromEntries(['herald.env', 'status.env', 'mcp-public.env'].map((f) => [f, fs.readFileSync(at(f), 'utf8')]));
  const look = async (edits, world = 4) => { for (const [f, t] of Object.entries(good)) fs.writeFileSync(at(f), edits[f] ? edits[f](t) : t); const ctx = ctxOf(root, { world }); const { ok } = await preflight(ctx); return { ok, fails: levels(ctx, 'FAIL').filter((l) => l.startsWith('names')).join('\n'), oks: levels(ctx, 'OK').filter((l) => l.startsWith('names')) }; };
  const all = (name) => ({ 'herald.env': (t) => t.replaceAll('world4.example.org', name), 'status.env': (t) => t.replaceAll('world4.example.org', name) });
  const ready = await look({}); assert.deepEqual([ready.ok, ready.fails, ready.oks.length], [true, '', 1]);
  for (const name of ['world.example.org', 'example.org', 'world3.example.org']) { const r = await look(all(name)); assert.equal(r.ok, false, name); assert.match(r.fails, new RegExp(`herald\\.env HERALD_PUBLIC_HOST: ${name.replaceAll('.', '\\.')} .*without a wallet`)); }
  // a second name beside the right one is one too many as well: `world.` only sends people on, and that happens before the herald
  assert.match((await look({ 'herald.env': (t) => t.replace('world4.example.org', 'world4.example.org,world.example.org') })).fails, /HERALD_PUBLIC_HOST: world\.example\.org /);
  // the watch, and the MCP server for the links it gives, use a name that the herald answers to
  assert.match((await look({ 'status.env': (t) => t.replace('world4.example.org', 'world4.example.com') })).fails, /status\.env --public-host: world4\.example\.com is not a name that the herald answers to/);
  const page = (host) => ({ 'mcp-public.env': (t) => t.replace(/^#?WYLLS_MCP_PUBLIC_WORLD_URL=.*$/m, `WYLLS_MCP_PUBLIC_WORLD_URL=https://${host}`) });
  assert.match((await look(page('world.example.org'))).fails, /mcp-public\.env WYLLS_MCP_PUBLIC_WORLD_URL: world\.example\.org .*without a wallet/); assert.equal((await look(page('world4.example.org'))).ok, true);
  // what is still to be filled in is said once, by the line about CHANGE-ME
  assert.equal((await look({ 'herald.env': (t) => t.replace('world4.example.org', 'world4.CHANGE-ME.example') })).fails, '');
  assert.match((await look({ 'herald.env': (t) => t.replace('world4.example.org', '') })).fails, /HERALD_PUBLIC_HOST is empty/);
});

test('preflight: it asks only for the purses of its world, and stops at a wallets file the watch would refuse', async () => {
  const { root } = readyHost(), file = path.join(root, 'etc/wylls/watch-wallets.json');
  const look = async (world, j) => { fs.writeFileSync(file, JSON.stringify(j)); const ctx = ctxOf(root, { world }); await preflight(ctx); const of = (l) => levels(ctx, l).filter((x) => x.startsWith('alert.wallets')).join(); return { warn: of('WARN'), fail: of('FAIL') }; };
  const A = '11111111111111111111111111111112';
  assert.match((await look(3, { keeper: [], relay: [] })).warn, /no address for: keeper \(/);
  assert.deepEqual(await look(3, { keeper: [A], relay: [] }), { warn: '', fail: '' });
  assert.match((await look(4, { keeper: [A], relay: [] })).warn, /no address for: relay \(/);
  const bad = await look(4, { keeper: ['5'.repeat(88)] });
  assert.match(bad.fail, /must list public addresses/); assert.ok(!bad.fail.includes('55555'));
});

test('preflight: it says when nobody would be told (no channel, no wallet listed, no last-resort sender), and is quiet when all is set', async () => {
  const look = async (root) => { const ctx = ctxOf(root, { world: 4 }); const r = await preflight(ctx); return { r, fails: levels(ctx, 'FAIL').filter((l) => l.startsWith('alert')), warns: levels(ctx, 'WARN').filter((l) => l.startsWith('alert')), oks: levels(ctx, 'OK').filter((l) => l.startsWith('alert')), all: JSON.stringify(ctx.lines) }; };
  const { root } = readyHost();
  const before = await look(root);
  assert.equal(before.r.ok, true, 'the channel is the operator\'s choice: a WARN, never a stop');
  assert.deepEqual(before.warns.map((l) => l.split(':')[0]), ['alert', 'alert.heartbeat', 'alert.wallets']);
  assert.match(before.warns[2], /no address for: keeper, relay/);
  editCred(root, 'alert.env', (t) => t.replace('FORMAT=none', 'FORMAT=slack').replace('ALERT_URL=', 'ALERT_URL=https://hooks.example.org/services/WEBHOOK-SECRET').replace('HEARTBEAT_URL=', 'HEARTBEAT_URL=https://beat.example.org/WEBHOOK-SECRET'));
  fs.writeFileSync(path.join(root, 'etc/wylls/watch-wallets.json'), JSON.stringify({ keeper: ['11111111111111111111111111111112'], relay: ['11111111111111111111111111111113'] }));
  const set = await look(root);
  assert.deepEqual(set.warns, []); assert.match(set.oks[0], /channel: slack/); assert.ok(!set.all.includes('WEBHOOK-SECRET'));
  // a channel that was chosen but cannot work is a stop: alert.mjs would refuse it on every run
  for (const [line, why] of [['WYLLS_ALERT_URL=http://hooks.example.org/WEBHOOK-SECRET', /must be an https address/], ['WYLLS_ALERT_URL=', /is not a URL/]]) {
    editCred(root, 'alert.env', (t) => t.replace(/^WYLLS_ALERT_URL=.*$/m, line));
    const bad = await look(root);
    assert.equal(bad.r.ok, false); assert.match(bad.fails.join('\n'), why); assert.ok(!bad.all.includes('WEBHOOK-SECRET'));
  }
  editCred(root, 'alert.env', (t) => t.replace(/^WYLLS_ALERT_URL=.*$/m, 'WYLLS_ALERT_URL=https://hooks.example.org/x'));
  fs.rmSync(path.join(root, 'usr/local/lib/wylls/alert-send'));
  assert.match((await look(root)).warns[0], /alert\.script: .*alert-send is missing or not the release's/);
});

const KEEPER_TEMPLATE = 'scripts/devnet/production/env/keeper.toml.example';
/** The keeper.toml template as it was before p2-vps-preflight-keeper-cluster (no `cluster` line): what a release from before G-15 / G-16 ships. */
const oldKeeperTemplate = () => fs.readFileSync(path.join(REPO, KEEPER_TEMPLATE), 'utf8').replace(/^cluster = .*\n/m, '');
/** Rewrite a 0400 credential file of the installed host. */
const editCred = (root, name, f) => { const p = path.join(root, 'etc/wylls/credentials', name); fs.chmodSync(p, 0o600); fs.writeFileSync(p, f(fs.readFileSync(p, 'utf8'))); fs.chmodSync(p, 0o400); };

/**
 * root with world-4 config filled and release c1 current (stand-in release: entry points and node_modules faked).
 * `files`: more files of the release's source ({path: text}), e.g. its own keeper.toml template.
 */
function readyHost({ files = {} } = {}) {
  const r = makeRepo();
  const root = mk('root');
  install(ctxOf(root, { world: 4 }));
  fillConfig(root);
  // a release that satisfies preflight: the real entry-point names (empty files) + node_modules dirs, then pinned
  for (const e of ENTRY_POINTS) r.w(e, e.endsWith('.json') ? fs.readFileSync(path.join(PROD, '../../..', e), 'utf8') : '// stand-in\n');
  for (const d of NPM_DIRS) r.w(`${d}/node_modules/.keep`, '');
  for (const [f, t] of Object.entries(files)) r.w(f, t);
  r.git('add', '-f', ...ENTRY_POINTS, ...NPM_DIRS.map((d) => `${d}/node_modules/.keep`), ...Object.keys(files)); r.git('commit', '-q', '-m', 'three');
  const c3 = r.git('rev-parse', 'HEAD');
  const cf = path.join(mk('cf'), 'cloudflared'); fs.writeFileSync(cf, elf(62, 'cloudflared'));
  const paths = [...PATHS, ...SOURCE_PATHS.filter((p) => !PATHS.includes(p) && fs.existsSync(path.join(r.repo, p)))];
  stageOne(root, r, c3, { paths, entries: ENTRY_POINTS, cloudflared: cf, cloudflaredSha256: sha(fs.readFileSync(cf)) });
  activate(ctxOf(root, { release: c3 }));
  return { root, r, c3, paths };
}

test('preflight: a filled world-4 host with an x86_64 release is ready; the lines never carry a URL path', async () => {
  const { root } = readyHost();
  const ctx = ctxOf(root, { world: 4 });
  const res = await preflight(ctx);
  assert.deepEqual(levels(ctx, 'FAIL'), []);
  assert.equal(res.ok, true);
  const text = JSON.stringify(ctx.lines);
  assert.ok(!text.includes(SECRET), 'no provider key');
  assert.ok(text.includes('https://devnet.provider.example/…'));
  assert.ok(levels(ctx, 'NOTE').some((l) => /rpc\.genesis: not asked/.test(l)), 'no RPC call unless --rpc-genesis');
});

test('preflight catches each blocker: another cluster, a repeated URL, a Mac binary, a changed file, loose modes, the wrong world', async () => {
  const run = async (mutate, o = {}) => { const h = readyHost(); await mutate(h); const ctx = ctxOf(h.root, { world: 4, ...o }); const res = await preflight(ctx); return { ctx, res, fails: levels(ctx, 'FAIL'), text: JSON.stringify(ctx.lines) }; };
  const rpcEnv = (root, f) => { const p = path.join(root, 'etc/wylls/credentials/rpc.env'); fs.chmodSync(p, 0o600); fs.writeFileSync(p, f(fs.readFileSync(p, 'utf8'))); fs.chmodSync(p, 0o400); };
  // a mainnet / testnet host anywhere
  for (const u of [`https://api.mainnet-beta.solana.com/${SECRET}`, 'https://api.testnet.solana.com']) {
    const a = await run(({ root }) => rpcEnv(root, (t) => t.replace(/^WYLLS_RPC_FALLBACK=.*$/m, `WYLLS_RPC_FALLBACK=${u}`)));
    assert.ok(a.fails.some((l) => /rpc\.url: rpc\.env WYLLS_RPC_FALLBACK #1: its host names another cluster/.test(l)), a.fails.join('\n'));
    assert.equal(a.res.ok, false); assert.ok(!a.text.includes(SECRET));
  }
  const kt = await run(({ root }) => { const p = path.join(root, 'etc/wylls/credentials/keeper.toml'); fs.chmodSync(p, 0o600); fs.writeFileSync(p, fs.readFileSync(p, 'utf8').replace(PUBLIC, 'https://mainnet.provider.example/k')); fs.chmodSync(p, 0o400); });
  assert.ok(kt.fails.some((l) => /keeper\.toml rpc\[1\]: its host names another cluster/.test(l)));
  // http, credentials
  const http = await run(({ root }) => rpcEnv(root, (t) => t.replace(PRIMARY, `http://u:${SECRET}@devnet.provider.example`)));
  assert.ok(http.fails.some((l) => /WYLLS_RPC_PRIMARY: https only; no user:pass/.test(l))); assert.ok(!http.text.includes(SECRET));
  const same = await run(({ root }) => rpcEnv(root, (t) => t.replace(/^WYLLS_RPC_FALLBACK=.*$/m, `WYLLS_RPC_FALLBACK=${PRIMARY}`)));
  assert.ok(same.fails.some((l) => /the same URL is given twice/.test(l)));
  // a file of the release changed after staging; a Mac binary staged by mistake
  const changed = await run(({ root, c3 }) => fs.appendFileSync(path.join(root, 'opt/wylls/releases', c3, 'src/svc/main.mjs'), '// patched\n'));
  assert.ok(changed.fails.some((l) => /release\.sums: .*changed: src\/svc\/main\.mjs/.test(l)));
  const extra = await run(({ root, c3 }) => fs.writeFileSync(path.join(root, 'opt/wylls/releases', c3, 'src/svc/added.mjs'), 'x'));
  assert.ok(extra.fails.some((l) => /not pinned: src\/svc\/added\.mjs/.test(l)));
  // loose credential mode; a placeholder left; the other world's values
  const loose = await run(({ root }) => fs.chmodSync(path.join(root, 'etc/wylls/credentials/rpc.env'), 0o644));
  assert.ok(loose.fails.some((l) => /credentials\.mode: readable by group \/ others: \/etc\/wylls\/credentials\/rpc\.env/.test(l)));
  const ph = await run(({ root }) => fs.appendFileSync(path.join(root, 'etc/wylls/herald.env'), 'X=CHANGE-ME\n'));
  assert.ok(ph.fails.some((l) => /placeholders: CHANGE-ME left in: \/etc\/wylls\/herald\.env/.test(l)));
  const w3 = await run(({ root }) => { const p = path.join(root, 'etc/wylls/world.env'); fs.writeFileSync(p, fs.readFileSync(p, 'utf8').replace('WYLLS_SEASON=4', 'WYLLS_SEASON=3')); });
  assert.ok(w3.fails.some((l) => /world\.env: differs from scripts\/devnet\/devnet-world4-profile\.json: WYLLS_SEASON=3 \(profile: 4\)/.test(l)));
  // the world's first transaction: without it the herald would not notice that its RPC has forgotten the beginning
  for (const [to, i] of [['HERALD_ORIGIN_ARGS=', 0], ['# HERALD_ORIGIN_ARGS', 1], ['HERALD_ORIGIN_ARGS=--origin another', 2]]) {
    const o = await run(({ root }) => { const p = path.join(root, 'etc/wylls/world.env'), t = fs.readFileSync(p, 'utf8'); assert.match(t, /^HERALD_ORIGIN_ARGS=--origin \w{80,}$/m); fs.writeFileSync(p, t.replace(/^HERALD_ORIGIN_ARGS=.*$/m, to)); });
    assert.equal(o.fails.length, 2, `${i}: ${o.fails.join('\n')}`); assert.match(o.fails[1], /^preflight: 1 problem/); assert.match(o.fails[0], /world\.env: HERALD_ORIGIN_ARGS is not `--origin` with the first transaction of world 4/);
  }
  const both = await run(({ root }) => fs.copyFileSync(path.join(PROD, 'systemd/wylls-world-goals.service'), path.join(root, 'etc/systemd/system/wylls-world-goals.service')));
  assert.ok(both.fails.some((l) => /both judge units are installed/.test(l)));
  // checked as world 3: everything of world 4 is the wrong world
  const h = readyHost();
  const as3 = ctxOf(h.root, { world: 3 });
  assert.equal((await preflight(as3)).ok, false);
  assert.ok(levels(as3, 'FAIL').some((l) => /wylls-world4-judges\.service is the other world's judge/.test(l)));
});

// ---- the keeper's report (`health_file`): keeper.toml belongs to the host, the keeper to the release ----

test('a keeper.toml that the release\'s keeper would refuse is told by preflight and stops activate and rollback; a report nobody can read is a WARN', async () => {
  const LINE = 'health_file = "/run/wylls/keeper/health.json"', put = (root, line) => editCred(root, 'keeper.toml', (t) => t.replace(/^journal = .*$/m, (m) => `${m}\n${line}`));
  const report = async (line, knows) => {
    const { root, c3 } = readyHost(), ctx = ctxOf(root, { world: 4 });
    fs.appendFileSync(path.join(root, 'opt/wylls/releases', c3, 'bin/frontier-keeper'), knows); put(root, line); // (its sum does not fit any more: that is another line of the preflight)
    await preflight(ctx); return ['FAIL', 'WARN'].flatMap((l) => levels(ctx, l).filter((x) => x.startsWith('keeper.report: ')).map(() => l));
  };
  assert.deepEqual([await report('', ''), await report(LINE, ''), await report('', 'health_file'), await report(LINE, 'health_file')], [[], ['FAIL'], ['WARN'], []]);
  // two releases whose keepers do not know the line: nothing is switched, nothing restarted
  const { root, r, c3, paths } = readyHost(); r.w('svc/next.txt', 'next'); r.git('add', '-f', 'svc/next.txt'); r.git('commit', '-q', '-m', 'four'); const c4 = r.git('rev-parse', 'HEAD');
  stageOne(root, r, c4, { paths, entries: ENTRY_POINTS }); put(root, LINE);
  const link = () => fs.realpathSync(path.join(root, 'opt/wylls/current')), was = link();
  assert.throws(() => activate(ctxOf(root, { release: c4 })), /health_file, which this release's keeper does not know[^]*Nothing was changed/); assert.equal(link(), was);
  assert.throws(() => rollback(ctxOf(root, { to: c4 })), /health_file, which this release's keeper does not know[^]*Nothing was changed/); assert.equal(link(), was); assert.ok(was.endsWith(c3));
});

// ---- p2-vps-preflight-keeper-cluster: the templates and preflight follow the Rust herald / keeper of G-15 / G-16 ----

test('(G-16) preflight accepts an empty WYLLS_RPC_FALLBACK: no fallback configured is one WARN line, never a FAIL', async () => {
  for (const value of ['', '   ', ',', ' , ,']) {
    const { root } = readyHost();
    editCred(root, 'rpc.env', (t) => t.replace(/^WYLLS_RPC_FALLBACK=.*$/m, `WYLLS_RPC_FALLBACK=${value}`));
    // the unit still passes the flag, as shipped: the herald reads the empty argument as "none"
    assert.match(fs.readFileSync(path.join(root, 'etc/systemd/system/wylls-herald.service'), 'utf8'), /--rpc-fallback \$\{WYLLS_RPC_FALLBACK\}/);
    const ctx = ctxOf(root, { world: 4 });
    const res = await preflight(ctx);
    assert.deepEqual(levels(ctx, 'FAIL'), [], JSON.stringify(value));
    assert.equal(res.ok, true);
    assert.deepEqual(levels(ctx, 'WARN').filter((l) => l.startsWith('rpc.env')), ['rpc.env: WYLLS_RPC_FALLBACK is empty: no fallback URL configured; the herald, the gateway and the world-4 judges read the primary alone']);
    // the primary and the keeper's two URLs are still checked; no "fallback #1" is invented from the empty value
    assert.ok(levels(ctx, 'OK').some((l) => /^rpc\.url: 3 URL\(s\)/.test(l)), levels(ctx, 'OK').join('\n'));
    assert.ok(!JSON.stringify(ctx.lines).includes('WYLLS_RPC_FALLBACK #'));
  }
  // --rpc-genesis with no fallback asks the URLs that exist, nothing else
  const { root } = readyHost();
  editCred(root, 'rpc.env', (t) => t.replace(/^WYLLS_RPC_FALLBACK=.*$/m, 'WYLLS_RPC_FALLBACK='));
  const asked = [];
  const ctx = ctxOf(root, { world: 4, rpcGenesis: true, fetch: async (url) => { asked.push(url); return { ok: true, status: 200, json: async () => ({ result: DEVNET_GENESIS }) }; } });
  assert.equal((await preflight(ctx)).ok, true);
  assert.deepEqual(asked, [PRIMARY, PUBLIC]);
  // a set fallback still meets every rule (the limits did not move)
  const many = readyHost();
  editCred(many.root, 'rpc.env', (t) => t.replace(/^WYLLS_RPC_FALLBACK=.*$/m, `WYLLS_RPC_FALLBACK=${[1, 2, 3, 4].map((i) => `https://f${i}.devnet.example`).join(',')}`));
  const mc = ctxOf(many.root, { world: 4 });
  await preflight(mc);
  assert.ok(levels(mc, 'FAIL').some((l) => /WYLLS_RPC_FALLBACK has 4 URLs: the herald takes at most 3/.test(l)));
});

test('(G-15) the keeper.toml template names cluster = "devnet" and install puts it on the host; preflight says what the keeper will refuse', async () => {
  const tpl = fs.readFileSync(path.join(PROD, 'env/keeper.toml.example'), 'utf8');
  assert.match(tpl, /^cluster = "devnet"$/m);
  assert.equal(tomlTopString(tpl, 'cluster'), 'devnet');
  assert.equal(tomlTopString(tpl, 'expected_genesis_hash'), null, 'the hash line of the template is a comment');
  assert.deepEqual(keeperClusterProblems(tpl).problems, []);
  const { root } = readyHost();
  assert.match(fs.readFileSync(path.join(root, 'etc/wylls/credentials/keeper.toml'), 'utf8'), /^cluster = "devnet"$/m, 'install copies the line; fillConfig leaves it');
  const ctx = ctxOf(root, { world: 4 });
  assert.equal((await preflight(ctx)).ok, true);
  assert.ok(levels(ctx, 'OK').includes('keeper.cluster: cluster = "devnet": every non-loopback rpc URL must answer devnet\'s genesis hash, or the keeper stops'), levels(ctx, 'OK').join('\n'));
});

test('(G-15) preflight FAILs a keeper.toml that does not pin devnet: no cluster line, testnet / mainnet-beta / another name, a blank value, another hash', async () => {
  const run = async (f) => { const { root } = readyHost(); editCred(root, 'keeper.toml', f); const ctx = ctxOf(root, { world: 4 }); const res = await preflight(ctx); return { res, fails: levels(ctx, 'FAIL'), oks: levels(ctx, 'OK'), text: JSON.stringify(ctx.lines) }; };
  const line = /^cluster = "devnet"\n/m;
  const cases = [
    ['the line removed (a keeper.toml from before this change)', (t) => t.replace(line, ''), /keeper\.cluster: no cluster = "devnet" line: without it the keeper refuses only mainnet-beta/],
    ['commented out', (t) => t.replace(line, '# cluster = "devnet"\n'), /keeper\.cluster: no cluster = "devnet" line/],
    ['blank (the keeper reads a blank value as not set)', (t) => t.replace(line, 'cluster = "  "\n'), /keeper\.cluster: no cluster = "devnet" line/],
    ['testnet', (t) => t.replace(line, 'cluster = "testnet"\n'), /keeper\.cluster: cluster = "testnet": devnet only/],
    ['mainnet-beta', (t) => t.replace(line, 'cluster = "mainnet-beta"\n'), /keeper\.cluster: cluster = "mainnet-beta": devnet only/],
    ['a label the keeper does not know (it would refuse only mainnet-beta)', (t) => t.replace(line, 'cluster = "Devnet"\n'), /keeper\.cluster: cluster = "Devnet": devnet only/],
    ['only inside a [table]: not the top-level key', (t) => t.replace(line, '') + '\n[extra]\ncluster = "devnet"\n', /keeper\.cluster: no cluster = "devnet" line/],
    ['devnet by name, another chain by hash', (t) => t.replace(line, `cluster = "devnet"\nexpected_genesis_hash = "${MAINNET_GENESIS}"\n`), /keeper\.cluster: expected_genesis_hash is not devnet's genesis hash/],
    ['another chain by hash alone', (t) => t.replace(line, `expected_genesis_hash = '${MAINNET_GENESIS}'\n`), /keeper\.cluster: expected_genesis_hash is not devnet's genesis hash/],
  ];
  for (const [name, f, want] of cases) {
    const a = await run(f);
    assert.equal(a.res.ok, false, name);
    assert.ok(a.fails.some((l) => want.test(l)), `${name}: ${a.fails.join(' | ')}`);
    assert.ok(!a.oks.some((l) => l.startsWith('keeper.cluster')), name);
    assert.ok(!a.text.includes(SECRET), name);
  }
  // the hash itself in place of the name is as strict (the keeper then asks loopback URLs too): accepted
  for (const f of [(t) => t.replace(line, `expected_genesis_hash = "${DEVNET_GENESIS}"\n`), (t) => t.replace(line, `cluster = 'devnet'\nexpected_genesis_hash = "${DEVNET_GENESIS}"\n`)]) {
    const a = await run(f);
    assert.deepEqual(a.fails, []);
    assert.ok(a.oks.some((l) => /^keeper\.cluster: expected_genesis_hash = devnet's/.test(l)));
  }
  assert.equal(DEVNET_GENESIS, DEVNET_GENESIS_HASH, 'one hash in the lint and the release tool');
});

test('one RPC for the keeper and the herald: an own one for the keeper alone is a FAIL, because the page would fall hours behind; another one is a WARN. No address is printed', async () => {
  const OTHER = 'https://other.provider.example/SECRET-2', about = (ctx) => ctx.lines.filter((l) => /same address/.test(l.detail)).map((l) => `${l.level} ${l.key}`);
  const run = async (herald, keeper) => { const { root } = readyHost(); editCred(root, 'rpc.env', (t) => t.replace(/^WYLLS_RPC_PRIMARY=.*$/m, `WYLLS_RPC_PRIMARY=${herald}`).replace(/^WYLLS_RPC_FALLBACK=.*$/m, 'WYLLS_RPC_FALLBACK=')); editCred(root, 'keeper.toml', (t) => t.replace(/^rpc = .*$/m, `rpc = ["${keeper}"]`)); const ctx = ctxOf(root, { world: 4 }); const res = await preflight(ctx); assert.doesNotMatch(JSON.stringify(ctx.lines), /SECRET-2/); return [res.ok, about(ctx)]; };
  // (the key of one may stand in its address and the other's in a file of its own: the provider is the same)
  assert.deepEqual([await run(PRIMARY, new URL(PRIMARY).origin), await run(PUBLIC, `${PUBLIC}/`)], [[true, []], [true, []]]);
  assert.deepEqual(await run(PUBLIC, OTHER), [false, ['FAIL keeper.toml']]);
  assert.deepEqual([await run(PRIMARY, OTHER), await run(OTHER, PUBLIC)], [[true, ['WARN keeper.toml']], [true, ['WARN keeper.toml']]]);
});

test('(G-16) keeper.toml: a blank fallback entry is skipped like the keeper skips it; a blank rpc[0] is a FAIL', async () => {
  const run = async (rpc) => { const { root } = readyHost(); editCred(root, 'keeper.toml', (t) => t.replace(/^rpc = .*$/m, `rpc = ${rpc}`)); const ctx = ctxOf(root, { world: 4 }); const res = await preflight(ctx); return { res, ctx }; };
  const blank = await run(`["${PRIMARY}", ""]`);
  assert.deepEqual(levels(blank.ctx, 'FAIL'), []);
  assert.ok(levels(blank.ctx, 'WARN').includes('keeper.toml: rpc has one URL (blank entries are dropped): the keeper runs without a fallback'));
  const mid = await run(`["${PRIMARY}", " ", "${PUBLIC}"]`);
  assert.equal(mid.res.ok, true);
  assert.ok(!levels(mid.ctx, 'WARN').some((l) => l.startsWith('keeper.toml')), 'two URLs are left');
  const first = await run(`["", "${PUBLIC}"]`);
  assert.ok(levels(first.ctx, 'FAIL').includes('keeper.toml: rpc[0] is blank: the keeper has no chain without its primary'));
  // positions in the lines are the file's own (the blank one keeps its index)
  const bad = await run(`["${PRIMARY}", "", "https://api.testnet.solana.com"]`);
  assert.ok(levels(bad.ctx, 'FAIL').some((l) => /keeper\.toml rpc\[2\]: its host names another cluster/.test(l)), levels(bad.ctx, 'FAIL').join('\n'));
});

test('a release from before G-15 / G-16 (its own keeper.toml template has no cluster line): preflight FAILs on what its binaries refuse', async () => {
  const older = { files: { [KEEPER_TEMPLATE]: oldKeeperTemplate() } };
  const newer = { files: { [KEEPER_TEMPLATE]: fs.readFileSync(path.join(REPO, KEEPER_TEMPLATE), 'utf8') } };
  const rel = (h) => path.join(h.root, 'opt/wylls/releases', h.c3);
  assert.equal(releaseKnowsClusterGuard(rel(readyHost(older))), false);
  assert.equal(releaseKnowsClusterGuard(rel(readyHost(newer))), true);
  assert.equal(releaseKnowsClusterGuard(rel(readyHost())), null, 'no template in the release: nothing is claimed');
  const run = async (opts, mutate = () => {}) => { const h = readyHost(opts); mutate(h.root); const ctx = ctxOf(h.root, { world: 4 }); const res = await preflight(ctx); return { res, fails: levels(ctx, 'FAIL'), warns: levels(ctx, 'WARN') }; };
  const emptyFb = (root) => editCred(root, 'rpc.env', (t) => t.replace(/^WYLLS_RPC_FALLBACK=.*$/m, 'WYLLS_RPC_FALLBACK='));
  // the new keeper.toml (cluster named) on an old keeper: an unknown key, the keeper would not start
  const a = await run(older);
  assert.deepEqual(a.fails.filter((l) => !l.startsWith('preflight')), ['keeper.cluster: keeper.toml names the cluster but the current release is from before G-15: its frontier-keeper refuses `cluster` / `expected_genesis_hash` as an unknown key and will not start (activate a newer release first)']);
  // an empty fallback on an old herald: it would not start
  const b = await run(older, emptyFb);
  assert.ok(b.fails.some((l) => /^rpc\.env: WYLLS_RPC_FALLBACK is empty but wylls-herald\.service passes --rpc-fallback \$\{WYLLS_RPC_FALLBACK\} and the current release is from before G-16/.test(l)), b.fails.join('\n'));
  assert.ok(!b.warns.some((l) => l.startsWith('rpc.env')));
  // a blank keeper fallback entry on an old keeper
  const c = await run(older, (root) => editCred(root, 'keeper.toml', (t) => t.replace(/^rpc = .*$/m, `rpc = ["${PRIMARY}", ""]`)));
  assert.ok(c.fails.some((l) => /^keeper\.toml: rpc has a blank fallback entry and the current release is from before G-16/.test(l)));
  // the same settings on a release that has both: ready
  const d = await run(newer, emptyFb);
  assert.deepEqual(d.fails, []);
  assert.equal(d.res.ok, true);
});

test('the templates say what the Rust herald / keeper do (source pins: G-15 key names and hash, G-16 blank rule)', () => {
  const src = (f) => fs.readFileSync(path.join(REPO, 'frontier-node/crates', f), 'utf8');
  assert.ok(src('fclient/src/cluster.rs').includes(`"${DEVNET_GENESIS}"`), 'devnet\'s genesis hash is the one fclient::cluster expects');
  const cfg = src('keeper/src/config.rs');
  assert.ok(cfg.includes('c.cluster = label("cluster")?;') && cfg.includes('c.expected_genesis_hash = label("expected_genesis_hash")?;'), 'keeper.toml keys cluster / expected_genesis_hash');
  assert.ok(cfg.includes('return Err(format!("unknown key `{k}`"));'), 'an older keeper refuses the key: why preflight looks at the release');
  assert.ok(cfg.includes('.filter(|(i, u)| *i == 0 || !u.trim().is_empty())'), 'blank rpc[1..] dropped, rpc[0] kept');
  assert.match(src('herald/src/main.rs'), /const BLANK_OK: \[&str; \d+\] = \["rpc-fallback", "expected-genesis-hash"[^\]]*\];/, 'the herald reads a blank --rpc-fallback as none');
  assert.ok(src('fclient/src/rpc.rs').includes('.filter(|u| !u.is_empty())'), 'parse_fallbacks skips blank items');
  // … and no template or unit comment still says the herald refuses the empty value
  const herald = fs.readFileSync(path.join(PROD, 'systemd/wylls-herald.service'), 'utf8');
  assert.match(herald, /An EMPTY WYLLS_RPC_FALLBACK = no fallback\s+# \(G-16\)/);
  const rpcEnv = fs.readFileSync(path.join(PROD, 'env/rpc.env.example'), 'utf8');
  assert.match(rpcEnv, /EMPTY \(`WYLLS_RPC_FALLBACK=`, also blank or only commas\) = no fallback URL configured/);
  const rpcJson = JSON.parse(fs.readFileSync(path.join(PROD, 'rpc/rpc-endpoints.example.json'), 'utf8'));
  assert.match(rpcJson.services.herald.emptyFallback, /^G-16: an EMPTY WYLLS_RPC_FALLBACK .* is no fallback/);
  assert.match(rpcJson.services.keeper.clusterGuard, /cluster = "devnet"/);
  assert.equal(rpcJson.genesisHash, DEVNET_GENESIS);
  for (const [name, t] of [['wylls-herald.service', herald], ['rpc.env.example', rpcEnv], ['rpc-endpoints.example.json', JSON.stringify(rpcJson)]]) {
    assert.doesNotMatch(t, /refuses an (?:EMPTY|empty)\s+(?:# )?--rpc-fallback|herald refuses to start|none in the binary/, name);
  }
});

test('preflight: a Mach-O (Mac) or aarch64 binary in the release is a FAIL — the Mac\'s binaries do not run on the VPS', async () => {
  for (const [bin, kind] of [[MACHO, 'mach-o'], [elf(183), 'elf-other']]) {
    const r = makeRepo();
    const root = mk('root');
    install(ctxOf(root, { world: 4 })); fillConfig(root);
    const art = makeArtefact(r.c1, { herald: bin });
    stageOne(root, r, r.c1, { artefact: art });
    activate(ctxOf(root, { release: r.c1 }));
    const ctx = ctxOf(root, { world: 4 });
    await preflight(ctx);
    assert.ok(levels(ctx, 'FAIL').some((l) => l.includes(`bin/frontier-herald is ${kind}, not an x86_64 Linux ELF`)), levels(ctx, 'FAIL').join('\n'));
  }
});

test('preflight --rpc-genesis: every configured URL must answer devnet\'s genesis hash; another cluster or a dead URL is a FAIL', async () => {
  const { root } = readyHost();
  const asked = [];
  const fetchOf = (answers) => async (url, init) => { asked.push([url, JSON.parse(init.body).method, init.redirect]); const a = answers[url]; if (!a) throw new TypeError(`fetch failed ${url}`); return a; };
  const ok = (g) => ({ ok: true, status: 200, json: async () => ({ result: g }) });
  const good = ctxOf(root, { world: 4, rpcGenesis: true, fetch: fetchOf({ [PRIMARY]: ok(DEVNET_GENESIS), [PUBLIC]: ok(DEVNET_GENESIS) }) });
  assert.equal((await preflight(good)).ok, true);
  assert.deepEqual(asked, [[PRIMARY, 'getGenesisHash', 'manual'], [PUBLIC, 'getGenesisHash', 'manual']], 'each distinct URL once, one read-only method, no redirect followed');
  const wrong = ctxOf(root, { world: 4, rpcGenesis: true, fetch: fetchOf({ [PRIMARY]: ok(MAINNET_GENESIS), [PUBLIC]: ok(DEVNET_GENESIS) }) });
  assert.equal((await preflight(wrong)).ok, false);
  assert.ok(levels(wrong, 'FAIL').some((l) => /rpc\.genesis: rpc\.env WYLLS_RPC_PRIMARY: its genesis hash is NOT devnet/.test(l)));
  const dead = ctxOf(root, { world: 4, rpcGenesis: true, fetch: fetchOf({ [PUBLIC]: { ok: false, status: 429 } }) });
  await preflight(dead);
  const f = levels(dead, 'FAIL');
  assert.ok(f.some((l) => /WYLLS_RPC_PRIMARY: could not be asked \(unreachable\)/.test(l)) && f.some((l) => /could not be asked \(HTTP 429\)/.test(l)), f.join('\n'));
  assert.ok(!JSON.stringify([...good.lines, ...wrong.lines, ...dead.lines]).includes(SECRET));
});

test('activate → upgrade → rollback: atomic link, restart order, keeper journal backup, history; a tampered release is refused', () => {
  const r = makeRepo();
  const root = mk('root');
  stageOne(root, r, r.c1); stageOne(root, r, r.c2);
  const sd = fakeSystemd(root);
  const first = activate(ctxOf(root, { release: r.c1, spawn: sd.spawn, systemctl: 'systemctl-stand-in' }));
  assert.equal(first.switched, true); assert.equal(first.from, null);
  assert.equal(fs.readlinkSync(path.join(root, 'opt/wylls/current')), path.join('releases', r.c1), 'a relative link: the same under any root');
  // the keeper's journal exists now
  const ks = path.join(root, 'var/lib/wylls/keeper'); fs.mkdirSync(ks, { recursive: true });
  fs.writeFileSync(path.join(ks, 'keeper.journal.sqlite'), 'journal-at-c1'); fs.writeFileSync(path.join(ks, 'keeper.journal.sqlite-wal'), 'wal');
  sd.calls.length = 0;
  const up = activate(ctxOf(root, { release: r.c2, spawn: sd.spawn, systemctl: 'systemctl-stand-in', now: () => new Date('2026-12-24T03:04:05Z') }));
  assert.equal(up.switched, true); assert.equal(up.failed, null); assert.equal(currentRelease(ctxOf(root)), r.c2);
  const acts = sd.calls.filter((c) => !c.startsWith('is-active'));
  assert.deepEqual(acts, ['daemon-reload', 'restart wylls-herald.service', 'stop wylls-keeper.service', 'start wylls-keeper.service',
    'restart wylls-world4-judges.service', 'restart wylls-gateway.service', 'restart wylls-mcp-public.service', 'restart wylls-ai-supervisor.service']);
  assert.ok(!sd.calls.some((c) => /tunnel|status|world-goals\.service$/.test(c) && !c.startsWith('is-active')), 'the tunnel, the timer and a unit that is not running are left alone');
  assert.equal(up.journalBackup, `/var/lib/wylls/keeper/backup/20261224T030405Z-${r.c1.slice(0, 12)}`);
  assert.equal(fs.readFileSync(path.join(root, up.journalBackup, 'keeper.journal.sqlite'), 'utf8'), 'journal-at-c1');
  assert.ok(fs.existsSync(path.join(root, up.journalBackup, 'keeper.journal.sqlite-wal')));
  assert.equal(activate(ctxOf(root, { release: r.c2, spawn: sd.spawn, systemctl: 'x' })).switched, false, 'already current: nothing restarted');
  // rollback: back to c1 from the history, restarted the same way, the journal NOT restored
  fs.writeFileSync(path.join(ks, 'keeper.journal.sqlite'), 'journal-at-c2');
  sd.calls.length = 0;
  const rb = ctxOf(root, { spawn: sd.spawn, systemctl: 'x' });
  const back = rollback(rb);
  assert.equal(back.to, r.c1); assert.equal(currentRelease(ctxOf(root)), r.c1);
  assert.deepEqual(sd.calls.filter((c) => !c.startsWith('is-active')).map((c) => c.split(' ')[0]), ['daemon-reload', 'restart', 'restart', 'restart', 'restart', 'restart', 'restart']);
  assert.equal(fs.readFileSync(path.join(ks, 'keeper.journal.sqlite'), 'utf8'), 'journal-at-c2', 'never restored by the tool');
  assert.ok(levels(rb, 'NOTE').some((l) => l.includes(up.journalBackup) && /NOT restored/.test(l)));
  assert.deepEqual(readHistory(ctxOf(root)).map((h) => h.action), ['activate', 'activate', 'journal-backup', 'rollback']);
  const st = status(ctxOf(root));
  assert.equal(st.current, r.c1); assert.deepEqual(st.releases, [r.c1, r.c2].sort());
  // a release changed after staging is never activated; nothing moves
  fs.appendFileSync(path.join(root, 'opt/wylls/releases', r.c2, 'bin/frontier-keeper'), 'x');
  assert.throws(() => activate(ctxOf(root, { release: r.c2, spawn: sd.spawn, systemctl: 'x' })), /does not match its SHA256SUMS \(changed: bin\/frontier-keeper\): not activated/);
  assert.equal(currentRelease(ctxOf(root)), r.c1);
  assert.throws(() => rollback(ctxOf(root, { to: r.c2, spawn: sd.spawn, systemctl: 'x' })), /old release does not match its SHA256SUMS/);
  assert.throws(() => activate(ctxOf(root, { release: 'f'.repeat(40) })), /is not staged/);
  assert.throws(() => rollback(ctxOf(root, { to: r.c1 })), /that is the current release/);
});

test('activate: a unit that does not come back → automatic rollback to the release before (link and services); --no-auto-rollback keeps the failure', () => {
  const r = makeRepo();
  const root = mk('root');
  stageOne(root, r, r.c1); stageOne(root, r, r.c2);
  const sd = fakeSystemd(root, { dieOn: { [r.c2]: ['wylls-gateway.service'] } });
  const o = { spawn: sd.spawn, systemctl: 'x', waitS: 4 };
  activate(ctxOf(root, { ...o, release: r.c1 }));
  sd.calls.length = 0;
  const ctx = ctxOf(root, { ...o, release: r.c2 });
  const res = activate(ctx);
  assert.equal(res.rolledBack, true); assert.equal(res.failed, 'wylls-gateway.service'); assert.equal(res.rollbackFailed, null);
  assert.equal(currentRelease(ctxOf(root)), r.c1, 'the link is back');
  const acts = sd.calls.filter((c) => !c.startsWith('is-active')).map((c) => c.replace(/wylls-|\.service/g, ''));
  assert.deepEqual(acts, ['daemon-reload', 'restart herald', 'stop keeper', 'start keeper', 'restart world4-judges', 'restart gateway',
    'daemon-reload', 'restart herald', 'restart keeper', 'restart world4-judges', 'reset-failed gateway', 'restart gateway', 'restart mcp-public', 'restart ai-supervisor'],
  'the upgrade stops at the gateway; the rollback restarts everything on the old release, the dead gateway included');
  assert.ok(sd.up.has('wylls-gateway.service'), 'the gateway runs again on the old release');
  assert.ok(levels(ctx, 'FAIL').some((l) => /wylls-gateway\.service did not come back within 4 s/.test(l)));
  assert.deepEqual(readHistory(ctxOf(root)).map((h) => h.action), ['activate', 'activate', 'auto-rollback']);
  // --no-auto-rollback: stays on the new release, failed, for a person to look at
  const keep = activate(ctxOf(root, { ...o, release: r.c2, noAutoRollback: true }));
  assert.equal(keep.rolledBack, false); assert.equal(keep.failed, 'wylls-gateway.service'); assert.equal(currentRelease(ctxOf(root)), r.c2);
  // then a manual rollback (the history names c1)
  assert.ok(!sd.up.has('wylls-gateway.service'));
  assert.equal(rollback(ctxOf(root, o)).to, r.c1);
  assert.ok(sd.up.has('wylls-gateway.service'), 'the manual rollback starts the unit the failed activate left dead');
});

test('activate and rollback: a keeper that died and waits for its next start is meant to run: its journal is kept, it starts on the new release, and has to stay up there', () => {
  const K = 'wylls-keeper.service', r = makeRepo(), root = mk('root'), dieOn = {}, sd = fakeSystemd(root, { dieOn }), o = { spawn: sd.spawn, systemctl: 'x', waitS: 4 }; stageOne(root, r, r.c1); stageOne(root, r, r.c2);
  const dead = () => { sd.up.delete(K); sd.waits.add(K); sd.calls.length = 0; }, acts = () => sd.calls.filter((c) => c.endsWith(K) && !c.startsWith('is-active')).map((c) => c.split(' ')[0]);
  activate(ctxOf(root, { ...o, release: r.c1 })); const state = path.join(root, 'var/lib/wylls/keeper'); fs.mkdirSync(state, { recursive: true }); fs.writeFileSync(path.join(state, 'keeper.journal.sqlite'), 'made up');
  dead(); const up = activate(ctxOf(root, { ...o, release: r.c2 })); assert.equal(up.failed, null); assert.ok(up.restarted.includes(K)); assert.deepEqual(acts().slice(-2), ['stop', 'start']); assert.ok(up.journalBackup, 'the journal is kept'); assert.ok(sd.up.has(K));
  dead(); rollback(ctxOf(root, o)); assert.ok(sd.up.has(K)); assert.equal(acts().at(-1), 'restart');
  dieOn[r.c2] = [K]; dead(); const bad = activate(ctxOf(root, { ...o, release: r.c2 })); assert.deepEqual([bad.failed, bad.rolledBack, bad.rollbackFailed], [K, true, null]); assert.ok(sd.up.has(K), 'it runs on the release before');
});

test('activate: a herald that has to go through its whole history opens its port late. That is waited for before the next one starts; one that ends meanwhile, or never answers, is no herald', async () => {
  const r = makeRepo(), root = mk('root'), env = path.join(root, 'etc/wylls/world.env'), history = path.join(root, 'var/lib/wylls/herald/data/findex/archive/manifest.json'), H = 'wylls-herald.service'; stageOne(root, r, r.c1); stageOne(root, r, r.c2);
  for (const [f, t] of [[env, 'HERALD_PORT=41240\n'], [history, '{"next_seq":7086}\n']]) { fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, t); }
  const sd = fakeSystemd(root); let answers = 5, asked = [], clock = Date.now(), lasts = 0; // (`lasts`: how long each question takes, s)
  const o = { systemctl: 'x', portShift: 300, spawn: (cmd, args) => { if (cmd === 'x') return sd.spawn(cmd, args); assert.deepEqual([cmd, args[0]], [process.execPath, '-e']); asked.push(args[1]); clock += lasts * 1000; sd.calls.push('asked'); if (answers === 'ends') sd.up.delete(H); return { status: asked.length === answers ? 0 : 1 }; } };
  const run = (how, more) => { answers = how; asked = []; sd.calls.length = 0; const ctx = ctxOf(root, { ...o, ...more }), res = activate(ctx); return [res, sd.calls.filter((c) => !c.startsWith('is-active')).map((c) => c.replace(/wylls-|\.service/g, '')), levels(ctx, 'FAIL')]; };
  const [up, calls] = run(5, { release: r.c1 }); assert.equal(up.failed, null); assert.deepEqual(calls.slice(0, 9), ['daemon-reload', 'restart herald', ...Array(5).fill('asked'), 'stop keeper', 'start keeper']);
  // that question, to a herald that answers, to one that does not know yet, and to none
  const question = asked[0]; assert.match(question, /^fetch\('http:\/\/127\.0\.0\.1:41540\/h\/status'/); let says = 200; const s = http.createServer((q, a) => { a.writeHead(q.url === '/h/status' ? says : 404).end('{}'); }).unref(); await new Promise((ok) => { s.listen(0, '127.0.0.1', ok); });
  const put = () => new Promise((ok) => { spawn(process.execPath, ['-e', question.replace(':41540/', `:${port}/`)]).on('close', ok); }), { port } = s.address(); assert.equal(await put(), 0); says = 503; assert.equal(await put(), 1); await new Promise((ok) => { s.close(ok); }); assert.equal(await put(), 1);
  // (60 s, and one more for every hundred transactions; or what the person says. A question that is taken and never answered lasts 5 s: they are part of the wait)
  for (const [more, s, times, each = 0] of [[{}, 131, 66], [{ waitS: 10 }, 10, 6], [{ waitS: 10 }, 10, 2, 5]]) { lasts = each; const [never, , fails] = run('never', { release: r.c2, noAutoRollback: true, now: () => new Date(clock), ...more }); assert.equal(never.failed, H); assert.equal(asked.length, times); assert.match(fails[0], new RegExp(`herald\\.service did not come back within ${s} s`)); assert.equal(rollback(ctxOf(root, { ...o, spawn: sd.spawn, portShift: 300 })).failed, null); }
  const [dead] = run('ends', { release: r.c2, noAutoRollback: true }); assert.equal(dead.failed, H); assert.equal(asked.length, 1, 'it is not asked again when it does not run any more');
  // never the services of this machine
  sd.up.add(H); assert.throws(() => run(1, { release: r.c1, portShift: undefined }), /needs --port-shift/); for (const a of [['--port-shift', '300'], ['--root', '/', '--port-shift', '300'], ['--root', '/x', '--port-shift', '0']]) assert.throws(() => parseArgs(['activate', ...a]), /rehearsal under --root/);
});

test('world-move: a service that died and waits for its next start is started at once; and before it is off for good, `back` does not say that the old machine may start', async () => {
  const K = 'wylls-keeper.service', root = mk('root'), sd = fakeSystemd(root, { active: [] }), o = { go: true, root, systemctl: 'x', spawn: sd.spawn, quiet: true, waitS: 1 };
  const up = () => bringUp(moveTools(o), o, K, async () => ''), acts = () => sd.calls.splice(0).filter((c) => !c.startsWith('is-active')), back = (spawn = sd.spawn) => move(['back', '--go', '--root', root, '--systemctl', 'x'], { spawn, quiet: true });
  sd.waits.add(K); await up(); assert.ok(sd.up.has(K)); assert.deepEqual(acts(), [`stop ${K}`, `reset-failed ${K}`, `enable --now ${K}`]);
  await up(); assert.deepEqual(acts(), [`enable --now ${K}`], 'one that runs is left alone');
  sd.up.delete(K); sd.waits.add(K); assert.equal((await back()).ok, true); assert.deepEqual([...sd.up, ...sd.waits], []);
  for (const says of ['active', 'activating', 'deactivating']) await assert.rejects(back((cmd, args) => (args[0] === 'is-active' ? { status: says === 'active' ? 0 : 3, stdout: `${says}\n` } : { status: 1, stdout: '' })), /must NOT start yet/, says);
});

test('world-move: the judges of a first try are no world that runs here. Only the keeper is, and without it nothing starts from an old copy', async () => {
  const root = mk('root'), sd = fakeSystemd(root, { active: ['wylls-world4-judges.service'] }), hours = (n) => new Date(Date.now() - n * 3_600_000).toISOString();
  fs.mkdirSync(path.join(root, 'etc/wylls'), { recursive: true }); fs.writeFileSync(path.join(root, 'etc/wylls/move.json'), JSON.stringify({ state: { at: hours(29), takenAt: hours(30) }, began: hours(29) }));
  const go = () => move(['cutover', 'writers', '--old-machine-stopped', '--go', '--root', root, '--systemctl', 'x'], { spawn: sd.spawn, quiet: true });
  await assert.rejects(go(), /taken \S+, 30 hours ago, the keeper was started here \S+, and does not run now\. /); assert.ok(sd.calls.every((c) => c.startsWith('is-active')), 'nothing is started');
  // (it runs: what lies here is its own, and the step goes on to the herald, which this made-up server does not have)
  sd.up.add('wylls-keeper.service'); await assert.rejects(go(), /world\.env has no HERALD_PORT/);
});

test('cutover writers: what the herald says last must be there, and this server\'s own keeper is no other\'s, also when the step that started it was cut off', async () => {
  const root = mk('root'), K = 'wylls-keeper.service', sd = fakeSystemd(root, { active: [] }), etc = (f, t) => { const p = path.join(root, 'etc/wylls', f); fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, t); };
  const world = moveTools({ root, systemctl: 'x', spawn: sd.spawn, quiet: true }).world, hours = (n) => new Date(Date.now() - n * 3_600_000).toISOString();
  let settled = null, silent = false, n = 0;
  const s = http.createServer((q, a) => {
    if (q.url === '/h/season') return a.end(JSON.stringify({ programId: world.program, season: world.world }));
    if (silent && ++n % 2 === 0) return q.socket.destroy(); // (it answers the first question, and then no more)
    a.end(JSON.stringify({ foldedThrough: 9, settling: { lastSettledAt: settled }, ingest: { state: 'ok', backlog: 0, coverage: { state: 'unverifiable', range: { firstSlot: world.origin.slot, lastSlot: world.origin.slot + 9 } } } }));
  });
  await new Promise((ok) => { s.listen(0, '127.0.0.1', ok); }); const { port } = s.address();
  etc('world.env', `HERALD_PORT=${port - 1}\nWYLLS_PROGRAM=${world.program}\nWYLLS_SEASON=${world.world}\n`);
  const feed = path.join(root, 'var/lib/wylls/keeper/keeper.journal.sqlite.feed'); fs.mkdirSync(feed, { recursive: true }); for (const f of ['manifest.json', 'seg-000001.log']) fs.writeFileSync(path.join(feed, f), '{}'); // (the manifest stays fresh: the real keeper writes a new one at every start)
  const go = async (state, { keeper, at = null, mute = false, wrote = hours(0) } = {}) => {
    if (wrote) fs.utimesSync(path.join(feed, 'seg-000001.log'), new Date(wrote), new Date(wrote)); etc('move.json', JSON.stringify(state)); settled = at && Math.floor(Date.parse(at) / 1000); silent = mute; n = 0; sd.up.clear(); sd.waits.clear(); if (keeper) sd[keeper].add(K);
    try { await move(['cutover', 'writers', '--old-machine-stopped', '--go', '--root', root, '--systemctl', 'x', '--port-shift', '1', '--wait-s', '1'], { spawn: sd.spawn, quiet: true }); return ''; } catch (e) { return e.message; }
  };
  try {
    const copy = { state: { at: hours(2), takenAt: hours(2) } }, old = { state: { at: hours(30), takenAt: hours(30) } }, on = /the preflight is not clean: nothing was started/; // (this server has nothing else: as far as the step can come)
    assert.match(await go(copy), on); assert.match(await go(copy, { at: hours(1) }), /a turn was settled at \S+, (?:59|60) minutes after the copy was taken/);
    assert.match(await go(copy, { at: hours(1), mute: true }), /the herald is not ready: \/h\/status answers nothing/);
    for (const keeper of ['up', 'waits']) assert.match(await go(copy, { at: hours(1), keeper }), on, keeper);
    for (const done of [{ began: hours(1.9) }, { began: hours(1.9), writers: hours(1.9) }]) { // (`back` forgotten: the old machine went on after the keeper here had ended)
      assert.match(await go({ ...copy, ...done }, { at: hours(1), wrote: hours(1.8) }), /minutes after the keeper here wrote down for the last time/); assert.match(await go({ ...copy, ...done }, { at: hours(1), wrote: hours(1) }), on);
      const seg = path.join(feed, 'seg-000001.log'); fs.renameSync(seg, `${feed}.away`); // (a store that was put away)
      assert.match(await go({ ...copy, ...done }, { at: hours(1), wrote: null }), /nobody can tell \(its store has no seg-\* file\)/); fs.renameSync(`${feed}.away`, seg);
    }
    assert.match(await go(old, { keeper: 'up' }), on); assert.match(await go({ ...old, began: hours(29) }, { keeper: 'waits' }), /has died: systemd starts it again within minutes\. Did it settle turns here[^]*newer state[^]*old machine/);
  } finally { s.closeAllConnections(); await new Promise((ok) => { s.close(ok); }); }
});

test('world-move settings (install.sh ends with it): a world.env without the world\'s first transaction is not "all filled", and the line to write is named', () => {
  const { root, c3 } = readyHost(), file = path.join(root, 'etc/wylls/world.env'), whole = fs.readFileSync(file, 'utf8'), line = /^HERALD_ORIGIN_ARGS=--origin \w{80,}$/m.exec(whole)[0];
  const said = () => { const r = spawnSync(process.execPath, [path.join(PROD, 'bootstrap/world-move.mjs'), 'settings', '--commit', c3, '--go', '--root', root], { encoding: 'utf8' }); return [r.status, r.stdout.split('\n').filter((l) => l.startsWith('TODO') && l.includes('HERALD_ORIGIN_ARGS'))]; };
  assert.deepEqual(said()[1], []);
  for (const to of ['', 'HERALD_ORIGIN_ARGS=', 'HERALD_ORIGIN_ARGS=--origin another']) { fs.writeFileSync(file, whole.replace(line, to)); const [code, todo] = said(); assert.equal(code, 3, to); assert.equal(todo.length, 1, to); assert.ok(todo[0].endsWith(`: ${line}`), todo[0]); }
});

test('world-move settings: a backup.env that names a program or settings that are not on this server is said while the old machine still runs', () => {
  const { root, c3 } = readyHost(), at = (f) => path.join(root, f), put = (f, t, mode = 0o600) => { fs.mkdirSync(path.dirname(at(f)), { recursive: true }); fs.writeFileSync(at(f), t, { mode }); };
  const said = (line) => { put('etc/wylls/backup.env', `WYLLS_BACKUP_SEND=${line}\n`); const r = spawnSync(process.execPath, [path.join(PROD, 'bootstrap/world-move.mjs'), 'settings', '--commit', c3, '--go', '--root', root], { encoding: 'utf8' }); return [r.status, r.stdout.split('\n').filter((l) => l.startsWith('TODO') && l.includes('backup.env'))]; };
  const line = '/opt/made-up/send --config /var/lib/wylls/backup/made-up.conf {} away:b', [code, both] = said(line);
  assert.equal(code, 3); assert.equal(both.length, 2); assert.match(both[0], /\/etc\/wylls\/backup\.env, WYLLS_BACKUP_SEND: \/opt\/made-up\/send is not on this server/); assert.match(both[1], /\/var\/lib\/wylls\/backup\/made-up\.conf is not there/);
  put('opt/made-up/send', '#!/bin/sh\n'); assert.equal(said(line)[1].length, 2, 'a file that nobody can start is no program');
  fs.chmodSync(at('opt/made-up/send'), 0o755); assert.equal(said(line)[1].length, 1); put('var/lib/wylls/backup/made-up.conf', ''); assert.match(said(line)[1].join(), /made-up\.conf is not there, or it is empty/, 'step 8 makes it empty before it is filled in');
  put('var/lib/wylls/backup/made-up.conf', '[away]\n'); assert.deepEqual(said(line)[1], []);
  for (const l of ['none', '']) assert.deepEqual(said(l)[1], [], l);
});

test('world-move: the opened copy that `cutover state` was given has every wallet\'s key in it: `where` names it for as long as it lies there', () => {
  const { root } = readyHost(), dir = mk('opened'), at = '2026-12-30T00:00:00.000Z';
  const said = (state, more) => { fs.writeFileSync(path.join(root, 'etc/wylls/move.json'), JSON.stringify({ state, ...more })); const r = spawnSync(process.execPath, [path.join(PROD, 'bootstrap/world-move.mjs'), 'where', '--root', root], { encoding: 'utf8' }); assert.equal(r.status, 0, r.stderr); return r.stdout.split('\n').filter((l) => /^TODO +opened/.test(l)); };
  const state = { at, takenAt: at, lastCopy: true, residents: false };
  const [line, ...more] = said({ ...state, from: dir }); assert.ok(line.includes(dir) && /every wallet's key/.test(line), line); assert.deepEqual(more, []);
  assert.deepEqual(said(state), [], 'one from before this line');
  // (what `back` leaves of a try that was given up; and a second try beside it)
  assert.equal(said(undefined, { before: at, opened: [dir] }).length, 1); const two = mk('opened'); assert.equal(said({ ...state, from: two }, { before: at, opened: [dir] }).length, 2);
  fs.rmSync(dir, { recursive: true }); assert.deepEqual(said({ ...state, from: dir }, { opened: [dir] }), []);
});

test('world-move: `cutover state` remembers which opened copy it was given and names it at once, asked again too; `back` keeps it', () => {
  const { root } = readyHost(), dir = madeUpBundle(path.join(mk('bundle'), 'opened')), memory = () => JSON.parse(fs.readFileSync(path.join(root, 'etc/wylls/move.json'), 'utf8'));
  fs.rmSync(path.join(root, 'etc/wylls/credentials/keeper.toml')); // (the one of this file's made-up server; on a real one step 7 has written it, and this step replaces it)
  const named = (...a) => { const r = spawnSync(process.execPath, [path.join(PROD, 'bootstrap/world-move.mjs'), ...a, '--go', '--root', root], { encoding: 'utf8' }); assert.equal(r.status, 0, r.stdout + r.stderr); return r.stdout.split('\n').filter((l) => /^TODO +opened/.test(l) && l.includes(dir)).length; };
  const state = ['cutover', 'state', '--from', dir]; assert.equal(named(...state), 1); assert.equal(memory().state.from, dir); assert.equal(named(...state), 1, 'done already');
  assert.equal(named('back'), 1); assert.deepEqual([memory().state, memory().opened], [undefined, [dir]]);
  fs.rmSync(dir, { recursive: true }); assert.equal(named('back'), 0);
});

test('world-move: the tunnel\'s program lies in the release, on no PATH, and the tool is started out of the stage directory: settings and `cutover public` ask it there, and without it neither goes on. Then the door opens, and the first backup and the first look may take as long as their units allow', async () => {
  const { root, c3 } = readyHost(), at = (f) => path.join(root, f), [w, m] = ['world4.example.org', 'mcp.example.org'], asked = at('asked'), program = at(`opt/wylls/releases/${c3}/bin/cloudflared`), current = at('opt/wylls/current'), link = fs.readlinkSync(current);
  // (in the real one's words: `cloudflared tunnel --config F ingress validate`, and `… ingress rule URL`)
  fs.writeFileSync(program, `#!/bin/sh\necho "$*" >> '${asked}'\ncase "$*" in *' ingress validate') echo OK ;; *' https://${m}/public/mcp') echo 'Matched rule #1' ;; *' https://${w}/'*) echo 'Matched rule #0' ;; *) echo 'Matched rule #2' ;; esac\n`, { mode: 0o755 });
  const sd = fakeSystemd(root, { active: [...RESTART_ORDER, 'nginx.service', 'wylls-tunnel.service', 'wylls-status.timer', 'wylls-backup.timer'] }), limit = {}, units = ['wylls-backup.service', 'wylls-status.service'];
  const spawn = (cmd, args, more) => { if (args[0] === 'start') { limit[args[1]] = more.timeout / 1000; if (args[1] === units[1]) fs.writeFileSync(at('var/lib/wylls/status/last.json'), JSON.stringify({ overall: 'OK', at: new Date().toISOString() })); } return sd.spawn(cmd, args); };
  const bare = mk('bare'), run = async (...a) => { fs.rmSync(asked, { force: true }); const was = process.env.PATH; process.env.PATH = bare; try { return (await move([...a, '--go', '--root', root, '--systemctl', 'x', '--port-shift', String(shift)], { spawn, quiet: true })).ok; } catch (e) { return e.message; } finally { process.env.PATH = was; } };
  let shift = 9000 + (process.pid % 9000); const tunnel = http.createServer((q, a) => { a.writeHead(q.url === '/ready' ? 200 : 404).end(); });
  const settings = () => run('settings', '--commit', c3, '--world-host', w, '--mcp-host', m, '--tunnel-id', '00000000-0000-4000-8000-000000000000'), door = () => run('cutover', 'public'), times = () => fs.existsSync(asked) && fs.readFileSync(asked, 'utf8').trim().split('\n').length;
  // step 7 of a first install: there is no current release yet
  fs.rmSync(current); assert.equal(await settings(), true); assert.equal(times(), 7); fs.symlinkSync(link, current);
  // step 14 (as far as this made-up server can come)
  fs.writeFileSync(at('etc/wylls/move.json'), '{"writers":"2026-12-27T00:00:00.000Z"}'); assert.match(await door(), /cloudflared-tunnel\.json is missing/); assert.equal(times(), 7);
  fs.renameSync(program, `${program}.away`); assert.equal(await settings(), false); assert.match(await door(), /^the edge files are not right\. The door /); fs.renameSync(`${program}.away`, program);
  // (a backup that cannot leave is said before anything of the door is started, not after)
  for (const [f, t] of [['credentials/cloudflared-tunnel.json', '{}'], ['backup-recipient.pem', 'made up'], ['backup.env', 'WYLLS_BACKUP_SEND=/opt/made-up/send {} away\n']]) fs.writeFileSync(at(`etc/wylls/${f}`), t);
  { const before = sd.calls.length; assert.match(await door(), /backup\.env, WYLLS_BACKUP_SEND: \/opt\/made-up\/send is not on this server/); assert.deepEqual(sd.calls.slice(before).filter((c) => !c.startsWith('is-active')), []); }
  // … and to its end
  for (const [f, t] of [['credentials/cloudflared-tunnel.json', '{}'], ['backup-recipient.pem', 'made up'], ['backup.env', 'WYLLS_BACKUP_SEND=none\n']]) fs.writeFileSync(at(`etc/wylls/${f}`), t); fs.mkdirSync(at('var/lib/wylls/status'), { recursive: true });
  while (!await new Promise((ok) => { tunnel.once('error', () => ok(false)).listen(41160 + shift, '127.0.0.1', () => ok(true)); })) shift += 1; // (its port is a fixed one: any distance that is free)
  try { assert.equal(await door(), true); } finally { await new Promise((ok) => { tunnel.close(ok); }); }
  for (const u of units) { const own = Number(/^TimeoutStartSec=(\d+)$/m.exec(fs.readFileSync(path.join(PROD, 'systemd', u), 'utf8'))[1]); assert.ok(limit[u] > own, `${u}: systemd gives it ${own} s, the tool ${limit[u]}`); }
});

test('world-move cutover public: the door opens last. Whatever stops the step before is said with the door closed, and a stop after it says that the door IS open, and how it is closed; `where` asks systemd too', async () => {
  const { root, c3 } = readyHost(), at = (f) => path.join(root, f), [w, m] = ['world4.example.org', 'mcp.example.org'], T = 'wylls-tunnel.service', program = at(`opt/wylls/releases/${c3}/bin/cloudflared`), CLOSE = 'systemctl disable --now wylls-tunnel';
  fs.writeFileSync(program, `#!/bin/sh\ncase "$*" in *' ingress validate') echo OK ;; *' https://${m}/public/mcp') echo 'Matched rule #1' ;; *' https://${w}/'*) echo 'Matched rule #0' ;; *) echo 'Matched rule #2' ;; esac\n`, { mode: 0o755 });
  // (what runs already is not waited for: here all but the tunnel)
  const sd = fakeSystemd(root, { active: [...RESTART_ORDER, 'nginx.service', 'wylls-status.timer', 'wylls-backup.timer'] }), last = at('var/lib/wylls/status/last.json'); let sent = false, sees = null, silent = [], shift = 9000 + (process.pid % 9000);
  const spawn = (cmd, args) => { if (silent.includes(args[0])) return { status: 1, stdout: '' }; const r = sd.spawn(cmd, args); if (args[0] !== 'start') return r; if (args[1] === 'wylls-backup.service' && !sent) return { status: 1, stdout: '' }; const look = args[1] === 'wylls-status.service' && sees?.(); if (look) fs.writeFileSync(last, JSON.stringify(look)); return r; };
  /** → [how it ended, what a person reads meanwhile]. (An empty PATH: this machine may have a cloudflared of its own) */
  const bare = mk('bare'), run = async (...a) => { const out = [], was = console.log, dirs = process.env.PATH; console.log = (l) => { out.push(l); }; process.env.PATH = bare; try { return [(await move([...a, '--root', root, '--systemctl', 'x', '--wait-s', '1', '--port-shift', String(shift)], { spawn })).ok, out]; } catch (e) { return [e.message, out]; } finally { console.log = was; process.env.PATH = dirs; } };
  const door = async () => (await run('cutover', 'public', '--go'))[0], where = async () => (await run('where'))[1].filter((l) => /^\S+ +(public|door) /.test(l)).map((l) => l.replace(/ +/g, ' '));
  for (const [f, t] of [['credentials/cloudflared-tunnel.json', '{}'], ['backup-recipient.pem', 'made up'], ['backup.env', 'WYLLS_BACKUP_SEND=none\n'], ['move.json', '{"writers":"2026-12-27T00:00:00.000Z"}']]) fs.writeFileSync(at(`etc/wylls/${f}`), t); fs.mkdirSync(path.dirname(last), { recursive: true });
  assert.equal((await run('settings', '--commit', c3, '--world-host', w, '--mcp-host', m, '--tunnel-id', '00000000-0000-4000-8000-000000000000', '--go'))[0], true);
  // the first backup cannot be sent: nobody has come in yet
  assert.equal(await door(), 'the first backup failed: journalctl -u wylls-backup.service -n 50. The door is closed'); assert.ok(!sd.calls.some((c) => c.includes(T) && !c.startsWith('is-')), 'the tunnel was not touched');
  assert.deepEqual(await where(), ['NOTE public not done', 'NOTE door the door is closed']);
  // it is sent; the tunnel runs and says nothing: only a clear answer makes a door "closed", or "not open yet"
  const MAYBE = `The door may be open: nothing here says for certain that it is closed. To close it: ${CLOSE}`, maybe = `WARN door ${MAYBE.replace('T', 't')}`;
  sent = true; const waits = await door(); assert.match(waits, /^wylls-tunnel\.service: it is not connected to Cloudflare yet\. /); assert.ok(waits.endsWith(`. ${MAYBE}`), waits);
  let ready = 503;
  const tunnel = http.createServer((q, a) => { a.writeHead(q.url === '/ready' ? ready : 404).end(); }); while (!await new Promise((ok) => { tunnel.once('error', () => ok(false)).listen(41160 + shift, '127.0.0.1', () => ok(true)); })) shift += 1;
  try {
    // it says that it does not reach Cloudflare
    assert.equal((await where())[1], `WARN door the door is not open yet, but it opens by itself as soon as the tunnel reaches Cloudflare. To keep it closed: ${CLOSE}`);
    // it does, and the watch writes nothing: strangers can come in although the step has stopped
    ready = 200;
    const OPEN = `the door IS open. To close it: ${CLOSE}`; assert.equal(await door(), `the watch has written nothing new: journalctl -u wylls-status.service -n 50. T${OPEN.slice(1)}`);
    fs.writeFileSync(last, JSON.stringify({ overall: 'OK', at: new Date(Date.now() - 60_000).toISOString() })); assert.match(await door(), /^the watch has written nothing new: /, 'a look from before the door opened is no look at an open door');
    assert.deepEqual(await where(), ['NOTE public not finished: `cutover public --go`, once more', `WARN door ${OPEN}`]);
    // (a look that is under way began with the door closed: it is waited for, and does not count)
    let looks = 0, ends = 1; const LOOK = 'wylls-status.service', busy = () => { looks = 0; sd.up.delete(LOOK); sd.waits.add(LOOK); };
    sees = () => { sd.waits.delete(LOOK); looks += 1; if (looks === 1) Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 20); const at = Date.now() - (looks === 1 ? 5 : 0); return looks > ends ? null : { overall: looks === 1 ? 'OK' : 'WARN', at: new Date(at).toISOString() }; };
    busy(); assert.match(await door(), /^the watch has written nothing new: /, 'only the old one ended well, and what it wrote still lies there'); assert.equal(looks, 2);
    ends = 2; busy(); { const [ok, out] = await run('cutover', 'public', '--go'); assert.equal(ok, true); assert.equal(looks, 2); assert.match(out.join('\n'), /the watch says WARN/); }
    sees = () => ({ overall: 'OK', at: new Date().toISOString() }); assert.equal(await door(), true); assert.match((await where()).join('\n'), /^OK public \S+\nOK door the door IS open\. To close it: /);
    // given once more while the door is open, with settings that are wrong by now: it does not say that the door is closed
    fs.writeFileSync(program, '#!/bin/sh\necho made up: no >&2\nexit 1\n'); assert.equal(await door(), `the edge files are not right. T${OPEN.slice(1)}`);
    // systemd does not answer, or only one of the two questions: nobody knows, and it is not called closed
    silent = ['is-active']; assert.equal((await where())[1], maybe); silent = ['is-active', 'is-enabled']; assert.equal((await where())[1], maybe); assert.equal(await door(), `the edge files are not right. ${MAYBE}`); silent = [];
    // switched off by hand, for this moment only and for good
    sd.spawn('systemctl', ['stop', T]); assert.match((await where())[1], /^WARN door the door is closed, but it opens by itself when this server starts anew\. .*: systemctl disable --now wylls-tunnel$/);
    sd.spawn('systemctl', ['disable', '--now', T]); assert.equal((await where())[1], 'NOTE door the door is closed');
    silent = ['is-enabled']; assert.equal((await where())[1], `WARN door the door is closed, but it may open by itself when this server starts anew. To keep it closed: ${CLOSE}`);
  } finally { await new Promise((ok) => { tunnel.close(ok); }); }
});

test('activate: a tunnel whose unit differs is named and left alone, and the line for it does not open a door that is closed', () => {
  const r = makeRepo(), root = mk('root'), T = 'wylls-tunnel.service', old = fs.readFileSync(path.join(PROD, 'systemd', T), 'utf8'), etc = path.join(root, 'etc/systemd/system');
  const [c3, c4] = [old, `${old}# newer\n`].map((text) => { r.w(`scripts/devnet/production/systemd/${T}`, text); r.git('add', 'scripts'); r.git('commit', '-q', '-m', 'another'); const c = r.git('rev-parse', 'HEAD'); stageOne(root, r, c); return c; });
  fs.mkdirSync(etc, { recursive: true }); fs.writeFileSync(path.join(etc, T), old); const sd = fakeSystemd(root), o = { spawn: sd.spawn, systemctl: 'x', waitS: 4 }; // (it does not run: between the walk-through and the opening day)
  activate(ctxOf(root, { ...o, release: c3 })); const ctx = ctxOf(root, { ...o, release: c4 }); assert.equal(activate(ctx).switched, true);
  const [line, ...more] = levels(ctx, 'NOTE').filter((l) => l.includes(T)); assert.deepEqual(more, []); assert.match(line, /: systemctl try-restart wylls-tunnel\.service /, '`restart` starts one that is off');
  assert.equal(fs.readFileSync(path.join(etc, T), 'utf8'), `${old}# newer\n`); assert.ok(!sd.calls.some((c) => c.includes(T)));
});

test('the units follow the release: activate, an activate that fails, rollback; install leaves the running release\'s own alone', () => {
  const r = makeRepo(), root = mk('root'), P = 'scripts/devnet/production', AI = 'wylls-ai-supervisor.service';
  const real = fs.readFileSync(path.join(PROD, 'systemd', AI), 'utf8'), old = real.replace(/ --stay-on-halt$/m, ''); assert.notEqual(old, real);
  r.w(`${P}/systemd/${AI}`, old); r.w(`${P}/alert-send.sh`, '#!/bin/sh\n# older\n'); r.git('add', 'scripts'); r.git('commit', '-q', '-m', 'three'); const c3 = r.git('rev-parse', 'HEAD');
  r.w(`${P}/systemd/${AI}`, real); r.w(`${P}/systemd/wylls-new.timer`, '[Timer]\n'); r.w(`${P}/alert-send.sh`, '#!/bin/sh\n# newer\n'); r.git('add', 'scripts'); r.git('commit', '-q', '-m', 'four'); const c4 = r.git('rev-parse', 'HEAD');
  stageOne(root, r, c3); stageOne(root, r, c4);
  const etc = path.join(root, 'etc/systemd/system'), sender = path.join(root, 'usr/local/lib/wylls/alert-send'), unit = () => fs.readFileSync(path.join(etc, AI), 'utf8');
  fs.mkdirSync(etc, { recursive: true }); fs.mkdirSync(path.dirname(sender), { recursive: true }); fs.writeFileSync(path.join(etc, AI), old); fs.writeFileSync(sender, '#!/bin/sh\n# older\n', { mode: 0o755 });
  const sd = fakeSystemd(root, { dieOn: { [c4]: ['wylls-gateway.service'] } }), o = { spawn: sd.spawn, systemctl: 'x', waitS: 4, now: () => new Date('2026-12-24T03:04:05Z') };
  assert.equal(activate(ctxOf(root, { ...o, release: c3 })).switched, true); assert.equal(sd.calls.filter((c) => c === 'daemon-reload').length, 1, 'they were its own already, perhaps from a run that was cut off before systemd was told');
  // the newer one does not come up: its unit goes again with it, before the services are started again
  const failed = ctxOf(root, { ...o, release: c4 }); sd.calls.length = 0;
  assert.equal(activate(failed).rolledBack, true); assert.equal(unit(), old); assert.match(fs.readFileSync(sender, 'utf8'), /older/);
  assert.deepEqual(sd.calls.filter((c) => c === 'daemon-reload' || c === 'restart wylls-herald.service'), ['daemon-reload', 'restart wylls-herald.service', 'daemon-reload', 'restart wylls-herald.service']);
  assert.ok(levels(failed, 'NOTE').some((l) => /has wylls-new\.timer, which is not installed here/.test(l)));
  // the same after a run that was cut off when it had put the files: this one replaces nothing, and still leaves nothing of the failed release behind
  fs.writeFileSync(path.join(etc, AI), real); fs.writeFileSync(sender, '#!/bin/sh\n# newer\n'); sd.calls.length = 0;
  assert.equal(activate(ctxOf(root, { ...o, release: c4 })).rolledBack, true); assert.equal(unit(), old); assert.match(fs.readFileSync(sender, 'utf8'), /older/); assert.equal(sd.calls.filter((c) => c === 'daemon-reload').length, 2);
  // it stays with --no-auto-rollback; `rollback` brings the older release's own back, and keeps what it replaces
  activate(ctxOf(root, { ...o, release: c4, noAutoRollback: true })); assert.equal(unit(), real); assert.equal(fs.statSync(sender).mode & 0o777, 0o755);
  fs.writeFileSync(path.join(etc, 'wylls-new.timer'), '[Timer]\n'); const back = ctxOf(root, { ...o, now: () => new Date('2026-12-24T05:06:07Z') });
  assert.equal(rollback(back).to, c3); assert.equal(unit(), old); assert.match(fs.readFileSync(path.join(root, 'etc/wylls/backup/20261224T050607Z', AI), 'utf8'), / --stay-on-halt$/m);
  assert.ok(levels(back, 'NOTE').some((l) => /wylls-new\.timer stays installed, but [0-9a-f]{9} does not have it/.test(l)));
  // install.sh of a newer commit while this one runs: a unit of the running release waits for `activate`; anything else is replaced as before
  const inst = ctxOf(root, { world: 4 }); install(inst); assert.equal(unit(), old); assert.ok(levels(inst, 'NOTE').some((l) => l.includes(`${AI} stays the one of the release that runs`)));
  fs.appendFileSync(path.join(etc, AI), '# by hand\n'); assert.deepEqual(install(ctxOf(root, { world: 4 })).units, [AI]); assert.equal(unit(), real);
  // and --dry-run says it without doing it
  const dry = ctxOf(root, { release: c4, dryRun: true }); activate(dry); fs.writeFileSync(path.join(etc, AI), old); const again = ctxOf(root, { release: c4, dryRun: true }); activate(again);
  assert.deepEqual([dry, again].map((c) => levels(c, 'PLAN').filter((l) => l.startsWith(`units: ${AI}`)).length), [0, 1]); assert.equal(unit(), old);
});

test('a page that only the operator can finish: stage refuses the commit and leaves nothing, preflight stops at a release that has it', async () => {
  const { root, r, paths } = readyHost(), web = 'permutation-server/web/frontier', page = (blank) => `<!doctype html><p>${blank ? '<mark data-blank="contact">[to fill in: contact]</mark>' : 'write to somebody'}</p>\n`;
  const add = (blank) => { r.w(`${web}/terms.html`, page(blank)); r.w(`${web}/privacy.html`, page(false)); r.git('add', '-f', web); r.git('commit', '-q', '-m', `blank ${blank}`); return r.git('rev-parse', 'HEAD'); };
  const c4 = add(true), c5 = add(false), more = { paths, entries: ENTRY_POINTS };
  assert.throws(() => stageOne(root, r, c4, more), /stage: nobody may be shown this page yet: terms\.html still has a blank that only the operator can fill in: contact\. .*commit/);
  assert.ok(!fs.readdirSync(path.join(root, 'opt/wylls/releases')).some((f) => f.startsWith(c4)), 'nothing half-made is left');
  const cf = path.join(mk('cf'), 'cloudflared'); fs.writeFileSync(cf, elf(62, 'cloudflared'));
  stageOne(root, r, c5, { ...more, cloudflared: cf, cloudflaredSha256: sha(fs.readFileSync(cf)) }); activate(ctxOf(root, { release: c5 }));
  const look = async () => { const ctx = ctxOf(root, { world: 4 }); return [(await preflight(ctx)).ok, levels(ctx, 'FAIL')]; };
  assert.deepEqual(await look(), [true, []]);
  // one that was made by a tool from before this look
  const rel = path.join(root, 'opt/wylls/releases', c5); fs.writeFileSync(path.join(rel, 'src', web, 'terms.html'), page(true)); writeSums(rel, c5);
  const [ok, fails] = await look(); assert.equal(ok, false); assert.match(fails.join('\n'), /release\.page: terms\.html still has a blank that only the operator can fill in: contact/);
});

test('rehearsal safety: under a --root without --systemctl no service command runs; --dry-run changes nothing', () => {
  const r = makeRepo();
  const root = mk('root');
  stageOne(root, r, r.c1); stageOne(root, r, r.c2);
  let spawned = 0;
  const ctx = ctxOf(root, { release: r.c1, spawn: () => { spawned++; return { status: 0, stdout: '' }; } });
  activate(ctx);
  assert.equal(spawned, 0);
  const planned = levels(ctx, 'PLAN').filter((l) => l.startsWith('systemctl:'));
  assert.ok(planned.length >= RESTART_ORDER.length && planned.every((l) => /not run: no systemd under --root/.test(l)), planned.join('\n'));
  const before = fs.readlinkSync(path.join(root, 'opt/wylls/current'));
  const dry = ctxOf(root, { release: r.c2, dryRun: true, systemctl: 'x', spawn: () => { spawned++; return { status: 0, stdout: '' }; } });
  assert.equal(activate(dry).dryRun, true);
  assert.equal(fs.readlinkSync(path.join(root, 'opt/wylls/current')), before);
  assert.equal(spawned, 0);
  assert.equal(readHistory(ctxOf(root)).length, 1);
});

test('CLI: usage and option errors are exit 2; status --json on an empty root; the Mac build refusal', () => {
  const run = (...a) => spawnSync(process.execPath, [TOOL, ...a], { encoding: 'utf8' });
  assert.equal(run().status, 2);
  assert.equal(run('deploy-to-mainnet').status, 2);
  assert.match(run('status', '--bogus').stderr, /unknown option --bogus/);
  assert.match(run('install', '--world', '5').stderr, /--world 3 or 4/);
  const root = mk('root');
  const st = run('status', '--root', root, '--json');
  assert.equal(st.status, 0);
  assert.equal(JSON.parse(st.stdout).result.current, null);
  assert.throws(() => parseArgs(['activate', '--wait-s', '1']), /--wait-s 2\.\.600/);
  assert.deepEqual(parseArgs(['preflight', '--root', '/x', '--world', '4', '--rpc-genesis']), { command: 'preflight', root: '/x', world: 4, rpcGenesis: true });
  if (process.platform !== 'linux' || process.arch !== 'x64') {
    const b = run('build', '--commit', 'a'.repeat(40));
    assert.equal(b.status, 2);
    assert.match(b.stderr, /built on Linux x86_64 only/);
  }
});
