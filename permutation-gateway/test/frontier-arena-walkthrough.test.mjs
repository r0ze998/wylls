// AI General arena — the LIVE-CHECKABLE walkthrough (resume-pr703; scripts/ai-general-walkthrough.mjs): the real
// register / smoke / admit / card / check-card / hall code over scripted worlds, end to end; the file in the tree is its
// output; what the steps say is what happened; the page re-computes every card ID; its step words have no wallet /
// connect / sign-up word; `--serve` serves web/ read-only on one loopback port (here an ephemeral one) with the
// fresh run. Temp dirs only; no key, no chain.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { request } from 'node:http';
import { runWalkthrough, serveWalk, walkText, WALK_FILE, WALK_SCHEMA } from '../scripts/ai-general-walkthrough.mjs';
import { surfaceProblems } from '../src/frontier/arena/hall.mjs';
import { cardIdOf, editedCopy, fill, renderWalk, TEXT_FILE } from '../../permutation-server/web/frontier/hall/hall.mjs';

const WEB = new URL('../../permutation-server/web/', import.meta.url);
const TEXT = JSON.parse(readFileSync(new URL(`frontier/${TEXT_FILE}`, WEB), 'utf8'));
const FILE = readFileSync(WALK_FILE, 'utf8');
const walk = JSON.parse(FILE);

test('the walkthrough file in the tree is the script\'s output (deterministic): node scripts/ai-general-walkthrough.mjs', async () => {
  assert.equal(await walkText(), FILE);
  assert.equal(walk.walk.schema, WALK_SCHEMA);
  assert.equal(walk.walk.scripted, true);
});

test('the steps: four General IDs, two refusals by name, four trial matches (A) then admission, 40 matches, a caught edit, the hall', async () => {
  const st = walk.walk.steps, of = k => st.filter(x => x.step === k);
  assert.deepEqual(of('register').map(x => [x.name, x.status, x.version]), [['風林', 'registered', 1], ['白鷺', 'registered', 1], ['鉄壁', 'registered', 1], ['迅雷', 'registered', 1]]);
  assert.ok(of('register').every(x => /^G-[0-9A-Z]{12}$/.test(x.general)));
  assert.deepEqual([of('refusedWord')[0].code, of('refusedAdmit')[0].code], ['SurfaceWord', 'SmokeMatchRequired']);
  // every General smoke-tested once (not the first two twice), each card re-checked A, then admitted
  assert.deepEqual(of('smoke').map(x => x.general).sort(), of('register').map(x => x.general).sort());
  assert.ok(of('smoke').every(x => x.tier === 'A' && x.status === 'admitted'));
  const matches = of('match');
  assert.equal(matches.length, 40);
  for (const m of matches) {
    assert.equal(m.cards.length, 2);
    assert.notEqual(m.cards[0].general, m.cards[1].general);
    // every line of every card re-derived from the world's records, and the nation's land re-counted: tier A
    for (const c of m.cards) assert.deepEqual([c.tier, c.linesOk, c.nationOk], ['A', c.lines, true], `${m.world} ${c.general}`);
  }
  assert.ok(matches.some(m => m.fair.some(f => f.late > 0)), 'a General held an old context past the window');
  assert.deepEqual([of('tamper')[0].tier, of('tamper')[0].idOk], ['C', false]);
  // the hall: every card the third party re-checked; ranked and provisional Generals; a flagged card shown, not rated
  assert.equal(walk.cards.length, 80);
  assert.ok(walk.leaderboard.some(r => r.ranked) && walk.leaderboard.some(r => !r.ranked));
  assert.ok(walk.cards.some(c => c.tier === 'A' && c.body.fairPlay.flagged && c.rated === false));
  for (const c of walk.cards) assert.equal(await cardIdOf(c), c.id, c.id);
  assert.deepEqual(surfaceProblems(walk), []);
  assert.ok(walk.generals.every(g => g.playKey === undefined));
});

test('a fresh run in a temp dir gives the same file (the result is the code\'s, not hand-written)', async () => {
  const { mkdtempSync, rmSync } = await import('node:fs');
  const os = await import('node:os'), path = await import('node:path');
  const dir = mkdtempSync(path.join(os.tmpdir(), 'wylls-arena-walk-test-'));
  try { assert.deepEqual(JSON.parse(JSON.stringify(await runWalkthrough(dir))), walk); } finally { rmSync(dir, { recursive: true, force: true }); }
});

/** A small stand-in document: what renderWalk touches (no DOM library in this package). */
function fakeDoc(ids) {
  const mk = tag => ({ tag, className: '', textContent: '', hidden: false, children: [],
    append(...c) { this.children.push(...c); }, replaceChildren(...c) { this.children = c; } });
  const byId = Object.fromEntries(ids.map(i => [i, mk('x')]));
  return { getElementById: i => byId[i] ?? null, createElement: mk, byId };
}
const texts = n => [n.textContent, ...n.children.flatMap(texts)].filter(Boolean);

test('the page\'s step panel: both languages word every step; nothing shown for a hall file without steps; an edited copy fails its ID', async () => {
  for (const lang of ['ja', 'en']) {
    const doc = fakeDoc(['hall-walk-sec', 'hall-walk-h', 'hall-walk-note', 'hall-steps', 'hall-try']);
    const name = new Map(walk.generals.map(g => [g.id, g.persona.name]));
    renderWalk(doc, walk, TEXT[lang], id => name.get(id) ?? id);
    const said = texts(doc.byId['hall-steps']);
    assert.equal(doc.byId['hall-walk-sec'].hidden, false);
    assert.ok(said.length > 40 * 3, lang);
    assert.ok(said.every(s => !/\{\w+\}/.test(s)), `${lang}: every {slot} filled`);
    assert.ok(said.some(s => s.includes('風林')) && said.some(s => s.includes('match-40')));
    // (brief: no wallet / connect / sign-up words on what a player reads)
    for (const s of [...said, ...Object.values(TEXT[lang].walk)]) assert.doesNotMatch(s, /wallet|connect|sign[\s-]?up|log[\s-]?in|ウォレット|接続|サインアップ|ログイン|アカウント/i, s);
    const none = fakeDoc(['hall-walk-sec', 'hall-walk-h', 'hall-walk-note', 'hall-steps', 'hall-try']);
    renderWalk(none, { ...walk, walk: undefined }, TEXT[lang]);
    assert.equal(none.byId['hall-walk-sec'].hidden, true);
  }
  assert.equal(fill('{a} vs {b} {c}', { a: 1, b: 'x' }), '1 vs x {c}');
  const ed = editedCopy(walk);
  assert.notEqual(await cardIdOf(ed.cards[0]), ed.cards[0].id);
  assert.equal(await cardIdOf(walk.cards[0]), walk.cards[0].id, 'the file itself is not changed');
});

const get = (port, p, method = 'GET') => new Promise((resolve, reject) => {
  const r = request({ host: '127.0.0.1', port, path: p, method }, res => { let b = ''; res.on('data', d => (b += d)); res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, body: b })); });
  r.on('error', reject); r.end();
});

test('--serve: web/ read-only on 127.0.0.1 with the fresh walk file; no path out of web/, no write', async t => {
  const server = await serveWalk({ port: 0, walk: FILE });
  const port = server.address().port;
  t.after(() => new Promise(r => server.close(r)));
  const root = await get(port, '/');
  assert.deepEqual([root.status, root.headers.location], [302, '/frontier/hall.html?data=hall/arena-walk.json']);
  const page = await get(port, '/frontier/hall.html');
  assert.equal(page.status, 200); assert.match(page.body, /hall-walk-sec/);
  assert.equal((await get(port, '/frontier/hall/arena-walk.json')).body, FILE);
  assert.match((await get(port, '/frontier/hall/hall.mjs')).headers['content-type'], /text\/javascript/);
  for (const bad of ['/../package.json', '/frontier/%2e%2e/%2e%2e/permutation-gateway/package.json', '/frontier/nope.html']) assert.equal((await get(port, bad)).status, 404, bad);
  assert.equal((await get(port, '/frontier/hall.html', 'POST')).status, 405);
  assert.equal(server.address().address, '127.0.0.1');
});
