#!/usr/bin/env node
// ㉔-5 識別 measuring probe (headless Chromium, playwright-core, muted): the walletless demo at the Pages host name
// (dist/ routed in the browser, as ux24-relations-probe.mjs; every other request refused and counted). It takes the
// frames the ㉔-5 done-check asks for — the six nations side by side (the nation picker), then the map and the cards
// after a real join and the world's own advance() — each in colour and in grayscale, and lists every DOM element
// whose only nation signal is a nation's fill colour (an inline background / fill in NATION_FILL with no sigil, crest
// or nation name inside it or beside it in the same row).
//
//   node ux24-marks-probe.mjs [--nation 3] [--lang en|ja] [--mobile] [--advance 32] [--shots DIR] [--dir dist]
import { chromium } from 'playwright-core';
import { mkdirSync, writeFileSync } from 'node:fs';
import { readFile, stat } from 'node:fs/promises';
import { extname, join, normalize, resolve, sep } from 'node:path';
import { parseArgs } from 'node:util';
import { TYPES } from './serve.mjs';
import { muted } from '../../scripts/browser/muted.mjs';
import { NATION_FILL, NATION_LAND } from '../../permutation-server/web/frontier/palette.mjs';

const { values: opt } = parseArgs({ options: {
  dir: { type: 'string', default: new URL('dist', import.meta.url).pathname }, origin: { type: 'string', default: 'https://r0ze998.github.io' }, prefix: { type: 'string', default: '/wylls/' },
  lang: { type: 'string', default: 'en' }, mobile: { type: 'boolean', default: false }, nation: { type: 'string', default: '3' }, advance: { type: 'string', default: '32' }, shots: { type: 'string' },
} });
const JA = opt.lang === 'ja', NATION = Number(opt.nation);
const say = (...a) => console.log(...a);
const sleep = ms => new Promise(r => setTimeout(r, ms));
if (opt.shots) mkdirSync(opt.shots, { recursive: true });
const TAG = `n${NATION}-${opt.lang}${opt.mobile ? '-phone' : '-pc'}`;
let page;
const shot = async name => {
  if (!opt.shots) return;
  await page.screenshot({ path: `${opt.shots}/marks-${TAG}-${name}.png` });
  await page.evaluate(() => { document.documentElement.style.filter = 'grayscale(1)'; });
  await sleep(200);
  await page.screenshot({ path: `${opt.shots}/marks-${TAG}-${name}-gray.png` });
  await page.evaluate(() => { document.documentElement.style.filter = ''; });
};
const o = new URL(opt.origin).origin, root = resolve(opt.dir) + sep, pre = `/${String(opt.prefix).replace(/^\/+|\/+$/g, '')}/`.replace('//', '/');
const offsite = [];
const file = async rel => { const full = normalize(join(root, rel)); return full.startsWith(root) && (await stat(full).catch(() => null))?.isFile() ? full : null; };
const route = async r => {
  const u = new URL(r.request().url());
  if (u.origin !== o) { if (!/^(?:data|blob):/.test(u.protocol)) offsite.push(u.href); return r.abort('blockedbyclient'); }
  let rel = u.pathname.startsWith(pre) ? decodeURIComponent(u.pathname.slice(pre.length)) : null;
  if (rel !== null && (rel === '' || rel.endsWith('/'))) rel += 'index.html';
  const full = rel === null ? null : await file(rel);
  if (full) return r.fulfill({ status: 200, contentType: TYPES[extname(full)] ?? 'application/octet-stream', body: await readFile(full) });
  return r.fulfill({ status: 404, contentType: 'text/plain', body: 'not found' });
};
const browser = await chromium.launch(muted({ headless: true }));
const view = opt.mobile ? { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 } : { viewport: { width: 1440, height: 900 } };
const context = await browser.newContext({ ...view, locale: JA ? 'ja-JP' : 'en-US', timezoneId: 'UTC', serviceWorkers: 'block' });
await context.route('**/*', route);
await context.addInitScript(() => {
  const iv = setInterval(() => {
    const M = globalThis.__wyllsDemo?.modules?.['map/fmap.mjs'];
    if (!M) return;
    clearInterval(iv);
    const P = M.FrontierMap.prototype, d = P.draw;
    P.draw = function (...a) { globalThis.__relMap = this; return d.apply(this, a); };
  }, 50);
});
page = await context.newPage();
const problems = [];
page.on('pageerror', e => problems.push(`page error: ${e.message}`));
page.on('console', m => { if (m.type() === 'error') problems.push(`console: ${m.text()}`); });
const world = fn => page.evaluate(async f => { const w = await globalThis.__wyllsDemo.world(); return (0, eval)(f)(w); }, String(fn));

// every DOM element painted in a nation's fill colour, and whether a non-colour signal goes with it
const colourOnly = () => page.evaluate(({ fills }) => {
  const hex = c => { const m = /rgba?\((\d+),\s*(\d+),\s*(\d+)/.exec(c); return m ? '#' + [1, 2, 3].map(i => Number(m[i]).toString(16).padStart(2, '0')).join('') : null; };
  const out = [];
  for (const el of document.querySelectorAll('body *')) {
    const b = el.getBoundingClientRect();
    if (b.width < 3 || b.height < 3 || b.bottom < 0 || b.top > innerHeight || b.right < 0 || b.left > innerWidth) continue;
    const cs = getComputedStyle(el);
    if (cs.visibility === 'hidden' || cs.display === 'none' || Number(cs.opacity) === 0) continue;
    const bg = hex(cs.backgroundColor), fl = el instanceof SVGElement ? hex(cs.fill) : null;
    const n = fills.indexOf(bg) >= 0 ? fills.indexOf(bg) % 6 : fills.indexOf(fl) >= 0 ? fills.indexOf(fl) % 6 : -1;
    if (n < 0) continue;
    const svg = el.closest('svg');
    const host = svg ?? el;
    // a sigil / crest / leader mark in the same element or the same row
    const row = host.closest('li, tr, button, [data-rel], .dg-race, .bn, header, summary, p, div') ?? host.parentElement;
    const hasMark = !!(svg && svg.querySelectorAll('path,polygon,circle').length > 1) || !!row?.querySelector('svg.crest, svg.leader, [class*="sigil"], [class*="crest"]');
    const text = (row?.textContent ?? '').replace(/\s+/g, ' ').trim().slice(0, 70);
    out.push({ n, tag: host.tagName.toLowerCase(), cls: String(host.getAttribute('class') ?? '').slice(0, 50), id: host.id || (host.closest('[id]')?.id ?? ''), w: Math.round(b.width), h: Math.round(b.height), hasMark, text });
  }
  const seen = new Map();
  for (const r of out) { const k = `${r.id}|${r.tag}.${r.cls}|${r.hasMark}`; const e = seen.get(k) ?? { ...r, nations: new Set(), count: 0 }; e.nations.add(r.n); e.count++; seen.set(k, e); }
  return [...seen.values()].map(e => ({ ...e, nations: [...e.nations].sort().join('') }));
}, { fills: [...NATION_FILL, ...NATION_LAND].map(s => s.toLowerCase()) });
const report = { tag: TAG, frames: {} };
const list = async name => { const rows = await colourOnly(); report.frames[name] = rows; say(`  [${name}] nation-coloured DOM elements:`); for (const r of rows) say(`    ${r.hasMark ? 'mark ' : 'COLOUR-ONLY?'} #${r.id} ${r.tag}.${r.cls} ×${r.count} nations ${r.nations} ${r.w}×${r.h} "${r.text}"`); };

const url = `${o}${pre}frontier/index.html${JA ? '?lang=ja' : '?lang=en'}`;
say(`㉔-5 marks probe: ${url}${opt.mobile ? ' (phone)' : ''}, nation ${NATION}`);
await page.goto(url);
await page.locator('[data-act="pick-faction"]').first().waitFor({ state: 'visible', timeout: 30_000 });
await sleep(2500);
await shot('00-picker'); await list('picker');
await page.locator('[data-act="pick-faction"]').nth(NATION).click();
await sleep(500);
await shot('00b-picked');
const go = page.locator('[data-stable="join-go"]:not([disabled])').first(); await go.waitFor({ state: 'visible', timeout: 10_000 }); await go.click();
let me = null;
for (let i = 0; i < 160 && !(me = await world(w => w.summary().me)); i++) await sleep(250);
say(`  joined nation ${me?.nation}: village ${me?.village}`);
await sleep(3000);
await shot('01-arrival'); await list('arrival');
for (let i = 0; i < Number(opt.advance); i++) { await world(w => w.advance()); await sleep(300); }
await sleep(6000);
const closeDrawer = async () => { for (let i = 0; i < 3; i++) { const b = page.locator('[data-act="drawer-close"]:visible').first(); if (await b.count()) await b.click().catch(() => {}); await sleep(200); } };
await closeDrawer(); await sleep(1200);
const mapNow = () => page.evaluate(() => {
  const m = globalThis.__relMap, a = m?.art?.liveNow, t = m?.art?.modelNow;
  const vil = (t?.tiles ?? []).filter(u => u.state === 1 && u.owner < 6 && u.site !== undefined && !u.cloud).map(u => u.owner);
  return { viewer: a?.viewer ?? null, villages: vil, pills: (a?.pills ?? []).map(x => x.tok.faction), cam: m?.cam ? { z: m.cam.z ?? m.cam.zoom ?? null } : null };
});
say(`  map: ${JSON.stringify(await mapNow())}`);
await shot('02-map'); await list('map');
// the goal card (the castles list and the race line), if it is shut open it
const gbtn = page.locator('#demo-goal-btn:visible, [data-dg-open]:visible').first();
if (!(await page.locator('#demo-goal:visible').count()) && await gbtn.count()) { await gbtn.click().catch(() => {}); await sleep(600); }
if (await page.locator('#demo-goal:visible').count()) {
  const g = page.locator('#demo-goal');
  await g.screenshot({ path: `${opt.shots}/marks-${TAG}-03-goalcard.png` }).catch(() => {});
  await page.evaluate(() => { document.documentElement.style.filter = 'grayscale(1)'; }); await sleep(200);
  await g.screenshot({ path: `${opt.shots}/marks-${TAG}-03-goalcard-gray.png` }).catch(() => {});
  await page.evaluate(() => { document.documentElement.style.filter = ''; });
  report.goalText = (await g.innerText()).replace(/\s+/g, ' ').slice(0, 900);
}
// zoomed out twice: the whole war in sight
const vp = page.viewportSize();
if (!opt.mobile) {
  await page.mouse.move(vp.width / 2, vp.height / 2);
  for (let k = 0; k < 2; k++) { for (let i = 0; i < 4; i++) { await page.mouse.wheel(0, 240); await sleep(120); } await sleep(1800); await closeDrawer(); await shot(`04-zoomout${k + 1}`); }
  say(`  map zoomed out: ${JSON.stringify(await mapNow())}`);
  for (let i = 0; i < 16; i++) { await page.mouse.wheel(0, -240); await sleep(120); }
  await sleep(1800); await closeDrawer(); await shot('05-zoomin'); await list('zoomin');
}
// the relations card
const rb = page.locator('#demo-rel-btn.placed').first();
if (await rb.count()) { await rb.click().catch(() => {}); await sleep(800); await shot('06-relcard'); await list('relcard'); await page.locator('#demo-rel-panel [data-rel-act="close"]').first().click().catch(() => {}); }
report.offsite = offsite.length; report.problems = [...new Set(problems)].slice(0, 6);
if (opt.shots) writeFileSync(`${opt.shots}/marks-${TAG}.json`, JSON.stringify(report, null, 1));
say(`  offsite ${offsite.length}, problems ${problems.length}${problems.length ? ': ' + report.problems.join(' | ') : ''}`);
await browser.close();
