// fix-pk507-1 (owner Q-PK507-1 (a), r0ze 2026-12-06 00:01): with navigation in effect at the paying village the program
// charges 720 / 720 / 360 / 180 for the second village (era23-effects, citizen.rs settler_cost(holdings_n, h.research)),
// but the wide-village card ("広い土地に村を出す") kept quoting 800 / 800 / 400 / 200 and called 720–799 "not enough":
// it read the techs from m.holding, the settled copy, which has no researchMask (the herald puts the mask on its decoded
// holding as a non-enumerable property; a spread copy drops it). The same blind spot sat in the outpost card's price
// (fconquest.mjs outpostOffer, FileOutpost charges the same settler_cost) and in the page's store projection
// (fland.mjs projectedHolding: administration's cap at a tier-up, writing/currency/agriculture in a recomputed rate).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { holdingModel, wideClaimModel, render } from '../../permutation-server/web/frontier/screens/holding.mjs';
import { projectedHolding } from '../../permutation-server/web/frontier/fland.mjs';
import { settlerCost as outpostCost } from '../../permutation-server/web/frontier/fconquest.mjs';
import { TECHS } from '../../permutation-server/web/frontier/flocalplay-research.mjs';
import { setLang } from '../../permutation-server/web/lang.mjs';

const bit = key => 1 << TECHS.find(t => t.key === key).id;
const [NV, AD, WR, CU] = ['navigation', 'administration', 'writing', 'currency'].map(bit);
const FACTION = 2;
const store = (value, rate = 0, cap = 2_000_000) => ({ value: String(value), rate: String(rate), cap: String(cap), t0: '0', frac: '0' });
/** A herald-decoded first home (the mask rides along non-enumerable, as herald.mjs puts it) with `units` in each store. */
function home(units, mask) {
  const h = {
    p: -66, q: -62, site: 8, gen: 0, order: 1, faction: FACTION, state: 2, flags: 0, tier: 0, finalTs: 1n, shieldUntil: 0n,
    lastOwnerAction: '0', reserve: Array(8).fill(0), transit: [], explore: { state: 0 }, walls: 0, foodShortfall: '0',
    stores: units.map(u => store(u * 1000)), production: Array(8).fill('0'), upkeep: Array(8).fill('0'), queue: [],
  };
  if (mask) Object.defineProperty(h, 'researchMask', { value: mask, enumerable: false });
  return h;
}
const targets = [{ p: '-66', q: '-63' }, { p: '-67', q: '-62' }];
const world = h => ({ mode: 'play', localPlay: { wideLand: { scale: 60, targets } }, holdings: [h], citizen: { faction: FACTION }, chain: { now: () => 10 }, season: {}, provinces: new Map(), ui: {} });
const cardOf = FS => wideClaimModel(FS, holdingModel(FS));
const text = s => String(s).replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
const wideCard = FS => { const s = String(render(FS)); const a = s.indexOf('id="hp-wide"'); assert.ok(a > 0, 'the wide card is on the screen'); return text(s.slice(a, s.indexOf('</section>', a))); };
const have = [750, 760, 380, 0, 0, 190, 0, 0];

test('the settled copy has no mask: the bug was reading the techs from it', () => {
  const FS = world(home(have, { nation: FACTION, techs: NV }));
  const m = holdingModel(FS);
  assert.equal(m.holding.researchMask, undefined, 'm.holding is the settled copy');
  assert.equal(m.rawHolding.researchMask.techs, NV);
});

test('navigation in effect: the card asks 720 / 720 / 360 / 180 and 750 food is enough', () => {
  const w = cardOf(world(home(have, { nation: FACTION, techs: NV })));
  assert.deepEqual(w.need, [720, 720, 360, 0, 0, 180, 0, 0]);
  assert.deepEqual(w.short, [], 'the program would take the claim, so the button is open');
  const poor = cardOf(world(home([719, 720, 360, 0, 0, 180, 0, 0], { nation: FACTION, techs: NV })));
  assert.deepEqual(poor.short.map(x => [x.resource, x.need, x.have]), [['Food', 720, 719]]);
});

test('without navigation (no mask, other techs, or another nation\'s mask): 800 / 800 / 400 / 200 as before', () => {
  for (const mask of [null, { nation: FACTION, techs: 0x0fff & ~NV }, { nation: FACTION + 1, techs: NV }]) {
    const w = cardOf(world(home(have, mask)));
    assert.deepEqual(w.need, [800, 800, 400, 0, 0, 200, 0, 0], JSON.stringify(mask));
    assert.deepEqual(w.short.map(x => x.resource), ['Food', 'Wood', 'Stone', 'Gold']);
  }
});

test('the card text in Japanese and English, with and without navigation', () => {
  const nav = world(home(have, { nation: FACTION, techs: NV })), none = world(home(have, null));
  try {
    setLang('ja');
    const ja = wideCard(nav);
    assert.match(ja, /費用（村の蔵から）: 食料 720 · 木材 720 · 石材 360 · 金 180/);
    assert.doesNotMatch(ja, /足りません/);
    const jaNone = wideCard(none);
    assert.match(jaNone, /費用（村の蔵から）: 食料 800 · 木材 800 · 石材 400 · 金 200 — 足りません: 食料 50 · 木材 40 · 石材 20 · 金 10/);
    setLang('en');
    const en = wideCard(nav);
    assert.match(en, /Cost \(from the village&#39;s stores\): Food 720 · Wood 720 · Stone 360 · Gold 180 Province/);
    assert.doesNotMatch(en, /Short:/);
    const enNone = wideCard(none);
    assert.match(enNone, /Cost \(from the village&#39;s stores\): Food 800 · Wood 800 · Stone 400 · Gold 200 — Short: Food 50 · Wood 40 · Stone 20 · Gold 10/);
    for (const t of [en, enNone]) assert.ok(!/[぀-ヿ一-鿿]/.test(t), `no Japanese left in English: ${t}`);
  } finally { setLang('ja'); }
});

test('the outpost card prices FileOutpost the same way: the home\'s techs, navigation −10 %', () => {
  assert.deepEqual(outpostCost(1, NV), [720, 720, 360, 0, 0, 180, 0, 0]);
  assert.deepEqual(outpostCost(2, NV), [1080, 1080, 540, 0, 0, 270, 0, 0]);
  assert.deepEqual(outpostCost(1), [800, 800, 400, 0, 0, 200, 0, 0]);
  const src = readFileSync(new URL('../../permutation-server/web/frontier/fconquest.mjs', import.meta.url), 'utf8');
  assert.match(src, /const cost = settlerCost\(n, home \? holdingTechs\(home\) : 0\)/);
});

test('the store projection keeps the techs: administration cap at a tier-up, writing / currency in a recomputed rate', () => {
  const h = home([0, 0, 0, 0, 0, 0, 0, 0], { nation: FACTION, techs: AD | WR | CU });
  h.production = ['40000', '30000', '20000', '15000', '0', '15000', '5000', '0'];
  h.stores = h.stores.map((s, i) => ({ ...s, rate: String([40000, 30000, 20000, 15000, 0, 16500, 5500, 0][i]), cap: '2200000' }));
  h.queue = [{ doneAt: '3600', kind: 3, arg: 0, delta: '0' }];
  const p = projectedHolding(h, 3600);
  assert.equal(p.tier, 1);
  assert.ok(p.stores.every(s => s.cap === 6_600_000n), 'Village cap 6,000 + 10 %');
  const plus10 = x => x + x / 10n;
  assert.equal(p.stores[5].rate, plus10(p.production[5]), 'gold +10 % of the new production (currency)');
  assert.equal(p.stores[6].rate, plus10(p.production[6]), 'science +10 % (writing)');
  assert.equal(p.stores[1].rate, p.production[1], 'wood unchanged');
  const plain = projectedHolding(home([0, 0, 0, 0, 0, 0, 0, 0], null), 0);
  assert.equal(plain.stores[0].cap, 2_000_000n);
  const noMask = { ...h }; // a spread copy: no mask, the old numbers
  const q = projectedHolding(noMask, 3600);
  assert.ok(q.stores.every(s => s.cap === 6_000_000n));
  assert.equal(q.stores[6].rate, q.production[6]);
});
