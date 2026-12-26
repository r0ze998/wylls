// (mcp-devnet, owner OK r0ze 2026-12-07 18:55: public MCP for DEVNET, item ③) The world pin of the public server:
// WYLLS_MCP_PUBLIC_EXPECT_PROGRAM / _CLUSTER / _WORLD. The server starts only when the herald's world record matches,
// and every tool answers WrongWorld while it does not (a herald swapped under a running server). Also: the public tool
// set stays read-only (no write tool on a devnet server). No network: a fake herald stands in for /h/season.
import test from 'node:test';
import assert from 'node:assert/strict';
import { PublicReader, PUBLIC_TOOLS } from '../src/public-tools.mjs';
import { checkWorldPin } from '../src/public-world.mjs';
import { publicSettings } from '../bin/public-settings.mjs';

const W3 = 'GGFRJr9dwzq5g4Dj4w1gN9DdSwhVz1McfUGtekiECMrr';
const OTHER = '9xQeWvG816bUx9EPjHmaT23yvVM2ZWbrrpZb9PusVFin';
const rec = (over = {}) => ({ programId: W3, cluster: 'devnet', season: 3n, seasonAddress: OTHER, ...over });
// a fake herald client: season() answers whatever `state.record` holds; pin() is a no-op
const fakeHerald = state => ({ season: async () => (state.down ? { ok: false, code: 'network' } : { ok: true, record: state.record }), pin: () => {}, standings: async () => ({ ok: true, standings: [] }) });
const BASE = { WYLLS_MCP_PUBLIC_HERALD: 'http://127.0.0.1:41140', WYLLS_MCP_PUBLIC_ANONYMOUS: '1' };

test('settings: the three pins parse; unset = not pinned; bad values are refused naming the setting, never echoing it', () => {
  assert.equal(publicSettings(BASE).expect, null);
  assert.deepEqual(publicSettings({ ...BASE, WYLLS_MCP_PUBLIC_EXPECT_PROGRAM: W3, WYLLS_MCP_PUBLIC_EXPECT_CLUSTER: 'devnet', WYLLS_MCP_PUBLIC_EXPECT_WORLD: '3' }).expect, { programId: W3, cluster: 'devnet', season: '3' });
  assert.deepEqual(publicSettings({ ...BASE, WYLLS_MCP_PUBLIC_EXPECT_CLUSTER: 'devnet' }).expect, { cluster: 'devnet' });
  for (const [k, v] of [['WYLLS_MCP_PUBLIC_EXPECT_PROGRAM', 'not-base58-0OIl'], ['WYLLS_MCP_PUBLIC_EXPECT_PROGRAM', 'abc'], ['WYLLS_MCP_PUBLIC_EXPECT_CLUSTER', 'Devnet'], ['WYLLS_MCP_PUBLIC_EXPECT_CLUSTER', 'a b'], ['WYLLS_MCP_PUBLIC_EXPECT_WORLD', '-1'], ['WYLLS_MCP_PUBLIC_EXPECT_WORLD', '3x']]) {
    const s = publicSettings({ ...BASE, [k]: v });
    assert.ok(s.error?.startsWith(`${k}:`), `${k}=${v}`);
    assert.ok(!s.error.includes(v), 'the value is not echoed');
  }
});

test('mismatch names the differing fields only; nothing pinned → []', () => {
  assert.deepEqual(PublicReader.mismatch(rec(), null), []);
  assert.deepEqual(PublicReader.mismatch(rec(), { programId: W3, cluster: 'devnet', season: '3' }), []);
  assert.deepEqual(PublicReader.mismatch(rec({ cluster: 'mainnet-beta' }), { programId: W3, cluster: 'devnet' }), ['cluster']);
  assert.deepEqual(PublicReader.mismatch(rec({ programId: OTHER, season: 4n }), { programId: W3, cluster: 'devnet', season: '3' }), ['programId', 'season']);
  assert.deepEqual(PublicReader.mismatch({}, { cluster: 'devnet' }), ['cluster'], 'a record without the field does not match');
});

test('start check: the pinned world → ok; another program / cluster / world, a herald down or hanging → not starting', async () => {
  const expect = { programId: W3, cluster: 'devnet', season: '3' };
  const ok = await checkWorldPin({ reader: new PublicReader({ herald: fakeHerald({ record: rec() }), expect }) });
  assert.deepEqual(ok, { ok: true, world: { programId: W3, cluster: 'devnet', season: '3' } });
  for (const over of [{ programId: OTHER }, { cluster: 'localnet' }, { cluster: 'mainnet-beta' }, { season: 4n }]) {
    const r = await checkWorldPin({ reader: new PublicReader({ herald: fakeHerald({ record: rec(over) }), expect }) });
    assert.equal(r.ok, false, JSON.stringify(Object.keys(over)));
    assert.match(r.error, /^WYLLS_MCP_PUBLIC_EXPECT_\*: the herald serves another world/);
    assert.ok(!r.error.includes(OTHER) && !r.error.includes('mainnet'), 'names fields, never values');
  }
  const down = await checkWorldPin({ reader: new PublicReader({ herald: fakeHerald({ down: true }), expect }) });
  assert.equal(down.ok, false); assert.match(down.error, /could not be read \(HeraldUnavailable\)/);
  const hang = await checkWorldPin({ reader: { pin: () => new Promise(() => {}) }, timeoutMs: 30 });
  assert.equal(hang.ok, false); assert.match(hang.error, /did not answer/);
});

test('a running pinned reader: a swapped herald → every tool answers WrongWorld (not cached), back to the pinned world → served again', async () => {
  let t = 0;
  const state = { record: rec() };
  const r = new PublicReader({ herald: fakeHerald(state), expect: { programId: W3, cluster: 'devnet' }, now: () => t, seasonTtlMs: 10 });
  assert.equal((await r.get_world_season()).season, '3');
  state.record = rec({ programId: OTHER });
  assert.equal((await r.get_world_season()).season, '3', 'inside the TTL the pinned read is reused');
  t = 20;
  await assert.rejects(() => r.get_world_season(), e => e.code === 'WrongWorld' && e.extra.retryable === false && /programId differ/.test(e.message));
  await assert.rejects(() => r.get_standings(), e => e.code === 'WrongWorld', 'every tool, not only the record');
  assert.equal(r.season, null, 'the refused record is not kept');
  state.record = rec();
  assert.deepEqual(await r.get_standings(), { standings: [] });
});

test('an unpinned reader serves any world, as before', async () => {
  const r = new PublicReader({ herald: fakeHerald({ record: rec({ cluster: 'localnet', programId: OTHER }) }) });
  assert.equal(r.expect, null);
  assert.equal((await r.get_world_season()).record.cluster, 'localnet');
  assert.equal(new PublicReader({ herald: fakeHerald({ record: rec() }), expect: {} }).expect, null, 'an empty pin is no pin');
});

test('the devnet surface is read-only: every public tool is a read (readOnlyHint, not destructive), and none acts', () => {
  assert.deepEqual(PUBLIC_TOOLS.map(t => t.name).sort(), ['get_nations', 'get_public_holding', 'get_season_final', 'get_sieges', 'get_standings', 'get_world_season']);
  for (const t of PUBLIC_TOOLS) {
    assert.equal(t.annotations?.readOnlyHint, true, t.name);
    assert.equal(t.annotations?.destructiveHint, false, t.name);
    assert.deepEqual(t.scopes, ['wylls.public'], t.name);
  }
});
