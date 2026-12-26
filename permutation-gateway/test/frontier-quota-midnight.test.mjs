// The per-player quota (src/frontier/quota.mjs) around the game's midnight. A transaction is held while it is checked: one
// that was charged before midnight can be refused after it, and one that was looked at before midnight can be charged after
// another one of the new day. Neither may set the player's record back a day: the next look would refill it a second time.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { QUOTA, QuotaBook, chargedTo, dailyTxs } from '../src/frontier/quota.mjs';
import { validateRelayRecords } from '../src/frontier/config.mjs';
import { quotaKeyOf } from '../src/frontier/shapes.mjs';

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

// ---- launch lane 2: a sender nobody can be named for is counted by address, under a tag of the game day ------------------
const IPV4 = '203.0.113.9', IPV6 = '2001:db8:1:2::/64', HOURS_24 = 86_400_000;
const addresses = q => Object.keys(q.entries).filter(k => k.startsWith('addr:'));
/** A book over `state`, with a clock; `restarted()`: the same from what is on file. */
const dated = (state = {}, clock = { t: Date.UTC(2026, 11, 25) }) => {
  const q = new QuotaBook({ store: { state, save() {} }, now: () => clock.t });
  return { q, clock, state: q.store.state, restarted: () => dated(JSON.parse(JSON.stringify(q.store.state)), clock) };
};

test('who is charged: the citizen that signed, or whose key asked for a settle; else the address, and no record or log line says which', () => {
  const [C, R] = [KEY, OTHER].map(k => k.slice('citizen:'.length)), player = { kind: 'player', accounts: { citizen: C } }, settle = { kind: 'settle', accounts: { citizen: C } };
  assert.deepEqual([quotaKeyOf(player), quotaKeyOf(player, { requesterCitizen: R }), quotaKeyOf(settle, { requesterCitizen: R })], [KEY, KEY, OTHER]);
  assert.deepEqual([quotaKeyOf(settle), quotaKeyOf({ kind: 'player', accounts: {} })], [null, null], 'nobody: the caller takes the address, never the citizen the settle names');
  const { q } = dated();
  assert.deepEqual([KEY, q.addressKey(IPV4, 3), `addr:${IPV4}`, 'address', undefined].map(chargedTo), [KEY, 'address', 'address', 'address', 'address']);
});

test('an address keeps its count over a restart; the next day it has another tag, and nothing of the day before is left', () => {
  const { q, restarted } = dated(), mine = q.addressKey(IPV4, 3);
  assert.match(mine, /^addr:[0-9a-f]{24}$/); assert.notEqual(q.addressKey(IPV6, 3), mine); assert.notEqual(dated().q.addressKey(IPV4, 3), mine, 'another gateway, another secret');
  q.charge(mine, { day: 3 }); q.charge(q.addressKey(IPV6, 3), { day: 3 }); q.charge(KEY, { day: 3 });
  const next = restarted(); assert.doesNotThrow(() => loads(next.q));
  assert.equal(next.q.addressKey(IPV4, 3), mine); assert.equal(next.q.view(mine, 3).left, dailyTxs(3) - 1);
  const secret = next.state.quotaSecret.secret, today = next.q.addressKey(IPV4, 4);
  assert.notEqual(today, mine); assert.notEqual(next.state.quotaSecret.secret, secret); assert.deepEqual(Object.keys(next.q.entries), [KEY], 'a citizen\'s is kept');
  next.q.charge(today, { day: 4 });
  next.q.refund(mine, { day: 3 });   // one of yesterday's is refused only now: its count is gone
  assert.deepEqual([addresses(next.q), next.q.view(today, 4).left], [[today], dailyTxs(4) - 1]);
  assert.equal(next.q.addressKey(IPV4, 3), today, 'asked of a node that is not over midnight yet: today\'s all the same');
});

test('the addresses of a day go with it whoever plays next, and after 24 hours also when nobody does', () => {
  for (const [what, end] of [['a player\'s order of the new day', ({ q }) => q.charge(KEY, { day: 4 })], ['a day by the wall clock', ({ q, clock }) => { clock.t += HOURS_24; q.forgetAddresses(); }]]) {
    const x = dated(); x.q.charge(x.q.addressKey(IPV4, 3), { day: 3 });
    x.q.charge(KEY, { day: 3 }); x.clock.t += HOURS_24 - 1; x.q.forgetAddresses(); assert.equal(addresses(x.q).length, 1);
    x.clock.t -= HOURS_24 - 1; end(x);
    assert.deepEqual([addresses(x.q), x.state.quotaSecret], [[], undefined], what); assert.ok(x.q.entries[KEY], what);
  }
});

test('a file with the addresses themselves: the newest day\'s counts go on, the rest goes; also after an older gateway ran in between', () => {
  const x = dated({ quota: { [`addr:${IPV4}`]: { day: 5, left: 3, lamports: 0 }, 'addr:198.51.100.7': { day: 4, left: 0, lamports: 0 }, [`addr:${IPV6}`]: { day: 5, left: QUOTA.burst, lamports: 0 }, [KEY]: { day: 2, left: 7, lamports: 0 } },
    relayPending: { a: { quotaKey: `addr:${IPV4}` }, b: { quotaKey: KEY } } });
  const mine = x.q.addressKey(IPV4, 5), left = q => [IPV4, IPV6, '198.51.100.7'].map(a => q.view(q.addressKey(a, 5), 5).left);
  assert.deepEqual(left(x.q), [3, dailyTxs(5), dailyTxs(5)]); assert.deepEqual(Object.values(x.state.relayPending).map(a => a.quotaKey), ['address', KEY]);
  assert.ok(!/203\.0|198\.51|2001:db8/.test(JSON.stringify(x.state))); assert.deepEqual(x.q.entries[KEY], { day: 2, left: 7, lamports: 0 });
  x.state.quota[`addr:${IPV4}`] = { day: 5, left: 2, lamports: 0 };   // (an older gateway counted it anew, beside the tag it does not know)
  const y = x.restarted(); assert.deepEqual([y.q.addressKey(IPV4, 5), left(y.q)], [mine, [2, dailyTxs(5), dailyTxs(5)]]);
  y.state.quota[`addr:${IPV6}`] = { day: 6, left: 1, lamports: 0 };   // (or the day after)
  const z = y.restarted(); assert.deepEqual([z.q.view(z.q.addressKey(IPV6, 6), 6).left, addresses(z.q).length], [1, 1]);
  // a secret that is none (a damaged file) is no reason to stay down: the addresses begin their day again
  for (const wrong of [null, 7, {}, { day: 6, at: z.clock.t, secret: 'x' }, { ...z.state.quotaSecret, at: null }, { ...z.state.quotaSecret, day: null }]) {
    const w = dated({ ...structuredClone(z.state), quotaSecret: wrong });
    assert.equal(w.q.view(w.q.addressKey(IPV6, 6), 6).left, dailyTxs(6)); assert.equal(addresses(w.q).length, 0);
  }
});

test('the tags of addresses stand in no order that would tell which of the sends beside them was whose', () => {
  const { q } = dated(), came = Array.from({ length: 12 }, (_, i) => q.addressKey(`198.51.100.${i}`, 3));
  for (const k of came) q.charge(k, { day: 3 });
  assert.deepEqual(addresses(q), [...came].sort()); assert.notDeepEqual(addresses(q), came);
});
