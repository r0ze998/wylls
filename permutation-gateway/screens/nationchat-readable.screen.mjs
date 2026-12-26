// The nation chat (hud/nationchat.mjs) is readable where a player sees it (p3-nationchat-phone-readability, 2026-12-25): the
// real game page on the fixture server (server.mjs: a FIXTURE herald, no chain; ws07/nokey-page.mjs: no key), at 390 x 844,
// 320 x 568 and 1440 x 900, in both languages. (At 320 x 568 the panel may be taller than its room: it scrolls, and every key
// can be brought into sight.) The herald's chat is answered here, by hand (`/h/chat/*`; nothing leaves the page), and the
// page's wallet is given a signMessage that hands back 64 zeros: no key, nothing is signed. Each state is reached by the
// player's own presses. Measured on the panel and its key in the header: nothing is cut, runs out or lies over other words,
// no Japanese word is on two lines, every key can be pressed (44 px on a phone, 24 on a desktop; not under other UI), and
// words stand out from their ground (4.5:1, the ground read from the picture). Muted.
//   PORT=<port> (default: any free one)   SHOTS=<directory for pictures and measurements>
//   SCREEN_FILE=<another nationchat.mjs to try instead: main's shows the faults>
import { describe, test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { chromium } from 'playwright-core';
import { startServer } from './server.mjs';
import * as NK from './ws07/nokey-page.mjs';
import { steady, until } from './until.mjs';
import { muted } from '../../scripts/browser/muted.mjs';

const SHOTS = process.env.SHOTS ?? null, PANEL = '#nchat-panel';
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

// ---- the herald's chat, by hand
const A = 'AbCdEfGhJkLmNpQrStUvWxYz123456789AbCdEfGhJkL', B = 'WmWmWmWmWmWmWmWmWmWmWmWmWmWmWmWmWmWmWmWmWmWm';
const TALK = {
  ja: ['東の砦を取りに行きます。明日の朝に集合しましょう。', '了解です。こちらの村からは歩兵を二百ほど出せます。食料が足りないので、だれか隊商を送ってもらえると助かります。', 'ありがとう！\nでは次のターンに出発します。\n合図を待ってください。', '了解'],
  en: ['Marching on the east keep. Meet there tomorrow morning.', 'Understood. I can send about two hundred infantry from my village, but I am short of food, so a caravan would help.', 'Thank you!\nThen we leave next turn.\nWait for the signal.', 'a'.repeat(90)],
};
const messagesOf = (lang, me) => TALK[lang].map((text, i) => ({ id: String(i + 1), wallet: [A, B, me, B][i], turn: 123456 + i, text }));

/** What is wrong with the chat as drawn. */
function measure([sel, min, low]) {
  const box = document.querySelector(sel); if (!box || box.hidden) return null;
  const out = [], broken = [], say = t => t.replace(/\s+/g, ' ').trim().slice(0, 60), B = box.getBoundingClientRect();
  const shown = e => e.checkVisibility() && e.getClientRects().length, all = [box, ...box.querySelectorAll('*')].filter(shown), log = box.querySelector('.nchat-log'), top = log.scrollTop;
  if (B.left < 0 || B.right > innerWidth || B.top < 0 || B.bottom > innerHeight) out.push(`the panel is off the screen: ${[B.left, B.top, B.right, B.bottom].map(Math.round)}`);
  if (document.documentElement.scrollWidth > innerWidth) out.push('the page is wider than the screen');
  for (const e of all) if (e.clientWidth && e.scrollWidth > e.clientWidth + 1 && !e.closest('svg')) out.push(`cut: ${e.className || e.tagName}: ${say(e.textContent)}`);
  if (box.scrollHeight > box.clientHeight + 1 && !(low && getComputedStyle(box).overflowY === 'auto')) out.push(`the panel is taller than its room: ${box.scrollHeight} > ${box.clientHeight}`);
  if (shown(log) && log.clientHeight < 78) out.push(`the log is ${log.clientHeight} high`);
  const nodes = []; { const w = document.createTreeWalker(box, NodeFilter.SHOW_TEXT); for (let n; (n = w.nextNode());) if (n.data.trim() && shown(n.parentElement) && !n.parentElement.closest('select, textarea')) nodes.push(n); }
  const rects = (n, a = 0, b = n.data.length) => { const g = document.createRange(); g.setStart(n, a); g.setEnd(n, b); return [...g.getClientRects()].filter(r => r.width > 1); };
  // (the log scrolls: what is outside its window is not on the screen)
  const L = log.getBoundingClientRect(), seen = (n, r) => (!log.contains(n) || (r.top >= L.top - 1 && r.bottom <= L.bottom + 1)) && !(low && box.contains(n) && (r.top < B.top || r.bottom > B.bottom));
  const words = nodes.flatMap(n => rects(n).filter(r => seen(n, r)).map(r => [r, n]));
  words.forEach(([a, n], i) => {
    if (a.left < B.left - .5 || a.right > B.right + .5 || a.bottom > B.bottom + .5) out.push(`out of the panel: ${say(n.data)}`);
    for (const [b, m] of words.slice(i + 1)) if (n !== m && Math.min(a.right, b.right) - Math.max(a.left, b.left) > 1 && Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 4) out.push(`words over words: ${say(n.data)} / ${say(m.data)}`);
  });
  // (a player's own words may break anywhere — a line of 90 letters has to —: measured apart)
  const seg = new Intl.Segmenter(document.documentElement.lang, { granularity: 'word' });
  for (const n of nodes) for (const w of seg.segment(n.data)) if (w.isWordLike && w.segment.length > 1 && w.segment.length < 40 && new Set(rects(n, w.index, w.index + w.segment.length).map(r => Math.round(r.top / 6))).size > 1) broken.push(`${n.parentElement.className || n.parentElement.tagName}: ${n.data.slice(Math.max(0, w.index - 8), w.index)}[${w.segment}]${n.data.slice(w.index + w.segment.length, w.index + w.segment.length + 6)}`);
  // no word is under other UI (the dial's bell hangs over the panel's top on a phone)
  for (const [r, n] of words) for (let x = r.left + 2; x < r.right; x += 6) for (const y of [r.top + 3, r.bottom - 3]) {
    const hit = document.elementFromPoint(x, y); if (hit && !box.contains(hit)) out.push(`under ${hit.id || hit.className || hit.tagName}: ${say(n.data)}`);
  }
  // the header's keys stand side by side, on the screen and clear of the dial
  const strip = [document.getElementById('bell-pill'), ...document.querySelector('#topbar .strip-r').querySelectorAll('button')].filter(shown).map(e => [e.id || e.textContent.trim(), e.getBoundingClientRect()]);
  strip.forEach(([t, r], i) => { if (r.right > innerWidth) out.push(`${t} is off the screen`); if (i && r.left < strip[i - 1][1].right - 1) out.push(`${t} lies on ${strip[i - 1][0]}`); });
  const keys = [], from = box.scrollTop;
  for (const k of [...box.querySelectorAll('button, summary, select, textarea'), document.getElementById('nchat-toggle')].filter(shown)) {
    if (log.contains(k) || (low && box.contains(k))) k.scrollIntoView({ block: 'nearest' });
    const r = k.getBoundingClientRect(), hit = document.elementFromPoint((r.left + r.right) / 2, (r.top + r.bottom) / 2), t = say(k.getAttribute('aria-label') || k.textContent || k.id);
    if (!k.contains(hit)) out.push(`${t}: under ${hit?.id || hit?.className || hit?.tagName}`);
    keys.push([t, Math.round(r.width * 10) / 10, Math.round(r.height * 10) / 10]);
  }
  log.scrollTop = top; box.scrollTop = from;
  return { out: [...new Set(out)], broken: [...new Set(broken)], keys, small: keys.filter(k => k[1] < min || k[2] < min), panel: [B.left, B.top, B.width, B.height].map(Math.round), log: shown(log) ? [log.clientHeight, log.scrollHeight] : null, text: box.innerText };
}
/** The panel's words in sight now, with their ink. */
function inkNow(sel) {
  const box = document.querySelector(sel), boxes = [], w = document.createTreeWalker(box, NodeFilter.SHOW_TEXT);
  for (let n; (n = w.nextNode());) {
    const e = n.parentElement; if (!n.data.trim() || !e.checkVisibility() || e.closest('select, textarea')) continue;
    const g = document.createRange(); g.selectNodeContents(n);
    for (const r of g.getClientRects()) if (r.width > 1 && [r.y + 1, r.bottom - 1].every(y => document.elementFromPoint(r.x + r.width / 2, y)?.closest(sel))) boxes.push({ t: n.data.trim().slice(0, 50), x: r.x, y: r.y, w: r.width, h: r.height, color: getComputedStyle(e).color });
  }
  return boxes;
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

describe('the nation chat', { concurrency: 4 }, () => { for (const [name, width, height, min] of [['phone', 390, 844, 44], ['phone-low', 320, 568, 44], ['desktop', 1440, 900, 24]]) for (const lang of ['ja', 'en']) test(`${name}, ${lang}`, { timeout: 180_000 }, async () => {
  const phone = name !== 'desktop', scale = phone ? 2 : 1, ctx = await browser.newContext({ viewport: { width, height }, ...(phone ? { isMobile: true, hasTouch: true, deviceScaleFactor: 2 } : {}), locale: lang === 'ja' ? 'ja-JP' : 'en-US', timezoneId: 'UTC', reducedMotion: 'reduce' });
  try {
    await NK.prepare(ctx, srv.viewer, { lang }); await ctx.addInitScript(quiet); ctx.setDefaultTimeout(10_000);
    let chat = null;
    const posts = [], json = body => ({ status: 200, contentType: 'application/json', body: JSON.stringify(body) });
    await ctx.route(u => u.pathname.startsWith('/h/chat/'), r => {
      const p = new URL(r.request().url()).pathname;
      if (!chat) return r.fulfill(json({ ok: false, code: 'ChatOff' }));
      if (p === '/h/chat/info') return r.fulfill(json({ ok: true, ...chat, turn: 123460 }));
      if (p === '/h/chat/read') return r.fulfill(json({ ok: true, messages: [] }));
      return r.fulfill({ ...json({ ok: false, code: 'TurnLimit' }), status: 429 });
    });
    let sock = null;
    await ctx.routeWebSocket(/\/h\/chat\/ws/, ws => { sock = ws; ws.onMessage(() => ws.send(JSON.stringify({ op: 'ready' }))); });
    const page = await ctx.newPage(), blank = await ctx.newPage(), errors = [], log = {}, faults = [];
    page.on('pageerror', e => errors.push(String(e)));
    page.on('request', r => { if (r.method() === 'POST' && !r.url().includes('/h/chat/')) posts.push(new URL(r.url()).pathname); });
    if (process.env.SCREEN_FILE) await page.route('**/frontier/hud/nationchat.mjs*', async r => r.fulfill({ contentType: 'text/javascript', body: await readFile(process.env.SCREEN_FILE) }));
    await page.bringToFront();
    const open = async () => {
      await page.goto(`${NK.pageBase(port)}/frontier/index.html`, { timeout: 30_000 });
      await page.waitForFunction(() => /\d/.test(document.getElementById('bell-chip')?.textContent ?? '') && document.body.dataset.stage !== 'loading', null, { timeout: 60_000 });
      await until(page, async () => { const { FS } = await import('/frontier/fstate.mjs'); return FS.playReady && FS.meStatus === 'ready' && FS.wallet && Number.isInteger(FS.citizen?.faction); }, null, { timeout: 60_000 });
    };
    await open();
    // (the chat's answer names the page's own world and program: read from the page, which is then opened again)
    chat = await page.evaluate(async () => { const { FS } = await import('/frontier/fstate.mjs'); return { world: String(FS.season?.seasonId), program: FS.pin?.programId ?? '' }; });
    await open();
    await page.waitForFunction(() => { const t = document.getElementById('nchat-toggle'); return t && !t.hidden; });
    await page.waitForTimeout(800);
    // (the notices of a slow read are not the chat's)
    await page.evaluate(() => { const x = new CSSStyleSheet(); x.replaceSync('#feed, #mile-banner, #stale-banner, .banner.error { display: none !important; }'); document.adoptedStyleSheets = [...document.adoptedStyleSheets, x]; });
    // (while the states are looked at, the page's own next reads wait: they would put the viewer's nation back)
    await page.route(u => /^\/(h|gw)\//.test(u.pathname) && !u.pathname.startsWith('/h/chat/'), () => {}); await page.waitForTimeout(300);
    const me = await page.evaluate(async () => { const { FS } = await import('/frontier/fstate.mjs'); return FS.wallet.address; });
    const press = s => page.locator(`${PANEL} ${s}`).first().click();
    const look = async state => {
      await page.waitForTimeout(150);
      const m = await page.evaluate(measure, [PANEL, min, name === 'phone-low']);
      if (!m) { faults.push(`${state}: the panel is not on the screen`); return; }
      const [boxes, png] = await steady(page, PANEL, () => page.evaluate(inkNow, PANEL), () => page.screenshot(SHOTS ? { path: `${SHOTS}/${name}-${lang}-${state}.png` } : {}));
      m.contrast = await contrast(blank, png, boxes, scale); log[state] = m;
      for (const x of m.out) faults.push(`${state}: ${x}`);
      for (const [t, w, h] of m.small) faults.push(`${state}: a key of ${w} x ${h}: ${t}`);
      for (const x of m.broken) faults.push(`${state}: a word on two lines: ${x}`);
      for (const c of m.contrast) if (c.ratio < 4.5) faults.push(`${state}: contrast ${c.ratio}: ${c.t}`);
    };
    /** Give the page a wallet (or none) and a nation (or none); the chat is told as the page tells it, on its next tick. */
    const viewer = async (wallet, nation) => { await page.evaluate(async ([w, n]) => {
      const { FS, invalidate } = await import('/frontier/fstate.mjs'); globalThis.__was ??= { wallet: FS.wallet, citizen: FS.citizen };
      FS.wallet = w ? { ...globalThis.__was.wallet, address: globalThis.__was.wallet.address, signMessage: async () => ({ signature: new Uint8Array(64) }) } : null;
      FS.citizen = n ? globalThis.__was.citizen : null; invalidate('topbar', 'panel');
    }, [wallet, nation]); await page.waitForTimeout(700); };

    await viewer(false, false); await page.locator('#nchat-toggle').click(); await look('no-wallet');
    await viewer(true, false); await look('no-nation');
    await viewer(true, true); await look('gate');
    await press('.nchat-rules summary'); await look('gate-rules'); await press('.nchat-rules summary');
    await press('.nchat-open'); await page.waitForSelector(`${PANEL} .nchat-form:not([hidden])`);
    await look('empty');
    const say = m => sock.send(JSON.stringify({ op: 'msg', message: m }));
    for (let i = 0; i < 50 && !sock; i++) await page.waitForTimeout(100);
    for (const m of messagesOf(lang, me)) say(m);
    await page.waitForFunction(() => document.querySelectorAll('#nchat-panel .nchat-msg').length === 4);
    await look('talk');
    await press('.nchat-rules summary'); await look('talk-rules'); await press('.nchat-rules summary');
    await press('.nchat-report'); await look('report');
    await press('.nchat-report-no');
    await page.locator('#nchat-text').fill(lang === 'ja' ? '了解です' : 'Understood'); await press('.nchat-send'); await page.waitForTimeout(400); await look('refused');
    await press('.nchat-mute'); await press('.nchat-muted summary'); await look('muted');
    // closed, with more unread than the badge counts
    await press('.nchat-close'); for (let i = 0; i < 120; i++) say({ id: String(100 + i), wallet: B, turn: 123460, text: 'ok' });
    await page.waitForFunction(() => document.querySelector('.nchat-badge')?.textContent === '99+');
    const badge = await page.evaluate(() => {
      const R = e => e.getBoundingClientRect(), t = R(document.getElementById('nchat-toggle')), b = R(document.querySelector('.nchat-badge')), keys = [document.getElementById('bell-pill'), ...document.querySelector('#topbar .strip-r').querySelectorAll('button')].filter(e => e.checkVisibility()).map(R);
      return { inside: b.left >= t.left && b.right <= t.right, apart: keys.every((r, i) => !i || r.left >= keys[i - 1].right - 1), onScreen: keys.at(-1).right <= innerWidth, keys: keys.map(r => [r.left, r.width, r.height].map(Math.round)) };
    });
    if (SHOTS) await page.screenshot({ path: `${SHOTS}/${name}-${lang}-unread.png` });
    log.unread = badge; for (const k of ['inside', 'apart', 'onScreen']) if (!badge[k]) faults.push(`unread: the header's keys are not ${k}: ${JSON.stringify(badge)}`);
    if (SHOTS) await writeFile(`${SHOTS}/${name}-${lang}.json`, JSON.stringify({ faults, log }, null, 1));
    assert.deepEqual(faults, []);
    assert.deepEqual([errors, posts], [[], []]);
    await NK.assertKeyless(ctx, assert);
  } finally { await ctx.close(); }
}); });
