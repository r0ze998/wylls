#!/usr/bin/env node
// bldwork-live-anim: the buildings at work on the REAL live page (web/frontier/index.html + app.mjs, native modules; not
// the walletless demo) over the screens fixture (screens/server.mjs keyless: loopback, a free port, no chain, no relay).
// The fixture's record has NO plots, as a chain world's: the hands must show on the land the map draws for the buildings
// (map/landuse.mjs) and beside the village. The viewer's village is given buildings through the server's own /h/me hook.
// Headless Chromium, MUTED (--mute-audio, and the page's own sound, music and chime set off). Exit 1 on a failed check.
//   node bldwork-live-page-check.mjs [--shots DIR] [--size 1440x900]
import { chromium } from 'playwright-core';
import { mkdirSync, writeFileSync } from 'node:fs';
import { parseArgs } from 'node:util';
import { startServer } from '../screens/server.mjs';
import * as NK from '../screens/ws07/nokey-page.mjs';
import { HOME } from '../screens/world.mjs';
import { encodeAccount, decodeAccount } from '../../permutation-server/web/sdk/frontier/codec.mjs';
import { baseProduction, BUILD_ITEMS } from '../../permutation-server/web/frontier/fland.mjs';
import { RESOURCE_ORDER } from '../../permutation-server/web/frontier/resources.mjs';
import { muted } from '../../scripts/browser/muted.mjs';

const { values: opt } = parseArgs({ options: { shots: { type: 'string' }, size: { type: 'string', default: '1440x900' } } });
const [VW, VH] = opt.size.split('x').map(Number), phone = VW < 700, TAG = `live-page-${phone ? 'phone' : 'desk'}`;
if (opt.shots) mkdirSync(opt.shots, { recursive: true });
const fixture = new Set(), checks = [], problems = [], check = (ok, what) => { checks.push({ ok: !!ok, what }); console.log(ok ? 'ok  ' : 'FAIL', what); };
const srv = await startServer({ keyless: true }), port = Number(new URL(srv.url).port), base = NK.pageBase(port);
const browser = await chromium.launch(muted(NK.launchOptions(port)));
try {
  srv.stage('holding');
  // the village's buildings, written as the chain writes them: production above its tier's base (map/board.mjs buildingsOf)
  const BUILT = [2, 2, 1, 1, 1, 1];
  srv.meWith(rec => {
    if (!rec.holdings?.length) return rec;
    const h = decodeAccount('Holding', Buffer.from(rec.holdings[0].bytes_b64, 'base64')), prod = baseProduction(h.TIER);
    BUILT.forEach((n, item) => { const b = BUILD_ITEMS[item]; prod[RESOURCE_ORDER.indexOf(b.resource)] += BigInt(n * b.perHour * 1000); });
    return { ...rec, holdings: [{ ...rec.holdings[0], bytes_b64: Buffer.from(encodeAccount('Holding', { ...h, PRODUCTION: prod })).toString('base64') }] };
  });
  async function open(query, media = 'no-preference') {
    const ctx = await browser.newContext({ viewport: { width: VW, height: VH }, deviceScaleFactor: phone ? 2 : 1, isMobile: phone, hasTouch: phone, locale: 'en-US', timezoneId: 'UTC', reducedMotion: media });
    await NK.prepare(ctx, srv.viewer, { lang: 'en' });
    await ctx.addInitScript(() => {
      try { localStorage.setItem('ps-ffx:v1', JSON.stringify({ v: 1, muted: true })); localStorage.setItem('wylls-bgm:v1', JSON.stringify({ v: 1, on: false })); localStorage.setItem('wylls-bell:v1', JSON.stringify({ v: 1, on: false })); } catch { /* none */ }
      for (const C of [globalThis.AudioContext, globalThis.webkitAudioContext].filter(Boolean)) C.prototype.resume = function () { return Promise.resolve(); };
    });
    const page = await ctx.newPage(), asked = [];
    page.on('request', r => asked.push(new URL(r.url()).pathname));
    page.on('pageerror', e => problems.push(`page error: ${e.message}`));
    // (a 404 of the fixture's own fake herald — a record this small server does not keep — is told apart by its path)
    page.on('console', m => { if (m.type() === 'error' && !/^\/h\/|^\/gw\//.test(new URL(m.location().url || base).pathname)) problems.push(`console error: ${m.text()} ${m.location().url}`); else if (m.type() === 'error') fixture.add(new URL(m.location().url).pathname); });
    await page.goto(`${base}/frontier/index.html?at=${HOME.p},${HOME.q},${HOME.tile},1.4${query}`);
    await page.waitForFunction(() => /\d/.test(document.getElementById('bell-chip')?.textContent ?? '') && document.body.dataset.stage !== 'loading' && globalThis.__wyllsMap?.art?.luBuilt, null, { timeout: 60_000 });
    await page.waitForTimeout(3500);
    return { ctx, page, asked };
  }
  const painter = '/frontier/map/bldwork.mjs';
  const seen = page => page.evaluate(() => ({ stats: globalThis.__wyllsBldWork?.stats?.() ?? null, built: globalThis.__wyllsMap.art.luBuilt, demo: !!globalThis.__wyllsDemo, lands: [...globalThis.__wyllsMap.art.luBy.values()].flatMap(e => e.list).filter(u => u.own).map(u => u.kind) }));
  const a = await open(''), s = await seen(a.page);
  console.log(JSON.stringify(s));
  check(!s.demo && a.asked.includes(painter), 'the live page (not the demo) asked for the painter on demand');
  check(s.built.some(n => n > 0) && s.stats?.workers > 0, `buildings ${JSON.stringify(s.built)}: ${s.stats?.workers} hands, ${s.stats?.carts} carts at ${JSON.stringify(s.stats?.kinds)}`);
  await a.page.waitForTimeout(1000);
  const later = await seen(a.page);
  check(later.stats.frames > s.stats.frames, `it moves: ${later.stats.frames - s.stats.frames} frames in a second, ${later.stats.ms.toFixed(3)} ms a frame`);
  if (opt.shots) { await a.page.screenshot({ path: `${opt.shots}/${TAG}.png` }); }
  await a.ctx.close();
  const r = await open('', 'reduce'), rs = await seen(r.page);
  check(rs.stats.mode === 'reduced' && rs.stats.workers > 0 && rs.stats.bits === 0, `reduced motion: still hands (${rs.stats.workers}), no bits`);
  await r.ctx.close();
  for (const q of ['&bldwork=off', '&tiles=off']) { const o = await open(q); check(!o.asked.includes(painter) && await o.page.evaluate(() => globalThis.__wyllsBldWork === undefined), `?${q.slice(1)}: the painter is never asked for`); await o.ctx.close(); }
  check(!problems.length, `no console or page error (${problems.length}) ${[...new Set(problems)].slice(0, 4).join(' | ')}`);
  if (fixture.size) console.log('note: answers the fixture herald does not have:', [...fixture].join(' '));
  if (opt.shots) writeFileSync(`${opt.shots}/${TAG}.json`, JSON.stringify({ size: opt.size, checks, problems, first: s, later }, null, 2));
} finally { await browser.close(); await srv.close(); }
process.exit(checks.every(c => c.ok) ? 0 : 1);
