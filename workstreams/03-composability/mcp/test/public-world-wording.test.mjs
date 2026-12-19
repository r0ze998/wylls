// (recs-res2-mcp2, Q-MCP2-10 (a), owner 2026-12-02) Seasons were abolished on 2026-11-23: the world is continuous. The
// public server keeps its tool NAMES (get_world_season, get_season_final) and its answers' fields, and its titles,
// descriptions and error texts speak of the world. Q-MCP2-3 (a): no fog on the public server — said in its texts.
import test from 'node:test';
import assert from 'node:assert/strict';
import { PUBLIC_TOOLS, PUBLIC_INSTRUCTIONS, PUBLIC_NOTICE, PublicReader, PublicError } from '../src/public-tools.mjs';
import { PUBLIC_SERVER_INFO } from '../src/public-mcp.mjs';

// (a wire name may be named, in double quotes: the answer's "season" field)
const unquoted = s => s.replace(/"[^"]*"/g, '');

test('W1 the public tool names and answer fields are as before; titles and descriptions do not speak of a season', () => {
  assert.deepEqual(PUBLIC_TOOLS.map(t => t.name), ['get_world_season', 'get_standings', 'get_nations', 'get_sieges', 'get_season_final', 'get_public_holding']);
  for (const t of PUBLIC_TOOLS) {
    assert.ok(!/season/i.test(t.title), `${t.name} title: ${t.title}`);
    assert.equal(t.annotations.title, t.title);
    assert.ok(!/season/i.test(unquoted(t.description)), `${t.name} description: ${t.description}`);
    assert.match(t.description, /fog of war is drawn by the client and hides nothing/, `${t.name}: no fog here, said`);
  }
  for (const name of ['get_world_season', 'get_standings', 'get_season_final']) assert.match(PUBLIC_TOOLS.find(t => t.name === name).description, /\bworld\b/, name);
  assert.match(PUBLIC_TOOLS.find(t => t.name === 'get_world_season').description, /"season" field/, 'the wire field is named, quoted');
  assert.match(PUBLIC_TOOLS.find(t => t.name === 'get_season_final').description, /continuous/);
  assert.ok(!/season/i.test(PUBLIC_INSTRUCTIONS));
});

test('W2 the answers keep their fields; the error texts say "world"', async () => {
  const record = { season: 7n, latestUnix: 1 };
  const herald = { pin() {}, season: async () => ({ ok: true, record, season: {} }), final: async () => ({ ok: false, code: 'NotFound', httpStatus: 404 }) };
  const r = new PublicReader({ herald });
  assert.deepEqual(await r.get_world_season(), { season: '7', record: { season: '7', latestUnix: 1 } });
  await assert.rejects(r.get_season_final(), e => e instanceof PublicError && e.code === 'NotFound' && e.message === 'the world\'s final results: not published' && e.extra.retryable === true);
  const down = new PublicReader({ herald: { pin() {}, season: async () => ({ ok: false, code: 'network' }) } });
  await assert.rejects(down.get_world_season(), e => e.code === 'HeraldUnavailable' && e.message === 'the world\'s record: the herald did not answer' && !/season/i.test(e.message));
});

// (v1-devnet-notice, owner Q-OPS-1 (a) 2026-12-19) the short test-network notice: the three facts only (a test network,
// no money value / no prizes, may stop or start over), no player-facing crypto-account words, no season; the tool
// schemas are unchanged (W1 above holds names and texts; the notice is in the instructions and serverInfo only)
test('W3 the short test-network notice: in the instructions and serverInfo.description, three facts, nothing else', () => {
  assert.equal(PUBLIC_NOTICE, 'Data from a Wylls trial world on Solana devnet, a test network: no money value, no prizes; the world may stop or start over without notice.');
  assert.ok(PUBLIC_INSTRUCTIONS.endsWith(` ${PUBLIC_NOTICE}`));
  assert.ok(PUBLIC_INSTRUCTIONS.startsWith('Wylls public world data, read-only.'), 'the instructions before it are as they were');
  assert.equal(PUBLIC_SERVER_INFO.description, PUBLIC_NOTICE);
  assert.deepEqual(Object.keys(PUBLIC_SERVER_INFO), ['name', 'title', 'version', 'description']);
  assert.match(PUBLIC_NOTICE, /test network/); assert.match(PUBLIC_NOTICE, /no money value, no prizes/); assert.match(PUBLIC_NOTICE, /stop or start over/);
  assert.doesNotMatch(PUBLIC_NOTICE, /wallet|connect|sign.?up|season|terms|privacy/i);
  for (const t of PUBLIC_TOOLS) assert.ok(!t.description.includes(PUBLIC_NOTICE), `${t.name}: the tool text is unchanged`);
});
