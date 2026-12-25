// THE GOAL CARD'S LATER WORDS COME AFTER THE FIRST LOAD (lane 6, 2026-12-26: demo/src/goalwords-late.mjs, a chunk of its own).
//   - before they are here, or when they cannot be had, the card is whole: what it said before there were such words, nothing false,
//     no council that never comes, no "undefined"; a notice made of them is not told, every other one is;
//   - they are asked for again half a minute after a failure, and from then on everything is said;
//   - both languages have the same entries, and the page fetches them by import(), never with its first load.
// Keyless: no server, no browser. The first test starts without the words: keep it first.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createHeadlessMatch } from '../mcp/headless-match.mjs';
import * as GOAL from '../demo/src/goalhud.mjs';
import { lateWords } from '../demo/src/goalwords-late.mjs';
import { lang, setLang } from '../../permutation-server/web/lang.mjs';

const ME = 2, NEED = 3, WORDS = GOAL.TEXT, plain = html => html.replace(/<[^>]+>/g, ' ').replace(/&#39;/g, "'").replace(/\s+/g, ' ').trim();
const inLang = (l, fn) => { const was = lang(); setLang(l); try { return fn(); } finally { setLang(was); } };
const src = f => readFileSync(new URL(`../demo/src/${f}`, import.meta.url), 'utf8');

/** A whole idle war's goal records (every third turn, all of the last third), and the moments the late words are for on top of them. */
async function moments() {
  const { live, port } = await createHeadlessMatch({ seed: 2, nation: ME }), war = [live.goal()]; let seq = 0;
  while (!live.goal().result && war.length < 90) { await port.submit({ requestId: `lane6-late-${String(++seq).padStart(6, '0')}`, turn: port.state().match.turn, orders: [], commit: true }); war.push(live.goal()); }
  const at = T => war.find(g => g.turn - g.posted === T), out = war.filter((g, k) => k % 3 === 0 || g.turn - g.posted > 48);
  /** `at(T)` with nation `n` holding three castles of others, long since turn 50 of the match. */
  const holding = (T, n) => {
    const r = structuredClone(at(T)), xs = r.castles.filter(c => c.nation !== n).slice(0, NEED), hold = r.rules.holdBells, longAt = r.posted + 50;
    for (const c of xs) { c.holder = n; c.since = longAt - hold; }
    Object.assign(r.progress.find(y => y.nation === n), { captured: NEED, capturedLong: r.turn >= longAt ? NEED : 0, reachAt: longAt, castles: xs.map(c => ({ ...c, from: c.since, longAt, held: Math.min(hold, r.turn - c.since), long: r.turn >= longAt })) });
    return Object.assign(r, { arriving: [] });
  };
  for (const n of [ME, 4]) for (const T of [49, 50, 51]) out.push(holding(T, n));
  const g = at(50), c = g.castles[ME], place = { p: c.p, q: c.q, tile: c.tile }, e = g.exploration, road = (rules, own) => Array.from({ length: rules.maxOnRoad }, (_, k) => ({ id: 700 + k, ...own, hex: { q: 0, r: 0 }, load: 50, cargo: [50, 0, 0], mat: 0, units: 50, arrive: g.turn + 2 + k, route: [] }));
  out.push({ ...g, exploration: { ...e, holder: ME, since: g.turn - e.rules.holdBells } });
  out.push({ ...g, economy: { ...g.economy, onRoad: g.economy.rules.maxOnRoad, caravans: road(g.economy.rules, { nation: ME }) } });
  out.push({ ...g, diplomacy: { ...g.diplomacy, caravans: road(g.diplomacy.rules, { from: ME, to: 1 }) } });
  out.push({ ...g, castles: g.castles.map(x => (x === c ? { ...x, holder: ME } : x)), inbound: [{ host: '5', castle: { nation: ME, ...place }, nation: 0, troops: 183, arrive: g.turn + 2, guard: 110 }],
    stood: [{ host: '9', nation: ME, unit: 0, mine: true, what: 'castle', whose: ME, at: place, had: 200, left: 40, end: 'home', by: [0], bell: g.turn - 1 }],
    routs: [{ host: '7', unit: 0, bell: g.turn - 1, told: g.turn, what: 'village', nation: 4, at: { p: 1, q: 1, tile: 3 }, sent: 300, left: 150, why: 'Shielded', until: null }] });
  return out;
}

test('without the late words the card is whole and says nothing false, and no notice made of them is told; half a minute later they are asked for again', async t => {
  const records = await moments(), broken = /undefined|NaN|\[object|null/;
  /** Every record's card and what is new in it since the one before (and since a record without its armies), in one language. */
  const look = l => inLang(l, () => records.map((g, i) => ({ card: plain(GOAL.cardHtml(GOAL.cardModel(g), WORDS[l])),
    alerts: [records[i - 1], { ...g, inbound: [], stood: [], routs: [] }].filter(Boolean).flatMap(prev => GOAL.goalAlerts(prev, g)).map(a => ({ a, told: GOAL.tellable(a), words: GOAL.tellable(a) ? GOAL.alertNotice(a).words[l] : null })) })));
  t.mock.timers.enable({ apis: ['setTimeout'] });
  assert.equal(await GOAL.loadLateWords(() => Promise.reject(new Error('offline'))), false);
  assert.equal(WORDS.en.warnInbound, undefined);
  const bare = { en: look('en'), ja: look('ja') };
  for (const x of [...bare.en, ...bare.ja]) {
    assert.doesNotMatch(x.card, broken);
    assert.doesNotMatch(x.card, /Not won yet|まだ勝ちは|No council meets again|会議はもう開かれません/);
    for (const a of x.alerts) if (a.told) { assert.ok(a.words); assert.doesNotMatch(a.words, broken, a.a.kind); }
  }
  assert.equal(await GOAL.loadLateWords(async () => ({ lateWords })), false, 'not asked for again at once');
  t.mock.timers.tick(30_000);
  assert.equal(await GOAL.loadLateWords(async () => ({ lateWords })), true);
  const full = { en: look('en'), ja: look('ja') }, kinds = new Set();
  let more = 0, closed = 0;
  for (const l of ['en', 'ja']) for (const [i, x] of full[l].entries()) {
    const b = bare[l][i];
    assert.doesNotMatch(x.card, broken);
    if (x.card.length > b.card.length) more++;
    if (/No council meets again|会議はもう開かれません/.test(x.card)) { closed++; assert.doesNotMatch(b.card, /Next council|次の会議/, 'without the words: no council that never comes'); }
    assert.equal(x.alerts.length, b.alerts.length, 'what is new is found either way');
    for (const [k, a] of x.alerts.entries()) { assert.ok(a.told); assert.doesNotMatch(a.words, broken, a.a.kind); if (b.alerts[k].told) assert.ok(a.words.startsWith(b.alerts[k].words) || a.a.late, a.words); else kinds.add(a.a.kind); }
  }
  assert.ok(more > 10 && closed > 0, `${more} cards say more, ${closed} of them that no council comes`);
  assert.deepEqual(['castleIn', 'decides', 'held', 'routed', 'stoodLost'].filter(k => k !== 'decides' && !kinds.has(k)), [], [...kinds].join(' '));
  for (const [k, w] of [[-3, /Another can leave in 2 turns/], [-2, /Another can leave in 2 turns/], [-1, /Aster arrives turn \d+ \(183 troops\)/]]) assert.match(full.en.at(k).card, w);
});

test('the late words: the same entries in both languages, no word the player never sees', () => {
  const say = n => `${n} turns`, { words: w } = lateWords({ turnsEn: say, whenEn: say, whenJa: say, manyEn: () => false, num: String, nationName: String });
  const shape = x => (x && typeof x === 'object' ? Object.fromEntries(Object.keys(x).sort().map(k => [k, shape(x[k])])) : typeof x);
  assert.deepEqual(shape(w.en), shape(w.ja));
  const late = src('goalwords-late.mjs'), [en, ja] = [late.slice(late.indexOf('\n    en: {'), late.indexOf('\n    ja: {')), late.slice(late.indexOf('\n    ja: {'), late.indexOf('\n  };'))].map(x => x.replace(/^\s*\/\/.*$/gm, ''));
  assert.ok(en.length > 2_000 && ja.length > 1_500);
  assert.doesNotMatch(en, /\bbell \d|\bsecret|beacon|\bsettle[ds]?\b|settlement|\bseed\b|site ticket|keeper|lamport|[\u3040-\u30ff\u4e00-\u9fff]/i);
  assert.doesNotMatch(ja, /第[\d,]+鐘|秘密|ビーコン|精算|乱数|入植希望|キーパー|ランポート|区画|M1/);
});

test('the page fetches them, and the world\'s advice, by import(): neither is part of the first load', () => {
  assert.match(src('goalhud.mjs'), /import\('\.\/goalwords-late\.mjs'\)/);
  assert.match(src('goalhud.mjs'), /import\('\.\.\/\.\.\/screens\/demoadvice\.mjs'\)/);
  for (const f of ['goalhud.mjs', 'page-app.mjs', 'boot.mjs']) assert.doesNotMatch(src(f), /from '[^']*(?:goalwords-late|demoadvice)\.mjs'/, f);
  assert.doesNotMatch(readFileSync(new URL('../screens/liveworld.mjs', import.meta.url), 'utf8'), /from '[^']*demoadvice\.mjs'/);
});
