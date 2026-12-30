#!/usr/bin/env node
// The war's NEXT-STEP BUTTON in the browser (owner r0ze 2026-12-13 08:01 JST, §4.2; demo/src/nextbtn.mjs): headless Chromium,
// MUTED twice over (the browser's --mute-audio via scripts/browser/muted.mjs, and the game's own sound, music and bell off in
// localStorage before the page loads — r0ze 2026-12-08 20:12), on the built static bundle with `?war=1`, no server.
// It plays a whole match pressing the button (and, for what waits behind it, the rows of its long-press list):
//   - each case opens the right thing: the join drawer's nations → "Found your village" focused; the guide's step; an idle
//     village's card; a ready army in hand; a win-path button focused in the goal card; the pact card of the nation; the
//     strip's Accept / Extend focused, the exile vote's nation list; the guess pin's list; the result screen;
//   - NOTHING IS SENT by a press: the page's own requests (POST) and the world's orders are counted around every press and
//     never move — the choice is the player's own second press (the check makes some of them itself, to move the match on);
//   - the demo counts no orders (r0ze 2026-12-27; about 38 a match before): on T46 the check sends 45 in a row with the page's own
//     "harvest", every one is taken, and no word of a limit stands on the page; the match then goes on after a reload, all of them in it;
//   - on a wide screen, a step that leads to a button in the goal card shows it also where the village's card leaves that card no room;
//   - the button never covers the war strip, the village sheet or the result dialog (it waits behind the result screen),
//     it has a name (aria-label), it is reachable with Tab, and its long press lists everything waiting; on a phone that list
//     stands while a notice leaves by itself.
// Every part: no console/page error, no request off the static host.
//
//   node war-next-check.mjs [--dir dist] [--port 0] [--lang en|ja] [--width 1440 --height 900] [--phone] [--nation 2] [--shots DIR]
//                           [--query war=1] [--classic]
// (solo-war-p6 #720: the war is the page's DEFAULT — the bare address plays it; --query adds to the address. --classic: the
//  classic demo, ?classic=1 — the page loads, a nation can be picked, and there is NO next-step button and no chunk of it.)
import { chromium } from 'playwright-core';
import { mkdirSync } from 'node:fs';
import { parseArgs } from 'node:util';
import { serveStatic } from './serve.mjs';
import { muted } from '../../scripts/browser/muted.mjs';

const { values: opt } = parseArgs({ options: {
  dir: { type: 'string', default: new URL('dist', import.meta.url).pathname }, port: { type: 'string', default: '0' }, prefix: { type: 'string', default: '/wylls/' },
  lang: { type: 'string', default: 'en' }, width: { type: 'string', default: '1440' }, height: { type: 'string', default: '900' }, nation: { type: 'string', default: '2' },
  shots: { type: 'string' }, phone: { type: 'boolean', default: false }, query: { type: 'string', default: '' }, classic: { type: 'boolean', default: false },
} });
const say = (...a) => console.log(...a);
const sleep = ms => new Promise(r => setTimeout(r, ms));
const fails = [];
const check = (ok, what) => { say(`${ok ? 'ok  ' : 'FAIL'} ${what}`); if (!ok) fails.push(what); return ok; };
if (opt.shots) mkdirSync(opt.shots, { recursive: true });
const ME = Number(opt.nation), JA = opt.lang === 'ja', W = Number(opt.width), H = Number(opt.height);
const tag = `${opt.lang}-${opt.phone ? 'phone' : 'desktop'}-${W}x${H}`;

const srv = await serveStatic({ dir: opt.dir, port: Number(opt.port), prefix: opt.prefix });
const browser = await chromium.launch(muted({ headless: true }));
const MUTE_GAME = () => { try { localStorage.setItem('ps-ffx:v1', JSON.stringify({ v: 1, muted: true })); localStorage.setItem('wylls-bgm:v1', JSON.stringify({ v: 1, on: false })); localStorage.setItem('wylls-bell:v1', JSON.stringify({ v: 1, on: false })); } catch { /* no storage */ } };
const context = await browser.newContext({ viewport: { width: W, height: H }, locale: JA ? 'ja-JP' : 'en-US', timezoneId: 'UTC', serviceWorkers: 'block', ...(opt.phone ? { isMobile: true, hasTouch: true, deviceScaleFactor: 2 } : {}) });
await context.addInitScript(MUTE_GAME);
const page = await context.newPage(), problems = [], offsite = [];
page.on('pageerror', e => problems.push(`page error: ${e.message}`));
page.on('console', m => { if (m.type() === 'error') problems.push(`console: ${m.text()}`); });
page.on('request', r => { const u = new URL(r.url()); if (!(u.protocol === 'data:' || u.protocol === 'blob:' || u.href.startsWith(srv.url))) offsite.push(u.href); });
const shot = async name => { if (opt.shots) await page.screenshot({ path: `${opt.shots}/${tag}-${name}.png` }); };
const chunkLoads = [];
page.on('response', r => { if (/\/frontier\/chunk-[A-Z0-9]+\.mjs$/.test(r.url())) chunkLoads.push(r); });
await page.goto(`${srv.url}?lang=${opt.lang}${opt.classic ? '&classic=1' : ''}${opt.query ? `&${opt.query}` : ''}`);

const live = (fn, arg) => page.evaluate(async ([f, a]) => { const w = await globalThis.__wyllsDemo.world(); return new Function('w', 'a', `return (${f})(w, a)`)(w, a); }, [fn.toString(), arg ?? null]);
const goal = () => live(w => w.goal());
const FS = path => page.evaluate(p => { const F = globalThis.__wyllsDemo.modules['fstate.mjs']?.FS; return p.split('.').reduce((o, k) => (o == null ? o : o[k]), F); }, path);
const steps = () => page.evaluate(() => globalThis.__wyllsNext?.steps() ?? []);
const muteOk = () => page.evaluate(() => JSON.parse(localStorage.getItem('ps-ffx:v1') ?? '{}').muted === true && JSON.parse(localStorage.getItem('wylls-bgm:v1') ?? '{}').on === false && JSON.parse(localStorage.getItem('wylls-bell:v1') ?? '{}').on === false);
/** What has been sent so far: the page's POSTs to the in-page world and the world's orders. */
// (the page's own once-a-turn catch-up request, controller.mjs shouldAutoNudge → POST /gw/f/nudge, is no order and comes by itself: not counted)
const sent = async () => { const p = await page.evaluate(() => globalThis.__wyllsDemo.log.requests.filter(r => r.method === 'POST' && r.path !== '/gw/f/nudge').map(r => r.path)); return { posts: p.length, paths: p, orders: await live(w => w.orders.length) }; };
const btn = page.locator('#war-next');
const upright = async () => { for (let i = 0; i < 6 && opt.phone && W > H && await page.locator('#demo-upright button').first().isVisible().catch(() => false); i++) { await page.locator('#demo-upright [data-du="go"], #demo-upright button').first().click({ timeout: 3_000 }).catch(() => {}); await sleep(400); } };
const skip = async (n = 1) => { for (let i = 0; i < n; i++) { await page.evaluate(() => globalThis.__wyllsDemo.skip(12_000)); await sleep(200); } };
const rect = sel => page.evaluate(s => { const e = document.querySelector(s); if (!e || !e.getClientRects().length) return null; const r = e.getBoundingClientRect(); return { x: r.left, y: r.top, r: r.right, b: r.bottom }; }, sel);
const meets = (a, b) => !!a && !!b && a.x < b.r - 1 && b.x < a.r - 1 && a.y < b.b - 1 && b.y < a.b - 1;
/** Put away what a press opened (the pact card, the pin list, the vote list, a card of the village bar, a drawer). */
async function tidy() {
  await page.keyboard.press('Escape').catch(() => {});
  await page.locator('#war-pact-card [data-wp="close"]').click({ timeout: 1_000 }).catch(() => {});
  if (await page.locator('#gp-menu').count()) await page.keyboard.press('Escape').catch(() => {});
  if (await page.locator('#demo-goal .wp-vote-pick').count()) await page.locator('#demo-goal [data-wp="vote-open"]').click({ timeout: 1_000 }).catch(() => {});
  for (let i = 0; i < 2 && await page.locator('[data-act="drawer-close"]:visible').count(); i++) await page.locator('[data-act="drawer-close"]:visible').first().click({ timeout: 1_000 }).catch(() => {});
  if (await page.locator('[data-act="hand-close"]:visible').count() && await FS('hand.pop')) await page.locator('[data-act="hand-close"]:visible').first().click({ timeout: 1_000 }).catch(() => {});
  await sleep(250);
}
const focused = sel => page.evaluate(s => { const a = document.activeElement; return !!a && a.matches(s); }, sel);
/** (lane6) The control is in sight: whole inside the window, and nothing lies over its middle. */
const inSight = sel => page.evaluate(s => { const e = [...document.querySelectorAll(s)].find(x => x.getClientRects().length); if (!e) return false; const r = e.getBoundingClientRect(), on = document.elementFromPoint((r.left + r.right) / 2, (r.top + r.bottom) / 2); return r.top >= 0 && r.left >= 0 && r.bottom <= innerHeight && r.right <= innerWidth && !!on && e.contains(on); }, sel);
/** One of the page's own openers, pressed as a control carrying it would be. */
const own = act => page.evaluate(a => { const b = document.createElement('button'); b.type = 'button'; b.hidden = true; b.dataset.act = a; document.body.appendChild(b); try { b.click(); } finally { b.remove(); } }, act);

// ------------------------------------------------------------------ the button pressed, checked: nothing sent, the right thing open
const covered = new Map();
const keyOf = s => (s.kind === 'urgent' || s.kind === 'village' || s.kind === 'march' || s.kind === 'todo' ? `${s.kind}/${s.sub}` : s.kind);
/** Press step `s` (the button when it is first, else the list's row) and check what opened. */
async function pressStep(s, how) {
  if (await btn.isHidden()) { await tidy(); if (await btn.isHidden()) { say(`note ${keyOf(s)}: the button is hidden now (something it must not cover stands there)`); return false; } }
  const folded = await page.evaluate(() => document.getElementById('demo-goal')?.classList.contains('folded') ?? null);
  try { return await pressOne(s, how); } finally {
    // (the player folds the goal card back after a look at a path button: an unfolded card fills a sideways phone)
    if (folded && !(await page.evaluate(() => document.getElementById('demo-goal')?.classList.contains('folded') ?? true))) { await page.locator('#demo-goal [data-dg="fold"]').click({ timeout: 2_000 }).catch(() => {}); await sleep(300); }
  }
}
async function pressOne(s, how) {
  const before = await sent();
  if (how === 'button') await btn.click();
  else {
    await openList();
    const row = page.locator(`#nb-list [data-nb-id="${s.id}"]`).first();
    if (!(await row.count())) { say(`note ${keyOf(s)}: its row was gone before the press`); await page.keyboard.press('Escape'); return false; }
    await row.click();
  }
  await sleep(900);
  const after = await sent();
  check(after.posts === before.posts && after.orders === before.orders, `${keyOf(s)} (${how}): nothing sent by the press (POST ${before.posts}→${after.posts}${after.posts > before.posts ? ` ${after.paths.slice(before.posts).join(' ')}` : ''}, orders ${before.orders}→${after.orders})`);
  let ok = true, what = '';
  const o = s.open;
  switch (o.do) {
    case 'join': ok = o.ready ? await focused('[data-stable="join-go"]') : await focused('[data-act="pick-faction"]'); what = o.ready ? '"found here" focused' : 'a nation button focused'; break;
    case 'act': { const pop = await FS('hand.pop'), gopen = await FS('guideOpen'), sel = await FS('selected'); ok = !!pop || !!gopen || !!sel || !!(await FS('compose')); what = `pop ${pop ?? '-'} guide ${!!gopen} selected ${sel?.kind ?? '-'}`;
      // (lane6: "hosts ready" and "order not sent" open the order card of their host, and with no destination chosen yet the places near
      //  it stand there by name, in sight — on a phone the sheet at its lowest shows the card's foot; the list is one swipe up)
      if (['idle', 'draft'].includes(s.sub)) {
        const c = await page.evaluate(() => { const F = globalThis.__wyllsDemo.modules['fstate.mjs']?.FS, p = document.getElementById('panel'), xs = [...p.querySelectorAll('.quick-dest button')], seen = b => { const r = b.getBoundingClientRect(); return b.contains(document.elementFromPoint((r.left + r.right) / 2, (r.top + r.bottom) / 2)); };
          return { host: F?.compose ? String(F.compose.host.id) : null, dest: !!F?.compose?.dest, card: !!p.querySelector('.order')?.checkVisibility(), places: xs.length, seen: xs.filter(seen).length, focused: xs.includes(document.activeElement) }; });
        ok = c.card && (s.sub === 'draft' || c.host === o.data.host) && (c.dest || (c.places > 1 && (opt.phone || (c.seen > 1 && c.focused))));
        what = `the order card of host ${c.host}${c.dest ? ', its destination chosen' : `: ${c.places} places near it by name, ${c.seen} in sight`}`;
      }
      break; }
    case 'attn': { const hand = await FS('hand'), sel = await FS('selected'); ok = !!sel && (s.sub !== 'idle' || !!hand?.host) && (!['build', 'muster'].includes(s.sub) || !!hand?.pop || !!sel); what = `selected ${sel?.kind ?? '-'} hand ${JSON.stringify(hand)}`; break; }
    case 'focus': for (let i = 0; i < 12 && !(await focused(o.sel)); i++) await sleep(200); ok = await focused(o.sel);
      // (an offer that ran out in the turn just skipped: the page reads the world once a second, so its step can still be listed
      //  when it is pressed. Not a pass and not a failure: the next offer is pressed instead)
      if (!ok && !(await steps()).some(x => x.id === s.id)) { say(`note ${keyOf(s)}: it was over before the press ("${s.label[opt.lang] ?? s.label.en}")`); return false; }
      if (!ok) say(`note focus: ${await page.evaluate(sel => { const all = [...document.querySelectorAll(sel)]; const a = document.activeElement; return `${all.length} match(es), ${all.filter(e => e.getClientRects().length).length} on screen; focus on ${a?.tagName}.${a?.className} ${a?.textContent?.slice(0, 30)}`; }, o.sel)}`); if (s.sub === 'vote') ok = ok && await page.locator('#demo-goal .wp-vote-pick').isVisible(); what = `${o.sel} focused`; break;
    case 'pact': ok = await page.locator('#war-pact-card').isVisible() && Number(await page.locator('#war-pact-card [data-wp-nation]').first().getAttribute('data-wp-nation')) === o.nation; what = `the pact card of nation ${o.nation}`; break;
    case 'pin': ok = await page.locator('#gp-menu').isVisible().catch(() => false); what = `the guess list of nation ${o.nation}`; break;
    case 'path': for (let i = 0; i < 12 && !(await focused(o.sel) && await inSight(o.sel)); i++) await sleep(200); ok = await focused(o.sel) && await inSight(o.sel); what = `${o.sel} focused in the card, in sight`; break;
    case 'result': ok = await page.locator('#demo-result').isVisible(); what = 'the result screen'; break;
    case 'home': ok = true; what = 'the camera only'; break;
  }
  check(ok, `${keyOf(s)} (${how}): ${s.label[opt.lang] ?? s.label.en} → ${what}`);
  if (!covered.has(keyOf(s))) { covered.set(keyOf(s), how); await shot(`case-${keyOf(s).replace('/', '-')}`); }
  return ok;
}
async function openList() {
  if (opt.phone) {
    const box = await btn.boundingBox();
    await btn.dispatchEvent('pointerdown', { pointerType: 'touch', button: 0, isPrimary: true, clientX: box.x + box.width / 2, clientY: box.y + box.height / 2 });
    await sleep(700);
    await btn.dispatchEvent('pointerup', { pointerType: 'touch', button: 0, isPrimary: true });
  } else await btn.click({ button: 'right' });
  await page.locator('#nb-list').waitFor({ state: 'visible', timeout: 3_000 }).catch(() => {});
  const lr = await rect('#nb-list');
  if (lr && (lr.y < 0 || lr.b > H + 1 || lr.x < 0 || lr.r > W + 1)) check(false, `the list is on screen (${Math.round(lr.x)},${Math.round(lr.y)}–${Math.round(lr.r)},${Math.round(lr.b)})`);
}
/** The button never covers the war strip, the village sheet or the result dialog. */
async function clear(label) {
  const b = await rect('#war-next');
  if (!b) return;
  const strip = await rect('#demo-goal'), hand = await rect('#hand'), res = await rect('#demo-result');
  check(!meets(b, strip) && !meets(b, hand) && !meets(b, res) && b.x >= 0 && b.r <= W && b.y >= 0 && b.b <= H, `${label}: the button (${Math.round(b.x)},${Math.round(b.y)}–${Math.round(b.r)},${Math.round(b.b)}) is on screen and clear of the strip, the village sheet and the result`);
}

if (opt.classic) {
  // ------------------------------------------------------------------ the classic demo: no button, no chunk of it
  await page.locator('[data-act="pick-faction"]').first().waitFor({ state: 'visible', timeout: 60_000 });
  await upright();
  check(await page.evaluate(() => globalThis.__wyllsDemo?.war) === false, '?classic=1: the classic demo (__wyllsDemo.war false)');
  await sleep(4000);
  check(!(await page.locator('#war-next').count()) && !(await page.evaluate(() => 'startNextButton' in globalThis || !!globalThis.__wyllsNext)), '?classic=1: no next-step button on the page');
  let fetched = false;
  for (const r of chunkLoads) { const t = await r.text().catch(() => ''); if (t.includes('startNextButton')) fetched = true; }
  check(!fetched, `?classic=1: the button's chunk is never fetched (${chunkLoads.length} chunks looked at)`);
  await page.locator('[data-act="pick-faction"]').nth(ME).click();
  await page.locator('[data-stable="join-go"]:not([disabled])').first().click();
  for (let i = 0; i < 80 && !(await page.evaluate(async () => (await globalThis.__wyllsDemo.world()).summary().me)); i++) await sleep(250);
  await sleep(3000);
  check(!(await page.locator('#war-next').count()), '?classic=1, joined: still no next-step button');
  await shot('classic');
  await context.close(); await browser.close(); await srv.close?.();
  check(problems.length === 0, `no console / page error${problems.length ? `: ${[...new Set(problems)].slice(0, 3).join(' | ')}` : ''}`);
  say(fails.length ? `\n${fails.length} FAILED` : '\nall ok');
  process.exit(fails.length ? 1 : 0);
}
// ------------------------------------------------------------------ before the match: pick a nation
await page.locator('[data-act="pick-faction"]').first().waitFor({ state: 'visible', timeout: 60_000 });
await upright();
check(await muteOk(), 'the game\'s own sound, music and bell are off (and the browser is --mute-audio)');
await page.waitForFunction(() => (globalThis.__wyllsNext?.steps() ?? []).length > 0, null, { timeout: 20_000 });
let s = await steps();
const preShown = await btn.isVisible();
if (!preShown) say('note before joining the join drawer leaves no room on this screen: the button waits until it closes (the drawer is the choice)');
check(s.length === 1 && s[0].kind === 'pick', `before the match: one step, ${s[0]?.label.en}`);
check(/^(Next step: Pick a nation|次にやること：国を選ぶ)/.test(await btn.getAttribute('aria-label')), `its name: ${await btn.getAttribute('aria-label')}`);
await sleep(2500);
await shot('0-pick');
if (preShown) await pressStep(s[0], 'button');
await page.locator('[data-act="pick-faction"]').nth(ME).click();   // (the player's own press)
for (let i = 0; i < 30 && !(s = await steps())[0]?.open?.ready; i++) await sleep(200);
check(s[0]?.kind === 'pick' && s[0].open.ready && s[0].label[opt.lang] === (await page.locator('[data-stable="join-go"]:not([disabled])').first().innerText()).replace(/\s+/g, ' ').trim(), `a nation picked: the button says the page's own words "${s[0]?.label[opt.lang]}"`);
const goAt = await page.locator('[data-stable="join-go"]:not([disabled])').first().boundingBox();
check(!!goAt && await page.evaluate(([x, y]) => !!document.elementFromPoint(x, y)?.closest('[data-stable="join-go"]'), [goAt.x + goAt.width / 2, goAt.y + goAt.height / 2]), 'the join button is not covered by the next-step button');
if (await btn.isVisible()) await pressStep(s[0], 'button'); else say('note the join drawer leaves no room: the button waits until it closes');
check(!(await live(w => w.summary().me)), 'the press did not found the village (the player\'s own press does)');
await shot('1-found');
await page.locator('[data-stable="join-go"]:not([disabled])').first().click();   // (the player's own press)
let me = null;
for (let i = 0; i < 160 && !me; i++) { await sleep(250); me = (await live(w => w.summary())).me; }
check(!!me, `joined as nation ${ME}`);
for (let i = 0; i < 3 && await page.locator('[data-act="drawer-close"]:visible').count(); i++) { await page.locator('[data-act="drawer-close"]:visible').first().click({ timeout: 2_000 }).catch(() => {}); await sleep(500); }
await sleep(1500);
await btn.waitFor({ state: 'visible', timeout: 10_000 }).catch(() => {});
check(await btn.isVisible(), 'in the match, the button stands');
await clear('T0');

// keyboard: Tab reaches it; ArrowUp opens the list; Escape closes it and gives the focus back
await btn.focus();
check(await focused('#war-next'), 'the button takes the keyboard focus');
// (the list shows what waited when it opened, and a step may come or go before the look: opened once more then)
let rows0 = 0;
for (let i = 0; i < 2; i++) {
  await page.keyboard.press('ArrowUp'); await sleep(300);
  rows0 = await page.locator('#nb-list [data-nb-i]').count(); s = await steps();
  if (rows0 === s.length || i) break;
  await page.keyboard.press('Escape'); await sleep(200);
}
check(rows0 === s.length && rows0 > 1, `ArrowUp lists everything waiting (${rows0} rows = ${s.length} steps)`);
check(await focused('#nb-list .nb-row'), 'the list has the focus');
await shot('2-list');
await page.keyboard.press('Escape'); await sleep(200);
check(!(await page.locator('#nb-list').count()) && await focused('#war-next'), 'Escape closes the list and the focus is back on the button');
const tabbed = await page.evaluate(() => { const b = document.getElementById('war-next'); return b.tabIndex >= 0 && !b.disabled; });
check(tabbed, 'reachable with Tab (a button, tabindex 0)');
// a long press (phone) / right-click (desktop) opens the list; a plain press after it is not a press of the step
await openList();
check(await page.locator('#nb-list').isVisible(), `${opt.phone ? 'a long press' : 'a right-click'} opens the list`);
await page.keyboard.press('Escape'); await sleep(200);
// (lane6: a phone's notice is one line and leaves by itself after 4 s — the page presses its ×. Nobody pressed: the open list stands.
//  The notice is the check's own, and that press is waited for: a notice that gives way to the next one is not pressed away)
if (opt.phone) {
  await page.evaluate(() => { globalThis.__away = 0; document.addEventListener('click', e => { if (!e.isTrusted && e.target.closest?.('#feed .toast-x')) globalThis.__away++; }, true); });
  const away = () => page.evaluate(() => globalThis.__away);
  let gone = false, open = false;
  for (let i = 0; i < 4 && !gone; i++) {
    // (none is shown over an open sheet: the first village's page, which can open some time after joining, is put away)
    await tidy();
    await page.evaluate(n => { const { FS, invalidate } = globalThis.__wyllsDemo.modules['fstate.mjs']; FS.feed = [{ id: `check-${n}`, kind: 'check', text: 'A notice of the check', at: Date.now(), bell: FS.nowBell }, ...(FS.feed ?? [])]; invalidate('panel'); }, i);
    await sleep(300);
    await openList();
    const was = await away();
    for (let k = 0; k < 30 && !(gone = await away() > was); k++) await sleep(200);
    open = await page.locator('#nb-list').isVisible();
    await page.keyboard.press('Escape'); await sleep(200);
  }
  check(gone && open, gone ? `a notice left by itself: the open list ${open ? 'still stands' : 'went with it'}` : 'no notice left by itself while the list was open, in four openings');
}

// a ready army (the test's premise: one host of the player's at home — screens/liveworld testPlay.standHost — so the
// "ready army's march" case is met in this match; nothing is sent by the page)
const home = await live(w => { const g = w.goal(); return g.castles.find(c => c.nation === g.player) ?? null; });
const host = await live((w, h) => w.testPlay.standHost({ faction: w.goal().player, troops: 200, p: h.p, q: h.q, tile: h.tile }), home);
check(host?.ok, `a host of the player's stands at home (${JSON.stringify(host)})`);

// ------------------------------------------------------------------ the match: press what is first, and each new case from the list
const order = ['pick', 'urgent', 'guide', 'village', 'march', 'todo', 'path', 'pact', 'pin', 'watch', 'result'];
let lastT = -1, g = await goal(), many = false, low = opt.phone;
/** Words of a used-up count of orders, in either language: nowhere on the page. */
const LIMIT = /used up the actions|orders? (?:is|are) used up|\d+ (?:sends?|actions?|orders?) left|left to send|送れる操作|命令を使い切りました。/i;
for (let k = 0; k < 110 && !g.result; k++) {
  if (!many && g.war.T >= 46) {
    many = true;
    const world = () => live(w => ({ sent: w.orders.filter(o => o.ok).length, no: w.orders.filter(o => !o.ok).map(o => `${o.name}:${o.code}`), T: w.goal().war.T })), words = () => page.evaluate(() => document.body.innerText.replace(/\s+/g, ' '));
    // (an unsent march is put away first: a phone holds its notices back while the order card is up — phonelayout.mjs, owner Q-LP37-5 (a))
    if (await FS('compose')) { await own('compose-close'); await sleep(400); }
    // (a press while an order is on its way does nothing)
    const from = await world();
    let c = from;
    for (let i = 0; i < 900 && c.sent < from.sent + 45 && c.no.length === from.no.length && !(await goal()).result; i++) { await own('harvest'); await sleep(200); c = await world(); }
    check(c.sent >= from.sent + 45 && c.no.length === from.no.length, `T${g.war.T}: ${c.sent} orders sent in this match, 45 of them in a row, and none refused (${c.no.slice(from.no.length).join() || '-'})`);
    await sleep(1500);
    let told = (await words()).match(LIMIT);
    check(!told, `no word of a limit of orders on the page${told ? `: "${told[0]}"` : ''}`);
    await shot('8-many');
    // the same match after a reload: every order in it, no turn lost, and it takes the next one
    await page.reload();
    await page.waitForFunction(() => !!globalThis.__wyllsDemo?.save, null, { timeout: 60_000 });
    await upright();
    await page.waitForFunction(() => (globalThis.__wyllsNext?.steps() ?? []).length > 0, null, { timeout: 60_000 }).catch(() => {});
    const again = await world(), restore = await page.evaluate(() => globalThis.__wyllsDemo.save().restore);
    check(restore === 'resume' && again.sent === c.sent && again.T >= c.T && again.T <= c.T + 3, `a reload: the match goes on (${restore}, T${c.T}→${again.T}, ${again.sent} of ${c.sent} orders in it)`);
    check(await muteOk(), 'still muted after the reload');
    let more = again;
    for (let i = 0; i < 30 && more.sent === again.sent && more.no.length === again.no.length; i++) { await own('harvest'); await sleep(300); more = await world(); }
    told = (await words()).match(LIMIT);
    check(more.sent > again.sent && more.no.length === again.no.length && !told, `and it takes the next order (${more.sent} sent)${told ? `, but says "${told[0]}"` : ''}`);
    await shot('8-many-reloaded');
    g = await goal();
    if (g.result) break;
  }
  s = await steps();
  // (lane6: a low window with the village's card up leaves no room above it for the goal card: a step that leads to a button in that card
  //  shows the button all the same. The card grew past the screen's upper edge instead, and the button with it)
  const inCard = low ? null : s.find(x => x.open?.do === 'path');
  if (inCard) {
    low = true;
    // (the state this step is about: the village's card up, "While you wait" below it, nothing else. Two things can still stand there, and with
    //  either of them up there is room for the goal card, so this check failed now and then on the same page: the first village's page, which can
    //  open after the tidying above and takes the village's card with it when it closes, and the build list, which Escape closes only while the
    //  focus is in the village's card. Each is put away by its own ✕, and the village's card is opened again when it went)
    await page.setViewportSize({ width: W, height: 640 }); await sleep(300);
    let at = '';
    for (let i = 0; i < 30 && at !== 'short'; i++) {
      at = await page.evaluate(() => {
        const up = sel => [...document.querySelectorAll(sel)].find(e => e.checkVisibility({ visibilityProperty: true }));
        const drawer = up('#panel [data-act="drawer-close"]'), list = up('#hand-pop .pop-x');
        if (drawer) { drawer.click(); return 'page'; }
        if (list) { list.click(); return 'list'; }
        return !up('#hand') ? 'down' : document.getElementById('demo-goal').classList.contains('dg-short') ? 'short' : 'room';
      });
      if (at === 'down') await own('village-build');
      await sleep(200);
    }
    check(at === 'short', `${W}x640, the village's card up: no room above it for the goal card${at === 'short' ? '' : ` (${at})`}`);
    await shot('low-0'); await pressStep(inCard, 'row'); await shot('low-1'); await tidy();
    await page.setViewportSize({ width: W, height: H }); await sleep(700); s = await steps();
  }
  // (lane6: a suggestion that stood first for four turns and was not followed stands behind the others for three — nextbtn.mjs
  //  standDown — so the list is at most TWO runs, each of them in r0ze's order; a march being written that can be sent stands before both,
  //  and so does the hold of the player's own castle while its win by science runs)
  const ranks = (s[0]?.sub === 'draft' ? s.slice(1) : s).filter(x => x.id !== 'guard:watch').map(x => order.indexOf(x.kind)), falls = ranks.filter((x, i) => i > 0 && x < ranks[i - 1]).length;
  if (falls > 1) check(false, `T${g.war.T}: steps out of order: ${s.map(x => x.kind).join()}`);
  // (read at once: the button, its count and the steps of the same poll)
  const b = await page.evaluate(() => { const e = document.getElementById('war-next'), st = globalThis.__wyllsNext.steps(); return { on: globalThis.__wyllsNext.on(), label: e.querySelector('.nb-t')?.textContent ?? '', more: Number(e.dataset.nbMore), name: e.getAttribute('aria-label') ?? '', badge: !!e.querySelector('.nb-more'), first: st[0] ?? null, n: st.filter((x, i) => i > 0 && x.kind !== 'watch').length, hidden: e.hidden }; });
  // (nothing to order: it goes on to the next event, and says the wait in small letters under that — nextevent.mjs)
  const says = b.on.offered ? (JA ? '次の出来事まで進む' : 'Skip to the next event') : b.first?.label[opt.lang] ?? b.first?.label.en;
  if (b.first && !b.hidden && b.label !== says) check(false, `T${g.war.T}: the button says "${b.label}", not "${says}" (first step "${b.first.label[opt.lang]}")`);
  // (ui-trim-1217, owner r0ze 2026-12-17: no count on the button; its name for a screen reader says it)
  if (b.badge) check(false, `T${g.war.T}: a count stands on the button`);
  if (!b.hidden && b.more > 0 && !b.name.endsWith(JA ? `（ほか ${b.more}）` : ` (${b.more} more waiting)`)) check(false, `T${g.war.T}: the button's name says "${b.name}" for ${b.more} more`);
  if (b.first && b.first.kind !== 'watch' && b.more !== b.n) check(false, `T${g.war.T}: the count ${b.more} is not the ${b.n} other things waiting`);
  if (s[0] && !covered.has(keyOf(s[0]))) { await pressStep(s[0], 'button'); await tidy(); }
  for (const x of s.slice(1)) if (!covered.has(keyOf(x))) { await pressStep(x, 'row'); await tidy(); }
  if (g.war.T !== lastT && g.war.T % 15 === 0) { await clear(`T${g.war.T}`); await shot(`T${g.war.T}`); }
  lastT = g.war.T;
  await skip(1);
  g = await goal();
}
// "watch": the last line before the result, pressed from the list (camera only)
check(covered.size >= 6, `cases pressed: ${[...covered.keys()].join(', ')}`);
check(many, 'the match reached T46 (the 45 orders in a row and the reload)');

// ------------------------------------------------------------------ the result
g = await goal();
check(!!g.result, `the match is over at T${g.result ? g.result.bell - g.posted : '-'}`);
await page.locator('#demo-result').waitFor({ state: 'visible', timeout: 20_000 }).catch(() => {});
await sleep(1200);
check(await btn.isHidden(), 'while the result screen stands, the button waits behind it');
await page.locator('#demo-result [data-dw="skip"]').click({ timeout: 2_000 }).catch(() => {});
await page.locator('#demo-result [data-dr="look"]').click({ timeout: 5_000 }).catch(() => {});
await sleep(1500);
check(!(await page.locator('#demo-result').isVisible().catch(() => false)), '"Keep looking" puts the result screen away');
await btn.waitFor({ state: 'visible', timeout: 5_000 }).catch(() => {});
s = await steps();
check(s.length === 1 && s[0].kind === 'result', `after the result: ${s.map(x => x.label[opt.lang]).join(' | ')}`);
await clear('after the result');
await shot('9-result-button');
await pressStep(s[0], 'button');
check(await page.locator('#demo-result').isVisible(), 'the press brings the result screen back (no new war started)');
check(Number.isInteger((await goal()).posted) && !!(await goal()).result, 'the same finished match (nothing started over)');
await shot('9-result-again');

await context.close(); await browser.close(); await srv.close?.();
check(offsite.length === 0, `no request left the static host (${offsite.length})`);
check(problems.length === 0, `no console / page error${problems.length ? `: ${[...new Set(problems)].slice(0, 3).join(' | ')}` : ''}`);
say(`\ncases: ${[...covered].map(([k, v]) => `${k} (${v})`).join(', ')}`);
say(fails.length ? `\n${fails.length} FAILED` : '\nall ok');
process.exit(fails.length ? 1 : 0);
