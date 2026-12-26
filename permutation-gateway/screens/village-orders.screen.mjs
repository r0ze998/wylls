// (launch-lane3 2026-12-25) A player with two or three villages, in the real page (Chromium): the village a bar card SHOWS is the
// village its order is FOR. The bar finds its card by the selected tile (hud/subject.mjs), the village orders act on the open
// village (controller.mjs activeHolding), and these moved one without the other (each ordered for the wrong village before):
//   1. the chips of a tile where hosts of two villages stand, then the 「村」 chip      (app.mjs handHost)
//   2. the player's own second village found by the map search                          (app.mjs search-go)
//   3. 「この村の軍勢を見る」 of village B in the hosts drawer, while A's card is up       (app.mjs hosts-village)
//   4. a village lost between two reads: the open one was kept by its place in the list (controller.mjs applyMeResult)
// What an order is for is read from the page's own record of it (FS.orders, written for a refused order too): the page is
// KEYLESS (ws07/nokey-page.mjs), so every order is refused before anything is built, signed or sent.
// Muted. Run by hand:  cd permutation-gateway && node --test screens/village-orders.screen.mjs
// Pictures too:        VILLAGE_SHOTS=<folder> node --test screens/village-orders.screen.mjs
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync } from 'node:fs';
import { chromium } from 'playwright-core';
import { startServer } from './server.mjs';
import * as W from './world.mjs';
import * as NK from './ws07/nokey-page.mjs';
import { decode } from '../../permutation-server/web/frontier/fcodec.mjs';
import { hostId } from '../../permutation-server/web/frontier/faddr.mjs';
import { muted } from '../../scripts/browser/muted.mjs';

const SHOTS = process.env.VILLAGE_SHOTS || null, { HOME } = W;
const b64 = b => Buffer.from(b).toString('base64'), bytes = s => new Uint8Array(Buffer.from(s, 'base64'));
// A is the fixture's village; B and C stand on two other sites of the same province
const A = { p: HOME.p, q: HOME.q, site: HOME.site, gen: HOME.gen, tile: HOME.tile };
const at = site => ({ p: HOME.p, q: HOME.q, site, gen: 1, tile: W.HOME_SITES[site] });
const B = at(5), C = at(8);
const HOST = { aOnB: W.HOSTS.free, bHome: hostId({ ...B, seq: 1 }) };

let browser, srv, base;
before(async () => {
  if (SHOTS) mkdirSync(SHOTS, { recursive: true });
  srv = await startServer({ keyless: true });
  const port = Number(new URL(srv.url).port);
  base = NK.pageBase(port);
  browser = await chromium.launch(muted(NK.launchOptions(port)));
});
after(async () => { await browser?.close(); await srv?.close(); });

/** The viewer's record with these villages: each A's own record at another site, at its own address, and named by the Citizen (herald.mjs checkMe). */
const villages = list => rec => {
  if (!rec.holdings?.length) return rec;
  const own = rec.holdings[0], { kind: _c, ...citizen } = decode('Citizen', bytes(rec.citizen.bytes_b64)), { kind: _h, ...h } = decode('Holding', bytes(own.bytes_b64));
  return { ...rec,
    citizen: { ...rec.citizen, bytes_b64: b64(W.encode('Citizen', { ...citizen, holdingsN: list.length, holding: list.map(({ p, q, site, gen }) => ({ p, q, site, gen })) })) },
    holdings: list.map(v => (v === A ? own : { address: srv.viewer.A.of('Holding', v), bytes_b64: b64(W.encode('Holding', { ...h, ...v, order: 2, transit: [null, null, null, null], queue: [] })) })) };
};
/** The province with B's own host at home and one of A's hosts standing on B's tile. */
const crossed = path => {
  const m = /^\/h\/province\/(-?\d+),(-?\d+)\/(latest|\d+)$/.exec(path);
  if (!m || Number(m[1]) !== HOME.p || Number(m[2]) !== HOME.q) return null;
  const env = W.provinceEnvelope(HOME.p, HOME.q, m[3] === 'latest' ? W.BELL : Number(m[3])), { kind: _k, ...pr } = decode('Province', bytes(env.bytes));
  const n = pr.nEntries, own = pr.entries.slice(0, n), free = own.find(e => String(e.id) === String(HOST.aOnB));
  const entries = [...own.map(e => (e === free ? { ...e, tile: B.tile } : e)), { ...free, id: HOST.bHome, tile: B.tile }];
  const siteMirror = pr.siteMirror.map((s, i) => ([B.site, C.site].includes(i) ? { ...pr.siteMirror[A.site], gen: 1 } : s));
  return { json: { ...env, bytes: b64(W.encode('Province', { ...pr, entries, nEntries: entries.length, siteMirror })) } };
};

const DESK = { width: 1440, height: 900 }, PHONE = { width: 390, height: 844 };
async function open(t, list, viewport = DESK) {
  srv.stage('holding'); srv.meWith(villages(list)); srv.heraldWith(crossed);
  const context = await browser.newContext({ viewport, locale: 'ja-JP', timezoneId: 'UTC' });
  t.after(async () => { await NK.assertKeyless(context, assert); await context.close(); srv.meWith(null); srv.heraldWith(null); });
  await context.addInitScript(() => { localStorage.setItem('wylls-bgm:v1', '{"v":1,"on":false}'); localStorage.setItem('ps-ffx:v1', '{"muted":true}'); });
  await NK.prepare(context, srv.viewer, { lang: 'ja' });
  const page = await context.newPage(), errors = [];
  page.setDefaultTimeout(10_000);
  page.on('pageerror', e => errors.push(e.message));
  t.after(() => assert.deepEqual(errors, [], 'no page error'));
  await page.clock.setFixedTime(new Date(W.LATEST_UNIX * 1000 + 500));
  await page.goto(`${base}/frontier/index.html?at=${HOME.p},${HOME.q},${HOME.tile},1.0`);
  await page.waitForFunction(() => /\d/.test(document.getElementById('bell-chip')?.textContent ?? '') && document.body.dataset.stage !== 'loading');
  await page.waitForFunction(async n => (await import('/frontier/fstate.mjs')).FS.holdings?.length === n, list.length);
  await page.waitForFunction(async k => !!(await import('/frontier/fstate.mjs')).FS.provinces?.get(k)?.province, `${HOME.p},${HOME.q}`);
  return page;
}
/** What the page says: the card in the bar (its village by its tile), the village the plate names, the last order's village. */
const says = page => page.evaluate(async () => {
  const { FS, activeHolding } = await import('/frontier/fstate.mjs'), { subjectOf } = await import('/frontier/hud/subject.mjs');
  const sub = subjectOf(FS), h = activeHolding(FS), bar = document.getElementById('hand');
  return { card: sub ? { kind: sub.kind, tile: sub.holding.tile, shown: !!bar && !bar.hidden && !!bar.querySelector('.hand-btn') } : null, open: h?.tile ?? null, order: FS.orders?.[0]?.tile?.tile ?? null, orders: FS.orders?.length ?? 0 };
});
const settle = page => page.waitForTimeout(350);
const press = async (page, sel) => { await page.locator(sel).first().click(); await settle(page); };
/** Open a village's card as the page does (the plate's own press, then a tap on the village: here by the hand's own opener). */
const openCard = async (page, i) => {
  await page.evaluate(async i => { const { FS, invalidate } = await import('/frontier/fstate.mjs'), h = FS.holdings[i]; FS.activeHolding = i; FS.selected = { kind: 'tile', p: h.p, q: h.q, idx: h.tile }; FS.hand = null; FS.tab = 'map'; invalidate('map', 'panel', 'tabs', 'rail'); }, i);
  await settle(page);
};
const harvest = page => press(page, '#hand .hand-btn[data-hand="harvest"]');
const shot = async (page, name) => { if (SHOTS) await page.screenshot({ path: `${SHOTS}/${name}.png` }); };
/** The order just pressed is for the village on the card. */
async function orderIsForTheCard(page, want, why) {
  const before = await says(page);
  assert.equal(before.card?.kind, 'village', why);
  assert.equal(before.card.tile, want.tile, why);
  await harvest(page);
  const s = await says(page);
  assert.equal(s.orders, before.orders + 1, 'one order, recorded by the page');
  assert.equal(s.order, want.tile, `${why}: the order is for the village on the card`);
}

/** Village A's host on B's tile in hand, then the chips: B's own host, then its 「村」. */
async function chips(page) {
  // village A's host that stands on B's tile takes the hand: A is the open village (as 「次の軍勢」 and the hosts list do)
  await page.evaluate(async ([b, id]) => { const { FS, invalidate } = await import('/frontier/fstate.mjs'); FS.activeHolding = 0; FS.selected = { kind: 'tile', p: b.p, q: b.q, idx: b.tile }; FS.hand = { host: id, pop: null }; FS.tab = 'map'; invalidate('map', 'panel', 'tabs', 'rail'); }, [B, String(HOST.aOnB)]);
  await settle(page);
  assert.deepEqual((await says(page)).open, A.tile, 'village A is open');
  await press(page, `#hand [data-act="hand-host"][data-host="${HOST.bHome}"]`);
  await press(page, '#hand .hand-back');
}

test('the chips of a tile where hosts of two villages stand: the 「村」 chip shows village B, and its order is for B', { timeout: 45_000 }, async t => {
  const page = await open(t, [A, B]);
  await chips(page);
  await shot(page, '1-chip');
  await orderIsForTheCard(page, B, 'after the chips');
});

test('the player\'s own second village, chosen from the map search: its card orders for it', { timeout: 45_000 }, async t => {
  const page = await open(t, [A, B]);
  assert.equal((await says(page)).open, A.tile, 'village A is open');
  // (a pin the player put on village B: 「ピン」 lists the pins; a lord's own villages are found by name in the same way)
  await page.evaluate(async b => { const { FS } = await import('/frontier/fstate.mjs'); FS.pins = [{ p: b.p, q: b.q, tile: b.tile, name: null }]; }, B);
  await press(page, '#search-btn');
  await page.locator('#map-search-q').fill('ピン');
  await settle(page);
  await press(page, '#map-search-results [data-act="search-go"]');
  await page.waitForTimeout(700);
  await shot(page, '2-search');
  await orderIsForTheCard(page, B, 'after the search');
});

test('village B chosen in the hosts drawer while village A\'s card is up: no card of A is left to order for B', { timeout: 45_000 }, async t => {
  const page = await open(t, [A, B]);
  await openCard(page, 0);
  assert.equal((await says(page)).card.tile, A.tile);
  await press(page, '#tabs [data-tab="hosts"]');
  await page.locator(`[data-act="hosts-village"][data-site="${B.site}"]`).focus();   // (by the keyboard: it must not be thrown onto the map)
  await page.keyboard.press('Enter'); await settle(page);
  await shot(page, '3-hosts');
  const s = await says(page);
  assert.notEqual(await page.evaluate(() => document.activeElement?.id ?? ''), 'frontier-map', 'the keyboard is not moved to the map');
  assert.equal(s.open, B.tile, 'village B is open');
  assert.ok(!s.card || s.card.tile === B.tile, 'the card of village A is not left in the bar');
});

test('the plate and its village numbers follow the same rule (hidden while a village\'s card is up today: pressed here by script)', { timeout: 45_000 }, async t => {
  const page = await open(t, [A, B]);
  for (const sel of ['.plate-pip[data-i="1"]', '.plate-main[data-act="home"]']) {
    await openCard(page, 0);
    for (let i = 0; i < 3 && (await says(page)).open !== B.tile; i++) { await page.evaluate(sel => document.querySelector(sel).click(), sel); await page.waitForTimeout(900); }
    const s = await says(page);
    assert.equal(s.open, B.tile, `${sel}: village B is open`);
    assert.ok(!s.card || s.card.tile === B.tile, `${sel}: the card of village A is not left in the bar`);
  }
});

test('village B is lost between two reads while C\'s card is up: C stays the open village, and the order is for C', { timeout: 45_000 }, async t => {
  const page = await open(t, [A, B, C]);
  await openCard(page, 2);
  srv.meWith(villages([A, C]));
  await page.evaluate(async () => { await (await import('/frontier/controller.mjs')).refresh(); });
  await page.waitForFunction(async () => (await import('/frontier/fstate.mjs')).FS.holdings?.length === 2);
  await settle(page);
  await shot(page, '4-lost');
  assert.equal((await says(page)).open, C.tile, 'C is still the open village');
  await orderIsForTheCard(page, C, 'after the read');
});

test('the open village itself is lost: its card is gone, and the village opened instead orders for itself', { timeout: 45_000 }, async t => {
  const page = await open(t, [A, B, C]);
  await openCard(page, 1);
  srv.meWith(villages([A, C]));
  await page.evaluate(async () => { await (await import('/frontier/controller.mjs')).refresh(); });
  await page.waitForFunction(async () => (await import('/frontier/fstate.mjs')).FS.holdings?.length === 2);
  await settle(page);
  const s = await says(page);
  assert.equal(s.open, A.tile, 'the first village is opened');
  assert.ok(!s.card || s.card.kind !== 'village' || s.card.tile === A.tile, 'no card of a village that is not the open one');
});

test('on a phone: the hosts of village B are opened from a drawer over village A\'s card; closing it does not bring A\'s card back to order for B', { timeout: 45_000 }, async t => {
  const page = await open(t, [A, B], PHONE);
  await openCard(page, 0);
  assert.equal((await says(page)).card.tile, A.tile);
  await press(page, '#tabs [data-tab="hosts"]');
  await press(page, `[data-act="hosts-village"][data-site="${B.site}"]`);
  await press(page, '[data-act="drawer-close"]');
  await shot(page, '5-phone-hosts');
  const s = await says(page);
  assert.equal(s.open, B.tile, 'village B is open');
  assert.ok(!s.card || s.card.tile === B.tile, 'the card of village A is not back in the bar');
});

test('on a phone: the chips of a tile where hosts of two villages stand', { timeout: 45_000 }, async t => {
  const page = await open(t, [A, B], PHONE);
  await chips(page);
  await shot(page, '6-phone-chip');
  await orderIsForTheCard(page, B, 'after the chips');
});
