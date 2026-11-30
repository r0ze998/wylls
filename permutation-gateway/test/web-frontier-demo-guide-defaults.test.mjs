// demo-design-batch PR B (owner r0ze 2026-11-29 15:03, Q-LP33-3 "defaults win"): the guide's train and form cards start
// at troops that beat the nearest camp in the walletless demo (loop-play33 game 1: 200 / 200 met a 300 camp and
// retreated); 200 in every other world. Keyless: the demo world through createLive testPlay, nothing is signed.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as W from '../screens/world.mjs';
import { createLive } from '../screens/liveworld.mjs';
import { guideTroops, GUIDE_TROOPS } from '../../permutation-server/web/frontier/hud/guide.mjs';
import { campArrival } from '../../permutation-server/web/frontier/hud/rulebook.mjs';

const src = f => readFileSync(new URL(f, import.meta.url), 'utf8');
const CAMPS = { v: 1, kind: 'bandit-camps', lootMilli: { food: 300, ore: 100, gold: 50 } };
const pv = (p, q, camp) => ({ province: { p, q, camp, siteCount: 0, siteMirror: [], sites: [] } });

test('Q-LP33-3 the defaults beat the nearest camp at the worst roll; 200 without camps', () => {
  const h = { p: 0, q: 2, tile: 30, site: 0 };
  const FS = { sample: { camps: CAMPS }, holdings: [h], provinces: new Map([['0,2', pv(0, 2, { state: 1, tile: 40, troops: 300 })], ['1,1', pv(1, 1, { state: 1, tile: 12, troops: 700 })]]) };
  const n = guideTroops(FS, h);
  const want = campArrival({ unit: 0, troops: 100, campTroops: 300, rough: true }).need;
  assert.equal(n, Math.max(GUIDE_TROOPS, Math.ceil(want / 100) * 100), `the nearest camp (300): ${n}`);
  assert.ok(n > 200, 'more than the old 200');
  assert.equal(campArrival({ unit: 0, troops: n, campTroops: 300, rough: true }).odds, 'good', 'wins at the worst roll');
  assert.equal(guideTroops({ ...FS, sample: {} }, h), 200, 'no camps: 200 as before');
  assert.equal(guideTroops({ ...FS, provinces: new Map() }, h), 200, 'no camp in sight: 200');
  assert.equal(guideTroops(FS, null), 200);
  // a small camp: never under 200
  assert.equal(guideTroops({ ...FS, provinces: new Map([['0,2', pv(0, 2, { state: 1, tile: 40, troops: 20 })]]) }, h), 200);
  // the press: the guide's train / form step starts the card there (app.mjs guideGo)
  assert.match(src('../../permutation-server/web/frontier/app.mjs'), /const n = Number\.isInteger\(g\.n\) && g\.n > 0 \? g\.n : guide\.guideTroops\(FS, FS\.holdings\?\.\[hi\] \?\? hud\.activeHolding\(FS\)\);\s+FS\.hand = \{ \.\.\.\(FS\.hand \?\? \{\}\), unit: 0, n, troops: n \};/);
});

test('Q-LP33-3 in the demo\'s own world: for every nation the default beats the camp nearest its first village', async () => {
  for (let nation = 0; nation < 6; nation++) {
    let real = 1_000_000;
    const live = createLive({ viewer: await W.viewer({ keyless: true }), keyless: true, stage: 'none', opening: true, territory: true, nations: true, landUpkeep: true, landClaim: true, travelers: true, camps: true, goal: true, turn: 12, delay: 3, landMs: 400, wall: () => real });
    live.seen(); real += 4_000; live.clock();
    assert.equal(live.testPlay.join(nation).ok, true);
    real += 12_000; live.clock();
    const me = live.summary().me, h = { p: me.village[0], q: me.village[1], tile: me.tile, site: 0 };
    const camps = live.camps().camps.filter(c => c.up);
    const provinces = new Map(camps.map(c => [`${c.p},${c.q}`, pv(c.p, c.q, { state: 1, tile: c.tile, troops: c.troops })]));
    const n = guideTroops({ sample: { camps: CAMPS }, holdings: [h], provinces }, h);
    const ring = (p, q) => (Math.abs(p) + Math.abs(q) + Math.abs(p + q)) / 2;
    const near = [...camps].sort((a, b) => ring(a.p - h.p, a.q - h.q) - ring(b.p - h.p, b.q - h.q) || a.troops - b.troops)[0];
    assert.ok(near, `nation ${nation}: a camp`);
    assert.equal(campArrival({ unit: 0, troops: n, campTroops: near.troops, rough: true }).odds, 'good', `nation ${nation}: ${n} beats the nearest camp (${near.troops}) at the worst roll`);
    assert.ok(n <= 1000, `nation ${nation}: ${n} is a first army, not a castle siege`);
  }
});
