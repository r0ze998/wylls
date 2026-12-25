// The way to the board of requests across nations (hud/coopboard.mjs, in the slot at the foot of the village's
// 「交易と防備」 card) is readable (p3-coopboard-phone-readability, 2026-12-25): the real game page on the fixture server
// (server.mjs: a FIXTURE herald, no chain; ws07/nokey-page.mjs: no key), at 390 x 844 and 1440 x 900, in both languages.
// The page's own entry reads /coop/config and /coop/view, answered here as 01's board answers them; the other states are
// the same module installed again with another answer. Measured: nothing is cut, runs out of the sheet or lies over other
// words, no word is on two lines, every key is large enough, stands clear of its neighbours and of the bars, and words
// stand out from their ground (4.5:1, the ground read from the picture; a shut key is exempt, as WCAG has it). Then the
// slot's button is pressed with the browser's own `open` replaced. Muted; nothing is signed, sent or opened.
//   PORT=<port> (default: any free one)   SHOTS=<directory for pictures and measurements>
// KNOWN, NOT FIXED (files closed to this task): told as diagnostics, faults with STRICT=1.
//   - hud/coopentry.mjs: the links to the single requests stand with no space between them, all but the first 6 px in;
//   - screens/s1.mjs: a far request's place is wider than the caravan form's closed field, and its note may break 「結び付ける」.
//   HUD_FILE=<another coopboard.mjs to try instead: main's shows the fault>   ENTRY_FILE=<another coopentry.mjs>
import { describe, test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { chromium } from 'playwright-core';
import { startServer } from './server.mjs';
import * as NK from './ws07/nokey-page.mjs';
import { decodeAccount, encodeAccount } from '../../permutation-server/web/sdk/frontier/codec.mjs';
import { muted } from '../../scripts/browser/muted.mjs';

const SHOTS = process.env.SHOTS ?? null, SLOT = '#panel #hp-trade .ws07-coop';
let srv, browser, port;
before(async () => {
  srv = await startServer({ port: Number(process.env.PORT ?? 0), keyless: true }); srv.stage('holding'); port = Number(new URL(srv.url).port);
  srv.seasonWith(r => ({ ...r, bytes_b64: Buffer.from(encodeAccount('Season', { ...decodeAccount('Season', Buffer.from(r.bytes_b64, 'base64'), { profile: 1 }), PROGRAM_VERSION: 4, LAYOUT_VERSION: 2 }, { profile: 2 })).toString('base64') }));
  browser = await chromium.launch(muted(NK.launchOptions(port))); if (SHOTS) await mkdir(SHOTS, { recursive: true });
});
after(async () => { await browser?.close(); await srv?.close(); });

function quiet() {
  try { localStorage.setItem('ps-ffx:v1', JSON.stringify({ v: 1, muted: true })); localStorage.setItem('wylls-bgm:v1', JSON.stringify({ v: 1, on: false })); localStorage.setItem('wylls-bell:v1', JSON.stringify({ v: 1, on: false })); } catch { /* none */ }
  for (const C of [globalThis.AudioContext, globalThis.webkitAudioContext].filter(Boolean)) C.prototype.resume = () => Promise.resolve();
}

/** state → [paragraphs, links] the slot must show in it. */
const STATES = { down: [1, 0], other: [1, 0], reading: [1, 0], 'view-down': [1, 0], unsure: [1, 0], none: [1, 0], one: [2, 1], many: [3, 5] };

/** Install the page's own module again with the answers of one state, and draw. */
async function put(state) {
  const { FS, activeHolding, invalidate } = await import('/frontier/fstate.mjs'), { installCoopBoard } = await import('/frontier/hud/coopboard.mjs'), { pinned } = await import('/frontier/fchainio.mjs');
  globalThis.__coopOff?.();
  const h = activeHolding(FS), programId = FS.pin?.programId ?? pinned().programId, seasonId = String(FS.season.seasonId);
  const ask = (i, status, stateNow = 'open', outcomes = []) => ({ id: `${'9'.repeat(40)}-${i}`, ctx: { programId, seasonId }, to: { p: h.p, q: h.q, site: h.site, gen: h.gen ?? 0 }, stateNow, fulfilment: { status }, sendings: outcomes.map(s => ({ outcome: { status: s } })) });
  const many = ['fulfilled', 'undetermined', 'not-reached', 'none', 'fulfilled', 'none', ...Array(122).fill('undetermined')].map((s, i) => ask(i, s, i % 2 ? 'closed' : 'open', ['landed', 'failed', 'expired', 'mismatch', 'pending']));
  const json = (status, body) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
  const fetch = async url => {
    if (url.endsWith('/coop/config')) return state === 'down' ? json(503, {}) : json(200, { season: { ...(state === 'unsure' ? {} : { programId }), seasonId: state === 'other' ? '999' : seasonId } });
    if (state === 'reading') return new Promise(() => {});
    // (a request of a village on the rim, which this viewer said yes to: the caravan form names it as a destination)
    if (state === 'accepted') return json(200, { requests: [{ ...ask(1, 'none'), to: { p: 128, q: -120, site: 11, gen: 0 }, requester: 'x', need: { grain: 100 }, responses: { [FS.wallet.address]: { answer: 'accept' } } }] });
    return state === 'view-down' ? json(503, {}) : json(200, { requests: state === 'one' ? [ask(1, 'fulfilled')] : state === 'many' ? many : [] });
  };
  const draw = () => invalidate('panel');
  globalThis.__coopOff = installCoopBoard({ fetch, changed: draw, timers: { setTimeout: () => null, clearTimeout() {} } });
  FS.tab = 'holding'; draw();
}

/** What is wrong with the slot as drawn. */
function measure([sel, min]) {
  const slot = document.querySelector(sel), box = document.getElementById('panel-body'), out = [], say = t => t.replace(/\s+/g, ' ').trim().slice(0, 70);
  slot.scrollIntoView({ block: 'center' });
  const B = box.getBoundingClientRect(), all = [slot, ...slot.querySelectorAll('*')].filter(e => e.checkVisibility() && e.getClientRects().length);
  const nodes = []; { const w = document.createTreeWalker(slot, NodeFilter.SHOW_TEXT); for (let n; (n = w.nextNode());) if (n.data.trim()) nodes.push(n); }
  const rects = (n, a = 0, b = n.data.length) => { const g = document.createRange(); g.setStart(n, a); g.setEnd(n, b); return [...g.getClientRects()].filter(r => r.width > 1); };
  if (box.scrollWidth > box.clientWidth + 1) out.push(`the sheet scrolls sideways: ${box.scrollWidth} > ${box.clientWidth}`);
  if (document.documentElement.scrollWidth > innerWidth) out.push('the page is wider than the screen');
  // (Chrome sets a full-width closing bracket at a line's end half as wide and still counts all of it: 6 px "over" with an Android
  //  phone's font, all of them blank. So: is there a letter or a picture over the edge, or more of such a bracket than its blank half?)
  const over = e => { const edge = e.getBoundingClientRect().right + 1, half = parseFloat(getComputedStyle(e).fontSize) / 2; return nodes.some(n => e.contains(n) && [...n.data].some((c, i) => rects(n, i, i + 1).some(r => r.right > edge + (/[）」』】、。]/.test(c) ? half : 0)))) || [...e.querySelectorAll('*')].some(x => !x.textContent.trim() && x.getBoundingClientRect().right > edge); };
  for (const e of all) if (e.clientWidth && e.scrollWidth > e.clientWidth + 1 && over(e)) out.push(`cut (${e.scrollWidth} > ${e.clientWidth}): ${say(e.textContent)}`);
  const words = nodes.flatMap(n => rects(n).map(r => [r, n]));
  words.forEach(([a, n], i) => {
    if (a.left < B.left - .5 || a.right > B.left + box.clientLeft + box.clientWidth + .5) out.push(`out of the sheet: ${say(n.data)}`);
    for (const [b, m] of words.slice(i + 1)) if (n !== m && Math.min(a.right, b.right) - Math.max(a.left, b.left) > 1 && Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 4) out.push(`words over words: ${say(n.data)} / ${say(m.data)}`);
  });
  const seg = new Intl.Segmenter(document.documentElement.lang, { granularity: 'word' });
  const lines = (n, a, b) => new Set(rects(n, a, b).map(r => Math.round(r.top / 6))).size;
  for (const n of nodes) {
    for (const w of seg.segment(n.data)) if (w.isWordLike && w.segment.length > 1 && lines(n, w.index, w.index + w.segment.length) > 1) out.push(`a word on two lines: ${w.segment} in ${say(n.data.slice(Math.max(0, w.index - 12)))}`);
    // (a count belongs to the words before it)
    for (const m of n.data.matchAll(/\S[ ）)]?\d+(?=・| ·|$| 件)/g)) if (lines(n, m.index, m.index + m[0].length) > 1) out.push(`a count apart from its words: ${say(n.data.slice(Math.max(0, m.index - 14), m.index + m[0].length))}`);
  }
  const keys = all.filter(e => e.matches('button, a[href]')), gaps = [];
  for (const [i, k] of keys.entries()) {
    const r = k.getBoundingClientRect(), name = say(k.textContent), on = b => Math.min(r.right, b.right) - Math.max(r.left, b.left) > 1 && Math.min(r.bottom, b.bottom) - Math.max(r.top, b.top) > 2;
    if (r.width < min - .5 || r.height < min - .5) out.push(`a key of ${Math.round(r.width)} x ${Math.round(r.height)}: ${name}`);
    for (const [b, n] of words) if (!k.contains(n.parentElement) && on(b)) out.push(`${name} over words: ${say(n.data)}`);
    for (const o of keys.slice(i + 1)) { const b = o.getBoundingClientRect(); if (on(b)) out.push(`${name} over a key: ${say(o.textContent)}`); gaps.push(Math.round(Math.max(b.top - r.bottom, b.left - r.right, r.left - b.right))); }
  }
  for (const e of all.filter(x => x.matches('p, button, a'))) {
    e.scrollIntoView({ block: 'center' });
    const q = e.getBoundingClientRect(), hit = document.elementFromPoint((q.left + q.right) / 2, (q.top + q.bottom) / 2);
    if (!e.contains(hit)) out.push(`under ${hit?.id || hit?.className || hit?.tagName}: ${say(e.textContent)}`);
  }
  slot.scrollIntoView({ block: 'center' });
  const ink = nodes.filter(n => !n.parentElement.closest(':disabled')).flatMap(n => rects(n).map(r => ({ t: say(n.data), x: r.x, y: r.y, w: r.width, h: r.height, color: getComputedStyle(n.parentElement).color, seen: !!document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2)?.closest(sel) })));
  return { out: [...new Set(out)], gaps, ink, paragraphs: slot.querySelectorAll('p').length, links: slot.querySelectorAll('a').length, keys: keys.map(k => { const r = k.getBoundingClientRect(); return [say(k.textContent), Math.round(r.left - B.left), Math.round(r.top - slot.getBoundingClientRect().top), Math.round(r.width), Math.round(r.height)]; }), text: slot.innerText };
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

describe('the way to the board of requests', { concurrency: 4 }, () => { for (const [name, width, height, min] of [['phone', 390, 844, 44], ['desktop', 1440, 900, 24]]) for (const lang of ['ja', 'en']) test(`${name}, ${lang}`, { timeout: 600_000 }, async t => {
  const phone = name === 'phone', ctx = await browser.newContext({ viewport: { width, height }, ...(phone ? { isMobile: true, hasTouch: true, deviceScaleFactor: 2 } : {}), locale: lang === 'ja' ? 'ja-JP' : 'en-US', timezoneId: 'UTC', reducedMotion: 'reduce' });
  try {
    await NK.prepare(ctx, srv.viewer, { lang }); await ctx.addInitScript(quiet); ctx.setDefaultTimeout(10_000);
    // (the page's own first read of the board: it did not answer)
    const asked = []; await ctx.route(/\/coop\//, r => { asked.push(new URL(r.request().url()).pathname); return r.fulfill({ status: 503, contentType: 'application/json', body: '{}' }); });
    const page = await ctx.newPage(), blank = await ctx.newPage(), errors = [], log = {}, faults = [], known = x => { if (process.env.STRICT) faults.push(x); else t.diagnostic(`known: ${x}`); };
    page.on('pageerror', e => errors.push(String(e)));
    if (process.env.HUD_FILE) await page.route('**/frontier/hud/coopboard.mjs*', async r => r.fulfill({ contentType: 'text/javascript', body: await readFile(process.env.HUD_FILE) }));
    if (process.env.ENTRY_FILE) await page.route('**/frontier/hud/coopentry.mjs*', async r => r.fulfill({ contentType: 'text/javascript', body: await readFile(process.env.ENTRY_FILE) }));
    await page.bringToFront(); await page.goto(`${NK.pageBase(port)}/frontier/index.html`, { timeout: 30_000 });
    await page.waitForFunction(() => /\d/.test(document.getElementById('bell-chip')?.textContent ?? '') && document.body.dataset.stage !== 'loading', null, { timeout: 60_000 });
    await page.locator('[data-tab="holding"]:visible').first().click();
    await page.locator(SLOT).waitFor({ state: 'attached' }); assert.deepEqual(asked, ['/coop/config'], 'the page itself asked, once');
    // (the turn's card and the passing notes come and go over the sheet: not this surface's)
    await page.evaluate(() => { const x = new CSSStyleSheet(); x.replaceSync('#feed, #mile-banner { display: none !important; }'); document.adoptedStyleSheets = [...document.adoptedStyleSheets, x]; });
    // (the replay of the fixture's battle lowers the sheet when it begins: a state is looked at again after that)
    const full = async () => (await page.locator('#panel').getAttribute('data-sheet')) === 'full';
    const raise = async () => { for (let i = 0; i < 4 && !await full(); i++) { await page.locator('[data-sheet-handle]').click(); await page.waitForTimeout(400); } };
    for (const [state, [paragraphs, links]] of Object.entries(STATES)) {
      await page.evaluate(put, state);
      await page.waitForFunction(([s, p, a, reading]) => { const e = document.querySelector(s); return e && e.querySelectorAll('p').length === p && e.querySelectorAll('a').length === a && (reading || !/読み込んでいます|Loading/.test(e.textContent)); }, [SLOT, paragraphs, links, state === 'reading']);
      let m, png;
      for (let i = 0; i < 4; i++) {
        if (phone) await raise();
        m = await page.evaluate(measure, [SLOT, min]); png = await page.screenshot(SHOTS ? { path: `${SHOTS}/${name}-${lang}-${state}.png` } : {});
        if (!phone || await full()) break;
      }
      m.contrast = await contrast(blank, png, m.ink.filter(i => i.seen), phone ? 2 : 1); log[state] = m;
      if (!m.ink.some(i => i.seen) && m.ink.length) faults.push(`${state}: no words in the picture`);
      for (const x of m.out) faults.push(`${state}: ${x}`);
      const close = m.gaps.filter(g => g < 4); if (close.length) known(`${state}: ${close.length} pairs of keys ${Math.min(...close)} px apart`);
      for (const c of m.contrast) if (c.ratio < 4.5) faults.push(`${state}: contrast ${c.ratio}: ${c.t}`);
    }

    // a request this viewer said yes to is a destination of the caravan form: named whole in the closed field, its note readable
    await page.evaluate(put, 'accepted'); const NOTE = '#panel #hp-trade .s1-coop-dst'; await page.locator(NOTE).waitFor({ state: 'attached' });
    await page.evaluate(q => { document.querySelector(q).closest('details').open = true; }, NOTE); if (phone) await raise();
    const a = await page.evaluate(measure, [NOTE, min]), png = await page.screenshot(SHOTS ? { path: `${SHOTS}/${name}-${lang}-accepted.png` } : {}); a.contrast = await contrast(blank, png, a.ink.filter(i => i.seen), phone ? 2 : 1); log.accepted = a;
    assert.ok(a.contrast.length, 'the note is in the picture');
    for (const x of a.out) (x.startsWith('a word on two lines: 結び付ける') ? known : y => faults.push(y))(`accepted: ${x}`); for (const c of a.contrast) if (c.ratio < 4.5) faults.push(`accepted: contrast ${c.ratio}: ${c.t}`);
    a.field = await page.evaluate(q => { const k = document.querySelector(q).closest('form').querySelector('[name="dst"]'), c = getComputedStyle(k), g = document.createElement('canvas').getContext('2d'), o = [...k.options].find(x => x.text.includes('①')); g.font = `${c.fontWeight} ${c.fontSize} ${c.fontFamily}`; return { text: o?.text, needs: Math.round(g.measureText(o?.text ?? '').width), room: Math.round(k.clientWidth - parseFloat(c.paddingLeft) - parseFloat(c.paddingRight) - 16) }; }, NOTE);
    assert.match(a.field.text ?? '', /128, -120/);
    if (SHOTS) { const dst = page.locator('#panel [data-form="s1-caravan"] [name="dst"]'); await dst.selectOption({ label: a.field.text }); await dst.scrollIntoViewIfNeeded(); await page.screenshot({ path: `${SHOTS}/${name}-${lang}-field.png` }); }
    if (a.field.needs > a.field.room) known(`accepted: the destination is cut in the field, ${a.field.needs} > ${a.field.room}: ${a.field.text}`);
    if (SHOTS) await writeFile(`${SHOTS}/${name}-${lang}.json`, JSON.stringify(log, null, 1));
    await page.evaluate(put, 'many'); await page.locator(`${SLOT} a`).first().waitFor({ state: 'attached' }); if (phone) await raise();

    // the button opens the board for this village; the first request is a link to the board with its own id
    await page.evaluate(() => { globalThis.open = href => { globalThis.__opened = href; return null; }; });
    const key = page.locator(`${SLOT} [data-act="coop-open"]`); await key.scrollIntoViewIfNeeded(); await (phone ? key.tap() : key.click());
    assert.match(await page.evaluate(() => globalThis.__opened ?? ''), /^\/ws01\/repo\/workstreams\/01-national-strategy\/coop\/\?to=/);
    assert.match(await page.locator(`${SLOT} a`).first().getAttribute('href'), /&request=9{40}-0$/);

    assert.deepEqual([...new Set(faults)], []);
    assert.deepEqual(errors, []);
    await NK.assertKeyless(ctx, assert);
  } finally { await ctx.close(); }
}); });
