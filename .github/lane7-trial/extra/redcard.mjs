// throwaway (lane 7): with a read refused (the red line) and a card of the hand open, how far does the red line lie on the card? For the page of the tree it stands in.
import { chromium } from 'playwright-core'; import { startServer } from './server.mjs'; import * as NK from './ws07/nokey-page.mjs'; import { muted } from '../../scripts/browser/muted.mjs';
const srv = await startServer({ port: 0, keyless: true }), port = Number(new URL(srv.url).port), browser = await chromium.launch(muted(NK.launchOptions(port)));
await srv.stage('holding');
for (const [w, h] of [[320, 568], [360, 640], [390, 844]]) for (const lang of ['ja', 'en']) {
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, isMobile: true, hasTouch: true, deviceScaleFactor: 2, locale: lang === 'ja' ? 'ja-JP' : 'en-US', timezoneId: 'UTC', reducedMotion: 'reduce' });
  await NK.prepare(ctx, srv.viewer, { lang }); await ctx.addInitScript(() => { try { localStorage.setItem('ps-ffx:v1', JSON.stringify({ v: 1, muted: true })); localStorage.setItem('wylls-bgm:v1', JSON.stringify({ v: 1, on: false })); } catch { /* none */ } });
  const page = await ctx.newPage(); let refuse = false; await page.route('**/h/**', r => (refuse ? r.abort('connectionrefused') : r.fallback()));
  await page.goto(`${NK.pageBase(port)}/frontier/index.html`, { timeout: 60_000 });
  await page.waitForFunction(() => /\d/.test(document.getElementById('bell-chip')?.textContent ?? '') && document.body.dataset.stage !== 'loading'); await page.waitForTimeout(1500);
  for (const pop of [null, 'train', 'muster', 'keeps']) {
    await page.evaluate(async p => { const { FS, invalidate } = await import('/frontier/fstate.mjs'); const x = FS.holdings[0]; FS.selected = { p: x.p, q: x.q, idx: x.tile }; FS.hand = { pop: p }; FS.tab = null; invalidate('hud'); invalidate('panel'); }, pop);
    refuse = true; await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
    await page.waitForFunction(() => { const e = document.getElementById('error-line'); return e && !e.hidden && e.getBoundingClientRect().height > 0; }, null, { timeout: 40_000 }).catch(() => {}); await page.waitForTimeout(400);
    const m = await page.evaluate(() => { const r = q => { const e = document.querySelector(q); if (!e || e.hidden || !e.checkVisibility?.({ visibilityProperty: true })) return null; const b = e.getBoundingClientRect(); return b.height ? [b.top, b.bottom].map(Math.round) : null; };
      const red = r('#error-line'), card = r('#hand-pop'), hand = r('#hand'), z = q => { const e = document.querySelector(q); return e ? getComputedStyle(e).zIndex : null; };
      return { red, card, hand, panel: r('#panel'), keys: [...document.querySelectorAll('.map-tools button')].filter(e => e.checkVisibility?.()).map(e => Math.round(e.getBoundingClientRect().bottom)), over: red && card ? Math.max(0, Math.min(red[1], card[1]) - Math.max(red[0], card[0])) : null, z: [z('#error-line'), z('#hand-pop')] }; });
    console.log(`${w}x${h} ${lang} ${pop ?? 'no card'}: ${JSON.stringify(m)}`);
    if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/redcard-${w}-${lang}-${pop ?? 'none'}.jpg`, type: 'jpeg', quality: 75 });
    refuse = false; await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange'))); await page.waitForTimeout(600);
  }
  await ctx.close();
}
await browser.close(); await srv.close();
