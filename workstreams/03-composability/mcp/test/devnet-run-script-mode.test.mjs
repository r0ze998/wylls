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

function check(mode) {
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
      `WYLLS_MCP_PUBLIC_KEYS=${keys}`,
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
