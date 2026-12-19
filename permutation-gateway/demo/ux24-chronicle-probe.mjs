// ㉔-4 歴史 evidence: open the chronicle mid-game in the walletless demo, use its filter, tap a line and check that the
// camera went to the event's place. Each shot in colour and grayscale.
//   OUT=<dir> [MOB=1] [LANG2=ja|en] [PORT=41852] [DIST=dist] [TURNS=40] node demo/ux24-chronicle-probe.mjs   (after node demo/build.mjs)
// Prints the chronicle's lines, the filter's counts and, for the tapped line, the camera's centre before and after.
import { mkdirSync } from 'node:fs';
import { chromium } from 'playwright-core';
import { serveStatic } from './serve.mjs';
import { muted } from '../../scripts/browser/muted.mjs';
const OUT = process.env.OUT, MOB = process.env.MOB === '1', LANG = process.env.LANG2 || 'en', TURNS = Number(process.env.TURNS ?? 40);
mkdirSync(OUT, { recursive: true });
const sleep = ms => new Promise(r => setTimeout(r, ms));
const say = (...a) => console.log(...a);
const srv = await serveStatic({ dir: new URL(process.env.DIST ?? 'dist', import.meta.url).pathname, port: Number(process.env.PORT ?? 41852), prefix: '/wylls/' });
const b = await chromium.launch(muted());
const ctx = await b.newContext(MOB ? { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 1, locale: LANG === 'ja' ? 'ja-JP' : 'en-US' } : { viewport: { width: 1440, height: 900 }, locale: LANG === 'ja' ? 'ja-JP' : 'en-US' });
const page = await ctx.newPage();
let errs = 0;
page.on('pageerror', e => { errs++; say('PAGEERR', e.message); });
await page.goto(srv.url + 'frontier/index.html?lang=' + LANG);
await page.locator('[data-act="pick-faction"]').first().waitFor({ timeout: 30000 });
await page.locator('[data-act="pick-faction"]').nth(1).click();
await page.locator('[data-stable="join-go"]:not([disabled])').first().click();
const summary = () => page.evaluate(async () => (await globalThis.__wyllsDemo.world()).summary());
for (let i = 0; i < 100; i++) { if ((await summary()).me) break; await sleep(250); }
const t0 = (await summary()).turn;
say('joined at turn', t0, 'world', await page.evaluate(() => localStorage.getItem(globalThis.__wyllsDemo?.save?.().key ?? 'wylls-demo-save')?.slice(0, 80)));
for (let i = 0; i < 4; i++) await page.locator('[data-act="mile-close"]').first().click({ timeout: 800 }).catch(() => {});
// let the world run: rivals march, clashes resolve, castles may change hands
for (;;) { const s = await summary(); if (s.turn - t0 >= TURNS) break; await sleep(1000); }
say('now turn', (await summary()).turn);
const VIEWS = [['colour', ''], ['gray', 'grayscale(1)']];
async function shot(name) {
  for (const [v, f] of VIEWS) { await page.evaluate(f => { document.documentElement.style.filter = f; }, f); await page.screenshot({ path: `${OUT}/${name}-${v}.png` }); }
  await page.evaluate(() => { document.documentElement.style.filter = ''; });
}
async function press(sel, { timeout = 8_000 } = {}) {
  const l = page.locator(sel).first(), t1 = Date.now();
  for (;;) {
    try { await l.waitFor({ state: 'attached', timeout: 1_000 }); await l.evaluate(el => el.scrollIntoView({ block: 'center' })); await l.click({ timeout: 1_500 }); return true; } catch { if (Date.now() - t1 > timeout) return false; await sleep(150); }
  }
}
const cam = () => page.evaluate(async () => {
  if (!window.__map) {
    const { FrontierMap } = globalThis.__wyllsDemo.modules['map/fmap.mjs'];
    const P = FrontierMap.prototype, draw = P.draw;
    P.draw = function (...a) { window.__map = this; return draw.apply(this, a); };
    for (let i = 0; i < 80 && !window.__map; i++) { window.dispatchEvent(new Event('resize')); await new Promise(r => setTimeout(r, 50)); }
  }
  const m = window.__map, frame = () => new Promise(r => requestAnimationFrame(r));
  for (let still = 0, i = 0; still < 10 && i < 400; i++) { await frame(); still = m.cam.moving ? 0 : still + 1; }
  const c = m.cam.drawn ?? m.cam;
  return { x: Math.round(c.x ?? c.cx ?? 0), y: Math.round(c.y ?? c.cy ?? 0), zoom: Number((c.zoom ?? 0).toFixed(2)) };
});
/** Where (world px) a province's centre / a tile is drawn. */
const placeXY = at => page.evaluate(at => {
  const { tileHex, provinceCenter } = globalThis.__wyllsDemo.modules['fgeo.mjs'];
  const { project } = globalThis.__wyllsDemo.modules['../map.mjs'];
  const h = Number.isInteger(at.tile) ? tileHex(at.p, at.q, at.tile) : (provinceCenter ? provinceCenter(at.p, at.q) : tileHex(at.p, at.q, 0));
  const c = project(h.q, h.r); return { x: Math.round(c.x), y: Math.round(c.y) };
}, at);
say('cam0', JSON.stringify(await cam()));
await press('#tabs [data-tab="more"]');
await sleep(800);
const chron = () => page.evaluate(() => {
  const card = document.querySelector('.chronicle-card') ?? document.querySelector('[aria-labelledby="chronicle-title"]');
  if (!card) return null;
  card.querySelectorAll('details').forEach(d => { d.open = true; });
  return { text: card.innerText.slice(0, 1500), buttons: [...card.querySelectorAll('button, [role="button"], [data-act]')].map(e => `${e.dataset.act}:${e.dataset.p ?? ''},${e.dataset.q ?? ''},${e.dataset.tile ?? ''}:${(e.innerText || '').trim().slice(0, 30)}`).slice(0, 60) };
});
const c1 = await chron();
say('CHRON', JSON.stringify(c1, null, 1));
await page.evaluate(() => (document.querySelector('.chronicle-card') ?? document.querySelector('[aria-labelledby="chronicle-title"]'))?.scrollIntoView({ block: 'start' }));
await sleep(300);
await shot('1-chronicle-open');

const fsGet = () => page.evaluate(() => { const { FS } = globalThis.__wyllsDemo.modules['fstate.mjs']; return { tab: FS.tab, filter: FS.chronFilter ?? null, selected: FS.selected ?? null, drawer: document.getElementById('panel')?.dataset.drawer ?? null }; });
const kinds = () => page.evaluate(() => [...document.querySelectorAll('.chronicle-card .chron-lines > li')].map(li => li.dataset.kind));
const fails = [];
const check = (ok, what) => { say(ok ? 'PASS' : 'FAIL', what); if (!ok) fails.push(what); };
// the filter
for (const f of ['war', 'growth', 'all']) {
  check(await press(`.chronicle-card [data-act="chron-filter"][data-f="${f}"]`), `filter ${f} pressed`);
  await sleep(500);
  const ks = await kinds(), st = await fsGet();
  const pressedOk = await page.evaluate(f => document.querySelector(`.chronicle-card [data-act="chron-filter"][data-f="${f}"]`)?.getAttribute('aria-pressed') === 'true', f);
  say(`  filter ${f}: ${ks.length} lines`, JSON.stringify(ks.reduce((a, k) => ({ ...a, [k]: (a[k] ?? 0) + 1 }), {})));
  check(st.filter === f && pressedOk, `filter ${f} is the pressed one`);
  if (f !== 'all') check(ks.every(k => k === f), `filter ${f} shows only ${f} lines`);
  if (f === 'war') { await page.evaluate(() => document.querySelector('.chronicle-card')?.scrollIntoView({ block: 'start' })); await shot('2-filter-war'); }
}
// turns in order (newest first, each once)
const stamps = await page.evaluate(() => [...document.querySelectorAll('.chronicle-card .chron-stamp')].map(h => h.innerText.replace(/\D+/g, '')).filter(Boolean).map(Number));
check(stamps.every((t, i) => i === 0 || t < stamps[i - 1]), `turn headings newest first, each once (${stamps.slice(0, 12).join(' ')})`);
// the older turns behind the fold, opened as a player does (its summary pressed)
if (await page.evaluate(() => { const d = document.querySelector('.chronicle-card details[data-fold="chron-old"]'); return !!d && !d.open; })) await press('.chronicle-card details[data-fold="chron-old"] > summary');
await sleep(500);
// a line with a tile: a castle's if there is one, else the first one
const target = await page.evaluate(() => {
  const bs = [...document.querySelectorAll('.chronicle-card button.chron-line[data-act="chron-go"]')];
  const castle = bs.find(b => /castle|城/.test(b.innerText) && b.dataset.tile !== undefined);
  const b = castle ?? bs.find(b => b.dataset.tile !== undefined) ?? bs[0];
  if (!b) return null;
  return { p: Number(b.dataset.p), q: Number(b.dataset.q), tile: b.dataset.tile === undefined ? null : Number(b.dataset.tile), text: b.innerText.replace(/\s+/g, ' ').trim(), castle: !!castle };
});
say('TARGET', JSON.stringify(target));
const lineSel = t => `.chronicle-card button.chron-line[data-p="${t.p}"][data-q="${t.q}"]${t.tile === null ? ':not([data-tile])' : `[data-tile="${t.tile}"]`}`;
check(!!target, 'a line with a place exists');
if (target) {
  const before = await cam();
  const L1 = page.locator(lineSel(target)).filter({ hasText: target.text.slice(0, 10) }).first();
  await L1.evaluate(el => el.scrollIntoView({ block: 'center' }));
  await sleep(200);
  await shot('3a-before-tap');
  const box = await L1.locator('.chron-text').boundingBox();
  if (MOB) await page.touchscreen.tap(box.x + 20, box.y + box.height / 2); else await page.mouse.click(box.x + 20, box.y + box.height / 2);
  await sleep(400);
  const after = await cam();
  const st = await fsGet();
  const xy = await page.evaluate(async at => {
    const { tileHex } = globalThis.__wyllsDemo.modules['fgeo.mjs'];
    const { project } = globalThis.__wyllsDemo.modules['../map.mjs'];
    const h = tileHex(at.p, at.q, at.tile ?? 0), c = project(h.q, h.r);
    return window.__map.project(c.x, c.y);
  }, target);
  const vp = page.viewportSize();
  say('cam before', JSON.stringify(before), 'after', JSON.stringify(after), 'target on screen', JSON.stringify({ x: Math.round(xy.x), y: Math.round(xy.y) }), 'state', JSON.stringify(st));
  check(st.tab === 'map', 'the tap went to the map');
  check(st.selected && st.selected.p === target.p && st.selected.q === target.q && (target.tile === null || st.selected.idx === target.tile), 'the event\'s place is selected');
  check(xy.x > 0 && xy.x < vp.width && xy.y > 0 && xy.y < vp.height, 'the event\'s place is on screen');
  check(Math.abs(xy.x - vp.width / 2) < vp.width * 0.3 && Math.abs(xy.y - vp.height / 2) < vp.height * 0.3, 'the camera is near the event\'s place');
  await sleep(600);
  const xy2 = await page.evaluate(async at => {
    const { tileHex } = globalThis.__wyllsDemo.modules['fgeo.mjs'];
    const { project } = globalThis.__wyllsDemo.modules['../map.mjs'];
    const h = tileHex(at.p, at.q, at.tile ?? 0), c = project(h.q, h.r), xy = window.__map.project(c.x, c.y);
    const top = document.elementFromPoint(xy.x, xy.y);
    return { x: Math.round(xy.x), y: Math.round(xy.y), top: top ? `${top.tagName.toLowerCase()}#${top.id}.${String(top.className?.baseVal ?? top.className).split(' ')[0]}` : null, canvas: top?.tagName === 'CANVAS', notice: !!top?.closest?.('.toast') };
  }, target);
  say('settled target', JSON.stringify(xy2));
  // (a notice of the feed may stand over it for a while on a phone — LP37 BREAK-1 / Q-LP37-5, not this slice's: said, not failed)
  if (xy2.notice) say('NOTE the place is under a notice of the feed (LP37 BREAK-1)');
  check(xy2.canvas || xy2.notice, `the event's place is not under the page's panels (top element ${xy2.top})`);
  await shot('3b-after-tap');
  // the same moment with the notices put away (a notice can stand over the place on a phone: LP37 BREAK-1, not this slice's)
  for (let i = 0; i < 6; i++) if (!(await page.locator('[data-act="feed-dismiss"]:visible').first().click({ timeout: 500 }).then(() => true).catch(() => false))) break;
  await sleep(500);
  await shot('3c-after-tap-no-notices');
}
// back to the chronicle: the filter stays as it was
await press('[data-act="chron-filter"][data-f="war"]').catch(() => {});
await press('#tabs [data-tab="more"]'); await sleep(800);
const back = await fsGet(); say('REOPEN', JSON.stringify(back));
// save + world id: a reload continues the same world (the chronicle is display only; nothing new is saved)
const saveOf = () => page.evaluate(() => { try { const j = JSON.parse(localStorage.getItem(globalThis.__wyllsDemo?.save?.().key ?? 'wylls-demo-save') ?? 'null'); return j ? { world: j.world, v: j.v, events: j.events?.length ?? 0, keys: Object.keys(j).sort().join(',') } : null; } catch { return null; } });
const s1 = await saveOf(), turn1 = (await summary()).turn;
await page.reload();
for (let i = 0; i < 120; i++) { const ok = await page.evaluate(async () => { try { return !!(await globalThis.__wyllsDemo.world()).summary().me; } catch { return false; } }); if (ok) break; await sleep(250); }
const s2 = await saveOf(), turn2 = (await summary()).turn;
say('SAVE before', JSON.stringify(s1), 'turn', turn1, 'after reload', JSON.stringify(s2), 'turn', turn2);
check(!!s1 && !!s2 && s1.world === s2.world && s1.v === s2.v && s1.keys === s2.keys, 'the save keeps its world id and shape across a reload');
check(turn2 >= turn1, 'the reload continues the world');
if (process.env.WORLD_ID) check(s2?.world === process.env.WORLD_ID, `world id is ${process.env.WORLD_ID}`);
say('FAILS', fails.length, JSON.stringify(fails));
say('errors', errs);
await b.close(); await srv.close?.();
