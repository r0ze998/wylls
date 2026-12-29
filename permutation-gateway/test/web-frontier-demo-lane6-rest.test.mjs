// WHAT STILL WENT WRONG FOR A PLAYER (lane 6 of the launch work, 2026-12-29, after the check of 2026-12-28). One part each:
//   1  the machine's clock put back by some seconds: the next order was saved as given before the one before it, and the next load threw
//      the whole War away as damaged.
// Keyless: stand-in storages, clocks and pages; no browser, no server, nothing signed.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createClock, createRecorder, readSave, replay } from '../demo/src/save.mjs';

/** A localStorage stand-in, one for every page of the "browser". */
function memStorage() {
  const m = new Map();
  return { m, getItem: k => (m.has(k) ? m.get(k) : null), setItem: (k, v) => { m.set(k, String(v)); }, removeItem: k => { m.delete(k); } };
}
/** A clock over a machine's clock moved by hand, back as well. */
const handClock = (real = 1_000_000) => { const c = createClock(() => real); return { c, move: ms => { real += ms; } }; };
/** A stand-in world: it counts its orders, and answers each with its number and the time it was taken at. */
const world = wall => { const w = { orders: [], seen() {}, relay: async (m, p, b) => { w.orders.push(b.n); return { status: 200, body: { ok: true, n: b.n, at: wall() } }; } }; return w; };
const order = (rec, live, n) => rec.post('POST', '/gw/f/relay', JSON.stringify({ n }), () => live.relay('POST', '/gw/f/relay', { n }));

// ------------------------------------------------------------------ 1: the clock
test('the machine\'s clock put back: the world\'s clock never goes back, and runs on at once from where it was', () => {
  const { c, move } = handClock(), after = ms => { move(ms); return c.wall(); };
  assert.equal(after(500), 500);
  assert.equal(after(-3_000), 500, 'three seconds back: not a moment back here');
  assert.equal(after(40), 540, '… and on at once, not only when the machine has caught up');
  assert.deepEqual([after(-3_600_000), after(200), after(-1), after(10)], [540, 740, 740, 750], 'an hour back, and a little once more');
  // while an order is taken, while a room holds the clock, and in a replay
  c.freeze(); move(-5_000); c.thaw(); assert.equal(c.wall(), 750); assert.equal(after(5), 755);
  c.pin(900); move(-5_000); c.unpin(); assert.equal(c.wall(), 900); assert.equal(after(5), 905);
  c.set(2_000); move(-5_000); c.release(); assert.equal(c.wall(), 2_000); assert.equal(after(5), 2_005);
});

test('two orders with the clock put back between them: the save is in order, and the next load goes on with both', async () => {
  const ls = memStorage(), { c, move } = handClock(), live = world(c.wall), rec = createRecorder({ storage: ls, worldId: 'w', clock: c });
  move(300); rec.seen(live);
  move(9_000); await order(rec, live, 1);
  move(-3_000); await order(rec, live, 2);
  move(500); rec.write();
  const f = readSave(ls, 'w');
  assert.equal(f.status, 'resume');
  assert.deepEqual(f.save.events.map(e => e.w), [300, 9_300, 9_300]); assert.equal(f.save.w, 9_800);
  const B = handClock(), again = world(B.c.wall);
  await replay(again, f.save, B.c); assert.deepEqual(again.orders, [1, 2]);
});
