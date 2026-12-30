#!/usr/bin/env node
// item 25-2 (r0ze 2026-12-07 14:20, Q1 b / Q2 a): the bridge from the walletless demo into the real world, in a real
// browser. Headless Chromium, muted.
//
//   node realworld-fit.mjs --dir DIST [--live URL] [--view 390x844,667x375,1440x900] [--lang en,ja] [--shots DIR] [--real-port 41310]
//
// The demo part: DIST routed in the browser at the REAL Pages host name (as smoke-result-reload.mjs: no socket). With
// --live URL the demo was built with `--live-url URL`; the press must stand in all three places and carry only the
// guest's language and nation; without it, in none.
//   B1  title scene (?intro=1): "Join the real world" under the one button, in sight, not over it; href = bridge (lang)
//   B2  joined through the page (nation 1, Borealis): the demo tag's live link carries nation 1 and the language
//   B3  the result screen (clock skipped to the end): the line and its button, href = bridge (nation 1, lang); Tab from "Keep
//       looking" reaches it, then "Play again"; focused, it is in sight (the card's own box and the window)
//   B4  no crypto / "season" / AI words on the result screen
//   B5  pressing it goes to the real world's address — the request carries NO fragment (nothing of the bridge is sent)
//   B6  no page error; no request off the site but that one press
// The real part (--real-port: screens/server.mjs, the still fixture, a visitor without a wallet, on 127.0.0.1):
//   A1  opened with the bridge fragment (nation 2, lang en, in a ja browser): English, Cinder chosen, the fragment gone
//       from the address bar, the guest entry shown, no wallet button, "Join Cinder" disabled (not open in this slice)
//   A2  "Join with a wallet instead" shows the wallet list; the guest entry fits (no horizontal overflow, in the window)
//   A3  opened without the fragment: the page as before (the wallet line, no guest entry)
import { chromium } from 'playwright-core';
import { muted } from '../../scripts/browser/muted.mjs';
import { parseArgs } from 'node:util';
import { readFile, stat, mkdir } from 'node:fs/promises';
import { extname, join, normalize, resolve, sep } from 'node:path';
import { TYPES } from './serve.mjs';
import { startServer } from '../screens/server.mjs';
import { LATEST_UNIX } from '../screens/world.mjs';

const { values: opt } = parseArgs({ options: {
  dir: { type: 'string', default: new URL('dist', import.meta.url).pathname }, origin: { type: 'string', default: 'https://r0ze998.github.io' }, prefix: { type: 'string', default: '/wylls/' },
  lang: { type: 'string', default: 'en,ja' }, view: { type: 'string', default: '390x844,667x375,1440x900' }, shots: { type: 'string', default: '' }, live: { type: 'string', default: '' },
  'real-port': { type: 'string', default: '' }, 'no-demo': { type: 'boolean', default: false },
} });
const say = (...a) => console.log(...a);
const fails = [];
const check = (ok, what) => { say(`${ok ? 'ok  ' : 'FAIL'} ${what}`); if (!ok) fails.push(what); };
const sleep = ms => new Promise(r => setTimeout(r, ms));
const o = new URL(opt.origin).origin, root = resolve(opt.dir) + sep, pre = `/${String(opt.prefix).replace(/^\/+|\/+$/g, '')}/`.replace('//', '/');
const LIVE = opt.live || null, mode = LIVE ? 'shown' : 'hidden';
const views = opt.view.split(',').map(v => { const [w, h] = v.split('x').map(Number); return { id: v, w, h, phone: w < 1000 }; });
const offsite = [];
const route = async r => {
  const u = new URL(r.request().url());
  if (u.origin !== o) { if (!/^(?:data|blob):/.test(u.protocol)) offsite.push(u.href); return r.abort('blockedbyclient'); }
  if (r.request().method() !== 'GET') { offsite.push(`${r.request().method()} ${u.href}`); return r.abort('blockedbyclient'); }
  let rel = u.pathname.startsWith(pre) ? decodeURIComponent(u.pathname.slice(pre.length)) : null;
  if (rel !== null && (rel === '' || rel.endsWith('/'))) rel += 'index.html';
  const full = rel === null ? null : normalize(join(root, rel));
  if (full && full.startsWith(root) && (await stat(full).catch(() => null))?.isFile()) return r.fulfill({ status: 200, contentType: TYPES[extname(full)] ?? 'application/octet-stream', body: await readFile(full) });
  return r.fulfill({ status: 404, contentType: 'text/plain', body: 'not found' });
};
const bridge = (nation, lang) => `${LIVE}#wylls-from=demo${Number.isInteger(nation) ? `&nation=${nation}` : ''}&lang=${lang}`;
/** In the page: the element's link, text, and whether it is in sight (inside the window, and inside `box` when given). */
const look = ([sel, boxSel]) => {
  const el = document.querySelector(sel);
  if (!el) return null;
  // (a wrapper that draws no box of its own — the guest entry on a phone held sideways, people/leaders.css —: the box around its parts)
  const parts = getComputedStyle(el).display === 'contents' ? [...el.children].map(k => k.getBoundingClientRect()).filter(k => k.width > 0) : [], ends = (k, f) => f(...parts.map(q => q[k]));
  const r = parts.length ? new DOMRect(ends('left', Math.min), ends('top', Math.min), ends('right', Math.max) - ends('left', Math.min), ends('bottom', Math.max) - ends('top', Math.min)) : el.getBoundingClientRect(), b = boxSel ? document.querySelector(boxSel) : null;
  const br = b ? (() => { const c = b.getBoundingClientRect(); return { top: c.top + b.clientTop, bottom: c.top + b.clientTop + b.clientHeight }; })() : { top: 0, bottom: innerHeight };
  const a = el.matches('a, [data-real-href]') ? el : el.querySelector('a, [data-real-href]');
  return { href: a?.getAttribute('href') ?? a?.getAttribute('data-real-href') ?? null, text: (el.innerText ?? '').replace(/\s+/g, ' ').trim(), w: r.width, h: r.height, top: r.top, bottom: r.bottom, left: r.left, right: r.right,
    vis: r.width > 0 && r.height > 0 && r.top >= Math.max(0, br.top) - 1 && r.bottom <= Math.min(innerHeight, br.bottom) + 1 && r.left >= -1 && r.right <= innerWidth + 1 };
};
if (opt.shots) await mkdir(opt.shots, { recursive: true });
const browser = await chromium.launch(muted({ headless: true }));

if (!opt['no-demo']) for (const v of views) for (const lang of opt.lang.split(',')) {
  const tag = `${v.id} ${lang} (${mode})`;
  const ctx = await browser.newContext({ viewport: { width: v.w, height: v.h }, isMobile: v.phone, hasTouch: v.phone, locale: lang === 'ja' ? 'ja-JP' : 'en-US', timezoneId: 'UTC', serviceWorkers: 'block' });
  await ctx.route('**/*', route);
  offsite.length = 0;
  const page = await ctx.newPage();
  const errs = [];
  page.on('pageerror', e => errs.push(e.message));
  const shot = async name => { if (opt.shots) await page.screenshot({ path: join(opt.shots, `demo-${mode}-${v.id}-${lang}-${name}.png`) }); };
  await page.goto(`${o}${pre}frontier/index.html?lang=${lang}&intro=1`);
  await page.locator('#intro .intro-go').waitFor({ state: 'visible', timeout: 40_000 });
  for (let i = 0; i < 200 && (await page.evaluate(() => !!document.getElementById('demo-cover'))); i++) await sleep(100);
  await page.evaluate(() => document.body.classList.add('dpl-sideways-ok'));
  await sleep(2500);
  const t = await page.evaluate(look, ['#intro .intro-real']), go = await page.evaluate(look, ['#intro .intro-go']);
  if (LIVE) {
    check(!!t && t.href === bridge(null, lang) && t.vis && go && t.top >= go.bottom - 1 && /Join the real world|本物の世界に参加する/.test(t.text), `${tag} B1 title: "${t?.text}" ${t?.href} in sight ${t?.vis}, under the button ${t && go ? t.top >= go.bottom - 1 : '-'}`);
  } else check(t === null, `${tag} B1 title: no line without --live-url`);
  await shot('title');
  await page.evaluate(() => document.querySelector('#intro .intro-go')?.click());
  await page.locator('[data-act="pick-faction"]').first().waitFor({ state: 'attached', timeout: 40_000 });
  await sleep(800);
  await page.evaluate(() => document.querySelectorAll('[data-act="pick-faction"]')[1].click()); await sleep(300);
  const joined = await page.evaluate(() => { const b = document.querySelector('[data-stable="join-go"]:not([disabled])'); b?.click(); return !!b; });
  check(joined, `${tag} joined nation 1 (Borealis) through the page`);
  for (let i = 0; i < 100 && !(await page.evaluate(() => Number.isInteger(globalThis.__wyllsDemo?.modules?.['fstate.mjs']?.FS?.citizen?.faction))); i++) await sleep(100);
  await sleep(1500);
  const tl = await page.evaluate(() => document.querySelector('#sample-tag a.sample-live')?.getAttribute('href') ?? null);
  check(LIVE ? tl === bridge(1, lang) : tl === null, `${tag} B2 demo tag's live link: ${tl}`);
  await shot('joined');
  for (let i = 0; i < 900 && !(await page.evaluate(() => !!document.getElementById('demo-result'))); i++) { await page.evaluate(() => globalThis.__wyllsDemo.skip(12_000)); await sleep(100); }
  await sleep(1500);
  const box = await page.evaluate(() => { const b = document.getElementById('demo-result'); return b ? { text: b.innerText, focus: document.activeElement?.dataset?.dr ?? document.activeElement?.tagName } : null; });
  check(!!box, `${tag} the world ended: the result screen`);
  if (box) {
    const rl = await page.evaluate(look, ['#demo-result .dr-real', '#demo-result .dr-card']);
    if (LIVE) {
      check(!!rl && rl.href === bridge(1, lang) && /Join the real world|本物の世界に参加する/.test(rl.text), `${tag} B3 result line: "${rl?.text}" ${rl?.href}`);
      const ring = [];
      for (const k of ['Tab', 'Tab', 'Shift+Tab']) { await page.keyboard.press(k); ring.push(await page.evaluate(() => { const a = document.activeElement; return a?.dataset?.dr || (a?.dataset?.demoReset && 'again') || (a?.classList?.contains('dr-real-go') && 'real') || a?.tagName; })); }
      const fin = await page.evaluate(look, ['#demo-result .dr-real-go', '#demo-result .dr-card']);
      check(box.focus === 'look' && ring.join() === 'real,again,real' && fin?.vis, `${tag} B3 Tab ring from "Keep looking": ${ring} (first focus ${box.focus}); focused link in sight ${fin?.vis}`);
      await shot('result-real');
    } else check(rl === null, `${tag} B3 result screen: no line without --live-url`);
    const bad = box.text.match(/wallet|crypto|token|blockchain|\bchain\b|devnet|\bSOL\b|\bseason\b|\bAI\b|ウォレット|チェーン|トークン|暗号|シーズン/i);
    check(!bad, `${tag} B4 no crypto / season / AI words on the result screen${bad ? ` ("${bad[0]}")` : ''}`);
    if (LIVE) {
      const before = offsite.length;
      await page.evaluate(() => document.querySelector('#demo-result .dr-real-go')?.click());
      for (let i = 0; i < 50 && offsite.length === before; i++) await sleep(100);
      const asked = offsite.slice(before);
      check(asked.length >= 1 && asked[0] === LIVE && !asked[0].includes('#'), `${tag} B5 the press asks ${asked[0]} (no fragment sent)`);
      offsite.splice(before, asked.length);
    }
  }
  check(errs.length === 0, `${tag} B6 no page error (${errs.length}${errs.length ? `: ${errs[0]}` : ''})`);
  check(offsite.length === 0, `${tag} B6 no request off the site (${offsite.slice(0, 3).join(' ')})`);
  await ctx.close();
}

if (opt['real-port']) {
  const srv = await startServer({ port: Number(opt['real-port']) });
  try {
    srv.stage('none');
    for (const v of views) {
      const tag = `${v.id} real`;
      const ctx = await browser.newContext({ viewport: { width: v.w, height: v.h }, deviceScaleFactor: 1, isMobile: v.phone, hasTouch: v.phone, locale: 'ja-JP', timezoneId: 'UTC', reducedMotion: 'reduce' });
      // a visitor of this device who has seen the title, with no wallet chosen (nothing else in storage)
      await ctx.addInitScript(() => { try { localStorage.setItem('ps-fintro:v1', '1'); } catch { /* none */ } });
      const page = await ctx.newPage(), errs = [];
      await page.clock.setFixedTime(new Date(LATEST_UNIX * 1000 + 500));
      page.on('pageerror', e => errs.push(e.message));
      // (the still fixture answers some reads 404 by design — a resource-load line names no address, so the response is logged instead)
      page.on('console', m => { if (m.type() === 'error' && !/^Failed to load resource/.test(m.text())) errs.push(`console: ${m.text()}`); });
      const http4 = [];
      page.on('response', r => { if (r.status() >= 400) http4.push(`${r.status()} ${new URL(r.url()).pathname}`); });
      const shot = async name => { if (opt.shots) await page.screenshot({ path: join(opt.shots, `real-${v.id}-${name}.png`) }); };
      await page.goto(`${srv.url}/frontier/index.html#wylls-from=demo&nation=2&lang=en`);
      await page.waitForFunction(() => /\d/.test(document.getElementById('bell-chip')?.textContent ?? '') && document.body.dataset.stage !== 'loading');
      await page.locator('[data-guest-entry]').waitFor({ timeout: 20_000 });
      await page.waitForFunction(() => document.querySelector('[data-act="pick-faction"][data-f="2"]')?.getAttribute('aria-pressed') === 'true', null, { timeout: 20_000 }).catch(() => {});
      await sleep(600);
      const a1 = await page.evaluate(() => ({ lang: document.documentElement.lang, hash: location.hash, entry: document.querySelector('[data-guest-entry]')?.dataset.guestEntry, connect: document.querySelectorAll('[data-act="connect"]').length,
        chosen: document.querySelector('[data-act="pick-faction"][aria-pressed="true"]')?.dataset.f ?? null, go: document.querySelector('[data-act="guest-join"]')?.disabled ?? null, text: document.querySelector('.nc-guest')?.innerText.replace(/\s+/g, ' ') ?? '',
        over: document.documentElement.scrollWidth > innerWidth }));
      check(a1.lang === 'en' && a1.hash === '' && a1.entry === 'closed' && a1.connect === 0 && a1.chosen === '2' && a1.go === true && /Welcome from the demo\. Cinder is chosen/.test(a1.text), `${tag} A1 ${JSON.stringify(a1)}`);
      const g = await page.evaluate(look, ['.nc-guest']);
      if (g && !g.vis) await page.locator('.nc-guest').evaluate(e => (e.getClientRects().length ? e : e.lastElementChild).scrollIntoView({ block: 'nearest' }));
      const g2 = await page.evaluate(look, ['.nc-guest']);
      check(!!g2 && g2.vis && !a1.over, `${tag} A2 the guest entry fits (in the window ${g2?.vis}, top ${Math.round(g2?.top)}..${Math.round(g2?.bottom)} of ${v.h}, overflow ${a1.over})`);
      await shot('arrival');
      await page.locator('[data-act="guest-wallet"]').click();
      await sleep(400);
      const a2 = await page.evaluate(() => ({ connect: document.querySelectorAll('.nc-guest [data-act="connect"], .nc-guest .wallet-list, .nc-guest .muted').length, alt: !!document.querySelector('[data-act="guest-wallet"]'), over: document.documentElement.scrollWidth > innerWidth }));
      check(a2.connect > 0 && !a2.alt && !a2.over, `${tag} A2 "Join with a wallet instead" shows the wallets ${JSON.stringify(a2)}`);
      await page.locator('.nc-guest .nc-wallet').scrollIntoViewIfNeeded().catch(() => {});
      await shot('wallet');
      await page.goto(`${srv.url}/frontier/index.html`);
      await page.waitForFunction(() => /\d/.test(document.getElementById('bell-chip')?.textContent ?? '') && document.body.dataset.stage !== 'loading');
      await sleep(1500);
      const a3 = await page.evaluate(() => ({ entry: !!document.querySelector('[data-guest-entry]'), wallet: !!document.querySelector('.nc-wallet') }));
      check(!a3.entry && a3.wallet, `${tag} A3 without the fragment: as before ${JSON.stringify(a3)}`);
      check(errs.length === 0, `${tag} no page error (${errs.slice(0, 2).join(' | ')})`);
      say(`     ${tag} HTTP errors seen (the fixture's): ${[...new Set(http4)].join(', ') || 'none'}`);
      await ctx.close();
    }
  } finally { await srv.close(); }
}
await browser.close();
say(fails.length ? `${fails.length} FAILED` : 'all passed');
process.exit(fails.length ? 1 : 0);
