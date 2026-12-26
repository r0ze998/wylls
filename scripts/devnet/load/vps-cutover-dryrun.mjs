#!/usr/bin/env node
// vps-cutover-dryrun: a ZERO-VPS rehearsal of moving World 4's services to a VPS (runbook
// docs/frontier/devnet/PRODUCTION-VPS-RUNBOOK.md §6 install, §10 backup, §11 cut-over, §12 upgrade / rollback), in a
// temporary staging directory and against loopback mocks. p2-w4-load-cutover-harness-1223. KEY-FREE: no host, no
// systemd, no real secret, no devnet / mainnet call. Prints GO or NO-GO.
//
//   node scripts/devnet/load/vps-cutover-dryrun.mjs [--overlay world4] [--inject NAME] [--out DIR] [--json] [--keep]
//   exit 0 = GO, 1 = NO-GO, 2 = bad arguments
//
// GO means: the shipped templates (scripts/devnet/production/), filled for World 4 from
// scripts/devnet/devnet-world4-profile.json, are consistent with each other and with what the live World 4 gateway
// runs, and the rehearsed steps (pin check, backup, link switch, rollback, start order, post-cut-over checks) work.
// It is NOT permission to cut over: buying a VPS and moving the world stay r0ze's decisions.
//
// Stages (each check has an id, a level MUST / SHOULD / INFO and the runbook section it rehearses):
//   install   templates → staging /etc/wylls + /etc/systemd/system, placeholders filled, modes set (§5, §6)
//   config    no placeholder left, World 4's program / season (never world 3's), ports, cross-file agreement, RPC
//             URL rules, every ${VAR} of a unit defined by its EnvironmentFile=, credentials present and 0400,
//             unit-lint (the repository's own), start order against After=
//   parity    the gateway unit against the flags the LIVE World 4 gateway runs with (LIVE_W4_GATEWAY_FLAGS below)
//   release   SHA256SUMS pin check, atomic `current` switch, a corrupted release is refused (§4, §12)
//   state     keeper journal + gateway state backup with digests, upgrade, rollback restores the journal; the
//             sponsor book's caps move with the gateway state file (§10, §11, §12)
//   plan      the §11 order as a step model: never two keepers or two gateways on one seed, the tunnel last
//   health    post-cut-over checks against loopback mocks: /h/season names World 4, keeper API 401 without a token,
//             the gateway through /gw, the genesis gate on every RPC URL, a read survives a primary 429 storm,
//             the status view (the repository's status-view.mjs) says OK
//
// The shipped World 4 templates carry the live gateway's flags (p2-vps-gateway-sponsor-parity-1223: the unit's
// $GATEWAY_SPONSOR_ARGS / $GATEWAY_EXTRA_ARGS, filled by env/world4/gateway.env.example), so the default verdict is GO.
// `--overlay world4` applies, IN THE STAGING COPY ONLY, the flags of OVERLAY_WORLD4 that a staged template does NOT
// already carry: on today's templates it adds nothing (no flag twice), on a tree whose templates lack them it is the
// old proposal. A template that loses the flags is NO-GO on parity (`--inject sponsor-flags-off` proves it).
// `--inject NAME` breaks one thing on purpose (INJECTIONS) to prove the matching check says NO-GO.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import { createHash } from 'node:crypto';
import { pathToFileURL } from 'node:url';
import { loadGatewayCode, publicRouteLimits, REPO_ROOT, rpcFallback } from './gateway-code.mjs';
import { closeClients, createClock, createMockGateway, createMockHerald, createRpcCluster, createStore, exchange, MAINNET_GENESIS, TESTNET_GENESIS, createRpcNode, rpcCall } from './mock-world.mjs';
import { genesisGate } from './rpc-failover-drill.mjs';
import { lintDir, parseUnit } from '../production/unit-lint.mjs';
import { fromEnv } from '../production/args-from-env.mjs';
import { fromUnits, merge, parseSystemctlShow } from '../production/status-view.mjs';

export const DRYRUN_SCHEMA = 'wylls-w4-vps-cutover-dryrun-v1';
const PROD = path.join(REPO_ROOT, 'scripts/devnet/production');
const RUNBOOK = path.join(REPO_ROOT, 'docs/frontier/devnet/PRODUCTION-VPS-RUNBOOK.md');

/**
 * The flags of the LIVE World 4 gateway that change what players can do (flag NAMES and the sponsor caps, read
 * 2026-12-23 from the operator's run script on the Mac; no path, URL, seed or token). The VPS unit must carry them or
 * the cut-over silently changes World 4: no operator-paid Join / first village / act fees, no research acts.
 */
export const LIVE_W4_GATEWAY_FLAGS = Object.freeze({
  switches: Object.freeze(['--devnet-play', '--devnet-play-research', '--sponsor-join', '--sponsor-first-village', '--sponsor-acts']),
  caps: Object.freeze({ '--sponsor-join-daily-count': '60', '--sponsor-join-daily-sol': '0.3', '--sponsor-join-per-wallet': '1', '--sponsor-join-per-ip': '3', '--sponsor-join-per-guest': '1',
    '--sponsor-acts-daily-count': '2000', '--sponsor-acts-per-wallet': '200', '--sponsor-acts-per-ip': '400' }),
});
/**
 * What `--overlay world4` appends to the STAGED gateway unit's ExecStart and gateway.env when the staged templates do
 * not already carry every live flag (Q-W4LC-1, answered: the templates ship them; see `overlayNeeded`).
 */
export const OVERLAY_WORLD4 = Object.freeze({
  env: Object.freeze({ SPONSOR_JOIN_DAILY_COUNT: '60', SPONSOR_JOIN_DAILY_SOL: '0.3', SPONSOR_JOIN_PER_WALLET: '1', SPONSOR_JOIN_PER_IP: '3', SPONSOR_JOIN_PER_GUEST: '1',
    SPONSOR_ACTS_DAILY_COUNT: '2000', SPONSOR_ACTS_PER_WALLET: '200', SPONSOR_ACTS_PER_IP: '400' }),
  execStartSuffix: ' --devnet-play-research --sponsor-join --sponsor-first-village --sponsor-acts --sponsor-join-daily-count ${SPONSOR_JOIN_DAILY_COUNT} --sponsor-join-daily-sol ${SPONSOR_JOIN_DAILY_SOL}'
    + ' --sponsor-join-per-wallet ${SPONSOR_JOIN_PER_WALLET} --sponsor-join-per-ip ${SPONSOR_JOIN_PER_IP} --sponsor-join-per-guest ${SPONSOR_JOIN_PER_GUEST}'
    + ' --sponsor-acts-daily-count ${SPONSOR_ACTS_DAILY_COUNT} --sponsor-acts-per-wallet ${SPONSOR_ACTS_PER_WALLET} --sponsor-acts-per-ip ${SPONSOR_ACTS_PER_IP}',
});
/** `--inject NAME` → the check that must fail. */
export const INJECTIONS = Object.freeze({
  'placeholder-left': 'config.no-placeholder-left',
  'world3-program': 'config.world4-program-and-season',
  'port-41920': 'config.ports',
  'keeper-port-mismatch': 'config.files-agree',
  'mainnet-rpc-host': 'config.rpc-urls',
  'undefined-env-var': 'config.unit-variables-defined',
  'misspelt-rpc-name': 'config.unit-variables-defined',
  'missing-credential': 'config.credentials-present-and-0400',
  'loose-credential-mode': 'config.credentials-present-and-0400',
  'sponsor-flags-off': 'parity.gateway-switches-of-live-world4',
  'root-user-unit': 'config.unit-lint',
  'bad-start-order': 'config.start-order',
  'corrupt-release': 'release.pins-verify',
  'lost-journal-backup': 'state.rollback-restores-the-journal',
  'two-keepers': 'plan.never-two-keepers-or-gateways',
  'mainnet-genesis': 'health.genesis-gate',
  'testnet-genesis': 'health.genesis-gate',
  'herald-wrong-world': 'health.herald-names-world4',
  'keeper-down': 'health.keeper-api-up-and-closed',
  'unit-failed': 'health.status-view-ok',
});

const sha256 = b => createHash('sha256').update(b).digest('hex');
const parseEnv = text => Object.fromEntries(String(text).split('\n').map(l => /^([A-Za-z_][A-Za-z0-9_]*)=(.*)$/.exec(l)).filter(Boolean).map(m => [m[1], m[2]]));
/** A unit's ExecStart with its `$VAR` / `${VAR}` filled from `vars`, as words (an empty unbraced value adds no word). */
const execWords = (execStart, vars) => String(execStart).replace(/\$\{?([A-Z][A-Z0-9_]+)\}?/g, (m, k) => vars[k] ?? m).split(/\s+/).filter(Boolean);
/** Does a gateway command line (words) lack a switch or a cap of the live World 4 gateway? → the overlay still has work. */
export function overlayNeeded(words) {
  return LIVE_W4_GATEWAY_FLAGS.switches.some(f => !words.includes(f)) || Object.entries(LIVE_W4_GATEWAY_FLAGS.caps).some(([f, v]) => !words.includes(f) || words[words.indexOf(f) + 1] !== v);
}
const tomlValue = (text, key) => { const m = new RegExp(`^${key}\\s*=\\s*(.+)$`, 'm').exec(text); if (!m) return undefined; try { return JSON.parse(m[1]); } catch { return m[1].trim(); } };

export function parseArgs(argv) {
  const o = { overlay: null, inject: null, out: null, json: false, keep: false };
  for (let i = 0; i < argv.length; i++) {
    const k = argv[i], v = () => { if (i + 1 >= argv.length) throw new Error(`${k} needs a value`); return argv[++i]; };
    if (k === '--overlay') o.overlay = v();
    else if (k === '--inject') o.inject = v();
    else if (k === '--out') o.out = v();
    else if (k === '--json') o.json = true;
    else if (k === '--keep') o.keep = true;
    else throw new Error(`unknown argument ${k}`);
  }
  if (o.overlay !== null && o.overlay !== 'world4') throw new Error('--overlay: only "world4"');
  if (o.inject !== null && !Object.hasOwn(INJECTIONS, o.inject)) throw new Error(`--inject: one of ${Object.keys(INJECTIONS).join(', ')}`);
  return o;
}

/** `sha256sum --check --strict` over a release directory's SHA256SUMS → the problems (empty: the pins hold). */
export function verifyPins(dir) {
  const out = [];
  let text;
  try { text = fs.readFileSync(path.join(dir, 'SHA256SUMS'), 'utf8'); } catch { return ['no SHA256SUMS']; }
  const lines = text.split('\n').filter(Boolean);
  if (!lines.length) out.push('SHA256SUMS is empty');
  for (const l of lines) {
    const m = /^([0-9a-f]{64}) [ *](.+)$/.exec(l);
    if (!m) { out.push('a malformed SHA256SUMS line'); continue; }
    if (m[2].split('/').includes('..') || path.isAbsolute(m[2])) { out.push(`${m[2]}: outside the release`); continue; }
    let have = null; try { have = sha256(fs.readFileSync(path.join(dir, m[2]))); } catch { /* missing */ }
    if (have !== m[1]) out.push(`${m[2]}: ${have ? 'FAILED' : 'missing'}`);
  }
  return out;
}

/** The §11 cut-over as steps over `{mac, vps}` service sets → the problems of an order (empty: safe). */
export function planProblems(steps) {
  const run = { mac: new Set(['herald', 'gateway', 'keeper', 'tunnel']), vps: new Set() };
  const out = [];
  let moved = false, journalBackedUp = false;
  steps.forEach((s, i) => {
    const at = `step ${i + 1} (${s.do})`;
    if (s.do === 'start') for (const x of s.services) {
      if ((x === 'keeper' || x === 'gateway') && s.host === 'vps' && !moved) out.push(`${at}: the VPS ${x} starts before its seed, token and state were copied`);
      if (x === 'tunnel' && s.host === 'vps' && !['herald', 'keeper', 'gateway'].every(y => run.vps.has(y))) out.push(`${at}: the tunnel opens before herald, keeper and gateway run on the VPS`);
      run[s.host].add(x);
    }
    if (s.do === 'stop') for (const x of s.services) run[s.host].delete(x);
    if (s.do === 'backup-journal') { if (run.mac.has('keeper')) out.push(`${at}: the keeper journal is backed up while the Mac keeper still writes it`); journalBackedUp = true; }
    if (s.do === 'copy') { if (!journalBackedUp) out.push(`${at}: credentials and state are copied before the journal backup`); if (run.mac.has('keeper') || run.mac.has('gateway')) out.push(`${at}: state is copied while the Mac keeper / gateway still run`); moved = true; }
    for (const x of ['keeper', 'gateway']) if (run.mac.has(x) && run.vps.has(x)) out.push(`${at}: two ${x}s on the same seed (Mac and VPS)`);
  });
  return [...new Set(out)];
}
/** The order of the move (production/bootstrap/README.md, steps 9 to 14; runbook §11). */
export const CUTOVER_STEPS = Object.freeze([
  { do: 'start', host: 'vps', services: ['herald', 'world-goals', 'mcp-public'] },
  { do: 'stop', host: 'mac', services: ['gateway', 'keeper'] },
  { do: 'backup-journal', host: 'mac' },
  { do: 'copy', host: 'vps' },
  { do: 'start', host: 'vps', services: ['keeper'] },
  { do: 'start', host: 'vps', services: ['gateway'] },
  { do: 'start', host: 'vps', services: ['tunnel'] },
  { do: 'stop', host: 'mac', services: ['tunnel', 'herald'] },
]);

/** The runbook's `Start order:` line → unit base names, in order. */
export function runbookStartOrder(text) {
  const m = /^Start order: `([^`]+)`/m.exec(text);
  return m ? m[1].split('→').map(s => s.trim()) : [];
}
/**
 * After= edges between wylls units that `order` breaks (empty: the order respects them). A unit that is not in the
 * order but declares `Conflicts=` with one that is (an alternative for the same place, e.g. a world's own judge
 * instead of another world's) takes that unit's place.
 */
export function startOrderProblems(order, units) {
  const name = u => u.replace(/^wylls-/, '').replace(/\.service$/, '');
  const at = new Map(order.map((n, i) => [n.replace(/\.timer$/, ''), i]));
  const wylls = (p, key) => (p.sections.Unit?.[key] ?? []).join(' ').split(/\s+/).filter(d => /^wylls-.*\.service$/.test(d)).map(name);
  for (const [file, p] of Object.entries(units)) {
    const twin = wylls(p, 'Conflicts').find(x => at.has(x));
    if (file.endsWith('.service') && !at.has(name(file)) && twin !== undefined) at.set(name(file), at.get(twin));
  }
  const out = [];
  for (const [file, p] of Object.entries(units)) {
    if (!file.endsWith('.service') || file.includes('@')) continue;
    const me = name(file);
    if (!at.has(me)) { out.push(`${me} is not in the start order`); continue; }
    for (const dep of wylls(p, 'After')) {
      if (!at.has(dep)) out.push(`${me} starts after ${dep}, which is not in the start order`);
      else if (at.get(dep) > at.get(me)) out.push(`${me} is started before ${dep}, but its unit says After=${dep}`);
    }
  }
  return out;
}

export async function runDryRun({ overlay = null, inject = null, keep = false, tmpRoot = os.tmpdir() } = {}) {
  if (inject !== null && !Object.hasOwn(INJECTIONS, inject)) throw new Error(`unknown injection ${inject}`);
  const gw = await loadGatewayCode();
  const profile = JSON.parse(fs.readFileSync(path.join(REPO_ROOT, 'scripts/devnet/devnet-world4-profile.json'), 'utf8'));
  const world3 = JSON.parse(fs.readFileSync(path.join(REPO_ROOT, 'scripts/devnet/devnet-new-world-profile.json'), 'utf8'));
  const checks = [], findings = [];
  const add = (id, level, ref, problems, pass = '') => { const list = [problems].flat().filter(Boolean); checks.push({ id, level, ref, status: level === 'INFO' ? 'INFO' : list.length ? (level === 'MUST' ? 'FAIL' : 'WARN') : 'PASS', detail: list.length ? list.slice(0, 12).join('; ') : pass }); };
  const root = fs.mkdtempSync(path.join(tmpRoot, 'wylls-w4-cutover-'));
  const S = (...p) => path.join(root, ...p);
  const servers = [];
  let applyOverlay = false;
  try {
    // ---- install (§5, §6): templates into the staging tree, filled for World 4 --------------------------------------
    for (const d of ['etc/wylls/credentials', 'etc/systemd/system', 'var/lib/wylls/keeper', 'var/lib/wylls/gateway/resident-turns', 'var/backups/wylls', 'opt/wylls/releases', 'mac/gateway', 'mac/keeper']) fs.mkdirSync(S(d), { recursive: true });
    fs.chmodSync(S('etc/wylls/credentials'), 0o700);
    const sv = profile.services;
    const ports = { HERALD_PORT: sv.herald.listen.split(':')[1], GATEWAY_PORT: String(sv.relay.port), GATEWAY_PUBLIC_PORT: String(sv.relay.publicPort), KEEPER_API_PORT: sv.keeperA.api.split(':')[1] };
    const stagingPrimary = 'https://devnet.rpc-provider.staging.invalid/v2/STAGING-NOT-A-KEY';
    // the overlay only adds what the shipped templates lack: never a flag twice (a second --sponsor-* word, a second SPONSOR_* line)
    const shippedGatewayEnv = fs.readFileSync(path.join(PROD, 'env', fs.existsSync(path.join(PROD, 'env/world4/gateway.env.example')) ? 'world4' : '', 'gateway.env.example'), 'utf8');
    const shippedExec = (parseUnit(fs.readFileSync(path.join(PROD, 'systemd/wylls-gateway.service'), 'utf8')).sections.Service?.ExecStart ?? []).join(' ');
    applyOverlay = overlay === 'world4' && overlayNeeded(execWords(shippedExec, parseEnv(shippedGatewayEnv)));
    const fill = {
      // (placeholders are filled from the profile; a value the template already ships is left as it is, so a wrong one is caught below)
      'world.env': t => t.replace('CHANGE-ME-program-id-from-the-profile', profile.programId).replace(/^WYLLS_PROGRAM=.*$/m, l => (inject === 'world3-program' ? `WYLLS_PROGRAM=${world3.programId}` : l)).replace('CHANGE-ME-season-id', String(profile.operator.seasonId))
        .replace('CHANGE-ME-64-hex-ruleset-hash', 'ab'.repeat(32)).replace(/^(HERALD_PORT|GATEWAY_PORT|GATEWAY_PUBLIC_PORT|KEEPER_API_PORT)=.*$/gm, (_, k) => `${k}=${inject === 'port-41920' && k === 'HERALD_PORT' ? '41920' : ports[k]}`),
      'rpc.env': t => t.replace('https://CHANGE-ME-devnet-provider.example/CHANGE-ME-path', inject === 'mainnet-rpc-host' ? 'https://api.mainnet-beta.solana.com' : stagingPrimary),
      'herald.env': t => (inject === 'placeholder-left' ? t : t.replace('world4.CHANGE-ME.example', 'world4.staging.invalid')),
      'status.env': t => t.replace('--public-host world4.CHANGE-ME.example', '--public-host world4.staging.invalid'),
      'mcp-public.env': t => t.replace('CHANGE-ME-program-id-from-the-profile', profile.programId).replace('CHANGE-ME-world-id', String(profile.operator.seasonId)).replace('https://mcp.CHANGE-ME.example', 'https://mcp.staging.invalid')
        .replace(/^WYLLS_MCP_PUBLIC_HERALD=.*$/m, `WYLLS_MCP_PUBLIC_HERALD=http://127.0.0.1:${ports.HERALD_PORT}`),
      'gateway.env': t => { let x = inject === 'undefined-env-var' ? t.replace(/^GATEWAY_POOL_SIZE=.*$/m, '') : t; if (inject === 'sponsor-flags-off') x = x.replace(/^GATEWAY_SPONSOR_ARGS=.*$/m, 'GATEWAY_SPONSOR_ARGS='); if (applyOverlay) x += `${Object.entries(OVERLAY_WORLD4.env).map(([k, v]) => `${k}=${v}`).join('\n')}\n`; return x; },
    };
    // a World 4 copy of a template (env/world4/<name>, when the repository ships one) replaces the shared one
    const envNames = fs.readdirSync(path.join(PROD, 'env'), { withFileTypes: true }).filter(e => e.isFile()).map(e => e.name).sort();
    const world4Copies = envNames.filter(f => fs.existsSync(path.join(PROD, 'env/world4', f)));
    for (const f of envNames) {
      const text = fs.readFileSync(path.join(PROD, 'env', world4Copies.includes(f) ? 'world4' : '', f), 'utf8');
      if (f === 'keeper.toml.example') {
        const t = text.replace('CHANGE-ME-program-id-from-the-profile', profile.programId).replace(/^season = 0$/m, `season = ${profile.operator.seasonId}`)
          .replace('https://CHANGE-ME-devnet-provider.example/CHANGE-ME-path', stagingPrimary).replace(/^api = .*$/m, `api = "127.0.0.1:${inject === 'keeper-port-mismatch' ? '41150' : ports.KEEPER_API_PORT}"`);
        fs.writeFileSync(S('etc/wylls/credentials/keeper.toml'), t, { mode: 0o400 });
      } else if (f === 'gateway-operator.token.example') {
        fs.writeFileSync(S('etc/wylls/credentials/gateway-operator.token'), 'STAGING-STAND-IN-not-a-token\n', { mode: 0o400 });
      } else if (f.endsWith('.env.example')) {
        const name = f.replace(/\.example$/, '');
        const secret = name === 'rpc.env';
        fs.writeFileSync(S('etc/wylls', secret ? 'credentials' : '', name), (fill[name] ?? (t => t))(text), { mode: secret ? 0o400 : 0o640 });
      }
    }
    for (const c of ['keeper.token', 'keeper.seed', 'relay-master.seed', 'cloudflared-tunnel.json']) {
      if (inject === 'missing-credential' && c === 'relay-master.seed') continue;
      fs.writeFileSync(S('etc/wylls/credentials', c), 'STAGING-STAND-IN-not-a-credential\n', { mode: inject === 'loose-credential-mode' && c === 'keeper.seed' ? 0o644 : 0o400 });
    }
    fs.writeFileSync(S('etc/wylls/cloudflared.yml'), fs.readFileSync(path.join(PROD, 'edge/cloudflared.yml.example'), 'utf8').replaceAll('CHANGE-ME-TUNNEL-UUID', '00000000-0000-4000-8000-000000000000').replaceAll('CHANGE-ME', 'staging'), { mode: 0o640 });
    fs.writeFileSync(S('etc/wylls/ai-residents.json'), fs.readFileSync(path.join(REPO_ROOT, 'scripts/devnet/world4-ai-residents.example.json'), 'utf8'), { mode: 0o640 });
    for (const f of fs.readdirSync(path.join(PROD, 'systemd'))) {
      let t = fs.readFileSync(path.join(PROD, 'systemd', f), 'utf8');
      if (f === 'wylls-gateway.service' && applyOverlay) t = t.replace(/^(ExecStart=.*)$/m, `$1${OVERLAY_WORLD4.execStartSuffix}`);
      if (f === 'wylls-gateway.service' && inject === 'misspelt-rpc-name') t = t.replace(' env:WYLLS_RPC_FALLBACK ', ' env:WYLLS_RPC_FALBACK ');
      if (f === 'wylls-keeper.service' && inject === 'root-user-unit') t = t.replace(/^User=.*$/m, 'User=root');
      fs.writeFileSync(S('etc/systemd/system', f), t);
    }
    add('install.templates-staged', 'MUST', '§6', [], `${envNames.length} env / config templates${world4Copies.length ? ` (${world4Copies.length} from env/world4/)` : ''}, ${fs.readdirSync(S('etc/systemd/system')).length} units${overlay === 'world4' ? (applyOverlay ? '; overlay world4 applied to the staging copy' : '; overlay world4 adds nothing: the shipped templates already carry the live World 4 flags') : ''}`);

    // ---- config ------------------------------------------------------------------------------------------------------
    const etcFiles = [];
    const walk = d => { for (const e of fs.readdirSync(d, { withFileTypes: true })) { const p = path.join(d, e.name); if (e.isDirectory()) walk(p); else etcFiles.push(p); } };
    walk(S('etc'));
    const rel = p => `/${path.relative(root, p)}`;
    add('config.no-placeholder-left', 'MUST', '§6', etcFiles.filter(p => fs.readFileSync(p, 'utf8').split('\n').some(l => !/^\s*#/.test(l) && l.includes('CHANGE-ME'))).map(p => `${rel(p)} still has a CHANGE-ME line`), `${etcFiles.length} files`);
    const env = name => parseEnv(fs.readFileSync(S('etc/wylls', name), 'utf8'));
    const W = env('world.env'), R = env('credentials/rpc.env'), G = env('gateway.env'), M = env('mcp-public.env');
    add('config.world4-program-and-season', 'MUST', '§6 / world.env', [
      W.WYLLS_CLUSTER !== 'devnet' && `WYLLS_CLUSTER is ${W.WYLLS_CLUSTER}`, W.WYLLS_PROGRAM !== profile.programId && 'WYLLS_PROGRAM is not the World 4 profile\'s program',
      W.WYLLS_PROGRAM === world3.programId && 'WYLLS_PROGRAM is WORLD 3\'s program', W.WYLLS_SEASON !== String(profile.operator.seasonId) && `WYLLS_SEASON is ${W.WYLLS_SEASON}, the profile says ${profile.operator.seasonId}`,
      !/^[0-9a-f]{64}$/.test(W.WYLLS_RULESET_HASH ?? '') && 'WYLLS_RULESET_HASH is not 64 hex'], `program ${profile.programId.slice(0, 8)}…, season ${W.WYLLS_SEASON}`);
    const portKeys = ['HERALD_PORT', 'GATEWAY_PORT', 'GATEWAY_PUBLIC_PORT', 'KEEPER_API_PORT', 'MCP_PUBLIC_PORT'];
    const portList = portKeys.map(k => Number(W[k]));
    add('config.ports', 'MUST', 'world.env', [portList.some(p => !Number.isInteger(p) || p < 1024 || p > 65535) && 'a port is not a number in 1024-65535', new Set(portList).size !== portList.length && 'two services share a port',
      ...portKeys.filter(k => Number(W[k]) >= 41900 && Number(W[k]) <= 41999).map(k => `${k}=${W[k]} is inside 41900-41999 (the local-play range on the operator's Mac; 41920 is r0ze's world)`)], portKeys.map(k => `${k}=${W[k]}`).join(' '));
    add('config.ports-as-the-world4-profile', 'SHOULD', 'profile.services', Object.entries(ports).filter(([k, v]) => W[k] !== v).map(([k, v]) => `${k}=${W[k]}, the World 4 profile proposes ${v}`), 'herald / gateway / keeper ports are the profile\'s 412xx set');
    const K = fs.readFileSync(S('etc/wylls/credentials/keeper.toml'), 'utf8');
    const krpc = tomlValue(K, 'rpc');
    add('config.files-agree', 'MUST', '§6 / keeper.toml, mcp-public.env', [
      tomlValue(K, 'program') !== W.WYLLS_PROGRAM && 'keeper.toml program ≠ world.env WYLLS_PROGRAM', String(tomlValue(K, 'season')) !== W.WYLLS_SEASON && 'keeper.toml season ≠ world.env WYLLS_SEASON',
      tomlValue(K, 'api') !== `127.0.0.1:${W.KEEPER_API_PORT}` && `keeper.toml api is ${tomlValue(K, 'api')} but the gateway is told the keeper is on 127.0.0.1:${W.KEEPER_API_PORT} (world.env KEEPER_API_PORT)`,
      !(Array.isArray(krpc) && krpc[0] === R.WYLLS_RPC_PRIMARY) && 'keeper.toml rpc[0] ≠ rpc.env WYLLS_RPC_PRIMARY', tomlValue(K, 'feed') !== 'rpc' && 'keeper.toml feed is not "rpc"',
      !String(tomlValue(K, 'token_file')).startsWith('/run/credentials/wylls-keeper.service/') && 'keeper.toml token_file is not a systemd credential', !String(tomlValue(K, 'master_seed_file')).startsWith('/run/credentials/wylls-keeper.service/') && 'keeper.toml master_seed_file is not a systemd credential',
      !String(tomlValue(K, 'journal')).startsWith('/var/lib/wylls/keeper/') && 'keeper.toml journal is outside /var/lib/wylls/keeper',
      M.WYLLS_MCP_PUBLIC_HERALD !== `http://127.0.0.1:${W.HERALD_PORT}` && `mcp-public.env reads the herald at ${M.WYLLS_MCP_PUBLIC_HERALD}, world.env says port ${W.HERALD_PORT}`,
      M.WYLLS_MCP_PUBLIC_EXPECT_PROGRAM !== W.WYLLS_PROGRAM && 'mcp-public.env EXPECT_PROGRAM ≠ WYLLS_PROGRAM', M.WYLLS_MCP_PUBLIC_EXPECT_CLUSTER !== 'devnet' && 'mcp-public.env EXPECT_CLUSTER is not devnet',
      M.WYLLS_MCP_PUBLIC_PORT !== W.MCP_PUBLIC_PORT && 'mcp-public.env port ≠ world.env MCP_PUBLIC_PORT'], 'keeper.toml, mcp-public.env and world.env name the same program, season and ports');
    const urlProblems = (name, v) => { let u; try { u = new URL(v); } catch { return [`${name} is not a URL`]; } const host = u.hostname.toLowerCase();
      return [u.protocol !== 'https:' && `${name}: https only`, (u.username || u.password) && `${name}: no credentials in the URL`, ...profile.refusedRpcHostPatterns.filter(b => host.includes(b)).map(b => `${name}: host is refused (${b}); devnet only`)]; };
    const fallbacks = rpcFallback.rpcFallbackList(R.WYLLS_RPC_FALLBACK);
    add('config.rpc-urls', 'MUST', '§5, §13 / rpc.env', [...urlProblems('WYLLS_RPC_PRIMARY', R.WYLLS_RPC_PRIMARY), ...fallbacks.flatMap((f, i) => urlProblems(`WYLLS_RPC_FALLBACK #${i + 1}`, f)),
      ...rpcFallback.rpcFallbackProblems({ rpc: R.WYLLS_RPC_PRIMARY, rpcFallback: fallbacks })], `primary ${rpcFallback.redactRpcUrl(R.WYLLS_RPC_PRIMARY)}, ${fallbacks.length} fallback(s)`);
    const units = Object.fromEntries(fs.readdirSync(S('etc/systemd/system')).sort().map(f => [f, parseUnit(fs.readFileSync(S('etc/systemd/system', f), 'utf8'))]));
    const undefinedVars = [], missingFiles = [];
    for (const [file, p] of Object.entries(units)) {
      const sec = p.sections.Service ?? {};
      const defined = new Set();
      for (const raw of sec.EnvironmentFile ?? []) {
        const optional = raw.startsWith('-'), f = raw.replace(/^-/, '');
        if (fs.existsSync(S(f))) for (const k of Object.keys(parseEnv(fs.readFileSync(S(f), 'utf8')))) defined.add(k);
        else if (!optional) missingFiles.push(`${file}: EnvironmentFile ${f} is missing`);
      }
      for (const line of ['ExecStartPre', 'ExecStart', 'ExecStartPost', 'ExecStopPost'].flatMap(k => sec[k] ?? [])) {
        for (const m of line.matchAll(/(?:\$\$?\{?|\senv:)([A-Z][A-Z0-9_]+)\}?/g)) if (!defined.has(m[1])) undefinedVars.push(`${file}: \${${m[1]}} is used but no EnvironmentFile= of the unit defines it`);
        for (const m of line.matchAll(/(?<![\w.])(\/etc\/wylls\/[\w./-]+)/g)) if (!fs.existsSync(S(m[1]))) missingFiles.push(`${file}: ${m[1]} is missing`);
      }
      for (const c of sec.LoadCredential ?? []) {
        const src = c.split(':')[1];
        if (!fs.existsSync(S(src))) missingFiles.push(`${file}: credential ${src} is missing`);
        else if ((fs.statSync(S(src)).mode & 0o777) !== 0o400) missingFiles.push(`${file}: credential ${src} is mode ${(fs.statSync(S(src)).mode & 0o777).toString(8)}, not 400`);
      }
    }
    add('config.unit-variables-defined', 'MUST', '§6 / units', [...new Set(undefinedVars)], 'every ${VAR} of every Exec line comes from an EnvironmentFile= of its unit');
    add('config.credentials-present-and-0400', 'MUST', '§5', [...new Set(missingFiles), (fs.statSync(S('etc/wylls/credentials/rpc.env')).mode & 0o777) !== 0o400 && 'rpc.env is not mode 400'], 'every EnvironmentFile=, LoadCredential= source and /etc/wylls path of a unit exists; credentials are 0400');
    const lint = lintDir(S('etc/systemd/system'));
    add('config.unit-lint', 'MUST', '§6 / unit-lint.mjs', lint.problems.map(p => `${p.rule} ${p.msg}`), `${lint.files.length} units lint clean (the repository's unit-lint.mjs; systemd-analyze on the VPS stays the real check)`);
    const order = runbookStartOrder(fs.readFileSync(RUNBOOK, 'utf8'));
    const tried = inject === 'bad-start-order' ? [...order.filter(x => x !== 'herald'), 'herald'] : order;
    add('config.start-order', 'MUST', '§6 start order', [!order.length && 'the runbook has no `Start order:` line', ...startOrderProblems(tried, units)], tried.join(' → '));

    // ---- parity with the live World 4 gateway -------------------------------------------------------------------------
    const exec = (units['wylls-gateway.service'].sections.Service.ExecStart ?? []).join(' ');
    const argv = fromEnv(execWords(exec, { ...W, ...R, ...G }), R);
    const has = f => argv.includes(f), valueOf = f => (argv.includes(f) ? argv[argv.indexOf(f) + 1] : undefined);
    add('config.rpc-urls-reach-the-gateway', 'MUST', '§5 / args-from-env.mjs', [['--rpc', R.WYLLS_RPC_PRIMARY], ['--rpc-fallback', R.WYLLS_RPC_FALLBACK ?? '']].filter(([f, v]) => valueOf(f) !== v).map(([f]) => `${f}: the program does not get the address that rpc.env names`), 'the unit names the variables, the program gets the addresses');
    const missing = LIVE_W4_GATEWAY_FLAGS.switches.filter(f => !has(f));
    const capDiff = Object.entries(LIVE_W4_GATEWAY_FLAGS.caps).filter(([f, v]) => valueOf(f) !== v).map(([f, v]) => `${f} ${valueOf(f) ?? '(absent)'} (live: ${v})`);
    add('parity.gateway-switches-of-live-world4', 'MUST', 'wylls-gateway.service', missing.map(f => `${f} is on the live World 4 gateway and absent from the VPS unit`), LIVE_W4_GATEWAY_FLAGS.switches.join(' '));
    add('parity.sponsor-caps-of-live-world4', 'MUST', 'wylls-gateway.service / gateway.env', capDiff, 'the eight sponsor caps equal the live gateway\'s');
    const num = f => (valueOf(f) === undefined ? null : Number(valueOf(f)));
    const sponsorCfg = { cluster: 'devnet', sponsorJoin: has('--sponsor-join'), sponsorFirstVillage: has('--sponsor-first-village'), sponsorActs: has('--sponsor-acts'),
      sponsorJoinDailyCount: num('--sponsor-join-daily-count'), sponsorJoinDailySol: num('--sponsor-join-daily-sol'), sponsorJoinPerWallet: num('--sponsor-join-per-wallet'), sponsorJoinPerIp: num('--sponsor-join-per-ip'),
      sponsorJoinPerGuest: num('--sponsor-join-per-guest'), sponsorActsDailyCount: num('--sponsor-acts-daily-count'), sponsorActsPerWallet: num('--sponsor-acts-per-wallet'), sponsorActsPerIp: num('--sponsor-acts-per-ip') };
    add('parity.sponsor-options-accepted-by-the-gateway', 'MUST', 'join-sponsor.mjs sponsorJoinConfigProblems', gw.sponsorJoinConfigProblems(sponsorCfg), sponsorCfg.sponsorJoin ? 'the gateway\'s own option check accepts them' : 'sponsorship off: nothing to check');
    if (sponsorCfg.sponsorJoin) {
      const L = gw.sponsorJoinLimits(sponsorCfg), onboarding = gw.DEVNET_WORST.onboarding;
      add('parity.sponsor-budget-arithmetic', 'INFO', 'SPONSORED-JOIN-RUNBOOK §2a', [], `daily SOL cap ${L.dailyLamports} lamports = ${Math.floor(L.dailyLamports / onboarding)} full onboardings (Join + first village at the worst case ${onboarding}); the count cap ${L.dailyCount} = ${Math.floor(L.dailyCount / 2)} onboardings; acts share the same SOL`);
    }
    add('parity.rpc-fallback-is-new-on-the-vps', 'INFO', '§13', [], `the VPS unit passes --rpc-fallback (${has('--rpc-fallback') ? 'yes' : 'no'}); the live World 4 gateway runs without one, so a fallback is first exercised on the VPS: run rpc-failover-drill.mjs and the genesis gate first`);
    if (!Object.keys(units).some(f => /world4-judges/.test((units[f].sections.Service?.ExecStart ?? []).join(' ')))) {
      findings.push({ id: 'F-2', text: 'no unit template runs devnet-world4-judges.mjs: wylls-world-goals.service is world 3\'s judge (devnet-world-goals.mjs, herald only). world-goals.env.example says how to change the unit by hand (add --rpc twice and rpc.env). No world-4 judges process runs on the Mac today either, so this is not a parity loss; it is a decision (Q-W4LC-3).' });
    }

    // ---- release pins, link switch (§4, §12) ----------------------------------------------------------------------------
    const makeRelease = (name, marker) => {
      const d = S('opt/wylls/releases', name);
      fs.mkdirSync(path.join(d, 'bin'), { recursive: true }); fs.mkdirSync(path.join(d, 'src'), { recursive: true });
      const files = { 'bin/frontier-keeper': `stand-in keeper ${marker}\n`, 'bin/frontier-herald': `stand-in herald ${marker}\n`, 'src/COMMIT': `${marker}\n` };
      for (const [f, t] of Object.entries(files)) fs.writeFileSync(path.join(d, f), t);
      fs.writeFileSync(path.join(d, 'SHA256SUMS'), Object.entries(files).map(([f, t]) => `${sha256(t)}  ${f}\n`).join(''));
      return d;
    };
    const relA = makeRelease('A', 'release-A'), relB = makeRelease('B', 'release-B');
    const current = S('opt/wylls/current');
    const point = to => { fs.symlinkSync(path.relative(path.dirname(current), to), `${current}.new`); fs.renameSync(`${current}.new`, current); };
    point(relA);
    if (inject === 'corrupt-release') fs.appendFileSync(path.join(relB, 'bin/frontier-keeper'), 'x');
    add('release.pins-verify', 'MUST', '§4 / ExecStartPre sha256sum --check', [...verifyPins(relA).map(x => `release A: ${x}`), ...verifyPins(relB).map(x => `release B: ${x}`)], 'both stand-in releases match their SHA256SUMS');
    const tampered = S('opt/wylls/releases/T');
    fs.cpSync(relA, tampered, { recursive: true }); fs.appendFileSync(path.join(tampered, 'bin/frontier-herald'), 'x');
    add('release.a-changed-file-is-refused', 'MUST', '§4', verifyPins(tampered).length ? [] : ['a release with a changed binary passed the pin check'], 'one changed byte fails the pin check, so the unit would not start');

    // ---- state: backup, cut-over copy, upgrade, rollback (§10, §11, §12) ------------------------------------------------
    const clock = createClock();
    const macStore = createStore();
    const liveLimits = sponsorCfg.sponsorJoin && !gw.sponsorJoinConfigProblems(sponsorCfg).length ? gw.sponsorJoinLimits(sponsorCfg) : gw.sponsorJoinLimits({ sponsorJoin: true, cluster: 'localnet' });
    const macBook = new gw.JoinSponsorBook({ limits: liveLimits, store: macStore, now: clock.now, log() {} });
    const t = macBook.reserve({ kind: 'join', wallet: 'SIMCUTOVERWALLET1', ip: '203.0.113.50', worstLamports: gw.DEVNET_WORST.join }); t.commit(); t.settle(gw.DEVNET_WORST.join);
    fs.writeFileSync(S('mac/gateway/relay-state.json'), macStore.disk);
    fs.writeFileSync(S('mac/keeper/keeper.journal.sqlite'), 'stand-in journal: accepted reveals 1..40\n');
    const journal = S('var/lib/wylls/keeper/keeper.journal.sqlite'), state = S('var/lib/wylls/gateway/relay-state.json');
    const stamp = 'pre-cutover';
    fs.mkdirSync(S('var/backups/wylls', stamp));
    const backup = S('var/backups/wylls', stamp, 'keeper.journal.sqlite');
    fs.copyFileSync(S('mac/keeper/keeper.journal.sqlite'), backup);
    const digest = sha256(fs.readFileSync(backup));
    fs.writeFileSync(S('var/backups/wylls', stamp, 'SHA256SUMS'), `${digest}  keeper.journal.sqlite\n`);
    fs.copyFileSync(backup, journal); fs.copyFileSync(S('mac/gateway/relay-state.json'), state);
    fs.chmodSync(journal, 0o600); fs.chmodSync(state, 0o600);
    add('state.backup-has-digests', 'MUST', '§10', verifyPins(S('var/backups/wylls', stamp)), 'the journal backup matches its recorded sha256');
    const vpsStore = createStore(); vpsStore.state = JSON.parse(fs.readFileSync(state, 'utf8'));
    const vpsBook = new gw.JoinSponsorBook({ limits: liveLimits, store: vpsStore, now: clock.now, log() {} });
    let moved = null; try { vpsBook.reserve({ kind: 'join', wallet: 'SIMCUTOVERWALLET1', ip: '203.0.113.50', worstLamports: gw.DEVNET_WORST.join }); } catch (e) { moved = e.code; }
    add('state.sponsor-caps-move-with-the-gateway-state', 'MUST', '§11', [moved !== 'SponsorWalletLimit' && `a wallet that had its free Join on the Mac was answered ${moved ?? 'a new reservation'} on the VPS`, vpsBook.snapshot().used.count !== 1 && 'the day\'s count did not move'],
      'the wallet that joined before the move is still refused after it (the real JoinSponsorBook on the copied state file)');
    const fresh = new gw.JoinSponsorBook({ limits: liveLimits, store: createStore(), now: clock.now, log() {} });
    let reset = 'refused'; try { fresh.reserve({ kind: 'join', wallet: 'SIMCUTOVERWALLET1', ip: '203.0.113.50', worstLamports: gw.DEVNET_WORST.join }).release(); reset = 'admitted'; } catch { /* refused */ }
    add('state.without-the-state-file-the-caps-reset', 'INFO', '§11', [], `a gateway started on an EMPTY state file ${reset === 'admitted' ? 'gives the same wallet a second free Join that day' : 'still refuses'}: copy relay-state.json before the first start`);
    // upgrade to B, the newer keeper rewrites the journal, then roll back
    point(relB);
    fs.writeFileSync(journal, 'journal rewritten by release B (unreadable by A)\n');
    if (inject === 'lost-journal-backup') fs.writeFileSync(backup, 'truncated');
    point(relA);
    const restoreProblems = verifyPins(S('var/backups/wylls', stamp));
    if (!restoreProblems.length) fs.copyFileSync(backup, journal);
    add('state.rollback-restores-the-journal', 'MUST', '§12', [...restoreProblems.map(x => `backup ${x}: not restored`), fs.readlinkSync(current) !== path.relative(path.dirname(current), relA) && '`current` does not point at release A',
      !restoreProblems.length && sha256(fs.readFileSync(journal)) !== digest && 'the restored journal differs from the backup', ...verifyPins(fs.realpathSync(current)).map(x => `release A after rollback: ${x}`)], '`current` → A again (atomic rename), pins hold, the journal is the pre-upgrade backup byte for byte');

    // ---- the §11 order -------------------------------------------------------------------------------------------------
    const steps = inject === 'two-keepers' ? [CUTOVER_STEPS[0], CUTOVER_STEPS[2], CUTOVER_STEPS[3], CUTOVER_STEPS[4], CUTOVER_STEPS[1], ...CUTOVER_STEPS.slice(5)] : [...CUTOVER_STEPS];
    add('plan.never-two-keepers-or-gateways', 'MUST', '§11', planProblems(steps), `${steps.length} steps: Mac gateway + keeper stop → journal backup → copy → VPS keeper → gateway → tunnel last`);

    // ---- post-cut-over health against loopback mocks (§6 "checks before the tunnel", §9) ----------------------------------
    // (no short time limits here: the mocks are this process, so a machine that is busy for a second would look like a dead service;
    //  a service that is really down refuses the connection at once)
    const world = { cluster: 'devnet', program: W.WYLLS_PROGRAM, season: Number(W.WYLLS_SEASON) };
    const cluster = await createRpcCluster({ fallbacks: Math.max(1, fallbacks.length) });
    servers.push(cluster);
    let rpcUrls = cluster.urls;
    if (inject === 'mainnet-genesis' || inject === 'testnet-genesis') {
      const bad = await createRpcNode({ name: 'wrong-cluster', genesis: inject === 'mainnet-genesis' ? MAINNET_GENESIS : TESTNET_GENESIS, secretPath: '/v2/STAGING-other' });
      servers.push(bad); rpcUrls = [cluster.urls[0], bad.url];
    }
    const gate = await genesisGate(rpcUrls, { call: rpcCall() });
    add('health.genesis-gate', 'MUST', '§5, §13', gate.ok ? [] : gate.urls.filter(u => !u.ok).map(u => u.why), `${gate.urls.length} RPC URLs answer devnet's genesis hash (mock nodes stand in for rpc.env's URLs: no real RPC is called)`);
    const gateway = await createMockGateway({ gw, limits: liveLimits, routeLimits: publicRouteLimits(), clock, rpcUrls: cluster.urls, store: vpsStore, world });
    servers.push(gateway);
    const herald = await createMockHerald({ gateway, world: inject === 'herald-wrong-world' ? { ...world, program: world3.programId, season: 3 } : world });
    servers.push(herald);
    const keeper = http.createServer((req, res) => { const ok = req.headers.authorization === 'Bearer staging'; res.writeHead(ok ? 200 : 401, { 'Content-Type': 'application/json' }).end(ok ? '{"ok":true}' : '{"error":"unauthorized"}'); });
    await new Promise(r => keeper.listen(0, '127.0.0.1', r));
    const keeperUrl = `http://127.0.0.1:${keeper.address().port}`;
    servers.push({ close: () => new Promise(r => { keeper.closeAllConnections?.(); keeper.close(() => r()); }) });
    if (inject === 'keeper-down') await servers.at(-1).close();
    const season = await exchange(`${herald.url}/h/season`);
    add('health.herald-names-world4', 'MUST', '§6 checks', [season.status !== 200 && `/h/season answered ${season.status}`, season.body?.program !== profile.programId && '/h/season names another program', season.body?.season !== profile.operator.seasonId && `/h/season names season ${season.body?.season}`, season.body?.cluster !== 'devnet' && 'not devnet'], `/h/season: program ${profile.programId.slice(0, 8)}…, season ${profile.operator.seasonId}, devnet`);
    let ks = null; try { ks = (await exchange(`${keeperUrl}/v1/status`)).status; } catch { ks = 'no answer'; }
    add('health.keeper-api-up-and-closed', 'MUST', '§6 checks', ks === 401 ? [] : [`the keeper API answered ${ks} without a token (expected 401: up, token required)`], 'GET /v1/status without a token → 401');
    const viaGw = await exchange(`${herald.url}/gw/f/season`, { headers: { 'X-Sim-Peer': '203.0.113.60' } });
    add('health.gateway-through-the-herald', 'MUST', '§6 checks', viaGw.status === 200 && viaGw.body?.program === W.WYLLS_PROGRAM ? [] : [`/gw/f/season answered ${viaGw.status}`], 'GET /gw/f/season → 200, the same program');
    cluster.primary.setFault('429');
    const storm = await exchange(`${herald.url}/gw/f/season`, { headers: { 'X-Sim-Peer': '203.0.113.61' } });
    cluster.primary.setFault('ok');
    add('health.a-read-survives-a-primary-429-storm', 'MUST', '§13', storm.status === 200 && storm.body?.servedBy === 'fallback1' && cluster.nodes[1].stats.sends.length === 0 ? [] : [`with the primary answering 429 the read answered ${storm.status} (served by ${storm.body?.servedBy})`], 'the read was served by the fallback; no send reached it');
    const pubView = await exchange(`${herald.url}/gw/f/sponsor/join`, { headers: { 'X-Sim-Peer': '203.0.113.62' } });
    add('health.sponsor-view', sponsorCfg.sponsorJoin ? 'MUST' : 'INFO', 'SPONSORED-JOIN-RUNBOOK §1', sponsorCfg.sponsorJoin && !(pubView.status === 200 && pubView.body?.on === true && pubView.body?.firstVillage?.on === true && pubView.body?.acts?.on === true) ? [`GET /gw/f/sponsor/join answered ${pubView.status} ${JSON.stringify(pubView.body)}`] : [],
      sponsorCfg.sponsorJoin ? 'operator-paid Join, first village and acts are on, as on the live world' : 'the staged unit has sponsorship off: not checked');
    const names = ['herald', 'gateway', 'keeper', 'world-goals', 'mcp-public', 'ai-supervisor', 'tunnel'];
    const show = names.map(x => `Id=wylls-${x}.service\nLoadState=loaded\nActiveState=${inject === 'unit-failed' && x === 'keeper' ? 'failed' : 'active'}\nSubState=running\nResult=${inject === 'unit-failed' && x === 'keeper' ? 'start-limit-hit' : 'success'}\nNRestarts=0`).join('\n\n');
    const view = merge({ systemd: fromUnits(parseSystemctlShow(show)) }, { nowMs: clock.now() });
    add('health.status-view-ok', 'MUST', '§9 / status-view.mjs', view.overall === 'OK' ? [] : view.alerts.map(a => `${a.key}: ${a.detail}`), `the repository's status view reads ${names.length} units → ${view.overall} (a synthesized systemctl show: no systemd here)`);
  } finally {
    await Promise.all(servers.map(s => s.close().catch(() => {})));
    closeClients();
    if (!keep) fs.rmSync(root, { recursive: true, force: true });
  }
  const failed = checks.filter(c => c.status === 'FAIL');
  return { schema: DRYRUN_SCHEMA, verdict: failed.length ? 'NO-GO' : 'GO', world: 'World 4 (devnet)', overlay, inject, ...(keep ? { staging: root } : {}),
    counts: { PASS: checks.filter(c => c.status === 'PASS').length, FAIL: failed.length, WARN: checks.filter(c => c.status === 'WARN').length, INFO: checks.filter(c => c.status === 'INFO').length },
    blockers: failed.map(c => `${c.id}: ${c.detail}`), checks, findings, liveGatewayFlags: LIVE_W4_GATEWAY_FLAGS, overlayWorld4: overlay ? OVERLAY_WORLD4 : null, overlayApplied: applyOverlay,
    notReal: ['no VPS and no systemd: `systemd-analyze verify` / `security`, users, firewall and the real unit start are not rehearsed (runbook §1-§3, §6)',
      'every secret is a stand-in file; the real seeds, tokens and tunnel credential are never read',
      'the binaries and releases are stand-in files: the Rust herald / keeper and cloudflared do not run; the keeper journal is a text file, not SQLite',
      'the RPC URLs of rpc.env are never called: mock nodes on loopback stand in for them (a real genesis check of the real URLs needs r0ze\'s OK: read-only devnet RPC, B5)',
      'the cut-over order is a step model of runbook §11, not two hosts',
      'GO is not permission to cut over: that stays r0ze\'s decision'] };
}

export function renderMarkdown(s) {
  const L = [`# World 4 VPS cut-over dry run (zero VPS) — ${s.verdict}`, '', `Overlay: ${s.overlay ?? 'none (templates as shipped)'}${s.inject ? `; injected fault: ${s.inject}` : ''}. ${s.counts.PASS} pass, ${s.counts.FAIL} fail, ${s.counts.WARN} warn, ${s.counts.INFO} info.`, ''];
  if (s.blockers.length) L.push('Blockers:', ...s.blockers.map(b => `- ${b}`), '');
  L.push('| Check | Level | Runbook | Status | Detail |', '|---|---|---|---|---|');
  for (const c of s.checks) L.push(`| ${c.id} | ${c.level} | ${c.ref} | ${c.status === 'FAIL' ? '**FAIL**' : c.status} | ${String(c.detail).replaceAll('|', '\\|')} |`);
  if (s.findings.length) L.push('', 'Findings:', ...s.findings.map(f => `- **${f.id}**: ${f.text}`));
  L.push('', 'Not real in this run:', ...s.notReal.map(x => `- ${x}`), '');
  return L.join('\n');
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  let o;
  try { o = parseArgs(process.argv.slice(2)); } catch (e) { console.error(`vps-cutover-dryrun: ${e.message}`); process.exit(2); }
  const s = await runDryRun(o);
  if (o.out) {
    fs.mkdirSync(o.out, { recursive: true });
    const tag = `${o.overlay ? `-${o.overlay}` : ''}${o.inject ? `-${o.inject}` : ''}`;
    fs.writeFileSync(path.join(o.out, `vps-cutover-dryrun${tag}.json`), `${JSON.stringify(s, null, 2)}\n`);
    fs.writeFileSync(path.join(o.out, `vps-cutover-dryrun${tag}.md`), renderMarkdown(s));
  }
  console.log(o.json ? JSON.stringify(s, null, 2) : renderMarkdown(s));
  process.exit(s.verdict === 'GO' ? 0 : 1);
}
