// The documents, templates and programs a person copies from name no host that somebody else could own.
//
// (2026-12-25) README.md gave ready-to-paste connect commands for a host name that was planned, not owned. An MCP client
// believes the tool texts and answers of the server it connects to, so a copied command must never lead to a name that
// a stranger can register. A host in these files must therefore be one of
//   - this machine or a private network address;
//   - a name that nobody can register: RFC 2606 / RFC 6761 (.example, .test, .invalid, .localhost, example.com/net/org),
//     or a single label ("http://u");
//   - a placeholder (<host>, <MCP_URL>, $URL, CHANGE-ME…);
//   - a site of somebody else that the text links to (KNOWN below).
// When the operator owns a public address, add it to KNOWN in the same change that writes it into a document.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const root = fileURLToPath(new URL('../../../../', import.meta.url));
/** Third-party sites these files link to or name (each exists and belongs to its own project). */
const KNOWN = new Set(['github.com', 'chatgpt.com', 'claude.ai', 'platform.claude.com', 'openai.com', 'developers.openai.com']);
const TEXT = /\.(md|mjs|js|sh|json|example|ya?ml)$/;

function files() {
  const walk = dir => readdirSync(path.join(root, dir), { withFileTypes: true }).flatMap(e => {
    const f = `${dir}/${e.name}`;
    if (e.isDirectory()) return ['node_modules', 'test'].includes(e.name) ? [] : walk(f);
    return TEXT.test(e.name) && e.name !== 'package-lock.json' ? [f] : []; // (the lock file: npm's registry only)
  });
  return ['docs/wylls-mcp/QUICKSTART.md', 'docs/wylls-mcp/QUICKSTART.ja.md', ...walk('workstreams/03-composability/mcp'), ...walk('examples/external-ai-starter-bot')];
}

const privateAddress = h => /^(127\.|10\.|192\.168\.|0\.0\.0\.0$)/.test(h) || h === '[::1]';
const reserved = h => !h.includes('.') || /\.(example|test|invalid|localhost)$/.test(h) || /(^|\.)example\.(com|net|org)$/.test(h);
const placeholder = h => /[<>${}*…]|CHANGE-ME/i.test(h);

/** The hosts a text names: in a URL, or (for our own name) also without a scheme. `wylls.read` and the like are scopes. */
export function hostsOf(text) {
  const out = [];
  for (const m of text.matchAll(/\bhttps?:\/\/(\[[0-9a-f:]+\]|[^\s/"'`)\]|,;:?#\\]+)/gi)) out.push(m[1].replace(/^[^@]*@/, ''));
  for (const m of text.matchAll(/\b(?:[a-z0-9-]+\.)*wylls\.(?:xyz|com|net|org|io|gg|app|dev|games?|world|fun|land|space|online|site|live|play|ai|jp)\b/gi)) out.push(m[0]);
  return out.map(h => h.toLowerCase().replace(/[.*_]+$/, ''));
}
const owned = h => h === '' || privateAddress(h) || reserved(h) || placeholder(h) || KNOWN.has(h);

test('H1 the check itself: a planned Wylls host is found with and without a scheme; safe forms pass', () => {
  // (the names are put together here so that this file does not hold one either)
  const planned = tld => ['mcp', 'wylls', tld].join('.');
  for (const bad of [`claude mcp add wylls https://${planned('xyz')}/public/mcp`, `the planned host is ${planned('com')}.`, `"url":"https://${planned('gg')}"`, `https://${['some-host', 'trycloudflare', 'com'].join('.')}/x`]) {
    assert.ok(hostsOf(bad).some(h => !owned(h)), bad);
  }
  for (const good of ['http://127.0.0.1:41961/public/mcp', 'http://[::1]:1/', 'https://mcp.example.invalid', 'https://<mcp host>/public/mcp', 'claude mcp add wylls <MCP_URL>', 'the scope wylls.public',
    'https://github.com/r0ze998/wylls', 'https://world.example/gw', 'http://localhost:1', 'https://x']) {
    assert.deepEqual(hostsOf(good).filter(h => !owned(h)), [], good);
  }
});

test('H2 no document, template or program of the public MCP names a host that somebody else could own', () => {
  const all = files();
  assert.ok(all.length > 60, `only ${all.length} files were read`);
  const found = [];
  for (const f of all) readFileSync(path.join(root, f), 'utf8').split('\n').forEach((line, i) => {
    for (const h of hostsOf(line)) if (!owned(h)) found.push(`${f}:${i + 1} ${h}`);
  });
  assert.deepEqual([...new Set(found)], []);
});

test('H3 the connect sections say that there is no public address yet, until KNOWN holds one', () => {
  for (const [f, words] of [['workstreams/03-composability/mcp/README.md', 'There is no public address yet'], ['docs/wylls-mcp/QUICKSTART.md', 'There is no public address yet'], ['docs/wylls-mcp/QUICKSTART.ja.md', '公開アドレスはまだありません']]) {
    assert.ok(readFileSync(path.join(root, f), 'utf8').includes(words), `${f}: "${words}"`);
  }
});
