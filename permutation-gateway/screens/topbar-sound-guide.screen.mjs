// fix-topbar-sound-guide-1222 (verify-pr859's two notes), in a real browser on the keyless screens fixture (no chain, no key,
// no relay): in the right top-bar plaque the sound key keeps its 36 px (it was squeezed to 22-34 px from 760 to 1279 px),
// and the next-thing chip's count line ("Guide 2/5" / 「ガイド 2/5」) ends clear of the chip's arrow (at 760 px it ran 5 px
// onto it). The chat key's word and the language key's word stay apart as fix-topbar-gap-1222 left them (10 px or more).
// The chat is switched on by answering `/h/chat/info` for the page's own world (the herald's answer; nothing is signed
// or sent: every non-GET request is counted). The browser is muted and the page's own sound is off.
// Run from this folder: node --test topbar-sound-guide.screen.mjs      (TOPBAR_SOUND_PORT=<port> for a fixed port)
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { chromium } from 'playwright-core';
import { startServer } from './server.mjs';
import * as NK from './ws07/nokey-page.mjs';
import { LATEST_UNIX, HOME } from './world.mjs';
import { muted } from '../../scripts/browser/muted.mjs';

let srv, browser, base;
before(async () => {
  srv = await startServer({ keyless: true, port: Number(process.env.TOPBAR_SOUND_PORT) || 0 });
  srv.stage('holding');
  const port = Number(new URL(srv.url).port);
  base = NK.pageBase(port);
  browser = await chromium.launch(muted(NK.launchOptions(port)));
});
after(async () => { await browser?.close(); await srv?.close(); });

/** The right plaque as the page lays it out: its visible children, the sound key, the chip's count line and arrow, the two words. */
function readStrip() {
  const vis = e => { if (!e || e.hidden || !e.getClientRects().length) return false; const cs = getComputedStyle(e); return cs.display !== 'none' && cs.visibility !== 'hidden'; };
  const R = r => ({ l: r.left, r: r.right, t: r.top, b: r.bottom, w: r.width, h: r.height });
  const ink = e => { if (!e || !vis(e) || !e.firstChild) return null; const g = document.createRange(); g.selectNodeContents(e); return R(g.getBoundingClientRect()); };
  const strip = document.querySelector('#topbar .strip-r'), kids = [...strip.children].filter(vis);
  const sound = document.getElementById('sound-btn'), list = document.getElementById('next-steps'), chip = document.getElementById('attn-pill');
  const kicker = chip?.querySelector('.next-kicker'), go = chip?.querySelector('.next-go'), disc = chip?.querySelector('.next-ic');
  const label = document.querySelector('#nchat-toggle .nchat-toggle-label'), lang = document.querySelector('#lang-box [data-lang-toggle]');
  const s = vis(sound) ? R(sound.getBoundingClientRect()) : null;
  return {
    vw: innerWidth, strip: R(strip.getBoundingClientRect()), dialRight: document.getElementById('bell-pill').getBoundingClientRect().right,
    kids: kids.map(e => ({ id: e.id || e.className, ...R(e.getBoundingClientRect()) })),
    sound: s, soundOnTop: s ? document.elementFromPoint((s.l + s.r) / 2, (s.t + s.b) / 2)?.closest('button')?.id ?? null : null,
    list: vis(list) ? R(list.getBoundingClientRect()) : null, chip: vis(chip) ? R(chip.getBoundingClientRect()) : null,
    kickerText: kicker?.textContent ?? '', kicker: ink(kicker), go: go && vis(go) ? R(go.getBoundingClientRect()) : null, disc: disc && vis(disc) ? R(disc.getBoundingClientRect()) : null,
    label: ink(label), langInk: ink(lang),
  };
}

async function openPage(w, h, phone, lang) {
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, locale: lang === 'en' ? 'en-US' : 'ja-JP', timezoneId: 'UTC', ...(phone ? { isMobile: true, hasTouch: true, deviceScaleFactor: 2 } : {}) });
  await NK.prepare(ctx, srv.viewer, { lang });
  // (the page's own sound off, and anything that would play is muted — over the browser's --mute-audio)
  await ctx.addInitScript(() => {
    try { localStorage.setItem('ps-ffx:v1', JSON.stringify({ v: 1, muted: true })); localStorage.setItem('wylls-bgm:v1', JSON.stringify({ v: 1, on: false })); localStorage.setItem('wylls-bell:v1', JSON.stringify({ v: 1, on: false })); } catch {}
    document.addEventListener('play', e => { if (e.target && 'muted' in e.target) e.target.muted = true; }, true);
  });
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
  await open();
  // (the herald's chat answer names the page's own world and program: read from the page, then the page is opened again)
  chat = await page.evaluate(async () => { const { FS } = await import('/frontier/fstate.mjs'); return { world: String(FS.season?.seasonId), program: FS.pin?.programId ?? '' }; });
  await open();
  await page.waitForFunction(() => { const t = document.getElementById('nchat-toggle'); return t && !t.hidden; });
  await page.waitForTimeout(300);
  return { ctx, page, errors, posts };
}

// [width, height, phone, the least room between the count line and the arrow, the least room between the two words]
const SIZES = [[760, 400, true, 8, 10], [812, 375, true, 8, 10], [844, 390, true, 8, 10], [932, 430, true, 8, 10], [1024, 768, false, 8, 10], [1100, 700, false, 8, 10], [1280, 800, false, 8, 12]];
for (const [w, h, phone, room, words] of SIZES) for (const lang of ['en', 'ja']) test(`${w} × ${h} (${lang}): the sound key is 36 px wide; the chip's count line ends ${room} px or more before its arrow; the two words ${words} px or more apart; no key lies on another or off the screen`, async () => {
  const { ctx, page, errors, posts } = await openPage(w, h, phone, lang);
  try {
    const m = await page.evaluate(readStrip);
    assert.ok(m.sound && m.list && m.chip, 'the next thing, the steps and the sound key stand in the plaque');
    assert.ok(Math.abs(m.sound.w - 36) <= .5 && Math.abs(m.sound.h - 36) <= .5, `the sound key: ${m.sound.w.toFixed(1)} × ${m.sound.h.toFixed(1)}`);
    assert.ok(Math.abs(m.list.w - 36) <= .5, `the steps key: ${m.list.w.toFixed(1)}`);
    assert.equal(m.soundOnTop, 'sound-btn', 'nothing lies over the sound key\'s middle');
    assert.equal(m.kickerText, lang === 'en' ? 'Guide 2/5' : 'ガイド 2/5');
    assert.ok(m.kicker && m.go && m.disc, 'the chip shows its disc, its count line and its arrow');
    assert.ok(m.go.l - m.kicker.r >= room, `room between the count line and the arrow: ${(m.go.l - m.kicker.r).toFixed(1)} px`);
    assert.ok(m.kicker.l - m.disc.r >= 3.5, `room between the disc and the count line: ${(m.kicker.l - m.disc.r).toFixed(1)} px`);
    assert.ok(m.go.r <= m.chip.r && m.disc.l >= m.chip.l, 'the disc and the arrow stand inside the chip');
    assert.ok(m.label && m.langInk && m.langInk.l - m.label.r >= words, `room between the chat word and the language word: ${(m.langInk.l - m.label.r).toFixed(1)} px`);
    assert.ok(m.kids.length >= 5, `the next thing, the steps, sound, chat, language: ${m.kids.map(k => k.id).join(' ')}`);
    for (let i = 1; i < m.kids.length; i++) assert.ok(m.kids[i].l - m.kids[i - 1].r >= 2.5, `${m.kids[i - 1].id} → ${m.kids[i].id}: ${(m.kids[i].l - m.kids[i - 1].r).toFixed(1)} px`);
    assert.ok(m.kids[0].l >= m.strip.l && m.kids.at(-1).r <= m.strip.r, 'every key stands on the plaque');
    assert.ok(m.strip.r <= m.vw && m.strip.l - m.dialRight >= 7.5, `the plaque stands right of the dial, on the screen (${m.strip.l}–${m.strip.r}, dial ${m.dialRight}, screen ${m.vw})`);
    // (the next-thing chip is the one that gives way: it keeps at least a third of the plaque)
    assert.ok(m.chip.w >= m.strip.w / 3.2, `the next-thing chip keeps its room: ${m.chip.w.toFixed(1)} of ${m.strip.w}`);
    if (w >= 1280) {
      // (1280 px and wider is as it was before this fix: the same chip, keys and plaque)
      assert.equal(Math.round(m.chip.w * 10), lang === 'en' ? 3036 : 2597, 'the chip\'s width at 1280');
      assert.equal(Math.round(m.strip.l * 10), lang === 'en' ? 7313 : 7803, 'the plaque\'s left edge at 1280');
      assert.equal(Math.round(m.go.w), 18);
    }
    assert.deepEqual(errors, []);
    assert.deepEqual(posts, [], 'nothing is sent');
  } finally { await ctx.close(); }
});

for (const lang of ['en', 'ja']) test(`667 × 375 (${lang}): the phone strip is as before — the sound key is the 44 px touch target, no chip in the bar`, async () => {
  const { ctx, page, errors } = await openPage(667, 375, true, lang);
  try {
    const m = await page.evaluate(readStrip);
    assert.equal(Math.round(m.sound.w), 44);
    assert.equal(Math.round(m.sound.h), 44);
    assert.equal(m.chip, null);
    for (let i = 1; i < m.kids.length; i++) assert.ok(m.kids[i].l - m.kids[i - 1].r >= -.5, `${m.kids[i - 1].id} → ${m.kids[i].id}`);
    assert.ok(m.strip.r <= m.vw && m.strip.l >= m.dialRight);
    assert.deepEqual(errors, []);
  } finally { await ctx.close(); }
});
