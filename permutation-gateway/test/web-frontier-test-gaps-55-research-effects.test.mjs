// test-gaps-55 (#523, fix-fpk507-2, owner Q-FPK507-2 (a)): the page shows the build time and the training ore the program
// charges a village whose techs in effect hold masonry (every non-intro build −10 %) or bronze (a training's ore −10 %, in
// milli), both rounded down. The PR's own test (web-frontier-research-costs.test.mjs) imports screens/holding.mjs, so it is
// in scripts/ci/node-key-tests.txt and CI never runs it: on CI, a break of the leaf's rounding, of the mask's layout or of a
// caller that drops the village's techs left every suite green (reports/test-gaps-55.md, the E / T / S breaks).
// This file reads only the leaf (fresearch-effects.mjs), the two price tables (hud/rulebook.mjs, fland.mjs) and source
// text. Pinned against the Rust (permutation-rules/src/frontier/research.rs). Key-free: no browser, no network, no key.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as E from '../../permutation-server/web/frontier/fresearch-effects.mjs';
import { buildOffers, promotionOffer, trainCost, maxTrain, buildSecs, WALLS, TIER_UP } from '../../permutation-server/web/frontier/hud/rulebook.mjs';
import { trainingCost, trainingQuote } from '../../permutation-server/web/frontier/fland.mjs';

const src = f => readFileSync(new URL(`../../${f}`, import.meta.url), 'utf8');
const W = 'permutation-server/web/frontier';
const MAS = 2, BRZ = 4, BOTH = 6;   // research.rs tech::MASONRY = 1, tech::BRONZE = 2 → bits 1 and 2
const RS = src('permutation-rules/src/frontier/research.rs');

test('the tech bits and the two rates are the Rust ones (numbers, not the leaf\'s own names)', () => {
  assert.match(RS, /pub const MASONRY: u8 = 1;/);
  assert.match(RS, /pub const BRONZE: u8 = 2;/);
  assert.match(RS, /masonry_build_bps: 1_000,/);
  assert.match(RS, /bronze_ore_bps: 1_000,/);
  assert.match(RS, /const fn has\(techs: u16, t: u8\) -> bool \{\n\s+techs & \(1 << t\) != 0/);
  assert.deepEqual([E.MASONRY, E.BRONZE, E.MASONRY_BUILD_BPS, E.BRONZE_ORE_BPS], [1, 2, 1000, 1000]);
  // by the literal bits: masonry is 0b010, bronze 0b100; bit 0 (agriculture) and bit 3 move neither number
  assert.equal(E.buildSecsWith(2, 5400), 4860);
  assert.equal(E.trainOreWith(4, 20_000), 18_000);
  for (const t of [0, 1, 4, 8, 0x0ff9]) assert.equal(E.buildSecsWith(t, 5400), 5400, `techs ${t}: no masonry`);
  for (const t of [0, 1, 2, 8, 0x0ffb]) assert.equal(E.trainOreWith(t, 20_000), 20_000, `techs ${t}: no bronze`);
  assert.equal(E.buildSecsWith(0x0fff, 5400), 4860);
  assert.equal(E.trainOreWith(0x0fff, 20_000), 18_000);
  for (const t of [undefined, null, '', NaN]) { assert.equal(E.buildSecsWith(t, 5400), 5400); assert.equal(E.trainOreWith(t, 20_000), 20_000); }
});

test('rounded down, never up (research.rs scale_down): build seconds and ore milli', () => {
  assert.match(RS, /\/\/ x × \(1 − bps\), rounded down \(a cost or a time never rounds up\)\n\s+x \* \(BPS_ONE - bps\) as i64 \/ BPS_ONE as i64/);
  // 5 s → 4.5 → 4; 9 → 8.1 → 8; 1 → 0.9 → 0; 6 → 5.4 → 5; 15 → 13.5 → 13
  assert.deepEqual([5, 9, 1, 6, 15, 10, 0].map(s => E.buildSecsWith(MAS, s)), [4, 8, 0, 5, 13, 9, 0]);
  assert.deepEqual([5, 9, 1, 6, 15, 11, 23_333].map(o => E.trainOreWith(BRZ, o)), [4, 8, 0, 5, 13, 9, 20_999]);
  // without the tech the number is returned as it came
  assert.equal(E.buildSecsWith(BRZ, 5), 5);
  assert.equal(E.trainOreWith(MAS, 5), 5);
});

test('trainCostWith: the ore item alone, through milli (a fraction stays), a copy, null stays null', () => {
  const cost = Object.freeze([60, 0, 0, 23, 7, 11, 0, 0]);
  assert.equal(E.trainCostWith(0, cost), cost, 'no bronze: the same array');
  assert.equal(E.trainCostWith(MAS, cost), cost);
  const b = E.trainCostWith(BRZ, cost);
  assert.deepEqual(b, [60, 0, 0, 20.7, 7, 11, 0, 0], '23 ore → 20,700 milli; food, arms (4) and gold (5) as they were');
  assert.notEqual(b, cost);
  assert.deepEqual(cost, [60, 0, 0, 23, 7, 11, 0, 0], 'the table row passed in is not written');
  assert.deepEqual(E.trainCostWith(BOTH, [0, 0, 0, 1, 0, 0, 0, 0]), [0, 0, 0, 0.9, 0, 0, 0, 0]);
  assert.deepEqual(E.trainCostWith(BRZ, [0, 0, 0, 0.011, 0, 0, 0, 0]), [0, 0, 0, 0.009, 0, 0, 0, 0], '11 milli → 9.9 → 9');
  assert.equal(E.trainCostWith(BRZ, null), null);
  assert.equal(E.trainCostWith(BRZ, undefined), undefined);
});

/** A Holding-sized record with the two research bytes `lo`, `hi` at 1258. */
const bytes = (lo, hi, len = 1300) => { const b = new Uint8Array(len); b[1258] = lo; b[1259] = hi; return b; };
const mask = (techs, f, rebased = false) => (techs & 0x0fff) | (f << 12) | (rebased ? 0x8000 : 0);
const rec = (m, len) => bytes(m & 0xff, m >> 8, len);

test('villageMaskOf: research.rs VillageResearch — two bytes little-endian at 1258, techs 12 bits, nation + 1 in bits 12–14, rebased bit 15', () => {
  assert.match(RS, /pub const TECH_MASK: u16 = 0x0FFF;\n\s+pub const FACTION_SHIFT: u32 = 12;\n\s+pub const REBASED: u16 = 0x8000;/);
  assert.match(RS, /let f = \(self\.0 >> Self::FACTION_SHIFT\) & 7;\n\s+if f == 0 \|\| f > 6 \{\n\s+None\n\s+\} else \{\n\s+Some\(f as u8 - 1\)/);
  assert.equal(E.HOLDING_RESEARCH_OFFSET, 1258);
  assert.deepEqual(E.villageMaskOf(bytes(0, 0)), { techs: 0, nation: null, rebased: false });
  // every nation: stored as nation + 1 (1…6); 0 and 7 are no nation
  for (let n = 0; n < 6; n++) assert.deepEqual(E.villageMaskOf(rec(mask(BOTH, n + 1))), { techs: BOTH, nation: n, rebased: false }, `nation ${n}`);
  assert.equal(E.villageMaskOf(rec(mask(BOTH, 0))).nation, null);
  assert.equal(E.villageMaskOf(rec(mask(BOTH, 7))).nation, null, '7 is not a nation');
  // all 12 tech bits, and only they
  assert.deepEqual(E.villageMaskOf(rec(mask(0x0fff, 3))), { techs: 0x0fff, nation: 2, rebased: false });
  assert.deepEqual(E.villageMaskOf(rec(mask(0x0900, 6, true))), { techs: 0x0900, nation: 5, rebased: true }, 'the high byte carries techs 8–11');
  assert.deepEqual(E.villageMaskOf(rec(0x8000)), { techs: 0, nation: null, rebased: true });
  assert.equal(E.villageMaskOf(rec(0x4000)).rebased, false, 'bit 14 is the nation\'s, not the rebased bit');
  assert.deepEqual(E.villageMaskOf(rec(0x7fff)), { techs: 0x0fff, nation: null, rebased: false });
  // the bytes next to it are not read
  const b = rec(mask(MAS, 2)); b[1257] = 0xff; b[1260] = 0xff;
  assert.deepEqual(E.villageMaskOf(b), { techs: MAS, nation: 1, rebased: false });
  // a record too short for both bytes, or not bytes: null (nothing guessed)
  assert.equal(E.villageMaskOf(rec(mask(BOTH, 1), 1259)), null, 'the second byte is missing');
  assert.notEqual(E.villageMaskOf(rec(mask(BOTH, 1), 1260)), null);
  for (const x of [null, undefined, [], Array(1300).fill(0), { length: 1300 }, 'x'.repeat(1300)]) assert.equal(E.villageMaskOf(x), null);
});

test('effectiveTechs / holdingTechs: only for the nation stamped in the mask (VillageResearch::effective)', () => {
  assert.match(RS, /pub const fn effective\(self, faction: u8\) -> u16 \{\n\s+match self\.faction\(\) \{\n\s+Some\(f\) if f == faction => self\.techs\(\),\n\s+_ => 0,/);
  const m = { techs: BOTH, nation: 2, rebased: false };
  assert.equal(E.effectiveTechs(m, 2), BOTH);
  for (const f of [0, 1, 3, 5, null, undefined, '2']) assert.equal(E.effectiveTechs(m, f), 0, `faction ${f}`);
  assert.equal(E.effectiveTechs(null, 2), 0);
  assert.equal(E.effectiveTechs({ techs: BOTH, nation: null, rebased: false }, undefined), 0, 'no stamped nation: no techs for a record without a faction');
  assert.equal(E.effectiveTechs({ techs: BOTH, nation: 0, rebased: true }, 0), BOTH, 'nation 0 (Aster) is a nation');
  // holdingTechs: the herald's decoded holding (non-enumerable researchMask), its own faction unless one is given
  const h = { faction: 2 };
  Object.defineProperty(h, 'researchMask', { value: m, enumerable: false });
  assert.equal(E.holdingTechs(h), BOTH);
  assert.equal(E.holdingTechs(h, 3), 0, 'the faction given wins over the record\'s');
  const captured = { faction: 3 };
  Object.defineProperty(captured, 'researchMask', { value: m, enumerable: false });
  assert.equal(E.holdingTechs(captured), 0, 'a captured village plays without them');
  assert.equal(E.holdingTechs(captured, 2), BOTH);
  assert.equal(E.holdingTechs({ faction: 2 }), 0, 'no mask (the demo, a settled copy)');
  assert.equal(E.holdingTechs({ ...h }), 0, 'a spread copy drops the non-enumerable mask');
  assert.equal(E.holdingTechs(null), 0);
  assert.equal(E.holdingTechs(undefined), 0);
});

const RICH = Array(8).fill(1e6);
const H0 = { tier: 0, flags: 0, built: [], queue: [], walls: 0 };

test('rulebook build offers and promotion: masonry scales every non-intro time and the done time behind a queue; the 60-second intro is not scaled', () => {
  const plain = buildOffers(H0, { now: 0, have: RICH }), mas = buildOffers(H0, { now: 0, have: RICH, techs: MAS });
  assert.equal(plain[0].secs, 5400);
  assert.equal(buildSecs(1), 5400);
  assert.equal(mas[0].secs, 4860);
  assert.deepEqual(mas.map(o => o.secs), plain.map(o => Math.floor(o.secs * 0.9)));
  assert.equal(mas.find(o => o.kind === 'walls').secs, 12_960);
  assert.equal(WALLS.secs, 14_400);
  assert.deepEqual(buildOffers(H0, { now: 0, have: RICH, techs: BRZ }), plain, 'bronze: no build changes');
  assert.deepEqual(buildOffers(H0, { now: 0, have: RICH, techs: 0x0ff9 }), plain, 'every other tech: no build changes');
  // the first build of a production building (flags bit 1): 60 s with or without masonry (proc/holding.rs INTRO_BUILD_SECS)
  for (const f of ['permutation-frontier/src/proc/holding.rs', 'permutation-frontier/src/proc/wide_economy.rs'])
    assert.match(src(f), /let secs = if intro \{\n\s+H::INTRO_BUILD_SECS as i64\n\s+\} else \{\n\s+research::build_secs\(&research::RESEARCH_V1, h\.research, secs as i64\)/, f);
  const intro = buildOffers({ ...H0, flags: 2 }, { now: 0, have: RICH, techs: MAS });
  assert.deepEqual(intro.filter(o => o.kind === 'building' && o.item < 6).map(o => o.secs), [60, 60, 60, 60, 60, 60]);
  assert.equal(intro.find(o => o.kind === 'walls').secs, 12_960);
  // promotion: its time, and its done time after a build that ends at 1,000
  const p0 = promotionOffer(H0, { now: 0, have: RICH }), p1 = promotionOffer(H0, { now: 0, have: RICH, techs: MAS });
  assert.deepEqual([TIER_UP[0].secs, p0.secs, p1.secs, p1.doneIn], [21_600, 21_600, 19_440, 19_440]);
  assert.deepEqual(p1.cost, p0.cost);
  const queued = { ...H0, tier: 1, queue: [{ kind: 1, arg: 0, doneAt: 1000 }] };
  const q0 = promotionOffer(queued, { now: 100, have: RICH }), q1 = promotionOffer(queued, { now: 100, have: RICH, techs: MAS });
  assert.deepEqual([q0.secs, q0.doneIn], [TIER_UP[1].secs, 900 + TIER_UP[1].secs]);
  assert.deepEqual([q1.secs, q1.doneIn], [Math.floor(TIER_UP[1].secs * 0.9), 900 + Math.floor(TIER_UP[1].secs * 0.9)], 'the wait behind the queue is not scaled, the promotion\'s own time is');
  assert.deepEqual(promotionOffer(H0, { now: 0, have: [], techs: BRZ }), promotionOffer(H0, { now: 0, have: [] }));
});

test('rulebook and fland training: bronze on the ore only, the same price in both tables, and what the stores pay for', () => {
  for (const pv of [1, 3, 4]) for (let unit = 0; unit <= 6; unit++) for (const n of [100, 250, 3000]) {
    const a = trainCost(unit, n, pv), b = trainCost(unit, n, pv, BRZ);
    assert.deepEqual(trainCost(unit, n, pv, MAS), a);
    assert.equal(b[3], Math.floor(a[3] * 900) / 1000, `unit ${unit} pv ${pv} n ${n}`);
    assert.deepEqual(b.filter((_, i) => i !== 3), a.filter((_, i) => i !== 3));
    assert.deepEqual(trainingCost(unit, n, pv, BRZ), b, 'fland prices as the rulebook does');
    assert.deepEqual(trainingCost(unit, n, pv, MAS), a);
    assert.deepEqual(trainingCost(unit, n, pv), a);
  }
  assert.deepEqual(trainCost(0, 100, 1, BRZ), [60, 0, 0, 18, 0, 10, 0, 0]);
  assert.equal(trainCost(1, 100, 1, BRZ)[3], 20.7);
  assert.equal(trainCost(0, 0, 1, BRZ), null);
  assert.equal(trainCost(7, 100, 1, BRZ), null, 'a unit that does not train');
  assert.equal(trainingCost(0, 0, 1, BRZ), null);
  // 180 ore: 9 hundreds at 20, 10 at 18
  const have = [600, 0, 0, 180, 0, 100, 0, 0];
  assert.deepEqual([maxTrain(0, have, 1), maxTrain(0, have, 1, BRZ), maxTrain(0, have, 1, MAS)], [900, 1000, 900]);
  // fland's quote from a holding's stores (milli): the price, the most the stores pay for, what is short
  const store = v => ({ value: BigInt(v) * 1000n, rate: 0n, cap: 10_000_000n, t0: 0n, frac: 0n });
  const holding = { stores: have.map(store), production: Array(8).fill(0n), upkeep: Array(8).fill(0n), queue: [] };
  const q0 = trainingQuote(holding, 0, 1000, 0, 1), q1 = trainingQuote(holding, 0, 1000, 0, 1, BRZ);
  assert.deepEqual(q0.stores, have);
  assert.deepEqual([q0.cost[3], q0.max, q0.affordable], [200, 900, false]);
  assert.deepEqual(q0.short, [{ resource: 3, need: 20 }]);
  assert.deepEqual([q1.cost[3], q1.max, q1.affordable], [180, 1000, true], 'the cost and the most the stores pay for both carry the bronze');
  assert.deepEqual(q1.short, []);
  assert.deepEqual(trainingQuote(holding, 0, 1000, 0, 1, MAS), q0);
});

test('every caller passes the village\'s techs: the callers the PR test does not pin (verify-pr523 §3), read as source', () => {
  // the drawer: the model's techs come from the raw record (the settled copy drops the mask) and reach every table
  const holding = src(`${W}/screens/holding.mjs`);
  assert.match(holding, /import \{ holdingTechs \} from '\.\.\/fresearch-effects\.mjs';/);
  assert.match(holding, /const techs = holdingTechs\(raw0\);\n/);
  assert.match(holding, /programVersion: Number\(FS\.season\?\.programVersion \?\? 1\), techs,\n/, 'the model carries them (m.techs: hand, outlook, guide read it)');
  assert.match(holding, /offers: buildCards\(h, stores, \{ now, faction, province: env\?\.province \?\? null, workshop: workshopOffered\(FS\), techs \}\),/);
  assert.match(holding, /return buildOffers\(h, \{ now, have, faction, s1: s1On\(\), mirror, resolvedNext: province\?\.resolvedNext \?\? null, workshop, techs \}\)/);
  assert.match(holding, /selected: trainUnit, programVersion: m\.programVersion, techs: m\.techs \}\)\}/, 'the per-unit ore chips of the training card');
  assert.match(holding, /function unitPicks\(f, list, legend, \{ costs = false, have = null, selected = 0, programVersion = 1, techs = 0 \} = \{\}\)/);
  assert.match(holding, /export function upgradeModel\(h, stores, now, techs = 0\) \{\n[^\n]*\n\s+const offer = promotionOffer\(h, \{ now, have: stores\.map\(s => s\.value\), techs \}\);/);
  // no price or time call in the drawer without techs
  assert.doesNotMatch(holding, /trainCost\([^()]*programVersion\)/);
  assert.doesNotMatch(holding, /trainingQuote\([^()]*programVersion\)/);
  assert.doesNotMatch(holding, /promotionOffer\(h, \{ now, have(: stores\.map\(s => s\.value\))? \}\)/);
  // the guides, the outlook, the hand: maxTrain / trainCost with the model's techs
  assert.match(src(`${W}/hud/guide.mjs`), /n = maxTrain\(0, m\.have \?\? \[\], FS\.season\?\.programVersion, m\.techs \?\? 0\);/);
  assert.match(src(`${W}/screens/conquestguide.mjs`), /canTrain = maxTrain\(r\.unit, m\.have \?\? \[\], FS\.season\?\.programVersion, m\.techs \?\? 0\);/);
  assert.match(src(`${W}/hud/outlook.mjs`), /const cost = trainCost\(unit, n, programVersion, m\?\.techs \?\? 0\);/);
  for (const f of ['hud/guide.mjs', 'screens/conquestguide.mjs', 'hud/outlook.mjs', 'hud/hand.mjs'])
    assert.doesNotMatch(src(`${W}/${f}`), /(trainCost|maxTrain)\([^()]*(\[\])?[^()]*programVersion\)/, `${f}: no trainCost / maxTrain call without techs`);
  const hand = src(`${W}/hud/hand.mjs`);
  assert.equal(hand.match(/(trainCost|maxTrain)\([^\n]*?programVersion, (model\.)?m\.techs\)/g)?.length >= 4, true);
  assert.equal((hand.match(/programVersion, (model\.)?m\.techs\)/g) ?? []).length, 5, 'hand.mjs: its five price calls');
  // the controller's Build orders: tier-up, walls (the order's secs AND its done time), a building
  const ctl = src(`${W}/controller.mjs`);
  assert.match(ctl, /const secs = buildSecsWith\(holdingTechs\(h\), WALLS\.secs\);\n\s+order = orderOf\('walls', 'Build', \{ item, secs, doneAt: hs \? doneAfterQueue\(hs, now\(\), secs\) : null,/);
  assert.match(ctl, /secs = buildSecsWith\(holdingTechs\(h\), TIER_UP\[tier\]\?\.secs \?\? 0\), to = tier \+ 1;/);
  assert.match(ctl, /secs = item < 6 && \(Number\(h\?\.flags \?\? 0\) & 2\) \? 60 : buildSecsWith\(holdingTechs\(h\), buildSecs\(n\)\);/);
  // a wide village: the record's mask gated by the record's own nation byte
  assert.match(src(`${W}/flocalplay-wide-plan.mjs`), /const techs = effectiveTechs\(villageMaskOf\(holdingBytes\), holdingBytes\[HOLDING_FIELD\('FACTION'\)\]\);\n\s+const cost = trainingCost\(0, n, programVersion, techs\);/);
  // the research card reads the leaf's numbers and re-exports the leaf's functions (one rule)
  const fr = src(`${W}/flocalplay-research.mjs`);
  assert.match(fr, /import \{ MASONRY_BUILD_BPS, BRONZE_ORE_BPS \} from '\.\/fresearch-effects\.mjs';/);
  assert.match(fr, /export \{ buildSecsWith, trainOreWith, trainCostWith, villageMaskOf, effectiveTechs, holdingTechs, HOLDING_RESEARCH_OFFSET \} from '\.\/fresearch-effects\.mjs';/);
  assert.match(fr, /masonryBuildBps: MASONRY_BUILD_BPS,\n\s+bronzeOreBps: BRONZE_ORE_BPS,/);
  // the leaf imports nothing (the price tables may read it without a cycle)
  assert.doesNotMatch(src(`${W}/fresearch-effects.mjs`), /^\s*import\s/m);
});
