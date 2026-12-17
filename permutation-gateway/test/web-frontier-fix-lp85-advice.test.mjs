// fix-lp85-advice LP85-13 (owner r0ze 2026-12-10 10:58, Q-LP85-2 ★a): until the guide reaches 6/6 the "While you wait"
// rail and the village drawer only repeat the guide's CURRENT step — no competing advice ("Looking ahead", "Things you can
// do": Mine / Library / 200 guards / a caravan / Try "Recompute" on a practice battle … a chain record). The rail keeps its
// timers (facts, not advice: the owner's line Q-LP38-1 (a) — "the host's own waits stay"). After 6/6, or with the guide
// dismissed, both are as before. Shots loop-play85 r0ze-17 / r0ze-18.
import { test, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { setLang } from '../../permutation-server/web/lang.mjs';
import { waitModel, renderWaitPanel, steadyWaitModel } from '../../permutation-server/web/frontier/hud/waitpanel.mjs';
import { guideStepNow, renderGuideRepeat } from '../../permutation-server/web/frontier/screens/onboarding.mjs';
import { render as renderHolding } from '../../permutation-server/web/frontier/screens/holding.mjs';
import { baseProduction } from '../../permutation-server/web/frontier/fland.mjs';
import { hostId } from '../../permutation-server/web/frontier/faddr.mjs';

afterEach(() => setLang('ja'));
const MILLI = 1000n;
const store = n => ({ value: BigInt(n) * MILLI, rate: 0n, cap: 100000n * MILLI, t0: 0n, frac: 0n });
// `fresh`: nothing built yet (Holding flags bit 2 = the intro build still available, onboarding.mjs hasBuilt)
const home = ({ fresh = false } = {}) => ({ p: 2, q: 0, site: 1, gen: 0, tile: 20, state: 2, tier: 0, flags: fresh ? 2 : 0, faction: 0,
  production: baseProduction(0).map((v, i) => (i === 0 && !fresh ? v + 12000n : v)), reserve: Array(8).fill(0), queue: [], transit: [], stores: [900, 900, 400, 400, 0, 400, 0, 0].map(store) });
const host = (h, extra = {}) => ({ id: hostId({ ...h, seq: 1 }), unit: 0, state: 1, faction: 0, tile: 20, troops: 226000, readyBell: 10, staminaValue: 120, staminaBell: 10, pendOp: 0, fromBell: 10, ...extra });
const castles = (held = false) => [{ nation: 0, p: 1, q: 0, tile: 30, holder: 0 }, { nation: 1, p: 0, q: 1, tile: 30, holder: held ? 0 : 1 }, { nation: 2, p: -1, q: 1, tile: 30, holder: 2 }];
const world = ({ fresh = false, held = false, dismissed = [], arrivals = 1, ended = null } = {}) => {
  const h = home({ fresh });
  return {
    mode: 'play', sample: { territory: { mode: 'arrival-control', authority: 'local-preview' }, landClaim: true, camps: [], demo: {}, goal: { kind: 'flag-castles', need: 3, holdBells: 20, castles: castles(held) } },
    season: { programVersion: 2 }, citizen: { faction: 0, explores: 0, arrivals }, holdings: [h], land: { stage: 'final' },
    provinces: new Map([['2,0', { province: { p: 2, q: 0, entries: fresh ? [] : [host(h)], resolvedNext: 100 } }]]),
    nowBell: 100, chain: { now: () => 1000 }, ui: { dismissed }, ownLand: { player: { tiles: 0 } }, ...(ended ? { demoEnded: { state: ended, bell: 117 } } : {}),
  };
};
const OFFER = { kind: 'real', p: 2, q: 0, bell: 90, mine: true };
// the advice the rail gave beside the guide (r0ze-17 / r0ze-18), EN and JA
const ADVICE = [/Things you can do/, /Looking ahead/, /Recompute/, /chain record/, /Idle in your village/, /Build: Mine|Build: Library/, /Send a caravan/, /data-wait-suggest/, /data-wait-outlook/];
const ADVICE_JA = [/できること/, /この先の見込み/, /使われずに貯まっています/, /data-wait-suggest/];

test('LP85-13 guide 1/6 (nothing built): the rail repeats the guide step only — EN + JA', () => {
  const fs = world({ fresh: true, arrivals: 0 });
  const g = guideStepNow(fs);
  assert.equal(g?.id, 'build');
  assert.deepEqual([g.n, g.total], [1, 6]);
  const m = waitModel(fs, { offer: { kind: 'practice' } });
  assert.equal(m.guide?.id, 'build');
  assert.deepEqual(m.suggestions, []);
  assert.deepEqual(m.outlook, []);
  // (ui-trim-1217, owner r0ze 2026-12-17: with nothing to wait for the panel is not drawn at all — the guide's step is the top strip's and the
  //  next-step button's — so no advice either; with a timer, the guide's step rides the panel as before: 5/6 below)
  assert.deepEqual(m.timers, []);
  setLang('en');
  const html = String(renderWaitPanel(fs, m, { open: true }));
  assert.equal(html, '');
  for (const re of ADVICE) assert.doesNotMatch(html, re);
  setLang('ja');
  const ja = String(renderWaitPanel(fs, waitModel(fs, { offer: { kind: 'practice' } }), { open: true }));
  assert.equal(ja, '');
  for (const re of ADVICE_JA) assert.doesNotMatch(ja, re);
});

test('LP85-13 guide 5/6 (the castle step, a real battle to verify): the rail repeats the castle step; its timers stay', () => {
  const fs = world();
  const m = waitModel(fs, { offer: OFFER });
  assert.equal(m.guide?.id, 'castle');
  assert.deepEqual(m.suggestions, []);
  assert.deepEqual(m.outlook, []);
  assert.ok(m.timers.some(t => t.kind === 'hostReady'), 'the host timer is a fact, not advice');
  setLang('en');
  const html = String(renderWaitPanel(fs, m, { open: true }));
  assert.match(html, /Guide 5\/6/);
  assert.match(html, /data-wait-timer="hostReady"/);
  for (const re of [...ADVICE, /Verify a real battle/]) assert.doesNotMatch(html, re);
  // steadyWaitModel carries the guide of the new model
  const st = steadyWaitModel(fs, null, m);
  assert.equal(st.shown.guide?.id, 'castle');
});

for (const [name, opts] of [['the guide dismissed', { dismissed: ['onboarding'] }], ['the guide at 6/6 (a rival castle held)', { held: true }], ['the guide turned off', {}]]) {
  test(`LP85-13 ${name}: the rail is as before (its suggestions and outlook)`, () => {
    const fs = world(opts);
    if (name.includes('turned off')) fs.ui.guide = 'off';
    assert.equal(guideStepNow(fs), null);
    const m = waitModel(fs, { offer: OFFER });
    assert.equal(m.guide ?? null, null);
    assert.ok(m.suggestions.length > 0);
    setLang('en');
    const html = String(renderWaitPanel(fs, m, { open: true }));
    assert.match(html, /Things you can do/);
    assert.doesNotMatch(html, /data-wait-guide/);
  });
}

test('LP85-13 a finished game: no guide step either (fix-lp84 keeps its panel)', () => {
  const fs = world({ ended: 'won' });
  assert.equal(guideStepNow(fs), null);
  assert.equal(waitModel(fs, { offer: OFFER }).ended, 'won');
  assert.equal(String(renderGuideRepeat(fs)), '');
});

test('LP85-13 the village drawer: the guide step on top, and the card that does it first (build → the build card)', () => {
  const fs = world({ fresh: true, arrivals: 0 });
  setLang('en');
  const strip = String(renderGuideRepeat(fs));
  assert.match(strip, /data-guide-repeat="build"/);
  assert.match(strip, /Guide 1\/6/);
  assert.match(strip, /data-act="ob-go"/);
  const cards = renderHolding(fs, { guideStep: 'build' }).map(String);
  const at = id => cards.findIndex(c => c.includes(`id="${id}"`));
  assert.ok(at('hp-build') >= 0 && at('hp-build') < at('hp-harvest'), `build card before the stores (${at('hp-build')} / ${at('hp-harvest')})`);
  assert.match(cards[at('hp-build')], /data-guide-now="1"/);
  // without a guide step: the order of today
  const plain = renderHolding(fs).map(String);
  const pat = id => plain.findIndex(c => c.includes(`id="${id}"`));
  assert.ok(pat('hp-harvest') < pat('hp-build'));
  assert.ok(!plain.some(c => c.includes('data-guide-now')));
});

test('LP85-13 the village drawer: train / form steps put the troops card first; march and castle steps move nothing', () => {
  const fs = world({ fresh: false });
  const cards = s => renderHolding(fs, { guideStep: s }).map(String);
  for (const s of ['train', 'muster']) {
    const c = cards(s);
    const troops = c.findIndex(x => x.includes('id="hp-troops-h"'));
    assert.ok(troops >= 0 && troops < c.findIndex(x => x.includes('id="hp-harvest"')), s);
    assert.match(c[troops], /data-guide-now="1"/);
  }
  for (const s of ['march', 'castle']) assert.ok(!cards(s).some(x => x.includes('data-guide-now')), s);
});

test('LP85-13 app.mjs: the village drawer is headed by the guide step and tells the card which step it is', () => {
  const src = readFileSync(new URL('../../permutation-server/web/frontier/app.mjs', import.meta.url), 'utf8');
  assert.match(src, /d\.kind === 'holding'\) \{ const g = onboardingCard\.guideStepNow\(FS\); parts\.push\(onboardingCard\.renderGuideRepeat\(FS, g\), holdingScreen\.render\(FS, \{ guideStep: g\?\.id \?\? null \}\)\); \}/);
});
