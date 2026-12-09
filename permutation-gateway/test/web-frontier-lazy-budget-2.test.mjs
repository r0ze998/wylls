// lazy-budget-2 (manager 12-09, budget kept at 4,608 KiB — Q-MQ66-6 (b)): two cuts of the walletless demo's first load
// with no change in what the page does.
//  1. flog.mjs reads the v2 log kinds from the generated vector-free table (sdk/frontier/abi-v2-log-kinds.mjs): the same
//     kind / name / key / payload rows as abi-v2-logs.mjs, whose test vectors (~30 KiB of hex) were in the page bundle
//     AND the world bundle.
//  2. the battle aftermath (fx/aftermath.mjs) is a chunk of its own: fx/stage.mjs installs fx/aftermath-load.mjs, which
//     imports it on idle or at the first battle (test/web-frontier-aftermath.test.mjs: lazy = eager, the retry).
// Held here by the page's STATIC import graph from app.mjs and demo/src/page-app.mjs (a static import of either module
// again fails this test; demo/check.mjs holds the same on the built bundle).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { stripComments } from '../scripts/sync-web-sdk.mjs';
import { LOGS } from '../../permutation-server/web/sdk/frontier/abi-v2-logs.mjs';
import { LOG_KINDS } from '../../permutation-server/web/sdk/frontier/abi-v2-log-kinds.mjs';

const WEB = fileURLToPath(new URL('../../permutation-server/web/', import.meta.url));
const PAGE_APP = fileURLToPath(new URL('../demo/src/page-app.mjs', import.meta.url));

/** Every file reached from `entry` by static imports / re-exports (relative specifiers only; dynamic import() not followed). */
function staticClosure(entry) {
  const seen = new Set(); const stack = [entry];
  while (stack.length) {
    const f = stack.pop();
    if (seen.has(f) || !existsSync(f)) continue;
    seen.add(f);
    const src = stripComments(readFileSync(f, 'utf8'));
    for (const re of [/^\s*(?:import|export)\s[^'"`;()]*?\bfrom\s*['"]([^'"]+)['"]/gm, /^\s*import\s*['"]([^'"]+)['"]/gm]) {
      for (const m of src.matchAll(re)) if (m[1].startsWith('.')) stack.push(resolve(dirname(f), m[1]));
    }
  }
  return seen;
}

test('the vector-free log table has exactly the rows flog.mjs reads, the same as abi-v2-logs.mjs', () => {
  assert.equal(LOG_KINDS.abi_version, LOGS.abi_version);
  assert.deepEqual(LOG_KINDS.kinds, LOGS.kinds.map(k => ({ kind: k.kind, name: k.name, key: k.key, payload: k.payload })));
  assert.ok(LOG_KINDS.kinds.length > 0 && LOG_KINDS.kinds.every(k => !('vector' in k)), 'no vectors');
  assert.ok(Object.isFrozen(LOG_KINDS) && Object.isFrozen(LOG_KINDS.kinds[0].key), 'frozen like the other generated tables');
  const flog = readFileSync(`${WEB}frontier/flog.mjs`, 'utf8');
  assert.match(flog, /^import \{ LOG_KINDS as CQ_LOGS \} from '\.\.\/sdk\/frontier\/abi-v2-log-kinds\.mjs';$/m);
  assert.doesNotMatch(stripComments(flog), /abi-v2-logs\.mjs/);
});

test('flog.mjs decodes the vector body of every v2 log kind through the new table (name, every key and payload field)', async () => {
  const flog = await import('../../permutation-server/web/frontier/flog.mjs');
  let n = 0;
  for (const k of LOGS.kinds) {
    if (!k.vector?.body || flog.KINDS[k.kind]) continue;   // (a kind the page transcribes itself is read from KINDS)
    const bytes = Uint8Array.from(k.vector.body.match(/../g).map(h => parseInt(h, 16)));
    const r = flog.decodeRecord(bytes);
    assert.equal(r?.name, k.name, `kind ${k.kind}`);
    for (const f of [...k.key, ...k.payload]) assert.ok(f.name in r, `${k.name}.${f.name}`);
    n++;
  }
  assert.ok(n >= 5, `${n} kinds decoded`);
});

test('first load (static graph from the page): no abi-v2-logs.mjs, no fx/aftermath.mjs; the loader and the marks are there', () => {
  for (const entry of [`${WEB}frontier/app.mjs`, PAGE_APP]) {
    const c = staticClosure(entry);
    assert.ok(c.has(`${WEB}frontier/fx/stage.mjs`) && c.has(`${WEB}frontier/flog.mjs`), `${entry}: the walk reaches the stage and flog`);
    assert.ok(c.has(`${WEB}frontier/fx/aftermath-load.mjs`) && c.has(`${WEB}frontier/fx/aftermath-marks.mjs`), 'the loader and recordMarks stay first-load');
    assert.ok(c.has(`${WEB}sdk/frontier/abi-v2-log-kinds.mjs`));
    assert.ok(!c.has(`${WEB}sdk/frontier/abi-v2-logs.mjs`), `${entry} reaches abi-v2-logs.mjs statically`);
    assert.ok(!c.has(`${WEB}frontier/fx/aftermath.mjs`), `${entry} reaches fx/aftermath.mjs statically`);
  }
  // the one way in is the loader's dynamic import
  assert.match(readFileSync(`${WEB}frontier/fx/aftermath-load.mjs`, 'utf8'), /load: importer = \(\) => import\('\.\/aftermath\.mjs'\)/);
});
