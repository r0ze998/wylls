// era23-effects (design note docs/frontier/ERA-2-3-DESIGN.md §4.2; owner Q-ERA-1..6, Q-RS-2 (a), Q-RS-9 (2)): the page's
// mirrors of the four era-2/3 effects built in this change — writing science +10 %, currency gold +10 %, administration
// village store cap +10 %, navigation village founding cost −10 % — against the rules crate (permutation-rules
// research.rs prod_rate / store_cap / settler_base, the same vectors as its host test).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as R from '../../permutation-server/web/frontier/flocalplay-research.mjs';
import { settlerCost } from '../../permutation-server/web/frontier/flocalplay-wide.mjs';
import { STORE_CAP } from '../../permutation-server/web/frontier/hud/rulebook.mjs';

const RS = readFileSync(new URL('../../permutation-rules/src/frontier/research.rs', import.meta.url), 'utf8');
const bit = key => 1 << R.TECHS.find(t => t.key === key).id;
const [WR, CU, AD, NV] = ['writing', 'currency', 'administration', 'navigation'].map(bit);

test('the four bps are the rules crate\'s RESEARCH_V1 numbers (V2 inherits them)', () => {
  const v1 = RS.slice(RS.indexOf('pub const RESEARCH_V1'), RS.indexOf('pub const RESEARCH_V2'));
  const num = name => Number(new RegExp(`${name}: ([0-9_]+),`).exec(v1)?.[1].replaceAll('_', ''));
  assert.equal(num('writing_science_bps'), R.RESEARCH_V1.writingScienceBps);
  assert.equal(num('currency_gold_bps'), R.RESEARCH_V1.currencyGoldBps);
  assert.equal(num('administration_store_bps'), R.RESEARCH_V1.administrationStoreBps);
  assert.equal(num('navigation_settler_bps'), R.RESEARCH_V1.navigationSettlerBps);
  assert.equal(R.RESEARCH_V2.writingScienceBps, 1000);
});

test('writing and currency: +10 % of the gross, rounded down, each only on its own resource (rules prod_rate vectors)', () => {
  assert.equal(R.prodRateWith(WR, 6, 5000), 5500);
  assert.equal(R.prodRateWith(WR, 6, 5009), 5509);
  assert.equal(R.prodRateWith(CU, 5, 2000), 2200);
  assert.equal(R.prodRateWith(CU, 5, 1999), 2198);
  assert.equal(R.prodRateWith(WR, 5, 2000), 2000);
  assert.equal(R.prodRateWith(CU, 6, 5000), 5000);
  assert.equal(R.prodRateWith(0x0fff, 0, 40000), R.foodRateWith(0x0fff, 40000));
  for (const r of [1, 2, 3, 4, 7]) assert.equal(R.prodRateWith(0x0fff, r, 12345), 12345);
});

test('administration: every tier\'s store cap +10 % (2,200 / 6,600 / 16,500 / 44,000), nothing without it', () => {
  assert.deepEqual(STORE_CAP.map(c => R.storeCapWith(AD, c)), [2200, 6600, 16500, 44000]);
  assert.deepEqual(STORE_CAP.map(c => R.storeCapWith(0x0fff & ~AD, c)), [...STORE_CAP]);
});

test('navigation: the settler base 720/720/360/180, then the n-th village\'s scaling, as the program charges', () => {
  assert.deepEqual(settlerCost(1, NV), [720, 720, 360, 0, 0, 180, 0, 0]);
  assert.deepEqual(settlerCost(2, NV), [1080, 1080, 540, 0, 0, 270, 0, 0]);
  assert.deepEqual(settlerCost(1, 0x0fff & ~NV), settlerCost(1));
  assert.deepEqual(settlerCost(1), [800, 800, 400, 0, 0, 200, 0, 0]);
});

test('the card says which era-2/3 effects work: the four built here, iron, and since era23-effects-2 wallcraft, cartography and fortification', () => {
  const live = R.TECHS.filter(t => t.era > 1 && R.EFFECT_LIVE[t.id]).map(t => t.key).sort();
  assert.deepEqual(live, ['administration', 'cartography', 'currency', 'fortification', 'iron', 'navigation', 'wallcraft', 'writing']);
});
