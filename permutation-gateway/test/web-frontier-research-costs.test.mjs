// Q-FPK507-2 (a) (owner r0ze 2026-12-06 07:06): the page shows the build time and the training ore the program charges
// a village whose techs in effect hold era-1 masonry (every non-intro build −10 %, rounded down) or bronze (a training's
// ore −10 %, in milli, rounded down). Before, the helpers existed (flocalplay-research.mjs) but no page table called
// them: the drawer, the hand, the outlook and the wide planner showed the full time and ore. Pinned against the Rust
// (permutation-rules research.rs build_secs / train_cost; proc/holding.rs and proc/wide_economy.rs call sites) and
// against the page's own tables with and without each tech, in Japanese and English (no new words).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import * as E from '../../permutation-server/web/frontier/fresearch-effects.mjs';
import * as RS from '../../permutation-server/web/frontier/flocalplay-research.mjs';
import { buildOffers, promotionOffer, trainCost, maxTrain, buildSecs, WALLS, TIER_UP } from '../../permutation-server/web/frontier/hud/rulebook.mjs';
import { trainingCost, trainingQuote } from '../../permutation-server/web/frontier/fland.mjs';
import { holdingModel } from '../../permutation-server/web/frontier/screens/holding.mjs';
import { troopOutlook } from '../../permutation-server/web/frontier/hud/outlook.mjs';
import { costChips, costWords, took } from '../../permutation-server/web/frontier/hud/orderparts.mjs';
import { setLang } from '../../permutation-server/web/lang.mjs';

const root = new URL('../../', import.meta.url).pathname;
const src = f => readFileSync(join(root, f), 'utf8');
const MAS = 1 << E.MASONRY, BRZ = 1 << E.BRONZE, BOTH = MAS | BRZ;

test('the rule is the Rust one: 1,000 bps each, x × (10,000 − bps) / 10,000 rounded down, masonry bit 1, bronze bit 2 on the ore only', () => {
  const rs = src('permutation-rules/src/frontier/research.rs');
  assert.match(rs, /pub const MASONRY: u8 = 1;/);
  assert.match(rs, /pub const BRONZE: u8 = 2;/);
  assert.match(rs, /masonry_build_bps: 1_000,/);
  assert.match(rs, /bronze_ore_bps: 1_000,/);
  assert.match(rs, /x \* \(BPS_ONE - bps\) as i64 \/ BPS_ONE as i64/);
  assert.match(rs, /pub const fn build_secs\(p: &ResearchParams, techs: u16, secs: i64\) -> i64 \{\n\s+if has\(techs, tech::MASONRY\) \{\n\s+scale_down\(secs, p\.masonry_build_bps\)/);
  assert.match(rs, /if has\(techs, tech::BRONZE\) \{\n\s+let o = Resource::Ore as usize;\n\s+c\[o\] = scale_down\(c\[o\], p\.bronze_ore_bps\);/);
  assert.equal(E.MASONRY_BUILD_BPS, 1000);
  assert.equal(E.BRONZE_ORE_BPS, 1000);
  assert.equal(RS.RESEARCH_V1.masonryBuildBps, E.MASONRY_BUILD_BPS, 'the research card and the price tables read one number');
  assert.equal(RS.RESEARCH_V1.bronzeOreBps, E.BRONZE_ORE_BPS);
  assert.equal(RS.buildSecsWith, E.buildSecsWith, 'flocalplay-research re-exports the leaf');
  assert.equal(RS.trainOreWith, E.trainOreWith);
  // both programs (the first village and a wide village): the 60-second first build is not scaled, everything else is
  for (const f of ['permutation-frontier/src/proc/holding.rs', 'permutation-frontier/src/proc/wide_economy.rs']) {
    const s = src(f);
    assert.match(s, /let secs = if intro \{\n\s+H::INTRO_BUILD_SECS as i64\n\s+\} else \{\n\s+research::build_secs\(&research::RESEARCH_V1, h\.research, secs as i64\)/, f);
    assert.match(s, /let cost = research::train_cost\(&research::RESEARCH_V1, h\.research, cost\);/, f);
  }
  // the Rust test row: 100 Spearmen pay 20 ore → 18; a build of 5,400 s → 4,860 s
  assert.equal(E.buildSecsWith(MAS, 5400), 4860);
  assert.equal(E.buildSecsWith(BRZ, 5400), 5400, 'bronze moves no clock');
  assert.equal(E.trainOreWith(BRZ, 20_000), 18_000);
  assert.equal(E.trainOreWith(MAS, 20_000), 20_000, 'masonry moves no ore');
  assert.equal(E.trainOreWith(BRZ, 23_333), 20_999, 'rounded down in milli');
});

test('build offers: every non-intro time −10 % with masonry (buildings, walls, promotion); intro 60 s, costs and bronze change nothing', () => {
  const h = { tier: 0, flags: 0, built: [], queue: [], walls: 0 };
  const plain = buildOffers(h, { now: 0, have: Array(8).fill(1e6) });
  const mas = buildOffers(h, { now: 0, have: Array(8).fill(1e6), techs: MAS });
  const brz = buildOffers(h, { now: 0, have: Array(8).fill(1e6), techs: BRZ });
  assert.equal(plain[0].secs, buildSecs(1));
  assert.equal(plain[0].secs, 5400);
  assert.equal(mas[0].secs, 4860);
  assert.deepEqual(mas.map(o => o.secs), plain.map(o => Math.floor((o.secs * 9000) / 10000)));
  assert.equal(mas.find(o => o.kind === 'walls').secs, Math.floor((WALLS.secs * 9) / 10));
  assert.equal(mas.find(o => o.kind === 'walls').secs, 12_960);
  assert.deepEqual(mas.map(o => o.cost), plain.map(o => o.cost), 'masonry is time only');
  assert.deepEqual(mas.map(o => o.doneIn), mas.map(o => o.secs), 'an empty queue: done after its own (shorter) time');
  assert.deepEqual(brz, plain, 'bronze: no build changes');
  // the 60-second first build of a production building stays 60 s (proc/holding.rs intro)
  const intro = buildOffers({ ...h, flags: 2 }, { now: 0, have: Array(8).fill(1e6), techs: MAS });
  assert.deepEqual(intro.filter(o => o.kind === 'building' && o.item < 6).map(o => o.secs), [60, 60, 60, 60, 60, 60]);
  assert.equal(intro.find(o => o.kind === 'walls').secs, 12_960, 'the walls never had the intro: scaled');
  // promotion
  const p0 = promotionOffer(h, { now: 0, have: Array(8).fill(1e6) }), p1 = promotionOffer(h, { now: 0, have: Array(8).fill(1e6), techs: MAS });
  assert.equal(p0.secs, TIER_UP[0].secs);
  assert.equal(p1.secs, 19_440);
  assert.equal(p1.doneIn, 19_440);
  assert.deepEqual(p1.cost, p0.cost);
  assert.deepEqual(promotionOffer(h, { now: 0, have: [], techs: BRZ }), promotionOffer(h, { now: 0, have: [] }));
});

test('training: bronze takes 10 % of the ore (milli, a fraction may show), food, gold and arms unchanged; what the stores pay for follows', () => {
  for (const pv of [1, 3, 4]) {
    for (let unit = 0; unit <= 6; unit++) {
      const a = trainCost(unit, 100, pv), b = trainCost(unit, 100, pv, BRZ), m = trainCost(unit, 100, pv, MAS);
      assert.deepEqual(m, a, 'masonry: no training change');
      assert.equal(b[3], Math.floor(a[3] * 1000 * 9000 / 10000) / 1000, `unit ${unit} pv ${pv}`);
      assert.deepEqual(b.filter((_, i) => i !== 3), a.filter((_, i) => i !== 3));
      assert.deepEqual(trainingCost(unit, 100, pv, BRZ), b, 'fland and rulebook price one way');
      assert.deepEqual(trainingCost(unit, 100, pv), a);
    }
  }
  assert.deepEqual(trainCost(0, 100, 1, BRZ), [60, 0, 0, 18, 0, 10, 0, 0]);
  assert.equal(trainCost(1, 100, 1, BRZ)[3], 20.7, 'an Archer hundred: 23 ore → 20,700 milli');
  assert.equal(trainCost(0, 250, 1, BRZ)[3], 54, 'three started hundreds: 60 → 54');
  assert.equal(trainCost(0, 0, 1, BRZ), null);
  const have = [600, 0, 0, 180, 0, 100, 0, 0];
  assert.equal(maxTrain(0, have, 1), 900, '180 ore pays 9 hundreds at 20');
  assert.equal(maxTrain(0, have, 1, BRZ), 1000, '…and 10 at 18');
  const q = trainingQuote({ stores: [] }, 0, 100, 0, 1, BRZ);
  assert.deepEqual(q.cost, [60, 0, 0, 18, 0, 10, 0, 0]);
});

// a first village (the holding-projection fixture's shape) with its research mask as the herald attaches it
const fixture = () => {
  const v = JSON.parse(readFileSync(new URL('./fixtures/holding-projection.json', import.meta.url))).cases.find(x => x.name === 'town_base_production' && x.now === 10800);
  return { input: v.input, now: v.now };
};
const village = (mask, faction = 2) => {
  const { input } = fixture();
  const h = { p: 2, q: 0, site: 0, gen: 0, order: 1, state: 2, flags: 0, finalTs: 1n, shieldUntil: 0n, reserve: Array(8).fill(0), transit: [], explore: { state: 0 }, ...input, faction };
  if (mask) Object.defineProperty(h, 'researchMask', { value: mask, enumerable: false });
  return h;
};
const fsOf = h => ({ holdings: [h], citizen: { faction: h.faction }, chain: { now: () => fixture().now }, nowBell: 18, season: { programVersion: 1, dormantAfterSecs: 432000, releaseAfterSecs: 864000 }, provinces: new Map() });

test('the drawer model (holdingModel): the village\'s own techs move its build times and training ore; another nation\'s mask moves nothing', () => {
  const none = holdingModel(fsOf(village(null)));
  const own = holdingModel(fsOf(village({ techs: BOTH, nation: 2, rebased: false })));
  const other = holdingModel(fsOf(village({ techs: BOTH, nation: 3, rebased: false })));
  assert.equal(none.techs, 0);
  assert.equal(own.techs, BOTH);
  assert.equal(other.techs, 0, 'a captured village plays without the techs (research::VillageResearch::effective)');
  assert.deepEqual(other.offers, none.offers);
  assert.deepEqual(own.offers.map(o => o.secs), none.offers.map(o => (o.intro ? 60 : Math.floor((o.secs * 9) / 10))));
  assert.ok(own.offers.some(o => o.secs < none.offers.find(x => x.item === o.item).secs));
  if (none.promotion) assert.equal(own.promotion.secs, Math.floor((none.promotion.secs * 9) / 10));
  const t0 = troopOutlook(none, { unit: 0, n: 100 }), t1 = troopOutlook(own, { unit: 0, n: 100 });
  assert.equal(t0.parts.find(x => x.r === 3).need, 20);
  assert.equal(t1.parts.find(x => x.r === 3).need, 18);
});

test('the words: Japanese and English say the same things with the new numbers (no new label)', () => {
  const a = trainCost(0, 100, 1), b = trainCost(0, 100, 1, BRZ);
  try {
    setLang('ja');
    assert.equal(costWords(b), costWords(a).replace(' 20 ', ' 18 '));
    assert.match(String(costChips(b, [0, 0, 0, 0, 0, 0, 0, 0])), />18</);
    assert.equal(took(4860).replace(/\d+/g, '#'), took(5400).replace(/\d+/g, '#'));
    setLang('en');
    assert.equal(costWords(b), costWords(a).replace(' 20 ', ' 18 '));
    assert.doesNotMatch(costWords(b), /[぀-ヿ一-鿿]/);
    assert.equal(costWords(trainCost(1, 100, 1, BRZ)).includes('20.7'), true, 'a fraction shows as the program\'s milli');
    assert.equal(took(4860).replace(/\d+/g, '#'), took(5400).replace(/\d+/g, '#'));
  } finally { setLang('ja'); }
});

test('every page table that prices a build time or a training passes the village\'s techs (no caller left on the full numbers)', () => {
  const holding = src('permutation-server/web/frontier/screens/holding.mjs');
  assert.match(holding, /const techs = holdingTechs\(raw0\);/);
  assert.match(holding, /promotionOffer\(h, \{ now, have, techs \}\)/);
  assert.match(holding, /trainCost\(x\.unit, 100, programVersion, techs\)/);
  assert.match(holding, /trainingQuote\(h, trainUnit, trainN, m\.now, m\.programVersion, m\.techs\)/);
  const hand = src('permutation-server/web/frontier/hud/hand.mjs');
  assert.doesNotMatch(hand, /(trainCost|maxTrain)\([^)]*programVersion\)/, 'hand.mjs: every trainCost/maxTrain carries techs');
  const ctl = src('permutation-server/web/frontier/controller.mjs');
  assert.match(ctl, /buildSecsWith\(holdingTechs\(h\), TIER_UP\[tier\]\?\.secs \?\? 0\)/);
  assert.match(ctl, /buildSecsWith\(holdingTechs\(h\), WALLS\.secs\)/);
  assert.match(ctl, /buildSecsWith\(holdingTechs\(h\), buildSecs\(n\)\)/);
  assert.match(src('permutation-server/web/frontier/flocalplay-wide-plan.mjs'), /trainingCost\(0, n, programVersion, techs\)/);
});
