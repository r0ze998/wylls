// A PLAYER WITHOUT A WALLET AND AN AI RESIDENT FIGHT IN THE SIMULATED WORLD 4 (launch-lane3, 2026-12-26), in a real browser,
// on a desktop and on a phone. Run by hand, from this folder:
//   [W4_SHOTS=<folder>] node --test w4-play.screen.mjs
//
// Real: the page as it is, the browser key it makes for itself (in this throw-away browser profile, by the page's own
// code), its sealed march and its sender, the gateway's operator-paid routes with their checks, the resident's own code,
// and World 4's rules, land, castles and battles. Stand-ins: the chain and the keeper (w4/world.mjs), the payer's and
// the resident's signatures. The player's Citizen and first village are put into the world by the test (joining is not what
// is shown here), and the world's clock is moved forward between two looks. Nothing leaves this machine; muted.
//
// Three plays of each size are about THE ORDER KEY'S 30 DAYS (permutation-server/web/frontier/fkeyrenew.mjs): the
// test says how long the key still works, and the player's own clock shows the world's hour, as it would. The transaction the
// page sends is read, checked and counted by the relay's own code. The last two: answers that are lost on their way to the
// page, of an order the world has taken, and of the gateway as the page opens.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { chromium } from 'playwright-core';
import { muted } from '../../scripts/browser/muted.mjs';
import { tileHex } from '../../permutation-server/web/frontier/fgeo.mjs';
import { startW4 } from './w4/server.mjs';
import { createResident } from './w4/resident.mjs';
import { HOST, GATEWAY, address, standIn, operatorOf, actsOf } from './w4/operator.mjs';

const SHOTS = process.env.W4_SHOTS ?? null;
let browser, dir, realFetch;
before(async () => { realFetch = globalThis.fetch; dir = mkdtempSync(join(tmpdir(), 'w4-play-')); if (SHOTS) mkdirSync(SHOTS, { recursive: true }); browser = await chromium.launch(muted({ channel: 'chromium' })); });
after(async () => { globalThis.fetch = realFetch; await browser?.close(); rmSync(dir, { recursive: true, force: true }); });

// The player: nation 4, a village at (2,1). The resident: nation 3, at (3,0). The castle of nation 3 at (3,1) stands three tiles from
// the player's village and seven from the resident's.
const PLAYER = { nation: 4, p: 2, q: 1, site: 0 }, RESIDENT = { nation: 3, p: 3, q: 0, site: 0 }, CASTLE = { p: 3, q: 1 }, NEXT = { p: 1, q: 3 };
/** The herald tells of an order a few seconds after the chain took it, as the real one does (ms): what the page knows of its own armies is that old. */
const BEHIND = 3_000;
const VIEWS = { desktop: { viewport: { width: 1440, height: 900 } }, phone: { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true } };

/** Where a tile of the map is on the screen now, once the map stands still. */
async function tileAt(page, at) {
  return page.evaluate(async at => {
    const { FrontierMap } = await import('/frontier/map/fmap.mjs'), { tileHex } = await import('/frontier/fgeo.mjs'), { project } = await import('/map.mjs');
    const P = FrontierMap.prototype, draw = P.draw;
    if (!window.__map) { P.draw = function (...a) { window.__map = this; return draw.apply(this, a); }; for (let i = 0; i < 80 && !window.__map; i++) { window.dispatchEvent(new Event('resize')); await new Promise(r => setTimeout(r, 50)); } P.draw = draw; }
    const m = window.__map;
    for (let still = 0, i = 0; still < 10 && i < 300; i++) { await new Promise(r => requestAnimationFrame(r)); still = m.cam.moving || m.reachFly ? 0 : still + 1; }
    const h = tileHex(at.p, at.q, at.tile), c = project(h.q, h.r), x = m.project(c.x, c.y);
    return { x: x.x, y: x.y, on: document.elementFromPoint(x.x, x.y)?.tagName ?? null };
  }, at);
}
/** The open card covers a part of the map, on a phone half of it: a finger, or the mouse, drags the map until the tile stands clear of it, as a player does. */
async function dragIntoSight(page, at) {
  if (page.viewportSize().width >= 600) {
    const x = await tileAt(page, at), to = { x: 700, y: 450 };
    if (x.on !== 'CANVAS') { await page.mouse.move(to.x, to.y); await page.mouse.down(); await page.mouse.move(2 * to.x - x.x, 2 * to.y - x.y, { steps: 10 }); await page.mouse.up(); }
    return;
  }
  const cdp = await page.context().newCDPSession(page), touch = (type, x, y) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y, id: 1 }] });
  for (let i = 0, x = await tileAt(page, at); i < 4 && (x.on !== 'CANVAS' || x.y > 380); i++, x = await tileAt(page, at)) {
    const from = { x: 195, y: 340 }, by = { x: Math.max(-120, Math.min(120, 195 - x.x)), y: Math.max(-150, Math.min(60, 270 - x.y)) };
    await touch('touchStart', from.x, from.y);
    for (let k = 1; k <= 10; k++) { await touch('touchMove', from.x + by.x * k / 10, from.y + by.y * k / 10); await page.waitForTimeout(30); }
    await page.waitForTimeout(200); await touch('touchEnd');
  }
  await cdp.detach();
}
/** The player presses a tile of the map (the finger on a phone); it must be in sight, not under a card. */
async function tapTile(page, at) {
  const x = await tileAt(page, at);
  assert.equal(x.on, 'CANVAS', `the tile is in sight (${JSON.stringify(x)})`);
  if (page.viewportSize().width < 600) return page.touchscreen.tap(x.x, x.y);
  await page.mouse.move(x.x, x.y); await page.mouse.down(); await page.waitForTimeout(90); await page.mouse.up();
}

/** Ask again until it is so (the page reads the world's clock every half minute and its own army every few seconds). */
async function until(what, ask, ms = 75_000) {
  for (const end = Date.now() + ms; Date.now() < end; await new Promise(r => setTimeout(r, 250))) if (await ask()) return;
  assert.fail(`not within ${ms / 1000} s: ${what}`);
}
const DEBUG = process.env.W4_SAY === '1';

/**
 * One world, one browser and one player in it: a key the page's own code makes, a Citizen, a village with its starter army.
 * `keyEnds`: the order key works for so many seconds more (else 30 days, and the player's clock is this machine's); `ordersADay`: w4/server.mjs.
 */
async function play(view, scene, act, { keyEnds = null, ordersADay = null } = {}) {
  const s = await startW4({ turn: 31, ordersADay, behind: BEHIND }), w = s.world, ctx = await browser.newContext({ ...VIEWS[view], locale: 'ja-JP', timezoneId: 'Asia/Tokyo' }), ahead = () => Math.round(s.clock.t * 1000 - Date.now());
  await ctx.addInitScript(() => { for (const [k, v] of Object.entries({ 'ps-lang': 'ja', 'ps-fintro:v1': '1', 'wylls-bgm:v1': '{"v":1,"on":false}', 'ps-ffx:v1': '{"muted":true}' })) localStorage.setItem(k, v); });
  if (keyEnds !== null) await ctx.addInitScript(ms => { const wall = Date.now; globalThis.__ahead = ms; Date.now = () => wall() + globalThis.__ahead; }, ahead());
  const page = await ctx.newPage(), errors = [], marches = [], refused = [];
  page.on('pageerror', e => errors.push(e.message));
  page.on('request', r => { if (new URL(r.url()).pathname === '/gw/f/devnet-play/march/sponsored') marches.push(JSON.parse(r.postData())); });
  page.on('response', async r => { if (r.status() >= 400 && /\/devnet-play\/|\/f\/relay/.test(r.url())) refused.push(`${r.status()} ${new URL(r.url()).pathname} ${(await r.text().catch(() => '')).slice(0, 200)}`); });
  let n = 0;
  const g = { s, w, page, marches, refused,
    shot: async what => { if (SHOTS) await page.screenshot({ path: join(SHOTS, `${view}-${scene}-${++n}-${what}.png`) }); },
    text: async () => (await page.evaluate(() => document.body.innerText)).replace(/\s*\n\s*/g, ' / '),
    says: (what, re) => until(what, async () => re.test(await g.text())),
    /** On a phone the bottom sheet is raised by its handle, to read what the desktop's left column says. */
    raise: async () => { if (view === 'phone' && await page.locator('#panel').getAttribute('data-sheet') === 'peek') await page.locator('[data-sheet-handle]').tap(); },
    seesTurn: turn => until(`the page is at turn ${turn}`, () => page.evaluate(async t => (await import('/frontier/fstate.mjs')).FS.nowBell >= t, turn)),
    /** The world's clock goes on by `secs`, and the player's with it. */
    on: async secs => { s.forward(secs); if (keyEnds !== null) await page.evaluate(ms => { globalThis.__ahead = ms; }, ahead()); },
    /** The world goes on to second `into` of `turn`; `step`: what a resident does meanwhile. */
    live: async (turn, into, step = null) => { while (s.clock.t < s.clockAt(turn, into)) { await step?.(); await g.on(Math.min(60, Math.max(1, s.clockAt(turn, into) - s.clock.t))); } await step?.(); },
    say: async (...x) => { if (DEBUG) console.log(`\n== ${view} ${scene}, turn ${w.turn()}:`, ...x.map(y => JSON.stringify(y)), '\n', (await g.text()).slice(0, 2600)); },
    /** "Seal and depart" on the open order card: one press, one POST, the operator pays, the player's in-game key signs (`meanwhile`: after the press). → its arrival turn. */
    depart: async (meanwhile = null) => {
      const before = marches.length, go = page.locator('[data-act="march-send"]:not([disabled]), [data-act="march-send-wait"]:not([disabled])').first();
      await go.waitFor({ state: 'attached' });
      await g.shot('order');
      assert.equal(marches.length, before, 'nothing is sent before the press');
      await go.click(); await meanwhile?.();
      await until('the march is on its way', () => page.evaluate(async () => (await import('/frontier/fstate.mjs')).FS.compose === null));
      await g.shot('sent');
      assert.equal(marches.length, before + 1, `one POST (${refused.join(' | ')})`);
      const sent = s.sentBy(g.key.own).filter(x => x.name === 'Depart');
      assert.equal(sent.length, before + 1, `the chain got it (${refused.join(' | ')})`);
      assert.equal(sent.at(-1).err, null); assert.equal(sent.at(-1).signers[1], g.key.play, 'the in-game key signed'); assert.notEqual(sent.at(-1).payer, g.key.own, 'the operator paid');
      return marches.at(-1).fields.arrive_bell;
    } };
  try {
    await page.goto(`${s.url}/start`);
    g.key = await page.evaluate(async ({ programId, seasonAddress }) => {
      const k = await import('/frontier/fbrowserkey.mjs'), h = await k.openBrowserKey({ cluster: 'devnet', scope: k.browserKeyScope({ origin: location.origin, programId, seasonAddress }), create: true });
      localStorage.setItem('ps-wallet', k.BROWSER_KEY_NAME);
      return { own: h.address, play: h.session.address };
    }, { programId: w.program, seasonAddress: w.address });
    w.join({ wallet: g.key.own, session: g.key.play, nation: PLAYER.nation, sessionExpiry: keyEnds === null ? null : Math.floor(s.clock.t) + keyEnds });
    g.home = w.found({ wallet: g.key.own, ...PLAYER });
    g.open = async () => {
      await page.goto(`${s.url}/frontier/index.html?at=${PLAYER.p},${PLAYER.q},${g.home.tile},1.0`);
      await page.waitForFunction(() => /\d/.test(document.getElementById('bell-chip')?.textContent ?? '') && document.body.dataset.stage === 'final');
    };
    await act(g);
    assert.deepEqual(errors, []);
  } finally { if (SHOTS) await page.screenshot({ path: join(SHOTS, `${view}-${scene}-end.png`) }).catch(() => {}); await ctx.close(); await s.close(); }
}
const hosts = page => page.locator('#tabs [data-tab="hosts"]').click();
/** Open land two tiles from the player's village. */
function openLand({ w, home }) {
  const pv = w.provinces().find(x => x.p === PLAYER.p && x.q === PLAYER.q), b = tileHex(PLAYER.p, PLAYER.q, home.tile), far = i => { const a = tileHex(PLAYER.p, PLAYER.q, i); return Math.max(Math.abs(a.q - b.q), Math.abs(a.r - b.r), Math.abs(a.q + a.r - b.q - b.r)); };
  const land = pv.terrain.findIndex((t, i) => t === 0 && far(i) === 2 && !pv.sites.includes(i) && pv.keep.tile !== i);
  assert.ok(land >= 0); return land;
}

for (const view of Object.keys(VIEWS)) {
  test(`${view}: the player sends the army without a wallet and holds a castle; the resident defends it; both read how it ended`, { timeout: 280_000 }, () => play(view, 'battle', async g => {
    const { s, w, page, key } = g;
    // ---- the resident, as the devnet client puts it together, with --marches; its program starts later
    const op = operatorOf(w, s.clock), wallet = { address: address('the resident: its wallet') }, session = { address: address('the resident: its session key') }, name = 'the resident', log = [];
    globalThis.fetch = (url, init) => (String(url).startsWith(HOST) ? op.fetch(url, init) : realFetch(url, init));
    w.join({ wallet: wallet.address, session: session.address, nation: RESIDENT.nation });
    w.found({ wallet: wallet.address, ...RESIDENT });
    const ai = await createResident({ name, wallet, session, base: HOST, gateway: GATEWAY, dir: join(dir, view), now: () => s.clock.t * 1000, bellNow: async () => w.turn(), nation: RESIDENT.nation, perDay: 4, sign: b => standIn(name, b), act: actsOf({ w, op, name, wallet, session }), log });
    const castle = () => w.castle(CASTLE.p, CASTLE.q), its = () => s.sentBy(wallet.address).filter(x => x.name === 'Depart');
    s.to(32, 400);
    // ---- the order
    await g.open(); await hosts(page);
    await page.locator('[data-act="compose"]').first().click();
    await page.locator('#mc-title').waitFor({ state: 'attached' });
    await tapTile(page, { ...CASTLE, tile: castle().tile });
    const arrive = await g.depart();
    // ---- on its way, then the battle with the castle's guard
    await g.live(arrive - 1, 420); await g.seesTurn(arrive - 1); await g.shot('on-its-way');
    // (its line in the list of marches: the castle by its nation, as on the order card, and nothing of a wallet)
    await page.locator('#tabs [data-tab="marches"]').click(); await page.locator('.marches .march-to').first().waitFor({ state: 'visible' }); await g.shot('marches');
    const line = await page.locator('.marches').first().innerText(); assert.match(line, /ダンマールの砦へ/); assert.doesNotMatch(line, /ウォレット/);
    await page.locator('#tabs [data-tab="map"]').click();
    await g.live(arrive + 1, 420); await g.seesTurn(arrive + 1);
    assert.ok(w.battles.has(`${CASTLE.p},${CASTLE.q},${arrive}`)); assert.equal(castle().contender, PLAYER.nation);
    await g.shot('castle-held-map'); await g.raise();
    await g.says('the castle tile is held', /\d+ \/ 36 ターン保っています/); await g.shot('castle-held');
    // ---- the resident's program starts: it sees its castle under attack and comes by itself
    await until('the resident sends its army', async () => { await ai.step(); if (its().length) return true; s.forward(60); assert.ok(w.turn() < arrive + 5, 'within four turns'); return false; });
    assert.equal(its()[0].err, null); assert.notEqual(its()[0].payer, wallet.address, 'the operator paid');
    await g.live(arrive + 6, 420, () => ai.step());
    const end = log.find(l => l.step === 'march' && l.what === 'ended');
    assert.equal(end?.kind, 'defend'); assert.ok(end.left > 0 && end.left < 500, JSON.stringify(end)); assert.equal(castle().contender, null, 'the castle is free again');
    // ---- and the player reads it
    await g.seesTurn(arrive + 6); await page.waitForTimeout(20_000);
    await g.say(); await g.shot('castle-lost');
    // (over a phone's map only the newest notice stands: the list of them all is in "More")
    if (view === 'phone') await page.locator('#tabs [data-tab="more"]').click();
    let lost = null;
    await until('the player reads that the army fought, and what it lost', async () => { lost = Number(new RegExp(`あなたの軍勢が戦いました（ターン ${end.arrived}・(\\d+) 兵を失いました）`).exec(await g.text())?.[1] ?? 0); return lost > 0; });
    const report = page.locator(`[data-act="report-open"][data-bell="${end.arrived}"]`).first();
    await report.click(); await g.shot('report');
    // the page works the battle out again from the published records, with the rules this browser runs: the same result
    await until('the page has checked the battle', () => page.evaluate(() => document.querySelector('[data-verify-result]')?.dataset.verifyResult === 'match'));
    await g.say('report'); await g.shot('report-checked');
    const [, less, of] = /あなたの損害[^\d]*(\d+) \/ (\d+)/.exec(await g.text()) ?? [];
    assert.equal(Number(less), lost, 'the report and the news name the same loss');
    assert.equal(w.villages().find(v => v.p === PLAYER.p && v.q === PLAYER.q).reserve[0], Number(of) - lost, 'the others are back in the village');
    // (the page reads a province again every so often: until then it still lists the army where it last saw it)
    await until('the page lists the army at the castle no longer', () => page.evaluate(async () => (await import('/frontier/screens/host.mjs')).hostRows((await import('/frontier/fstate.mjs')).FS).length === 0));
    // ---- opened again: "while you were away" is told to a player who has only this browser
    await g.open();
    await until('the summary speaks of this browser', () => page.evaluate(async () => /^このブラウザには/.test((await import('/frontier/fstate.mjs')).FS.feed?.find(x => x.kind === 'away')?.text ?? '')));
    if (view === 'phone') await page.locator('#away-entry').tap();
    await g.says('and stands on the screen so', /このブラウザには、この世界で確認した記録がまだありません/); await g.shot('opened-again');
    assert.doesNotMatch(await g.text(), /ウォレット/);
  }));

  test(`${view}: out and home again: the army stands on open land, rests, and the player sends it back to the village`, { timeout: 280_000 }, () => play(view, 'home', async g => {
    const { s, page } = g, land = openLand(g);
    s.to(32, 400);
    await g.open(); await hosts(page);
    await page.locator('[data-act="compose"]').first().click();
    await page.locator('#mc-title').waitFor({ state: 'attached' });
    if (view === 'phone') await dragIntoSight(page, { p: PLAYER.p, q: PLAYER.q, tile: land });
    await tapTile(page, { p: PLAYER.p, q: PLAYER.q, tile: land });
    const there = await g.depart(), open = () => page.evaluate(async () => (await import('/frontier/hud/drawer.mjs')).drawerOf((await import('/frontier/fstate.mjs')).FS)?.kind ?? null);
    assert.equal(await open(), null, 'the order card has gone by itself, and the map has the screen');
    await g.live(there + 1, 420); await g.seesTurn(there + 1); await g.shot('there');
    // ---- a march costs strength: the army can go again when it has rested
    await g.live(there + 50, 420); await g.seesTurn(there + 50); await hosts(page);
    const back = page.locator('[data-act="host-return"]:not([disabled])').first();
    await back.waitFor({ state: 'visible' }); await g.shot('rested');
    await back.click(); await page.getByRole('button', { name: '命令を続ける' }).click(); await page.locator('#mc-title').waitFor({ state: 'attached' });
    // (the player looks into the village while the order is still being sent: what they have opened stays when the army has left)
    let looked; const looks = new Promise(r => { looked = r; }); await page.route('**/gw/f/devnet-play/march/sponsored', async r => { await looks; await r.continue(); }, { times: 1 });
    const home = await g.depart(async () => { await page.locator('#tabs [data-tab="holding"]').click(); await until('the village is open', async () => await open() === 'holding'); looked(); });
    await page.waitForTimeout(1500); assert.equal(await open(), 'holding', 'the village stays open'); await g.shot('the-village-stays-open');
    await g.live(home + 2, 420); await g.seesTurn(home + 2); await page.waitForTimeout(12_000); await hosts(page); await page.waitForTimeout(1000);
    await g.says('the player reads that the army is home', new RegExp(`集落に着きました。戦いはありませんでした（ターン ${home} の到着）`));
    await g.says('and finds it in the village', /集落にいます/);
    await g.say(); await g.shot('home');
  }));

  test(`${view}: two armies beyond the border: from the castle it stands on to the next one, and home to the village; each leaves from the province it stands in`, { timeout: 280_000 }, () => play(view, 'onward', async g => {
    const { s, w, page, key } = g, abroad = w.provinces().find(x => x.p === CASTLE.p && x.q === CASTLE.q), next = w.castle(NEXT.p, NEXT.q);
    s.to(32, 400);
    // (a shortcut past the rules: how they came there is not what is shown)
    const first = w.stand({ id: w.provinces().flatMap(x => x.entries).find(e => e.state === 1 && e.faction === PLAYER.nation).id, wallet: key.own, ...CASTLE, tile: abroad.keep.tile });
    const other = w.stand({ wallet: key.own, ...CASTLE, tile: Array.from({ length: 61 }, (_, i) => i).find(i => abroad.terrain[i] === 0 && !abroad.sites.includes(i) && abroad.keep.tile !== i) });
    await g.open(); await hosts(page);
    // ---- on to the next castle: too far away for a finger, so its place is typed into the card
    await page.locator(`[data-act="compose"][data-host="${first}"]`).first().click();
    await page.locator('#mc-title').waitFor({ state: 'attached' });
    const typed = page.locator('form[data-form="dest"]');
    // (on a phone the card keeps the height of the list it was opened from; one that stands small over the map is opened by its line,
    //  and the same line makes an open one small again)
    if (view === 'phone' && await page.locator('#panel').getAttribute('data-sheet') === 'peek') await page.locator('[data-act="order-open"]').first().click();
    if (!await typed.isVisible()) await page.getByText('座標で指定する').first().click();
    for (const [name, v] of Object.entries({ p: NEXT.p, q: NEXT.q, tile: next.tile })) await typed.locator(`input[name="${name}"]`).fill(String(v));
    await typed.locator('button[type="submit"]').click();
    const there = await g.depart();
    // ---- and home
    await hosts(page); await page.locator(`[data-act="host-return"][data-host="${other}"]:not([disabled])`).first().click();
    await page.getByRole('button', { name: '命令を続ける' }).click({ timeout: 8_000 }).catch(() => {});   // (asked only while the first march's own words stand)
    await page.locator('#mc-title').waitFor({ state: 'attached' });
    const home = await g.depart();
    assert.deepEqual(w.transits(key.own).map(x => [x.hostId, x.originP, x.originQ]), [first, other].map(id => [id, CASTLE.p, CASTLE.q]));
    await g.live(home + 1, 420); await g.seesTurn(home + 1);
    await g.says('the player reads that the second is home', new RegExp(`集落に着きました。戦いはありませんでした（ターン ${home} の到着）`)); await g.shot('home');
    assert.deepEqual((({ p, q, tile }) => ({ p, q, tile }))(w.army(other)), { p: PLAYER.p, q: PLAYER.q, tile: g.home.tile });
    await g.live(there + 1, 420); await g.seesTurn(there + 1);
    assert.ok(w.battles.has(`${NEXT.p},${NEXT.q},${there}`)); assert.equal(w.castle(NEXT.p, NEXT.q).contender, PLAYER.nation);
    await g.says('and that the first fought at the next castle', new RegExp(`ターン ${there}`)); await g.say(); await g.shot('next-castle');
  }));

  // ---------------------------------------------------------------- the order key's 30 days
  /** What the chain got of this player, in order. */
  const sent = ({ s, key }) => s.sentBy(key.own).map(x => [x.name, x.err]);
  test(`${view}: a week before the order key ends, the page gives it a later end by itself: once, paid by the operator, and nobody is asked or told`, { timeout: 280_000 }, () => play(view, 'key-in-time', async g => {
    const { s, w, page, key } = g, me = () => w.player(key.own), first = me().sessionExpiry;
    await g.open(); await page.waitForTimeout(12_000);   // (the page reads its player's record every few seconds)
    assert.deepEqual([sent(g), me().sessionExpiry], [[], first], 'more than a week is left');
    await g.on(600);
    await until('the key has a later end', async () => me().sessionExpiry !== first);
    assert.deepEqual(sent(g), [['SetSession', null]]);
    const [x] = s.sentBy(key.own);
    assert.equal(me().session, key.play, 'the same key'); assert.ok(Math.abs(me().sessionExpiry - (s.clock.t + 30 * 86_400 - 600)) < 60, 'for 30 days');
    assert.deepEqual([x.signers.length, x.signers[1], x.payer === x.signers[0], x.payer === key.own], [2, key.own, true, false], 'the key that stays in the browser signs it, the operator pays');
    await page.waitForTimeout(12_000); assert.equal(s.sentBy(key.own).length, 1, 'once'); assert.equal(await page.evaluate(async () => (await import('/frontier/fstate.mjs')).FS.notice), null); await g.shot('as-before');
  }, { keyEnds: 7 * 86_400 + 300 }));

  test(`${view}: back after the order key has ended: a march pressed at once says what it waits for, and leaves with the same key`, { timeout: 280_000 }, () => play(view, 'key-ended', async g => {
    const { s, w, page, key, marches } = g; let asked = 0, answer; const slow = new Promise(r => { answer = r; });
    // (the relay is busy when the page asks by itself, and slow when the press asks: to see what stands there meanwhile)
    await page.route('**/gw/f/relay', async r => { if (r.request().method() !== 'POST') return r.continue(); if (++asked === 1) return r.fulfill({ status: 503, json: { code: 'RelayPending' } }); await slow; return r.continue(); });
    s.to(32, 400);
    await g.open(); await until('the page has asked by itself', async () => asked === 1); await hosts(page);
    await page.locator('[data-act="compose"]').first().click();
    await page.locator('#mc-title').waitFor({ state: 'attached' });
    await tapTile(page, { ...CASTLE, tile: w.castle(CASTLE.p, CASTLE.q).tile });
    await g.depart(async () => {
      await page.locator('.tx-busy', { hasText: '先に、この村を動かす鍵の期限を延ばしています' }).waitFor({ state: 'visible' }); await g.say('it waits'); await g.shot('waits');
      assert.deepEqual([asked, marches.length, sent(g)], [2, 0, []], 'nothing leaves with a key that has ended'); answer();
    });
    assert.deepEqual(sent(g), [['SetSession', null], ['Depart', null]]); assert.equal(w.player(key.own).session, key.play, 'the same key');
  }, { keyEnds: -3_600 }));

  test(`${view}: the order key has ended and the operator pays nothing more today: the order says from when on it goes, and goes then`, { timeout: 280_000 }, () => play(view, 'key-tomorrow', async g => {
    const { s, w, page, key, refused } = g, build = page.locator('[data-act="build"]:not([disabled]):not([aria-disabled="true"])').first(), again = page.locator('[data-act="notice-retry"]');
    for (let i = 0; i < 2; i++) s.book.reserveAct({ wallet: 'another player', worstLamports: 10_000 }).commit();   // (today's two orders are somebody else's)
    await g.open();
    await until('the page has asked by itself', async () => refused.length > 0); assert.match(refused[0], /SponsorActDailyCount/);
    assert.equal(await page.evaluate(async () => (await import('/frontier/fstate.mjs')).FS.notice), null, 'and tells nobody');
    await page.locator('#tabs [data-tab="holding"]').click(); await build.click();
    await page.locator('.tx-refused', { hasText: /この村を動かす鍵の期限が切れています。12月21日 0:00 を過ぎたら、もう一度押してください。/ }).waitFor({ state: 'visible' }); assert.equal(await again.count(), 0, 'no "again" that could not help'); await g.say('tomorrow'); await g.shot('tomorrow');
    assert.deepEqual([refused.length, sent(g)], [1, []], 'not asked again before that time');
    // ---- the operator's midnight has passed (turn 90 begins with it)
    await g.live(90, 60); await g.seesTurn(90);
    await again.waitFor({ state: 'visible' }); await g.shot('midnight'); await again.click();
    await until('the order has landed', async () => sent(g).length === 2);
    assert.deepEqual(sent(g), [['SetSession', null], ['Build', null]]); assert.equal(w.player(key.own).session, key.play); await page.waitForTimeout(3_000); await g.say('built'); await g.shot('built');
  }, { keyEnds: -3_600, ordersADay: 2 }));

  // ---------------------------------------------------------------- an order whose answer is lost on its way
  test(`${view}: the answer to a march is lost, again and again: the page finds out by itself what became of it, also when it was away or closed meanwhile, and the same army marches again`, { timeout: 280_000 }, () => play(view, 'lost-answer', async g => {
    const { s, w, page, key, marches } = g, land = openLand(g);
    // (`lose`: the next order reaches the gateway and the chain, its answer does not come back; `away`: from that moment on the page reads nothing of the world either, as a phone in a pocket)
    let lose = null, away = false, lost = 0;
    await page.route('**/gw/f/devnet-play/march/sponsored', async r => { if (!lose) return r.continue(); away = lose === 'and away'; lose = null; await r.fetch(); await r.abort('connectionreset'); lost++; });
    await page.route('**/h/**', r => (away ? r.abort('internetdisconnected') : r.continue()));
    /** The answer of the `n`-th lost order has not come: the page says that it does not know yet, and that nothing is to be done. */
    const unknown = async n => { await until('the answer is lost', async () => lost === n); await page.locator('.tx-unconfirmed', { hasText: '進軍の命令が世界に届いたかどうかを、まだ確かめられていません。自動で確かめています。送り直す必要はありません。' }).waitFor({ state: 'visible' }); };
    const ON_ITS_WAY = /送信済みだった進軍は記録されました。軍勢は進軍中です。/;
    /** The army has rested since its march that arrived in `turn`; its order card, out to the open land or home again. */
    const rested = async turn => { await g.live(turn + 50, 420); await g.seesTurn(turn + 50); };
    const out = async () => {
      await hosts(page); await page.locator('[data-act="compose"]').first().click(); await page.locator('#mc-title').waitFor({ state: 'attached' });
      await dragIntoSight(page, { p: PLAYER.p, q: PLAYER.q, tile: land }); await tapTile(page, { p: PLAYER.p, q: PLAYER.q, tile: land });
    };
    const home = async () => { await hosts(page); await page.locator('[data-act="host-return"]:not([disabled])').first().click(); await page.getByRole('button', { name: '命令を続ける' }).click(); await page.locator('#mc-title').waitFor({ state: 'attached' }); };
    s.to(32, 400);
    await g.open(); await out();
    // ---- lost: the world's record, read a moment later, shows the army on its way
    lose = 'the answer'; const first = await g.depart(async () => { await unknown(1); await g.shot('not-known'); });
    await g.says('found on its way', ON_ITS_WAY); await g.shot('on-its-way');
    // ---- lost again, and the page is back only when the army is home and its march is in no list any more
    await rested(first); await home();
    lose = 'and away'; const second = await g.depart(async () => {
      await unknown(2); await g.live(marches.at(-1).fields.arrive_bell + 3, 420); assert.deepEqual(w.transits(key.own), []);
      away = false; await page.evaluate(() => { document.dispatchEvent(new Event('visibilitychange')); });   // (what the browser says when the page is on the screen again)
    });
    await g.says('found at home', /この軍勢の進軍は終わりました。.*軍勢はいま、村にいます。/); await g.say('home'); await g.shot('at-home');
    // ---- and out again, at the first press; lost a third time, and the tab is closed at once: the page that is opened again finds the army on its way
    await rested(second); await out();
    lose = 'the answer'; const third = await g.depart(async () => { await unknown(3); await page.goto(`${s.url}/start`); await g.open(); }); assert.ok(third > second && second > first);
    await g.says('found by the page opened again', ON_ITS_WAY); await g.shot('opened-again');
    assert.deepEqual(sent(g), Array(3).fill(['Depart', null]));
    await until('two marches are over, the last is on its way, none is held', async () => (await page.evaluate(async () => (await import('/frontier/fstate.mjs')).FS.book.map(e => e.state))).join() === 'settled,settled,landed');
  }));

  // ---------------------------------------------------------------- the gateway does not answer as the page opens
  test(`${view}: the gateway starts anew, or a hall full of people asks it at once: nobody is sent for a wallet, the page asks again by itself, and a march pressed meanwhile waits for the answer`, { timeout: 280_000 }, () => play(view, 'no-answer', async g => {
    const { s, w, page, key, marches } = g;
    /** What the page asks the gateway once as it opens. `how(n)`: what becomes of the n-th question (null: it is answered). */
    const silent = async (page, how) => { const at = []; await page.route('**/gw/f/devnet-play/act/context', async r => { if (!r.request().postData()?.includes('act-info')) return r.continue(); const a = how(at.push(Date.now())); return a === null ? r.continue() : a === 'lost' ? r.abort('connectionreset') : r.fulfill(a); }); return at; };
    const LIMITED = { status: 429, headers: { 'retry-after': '1' }, json: { error: 'too many requests; slow down', code: 'RateLimited' } }, DOWN = { status: 502, json: { error: 'RelayUnavailable', code: 'RelayUnavailable' } };
    // ---- a visitor without a wallet
    const ctx = await browser.newContext({ ...VIEWS[view], locale: 'ja-JP', timezoneId: 'Asia/Tokyo' }), errors = [], read = []; let open = false;
    await ctx.addInitScript(() => { for (const [k, v] of Object.entries({ 'ps-lang': 'ja', 'ps-fintro:v1': '1', 'wylls-bgm:v1': '{"v":1,"on":false}', 'ps-ffx:v1': '{"muted":true}' })) localStorage.setItem(k, v); const wall = Date.now; globalThis.__ahead = 0; Date.now = () => wall() + globalThis.__ahead; });
    try {
      const v = await ctx.newPage(), entry = v.locator('[data-guest-entry]').first(), start = v.locator('[data-act="guest-join"]'); v.on('pageerror', e => errors.push(e.message));
      const asked = await silent(v, n => (open ? null : n === 1 ? 'lost' : n === 2 ? LIMITED : DOWN));
      const shot = async what => { if (SHOTS) await v.screenshot({ path: join(SHOTS, `${view}-no-answer-visitor-${what}.png`) }); };
      const look = async () => { read.push((await v.locator('.nation-confirm').innerText().catch(() => '')).replace(/\s*\n\s*/g, ' / ')); return read.at(-1); };
      await v.goto(`${s.url}/frontier/index.html`);
      await until('the visitor is asked for a nation', async () => (await look()).length > 0); await until('the page has asked', async () => { await look(); return asked.length > 0; });
      await until('it says that it prepares', async () => /参加の準備をしています…/.test(await look())); await shot('waits');
      await until('it asks again by itself, soon at first', async () => { await look(); return asked.length >= 3; }, 20_000);
      assert.match(await look(), /参加の準備をしています…/); assert.ok(asked[2] - asked[1] >= 1_000, 'not before the time the gateway named'); assert.equal(await start.count(), 0);
      await v.evaluate(() => { globalThis.__ahead = 60_000; });   // (a minute later)
      await until('it says that nobody answers, and that it goes on by itself', async () => /参加の受付から返事がありません。このページが自分で確かめ続けるので、読み込み直さなくて大丈夫です。/.test(await look()), 45_000); await shot('a-minute-later');
      open = true;
      await until('the start button is there', () => start.isVisible(), 45_000); await look(); await shot('answered');
      assert.match(read.at(-1), /インストールもいりません。参加の手続きは運営が引き受けます。/); await v.locator('[data-recovery="way"]').waitFor({ state: 'visible' });   // (and the way back for whoever has a recovery file)
      const n = asked.length; await v.waitForTimeout(5_000); assert.equal(asked.length, n, 'answered: not asked again');
      for (const t of read) assert.doesNotMatch(t, /ウォレット|自分の鍵/, t);
      assert.deepEqual(errors, []);
    } finally { await ctx.close(); }
    // ---- a player who has a village: the same page, no answer yet
    s.to(32, 400); let there = false; const asks = await silent(page, () => (there ? null : DOWN));
    await g.open(); await until('the page has asked', async () => asks.length > 0); await hosts(page);
    await page.locator('[data-act="compose"]').first().click();
    await page.locator('#mc-title').waitFor({ state: 'attached' });
    await tapTile(page, { ...CASTLE, tile: w.castle(CASTLE.p, CASTLE.q).tile });
    const go = page.locator('[data-act="march-send"]:not([disabled])').first(), waits = page.locator('.tx-busy', { hasText: '先に、サーバーの返事を待っています…' });
    await go.waitFor({ state: 'attached' }); await go.click(); await waits.waitFor({ state: 'visible' }); await g.shot('march-waits');
    await page.locator('.tx-refused', { hasText: 'サーバーが応じませんでした。少し待ってから、もう一度試してください。' }).waitFor({ state: 'visible', timeout: 30_000 }); await g.say('no answer'); await g.shot('march-no-answer');
    assert.doesNotMatch(await g.text(), /取引を組み立て|ウォレット/); assert.deepEqual([marches.length, s.sentBy(key.own).length, await page.evaluate(async () => (await import('/frontier/fstate.mjs')).FS.guest)], [0, 0, true]);
    // ---- pressed again: the answer comes while it waits, and the army leaves
    await g.depart(async () => { await waits.waitFor({ state: 'visible' }); there = true; });
    assert.deepEqual(sent(g), [['Depart', null]]);
    // ---- and 「この村の鍵」, at the end of the village's tab, offers the file as it does on a page that was answered at once
    await page.locator('#tabs [data-tab="holding"]').click();
    // (the panel is drawn anew now and then, so the button is looked for each time; and it is there for a finger only where nothing lies over it)
    await until('the button that saves the file is on the screen, and free', () => page.evaluate(() => { const b = document.querySelector('[data-recovery-card] [data-do="save"]'); b?.scrollIntoView({ block: 'center' }); const r = b?.getBoundingClientRect(); return !!r && r.width > 0 && b.contains(document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2)); }));
    assert.match((await page.locator('[data-recovery-card]').innerText()).replace(/\s+/g, ' '), /この村の鍵 この村を開けるのは、いまはこのブラウザだけです。/); await g.shot('village-key');
  }));
}
