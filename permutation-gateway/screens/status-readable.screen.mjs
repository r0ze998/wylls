// The order's own status card (hud/status.mjs) is readable (p3-status-phone-readability, 2026-12-25): the real game page on
// the fixture server (server.mjs: a FIXTURE herald, no chain; ws07/nokey-page.mjs: no key), at 390 x 844 and 1440 x 900, in
// both languages. The notices the controller leaves (an order on its way, its four steps, done, waiting, refused, sent but
// not known, a loss) are put in the page's store and drawn by the page: at the map, and with the village's sheet open.
// Measured: nothing is cut, runs out of its box or lies over other words, no word is on two lines, every key is large enough
// and clear of the bars, and words stand out from their ground (4.5:1, the ground read from the picture). Then every reason
// the page knows for a refusal is drawn once and measured without a picture, and × is pressed. Muted; nothing is signed or sent.
//   PORT=<port> (default: any free one)   SHOTS=<directory for pictures and measurements>
//   SCREEN_FILE=<another status.mjs to try instead: the one before this check shows the faults>
import { describe, test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { chromium } from 'playwright-core';
import { startServer } from './server.mjs';
import * as NK from './ws07/nokey-page.mjs';
import { noLines, steady, until } from './until.mjs';
import { muted } from '../../scripts/browser/muted.mjs';

const SHOTS = process.env.SHOTS ?? null, CARD = '#feed > .toast[data-key="tx"]:not(.leaving)';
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

/**
 * The notices, with the controller's own sentences (their keys: the page's tables turn them into English), and the store's
 * `notice`, `lastAct` and `compose` held: the page's next reads change none of them. → the names of the states.
 */
async function make() {
  const { FS } = await import('/frontier/fstate.mjs'), { L } = await import('/lang.mjs'), F = await import('/frontier/fi18n.mjs'), D = await import('/frontier/fdelegation.mjs');
  const h = FS.holdings[0], sig = '5VERv8NMvzbJMEkV8xnrLkEaWRtSz9CosKDYjCJjBRnbJLgp8uirBgmQpjKhoR4tjF3ZpRzrFmBV6UjKdiSZkQUW', arrive = '1,234';
  const march = { compose: { host: { unit: 1, troops: 12345, tile: h.tile }, origin: { p: h.p, q: h.q } }, lastAct: { name: 'march-send', data: {} } }, act = name => ({ lastAct: { name, data: {} } });
  const no = (code, over) => ({ ok: false, code, ...over });
  const S = globalThis.__states = {
    ...Object.fromEntries(['sealing', 'saved', 'sent', 'onChain'].map(step => [`step-${step}`, { compose: { sending: true, step } }])),
    'busy': { notice: { busy: true } },
    'busy-long': { notice: { busy: true, text: () => L`その土地は、いま別の村が先に取りました。空いている別の土地を探しています…` } },
    'busy-same': { notice: { busy: true, text: () => L`同じ命令を送っています。結果を待ってください…` } },
    'waiting': { notice: { waiting: true, text: () => L`送信待ちです。州のターンの決着がつき次第、この命令を1回だけ送ります（ターン ${arrive} まで。取り消せます）。` } },
    'waiting-long': { notice: { waiting: true, text: () => L`時間が進んだため、到着はターン ${arrive} になりました（さきほどまではターン ${arrive}）。送信待ちは続けています。州のターンの決着がつき次第、この到着ターンで1回だけ送ります（ターン ${arrive} まで。取り消せます）。` } },
    'done': { notice: { ok: true } },
    'done-march': { notice: { ok: true, text: () => L`封をして出発しました。ターン ${arrive} に着きます` } },
    'done-moved': { notice: { ok: true, text: () => L`出発しました。ターンが変わったため、到着は第${arrive}ターンから第${arrive}ターンになりました。` } },
    'refused-march': { ...march, notice: no('Unavailable') },
    'refused-harvest': { ...act('harvest'), notice: no('TooEarly') },
    'refused-agent': { ...act('build'), notice: no('Auth', { agentLink: true, text: () => `${F.failureText({ code: 'Auth' })} ${D.refusalNote({ foreign: false }, 'Auth')}` }) },
    'refused-unnamed': { ...act('train'), notice: no('Insufficient', { unsent: 'unnamed', retry: false }) },
    'refused-withdrawn': { ...march, notice: { busy: false, unsent: 'march-send', retry: false, text: () => L`送信待ちを取り消しました。命令の内容（到着ターンなど）が変わったためです。命令は送られていません。確かめてから、もう一度押してください。` } },
    'refused-expired': { notice: no(undefined, { unsent: 'expedition-depart', retry: false, text: () => L`送信済みだった進軍は期限までに記録されませんでした（これから記録されることはありません）。軍勢は村にいます。もう一度命令できます。` }) },
    'refused-unknown': { ...act('muster'), notice: no('SomethingNobodyKnows') },
    'unconfirmed': { ...act('build'), notice: no('LocalActUnconfirmed', { text: () => L`この命令は送信済みですが、まだ確認できていません。同じ命令は送り直しません。もう一度押すと結果を確認します。署名 ${sig}` }) },
    'unconfirmed-march': { ...march, notice: no('LocalActUnconfirmed', { unsent: 'march-send', text: () => L`進軍は送信済みですが、まだ確認できていません。同じ進軍は送り直しません。しばらく自動で確かめます（「もう一度」でも確認できます）。署名 ${sig}` }) },
    'unconfirmed-code': { ...act('build'), notice: no('Unconfirmed', { state: 'unknown' }) },
    'loss': { notice: { ok: false, loss: true, retry: false, text: () => L`送信済みだった進軍はチェーンで断られました。軍勢は村にいます。もう一度命令できます。` } },
  };
  const kinds = Object.keys(S);
  for (const code of new Set([...F.CLIENT_CODES, ...F.ERROR_NAMES])) S[`code:${code}`] = { ...act('muster'), notice: no(code) };
  const hold = globalThis.__hold = {};
  // (a fresh object at every read: a "done" leaves four seconds after its notice came, app.mjs statusNow)
  for (const k of ['notice', 'lastAct', 'compose']) Object.defineProperty(FS, k, { configurable: true, enumerable: true, get: () => (k === 'notice' && hold.notice ? { ...hold.notice } : hold[k] ?? null), set: v => { if (k === 'notice' && v === null) hold.notice = null; } });
  Object.defineProperty(FS, 'feed', { configurable: true, enumerable: true, get: () => [], set: () => {} });
  return { kinds, codes: Object.keys(S).filter(k => k.startsWith('code:')) };
}
/** Put this state in the store and draw the notices. */
async function put(name) {
  const { invalidate } = await import('/frontier/fstate.mjs'), s = globalThis.__states[name];
  Object.assign(globalThis.__hold, { notice: null, lastAct: null, compose: null }, s);
  invalidate('hud'); invalidate('panel');
  await new Promise(ok => requestAnimationFrame(() => requestAnimationFrame(ok)));
}
/** What is wrong with `sel` as drawn. `line`: the phone's one-line notice, whose words may end in "…" (a tap opens it). */
function measure([sel, min, line]) {
  const out = [], broken = [], roots = [...document.querySelectorAll(sel)].filter(r => r.getBoundingClientRect().width), body = roots[0]?.closest('#panel-body');
  if (!roots.length) return null;
  const say = s => s.replace(/\s+/g, ' ').trim().slice(0, 60), all = roots.flatMap(r => [r, ...r.querySelectorAll('*')]).filter(e => e.checkVisibility() && !e.closest('.visually-hidden')), nodes = [];
  for (const r of roots) { const w = document.createTreeWalker(r, NodeFilter.SHOW_TEXT); for (let n; (n = w.nextNode());) if (n.data.trim() && all.includes(n.parentElement)) nodes.push(n); }
  const rects = (n, a, b) => { const g = document.createRange(); if (a === undefined) g.selectNodeContents(n); else { g.setStart(n, a); g.setEnd(n, b); } return [...g.getClientRects()].filter(r => r.width > 1); };
  const over = (a, b, dy) => Math.min(a.right, b.right) - Math.max(a.left, b.left) > 1 && Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > dy;
  if (document.documentElement.scrollWidth > innerWidth) out.push('the page is wider than the screen');
  if (body && body.scrollWidth > body.clientWidth + 1) out.push(`the sheet scrolls sideways: ${body.scrollWidth} > ${body.clientWidth}`);
  const words = nodes.flatMap(n => rects(n).map(r => [r, n]));
  if (!line) {
    for (const e of all) if (e.clientWidth && e.scrollWidth > e.clientWidth + 1 && getComputedStyle(e).overflowX !== 'visible') out.push(`cut: ${say(e.textContent)} (${e.className} ${e.scrollWidth} > ${e.clientWidth})`);
    words.forEach(([a, n], i) => {
      const R = n.parentElement.closest(sel).getBoundingClientRect();
      if (a.left < R.left - .5 || a.right > R.right + .5 || a.left < 0 || a.right > innerWidth) out.push(`out of its box: ${say(n.data)}`);
      for (const [b, m] of words.slice(i + 1)) if (n !== m && over(a, b, 4)) out.push(`words over words: ${say(n.data)} / ${say(m.data)}`);
    });
    // (a break between two phrases that the segmenter takes for one word — もう｜一度, 標準に｜して, 軍勢が｜いない, 立て｜替える — is no
    //  fault; the 88 letters of a signature have to break)
    const phrases = ['もう一度', 'にし', 'がい', '立て替える'];
    const seg = new Intl.Segmenter(document.documentElement.lang, { granularity: 'word' });
    for (const n of nodes) for (const w of seg.segment(n.data)) if (w.isWordLike && w.segment.length > 1 && !phrases.includes(w.segment) && !/^\w{40,}$/.test(w.segment) && new Set(rects(n, w.index, w.index + w.segment.length).map(r => Math.round(r.top / 6))).size > 1) broken.push(`${w.segment} in ${say(n.data.slice(Math.max(0, w.index - 14)))}`);
  }
  const keys = all.filter(e => e.matches('button, summary, a[href]'));
  for (const k of keys) {
    const r = k.getBoundingClientRect(), name = say(k.getAttribute('aria-label') || k.textContent);
    if (r.width < min - .5 || r.height < min - .5) out.push(`a key of ${Math.round(r.width)} x ${Math.round(r.height)}: ${name} (${k.dataset.act ?? 'fold'})`);
    if (!line) for (const [b, n] of words) if (!k.contains(n.parentElement) && over(r, b, 2)) out.push(`${name} over words: ${say(n.data)}`);
    for (const o of keys) if (o !== k && over(r, o.getBoundingClientRect(), 2)) out.push(`${name} over a key: ${say(o.textContent)}`);
  }
  for (const e of all.filter(x => x.matches(line ? 'button' : 'button, a, .toast-kind, .tx-what, .tx-why, .tx-text, .toast-stamp'))) {
    // (three notices may be taller than their column, which scrolls: hud/livehud.mjs setCap)
    if (body || e.closest('[data-live-cap]')) e.scrollIntoView({ block: 'center' });
    const q = [...e.getClientRects()].find(r => r.width > 1), hit = q && document.elementFromPoint((q.left + q.right) / 2, (q.top + q.bottom) / 2);
    if (q && !e.contains(hit) && !hit?.contains(e)) out.push(`${e.matches('.tx-why') ? 'the reason ' : ''}under ${hit?.id || hit?.className || hit?.tagName}: ${say(e.textContent)}`);
  }
  // a key of the page under a notice
  const hidden = [];
  if (!body) for (const k of document.querySelectorAll('button, a[href], input')) {
    const r = k.getBoundingClientRect(); if (!r.width || k.closest(sel) || !k.checkVisibility({ visibilityProperty: true })) continue;
    if (document.elementFromPoint((r.left + r.right) / 2, (r.top + r.bottom) / 2)?.closest(sel)) hidden.push(say(k.getAttribute('aria-label') || k.textContent) || k.id);
  }
  roots[0].scrollIntoView({ block: 'start' });
  return { out: [...new Set(out)], broken: [...new Set(broken)], hidden, keys: keys.map(k => { const r = k.getBoundingClientRect(); return [say(k.getAttribute('aria-label') || k.textContent), Math.round(r.width), Math.round(r.height)]; }), text: roots.map(r => r.innerText).join('\n') };
}
/** The words of `sel` in sight, with their ink and how much their boxes fade them; the sheet scrolled on by `from`. */
function inkNow([sel, from]) {
  const roots = [...document.querySelectorAll(sel)].filter(r => r.getBoundingClientRect().width), body = roots[0]?.closest('#panel-body'), boxes = [];
  if (!roots.length) return { boxes, more: false, step: 0 };
  const box = body && (body.scrollHeight > body.clientHeight + 1 ? body : body.closest('#panel'));
  if (box) { roots[0].scrollIntoView({ block: 'start' }); if (from) box.scrollTop += from; }
  for (const r0 of roots) { const w = document.createTreeWalker(r0, NodeFilter.SHOW_TEXT); for (let n; (n = w.nextNode());) {
    const e = n.parentElement; if (!n.data.trim() || !e.checkVisibility() || e.closest('.visually-hidden')) continue;
    const g = document.createRange(); g.selectNodeContents(n);
    for (const r of g.getClientRects()) if (r.width > 1 && [r.y + 1, r.bottom - 1].every(y => [r.x + 1, r.right - 1].every(x => document.elementFromPoint(x, y)?.closest(sel))) && (!box || document.elementFromPoint(r.x + r.width / 2, r.y - 24)?.closest('#panel-body'))) boxes.push({ t: n.data.replace(/\s+/g, ' ').trim().slice(0, 50), x: r.x, y: r.y, w: r.width, h: r.height, color: getComputedStyle(e).color });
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

describe("the order's own status card", { concurrency: 6 }, () => { for (const lang of ['ja', 'en']) for (const name of ['phone', 'desktop']) for (const place of ['map', 'village', 'reasons']) test(`${name}, ${lang}, ${place}`, { timeout: 600_000 }, async () => {
  const phone = name === 'phone', [width, height, min, scale] = phone ? [390, 844, 44, 2] : [1440, 900, 24, 1];
  const ctx = await browser.newContext({ viewport: { width, height }, ...(phone ? { isMobile: true, hasTouch: true, deviceScaleFactor: 2 } : {}), locale: lang === 'ja' ? 'ja-JP' : 'en-US', timezoneId: 'UTC', reducedMotion: 'reduce' });
  try {
    await NK.prepare(ctx, srv.viewer, { lang }); await ctx.addInitScript(quiet); ctx.setDefaultTimeout(15_000);
    const page = await ctx.newPage(), blank = await ctx.newPage(), errors = [], posts = [], log = {}, faults = [];
    page.on('pageerror', e => errors.push(String(e)));
    page.on('request', r => { if (r.method() === 'POST') posts.push(new URL(r.url()).pathname); });
    if (process.env.SCREEN_FILE) await page.route('**/frontier/hud/status.mjs*', async r => r.fulfill({ contentType: 'text/javascript', body: await readFile(process.env.SCREEN_FILE) }));
    await page.bringToFront();
    await page.goto(`${NK.pageBase(port)}/frontier/index.html`, { timeout: 60_000 });
    await until(page, async () => { const { FS } = await import('/frontier/fstate.mjs'); return /\d/.test(document.getElementById('bell-chip')?.textContent ?? '') && document.body.dataset.stage !== 'loading' && FS.mode === 'play' && FS.holdings?.length && Number.isInteger(FS.nowBell); }, null, { timeout: 60_000 });
    await page.waitForTimeout(1500);
    // (after a minute without a new reading the page says that it is behind, and keeps 48 px free for that banner: on a phone the
    //  last line of 'refused-agent' lies under the half-open sheet's handle then. Not a matter of how long this check has run)
    await noLines(page);
    if (place === 'village') { await page.locator('[data-tab="holding"]:visible').first().click(); await page.locator('#hp-harvest').waitFor(); await page.waitForTimeout(500); }
    const { kinds, codes } = await page.evaluate(make);
    /** The card stands still. (The column finds its place a pass after its card came: hud/livehud.mjs; until then the sheet's handle may lie on it.) */
    const rest = async () => { for (let i = 0, was = null; i < 20; i++) { const at = JSON.stringify(await page.locator(CARD).boundingBox()); if (at === was) break; was = at; await page.waitForTimeout(100); } };
    /** Draw `state` and measure its card; null when it is not on the screen. (Three tries: on a busy machine one card in two hundred came
     *  later than five seconds, or the page drew it anew just as it was read. A card that never comes is missing three times.) */
    const draw = async state => {
      let m = null;
      for (let i = 0; i < 3 && !m; i++) {
        await page.evaluate(put, state); if (!await page.locator(CARD).waitFor({ timeout: 5000 }).then(() => true, () => false)) continue;
        if (place !== 'reasons') await rest();
        m = await page.evaluate(measure, [CARD, min, false]);
      }
      if (!m) { faults.push(`${state}: not on the screen`); return null; }
      // (a phone's half-open sheet covers the last lines of a tall card: hud/livehud.mjs places the card, the sheet closes. Its
      //  keys and what was not done must stand clear of it, so only the reason's lines may be there)
      m.covered = phone && place === 'village' ? m.out.filter(x => /^the reason under (sheet-handle|panel-body): /.test(x)) : [];
      for (const x of m.out) if (!m.covered.includes(x)) faults.push(`${state}: ${x}`);
      for (const x of m.broken) faults.push(`${state}: a word on two lines: ${x}`);
      if (lang === 'en' && /[\u3040-\u30ff\u4e00-\u9fff]/.test(m.text)) faults.push(`${state}: Japanese on the English page: ${m.text}`);
      return log[state] = m;
    };
    if (place === 'reasons') { assert.ok(codes.length > 100, `${codes.length} reasons`); for (const state of codes) await draw(state); }
    else for (const state of kinds) {
      const m = await draw(state); if (!m) continue;
      await page.waitForTimeout(120);
      for (const x of m.hidden) faults.push(`${state}: lies over the page's key "${x}"`);
      await rest();
      const [w, png] = await steady(page, CARD, () => page.evaluate(inkNow, [CARD, 0]), () => page.screenshot(SHOTS ? { path: `${SHOTS}/${name}-${lang}-${place}-${state}.png` } : {}));
      m.contrast = await contrast(blank, png, w.boxes, scale);
      if (!m.contrast.length) faults.push(`${state}: no words were read from the picture`);
      for (const c of m.contrast) if (c.ratio < 4.5) faults.push(`${state}: contrast ${c.ratio}: ${c.t}`);
    }
    // × puts a refusal away
    await page.evaluate(put, 'refused-march'); const x = page.locator(`${CARD} .toast-x`);
    // (the page may draw the notice anew while it is pressed, and then nothing was pressed: once or twice more, as a person would)
    for (let i = 0; i < 3 && await page.locator(CARD).count(); i++) { await (phone ? x.tap() : x.click()).catch(() => {}); await page.locator(CARD).waitFor({ state: 'detached', timeout: 5000 }).catch(() => {}); }
    assert.equal(await page.locator(CARD).count(), 0, 'its × closes the notice');
    if (SHOTS) await writeFile(`${SHOTS}/${name}-${lang}-${place}.json`, JSON.stringify({ faults, log }, null, 1));
    assert.deepEqual(faults, []);
    assert.deepEqual([errors, posts], [[], []]);
    await NK.assertKeyless(ctx, assert);
  } finally { await ctx.close(); }
}); });
