// The 戦績ホール page (permutation-server/web/frontier/hall.html + hall/hall.mjs; ai-marketplace-p1): its canonical form
// and card IDs equal the arena's (an edited card is caught in the browser), the sample file is the generator's output,
// no surface word (crypto / wallet / chain / gas …) in the page or the file, `?data=` names only a relative file, and the
// page is NOT in the game's first load (no static import reaches it from app.mjs or the demo's page entry).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { stripComments } from '../scripts/sync-web-sdk.mjs';
import { canonical as nodeCanonical } from '../src/frontier/arena/canonical.mjs';
import { bannedWordIn } from '../src/frontier/arena/generals.mjs';
import { surfaceProblems } from '../src/frontier/arena/hall.mjs';
import { cardId } from '../src/frontier/arena/record.mjs';
import { sampleHall, SAMPLE_FILE } from '../scripts/ai-general-hall-sample.mjs';
import { canonical, cardIdOf, dataPath, langOf, TEXT_FILE } from '../../permutation-server/web/frontier/hall/hall.mjs';

const WEB = fileURLToPath(new URL('../../permutation-server/web/', import.meta.url));
const sample = JSON.parse(readFileSync(SAMPLE_FILE, 'utf8'));
const TEXT = JSON.parse(readFileSync(`${WEB}frontier/${TEXT_FILE}`, 'utf8'));

test('the page\'s canonical form and card IDs are the arena\'s; an edited card body gives another ID', async () => {
  for (const v of [sample, { b: [1, { z: null, a: 'ü' }], a: true }, sample.cards[0].body]) assert.equal(canonical(v), nodeCanonical(v));
  assert.ok(sample.cards.length >= 30);
  for (const c of sample.cards) {
    const id = await cardIdOf(c);
    assert.equal(id, c.id);
    assert.equal(cardId({ ...c.body, player: c.body.checkKey }), c.id);
  }
  const edited = { ...sample.cards[0], body: { ...sample.cards[0].body, fairPlay: { ...sample.cards[0].body.fairPlay, timeouts: 0, acts: 999 } } };
  assert.notEqual(await cardIdOf(edited), edited.id);
});

test('the sample file is the generator\'s output, marked as a sample, with ranked and provisional Generals and all three tiers', () => {
  assert.deepEqual(JSON.parse(JSON.stringify(sampleHall())), sample, 'run: node scripts/ai-general-hall-sample.mjs');
  // (verify-703-delta) the file's `rated` says what the rating did: tier A, not flagged for timeouts, not a smoke match
  for (const c of sample.cards) assert.equal(c.rated, c.tier === 'A' && !c.body.fairPlay.flagged && c.body.match.smoke !== true, c.id);
  assert.ok(sample.cards.some(c => c.tier === 'A' && c.body.fairPlay.flagged && c.rated === false), 'a flagged A card is in the sample, shown as not rated');
  assert.equal(sample.sample, true);
  assert.ok(sample.leaderboard.some(r => r.ranked) && sample.leaderboard.some(r => !r.ranked));
  assert.deepEqual([...new Set(sample.cards.map(c => c.tier))].sort(), ['A', 'B', 'C']);
  assert.ok(sample.generals.every(g => g.playKey === undefined));
});

test('no surface word: the hall file, the page\'s text tables and the page HTML (owner decision 5)', () => {
  assert.deepEqual(surfaceProblems(sample), []);
  assert.deepEqual(surfaceProblems(TEXT), []);
  const html = readFileSync(`${WEB}frontier/hall.html`, 'utf8').replace(/<[^>]+>/g, ' ');
  assert.equal(bannedWordIn(html), null);
  // the page's code strings too (identifiers aside: every quoted string)
  const src = stripComments(readFileSync(`${WEB}frontier/hall/hall.mjs`, 'utf8'));
  for (const m of src.matchAll(/'([^'\\\n]{2,})'|`([^`\\]{2,})`/g)) assert.equal(bannedWordIn(m[1] ?? m[2]), null, m[0]);
});

test('the page\'s words: every key in Japanese and in English, nested tables too (the words are a JSON file the page fetches)', () => {
  const shape = v => (v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, shape(x)])) : typeof v);
  assert.deepEqual(Object.keys(TEXT).sort(), ['en', 'ja']);
  assert.deepEqual(shape(TEXT.en), shape(TEXT.ja));
  const empty = []; const walk = (v, p) => { if (typeof v === 'string') { if (!v && !p.endsWith('.match')) empty.push(p); } else for (const [k, x] of Object.entries(v)) walk(x, `${p}.${k}`); };
  walk(TEXT, '$'); assert.deepEqual(empty, []);
  for (const k of ['lanterns', 'garland', 'plume', 'pennon', 'gilt', 'laurel']) assert.ok(TEXT.ja.looks[k] && TEXT.en.looks[k], k);
});

test('?data= names only a relative .json file under the page; ?lang= picks the language', () => {
  assert.equal(dataPath('?data=hall/arena-2026-12.json'), 'hall/arena-2026-12.json');
  for (const bad of ['?data=https://x.example/h.json', '?data=//x.example/h.json', '?data=../secret.json', '?data=/abs.json', '?data=hall/../../x.json', '?data=hall/x.js', '']) assert.equal(dataPath(bad), 'hall/hall-sample.json', bad);
  assert.deepEqual([langOf('?lang=en'), langOf('?lang=ja', 'en-US'), langOf('', 'en-US'), langOf('', 'ja-JP'), langOf('?lang=fr', 'en')], ['en', 'ja', 'en', 'ja', 'en']);
});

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

test('first load: the hall is its own page — no static import from the game reaches it, and it imports nothing', () => {
  for (const entry of [`${WEB}frontier/app.mjs`, fileURLToPath(new URL('../demo/src/page-app.mjs', import.meta.url))]) {
    const c = staticClosure(entry);
    assert.ok(c.size > 50, `${entry}: the walk reaches the page`);
    assert.ok(![...c].some(f => f.includes(`${WEB}frontier/hall/`)), `${entry} reaches the hall statically`);
  }
  const src = stripComments(readFileSync(`${WEB}frontier/hall/hall.mjs`, 'utf8'));
  assert.doesNotMatch(src, /^\s*import\s/m);
  assert.doesNotMatch(src, /import\(/);
  assert.doesNotMatch(src, /localStorage|sessionStorage|AudioContext|new Audio|\.play\(/);
  assert.match(readFileSync(`${WEB}frontier/hall.html`, 'utf8'), /<script type="module" src="hall\/hall\.mjs"><\/script>/);
});

test('verify-pr703: the language link keeps the hall file; a missing file is answered in words; the leaderboard scrolls by keyboard', () => {
  const page = readFileSync(new URL('../../permutation-server/web/frontier/hall/hall.mjs', import.meta.url), 'utf8');
  assert.ok(page.includes("a.href = `?lang=${other}${data ? `&data=${encodeURIComponent(data)}` : ''}`"), 'the other language of the same file');
  assert.ok(page.indexOf('if (t.ok) text = await t.json();') < page.indexOf('if (!t.ok || !r.ok) throw'), 'the words are read before the data file is judged');
  const html = readFileSync(new URL('../../permutation-server/web/frontier/hall.html', import.meta.url), 'utf8');
  assert.ok(html.includes('<div class="hall-table-wrap" tabindex="0" role="region" aria-labelledby="hall-board-h">'));
});

test('Q-AIM-15 (c): the hall is not published on Pages until real records exist — the demo build skips it, check.mjs holds it out', () => {
  const build = readFileSync(new URL('../demo/build.mjs', import.meta.url), 'utf8');
  const m = /^const SKIP = (\[.*\]);$/m.exec(build);
  assert.ok(m, 'build.mjs SKIP list');
  // (resume-pr703: the build's `--arena-walk` flag, OFF by default, keeps the hall in — r0ze's live-checkable walkthrough)
  const skipWith = flag => { const opt = { 'arena-walk': flag }; return eval(m[1]); }; // eslint-disable-line no-unused-vars
  const SKIP = skipWith(false);
  for (const f of ['/x/web/frontier/hall.html', '/x/web/frontier/hall', '/x/web/frontier/hall/hall.mjs', '/x/web/frontier/hall/hall-sample.json', '/x/web/frontier/hall/arena-walk.json']) assert.ok(SKIP.some(re => re.test(f)), f);
  for (const f of ['/x/web/frontier/index.html', '/x/web/frontier/hallway.png', '/x/web/frontier/halls/x.mjs', '/x/web/frontier/app.mjs']) assert.ok(!SKIP.some(re => re.test(f)), f);
  const ON = skipWith(true);
  for (const f of ['/x/web/frontier/hall.html', '/x/web/frontier/hall/hall.mjs', '/x/web/frontier/hall/arena-walk.json']) assert.ok(!ON.some(re => re.test(f)), `--arena-walk keeps ${f}`);
  assert.match(build, /'arena-walk': \{ type: 'boolean', default: false \}/, 'the flag is off unless given');
  const check = readFileSync(new URL('../demo/check.mjs', import.meta.url), 'utf8');
  assert.match(check, /is not in dist\/ \(Q-AIM-15\)/);
  assert.match(check, /if \(opt\['arena-walk'\]\) check\(/);
});
