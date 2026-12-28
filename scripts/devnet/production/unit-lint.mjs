#!/usr/bin/env node
// unit-lint: a key-free, offline lint of the production systemd unit templates in scripts/devnet/production/systemd/
// (v1-ops-prep, Public Persistent World v1 pillar 6; runbook docs/frontier/devnet/PRODUCTION-VPS-RUNBOOK.md).
//
// systemd-analyze does not exist on macOS (the operator's Mac) nor in the key-free CI job, so the unit grammar is
// parsed here: `[Section]` headers, `Key=Value` lines, `#`/`;` comments, a trailing `\` continues a line, a key may
// repeat (each value is kept; an empty assignment resets the list, as systemd does). This is NOT a full systemd
// parser: it checks the house policy below, and `systemd-analyze verify` + `systemd-analyze security` on the VPS
// remain the real check (runbook §6).
//
//   node scripts/devnet/production/unit-lint.mjs [DIR]      # lint every *.service / *.timer in DIR; exit 0 = clean
//
// Policy (each rule has an id so a test can name it):
//   U1  sections: a .service has [Unit], [Service], [Install] (a oneshot — timer-driven or an OnFailure= template —
//       may omit [Install]; a oneshot without [Install] that is not an @-template needs a .timer beside it);
//       a .timer has [Unit], [Timer], [Install]
//   U2  StartLimitIntervalSec / StartLimitBurst live in [Unit] (systemd ignores them in [Service] since v230). A crash loop stops and
//       alerts; or, with StartLimitIntervalSec=0, it never gives up (as ours): then its pauses must grow, to 10 minutes at most
//   S1  User= is a wylls-* system user (never root, never empty); Group=wylls; ExecStart= never carries a full-privilege
//       prefix (+ ! !!), and no Exec* line runs a release file (/opt/wylls/…) with one (verify-pr809: such a line runs as
//       root with the hardening off; only a system binary in an ExecStartPre=/ExecStopPost= may, as wylls-status's cp)
//   S2  every Exec* command is an absolute path; ExecStart is exactly one command
//   S3  a unit that runs a release file (/opt/wylls/…) first checks the release's sha256 pins:
//       ExecStartPre=/usr/bin/sha256sum --check --strict --quiet <current>/SHA256SUMS (the alert@ template runs only
//       system binaries, so a corrupted release can still raise its alert)
//   S4  Restart= is always or on-failure (oneshot: no Restart); RestartSec >= 1 s
//   S5  hardening present with the exact values in HARDENING (systemd.exec(5)); UMask 0027 only with
//       [Unit] X-Wylls-Shares-State=group (its state is read by group wylls)
//   S6  MemoryDenyWriteExecute=yes on native (Rust) services, and NOT set on Node.js services (V8 JIT needs W+X pages)
//   S7  resource limits: LimitNOFILE, MemoryMax, TasksMax set; CPUQuota optional
//   S8  secrets never inline: no Environment= of a name that looks like a secret, no 64-hex / PEM / JSON byte array,
//       no literal RPC URL (--rpc https://… or an api-key= in any value: a provider URL carries its key; it comes from
//       /etc/wylls/credentials/rpc.env). Nor does it stand on the command line of a running program, where every account and the
//       journal can read it: a Node unit says env:WYLLS_RPC_PRIMARY and loads args-from-env.mjs. The one exception is
//       frontier-herald, which takes it as ${WYLLS_RPC_PRIMARY} and in no other way yet;
//       EnvironmentFile= only under /etc/wylls/; LoadCredential= sources only under /etc/wylls/credentials/
//       (v1-ops-gaps) also: a base58 run of 64+ characters, a non-loopback URL with a path/query in Environment=, a '..'
//       segment in LoadCredential= / EnvironmentFile=; S1 also refuses a privileged SupplementaryGroups=; S10 a '..'
//       segment in ReadWritePaths=
//   S9  loopback only: no 0.0.0.0 / [::] / a non-127.0.0.1 --listen/--host/--port binding in Exec* or Environment=
//       (`--host mac|linux` is health.mjs's host type, not a binding)
//   S10 writable paths only via StateDirectory=/LogsDirectory= (wylls/...) or ReadWritePaths= under /var/lib/wylls
//   S11 no devnet-only exception slips to another cluster: no mainnet / testnet URL anywhere in the unit
//   S12 a unit whose ExecStart passes an RPC URL of rpc.env (--rpc ${WYLLS_RPC_…} or env:WYLLS_RPC_…) names the chain: exactly one
//       `--cluster devnet` (the herald's and the judges' genesis-hash guard, G-15; the gateway's devnet play), and an
//       --expected-genesis-hash, when written, is devnet's. The keeper takes its URLs and `cluster = "devnet"` from
//       keeper.toml, which vps-release.mjs preflight checks (keeper.cluster)
//   S13 no StandardOutput= / StandardError= into a file (file:, append:, truncate:): systemd opens it as root, and before it has made
//       StateDirectory=. The very first start then fails (209/STDOUT), and what is written belongs to root. The program, or a shell, writes it
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

export const RELEASE_ROOT = '/opt/wylls/current';
/** What puts env:NAME words in their place inside a Node program (args-from-env.mjs). */
export const ARGS_FROM_ENV = `--import ${RELEASE_ROOT}/src/scripts/devnet/production/args-from-env.mjs`;
export const PIN_CHECK = `/usr/bin/sha256sum --check --strict --quiet ${RELEASE_ROOT}/SHA256SUMS`;

/** The hardening every long-running service carries, value as written in the unit (systemd.exec(5)). */
export const HARDENING = Object.freeze({
  NoNewPrivileges: 'yes',
  ProtectSystem: 'strict',
  ProtectHome: 'yes',
  PrivateTmp: 'yes',
  PrivateDevices: 'yes',
  ProtectKernelTunables: 'yes',
  ProtectKernelModules: 'yes',
  ProtectKernelLogs: 'yes',
  ProtectControlGroups: 'yes',
  ProtectClock: 'yes',
  ProtectHostname: 'yes',
  ProtectProc: 'invisible',
  RestrictNamespaces: 'yes',
  RestrictRealtime: 'yes',
  RestrictSUIDSGID: 'yes',
  LockPersonality: 'yes',
  RemoveIPC: 'yes',
  CapabilityBoundingSet: '',
  AmbientCapabilities: '',
  SystemCallArchitectures: 'native',
  SystemCallFilter: '@system-service',
  SystemCallErrorNumber: 'EPERM',
  UMask: '0077',
});
/** Address families: IP + unix sockets only (no AF_PACKET / AF_NETLINK). */
export const ADDRESS_FAMILIES = 'AF_INET AF_INET6 AF_UNIX';
/** A service whose state another wylls service reads (the world-goals answer.json) may use 0027 with X-Wylls-Shares-State=group. */
export const SHARED_UMASK = '0027';
export const LIMITS = Object.freeze(['LimitNOFILE', 'MemoryMax', 'TasksMax']);
const SECRET_NAME = /(TOKEN|SECRET|SEED|PASSW|PRIVATE|API_?KEY|AUTH|BEARER|CREDENTIAL)/i;
const HEX64 = /\b[0-9a-f]{64}\b/i;
const PEM = /-----BEGIN [A-Z ]+-----/;
const BYTE_ARRAY = /\[\s*\d{1,3}\s*(,\s*\d{1,3}\s*){31,}\]/;
/** Devnet's genesis hash (fclient::cluster DEVNET_GENESIS; vps-release.mjs DEVNET_GENESIS is the same string). */
export const DEVNET_GENESIS_HASH = 'EtWTRABZaYq6iMfeYKouRu166VU2xqa1wcaWoxPkrZBG';
const OTHER_CLUSTER = /mainnet|testnet\.solana|api\.testnet/i;
const EXEC_KEYS = ['ExecStartPre', 'ExecStart', 'ExecStartPost', 'ExecReload', 'ExecStop', 'ExecStopPost'];

/**
 * Parse unit text → { sections: { [name]: { [key]: string[] } }, order: string[], errors: string[] }.
 * Values keep their text after the first `=`, trimmed. An empty assignment (`Key=`) resets the key's list to [''].
 */
export function parseUnit(text) {
  const sections = {};
  const order = [];
  const errors = [];
  let cur = null;
  const lines = String(text).replace(/\r\n/g, '\n').split('\n');
  for (let i = 0; i < lines.length; i++) {
    let line = lines[i];
    const lineNo = i + 1;
    if (/^\s*[#;]/.test(line) || /^\s*$/.test(line)) continue;
    while (/\\\s*$/.test(line) && i + 1 < lines.length) {
      line = line.replace(/\\\s*$/, ' ') + lines[++i].trim();
    }
    const sec = /^\s*\[([A-Za-z]+)\]\s*$/.exec(line);
    if (sec) {
      cur = sec[1];
      if (sections[cur]) errors.push(`line ${lineNo}: section [${cur}] appears twice`);
      sections[cur] = sections[cur] ?? {};
      order.push(cur);
      continue;
    }
    const kv = /^\s*([A-Za-z][A-Za-z0-9-]*)\s*=(.*)$/.exec(line);
    if (!kv) { errors.push(`line ${lineNo}: not Key=Value: ${line.trim().slice(0, 60)}`); continue; }
    if (!cur) { errors.push(`line ${lineNo}: ${kv[1]} before any [Section]`); continue; }
    const key = kv[1];
    const val = kv[2].trim();
    const s = sections[cur];
    if (val === '') s[key] = [''];
    else s[key] = [...(s[key] ?? []).filter((v) => v !== ''), val];
  }
  return { sections, order, errors };
}

const one = (s, k) => (s?.[k] ? s[k][s[k].length - 1] : undefined);
const execPath = (v) => v.replace(/^[-@:+!]+/, '').split(/\s+/)[0];
const seconds = (v) => {
  const m = /^(\d+(?:\.\d+)?)\s*(ms|s|sec|min|m)?$/.exec(String(v ?? '').trim());
  if (!m) return NaN;
  const n = Number(m[1]);
  return m[2] === 'ms' ? n / 1000 : m[2] === 'min' || m[2] === 'm' ? n * 60 : n;
};

/**
 * Lint one parsed unit. `name` is the file name (wylls-herald.service, wylls-alert@.service, …). `runtime` is
 * 'native' | 'node' | 'none', read from the unit's `X-Wylls-Runtime=` line in [Unit] when not given.
 * Returns [{ rule, msg }] (empty = clean).
 */
export function lintUnit(name, parsed) {
  const out = [];
  const bad = (rule, msg) => out.push({ rule, msg: `${name}: ${msg}` });
  const { sections } = parsed;
  for (const e of parsed.errors) bad('U0', e);
  const all = Object.values(sections).flatMap((s) => Object.entries(s).flatMap(([k, vs]) => vs.map((v) => [k, v])));
  for (const [k, v] of all) if (OTHER_CLUSTER.test(v)) bad('S11', `${k}= names another cluster than devnet: ${v.slice(0, 60)}`);

  if (name.endsWith('.timer')) {
    for (const s of ['Unit', 'Timer', 'Install']) if (!sections[s]) bad('U1', `missing [${s}]`);
    if (!one(sections.Timer, 'OnCalendar') && !one(sections.Timer, 'OnUnitActiveSec') && !one(sections.Timer, 'OnBootSec')) bad('U1', '[Timer] has no OnCalendar/OnUnitActiveSec/OnBootSec');
    return out;
  }
  if (!name.endsWith('.service')) { bad('U1', 'not a .service or .timer'); return out; }
  const template = name.includes('@.');
  const u = sections.Unit;
  const s = sections.Service;
  if (!u) bad('U1', 'missing [Unit]');
  if (!s) { bad('U1', 'missing [Service]'); return out; }
  const type = one(s, 'Type') ?? 'simple';
  const oneshot = type === 'oneshot';
  // a timer-driven oneshot (lintDir checks the .timer exists) and an OnFailure= template have no [Install]
  if (!sections.Install && !oneshot) bad('U1', 'missing [Install]');
  for (const k of ['StartLimitIntervalSec', 'StartLimitBurst']) {
    if (s[k]) bad('U2', `${k} is in [Service]; systemd reads it from [Unit]`);
  }
  if (!oneshot) {
    const steps = one(s, 'RestartSteps'), most = one(s, 'RestartMaxDelaySec'), grows = Number(steps) >= 1 && seconds(most) > seconds(one(s, 'RestartSec')) && seconds(most) <= 600;
    if (seconds(one(u, 'StartLimitIntervalSec')) !== 0) { for (const k of ['StartLimitIntervalSec', 'StartLimitBurst']) if (!one(u, k)) bad('U2', `[Unit] ${k} not set (a crash loop must stop and alert)`); }
    else if (!grows) bad('U2', 'StartLimitIntervalSec=0 (it never gives up) without pauses that grow: [Service] RestartSteps= and RestartMaxDelaySec= (longer than RestartSec=, 10 min at most)');
    if ((steps === undefined) !== (most === undefined)) bad('U2', 'RestartSteps= and RestartMaxDelaySec= work only together: systemd ignores one without the other');
  }

  const runtime = one(u, 'X-Wylls-Runtime');
  if (!['native', 'node'].includes(runtime)) bad('S6', `[Unit] X-Wylls-Runtime must be native or node, is ${runtime ?? 'unset'}`);

  const user = one(s, 'User');
  if (!user || user === 'root' || user === '0' || !/^wylls-[a-z0-9-]+$/.test(user)) bad('S1', `User= must be a wylls-* system user, is ${user ?? 'unset'}`);
  if (one(s, 'Group') !== 'wylls') bad('S1', `Group= must be wylls, is ${one(s, 'Group') ?? 'unset'}`);
  // (v1-ops-gaps, D-verify-pr809-9) a supplementary group must not hand the service root-equivalent rights
  for (const v of s.SupplementaryGroups ?? []) for (const g of v.split(/\s+/).filter(Boolean)) {
    if (/^(root|0|sudo|wheel|adm|admin|docker|lxd|disk|shadow|systemd-journal)$/.test(g)) bad('S1', `SupplementaryGroups=${g} gives the service privileged access`);
  }

  for (const k of EXEC_KEYS) for (const v of s[k] ?? []) {
    if (v === '') continue;
    const prefix = /^[-@:+!]*/.exec(v)[0];
    if (/[+!]/.test(prefix) && (k === 'ExecStart' || execPath(v).startsWith('/opt/wylls/') || v.includes(' /opt/wylls/'))) bad('S1', `${k}= runs with full privileges (${prefix}): ${v.slice(0, 60)}`);
    if (/--rpc(?:-fallback)?[=\s]+https?:\/\//i.test(v)) bad('S8', `${k}= carries a literal RPC URL; use WYLLS_RPC_PRIMARY from /etc/wylls/credentials/rpc.env`);
    if (/\$\{?WYLLS_RPC_/.test(v) && !execPath(v).endsWith('/frontier-herald')) bad('S8', `${k}= puts an RPC address, and the provider's key in it, on a command line that every account and the journal can read: env:WYLLS_RPC_… with ${ARGS_FROM_ENV}`);
    if (/\senv:[A-Z]/.test(v) && !v.includes(` ${ARGS_FROM_ENV} `)) bad('S8', `${k}= says env:… without ${ARGS_FROM_ENV}: the program would get that word instead of the value`);
    if (!execPath(v).startsWith('/')) bad('S2', `${k}= is not an absolute path: ${v.slice(0, 60)}`);
  }
  if ((s.ExecStart ?? []).filter((v) => v !== '').length !== 1 && !oneshot) bad('S2', 'ExecStart must be exactly one command');
  // S12: an RPC URL from rpc.env is read only as devnet
  for (const v of (s.ExecStart ?? []).filter((x) => /--rpc(?:-fallback)?[=\s]+(?:\$\{?|env:)WYLLS_RPC_/.test(x))) {
    const clusters = [...v.matchAll(/--cluster[=\s]+(\S+)/g)].map((m) => m[1]);
    if (clusters.length !== 1 || clusters[0] !== 'devnet') bad('S12', `ExecStart= passes an RPC URL but ${clusters.length ? `names --cluster ${clusters.join(', ').slice(0, 40)}` : 'no --cluster'}: exactly one --cluster devnet (the genesis-hash guard)`);
    for (const m of v.matchAll(/--expected-genesis-hash[=\s]+(\S+)/g)) if (m[1] !== DEVNET_GENESIS_HASH) bad('S12', '--expected-genesis-hash is not devnet\'s genesis hash');
  }
  const runsRelease = EXEC_KEYS.some((k) => (s[k] ?? []).some((v) => execPath(v).startsWith('/opt/wylls/') || v.includes(' /opt/wylls/')));
  if (runsRelease && !(s.ExecStartPre ?? []).some((v) => v.replace(/^[-@:+!]+/, '') === PIN_CHECK)) bad('S3', `runs release files but has no ExecStartPre=${PIN_CHECK}`);
  if (!runsRelease && !(template && oneshot)) bad('S3', 'a long-running service that runs no /opt/wylls release file: not a WYLLS unit?');

  const restart = one(s, 'Restart');
  if (oneshot) { if (restart && restart !== 'no') bad('S4', 'a oneshot unit must not set Restart='); }
  else {
    if (!['always', 'on-failure'].includes(restart)) bad('S4', `Restart= must be always or on-failure, is ${restart ?? 'unset'}`);
    if (!(seconds(one(s, 'RestartSec')) >= 1)) bad('S4', `RestartSec >= 1s required, is ${one(s, 'RestartSec') ?? 'unset (100ms)'}`);
  }

  for (const [k, want] of Object.entries(HARDENING)) {
    const got = one(s, k);
    if (k === 'UMask' && got === SHARED_UMASK && one(u, 'X-Wylls-Shares-State') === 'group') continue;
    if (got === undefined) bad('S5', `${k}= missing (want ${want === '' ? '(empty)' : want})`);
    else if (got !== want) bad('S5', `${k}=${got}, want ${want === '' ? '(empty)' : want}`);
  }
  const fam = one(s, 'RestrictAddressFamilies');
  if (fam !== ADDRESS_FAMILIES) bad('S5', `RestrictAddressFamilies=${fam ?? 'unset'}, want ${ADDRESS_FAMILIES}`);
  const mdwe = one(s, 'MemoryDenyWriteExecute');
  if (runtime === 'native' && mdwe !== 'yes') bad('S6', 'a native service must set MemoryDenyWriteExecute=yes');
  if (runtime === 'node' && mdwe !== undefined && mdwe !== 'no') bad('S6', 'a Node.js service must not set MemoryDenyWriteExecute=yes (V8 JIT)');

  if (!oneshot) for (const k of LIMITS) if (!one(s, k)) bad('S7', `${k}= not set`);

  for (const v of s.Environment ?? []) {
    for (const m of v.matchAll(/(?:^|\s)"?([A-Za-z_][A-Za-z0-9_]*)=([^\s"]*)/g)) {
      if (SECRET_NAME.test(m[1]) && !/_FILE$|_PATH$|_DIR$/.test(m[1])) bad('S8', `Environment= sets ${m[1]} inline; secrets go in LoadCredential= (or a root-only EnvironmentFile)`);
    }
  }
  for (const [k, v] of all) {
    if (HEX64.test(v) || PEM.test(v) || BYTE_ARRAY.test(v) || /api-?key=/i.test(v)) bad('S8', `${k}= carries key-like material`);
    // (v1-ops-gaps, D-verify-pr809-9) a base58 run of 64+ characters (an 88-character secret key, a 64-byte seed)
    if (/(^|[^1-9A-HJ-NP-Za-km-z])[1-9A-HJ-NP-Za-km-z]{64,}($|[^1-9A-HJ-NP-Za-km-z])/.test(v)) bad('S8', `${k}= carries a base58 run of 64+ characters (key-like)`);
  }
  // (v1-ops-gaps, D-verify-pr809-9) a non-loopback http(s) URL with a path or query in Environment=: a provider URL
  // carries its key in the path; it belongs in /etc/wylls/credentials/rpc.env
  for (const v of s.Environment ?? []) for (const m of v.matchAll(/https?:\/\/([^\s/"?#]+)([/?][^\s"]*)/g)) {
    if (!/^(127\.0\.0\.1|localhost|\[::1\])(:\d+)?$/.test(m[1]) && m[2].replace(/^\/$/, '') !== '') bad('S8', `Environment= carries a URL with a path or query (${m[1]}/…): provider URLs go in rpc.env`);
  }
  // (v1-ops-gaps, D-verify-pr809-9) no `..` in a credential source or a writable path (it would leave /etc/wylls or /var/lib/wylls)
  for (const k of ['LoadCredential', 'ReadWritePaths', 'EnvironmentFile']) for (const v of s[k] ?? []) {
    if (/(^|[/:])\.\.([/:]|$)/.test(v)) bad(k === 'ReadWritePaths' ? 'S10' : 'S8', `${k}=${v} has a '..' path segment`);
  }
  for (const v of s.EnvironmentFile ?? []) {
    const p = v.replace(/^-/, '');
    if (v !== '' && !p.startsWith('/etc/wylls/')) bad('S8', `EnvironmentFile=${v} is not under /etc/wylls/`);
  }
  for (const v of s.LoadCredential ?? []) {
    const src = v.split(':').slice(1).join(':');
    if (v !== '' && !src.startsWith('/etc/wylls/credentials/')) bad('S8', `LoadCredential=${v}: source is not under /etc/wylls/credentials/`);
  }

  const bindText = [...EXEC_KEYS.flatMap((k) => s[k] ?? []), ...(s.Environment ?? [])].join(' ');
  if (/(^|[\s=:/])0\.0\.0\.0([:\s]|$)|\[::\]|(^|\s)::(\s|$)/.test(bindText)) bad('S9', 'binds a wildcard address; services listen on 127.0.0.1 only (the edge/tunnel is the only public door)');
  for (const m of bindText.matchAll(/--(?:listen|host|bind)[=\s]+(\S+)/g)) {
    // health.mjs --host mac|linux names the host TYPE (v1-ops-gaps G-5), not an address
    if (/^(mac|linux)$/.test(m[1])) continue;
    if (!/^(127\.0\.0\.1|localhost|\[::1\])(:|$)/.test(m[1]) && !m[1].startsWith('$')) bad('S9', `--listen/--host ${m[1]} is not loopback`);
  }

  for (const k of ['StateDirectory', 'LogsDirectory', 'RuntimeDirectory']) for (const v of s[k] ?? []) {
    for (const d of v.split(/\s+/).filter(Boolean)) if (!d.startsWith('wylls/')) bad('S10', `${k}=${d} is not under wylls/`);
  }
  for (const v of s.ReadWritePaths ?? []) for (const d of v.split(/\s+/).filter(Boolean)) {
    if (!d.replace(/^-/, '').startsWith('/var/lib/wylls/')) bad('S10', `ReadWritePaths=${d} is not under /var/lib/wylls/`);
  }
  for (const k of ['StandardOutput', 'StandardError']) for (const v of s[k] ?? []) if (/^(?:file|append|truncate):/.test(v)) bad('S13', `${k}=${v}: systemd opens it as root, before it has made StateDirectory=`);
  if (!one(s, 'StateDirectory') && !oneshot) bad('S10', 'StateDirectory= not set (ProtectSystem=strict leaves nothing writable otherwise)');
  return out;
}

/** Lint every *.service / *.timer in dir → { files: [...], problems: [{rule,msg}] }. */
export function lintDir(dir) {
  const files = fs.readdirSync(dir).filter((f) => /\.(service|timer)$/.test(f)).sort();
  const problems = files.flatMap((f) => lintUnit(f, parseUnit(fs.readFileSync(path.join(dir, f), 'utf8'))));
  for (const f of files.filter((x) => x.endsWith('.service') && !x.includes('@.'))) {
    const p = parseUnit(fs.readFileSync(path.join(dir, f), 'utf8'));
    if (one(p.sections.Service, 'Type') === 'oneshot' && !p.sections.Install && !files.includes(f.replace(/\.service$/, '.timer'))) problems.push({ rule: 'U1', msg: `${f}: a oneshot with no [Install] and no .timer never runs` });
  }
  for (const f of files.filter((x) => x.endsWith('.timer'))) {
    const svc = f.replace(/\.timer$/, '.service');
    if (!files.includes(svc)) problems.push({ rule: 'U1', msg: `${f}: no ${svc} beside it` });
  }
  return { files, problems };
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const dir = process.argv[2] ?? path.join(path.dirname(fileURLToPath(import.meta.url)), 'systemd');
  const { files, problems } = lintDir(dir);
  for (const p of problems) console.log(`${p.rule}  ${p.msg}`);
  console.log(`unit-lint: ${files.length} file(s), ${problems.length} problem(s)`);
  process.exit(problems.length ? 1 : 0);
}
