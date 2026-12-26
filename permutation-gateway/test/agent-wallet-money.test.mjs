// The agent wallet's money (docs/agent-wallet/DESIGN.md §4, §6): priced
// actions held, settled and released by the chain's answer; the budget, the
// daily limit and the balance under 20 concurrent requests; a stop or a new
// policy right before the send; a send that throws; withdrawals (partial,
// full with the auto-stop, racing a reserved hold, uncertain and reconciled);
// metered model calls; recovery after a restart; and that no secret reaches
// a view, the state file or the log. The books balance after every step.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readdirSync, rmSync, statSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { Keypair, PublicKey } from '@solana/web3.js';
import { decodeTokenAccount, ata, TOKEN_PROGRAM } from '../client/src/frontier/prize.mjs';
import { ERR } from '../src/frontier/agent/contract.mjs';
import { AgentKeyring } from '../src/frontier/agent/keyring.mjs';
import { actionRequest, call, createAgent, delegate, deposit, fakeChain, MINT, ownerCommand, policy, relay, sound } from './agent-wallet-fixtures.mjs';
import { tokenAccountData } from './gateway-fixtures.mjs';

const IP = '127.0.0.1';
const post = (r, path, body) => call(r.public, 'POST', path, { body, ip: IP });
const slow = (f, ms = 5) => async (...a) => { await new Promise(res => setTimeout(res, ms)); return f(...a); };

/** An agent in auto mode, delegated on chain, with `balance` deposited. */
async function ready(r, { balance = 100_000n, policy: p = policy(['economy'], '1000000', '1000000') } = {}) {
  const owner = Keypair.generate();
  const o = owner.publicKey.toBase58();
  const made = await createAgent(r, owner, { policy: p });
  if (balance > 0n) await deposit(r, o, made.agentId, balance);
  delegate(r, o, made.agentKey);
  const m = await post(r, '/f/agent/command', ownerCommand(owner, 'mode', { agentId: made.agentId, params: { mode: 'auto' } }));
  assert.equal(m.status, 200, JSON.stringify(m.json));
  return { owner, o, ...made, act: (over = {}) => r.gateway.submit(actionRequest(made.agentId, over), { capability: made.capability }) };
}

test('a priced action is held before the send, settled when the transaction lands, released when it fails; balance, budget and daily limit refuse without sending', async () => {
  const r = relay({ prices: { inference: '10000', game: { Harvest: '5000', Train: '7000' } } });
  const a = await ready(r, { balance: 0n, policy: policy(['economy'], '12000', '12000') });
  // No balance: refused, nothing held, nothing sent.
  const broke = await a.act({ key: 'b1' });
  assert.equal(broke.error.code, ERR.INSUFFICIENT_BALANCE);
  assert.deepEqual([broke.error.available, broke.error.needed], ['0', '5000']);
  assert.equal(r.chain.sent.length, 0);
  await deposit(r, a.o, a.agentId, 100_000n);
  // Sent: 5,000 reserved until the chain answers.
  const one = await a.act({ key: 'h1' });
  assert.equal(one.status, 'sent', JSON.stringify(one));
  assert.deepEqual(one.charges, [{ category: 'game', amount: '5000', state: 'reserved' }]);
  assert.deepEqual([one.balance.available, one.balance.reserved, one.balance.spent.game], ['95000', '5000', '0']);
  sound(r);
  const rec = await r.gateway.reconcile();
  assert.equal(rec.settled, 1);
  assert.deepEqual(r.gateway.view(a.agentId).balance, { available: '95000', reserved: '0', unresolved: '0', pendingWithdraw: '0', withdrawn: '0', deposited: '100000', spent: { inference: '0', network: '0', game: '5000' } });
  assert.ok(r.gateway.view(a.agentId).history.some(h => h.type === 'spend' && h.category === 'game' && h.amount === '5000' && h.key === 'h1'));
  // A failed transaction gives the hold back.
  const two = await a.act({ key: 'h2', name: 'Train', fields: { unit: 1, n: 1 } });
  assert.equal(two.status, 'sent');
  r.chain.statuses.set(two.signature, { slot: 79, err: { InstructionError: [3, { Custom: 24 }] }, confirmationStatus: 'finalized' });
  assert.equal((await r.gateway.reconcile()).released, 1);
  assert.equal(r.gateway.view(a.agentId).balance.available, '95000');
  // The budget (12,000 over the agent's life): 5,000 spent; 7,000 more fits, 5,000 after that does not.
  const three = await a.act({ key: 'h3', name: 'Train', fields: { unit: 1, n: 1 } });
  assert.equal(three.status, 'sent');
  const over = await a.act({ key: 'h4' });
  assert.equal(over.error.code, ERR.BUDGET_EXCEEDED);
  assert.deepEqual([over.error.budget, over.error.used], ['12000', '12000']);
  assert.equal(r.chain.sent.length, 3);
  await r.gateway.reconcile();
  // A bigger budget but a daily limit of 9,000: today's 12,000 is already past it; the next UTC day has room.
  await post(r, '/f/agent/command', ownerCommand(a.owner, 'policy', { agentId: a.agentId, params: { policy: policy(['economy'], '1000000', '9000') } }));
  const day = await a.act({ key: 'h5', policyVersion: 2 });
  assert.equal(day.error.code, ERR.DAILY_LIMIT);
  assert.deepEqual([day.error.perDay, day.error.today], ['9000', '12000']);
  r.gateway.ledger.now = () => Date.now() + 86_400_000;
  const next = await a.act({ key: 'h6', policyVersion: 2 });
  assert.equal(next.status, 'sent', JSON.stringify(next));
  sound(r);
});

// Since 839ae530 (one send lane per Citizen, workstream 04 AUTH-ROUTES B1) the 20 requests of one owner's agent do not
// reach the relay together: each runs gate -> hold -> build -> send when its turn comes, in arrival order. So the relay's
// "one write while finality is pending" refusal (RelayPending) is never met here, and the balance alone decides.
test('20 concurrent priced requests over a balance for 10: the Citizen lane sends 10 in arrival order, refuses 10, and the books balance', async () => {
  const chain = fakeChain();
  chain.getAccountInfo = slow(chain.getAccountInfo);
  chain.getBalance = slow(chain.getBalance);
  const r = relay({ chain, prices: { game: { Harvest: '1000' } }, poolSize: 1 });
  const a = await ready(r, { balance: 10_000n });
  const results = await Promise.all(Array.from({ length: 20 }, (_, i) => a.act({ key: `c${i}` })));
  const sent = results.filter(x => x.status === 'sent');
  const refused = results.filter(x => x.status === 'refused');
  assert.equal(sent.length, 10, JSON.stringify(results.map(x => [x.status, x.error?.code])));
  assert.equal(refused.length, 10);
  assert.ok(results.slice(0, 10).every(x => x.status === 'sent'), 'the lane serves in arrival order: the first 10 asked are the 10 sent');
  assert.equal(refused.filter(x => x.error.code === 'RelayPending').length, 0, 'the lane sends one at a time, so the relay never sees a concurrent write of this Citizen');
  assert.equal(refused.filter(x => x.error.code === ERR.INSUFFICIENT_BALANCE).length, 10, 'holds cannot overdraw the balance: the 11th and later find nothing left');
  assert.equal(r.gateway.lanes.waiting(`citizen-of:${a.owner}`), 0, 'the lane is empty again');
  assert.equal(r.chain.sent.length, 10);
  assert.equal(new Set(sent.map(x => x.signature)).size, 10, 'ten distinct transactions');
  assert.deepEqual([r.gateway.view(a.agentId).balance.available, r.gateway.view(a.agentId).balance.reserved], ['0', '10000']);
  sound(r);
  assert.equal((await r.gateway.reconcile()).settled, 10);
  assert.equal(r.gateway.view(a.agentId).balance.spent.game, '10000');
  // The same 20 keys again: every answer is the recorded one, nothing new is sent.
  const again = await Promise.all(Array.from({ length: 20 }, (_, i) => a.act({ key: `c${i}` })));
  assert.ok(again.every(x => x.replayed === true));
  assert.equal(r.chain.sent.length, 10);
  // Concurrent repeats of one new key share one send.
  await deposit(r, a.o, a.agentId, 1_000n);
  const same = await Promise.all([0, 1, 2].map(() => a.act({ key: 'shared' })));
  assert.equal(r.chain.sent.length, 11);
  assert.equal(same.filter(x => x.status === 'sent').length, 3);
  assert.equal(same.filter(x => x.replayed).length, 2);
  sound(r);
});

test('a stop or a new policy while the action is being prepared refuses it right before the send: nothing sent, nothing charged, the quota given back', async () => {
  for (const [what, change, code] of [['manual', (r, a) => r.gateway.setMode(a.agentId, a.o, 'manual'), ERR.AGENT_STOPPED], ['policy', (r, a) => r.gateway.setPolicy(a.agentId, a.o, policy(['economy'])), ERR.STALE_POLICY]]) {
    const chain = fakeChain();
    chain.getBalance = slow(chain.getBalance, 10);
    const r = relay({ chain, prices: { game: { Harvest: '1000' } }, poolSize: 1 });
    const a = await ready(r, { balance: 5_000n });
    const pending = a.act({ key: 's1' });
    await new Promise(res => setTimeout(res, 3));
    assert.equal(r.gateway.view(a.agentId).balance.reserved, '1000', 'held while in flight');
    change(r, a);
    const res = await pending;
    assert.equal(res.status, 'refused', what);
    assert.equal(res.error.code, code, what);
    assert.equal(r.chain.sent.length, 0, what);
    assert.deepEqual([r.gateway.view(a.agentId).balance.available, r.gateway.view(a.agentId).balance.reserved], ['5000', '0'], what);
    const q = r.store.state.quota?.[`citizen:${r.ctx.addresses.citizen(a.o)}`];
    assert.ok(!q || q.left === 40, `quota given back (${what}): ${JSON.stringify(q)}`);
    assert.ok(!r.ctx.relayed.seen.size, 'the replay key is released');
    sound(r);
  }
});

test('a send that throws after signing leaves the hold to the chain\'s answer: expired gives it back, landed spends it; a free action has nothing to keep', async () => {
  const chain = fakeChain();
  chain.sendRawTransaction = async () => { throw new Error('node down'); };
  const r = relay({ chain, prices: { game: { Harvest: '1000' } }, poolSize: 1 });
  const a = await ready(r, { balance: 5_000n });
  const res = await a.act({ key: 'f1' });
  assert.equal(res.status, 'failed');
  assert.equal(res.error.code, 'RelayOutcomeUnknown');
  assert.deepEqual(res.charges, [{ category: 'game', amount: '1000', state: 'reserved' }]);
  const hold = Object.values(r.gateway.ledger.get(a.agentId).holds)[0];
  assert.equal(hold.state, 'sending');
  assert.equal(hold.lastValidBlockHeight, 150);
  assert.equal(r.gateway.view(a.agentId).balance.reserved, '1000');
  // Not expired yet: still pending. Past the last valid height with no status, on a node that cannot show its
  // history covers the send: undecided (kept reserved, the operator told), never guessed. Once the node shows
  // history from before the send (and still has no such transaction): expired, released.
  assert.equal((await r.gateway.reconcile()).pending, 1);
  chain.height = 151;
  assert.equal((await r.gateway.reconcile()).undecided, 1);
  assert.equal(Object.values(r.gateway.ledger.get(a.agentId).holds).filter(h => h.state === 'sending').length, 1, 'still reserved');
  // Without history coverage, neither reconcile nor the relay can prove expiry: relay stays paused (RelayPending).
  const blocked = await a.act({ key: 'blocked-no-history' });
  assert.equal(blocked.error.code, 'RelayPending');
  assert.equal(chain.sent.length, 0);
  // Once the node proves history covers slotFloor and has no such tx, reconcile releases the hold and the relay
  // reuses agent/fate.mjs (Q-RPB-2 ★(a)) to mark the dropped attempt expired and unblock the next write.
  chain.getFirstAvailableBlock = async () => 0;
  assert.equal((await r.gateway.reconcile()).released, 1);
  assert.equal(r.gateway.view(a.agentId).balance.available, '5000');
  const unblocked = await a.act({ key: 'new-after-unknown' });
  assert.equal(unblocked.error.code, 'RelayOutcomeUnknown');
  // A separate transaction that did reach the chain: settled on reconcile.
  const landedChain = fakeChain();
  const landedSend = landedChain.sendRawTransaction;
  landedChain.sendRawTransaction = async raw => { await landedSend(raw); throw new Error('node timeout after acceptance'); };
  const landed = relay({ chain: landedChain, prices: { game: { Harvest: '1000' } } });
  const c = await ready(landed, { balance: 5_000n });
  const two = await c.act({ key: 'f2' });
  assert.equal(two.status, 'failed');
  assert.equal(two.error.code, 'RelayOutcomeUnknown');
  assert.equal((await landed.gateway.reconcile()).settled, 1);
  assert.equal(landed.gateway.view(c.agentId).balance.spent.game, '1000');
  // The replayed answer of a failed send is the recorded failure, not a new attempt.
  landedChain.sendRawTransaction = landedSend;
  assert.equal((await c.act({ key: 'f2' })).status, 'failed');
  assert.equal(landed.chain.sent.length, 1);
  // Free actions: the throw charges nothing and keeps nothing.
  const free = relay({ chain: fakeChain() });
  free.chain.sendRawTransaction = async () => { throw new Error('node down'); };
  const b = await ready(free, { balance: 0n });
  const fr = await b.act({ key: 'f3' });
  assert.equal(fr.status, 'failed');
  assert.deepEqual(fr.charges, []);
  assert.equal(Object.keys(free.gateway.ledger.get(b.agentId).holds).length, 0);
  sound(r);
  sound(landed);
  sound(free);
});

test('withdraw: available only, to the owner\'s token account, by the custody key; a full withdrawal stops the agent; an uncertain send waits for the chain', async () => {
  const r = relay({ prices: { game: { Harvest: '1000' } } });
  const a = await ready(r, { balance: 10_000n });
  // One hold in flight (reserved) stays.
  const held = await a.act({ key: 'w0' });
  assert.equal(held.status, 'sent');
  const part = await post(r, '/f/agent/command', ownerCommand(a.owner, 'withdraw', { agentId: a.agentId, params: { amount: '4000' } }));
  assert.equal(part.status, 200, JSON.stringify(part.json));
  assert.equal(part.json.withdrawal.state, 'done');
  assert.equal(part.json.agent.mode, 'auto', 'a partial withdrawal does not stop the agent');
  assert.deepEqual([part.json.agent.balance.available, part.json.agent.balance.reserved, part.json.agent.balance.withdrawn], ['5000', '1000', '4000']);
  const tx = r.chain.sent.at(-1);
  assert.ok(r.pool.has(tx.signers[0]), 'a pool payer pays the fee');
  assert.equal(tx.signers[1], r.custody.authority, 'the custody key signs');
  const transfer = tx.instructions.at(-1);
  assert.equal(transfer.programId, TOKEN_PROGRAM);
  assert.equal(transfer.data[0], 12, 'TransferChecked');
  assert.equal(Buffer.from(transfer.data).readBigUInt64LE(1), 4000n);
  assert.equal(transfer.keys[0].pubkey, r.custody.account);
  assert.equal(transfer.keys[2].pubkey, ata(a.o, MINT), 'to the owner\'s token account, nobody else\'s');
  // More than available (the reserved 1,000 is not available): refused.
  const over = await post(r, '/f/agent/command', ownerCommand(a.owner, 'withdraw', { agentId: a.agentId, params: { amount: '5001' } }));
  assert.equal(over.json.code, ERR.INSUFFICIENT_BALANCE);
  assert.equal((await post(r, '/f/agent/command', ownerCommand(a.owner, 'withdraw', { agentId: a.agentId, params: { amount: 'x' } }))).status, 400);
  // Everything: the agent stops first (its held holds come back and go too), the sending hold stays until reconcile.
  const all = await post(r, '/f/agent/command', ownerCommand(a.owner, 'withdraw', { agentId: a.agentId, params: { all: true } }));
  assert.equal(all.status, 200, JSON.stringify(all.json));
  assert.equal(all.json.agent.mode, 'manual');
  assert.equal(all.json.agent.modeEpoch, 2);
  assert.deepEqual([all.json.agent.balance.available, all.json.agent.balance.reserved, all.json.agent.balance.withdrawn], ['0', '1000', '9000']);
  assert.equal((await post(r, '/f/agent/command', ownerCommand(a.owner, 'withdraw', { agentId: a.agentId, params: { all: true } }))).status, 409, 'nothing to withdraw');
  // The in-flight hold fails on chain: its money is available again and can be withdrawn.
  r.chain.statuses.set(held.signature, { slot: 80, err: { InstructionError: [3, { Custom: 1 }] }, confirmationStatus: 'finalized' });
  await r.gateway.reconcile();
  assert.equal(r.gateway.view(a.agentId).balance.available, '1000');
  // A send that throws after signing: the withdrawal waits for the chain; landed finishes it, expired gives it back.
  const send = r.chain.sendRawTransaction;
  r.chain.sendRawTransaction = async raw => { await send(raw); throw new Error('timeout'); };
  r.chain.confirm = false;
  const unsure = await post(r, '/f/agent/command', ownerCommand(a.owner, 'withdraw', { agentId: a.agentId, params: { all: true } }));
  assert.equal(unsure.status, 200, JSON.stringify(unsure.json));
  assert.equal(unsure.json.withdrawal.state, 'sending');
  assert.deepEqual([unsure.json.agent.balance.available, unsure.json.agent.balance.pendingWithdraw], ['0', '1000']);
  sound(r);
  assert.equal((await r.gateway.reconcile()).pending, 1);
  r.chain.statuses.set(unsure.json.withdrawal.signature, { slot: 81, err: null, confirmationStatus: 'finalized' });
  assert.equal((await r.gateway.reconcile()).withdrawn, 1);
  assert.deepEqual([r.gateway.view(a.agentId).balance.pendingWithdraw, r.gateway.view(a.agentId).balance.withdrawn], ['0', '10000']);
  // Expired: back to available only when the node proves its history covers the send AND the custody account
  // still holds the money (its balance covers every liability, this withdrawal's included).
  await deposit(r, a.o, a.agentId, 700n);
  const exp = await post(r, '/f/agent/command', ownerCommand(a.owner, 'withdraw', { agentId: a.agentId, params: { amount: '700' } }));
  assert.equal(exp.json.withdrawal.state, 'sending');
  r.chain.height = 151;
  assert.equal((await r.gateway.reconcile()).undecided, 1, 'no history proof: kept');
  assert.deepEqual([r.gateway.view(a.agentId).balance.available, r.gateway.view(a.agentId).balance.pendingWithdraw], ['0', '700']);
  r.chain.getFirstAvailableBlock = async () => 0;
  assert.equal((await r.gateway.reconcile()).undecided, 1, 'history proven, but the custody account does not hold the liabilities: kept');
  assert.equal(r.gateway.view(a.agentId).balance.available, '0');
  r.chain.set(r.custody.account, { data: tokenAccountData({ mint: MINT, owner: r.custody.authority, amount: r.gateway.ledger.liabilities() }) });
  assert.equal((await r.gateway.reconcile()).withdrawalsFailed, 1);
  assert.equal(r.gateway.view(a.agentId).balance.available, '700');
  // A withdrawal that cannot even be built fails at once with the money back.
  r.chain.getLatestBlockhash = async () => { throw new Error('rpc down'); };
  r.ctx.blockhashes.cached = null;
  const broken = await post(r, '/f/agent/command', ownerCommand(a.owner, 'withdraw', { agentId: a.agentId, params: { amount: '700' } }));
  assert.equal(broken.json.code, ERR.WITHDRAW_FAILED);
  assert.equal(r.gateway.view(a.agentId).balance.available, '700');
  // Without custody: 503.
  const none = relay({ withCustody: false });
  const b = await createAgent(none, Keypair.generate());
  assert.equal((await post(none, '/f/agent/deposit', { agentId: b.agentId, signature: 'x'.repeat(80) })).status, 503);
  sound(r);
});

test('meterInference: a model call is held before and charged after, whether it succeeded or failed; the autopilot is free; an unaffordable call is never made', async () => {
  const r = relay({ prices: { inference: '10000' } });
  const a = await ready(r, { balance: 25_000n });
  let calls = 0;
  const ok = await r.gateway.meterInference(a.agentId, async () => { calls++; return { choice: 'Harvest', tokens: { prompt: 120, completion: 9 } }; }, { key: 'm1', model: 'test' });
  assert.deepEqual([ok.ok, ok.charged, ok.result.choice], [true, '10000', 'Harvest']);
  const bad = await r.gateway.meterInference(a.agentId, async () => { calls++; throw new Error('model: timeout'); }, { key: 'm2', model: 'test' });
  assert.deepEqual([bad.ok, bad.charged, bad.error.code], [false, '10000', ERR.INFERENCE_FAILED]);
  assert.equal(r.gateway.view(a.agentId).balance.spent.inference, '20000');
  const spends = r.gateway.view(a.agentId).history.filter(h => h.type === 'spend' && h.category === 'inference');
  assert.equal(spends.length, 2);
  assert.deepEqual(spends[0].tokens, { prompt: 120, completion: 9 });
  assert.equal(spends[1].ok, false);
  const free = await r.gateway.meterInference(a.agentId, async () => { calls++; return 'rule'; }, { free: true, model: 'autopilot' });
  assert.deepEqual([free.charged, free.result], ['0', 'rule']);
  // 5,000 left: the model is not called.
  await assert.rejects(r.gateway.meterInference(a.agentId, async () => { calls++; }, { key: 'm3' }), e => e.code === ERR.INSUFFICIENT_BALANCE);
  assert.equal(calls, 3);
  r.gateway.setMode(a.agentId, a.o, 'manual');
  await assert.rejects(r.gateway.meterInference(a.agentId, async () => { calls++; }, { free: true }), e => e.code === ERR.AGENT_STOPPED);
  assert.equal(calls, 3);
  sound(r);
});

test('after a restart: held holds are given back, sending ones wait for the chain; key files are the agent\'s own and mode 0600; no secret in the state or a view', async () => {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'agent-keys-'));
  try {
    const r = relay({ prices: { game: { Harvest: '1000' } }, keyringDir: dir });
    const a = await ready(r, { balance: 5_000n });
    const res = await a.act({ key: 'r1' });
    assert.equal(res.status, 'sent');
    // Leave one hold `held` by hand (a request that died with its process).
    r.gateway.ledger.hold(a.agentId, { category: 'game', amount: '1000', key: 'dead', policyVersion: 1, modeEpoch: 1 });
    assert.deepEqual([r.gateway.view(a.agentId).balance.available, r.gateway.view(a.agentId).balance.reserved], ['3000', '2000']);
    const files = readdirSync(dir);
    assert.deepEqual(files, [`${a.agentId}.key`]);
    assert.equal(statSync(path.join(dir, files[0])).mode & 0o777, 0o600);
    const json = JSON.stringify(r.agentStore.state);
    assert.equal(json.includes(a.capability), false, 'no token');
    assert.equal(json.includes(Buffer.from(r.custodyKey.secretKey.slice(0, 32)).toString('hex')), false, 'no custody seed');
    assert.equal(JSON.stringify(r.gateway.view(a.agentId)).includes('secret'), false);
    assert.equal(JSON.stringify(r.gateway).includes('secretKey'), false);
    // The same state and key directory in a new process.
    const again = relay({ chain: r.chain, prices: { game: { Harvest: '1000' } }, keyringDir: dir, agentState: JSON.parse(json) });
    const v = again.gateway.view(a.agentId);
    assert.deepEqual([v.balance.available, v.balance.reserved], ['4000', '1000'], 'the dead hold came back; the sent one waits');
    assert.ok(v.history.some(h => h.type === 'release' && h.reason === 'restart'));
    assert.equal(again.gateway.keyring.publicKey(a.agentId), a.agentKey, 'the key was read back from its file');
    assert.equal((await again.gateway.reconcile()).settled, 1);
    assert.equal(again.gateway.view(a.agentId).balance.spent.game, '1000');
    // The new process signs with the same key.
    const next = await again.gateway.submit(actionRequest(a.agentId, { key: 'r2', policyVersion: 1 }), { capability: a.capability });
    assert.equal(next.status, 'sent', JSON.stringify(next));
    assert.equal(again.chain.sent.at(-1).signers[1], a.agentKey);
    sound(again);
    // The custody view is public keys only.
    assert.deepEqual(Object.keys(r.custody.toJSON()).sort(), ['account', 'authority', 'mint']);
    assert.ok(decodeTokenAccount(r.chain.accounts.get(r.custody.account).data));
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('a send followed by a crash before the result cannot reuse its action key after restart or settlement', async () => {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'agent-keys-'));
  try {
    const r = relay({ prices: { game: { Harvest: '1000' } }, keyringDir: dir });
    const a = await ready(r, { balance: 5_000n });
    r.gateway.ledger.remember = () => { throw new Error('crash after send, before response save'); };
    await assert.rejects(a.act({ key: 'crash-key' }), /crash after send/);
    assert.equal(r.chain.sent.length, 1);
    const saved = JSON.parse(r.agentStore.json);
    const entry = saved.agentWallet.agents[a.agentId].requests['crash-key'];
    assert.match(entry.hash, /^[0-9a-f]{64}$/);
    assert.equal(entry.result, null);
    assert.ok(entry.signature, 'the signed transaction is recorded before the send');
    const again = relay({ chain: r.chain, prices: { game: { Harvest: '1000' } }, keyringDir: dir, agentState: saved });
    const retry = () => again.gateway.submit(actionRequest(a.agentId, { key: 'crash-key' }), { capability: a.capability });
    const beforeRetry = again.gateway.view(a.agentId).balance;
    await assert.rejects(retry(), e => e.code === ERR.SEND_FAILED && e.status === 409);
    await assert.rejects(again.gateway.submit(actionRequest(a.agentId, { key: 'crash-key', name: 'Train', fields: { unit: 1, n: 1 } }), { capability: a.capability }), e => e.code === ERR.IDEMPOTENCY_CONFLICT);
    assert.equal(again.chain.sent.length, 1, 'no second send before reconciliation');
    assert.deepEqual(again.gateway.view(a.agentId).balance, beforeRetry, 'retry does not reserve a second charge');
    assert.equal((await again.gateway.reconcile()).settled, 1);
    assert.equal(again.gateway.ledger.get(a.agentId).requests['crash-key'].result, null, 'the key remains a tombstone after finalization');
    await assert.rejects(retry(), e => e.code === ERR.SEND_FAILED && e.status === 409);
    assert.equal(again.chain.sent.length, 1, 'no second send after finalization');
    const persisted = JSON.parse(again.agentStore.json);
    const third = relay({ chain: r.chain, prices: { game: { Harvest: '1000' } }, keyringDir: dir, agentState: persisted });
    assert.equal(third.gateway.ledger.get(a.agentId).requests['crash-key'].result, null, 'the finalized tombstone is durable across another restart');
    await assert.rejects(third.gateway.submit(actionRequest(a.agentId, { key: 'crash-key' }), { capability: a.capability }), e => e.code === ERR.SEND_FAILED && e.status === 409);
    assert.equal(third.chain.sent.length, 1);
    sound(again);
    sound(third);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('concurrent calls with the same action key still share one in-flight send', async () => {
  const r = relay({ prices: { game: { Harvest: '1000' } } });
  const a = await ready(r, { balance: 5_000n });
  const results = await Promise.all([a.act({ key: 'same-key' }), a.act({ key: 'same-key' }), a.act({ key: 'same-key' })]);
  assert.equal(r.chain.sent.length, 1);
  assert.ok(results.every(x => x.status === 'sent'));
  assert.equal(results.filter(x => x.replayed).length, 2);
  assert.equal(Object.keys(r.gateway.ledger.get(a.agentId).holds).length, 1);
  sound(r);
});

test('a legacy signed hold without a request hash blocks its key before and after reconciliation', async () => {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'agent-keys-'));
  try {
    const r = relay({ prices: { game: { Harvest: '1000' } }, keyringDir: dir });
    const a = await ready(r, { balance: 5_000n });
    const sent = await a.act({ key: 'old-key' });
    assert.equal(sent.status, 'sent');
    const legacy = JSON.parse(r.agentStore.json);
    const rec = legacy.agentWallet.agents[a.agentId];
    delete rec.requests['old-key'];
    const hold = Object.values(rec.holds).find(h => h.key === 'old-key');
    delete hold.requestHash;
    const again = relay({ chain: r.chain, prices: { game: { Harvest: '1000' } }, keyringDir: dir, agentState: legacy });
    const retry = () => again.gateway.submit(actionRequest(a.agentId, { key: 'old-key' }), { capability: a.capability });
    await assert.rejects(retry(), e => e.code === ERR.SEND_FAILED && e.status === 409);
    assert.equal((await again.gateway.reconcile()).settled, 1);
    const tombstone = again.gateway.ledger.get(a.agentId).requests['old-key'];
    assert.equal(tombstone.hash, null);
    assert.equal(tombstone.signature, sent.signature);
    await assert.rejects(retry(), e => e.code === ERR.SEND_FAILED && e.status === 409);
    assert.equal(again.chain.sent.length, 1);
    sound(again);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('a full action request journal refuses new sends without evicting earlier keys', async () => {
  const r = relay({ prices: { game: { Harvest: '1000' } } });
  const a = await ready(r, { balance: 5_000n });
  const rec = r.gateway.ledger.get(a.agentId);
  for (let i = 0; i < 2_000; i++) rec.requests[`old-${i}`] = { hash: 'a'.repeat(64), result: null, at: i };
  r.gateway.ledger.save();
  await assert.rejects(a.act({ key: 'over-limit' }), e => e.code === ERR.SEND_FAILED && e.status === 503);
  assert.equal(Object.keys(rec.requests).length, 2_000);
  assert.ok(rec.requests['old-0']);
  assert.equal(r.chain.sent.length, 0);
  sound(r);
});

test('a failed action state write prevents sends until restart and audit', async () => {
  const r = relay({ prices: { game: { Harvest: '1000' } } });
  const a = await ready(r, { balance: 5_000n });
  const durable = r.agentStore.json;
  r.agentStore.save = () => { throw new Error('state disk full'); };
  await assert.rejects(a.act({ key: 'failed-write' }), /state disk full/);
  assert.equal(r.chain.sent.length, 0);
  assert.equal(r.gateway.ledger.actionWritesFailed, true);
  await assert.rejects(a.act({ key: 'after-failure' }), e => e.code === ERR.SEND_FAILED && e.status === 503);
  assert.equal(r.chain.sent.length, 0);
  assert.equal(JSON.parse(durable).agentWallet.agents[a.agentId].requests['failed-write'], undefined);
});

test('a failed wallet save also stops deposits, withdrawals and reconciliation in the same process', async () => {
  const r = relay();
  const a = await ready(r, { balance: 5_000n });
  const save = r.agentStore.save;
  r.agentStore.save = () => { throw new Error('wallet disk unavailable'); };
  assert.throws(() => r.gateway.ledger.save(), /wallet disk unavailable/);
  r.agentStore.save = save;
  const before = JSON.stringify(r.agentStore.state.agentWallet);
  const blocked = e => e.code === ERR.SEND_FAILED && e.status === 503;
  await assert.rejects(r.gateway.deposit(a.agentId, 'x'.repeat(64)), blocked);
  await assert.rejects(r.gateway.sponsorDeposit(a.agentId, { tx: null }), blocked);
  await assert.rejects(r.gateway.withdraw(a.agentId, a.o, { amount: '1000' }), blocked);
  await assert.rejects(r.gateway.reconcile(), blocked);
  assert.throws(() => r.gateway.ledger.credit(a.agentId, 'y'.repeat(64), '1000'), blocked);
  assert.throws(() => r.gateway.ledger.holdWithdraw(a.agentId, '1000'), blocked);
  assert.equal(JSON.stringify(r.agentStore.state.agentWallet), before, 'poisoned wallet state is not changed again');
  assert.equal(r.chain.sent.length, 0);
});

test('restart returns a persisted withdrawal reserved before signing, without sending money', async () => {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'agent-keys-'));
  try {
    const r = relay({ keyringDir: dir });
    const a = await ready(r, { balance: 5_000n });
    const w = r.gateway.ledger.holdWithdraw(a.agentId, '1000');
    assert.equal(w.state, 'pending');
    assert.equal(w.signature, undefined);
    const saved = JSON.parse(r.agentStore.json);
    const suspicious = JSON.parse(JSON.stringify(saved));
    suspicious.agentWallet.agents[a.agentId].withdrawals[w.id].signature = 'possible-signed-send';
    assert.throws(() => relay({ chain: r.chain, keyringDir: dir, agentState: suspicious }), /pending withdrawal has a signature/, 'an ambiguous old record needs an audit');
    const resumed = relay({ chain: r.chain, keyringDir: dir, agentState: saved });
    const record = resumed.gateway.ledger.get(a.agentId).withdrawals[w.id];
    assert.equal(record.state, 'failed');
    assert.equal(record.reason, 'restart-before-send');
    assert.equal(resumed.gateway.view(a.agentId).balance.available, '5000');
    assert.equal(resumed.gateway.view(a.agentId).balance.pendingWithdraw, '0');
    assert.equal(resumed.chain.sent.length, 0);
    const again = relay({ chain: r.chain, keyringDir: dir, agentState: JSON.parse(resumed.agentStore.json) });
    assert.equal(again.gateway.ledger.get(a.agentId).withdrawals[w.id].state, 'failed');
    assert.equal(again.gateway.view(a.agentId).balance.available, '5000');
    assert.equal(again.gateway.view(a.agentId).history.filter(h => h.type === 'withdraw-failed' && h.reason === 'restart-before-send').length, 1);
    sound(resumed);
    sound(again);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('a failed signature save never sends a withdrawal and the pending reservation is recovered', async () => {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'agent-keys-'));
  try {
    const r = relay({ keyringDir: dir });
    const a = await ready(r, { balance: 5_000n });
    const save = r.agentStore.save;
    let writes = 0;
    r.agentStore.save = () => {
      if (++writes === 2) throw new Error('signature save unavailable');
      save();
    };
    await assert.rejects(r.gateway.withdraw(a.agentId, a.o, { amount: '1000' }), /signature save unavailable/);
    assert.equal(r.chain.sent.length, 0, 'custody calls onSigned before any network send');
    assert.equal(r.gateway.ledger.actionWritesFailed, true);
    const persisted = JSON.parse(r.agentStore.json);
    const pending = Object.values(persisted.agentWallet.agents[a.agentId].withdrawals)[0];
    assert.equal(pending.state, 'pending');
    assert.equal(pending.signature, undefined);
    const resumed = relay({ chain: r.chain, keyringDir: dir, agentState: persisted });
    assert.equal(resumed.gateway.view(a.agentId).balance.pendingWithdraw, '0');
    assert.equal(resumed.gateway.view(a.agentId).balance.available, '5000');
    assert.equal(resumed.chain.sent.length, 0);
    sound(resumed);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
