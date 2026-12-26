// first-load-trim: the old server pages' English dictionaries split for the demo bundle (demo/src/langsplit.mjs) — the
// keys the game page could ask for stay in the first load, the rest come in an idle chunk (demo/src/lang-rest.mjs) and
// are merged by lang.mjs addEnglish. Key-free: no browser, no build; the split is run on the real dictionaries here.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { SPLIT_GROUPS, HELPERS, REST_MARK, keyWords, liveKey, corpusText, dictSource, splitDictionaries } from '../demo/src/langsplit.mjs';
import { EN, EN_GROUPS, addEnglish, setLang, lang, t, onLangChange, missingKeys } from '../../permutation-server/web/lang.mjs';

const HERE = fileURLToPath(new URL('.', import.meta.url));
const WEB = join(HERE, '..', '..', 'permutation-server', 'web');
const src = p => readFileSync(new URL(p, import.meta.url), 'utf8');

test('keyWords / liveKey: every word of the literal parts, cut at spaces, quotes, markup and punctuation', () => {
  assert.deepEqual(keyWords('メンバー {0}人'), ['メンバー', '人']);
  assert.deepEqual(keyWords('<p class="as-of">スロット {0} 時点（{1} 秒前）</p>'), ['p', 'class', 'as', 'of', 'スロット', '時点（', '秒前）', 'p']);
  assert.deepEqual(keyWords('{0}'), []);
  assert.equal(liveKey('{0}', ''), true, 'a key without words is live');
  assert.equal(liveKey('メンバー {0}人', 'L`メンバー ${n}人`'), true);
  assert.equal(liveKey('メンバー {0}人', 'L`メンバー ${n}`'), false, 'one word missing: not live');
  // a minifier's escapes read as the characters
  assert.equal(corpusText('"a\\"b\\nc"'), '"a"b\nc"');
  assert.equal(liveKey('<b>{0}</b>が参加', corpusText('Lh`<b>${x}</b>が参加`')), true);
});

test('the split dictionaries, put back together, are the dictionaries (every group, every key, function values too)', async () => {
  const groups = {};
  for (const g of SPLIT_GROUPS) groups[g] = EN_GROUPS[g];
  // a corpus with every other key's text: both halves are non-empty in every group
  const keys = SPLIT_GROUPS.flatMap(g => Object.keys(EN_GROUPS[g]));
  const corpus = corpusText(keys.filter((k, i) => i % 2 === 0).join('\n'));
  const out = splitDictionaries(groups, corpus, join(WEB, 'lang', 'helpers.mjs'));
  assert.match(out.rest, new RegExp(REST_MARK));
  const dir = mkdtempSync(join(tmpdir(), 'flt-test-'));
  try {
    const rest = (await import(pathToFileURL(join(dir, 'rest.mjs')).href + (writeFileSync(join(dir, 'rest.mjs'), out.rest), ''))).default;
    for (const g of SPLIT_GROUPS) {
      writeFileSync(join(dir, `${g}.mjs`), out.eager[g]);
      const eager = (await import(pathToFileURL(join(dir, `${g}.mjs`)).href)).default;
      const c = out.counts[g];
      assert.equal(c.live + c.rest, Object.keys(EN_GROUPS[g]).length, g);
      assert.equal(Object.keys(eager).length, c.live, g);
      assert.equal(Object.keys(rest[g]).length, c.rest, g);
      for (const k of Object.keys(eager)) assert.equal(liveKey(k, corpus), true, `${g}: ${k} is live`);
      for (const k of Object.keys(rest[g])) assert.equal(liveKey(k, corpus), false, `${g}: ${k} is not live`);
      const merged = { ...eager, ...rest[g] };
      assert.deepEqual(Object.keys(merged).sort(), Object.keys(EN_GROUPS[g]).sort(), g);
      for (const [k, v] of Object.entries(EN_GROUPS[g])) {
        if (typeof v === 'string') { assert.equal(merged[k], v, `${g}: ${k}`); continue; }
        assert.equal(typeof merged[k], 'function', `${g}: ${k}`);
        for (const args of [[0], [1], [2], ['1,000'], [1, 2, 3], ['x', 'y']]) assert.equal(String(merged[k](...args)), String(v(...args)), `${g}: ${k} (${args})`);
      }
    }
    // with the whole of the dictionaries' own text as the corpus, nothing goes to the idle chunk
    const all = splitDictionaries(groups, corpusText(keys.join('\n')), join(WEB, 'lang', 'helpers.mjs'));
    for (const g of SPLIT_GROUPS) assert.equal(all.counts[g].rest, 0, g);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('dictSource refuses a value that does not stand alone', () => {
  const lib = 'x';
  assert.throws(() => dictSource([['k', function f() { return 1; }]], 'h.mjs'), /not an arrow function/);
  assert.throws(() => dictSource([['k', n => lib + n]], 'h.mjs'), /does not stand alone \(lib is not defined\)/);
  assert.throws(() => dictSource([['k', 3]], 'h.mjs'), /is a number/);
  assert.match(dictSource([['k', n => n]], 'h.mjs'), new RegExp(`^import \\{ ${HELPERS.join(', ')} \\} from "h\\.mjs";`));
});

test('addEnglish: merged into the group and the table; a key the page already has keeps its English; a key asked for meanwhile re-renders', () => {
  const was = lang();
  const K = 'first-load-trim のテスト用の鍵 {0}', OLD = Object.keys(EN_GROUPS.lobby)[0];
  let runs = 0;
  const off = onLangChange(() => { runs++; });
  try {
    setLang('en'); runs = 0;
    assert.equal(t(K, 5), 'first-load-trim のテスト用の鍵 5', 'no English yet: the Japanese');
    assert.ok(missingKeys().includes(K));
    assert.equal(addEnglish({ lobby: { [K]: 'the test key {0}', [OLD]: 'NOT THIS' } }), 1);
    assert.equal(EN_GROUPS.lobby[K], 'the test key {0}');
    assert.notEqual(EN[OLD], 'NOT THIS'); assert.notEqual(EN_GROUPS.lobby[OLD], 'NOT THIS');
    assert.equal(runs, 1, 'the page re-rendered once');
    assert.ok(!missingKeys().includes(K));
    assert.equal(t(K, 5), 'the test key 5');
    assert.equal(addEnglish({ lobby: { 'first-load-trim 二つ目': 'second' } }), 1);
    assert.equal(runs, 1, 'a key nobody asked for: no re-render');
    assert.equal(addEnglish(null), 0);
  } finally { off(); setLang(was); }
});

test('startEnglishRest: once per page, when idle, into addEnglish; a failed fetch leaves the keys', async () => {
  const mod = await import('../demo/src/lang-rest.mjs');
  let idle = null;
  const K = 'first-load-trim 遅れて来る鍵';
  assert.equal(mod.startEnglishRest({ idle: fn => { idle = fn; }, load: async () => ({ default: { pages: { [K]: 'late key' } } }) }), true);
  assert.equal(EN[K], undefined, 'nothing before idle');
  idle(); await new Promise(r => setTimeout(r, 0));
  assert.equal(EN[K], 'late key');
  assert.equal(mod.startEnglishRest({ idle: () => assert.fail('started twice') }), false);
});

test('wiring: the demo build splits with the bundle as the corpus, the page starts the idle fetch, check.mjs guards the chunk', () => {
  const app = src('../demo/src/page-app.mjs'), build = src('../demo/build.mjs'), check = src('../demo/check.mjs');
  assert.match(app, /^import \{ startEnglishRest \} from '\.\/lang-rest\.mjs';$/m);
  assert.match(app, /^if \(globalThis\.document\) startEnglishRest\(\);$/m);
  assert.match(src('../demo/src/lang-rest.mjs'), /load = \(\) => import\('\.\/lang-rest-table\.mjs'\)/);
  assert.match(src('../demo/src/lang-rest-table.mjs'), /^export const mark = '__wyllsLangRest';$/m);
  assert.match(build, /plugins: \[blank\]/);
  assert.match(build, /plugins: \[langPlugin, rebase\], metafile: true/);
  assert.match(build, /if \(\/\^demo-\[\\w-\]\+\\\.js\$\/\.test\(f\)\) texts\.push\(/);
  assert.match(check, /the unused part of the English dictionaries is in a dynamic chunk, not first-load/);
  // the unbundled page keeps every dictionary whole: the source table is empty
  assert.match(src('../demo/src/lang-rest-table.mjs'), /^export default \{\};$/m);
});
