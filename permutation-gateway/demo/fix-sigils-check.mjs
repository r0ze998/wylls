#!/usr/bin/env node
// fix-sigils (owner r0ze 2026-12-10 17:58, Q-LP87-3 (a); loop-play87 LP87-7): the nations' sigils on the goal card's castle
// rows and on the result screen's "Final standings", in the browser. Headless Chromium (muted, and the game's own sound off)
// on the REAL Pages host name, dist/ routed in the browser (no socket; every other request refused; only GET). The result
// is DRESSED onto the world's goal record (as fix-lp83-check.mjs) instead of ~100 turns.
//
//   node fix-sigils-check.mjs [--dir dist] [--view 1440x900,390x844,667x375] [--lang en,ja] [--shots DIR] [--out rows.json]
//
//   C1  every goal-card castle row whose castle a nation holds shows that nation's sigil (svg path[data-sigil=holder]),
//       of at least 7 css px; an unheld one none; the bullet box is 14x14 (border-box) and the row heights are written
//       to --out (compare a base build: no layout jump)
//   S1  every "Final standings" row shows its nation's sigil; six different shapes; heights written to --out
//   stills: the rows as seen, and through a deutan and a protan simulation (Machado et al. 2009, severity 1.0) of the
//   same rows — the sigils, not the colours, tell the nations apart
// Always: no request off the host, no non-GET, no page error.
import { chromium } from 'playwright-core';
import { muted } from '../../scripts/browser/muted.mjs';
import { parseArgs } from 'node:util';
import { mkdirSync } from 'node:fs';
import { readFile, stat } from 'node:fs/promises';
import { extname, join, normalize, resolve, sep } from 'node:path';
import { TYPES } from './serve.mjs';

const { values: opt } = parseArgs({ options: {
  dir: { type: 'string', default: new URL('dist', import.meta.url).pathname }, origin: { type: 'string', default: 'https://r0ze998.github.io' }, prefix: { type: 'string', default: '/wylls/' },
  lang: { type: 'string', default: 'en,ja' }, view: { type: 'string', default: '1440x900,390x844,667x375' }, shots: { type: 'string' }, nation: { type: 'string', default: '0' },
  out: { type: 'string' },
} });
if (opt.shots) mkdirSync(opt.shots, { recursive: true });
const say = (...a) => console.log(...a);
const sleep = ms => new Promise(r => setTimeout(r, ms));
const fails = [];
let oks = 0;
const check = (ok, what) => { say(`  ${ok ? 'ok  ' : 'FAIL'} ${what}`); if (ok) oks++; else fails.push(what); return ok; };
const o = new URL(opt.origin).origin, root = resolve(opt.dir) + sep, pre = `/${String(opt.prefix).replace(/^\/+|\/+$/g, '')}/`.replace('//', '/');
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
// (the game's own sound off before the page starts, on top of --mute-audio: owner rule 2026-12-08 20:12)
const SILENT = () => { try { localStorage.setItem('ps-ffx:v1', JSON.stringify({ muted: true })); localStorage.setItem('wylls-bgm:v1', JSON.stringify({ on: false })); localStorage.setItem('wylls-bell:v1', JSON.stringify({ on: false })); } catch { /* no storage */ } };


// (Machado, Oliveira & Fernandes 2009, severity 1.0: the usual dichromacy simulation matrices, linear RGB)
const CB = { deutan: '0.367322 0.860646 -0.227968 0 0  0.280085 0.672501 0.047413 0 0  -0.011820 0.042940 0.968881 0 0  0 0 0 1 0', protan: '0.152286 1.052583 -0.204868 0 0  0.114503 0.786281 0.099216 0 0  -0.003882 -0.048116 1.051998 0 0  0 0 0 1 0' };
const cbOn = (page, kind) => page.evaluate(([kind, m]) => {
  let s = document.getElementById('fs-cb');
  if (!s) { s = document.createElementNS('http://www.w3.org/2000/svg', 'svg'); s.id = 'fs-cb'; s.setAttribute('style', 'position:absolute;width:0;height:0'); document.body.append(s); }
  s.innerHTML = `<filter id="fs-cb-f" color-interpolation-filters="linearRGB"><feColorMatrix type="matrix" values="${m}"/></filter>`;
  document.documentElement.style.filter = kind ? 'url(#fs-cb-f)' : '';
}, [kind, kind ? CB[kind] : '']);
const rowsOf = (page, sel, bullet) => page.evaluate(([sel, bullet]) => [...document.querySelectorAll(sel)].filter(e => e.getClientRects().length).map(li => {
  const b = li.querySelector(bullet), p = b?.querySelector('path[data-sigil]'), br = b?.getBoundingClientRect(), pr = p?.getBoundingClientRect();
  return { key: li.dataset.castle ?? li.dataset.drStand, text: li.innerText.replace(/\s+/g, ' ').trim().slice(0, 60), h: Math.round(li.getBoundingClientRect().height * 10) / 10,
    box: br ? [Math.round(br.width * 10) / 10, Math.round(br.height * 10) / 10] : null, sigil: p ? Number(p.dataset.sigil) : null, d: p?.getAttribute('d')?.replace(/-?\d+(\.\d+)?/g, '#') ?? null,
    sz: pr ? Math.round(Math.max(pr.width, pr.height) * 10) / 10 : 0, bg: b?.style.background ?? '' };
}), [sel, bullet]);
// (the element's box cut to its card's — the goal card and the result card scroll inside — and to the window)
const clipOf = (page, sel) => page.evaluate(sel => {
  const e = document.querySelector(sel); if (!e) return null;
  const r = e.getBoundingClientRect(), k = (e.closest('#demo-goal, .dr-card') ?? document.documentElement).getBoundingClientRect();
  const x0 = Math.max(0, r.left - 4, k.left), y0 = Math.max(0, r.top - 4, k.top), x1 = Math.min(innerWidth, r.right + 4, k.right), y1 = Math.min(innerHeight, r.bottom + 4, k.bottom);
  return x1 - x0 >= 8 && y1 - y0 >= 8 ? { x: x0, y: y0, width: x1 - x0, height: y1 - y0 } : null;
}, sel);
const out = {};
const browser = await chromium.launch(muted({ headless: true }));
const me = Number(opt.nation);
for (const view of opt.view.split(',')) for (const lang of opt.lang.split(',')) {
  const [vw, vh] = view.split('x').map(Number), phone = vw < 800 || vh < 500, JA = lang === 'ja';
  const TAG = `${lang}-${view}`;
  say(`\n== ${TAG}`);
  const ctx = await browser.newContext({ viewport: { width: vw, height: vh }, ...(phone ? { isMobile: true, hasTouch: true, deviceScaleFactor: 2 } : {}), locale: JA ? 'ja-JP' : 'en-US', timezoneId: 'UTC', serviceWorkers: 'block' });
  await ctx.addInitScript(SILENT);
  await ctx.route('**/*', route);
  const page = await ctx.newPage();
  const problems = [];
  page.on('pageerror', e => problems.push(`page error: ${e.message}`));
  const shot = async (name, sel) => {
    if (!opt.shots) return;
    const clip = sel ? await clipOf(page, sel) : null;
    for (const kind of ['', 'deutan', 'protan']) {
      if (kind && !sel) continue;
      await cbOn(page, kind); await sleep(120);
      await page.screenshot({ path: `${opt.shots}/${TAG}-${name}${kind ? `-${kind}` : ''}.png`, ...(clip ? { clip } : {}) }).catch(() => {});
    }
    await cbOn(page, '');
    if (sel) await page.screenshot({ path: `${opt.shots}/${TAG}-${name}-full.png` }).catch(() => {});
  };
  out[TAG] = {};
  try {
    await page.goto(`${o}${pre}?lang=${lang}`);
    await page.locator('[data-act="pick-faction"]').first().waitFor({ state: 'visible', timeout: 30_000 });
    for (let i = 0; i < 40 && await page.evaluate(() => !!document.getElementById('demo-cover')); i++) await sleep(250);
    for (let i = 0; i < 6 && phone && vw > vh && await page.locator('#demo-upright button').first().isVisible().catch(() => false); i++) { await page.locator('#demo-upright button').first().click({ timeout: 3_000 }).catch(() => {}); await sleep(400); }
    await page.locator('[data-act="pick-faction"]').nth(me).evaluate(e => e.click());
    await page.locator('[data-stable="join-go"]:not([disabled])').first().click({ timeout: 30_000 });
    for (let i = 0; i < 120; i++) { if (await page.evaluate(async () => (await globalThis.__wyllsDemo.world()).goal()?.posted != null)) break; await sleep(250); }
    await sleep(2500);
    const sound = await page.evaluate(() => [localStorage.getItem('ps-ffx:v1'), localStorage.getItem('wylls-bgm:v1')].join(' '));
    check(/"muted":true/.test(sound) && /"on":false/.test(sound), `${TAG} the game's sound and music are off (${sound})`);
    // (C1: the castles dressed to a mix — rivals holding others' castles, one unheld — so several sigils show at once)
    await page.evaluate(me => globalThis.__wyllsDemo.world().then(live => { const goal = live.goal.bind(live); live.goal = (...a) => { const g = goal(...a); if (!g || g.posted === null || !Array.isArray(g.castles)) return g; return { ...g, castles: g.castles.map(c => ({ ...c, holder: c.nation === 4 ? null : c.nation === me ? me : (c.nation + 1) % 6 })) }; }; }), me);
    // (the card unfolded, its castle rows in view)
    for (let i = 0; i < 6 && !(await page.evaluate(() => [...document.querySelectorAll('#demo-goal li[data-castle]')].some(e => e.getClientRects().length && e.getBoundingClientRect().height > 0))); i++) {
      // (a phone folds the card while the drawer stands — goalhud.mjs dg-auto-fold: the drawer closed first, as a player would)
      if (await page.evaluate(() => document.getElementById('panel')?.dataset.drawer === 'open')) { await page.evaluate(() => document.querySelector('#panel [data-act="drawer-close"]')?.click()); await sleep(800); }
      if (await page.evaluate(() => document.getElementById('demo-goal')?.classList.contains('folded'))) await page.evaluate(() => document.querySelector('#demo-goal [data-dg="fold"]')?.click());
      await sleep(700);
    }
    await page.evaluate(() => { const ul = document.querySelector('#demo-goal li[data-castle]')?.parentElement; if (ul) { ul.dataset.fsCastles = '1'; ul.scrollIntoView({ block: 'center' }); } });
    await sleep(800);
    if (process.env.FS_DEBUG) say(await page.evaluate(() => { const g = document.getElementById('demo-goal'); return JSON.stringify({ cls: g?.className, lis: document.querySelectorAll('#demo-goal li[data-castle]').length, all: document.querySelectorAll('#demo-goal li').length, h: g?.getBoundingClientRect().height, btn: g?.querySelector('[data-dg="fold"]')?.outerHTML, drawer: document.body.dataset.drawer, pbtn: [...document.querySelectorAll('#panel button, #panel [role=button]')].filter(e => e.getClientRects().length).slice(0, 8).map(e => (e.dataset.act ?? '') + '|' + (e.getAttribute('aria-label') ?? '') + '|' + e.className + '|' + e.innerText.slice(0, 12)) }); }));
    const c = await rowsOf(page, '#demo-goal li[data-castle]', '.dg-flag');
    out[TAG].castles = c;
    check(c.length >= 5, `${TAG} C1 castle rows shown: ${c.length}`);
    for (const r of c) {
      const unheld = /#9a9a92|154, 154, 146/.test(r.bg);
      check(unheld ? r.sigil === null : Number.isInteger(r.sigil) && r.sz >= 7, `${TAG} C1 castle ${r.key}: ${unheld ? 'unheld, no sigil' : `sigil ${r.sigil} ${r.sz}px`} · box ${r.box} · row ${r.h}px (${r.text})`);
      check(r.box && r.box[0] === 14 && r.box[1] === 14, `${TAG} C1 castle ${r.key} bullet box 14x14 (${r.box})`);
    }
    await shot('castles', '[data-fs-castles]');
    // (S1: the result dressed onto the goal record)
    await page.evaluate(me => {
      let at = null;
      const dress = g => { at ??= g.turn; const foe = (me + 2) % 6; return { ...g, result: { state: 'lost', bell: at, nations: [foe], paths: [{ path: 'territory', nations: [foe] }], judgedBell: at } }; };
      return globalThis.__wyllsDemo.world().then(live => { const goal = live.goal.bind(live); live.goal = (...a) => { const g = goal(...a); return g && g.posted !== null ? dress(g) : g; }; });
    }, me);
    await page.locator('#demo-result').waitFor({ state: 'visible', timeout: 15_000 });
    await sleep(900);
    await page.evaluate(() => document.querySelector('#demo-result .dr-stand')?.scrollIntoView({ block: 'nearest' }));
    await sleep(300);
    const s = await rowsOf(page, '#demo-result .dr-stand li', '.dr-flag');
    out[TAG].standings = s;
    check(s.length === 6, `${TAG} S1 six standings rows (${s.length})`);
    for (const r of s) check(Number(r.key) === r.sigil && r.sz >= 7 && r.box?.[0] === 14, `${TAG} S1 ${r.key}: sigil ${r.sigil} ${r.sz}px · box ${r.box} · row ${r.h}px (${r.text})`);
    check(new Set(s.map(r => r.d)).size === 6, `${TAG} S1 six different shapes`);
    for (const r of s) { const k = c.find(x => x.sigil === r.sigil); if (k) check(k.d === r.d, `${TAG} same shape for nation ${r.sigil} in the card and the standings`); }
    await shot('standings', '#demo-result .dr-stand');
    check(problems.length === 0, `${TAG} no page error (${problems.join(' | ')})`);
  } catch (e) { check(false, `${TAG}: ${String(e?.message ?? e).split('\n').slice(0, 3).join(' / ')}`); }
  await ctx.close();
}
await browser.close();
if (opt.out) (await import('node:fs')).writeFileSync(opt.out, JSON.stringify(out, null, 1));
check(offsite.length === 0, `no request left the host, none but GET (${offsite.slice(0, 3).join(' ')})`);
say(`\n${oks} ok, ${fails.length} failed`);
process.exitCode = fails.length ? 1 : 0;
