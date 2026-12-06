#!/usr/bin/env node
// war-round-ui (r0ze 2026-12-07 00:36, items 2–4): the result screen's summary (nation, flag castles at the end, turns,
// the same-start challenge id) and the "Join the next round" line (title, nation picker, result screen), in a real browser.
// Headless Chromium, muted, on the REAL Pages host name (dist/ routed in the browser as smoke-result-reload.mjs: no socket).
// Joined through the page (nation 1, Borealis), no order, the clock skipped to the end.
//
//   node war-round-fit.mjs [--dir dist] [--view 390x844,667x375,1440x900] [--lang en,ja] [--link URL] [--shots DIR]
//
//   --link URL: dist was built with nextround.mjs NEXT_ROUND_URL = URL — the line must stand in all three places, open
//   in a new tab, and be in the result screen's Tab ring; without it the line must be in none of them (the empty placeholder).
//
//   W1  title scene (?intro=1): the line shown / hidden
//   W2  nation picker: the line shown / hidden
//   W3  the result screen: summary (nation Borealis, castles "k captured · l/3 held long", turns, challenge <world 6 hex>-B)
//   W4  the summary is in sight on the first open (window and the card's own box), with "Keep looking" focused and in sight
//   W5  no crypto, "season" or "AI" words on the result screen (a single-player demo)
//   W6  the result line shown / hidden; with a link: Tab from "Keep looking" reaches it, then "Play again"
//   W7  no page error; no request off the site
import { chromium } from 'playwright-core';
import { muted } from '../../scripts/browser/muted.mjs';
import { parseArgs } from 'node:util';
import { readFile, stat, mkdir } from 'node:fs/promises';
import { extname, join, normalize, resolve, sep } from 'node:path';
import { TYPES } from './serve.mjs';

const { values: opt } = parseArgs({ options: {
  dir: { type: 'string', default: new URL('dist', import.meta.url).pathname }, origin: { type: 'string', default: 'https://r0ze998.github.io' }, prefix: { type: 'string', default: '/wylls/' },
  lang: { type: 'string', default: 'en,ja' }, view: { type: 'string', default: '390x844,667x375,1440x900' }, shots: { type: 'string', default: '' }, link: { type: 'string', default: '' },
} });
const say = (...a) => console.log(...a);
const fails = [];
const check = (ok, what) => { say(`${ok ? 'ok  ' : 'FAIL'} ${what}`); if (!ok) fails.push(what); };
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
const sleep = ms => new Promise(r => setTimeout(r, ms));
const LINK = opt.link || null, mode = LINK ? 'shown' : 'hidden';
const lineOf = sel => document.querySelector(sel) ? { href: document.querySelector(`${sel} a`)?.href ?? null, target: document.querySelector(`${sel} a`)?.target ?? null, rel: document.querySelector(`${sel} a`)?.rel ?? null, text: document.querySelector(sel).textContent, vis: (() => { const r = document.querySelector(sel).getBoundingClientRect(); return r.width > 0 && r.height > 0 && r.top >= 0 && r.bottom <= innerHeight + 1; })() } : null;
const lineOk = (l, words) => (LINK ? !!l && l.href === LINK && l.target === '_blank' && /noopener/.test(l.rel) && /noreferrer/.test(l.rel) && words.test(l.text) : l === null);
const WORDS = /Join the next round \(Telegram\)|次のラウンドに参加する（Telegram）/;
if (opt.shots) await mkdir(opt.shots, { recursive: true });
const browser = await chromium.launch(muted({ headless: true }));
for (const view of opt.view.split(',')) for (const lang of opt.lang.split(',')) {
  const [vw, vh] = view.split('x').map(Number), phone = vw < 1000, tag = `${view} ${lang} (${mode})`;
  const ctx = await browser.newContext({ viewport: { width: vw, height: vh }, isMobile: phone, hasTouch: phone, locale: lang === 'ja' ? 'ja-JP' : 'en-US', timezoneId: 'UTC', serviceWorkers: 'block' });
  await ctx.route('**/*', route);
  offsite.length = 0;
  const page = await ctx.newPage();
  const errs = [];
  page.on('pageerror', e => errs.push(e.message));
  const shot = async name => { if (opt.shots) await page.screenshot({ path: join(opt.shots, `${mode}-${view}-${lang}-${name}.png`) }); };
  await page.goto(`${o}${pre}frontier/index.html?lang=${lang}&intro=1`);
  await page.locator('#intro .intro-go').waitFor({ state: 'visible', timeout: 40_000 });
  for (let i = 0; i < 200 && (await page.evaluate(() => !!document.getElementById('demo-cover'))); i++) await sleep(100);
  await page.evaluate(() => document.body.classList.add('dpl-sideways-ok'));
  await sleep(2500);
  const t = await page.evaluate(lineOf, '#intro .next-round');
  check(lineOk(t, WORDS) && (!LINK || t.vis), `${tag} W1 title scene: the line ${mode}${t ? ` (${t.text}, in sight ${t.vis})` : ''}`);
  await shot('title');
  await page.evaluate(() => document.querySelector('#intro .intro-go')?.click());
  await page.locator('[data-act="pick-faction"]').first().waitFor({ state: 'attached', timeout: 40_000 });
  await sleep(800);
  const j = await page.evaluate(lineOf, '.nations-head .next-round');
  check(lineOk(j, WORDS), `${tag} W2 nation picker: the line ${mode}${j ? ` (${j.text})` : ''}`);
  await shot('join');
  await page.evaluate(() => document.querySelectorAll('[data-act="pick-faction"]')[1].click()); await sleep(300);
  const joined = await page.evaluate(() => { const b = document.querySelector('[data-stable="join-go"]:not([disabled])'); b?.click(); return !!b; });
  check(joined, `${tag} joined nation 1 (Borealis) through the page`);
  await sleep(2500);
  for (let i = 0; i < 900 && !(await page.evaluate(() => !!document.getElementById('demo-result'))); i++) { await page.evaluate(() => globalThis.__wyllsDemo.skip(12_000)); await sleep(100); }
  await sleep(1500);
  const r = await page.evaluate(() => {
    const box = document.getElementById('demo-result'); if (!box) return null;
    const q = s => box.querySelector(s), card = q('.dr-card'), sum = q('[data-dr-sum]');
    const c = card.getBoundingClientRect(), top = c.top + card.clientTop, bot = top + card.clientHeight, sr = sum?.getBoundingClientRect();
    const a = document.activeElement, ar = a?.getBoundingClientRect();
    return { text: box.innerText, nation: q('[data-dr-nation]')?.textContent ?? null, castles: q('[data-dr-castles]')?.textContent ?? null, castlesData: q('[data-dr-castles]')?.dataset.drCastles ?? null,
      turns: q('[data-dr-turns]')?.dataset.drTurns ?? null, timeTurns: q('[data-dr-time]')?.dataset.drTime ?? null, challenge: q('[data-dr-challenge]')?.dataset.drChallenge ?? null,
      world: globalThis.__wyllsDemo?.config?.worldId ?? null,
      sumInSight: !!sr && sr.top >= top - 1 && sr.bottom <= bot + 1 && sr.top >= -1 && sr.bottom <= innerHeight + 1,
      focus: a?.dataset?.dr ?? a?.tagName, focusInSight: !!ar && ar.top >= top - 1 && ar.bottom <= bot + 1 && ar.bottom <= innerHeight + 1 };
  });
  check(!!r, `${tag} W3 the world ended: the result screen`);
  if (r) {
    const name = lang === 'ja' ? 'ボレアリス' : 'Borealis';
    check(r.nation?.includes(name), `${tag} W3 nation: "${r.nation}"`);
    check(/^\d+,\d+,3$/.test(r.castlesData ?? '') && (lang === 'ja' ? /取った城 \d+・守り切った城 \d+\/3/ : /\d+ captured · \d+\/3 held long/).test(r.castles ?? ''), `${tag} W3 castles: "${r.castles}"`);
    check(r.turns !== null && r.turns === r.timeTurns, `${tag} W3 turns ${r.turns} (= the Time line's ${r.timeTurns})`);
    check(r.challenge === `${String(r.world).slice(0, 6).toUpperCase()}-B`, `${tag} W3 challenge ${r.challenge} (world ${r.world})`);
    check(r.sumInSight && r.focus === 'look' && r.focusInSight, `${tag} W4 summary in sight with "Keep looking" focused and in sight (sum ${r.sumInSight}, focus ${r.focus} ${r.focusInSight})`);
    const bad = r.text.match(/wallet|crypto|token|blockchain|\bchain\b|devnet|\bSOL\b|\bseason\b|\bAI\b|ウォレット|チェーン|トークン|暗号|シーズン/i);
    check(!bad, `${tag} W5 no crypto / season / AI words on the result screen${bad ? ` ("${bad[0]}")` : ''}`);
  }
  await shot('result');
  const rl = await page.evaluate(lineOf, '#demo-result .next-round');
  check(lineOk(rl, WORDS), `${tag} W6 result screen: the line ${mode}${rl ? ` (${rl.text})` : ''}`);
  if (LINK && r) {
    const ring = [];
    for (const k of ['Tab', 'Tab', 'Shift+Tab']) { await page.keyboard.press(k); ring.push(await page.evaluate(() => { const a = document.activeElement; return a?.dataset?.dr || (a?.dataset?.demoReset && 'again') || (a?.closest?.('.next-round') && 'link') || a?.tagName; })); }
    check(ring.join() === 'link,again,link', `${tag} W6 Tab ring from "Keep looking": ${ring}`);
    if (opt.shots) { await page.evaluate(() => document.querySelector('#demo-result .next-round a')?.focus()); await shot('result-link'); }
  }
  check(errs.length === 0, `${tag} W7 no page error (${errs.length}${errs.length ? `: ${errs[0]}` : ''})`);
  check(offsite.length === 0, `${tag} W7 no request off the site (${offsite.slice(0, 3).join(' ')})`);
  await ctx.close();
}
await browser.close();
say(fails.length ? `${fails.length} FAILED` : 'all passed');
process.exit(fails.length ? 1 : 0);
