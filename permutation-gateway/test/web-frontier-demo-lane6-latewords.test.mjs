// THE GOAL CARD'S LATER WORDS COME AFTER THE FIRST LOAD (lane 6, 2026-12-26: demo/src/goalwords-late.mjs, in the page's late chunk).
//   - before they are here, or when they cannot be had, the card is whole: what it said before there were such words, nothing false,
//     no council that never comes, no "undefined"; a notice made of them is not told, every other one is;
//   - that notice waits: once the words are here it is told, if it is still so, and told once;
//   - both languages have the same entries, and the page has them from its one late chunk, never with its first load.
// Keyless: no server, no browser. The first test starts without the words: keep it first.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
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
  // (a castle taken when it can no longer be held long enough)
  const after = at(60), theirs = after.castles.find(x => x.nation !== ME && x.holder !== ME);
  out.push(at(59), { ...after, castles: after.castles.map(x => (x === theirs ? { ...x, holder: ME, since: after.turn } : x)) });
  const g = at(50), c = g.castles[ME], place = { p: c.p, q: c.q, tile: c.tile }, e = g.exploration, road = (rules, own) => Array.from({ length: rules.maxOnRoad }, (_, k) => ({ id: 700 + k, ...own, hex: { q: 0, r: 0 }, load: 50, cargo: [50, 0, 0], mat: 0, units: 50, arrive: g.turn + 2 + k, route: [] }));
  out.push({ ...g, exploration: { ...e, holder: ME, since: g.turn - e.rules.holdBells } });
  out.push({ ...g, economy: { ...g.economy, onRoad: g.economy.rules.maxOnRoad, caravans: road(g.economy.rules, { nation: ME }) } });
  out.push({ ...g, diplomacy: { ...g.diplomacy, caravans: road(g.diplomacy.rules, { from: ME, to: 1 }) } });
  out.push({ ...g, castles: g.castles.map(x => (x === c ? { ...x, holder: ME } : x)), inbound: [{ host: '5', castle: { nation: ME, ...place }, nation: 0, troops: 183, arrive: g.turn + 2, guard: 110 }],
    stood: [{ host: '9', nation: ME, unit: 0, mine: true, what: 'castle', whose: ME, at: place, had: 200, left: 40, end: 'home', by: [0], bell: g.turn - 1 }],
    routs: [{ host: '7', unit: 0, bell: g.turn - 1, told: g.turn, what: 'village', nation: 4, at: { p: 1, q: 1, tile: 3 }, sent: 300, left: 150, why: 'Shielded', until: null }] });
  return out;
}

test('without the late words the card is whole and says nothing false, and no notice made of them is told; with them everything is', async () => {
  const records = await moments(), broken = /undefined|NaN|\[object|null/;
  /** Every record's card and what is new in it since the one before (and since a record without its armies), in one language. */
  const look = l => inLang(l, () => records.map((g, i) => ({ card: plain(GOAL.cardHtml(GOAL.cardModel(g), WORDS[l])),
    alerts: [records[i - 1], { ...g, inbound: [], stood: [], routs: [] }].filter(Boolean).flatMap(prev => GOAL.goalAlerts(prev, g)).map(a => ({ a, told: GOAL.tellable(a), words: GOAL.tellable(a) ? GOAL.alertNotice(a).words[l] : null })) })));
  assert.equal(WORDS.en.warnInbound, undefined);
  const bare = { en: look('en'), ja: look('ja') };
  for (const x of [...bare.en, ...bare.ja]) {
    assert.doesNotMatch(x.card, broken);
    assert.doesNotMatch(x.card, /Not won yet|まだ勝ちは|No council meets again|会議はもう開かれません/);
    for (const a of x.alerts) if (a.told) { assert.ok(a.words); assert.doesNotMatch(a.words, broken, a.a.kind); assert.ok(!(a.a.kind === 'captured' && a.a.late), 'no promise that the castle will count'); }
  }
  // the looks that missed something: an army sets out for the castle, and another host was turned away; then the words come
  const base = records.find(g => g.turn - g.posted === 30), castle = { nation: ME, p: base.castles[ME].p, q: base.castles[ME].q, tile: base.castles[ME].tile }, none = { inbound: [], stood: [], routs: [] };
  const later = (k, x) => ({ ...base, ...none, turn: base.turn + k, ...x }), army = arrive => ({ host: '5', castle, nation: 0, troops: 183, arrive, guard: 110 });
  const rout = { host: '7', unit: 0, bell: base.turn, told: base.turn + 1, what: 'village', nation: 4, at: { p: 1, q: 1, tile: 3 }, sent: 300, left: 150, why: 'Shielded', until: null };
  const g1 = later(1, { inbound: [army(base.turn + 4), { ...army(base.turn + 2), host: '6' }], routs: [rout] }), g2 = later(2, { inbound: g1.inbound, routs: [rout] }), g3 = later(3, { inbound: [g1.inbound[0]], routs: [rout] }), told = new Set();
  const m1 = GOAL.newsOf(later(0), g1, [], {}, told), m2 = GOAL.newsOf(g1, g2, [], {}, told, m1.owed);
  assert.deepEqual([m1.fresh.length, m2.fresh.length], [0, 0]);
  assert.equal(m2.owed.turn, base.turn, 'the record they were missed at stands');
  GOAL.takeLateWords(lateWords);
  const m3 = GOAL.newsOf(g2, g3, [], {}, told, m2.owed), said = m3.fresh.map(a => inLang('en', () => GOAL.alertNotice(a).words.en));
  assert.deepEqual(m3.fresh.map(a => a.kind).sort(), ['castleIn', 'routed'], said.join(' / '));
  assert.ok(said.some(w => w.includes(`183 troops, arriving turn ${base.turn + 4}.`)) && !said.some(w => w.includes(`turn ${base.turn + 2}`)), `only the army that is still on its way: ${said.join(' / ')}`);
  assert.equal(m3.owed, null);
  for (const a of m3.fresh) told.add(a.key);
  assert.deepEqual(GOAL.newsOf(g3, later(4, { inbound: g3.inbound, routs: [rout] }), [], {}, told, m3.owed), { fresh: [], owed: null }, 'told once');
  const full = { en: look('en'), ja: look('ja') }, kinds = new Set();
  let more = 0, closed = 0;
  for (const l of ['en', 'ja']) for (const [i, x] of full[l].entries()) {
    const b = bare[l][i];
    assert.doesNotMatch(x.card, broken);
    if (x.card.length > b.card.length) more++;
    if (/No council meets again|会議はもう開かれません/.test(x.card)) { closed++; assert.doesNotMatch(b.card, /Next council|次の会議/, 'without the words: no council that never comes'); }
    assert.equal(x.alerts.length, b.alerts.length, 'what is new is found either way');
    for (const [k, a] of x.alerts.entries()) { assert.ok(a.told); assert.doesNotMatch(a.words, broken, a.a.kind); if (b.alerts[k].told) assert.ok(a.words.startsWith(b.alerts[k].words), a.words); else kinds.add(a.a.kind); }
  }
  assert.ok(more > 10 && closed > 0, `${more} cards say more, ${closed} of them that no council comes`);
  assert.deepEqual(['captured', 'castleIn', 'decides', 'held', 'routed', 'stoodLost'].filter(k => k !== 'decides' && !kinds.has(k)), [], [...kinds].join(' '));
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

test('the page has them from its one late chunk: no part of the first load, there before the card\'s first record, asked for once more after a failed fetch', async () => {
  assert.match(src('pathfx-lazy.mjs'), /^export \{ lateWords \} from '\.\/goalwords-late\.mjs';$/m);
  assert.equal((await import('../demo/src/pathfx-lazy.mjs')).lateWords, lateWords);
  for (const f of readdirSync(new URL('../demo/src/', import.meta.url)).filter(f => f.endsWith('.mjs') && f !== 'pathfx-lazy.mjs')) assert.doesNotMatch(src(f), /(?:from |import\()'[^']*goalwords-late\.mjs'/, f);
  // (the card's first record waits for the chunk's first try, and its retry brings the words too: web-frontier-demo-lazy-pathfx and -fix-lp76)
  const g = src('goalhud.mjs'), poll = g.slice(g.indexOf('async function pollOnce()'), g.indexOf('const end = last?.result', g.indexOf('async function pollOnce()')));
  assert.match(g, /const pathModsOf = x => \{\n  if \(x\.lateWords\) takeLateWords\(x\.lateWords\);/);
  assert.ok(poll.indexOf('await pathFxReady()') > 0 && poll.indexOf('await pathFxReady()') < poll.indexOf('last = live?.goal'), 'the chunk before the first record');
  assert.match(poll, /\n      if \(last\) \{ await warn\(live, last\);/, 'every record is looked at, from the first');
});
