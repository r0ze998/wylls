// (launch-lane3 2026-12-25) An open march order takes only a place the host can march to, in the real page (Chromium), phone and
// desktop: a tap on water is answered on the map and the order keeps the place it had; 「決める」 with nothing typed, or with a water
// tile, is refused in words. Before, each of these became the destination: 「道が見つかりません」 with the seal off (blank fields: tile 0
// of province (0,0)). The rules themselves are checked key-free in test/web-frontier-nearby-reachable.test.mjs.
// KEYLESS always (ws07/nokey-page.mjs): no seed, a wallet that refuses to sign, every key operation counted and checked empty.
// Muted. Run by hand:  cd permutation-gateway && node --test screens/march-reachable.screen.mjs
// Pictures too:        MARCH_SHOTS=<folder> node --test screens/march-reachable.screen.mjs
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync } from 'node:fs';
import { chromium } from 'playwright-core';
import { startServer } from './server.mjs';
import { LATEST_UNIX, HOME, HOSTS } from './world.mjs';
import * as NK from './ws07/nokey-page.mjs';
import { muted } from '../../scripts/browser/muted.mjs';

const SHOTS = process.env.MARCH_SHOTS || null;
const WET_NOTE = '山や水のマスには進めません';
let browser, srv, base;
before(async () => {
  if (SHOTS) mkdirSync(SHOTS, { recursive: true });
  srv = await startServer({ keyless: true });
  const port = Number(new URL(srv.url).port);
  base = NK.pageBase(port);
  browser = await chromium.launch(muted(NK.launchOptions(port)));
});
after(async () => { await browser?.close(); await srv?.close(); });

async function open(t, vp) {
  srv.stage('holding');
  const { width, height, phone } = vp;
  const context = await browser.newContext({ viewport: { width, height }, isMobile: phone, hasTouch: phone, locale: 'ja-JP', timezoneId: 'UTC' });
  t.after(async () => { await NK.assertKeyless(context, assert); await context.close(); });
  await context.addInitScript(() => { localStorage.setItem('wylls-bgm:v1', '{"v":1,"on":false}'); localStorage.setItem('ps-ffx:v1', '{"muted":true}'); });
  await NK.prepare(context, srv.viewer, { lang: 'ja' });
  const page = await context.newPage(), errors = [];
  page.on('pageerror', e => errors.push(e.message));
  t.after(() => assert.deepEqual(errors, [], 'no page error'));
  await page.clock.setFixedTime(new Date(LATEST_UNIX * 1000 + 500));
  await page.goto(`${base}/frontier/index.html?at=${HOME.p},${HOME.q},${HOME.tile},1.0`);
  await page.waitForFunction(() => /\d/.test(document.getElementById('bell-chip')?.textContent ?? '') && document.body.dataset.stage !== 'loading');
  await page.locator('#frontier-map[data-lod="tile"][data-terrain="ready"]').waitFor();
  return page;
}
/** The nearest tile no host can stand on, and a walkable one two or more tiles away: from the page's own rules module. */
const spotsOf = page => page.evaluate(async ([p, q, from]) => {
  const { tileHex, hexDistance } = await import('/frontier/fgeo.mjs'), { kernel } = await import('/frontier/wasm.mjs'), { FS } = await import('/frontier/fstate.mjs');
  const seed = FS.record.rings.find(r => r.d === 2).seed;
  const g = (await kernel()).call('generate_province', { ring_seed: Uint8Array.from(seed.match(/../g), x => parseInt(x, 16)), p, q }).value;
  const o = tileHex(p, q, from), far = i => { const h = tileHex(p, q, i); return hexDistance(o.q, o.r, h.q, h.r); }, on = i => ((BigInt(g.passableMask) >> BigInt(i)) & 1n) === 1n;
  const ids = Array.from({ length: 61 }, (_, i) => i).filter(i => i !== from).sort((a, b) => far(a) - far(b));
  return { wet: ids.find(i => !on(i)), dry: ids.find(i => on(i) && far(i) >= 2) };
}, [HOME.p, HOME.q, HOME.tile]);
/** Press the tile where the map shows it, once the camera rests (as interaction.screen.mjs tapTile). */
async function tapTile(page, tile) {
  const at = await page.evaluate(async ([p, q, tile]) => {
    if (!window.__map) {
      const { FrontierMap } = await import('/frontier/map/fmap.mjs');
      const P = FrontierMap.prototype, draw = P.draw;
      P.draw = function (...a) { window.__map = this; return draw.apply(this, a); };
      for (let i = 0; i < 80 && !window.__map; i++) { window.dispatchEvent(new Event('resize')); await new Promise(r => setTimeout(r, 50)); }
    }
    const m = window.__map, frame = () => new Promise(r => requestAnimationFrame(r));
    for (let still = 0, i = 0; still < 10 && i < 400; i++) { await frame(); still = m.cam.moving || m.reachFly ? 0 : still + 1; }
    const { tileHex } = await import('/frontier/fgeo.mjs'), { project } = await import('/map.mjs');
    const h = tileHex(p, q, tile), c = project(h.q, h.r);
    return m.project(c.x, c.y);
  }, [HOME.p, HOME.q, tile]);
  await page.mouse.click(at.x, at.y);
}
const stateOf = page => page.evaluate(async () => {
  const { FS } = await import('/frontier/fstate.mjs'), c = FS.compose, n = FS.notice;
  return { dest: c?.dest ? [c.dest.p, c.dest.q, c.dest.tile] : null, error: c?.routeError ?? null, road: !!c?.route, note: FS.mapNote ? { text: FS.mapNote.text, tile: FS.mapNote.tile } : null, notice: n?.ok === false ? n.code : null };
});
/** The guide's 「移動する土地を選ぶ」 (screens/onboarding.mjs marchObjective): the card opens with no destination yet. */
const openOrder = page => page.evaluate(async id => { const { ACTIONS } = await import('/frontier/controller.mjs'); ACTIONS['compose-close'](); ACTIONS.compose({ host: id, stay: 'map' }); }, String(HOSTS.free));
/** The coordinates form, opened and submitted as the player does it (its own fields and 「決める」). */
const decide = (page, v) => page.evaluate(v => {
  for (const d of document.querySelectorAll('details')) if (d.querySelector('form[data-form="dest"]')) d.open = true;
  const f = document.querySelector('form[data-form="dest"]');
  for (const [k, x] of Object.entries(v)) f.elements[k].value = x;
  f.requestSubmit();
}, v);

for (const vp of [{ name: 'desktop', width: 1440, height: 900, phone: false }, { name: 'phone', width: 390, height: 844, phone: true }]) {
  test(`an open order and a place no march can reach (${vp.name})`, { timeout: 90_000 }, async t => {
    const page = await open(t, vp), { wet, dry } = await spotsOf(page);
    assert.ok(Number.isInteger(wet) && Number.isInteger(dry), 'the home province has water or a mountain, and land');
    const shot = async name => { if (SHOTS) await page.screenshot({ path: `${SHOTS}/${vp.name}-${name}.png` }); };
    const settled = async say => { await page.waitForFunction(say); await page.waitForTimeout(400); return stateOf(page); };
    // 1. no place chosen yet: water is answered on the map, and none is chosen
    await openOrder(page);
    await tapTile(page, wet);
    let s = await settled(async () => !!(await import('/frontier/fstate.mjs')).FS.mapNote);
    assert.deepEqual([s.dest, s.error, s.note], [null, null, { text: WET_NOTE, tile: wet }]);
    await shot('1-water-first');
    // 2. a place with a road is taken; a tap on water then leaves it, its road and the seal as they are
    await tapTile(page, dry);
    s = await settled(async () => !!(await import('/frontier/fstate.mjs')).FS.compose?.route);
    assert.deepEqual([s.dest, s.road], [[HOME.p, HOME.q, dry], true]);
    await tapTile(page, wet);
    s = await settled(async () => (await import('/frontier/fstate.mjs')).FS.mapNote?.text?.length > 0);
    assert.deepEqual([s.dest, s.road, s.error, s.note], [[HOME.p, HOME.q, dry], true, null, { text: WET_NOTE, tile: wet }], 'the order keeps its place');
    assert.equal(await page.locator('[data-act="march-send"]').first().isEnabled(), true, 'and can still be sealed');
    await shot('2-water-after-land');
    // 3. the coordinates: nothing typed, then the water tile
    await openOrder(page);
    await page.locator('form[data-form="dest"]').waitFor({ state: 'attached' });
    await decide(page, { p: '', q: '', tile: '' });
    s = await settled(async () => (await import('/frontier/fstate.mjs')).FS.notice?.ok === false);
    assert.deepEqual([s.dest, s.notice], [null, 'NoDestination'], 'not tile 0 of province (0,0)');
    await shot('3-nothing-typed');
    await decide(page, { p: String(HOME.p), q: String(HOME.q), tile: String(wet) });
    s = await settled(async () => (await import('/frontier/fstate.mjs')).FS.notice?.code === 'NoPath');
    assert.equal(s.dest, null);
    assert.match(await page.evaluate(() => document.body.innerText), new RegExp(WET_NOTE), 'said on the page');
    await shot('4-water-typed');
  });
}
