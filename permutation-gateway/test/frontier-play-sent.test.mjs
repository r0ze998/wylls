// What the play routes sent, kept in the relay's state file (src/frontier/play-sent.mjs): a restarted gateway refuses the
// same bytes again and answers for what it sent. Here the record alone and its wiring; an act and a march over a restart:
// frontier-act-sponsor.test.mjs, frontier-march-sponsor.test.mjs. KEY-FREE: plain values, no transaction, no network.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { playSentRecord, PLAY_SENT_KEEP } from '../src/frontier/play-sent.mjs';
import { createFrontierContext } from '../src/frontier/app.mjs';
import { loadFrontierConfig, validateRelayRecords } from '../src/frontier/config.mjs';

const T0 = Date.UTC(2026, 11, 7, 6), digestOf = n => n.toString(16).padStart(64, '0'), SIG = '1'.repeat(64), HASH = '1'.repeat(32);
const entryAt = (at, more = {}) => ({ signature: SIG, name: 'Harvest', at, ...more });
const memStore = (state = {}) => { const s = { state, saves: 0, fail: false, save() { if (s.fail) throw new Error('disk full'); s.saves++; } }; return s; };
const digests = r => r.entries().map(([d]) => d);

test('the last orders of the last day are kept, the oldest go first', () => {
  const clock = { t: T0 }, store = memStore(), r = playSentRecord(store, { now: () => clock.t, keep: { orders: 3, ms: 60_000 } });
  for (let i = 1; i <= 5; i++) r.note(digestOf(i), entryAt(clock.t));
  // (what is SAVED is looked at first: `entries` drops the old ones by itself, so after it nobody can tell what the file had)
  assert.deepEqual(Object.keys(store.state.playSent), [3, 4, 5].map(digestOf), 'three at most in the file');
  assert.deepEqual(digests(r), [3, 4, 5].map(digestOf), 'and no more for a start');
  clock.t += 30_000; r.note(digestOf(6), entryAt(clock.t));
  clock.t += 31_000; r.note(digestOf(7), entryAt(clock.t)); assert.deepEqual(Object.keys(store.state.playSent), [6, 7].map(digestOf), 'none older than its time in the file');
  delete store.state.playSent[digestOf(7)]; clock.t -= 1_000;
  assert.deepEqual(digests(r), [6].map(digestOf), 'and none older than its time');
  assert.deepEqual({ ...PLAY_SENT_KEEP }, { orders: 2_000, ms: 86_400_000 });
  // (a state file without the record, from an older gateway, and what a restart makes of the file)
  assert.deepEqual(playSentRecord(memStore(), { now: () => T0 }).entries(), []);
  const again = playSentRecord(memStore(JSON.parse(JSON.stringify(store.state))), { now: () => clock.t });
  assert.deepEqual(again.entries(), [[digestOf(6), entryAt(T0 + 30_000)]]);
});

test('what is not one of ours is dropped at the start, never a reason to stay down', () => {
  const good = { [digestOf(1)]: entryAt(T0, { sponsored: true }), [digestOf(2)]: entryAt(T0, { name: 'Depart', blockhash: HASH, slot: 9 }) };
  const bad = { x: entryAt(T0), [digestOf(3)]: null, [digestOf(4)]: 'text', [digestOf(5)]: entryAt('now'), [digestOf(6)]: { ...entryAt(T0), signature: 'l'.repeat(64) },
    [digestOf(7)]: entryAt(T0, { blockhash: 7 }), [digestOf(8)]: entryAt(T0, { slot: -1 }), [digestOf(9)]: entryAt(T0, { name: '<b>' }), [digestOf(10)]: entryAt(T0, { sponsored: 'yes' }) };
  const store = memStore({ playSent: { ...bad, ...good } });
  assert.deepEqual(digests(playSentRecord(store, { now: () => T0 })), [1, 2].map(digestOf));
  assert.deepEqual(store.state.playSent, good);
  for (const playSent of [null, [], 'text', 5]) {
    const s = memStore({ playSent }), r = playSentRecord(s, { now: () => T0 });
    assert.deepEqual(r.entries(), []); r.note(digestOf(1), entryAt(T0)); assert.deepEqual(digests(r), [digestOf(1)]);
  }
  assert.doesNotThrow(() => validateRelayRecords({ quota: {}, invitesUsed: {}, relayPending: {}, playSent: bad }), 'the loader leaves it to the record');
});

test('an operator-paid order is written in the save that counts it, or not at all; a wallet-paid one on its own, and a full disk does not stop it', () => {
  const said = [], store = memStore(), r = playSentRecord(store, { now: () => T0, log: l => said.push(l) });
  r.note(digestOf(1), entryAt(T0), () => { assert.ok(store.state.playSent[digestOf(1)], 'there before the book saves'); store.save(); });
  assert.equal(store.saves, 1, 'one save, the book\'s own');
  assert.throws(() => r.note(digestOf(2), entryAt(T0), () => { throw new Error('book'); }), /book/);
  assert.deepEqual(digests(r), [digestOf(1)]);
  r.note(digestOf(3), entryAt(T0)); assert.equal(store.saves, 2);
  store.fail = true; r.note(digestOf(4), entryAt(T0));
  assert.equal(said.length, 1); assert.match(said[0], /not in the state file \(disk full\)/); assert.ok(!said[0].includes(SIG));
  assert.deepEqual(digests(r), [1, 3, 4].map(digestOf), 'the next save has it');
});

test('the gateway gives the play routes its own state file', () => {
  const cfg = loadFrontierConfig(['--program', 'SysvarC1ock11111111111111111111111111111111', '--season', '6', '--cluster', 'devnet', '--rpc', 'https://rpc.devnet.example', '--public-proxy', 'none',
    '--devnet-play', '--devnet-play-ruleset-hash', 'c3'.repeat(32)], {});
  const store = memStore({ playSent: { [digestOf(1)]: { signature: SIG, name: 'Depart', at: Date.now(), blockhash: HASH } } });
  const ctx = createFrontierContext({ cfg, connection: {}, pool: { refresh: async () => {} }, store, log() {} });
  assert.deepEqual(ctx.devnetPlay.stats(), { history: 1 }, 'it knows what was sent before the restart');
});
