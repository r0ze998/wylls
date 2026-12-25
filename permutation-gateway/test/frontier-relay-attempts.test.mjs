// The relay's records of signed sends (src/frontier/relay-attempts.mjs), as plain objects: which are still open, how far
// back the chain has to be looked at to prove a send never landed, and when a closed record may go. That file imports
// nothing and this one nothing else, so CI runs it without a key review. What the relay does with the records:
// frontier-test-gaps-61-sponsor-off.test.mjs.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { busyPayers, CLOSED_KEEP_BLOCKS, isOldVillage, landingFloor, openAttempts, pruneClosed, RELAY_OUTCOMES, RELAY_STATUSES, TX_LIFETIME_BLOCKS } from '../src/frontier/relay-attempts.mjs';

const record = (status, extra = {}) => ({ status, ...(status === 'finalized' ? { outcome: 'landed' } : {}), signature: 's', lastValidBlockHeight: 9_000, feePayer: 'P0', slotFloor: 77, ...extra });

test('a record is open until it is finalized, and its payer waits that long; a record that names no payer names none here', () => {
  assert.deepEqual([...RELAY_STATUSES], ['unknown', 'submitted', 'finalized']);
  assert.deepEqual([...RELAY_OUTCOMES], ['landed', 'failed', 'expired']);
  const attempts = { a: record('unknown'), b: record('submitted', { feePayer: 'P1' }), c: record('finalized', { feePayer: 'P2' }), d: record('submitted', { feePayer: 'P1' }),
    late: record('submitted', { feePayer: 'P3', outcome: 'landed' }), old: record('submitted', { feePayer: undefined }) };
  assert.deepEqual(openAttempts(attempts), [attempts.a, attempts.b, attempts.d, attempts.late, attempts.old]);
  assert.deepEqual([...busyPayers(attempts)], ['P0', 'P1', 'P3']);
  for (const none of [undefined, null, {}]) { assert.deepEqual(openAttempts(none), []); assert.equal(busyPayers(none).size, 0); }
});

test('the slot a send cannot have landed before: the one read before it, else from its lifetime, never a guess', () => {
  assert.equal(landingFloor({ slotFloor: 77, lastValidBlockHeight: 9_000 }), 77);
  assert.equal(landingFloor({ slotFloor: 0, lastValidBlockHeight: 9_000 }), 0, 'slot 0 is a slot');
  // no slot on record (an old record, or the read failed): at least the whole lifetime before its last block
  for (const missing of [{ slotFloor: null }, {}]) {
    const floor = landingFloor({ ...missing, lastValidBlockHeight: 9_000 });
    assert.equal(floor, 8_700); assert.ok(floor <= 9_000 - TX_LIFETIME_BLOCKS);
  }
  assert.equal(landingFloor({ lastValidBlockHeight: 100 }), 0);
  for (const nothing of [{}, { slotFloor: null, lastValidBlockHeight: null }, { slotFloor: '77' }]) assert.equal(landingFloor(nothing), null);
});

test('closed records go a day after their transaction could last land; an open one never does', () => {
  const now = 10_000_000, edge = now - CLOSED_KEEP_BLOCKS;
  const make = () => ({ old: record('finalized', { lastValidBlockHeight: edge - 1 }), edge: record('finalized', { lastValidBlockHeight: edge }), fresh: record('finalized', { lastValidBlockHeight: now }),
    open: record('submitted', { lastValidBlockHeight: 1 }), lost: record('unknown', { lastValidBlockHeight: 1 }), late: record('submitted', { lastValidBlockHeight: 1, outcome: 'landed' }), odd: record('finalized', { lastValidBlockHeight: undefined }) });
  const p = make();
  assert.equal(CLOSED_KEEP_BLOCKS, 216_000);   // (far longer than a transaction can live: until then the record is what refuses the same bytes)
  assert.equal(pruneClosed(p, now + TX_LIFETIME_BLOCKS), 1);
  assert.deepEqual(Object.keys(p), ['edge', 'fresh', 'open', 'lost', 'late', 'odd']);
  // without a known height nothing goes
  for (const bad of [undefined, null, NaN, 'x']) { const q = make(); assert.equal(pruneClosed(q, bad), 0); assert.equal(Object.keys(q).length, 7); }
});

test('a first village from before the receipts is told from every other record, and kept until somebody has looked at it', () => {
  const village = extra => record('finalized', { outcome: 'expired', kind: 'PlaceHome', quotaKey: 'citizen:C', moved: '7152640', lastValidBlockHeight: 1, ...extra });
  const old = { closed: village(), ticket: village({ kind: 'FileTicket' }), open: { ...village({ status: 'submitted' }), outcome: undefined } };
  for (const [what, a] of Object.entries(old)) assert.equal(isOldVillage(a), true, what);
  for (const extra of [{ outcome: 'landed' }, { outcome: 'failed' }, { gaveBack: false }, { gaveBack: true }, { sponsored: {} }, { moved: '0' }, { kind: 'Join' }, { kind: 'Harvest' }, { quotaKey: 'addr:203.0.113.9' }]) assert.equal(isOldVillage(village(extra)), false, JSON.stringify(extra));
  const p = { ...old, looked: village({ gaveBack: false }) };
  assert.equal(pruneClosed(p, 10_000_000), 1); assert.deepEqual(Object.keys(p), ['closed', 'ticket', 'open']);
});
