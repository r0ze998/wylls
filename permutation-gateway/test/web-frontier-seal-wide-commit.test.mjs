// lazy-budget (Q-MQ66-6 (b): the walletless demo's first-load budget stays 4,608 KiB): the wide march seal's commitment
// lives in permutation-server/web/frontier/seal-wide-commit.mjs, so a page that only CHECKS a reveal
// (fexpedition-reveal.mjs, flocalplay-reveal.mjs — both in the demo's first-load script) does not load the BLS12-381
// pairing code (sdk/vendor/noble, ~68 KiB) that only SEALING needs; controller.mjs imports seal-wide.mjs dynamically.
// demo/check.mjs checks the built bundle (the hash-to-curve tag in no eager file); this checks the sources.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';
import * as C from '../../permutation-server/web/frontier/seal-wide-commit.mjs';
import { sha256 } from '../../permutation-server/web/sdk/sha256.mjs';

const WEB = fileURLToPath(new URL('../../permutation-server/web/frontier/', import.meta.url));

/** Every file a module loads through its static imports / re-exports (relative specifiers; dynamic imports are not followed). */
function staticGraph(entry) {
  const seen = new Set(), todo = [resolve(entry)];
  while (todo.length) {
    const f = todo.pop();
    if (seen.has(f)) continue;
    seen.add(f);
    const src = readFileSync(f, 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
    for (const m of src.matchAll(/^\s*(?:import|export)\s[^;]*?\bfrom\s*['"](\.{1,2}\/[^'"]+)['"]|^\s*import\s*['"](\.{1,2}\/[^'"]+)['"]/gm)) todo.push(resolve(dirname(f), m[1] ?? m[2]));
  }
  return [...seen];
}
const noble = files => files.filter(f => /\/sdk\/vendor\/noble\/|\/seal-ibe\.mjs$|\/seal-wide\.mjs$/.test(f));

test('seal-wide.mjs re-exports the commitment of seal-wide-commit.mjs: one definition, same bytes', () => {
  // (read as text: importing seal-wide.mjs would load the pairing code, and this test stays key-free; the reviewed
  //  web-frontier-seal-wide.test.mjs checks the re-exported commitWide against the ABI's vectors)
  const sw = readFileSync(WEB + 'seal-wide.mjs', 'utf8');
  assert.match(sw, /^import \{ DOMAIN_MARCH_WIDE, commitWide \} from '\.\/seal-wide-commit\.mjs';$/m);
  assert.match(sw, /^export \{ DOMAIN_MARCH_WIDE, commitWide \};$/m);
  assert.ok(!/export (?:function commitWide|const DOMAIN_MARCH_WIDE)/.test(sw), 'one definition, in seal-wide-commit.mjs');
  assert.equal(C.DOMAIN_MARCH_WIDE, 'PS-FRONTIER-MARCH-WIDE-v1');
  const plain = new Uint8Array(136).map((_, i) => i), salt = new Uint8Array(32).fill(7);
  assert.deepEqual([...C.commitWide(plain, salt)], [...sha256('PS-FRONTIER-MARCH-WIDE-v1', plain, salt)]);
  const hex = b => [...b].map(x => x.toString(16).padStart(2, '0')).join('');
  assert.deepEqual([...C.commitWide(hex(plain), hex(salt))], [...C.commitWide(plain, salt)], 'hex strings as before');
  assert.throws(() => C.commitWide(new Uint8Array(135), salt), e => e.code === 'PlainLength');
  assert.throws(() => C.commitWide(plain, new Uint8Array(31)), e => e.code === 'SaltLength');
  assert.throws(() => C.commitWide('xyz', salt), e => e.code === 'PlainLength');
});

test('a reveal check loads no pairing code: seal-wide-commit, fexpedition-reveal and flocalplay-reveal reach neither noble nor seal-ibe/seal-wide statically', () => {
  for (const f of ['seal-wide-commit.mjs', 'fexpedition-reveal.mjs', 'flocalplay-reveal.mjs']) {
    const g = staticGraph(WEB + f);
    assert.ok(g.length >= 1);
    assert.deepEqual(noble(g), [], `${f} loads ${noble(g).join(', ')}`);
  }
  // (and the walk does find the pairing code where it is: seal-wide.mjs itself)
  assert.ok(noble(staticGraph(WEB + 'seal-wide.mjs')).some(f => f.includes('/sdk/vendor/noble/')), 'the walker sees noble behind seal-wide.mjs');
  // sealing stays a dynamic import in the controller
  const ctl = readFileSync(WEB + 'controller.mjs', 'utf8');
  assert.match(ctl, /seal: async req => \(await import\('\.\/seal-wide\.mjs'\)\)\.sealWide\(req\)/);
  assert.ok(!/^import [^;]*from '\.\/seal-wide\.mjs'/m.test(ctl), 'no static import of seal-wide.mjs in controller.mjs');
});
