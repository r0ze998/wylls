// recs-lp41-43 (owner r0ze 2026-12-02 12:04 「おまかせでがっつり」: every open question decided as its recommended option;
// options in inbox 2026-12-01-0408-loop-play42-questions.md; basis reports/research-path-guidance.md §4–6). Display only:
//
//   Q-LP42-1 (a)  the Relations card always lists your own villages; other nations' rows say "none on screen now"; the
//                 "fighting you" count is over every province the page has read (relhud.mjs relationsModel, rememberWar)
//   Q-LP42-2 (b)  the Relations button and the Travelers button are ONE group placed by one slot finder: they move together
//                 and Relations keeps its place beside Travelers (travelhud.mjs groupShapes / pickGroup)
//   Q-LP42-3 (a)  the selection sheet's nation chip on another nation's village carries the relation mark and word
//                 (hud/inspect.mjs, map/relation.mjs)
// Node only: no browser, no network, nothing signed.
import { test, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { setLang } from '../../permutation-server/web/lang.mjs';
import * as REL from '../demo/src/relhud.mjs';
import * as TRAV from '../demo/src/travelhud.mjs';

afterEach(() => setLang('ja'));
const src = f => readFileSync(new URL(f, import.meta.url), 'utf8');
const BANNED = /season|シーズン|\bAI\b/i;
const flat = x => [x].flat(Infinity).map(String).join('');
const text = x => flat(x).replace(/<svg[\s\S]*?<\/svg>/g, '').replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim();

// the viewer (nation 0) has one village at (2,0) site 1; the map shows nothing of it now (panned away): only a Cinder
// village far away
const HOME = { p: 2, q: 0, site: 1, tile: 20, state: 2, faction: 0 };
const FAR = { state: 1, owner: 2, p: 5, pq: -1, site: 3, lv: 3, rel: 0 };

for (const l of ['en', 'ja']) {
  test(`Q-LP42-1 (a) [${l}]: your own villages are listed when none is on screen; other rows add nothing then (no "yet", ui-trim-1217)`, () => {
    setLang(l);
    const m = REL.relationsModel({ viewer: 0, tiles: [FAR], war: new Set(), homes: [HOME] }, l);
    assert.equal(m.own.length, 1, 'the own village from the page\'s record of it');
    const html = REL.relationsHtml(m, l);
    const own = /<p class="rel-row" data-rel="own">([\s\S]*?)<\/p>/.exec(html)[1];
    assert.doesNotMatch(text(own), new RegExp(REL.TEXT[l].none), 'not "none in sight" for your villages');
    assert.match(text(own), new RegExp(m.own[0]));
    // the same village on screen too: named once
    const twice = REL.relationsModel({ viewer: 0, tiles: [FAR, { state: 1, owner: 0, p: 2, pq: 0, site: 1, lv: 3, hero: true }], homes: [HOME] }, l);
    assert.equal(twice.own.length, 1, 'one name, not two');
    // another nation with no village on screen: its name only (ui-trim-1217, owner r0ze 2026-12-17: 「いま画面にその国の村はありません」 stood on every such row)
    const none = /data-nation="1"[^>]*>([\s\S]*?)<\/p>/.exec(html)[1];
    assert.doesNotMatch(text(none), l === 'en' ? /on screen| — / : /画面に| — /);
    assert.equal(REL.TEXT[l].unseen, undefined);
    for (const row of html.match(/<p class="rel-row" data-rel="(war|pact)"[\s\S]*?<\/p>/g)) assert.doesNotMatch(text(row), l === 'en' ? /\byet\b/ : /まだ/);
    // other nations' villages still only from the screen: Cinder's far village named, nothing invented for the rest
    assert.equal(m.wars.find(w => w.nation === 2).villages.length, 1);
    assert.ok(m.wars.filter(w => w.nation !== 2).every(w => w.villages.length === 0));
    assert.doesNotMatch(text(html), BANNED);
  });
}

test('Q-LP42-1 (a): "fighting you" is counted over every province read — panning away keeps it; a province redrawn with no war drops it', () => {
  const mem = new Map();
  // home province (2,0) on screen with Ember (4) fighting the viewer (0)
  let war = REL.rememberWar(mem, { byProv: new Map([['2,0', []], ['3,0', []]]), war: new Set(['2,0:0-4']) });
  assert.deepEqual([...war], ['2,0:0-4']);
  // pan away: only far provinces drawn, with no war there — the home province's war stays
  war = REL.rememberWar(mem, { byProv: new Map([['9,9', []]]), war: new Set() });
  assert.deepEqual([...war], ['2,0:0-4']);
  const m = REL.relationsModel({ viewer: 0, tiles: [], war, homes: [HOME] }, 'en');
  assert.equal(m.wars.filter(w => w.fighting).length, 1, 'the button keeps "· 1 fighting you"');
  assert.equal(REL.TEXT.en.button(1), 'Relations · 1 fighting you');
  // back home, the clash is over there: dropped
  war = REL.rememberWar(mem, { byProv: new Map([['2,0', []]]), war: new Set() });
  assert.equal(war.size, 0);
  // the page's wiring: the card reads the remembered set and FS.holdings
  const s = src('../demo/src/relhud.mjs');
  assert.match(s, /rememberWar\(warMemory, \{ byProv: art\?\.modelNow\?\.byProv/);
  assert.match(s, /FS\.holdings/);
  assert.match(src('../demo/src/page-app.mjs'), /startRelationsHud\(document, \{ FS: fstate\.FS \}\)/);
});

test('Q-LP42-2 (b): one slot finder for the group — a row, else a column; Relations keeps the same offset from Travelers wherever the group goes', () => {
  const { groupShapes, pickGroup } = TRAV;
  const view = { w: 390, h: 844 }, tw = 96, th = 30, rw = 190, rh = 32;
  const shapes = groupShapes(tw, th, rw, rh);
  const offsets = new Set();
  for (const top of [120, 300, 520, 700]) {
    const g = pickGroup(shapes, () => [{ left: 8, top }], view);
    assert.equal(g.kind, 'row');
    offsets.add(`${g.parts[1].left - g.parts[0].left},${g.parts[1].top - g.parts[0].top}`);
    // Relations right of Travelers, 8 px apart, on one line
    assert.equal(g.parts[1].left, g.parts[0].left + tw + 8);
    assert.ok(Math.abs((g.parts[1].top + rh / 2) - (g.parts[0].top + th / 2)) <= 1);
  }
  assert.equal(offsets.size, 1, `one offset over four places (saw ${[...offsets]})`);
  // the row does not fit (a narrow window): the column — Relations 8 px under Travelers, same left
  const narrow = { w: 260, h: 844 };
  const c = pickGroup(shapes, () => [{ left: 8, top: 300 }], narrow);
  assert.equal(c.kind, 'col');
  assert.deepEqual(c.parts[1], { left: 8, top: 300 + th + 8 });
  // a HUD box over the row's Relations part: the next slot, both parts together (never Relations alone elsewhere)
  const hud = { l: 110, t: 110, r: 390, b: 160 };
  const g2 = pickGroup(shapes, () => [{ left: 8, top: 120 }, { left: 8, top: 400 }], view, [hud]);
  assert.equal(g2.top, 400);
  assert.equal(g2.parts[1].top - g2.parts[0].top, g2.kind === 'row' ? Math.round((Math.max(th, rh) - rh) / 2) - Math.round((Math.max(th, rh) - th) / 2) : th + 8);
  // the browser's own answer is asked of each part's box
  const asked = [];
  pickGroup(shapes, () => [{ left: 8, top: 200 }], view, [], b => { asked.push(b); return true; });
  assert.equal(asked.length, 2);
  assert.deepEqual(asked[1], { l: 8 + tw + 8, t: 200, r: 8 + tw + 8 + rw, b: 200 + rh });
  // nowhere: null (both hidden; relhud.mjs then places Relations alone)
  assert.equal(pickGroup(shapes, () => [{ left: 8, top: 900 }], view), null);
  // the page: travelhud places the Relations button with its own; relhud's own finder stands down while it does
  const t = src('../demo/src/travelhud.mjs'), r = src('../demo/src/relhud.mjs');
  assert.match(t, /pickGroup\(groupShapes\(w, h, rw, rh\), slotsFor/);
  assert.match(t, /rel\.dataset\.group = g\.kind/);
  assert.match(r, /if \(btn\.dataset\.group && tb\) at = \{ left: parseFloat\(btn\.style\.left\), top: parseFloat\(btn\.style\.top\) \};/);
  // (where the group stands now first: it moves only when it must)
  // (fix-chips-plate, owner Q-LP85-1 (a): but a desktop with the demo's tag has one fixed home, beside it)
  assert.match(t, /return home \? \[homeAt\(sh\)\] : \[now, \.\.\.\(innerWidth < 760/);
  // (a new width of either button is placed at once, not after the 200 ms wait: the two overlapped for that frame)
  assert.match(t, /if \(sizes === lastSizes && Date\.now\(\) - placedAt < 200\)/);
});

for (const l of ['en', 'ja']) {
  test(`Q-LP42-3 (a) [${l}]: another nation's village carries the relation mark and word beside its nation chip; your own does not`, async () => {
    const inspect = await import('../../permutation-server/web/frontier/hud/inspect.mjs');
    setLang(l);
    const prov = {
      p: 2, q: 0, relations: 0n, sites: Uint8Array.from([9, 20]), resolveSummary: { bell: 41 },
      siteMirror: [{ state: 1, faction: 2, tier: 1, garrison: 300000, shieldUntilBell: 0 }, { state: 1, faction: 0, tier: 1, garrison: 100000, shieldUntilBell: 0 }],
      entries: [], camp: { state: 0 },
    };
    const FS = { mode: 'play', citizen: { faction: 0 }, holdings: [{ p: 2, q: 0, site: 1, tile: 20, tier: 1, state: 2 }], nowBell: 42, land: { stage: 'final' },
      overviews: new Map([[2, { provinces: [{ p: 2, q: 0, owners: [2, 0, 7, 7, 7, 7, 7, 7, 7, 7, 7, 7], sites: [1, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0], clash: false }] }]]),
      provinces: new Map([['2,0', { province: prov }]]), selected: { p: 2, q: 0, idx: 9 } };
    const terrainOf = () => ({ terrain: Array(61).fill(0), sites: [9, 20], names: ['Grassland'] });
    const head = h => flat(h).split('<p class="fact-chips">')[0];
    const theirs = head(inspect.render(FS, terrainOf));
    assert.match(theirs, /data-rel-tag="hostile"/);
    assert.match(theirs, /class="rel-mark rel-hostile"/, 'the mark the map and the Relations card draw');
    assert.match(text(theirs), l === 'en' ? /Hostile/ : /敵対/);
    // a pact bit set (Cinder ↔ the viewer): Ally
    const pact = { ...prov, relations: (1n << BigInt(0 * 8 + 2)) | (1n << BigInt(2 * 8 + 0)) };
    const ally = head(inspect.render({ ...FS, provinces: new Map([['2,0', { province: pact }]]) }, terrainOf));
    assert.match(ally, /data-rel-tag="ally"/);
    assert.match(text(ally), l === 'en' ? /Ally/ : /味方/);
    // your own village: no tag; a page that does not know your nation: the chip as before
    assert.doesNotMatch(head(inspect.render({ ...FS, selected: { p: 2, q: 0, idx: 20 } }, terrainOf)), /data-rel-tag/);
    assert.doesNotMatch(head(inspect.render({ ...FS, citizen: null }, terrainOf)), /data-rel-tag/);
    assert.doesNotMatch(text(theirs), BANNED);
  });
}
