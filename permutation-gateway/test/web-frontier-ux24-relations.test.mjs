// ㉔-3 関係 (relations readable at a glance; display only): the relation of a village / host to the viewer, its mark of
// its own shape on the map's plates and pills (map/relation.mjs, map/plates.mjs, people/units.mjs), and the demo's
// Relations card (demo/src/relhud.mjs) built from what the map drew. Node only: no browser, nothing signed.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { setLang } from '../../permutation-server/web/lang.mjs';
import { RELATION_IDS, RELATION_TEXT, RELATION_HELP, RELATION_MARKS, calmPair, relationOf, relationSvg, allyWhy } from '../../permutation-server/web/frontier/map/relation.mjs';
import { plateModel, plateSize } from '../../permutation-server/web/frontier/map/plates.mjs';
import { pillSize } from '../../permutation-server/web/frontier/people/units.mjs';
import { relationsModel, relationsHtml, TEXT } from '../demo/src/relhud.mjs';

const src = f => readFileSync(new URL(f, import.meta.url), 'utf8');
const bit = (a, b) => 1n << BigInt(a * 8 + b);
// a canvas stand-in that measures text (8 px a character) and records nothing
const g = { font: '', measureText: s => ({ width: String(s).length * 8 }), save() {}, restore() {} };

test('relationOf: own, the same nation an ally, a pact bit an ally, no bit hostile, no nation neutral, no viewer none', () => {
  assert.equal(relationOf(1, 1, 0n, { mine: true }), 'own');
  assert.equal(relationOf(1, 1, 0n), 'ally', 'a nation-mate is never hostile (clash.rs: the same nation always)');
  assert.equal(relationOf(1, 4, 0n), 'hostile', 'no relation bit: they fight');
  assert.equal(relationOf(1, 4, bit(1, 4)), 'ally', 'bit a*8+b set: peace, NAP or alliance');
  assert.equal(relationOf(1, 4, bit(4, 1)), 'hostile', 'the viewer’s own row of the bit table is the one read');
  assert.equal(relationOf(1, 6, 0n), 'neutral', 'faction 6 (a camp’s garrison) is no nation');
  assert.equal(relationOf(null, 4, 0n), null, 'not joined / spectating: no relation is drawn');
  assert.equal(relationOf(1, 4, undefined), 'hostile');
  assert.equal(calmPair('0', 2, 2), true);
  assert.equal(calmPair(String(bit(2, 3)), 2, 3), true, 'relations may come as a decimal string');
  assert.equal(allyWhy(1, 1), 'nation'); assert.equal(allyWhy(1, 2), 'pact');
});

test('every relation has a mark of its OWN shape (not one shape in several colours): grayscale still tells them apart', () => {
  // the geometry of each mark with every colour removed: what is left in a grayscale picture
  const shape = rel => relationSvg(rel).replace(/(stroke|fill)="[^"]*"/g, '').replace(/class="[^"]*"/g, '');
  const shapes = RELATION_IDS.map(shape);
  assert.equal(new Set(shapes).size, 4, 'four distinct drawings once colour is gone');
  assert.match(relationSvg('hostile'), /M4\.5 4\.5l10\.8 10\.8/, 'hostile = crossed swords (glyphs.mjs swords; Civ VI’s war icon)');
  assert.equal((relationSvg('hostile').match(/<circle/g) ?? []).length, 2, 'a foe’s disc is ruled twice');
  assert.equal((relationSvg('ally').match(/<circle/g) ?? []).length, 3, 'ally = disc + two linked rings');
  assert.match(relationSvg('neutral'), /M7\.5 12h9/, 'neutral = a ring with a bar');
  assert.match(relationSvg('own'), /<rect[^>]*>.*<rect/, 'own = the gold double rule of the plate');
  assert.equal(RELATION_MARKS.own, null, 'own draws no badge on the map: the plate is already ruled twice in gold');
});

test('the relation words and key exist in English and Japanese', () => {
  setLang('ja');
  const ja = RELATION_IDS.map(id => [RELATION_TEXT[id](), RELATION_HELP[id]()]);
  setLang('en');
  const en = RELATION_IDS.map(id => [RELATION_TEXT[id](), RELATION_HELP[id]()]);
  assert.deepEqual(en.map(x => x[0]), ['You', 'Ally', 'Hostile', 'Neutral']);
  assert.deepEqual(ja.map(x => x[0]), ['あなた', '味方', '敵対', '中立']);
  for (const [w, h] of en) assert.doesNotMatch(w + h, /[぀-ヿ一-鿿]/, `no Japanese left in English: ${h}`);
  for (const [, h] of [...en, ...ja]) assert.doesNotMatch(h, /\bAI\b|season|シーズン/i, 'never "AI" in play (Q-UX-2), never "season"');
});

test('a plate carries the ally / hostile mark (and is wider for it); your own and the nation seats carry none', () => {
  setLang('en');
  const v = { p: 1, pq: 0, site: 2, tier: 1, garrison: 90, hosts: 0 };
  assert.equal(plateModel({ ...v, rel: 'hostile' }).rel, 'hostile');
  assert.equal(plateModel({ ...v, rel: 'ally' }).rel, 'ally');
  assert.equal(plateModel({ ...v, rel: 'own' }).rel, null);
  assert.equal(plateModel({ ...v, rel: null }).rel, null);
  const plain = plateSize(g, plateModel(v), 1), foe = plateSize(g, plateModel({ ...v, rel: 'hostile' }), 1);
  assert.equal(foe.rel, 'hostile');
  assert.equal(foe.w1 - plain.w1, 23, 'room for an 18-px mark and its gap at the name row’s end');
  const seat = plateSize(g, { name: 'Aster', chips: [], badges: [] }, 1);
  assert.equal(seat.rel, null);
});

test('a host pill carries the mark for an ally or a foe, not for your own (its gold rim says it)', () => {
  const base = pillSize(g, 1, { troops: 250 }).w;
  assert.equal(pillSize(g, 1, { troops: 250, rel: 'hostile' }).w - base, 17);
  assert.equal(pillSize(g, 1, { troops: 250, rel: 'ally' }).w - base, 17);
  assert.equal(pillSize(g, 1, { troops: 250, rel: 'own' }).w, base);
  assert.equal(pillSize(g, 1, { troops: 250, rel: null }).w, base);
});

test('the map passes the viewer and each province’s relations to the plates and pills (sprites.mjs)', () => {
  const s = src('../../permutation-server/web/frontier/map/sprites.mjs'), p = src('../../permutation-server/web/frontier/map/plates.mjs');
  assert.match(s, /this\.liveNow = \{ hosts, pills, tiles, constructions: builds, viewer: relViewer, relationsAt: /);
  assert.match(s, /paintPlates\(ctx, \{[^}]*viewer, relationsAt \}\)/);
  assert.match(p, /rel: u\.hero \? 'own' : relationOf\(viewer, u\.owner, relationsAt\(u\.p, u\.pq\)\)/);
  assert.match(p, /rel: tok\.own \? 'own' : relationOf\(viewer, tok\.faction, relationsAt\(tok\.p, tok\.q\)\)/);
});

// the map model's village tiles as map/sprites.mjs makes them
const tile = (owner, p, pq, site, extra = {}) => ({ state: 1, owner, p, pq, site, lv: 3, rel: 0n, ...extra });

test('the card lists what the map shows: yours, your nation’s others, pacts, wars (fighting now first), neutral', () => {
  setLang('en');
  const tiles = [tile(3, -1, -1, 2, { hero: true }), tile(3, -1, 0, 1), tile(5, -1, -1, 4), tile(1, -1, 0, 3), tile(2, 3, 3, 0, { lv: 1 }), { state: 0, owner: 255, p: 0, pq: 0, site: 1 }];
  const m = relationsModel({ viewer: 3, tiles, war: new Set(['-1,-1:1-3', '-1,-1:1-5']), camps: { v: 1, camps: [{ up: true }, { up: false }, { up: true }] }, travelers: { travelers: [{ id: 't', name: { en: 'Tamsin', ja: 'タムシン' }, visiting: true }] } }, 'en');
  assert.equal(m.joined, true);
  assert.equal(m.own.length, 1); assert.equal(m.mates.length, 1, 'the nation-mate’s village');
  assert.deepEqual(m.pacts, [], 'no bit set: no pact');
  assert.deepEqual(m.wars.map(w => w.nation), [1, 0, 2, 4, 5], 'the nation fighting you now first, then nation order');
  assert.equal(m.wars[0].fighting, true); assert.equal(m.wars.find(w => w.nation === 5).fighting, false, 'a 1-5 fight is not yours');
  assert.equal(m.wars.find(w => w.nation === 2).villages.length, 0, 'a village under the chart level has no plate on the map: not listed');
  assert.equal(m.wars.find(w => w.nation === 5).villages.length, 1);
  assert.equal(m.camps, 2, 'standing camps only');
  assert.deepEqual(m.travelers, [{ id: 't', name: 'Tamsin', visiting: true }]);
  // a pact bit in the province of your village: that nation is an ally, listed under pacts
  const withPact = relationsModel({ viewer: 3, tiles: tiles.map(t => ({ ...t, rel: bit(3, 5) })) }, 'en');
  assert.deepEqual(withPact.pacts.map(p => p.nation), [5]);
  assert.ok(!withPact.wars.some(w => w.nation === 5));
  // not joined: nothing about sides
  assert.equal(relationsModel({ viewer: null, tiles }, 'en').joined, false);
});

test('the card’s HTML: every row has its mark and its word, EN and JA, no "AI", no "season"', () => {
  const tiles = [tile(3, -1, -1, 2, { hero: true }), tile(5, -1, -1, 4)];
  for (const l of ['en', 'ja']) {
    setLang(l);
    const m = relationsModel({ viewer: 3, tiles, war: new Set(['-1,-1:3-5']), camps: { v: 1, camps: [{ up: true }] }, travelers: { travelers: [] } }, l);
    const h = relationsHtml(m, l);
    assert.doesNotMatch(h.replace(/<[^>]+>/g, ' '), /\bAI\b|season|シーズン/i);
    for (const row of h.match(/<p class="rel-row"[^]*?<\/p>/g)) assert.match(row, /<svg class="rel-mark rel-(own|ally|hostile|neutral)"/, 'a mark on every row');
    assert.equal((h.match(/data-rel="war"/g) ?? []).length, 5, 'five nations with no pact');
    assert.match(h, /data-nation="5" data-fighting="1"/);
    assert.equal((h.match(/data-rel-key="/g) ?? []).length, 4, 'the key names all four marks');
    assert.ok(h.includes(TEXT[l].noPacts));
    assert.ok(h.includes(RELATION_TEXT.hostile()));
    if (l === 'en') assert.doesNotMatch(h.replace(/<[^>]+>/g, ' '), /[぀-ヿ一-鿿]/, 'no Japanese in the English card');
  }
  setLang('en');
  assert.match(relationsHtml(relationsModel({ viewer: null }, 'en'), 'en'), /data-rel="nojoin"/);
  assert.equal(TEXT.en.button(2), 'Relations · 2 fighting you', 'the button counts the nations fighting you now, not every hostile one');
  assert.equal(TEXT.ja.button(2), '関係・2か国と交戦中');
  assert.equal(TEXT.ja.button(0), '関係');
});

test('the demo page starts the Relations card (page-app.mjs) and the card never stores or sends anything', () => {
  const app = src('../demo/src/page-app.mjs'), rel = src('../demo/src/relhud.mjs');
  assert.match(app, /import \{ startRelationsHud \} from '\.\/relhud\.mjs';/);
  assert.match(app, /startRelationsHud\(document, \{ FS: fstate\.FS \}\)/);   // (recs-lp41-43 Q-LP42-1 (a): it reads your villages from FS.holdings)
  assert.doesNotMatch(rel, /localStorage|sessionStorage|fetch\(|\.sign\(|section\?\.set/);
});

// (verify-pr381) the mark is really PAINTED on the plate and the pill, not only given room: a recording canvas counts the
// badge's disc (an arc of the badge's dark fill) — a plate or pill that drops the paintRelationBadge call goes red here
import { paintPlate } from '../../permutation-server/web/frontier/map/plates.mjs';
import { unitPill } from '../../permutation-server/web/frontier/people/units.mjs';
import { BADGE } from '../../permutation-server/web/frontier/map/relation.mjs';
function recorder() {
  const calls = [];
  const state = { font: '', fillStyle: '', strokeStyle: '', globalAlpha: 1, lineWidth: 1 };
  const g = new Proxy(state, {
    get(t, k) {
      if (k in t) return t[k];
      if (k === 'measureText') return s => ({ width: String(s).length * 8 });
      return (...a) => { calls.push({ fn: k, fill: t.fillStyle, a }); return undefined; };
    },
    set(t, k, v) { t[k] = v; return true; },
  });
  return { g, discs: () => calls.filter((c, i) => c.fn === 'fill' && c.fill === BADGE.fill && calls.slice(Math.max(0, i - 3), i).some(p => p.fn === 'arc')).length };
}
test('the relation mark is painted on a plate and a pill for an ally or a foe, and not for your own (verify-pr381)', () => {
  setLang('en');
  const v = { p: 1, pq: 0, site: 2, tier: 1, garrison: 90, hosts: 0 };
  for (const rel of ['hostile', 'ally', null]) {
    const r = recorder(), m = plateModel({ ...v, rel });
    paintPlate(r.g, 200, 200, m, plateSize(r.g, m, 1), { k: 1, faction: 2 });
    assert.equal(r.discs(), rel ? 1 : 0, `plate ${rel}: badge disc painted`);
  }
  for (const rel of ['hostile', 'ally', 'own', null]) {
    const r = recorder();
    unitPill(r.g, 200, 200, 1, { faction: 2, troops: 250, rel });
    assert.equal(r.discs(), rel === 'hostile' || rel === 'ally' ? 1 : 0, `pill ${rel}: badge disc painted`);
  }
});
