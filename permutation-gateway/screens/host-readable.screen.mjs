// The hosts screen is readable (p3-host-phone-readability, 2026-12-25): the real game page on the fixture server
// (server.mjs: a FIXTURE herald, no chain; ws07/nokey-page.mjs: no key). Every state of screens/host.mjs is put in the
// page's own store and drawn by the page's own screen. Measured in the browser at 390 x 844 (the sheet half open and
// full) and 1440 x 900, in both languages: nothing is cut, runs out of its box or lies over other words, every key is
// large enough, and every line and key can be brought clear of the bars around it. Muted; nothing is sent.
//   PORT=<port> (default: any free one)   SHOTS=<directory>   CSS_FILE=<uplift.css to try instead>
import { describe, test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { chromium } from 'playwright-core';
import { startServer } from './server.mjs';
import * as NK from './ws07/nokey-page.mjs';
import { muted } from '../../scripts/browser/muted.mjs';

const SHOTS = process.env.SHOTS ?? null;
let srv, browser, port;
before(async () => {
  srv = await startServer({ port: Number(process.env.PORT ?? 0), keyless: true }); srv.stage('holding'); port = Number(new URL(srv.url).port);
  browser = await chromium.launch(muted(NK.launchOptions(port))); if (SHOTS) await mkdir(SHOTS, { recursive: true });
});
after(async () => { await browser?.close(); await srv?.close(); });

function quiet() {
  try { localStorage.setItem('ps-ffx:v1', JSON.stringify({ v: 1, muted: true })); localStorage.setItem('wylls-bgm:v1', JSON.stringify({ v: 1, on: false })); localStorage.setItem('wylls-bell:v1', JSON.stringify({ v: 1, on: false })); } catch { /* none */ }
  for (const C of [globalThis.AudioContext, globalThis.webkitAudioContext].filter(Boolean)) C.prototype.resume = () => Promise.resolve();
}

/** state → what must be on the screen in it (a selector of the page's own markup), so that no state is measured in name only. */
const STATES = {
  fixture: '.host-card[data-unit="6"]', hosts: '.host-card .host-ways [data-act="host-return"]', behind: '[data-host-wait="province"] [data-act="nudge"]', captured: '.host-card > .blocked',
  'plan-new': '[data-host-plan="new"]', 'plan-sending': '[data-host-plan="sending"]', 'plan-waiting': '[data-host-plan="waiting"]', 'plan-tried': '[data-host-plan="tried"]',
  others: '.hosts-others li:nth-child(3) [data-act="hosts-village"]', unread: '.hosts-unread li:nth-child(5)', unknown: '[data-hosts="unknown"]', away: '.hosts-away li:nth-child(3)', wide: '[data-host-wide]',
  'none-unread-home': '[data-act="reload"]', 'none-wide-over': '[data-act="tab"][data-tab="marches"]', 'none-marching': '.btn.primary[data-tab="marches"]',
  'none-reserve': '[data-hosts="home"]', none: '.btn.primary[data-tab="holding"]', 'none-unread': 'p[data-hosts="unread"]', 'none-unknown': 'p[data-hosts="unknown"]',
};
/** Put one state in the page's store, in the shapes the controller writes, and draw it. */
async function put(state) {
  const { FS, activeHolding, invalidate } = await import('/frontier/fstate.mjs');
  const keep = globalThis.__keep ??= { holdings: FS.holdings, provinces: new Map(FS.provinces), marches: FS.marches, hostPlaces: FS.hostPlaces };
  FS.holdings = keep.holdings; FS.marches = keep.marches; FS.compose = null; FS.provinces = new Map(keep.provinces); FS.hostPlaces = { ...keep.hostPlaces, ctx: FS.contextSeq, places: [] };
  const h = activeHolding(FS), key = `${h.p},${h.q}`, home = keep.provinces.get(key), bell = FS.nowBell;
  const mine = home.province.entries.filter(e => e.state >= 1 && e.state <= 3 && (BigInt(e.id) >> 32n) === (BigInt(keep.first ??= home.province.entries.find(e => e.unit === 6 && e.troops === 100000).id) >> 32n));
  const own = new Set(mine), rest = home.province.entries.filter(e => !own.has(e)), stand = mine.find(e => e.unit === 0 && e.state === 1), base = BigInt(stand.id) + 100n;
  const set = (p, entries, more = {}) => { const k = `${p.p},${p.q}`, env = FS.provinces.get(k); FS.provinces.set(k, { ...env, province: { ...env.province, entries, ...more } }); };
  const host = (n, o) => ({ ...stand, id: base + BigInt(n), ...o });
  const fake = (p, q, site, tier) => ({ ...h, p, q, site, tier });
  const march = (n, dest, arrive) => ({ ...keep.marches[0], transit: { ...keep.marches[0].transit, hostId: base + BigInt(n), arriveBell: arrive }, dest });
  const none = () => { set(h, rest); FS.marches = []; FS.holdings = keep.holdings.map(x => ({ ...x, reserve: x.reserve.map(() => 0) })); };
  const away = [...FS.provinces.values()].map(e => e.province).find(p => `${p.p},${p.q}` !== key);
  if (state === 'hosts') {
    set(h, [...rest, ...mine, host(1, { unit: 1, troops: 29999000, readyBell: 1234 }), host(2, { unit: 2, troops: 12345000, state: 2, fromBell: bell + 1 }), host(3, { unit: 3, staminaValue: 3, staminaBell: bell }),
      host(4, { unit: 4, pendOp: 5 }), host(5, { unit: 5, troops: 29999000, pendOp: 6 }), host(6, { unit: 6, staminaValue: 3, staminaBell: bell })]);
    set(away, [...away.entries, host(7, { unit: 1, troops: 29999000 })]);
  }
  if (state === 'behind') set(h, home.province.entries, { resolvedNext: bell - 5 });
  if (state === 'captured') set(h, home.province.entries, { siteMirror: home.province.siteMirror.map((m, i) => (i === h.site ? { ...m, state: 1, gen: (h.gen + 1) & 255 } : m)) });
  if (state.startsWith('plan-')) FS.compose = { holding: { p: h.p, q: h.q, site: h.site, gen: h.gen }, host: { ...stand }, origin: { p: h.p, q: h.q }, route: [], ...{ 'plan-new': {}, 'plan-sending': { sending: true }, 'plan-waiting': { pending: { bell } }, 'plan-tried': { step: null } }[state] };
  if (state === 'others') FS.holdings = [...keep.holdings, fake(h.p, h.q, 1, 3), fake(3, -2, 6, 2), fake(-4, 1, 9, 3)];
  if (state === 'unread' || state === 'none-unread') {
    const st = [['failed', 'HeraldUnreachable'], ['missing'], ['waiting'], ['loading'], [null]];
    FS.hostPlaces.places = st.map((_, i) => ({ p: 5 + i, q: -3 })); FS.provinceReads ??= new Map(); st.forEach(([s, code], i) => { if (s) FS.provinceReads.set(`${5 + i},-3`, { state: s, code: code ?? null }); });
  }
  if (state === 'unknown') FS.hostPlaces = null;
  if (state === 'away') FS.marches = [march(20, { p: away.p, q: away.q, tile: 7 }, bell + 3), march(21, null, bell + 1), march(22, { p: away.p, q: away.q }, bell - 1)];
  const xp = (n, stage, fate) => ({ ...march(n, null, bell + 9), expedition: { stage, fate, dest: { p: -12, q: 23 }, troopsAfter: 1234000 } });
  if (state === 'wide') FS.marches = [xp(23, 'settled', 'stays'), xp(24, 'away', null)];
  if (state === 'none-unread-home') { none(); FS.provinces.delete(key); }
  if (state === 'none-wide-over') { none(); FS.marches = [xp(23, 'settled', 'lost')]; }
  if (state === 'none-marching') { none(); FS.marches = keep.marches; }
  if (state === 'none-reserve') { none(); FS.holdings = keep.holdings; }
  if (state === 'none' || state === 'none-unread' || state === 'none-unknown') { none(); set(h, rest, { siteMirror: home.province.siteMirror.map((m, i) => (i === h.site ? { ...m, garrison: 0 } : m)) }); }
  if (state === 'none-unknown') FS.hostPlaces = null;
  FS.tab = 'hosts'; invalidate('panel');
  await new Promise(ok => requestAnimationFrame(() => requestAnimationFrame(ok)));
}
/** What is wrong with the hosts screen as drawn: keys under `min` px; words broken over two lines and pictures alone on a line apart. */
function measure(min) {
  const title = document.getElementById('hosts-title'), sec = title.closest('section'), box = sec.closest('#panel-body') ?? sec.parentElement, B = box.getBoundingClientRect(), out = [];
  const roots = [sec, ...box.querySelectorAll('.hosts-of, .hosts-unread, .hosts-others, p[data-hosts="unknown"]')].filter((e, i, a) => a.indexOf(e) === i && (e === sec || !sec.contains(e)));
  const all = sel => roots.flatMap(r => [...(r.matches(sel) ? [r] : []), ...r.querySelectorAll(sel)]), say = s => s.replace(/\s+/g, ' ').trim().slice(0, 50), hid = e => !!e.closest('.visually-hidden');
  const nodes = []; for (const r of roots) { const w = document.createTreeWalker(r, NodeFilter.SHOW_TEXT); for (let n; (n = w.nextNode());) if (n.data.trim() && !hid(n.parentElement)) nodes.push(n); }
  const rects = (n, a, b) => { const g = document.createRange(); if (a === undefined) g.selectNodeContents(n); else { g.setStart(n, a); g.setEnd(n, b); } return [...g.getClientRects()].filter(r => r.width > 1); };
  if (box.scrollWidth > box.clientWidth + 1) out.push(`scrolls sideways: ${box.scrollWidth} > ${box.clientWidth}`);
  if (document.documentElement.scrollWidth > innerWidth) out.push('the page is wider than the screen');
  const words = nodes.flatMap(n => rects(n).map(r => [r, n]));
  for (const [r, n] of words) if (r.left < B.left - .5 || r.right > B.right + .5) out.push(`out of the box: ${say(n.data)}`);
  words.forEach(([a, n], i) => { for (const [b, m] of words.slice(i + 1)) if (n !== m && Math.min(a.right, b.right) - Math.max(a.left, b.left) > 1 && Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 6) out.push(`words over words: ${say(n.data)} / ${say(m.data)}`); });
  for (const e of all('*')) if (!hid(e) && e.clientWidth && e.scrollWidth > e.clientWidth + 1 && getComputedStyle(e).overflowX !== 'visible') out.push(`cut: ${say(e.textContent)}`);
  const keys = all('button').filter(k => k.getBoundingClientRect().width), pics = all('img, li > .ic');
  for (const k of [...keys, ...pics]) {
    const r = k.getBoundingClientRect(), on = b => Math.min(r.right, b.right) - Math.max(r.left, b.left) > 1 && Math.min(r.bottom, b.bottom) - Math.max(r.top, b.top) > 2, name = say(k.textContent) || k.nodeName;
    if (keys.includes(k) && (r.width < min - .5 || r.height < min - .5)) out.push(`a key of ${r.width | 0} x ${r.height | 0}: ${name}`);
    for (const [b, n] of words) if (!k.contains(n.parentElement) && on(b)) out.push(`${name} over words: ${say(n.data)}`);
    for (const o of keys) if (o !== k && on(o.getBoundingClientRect())) out.push(`${name} over a key: ${say(o.textContent)}`);
  }
  // a row's picture stands beside the row's name, not alone on the line above it
  const alone = all('li > .ic').flatMap(ic => { const i = ic.getBoundingClientRect(), s = ic.parentElement.querySelector('strong')?.getClientRects()[0]; return s && s.top >= i.bottom - 1 ? [`${say(ic.parentElement.querySelector('strong').textContent)}: picture ${Math.round(s.top - i.top)} px above`] : []; });
  // (the segmenter reads 「軍勢が|いない」 as 「がい|ない」: a line may end after that が)
  const seg = new Intl.Segmenter(document.documentElement.lang, { granularity: 'word' }), broken = [];
  for (const n of nodes) for (const s of seg.segment(n.data)) if (s.isWordLike && s.segment.length > 1 && !(s.segment === 'がい' && n.data[s.index + 2] === 'な') && new Set(rects(n, s.index, s.index + s.segment.length).map(r => Math.round(r.top / 6))).size > 1) broken.push(`${s.segment} in ${say(n.data)}`);
  // (a host's whole card can be taller than the half-open sheet: its own lines and keys are looked at instead)
  for (const e of all('p, li:not(.host-card), button').filter(x => x.getBoundingClientRect().width)) {
    e.scrollIntoView({ block: 'center' });
    const q = e.getBoundingClientRect();
    for (const y of [q.top + 3, (q.top + q.bottom) / 2, q.bottom - 3]) { const at = document.elementFromPoint((q.left + q.right) / 2, y); if (!e.contains(at) && !at?.contains(e)) out.push(`under ${at?.id || at?.className || at?.tagName}: ${say(e.textContent)}`); }
  }
  box.scrollTop = 0;
  return { out: [...new Set(out)], broken: [...new Set(broken)], alone, keys: keys.map(k => { const r = k.getBoundingClientRect(); return [say(k.textContent), Math.round(r.width), Math.round(r.height)]; }), text: roots.map(r => r.innerText).join('\n') };
}

describe('the hosts screen', { concurrency: 4 }, () => { for (const [name, width, height, min] of [['phone', 390, 844, 44], ['desktop', 1440, 900, 24]]) for (const lang of ['ja', 'en']) {
  test(`${name}, ${lang}: every state of the hosts screen can be read, every key pressed`, async t => {
    const phone = min === 44, ctx = await browser.newContext({ viewport: { width, height }, ...(phone ? { isMobile: true, hasTouch: true, deviceScaleFactor: 2 } : {}), locale: lang === 'ja' ? 'ja-JP' : 'en-US', reducedMotion: 'reduce' });
    try {
      await NK.prepare(ctx, srv.viewer, { lang }); await ctx.addInitScript(quiet);
      const page = await ctx.newPage(), errors = [], found = [], broken = [], alone = [], log = {}; page.on('pageerror', e => errors.push(String(e)));
      if (process.env.CSS_FILE) await page.route('**/frontier/uplift.css*', async r => r.fulfill({ contentType: 'text/css', body: await readFile(process.env.CSS_FILE) }));
      await page.goto(`${NK.pageBase(port)}/frontier/index.html`);
      await page.waitForFunction(() => /\d/.test(document.getElementById('bell-chip')?.textContent ?? '') && document.body.dataset.stage !== 'loading', null, { timeout: 60_000 });
      await page.waitForTimeout(1500);
      await page.locator('[data-tab="hosts"]:visible').first().click();
      await page.locator('#hosts-title').waitFor({ state: 'attached', timeout: 20_000 });
      const h = page.locator('[data-sheet-handle]');
      for (const full of [false, true]) {
        if (full) { if (!await h.isVisible()) break; for (let i = 0; i < 3 && (await page.locator('#panel').getAttribute('data-sheet')) !== 'full'; i++) await h.click(); await page.waitForTimeout(500); }
        for (const [state, sign] of Object.entries(STATES)) {
          // (the page reads its records again on its own time and may draw them over the state: put again until it stands)
          let m = null;
          for (let i = 0; i < 5 && !m; i++) { await page.evaluate(put, state); if (await page.locator(`#panel ${sign}`).count()) m = await page.evaluate(measure, min); if (m && !await page.locator(`#panel ${sign}`).count()) m = null; }
          const at = full ? `${state}-full` : state;
          assert.ok(m, `${at}: ${sign} is not on the screen`);
          log[at] = m; found.push(...m.out.map(x => `${at}: ${x}`)); broken.push(...m.broken.map(x => `${at}: ${x}`)); alone.push(...m.alone.map(x => `${at}: ${x}`));
          if (SHOTS) { await page.waitForTimeout(150); await page.screenshot({ path: `${SHOTS}/${name}-${lang}-${at}.png` }); if (state === 'others') { await page.evaluate(() => document.querySelector('.hosts-others')?.scrollIntoView({ block: 'center' })); await page.screenshot({ path: `${SHOTS}/${name}-${lang}-${at}-list.png` }); } }
        }
      }
      if (SHOTS) await writeFile(`${SHOTS}/${name}-${lang}.json`, JSON.stringify({ found, broken, alone, log }, null, 1));
      assert.deepEqual(found, []);
      assert.deepEqual(alone, []);
      assert.deepEqual(broken, []);
      assert.deepEqual(errors, []);
      await NK.assertKeyless(ctx, assert);
    } finally { await ctx.close(); }
  });
} });
