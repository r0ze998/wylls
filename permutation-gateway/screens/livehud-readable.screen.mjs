// What the live shared map's layout places can be read (p3-livehud-phone-readability-1225): the real game page on the
// fixture server (server.mjs: a FIXTURE herald, no chain; ws07/nokey-page.mjs: no key). hud/livehud.mjs writes no words: it
// says where the notices, the left column and the bar stand. With notices up, in both languages, at rest, with a village and
// a host in hand, with a card of the bar, with More open and with a milestone's line: no piece of the HUD lies over another,
// the first notice is whole, every key of the notices is large enough and free, and in no frame does "While you wait" stand
// over the search button as the village's bar goes up. Muted; nothing is signed or sent.
//   PORT=<port> (default: any free one)   SHOTS=<directory>   SCREEN_FILE=<another livehud.mjs to try instead>
import { describe, test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdir, readFile } from 'node:fs/promises';
import { chromium } from 'playwright-core';
import { startServer } from './server.mjs';
import * as NK from './ws07/nokey-page.mjs';
import { LATEST_UNIX, HOME } from './world.mjs';
import { until } from './until.mjs';
import { muted } from '../../scripts/browser/muted.mjs';

const SHOTS = process.env.SHOTS ?? null;
let srv, browser, port;
before(async () => {
  srv = await startServer({ port: Number(process.env.PORT ?? 0), keyless: true }); srv.stage('holding'); port = Number(new URL(srv.url).port);
  browser = await chromium.launch(muted(NK.launchOptions(port))); if (SHOTS) await mkdir(SHOTS, { recursive: true });
});
after(async () => { await browser?.close(); await srv?.close(); });

function quiet() {
  try { localStorage.setItem('ps-ffx:v1', JSON.stringify({ v: 1, muted: true })); localStorage.setItem('wylls-bgm:v1', JSON.stringify({ v: 1, on: false })); localStorage.setItem('wylls-bell:v1', JSON.stringify({ v: 1, on: false })); } catch { /* none */ }
  for (const C of [globalThis.AudioContext, globalThis.webkitAudioContext].filter(Boolean)) C.prototype.resume = () => Promise.resolve();
}
/** Three notices in the page's store, held there; a phone's one-line notice does not leave (hud/phonelines.mjs). */
async function notices() {
  const { FS, invalidate } = await import('/frontier/fstate.mjs'), en = document.documentElement.lang === 'en', h = FS.holdings[0], at = Date.now();
  const words = en ? ['Your host arrived at Hill in province (-12, 11). It fights with the next turn.', 'An enemy host may reach your village in 3 turns. Raise the garrison.', 'The hall of your village is now level 3. More orders are open to you.']
    : ['あなたの軍勢が州 (-12, 11) の丘に到着しました。次のターンで戦います。', '敵の軍勢が3ターン後にあなたの村に届くかもしれません。守備を増やしてください。', 'あなたの村の役場がレベル3になりました。新しい命令が使えます。'];
  const list = words.map((text, i) => ({ id: `t${i}`, kind: ['march', 'incoming', 'build'][i], bell: FS.nowBell, p: h.p, q: h.q, text, at }));
  Object.defineProperty(FS, 'feed', { configurable: true, get: () => list, set() {} });
  document.getElementById('feed').setAttribute('data-dpl-hold', '1'); invalidate('all');
}
/** Take a village or a host in hand, as a press on the map does; null: put it down. */
async function take(kind) {
  const { FS, invalidate } = await import('/frontier/fstate.mjs');
  if (kind === 'host') { const v = [...FS.provinces.values()].map(e => e.province).find(p => p.entries?.some(e => e.state === 1)), e = v.entries.find(x => x.state === 1); FS.selected = { p: v.p, q: v.q, idx: e.tile }; FS.hand = { host: String(e.id) }; }
  else { const h = FS.holdings[0]; FS.selected = kind ? { p: h.p, q: h.q, idx: h.tile } : null; FS.hand = kind ? {} : null; }
  invalidate('all');
}
async function milestone() {
  const { FS } = await import('/frontier/fstate.mjs'), { emit } = await import('/frontier/fx/bus.mjs'), h = FS.holdings[0]; emit('landing', { p: h.p, q: h.q, tile: h.tile });
}
/** From now on, each frame "While you wait" is painted above the search button's foot (looked at just after the paint: the page's own next frame puts it right first). */
function watch() {
  globalThis.__over = []; globalThis.__frames = 0;
  const c = new MessageChannel();
  c.port1.onmessage = () => {
    const w = document.querySelector('#rail .waitp'), foot = document.getElementById('search-btn').getBoundingClientRect().bottom; globalThis.__frames++;
    if (w?.checkVisibility({ visibilityProperty: true }) && w.getBoundingClientRect().top < foot) globalThis.__over.push(`"While you wait" at y ${Math.round(w.getBoundingClientRect().top)}, the search button's foot at ${Math.round(foot)}`);
  };
  const f = () => { c.port2.postMessage(0); requestAnimationFrame(f); };
  requestAnimationFrame(f);
}
/** What lies over what. `min`: the least size of a notice's key; `allow`: pairs that the design lays over each other. */
function measure([min, allow]) {
  const out = [], B = {}, say = e => (e.getAttribute('aria-label') || e.textContent).replace(/\s+/g, ' ').trim().slice(0, 40);
  /** The part of `e` in sight, cut to `clip` when that one scrolls. */
  const put = (name, e, clip) => {
    if (!e?.checkVisibility({ visibilityProperty: true, opacityProperty: true })) return;
    const r = e.getBoundingClientRect(), c = clip && getComputedStyle(clip).overflowY !== 'visible' ? clip.getBoundingClientRect() : { top: -1e4, bottom: 1e4 };
    const top = Math.max(r.top, c.top), bottom = Math.min(r.bottom, c.bottom);
    if (r.width > 1 && bottom - top > 1) B[name] = { left: r.left, right: r.right, top, bottom, whole: bottom - top > r.height - 1 };
  };
  for (const [n, q] of Object.entries({ topbar: '#topbar', search: '#search-btn', milestone: '#mile-banner', bar: '#hand', card: '#hand-pop[data-mode="card"]', tabs: '#tabs', keys: '.map-tools', minimap: '.minimap', lenses: '.lenses', sheet: '#panel' })) put(n, document.querySelector(q));
  const rail = document.getElementById('rail'), feed = document.getElementById('feed'), cards = [...feed.querySelectorAll(':scope > .toast')];
  put('wait', rail.querySelector('.waitp'), rail); cards.forEach((c, i) => put(`notice ${i + 1}`, c, feed));
  const names = Object.keys(B);
  names.forEach((a, i) => { for (const b of names.slice(i + 1)) {
    const w = Math.min(B[a].right, B[b].right) - Math.max(B[a].left, B[b].left), h = Math.min(B[a].bottom, B[b].bottom) - Math.max(B[a].top, B[b].top);
    // (the strip of marks stands on the bar's edge: 2 px)
    if (w > 1 && h > 2.5 && !allow.some(p => a.startsWith(p[0]) && b.startsWith(p[1]))) out.push(`${a} and ${b}: ${Math.round(w)} x ${Math.round(h)} px`);
  } });
  for (const n of names) if (B[n].left < -.5 || B[n].right > innerWidth + .5 || B[n].bottom > innerHeight + .5) out.push(`${n} runs off the screen`);
  if (document.documentElement.scrollWidth > innerWidth) out.push('the page is wider than the screen');
  if (!B['notice 1']) out.push('no notice in sight');
  for (const n of names) if (n.startsWith('notice') && !B[n].whole) out.push(`${n} is cut`);
  if (!allow.some(p => p[1] === 'notice')) cards.forEach((c, i) => { if (B[`notice ${i + 1}`]) for (const k of c.querySelectorAll('button, a[href]')) {
    if (!k.checkVisibility()) continue;
    const r = k.getBoundingClientRect(), hit = document.elementFromPoint((r.left + r.right) / 2, (r.top + r.bottom) / 2);
    if (r.width < min - .5 || r.height < min - .5) out.push(`a key of ${Math.round(r.width)} x ${Math.round(r.height)}: ${say(k)}`);
    if (!k.contains(hit)) out.push(`"${say(k)}" is under ${hit?.closest('[id]')?.id}`);
  } });
  const s = document.getElementById('search-btn').getBoundingClientRect(); if (!document.elementFromPoint((s.left + s.right) / 2, (s.top + s.bottom) / 2)?.closest('#search-btn')) out.push('the search button is covered');
  return out;
}

// (a phone has its minimap in the map's key; its card stands over the map and what is on it. On a desktop an open sheet still
//  lies over the foot of "While you wait" when nothing is in hand: an open question to the owner, not this check's)
const PHONE = [['minimap', 'lenses']], CARD = [...PHONE, ['card', 'keys'], ['card', 'minimap'], ['card', 'lenses'], ['card', 'notice']], SHEET = [['sheet', 'wait']];
// (1280 x 800: where the strip of marks lay over the notice in both languages. An open card reaches the notices there)
const VIEWS = [['phone', 390, 844], ['desktop', 1440, 900], ['laptop', 1280, 800]];
describe('what the live map\'s layout places', { concurrency: 3 }, () => { for (const [name, width, height] of VIEWS) for (const lang of ['ja', 'en']) test(`${name}, ${lang}: nothing lies over anything else, and the notice is whole`, { timeout: 600_000 }, async () => {
  const phone = name === 'phone', found = [], errors = [], posts = [];
  const ctx = await browser.newContext({ viewport: { width, height }, ...(phone ? { isMobile: true, hasTouch: true, deviceScaleFactor: 2 } : {}), locale: lang === 'ja' ? 'ja-JP' : 'en-US', timezoneId: 'UTC', reducedMotion: 'reduce' });
  try {
    await NK.prepare(ctx, srv.viewer, { lang }); await ctx.addInitScript(quiet);
    const page = await ctx.newPage(); page.on('pageerror', e => errors.push(String(e))); page.on('request', r => { if (r.method() === 'POST') posts.push(new URL(r.url()).pathname); });
    if (process.env.SCREEN_FILE) await page.route('**/frontier/hud/livehud.mjs*', async r => r.fulfill({ contentType: 'text/javascript', body: await readFile(process.env.SCREEN_FILE) }));
    await page.clock.setFixedTime(new Date(LATEST_UNIX * 1000 + 500));
    await page.goto(`${NK.pageBase(port)}/frontier/index.html?at=${HOME.p},${HOME.q},${HOME.tile},1.0`);
    // ("While you wait" stands over the map on a wide screen only: a phone has it in the village's sheet)
    await until(page, async phone => { const { FS } = await import('/frontier/fstate.mjs'); return document.body.dataset.stage !== 'loading' && !!FS.holdings?.length && /\d/.test(document.getElementById('bell-chip')?.textContent ?? '') && (phone || !!document.querySelector('.rail .waitp-tab')); }, phone, { timeout: 60_000 });
    await page.waitForTimeout(1000);
    const press = async q => { const k = page.locator(q).first(); await (phone ? k.tap() : k.click()); };
    // (the layout's slow pass comes once a second: what still stands after it is what a player sees)
    const look = async (at, allow = phone ? PHONE : []) => { await page.waitForTimeout(1200); if (SHOTS) await page.screenshot({ path: `${SHOTS}/${name}-${lang}-${at}.png` }); found.push(...(await page.evaluate(measure, [phone ? 44 : 24, allow])).map(x => `${at}: ${x}`)); };
    const hand = async kind => { await page.evaluate(take, kind); await page.waitForFunction(k => (document.body.dataset.hand ?? '') === k, kind ?? ''); };
    await page.evaluate(notices); await page.locator('#feed > .toast').first().waitFor(); await look('rest');
    if (!phone) await page.evaluate(watch);
    await hand('village'); await look('village');
    if (name !== 'laptop') { await press('#hand [data-hand="train"]'); await page.locator('#hand-pop[data-mode="card"]').waitFor(); await look('card', phone ? CARD : []); }
    await hand(null); await hand('host'); await look('host'); await hand(null);
    await press('#tabs [data-tab="more"]'); await page.waitForFunction(() => document.body.dataset.drawer === 'open'); await look('more', phone ? PHONE : SHEET);
    if (!phone) { await hand('village'); await look('more and a village'); await hand(null); }
    await page.evaluate(() => document.querySelector('[data-act="drawer-close"]').click()); await page.waitForFunction(() => document.body.dataset.drawer !== 'open');
    if (phone) { await press('#feed > .toast .toast-icon'); await page.locator('#feed > .toast:not([data-dpl-line])').first().waitFor(); await look('the notice opened'); }
    await page.evaluate(milestone); await page.locator('#mile-banner').waitFor(); await look('milestone');
    if (!phone) { const w = await page.evaluate(() => [globalThis.__frames, [...new Set(globalThis.__over)]]); assert.ok(w[0] > 30, `${w[0]} frames watched`); found.push(...w[1].map(x => `a frame: ${x}`)); }
    assert.deepEqual({ found, errors, posts }, { found: [], errors: [], posts: [] });
    await NK.assertKeyless(ctx, assert);
  } finally { await ctx.close(); }
}); });
