#!/usr/bin/env node
// wyl16-playback: stills of the short battle playback through the page's own demo switch (fx/demo.mjs `battle-playback`,
// a sample scene at the viewer's village, the camera sent there), frozen on the effects clock at each beat
// (`&fxt=` seconds). Headless Chromium (muted), dist/ routed in the browser, no network.
//   node wyl16-playback-stills.mjs --shots DIR [--view 1440x900,390x844] [--sample battle-playback,battle-playback-held]
import { chromium } from 'playwright-core';
import { mkdirSync } from 'node:fs';
import { parseArgs } from 'node:util';
import { readFile, stat } from 'node:fs/promises';
import { extname, join, normalize, resolve, sep } from 'node:path';
import { TYPES } from './serve.mjs';
import { muted } from '../../scripts/browser/muted.mjs';

const { values: opt } = parseArgs({ options: { dir: { type: 'string', default: new URL('dist', import.meta.url).pathname }, shots: { type: 'string', default: 'shots' },
  view: { type: 'string', default: '1440x900,390x844' }, sample: { type: 'string', default: 'battle-playback,battle-playback-held' }, at: { type: 'string', default: '0.3,0.85,1.45,2.3' } } });
mkdirSync(opt.shots, { recursive: true });
const o = 'https://r0ze998.github.io', pre = '/wylls/', root = resolve(opt.dir) + sep;
const file = async rel => { const full = normalize(join(root, rel)); return full.startsWith(root) && (await stat(full).catch(() => null))?.isFile() ? full : null; };
const route = async r => {
  const u = new URL(r.request().url());
  if (u.origin !== o) return r.abort('blockedbyclient');
  let rel = u.pathname.startsWith(pre) ? decodeURIComponent(u.pathname.slice(pre.length)) : null;
  if (rel !== null && (rel === '' || rel.endsWith('/'))) rel += 'index.html';
  const full = rel === null ? null : await file(rel);
  return full ? r.fulfill({ status: 200, contentType: TYPES[extname(full)] ?? 'application/octet-stream', body: await readFile(full) }) : r.fulfill({ status: 404, body: 'not found' });
};
const sleep = ms => new Promise(r => setTimeout(r, ms));
const browser = await chromium.launch(muted({ headless: true, channel: 'chromium' }));
try {
  for (const view of opt.view.split(',')) for (const sample of opt.sample.split(',')) {
    const [width, height] = view.split('x').map(Number), touch = width < 1000;
    const ctx = await browser.newContext({ viewport: { width, height }, ...(touch ? { isMobile: true, hasTouch: true, deviceScaleFactor: 3 } : { deviceScaleFactor: 2 }), locale: 'en-US', timezoneId: 'UTC', serviceWorkers: 'block' });
    await ctx.route('**/*', route);
    const page = await ctx.newPage();
    const errors = []; page.on('pageerror', e => errors.push(String(e)));
    await page.goto(`${o}${pre}frontier/index.html?lang=en`);
    await page.locator('[data-act="pick-faction"]').first().waitFor({ state: 'visible', timeout: 30_000 });
    await page.waitForFunction(() => !document.getElementById('demo-cover'), null, { timeout: 15_000 }).catch(() => {});
    await page.locator('[data-act="pick-faction"] >> nth=2').click();
    await page.locator('[data-stable="join-go"]:not([disabled])').first().click({ timeout: 8000 });
    for (let i = 0; i < 160 && !(await page.evaluate(async () => !!(await globalThis.__wyllsDemo.world()).summary().me)); i++) await sleep(250);
    await sleep(1500);
    await page.locator('[data-act="drawer-close"]').first().click({ timeout: 1500 }).catch(() => {});
    // the demo switch on the same page: the sample, the camera sent there, then frozen at each beat
    for (const t of opt.at.split(',').map(Number)) {
      // (the demo keeps its save across a reload: the same village, now with the switch frozen `t` s into the sample)
      await page.goto(`${o}${pre}frontier/index.html?lang=en&fx=${sample}&fxt=${t}`);
      await page.waitForFunction(() => !document.getElementById('demo-cover') && !!globalThis.__fx, null, { timeout: 20_000 }).catch(() => {});
      await sleep(2500);
      await page.evaluate(at => globalThis.__fx?.seek?.(at), t).catch(() => {});
      await sleep(400);
      await page.screenshot({ path: `${opt.shots}/${view}-${sample}-t${t}.jpg`, type: 'jpeg', quality: 62, scale: 'css' });
    }
    console.log(view, sample, errors.length ? errors.slice(0, 2) : 'no page errors');
    await ctx.close();
  }
} finally { await browser.close(); }
