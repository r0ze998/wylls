// Q-MCL-2 = (a), r0ze 2026-12-05 15:32: the read-only local-play server's start-up hint names the resident's own stdio
// bridge registered in the project scope (bin/resident-connect-line.mjs), and every place that prints or quotes it says
// the same command: the server's log, scripts/play-local.sh, PLAY-LOCAL §11 (EN/JA), the external-resident README.
// Imports only bin/resident-connect-line.mjs (pure); the rest is reading source text.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { residentConnectLine, residentClaudeCommand, BRIDGE_PATH } from '../bin/resident-connect-line.mjs';

const repo = p => readFileSync(new URL(`../../../../${p}`, import.meta.url), 'utf8');
const here = p => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');
// a shell block's command as one line: `\` + newline + indentation joined by one space
const oneLine = s => s.replace(/\s*\\\n\s*/g, ' ').trim();

test('R1 the loopback line names the project-scoped bridge command, not the http transport', () => {
  for (const r of ['http://127.0.0.1:41950/mcp', 'http://localhost:41942/mcp', 'http://[::1]:41950/mcp']) {
    const line = residentConnectLine(r);
    const cmd = `claude mcp add -s project wylls -- node ${BRIDGE_PATH} --mcp ${r} --key <key file>`;
    assert.equal(residentClaudeCommand(r), cmd);
    assert.ok(line.includes(cmd), r);
    assert.ok(line.startsWith(`connect a resident to ${r} `), r);
    assert.doesNotMatch(line, /claude mcp add --transport http/);
    assert.ok(line.includes('docs/frontier/PLAY-LOCAL.md §11'));
  }
  assert.equal(BRIDGE_PATH, 'workstreams/03-composability/mcp/examples/external-resident/claude-bridge.mjs');
  readFileSync(new URL('../examples/external-resident/claude-bridge.mjs', import.meta.url)); // the named file exists
});

test('R2 a non-loopback resource gets the bare line', () => {
  assert.equal(residentConnectLine('https://tunnel.example/mcp'), 'connect a client to https://tunnel.example/mcp');
  assert.equal(residentConnectLine('http://192.168.1.5:41950/mcp'), 'connect a client to http://192.168.1.5:41950/mcp');
  assert.equal(residentConnectLine('not a url'), 'connect a client to not a url');
});

test('R3 the local-play server logs the resident line; the owner server keeps its own', () => {
  const lp = here('bin/wylls-mcp-local-play.mjs');
  assert.ok(lp.includes("import { residentConnectLine } from './resident-connect-line.mjs';"));
  assert.ok(lp.includes('log(residentConnectLine(resource));'));
  assert.ok(!lp.replaceAll('residentConnectLine', '').includes('connectLine'), 'no owner connect line here');
  assert.ok(here('bin/wylls-mcp.mjs').includes('log(connectLine(resource));'));
});

test('R4 scripts/play-local.sh prints the same command (EN and JA)', () => {
  const sh = repo('scripts/play-local.sh');
  const r = 'http://127.0.0.1:$MCP_PORT/mcp';
  assert.ok(sh.includes(residentClaudeCommand(r)), 'EN');
  assert.ok(sh.includes(residentClaudeCommand(r, '<鍵ファイル>')), 'JA');
  assert.doesNotMatch(sh, /claude mcp add --transport http/);
});

test('R5 PLAY-LOCAL §11 (EN/JA) and the external-resident README quote the same command', () => {
  for (const [file, port, key] of [['docs/frontier/PLAY-LOCAL.md', '<MCP port>', '<key file>'], ['docs/frontier/PLAY-LOCAL.ja.md', '<MCP のポート>', '<鍵ファイル>']]) {
    const blocks = [...repo(file).matchAll(/```sh\n([\s\S]*?)```/g)].map(m => oneLine(m[1])).filter(b => b.includes('claude-bridge.mjs'));
    assert.deepEqual(blocks, [residentClaudeCommand(`http://127.0.0.1:${port}/mcp`, key)], file);
  }
  assert.ok(here('examples/external-resident/README.md').includes(residentClaudeCommand('http://127.0.0.1:<port>/mcp', '<file>')));
});
