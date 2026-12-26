// launch-lane3 (2026-12-26): a part of the page that comes after the first load and was lost on the way (flate.mjs). Found by
// the lane's checker, who cut one request as a tunnel does: a browser that failed to fetch a module once answers its address
// from memory for as long as the page stays open, so the march, the words about keeping a village and the book of marches
// stayed away until the page was read again, whatever was pressed. KEY-FREE: imports are stand-ins, sources are read as text.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { latePart, LATE_AGAIN_MS } from '../../permutation-server/web/frontier/flate.mjs';
import { failureText } from '../../permutation-server/web/frontier/fi18n.mjs';
import { L, lang, setLang } from '../../permutation-server/web/lang.mjs';

const WEB = new URL('../../permutation-server/web/frontier/', import.meta.url);
const quiet = async f => { const was = console.error, said = []; console.error = (...a) => said.push(a.join(' ')); try { await f(said); } finally { console.error = was; } };
/** The page's timers, held: `go()` lets the ones that stand run. */
const held = () => { const real = globalThis.setTimeout, list = []; globalThis.setTimeout = (f, ms) => { list.push([f, ms]); return { unref() {} }; }; return { list, go() { for (const [f] of list.splice(0)) f(); }, off() { globalThis.setTimeout = real; } }; };
const settle = () => new Promise(r => setImmediate(r));

test('a part that comes: asked for once, one promise for everybody, whoever needs it is told', async () => {
  let n = 0; const told = [], load = latePart('x', m => told.push(m.here), async () => { n++; return { here: 1 }; }, () => assert.fail('no second try'));
  const a = load(() => told.push('draw')); assert.equal(load(), a, 'one request at a time');
  assert.deepEqual(await a, { here: 1 }); assert.deepEqual(told, [1, 'draw'], 'put in its place first, then drawn'); assert.equal(await load(), await a); assert.equal(n, 1);
});

test('a part that is lost: null and never an error; the next caller makes the next try at once, and the page makes one by itself', async () => {
  await quiet(async said => {
    const t = held();
    try {
      const asked = [], lost = k => async () => { asked.push(k); throw new TypeError('Failed to fetch dynamically imported module'); }, told = [];
      const load = latePart('the march', m => told.push(m.here), lost(0), lost(1), async () => { asked.push(2); return { here: 2 }; });
      assert.equal(await load(() => told.push('draw')), null); assert.deepEqual([asked, t.list.map(x => x[1])], [[0], [LATE_AGAIN_MS]]); assert.match(said[0], /the march/);
      assert.equal(await load(), null, 'a press: not waited for'); assert.deepEqual(asked, [0, 1]); assert.equal(t.list.length, 1, 'one timer');
      t.go(); await settle(); assert.deepEqual([asked, told], [[0, 1, 2], [2, 'draw']], 'told, though that caller is long gone');
      assert.deepEqual(await load(), { here: 2 }); t.go(); await settle(); assert.deepEqual(asked, [0, 1, 2]);
    } finally { t.off(); }
  });
});

test('a part that came and could not be put in its place counts as lost: null and never an error, and the next try has the next address', async () => {
  await quiet(async said => {
    const t = held();
    try {
      const seen = [], load = latePart('x', m => { if (m.v === 1) throw new TypeError('m.use is not a function'); seen.push(m.v); }, async () => ({ v: 1 }), async () => ({ v: 2 }));
      assert.equal(await load(), null); assert.match(said[0], /m\.use is not a function/); assert.deepEqual(await load(), { v: 2 }); assert.deepEqual(seen, [2]);
    } finally { t.off(); }
  });
});

test('no more tries than are written out; and none is spent while the browser says that it has no connection', async () => {
  await quiet(async () => {
    const t = held(), was = Object.getOwnPropertyDescriptor(globalThis, 'navigator'), line = { onLine: false };
    Object.defineProperty(globalThis, 'navigator', { value: line, configurable: true });
    try {
      let n = 0; const load = latePart('x', null, async () => { n++; throw new Error('lost'); }, async () => { n++; throw new Error('lost'); });
      for (let i = 0; i < 4; i++) { assert.equal(await load(), null); t.go(); await settle(); }
      assert.equal(n, 0, 'in the tunnel'); assert.equal(t.list.length, 1, 'still looked for');
      line.onLine = true; t.go(); await settle(); assert.equal(n, 1); t.go(); await settle(); assert.equal(n, 2);
      assert.equal(t.list.length, 0, 'over: nothing is asked for ever'); assert.equal(await load(), null); assert.equal(n, 2);
    } finally { t.off(); if (was) Object.defineProperty(globalThis, 'navigator', was); else delete globalThis.navigator; }
  });
});

test('a part of several modules: the one that arrives is handed the others, in the order they are written in', async () => {
  const seen = [], load = latePart('x', (...all) => seen.push(all.map(m => m.v)), async () => [{ v: 'ui' }, { default: {} }, { v: 'form' }, { v: 'keys' }]);
  assert.deepEqual(await load(), { v: 'ui' }); assert.deepEqual(seen, [['ui', 'form', 'keys']]);
});

test('the last try waits longer: a tunnel is not over in ten seconds', async () => {
  await quiet(async () => {
    const t = held();
    try {
      const lost = async () => { throw new Error('lost'); }, load = latePart('x', null, lost, lost, lost), waits = [];
      await load(); while (t.list.length) { waits.push(t.list[0][1]); t.go(); await settle(); }
      assert.deepEqual(waits, [LATE_AGAIN_MS, 6 * LATE_AGAIN_MS]);
    } finally { t.off(); }
  });
});

test('a part of two files, its words and their English: only both are the part, and the next try fetches both', async () => {
  await quiet(async () => {
    const t = held(), was = lang();
    try {
      setLang('en');
      const seen = [], en = { default: { 'late-parts の試し': 'a try of late parts' } }, load = latePart('x', m => seen.push(m.v, L`late-parts の試し`), () => Promise.all([{ v: 1 }, Promise.reject(new Error('lost'))]), () => Promise.all([{ v: 2 }, en]));
      assert.equal(await load(), null); assert.deepEqual(seen, [], 'without its English it is not shown to anybody');
      assert.deepEqual(await load(), { v: 2 }); assert.deepEqual(seen, [2, 'a try of late parts']);
    } finally { t.off(); setLang(was); }
  });
});

// ---- the page's own parts, read as text
const at = (f, from = WEB) => new URL(f, from).href, src = f => readFileSync(new URL(f, WEB), 'utf8');
/** What a file imports as it loads, by full address. */
const imports = f => [...src(f).replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|\s)\/\/[^\n]*/g, '$1').matchAll(/(?:^|[;\n}])\s*(?:import|export)\s[^'"()]*?from\s*['"](\.[^'"]+)['"]|(?:^|[;\n])\s*import\s*['"](\.[^'"]+)['"]/g)].map(m => at(m[1] ?? m[2], at(f)));
/** Every `latePart(…)` call of a file, whole. */
const calls = s => { const out = []; for (let i = s.indexOf("latePart('"); i >= 0; i = s.indexOf("latePart('", i + 1)) { let j = i + 8, n = 0; do { n += s[j] === '(' ? 1 : s[j] === ')' ? -1 : 0; j++; } while (n); out.push(s.slice(i, j)); } return out; };

test('source: every such part names all its files and, for every further try, an address of its own for each; of the page such a file imports lang.mjs alone', () => {
  const parts = {};
  for (const f of readdirSync(WEB).filter(x => x.endsWith('.mjs'))) for (const c of calls(src(f))) {
    const tries = c.split(/\(\) => (?=Promise\.all\(\[|import\()/).slice(1).map(t => [...t.matchAll(/import\('([^'?]+)(\?[^']*)?'\)/g)].map(m => [m[1], m[2] ?? '']));
    const files = tries[0].map(x => x[0]);
    assert.equal(tries.length, 3, f); assert.deepEqual(tries, tries.map((_, i) => files.map(x => [x, i ? `?retry=${i}` : ''])), f); for (const x of files) assert.ok(existsSync(new URL(x, WEB)), x);
    parts[f] = files;
  }
  assert.deepEqual(parts, { 'controller.mjs': ['./fguest-march.mjs', '../lang/en-frontier-march.mjs'], 'fagain-load.mjs': ['./fagain-text.mjs', '../lang/en-frontier-again.mjs'],
    'fkeepvillage.mjs': ['./fkeepvillage-text.mjs', '../lang/en-frontier-keep.mjs'], 'flocalplay-keystore.mjs': ['./fsealedbook.mjs'],
    'frecovery-load.mjs': ['./frecovery-ui.mjs', '../lang/en-frontier-recovery.mjs', './frecovery.mjs', './frecovery-key.mjs'] });
  // (what it imports besides would be lost with it for good, or cut out of the page's one big file: flate.mjs). What a running page
  // has for sure: the files that its own module scripts import, one after the other
  const page = new Set(), todo = [...src('index.html').matchAll(/<script type="module" src="([^"]+)"/g)].map(m => at(m[1]));
  while (todo.length) { const f = todo.pop(); if (!page.has(f)) { page.add(f); todo.push(...imports(f)); } }
  assert.ok(page.size > 300 && page.has(at('controller.mjs')) && page.has(at('../lang.mjs')), String(page.size));
  for (const f of Object.values(parts).flat()) { assert.ok(!page.has(at(f)), `${f} is in the first load`); assert.deepEqual(imports(f).filter(x => x !== at('../lang.mjs')), [], f); }
});

test('a march whose file did not come: said as that, with the one thing that always helps', () => {
  const ctl = readFileSync(new URL('controller.mjs', WEB), 'utf8');
  assert.match(ctl, /guestMarchAnswer\(\{ ok: false, step: 'saved', code: 'NoIndexedDB' \}\) \?\? \{ code: 'PagePart' \}/);
  try { for (const [l, re] of [['ja', /ページの一部を読み込めませんでした。.*読み込み直して/], ['en', /did not load\. Reload the page/]]) { setLang(l); assert.match(failureText({ code: 'PagePart', guest: true }), re); } } finally { setLang('ja'); }
});
