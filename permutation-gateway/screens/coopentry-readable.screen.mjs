// The co-op entry slot (hud/coopentry.mjs, at the foot of the village's 「交易と防備」 card) is readable
// (p3-coopentry-phone-readability, 2026-12-25): the real game page on the fixture server (a FIXTURE herald, no chain, no
// key), at 390 x 844 and 1440 x 900, in both languages. Entries are registered as workstream 01 registers its own, so every
// shape the slot can draw is seen: open, shut with a reason, shut with the slot's own words, lines, one link, five links.
// Measured: keys are large enough, stand 6 px or more apart and share one left edge; nothing is cut, runs out of the sheet,
// lies over other words or under a bar; no word is on two lines; words stand out from their ground (4.5:1, read from the
// picture; a shut key is exempt, as WCAG has it). Muted; nothing is signed, sent or opened. Not run in CI.
//   PORT=<port> (default: any free one)   SHOTS=<directory for pictures and measurements>
//   HUD_FILE=<another coopentry.mjs to try instead: main's before this task shows the fault>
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
const STATES = { open: [0, 0], reason: [1, 0], unsaid: [1, 0], lines: [2, 0], one: [2, 1], five: [2, 5] };

/** Register an entry in one state (its words are the board's own, hud/coopboard.mjs), and draw. */
async function put(state) {
  const { FS, invalidate } = await import('/frontier/fstate.mjs'), { registerCoopEntry } = await import('/frontier/hud/coopentry.mjs'), { L } = await import('/lang.mjs');
  const WORD = [L`依頼量に届いた（下限で証明）`, L`届かなかった`, L`依頼量に届いた（下限で証明）`, L`判定できない`, L`まだ隊商がない`];
  const links = WORD.slice(0, { one: 1, five: 5 }[state] ?? 0).map((w, i) => ({ href: `/coop/#${i}`, text: L`依頼 ${i + 1} を板で開く（${i < 3 ? L`受付中` : L`受付は終わった`}・${w}）` }));
  registerCoopEntry({
    id: `check-${state}`, title: () => L`国をまたぐ依頼を開く`, open() { globalThis.__opened = state; },
    state: () => (state === 'reason' ? { available: false, why: L`国をまたぐ依頼の板を読み込めませんでした（${'HTTP503'}）。もう一度読み込むと、また確かめます` } : { available: state !== 'unsaid' }),
    detail: () => (['lines', 'one', 'five'].includes(state) ? { lines: [L`この村あての依頼 ${5} 件（受付中 ${3}）`, L`この村あての依頼を読み込んでいます…`], links } : null),
  });
  FS.tab = 'holding'; invalidate('panel');
}

/** What is wrong with the slot as drawn. */
function measure([sel, min]) {
  const slot = document.querySelector(sel), box = document.getElementById('panel-body'), out = [], say = t => t.replace(/\s+/g, ' ').trim().slice(0, 60);
  slot.scrollIntoView({ block: 'center' });
  const B = box.getBoundingClientRect(), all = [slot, ...slot.querySelectorAll('*')];
  const nodes = []; { const w = document.createTreeWalker(slot, NodeFilter.SHOW_TEXT); for (let n; (n = w.nextNode());) if (n.data.trim()) nodes.push(n); }
  const rects = (n, a = 0, b = n.data.length) => { const g = document.createRange(); g.setStart(n, a); g.setEnd(n, b); return [...g.getClientRects()].filter(r => r.width > 1); };
  const over = (a, b) => Math.min(a.right, b.right) - Math.max(a.left, b.left) > 1 && Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 4;
  if (box.scrollWidth > box.clientWidth + 1) out.push(`the sheet scrolls sideways: ${box.scrollWidth} > ${box.clientWidth}`);
  if (document.documentElement.scrollWidth > innerWidth) out.push('the page is wider than the screen');
  for (const e of all) if (e.clientWidth && e.scrollWidth > e.clientWidth + 1) out.push(`cut: ${say(e.textContent)}`);
  const words = nodes.flatMap(n => rects(n).map(r => [r, n]));
  words.forEach(([a, n], i) => {
    if (a.left < B.left - .5 || a.right > B.left + box.clientLeft + box.clientWidth + .5) out.push(`out of the sheet: ${say(n.data)}`);
    for (const [b, m] of words.slice(i + 1)) if (n !== m && over(a, b)) out.push(`words over words: ${say(n.data)} / ${say(m.data)}`);
  });
  const seg = new Intl.Segmenter(document.documentElement.lang, { granularity: 'word' });
  for (const n of nodes) for (const w of seg.segment(n.data)) if (w.isWordLike && w.segment.length > 1 && new Set(rects(n, w.index, w.index + w.segment.length).map(r => Math.round(r.top / 6))).size > 1) out.push(`a word on two lines: ${w.segment} in ${say(n.data)}`);
  const keys = [...slot.querySelectorAll('button, a[href]')], at = keys.map(k => k.getBoundingClientRect());
  at.forEach((r, i) => {
    const name = say(keys[i].textContent);
    if (r.width < min - .5 || r.height < min - .5) out.push(`a key of ${Math.round(r.width)} x ${Math.round(r.height)}: ${name}`);
    for (const [b, n] of words) if (!keys[i].contains(n.parentElement) && over(r, b)) out.push(`a key over words: ${name} / ${say(n.data)}`);
    for (const b of at.slice(i + 1)) { const gap = Math.max(b.top - r.bottom, r.top - b.bottom, b.left - r.right, r.left - b.right); if (gap < 5.5) out.push(`keys ${Math.round(gap)} px apart, after: ${name}`); }
    // (a key that begins a row begins it where the others do)
    if (!at.some(b => b !== r && b.right <= r.left && Math.abs(b.top - r.top) < 8) && Math.abs(r.left - at[0].left) > 1) out.push(`a key ${Math.round(r.left - at[0].left)} px in: ${name}`);
  });
  const ink = nodes.filter(n => !n.parentElement.closest(':disabled')).flatMap(n => rects(n).map(r => ({ t: say(n.data), x: r.x, y: r.y, w: r.width, h: r.height, color: getComputedStyle(n.parentElement).color, seen: !!document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2)?.closest(sel) })));
  for (const e of slot.querySelectorAll('p, button, a')) {
    e.scrollIntoView({ block: 'center' });
    const q = e.getBoundingClientRect(), hit = document.elementFromPoint((q.left + q.right) / 2, (q.top + q.bottom) / 2);
    if (!e.contains(hit)) out.push(`under ${hit?.id || hit?.className || hit?.tagName}: ${say(e.textContent)}`);
  }
  slot.scrollIntoView({ block: 'center' });
  return { out: [...new Set(out)], ink, keys: at.map((r, i) => [say(keys[i].textContent), ...[r.left - B.left, r.top - at[0].top, r.width, r.height].map(Math.round)]), text: slot.innerText };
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

describe('the co-op entry slot', { concurrency: 4 }, () => { for (const [name, width, height, min] of [['phone', 390, 844, 44], ['desktop', 1440, 900, 24]]) for (const lang of ['ja', 'en']) test(`${name}, ${lang}`, { timeout: 120_000 }, async () => {
  const phone = name === 'phone', ctx = await browser.newContext({ viewport: { width, height }, ...(phone ? { isMobile: true, hasTouch: true, deviceScaleFactor: 2 } : {}), locale: lang === 'ja' ? 'ja-JP' : 'en-US', timezoneId: 'UTC', reducedMotion: 'reduce' });
  try {
    await NK.prepare(ctx, srv.viewer, { lang }); await ctx.addInitScript(quiet); ctx.setDefaultTimeout(10_000);
    // (no board on this server: the page's own entry hides, and this check's take its place)
    await ctx.route(/\/coop\//, r => r.fulfill({ status: 204 }));
    const page = await ctx.newPage(), blank = await ctx.newPage(), errors = [], log = {}, faults = [];
    page.on('pageerror', e => errors.push(String(e)));
    if (process.env.HUD_FILE) await page.route('**/frontier/hud/coopentry.mjs*', async r => r.fulfill({ contentType: 'text/javascript', body: await readFile(process.env.HUD_FILE) }));
    await page.bringToFront(); await page.goto(`${NK.pageBase(port)}/frontier/index.html`, { timeout: 30_000 });
    await page.waitForFunction(() => /\d/.test(document.getElementById('bell-chip')?.textContent ?? '') && document.body.dataset.stage !== 'loading', null, { timeout: 60_000 });
    await page.locator('[data-tab="holding"]:visible').first().click(); await page.locator('#panel #hp-trade').waitFor({ state: 'attached' });
    assert.equal(await page.locator(SLOT).count(), 0, 'no board: no slot');
    // (the turn's card and the passing notes come and go over the sheet: not this surface's)
    await page.evaluate(() => { const x = new CSSStyleSheet(); x.replaceSync('#feed, #mile-banner { display: none !important; }'); document.adoptedStyleSheets = [...document.adoptedStyleSheets, x]; });
    // (the replay of the fixture's battle lowers the sheet when it begins: a state is looked at again after that)
    const full = async () => !phone || (await page.locator('#panel').getAttribute('data-sheet')) === 'full';
    const raise = async () => { for (let i = 0; i < 4 && !await full(); i++) { await page.locator('[data-sheet-handle]').click(); await page.waitForTimeout(400); } };
    for (const [state, [paragraphs, links]] of Object.entries(STATES)) {
      await page.evaluate(put, state);
      const slot = page.locator(`${SLOT}[data-coop="check-${state}"]`); await slot.waitFor({ state: 'attached' });
      assert.deepEqual([await slot.locator('p').count(), await slot.locator('a').count()], [paragraphs, links], state);
      let m, png;
      for (let i = 0; i < 4; i++) { await raise(); m = await page.evaluate(measure, [SLOT, min]); png = await page.screenshot(SHOTS ? { path: `${SHOTS}/${name}-${lang}-${state}.png` } : {}); if (await full()) break; }
      m.contrast = await contrast(blank, png, m.ink.filter(i => i.seen), phone ? 2 : 1); log[state] = m;
      if (!m.contrast.length) faults.push(`${state}: no words in the picture`);
      if (lang === 'en' && /[\u3040-\u30ff\u4e00-\u9fff]/.test(m.text)) faults.push(`${state}: Japanese on the English page: ${m.text}`);
      for (const x of m.out) faults.push(`${state}: ${x}`);
      for (const c of m.contrast) if (c.ratio < 4.5) faults.push(`${state}: contrast ${c.ratio}: ${c.t}`);
    }
    if (SHOTS) await writeFile(`${SHOTS}/${name}-${lang}.json`, JSON.stringify(log, null, 1));
    // the button does what the entry says
    await raise(); const key = page.locator(`${SLOT} [data-act="coop-open"]`); await key.scrollIntoViewIfNeeded(); await (phone ? key.tap() : key.click());
    assert.equal(await page.evaluate(() => globalThis.__opened), 'five');
    assert.deepEqual([...new Set(faults)], []);
    assert.deepEqual(errors, []);
    await NK.assertKeyless(ctx, assert);
  } finally { await ctx.close(); }
}); });
