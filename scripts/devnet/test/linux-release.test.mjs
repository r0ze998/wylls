// v1-linux-release (Pillar 6 G-7): pins .github/workflows/linux-release.yml, the Linux x86_64 release build of the
// public-stack Rust binaries, to what the production systemd units start. Key-free: reads files only (no YAML library
// in this job, so a small indentation reader for the shapes this workflow uses; it refuses shapes it does not know).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseUnit } from '../production/unit-lint.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.join(HERE, '../../..');
const WF_PATH = path.join(ROOT, '.github/workflows/linux-release.yml');
const UNITS = path.join(ROOT, 'scripts/devnet/production/systemd');
const BIN_DIR = '/opt/wylls/current/bin/';
// Started from bin/ but not built from this repository: the upstream release binary (runbook §4 step 2).
const UPSTREAM = new Set(['cloudflared']);
// The devnet host builds' feature sets (DEVNET-DEPLOY-RUNBOOK.md / WORLD4-DEPLOY-RUNBOOK.md "Host binaries").
const EXPECTED = {
  'frontier-herald': { pkg: 'herald', features: 'land-preview,wide-world-experimental,expedition-records-experimental' },
  'frontier-keeper': { pkg: 'keeper', features: 'playable-lane' },
};

const wfText = () => fs.readFileSync(WF_PATH, 'utf8');
// Lines without comments (a `#` at line start or after whitespace; this workflow has no `#` inside a value).
const codeLines = (text) => text.split('\n').map((l) => l.replace(/(^|\s)#.*$/, '').replace(/\s+$/, '')).filter((l) => l.trim() !== '');
const indent = (l) => l.length - l.trimStart().length;

// The children (key names) of a top-level key.
function topBlock(lines, key) {
  const i = lines.findIndex((l) => indent(l) === 0 && (l === `${key}:` || l.startsWith(`${key}: `)));
  if (i < 0) return null;
  const inline = lines[i].slice(key.length + 1).trim();
  const body = [];
  for (let j = i + 1; j < lines.length && indent(lines[j]) > 0; j++) body.push(lines[j]);
  return { inline, body };
}

// Every step's `run:` script (block `|` or one line), joined with backslash continuations.
function runScripts(lines) {
  const out = [];
  for (let i = 0; i < lines.length; i++) {
    const m = /^(\s*)(?:- )?run:\s*(.*)$/.exec(lines[i]);
    if (!m) continue;
    if (m[2] === '|') {
      const base = indent(lines[i]);
      const body = [];
      for (let j = i + 1; j < lines.length && indent(lines[j]) > base; j++) body.push(lines[j].trim());
      out.push(body.join('\n').replace(/\\\n/g, ' '));
    } else {
      assert.ok(!/^[>|]/.test(m[2]), `unsupported run: form ${m[2]}`);
      out.push(m[2]);
    }
  }
  return out;
}

// Binaries every unit starts from /opt/wylls/current/bin/ (ExecStart= and ExecStartPre=, any prefix like - or +).
function unitBinaries() {
  const bins = new Set();
  for (const f of fs.readdirSync(UNITS).filter((n) => n.endsWith('.service')).sort()) {
    const { sections, errors } = parseUnit(fs.readFileSync(path.join(UNITS, f), 'utf8'));
    assert.deepEqual(errors, [], f);
    const svc = sections.Service ?? {};
    for (const v of [...(svc.ExecStart ?? []), ...(svc.ExecStartPre ?? [])]) {
      const exe = v.replace(/^[-+@!:]+/, '').split(/\s+/)[0];
      if (exe.startsWith(BIN_DIR)) bins.add(exe.slice(BIN_DIR.length));
    }
  }
  return bins;
}

function cargoBuilds() {
  return runScripts(codeLines(wfText())).flatMap((s) => s.split('\n')).filter((l) => /^cargo build\b/.test(l.trim()))
    .map((l) => {
      const t = l.trim().split(/\s+/);
      const arg = (flag) => { const k = t.indexOf(flag); return k < 0 ? null : t[k + 1]; };
      return { line: l.trim(), tokens: t, bins: t.flatMap((x, k) => (x === '--bin' ? [t[k + 1]] : [])), pkg: arg('-p'), features: arg('--features') };
    });
}

test('trigger: workflow_dispatch only (no push, pull_request, schedule or tag run)', () => {
  const on = topBlock(codeLines(wfText()), 'on');
  assert.ok(on, 'an on: block');
  assert.equal(on.inline, '', 'on: must be a block, not an inline list/string');
  const triggers = on.body.filter((l) => indent(l) === 2).map((l) => l.trim().replace(/:.*$/, ''));
  assert.deepEqual(triggers, ['workflow_dispatch']);
  assert.ok(!on.body.some((l) => indent(l) > 2 && !/^\s+inputs:/.test(l) && /^\s+(push|pull_request|schedule|tags|branches)\b/.test(l)));
  // No other trigger key anywhere at top level ("true:" is how YAML 1.1 readers see a bare `on`).
  for (const k of ['true', 'push', 'pull_request', 'schedule']) assert.equal(topBlock(codeLines(wfText()), k), null, k);
});

test('read-only token, no secret, no publishing (artefact only)', () => {
  const text = wfText();
  assert.ok(!/secrets\s*[.[]/.test(text), 'no secrets.* / secrets[...] reference');
  const perms = topBlock(codeLines(text), 'permissions');
  assert.ok(perms, 'top-level permissions');
  assert.deepEqual(perms.body.map((l) => l.trim()), ['contents: read']);
  assert.ok(!/^\s*permissions:/m.test(text.split('\njobs:')[1]), 'no job-level permissions widening');
  for (const bad of [/\bgh release\b/, /action-gh-release/, /upload-rust-binary-action/, /cargo publish/, /\bdeploy\b/i, /contents:\s*write/, /id-token:\s*write/]) {
    assert.ok(!codeLines(text).some((l) => bad.test(l)), `forbidden: ${bad}`);
  }
  assert.match(text, /uses: actions\/upload-artifact@v\d+/);
  assert.match(text, /persist-credentials: false/);
});

test('binary list = the Rust binaries the systemd units start from /opt/wylls/current/bin/', () => {
  const started = unitBinaries();
  for (const u of UPSTREAM) assert.ok(started.has(u), `${u} is still started from bin/ (else drop it from UPSTREAM)`);
  const want = [...started].filter((b) => !UPSTREAM.has(b)).sort();
  const built = cargoBuilds().flatMap((c) => c.bins).sort();
  assert.deepEqual(built, want);
  assert.deepEqual(Object.keys(EXPECTED).sort(), want, 'EXPECTED names every started binary');
});

test('every cargo build is --release --locked, one package per command, the devnet host features', () => {
  const builds = cargoBuilds();
  assert.ok(builds.length > 0);
  for (const c of builds) {
    assert.ok(c.tokens.includes('--release'), c.line);
    assert.ok(c.tokens.includes('--locked'), c.line);
    assert.equal(c.tokens.filter((x) => x === '-p').length, 1, `one package per command (no cross-package feature unification): ${c.line}`);
    assert.equal(c.bins.length, 1, c.line);
    const e = EXPECTED[c.bins[0]];
    assert.ok(e, c.line);
    assert.equal(c.pkg, e.pkg, c.line);
    assert.equal(c.features, e.features, c.line);
    assert.ok(!c.tokens.includes('--target'), 'native x86_64-unknown-linux-gnu build, target/release/<bin>');
  }
  // The same feature sets as the devnet host build recipe in DEVNET-DEPLOY-RUNBOOK.md (doc and workflow must agree).
  const doc = fs.readFileSync(path.join(ROOT, 'docs/frontier/devnet/DEVNET-DEPLOY-RUNBOOK.md'), 'utf8').replace(/\\\n/g, ' ').replace(/[ \t]+/g, ' ');
  for (const [bin, e] of Object.entries(EXPECTED)) {
    assert.ok(doc.includes(`cargo build --locked --release -p ${e.pkg} --features ${e.features} --bin ${bin}`), `runbook recipe for ${bin}`);
  }
});

test('toolchain pin: the workflow installs and checks the channel of frontier-node/rust-toolchain.toml', () => {
  const tc = fs.readFileSync(path.join(ROOT, 'frontier-node/rust-toolchain.toml'), 'utf8');
  const ch = /^channel\s*=\s*"([^"]+)"/m.exec(tc)[1];
  const runs = runScripts(codeLines(wfText())).join('\n');
  assert.ok(runs.includes(`rustup toolchain install ${ch} --profile minimal`), ch);
  assert.ok(runs.includes(`grep -F 'rustc ${ch}'`), 'fails if a different rustc is picked up');
  assert.match(wfText(), /working-directory: frontier-node\n\s+run: cargo build/, 'cargo runs inside frontier-node (its own lock + toolchain file)');
  assert.ok(runs.includes('python3 scripts/ci/flag-off.py poison rust'), 'flag-off poison before the build, as ci.yml frontier-node');
});

test('SHA256SUMS: every built binary, relative bin/<name> paths, uploaded with the tarball', () => {
  const runs = runScripts(codeLines(wfText())).join('\n');
  const m = /sha256sum ((?:bin\/[\w-]+ ?)+) > SHA256SUMS/.exec(runs);
  assert.ok(m, 'a sha256sum … > SHA256SUMS line');
  assert.deepEqual(m[1].trim().split(' ').sort(), Object.keys(EXPECTED).map((b) => `bin/${b}`).sort());
  for (const b of Object.keys(EXPECTED)) assert.ok(runs.includes(`install -m 0755 frontier-node/target/release/${b} "$D/bin/${b}"`), b);
  assert.match(runs, /tar -C dist -czf/);
  const text = wfText();
  for (const p of ['dist/SHA256SUMS', 'dist/SHA256SUMS.tarball', 'dist/wylls-linux-x86_64-${{ github.sha }}.tar.gz']) assert.ok(text.includes(p), p);
  assert.match(text, /if-no-files-found: error/);
});
