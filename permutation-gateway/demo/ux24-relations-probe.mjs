#!/usr/bin/env node
// ㉔-3 関係 browser probe (headless Chromium, playwright-core): the walletless demo at the Pages host name (dist/ routed in
// the browser, as smoke-travelers.mjs; every other request refused and counted), a real join, then the world's own
// `advance()` (the test fast-forward liveworld.mjs exposes) past the first rival wave, so the map has all four relations:
// your village, an ally (your nation's other village or host), hostile villages and hosts, neutral camps and travelers.
//
//   node ux24-relations-probe.mjs [--nation 3] [--lang en|ja] [--mobile] [--advance 32] [--shots DIR] [--dir dist]
//
// Checks: the Relations button stands on free map; its card names your nation, your village(s), the pacts (none in this
// world), every nation with no pact as hostile (the ones fighting you now first), the camps and the travelers; every
// village the card names is a village tile the map drew (map.art.modelNow) whose owner's relation (map/relation.mjs, the
// map's own viewer and province bits) is the card's section; the map drew at least one ally or hostile mark; nothing
// says "AI" or "season"; a reload keeps the save (same world id) and the same village; no request left the host, no
// console / page / HTTP error. Screenshots (with --shots): map and card, in colour and in grayscale.
import { chromium } from 'playwright-core';
import { mkdirSync } from 'node:fs';
import { readFile, stat } from 'node:fs/promises';
import { extname, join, normalize, resolve, sep } from 'node:path';
import { parseArgs } from 'node:util';
import { TYPES } from './serve.mjs';
import { muted } from '../../scripts/browser/muted.mjs';

const { values: opt } = parseArgs({ options: {
  dir: { type: 'string', default: new URL('dist', import.meta.url).pathname }, origin: { type: 'string', default: 'https://r0ze998.github.io' }, prefix: { type: 'string', default: '/wylls/' },
  lang: { type: 'string', default: 'en' }, mobile: { type: 'boolean', default: false }, nation: { type: 'string', default: '3' }, advance: { type: 'string', default: '32' }, shots: { type: 'string' },
} });
const JA = opt.lang === 'ja', NATION = Number(opt.nation);
const say = (...a) => console.log(...a);
const sleep = ms => new Promise(r => setTimeout(r, ms));
const fails = [];
const check = (ok, what) => { say(`${ok ? 'ok  ' : 'FAIL'} ${what}`); if (!ok) fails.push(what); };
if (opt.shots) mkdirSync(opt.shots, { recursive: true });
const TAG = `n${NATION}-${opt.lang}${opt.mobile ? '-phone' : ''}`;
let page;
const shot = async name => {
  if (!opt.shots) return;
  await page.screenshot({ path: `${opt.shots}/rel-${TAG}-${name}.png` });
  // the same frame in grayscale (WCAG 2.2 1.4.1: the relation must still read without colour)
  await page.evaluate(() => { document.documentElement.style.filter = 'grayscale(1)'; });
  await sleep(150);
  await page.screenshot({ path: `${opt.shots}/rel-${TAG}-${name}-gray.png` });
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
// the page's map instance and every relation badge it paints (map/relation.mjs is bundled: the bundle's own copy is
// reached through the map's draw, as the demo overlays do)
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
page.on('response', r => { if (r.status() >= 400) problems.push(`HTTP ${r.status()} ${r.url()}`); });
const world = fn => page.evaluate(async f => { const w = await globalThis.__wyllsDemo.world(); return (0, eval)(f)(w); }, String(fn));
const click = async sel => { const l = page.locator(sel).first(); await l.waitFor({ state: 'visible', timeout: 10_000 }); await l.click(); };

const url = `${o}${pre}frontier/index.html${JA ? '?lang=ja' : '?lang=en'}`;
say(`㉔-3 relations probe: ${url}${opt.mobile ? ' (phone)' : ''}, nation ${NATION}`);
await page.goto(url);
await page.locator('[data-act="pick-faction"]').first().waitFor({ state: 'visible', timeout: 30_000 });
// before joining: the card has no sides yet
await page.locator('#demo-rel-btn.placed').waitFor({ timeout: 15_000 }).catch(() => {});
if (await page.locator('#demo-rel-btn.placed').count()) {
  await click('#demo-rel-btn');
  check((await page.locator('#demo-rel-panel [data-rel="nojoin"]').count()) === 1, 'before joining the card says to pick a nation (no sides)');
  await click('#demo-rel-panel [data-rel-act="close"]');
} else check(true, 'before joining the Relations button has no free place on this screen (the nation picker covers the map)');

await page.locator('[data-act="pick-faction"]').nth(NATION).click();
await click('[data-stable="join-go"]:not([disabled])');
let me = null;
for (let i = 0; i < 160 && !(me = await world(w => w.summary().me)); i++) await sleep(250);
check(!!me && me.nation === NATION, `joined nation ${NATION}: a village at ${me?.village}`);
await sleep(3000);
for (let i = 0; i < Number(opt.advance); i++) { await world(w => w.advance()); await sleep(300); }
await sleep(6000);
// the right drawer (the village card) shut, so the map is seen
for (let i = 0; i < 3; i++) { const b = page.locator('[data-act="drawer-close"]:visible').first(); if (await b.count()) await b.click().catch(() => {}); await sleep(200); }
await sleep(1200);

const mapNow = () => page.evaluate(() => {
  const m = globalThis.__relMap, a = m?.art?.liveNow, t = m?.art?.modelNow;
  const vil = (t?.tiles ?? []).filter(u => u.state === 1 && u.owner < 6 && u.site !== undefined && !u.cloud && (u.lv === undefined || u.lv >= 2)).map(u => ({ owner: u.owner, hero: !!u.hero, p: u.p, pq: u.pq, site: u.site, rel: String(u.rel ?? 0) }));
  return { viewer: a?.viewer ?? null, villages: vil, pills: (a?.pills ?? []).map(x => ({ f: x.tok.faction, own: !!x.tok.own, p: x.tok.p, q: x.tok.q })), war: [...(t?.war ?? [])] };
});
const M = await mapNow();
check(M.viewer === NATION, `the map's viewer is your nation (${M.viewer})`);
const relOf = (f, rel, hero) => (hero ? 'own' : f === M.viewer ? 'ally' : ((BigInt(rel) >> BigInt((M.viewer % 8) * 8 + (f % 8))) & 1n) === 1n ? 'ally' : 'hostile');
const drawn = M.villages.map(v => relOf(v.owner, v.rel, v.hero)).concat(M.pills.map(p => (p.own ? 'own' : p.f === M.viewer ? 'ally' : 'hostile')));
say(`    map: villages ${M.villages.map(v => `${v.owner}${v.hero ? '*' : ''}`).join(' ')}; pills ${M.pills.map(p => `${p.f}${p.own ? '*' : ''}`).join(' ')}; war ${M.war.join(' ')}`);
check(drawn.includes('own'), 'the map shows your own village');
check(drawn.includes('hostile'), 'the map shows a hostile village or host (crossed swords)');
say(`    (ally on the map: ${drawn.includes('ally') ? 'yes' : 'none in sight for this nation'})`);
await shot('01-map');

// the card
await click('#demo-rel-btn.placed');
await page.locator('#demo-rel-panel:not([hidden]) .rel-body').waitFor({ timeout: 5_000 });
await sleep(400);
const card = await page.evaluate(() => {
  const P = document.getElementById('demo-rel-panel');
  const rows = [...P.querySelectorAll('[data-rel]')].map(r => ({ rel: r.dataset.rel, nation: r.dataset.nation ?? null, fighting: r.dataset.fighting === '1', text: r.textContent.replace(/\s+/g, ' ').trim(), mark: r.querySelector('svg.rel-mark')?.getAttribute('class') ?? null }));
  const b = P.getBoundingClientRect();
  return { rows, text: P.innerText, box: { l: b.left, t: b.top, r: b.right, b: b.bottom }, vw: innerWidth, vh: innerHeight };
});
say(`    card: ${card.text.replace(/\s+/g, ' ').slice(0, 400)}`);
check(card.box.l >= 0 && card.box.r <= card.vw + 1 && card.box.t >= 0 && card.box.b <= card.vh + 1, `the card is on screen (${Math.round(card.box.l)},${Math.round(card.box.t)}–${Math.round(card.box.r)},${Math.round(card.box.b)})`);
check(card.rows.filter(r => r.rel !== 'nojoin' && r.rel !== 'nopacts').every(r => r.mark), 'every row of the card has its relation mark');
const wars = card.rows.filter(r => r.rel === 'war');
check(wars.length === 5 && wars.every(r => /rel-hostile/.test(r.mark)), `five nations with no pact are listed hostile (${wars.map(r => r.nation).join(',')})`);
check(!card.rows.some(r => r.rel === 'pact'), 'no pact listed (this world has none: every relation bit is 0)');
// "fighting you now" = the map's own war set pairs that nation with yours
const fightingMap = new Set(M.war.map(k => k.split(':')[1].split('-').map(Number)).filter(([a, b]) => a === NATION || b === NATION).map(([a, b]) => (a === NATION ? b : a)));
check([...fightingMap].every(f => wars.find(r => Number(r.nation) === f)?.fighting) && wars.every(r => !r.fighting || fightingMap.has(Number(r.nation))), `"fighting you now" is the map's war set (${[...fightingMap].join(',') || 'none'})`);
const firstQuiet = wars.findIndex(r => !r.fighting), lastFight = wars.map(r => r.fighting).lastIndexOf(true);
check(lastFight < firstQuiet || firstQuiet < 0, 'the nations fighting you now come first');
// every village the card names is a village the map drew, in the card's section
const nameRows = { own: card.rows.find(r => r.rel === 'own')?.text ?? '', mates: card.rows.find(r => r.rel === 'mates')?.text ?? '' };
const ownCount = M.villages.filter(v => v.hero).length, mateCount = M.villages.filter(v => !v.hero && v.owner === NATION).length;
check(ownCount >= 1 && !/none in sight|見えていません/.test(nameRows.own), `the card names your village(s) (${ownCount} on the map)`);
check(mateCount === 0 ? /none in sight|見えていません/.test(nameRows.mates) : !/none in sight|見えていません/.test(nameRows.mates), `your nation's other villages: ${mateCount} on the map, the card agrees`);
for (const r of wars) {
  const n = M.villages.filter(v => v.owner === Number(r.nation) && !v.hero).length;
  check(n === 0 ? /none of their villages|まだその国の村は見えていません/.test(r.text) : !/none of their villages|まだその国の村は見えていません/.test(r.text), `nation ${r.nation}: ${n} village(s) on the map, the card agrees`);
}
check(card.rows.some(r => r.rel === 'camps' && /rel-neutral/.test(r.mark)) && card.rows.some(r => r.rel === 'travelers' && /rel-neutral/.test(r.mark)), 'camps and travelers are listed neutral');
check(!/\bAI\b|season|シーズン/i.test(card.text), 'the card never says "AI" or "season"');
if (!JA) check(!/[぀-ヿ一-鿿]/.test(card.text), 'no Japanese left in the English card');
await shot('02-card');
await page.locator('#demo-rel-panel details.rel-key summary').click();
await sleep(1500);
check(await page.locator('#demo-rel-panel details.rel-key').evaluate(d => d.open), 'the key of the four marks opens (and stays open across the card\u2019s refresh)');
await page.locator('#demo-rel-panel details.rel-key').evaluate(d => d.scrollIntoView({ block: 'end' }));
await sleep(300);
await shot('03-key');
await click('#demo-rel-panel [data-rel-act="close"]');
check(await page.locator('#demo-rel-panel').isHidden(), 'Close puts the card away');

// a reload keeps the save and the same village (nothing of the card is saved)
const before = await page.evaluate(() => { try { return JSON.parse(localStorage.getItem(globalThis.__wyllsDemo?.save?.().key ?? 'wylls-demo-save'))?.world ?? null; } catch { return null; } });
check(typeof before === 'string' && before.length > 0, `a save is kept (world ${before})`);
await page.reload();
let me2 = null;
for (let i = 0; i < 200 && !(me2 = await world(w => w.summary().me).catch(() => null)); i++) await sleep(250);
const after = await page.evaluate(() => { try { return JSON.parse(localStorage.getItem(globalThis.__wyllsDemo?.save?.().key ?? 'wylls-demo-save'))?.world ?? null; } catch { return null; } });
check(after === before, `after a reload the save is the same world (${after})`);
check(!!me2 && String(me2.village) === String(me.village), `after a reload the same village (${me2?.village})`);

check(offsite.length === 0, `no request left the host (${offsite.length})`);
check(problems.length === 0, `no console / page / HTTP errors${problems.length ? `: ${[...new Set(problems)].slice(0, 4).join(' | ')}` : ''}`);
await browser.close();
say(fails.length ? `FAILED ${fails.length}` : 'all ok');
process.exit(fails.length ? 1 : 0);
