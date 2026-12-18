// test-gaps-61 (2026-12-09): the operator-paid paths stay INERT without their flags (item25-1 #554, item25-actions
// #561, fix-relay-403 #563, item13-devnet #570). The relay's own sponsor tests (frontier-join-sponsor-relay,
// frontier-relay-sponsor-cap) are KEY tests (scripts/ci/node-key-tests.txt), so CI's key-free jobs never ran them, and
// these breaks passed every CI list:
//   - withJoinSponsor without a book: the public devnet listener paid for Joins again (the 403 SponsorJoinOff dropped);
//   - FRONTIER_SPONSOR_JOIN=0 (any non-empty value) turned the operator's Join sponsoring ON;
//   - --sponsor-acts alone (no --sponsor-join) made a book; sponsorOf paid act fees without --sponsor-acts;
//   - GET /f/sponsor/join said {on: true} with no book.
// Key-free: plain config objects, fake ctx/req objects and a `run` that records whether it was called — no listener,
// no RPC, no key, no transaction is built or signed.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadFrontierConfig, checkFrontierConfig, FRONTIER_DEFAULTS } from '../src/frontier/config.mjs';
import { sponsorJoinLimits, sponsorJoinConfigProblems } from '../src/frontier/join-sponsor.mjs';
import { sponsorOf } from '../src/frontier/app.mjs';
import { withJoinSponsor, withActSponsor, refusePublicRelayOutsideCap, relayRoutes } from '../src/frontier/routes/relay.mjs';
import { createDevnetPlayAct, DEVNET_ACT_INFO_SCHEMA, DEVNET_SPONSORED_ACT_CONTEXT_SCHEMA } from '../src/frontier/devnet-play-act.mjs';

const W1 = '11111111111111111111111111111112';
const PIN = ['--program', W1, '--season', '7'];

test('config: every sponsor switch is OFF by default, and only the exact value "1" in the environment turns one on', () => {
  assert.equal(FRONTIER_DEFAULTS.sponsorJoin, false);
  assert.equal(FRONTIER_DEFAULTS.sponsorActs, false);
  const plain = loadFrontierConfig(PIN, {});
  assert.equal(plain.sponsorJoin, false); assert.equal(plain.sponsorActs, false); assert.equal(plain.sponsorJoinRequireGuest, false);
  for (const v of ['0', 'false', 'no', 'off', 'true', 'yes', ' 1', '']) {
    assert.equal(loadFrontierConfig(PIN, { FRONTIER_SPONSOR_JOIN: v }).sponsorJoin, false, `FRONTIER_SPONSOR_JOIN=${JSON.stringify(v)}`);
    assert.equal(loadFrontierConfig(PIN, { FRONTIER_SPONSOR_ACTS: v }).sponsorActs, false, `FRONTIER_SPONSOR_ACTS=${JSON.stringify(v)}`);
  }
  assert.equal(loadFrontierConfig(PIN, { FRONTIER_SPONSOR_JOIN: '1' }).sponsorJoin, true);
  assert.equal(loadFrontierConfig([...PIN, '--sponsor-acts', '--sponsor-join'], {}).sponsorActs, true);
});

test('config: --sponsor-acts without --sponsor-join is refused by the checker and makes NO book (no act is paid)', () => {
  const acts = { cluster: 'devnet', sponsorActs: true };
  assert.ok(sponsorJoinConfigProblems(acts).some(p => /--sponsor-acts needs --sponsor-join/.test(p)));
  assert.ok(checkFrontierConfig({ ...loadFrontierConfig(PIN, {}), cluster: 'devnet', sponsorActs: true }).some(p => /--sponsor-acts needs --sponsor-join/.test(p)), 'checkFrontierConfig runs the sponsor checks');
  assert.equal(sponsorJoinLimits(acts), null, 'no --sponsor-join: no book, whatever else is set');
  assert.equal(sponsorJoinLimits({ cluster: 'localnet', sponsorActs: true }), null);
  assert.equal(sponsorJoinLimits({ cluster: 'devnet' }), null);
  // with --sponsor-join alone the book has no acts part
  assert.equal(sponsorJoinLimits({ cluster: 'localnet', sponsorJoin: true }).acts, undefined);
});

test('sponsorOf: no fee-paid act without --sponsor-acts, even when a book with acts and a pool are there', () => {
  const pool = { draw: () => ({ publicKey: { toBase58: () => W1 } }), has: () => true, keypair: () => null };
  const bookActs = { limits: { acts: { dailyCount: 1 } } };
  assert.equal(sponsorOf({ sponsorActs: false }, bookActs, pool), null);
  assert.equal(sponsorOf({}, bookActs, pool), null);
  assert.equal(sponsorOf({ sponsorActs: true }, { limits: {} }, pool), null, 'a book without acts');
  assert.equal(sponsorOf({ sponsorActs: true }, null, pool), null);
  assert.equal(sponsorOf({ sponsorActs: true }, bookActs, null), null);
  assert.ok(sponsorOf({ sponsorActs: true }, bookActs, pool), 'all three: the sponsor');
});

/** `run` that records its call (the sponsored send itself). */
const recorder = () => { const calls = []; return { calls, run: async hooks => { calls.push(hooks); return 'sent'; } }; };
const refused = (code, status = 403) => e => e?.status === status && e?.code === code;

test('withJoinSponsor without a book: the public listener of a live cluster pays for NO Join (403 SponsorJoinOff); localnet and the operator listener as before', async () => {
  for (const cluster of ['devnet', 'mainnet-beta', 'testnet']) {
    const r = recorder();
    await assert.rejects(withJoinSponsor({ cfg: { cluster }, joinSponsor: null }, { surface: 'public', ip: '203.0.113.9' }, { b: {}, tx: null, shape: {}, season: null }, r.run), refused('SponsorJoinOff'), cluster);
    assert.equal(r.calls.length, 0, `${cluster}: nothing sent`);
  }
  for (const [cluster, surface] of [['localnet', 'public'], ['devnet', 'operator']]) {
    const r = recorder();
    assert.equal(await withJoinSponsor({ cfg: { cluster }, joinSponsor: null }, { surface }, { b: {}, tx: null, shape: {}, season: null }, r.run), 'sent');
    assert.deepEqual(r.calls, [{}], `${cluster}/${surface}: as before, no book hooks`);
  }
});

test('withActSponsor without --sponsor-acts: the public listener of a live cluster pays no act fee (403 SponsorActOff); localnet and the operator listener as before', async () => {
  for (const joinSponsor of [null, { limits: {} }, { limits: { acts: null } }]) {
    const r = recorder();
    await assert.rejects(withActSponsor({ cfg: { cluster: 'devnet' }, joinSponsor }, { surface: 'public', ip: '203.0.113.9' }, { tx: null, shape: {} }, r.run), refused('SponsorActOff'), JSON.stringify(joinSponsor));
    assert.equal(r.calls.length, 0);
  }
  for (const [cluster, surface] of [['localnet', 'public'], ['devnet', 'operator']]) {
    const r = recorder();
    assert.equal(await withActSponsor({ cfg: { cluster }, joinSponsor: null }, { surface }, { tx: null, shape: {} }, r.run), 'sent');
    assert.deepEqual(r.calls, [{}]);
  }
});

test('refusePublicRelayOutsideCap: only --sponsor-join without --sponsor-acts on a live public listener refuses (fix-relay-403)', () => {
  const at = (cfg, surface = 'public') => () => refusePublicRelayOutsideCap({ cfg }, { surface });
  assert.throws(at({ cluster: 'devnet', sponsorJoin: true }), refused('SponsorActOff'));
  assert.throws(at({ cluster: 'devnet', sponsorJoin: true, sponsorActs: false }), refused('SponsorActOff'));
  for (const [cfg, surface] of [[{ cluster: 'localnet', sponsorJoin: true }, 'public'], [{ cluster: 'devnet', sponsorJoin: true }, 'operator'],
    [{ cluster: 'devnet' }, 'public'], [{ cluster: 'devnet', sponsorJoin: true, sponsorActs: true }, 'public'], [{ cluster: 'devnet', sponsorJoin: 'yes' }, 'public']]) {
    assert.doesNotThrow(at(cfg, surface), JSON.stringify([cfg, surface]));
  }
});

test('GET /f/sponsor/join without a book says {on: false} and nothing else', async () => {
  assert.deepEqual(await relayRoutes['GET /f/sponsor/join']({ joinSponsor: null }, {}), { body: { on: false } });
});

test('devnet play without the flags: the info says Join and acts are wallet-paid, and the sponsored routes answer 403 SponsorActOff', async () => {
  const cfg = { cluster: 'devnet', rpc: 'https://rpc.devnet.example', programId: W1, seasonId: '1', devnetPlay: true, devnetPlayRulesetHash: '01'.repeat(32) };
  let asked = 0;
  const flow = createDevnetPlayAct({ cfg, rpc: async () => { asked++; return { error: { code: -1 } }; } });
  const info = await flow.context({ schema: DEVNET_ACT_INFO_SCHEMA });
  assert.deepEqual(info.join, { sponsored: false, route: 'act' });
  assert.deepEqual(info.actions, { sponsored: false, route: 'act', commands: [] });
  for (const v of [undefined, false, 'true', 1]) assert.deepEqual(createDevnetPlayAct({ cfg: { ...cfg, sponsorJoin: v } }).info().join, { sponsored: false, route: 'act' }, `sponsorJoin ${v}`);
  await assert.rejects(flow.context({ schema: DEVNET_SPONSORED_ACT_CONTEXT_SCHEMA, wallet: W1 }), refused('SponsorActOff'));
  await assert.rejects(flow.sponsoredSubmit({ schema: 'x', wallet: W1, name: 'Harvest', subject: {}, fields: {}, transaction_b64: '' }), refused('SponsorActOff'));
  assert.equal(asked, 0, 'no RPC read before the refusal');
});
