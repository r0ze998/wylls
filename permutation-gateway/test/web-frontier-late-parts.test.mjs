// launch-lane3 (2026-12-26): a part of the page that comes after the first load and was lost on the way (flate.mjs). Found by
// the lane's checker, who cut one request as a tunnel does: a browser that failed to fetch a module once answers its address
// from memory for as long as the page stays open, so the march, the words about keeping a village and the book of marches
// stayed away until the page was read again, whatever was pressed. KEY-FREE: imports are stand-ins, sources are read as text.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { latePart, LATE_AGAIN_MS } from '../../permutation-server/web/frontier/flate.mjs';
import { failureText } from '../../permutation-server/web/frontier/fi18n.mjs';
import { setLang } from '../../permutation-server/web/lang.mjs';

const WEB = new URL('../../permutation-server/web/frontier/', import.meta.url);
const quiet = async f => { const was = console.error, said = []; console.error = (...a) => said.push(a.join(' ')); try { await f(said); } finally { console.error = was; } };
/** The page's timers, held: `go()` lets the ones that stand run. */
const held = () => { const real = globalThis.setTimeout, list = []; globalThis.setTimeout = (f, ms) => { list.push([f, ms]); return { unref() {} }; }; return { list, go() { for (const [f] of list.splice(0)) f(); }, off() { globalThis.setTimeout = real; } }; };
const settle = () => new Promise(r => setImmediate(r));

test('a part that comes: asked for once, one promise for everybody, whoever needs it is told', async () => {
  let n = 0; const told = [], load = latePart('x', async () => { n++; return { here: 1 }; }, () => assert.fail('no second try'));
  const a = load(m => told.push(m.here)); assert.equal(load(), a, 'one request at a time');
  assert.deepEqual(await a, { here: 1 }); assert.deepEqual(told, [1]); assert.equal(await load(), await a); assert.equal(n, 1);
});

test('a part that is lost: null and never an error; the next caller makes the next try at once, and the page makes one by itself', async () => {
  await quiet(async said => {
    const t = held();
    try {
      const asked = [], lost = k => async () => { asked.push(k); throw new TypeError('Failed to fetch dynamically imported module'); }, told = [];
      const load = latePart('the march', lost(0), lost(1), async () => { asked.push(2); return { here: 2 }; });
      assert.equal(await load(m => told.push(m.here)), null); assert.deepEqual([asked, t.list.map(x => x[1])], [[0], [LATE_AGAIN_MS]]); assert.match(said[0], /the march/);
      assert.equal(await load(), null, 'a press: not waited for'); assert.deepEqual(asked, [0, 1]); assert.equal(t.list.length, 1, 'one timer');
      t.go(); await settle(); assert.deepEqual([asked, told], [[0, 1, 2], [2]], 'told, though that caller is long gone');
      assert.deepEqual(await load(), { here: 2 }); t.go(); await settle(); assert.deepEqual(asked, [0, 1, 2]);
    } finally { t.off(); }
  });
});

test('no more tries than are written out; and none is spent while the browser says that it has no connection', async () => {
  await quiet(async () => {
    const t = held(), was = Object.getOwnPropertyDescriptor(globalThis, 'navigator'), line = { onLine: false };
    Object.defineProperty(globalThis, 'navigator', { value: line, configurable: true });
    try {
      let n = 0; const load = latePart('x', async () => { n++; throw new Error('lost'); }, async () => { n++; throw new Error('lost'); });
      for (let i = 0; i < 4; i++) { assert.equal(await load(), null); t.go(); await settle(); }
      assert.equal(n, 0, 'in the tunnel'); assert.equal(t.list.length, 1, 'still looked for');
      line.onLine = true; t.go(); await settle(); assert.equal(n, 1); t.go(); await settle(); assert.equal(n, 2);
      assert.equal(t.list.length, 0, 'over: nothing is asked for ever'); assert.equal(await load(), null); assert.equal(n, 2);
    } finally { t.off(); if (was) Object.defineProperty(globalThis, 'navigator', was); else delete globalThis.navigator; }
  });
});

test('source: every such part is written out as one file and its own further addresses, and lane 3\'s parts are all fetched this way', () => {
  const parts = {};
  for (const f of readdirSync(WEB).filter(x => x.endsWith('.mjs'))) {
    const s = readFileSync(new URL(f, WEB), 'utf8');
    for (const [, name, tries] of s.matchAll(/latePart\('([^']+)',([\s\S]*?)\);/g)) {
      const at = [...tries.matchAll(/\(\) => import\('\.\/([^'?]+)(\?[^']*)?'\)/g)].map(m => [m[1], m[2] ?? '']);
      assert.ok(at.length >= 2, name); assert.deepEqual(at, at.map((_, i) => [at[0][0], i ? `?retry=${i}` : '']), name); assert.ok(existsSync(new URL(at[0][0], WEB)), name);
      parts[at[0][0]] = f;
    }
  }
  assert.deepEqual(parts, { 'fagain-text.mjs': 'fagain.mjs', 'fguest-march.mjs': 'controller.mjs', 'fkeepvillage-text.mjs': 'fkeepvillage.mjs', 'fsealedbook.mjs': 'flocalplay-keystore.mjs' });
});

test('a march whose file did not come: said as that, with the one thing that always helps', () => {
  const ctl = readFileSync(new URL('controller.mjs', WEB), 'utf8');
  assert.match(ctl, /guestMarchAnswer\(\{ ok: false, step: 'saved', code: 'NoIndexedDB' \}\) \?\? \{ code: 'PagePart' \}/);
  try { for (const [l, re] of [['ja', /ページの一部を読み込めませんでした。.*読み込み直して/], ['en', /did not load\. Reload the page/]]) { setLang(l); assert.match(failureText({ code: 'PagePart', guest: true }), re); } } finally { setLang('ja'); }
});
