// fix-lp84b — loop-play84's leftovers that need no owner answer:
//   LP84-5  "Choose your first building" opened the Village drawer scrolled to the LAND card's last paragraph (the
//           upkeep rule), with the first-building card below it: the press brought the card in only as far as needed
//           (`block: 'nearest'` = the card's foot on the drawer's foot). The card the press names heads the drawer now
//           (`block: 'start'`), as every new choice's card does (app.mjs renderPanel `head.toHead`).
//   LP84-8  with Effects off, a rival's "great work complete" banner stood full-width behind the result card: the result
//           screen does not wait for the banner with effects off (economyfx.mjs), so both stood at once. With effects
//           off, no completion banner is shown once the record has a result, and one that stands is taken away.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as F from '../demo/src/economyfx.mjs';

const src = f => readFileSync(new URL(f, import.meta.url), 'utf8');

/** A recording fx engine whose banners can be cancelled (the page's engine returns `[{id, cancel}]` from play). */
function recorder() {
  const calls = [];
  return { calls, play(name, args) { const c = { name, args, cancelled: false }; calls.push(c); return [{ id: calls.length, cancel: () => { c.cancelled = true; } }]; },
    shake() { return true; }, sound() { return false; }, onPaint() { return () => {}; }, map: null };
}
/** A goal record with one great-work site of nation 2 (a rival of player 0) at `share`. */
const rec = (turn, share, result = null) => ({ posted: 1, player: 0, turn, result,
  economy: { sites: [{ nation: 2, p: 1, q: 1, tile: 5, share, done: share >= 1 ? turn : null }], caravans: [], recent: [] } });
const WON = { nations: [2], paths: [{ path: 'economy', nations: [2] }] };

function rig(mode) {
  let ms = 0, bellFn = null;
  const fx = recorder();
  const eco = F.createEconomyFx({ fx, motion: () => mode, now: () => ms, doc: null, onBus: (type, fn) => { if (type === 'bell') bellFn = fn; return () => {}; }, timer: () => {} });
  return { fx, eco, tick: d => { ms += d; }, bell: turn => bellFn?.({ turn }), banners: () => fx.calls.filter(c => c.name === 'banner') };
}

test('LP84-8: effects off, the completion that decides the game shows no banner behind the result card', () => {
  const r = rig('off');
  r.eco.step(rec(150, 0.9));
  r.tick(700); r.eco.step(rec(151, 1, WON));
  r.bell(151); r.tick(F.BELL_WAIT_S * 1000); r.eco.flush();
  assert.equal(r.banners().length, 0, JSON.stringify(r.banners().map(b => b.args.title)));
  assert.equal(r.eco.holding(), false, 'effects off: the result screen comes at once (unchanged)');
  // the site's own light still plays (only the full-width banner is left out)
  assert.ok(r.fx.calls.some(c => c.name === 'flash'), 'the site still flashes');
});

test('LP84-8: effects off, a completion banner that stands when the result comes is taken away', () => {
  const r = rig('off');
  r.eco.step(rec(150, 0.9));
  r.tick(700); r.eco.step(rec(151, 1));
  r.bell(151); r.tick(F.BELL_WAIT_S * 1000); r.eco.flush();
  assert.equal(r.banners().length, 1, 'no result yet: the banner is an information effect and shows with effects off');
  assert.equal(r.banners()[0].cancelled, false);
  r.tick(700); r.eco.step(rec(151, 1, WON));
  assert.equal(r.banners()[0].cancelled, true, 'the result came while it stood: taken away');
});

test('LP84-8: effects off, a waiting completion banner is dropped when the result comes before it plays', () => {
  const r = rig('off');
  r.eco.step(rec(150, 0.9));
  r.tick(700); r.eco.step(rec(151, 1));
  r.tick(700); r.eco.step(rec(151, 1, WON));
  r.bell(151); r.tick(F.BELL_WAIT_S * 1000); r.eco.flush();
  assert.equal(r.banners().length, 0);
});

test('LP84-8: with effects on (full and reduced) the result still waits for the banner, which plays (unchanged)', () => {
  for (const mode of ['full', 'reduced']) {
    const r = rig(mode);
    r.eco.step(rec(150, 0.9));
    r.tick(700); r.eco.step(rec(151, 1, WON));
    assert.equal(r.eco.holding(), true, `${mode}: the result screen waits`);
    r.bell(151); r.tick(500); assert.equal(r.eco.flush(), true);
    assert.equal(r.banners().length, 1, mode);
    assert.equal(r.banners()[0].cancelled, false, mode);
    r.tick(700); r.eco.step(rec(151, 1, WON));
    assert.equal(r.banners()[0].cancelled, false, `${mode}: not taken away`);
  }
});

test('LP84-5: "Choose your first building" brings the build card to the drawer\'s head, not its foot', () => {
  const s = src('../../permutation-server/web/frontier/app.mjs');
  const i = s.indexOf("  'home-begin': () => {\n    ACTIONS['home-begin']();");
  assert.ok(i > 0, 'the page\'s home-begin press');
  const body = s.slice(i, s.indexOf('\n  },', i));
  assert.match(body, /const panel = \$\('hp-build'\);/);
  assert.match(body, /panel\?\.scrollIntoView\?\.\(\{ block: 'start', behavior: 'auto' \}\);/);
  assert.doesNotMatch(body, /block: 'nearest'/);
  assert.match(body, /b\.focus\(\{ preventScroll: true \}\);/, 'the focus still moves nothing');
});
