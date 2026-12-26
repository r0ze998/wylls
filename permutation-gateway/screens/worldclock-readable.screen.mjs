// The world clock's lines are readable (p3-worldclock-phone-readability, 2026-12-25). hud/worldclock.mjs says whether the
// world goes on and which war period is in force, in a short list under the nation choice (screens/join.mjs) — the only
// place it is drawn, and only once a source is registered: no page registers one today, so this check does. The real game
// page on the fixture server (server.mjs: a FIXTURE herald, no chain; ws07/nokey-page.mjs: no key), at 390 x 844 and
// 1440 x 900 in both languages: the lines are whole, over nothing and under nothing, inside the plate at its full width,
// 4.5 : 1 against it, no word or figure broken over two lines; and the banners above can still be reached. Muted; nothing is sent.
//   PORT=<port> (default: any free one)   SHOTS=<directory>
import { describe, test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import { chromium } from 'playwright-core';
import { startServer } from './server.mjs';
import * as NK from './ws07/nokey-page.mjs';
import { muted } from '../../scripts/browser/muted.mjs';

const SHOTS = process.env.SHOTS ?? null;
let srv, browser, port;
before(async () => {
  srv = await startServer({ port: Number(process.env.PORT ?? 0), keyless: true }); srv.stage('none'); port = Number(new URL(srv.url).port);
  browser = await chromium.launch(muted(NK.launchOptions(port))); if (SHOTS) await mkdir(SHOTS, { recursive: true });
});
after(async () => { await browser?.close(); await srv?.close(); });

function quiet() {
  try { localStorage.setItem('ps-ffx:v1', JSON.stringify({ v: 1, muted: true })); localStorage.setItem('wylls-bgm:v1', JSON.stringify({ v: 1, on: false })); localStorage.setItem('wylls-bell:v1', JSON.stringify({ v: 1, on: false })); } catch { /* none */ }
  for (const C of [globalThis.AudioContext, globalThis.webkitAudioContext].filter(Boolean)) C.prototype.resume = () => Promise.resolve();
}

/** What the sources say → how many lines stand. */
const WORLDS = {
  none: [{}, 0],
  goes: [{ continuity: { continuous: true } }, 1],
  period: [{ warPeriod: { fromBell: 2017, toBell: 3024 } }, 1],
  both: [{ continuity: { continuous: true }, warPeriod: { fromBell: 1_002_017, toBell: 1_003_024, tally: { ja: '州を保持したターン数の合計', en: 'turns each province was held, added up' } } }, 2],
};
/** The states of the nation choice, and what only that state shows: it stood while it was measured. */
const SHOWS = { choose: '.nc-item.nc-def:not([data-n])', picked: '.nc-item.nc-def[data-n="3"]', closed: '.nc-early', 'no-app': '.wallet-get', guest: '.nc-guest', demo: '.nc-deadline' };
const SCREENS = Object.keys(SHOWS);

/** One state of the nation choice, with the sources registered in the page's own module. */
async function put([screen, said]) {
  const { FS, invalidate } = await import('/frontier/fstate.mjs'), WC = await import('/frontier/hud/worldclock.mjs');
  const keep = globalThis.__keep ??= Object.fromEntries(['wallet', 'walletList', 'season', 'joinDraft', 'arrival', 'devnetPlay', 'sponsor', 'sample', 'citizen'].map(k => [k, FS[k]]));
  Object.assign(FS, keep);
  for (const off of globalThis.__off ?? []) off();
  const own = v => (v?.tally ? { ...v, tally: v.tally[document.documentElement.lang] } : v);
  globalThis.__off = Object.entries(said).map(([k, v]) => WC.registerWorldSource(k, () => own(v)));
  FS.joinDraft = screen === 'choose' ? null : { ...(FS.joinDraft ?? {}), faction: 3 };
  if (screen === 'closed') FS.season = { ...FS.season, joinCloseBell: 5 };
  if (screen === 'no-app') { FS.wallet = null; FS.walletList = []; }
  if (screen === 'guest') { FS.wallet = null; FS.walletList = []; FS.arrival = { from: 'demo', nation: 3 }; FS.devnetPlay = { sponsoredVillage: true }; FS.sponsor = { open: true }; }
  if (screen === 'demo') FS.sample = { demo: { war: false, crypto: 'ok', save: { on: true, restore: null } } };
  FS.tab = 'map'; FS.joinShut = false; invalidate('panel');
  await new Promise(ok => requestAnimationFrame(() => requestAnimationFrame(ok)));
}

/** What is wrong with the lines as drawn. */
function measure() {
  const plate = document.querySelector('#panel-body .nation-confirm'), list = plate?.querySelector('.ws07-world'), say = s => s.replace(/\s+/g, ' ').trim().slice(0, 60), out = [];
  if (!plate) return null;
  if (document.documentElement.scrollWidth > innerWidth) out.push('the page is wider than the screen');
  // how far the plate, held to the sheet's foot on a phone, lies over the lowest banner before anything is scrolled
  document.getElementById('panel-body').scrollTop = 0;
  const over = Math.max(0, ...[...document.querySelectorAll('#panel-body .banner-pick')].map(b => b.getBoundingClientRect().bottom - plate.getBoundingClientRect().top));
  if (!list) return { out, lines: 0, over, plate: plate.getBoundingClientRect().height, text: '' };
  const rects = (n, a = 0, b = n.data.length) => { const g = document.createRange(); g.setStart(n, a); g.setEnd(n, b); return [...g.getClientRects()].filter(r => r.width > 1); };
  const words = root => { const all = [], w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT); for (let n; (n = w.nextNode());) if (n.data.trim() && !n.parentElement.closest('.visually-hidden') && n.parentElement.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true })) all.push(n); return all; };
  const mine = words(list), P = plate.getBoundingClientRect(), cs = getComputedStyle(plate), left = P.left + parseFloat(cs.paddingLeft), right = P.right - parseFloat(cs.paddingRight), L = list.getBoundingClientRect();
  if (Math.abs(L.left - left) > 1.5 || Math.abs(L.right - right) > 1.5) out.push(`not the plate's width: ${Math.round(L.left)}-${Math.round(L.right)} in ${Math.round(left)}-${Math.round(right)}`);
  // its words begin where the plate's other lines begin
  for (const n of mine) { const x = Math.min(...rects(n).map(r => r.left)); if (x - left > 24) out.push(`set in by ${Math.round(x - left)} px: ${say(n.data)}`); }
  for (const n of mine) for (const r of rects(n)) {
    if (r.left < left - 1 || r.right > right + 1 || r.top < P.top || r.bottom > P.bottom) out.push(`out of the plate: ${say(n.data)}`);
    for (const m of words(plate)) if (m !== n) for (const q of rects(m)) if (Math.min(r.right, q.right) - Math.max(r.left, q.left) > 1 && Math.min(r.bottom, q.bottom) - Math.max(r.top, q.top) > 4) out.push(`words over words: ${say(n.data)} / ${say(m.data)}`);
  }
  const rows = (n, a, b) => new Set(rects(n, a, b).map(r => Math.round(r.top / 6))).size;
  for (const n of mine) {
    for (const s of new Intl.Segmenter(document.documentElement.lang, { granularity: 'word' }).segment(n.data)) if (s.isWordLike && s.segment.length > 1 && rows(n, s.index, s.index + s.segment.length) > 1) out.push(`broken: ${s.segment} in ${say(n.data)}`);
    for (const f of n.data.matchAll(/\d[\d,]*/g)) if (rows(n, f.index, f.index + f[0].length) > 1) out.push(`a figure on two lines: ${f[0]}`);
    if (parseFloat(getComputedStyle(n.parentElement).fontSize) < 12) out.push(`small print: ${getComputedStyle(n.parentElement).fontSize}`);
  }
  // against the plate's own ground (a gradient counts by its worst stop)
  const rgba = s => { const [r, g, b, a = 1] = s.match(/[\d.]+/g).map(Number); return [r, g, b, a]; }, lum = c => { const f = v => { v /= 255; return v <= .03928 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4; }; return .2126 * f(c[0]) + .7152 * f(c[1]) + .0722 * f(c[2]); };
  const solid = rgba(cs.backgroundColor), ground = solid[3] > .99 ? [solid] : [...cs.backgroundImage.matchAll(/rgba?\([^)]+\)/g)].map(m => rgba(m[0])).filter(c => c[3] > .8);
  if (!ground.length) out.push('no ground under the lines');
  let least = 99;
  for (const n of mine) { const f = lum(rgba(getComputedStyle(n.parentElement).color)); for (const g of ground.map(lum)) least = Math.min(least, (Math.max(f, g) + .05) / (Math.min(f, g) + .05)); }
  if (least < 4.5) out.push(`faint: ${least.toFixed(1)}`);
  // each line can be brought on top, and so can every banner's name and the key
  for (const e of [...list.children, ...document.querySelectorAll('#panel-body .bn-name, #panel-body [data-stable="join-go"]')]) {
    e.scrollIntoView({ block: 'center' }); const q = e.getBoundingClientRect(), at = document.elementFromPoint((q.left + q.right) / 2, (q.top + q.bottom) / 2);
    if (!e.contains(at) && !at?.contains(e)) out.push(`under ${at?.id || at?.className || 'the screen\'s edge'}: ${say(e.textContent)}`);
  }
  document.getElementById('panel-body').scrollTop = 0;
  return { out: [...new Set(out)], lines: list.children.length, over, least, plate: P.height, list: L.height, text: list.innerText, note: plate.querySelector('.nc-deadline')?.textContent ?? '' };
}

describe('the world clock\'s lines', { concurrency: 4 }, () => { for (const [name, width, height] of [['phone', 390, 844], ['desktop', 1440, 900]]) for (const lang of ['ja', 'en']) test(`${name}, ${lang}: every line can be read, and hides nothing`, async t => {
  const ctx = await browser.newContext({ viewport: { width, height }, ...(name === 'phone' ? { isMobile: true, hasTouch: true, deviceScaleFactor: 2 } : {}), locale: lang === 'ja' ? 'ja-JP' : 'en-US', reducedMotion: 'reduce' });
  try {
    await NK.prepare(ctx, srv.viewer, { lang }); await ctx.addInitScript(quiet);
    const page = await ctx.newPage(), errors = [], found = [], log = {}; page.on('pageerror', e => errors.push(String(e)));
    await page.goto(`${NK.pageBase(port)}/frontier/index.html`);
    await page.waitForFunction(() => /\d/.test(document.getElementById('bell-chip')?.textContent ?? '') && document.body.dataset.stage !== 'loading', null, { timeout: 60_000 });
    await page.waitForTimeout(1500);
    for (const screen of SCREENS) for (const [world, [said, lines]] of Object.entries(WORLDS)) {
      const key = `${screen}-${world}`; let m = null;
      // (the page reads its records again on its own time and may draw them over the state: put again until it stands)
      for (let i = 0; i < 5; i++) {
        await page.evaluate(put, [screen, said]); await page.waitForTimeout(100);
        if (SHOTS) { await page.evaluate(() => document.querySelector('.ws07-world')?.scrollIntoView({ block: 'end' })); await page.screenshot({ path: `${SHOTS}/${name}-${lang}-${key}.png` }); }
        m = await page.evaluate(measure);
        if (m?.lines === lines && await page.locator(`#panel-body .nation-confirm ${SHOWS[screen]}`).count()) break; m = null;
      }
      assert.ok(m, `${key}: the state was drawn, with the lines that were registered and no others`);
      log[key] = m; found.push(...m.out.map(x => `${key}: ${x}`));
      if (lang === 'en') assert.doesNotMatch(m.text, /[\u3040-\u30ff\u4e00-\u9fff]/, key);
      assert.doesNotMatch(m.text, /wallet|connect|sign.?up|ウォレット|接続|サインアップ|登録/i, key);
      if (m.over > log[`${screen}-none`].over + 1) found.push(`${key}: the plate rises ${Math.round(m.over)} px over the lowest banner`);
      // the program's end turn is not said beside "the world goes on"
      if (said.continuity) assert.doesNotMatch(m.note, /試しの世界|test world/i, key);
    }
    t.diagnostic(`least contrast ${Math.min(...Object.values(log).map(m => m.least ?? 99)).toFixed(2)}; the plate grows by at most ${Math.max(...SCREENS.map(s => log[`${s}-both`].plate - log[`${s}-none`].plate)).toFixed(0)} px`);
    if (SHOTS) await writeFile(`${SHOTS}/${name}-${lang}.json`, JSON.stringify(log, null, 1));
    assert.deepEqual({ found, errors }, { found: [], errors: [] });
    await NK.assertKeyless(ctx, assert);
  } finally { await ctx.close(); }
}); });
