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

/** Our own name with a dot that is no host: a file (none of these endings is an internet ending), the repository, an OAuth scope, a schema id. */
const NOT_A_HOST = /\.(mjs|js|jsonl?|env|log|conf|service|plist|git)$|^wylls\.(read|caravan|mock|public|ws03\.receipt)$/i;
/** The hosts a text names: in a URL of any scheme, or (for our own name) also without one, whatever its ending. */
export function hostsOf(text) {
  const out = [];
  for (const m of text.matchAll(/\b[a-z][a-z0-9+.-]*:\/\/(\[[0-9a-f:]+\]|[^\s/"'`)\]|,;:?#\\]+)/gi)) out.push(m[1].replace(/^[^@]*@/, ''));
  for (const m of text.matchAll(/\b(?:[a-z0-9-]+\.)*[a-z0-9-]*wylls[a-z0-9-]*(?:\.[a-z0-9-]+)*\.[a-z]{2,}\b/gi)) if (!NOT_A_HOST.test(m[0])) out.push(m[0]);
  return out.map(h => h.toLowerCase().replace(/[.*_]+$/, ''));
}
const owned = h => h === '' || privateAddress(h) || reserved(h) || placeholder(h) || KNOWN.has(h);

test('H1 the check itself: a planned Wylls host is found with and without a scheme; safe forms pass', () => {
  // (the names are put together here so that this file does not hold one either)
  const planned = tld => ['mcp', 'wylls', tld].join('.');
  for (const bad of [`claude mcp add wylls https://${planned('xyz')}/public/mcp`, `the planned host is ${planned('com')}.`, `"url":"https://${planned('gg')}"`, `https://${['some-host', 'trycloudflare', 'com'].join('.')}/x`,
    `  - hostname: ${planned('co')}`, `connect to ${['mcp-wylls', 'com'].join('.')} now`, `wss://${['live', 'some-host', 'co'].join('.')}/public/mcp`]) {
    assert.ok(hostsOf(bad).some(h => !owned(h)), bad);
  }
  for (const good of ['http://127.0.0.1:41961/public/mcp', 'http://[::1]:1/', 'https://mcp.example.invalid', 'https://<mcp host>/public/mcp', 'claude mcp add wylls <MCP_URL>', 'the scope wylls.public',
    'https://github.com/r0ze998/wylls', 'https://world4.example/gw', 'http://localhost:1', 'https://x',
    'node bin/wylls-mcp-play.mjs --server <MCP_URL>', 'git clone https://github.com/r0ze998/wylls.git', '"schema":"wylls.ws03.receipt"', 'https://wylls-mcp-play.invalid/gw', 'systemctl status wylls-mcp.service']) {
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

test('H4 the world\'s address is given in the form where the world itself answers: `world.` only sends visitors on, and nothing here follows a redirect', () => {
  const bad = files().flatMap(f => readFileSync(path.join(root, f), 'utf8').split('\n').flatMap((line, i) => (hostsOf(line).some(h => h.startsWith('world.')) ? [`${f}:${i + 1} ${line.trim().slice(0, 100)}`] : [])));
  // (the one that a test world has for just that)
  assert.deepEqual(bad.map(x => x.split(' ')[0].split('/').at(-1).split(':')[0]), ['march-world.mjs'], bad.join('\n'));
});

test('H3 the connect sections say that there is no public address yet; once KNOWN holds one they must not', () => {
  const published = [...KNOWN].some(h => h.includes('wylls'));
  for (const [f, words] of [['workstreams/03-composability/mcp/README.md', 'There is no public address yet'], ['docs/wylls-mcp/QUICKSTART.md', 'There is no public address yet'], ['docs/wylls-mcp/QUICKSTART.ja.md', '公開アドレスはまだありません']]) {
    assert.equal(readFileSync(path.join(root, f), 'utf8').includes(words), !published, `${f}: "${words}"`);
  }
});
