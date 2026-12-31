// test-gaps-30: PR-CI gaps left after #420 (receipt-spike ws bump for GHSA-37g9-w4hg-h9qr). Before it, CI's only npm audit
// was a bare `npm audit --audit-level=moderate`, the LAST step of the receipt job (after the Rust build): a new advisory was
// red minutes late, as npm's whole table, and a registry outage read the same as a finding. Nothing tied the job to `npm ci`
// (the drift check) or kept the audit at all. Here, all key-free and offline (the npm run talks to a stub registry on
// 127.0.0.1):
//   A the verdict (scripts/ci/audit-verdict.mjs) on npm's real report shapes: one ::error per advisory with what to do;
//     clean below the level; "could not run" (exit 2), never "clean", when npm gives no report;
//   B the wrapper end to end: real `npm audit` against a stub registry — advisory → 1, none → 0, registry 500 → 2;
//   C the CI wiring: npm ci and the audit come before the Rust build in the receipt job; every npm audit goes through
//     the wrapper; the wrapper's own test runs there;
//   D the two lockfiles with ws: the receipt spike's in step with its package.json, and in neither of them a ws older than its
//     repairs (taking those back is red even before the registry answers). The gateway's lockfile, and the public MCP's, are
//     audited in the same step since 2026-12-31.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createServer } from 'node:http';
import { spawn } from 'node:child_process';
import { auditVerdict } from './audit-verdict.mjs';

const root = new URL('../../', import.meta.url);
const read = rel => readFileSync(new URL(rel, root), 'utf8');
const RS = 'permutation-state-solana-receipt-spike';

// ------------------------------------------------------------------ npm 10's report shapes (from real runs, 2026-12-02)
const WS_ADV = (range, source) => ({ source, name: 'ws', dependency: 'ws', title: 'ws: Memory exhaustion DoS via unbounded automatic pong responses', url: 'https://github.com/advisories/GHSA-37g9-w4hg-h9qr', severity: 'high', cwe: ['CWE-400', 'CWE-770'], range });
const ELLIPTIC = { name: 'elliptic', severity: 'low', isDirect: false, via: [{ source: 1112030, name: 'elliptic', dependency: 'elliptic', title: 'Elliptic Uses a Cryptographic Primitive with a Risky Implementation', url: 'https://github.com/advisories/GHSA-848j-6mx2-7j84', severity: 'low', range: '<=6.6.1' }], effects: ['@phala/dcap-qvl'], range: '*', nodes: ['node_modules/elliptic'], fixAvailable: { name: '@magicblock-labs/ephemeral-rollups-sdk', version: '0.8.5', isSemVerMajor: true } };
const LOWS = { '@phala/dcap-qvl': { name: '@phala/dcap-qvl', severity: 'low', via: ['elliptic'], nodes: ['node_modules/@phala/dcap-qvl'], fixAvailable: true }, elliptic: ELLIPTIC };
const meta = m => ({ vulnerabilities: { info: 0, low: 0, moderate: 0, high: 0, critical: 0, ...m, total: Object.values(m).reduce((a, b) => a + b, 0) } });
const FOUND = { auditReportVersion: 2, vulnerabilities: { ...LOWS, ws: { name: 'ws', severity: 'high', isDirect: false, via: [WS_ADV('>=8.0.0 <8.23.0', 1251030), WS_ADV('>=7.0.0 <7.5.14', 1251031)], effects: [], range: '7.0.0 - 7.5.13 || 8.0.0 - 8.22.2', nodes: ['node_modules/rpc-websockets/node_modules/ws', 'node_modules/ws'], fixAvailable: true } }, metadata: meta({ low: 3, high: 1 }) };
const CLEAN = { auditReportVersion: 2, vulnerabilities: { ...LOWS }, metadata: meta({ low: 3 }) };
const OUTAGE = { message: 'request to http://127.0.0.1:1/-/npm/v1/security/audits/quick failed, reason: connect ECONNREFUSED 127.0.0.1:1', error: { summary: '', detail: '' } };
const LOCK = { lockfileVersion: 3, packages: { '': {}, 'node_modules/ws': { version: '7.5.13' }, 'node_modules/rpc-websockets/node_modules/ws': { version: '8.21.3' } } };
const opts = { lock: LOCK, dir: RS, level: 'moderate' };

test('A: a high advisory → exit 1, one ::error naming the GHSA, the lockfile, the installed versions, both ranges and the fix; the lows counted, not failed', () => {
  const v = auditVerdict(FOUND, opts);
  assert.equal(v.code, 1);
  const errs = v.lines.filter(l => l.startsWith('::error'));
  assert.equal(errs.length, 1, 'two `via` rows of one GHSA are one line');
  const e = errs[0];
  assert.ok(e.startsWith(`::error file=${RS}/package-lock.json::GHSA-37g9-w4hg-h9qr (high)`), e);
  assert.match(e, /in ws 8\.21\.3, 7\.5\.13 /);
  assert.match(e, />=8\.0\.0 <8\.23\.0 \|\| >=7\.0\.0 <7\.5\.14/);
  assert.match(e, new RegExp(`npm audit fix --package-lock-only\` in ${RS}`));
  assert.doesNotMatch(e, /elliptic/, 'a low advisory is no error at moderate');
  assert.match(v.lines.at(-1), /1 advisory at or above moderate \(also 3 low, below the level\)/);
  // the same report as npm prints it (text)
  assert.deepEqual(auditVerdict(JSON.stringify(FOUND), opts), v);
});

test('A: nothing at or above the level → exit 0, saying what is below it; a moderate under --level high passes; a semver-major fix says so', () => {
  assert.deepEqual(auditVerdict(CLEAN, opts), { code: 0, lines: [`npm audit ${RS}: nothing at or above moderate (3 low below it).`] });
  const mod = { ...FOUND, vulnerabilities: { ws: { ...FOUND.vulnerabilities.ws, severity: 'moderate', via: [{ ...WS_ADV('>=8.0.0 <8.23.0', 1), severity: 'moderate' }] } }, metadata: meta({ moderate: 1 }) };
  assert.equal(auditVerdict(mod, { ...opts, level: 'high' }).code, 0);
  assert.equal(auditVerdict(mod, opts).code, 1);
  const major = { ...CLEAN, vulnerabilities: { elliptic: ELLIPTIC }, metadata: meta({ low: 1 }) };
  assert.match(auditVerdict(major, { ...opts, level: 'low' }).lines[0], /the fix needs @magicblock-labs\/ephemeral-rollups-sdk@0\.8\.5 \(a semver-major change: edit package\.json\)/);
});

test('A: no report from npm (registry down, not JSON, empty, other shape, bad level) → exit 2 "could not run … not a finding", never clean', () => {
  for (const [what, r, l] of [['outage', OUTAGE], ['text', 'npm error audit endpoint returned an error'], ['empty', ''], ['null', null], ['other shape', { auditReportVersion: 2 }], ['bad level', CLEAN, 'severe']]) {
    const v = auditVerdict(r, { ...opts, level: l ?? 'moderate' });
    assert.equal(v.code, 2, what);
    assert.equal(v.lines.length, 1, what);
    assert.match(v.lines[0], new RegExp(`^::error file=${RS}/package-lock.json::npm audit could not run for ${RS} \\(.+\\)\\. This is not a finding`), `${what}: ${v.lines[0]}`);
  }
  assert.match(auditVerdict(OUTAGE, opts).lines[0], /ECONNREFUSED/, 'the cause is said');
  // counted at the level but no advisory named (npm's shape changed): still red, not clean
  const odd = { ...CLEAN, vulnerabilities: {}, metadata: meta({ high: 2 }) };
  assert.equal(auditVerdict(odd, opts).code, 1);
  assert.match(auditVerdict(odd, opts).lines[0], /counts 2 vulnerabilities at or above moderate .* but names no advisory/);
});

// ------------------------------------------------------------------ B: the wrapper with the real npm, a stub registry
/** A registry on 127.0.0.1 (41650–41699: this run's ports) answering npm audit's bulk endpoint with `answer(body)`. */
async function stubRegistry(answer) {
  const srv = createServer((req, res) => {
    let b = '';
    req.on('data', c => { b += c; });
    req.on('end', () => {
      const [status, json] = answer(req.url, b);
      res.writeHead(status, { 'content-type': 'application/json' });
      res.end(JSON.stringify(json));
    });
  });
  for (let p = 41650; p <= 41699; p++) {
    const ok = await new Promise(r => { srv.once('error', () => r(false)); srv.listen(p, '127.0.0.1', () => r(true)); });
    if (ok) return { srv, url: `http://127.0.0.1:${p}/` };
  }
  throw new Error('no free port in 41650–41699');
}
function runWrapper(dir, registry) {
  return new Promise(r => {
    const env = { ...process.env, npm_config_registry: registry, npm_config_fetch_retries: '0', npm_config_audit_level: '', npm_config_cache: join(dir, '.npm-cache'), npm_config_update_notifier: 'false' };
    const c = spawn(process.execPath, [new URL('audit-lockfile.mjs', import.meta.url).pathname, dir, '--level', 'moderate'], { env });
    let out = '';
    c.stdout.on('data', d => { out += d; });
    c.stderr.on('data', d => { out += d; });
    c.on('close', code => r({ code, out }));
  });
}
const BULK = { ws: [{ id: 1251030, url: 'https://github.com/advisories/GHSA-37g9-w4hg-h9qr', title: 'ws: Memory exhaustion DoS via unbounded automatic pong responses', severity: 'high', vulnerable_versions: '>=8.0.0 <8.23.0', cwe: ['CWE-400'], cvss: { score: 7.5, vectorString: null } }] };

test('B: the wrapper with the real npm against a stub registry — advisory → 1 with its ::error, no advisory → 0, registry 500 → 2 "could not run"', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'tg30-audit-'));
  try {
    writeFileSync(join(dir, 'package.json'), JSON.stringify({ name: 'tg30', version: '1.0.0', private: true, dependencies: { ws: '8.21.3' } }));
    writeFileSync(join(dir, 'package-lock.json'), JSON.stringify({ name: 'tg30', version: '1.0.0', lockfileVersion: 3, requires: true, packages: { '': { name: 'tg30', version: '1.0.0', dependencies: { ws: '8.21.3' } }, 'node_modules/ws': { version: '8.21.3', resolved: 'https://registry.npmjs.org/ws/-/ws-8.21.3.tgz', integrity: 'sha512-AAAA', license: 'MIT' } } }));
    let mode = 'found', asked = [];
    const { srv, url } = await stubRegistry((u, body) => {
      asked.push(u);
      if (mode === 'down') return [500, { error: 'stub down' }];
      if (u.includes('/advisories/bulk')) return [200, mode === 'found' ? BULK : {}];
      return [404, { error: 'not here' }];
    });
    try {
      let r = await runWrapper(dir, url);
      assert.equal(r.code, 1, r.out);
      assert.match(r.out, new RegExp(`::error file=${dir.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}/package-lock.json::GHSA-37g9-w4hg-h9qr \\(high\\) .* in ws 8\\.21\\.3 — vulnerable >=8\\.0\\.0 <8\\.23\\.0\\. Fix: \\S`), r.out);
      // (the stub serves no package documents, so npm finds no fixed version there; the real registry's answer is A's)
      assert.ok(asked.some(u => u.includes('/-/npm/v1/security/advisories/bulk')), `npm asked the stub: ${asked.join(' ')}`);
      mode = 'none';
      r = await runWrapper(dir, url);
      assert.equal(r.code, 0, r.out);
      assert.match(r.out, /nothing at or above moderate/);
      mode = 'down';
      r = await runWrapper(dir, url);
      assert.equal(r.code, 2, r.out);
      assert.match(r.out, /npm audit could not run for .* This is not a finding/);
      assert.doesNotMatch(r.out, /nothing at or above/);
    } finally { await new Promise(r => srv.close(r)); }
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

// ------------------------------------------------------------------ C: the CI wiring
const CI = read('.github/workflows/ci.yml');
const job = name => { const i = CI.indexOf(`\n  ${name}:\n`); assert.ok(i >= 0, name); const rest = CI.slice(i + 1); const j = rest.slice(3).search(/\n  [\w-]+:\n/); return j < 0 ? rest : rest.slice(0, j + 3); };

test('C: the receipt job installs with npm ci and audits through the wrapper BEFORE the Rust build (fails fast), runs the wrapper\'s own test, and never lets the audit pass on error', () => {
  const j = job('receipt-tests').replace(/^\s*#.*$/gm, '');   // (a line that is only commented out asks nothing)
  const at = s => { const k = j.indexOf(s); assert.ok(k >= 0, `receipt-tests has ${s}`); return k; };
  const ci = at('run: npm ci --ignore-scripts');
  const unit = at('scripts/ci/node-keyfree.sh scripts/ci audit-lockfile.test.mjs');
  const audit = at(`node scripts/ci/audit-lockfile.mjs ${RS} --level moderate`);
  const cargo = at('cargo fmt -- --check');
  assert.ok(ci < audit && unit < audit && audit < cargo, 'npm ci → audit test → audit → Rust build');
  for (const d of ['permutation-gateway', 'workstreams/03-composability/mcp']) { const k = at(`node scripts/ci/audit-lockfile.mjs ${d} --level moderate`); assert.ok(audit < k && k < cargo, `${d}, a program that strangers reach, is asked about too`); }
  assert.deepEqual(j.split('\n').filter(l => /npm install\b/.test(l) && !/^\s*#/.test(l)), [], 'never npm install (no drift check)');
  assert.doesNotMatch(j, /continue-on-error/);
  assert.doesNotMatch(j, /audit-lockfile\.mjs[^\n]*(\|\|\s*true|;\s*true|\|\s*tee)/, 'no exit swallowed');
});

test('C: every npm audit in every workflow goes through scripts/ci/audit-lockfile.mjs (one message format, fails closed)', () => {
  for (const wf of ['ci.yml', 'pages-demo.yml']) {
    let src; try { src = read(`.github/workflows/${wf}`); } catch { continue; }
    const bare = src.split('\n').filter(l => /\bnpm audit\b/.test(l) && !/^\s*#/.test(l));
    assert.deepEqual(bare, [], `${wf}: a bare npm audit`);
  }
});

// ------------------------------------------------------------------ D: the two lockfiles with ws, offline
const semver = v => String(v).split('-')[0].split('.').map(Number);
const lt = (a, b) => { const x = semver(a), y = semver(b); for (let i = 0; i < 3; i++) if (x[i] !== y[i]) return x[i] < y[i]; return false; };
/** Whether `v` is older than ws's repairs of December 2026: GHSA-37g9-w4hg-h9qr, -rx28-c24h-x234, -w7p6-25gg-jppr, -25qv-j4h4-x525, -8862-65x6-997w (<5.2.10, 6.0.0–<6.2.9, 7.0.0–<7.5.16, 8.0.0–<8.23.4). */
const wsVulnerable = v => { const [M] = semver(v); return M < 5 ? true : M === 5 ? lt(v, '5.2.10') : M === 6 ? lt(v, '6.2.9') : M === 7 ? lt(v, '7.5.16') : M === 8 ? lt(v, '8.23.4') : false; };
const wsIn = lock => Object.entries(lock.packages ?? {}).filter(([k]) => /(^|\/)node_modules\/ws$/.test(k)).map(([k, p]) => [k, p.version]);

test('D: the receipt-spike lockfile is in step with its package.json (what npm ci checks) and holds no ws older than its repairs', () => {
  assert.equal(wsVulnerable('8.21.3'), true); assert.equal(wsVulnerable('7.5.13'), true); assert.equal(wsVulnerable('8.23.1'), true); assert.equal(wsVulnerable('7.5.14'), true); assert.equal(wsVulnerable('8.23.3'), true);
  assert.equal(wsVulnerable('8.23.4'), false); assert.equal(wsVulnerable('8.24.0'), false); assert.equal(wsVulnerable('7.5.16'), false);
  const pkg = JSON.parse(read(`${RS}/package.json`)), lock = JSON.parse(read(`${RS}/package-lock.json`));
  assert.ok(lock.lockfileVersion >= 2, 'a lockfile npm audit --package-lock-only can read');
  for (const f of ['dependencies', 'devDependencies', 'optionalDependencies', 'peerDependencies']) assert.deepEqual(lock.packages[''][f] ?? {}, pkg[f] ?? {}, `package-lock.json packages[""].${f} = package.json ${f}`);
  const ws = wsIn(lock);
  assert.ok(ws.length >= 2, `ws entries: ${JSON.stringify(ws)}`);
  assert.deepEqual(ws.filter(([, v]) => wsVulnerable(v)), [], '#420 reverted?');
});

test('D: permutation-gateway\'s lockfile holds no ws older than its repairs', () => {
  const ws = wsIn(JSON.parse(read('permutation-gateway/package-lock.json')));
  assert.ok(ws.length >= 2, `ws entries: ${JSON.stringify(ws)}`);
  assert.deepEqual(ws.filter(([, v]) => wsVulnerable(v)), []);
});
