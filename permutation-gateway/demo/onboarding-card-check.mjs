// The guide's objective is readable and can be pressed (p3-onboarding-phone-objective, 2026-12-25): the built demo at
// 390 x 844 and 1440 x 900 in both languages, every step of the guide: the phone's guide row on the map, the steps card and
// its repeat in the village drawer. Nothing cut or out of the box, no sideways scroll, every press ≥ 44 px, on top at its
// centre once scrolled to; the card's own press is in sight without scrolling. Muted; no port (the build is routed in the browser).
//   node build.mjs && node onboarding-card-check.mjs [--dir dist]
import { readFile, stat } from 'node:fs/promises';
import { extname, normalize, resolve, sep } from 'node:path';
import { parseArgs } from 'node:util';
import { chromium } from 'playwright-core';
import { muted } from '../../scripts/browser/muted.mjs';
import { TYPES } from './serve.mjs';

const { values: opt } = parseArgs({ options: { dir: { type: 'string', default: new URL('dist', import.meta.url).pathname } } });
const ORIGIN = 'https://demo.invalid', root = resolve(opt.dir) + sep;
const route = async r => {
  const u = new URL(r.request().url()); if (u.origin !== ORIGIN) return r.abort('blockedbyclient');
  const f = normalize(root + decodeURIComponent(u.pathname).slice(1));
  if (!f.startsWith(root) || !(await stat(f).catch(() => null))?.isFile()) return r.fulfill({ status: 404, body: 'not found' });
  return r.fulfill({ status: 200, contentType: TYPES[extname(f)] ?? 'application/octet-stream', body: await readFile(f) });
};
const init = lang => { for (const [k, v] of [['ps-lang', lang], ['ps-fintro:v1', '1'], ['ps-ffx:v1', '{"muted":true}'], ['wylls-bgm:v1', '{"on":false}'], ['wylls-bell:v1', '{"on":false}']]) localStorage.setItem(k, v); };
const sleep = ms => new Promise(r => setTimeout(r, ms));
/** What is wrong with the visible `sel`: a list of sentences. `lead`: its first press must be in sight as it opens. */
function measure({ sel, lead }) {
  const box = [...document.querySelectorAll(sel)].find(e => e.getClientRects().length), out = [];
  if (!box) return [`${sel} is not on the screen`];
  const B = box.getBoundingClientRect(), say = e => (e.innerText || e.getAttribute('aria-label') || '').replace(/\s+/g, ' ').slice(0, 50);
  const hit = b => { const r = b.getBoundingClientRect(), at = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); return !!at && b.contains(at); };
  if (document.documentElement.scrollWidth > innerWidth) out.push('the page scrolls sideways');
  if (B.left < 0 || B.right > innerWidth) out.push(`runs off the screen: ${B.left | 0}..${B.right | 0}`);
  if (/wallet|connect|sign[ -]?up|ウォレット|接続|登録|サインアップ/i.test(box.innerText)) out.push(`words: ${say(box)}`);
  for (const e of [box, ...box.querySelectorAll('*')]) if (!e.closest('svg') && e.clientWidth > 1 && getComputedStyle(e).overflow !== 'visible' && (e.scrollWidth > e.clientWidth + 1 || e.scrollHeight > e.clientHeight + 1)) out.push(`cut: ${say(e)}`);
  const keys = [...box.querySelectorAll('button')];
  if (!keys.length) out.push('no press');
  if (lead && keys[0] && !hit(keys[0])) out.push(`not in sight as it opens: ${say(keys[0])}`);
  for (const b of keys) {
    const r = b.getBoundingClientRect(); if (r.width < 43.5 || r.height < 43.5) out.push(`a press of ${r.width | 0} x ${r.height | 0}: ${say(b)}`);
    if (r.left < B.left - 1 || r.right > B.right + 1) out.push(`out of the card: ${say(b)}`);
    b.scrollIntoView({ block: 'nearest', behavior: 'instant' }); if (!hit(b)) out.push(`something lies over: ${say(b)}`);
  }
  const list = box.querySelector('.checklist'), before = list?.previousElementSibling;
  if (before?.matches('.actions') && list.getBoundingClientRect().top - before.getBoundingClientRect().bottom < 6) out.push('the list touches the press above it');
  return out;
}

let bad = 0, looked = 0;
const browser = await chromium.launch(muted({ headless: true }));
async function run(phone, lang) {
  const id = `${phone ? 'phone' : 'desktop'} ${lang}`;
  const ctx = await browser.newContext({ viewport: phone ? { width: 390, height: 844 } : { width: 1440, height: 900 }, ...(phone ? { isMobile: true, hasTouch: true } : {}), serviceWorkers: 'block' });
  try {
    await ctx.addInitScript(init, lang); await ctx.route('**/*', route);
    const page = await ctx.newPage();
    const look = async (what, sel, lead = false) => { const m = await page.evaluate(measure, { sel, lead }); looked++; bad += m.length; console.log(`${m.length ? 'FAIL' : 'ok  '} ${id}: ${what}${m.map(x => `\n       ${x}`).join('')}`); };
    const act = a => page.evaluate(x => { const b = [...document.querySelectorAll(`[data-act="${x}"]`)].find(e => e.getClientRects().length); b?.click(); return !!b; }, a);
    const rest = async () => { if (await page.locator('#panel').getAttribute('data-drawer') === 'open') { await act('drawer-close'); await sleep(600); } if (await act('hand-close')) await sleep(600); };
    await page.goto(`${ORIGIN}/frontier/index.html?lang=${lang}`);
    await page.locator('[data-act="pick-faction"]').first().waitFor({ timeout: 60_000 });
    await page.waitForFunction(() => !document.getElementById('demo-cover'), null, { timeout: 20_000 });
    await page.locator('[data-act="pick-faction"]').nth(1).evaluate(e => e.click());
    await page.locator('[data-stable="join-go"]:not([disabled])').first().click({ timeout: 30_000 });
    await page.waitForFunction(async () => (await globalThis.__wyllsDemo.world()).summary().me, null, { timeout: 30_000 }); await sleep(3500);
    let step = 1;
    for (; step <= 8; step++) {
      await rest();
      if (phone && await page.locator('.next-guide').count()) await look(`step ${step}, the row on the map`, '.next-guide', true);
      if (!await act('guide-open')) break;
      await sleep(700); await look(`step ${step}, the card`, '.onboarding', true);
      if (step === 1) { await page.evaluate(() => document.querySelector('#tabs [data-tab="holding"]').click()); await sleep(900); await look('the village drawer', '.ob-repeat'); await page.evaluate(() => document.querySelector('#tabs [data-tab="map"]').click()); await sleep(500); await rest(); await act('guide-open'); await sleep(600); }
      if (!await act('ob-skip')) break;
      await sleep(600);
    }
    if (step < 6) { bad++; console.log(`FAIL ${id}: the guide ended after ${step - 1} steps`); }
  } catch (e) { bad++; console.log(`FAIL ${id}: ${String(e.message).slice(0, 300)}`); } finally { await ctx.close(); }
}
try { await Promise.all([[true, 'en'], [true, 'ja'], [false, 'en'], [false, 'ja']].map(a => run(...a))); } finally { await browser.close(); }
console.log(`${looked} views, ${bad} problem(s)`);
process.exitCode = bad ? 1 : 0;
