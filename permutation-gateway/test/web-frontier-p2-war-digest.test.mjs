// p2-ai-residents-chronicle (2026-12-23): the "Recent wars & expansions" digest over the chronicle and the spectator
// page (permutation-server/web/frontier/screens/digest.mjs) — who is fighting whom, which castles and keeps changed
// hands, which nations are surging. Display only.
//   - extraction: keep contests and captures (the herald's conquest events), the demo's castles changing hands, clashes,
//     villages founded; the goal's "held long" / "ended" lines and a clash without engagements are not events;
//   - sorting and deduplication: newest first, a thing told once however often its record is seen, one line a pair of
//     nations, the surge score's order;
//   - empty and fog states: nothing to tell says so (spectator) or adds nothing (chronicle); under the fog nothing out
//     of sight is told and a clash names no nation;
//   - both languages, and none of the words a player-facing text must not carry.
// Keyless: pure functions of records and the page's source; nothing is signed, nothing is fetched.
import { test, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { setLang } from '../../permutation-server/web/lang.mjs';
import * as D from '../../permutation-server/web/frontier/screens/digest.mjs';
import * as C from '../../permutation-server/web/frontier/screens/chronicle.mjs';
import * as W from '../../permutation-server/web/frontier/screens/spectate.mjs';
import * as F from '../../permutation-server/web/frontier/map/fog.mjs';
import * as S from '../../permutation-server/web/frontier/map/survey.mjs';
import EN from '../../permutation-server/web/lang/en-frontier-play.mjs';

afterEach(() => { setLang('ja'); F.resetFogNow(); });
const src = f => readFileSync(new URL(f, import.meta.url), 'utf8');
const text = h => String(Array.isArray(h) ? h.join(' ') : h).replace(/<[^>]+>/g, ' ').replace(/&amp;/g, '&').replace(/&#39;/g, "'").replace(/\s+/g, ' ');
const rec = (seq, record) => ({ seq: String(seq), record });
const FORBIDDEN = /wallet|connect|sign-up/i;

// nations: 0 Aster, 1 Borealis, 2 Cinder, 3 Dunmar, 4 Ember, 5 Fjordal
const KEEPS = [
  { seq: '1', bell: 70, kind: 'keep_contest', p: 2, q: 0, from: 1, to: 3 },
  { seq: '2', bell: 74, kind: 'keep_taken', p: 2, q: 0, from: 1, to: 3 },
  { seq: '3', bell: 72, kind: 'keep_broken', p: 0, q: 2, from: 5, to: 2 },
];
const CASTLES = [
  { key: 'castle:4:3:73', seq: 'dg-castle:4:3:73', bell: 73, nation: 4, holder: 3, from: null, p: 0, q: -1, tile: 30, mine: false, words: { ja: 'ダンマールがエンバーの城を奪った', en: "Dunmar took Ember's castle" } },
  { key: 'long:4:3:73', seq: 'dg-long:4:3:73', bell: 78, nation: 4, holder: 3, from: null, p: 0, q: -1, tile: 30, mine: false, words: { ja: '長く守った', en: 'held long' } },
  { key: 'end:79', seq: 'dg-end:79', bell: 79, nation: null, holder: 3, from: null, p: null, q: null, tile: null, mine: false, words: { ja: '終わり', en: 'over' } },
];
const LOG = [
  rec(9, { name: 'HOME_PLACED', p: 3, q: 0, site: 1, citizen_tag: 9n, bell: 75 }),
  rec(10, { name: 'CLASH', p: 2, q: 0, bell: 76, engagements: 2 }),
  rec(11, { name: 'CLASH', p: 1, q: 1, bell: 77, engagements: 0 }),
  rec(12, { name: 'DEPART', host_id: 5n, origin_p: 2, origin_q: 0, origin_tile: 12, arrive_bell: 79, bell: 77 }),
];
const WORLD = (extra = {}) => ({ nowBell: 80, chronicle: LOG, chronicleRead: { ok: true }, conquest: { events: KEEPS }, demoCastles: CASTLES, ...extra });

test('extraction: contests, captures, castles, clashes and founded villages — and nothing else', () => {
  const ev = D.digestEvents(WORLD());
  const kinds = ev.map(e => e.kind).sort();
  assert.deepEqual(kinds, ['castle', 'clash', 'contest', 'founded', 'taken']);
  assert.ok(!ev.some(e => e.key.includes('long:') || e.key.includes('end:')), 'the goal\'s "held long" and "ended" lines are not captures');
  assert.ok(!ev.some(e => e.kind === 'clash' && e.p === 1), 'a clash record with no engagement is not a clash');
  const castle = ev.find(e => e.kind === 'castle');
  assert.deepEqual([castle.from, castle.to, castle.tile], [4, 3, 30], 'a first capture is taken from the castle\'s own nation');
  const founded = ev.find(e => e.kind === 'founded');
  assert.ok(Number.isInteger(founded.to) && founded.to >= 0 && founded.to < 6, 'a first home is its province\'s nation\'s');
  assert.deepEqual(ev.find(e => e.kind === 'clash').nations, [], 'no overview read: a clash names no nation');
});

test('who is fighting whom: one line a pair of nations, the latest first, counted', () => {
  const d = D.warDigest(WORLD());
  assert.deepEqual(d.fights.map(f => [f.a, f.b, f.count, f.bell]), [[1, 3, 2, 74], [3, 4, 1, 73]]);
  assert.deepEqual(d.changes.map(c => [c.kind, c.from, c.to, c.bell]), [['taken', 1, 3, 74], ['castle', 4, 3, 73]], 'newest first');
  assert.equal(d.empty, false);
  // a clash in a province where exactly two nations hold villages names them
  const ov = new Map([[2, { ring: 2, bell: 76, provinces: [{ p: 2, q: 0, owners: [1, 5, 7], sites: [1, 1, 0], keepTile: 40 }] }]]);
  const d2 = D.warDigest(WORLD({ overviews: ov, conquest: { events: [] }, demoCastles: [] }));
  assert.deepEqual(d2.fights.map(f => [f.a, f.b, f.bell]), [[1, 5, 76]]);
});

test('sorting: fights by latest turn then count; changes newest first; surging by score, ties by captures then nation', () => {
  const events = [
    { seq: 'a', bell: 50, kind: 'keep_taken', p: 1, q: 0, from: 0, to: 2 },
    { seq: 'b', bell: 60, kind: 'keep_taken', p: 1, q: 1, from: 4, to: 5 },
    { seq: 'c', bell: 60, kind: 'keep_contest', p: 1, q: 2, from: 0, to: 1 },
    { seq: 'd', bell: 60, kind: 'keep_contest', p: 1, q: 3, from: 1, to: 0 },
    { seq: 'e', bell: 55, kind: 'keep_taken', p: 2, q: 2, from: 0, to: 2 },
  ];
  const d = D.warDigest({ nowBell: 61, conquest: { events } });
  assert.deepEqual(d.fights.map(f => `${f.a}-${f.b}:${f.count}@${f.bell}`), ['0-1:2@60', '4-5:1@60', '0-2:2@55']);
  assert.deepEqual(d.changes.map(c => c.bell), [60, 55, 50]);
  assert.deepEqual(d.surging.map(s => [s.faction, s.taken, s.lost, s.score]), [[2, 2, 0, 4], [5, 1, 0, 2]], 'Aster and Ember only lost: not surging');
  assert.ok(d.fights.length <= D.DIGEST_LIMITS.fights && d.changes.length <= D.DIGEST_LIMITS.changes && d.surging.length <= D.DIGEST_LIMITS.surging);
});

test('deduplication: a record seen twice is told once; limits hold', () => {
  const twice = WORLD({ conquest: { events: [...KEEPS, ...KEEPS] }, demoCastles: [...CASTLES, ...CASTLES], chronicle: [...LOG, ...LOG] });
  assert.deepEqual(D.warDigest(twice), D.warDigest(WORLD()));
  assert.equal(D.digestEvents(twice).length, D.digestEvents(WORLD()).length);
  const many = Array.from({ length: 30 }, (_, i) => ({ seq: `m${i}`, bell: 100 + i, kind: 'keep_taken', p: i, q: 0, from: i % 2, to: 2 + (i % 4) }));
  const d = D.warDigest({ conquest: { events: many } });
  assert.equal(d.changes.length, D.DIGEST_LIMITS.changes);
  assert.equal(d.changes[0].bell, 129);
  assert.ok(d.fights.length <= D.DIGEST_LIMITS.fights && d.surging.length <= D.DIGEST_LIMITS.surging);
});

test('"recent" is the last DIGEST_WINDOW turns; a record from before the first turn has no turn to tell', () => {
  const old = { seq: 'o', bell: 10, kind: 'keep_taken', p: 5, q: 0, from: 0, to: 1 };
  const pre = { seq: 'p', bell: 0xffffffff, kind: 'keep_taken', p: 6, q: 0, from: 0, to: 1 };
  const d = D.warDigest(WORLD({ nowBell: 10 + D.DIGEST_WINDOW, conquest: { events: [...KEEPS, old, pre] } }));
  assert.ok(!d.changes.some(c => c.p === 5 || c.p === 6));
  assert.equal(D.warDigest({ nowBell: 11, conquest: { events: [old] } }).changes.length, 1);
});

test('the spectator\'s filters: one nation, one turn', () => {
  const byNation = D.warDigest(WORLD(), { faction: 4 });
  assert.deepEqual(byNation.fights.map(f => [f.a, f.b]), [[3, 4]]);
  assert.deepEqual(byNation.changes.map(c => c.kind), ['castle']);
  assert.deepEqual(byNation.surging, [], 'Ember lost a castle: not surging');
  const byTurn = D.warDigest(WORLD(), { bell: 74 });
  assert.deepEqual(byTurn.changes.map(c => c.bell), [74]);
  assert.deepEqual(D.warDigest(WORLD(), { bell: 3 }).empty, true);
});

test('empty state: the chronicle adds nothing, the spectator says "no big moves yet"; an unread record says neither', () => {
  const quiet = { nowBell: 5, chronicle: [rec(1, { name: 'PROVINCE_OPEN', p: 0, q: 1, bell: 4, site_count: 3 })], chronicleRead: { ok: true } };
  assert.equal(D.warDigest(quiet).empty, true);
  assert.equal(String(D.renderDigest(quiet)), '');
  assert.doesNotMatch(String(C.render(quiet)), /war-digest/);
  assert.match(String(C.render(quiet)), /chronicle-card/);
  assert.match(text(D.renderDigest(quiet, { showEmpty: true })), /まだ大きな動きはありません/);
  setLang('en');
  assert.match(text(D.renderDigest(quiet, { showEmpty: true })), /Recent wars & expansions No big moves yet/);
  assert.match(text(W.render({ ...quiet, watch: {} })), /No big moves yet/);
  for (const nothing of [{}, { chronicle: [] }, { conquest: { events: [] }, demoCastles: [] }, null]) assert.equal(D.warDigest(nothing).empty, true);
  // nothing read yet: the digest does not claim "nothing happened"
  assert.doesNotMatch(text(W.render({ watch: {} })), /No big moves yet|Recent wars/);
});

test('the card: three parts, each line a button to its place, both languages, the viewer\'s nation marked', () => {
  const FS = WORLD({ citizen: { faction: 3 } });
  const ja = String(D.renderDigest(FS));
  assert.match(ja, /class="vcard war-digest"/);
  assert.deepEqual([...ja.matchAll(/data-part="([a-z]+)"/g)].map(m => m[1]), ['fights', 'changes', 'surging']);
  assert.match(ja, /data-act="chron-go" data-p="0" data-q="-1" data-tile="30"/, 'a castle line flies to the castle\'s own tile');
  assert.match(ja, /data-act="chron-go" data-p="2" data-q="0"/);
  assert.match(text(ja), /最近の戦いと広がり いま戦っている国 ボレアリス 対 ダンマール （あなたの国） ターン 74 （2 回）/);
  assert.match(text(ja), /ダンマールがエンバーの城を奪った/);
  assert.match(text(ja), /ダンマール （あなたの国） がボレアリスの砦を奪った（.+）/);
  assert.match(text(ja), /勢いのある国 ダンマール 奪った拠点 2/);
  setLang('en');
  const en = text(D.renderDigest(FS));
  assert.match(en, /Recent wars & expansions Who is fighting whom Borealis vs Dunmar \(your nation\) Turn 74 \(2 times\)/);
  assert.match(en, /Castles and keeps that changed hands Dunmar \(your nation\) took Borealis's keep \(.+\) Turn 74/);
  assert.match(en, /Dunmar took Ember's castle/);
  assert.match(en, /Nations on the rise Dunmar strongholds taken: 2/);
  assert.doesNotMatch(en, /[぀-ヿ一-鿿]/, 'no Japanese left in the English card');
});

test('「（あなたの国）」 stands right after the viewer\'s own nation, whichever side it is on, in both languages', () => {
  const NAMES = { ja: ['アステル', 'ボレアリス', 'シンダー', 'ダンマール', 'エンバー', 'フィヨルダル'], en: ['Aster', 'Borealis', 'Cinder', 'Dunmar', 'Ember', 'Fjordal'] };
  const part = (h, k) => text(h.split(`data-part="${k}"`)[1].split('</ol>')[0]);
  for (let me = 0; me < 6; me++) for (let foe = 0; foe < 6; foe++) for (const l of ['ja', 'en']) {
    if (foe === me) continue;
    setLang(l);
    const N = NAMES[l], other = [0, 1, 2, 3, 4, 5].find(f => f !== me && f !== foe), mark = l === 'en' ? '(your nation)' : '（あなたの国）';
    const castle = (nation, holder) => ({ key: `castle:${nation}:${holder}:71`, bell: 71, nation, holder, from: null, mine: true, p: 0, q: -1, tile: 30, words: { ja: `${N[holder]}が${N[nation]}の城を奪った`, en: `${N[holder]} took ${N[nation]}'s castle` } });
    const keep = (bell, from, to) => ({ bell, kind: 'keep_taken', p: 2, q: 0, from, to });
    const h = String(D.renderDigest({ nowBell: 80, citizen: { faction: me }, conquest: { events: [keep(74, foe, me), keep(73, me, foe), keep(72, foe, other)] }, demoCastles: [castle(foe, me), castle(me, foe)] }));
    const fights = part(h, 'fights'), changes = part(h, 'changes');
    assert.ok(fights.includes(`${N[me]} ${mark}`) && !fights.includes(`${N[foe]} ${mark}`) && !fights.includes(`${N[other]} ${mark}`), fights);
    assert.equal(fights.split(mark).length, 2, fights);
    assert.equal(changes.split(mark).length, 5, changes);
    for (const line of l === 'en' ? [`${N[me]} ${mark} took ${N[foe]}'s keep (`, `${N[foe]} took ${N[me]}'s keep ${mark} (`, `${N[me]} ${mark} took ${N[foe]}'s castle Turn 71`, `${N[foe]} took ${N[me]}'s castle ${mark} Turn 71`]
      : [`${N[me]} ${mark} が${N[foe]}の砦を奪った（`, `${N[foe]}が${N[me]} ${mark} の砦を奪った（`, `${N[me]} ${mark} が${N[foe]}の城を奪った`, `${N[foe]}が${N[me]} ${mark} の城を奪った`]) assert.ok(changes.includes(line), `${line} in ${changes}`);
  }
  // words that do not name the viewer's nation keep the mark at their end; nobody's nation, no mark
  setLang('en');
  const odd = [{ ...CASTLES[0], mine: true, words: { ja: '城が奪われた', en: 'A castle fell' } }];
  assert.match(text(D.renderDigest({ nowBell: 80, citizen: { faction: 3 }, demoCastles: odd })), /A castle fell \(your nation\) Turn 73/);
  assert.doesNotMatch(text(D.renderDigest(WORLD())), /your nation/);
});

test('the chronicle carries the digest over its card; the spectator shows it once, at the top', () => {
  const FS = WORLD();
  const chron = String(C.render(FS));
  assert.ok(chron.indexOf('war-digest') >= 0 && chron.indexOf('war-digest') < chron.indexOf('chronicle-card'));
  assert.doesNotMatch(String(C.render(FS, { digest: false })), /war-digest/);
  const page = W.render({ ...FS, watch: {} }).map(String);
  assert.equal(page.join('').split('class="vcard war-digest"').length - 1, 1, 'once');
  assert.ok(page.findIndex(x => x.includes('war-digest')) < page.findIndex(x => x.includes('watch-hl-title')), 'before the highlights');
  // the spectator's nation filter reaches it, with the scope in its title
  setLang('en');
  const filtered = text(W.render({ ...FS, watch: { faction: 4 } }));
  assert.match(filtered, /Recent wars & expansions \(Ember\)/);
  assert.doesNotMatch(filtered, /Borealis vs Dunmar/);
});

test('fog: nothing out of sight is told, and a clash names no nation', () => {
  const VIEWER = 3, HOME = { p: 2, q: 0, tile: 7 };
  const SITES = Array.from({ length: 12 }, (_, j) => 7 + 2 * j);
  const terrainOf = () => ({ sites: SITES, terrain: Array(61).fill(0), names: ['Grassland'] });
  const prov = (p, q, over = {}) => ({ p, q, owners: Array(12).fill(7), sites: Array(12).fill(0), hosts: Array(7).fill(0), clash: false, dormant: false, opened: true, resolvedNext: 0,
    occupiers: Array(12).fill(7), siegeStates: Array(12).fill(0), siteKinds: Array(12).fill(3), keepTile: null, keepTroops: 0, immune: Array(12).fill(false), v1: new Uint8Array(24), ...over });
  const home = prov(2, 0, { keepTile: 40, keepTroops: 50, control: VIEWER }); home.owners[0] = VIEWER; home.sites[0] = 1; home.owners[1] = 0; home.sites[1] = 1;
  const far = prov(-2, 0, { keepTile: 30, keepTroops: 400, control: 0 }); far.owners[4] = 0; far.sites[4] = 1; far.owners[5] = 1; far.sites[5] = 1;
  const ov = new Map([[2, { ring: 2, bell: 40, provinces: [home, far, prov(0, -2, { keepTile: 30, control: 0 })] }]]);
  const mem = new Map(), storage = { get: k => mem.get(k) ?? null, set: (k, v) => { mem.set(k, v); return true; } };
  const sv = S.buildSurvey({ ringsOpen: 3, anchors: S.anchorsOf({ villages: [{ ...HOME, tier: 0 }] }) });
  sv.rev = 1; sv.ownHosts = new Set(); sv.villages = [{ ...HOME, tier: 0 }]; sv.faction = VIEWER;
  const FS = { mode: 'play', citizen: { faction: VIEWER }, holdings: [{ ...HOME, site: 0, tier: 0 }], nowBell: 41, overviews: ov, chronicleRead: { ok: true },
    conquest: { events: [{ kind: 'keep_contest', seq: 1, bell: 40, p: 0, q: -2, from: 0, to: 1 }, { kind: 'keep_taken', seq: 2, bell: 40, p: -2, q: 0, from: 0, to: 1 }] },
    chronicle: [rec(1, { name: 'CLASH', bell: 40, p: -2, q: 0 }), rec(2, { name: 'CLASH', bell: 40, p: 2, q: 0 }), rec(3, { name: 'SETTLE', outcome: 0, bell: 39, p: -2, q: 0, site: 5 })] };
  // without the fog: everything, with the nations of each clash
  const open = D.warDigest(FS);
  assert.deepEqual(open.fights.map(f => [f.a, f.b]).sort(), [[0, 1], [0, 3]]);
  assert.equal(open.changes.length, 1);
  assert.ok(open.surging.some(s => s.faction === 1));
  // under the fog (the viewer sees around its own village at 2,0 only)
  F.createFogger({ storage })({ active: true, survey: sv, overviews: ov, viewer: VIEWER, terrainOf, memKey: 'digest' });
  assert.equal(F.fogNow().on, true);
  const ev = D.digestEvents(FS);
  assert.ok(!ev.some(e => e.p === -2 || (e.p === 0 && e.q === -2)), `nothing at the unseen provinces: ${JSON.stringify(ev)}`);
  assert.ok(ev.some(e => e.kind === 'clash' && e.p === 2 && e.q === 0), 'the clash in sight (the viewer\'s own province) is still known');
  assert.ok(ev.every(e => e.kind !== 'clash' || e.nations.length === 0), 'a clash in sight names no nation under the fog');
  const fogged = D.warDigest(FS);
  assert.deepEqual([fogged.fights, fogged.changes, fogged.surging], [[], [], []]);
  assert.equal(String(D.renderDigest(FS)), '', 'the chronicle adds no card');
  assert.doesNotMatch(String(C.render(FS)), /war-digest/);
});

test('every Japanese text of the digest has its English, and no text carries a forbidden word', () => {
  const code = src('../../permutation-server/web/frontier/screens/digest.mjs');
  const keys = ['最近の戦いと広がり', '最近の戦いと広がり（{0}）', 'まだ大きな動きはありません', 'いま戦っている国', '持ち主が変わった城と砦', '勢いのある国', '対', '（{0} 回）',
    '{0}が砦を取った（{1}）', '{0}が砦を取った', '{0}が{1}の砦を奪った（{2}）', '{0}が{1}の砦を奪った', '奪った拠点 {0}', '新しい村 {0}', '失った拠点 {0}'];
  for (const k of keys) {
    assert.equal(typeof EN[k], 'string', `English for 「${k}」`);
    assert.doesNotMatch(EN[k], FORBIDDEN, k);
    assert.doesNotMatch(EN[k], /[぀-ヿ一-鿿]/, k);
  }
  // every L`…` of the module is one of those keys (or a shared one the tables already carry)
  const used = [...code.matchAll(/L`([^`]*)`/g)].map(m => m[1].replace(/\$\{[^}]*\}/g, (() => { let i = 0; return () => `{${i++}}`; })()));
  const shared = ['州 {0},{1}', 'ターン {0}', '（あなたの国）', '、'];
  for (const u of used) assert.ok(keys.includes(u) || shared.includes(u), `「${u}」 is in the test's list`);
  for (const l of ['ja', 'en']) {
    setLang(l);
    for (const FS of [WORLD({ citizen: { faction: 3 } }), { nowBell: 1 }]) assert.doesNotMatch(text(D.renderDigest(FS, { showEmpty: true })), FORBIDDEN);
  }
  assert.doesNotMatch(code.replace(/^\s*\/\/.*$/gm, ''), FORBIDDEN, 'the module\'s own code names none of them either');
});
