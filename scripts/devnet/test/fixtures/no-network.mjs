// Imported by the tests that say "no socket": whatever reaches for one is refused, and the file fails at its end. The real world may run on
// the very machine where these tests run, on the port that its world file names: a test that forgot its made-up network must not ask it.
// (That was so: one test of the watch read the live herald's public pages each time it ran.)
import assert from 'node:assert/strict';
import net from 'node:net';
import { after } from 'node:test';

const strays = [];
net.Socket.prototype.connect = function connect(...a) {
  const [o] = Array.isArray(a[0]) ? a[0] : a;
  strays.push(typeof o === 'object' ? o.path ?? `${o.host ?? 'localhost'}:${o.port}` : String(o));
  process.nextTick(() => this.destroy(Object.assign(new Error('no network in this test'), { code: 'ECONNREFUSED' })));
  return this;
};
after(() => assert.deepEqual([...new Set(strays)], [], `${strays.length} connections would have left this test`));
