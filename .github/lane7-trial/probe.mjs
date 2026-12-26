// probe.mjs   opens the fixture's page once (through the loader: in WebKit) and says what happens
import { startServer } from './server.mjs';
import * as NK from './ws07/nokey-page.mjs';
import { HOME } from './world.mjs';
import { chromium } from 'playwright-core';
import { muted } from '../../scripts/browser/muted.mjs';
const srv = await startServer({ port: 0, keyless: true }); srv.stage('holding'); const port = Number(new URL(srv.url).port);
const b = await chromium.launch(muted(NK.launchOptions(port))), t0 = Date.now(), at = () => `${((Date.now() - t0) / 1000).toFixed(1)}s`;
for (const [w, h, phone] of [[390, 844, true], [1440, 900, false]]) {
  const ctx = await b.newContext({ viewport: { width: w, height: h }, ...(phone ? { isMobile: true, hasTouch: true, deviceScaleFactor: 2 } : {}), locale: 'ja-JP', timezoneId: 'UTC', reducedMotion: 'reduce' });
  await NK.prepare(ctx, srv.viewer, { lang: 'ja' }); const page = await ctx.newPage(); let n = 0;
  page.on('pageerror', e => console.log(at(), 'PAGEERROR', String(e).slice(0, 400))); page.on('console', m => { if (m.type() !== 'log' && n++ < 25) console.log(at(), m.type(), m.text().slice(0, 300)); });
  page.on('requestfailed', r => { if (n++ < 40) console.log(at(), 'FAILED', r.url().slice(0, 140), r.failure()?.errorText); }); page.on('response', r => { if (r.status() >= 400 && n++ < 40) console.log(at(), r.status(), r.url().slice(0, 140)); });
  await page.goto(`${NK.pageBase(port)}/frontier/index.html?at=${HOME.p},${HOME.q},${HOME.tile},1.0`, { timeout: 60_000 }).catch(e => console.log(at(), 'GOTO', String(e).slice(0, 300))); console.log(at(), w, 'goto done');
  for (let i = 0; i < 8; i++) { await page.waitForTimeout(3000); const s = await page.evaluate(async () => { const o = { secure: isSecureContext, stage: document.body.dataset.stage, cls: document.body.className, words: document.body.innerText.replace(/\s+/g, ' ').slice(0, 160) }; try { const { FS } = await import('/frontier/fstate.mjs'); Object.assign(o, { mode: FS.mode, holdings: FS.holdings?.length, bell: FS.nowBell }); } catch (e) { o.err = String(e); } return o; }).catch(e => String(e).slice(0, 300)); console.log(at(), JSON.stringify(s)); if (s?.mode === 'play' && s.stage !== 'loading' && i > 1) break; }
  await ctx.close();
}
await b.close(); await srv.close();
