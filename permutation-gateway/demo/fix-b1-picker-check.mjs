#!/usr/bin/env node
// fix-b1-picker (loop-play-507 B1): a phone held sideways — 667x375, 667x360, 740x360 — with the page's own layout (a local
// world, devnet, or this demo in a window without touch: the demo's touch-only sideways layout, src/phonelayout.mjs, off)
// could not use the nation picker: frontier.css's phone sheet holds the confirm line to the sheet's foot (position: sticky),
// and at ~150–200 px it stood over the banners — with the sheet at its head none could be tapped, in a local world Dunmar,
// Ember and Fjordal never. frontier.css now lays the picker out as the demo's sideways layout does in a short landscape
// window (six banners in one row, the confirm line one short row beside its button).
//
//   node fix-b1-picker-check.mjs [--dir dist-pages] [--origin https://r0ze998.github.io] [--prefix /wylls/] [--view 667x375,667x360,740x360] [--lang en,ja] [--shots DIR]
//
// Each view × language, a fresh MOUSE context (no touch: body never gets dpl-sideways-ok — checked), nothing pressed but a banner:
//   B1  the six banners stand in one row (tops differ by ≤ 2 px)
//   B2  with the sheet at its head (scroll 0) ALL six banners (their centres, elementFromPoint) and the start button are
//       tappable at once — the confirm line covers none of them (main: the banners came in two rows of three under a
//       173 px confirm line, none tappable at scroll 0, each row only at its own scroll). The demo's own pre-join win rule
//       (.dg-pickline, src/goalhud.mjs — not on the plain page) is taken out first, so the sheet holds what a local world's does
//   B3  a real mouse click on the fourth banner (Dunmar, never tappable in loop-play-507) chooses it, and the start button,
//       now enabled, is tappable without another scroll
// And the layouts that must not move: upright 375x667 and a desktop 1440x900 keep their banner grid (3 and 6 columns).
// Always: no request off the site, no non-GET. Muted (scripts/browser/muted.mjs).
import { chromium } from 'playwright-core';
import { mkdirSync } from 'node:fs';
import { readFile, stat } from 'node:fs/promises';
import { extname, join, normalize, resolve, sep } from 'node:path';
import { parseArgs } from 'node:util';
import { TYPES } from './serve.mjs';
import { muted } from '../../scripts/browser/muted.mjs';

const { values: opt } = parseArgs({ options: {
  dir: { type: 'string', default: new URL('dist-pages', import.meta.url).pathname }, origin: { type: 'string', default: 'https://r0ze998.github.io' },
  prefix: { type: 'string', default: '/wylls/' }, shots: { type: 'string' }, view: { type: 'string', default: '667x375,667x360,740x360' }, lang: { type: 'string', default: 'en,ja' },
} });
if (opt.shots) mkdirSync(opt.shots, { recursive: true });
const fails = [];
let oks = 0;
const check = (ok, what) => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}`); if (ok) oks++; else fails.push(what); return ok; };

const o = new URL(opt.origin).origin, root = resolve(opt.dir) + sep, pre = `/${String(opt.prefix).replace(/^\/+|\/+$/g, '')}/`.replace('//', '/');
const file = async rel => { const full = normalize(join(root, rel)); return full.startsWith(root) && (await stat(full).catch(() => null))?.isFile() ? full : null; };
const offsite = [];
const route = async r => {
  const u = new URL(r.request().url());
  if (u.origin !== o) { if (!/^(?:data|blob):/.test(u.protocol)) offsite.push(u.href); return r.abort('blockedbyclient'); }
  if (r.request().method() !== 'GET') { offsite.push(`${r.request().method()} ${u.href}`); return r.abort('blockedbyclient'); }
  let rel = u.pathname.startsWith(pre) ? decodeURIComponent(u.pathname.slice(pre.length)) : null;
  if (rel !== null && (rel === '' || rel.endsWith('/'))) rel += 'index.html';
  const full = rel === null ? null : await file(rel);
  if (full) return r.fulfill({ status: 200, contentType: TYPES[extname(full)] ?? 'application/octet-stream', body: await readFile(full) });
  return r.fulfill({ status: 404, contentType: 'text/plain', body: 'not found' });
};

// (in the page) the sheet's scroller, the banners' row, and every scroll at which all six banners + the button are tappable
async function sweep() {
  // (the page redraws the sheet by itself — a turn's tick —, so the banners and the button are read afresh at every step)
  const banners = () => [...document.querySelectorAll('#panel [data-act="pick-faction"]')];
  const btn = () => document.querySelector('#panel .nc-btn');
  let sc = banners()[0]?.parentElement;
  while (sc && sc !== document.body && !(sc.scrollHeight > sc.clientHeight + 1 && /auto|scroll/.test(getComputedStyle(sc).overflowY))) sc = sc.parentElement;
  if (!sc || sc === document.body) sc = document.querySelector('#panel');
  const frame = () => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)));
  const hit = el => { if (!el?.isConnected) return false; const q = el.getBoundingClientRect(); const e = document.elementFromPoint(q.left + q.width / 2, q.top + q.height / 2); return !!e && el.contains(e); };
  const max = Math.max(0, sc.scrollHeight - sc.clientHeight), all = [], each = new Set();
  for (let t = 0; t <= max + 4; t += 4) {
    sc.scrollTop = Math.min(t, max); await frame();
    const h = banners().map(hit); h.forEach((x, i) => x && each.add(i));
    if (h.length === 6 && h.every(Boolean) && hit(btn())) all.push(sc.scrollTop);
  }
  sc.scrollTop = 0; await frame();
  const tops = banners().map(b => Math.round(b.getBoundingClientRect().top));
  globalThis.__b1Scroller = sc;
  return { scroller: sc.id || sc.className.split(' ')[0], max, all, each: [...each], row: tops.length === 6 ? Math.max(...tops) - Math.min(...tops) : -1, tops, sideOk: document.body.classList.contains('dpl-sideways-ok') };
}
const columns = () => getComputedStyle(document.querySelector('#panel .banners')).gridTemplateColumns.split(' ').filter(Boolean).length;

const browser = await chromium.launch(muted({ headless: true }));
try {
  for (const view of opt.view.split(',')) for (const lang of opt.lang.split(',')) {
    const [width, height] = view.split('x').map(Number), tag = `[${view} ${lang}]`;
    const ctx = await browser.newContext({ viewport: { width, height }, hasTouch: false, isMobile: false, locale: lang === 'ja' ? 'ja-JP' : 'en-US' });
    await ctx.route('**/*', route);
    const page = await ctx.newPage();
    await page.goto(`${o}${pre}frontier/index.html?lang=${lang}`);
    await page.locator('#panel [data-act="pick-faction"]').first().waitFor({ state: 'visible', timeout: 30_000 });
    await page.waitForFunction(() => !document.getElementById('demo-cover'), null, { timeout: 12_000 }).catch(() => {});
    await page.waitForTimeout(1500);
    // (the plain page — a local world, devnet — has no pre-join win rule: that line is the demo's own (src/goalhud.mjs, the
    //  sideways touch layout makes it small; owner Q-VTP5-1, #503). Taken out, the sheet shows what a local world's does)
    await page.addStyleTag({ content: '#panel .dg-pickline { display: none !important; }' }); await page.waitForTimeout(300);
    const s = await page.evaluate(sweep);
    check(!s.sideOk, `${tag} the page's own layout (no touch: the demo's sideways layout off)`);
    check(s.row >= 0 && s.row <= 2, `${tag} B1 the six banners stand in one row (tops differ by ${s.row} px: ${s.tops})`);
    check(s.all[0] === 0, `${tag} B2 all six banners and the start button tappable at once with the sheet at its head (at scroll ${s.all.length ? `${s.all[0]}–${s.all[s.all.length - 1]}` : 'none'} of ${s.max}; each alone at some scroll: ${s.each.join(',')})`);
    if (s.all[0] === 0) {
      // (the sheet scrolled to the first scroll where all six were tappable, and Dunmar's centre read there, just before the click)
      const at = await page.evaluate(async top => { const sc = globalThis.__b1Scroller; sc.scrollTop = top; await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)));
        const b = document.querySelector('#panel [data-act="pick-faction"][data-f="3"]'), q = b.getBoundingClientRect(), x = q.left + q.width / 2, y = q.top + q.height / 2, e = document.elementFromPoint(x, y);
        return { x, y, hit: !!e && b.contains(e) }; }, s.all[0]);
      check(at.hit, `${tag} B3 Dunmar's centre is on top before the click (${Math.round(at.x)}, ${Math.round(at.y)})`);
      // (the pointer first rests on the banner, as a hand does: the page redraws the confirm line for the banner looked at —
      //  a press begun before that redraw lands on the replaced node and makes no click)
      await page.mouse.move(at.x, at.y, { steps: 4 }); await page.waitForTimeout(600);
      await page.mouse.click(at.x, at.y); await page.waitForTimeout(1500);
      const after = await page.evaluate(() => { const b = document.querySelector('#panel [data-act="pick-faction"][data-f="3"]'), n = document.querySelector('#panel .nc-btn'); const q = n?.getBoundingClientRect(); const e = q && document.elementFromPoint(q.left + q.width / 2, q.top + q.height / 2);
        return { pressed: b?.getAttribute('aria-pressed'), enabled: !!n && !n.disabled, tappable: !!e && n.contains(e), bottom: q ? Math.round(q.bottom) : null }; });
      check(after.pressed === 'true' && after.enabled && after.tappable, `${tag} B3 a click on Dunmar chooses it; the start button enabled and tappable (${JSON.stringify(after)})`);
    }
    if (opt.shots) await page.screenshot({ path: join(opt.shots, `b1-${view}-${lang}.png`) });
    await ctx.close();
  }
  for (const [view, want] of [['375x667', 3], ['1440x900', 6]]) {
    const [width, height] = view.split('x').map(Number);
    const ctx = await browser.newContext({ viewport: { width, height } }); await ctx.route('**/*', route);
    const page = await ctx.newPage(); await page.goto(`${o}${pre}frontier/index.html?lang=en`);
    await page.locator('#panel [data-act="pick-faction"]').first().waitFor({ timeout: 30_000 });
    check(await page.evaluate(columns) === want, `[${view}] the banner grid unchanged (${want} columns)`);
    await ctx.close();
  }
} finally { await browser.close(); }
check(offsite.length === 0, `no request left the site or was not a GET (${offsite.length})`);
console.log(fails.length ? `\n${fails.length} check(s) failed, ${oks} passed` : `\nall ${oks} nation-picker sideways checks passed`);
process.exit(fails.length ? 1 : 0);
