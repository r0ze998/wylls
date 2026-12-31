// Key-free tests of the production ops templates (v1-ops-prep): the systemd unit lint (systemd-analyze is not on
// macOS nor in this CI job, so the units are parsed in node), the templates themselves, the env/config templates
// (placeholders only), and the merged status view. Offline: no server, no port, no network, no key.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { ARGS_FROM_ENV, DEVNET_GENESIS_HASH, HARDENING, PIN_CHECK, lintDir, lintUnit, parseUnit } from '../production/unit-lint.mjs';
import os from 'node:os';
import { parseRanges, rangeMatcher } from '../../../workstreams/03-composability/mcp/src/shared-ranges.mjs';
import { AiSupervisor, validateConfig } from '../ai-supervisor-lib.mjs';
import { COPY_HOURS } from '../production/bootstrap/move-lib.mjs';
import { KEEPER_REPORT } from '../production/release-files.mjs';
import { STATUS_SCHEMA, fromHealth, fromSupervisor, fromUnits, healthAtMs, parseArgs, parseSystemctlShow, run } from '../production/status-view.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const PROD = path.join(HERE, '../production');
const UNITS = path.join(PROD, 'systemd');
const rules = (name, text) => lintUnit(name, parseUnit(text)).map((p) => p.rule);
const herald = () => fs.readFileSync(path.join(UNITS, 'wylls-herald.service'), 'utf8');
const gateway = () => fs.readFileSync(path.join(UNITS, 'wylls-gateway.service'), 'utf8');

test('every shipped unit template lints clean, and all six services + tunnel + status/alert are there', () => {
  const { files, problems } = lintDir(UNITS);
  assert.deepEqual(problems, []);
  for (const f of ['wylls-herald.service', 'wylls-gateway.service', 'wylls-keeper.service', 'wylls-world-goals.service', 'wylls-mcp-public.service',
    'wylls-ai-supervisor.service', 'wylls-tunnel.service', 'wylls-status.service', 'wylls-status.timer', 'wylls-alert@.service', 'wylls-backup.service', 'wylls-backup.timer']) {
    assert.ok(files.includes(f), f);
  }
});

test('parser: sections, comments, continuation lines, repeated keys and empty resets', () => {
  const p = parseUnit('# c\n[Unit]\nDescription=a\n; c2\n[Service]\nExecStart=/bin/x \\\n  --y 1\nEnvironmentFile=/etc/wylls/a\nEnvironmentFile=/etc/wylls/b\nCapabilityBoundingSet=\nX-Wylls-Runtime=node\n');
  assert.deepEqual(p.errors, []);
  assert.deepEqual(p.sections.Service.ExecStart, ['/bin/x  --y 1']);
  assert.deepEqual(p.sections.Service.EnvironmentFile, ['/etc/wylls/a', '/etc/wylls/b']);
  assert.deepEqual(p.sections.Service.CapabilityBoundingSet, ['']);
  assert.deepEqual(parseUnit('Key=before-section\n[Unit]\nnot a line\n').errors.length, 2);
});

test('the lint catches each rule it claims (one mutation of a clean unit per rule)', () => {
  const ok = herald();
  assert.deepEqual(rules('wylls-herald.service', ok), []);
  const cases = [
    ['S1', ok.replace('User=wylls-herald', 'User=root')],
    ['S1', ok.replace('Group=wylls', 'Group=root')],
    // (verify-pr809) a full-privilege prefix runs the service as root with the hardening off
    ['S1', ok.replace('ExecStart=/opt/wylls/current/bin/frontier-herald', 'ExecStart=+/opt/wylls/current/bin/frontier-herald')],
    ['S1', ok.replace('ExecStart=/opt/wylls/current/bin/frontier-herald', 'ExecStart=!/opt/wylls/current/bin/frontier-herald')],
    ['S1', ok.replace('[Service]\n', '[Service]\nExecStartPre=-+/opt/wylls/current/bin/frontier-herald --help\n')],
    // (verify-pr809) a provider URL written into the unit (it carries the key)
    ['S8', ok.replace('--rpc ${WYLLS_RPC_PRIMARY}', '--rpc https://provider.example/v2/abcDEF1234567890')],
    ['S8', ok.replace('[Service]\n', '[Service]\nEnvironment=WYLLS_RPC_PRIMARY=https://provider.example/?api-key=abcDEF1234567890\n')],
    ['S2', ok.replace('ExecStart=/opt/wylls/current/bin/frontier-herald', 'ExecStart=frontier-herald')],
    ['S3', ok.replace(`ExecStartPre=${PIN_CHECK}\n`, '')],
    ['S4', ok.replace('Restart=always', 'Restart=no')],
    ['S4', ok.replace('RestartSec=5', 'RestartSec=100ms')],
    ['S5', ok.replace('ProtectSystem=strict', 'ProtectSystem=full')],
    ['S5', ok.replace('NoNewPrivileges=yes\n', '')],
    ['S5', ok.replace('RestrictAddressFamilies=AF_INET AF_INET6 AF_UNIX', 'RestrictAddressFamilies=AF_INET AF_INET6 AF_UNIX AF_NETLINK')],
    ['S6', ok.replace('MemoryDenyWriteExecute=yes', 'MemoryDenyWriteExecute=no')],
    ['S7', ok.replace(/MemoryMax=.*\n/, '')],
    ['S8', ok.replace('[Service]\n', '[Service]\nEnvironment=FRONTIER_OPERATOR_TOKEN=abc\n')],
    ['S8', ok.replace('[Service]\n', `[Service]\nEnvironment=X=${'ab'.repeat(32)}\n`)],
    ['S8', ok.replace('EnvironmentFile=/etc/wylls/herald.env', 'EnvironmentFile=/home/op/herald.env')],
    ['S8', ok.replace('[Service]\n', '[Service]\nLoadCredential=k:/root/k\n')],
    ['S9', ok.replace('--listen 127.0.0.1:${HERALD_PORT}', '--listen 0.0.0.0:${HERALD_PORT}')],
    ['S9', ok.replace('--listen 127.0.0.1:${HERALD_PORT}', '--listen 10.0.0.5:41140')],
    // (v1-ops-gaps) a literal fallback URL is as bad as a literal primary; `--host linux` (health.mjs) is exempt, `--host 10.x` is not
    // (v1-ops-gaps, D-verify-pr809-9) the four breaks the verifier found still passing
    ['S1', ok.replace('[Service]\n', '[Service]\nSupplementaryGroups=sudo\n')],
    ['S8', ok.replace('[Service]\n', '[Service]\nLoadCredential=k:/etc/wylls/credentials/../../root/k\n')],
    ['S10', ok.replace('[Service]\n', '[Service]\nReadWritePaths=/var/lib/wylls/../../etc\n')],
    ['S8', ok.replace('[Service]\n', `[Service]\nEnvironment=X=${'4'.repeat(44)}${'h'.repeat(44)}\n`)],
    ['S8', ok.replace('[Service]\n', '[Service]\nEnvironment=WYLLS_RPC_PRIMARY=https://devnet.provider.example/v2/abcDEF1234567890\n')],
    ['S8', ok.replace('--rpc ${WYLLS_RPC_PRIMARY}', '--rpc ${WYLLS_RPC_PRIMARY} --rpc-fallback https://provider.example/v2/abcDEF1234567890')],
    ['S9', ok.replace('--listen 127.0.0.1:${HERALD_PORT}', '--listen 127.0.0.1:${HERALD_PORT} --host 10.0.0.5')],
    ['S10', ok.replace('StateDirectory=wylls/herald', 'StateDirectory=herald')],
    ['S10', ok.replace('[Service]\n', '[Service]\nReadWritePaths=/opt/wylls\n')],
    // (on a real server the first start of the watch failed: systemd opened its file before it had made the directory)
    ['S13', ok.replace('[Service]\n', '[Service]\nStandardOutput=append:/var/lib/wylls/herald/x.jsonl\n')], ['S13', ok.replace('[Service]\n', '[Service]\nStandardError=file:/var/lib/wylls/herald/x.log\n')],
    ['S11', ok.replace('--cluster devnet', '--cluster devnet --witness https://api.mainnet-beta.solana.com')],
    // (p2-vps-preflight-keeper-cluster) the genesis-hash guard of the herald hangs on --cluster devnet (G-15)
    ['S12', ok.replace(' --cluster devnet', '')],
    ['S12', ok.replace('--cluster devnet', '--cluster testnet')],
    ['S12', ok.replace('--cluster devnet', '--cluster localnet')],
    ['S12', ok.replace('--cluster devnet', '--cluster devnet --cluster localnet')],
    ['S12', ok.replace('--cluster devnet', '--cluster devnet --expected-genesis-hash 5eykt4UsFv8P8NJdTREpY1vzqKqZKvdpKuc147dw2N9d')],
    ['U2', ok.replace('[Service]\n', '[Service]\nStartLimitBurst=3\n')],
    ['U2', ok.replace(/StartLimitIntervalSec=.*\n/, '')],
    // it never gives up, but tries every 5 seconds for ever
    ['U2', ok.replace(/^Restart(?:Steps|MaxDelaySec)=.*\n/gm, '')],
    ['U2', ok.replace(/^RestartSteps=.*\n/m, '')], ['U2', ok.replace(/^RestartMaxDelaySec=.*\n/m, '')],
    // … or gives up after an unknown number of starts
    ['U2', ok.replace('StartLimitIntervalSec=0\n', 'StartLimitIntervalSec=300\n')],
    ['U1', ok.replace('[Install]\nWantedBy=multi-user.target\n', '')],
  ];
  for (const [rule, text] of cases) assert.ok(rules('wylls-herald.service', text).includes(rule), `${rule} not caught`);
  assert.deepEqual(rules('wylls-herald.service', ok.replace('--listen 127.0.0.1:${HERALD_PORT}', '--listen 127.0.0.1:${HERALD_PORT} --host linux')), [], '--host linux is a host type, not a binding');
  // S12: devnet's own hash beside the name is fine; a unit that passes no rpc.env URL needs no --cluster
  assert.deepEqual(rules('wylls-herald.service', ok.replace('--cluster devnet', `--cluster devnet --expected-genesis-hash ${DEVNET_GENESIS_HASH}`)), []);
  assert.deepEqual(rules('wylls-keeper.service', fs.readFileSync(path.join(UNITS, 'wylls-keeper.service'), 'utf8')), [], 'the keeper reads cluster from keeper.toml');
});

test('no service gives up: the pauses of the keeper grow to half a turn, those of what players need to a minute, those of the rest to five', () => {
  const read = (f) => fs.readFileSync(path.join(UNITS, f), 'utf8'), k = read('wylls-keeper.service'), of = (t, name) => new RegExp(`^${name}=(.*)$`, 'm').exec(t)?.[1];
  assert.deepEqual(['StartLimitIntervalSec', 'StartLimitBurst', 'Restart', 'RestartSec', 'RestartSteps', 'RestartMaxDelaySec', 'OnFailure'].map((n) => of(k, n)), ['0', undefined, 'always', '5', '6', '300', 'wylls-alert@%n.service']);
  assert.deepEqual(rules('wylls-keeper.service', k), []);
  for (const bad of [k.replace(/^RestartSteps=.*\n/m, ''), k.replace(/^RestartMaxDelaySec=.*\n/m, ''), ...['30min', '5'].map((v) => k.replace('RestartMaxDelaySec=300', `RestartMaxDelaySec=${v}`)), k.replace('RestartSteps=6', 'RestartSteps=0')]) assert.deepEqual([...new Set(rules('wylls-keeper.service', bad))], ['U2']);
  const stay = Object.fromEntries(fs.readdirSync(UNITS).filter((f) => of(read(f), 'Restart') === 'always').map((f) => [f.slice(6, -8), ['StartLimitIntervalSec', 'StartLimitBurst', 'RestartSec', 'RestartSteps', 'RestartMaxDelaySec'].map((n) => of(read(f), n)).join(' ')]));
  assert.deepEqual(stay, { 'ai-supervisor': '0  30 4 300', gateway: '0  5 4 60', herald: '0  5 4 60', keeper: '0  5 6 300', 'mcp-public': '0  10 4 60', tunnel: '0  5 4 60', 'world-goals': '0  30 4 300', 'world4-judges': '0  30 4 300' });
});

test('(G-15 / G-16) every unit that passes an rpc.env URL names --cluster devnet; the keeper template names it in keeper.toml; an empty fallback is documented as none', () => {
  const withRpc = fs.readdirSync(UNITS).filter((f) => f.endsWith('.service')).filter((f) => /--rpc(?:-fallback)? (?:\$\{|env:)WYLLS_RPC_/.test(fs.readFileSync(path.join(UNITS, f), 'utf8').split('\n').find((l) => l.startsWith('ExecStart=')) ?? ''));
  assert.deepEqual(withRpc.sort(), ['wylls-gateway.service', 'wylls-herald.service', 'wylls-world4-judges.service']);
  for (const f of withRpc) {
    const text = fs.readFileSync(path.join(UNITS, f), 'utf8');
    assert.equal([...text.split('\n').find((l) => l.startsWith('ExecStart=')).matchAll(/--cluster devnet(?= |$)/g)].length, 1, f);
    assert.ok(rules(f, text.replace(/^(ExecStart=.*) --cluster devnet/m, '$1')).includes('S12'), `${f}: the lint notices a dropped --cluster devnet`);
  }
  const toml = fs.readFileSync(path.join(PROD, 'env/keeper.toml.example'), 'utf8');
  assert.match(toml, /^cluster = "devnet"$/m);
  assert.equal(toml.split('\n').filter((l) => /^\s*cluster\s*=/.test(l)).length, 1, 'once (a TOML key may not repeat)');
  assert.ok(toml.indexOf('\ncluster = "devnet"') > toml.indexOf('\nrpc = ['), 'beside the rpc list it guards');
  assert.ok(toml.includes(`# expected_genesis_hash = "${DEVNET_GENESIS_HASH}"`), 'the optional hash line stays a comment and is devnet\'s');
  assert.match(fs.readFileSync(path.join(UNITS, 'wylls-keeper.service'), 'utf8'), /cluster = "devnet" \(G-15/);
  // the shipped rpc.env keeps a fallback set; the text beside it says an empty one is allowed for every service
  const rpcEnv = fs.readFileSync(path.join(PROD, 'env/rpc.env.example'), 'utf8');
  assert.match(rpcEnv, /^WYLLS_RPC_FALLBACK=https:\/\/api\.devnet\.solana\.com$/m);
  assert.match(rpcEnv, /= no fallback URL configured: the herald \(G-16\), the gateway\n# and the world-4 judges all start/);
  const rpc = JSON.parse(fs.readFileSync(path.join(PROD, 'rpc', 'rpc-endpoints.example.json'), 'utf8'));
  for (const svc of ['herald', 'keeper']) assert.match(rpc.services[svc].clusterGuard, /^G-15 \(fclient::cluster\)/, svc);
  assert.match(rpc.services.keeper.use, /cluster = "devnet"/);
});

test('Node.js units leave MemoryDenyWriteExecute off (V8 JIT); native units set it', () => {
  const g = gateway();
  assert.deepEqual(rules('wylls-gateway.service', g), []);
  assert.ok(rules('wylls-gateway.service', g.replace('[Service]\n', '[Service]\nMemoryDenyWriteExecute=yes\n')).includes('S6'));
  for (const f of fs.readdirSync(UNITS).filter((x) => x.endsWith('.service'))) {
    const u = parseUnit(fs.readFileSync(path.join(UNITS, f), 'utf8'));
    const rt = u.sections.Unit['X-Wylls-Runtime'][0];
    const mdwe = u.sections.Service.MemoryDenyWriteExecute?.[0];
    if (rt === 'node') assert.equal(mdwe, undefined, f);
    else assert.equal(mdwe, 'yes', f);
  }
});

test('the hardening table matches what the units carry (one place to change)', () => {
  for (const f of fs.readdirSync(UNITS).filter((x) => x.endsWith('.service'))) {
    const s = parseUnit(fs.readFileSync(path.join(UNITS, f), 'utf8')).sections.Service;
    for (const k of Object.keys(HARDENING)) assert.ok(s[k], `${f}: ${k}`);
  }
});

test('secrets reach services only as credentials: units name credential files, never their contents', () => {
  const k = parseUnit(fs.readFileSync(path.join(UNITS, 'wylls-keeper.service'), 'utf8')).sections.Service;
  assert.deepEqual(k.LoadCredential.map((v) => v.split(':')[0]).sort(), ['keeper.seed', 'keeper.token', 'keeper.toml']);
  assert.match(k.ExecStart[0], /--config %d\/keeper\.toml$/);
  const g = parseUnit(gateway()).sections.Service;
  assert.match(g.ExecStart[0], /--keeper-token-file %d\/keeper\.token/);
  assert.match(g.ExecStart[0], /--master-seed-file %d\/relay-master\.seed/);
  // (v1-ops-gaps G-9) the relay's own files: one --data-dir in the StateDirectory (the defaults sit in the read-only source tree)
  assert.match(g.ExecStart[0], /--data-dir \/var\/lib\/wylls\/gateway(\s|$)/);
  for (const flag of ['--state-file', '--invite-secret-file', '--resident-turns-dir']) assert.ok(!g.ExecStart[0].includes(flag), `${flag}: --data-dir gives it`);
  // (G-3) the operator token is a credential file, not an environment variable
  assert.match(g.ExecStart[0], /--operator-token-file %d\/gateway-operator\.token/);
  assert.ok(g.LoadCredential.includes('gateway-operator.token:/etc/wylls/credentials/gateway-operator.token'));
  assert.ok(!(g.EnvironmentFile ?? []).some((f) => /gateway-operator/.test(f)), 'no operator-token EnvironmentFile');
  // (G-2) the fallback comes from rpc.env too, never inline
  assert.match(g.ExecStart[0], /--rpc env:WYLLS_RPC_PRIMARY --rpc-fallback env:WYLLS_RPC_FALLBACK/);
});

test('the RPC\'s address, with the provider\'s key in it, stands on no command line but the herald\'s, which cannot take it in another way yet', async () => {
  const start = (f) => parseUnit(fs.readFileSync(path.join(UNITS, f), 'utf8')).sections.Service.ExecStart?.join('\n') ?? '';
  assert.deepEqual(fs.readdirSync(UNITS).filter((f) => f.endsWith('.service') && /\$\{?WYLLS_RPC_/.test(start(f))), ['wylls-herald.service']);
  assert.match(fs.readFileSync(path.join(UNITS, 'wylls-herald.service'), 'utf8'), /# THE RPC'S ADDRESS STANDS ON THIS COMMAND LINE/);
  for (const f of ['wylls-gateway.service', 'wylls-world4-judges.service']) {
    const ok = fs.readFileSync(path.join(UNITS, f), 'utf8'); assert.deepEqual(rules(f, ok), []);
    for (const bad of [ok.replace('env:WYLLS_RPC_PRIMARY', '${WYLLS_RPC_PRIMARY}'), ok.replace('env:WYLLS_RPC_FALLBACK', '$WYLLS_RPC_FALLBACK'), ok.replace(` ${ARGS_FROM_ENV}`, '')]) { assert.notEqual(bad, ok); assert.deepEqual([...new Set(rules(f, bad))], ['S8'], bad.match(/^ExecStart=.*$/m)[0].slice(0, 200)); }
  }
  // the words are put in place inside the program, before it looks; a name that is not set is an empty word, and nothing else is touched
  const before = process.argv; process.env.WYLLS_TEST_ADDRESS = 'https://rpc.example/key'; process.argv = ['node', 'p', '--rpc', 'env:WYLLS_TEST_ADDRESS', '--rpc-fallback', 'env:WYLLS_TEST_NOT_SET', 'env:lower', 'xenv:WYLLS_TEST_ADDRESS'];
  try { await import('../production/args-from-env.mjs'); assert.deepEqual(process.argv, ['node', 'p', '--rpc', 'https://rpc.example/key', '--rpc-fallback', '', 'env:lower', 'xenv:WYLLS_TEST_ADDRESS']); } finally { process.argv = before; delete process.env.WYLLS_TEST_ADDRESS; }
});

test('env / config templates carry placeholders only: no key material, devnet only, no live tunnel host', () => {
  const dirs = ['env', 'rpc', 'edge', 'logrotate'].map((d) => path.join(PROD, d));
  // (p1-vps-migration-blockers) recursive: env/world4/ holds the world-4 set
  const files = dirs.flatMap((d) => fs.readdirSync(d, { recursive: true }).map((f) => path.join(d, f)).filter((f) => fs.statSync(f).isFile()));
  assert.ok(files.length >= 15, `${files.length} templates`);
  assert.ok(files.some((f) => f.endsWith(path.join('env', 'world4', 'world.env.example'))), 'the world-4 set is read too');
  for (const f of files) {
    const t = fs.readFileSync(f, 'utf8');
    assert.doesNotMatch(t, /\b[0-9a-f]{64}\b/i, `${f}: 64-hex`);
    assert.doesNotMatch(t, /-----BEGIN/, f);
    assert.doesNotMatch(t, /\[\s*\d{1,3}\s*(,\s*\d{1,3}\s*){31,}\]/, `${f}: byte array`);
    assert.doesNotMatch(t, /mainnet-beta\.solana|api\.testnet\.solana/i, `${f}: another cluster`);
    assert.doesNotMatch(t, /[a-z]+-[a-z]+-[a-z]+-[a-z]+\.trycloudflare\.com/, `${f}: a live quick-tunnel host`);
    assert.doesNotMatch(t, /\/Users\/r0ze/, `${f}: an operator home path`);
    assert.doesNotMatch(t, /api-key=[A-Za-z0-9-]{12,}/i, `${f}: a provider key`);
    // a world's name has its number in it. `world.` only sends people on, and the bridge, the starter bot and the MCP server do not follow it
    if (f.endsWith('.example')) assert.doesNotMatch(t, /(?<![\w.-])(world\.)?CHANGE-ME\.example/, `${f}: which world?`);
  }
});

test('the list of addresses that many people share is there from the first start on, and the MCP server could start with it', () => {
  // (a line that is added later then needs no restart; without the file the server would not start once the setting is on)
  const file = 'env/mcp-shared-ranges.txt.example', text = fs.readFileSync(path.join(PROD, file), 'utf8'), shared = rangeMatcher(parseRanges(text));
  assert.deepEqual(['160.79.106.35', '153.61.210.1', '203.0.113.7', '127.0.0.1'].map(shared), [true, true, false, false], 'the hosted AI service whose ranges are fixed; the example of an office stays an example');
  const slips = [], kept = parseRanges(`${text}\nthe school\n`, (why) => slips.push(why)); // (what the file's own text says about a line that is not a range)
  assert.deepEqual([kept.length, slips.length, /^line \d+ /.test(slips[0])], [parseRanges(text).length, 1, true], 'a wrong line costs only itself, and the log gives its number');
  const target = /'mcp-shared-ranges\.txt\.example': \[`\$\{ETC\}\/([^`]+)`, 0o640\]/.exec(fs.readFileSync(path.join(PROD, 'vps-release.mjs'), 'utf8'))?.[1];
  assert.equal(target, 'mcp-shared-ranges.txt', 'installed for root:wylls, which the server\'s user belongs to');
  assert.match(fs.readFileSync(path.join(PROD, 'env/world4/mcp-public.env.example'), 'utf8'), new RegExp(`^#?WYLLS_MCP_PUBLIC_SHARED_RANGES=/etc/wylls/${target}$`, 'm'));
});

test('the RPC template names a primary and a fallback for each service that can use one, and the gaps', () => {
  const rpc = JSON.parse(fs.readFileSync(path.join(PROD, 'rpc', 'rpc-endpoints.example.json'), 'utf8'));
  assert.equal(rpc.cluster, 'devnet');
  assert.equal(rpc.endpoints.fallback.url, 'https://api.devnet.solana.com');
  assert.match(rpc.endpoints.primary.url, /CHANGE-ME/);
  for (const svc of ['herald', 'keeper', 'gateway', 'world4-judges', 'world-goals', 'mcp-public', 'ai-supervisor', 'health']) assert.ok(rpc.services[svc], svc);
  assert.equal(rpc.services['world4-judges'].failover, 'yes');
  assert.equal(rpc.services.gateway.failover, 'reads-only', 'v1-ops-gaps G-2: --rpc-fallback for get* reads, never a transaction');
  // v1-rpc-fallback G-1: herald + keeper read through a URL list; a transaction moves on only after a 4xx
  for (const svc of ['herald', 'keeper']) assert.equal(rpc.services[svc].failover, 'reads; a send only after a 4xx', svc);
  assert.match(herald(), /--rpc \$\{WYLLS_RPC_PRIMARY\} --rpc-fallback \$\{WYLLS_RPC_FALLBACK\} --source rpc/);
  // v1-ops-gaps-2: the gateway's reads that settle a send stay on the primary
  assert.match(rpc.services.gateway.never, /getSignatureStatuses.*getLatestBlockhash.*PRIMARY_ONLY_READS/);
});

test('(v1-ops-gaps-2 G-6) the watch may read the dedicated primary: opt-in only, its URL from the environment, never argv', () => {
  const rpc = JSON.parse(fs.readFileSync(path.join(PROD, 'rpc', 'rpc-endpoints.example.json'), 'utf8'));
  assert.match(rpc.services.health.config, /--rpc-url-env WYLLS_RPC_PRIMARY/);
  assert.ok(!('gap' in rpc.services.health), 'G-6 is no longer a gap');
  const unit = parseUnit(fs.readFileSync(path.join(UNITS, 'wylls-status.service'), 'utf8'));
  assert.deepEqual(unit.errors, []);
  const svc = unit.sections.Service;
  // rpc.env and the alert channel are loaded (by systemd, as root) before status.env; optional ('-')
  assert.deepEqual(svc.EnvironmentFile, ['-/etc/wylls/credentials/rpc.env', '-/etc/wylls/credentials/alert.env', '-/etc/wylls/status.env']);
  const watchLine = svc.ExecStartPre.find((l) => l.includes('world-watch.mjs'));
  assert.ok(watchLine, 'the world-watch.mjs ExecStartPre');
  // the command: no --rpc-url-env and no RPC URL / variable on the command line; the world is named by status.env, never by default
  assert.doesNotMatch(watchLine, /--rpc-url-env|WYLLS_RPC_PRIMARY|https?:\/\/|--world/);
  assert.match(watchLine, /\$\$WATCH_EXTRA_ARGS/);
  // status.env: the opt-in is documented, not on by default
  const env = fs.readFileSync(path.join(PROD, 'env', 'status.env.example'), 'utf8');
  const active = env.split('\n').filter((l) => l && !l.startsWith('#'));
  assert.ok(active.every((l) => !l.includes('--rpc-url-env')), 'off by default');
  assert.match(env, /^#\s+--rpc-url-env WYLLS_RPC_PRIMARY$/m);
  // the runbook's gap table: G-6 done
  const runbook = fs.readFileSync(path.join(HERE, '../../../docs/frontier/devnet/PRODUCTION-VPS-RUNBOOK.md'), 'utf8');
  assert.match(runbook, /^\| G-6 \| ~~health\.mjs RPC pinned to the public endpoint~~ \*\*DONE \(v1-ops-gaps-2/m);
});

test('the status unit: pins first, then the watch, then the alert, and only then the status view (its exit 2 ends the run)', () => {
  const svc = parseUnit(fs.readFileSync(path.join(UNITS, 'wylls-status.service'), 'utf8')).sections.Service;
  const at = (word) => svc.ExecStartPre.findIndex((l) => l.includes(word));
  assert.equal(at('sha256sum'), 0);
  assert.ok(at('sha256sum') < at('world-watch.mjs') && at('world-watch.mjs') < at('alert.mjs'), svc.ExecStartPre.join('\n'));
  for (const w of ['world-watch.mjs', 'alert.mjs']) assert.match(svc.ExecStartPre[at(w)], /^-/, `${w}: its exit 1/2 must not stop the run`);
  // what one writes the next one reads
  const watch = svc.ExecStartPre[at('world-watch.mjs')], alert = svc.ExecStartPre[at('alert.mjs')], file = '/var/lib/wylls/status/status.jsonl';
  assert.match(watch, /> \/run\/wylls\/status\/health\.json'$/); assert.match(alert, /--from \/run\/wylls\/status\/health\.json /);
  const memory = '/var/lib/wylls/status/alert-state.json';
  assert.ok(watch.includes(`--alert-state ${memory}`) && alert.endsWith(`--state ${memory}`));
  // … and what is kept: written by the service's own user, the one that logrotate becomes
  assert.match(svc.ExecStart[0], new RegExp(`^/bin/sh -c 'exec \\S+/node .*/status-view\\.mjs .* \\$\\$STATUS_EXTRA_ARGS >> ${file}'$`)); assert.match(fs.readFileSync(path.join(PROD, 'logrotate/wylls.example'), 'utf8'), new RegExp(`^${file} \\{[^}]*\\n +su ${svc.User[0]} ${svc.Group[0]}\\n`, 'm'));
  // (an older unit let systemd make it, as root: then this user could not add to it, and every look would fail)
  assert.ok(svc.ExecStartPre.includes(`-+/bin/chown -h ${svc.User[0]}:${svc.Group[0]} ${file}`));
  // every world's settings name their world, their unit files and nothing on a command line that is secret
  for (const [f, n, archive] of [['env/status.env.example', 3, 'archive.jsonl'], ['env/world4/status.env.example', 4, 'archive-w4.jsonl']]) {
    const args = /^WATCH_EXTRA_ARGS=(.*)$/m.exec(fs.readFileSync(path.join(PROD, f), 'utf8'))[1].split(' ');
    assert.equal(args[args.indexOf('--world') + 1], String(n), f);
    assert.equal(path.basename(args[args.indexOf('--judges') + 1]), archive, f);
    assert.doesNotMatch(args.join(' '), /https?:|WYLLS_ALERT/);
  }
  // the time limit: the watch's and the alert's own limits fit in it, and it fits in the timer's period
  assert.ok(Number(svc.TimeoutStartSec[0]) >= 95 + 25 && Number(svc.TimeoutStartSec[0]) < 300);
  assert.match(fs.readFileSync(path.join(UNITS, 'wylls-status.timer'), 'utf8'), /^OnUnitActiveSec=5min$|^OnCalendar=\*:0\/5$/m);
});

test('whatever fails and hands its alarm to wylls-alert@ is asked about by the watch: alert-send keeps silent while the watch runs', () => {
  // (a backup that could not be sent away failed every hour, alert-send left it to the watch, and the watch had never heard of it)
  const svc = (f) => parseUnit(fs.readFileSync(path.join(UNITS, f), 'utf8')).sections, status = svc('wylls-status.service').Service;
  const shown = (file) => status.ExecStartPre.filter((l) => l.includes('/usr/bin/systemctl show ')).filter((l) => l.includes(`> /run/wylls/status/${file}'`)).flatMap((l) => l.match(/\bwylls-[a-z0-9-]+\.service\b/g));
  const watch = status.ExecStartPre.find((l) => l.includes('world-watch.mjs')), all = fs.readdirSync(UNITS).filter((f) => f.endsWith('.service'));
  for (const f of ['units.txt', 'jobs.txt']) assert.ok(watch.includes(`--${f.slice(0, -4)} /run/wylls/status/${f} `), `the watch is given ${f}`);
  const handsOver = all.filter((f) => (svc(f).Unit.OnFailure ?? []).includes('wylls-alert@%n.service') && f !== 'wylls-status.service');
  assert.deepEqual([...shown('units.txt'), ...shown('jobs.txt')].sort(), handsOver.sort());
  // … each in the right list: a oneshot is "inactive" between two runs, which status-view.mjs and serviceCheck call down
  const oneshot = (f) => svc(f).Service.Type?.[0] === 'oneshot';
  assert.deepEqual([shown('units.txt').filter(oneshot), shown('jobs.txt').filter((f) => !oneshot(f))], [[], []]);
  assert.ok(!status.ExecStart[0].includes('jobs.txt'), 'status-view.mjs would call an ended job down');
  // … with every property that the watch reads: without UnitFileState a door that was closed on purpose is an outage, every six hours
  const props = (file) => / --property=(\S+) /.exec(status.ExecStartPre.find((l) => l.includes(`> /run/wylls/status/${file}'`)))[1].split(',').sort();
  assert.deepEqual([props('units.txt'), props('jobs.txt')], [['ActiveState', 'Id', 'LoadState', 'NRestarts', 'Result', 'SubState', 'UnitFileState'], ['ActiveState', 'ExecMainExitTimestampMonotonic', 'Id', 'LoadState', 'Result', 'SubState']]);
  for (const n of [3, 4]) {
    const w = JSON.parse(fs.readFileSync(path.join(HERE, `../worlds/world-${n}.json`), 'utf8'));
    for (const j of w.jobs ?? []) assert.ok(shown('jobs.txt').includes(j.unit) && fs.existsSync(path.join(UNITS, j.unit.replace(/service$/, 'timer'))), `world ${n}: ${j.unit}`);
    for (const u of w.units) assert.ok(shown('units.txt').includes(u.unit), `world ${n}: ${u.unit}`);
  }
  assert.deepEqual(JSON.parse(fs.readFileSync(path.join(HERE, '../worlds/world-4.json'), 'utf8')).jobs.map((j) => j.unit), ['wylls-backup.service']);
});

test('the keeper\'s report (money, pace) reaches the herald: two users, one file in a directory that the keeper\'s unit makes', () => {
  const s = (u) => parseUnit(fs.readFileSync(path.join(UNITS, u), 'utf8')).sections.Service, k = s('wylls-keeper.service'), dir = path.posix.dirname(KEEPER_REPORT);
  assert.deepEqual(k.RuntimeDirectory.map((d) => `/run/${d}`), [dir]); assert.deepEqual(k.RuntimeDirectoryMode, ['0755'], 'the herald is another user');
  assert.deepEqual(k.RuntimeDirectoryPreserve, ['yes'], 'a dead keeper leaves its last report: "silent" is a FAIL, "none" only a WARN');
  assert.match(s('wylls-herald.service').ExecStart[0], new RegExp(` --keeper-health ${KEEPER_REPORT.replaceAll('.', '\\.')}( |$)`));
  assert.notEqual(k.User[0], s('wylls-herald.service').User[0]);
});
test('the hourly backup: it must leave the machine, its failure is handed over, and the watch is told where the files are', () => {
  const b = parseUnit(fs.readFileSync(path.join(UNITS, 'wylls-backup.service'), 'utf8')).sections;
  assert.match(b.Service.ExecStart[0], /state-backup\.mjs pack --away /, 'without --away a backup that has nowhere to go would count as good');
  assert.deepEqual(b.Unit.OnFailure, ['wylls-alert@%n.service']);
  const out = / --out (\S+)/.exec(b.Service.ExecStart[0])[1], env = /^WATCH_EXTRA_ARGS=(.*)$/m.exec(fs.readFileSync(path.join(PROD, 'env/world4/status.env.example'), 'utf8'))[1].split(' ');
  assert.equal(env[env.indexOf('--backups') + 1], out);
  // (the open copy: on the disk, for the journal alone outgrows a server's /run in some weeks; and it goes however the unit ends, also what root's half left half done)
  const [files, open] = b.Service.StateDirectory[0].split(' ').map((d) => `/var/lib/${d}`), at = (k, word) => b.Service[k].find((l) => l.includes(word)).split(' ');
  assert.equal(files, out); assert.equal(at('ExecStartPre', 'backup-gather')[1], open); assert.equal(at('ExecStart', '--gathered')[at('ExecStart', '--gathered').indexOf('--gathered') + 1], `${open}/state`);
  assert.deepEqual(b.Service.ExecStopPost, [`+/bin/rm -rf ${open}/state`]);
});

test('the owner may stop the AI residents (the file HALT) without an alarm: their supervisor stays up (on the Mac: mac-lib.test.mjs)', () => {
  const unit = parseUnit(fs.readFileSync(path.join(UNITS, 'wylls-ai-supervisor.service'), 'utf8')).sections.Service.ExecStart[0], text = (f) => fs.readFileSync(path.join(PROD, f), 'utf8');
  assert.match(unit, /ai-supervisor\.mjs .*--stay-on-halt(\s|$)/, 'without it the program ends, and what restarts it counts that as a crash');
  assert.match(text('../ai-supervisor.mjs'), /\^--stay-on-halt/, 'the program knows it');
});

test('who sets this up is asked for both addresses, by every guide and every tool that says "ready"', () => {
  const text = (f) => fs.readFileSync(path.join(PROD, f), 'utf8');
  for (const f of ['mac/README.md', 'bootstrap/README.md', 'env/alert.env.example']) for (const word of ['WYLLS_ALERT_URL', 'WYLLS_HEARTBEAT_URL']) assert.ok(text(f).includes(word), `${f} does not name ${word}`);
  assert.match(text('mac/README.md'), /~\/\.wylls-watch\/world-4\/alert\.env/);
  // a mark in the wrong place would change nothing, and nobody would see why: the guides name the file that the loop hands to the watch
  assert.match(text('../world-watch-loop.sh'), /DIR=\$\{WATCH_DIR:-\$HOME\/\.wylls-watch\/world-\$WORLD\}[^]*--door-closed \$DIR\/door-closed /);
  for (const f of ['mac/README.md', '../README.md']) assert.match(text(f), /echo "[^"]+" > ~\/\.wylls-watch\/world-4\/door-closed`/, f);
  // the test message as written must find the settings: without them it only says "no channel is set"
  for (const f of ['mac/README.md', 'bootstrap/README.md']) { const lines = text(f).split('\n').filter((l) => /alert\.mjs --test/.test(l)); assert.ok(lines.length, f); for (const l of lines) assert.match(l, /alert\.mjs --test --env-file \S+/, f); }
  assert.match(text('mac/mac-jobs.mjs'), /fileHoles\(/); assert.match(text('vps-release.mjs'), /\bholes\(/); assert.match(text('bootstrap/world-move.mjs'), /\bholes\(/);
});

test('what a service writes lies in the journal alone, for 30 days, as the privacy page says. Ubuntu by itself hands a second copy to /var/log/syslog', () => {
  const text = (f) => fs.readFileSync(path.join(PROD, f), 'utf8'), j = parseUnit(text('logrotate/journald-wylls.conf.example')).sections.Journal;
  assert.deepEqual([j.Storage, j.MaxRetentionSec, j.ForwardToSyslog], [['persistent'], ['30day'], ['no']]);
  // Ubuntu's own /usr/lib/systemd/journald.conf.d/syslog.conf says "yes", and of all such files the one whose NAME sorts last decides
  const name = /^put \d+ \/etc\/systemd\/journald\.conf\.d\/(\S+\.conf) /m.exec(text('bootstrap/harden.sh'))?.[1]; assert.ok(name > 'syslog.conf', `${name} would be read before Ubuntu's own file`);
  assert.match(text('bootstrap/README.md'), /`grep -c wylls-herald \/var\/log\/syslog` must say 0/, 'a person looks once on the real server');
});

// --- the guide that a person follows for the move
const GUIDE = fs.readFileSync(path.join(PROD, 'bootstrap/README.md'), 'utf8'), BOOK = fs.readFileSync(path.join(HERE, '../../../docs/frontier/devnet/PRODUCTION-VPS-RUNBOOK.md'), 'utf8');
/** Its steps → [number, text]. */
const STEPS = GUIDE.split('## Every step a person must do')[1].split('\n## ')[0].split(/^(?=\d+\. )/m).slice(1).map((t) => [Number.parseInt(t, 10), t]);
test('one instruction for the move: the runbook keeps what others point to in its sections 10 and 11, and no second way by hand', () => {
  const section = (n) => BOOK.split(new RegExp(`^## ${n}\\. `, 'm'))[1].split(/^## /m)[0];
  for (const n of [6, 10, 11]) assert.ok(section(n).includes('](../../../scripts/devnet/production/bootstrap/README.md)'), `section ${n} does not name the guide`);
  for (const n of [10, 11]) assert.doesNotMatch(section(n), /\bscp\b|\.backup\b|restic|\bgpg\b|quick tunnel/, `section ${n}`);
  assert.match(section(10), / hourly, keep 48 \+ daily 14 /); assert.match(section(11), /\*\*Never run two keepers \(or two gateways\) with the same seed\.\*\*/);
  for (const list of ['for p in $(pgrep -x frontier-keeper); do', "grep '[f]rontier/server\\.mjs'"]) assert.ok(section(11).includes(list), list); // (the launch checklist: "make both lists of runbook §11 again")
  assert.match(GUIDE, /\*\*This is the only instruction for the move\.\*\*/);
});
test('the guide: eighteen steps, each with its commands, and every command and flag in it is one that the tool knows', () => {
  assert.deepEqual(STEPS.map(([n]) => n), Array.from({ length: 18 }, (_, i) => i + 1));
  // (the first command's whole name is not written out here: by that word CI takes a file for one that makes keys, and leaves all of it out)
  const has = { 1: [/`ssh-\S+ -t ed25519`/], 2: [/`rm ~\/\.cloudflared\/cert\.pem`/], 4: [/gh workflow run linux-release\.yml --ref/, /gh run download <number> --name wylls-linux-x86_64-<commit> --dir wylls-build-<commit>$/m], 5: [/`ssh root@<server>`/, /git clone \S+ repo && git -C repo checkout <commit>/, /SHASUMS256\.txt/, /cloudflared-linux-amd64$/m, /> cloudflared\.sha256$/m, /> ruleset-hash$/m, /scp wylls-build-<commit>\/\*/],
    6: [/console/, /ufw allow 22\/tcp/], 8: [/scp \S+\.json root@<server>:\/etc\/wylls\/credentials\/cloudflared-tunnel\.json/, /apt-get install -y rclone/, /systemctl status wylls-herald/], 9: [/scp manifest\.json seg-\*\.log root@<server>:\/root\/history\//, /cutover history --from \/root\/history --go/],
    10: [/--to ~\/opened-1\n +scp -r ~\/opened-1 root@<server>:\/root\/$/m, /--herald http:\/\/127\.0\.0\.1:41240/, /\*\*World 3 on the same machine stays alone\.\*\*/, /\*\*Giving the move up\?\*\* On the server `\$N \$B\/world-move\.mjs back --go`/], 11: [/cutover state --from \/root\/opened-1 --go/], 12: [/--old-machine-stopped --go/], 13: [/province\/0,1\/latest/], 14: [/\*\*Until here the way back is easy; from here on it is not\*\*/] };
  for (const [n, all] of Object.entries(has)) for (const re of all) assert.match(STEPS[n - 1][1], re, `step ${n}`);
  // what install.sh wants to find is what steps 4 and 5 put there
  for (const [, f] of fs.readFileSync(path.join(PROD, 'bootstrap/install.sh'), 'utf8').matchAll(/^# {3}(\S+?)(?:\/|-<commit>\S*|-v20\S*)?(?: \+ (\S+))? {2,}/gm)) assert.ok(STEPS[3][1].includes(f) || STEPS[4][1].includes(f), f);
  // a word that a command uses was said before: where the scripts lie, which Node, the program that keeps a command going
  const steps = STEPS.map(([, t]) => t).join(''); for (const [said, used] of [['B=/root/wylls-stage/repo/scripts/devnet/production/bootstrap', '$B/'], ['N=/opt/wylls/releases/<commit>/node/bin/node', '$N '], ['apt-get install -y curl git tmux', 'tmux new -A -s wylls']]) assert.ok(steps.includes(said) && steps.indexOf(said) < steps.indexOf(used), used);
  // the commands themselves, as the tools read them
  const source = (f) => fs.readFileSync(path.join(PROD, f), 'utf8'), keys = (t, name) => [...new RegExp(`^const ${name} = \\{(.*)\\};$`, 'm').exec(t)[1].matchAll(/(?:^|, | )'?([a-z-][a-z -]*?)'?(?=[:,]| *$)/g)].map((m) => m[1]);
  const move = source('bootstrap/world-move.mjs'), backup = source('state-backup.mjs'), known = { move: { commands: keys(move, 'COMMANDS'), values: keys(move, 'FLAGS'), marks: keys(move, 'BOOLS') }, backup: { commands: keys(backup, 'COMMANDS'), values: keys(backup, 'FLAGS'), marks: ['--last', '--server', '--away', '--restore'] } };
  assert.ok(known.move.commands.includes('cutover history') && known.move.marks.includes('--old-machine-stopped') && known.backup.values.includes('--herald') && known.backup.commands.length === 4, JSON.stringify(known));
  let seen = 0;
  for (const [tool, k] of [['world-move', known.move], ['state-backup', known.backup]]) for (const [, line] of GUIDE.replace(/\\\n\s*/g, '').matchAll(new RegExp(`${tool}\\.mjs ([^\\n\`#]+)`, 'g'))) {
    const w = line.replace(/<[^>]*>/g, 'X').trim().split(/\s+/), command = w.splice(0, w[0] === 'cutover' ? 2 : 1).join(' '); seen++;
    assert.ok(k.commands.includes(command), `${tool} knows no \`${command}\``);
    for (let i = 0; i < w.length; i++) if (w[i].startsWith('--')) { assert.ok(k.values.includes(w[i]) || k.marks.includes(w[i]), `${tool} ${command}: ${w[i]}`); if (k.values.includes(w[i])) { i++; assert.ok(w[i] && !w[i].startsWith('--'), `${line}: a value is missing`); } }
  }
  assert.ok(seen >= 20, `${seen} commands found`);
  // … and a flag that is named by itself (`--no-key` is the rehearsal's, `--print-addresses` the keeper's, `--without` the watch's, `--data` the herald's)
  for (const [, f] of GUIDE.matchAll(/`(--[a-z-]+)(?: [a-z]+)?`/g)) assert.ok([known.move, known.backup].some((k) => k.values.includes(f) || k.marks.includes(f)) || ['--no-key', '--print-addresses', '--without', '--data'].includes(f), f);
  assert.equal(COPY_HOURS, 6); for (const re of [/\*\*Only after `back` is a second try safe\*\*/, /more than six hours, or when the chain shows a turn that was settled since/]) assert.match(STEPS[9][1], re);
});
test('the guide: the server is rented last, for it costs from that hour on. No step before that one needs it, and what the order page asks has its answer there', () => {
  assert.match(STEPS[0][1], /rented last, in step 5/); for (const [n, t] of STEPS.slice(0, 4)) assert.ok(!t.includes('<server>'), `step ${n} needs the server already`);
  const rent = STEPS[4][1]; assert.ok(rent.indexOf('`<server>` stands for') >= 0 && rent.indexOf('`<server>` stands for') < rent.indexOf('ssh root@<server>'));
  const asked = Object.fromEntries([...rent.matchAll(/^ {4}\| ([^|]+?) \| ([^|]+?) \|$/gm)].map((m) => [m[1], m[2]]));
  for (const k of ['Region', 'Root Password', 'Backups', 'Encrypt Disk', 'Networking', 'Firewall']) assert.ok(asked[k]?.length > 1, `${k} has no answer`);
  assert.match(asked.Backups, /^off/); assert.match(asked.Firewall, /^"No firewall/);
});
test('the guide: how rclone comes onto the server is said once, by a person\'s hand, and in the words of the unit that uses it', () => {
  const step = STEPS[7][1], unit = parseUnit(fs.readFileSync(path.join(UNITS, 'wylls-backup.service'), 'utf8')).sections.Service, line = /^# {3}WYLLS_BACKUP_SEND=(\/usr\/bin\/rclone .+)$/m.exec(fs.readFileSync(path.join(PROD, 'env/backup.env.example'), 'utf8'))[1];
  assert.ok(step.includes(`\`WYLLS_BACKUP_SEND=${line.replace('BUCKET', '<bucket>')}\``), 'the guide and the example name the same line');
  const conf = /--config (\S+)/.exec(line)[1], dir = path.dirname(conf); assert.ok(unit.StateDirectory[0].split(' ').includes(path.relative('/var/lib', dir)), 'it lies where the unit may read, and where a tidy-up of backups leaves it alone');
  // (systemd makes that directory only at the first start, which is step 14: whoever makes it before that makes it as systemd would)
  assert.ok(step.includes(`install -d -o ${unit.User} -g ${unit.Group} -m ${unit.StateDirectoryMode} ${dir}\n`)); assert.match(step, new RegExp(`install -o ${unit.User} -g ${unit.Group} -m 0600 /dev/null `));
  // the line that makes the file, typed once more, does not empty it
  assert.match(step, /\[ -e \$F \] \|\| install -o/); assert.ok(step.includes(`F=${conf}\n`)); assert.match(step, /^ +no_check_bucket = true$/m);
});
test('the guide: when the walk-through has ended the door is closed again, the release with the terms comes next, and the AI players after it', () => {
  const [, text] = STEPS[14], at = (s) => { const i = text.indexOf(s); assert.ok(i >= 0, s); return i; };
  assert.ok(at('**After the walk-through the door is closed again**') < at('`systemctl disable --now wylls-tunnel`')); assert.ok(at('`systemctl disable --now wylls-tunnel`') < at('**Then the second release, the one with the terms.**'));
  assert.match(text, /step 18, the last point/); assert.match(STEPS[17][1].trimEnd().split('\n    - ').at(-1), /^Before the privacy page comes out: the old machine's records/, 'the last point of step 18 is the one that is meant');
  assert.match(text, /Steps 16 and 17 come after it/); assert.match(GUIDE.split('## Every step a person must do')[0], /\*\*A newer release on a server that already runs\.\*\*/, 'the way that this sentence points to');
});
test('the guide: whoever opened a copy looks after it until it is gone, on both machines, and it goes as soon as the state is in place', () => {
  const t = STEPS[10][1]; for (const re of [/Whoever typed `open` looks after it until it is gone/, /`rm -rf ~\/opened-1`/, /`rm -rf \/root\/opened-1`/, /`\$N \$B\/world-move\.mjs where` names it/]) assert.match(t, re);
  const lost = GUIDE.split('\nThe server is lost:')[1], [gone, starts] = ['rm -rf /root/opened\n', 'cutover writers --old-machine-stopped --go'].map((s) => lost.indexOf(s)); assert.ok(gone > lost.indexOf('cutover state --from /root/opened --restore --go') && gone < starts, 'after a restore it goes at the same moment');
  // (the seeds in it are 0400: without -f `rm` asks about just these, and Return keeps them)
  assert.doesNotMatch(GUIDE, /rm -r (~|\/root)\/opened/); assert.match(lost.split('No new server yet?')[1].split('\n\n')[0], /`rm -rf ~\/opened`/, 'also when the old machine takes the world back');
});
test('the guide: a lost server is switched off by its provider and never on again; a door that was closed is closed again; the newest backup is fetched without the server', () => {
  const lost = GUIDE.split('\nThe server is lost:')[1].split('\n## ')[0], at = (s) => { const i = lost.indexOf(s); assert.ok(i >= 0, s); return i; };
  // (a server that crashed, or on which somebody typed `poweroff`, is switched on again by its provider, and its keeper starts with it, beside the new one's)
  assert.ok(at("**switch it off on its provider's page, never from inside, and never switch it on again**") < at('steps 5 to 9')); at('recover-from-unexpected-shutdowns-with-lassie)'); assert.match(lost, /Delete it there once the new one has settled a turn \(step 13\)/);
  assert.ok(at('cutover public --go') < at('**Was the door closed before? Close it again right after this:** `systemctl disable --now wylls-tunnel`')); assert.match(lost, /\(step 15 says how it is fetched\)/);
  assert.match(STEPS[14][1], /"Download" \(\[their page\]\(https:\/\/developers\.cloudflare\.com\/r2\/objects\/download-objects\/\)\)/); assert.match(STEPS[14][1], /state-backup\.mjs check <the file> --key ~\/wylls-backup-key\/wylls-backup-key\.pem/);
});
test('the guide: the move itself goes in one go, its settings can be filled where it stands, and nobody starts an old loop out of habit', () => {
  // (from step 12 to step 14 the world runs with no watch and no backup; and a copy is too old after some hours)
  const [, move] = STEPS[9], go = '**From the last copy to the end of step 14 it goes in one go, never with a night in between.**'; assert.ok(move.indexOf(go) > move.indexOf('**Now the move itself') && move.indexOf(go) < move.indexOf('Then the last copy.')); assert.match(move.slice(move.indexOf(go)).split('\n')[0], /"Giving the move up\?"[^]*step 14 first/);
  // the program and the keeper's settings are not on the server yet when step 8 asks for the wallets
  assert.match(STEPS[7][1], /`bin\/frontier-keeper --config keeper-a\/keeper\.toml --print-addresses \| grep '\^funder'`/);
  // the loops of the old machine: another name, and the names back wherever the guide lets them start again
  const [, live] = STEPS[14], away = 'for f in run-*-w4.sh; do mv $f $f.moved; done', again = 'for f in run-*-w4.sh.moved; do mv $f ${f%.moved}; done'; assert.ok(live.indexOf('stop what is left of World 4') < live.indexOf(away) && live.indexOf(away) < live.indexOf(again));
  for (const [from, to] of [['**Carrying the state back.**', '\n## '], ['No new server yet?', '\n\n']]) assert.match(GUIDE.split(from)[1].split(to)[0], /names back \(step 15\)/, from);
});
test('the guide: the door can be closed with a phone alone, in two ways, and it says that nobody has tried them', () => {
  const t = GUIDE.split('**To close the door with a phone alone.**')[1]?.split('\n\n**')[0] ?? ''; assert.match(t, /\*\*neither tried yet\*\*/);
  for (const re of [/Launch LISH Console/, /`systemctl disable --now wylls-tunnel`/, /"Save as Draft"/, /"Deploy"/, /\(http\.host eq "world4\.<domain>"\) or \(http\.host eq "mcp\.<domain>"\)/]) assert.match(t, re);
  assert.ok([...t.matchAll(/\]\(https:\/\/(techdocs\.akamai|developers\.cloudflare)\.com\//g)].length >= 2, 'with the companies\' own pages');
});
test('the guide says until when the way back is easy, and what comes after that', () => {
  const back = GUIDE.split('\n## If it goes wrong\n')[1]?.split('\n## ')[0] ?? '';
  for (const re of [/\*\*Before step 12:\*\*/, /\*\*After step 12, before step 14:\*\* .*its state is the newer one\. Carry it back first/, /\*\*After step 14 the way is forward\.\*\* .*world4\.<domain>/, /pack --last --server/, /state-backup\.mjs lay/]) assert.match(back, re);
});

test('no guide deletes old records by itself: the launch checklist has the step, in which the owner sees the list first', () => {
  for (const f of ['mac/README.md', 'bootstrap/README.md']) {
    const t = fs.readFileSync(path.join(PROD, f), 'utf8'), list = /`(docs\/[^`]*LAUNCH-CHECKLIST\.md)`, chapter 8/.exec(t)?.[1];
    assert.ok(list && fs.existsSync(path.join(PROD, '../../..', list)), `${f} names no checklist, or one that is not there: ${list}`);
    assert.doesNotMatch(t, /-delete\b|(-exec|xargs)[^\n`]*\brm\b|\brm [^\n`]*[*?]/, `${f}: a pattern takes other programs' files with it`);
  }
});

test('the last resort alert needs no release file, and never speaks beside the watch', () => {
  const svc = parseUnit(fs.readFileSync(path.join(UNITS, 'wylls-alert@.service'), 'utf8')).sections.Service;
  assert.ok(svc.ExecStart.every((l) => !l.includes('/opt/wylls')), 'it must work when the release does not');
  assert.match(svc.ExecStart[1], /^-\/usr\/local\/lib\/wylls\/alert-send %i$/, 'its failure never hides the journal line');
  // it reads the state dir of the status unit: the same user, or systemd would hand the directory to another one
  const status = parseUnit(fs.readFileSync(path.join(UNITS, 'wylls-status.service'), 'utf8')).sections.Service;
  for (const k of ['User', 'Group', 'StateDirectory', 'StateDirectoryMode']) assert.deepEqual(svc[k], status[k], k);
  const sh = fs.readFileSync(path.join(PROD, 'alert-send.sh'), 'utf8');
  assert.doesNotMatch(sh.replace(/^#.*$/gm, ''), /\/opt\/wylls|\bnode\b/);
  assert.match(sh, /curl [^\n]*--config -/, 'the address goes to curl through stdin, not through argv');
});

test('status view: health.mjs JSON (JST stamp), stale and WARN/FAIL lines become alerts', () => {
  const now = Date.parse('2026-12-19T09:00:00Z');
  assert.equal(healthAtMs('2026-12-19 18:00:00 JST'), now);
  const h = { at: '2026-12-19 17:55:00 JST', overall: { level: 'WARN', n: { OK: 20, WARN: 1, FAIL: 0 } }, checks: [{ level: 'OK', key: 'herald.lag', detail: 'x' }, { level: 'WARN', key: 'bal.funder-1', detail: '0.9 SOL' }] };
  const r = fromHealth(h, { nowMs: now, maxAgeS: 1200 });
  assert.equal(r.level, 'WARN');
  assert.deepEqual(r.alerts.map((a) => a.key), ['bal.funder-1']);
  const old = fromHealth({ ...h, at: '2026-12-19 17:00:00 JST' }, { nowMs: now, maxAgeS: 1200 });
  assert.equal(old.level, 'FAIL');
  assert.ok(old.alerts.some((a) => a.key === 'health.stale'));
  assert.equal(fromHealth({ nope: 1 }, { nowMs: now, maxAgeS: 1200 }).level, 'FAIL');
});

const supervisor = (over = {}) => ({
  schema: 'wylls-ai-supervisor-health-v1', updatedAt: '2026-12-19T08:59:00.000Z', operatorDay: '2026-12-19', operatorDayEndsAt: '2026-12-19T15:00:00.000Z',
  world: { name: 'world4' },
  fleet: { totalResidents: 3, running: 3, pausedCap: 0, backingOff: 0, haltedFatal: 0, disabled: 0, stopped: 0, idle: 0, totalSendsToday: 12, maxTotalSendsDay: 600, totalLamportsToday: 0, totalSolToday: 0.01, maxTotalSolDay: 1, fleetCapHit: null, ...over.fleet },
  residents: over.residents ?? [{ id: 'r1', state: 'running', consecutiveFailures: 0 }],
});

test('status view: the AI supervisor health JSON (#807 schema) → OK / WARN / FAIL', () => {
  const ctx = { nowMs: Date.parse('2026-12-19T09:00:00Z'), maxAgeS: 1200 };
  assert.equal(fromSupervisor(supervisor(), ctx).level, 'OK');
  assert.equal(fromSupervisor(supervisor({ fleet: { haltedFatal: 1 } }), ctx).level, 'FAIL');
  const halted = fromSupervisor(supervisor({ fleet: { haltedFatal: 1 }, residents: [{ id: 'r1', state: 'running', lastReason: 'exit_1' }, { id: 'r2', state: 'halted_fatal', lastReason: 'max-turns' }] }), ctx);
  assert.deepEqual(halted.alerts.map((a) => [a.level, a.detail]), [['FAIL', '1 resident(s) gave up and need a person (r2: max-turns)']]);
  const held = fromSupervisor(supervisor({ fleet: { running: 2, haltedOperator: 1 } }), ctx); assert.deepEqual([held.level, held.detail], ['OK', 'running 2/3, paused 0, halted 0, stopped by a person 1, 12 sends today']);
  assert.equal(fromSupervisor(supervisor({ fleet: { fleetCapHit: 'maxTotalSolDay' } }), ctx).level, 'WARN');
  assert.equal(fromSupervisor(supervisor({ fleet: { totalSolToday: 0.85 } }), ctx).level, 'WARN');
  assert.equal(fromSupervisor(supervisor({ residents: [{ id: 'r2', consecutiveFailures: 4, lastExitCode: 1, lastReason: 'exit' }] }), ctx).alerts[0].key, 'resident.r2');
  assert.equal(fromSupervisor({ ...supervisor(), updatedAt: '2026-12-19T08:00:00.000Z' }, ctx).level, 'FAIL');
  assert.equal(fromSupervisor({ ...supervisor(), schema: 'other' }, ctx).level, 'FAIL');
});

test('status view: systemctl show blocks; start-limit-hit and failed are FAIL, restarts WARN, timer oneshot inactive OK', () => {
  const txt = 'Id=wylls-herald.service\nActiveState=active\nSubState=running\nResult=success\nNRestarts=0\n\nId=wylls-keeper.service\nActiveState=failed\nSubState=failed\nResult=start-limit-hit\nNRestarts=5\n\nId=wylls-gateway.service\nActiveState=active\nSubState=running\nResult=success\nNRestarts=2\n\nId=wylls-status.service\nActiveState=inactive\nSubState=dead\nResult=success\nNRestarts=0\n';
  const units = parseSystemctlShow(txt);
  assert.equal(units.length, 4);
  // a server has the judge of its own world: the other world's is "not-found", and that is no failure (it was one, at every run)
  const gone = { Id: 'wylls-world-goals.service', LoadState: 'not-found', ActiveState: 'inactive', SubState: 'dead', Result: 'success', NRestarts: '0' }, fine = { Id: 'wylls-herald.service', LoadState: 'loaded', ActiveState: 'active', SubState: 'running', Result: 'success', NRestarts: '0' };
  assert.deepEqual([fromUnits([fine, gone]).level, fromUnits([fine, gone]).detail, fromUnits([gone]).level], ['OK', '1 unit(s), 0 not OK; not installed: wylls-world-goals.service', 'FAIL']);
  // … and closing it is no crash: cloudflared lets go of players who are still connected (30 s, unless it is told otherwise) well before systemd kills it, which would be Result=timeout
  const T = parseUnit(fs.readFileSync(path.join(UNITS, 'wylls-tunnel.service'), 'utf8')).sections.Service, grace = Number(/^TUNNEL_GRACE_PERIOD=(\d+)s$/.exec(T.Environment?.[0])?.[1]);
  assert.ok(grace > 0 && grace <= Number(T.TimeoutStopSec[0]) / 2, `cloudflared waits ${grace} s, systemd ${T.TimeoutStopSec[0]} s`);
  // the door closed on purpose (`systemctl disable --now wylls-tunnel`): named; world-watch.mjs says whether it is missed. Stopped alone, or crashed, is not that
  const off = { Id: 'wylls-tunnel.service', LoadState: 'loaded', ActiveState: 'inactive', SubState: 'dead', Result: 'success', NRestarts: '0', UnitFileState: 'disabled' }, tunnel = (o) => fromUnits([fine, { ...off, ...o }]);
  assert.deepEqual([tunnel({}).level, tunnel({}).detail], ['OK', '1 unit(s), 0 not OK; switched off: wylls-tunnel.service']); assert.deepEqual([tunnel({ UnitFileState: 'enabled' }), tunnel({ UnitFileState: undefined }), tunnel({ ActiveState: 'failed', Result: 'exit-code' })].map((r) => r.level), ['FAIL', 'FAIL', 'FAIL']);
  const r = fromUnits(units);
  assert.equal(r.level, 'FAIL');
  assert.deepEqual(r.alerts.map((a) => [a.key, a.level]), [['wylls-keeper.service', 'FAIL'], ['wylls-gateway.service', 'WARN']]);
});

test('status view: merge, changed only on a level change, a named-but-missing file is FAIL, args are checked', () => {
  const files = {
    '/s/health.log': 'garbage line\n' + JSON.stringify({ at: '2026-12-19 17:59:00 JST', overall: { level: 'OK', n: { OK: 3, WARN: 0, FAIL: 0 } }, checks: [] }) + '\n',
    '/s/sup.json': JSON.stringify(supervisor()),
    '/s/last.json': JSON.stringify({ overall: 'OK' }),
  };
  const read = (f) => { if (!(f in files)) throw Object.assign(new Error('nope'), { code: 'ENOENT' }); return files[f]; };
  const nowMs = Date.parse('2026-12-19T09:00:00Z');
  const a = run({ health: '/s/health.log', supervisor: '/s/sup.json', state: '/s/last.json', maxAgeS: 1200, nowMs }, read);
  assert.equal(a.schema, STATUS_SCHEMA);
  assert.equal(a.overall, 'OK');
  assert.equal(a.changed, false);
  const b = run({ health: '/s/health.log', supervisor: '/s/missing.json', state: '/s/last.json', maxAgeS: 1200, nowMs }, read);
  assert.equal(b.overall, 'FAIL');
  assert.equal(b.changed, true);
  assert.equal(b.previous, 'OK');
  assert.ok(b.alerts.some((x) => x.key === 'ai-supervisor.missing'));
  assert.throws(() => parseArgs([]), /at least one/);
  assert.throws(() => parseArgs(['--health']), /needs a value/);
  assert.throws(() => parseArgs(['--units', 'u', '--max-age-s', '0']), /> 0/);
});

test('status view reads the REAL AI supervisor summary (#807 buildHealthSummary, no process spawned)', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ops-sup-'));
  try {
    const cfg = validateConfig({
      world: 'devnet-world4', gateway: 'https://world.example.invalid/gw', herald: 'https://world.example.invalid',
      expectProgram: 'GGFRJr9dwzq5g4Dj4w1gN9DdSwhVz1McfUGtekiECMrr', expectSeason: '5iDH2fZy6jstCpHRvnVxAKY5xqnS63ohAyayvVNPLBHJ',
      stateRoot: dir,
      backoff: { initialMs: 1000, maxMs: 8000, multiplier: 2, stableResetMs: 60_000, maxConsecutiveFailures: 3 },
      fleetCaps: { maxTotalSendsDay: 100, maxTotalSolDay: 0.05, maxTotalInferenceUsdDay: 1.0 },
      residents: [{ id: 'res-a', nation: 0, maxSendsDay: 40, maxSolDay: 0.02, maxInferenceUsdDay: 0.5 }],
    });
    const nowMs = Date.UTC(2026, 11, 19, 9, 0, 0);
    const sup = new AiSupervisor(cfg, { now: () => nowMs, spawnFn: () => { throw new Error('no spawn in this test'); } });
    const summary = sup.buildHealthSummary(nowMs);
    const ok = fromSupervisor(summary, { nowMs, maxAgeS: 1200 });
    assert.equal(ok.level, 'OK', JSON.stringify(ok.alerts));
    summary.fleet.haltedFatal = 1;
    assert.equal(fromSupervisor(summary, { nowMs, maxAgeS: 1200 }).level, 'FAIL');
    assert.equal(fromSupervisor(summary, { nowMs: nowMs + 3600_000, maxAgeS: 1200 }).alerts.some((a) => a.key === 'supervisor.stale'), true);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('a program started through the link /opt/wylls/current must know that it was started', () => {
  // Node gives a program its real path (releases/<commit>/…) in import.meta.url and the link's in argv[1]. Our programs compare
  // the two to see whether they were started or imported: without the flag they see "imported", do nothing and exit 0.
  const dir = new URL('../production/systemd/', import.meta.url);
  let seen = 0;
  for (const f of fs.readdirSync(dir).filter((x) => x.endsWith('.service'))) {
    // (a module that is loaded before the program is no program: args-from-env.mjs)
    for (const [, before] of fs.readFileSync(new URL(f, dir), 'utf8').replaceAll(`${ARGS_FROM_ENV} `, '').matchAll(/^Exec\w+=.*?\/opt\/wylls\/current\/node\/bin\/node (.*?)\/opt\/wylls\/current\/src\/\S+\.mjs/gm)) {
      seen++; assert.equal(before, '--preserve-symlinks-main ', f);
    }
  }
  assert.ok(seen >= 9, `${seen} starts found`);
});
