// The notices outside the page (hud/notify.mjs) are readable (p3-notify-phone-readability, 2026-12-25): the real game page
// on the fixture server (server.mjs: a FIXTURE herald, no chain; ws07/nokey-page.mjs: no key), at 390 x 844 and
// 1440 x 900, in both languages. Looked at: the card "Notifications (outside the page)" under "More", with each answer the
// browser can give (not asked, allowed, refused, not available) and switched on and off, with and without coming times; the
// line its test key gives; the lines the module adds to the notices over the map (herald alerts, a host ready, upkeep).
// Measured: nothing is cut, runs out of its box or lies over other words, no word is on two lines, every key is large
// enough and not under anything, words stand out from their ground (4.5:1, the ground read from the picture). Then the
// keys are pressed. The browser's own Notification is replaced by a stand-in: no notice leaves the page. Muted.
// Two faults stand today, each a `todo` below, because their files are held by other open changes:
//   - Japanese words are cut over two lines. The card needs the class `village-read` (people/leaders.css) on its section,
//     app.mjs notifyMarkup: `class="vcard notify-card village-read"`; the lines over the map get it in hud/feed.mjs (#952).
//   - on a phone the answer to the card's test key is a line over the map, and the sheet lies over it (app.mjs notifyTest).
// (launch-lane7, 2026-12-30) And on a phone held sideways, with the village's bar up: the notice that the player's first
// village was occupied is in sight to its last sentence but one, "it stays yours", over none of the page's keys.
//   PORT=<port> (default: any free one)   SHOTS=<directory for pictures and measurements>
//   TRY=<page file>=<file to serve instead>,…   e.g. app.mjs=/tmp/app.mjs,hud/feed.mjs=/tmp/feed.mjs
//   STRICT=1   the `todo`s fail the run
import { describe, test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { chromium } from 'playwright-core';
import { startServer } from './server.mjs';
import * as NK from './ws07/nokey-page.mjs';
import { muted } from '../../scripts/browser/muted.mjs';

const TRY = (process.env.TRY ?? '').split(',').filter(Boolean).map(x => x.split('=')), STRICT = process.env.STRICT === '1';
const todo = why => (STRICT ? {} : { todo: why });
const SHOTS = process.env.SHOTS ?? null, CARD = '#panel-body .notify-card';
let srv, browser, port;
before(async () => {
  srv = await startServer({ port: Number(process.env.PORT ?? 0), keyless: true }); srv.stage('holding'); port = Number(new URL(srv.url).port);
  browser = await chromium.launch(muted(NK.launchOptions(port))); if (SHOTS) await mkdir(SHOTS, { recursive: true });
});
after(async () => { await browser?.close(); await srv?.close(); });

/** Sound off, and a stand-in for the browser's Notification whose answer the check chooses. */
function prepare() {
  try { localStorage.setItem('ps-ffx:v1', JSON.stringify({ v: 1, muted: true })); localStorage.setItem('wylls-bgm:v1', JSON.stringify({ v: 1, on: false })); localStorage.setItem('wylls-bell:v1', JSON.stringify({ v: 1, on: false })); } catch { /* none */ }
  for (const C of [globalThis.AudioContext, globalThis.webkitAudioContext].filter(Boolean)) C.prototype.resume = () => Promise.resolve();
  const N = globalThis.__N = class { constructor(t, o) { N.shown.push([t, o?.body]); } close() {} static requestPermission() { N.asked++; N.permission = 'granted'; return Promise.resolve('granted'); } };
  N.shown = []; N.asked = 0; N.permission = 'default';
  Object.defineProperty(globalThis, 'Notification', { configurable: true, writable: true, value: N });
}
/** Draw the card with this answer of the browser; `ics`: coming times ('some'), none, or why there are none. `castles`: the demo's words. */
async function draw({ perm, ics, castles }) {
  const { FS, invalidate } = await import('/frontier/fstate.mjs');
  globalThis.Notification = perm === 'unsupported' ? undefined : globalThis.__N; globalThis.__N.permission = perm;
  const real = globalThis.__real ??= { chain: FS.chain, clock: FS.clock, holdings: FS.holdings, provinces: FS.provinces, marches: FS.marches };
  const pin = (k, v) => Object.defineProperty(FS, k, { configurable: true, enumerable: true, get: () => v, set: () => {} });
  
  // (the pace is what app.mjs reads off the clock: a fast clock's is unknown until it is measured)
  const said = { accelerated: ics === 'paceUnknown', rateKnown: ics !== 'paceUnknown', rate: ics === 'stopped' ? 0 : 1 };
  pin('chain', new Proxy(real.chain, { get: (c, k) => (k in said ? said[k] : typeof c[k] === 'function' ? c[k].bind(c) : c[k]) }));
  pin('clock', ics === 'noClock' ? null : real.clock); pin('marches', ics === 'none' ? [] : real.marches);
  pin('sample', castles ? { demo: true, goal: { kind: 'flag-castles', holdBells: 6, need: 3 } } : null);
  // (every host of the village rests: each is one coming time; or none is there. Made at each read: the page writes its own
  //  fresh reads into the map)
  const at = v => ({ ...v, province: { ...v.province, entries: ics === 'none' ? [] : v.province.entries.map(e => ({ ...e, readyBell: FS.nowBell + 7 })) } });
  Object.defineProperty(FS, 'provinces', { configurable: true, enumerable: true, get: () => new Proxy(real.provinces, { get: (m, k) => (k === 'values' ? () => [...m.values()].map(at).values() : typeof m[k] === 'function' ? m[k].bind(m) : Reflect.get(m, k, m)) }), set: () => {} });
  invalidate('panel');
  await new Promise(ok => requestAnimationFrame(() => requestAnimationFrame(ok)));
}
/** Put the module's own feed lines over the map, three at a time. (The village that is occupied is the player's first: the longest line of all, fagain-text.mjs homeStays.) */
async function lines(from) {
  const [{ againTexts }, { loadAgainTexts }, { turnsLine }] = await Promise.all(['fagain', 'fagain-load', 'seasonterms'].map(m => import(`/frontier/${m}.mjs`)));
  loadAgainTexts(() => {}); for (let i = 0; i < 100 && !againTexts.homeStays; i++) await new Promise(ok => setTimeout(ok, 50));
  const { FS, invalidate } = await import('/frontier/fstate.mjs'), N = await import('/frontier/hud/notify.mjs'), { noticeProvince } = await import('/frontier/hud/place.mjs'), { holdingName } = await import('/frontier/names.mjs').catch(() => ({}));
  const b = FS.nowBell, h = FS.holdings[0], names = { village: (p, q) => (holdingName ? holdingName({ ...h, p, q }) : noticeProvince(p, q)), province: noticeProvince,
    stays: (a, line) => againTexts.homeStays({ holdings: [{ p: a.p, q: a.q, site: a.site, order: 1 }], season: { conquestParams: { occupationTenureBells: 72 } } }, turnsLine, a, line) };
  const w = N.createWatch(), row = (id, ready) => ({ id, ready, busy: !ready, village: names.village(-103, 104), p: h.p, q: h.q });
  w.hosts([row(1, false)], b); w.upkeep({ unpaid: false }, b);
  const w2 = N.createWatch(); w2.hosts([row(1, false), row(2, false)], b);
  const all = [...N.alertItems(N.ALERT_KINDS.map((kind, i) => ({ kind, p: -103, q: 104, site: kind === 'keep_contest' ? null : 0, seq: i, bell: 12345, faction: (i + 1) % 6 })), names),
    ...w.hosts([row(1, true)], b), ...w2.hosts([row(1, true), row(2, true)], b), ...w.upkeep({ unpaid: true, turnsLeft: 12 }, b, h)];
  const now = Date.now(), some = all.slice(from, from + 3).map(x => ({ ...x, at: now }));
  Object.defineProperty(FS, 'feed', { configurable: true, enumerable: true, get: () => some, set: () => {} });
  document.getElementById('feed').setAttribute('data-dpl-hold', '1');
  invalidate('panel'); invalidate('hud');
  await new Promise(ok => requestAnimationFrame(() => requestAnimationFrame(ok)));
  return { n: all.length, ids: some.map(x => x.id) };
}
/** What is wrong with `sel` as drawn. */
function measure([sel, min]) {
  const out = [], broken = [], roots = [...document.querySelectorAll(sel)].filter(r => r.getBoundingClientRect().width), body = roots[0]?.closest('#panel-body');
  if (!roots.length) return null;
  const say = s => s.replace(/\s+/g, ' ').trim().slice(0, 60), all = roots.flatMap(r => [r, ...r.querySelectorAll('*')]).filter(e => e.checkVisibility() && !e.closest('.visually-hidden')), nodes = [];
  for (const r of roots) { const w = document.createTreeWalker(r, NodeFilter.SHOW_TEXT); for (let n; (n = w.nextNode());) if (n.data.trim() && all.includes(n.parentElement)) nodes.push(n); }
  const rects = (n, a, b) => { const g = document.createRange(); if (a === undefined) g.selectNodeContents(n); else { g.setStart(n, a); g.setEnd(n, b); } return [...g.getClientRects()].filter(r => r.width > 1); };
  const over = (a, b, dy) => Math.min(a.right, b.right) - Math.max(a.left, b.left) > 1 && Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > dy;
  if (document.documentElement.scrollWidth > document.documentElement.clientWidth) out.push('the page is wider than the screen');
  if (body && body.scrollWidth > body.clientWidth + 1) out.push(`the sheet scrolls sideways: ${body.scrollWidth} > ${body.clientWidth}`);
  for (const e of all) if (e.clientWidth && e.scrollWidth > e.clientWidth + 1 && getComputedStyle(e).overflowX !== 'visible') out.push(`cut: ${say(e.textContent)}`);
  const words = nodes.flatMap(n => rects(n).map(r => [r, n]));
  words.forEach(([a, n], i) => {
    const R = n.parentElement.closest(sel).getBoundingClientRect();
    if (a.left < R.left - .5 || a.right > R.right + .5) out.push(`out of its box: ${say(n.data)}`);
    for (const [b, m] of words.slice(i + 1)) if (n !== m && over(a, b, 4)) out.push(`words over words: ${say(n.data)} / ${say(m.data)}`);
  });
  const seg = new Intl.Segmenter(document.documentElement.lang, { granularity: 'word' });
  // (the segmenter reads 「オフに|しています」 as a word 「にし」: a break there is right)
  for (const n of nodes) for (const w of seg.segment(n.data)) if (w.isWordLike && w.segment !== 'にし' && w.segment.length > 1 && new Set(rects(n, w.index, w.index + w.segment.length).map(r => Math.round(r.top / 6))).size > 1) broken.push(`${w.segment} in ${say(n.data.slice(Math.max(0, w.index - 14)))}`);
  const keys = all.filter(e => e.matches('button, label, summary, a[href]')), sizes = [];
  for (const k of keys) {
    const r = k.getBoundingClientRect(), name = say(k.getAttribute('aria-label') || k.textContent); sizes.push([name, Math.round(r.width), Math.round(r.height)]);
    if (r.width < min - .5 || r.height < min - .5) out.push(`a key of ${Math.round(r.width)} x ${Math.round(r.height)}: ${name}`);
    for (const o of keys) if (o !== k && over(r, o.getBoundingClientRect(), 1)) out.push(`${name} over a key: ${say(o.textContent)}`);
  }
  for (const e of all.filter(x => x.matches('li, button, label, input, p, h3, h4, legend, .toast-text'))) {
    if (body || e.closest('[data-live-cap]')) e.scrollIntoView({ block: 'center' });
    const q = [...e.getClientRects()].find(r => r.width > 1), hit = q && document.elementFromPoint((q.left + q.right) / 2, (q.top + q.bottom) / 2);
    if (q && !e.contains(hit) && !hit?.contains(e)) out.push(`under ${hit?.id || hit?.className || hit?.tagName}: ${say(e.textContent)}`);
  }
  return { out: [...new Set(out)], broken: [...new Set(broken)], sizes, text: roots.map(r => r.innerText).join('\n') };
}
/** The words of `sel` in sight with their ink; the sheet scrolled on by `from`. */
function inkNow([sel, from]) {
  const roots = [...document.querySelectorAll(sel)].filter(r => r.getBoundingClientRect().width), body = roots[0]?.closest('#panel-body'), boxes = [];
  const box = body && (body.scrollHeight > body.clientHeight + 1 ? body : body.closest('#panel'));
  if (box) { roots[0].scrollIntoView({ block: 'start' }); if (from) box.scrollTop += from; }
  for (const r0 of roots) { const w = document.createTreeWalker(r0, NodeFilter.SHOW_TEXT); for (let n; (n = w.nextNode());) {
    const e = n.parentElement; if (!n.data.trim() || !e.checkVisibility() || e.closest('.visually-hidden, :disabled')) continue;
    const g = document.createRange(); g.selectNodeContents(n);
    for (const r of g.getClientRects()) if (r.width > 1 && [r.y + 1, r.bottom - 1].every(y => [r.x + 1, r.right - 1].every(x => document.elementFromPoint(x, y)?.closest(sel)))) boxes.push({ t: n.data.replace(/\s+/g, ' ').trim().slice(0, 50), x: r.x, y: r.y, w: r.width, h: r.height, color: getComputedStyle(e).color });
  } }
  const end = box && roots[0].getBoundingClientRect().bottom > box.getBoundingClientRect().bottom;
  return { boxes, more: !!end && box.scrollTop + box.clientHeight < box.scrollHeight - 1, step: box ? Math.round(box.clientHeight * .6) : 0 };
}
/** Each word's contrast against the ground in the picture. */
const contrast = (page, png, boxes, scale) => page.evaluate(async ([b64, bs, k]) => {
  const bmp = await createImageBitmap(new Blob([Uint8Array.from(atob(b64), c => c.charCodeAt(0))], { type: 'image/png' }));
  const g = new OffscreenCanvas(bmp.width, bmp.height).getContext('2d'); g.drawImage(bmp, 0, 0);
  const lum = ([r, gr, b]) => { const f = v => ((v /= 255) <= .03928 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4); return .2126 * f(r) + .7152 * f(gr) + .0722 * f(b); };
  return bs.map(b => {
    const ink = lum(b.color.match(/[\d.]+/g).slice(0, 3).map(Number)), d = g.getImageData(Math.round(b.x * k), Math.round(b.y * k), Math.max(1, Math.round(b.w * k)), Math.max(1, Math.round(b.h * k))).data, ls = [];
    for (let i = 0; i < d.length; i += 4) ls.push(lum([d[i], d[i + 1], d[i + 2]]));
    // the ground: the middle of the half of the pixels that are furthest from the ink
    ls.sort((p, q) => Math.abs(q - ink) - Math.abs(p - ink)); const bg = ls[Math.floor(ls.length / 4)];
    return { t: b.t, ratio: +((Math.max(ink, bg) + .05) / (Math.min(ink, bg) + .05)).toFixed(2) };
  });
}, [png.toString('base64'), boxes, scale]);

/** The game page open, and all it says of the player's village read. */
async function play(page) {
  await page.goto(`${NK.pageBase(port)}/frontier/index.html`, { timeout: 60_000 });
  await page.waitForFunction(async () => { const { FS } = await import('/frontier/fstate.mjs'); return /\d/.test(document.getElementById('bell-chip')?.textContent ?? '') && document.body.dataset.stage !== 'loading' && FS.mode === 'play' && FS.holdings?.length && [...FS.provinces?.values() ?? []].some(v => v.province?.p === FS.holdings[0].p && v.province.q === FS.holdings[0].q && v.province.entries.length) && Number.isInteger(FS.nowBell); }, null, { timeout: 60_000 });
  await page.waitForTimeout(1500);
}

describe('the notices outside the page', { concurrency: 4 }, () => { for (const lang of ['ja', 'en']) for (const name of ['phone', 'desktop']) for (const part of ['the lines', 'the card']) test(`${name}, ${lang}, ${part}`, { timeout: 180_000 }, async t => {
  const phone = name === 'phone', [width, height, min, scale] = phone ? [390, 844, 44, 2] : [1440, 900, 24, 1];
  const ctx = await browser.newContext({ viewport: { width, height }, ...(phone ? { isMobile: true, hasTouch: true, deviceScaleFactor: 2 } : {}), locale: lang === 'ja' ? 'ja-JP' : 'en-US', timezoneId: 'UTC', reducedMotion: 'reduce' });
  try {
    await NK.prepare(ctx, srv.viewer, { lang }); await ctx.addInitScript(prepare); ctx.setDefaultTimeout(15_000);
    const page = await ctx.newPage(), blank = await ctx.newPage(), errors = [], posts = [], log = {}, faults = [], broken = [];
    page.on('pageerror', e => errors.push(String(e)));
    page.on('request', r => { if (r.method() === 'POST') posts.push(new URL(r.url()).pathname); });
    for (const [f, by] of TRY) await page.route(u => u.pathname === `/frontier/${f}`, async r => r.fulfill({ contentType: 'text/javascript', body: await readFile(by) }));
    await page.bringToFront();
    await play(page);
    const press = async q => { const k = page.locator(q).first(); await (phone ? k.tap({ timeout: 10_000 }) : k.click({ timeout: 10_000 })); };
    const times = some => page.waitForFunction(([q, w]) => (document.querySelectorAll(`${q} .notify-ics li`).length > 0) === w, [CARD, some]);
    const look = async (label, sel, ink = true) => {
      await page.waitForTimeout(120);
      const m = await page.evaluate(measure, [sel, min]); if (!m) { faults.push(`${label}: not on the screen`); return; }
      log[label] = m; m.contrast = [];
      for (let i = 0, from = 0; ink && i < 12; i++) {
        await page.evaluate(inkNow, [sel, from]); await page.waitForTimeout(60); const w = await page.evaluate(inkNow, [sel, from]);
        const png = await page.screenshot(SHOTS ? { path: `${SHOTS}/${name}-${lang}-${label}${i ? `-${i}` : ''}.png` } : {});
        m.contrast.push(...await contrast(blank, png, w.boxes, scale)); if (!w.more) break; from += w.step;
      }
      if (ink && !m.contrast.length) faults.push(`${label}: no words were read from the picture`);
      for (const x of m.out) faults.push(`${label}: ${x}`);
      for (const x of m.broken) broken.push(`${label}: ${x}`);
      for (const c of m.contrast) if (c.ratio < 4.5) faults.push(`${label}: contrast ${c.ratio}: ${c.t}`);
    };
    // the lines over the map
    if (part === 'the lines') for (let from = 0, n = 1; from < n; from += phone ? 1 : 3) {
      const r = await page.evaluate(lines, from); n = r.n;
      const card = '#feed > .toast[data-key^="n:"]'; await page.locator(card).first().waitFor();
      if (phone && SHOTS) await page.screenshot({ path: `${SHOTS}/${name}-${lang}-lines-${from}-shut.png` });
      if (phone) { const f = page.locator(`${card}[data-dpl-line] .toast-icon`); if (await f.count()) await f.first().tap(); await page.locator(`${card}:not([data-dpl-line])`).first().waitFor(); }
      await look(`lines-${from}`, card);
    }
    if (part === 'the card') {
    // the card
    await page.locator('[data-tab="more"]:visible').first().click(); await page.locator(CARD).waitFor({ state: 'attached' });
    const sheet = () => page.locator('#panel').getAttribute('data-sheet');
    for (const full of phone ? [false, true] : [false]) {
      if (full) { for (let i = 0; i < 4 && await sheet() !== 'full'; i++) { const was = await sheet(); await page.locator('[data-sheet-handle]').click(); await page.waitForFunction(w => document.getElementById('panel').dataset.sheet !== w, was, { timeout: 3000 }).catch(() => {}); await page.waitForTimeout(400); } assert.equal(await sheet(), 'full'); }
      for (const on of [false, true]) {
        const is = await page.locator(`${CARD} [data-act="notify-disable"]`).count() > 0;
        if (is !== on) { await press(`${CARD} [data-act="${on ? 'notify-enable' : 'notify-disable'}"]`); await page.locator(`${CARD} [data-act="${on ? 'notify-disable' : 'notify-enable'}"]`).waitFor(); }
        for (const [perm, ics, castles] of [['default', on ? 'some' : 'paceUnknown', on], ['granted', on ? 'some' : 'none'], ['denied', 'stopped'], ['unsupported', 'noClock']]) {
          await page.evaluate(draw, { perm, ics, castles }); await times(ics === 'some'); await page.locator(`${CARD} [data-notify-state="${perm}"]`).waitFor({ state: 'attached' });
          await look(`card-${full ? 'full-' : ''}${on ? 'on' : 'off'}-${perm}`, CARD, full || !phone);
        }
      }
    }
    // the keys answer a press: each kind, the file, the test (its answer is a line over the map)
    await page.evaluate(draw, { perm: 'granted', ics: 'some' }); await times(true);
    const rows = `${CARD} [data-act="notify-kind"]`; assert.equal(await page.locator(rows).count(), 6);
    for (let i = 0; i < 6; i++) { const was = await page.locator(rows).nth(i).isChecked(); await press(`${CARD} .choice:nth-of-type(${i + 1})`); await page.waitForFunction(([q, n, w]) => document.querySelectorAll(q)[n].checked === !w, [rows, i, was]); }
    const [file] = await Promise.all([page.waitForEvent('download', { timeout: 30_000 }), press(`${CARD} [data-act="ics-download"]`)]); assert.match(file.suggestedFilename(), /\.ics$/);
    await page.locator(`${CARD} .actions .hint`).waitFor(); await look('card-saved', CARD);
    // (each height of a phone's sheet; the answer may stand over the map or in the card)
    log.answer = {};
    for (const h of phone ? ['full', 'half'] : ['open']) {
      if (h === 'half') { for (let i = 0; i < 4 && await sheet() !== 'half'; i++) { const was = await sheet(); await page.locator('[data-sheet-handle]').click(); await page.waitForFunction(w => document.getElementById('panel').dataset.sheet !== w, was, { timeout: 3000 }).catch(() => {}); await page.waitForTimeout(400); } assert.equal(await sheet(), 'half'); }
      await press(`${CARD} [data-act="notify-test"]`); await page.locator('#feed .tx-text').first().waitFor(); await page.waitForTimeout(300);
      if (SHOTS) await page.screenshot({ path: `${SHOTS}/${name}-${lang}-test-pressed-${h}.png` });
      log.answer[h] = await page.evaluate(q => {
        const text = document.querySelector('#feed .tx-text').textContent.trim(), at = [...document.querySelectorAll(`#feed .tx-text, ${q} .hint`)].filter(e => e.textContent.trim() === text);
        return { text, seen: at.some(e => { const r = e.getBoundingClientRect(); return e.contains(document.elementFromPoint((r.left + r.right) / 2, (r.top + r.bottom) / 2)); }) };
      }, CARD);
    }
    assert.equal(await page.evaluate(() => globalThis.__N.shown.length), phone ? 2 : 1);
    }
    if (SHOTS) await writeFile(`${SHOTS}/${name}-${lang}-${part.slice(4)}.json`, JSON.stringify({ faults, broken, log }, null, 1));
    assert.deepEqual(faults, []);
    await t.test('no word is on two lines', lang === 'ja' ? todo('app.mjs notifyMarkup and hud/feed.mjs: the class village-read') : {}, () => assert.deepEqual(broken, []));
    if (log.answer) await t.test("the test key's answer is in sight", phone ? todo('app.mjs notifyTest: the sheet lies over the line') : {}, () => assert.deepEqual(Object.entries(log.answer).filter(([, a]) => !a.seen).map(([h, a]) => `${h}: ${a.text}`), []));
    assert.deepEqual([errors, posts], [[], []]);
    await NK.assertKeyless(ctx, assert);
  } finally { await ctx.close(); }
}); });

/** Every key whose middle is its own, by its place: a notice must leave each of them so. */
const free = () => [...document.querySelectorAll('button, a[href]')].filter(k => !k.closest('#feed') && k.checkVisibility({ visibilityProperty: true, opacityProperty: true })).map(k => [k, k.getBoundingClientRect()]).filter(([k, r]) => r.width > 4 && k.contains(document.elementFromPoint((r.left + r.right) / 2, (r.top + r.bottom) / 2))).map(([k, r]) => `${k.dataset.act ?? k.id} ${Math.round(r.left)},${Math.round(r.top)}`);
/** How much of the notice's words, and of `yours` in them, is in sight, whether its × is, and how far it stands from the turn dial's bell and from the bar. */
const told = yours => {
  const t = document.querySelector('#feed > .toast[data-key^="n:"]'), text = t.querySelector('.toast-text'), x = t.querySelector('.toast-x').getBoundingClientRect(), hit = (px, py) => t.contains(document.elementFromPoint(px, py));
  const share = g => { const at = [...g.getClientRects()].filter(r => r.width > 2).flatMap(r => { const row = []; for (let q = r.left + 3; q < r.right - 2; q += 6) row.push(hit(q, r.top + 3), hit(q, r.bottom - 3)); return row; }); return at.length ? Math.round(100 * at.filter(Boolean).length / at.length) : null; };
  const all = document.createRange(), one = document.createRange(), w = document.createTreeWalker(text, NodeFilter.SHOW_TEXT); all.selectNodeContents(text); let is = false; for (let n; (n = w.nextNode());) { const i = n.data.indexOf(yours); if (i >= 0) { is = true; one.setStart(n, i); one.setEnd(n, i + yours.length); } }
  const f = document.getElementById('feed').getBoundingClientRect(); return { words: share(all), yours: is ? share(one) : null, close: hit((x.left + x.right) / 2, (x.top + x.bottom) / 2), bell: Math.round(f.top - document.querySelector('.dial-top').getBoundingClientRect().bottom), bar: Math.round(document.getElementById('hand').getBoundingClientRect().top - f.bottom) };
};
for (const [lang, yours] of [['ja', '村も資源もあなたのもののままです。'], ['en', 'The village and its resources stay yours.']]) test(`held sideways, ${lang}: over the village's bar the notice of its occupation says that it stays the player's`, { timeout: 180_000 }, async () => {
  const ctx = await browser.newContext({ viewport: { width: 844, height: 390 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2, locale: lang === 'ja' ? 'ja-JP' : 'en-US', timezoneId: 'UTC', reducedMotion: 'reduce' });
  try {
    await NK.prepare(ctx, srv.viewer, { lang }); await ctx.addInitScript(prepare); const page = await ctx.newPage(), errors = []; page.on('pageerror', e => errors.push(String(e)));
    await play(page);
    await page.evaluate(async () => { const { FS, invalidate } = await import('/frontier/fstate.mjs'), h = FS.holdings[0]; FS.selected = { p: h.p, q: h.q, idx: h.tile }; FS.hand = {}; invalidate('all'); });
    await page.waitForFunction(() => document.body.dataset.hand === 'village' && document.getElementById('hand').checkVisibility()); await page.waitForTimeout(1500); const before = await page.evaluate(free);
    let ids = []; for (let from = 0; !/occupied/.test(ids[0]); from++) { const r = await page.evaluate(lines, from); assert.ok(from < r.n, 'the notice is there'); ids = r.ids; }
    await page.locator('#feed > .toast[data-key^="n:"]').first().waitFor(); await page.waitForTimeout(1200); if (SHOTS) await page.screenshot({ path: `${SHOTS}/sideways-${lang}-occupied.png` });
    const m = await page.evaluate(told, yours), now = await page.evaluate(free); assert.deepEqual({ ...m, words: m.words > 90, bell: m.bell > 0, bar: m.bar > 0 }, { words: true, yours: 100, close: true, bell: true, bar: true }, JSON.stringify(m));
    assert.deepEqual(before.filter(k => !now.includes(k)), []); assert.deepEqual(errors, []); await NK.assertKeyless(ctx, assert);
  } finally { await ctx.close(); }
});
