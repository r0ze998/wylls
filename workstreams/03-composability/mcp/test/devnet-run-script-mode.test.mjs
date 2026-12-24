// v1-ops-prep: deploy/devnet/run-devnet-mcp.sh reads the key file's mode on BOTH macOS (BSD stat) and Linux (GNU
// stat, the production VPS and this CI job). Before the fix it asked BSD `stat -f '%Lp'` first, which GNU stat takes
// as "file system status" and answers with a whole report, so a correct 0600 key file was refused on Linux.
// Offline: `--check` only (no listen, no herald, no network); temp files only, removed at the end.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const SCRIPT = path.join(path.dirname(fileURLToPath(import.meta.url)), '../deploy/devnet/run-devnet-mcp.sh');

function check(mode, { extra = [], noKeys = false } = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mcp-run-mode-'));
  try {
    const keys = path.join(dir, 'keys.json');
    fs.writeFileSync(keys, '{"keys":[]}\n');
    fs.chmodSync(keys, mode);
    const env = path.join(dir, 'devnet-mcp.env');
    fs.writeFileSync(env, [
      'WYLLS_MCP_PUBLIC_HERALD=http://127.0.0.1:1',
      'WYLLS_MCP_PUBLIC_EXPECT_PROGRAM=11111111111111111111111111111111',
      'WYLLS_MCP_PUBLIC_EXPECT_CLUSTER=devnet',
      'WYLLS_MCP_PUBLIC_PORT=1',
      'WYLLS_MCP_PUBLIC_HOST=127.0.0.1',
      'WYLLS_MCP_PUBLIC_ORIGIN=https://mcp.example.invalid',
      ...(noKeys ? [] : [`WYLLS_MCP_PUBLIC_KEYS=${keys}`]),
      ...extra,
      `WYLLS_MCP_PUBLIC_AUDIT=${path.join(dir, 'audit.jsonl')}`,
      `WYLLS_MCP_DEVNET_STATE=${dir}`,
      `WYLLS_MCP_DEVNET_NODE=${process.execPath}`,
      '',
    ].join('\n'));
    const r = spawnSync('bash', [SCRIPT, env, '--check'], { encoding: 'utf8', timeout: 30_000 });
    return `${r.stdout}${r.stderr}`;
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

test('a 0600 key file passes the mode check on this platform (GNU or BSD stat)', () => {
  const out = check(0o600);
  assert.doesNotMatch(out, /must be mode 0600/, out);
});

test('a 0644 key file is still refused', () => {
  assert.match(check(0o644), /must be mode 0600/);
});

// (2026-12-23, p1-mcp-world4-public) the World 4 additions are accepted only when the env file says so in its own words
// (the script asks for the MCP package's `npm ci` after every policy line and before its summary: where nothing is
//  installed — the key-free CI job — "passed the policy" is that line instead of the summary)
const passed = summary => new RegExp(`is a valid devnet setting .*${summary}|npm ci has not been run`);
const W4 = ['WYLLS_MCP_PUBLIC_EXPECT_WORLD=4', 'WYLLS_MCP_PUBLIC_WORLD_TOOLS=1'];
const PLAY = ['WYLLS_MCP_PUBLIC_PLAY=dry-run', 'WYLLS_MCP_PUBLIC_GATEWAY=http://127.0.0.1:41233', 'WYLLS_MCP_PUBLIC_PLAY_HALT=/tmp/wylls-mcp-HALT', 'WYLLS_MCP_PUBLIC_TRUST_PROXY=1'];

test('reads without a key: refused on devnet unless the file also says WYLLS_MCP_DEVNET_OPEN_READS=1; then no key file is needed', () => {
  assert.match(check(0o600, { extra: ['WYLLS_MCP_PUBLIC_ANONYMOUS=1'] }), /access without a key is off on devnet \(MCP-5\) unless/);
  assert.match(check(0o600, { extra: ['WYLLS_MCP_DEVNET_OPEN_READS=yes'] }), /WYLLS_MCP_DEVNET_OPEN_READS: 1 or absent/);
  assert.match(check(0o600, { noKeys: true }), /WYLLS_MCP_PUBLIC_KEYS: required/);
  assert.match(check(0o600, { noKeys: true, extra: ['WYLLS_MCP_DEVNET_OPEN_READS=1'] }), /WYLLS_MCP_PUBLIC_KEYS: required/, 'the acknowledgement alone opens nothing');
  const open = check(0o600, { noKeys: true, extra: [...W4, 'WYLLS_MCP_DEVNET_OPEN_READS=1', 'WYLLS_MCP_PUBLIC_ANONYMOUS=1'] });
  assert.match(open, passed('reads without a key: on; play: off'), open);
  assert.match(check(0o644, { extra: ['WYLLS_MCP_DEVNET_OPEN_READS=1', 'WYLLS_MCP_PUBLIC_ANONYMOUS=1'] }), /must be mode 0600/, 'a key file, when given, is still checked');
  assert.match(check(0o600), passed('reads without a key: off; play: off'), 'the default is unchanged: keys only, read-only');
});

test('play: only on purpose, beside the gateway, with a halt file and the proxy address; writes without a key need the open-reads line', () => {
  assert.match(check(0o600, { extra: ['WYLLS_MCP_PUBLIC_PLAY=maybe'] }), /WYLLS_MCP_PUBLIC_PLAY: off, dry-run or on/);
  assert.match(check(0o600, { extra: ['WYLLS_MCP_PUBLIC_PLAY=on'] }), /WYLLS_MCP_PUBLIC_GATEWAY: with play, the gateway's PUBLIC listener on this machine/);
  assert.match(check(0o600, { extra: ['WYLLS_MCP_PUBLIC_PLAY=on', 'WYLLS_MCP_PUBLIC_GATEWAY=https://gw.example'] }), /on this machine/);
  assert.match(check(0o600, { extra: PLAY.filter(x => !x.includes('HALT')) }), /WYLLS_MCP_PUBLIC_PLAY_HALT: required with play/);
  assert.match(check(0o600, { extra: PLAY.filter(x => !x.includes('TRUST_PROXY')) }), /WYLLS_MCP_PUBLIC_TRUST_PROXY: must be 1 with play/);
  assert.match(check(0o600, { extra: [...PLAY, 'WYLLS_MCP_PUBLIC_PLAY_ANONYMOUS=1'] }), /writes without a key need WYLLS_MCP_DEVNET_OPEN_READS=1/);
  assert.match(check(0o600, { extra: PLAY }), passed('reads without a key: off; play: dry-run'));
  const full = check(0o600, { noKeys: true, extra: [...W4, ...PLAY.map(x => x.replace('dry-run', 'on')), 'WYLLS_MCP_DEVNET_OPEN_READS=1', 'WYLLS_MCP_PUBLIC_ANONYMOUS=1', 'WYLLS_MCP_PUBLIC_PLAY_ANONYMOUS=1', 'WYLLS_MCP_PUBLIC_WORLD_URL=https://world.example.invalid'] });
  assert.match(full, passed('reads without a key: on; play: on'), full);
  assert.match(check(0o600, { extra: [...PLAY, 'WYLLS_MCP_PUBLIC_EXPECT_CLUSTER=mainnet-beta'] }), /must be devnet/, 'still devnet only');
});
