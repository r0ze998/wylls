// The per-player quota (src/frontier/quota.mjs) around the game's midnight. A transaction is held while it is checked: one
// that was charged before midnight can be refused after it, and one that was looked at before midnight can be charged after
// another one of the new day. Neither may set the player's record back a day: the next look would refill it a second time.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { QUOTA, QuotaBook, dailyTxs } from '../src/frontier/quota.mjs';
import { validateRelayRecords } from '../src/frontier/config.mjs';

const KEY = 'citizen:SysvarC1ock11111111111111111111111111111111', OTHER = 'citizen:11111111111111111111111111111111';
const book = quota => new QuotaBook({ store: { state: { quota: { ...quota } }, save() {} } });
const loads = q => validateRelayRecords({ quota: q.entries, invitesUsed: {}, relayPending: {} });

test('a transaction refused after midnight is given back to the new day, which is not begun a second time', () => {
  const q = book({ [KEY]: { day: 3, left: 5, lamports: 0 } });
  q.charge(KEY, { day: 3, lamports: 900 });               // looked at just before midnight …
  q.charge(KEY, { day: 4, lamports: 700 });               // … another one of the new day is sent …
  q.refund(KEY, { day: 3, lamports: 900 });               // … and the first is refused
  assert.deepEqual(q.view(KEY, 4), { day: 4, left: 5 + dailyTxs(4) - 1, lamports: 700 });
  assert.deepEqual(q.entries[KEY], q.view(KEY, 4));
  // the part of the allowance that was not needed (no transaction back) leaves the new day's money alone too
  q.refund(KEY, { day: 3, lamports: 100, txs: 0 });
  assert.deepEqual(q.view(KEY, 4), { day: 4, left: 5 + dailyTxs(4) - 1, lamports: 700 });
});

test('a transaction looked at before midnight and charged after one of the new day counts on the new day', () => {
  const q = book({ [KEY]: { day: 3, left: 5, lamports: 0 } });
  q.charge(KEY, { day: 4, lamports: 700 });
  q.charge(KEY, { day: 3, lamports: 900 });
  assert.deepEqual(q.view(KEY, 4), { day: 4, left: 5 + dailyTxs(4) - 2, lamports: 1_600 });
});

test('nobody is ever given more than the burst, and what is on file loads', () => {
  const q = book({ [KEY]: { day: 3, left: QUOTA.burst, lamports: 0 } });
  q.charge(KEY, { day: 3 }); assert.equal(q.view(KEY, 4).left, QUOTA.burst, 'the new day fills it up again');
  q.charge(OTHER, { day: 4 }); q.refund(KEY, { day: 4 });
  assert.equal(q.view(KEY, 4).left, QUOTA.burst);
  assert.doesNotThrow(() => loads(q));
});

test('a record that was forgotten meanwhile (used up yesterday, full again today) stays forgotten', () => {
  const q = book({ [KEY]: { day: 3, left: 1, lamports: 0 } });
  q.charge(KEY, { day: 3, lamports: 900 });
  q.charge(OTHER, { day: 4 });                            // (the first charge of a new day forgets what a missing record says as well)
  assert.equal(q.entries[KEY], undefined);
  q.refund(KEY, { day: 3, lamports: 900 });
  assert.deepEqual(q.view(KEY, 4), { day: 4, left: dailyTxs(4), lamports: 0 });
});

test('within one day a refusal gives everything back, and a send keeps what it moved', () => {
  const q = book({});
  q.charge(KEY, { day: 2, lamports: 900 }); q.refund(KEY, { day: 2, lamports: 900 });
  assert.deepEqual(q.view(KEY, 2), { day: 2, left: dailyTxs(2), lamports: 0 });
  q.charge(KEY, { day: 2, lamports: 900 }); q.refund(KEY, { day: 2, lamports: 650, txs: 0 });
  assert.deepEqual(q.view(KEY, 2), { day: 2, left: dailyTxs(2) - 1, lamports: 250 });
});

test('whatever the order around midnight: no day is given twice, the record never goes back, the money of a day is counted', () => {
  for (let seed = 1; seed <= 200; seed++) {
    let x = seed * 2654435761 >>> 0; const rnd = n => { x ^= x << 13; x >>>= 0; x ^= x >>> 17; x ^= x << 5; x >>>= 0; return x % n; };
    const q = book({}), held = [], keys = [KEY, OTHER], given = new Map(), sent = new Map(), spent = new Map(); let day = rnd(8);
    const first = day, allowance = d => { let n = 0; for (let i = first; i <= d; i++) n += dailyTxs(i); return n; };
    for (let i = 0; i < 400; i++) {
      if (rnd(25) === 0) day++;
      const key = keys[rnd(2)], at = Math.max(first, day - (rnd(6) === 0 ? 1 : 0));   // (`at`: the day it was looked at)
      if (held.length && rnd(3) === 0) {   // one of those in flight is refused, or sent for less than was held
        const h = held.splice(rnd(held.length), 1)[0], moved = rnd(3) === 0 ? null : rnd(h.lamports);
        if (moved === null) q.refund(h.key, { day: h.at, lamports: h.lamports });
        else { q.refund(h.key, { day: h.at, lamports: h.lamports - moved, txs: 0 }); sent.set(h.key, (sent.get(h.key) ?? 0) + 1); if (h.on === day) spent.set(`${h.key} ${day}`, (spent.get(`${h.key} ${day}`) ?? 0) + moved); }
      } else {
        try { q.check(key, { day: at, lamports: 1_000, lamportsCap: 60_000, genesisTs: 0 }); } catch (e) { assert.equal(e.code, 'QuotaExceeded'); continue; }
        q.charge(key, { day: at, lamports: 1_000 }); held.push({ key, at, on: q.entries[key].day, lamports: 1_000 });
      }
      for (const k of keys) {
        const e = q.entries[k], v = q.view(k, day), out = (sent.get(k) ?? 0) + held.filter(h => h.key === k).length;
        if (e) { assert.ok(e.day >= (given.get(k) ?? 0), `seed ${seed}: the record went back a day`); given.set(k, e.day); }
        assert.ok(v.left >= 0 && v.left <= QUOTA.burst, `seed ${seed}: ${v.left} left`);
        assert.ok(out + v.left <= allowance(day), `seed ${seed}: ${out} sent and ${v.left} left of ${allowance(day)}`);
        assert.ok(v.lamports >= (spent.get(`${k} ${day}`) ?? 0), `seed ${seed}: less money counted than was spent`);
      }
      assert.doesNotThrow(() => loads(q));
    }
  }
});
