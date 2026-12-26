// The march tracker is readable (p3-tracker-phone-readability, 2026-12-25): the real game page on the fixture server
// (server.mjs: a FIXTURE herald, no chain; ws07/nokey-page.mjs: no key). Every state of screens/tracker.mjs is put in the
// page's own store and drawn by the page's own screen, its folds open. Measured in the browser at 390 x 844 (the sheet
// half open and full) and 1440 x 900, in both languages: nothing is cut, runs out of its box or lies over other words,
// every key is large enough, and every line and key can be brought clear of the bars around it. Muted; nothing is sent.
//   PORT=<port> (default: any free one)   SHOTS=<directory>   CSS_FILE=<proto-hand.css to try instead>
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
  fixture: '.march-card .track-phases', sealed: '.march-secret', failed: '.march-card .notice.error', away: '.march-card:nth-child(4)', arrived: '.march-card .warn',
  resolved: '[data-act="settle-transit"]', outcomes: '.march-card:nth-child(8) .march-out', keep: '[data-act="march-keep"]', unread: '[data-act="march-reread"]:disabled',
  expedition: '[data-expedition="unknown"]', fates: '[data-fate="destroyed"]', holds: '[data-next="garrison"]', none: '[data-tab="hosts"].btn', 'none-unread': '[data-read="unread"]',
};
/** Put one state in the page's store, in the shapes the controller writes, and draw it. */
async function put(state) {
  const { FS, activeHolding, invalidate } = await import('/frontier/fstate.mjs'), { pack } = await import('/frontier/seal.mjs');
  const keep = globalThis.__keep ??= { marches: FS.marches, read: FS.marchesRead, conquest: FS.conquest };
  FS.marches = keep.marches; FS.marchesRead = keep.read; FS.conquest = keep.conquest;
  const h = activeHolding(FS), bell = FS.nowBell, env = FS.provinces.get(`${h.p},${h.q}`), hosts = env.province.entries.filter(e => e.state >= 1 && e.state <= 3), base = BigInt(hosts[0].id) + 200n;
  const b64 = u => btoa(String.fromCharCode(...u)), id = n => (n < hosts.length ? BigInt(hosts[n].id) : base + BigInt(n));
  const far = [...FS.provinces.values()].map(e => e.province).find(p => `${p.p},${p.q}` !== `${h.p},${h.q}`), dest = { p: far.p, q: far.q, tile: 7 };
  const transit = (n, arrive, more) => ({ slot: n % 4, state: 1, hostId: id(n), departBell: bell - 2, arriveBell: arrive, dest: null, ...more });
  const entry = (n, arrive, st, more) => ({ v: 1, host: String(id(n)), transitSlot: n % 4, departBell: bell - 2, arriveBell: arrive, state: st, attempts: [], salt_b64: b64(new Uint8Array(32)),
    plain_b64: b64(pack({ version: 1, hostId: id(n), arriveBell: arrive, destP: dest.p, destQ: dest.q, destTile: n % 61, stance: n % 4, retreatBps: 0, pathLen: 0 })), ...more });
  const row = (n, e, t, facts, more) => ({ entry: e, transit: t, facts: { nowBell: bell, pipeline: null, slotPresent: false, settleReady: false, ...facts }, dest: null, region: null, unread: null, ...more });
  if (state === 'sealed') FS.marches = ['sealed', 'sent', 'landed', 'revealing'].map((s, n) => row(n, entry(n, bell + 3 + n, s), n > 1 ? transit(n, bell + 3 + n) : null));
  if (state === 'failed') FS.marches = ['SealedTooLate', 'Unavailable', 'QuotaExceeded', 'ALongCodeThePageDoesNotKnowAtAll'].map((c, n) => row(n, entry(n, bell + 3, 'failed', { failure: c, mismatch: n === 1 }), null));
  if (state === 'away') FS.marches = [0, 1, 2, 90].map((n, i) => row(n, null, transit(n, i ? 12345 : bell + 2), {}, i === 2 ? { dest } : {}));
  if (state === 'arrived') FS.marches = ['open', 'revealing', 'awaitingSeed', 'resolving'].map((pipeline, n) => row(n, n % 2 ? entry(n, bell - 1, 'landed') : null, transit(n, bell - 1), { pipeline, slotPresent: n === 1 }, { dest: n === 1 ? dest : null }));
  if (state === 'resolved') FS.marches = [0, 1].map(n => row(n, n ? entry(n, bell - 2, 'revealed') : null, transit(n, bell - 2), { pipeline: 'resolved', slotPresent: true, settleReady: true }, { dest }));
  if (state === 'outcomes') FS.marches = ['Stays', 'Withdrew', 'Bounced', 'Retreated', 'Destroyed', 'BouncedUnranked', 'Routed', 'BadSeal'].map((outcome, n) => row(n, entry(n, bell - 2, 'settled'), null, { pipeline: 'resolved', settled: { outcome } }, { dest }));
  if (state === 'keep') {
    FS.conquest = { ...keep.conquest, keeps: new Map([[`${dest.p},${dest.q}`, { p: dest.p, q: dest.q, tile: 7 }]]) }; FS.marchesRead = { ...keep.read, ctx: FS.contextSeq };
    FS.marches = [row(0, null, transit(0, bell - 2), { pipeline: 'resolved', slotPresent: true, settleReady: true }, { dest }), row(1, null, transit(1, bell + 2), {}, { dest: { p: dest.p, q: dest.q } })];
  }
  if (state === 'unread') FS.marches = [0, 1].map(n => row(n, entry(n, bell - 2, 'landed'), transit(n, bell - 2), {}, { dest, unread: { code: n ? 'HeraldUnreachable' : null }, rereading: !!n }));
  const xp = (stage, fate, hold, arrive = bell - 3) => ({ ...row(0, null, null), expedition: { stage, fate, hold: hold ? { to: { p: -12, q: 23 }, ...hold } : null, host: String(base), arriveBell: arrive, dest: { p: -12, q: 23, tile: 18 }, troopsAfter: 1234000, holdingIndex: 0 } });
  if (state === 'expedition') FS.marches = ['sent', 'marching', 'arrived', 'revealed', 'resolved', 'unknown'].map((s, i) => xp(s, null, null, i < 2 ? 12345 : bell - 1));
  if (state === 'fates') FS.marches = ['stays', 'withdrew', 'bounced', 'retreated', 'destroyed'].map(f => xp('settled', f));
  if (state === 'holds') FS.marches = [{ waiting: true }, { progress: 1234, required: 2345 }, { outcome: 'taken', at: 12345, garrison: 1234, garrisonAt: 12345 }, { outcome: 'lost', why: 'held-by-other', holder: 2 }, { outcome: 'lost', why: 'gone', at: 12345 }].map(x => xp('settled', 'stays', x));
  if (state.startsWith('none')) FS.marches = [];
  if (state === 'none-unread') FS.marchesRead = null;
  FS.tab = 'marches'; invalidate('panel');
  await new Promise(ok => requestAnimationFrame(() => requestAnimationFrame(ok)));
}
/** What is wrong with the march tracker as drawn: keys under `min` px; words broken over two lines and flags alone on a line apart. */
function measure(min) {
  const title = document.getElementById('tracker-title'), sec = title.closest('section'), box = sec.closest('#panel-body') ?? sec.parentElement, B = box.getBoundingClientRect(), out = [];
  // (the drawer's body scrolls on the desktop, the whole sheet on a phone)
  const scr = [box, box.closest('#panel')].find(e => /auto|scroll/.test(getComputedStyle(e).overflowY)) ?? box;
  for (const d of sec.querySelectorAll('details')) d.open = true;
  const roots = [sec];
  const all = sel => roots.flatMap(r => [...(r.matches(sel) ? [r] : []), ...r.querySelectorAll(sel)]), say = s => s.replace(/\s+/g, ' ').trim().slice(0, 50), hid = e => !!e.closest('.visually-hidden');
  const nodes = []; for (const r of roots) { const w = document.createTreeWalker(r, NodeFilter.SHOW_TEXT); for (let n; (n = w.nextNode());) if (n.data.trim() && !hid(n.parentElement)) nodes.push(n); }
  const rects = (n, a, b) => { const g = document.createRange(); if (a === undefined) g.selectNodeContents(n); else { g.setStart(n, a); g.setEnd(n, b); } return [...g.getClientRects()].filter(r => r.width > 1); };
  for (const e of new Set([box, scr])) if (e.scrollWidth > e.clientWidth + 1) out.push(`scrolls sideways: ${e.scrollWidth} > ${e.clientWidth}`);
  if (document.documentElement.scrollWidth > innerWidth) out.push('the page is wider than the screen');
  const words = nodes.flatMap(n => rects(n).map(r => [r, n]));
  for (const [r, n] of words) if (r.left < B.left - .5 || r.right > B.right + .5) out.push(`out of the box: ${say(n.data)}`);
  words.forEach(([a, n], i) => { for (const [b, m] of words.slice(i + 1)) if (n !== m && Math.min(a.right, b.right) - Math.max(a.left, b.left) > 1 && Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 6) out.push(`words over words: ${say(n.data)} / ${say(m.data)}`); });
  for (const e of all('*')) if (!hid(e) && e.clientWidth && e.scrollWidth > e.clientWidth + 1 && getComputedStyle(e).overflowX !== 'visible') out.push(`cut: ${say(e.textContent)}`);
  const keys = all('button, summary').filter(k => k.getBoundingClientRect().width), pics = all('img, .ic');
  for (const k of [...keys, ...pics]) {
    const r = k.getBoundingClientRect(), on = b => Math.min(r.right, b.right) - Math.max(r.left, b.left) > 1 && Math.min(r.bottom, b.bottom) - Math.max(r.top, b.top) > 2, name = say(k.textContent) || k.nodeName;
    if (keys.includes(k) && (r.width < min - .5 || r.height < min - .5)) out.push(`a key of ${r.width | 0} x ${r.height | 0}: ${name}`);
    for (const [b, n] of words) if (!k.contains(n.parentElement) && on(b)) out.push(`${name} over words: ${say(n.data)}`);
    for (const o of keys) if (!o.contains(k) && on(o.getBoundingClientRect())) out.push(`${name} over a key: ${say(o.textContent)}`);
  }
  // the flag stands beside the march's name, not alone on the line above it
  const alone = all('.march-top > .ic').flatMap(ic => { const i = ic.getBoundingClientRect(), to = ic.parentElement.querySelector('.march-to'), s = to.getClientRects()[0]; return s.top >= i.bottom - 1 ? [`${say(to.textContent)}: flag ${Math.round(s.top - i.top)} px above`] : []; });
  // (「ないと|いう」 is a break between phrases, though the segmenter takes 「という」 for one word: looked at from its い on)
  const seg = new Intl.Segmenter(document.documentElement.lang, { granularity: 'word' }), broken = [];
  for (const n of nodes) for (const s of seg.segment(n.data)) if (s.isWordLike && s.segment.length > 1 && new Set(rects(n, s.index + (s.segment === 'という' ? 1 : 0), s.index + s.segment.length).map(r => Math.round(r.top / 6))).size > 1) broken.push(`${s.segment} in ${say(n.data)}`);
  // (a march's whole card can be taller than the half-open sheet: its own lines and keys are looked at instead)
  for (const e of all('p, li:not(.march-card), button, summary').filter(x => x.getBoundingClientRect().width)) {
    e.scrollIntoView({ block: 'center' });
    const q = e.getBoundingClientRect();
    for (const y of [q.top + 3, (q.top + q.bottom) / 2, q.bottom - 3]) { const at = document.elementFromPoint((q.left + q.right) / 2, y); if (!e.contains(at) && !at?.contains(e)) out.push(`under ${at?.id || at?.className || at?.tagName}: ${say(e.textContent)}`); }
  }
  scr.scrollTop = 0;
  return { out: [...new Set(out)], broken: [...new Set(broken)], alone, keys: keys.map(k => { const r = k.getBoundingClientRect(); return [say(k.textContent), Math.round(r.width), Math.round(r.height)]; }), text: roots.map(r => r.innerText).join('\n') };
}

describe('the march tracker', { concurrency: 4 }, () => { for (const [name, width, height, min] of [['phone', 390, 844, 44], ['desktop', 1440, 900, 24]]) for (const lang of ['ja', 'en']) {
  test(`${name}, ${lang}: every state of the march tracker can be read, every key reached`, async () => {
    const phone = min === 44, ctx = await browser.newContext({ viewport: { width, height }, ...(phone ? { isMobile: true, hasTouch: true, deviceScaleFactor: 2 } : {}), locale: lang === 'ja' ? 'ja-JP' : 'en-US', reducedMotion: 'reduce' });
    try {
      await NK.prepare(ctx, srv.viewer, { lang }); await ctx.addInitScript(quiet);
      const page = await ctx.newPage(), errors = [], found = [], broken = [], alone = [], log = {}; page.on('pageerror', e => errors.push(String(e)));
      if (process.env.CSS_FILE) await page.route('**/frontier/proto-hand.css*', async r => r.fulfill({ contentType: 'text/css', body: await readFile(process.env.CSS_FILE) }));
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
          if (SHOTS) { await page.waitForTimeout(150); await page.screenshot({ path: `${SHOTS}/${name}-${lang}-${at}.png` }); }
        }
      }
      // a real press: the last card's way back opens the hosts
      await page.evaluate(put, 'sealed'); await page.locator('#panel .march-back .btn').last().click(); await page.locator('#hosts-title').waitFor({ state: 'attached', timeout: 10_000 });
      if (SHOTS) await writeFile(`${SHOTS}/${name}-${lang}.json`, JSON.stringify({ found, broken, alone, log }, null, 1));
      assert.deepEqual(found, []);
      assert.deepEqual(alone, []);
      assert.deepEqual(broken, []);
      assert.deepEqual(errors, []);
      await NK.assertKeyless(ctx, assert);
    } finally { await ctx.close(); }
  });
} });
