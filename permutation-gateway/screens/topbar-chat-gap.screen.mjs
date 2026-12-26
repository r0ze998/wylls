// fix-topbar-gap-1222 (D-playlocal-823-main-5), in a real browser on the keyless screens fixture (no chain, no key, no
// relay): in the right top-bar plaque the chat key's word ("Chat" / 「国の話」) stays inside its key and clear of the
// language key's word ("日本語" / "EN"). Seen on a play-local world at 844 × 390 (EN): the plaque's room is capped, the
// chat key was squeezed below its word, and "Chat" ran 11 px out of its key and ended 1 px before "日本語"; at 760–812
// the two words lay over each other. The chat is switched on by answering `/h/chat/info` for the page's own world (the
// herald's answer; nothing is signed or sent: every non-GET request is counted).
// Run from this folder: node --test topbar-chat-gap.screen.mjs      (TOPBAR_GAP_PORT=<port> for a fixed port)
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { chromium } from 'playwright-core';
import { startServer } from './server.mjs';
import * as NK from './ws07/nokey-page.mjs';
import { LATEST_UNIX, HOME } from './world.mjs';
import { muted } from '../../scripts/browser/muted.mjs';

let srv, browser, base;
before(async () => {
  srv = await startServer({ keyless: true, port: Number(process.env.TOPBAR_GAP_PORT) || 0 });
  srv.stage('holding');
  const port = Number(new URL(srv.url).port);
  base = NK.pageBase(port);
  browser = await chromium.launch(muted(NK.launchOptions(port)));
});
after(async () => { await browser?.close(); await srv?.close(); });

/** The right plaque as the page lays it out: its visible children, the chat key's word and the language key's word. */
function readStrip() {
  const vis = e => { if (!e || e.hidden || !e.getClientRects().length) return false; const cs = getComputedStyle(e); return cs.display !== 'none' && cs.visibility !== 'hidden'; };
  const R = r => ({ l: r.left, r: r.right, w: r.width });
  const ink = e => { if (!e || !vis(e) || !e.firstChild) return null; const g = document.createRange(); g.selectNodeContents(e); return R(g.getBoundingClientRect()); };
  const strip = document.querySelector('#topbar .strip-r'), kids = [...strip.children].filter(vis);
  const toggle = document.getElementById('nchat-toggle'), label = toggle?.querySelector('.nchat-toggle-label'), lang = document.querySelector('#lang-box [data-lang-toggle]');
  return {
    vw: innerWidth, strip: R(strip.getBoundingClientRect()), dialRight: document.getElementById('bell-pill').getBoundingClientRect().right,
    kids: kids.map(e => ({ id: e.id || e.className, ...R(e.getBoundingClientRect()) })),
    toggle: toggle && vis(toggle) ? R(toggle.getBoundingClientRect()) : null, labelShown: !!label && vis(label), labelText: label?.textContent ?? '',
    label: ink(label), lang: R(lang.getBoundingClientRect()), langInk: ink(lang), langText: lang.textContent,
  };
}

// [width, height, phone, the least room between the two words]
const SIZES = [[844, 390, true, 8], [932, 430, true, 8], [760, 400, true, 8], [812, 375, true, 8], [1024, 768, false, 8], [1366, 768, false, 12]];
for (const [w, h, phone, least] of SIZES) for (const lang of ['en', 'ja']) test(`${w} × ${h} (${lang}): the chat key's word stays in its key, ${least} px or more before the language key's word; no key lies on another or off the screen`, async () => {
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, locale: lang === 'en' ? 'en-US' : 'ja-JP', timezoneId: 'UTC', ...(phone ? { isMobile: true, hasTouch: true, deviceScaleFactor: 2 } : {}) });
  await NK.prepare(ctx, srv.viewer, { lang });
  let chat = null;
  await ctx.route(u => u.pathname === '/h/chat/info', r => chat
    ? r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, ...chat, turn: 1 }) })
    : r.fulfill({ status: 404, contentType: 'application/json', body: '{"ok":false,"code":"ChatOff"}' }));
  const page = await ctx.newPage();
  const errors = [], posts = [];
  page.on('pageerror', e => errors.push(e.message));
  page.on('request', r => { if (r.method() !== 'GET' && r.method() !== 'HEAD') posts.push(`${r.method()} ${new URL(r.url()).pathname}`); });
  const open = async () => {
    await page.clock.setFixedTime(new Date(LATEST_UNIX * 1000 + 500));
    await page.goto(`${base}/frontier/index.html?at=${HOME.p},${HOME.q},${HOME.tile},1.0`);
    await page.waitForFunction(() => /\d/.test(document.getElementById('bell-chip')?.textContent ?? '') && document.body.dataset.stage !== 'loading');
  };
  try {
    await open();
    // (the herald's chat answer names the page's own world and program: read from the page, then the page is opened again)
    chat = await page.evaluate(async () => { const { FS } = await import('/frontier/fstate.mjs'); return { world: String(FS.season?.seasonId), program: FS.pin?.programId ?? '' }; });
    await open();
    await page.waitForFunction(() => { const t = document.getElementById('nchat-toggle'); return t && !t.hidden; });
    await page.waitForTimeout(300);
    const m = await page.evaluate(readStrip);
    assert.ok(m.toggle && m.labelShown, 'the chat key shows its word at 760 px and wider');
    assert.equal(m.labelText, lang === 'en' ? 'Chat' : '国の話');
    assert.equal(m.langText.trim(), lang === 'en' ? '日本語' : 'EN');
    assert.ok(m.label.r <= m.toggle.r + .5, `the word ends inside its key (word ${m.label.r}, key ${m.toggle.r})`);
    assert.ok(m.langInk.l - m.label.r >= least, `room between the two words: ${(m.langInk.l - m.label.r).toFixed(1)} px`);
    assert.ok(m.kids.length >= 5, `the next thing, the steps, sound, chat, language: ${m.kids.map(k => k.id).join(' ')}`);
    for (let i = 1; i < m.kids.length; i++) assert.ok(m.kids[i].l - m.kids[i - 1].r >= 2.5, `${m.kids[i - 1].id} → ${m.kids[i].id}: ${(m.kids[i].l - m.kids[i - 1].r).toFixed(1)} px`);
    assert.ok(m.kids[0].l >= m.strip.l && m.kids.at(-1).r <= m.strip.r, 'every key stands on the plaque');
    assert.ok(m.strip.r <= m.vw && m.strip.l >= m.dialRight, `the plaque stands right of the dial, on the screen (${m.strip.l}–${m.strip.r}, dial ${m.dialRight}, screen ${m.vw})`);
    // (the next-thing chip is the one that gives way: it keeps at least a third of the plaque)
    assert.ok(m.kids[0].w >= m.strip.w / 3.2, `the next-thing chip keeps its room: ${m.kids[0].w.toFixed(1)} of ${m.strip.w}`);
    assert.deepEqual(errors, []);
    assert.deepEqual(posts, [], 'nothing is sent');
  } finally { await ctx.close(); }
});

for (const lang of ['en', 'ja']) test(`667 × 375 (${lang}): on the phone strip the chat key is its quill alone, beside the language key`, async () => {
  const ctx = await browser.newContext({ viewport: { width: 667, height: 375 }, locale: lang === 'en' ? 'en-US' : 'ja-JP', timezoneId: 'UTC', isMobile: true, hasTouch: true, deviceScaleFactor: 2 });
  await NK.prepare(ctx, srv.viewer, { lang });
  let chat = null;
  await ctx.route(u => u.pathname === '/h/chat/info', r => chat
    ? r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, ...chat, turn: 1 }) })
    : r.fulfill({ status: 404, contentType: 'application/json', body: '{"ok":false,"code":"ChatOff"}' }));
  const page = await ctx.newPage();
  const open = async () => {
    await page.clock.setFixedTime(new Date(LATEST_UNIX * 1000 + 500));
    await page.goto(`${base}/frontier/index.html?at=${HOME.p},${HOME.q},${HOME.tile},1.0`);
    await page.waitForFunction(() => /\d/.test(document.getElementById('bell-chip')?.textContent ?? '') && document.body.dataset.stage !== 'loading');
  };
  try {
    await open();
    chat = await page.evaluate(async () => { const { FS } = await import('/frontier/fstate.mjs'); return { world: String(FS.season?.seasonId), program: FS.pin?.programId ?? '' }; });
    await open();
    await page.waitForFunction(() => { const t = document.getElementById('nchat-toggle'); return t && !t.hidden; });
    await page.waitForTimeout(300);
    const m = await page.evaluate(readStrip);
    assert.equal(m.labelShown, false, 'no word under 760 px');
    assert.equal(Math.round(m.toggle.w), 44, 'the chat key keeps the phone target');   // (36 until p3-nationchat-phone-readability-1225)
    assert.ok(Math.round(m.lang.w) >= 44, 'the language key keeps the phone target');
    for (let i = 1; i < m.kids.length; i++) assert.ok(m.kids[i].l - m.kids[i - 1].r >= -.5, `${m.kids[i - 1].id} → ${m.kids[i].id}`);
    assert.ok(m.strip.r <= m.vw && m.strip.l >= m.dialRight);
  } finally { await ctx.close(); }
});
