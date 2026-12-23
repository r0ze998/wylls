// p1-vps-migration-blockers: scripts/devnet/production/vps-release.mjs — the Linux x86_64 VPS build / stage / install /
// preflight / activate / rollback tool, rehearsed without a VPS. Key-free and offline: every path is under a temp
// --root, the "repository" is a tiny temp git repo, the binaries are 20-byte stand-ins with real ELF / Mach-O headers,
// systemctl is an injected function (nothing is spawned for it), the RPC of --rpc-genesis is an injected fetch. No
// port is bound, no network is used, no real key or URL appears (the "secret" below is made up).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { BUILD_COMMANDS, DEVNET_GENESIS, ENTRY_POINTS, ENV_TARGETS, NPM_DIRS, OPT, REPO, RESTART_ORDER, RUST_BINARIES, SOURCE_PATHS, WORLDS, activate, binaryKind, build,
  context, currentRelease, importClosure, install, parseArgs, parseEnv, parseSums, preflight, readHistory, redactUrl, rollback, rpcUrlProblems, stage, status,
  verifySums } from '../production/vps-release.mjs';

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
  const up = new Set(active);
  const cur = () => { try { return path.basename(fs.readlinkSync(path.join(root, 'opt/wylls/current'))); } catch { return null; } };
  const spawn = (cmd, args) => {
    calls.push(args.join(' '));
    const [verb, unit] = args;
    if (verb === 'is-active') return { status: up.has(unit) ? 0 : 3, stdout: up.has(unit) ? 'active' : 'failed' };
    if (verb === 'stop') up.delete(unit);
    // a process started while `current` is a release it dies on does not stay up (the old process ran on until then)
    if (verb === 'start' || verb === 'restart') { if ((dieOn[cur()] ?? []).includes(unit)) up.delete(unit); else up.add(unit); }
    return { status: 0, stdout: '' };
  };
  return { spawn, calls, up };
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
  edit('etc/wylls/herald.env', (t) => t.replace('world.CHANGE-ME.example', 'world.example.org'));
  edit('etc/wylls/status.env', (t) => t.replace('CHANGE-ME.example', 'world.example.org'));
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
  for (const u of units.filter((x) => x.endsWith('.service') && !x.includes('@') && !/tunnel|status/.test(x))) assert.ok(RESTART_ORDER.includes(u), `${u} is restarted on an upgrade`);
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
  assert.match(fs.readFileSync(path.join(root, 'etc/wylls/status.env'), 'utf8'), /--profile \/opt\/wylls\/current\/src\/scripts\/devnet\/devnet-world4-profile\.json .*--rpc-url-env WYLLS_RPC_PRIMARY --rpc-fallback-public/);
  for (const f of ['rpc.env', 'keeper.toml']) assert.equal(fs.statSync(path.join(root, 'etc/wylls/credentials', f)).mode & 0o777, 0o400, f);
  assert.equal(fs.statSync(path.join(root, 'etc/wylls/world.env')).mode & 0o777, 0o640);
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
  // --dry-run writes nothing
  const dry = mk('root');
  install(ctxOf(dry, { world: 4, dryRun: true }));
  assert.deepEqual(fs.readdirSync(dry), []);
});

/** root with world-4 config filled and release c1 current (stand-in release: entry points and node_modules faked). */
function readyHost() {
  const r = makeRepo();
  const root = mk('root');
  install(ctxOf(root, { world: 4 }));
  fillConfig(root);
  // a release that satisfies preflight: the real entry-point names (empty files) + node_modules dirs, then pinned
  for (const e of ENTRY_POINTS) r.w(e, '// stand-in\n');
  for (const d of NPM_DIRS) r.w(`${d}/node_modules/.keep`, '');
  r.git('add', '-f', ...ENTRY_POINTS, ...NPM_DIRS.map((d) => `${d}/node_modules/.keep`)); r.git('commit', '-q', '-m', 'three');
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

test('preflight catches each blocker: another cluster, an empty herald fallback, a Mac binary, a changed file, loose modes, the wrong world', async () => {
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
  // the herald refuses an empty --rpc-fallback
  const empty = await run(({ root }) => rpcEnv(root, (t) => t.replace(/^WYLLS_RPC_FALLBACK=.*$/m, 'WYLLS_RPC_FALLBACK=')));
  assert.ok(empty.fails.some((l) => /WYLLS_RPC_FALLBACK is empty but wylls-herald\.service passes --rpc-fallback/.test(l)));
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
  const both = await run(({ root }) => fs.copyFileSync(path.join(PROD, 'systemd/wylls-world-goals.service'), path.join(root, 'etc/systemd/system/wylls-world-goals.service')));
  assert.ok(both.fails.some((l) => /both judge units are installed/.test(l)));
  // checked as world 3: everything of world 4 is the wrong world
  const h = readyHost();
  const as3 = ctxOf(h.root, { world: 3 });
  assert.equal((await preflight(as3)).ok, false);
  assert.ok(levels(as3, 'FAIL').some((l) => /wylls-world4-judges\.service is the other world's judge/.test(l)));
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
  assert.deepEqual(acts, ['restart wylls-herald.service', 'stop wylls-keeper.service', 'start wylls-keeper.service',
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
  assert.deepEqual(sd.calls.filter((c) => !c.startsWith('is-active')).map((c) => c.split(' ')[0]), ['restart', 'restart', 'restart', 'restart', 'restart', 'restart']);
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
  assert.deepEqual(acts, ['restart herald', 'stop keeper', 'start keeper', 'restart world4-judges', 'restart gateway',
    'restart herald', 'restart keeper', 'restart world4-judges', 'reset-failed gateway', 'restart gateway', 'restart mcp-public', 'restart ai-supervisor'],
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
