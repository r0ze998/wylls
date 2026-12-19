// ⑬ devnet resident, OPERATOR-PAID (item13-devnet-residents, r0ze 2026-12-07 18:55): the KEY-FREE half — the resident's
// own daily limits, the operator's worst-case counts, its arguments, the herald pin and discovery's refusals. No key is
// made or used (addresses are fixed strings); no network. The signing half: devnet-resident.test.mjs (key tests list).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import os from 'node:os';
import path from 'node:path';
import { mkdtempSync, rmSync } from 'node:fs';
import { seasonAddresses } from '../../../permutation-server/web/frontier/faddr.mjs';
import { discoverDevnet, createBudget, worstOf, operatorDay, heraldGetJson, WORST_LAMPORTS, DEVNET_INFO_SCHEMA } from '../resident/devnet/transport.mjs';
import { parseArgs, HARD_LIMITS } from '../resident/devnet/client.mjs';

const PROGRAM = 'GGFRJr9dwzq5g4Dj4w1gN9DdSwhVz1McfUGtekiECMrr';
const SEASON_ID = '3';
const SEASON = seasonAddresses(PROGRAM, SEASON_ID).season;
const RULESET = 'e9059c9307189f337b00a4b2166b72a46e1cbbf888068ed1057067546d89de70';
const GW = 'https://devnet.example/gw';
const HERALD = 'https://devnet.example';
const WALLET = '9kXiwoRXKDA6DJc2KfatzFyPJyYTzNB6CQAduzqb9zmU';
const tmp = () => { const d = mkdtempSync(path.join(os.tmpdir(), 'ws13-devnet-')); return { d, done: () => rmSync(d, { recursive: true, force: true }) }; };
async function withFetch(fake, work) { const old = globalThis.fetch; globalThis.fetch = fake; try { return await work(); } finally { globalThis.fetch = old; } }
/** The devnet-play info and sponsor view only (discovery reads nothing else). */
function infoGateway(o = {}) {
  o = { join: true, village: true, acts: true, ...o };
  const json = (status, body) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
  return async (url, init = {}) => {
    const g = new URL(url).pathname.slice(3), body = init.body ? JSON.parse(init.body) : null;
    if (g === '/f/devnet-play/act/context' && body?.schema === DEVNET_INFO_SCHEMA) {
      return json(200, { schema: DEVNET_INFO_SCHEMA, cluster: o.cluster ?? 'devnet', program: PROGRAM, season: SEASON, season_id: SEASON_ID, ruleset_hash: RULESET, commands: ['Join', 'PlaceHome', 'Harvest'],
        join: { sponsored: o.join }, ...(o.village ? { first_village: { sponsored: true } } : {}),
        actions: o.acts ? { sponsored: true, commands: ['Harvest', 'Build', 'Train', 'Muster', 'TerritoryClaim'] } : { sponsored: false, commands: [] } });
    }
    if (g === '/f/sponsor/join') return json(200, { on: true, available: true });
    return json(404, { code: 'NotFound' });
  };
}

test('DR5 the resident\'s OWN daily limits: sends, lamports (operator worst case) and the gap; kept across a restart; the day is the operator\'s (JST)', () => {
  const w = tmp();
  try {
    let now = Date.UTC(2026, 11, 7, 10, 0, 0);
    const b = createBudget({ dir: w.d, maxSends: 3, maxLamports: WORST_LAMPORTS.Join + WORST_LAMPORTS.village + WORST_LAMPORTS.act, minGapMs: 1000, now: () => now });
    assert.equal(b.check(WORST_LAMPORTS.Join), null); b.spend(WORST_LAMPORTS.Join);
    assert.match(b.check(WORST_LAMPORTS.village).why, /gap/); now += 1000;
    b.spend(WORST_LAMPORTS.village); now += 1000;
    b.spend(WORST_LAMPORTS.act); now += 1000;
    assert.match(b.check(WORST_LAMPORTS.act).why, /3 operator-paid sends/);
    const again = createBudget({ dir: w.d, maxSends: 10, maxLamports: WORST_LAMPORTS.Join + WORST_LAMPORTS.village + WORST_LAMPORTS.act, minGapMs: 1000, now: () => now });
    assert.match(again.check(WORST_LAMPORTS.act).why, /lamports/, 'a restart keeps the day\'s count');
    now = operatorDay(now).endsAtMs;   // JST midnight
    assert.equal(again.check(WORST_LAMPORTS.act), null, 'the next operator day starts afresh');
    assert.equal(new Date(operatorDay(Date.UTC(2026, 11, 7, 14, 59)).endsAtMs).toISOString(), '2026-12-07T15:00:00.000Z');
  } finally { w.done(); }
});

test('DR8 discovery refuses a gateway whose operator does not pay the whole start, another program, or another cluster', async () => {
  for (const [opts, want] of [[{ join: false }, /Join/], [{ village: false }, /first village/], [{ acts: false }, /village acts/]]) {
    await withFetch(infoGateway(opts), async () => {
      await assert.rejects(discoverDevnet({ gateway: GW, wallet: WALLET }), e => e.code === 'DevnetNotOperatorPaid' && want.test(e.message));
    });
  }
  await withFetch(infoGateway(), async () => {
    await assert.rejects(discoverDevnet({ gateway: GW, wallet: WALLET, expect: { program: SEASON } }), e => e.code === 'DevnetGatewayWrong');
    await assert.rejects(discoverDevnet({ gateway: GW, wallet: WALLET, expect: { season: PROGRAM } }), e => e.code === 'DevnetGatewayWrong');
    const ok = await discoverDevnet({ gateway: GW, wallet: WALLET, expect: { program: PROGRAM, season: SEASON } });
    assert.deepEqual([...ok.acts], ['Harvest', 'Build', 'Train', 'Muster', 'TerritoryClaim']);
  });
  for (const cluster of ['mainnet-beta', 'testnet', 'localnet']) {
    await withFetch(infoGateway({ cluster }), async () => {
      await assert.rejects(discoverDevnet({ gateway: GW, wallet: WALLET }), e => e.code === 'DevnetGatewayWrong', cluster);
    });
  }
});

test('DR9 worstOf: the operator\'s worst-case count per order; null for what the operator does not pay', () => {
  assert.equal(worstOf({ name: 'Join' }), 2_610_960);
  assert.equal(worstOf({ name: 'PlaceHome' }), 7_162_640);
  assert.equal(worstOf({ name: 'FileTicket' }, { holding: true }), null);
  assert.equal(worstOf({ name: 'Muster' }), 10_000);
  assert.equal(worstOf({ name: 'Depart' }), null);
});

test('DR10 the client\'s arguments: https or loopback only, two different key files, its own hard ceilings', () => {
  const base = ['--gateway', GW, '--herald', HERALD, '--key', '/tmp/a.json', '--session-key', '/tmp/b.json', '--dir', '/tmp/ws13-dr10'];
  const o = parseArgs(base);
  assert.equal(o.maxSendsDay, 48); assert.equal(o.maxLamportsDay, 20_000_000); assert.equal(o.minGapMs, 20_000);
  assert.equal(parseArgs([...base.slice(0, 2), '--herald', 'http://127.0.0.1:41591/', ...base.slice(4)]).herald, 'http://127.0.0.1:41591');
  assert.throws(() => parseArgs(['--gateway', 'http://devnet.example/gw', ...base.slice(2)]), /https/);
  assert.throws(() => parseArgs([...base.slice(0, 6), '--session-key', '/tmp/a.json', ...base.slice(8)]), /two different files/);
  assert.throws(() => parseArgs([...base, '--max-sol-day', String(HARD_LIMITS.maxSolDay + 0.01)]), /at most/);
  assert.throws(() => parseArgs([...base, '--max-sends-day', '201']), /1\.\.200/);
  assert.throws(() => parseArgs([...base, '--min-gap-ms', '100']), /5000/);
});

test('DR13 the herald reads are pinned to the ONE herald base given (https or loopback): another origin or a look-alike prefix is refused', async () => {
  const calls = [];
  const get = heraldGetJson('https://devnet.example', { fetch: async u => { calls.push(u); return new Response('{"ok":1}', { status: 200 }); } });
  assert.deepEqual(await get('https://devnet.example/h/status'), { ok: 1 });
  await assert.rejects(get('https://evil.example/h/status'), /not this resident's herald/);
  await assert.rejects(get('https://devnet.example.evil/h/status'), /not this resident's herald/);
  assert.equal(calls.length, 1);
});
