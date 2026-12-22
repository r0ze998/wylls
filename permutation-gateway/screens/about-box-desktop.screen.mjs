// fix-about-box-desktop-1223 (reports/fix-about-box-sideways-1222.md D-…-2 and D-…-3), in a real browser on the keyless
// screens fixture (no chain, no key, no relay, no cargo build): on a wide screen the folded play-local note ("About this
// test world", flocalplay-session.mjs) must not lie under a milestone's line (1024 × 768) nor under an open card of the
// bar (1024 × 768, 1280 × 800, 1366 × 768), and its Details key stays in reach.
// - The note is mounted with the module's own mountSessionNotice and laid out by local play's own stylesheet
//   (flocalplay.css, linked as flocalplay.mjs links it), then folded as the first village folds it (`settled`).
// - The card is the page's own Train card, opened by pressing the village and the bar's Train key.
// - The milestone's line is a FIXTURE of the page's own line: app.mjs showMilestone is not exported, so the element is
//   made here as it makes it (`<div id="mile-banner" class="mile-banner" role="status">` in body) and filled by the
//   page's own hud/milestones.mjs renderBanner. Its place and size come from frontier.css alone.
// Nothing is sent: every non-GET request is counted. The browser is muted and the page's own sound is off.
// Run from this folder: node --test about-box-desktop.screen.mjs
//   ABOUT_BOX_PORT=<port>   a fixed port for the fixture server
//   ABOUT_BOX_CSS=<file>    serve this file as /frontier/flocalplay.css (main's copy: the checks then FAIL — the "before")
//   SHOT_DIR=<dir>          screenshots; ABOUT_BOX_LOG=1 prints every measurement
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { chromium } from 'playwright-core';
import { startServer } from './server.mjs';
import * as NK from './ws07/nokey-page.mjs';
import { LATEST_UNIX, HOME } from './world.mjs';
import { muted } from '../../scripts/browser/muted.mjs';

const CSS = process.env.ABOUT_BOX_CSS ? readFileSync(process.env.ABOUT_BOX_CSS, 'utf8') : null;
let srv, browser, base;
before(async () => {
  srv = await startServer({ keyless: true, port: Number(process.env.ABOUT_BOX_PORT) || 0 });
  srv.stage('holding');
  const port = Number(new URL(srv.url).port);
  base = NK.pageBase(port);
  browser = await chromium.launch(muted(NK.launchOptions(port)));
});
after(async () => { await browser?.close(); await srv?.close(); });

/** The note, the line and the card as the page lays them out, and what is on top at the middle of each key. */
function read() {
  const vis = e => { if (!e || e.hidden || !e.getClientRects().length) return false; const cs = getComputedStyle(e); return cs.display !== 'none' && cs.visibility !== 'hidden'; };
  const R = e => { if (!vis(e)) return null; const r = e.getBoundingClientRect(); return { l: Math.round(r.left), t: Math.round(r.top), r: Math.round(r.right), b: Math.round(r.bottom) }; };
  const top = e => { if (!vis(e)) return null; const r = e.getBoundingClientRect(), t = document.elementFromPoint((r.left + r.right) / 2, (r.top + r.bottom) / 2); return !!t && e.contains(t); };
  const note = document.getElementById('local-play-session'), line = document.getElementById('mile-banner'), card = document.getElementById('hand-pop');
  const key = note.querySelector('.local-play-session-fold'), words = note.querySelector('.local-play-session-short');
  return {
    vw: innerWidth, fold: note.dataset.fold, sideways: document.body.classList.contains('dpl-sideways-ok'), drawer: document.body.dataset.drawer ?? '',
    note: R(note), words: vis(words), title: R(note.querySelector('.local-play-session-title')), key: R(key), keyOnTop: top(key), keyText: key.textContent,
    line: R(line), lineX: R(line?.querySelector('[data-act="mile-close"]')), lineXOnTop: top(line?.querySelector('[data-act="mile-close"]')),
    card: card && card.dataset.mode === 'card' ? R(card) : null, cardPop: card?.dataset.pop ?? '', cardX: R(card?.querySelector('.pop-x')), cardXOnTop: top(card?.querySelector('.pop-x')),
    wait: R(document.querySelector('.rail .waitp')),
  };
}
const over = (a, b) => !!a && !!b && Math.min(a.r, b.r) > Math.max(a.l, b.l) && Math.min(a.b, b.b) > Math.max(a.t, b.t);
const box = r => r ? `${r.l}–${r.r} × ${r.t}–${r.b}` : 'none';

async function tileAt(page, at) {
  await page.evaluate(async () => {
    if (window.__map) return;
    const { FrontierMap } = await import('/frontier/map/fmap.mjs');
    const P = FrontierMap.prototype, draw = P.draw;
    P.draw = function (...a) { window.__map = this; return draw.apply(this, a); };
    for (let i = 0; i < 80 && !window.__map; i++) { window.dispatchEvent(new Event('resize')); await new Promise(r => setTimeout(r, 50)); }
  });
  return page.evaluate(async at => {
    const m = window.__map, frame = () => new Promise(r => requestAnimationFrame(r));
    for (let still = 0, i = 0; still < 10 && i < 400; i++) { await frame(); still = m.cam.moving || m.reachFly ? 0 : still + 1; }
    const { tileHex } = await import('/frontier/fgeo.mjs');
    const { project } = await import('/map.mjs');
    const h = tileHex(at.p, at.q, at.tile), c = project(h.q, h.r);
    return m.project(c.x, c.y);
  }, at);
}
/** A person-like press: down, a short hold, up, at one point. */
const pressAt = async (page, p) => { await page.mouse.move(p.x, p.y); await page.mouse.down(); await page.waitForTimeout(90); await page.mouse.up(); };
const pressBox = (page, r) => pressAt(page, { x: (r.l + r.r) / 2, y: (r.t + r.b) / 2 });

async function openPage(w, h, lang) {
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, locale: lang === 'en' ? 'en-US' : 'ja-JP', timezoneId: 'UTC' });
  await NK.prepare(ctx, srv.viewer, { lang });
  // (the page's own sound off, and anything that would play is muted — over the browser's --mute-audio)
  await ctx.addInitScript(() => {
    try { localStorage.setItem('ps-ffx:v1', JSON.stringify({ v: 1, muted: true })); localStorage.setItem('wylls-bgm:v1', JSON.stringify({ v: 1, on: false })); localStorage.setItem('wylls-bell:v1', JSON.stringify({ v: 1, on: false })); } catch {}
    document.addEventListener('play', e => { if (e.target && 'muted' in e.target) e.target.muted = true; }, true);
  });
  if (CSS !== null) await ctx.route(u => u.pathname === '/frontier/flocalplay.css', r => r.fulfill({ status: 200, contentType: 'text/css; charset=utf-8', body: CSS }));
  const page = await ctx.newPage();
  const errors = [], posts = [];
  page.on('pageerror', e => errors.push(e.message));
  page.on('request', r => { if (r.method() !== 'GET' && r.method() !== 'HEAD') posts.push(`${r.method()} ${new URL(r.url()).pathname}`); });
  await page.clock.setFixedTime(new Date(LATEST_UNIX * 1000 + 500));
  await page.goto(`${base}/frontier/index.html?at=${HOME.p},${HOME.q},${HOME.tile},1.0`);
  await page.waitForFunction(() => /\d/.test(document.getElementById('bell-chip')?.textContent ?? '') && document.body.dataset.stage !== 'loading');
  await page.locator('#frontier-map[data-lod="tile"]').waitFor();
  await page.evaluate(async () => {
    const { FS } = await import('/frontier/fstate.mjs');
    for (let i = 0; i < 120 && !(FS.holdings ?? []).length; i++) await new Promise(r => setTimeout(r, 250));
    // (local play links its own stylesheet — flocalplay.mjs —, which places the note: linked the same way)
    const sheet = document.createElement('link'); sheet.rel = 'stylesheet'; sheet.href = '/frontier/flocalplay.css';
    await new Promise(r => { sheet.onload = r; sheet.onerror = r; document.head.append(sheet); });
    const { mountSessionNotice } = await import('/frontier/flocalplay-session.mjs');
    mountSessionNotice({ doc: document, win: window }).settled();
  });
  await page.waitForFunction(() => document.getElementById('local-play-session')?.dataset.fold === 'folded');
  // (the left column is laid out again under the new note: hud/livehud.mjs underOf)
  await page.waitForTimeout(800);
  /** The fixture line (see the head of this file), up or down. */
  const line = on => page.evaluate(async on => {
    let el = document.getElementById('mile-banner');
    if (!on) { if (el) el.hidden = true; return; }
    const { FS } = await import('/frontier/fstate.mjs');
    const M = await import('/frontier/hud/milestones.mjs');
    const h = FS.holdings[0];
    if (!el) { el = document.createElement('div'); el.id = 'mile-banner'; el.className = 'mile-banner'; el.setAttribute('role', 'status'); document.body.appendChild(el); }
    el.innerHTML = String(M.renderBanner({ id: 'first-holding', kind: 'first-holding', p: h.p, q: h.q, site: h.site, tier: 0 }, FS.citizen?.faction));
    el.hidden = false;
  }, on).then(() => page.waitForTimeout(700));
  const shot = name => process.env.SHOT_DIR ? page.screenshot({ path: `${process.env.SHOT_DIR}/${w}x${h}-${lang}-${name}.png` }) : null;
  const see = async name => { const s = await page.evaluate(read); if (process.env.ABOUT_BOX_LOG) console.log(`[${w}x${h} ${lang}] ${name}: note ${box(s.note)} words ${s.words} key ${box(s.key)} onTop ${s.keyOnTop} | line ${box(s.line)} | card ${s.cardPop} ${box(s.card)} | wait ${box(s.wait)}`); await shot(name); return s; };
  return { ctx, page, errors, posts, line, see };
}

/** Details opens the whole note and the same key folds it again (pressed as a person would, at the key's middle). */
async function pressDetails(page, s) {
  await pressBox(page, s.key);
  const opened = await page.waitForFunction(() => document.getElementById('local-play-session')?.dataset.fold === 'open', null, { timeout: 3000 }).then(() => true, () => false);
  if (!opened) return { opened, folded: false };
  await page.evaluate(() => document.querySelector('#local-play-session .local-play-session-fold').click());
  const folded = await page.waitForFunction(() => document.getElementById('local-play-session')?.dataset.fold === 'folded', null, { timeout: 3000 }).then(() => true, () => false);
  return { opened, folded };
}

// (800 × 600 and 1920 × 1080: the narrow and the wide end of the same rules)
const SIZES = [[800, 600], [1024, 768], [1280, 800], [1366, 768], [1920, 1080]];
for (const [w, h] of SIZES) for (const lang of ['en', 'ja']) test(`${w} × ${h} (${lang}): the folded note stands clear of a milestone's line and of an open card of the bar; its Details key is on top and works; the words return`, async () => {
  const { ctx, page, errors, posts, line, see } = await openPage(w, h, lang);
  try {
    // ── 1. nothing over it: the note as it always was (340 px, its words shown)
    const plain = await see('1-plain');
    assert.equal(plain.sideways, false, 'a wide screen, not a phone held sideways');
    assert.deepEqual([plain.note.l, plain.note.r, plain.note.t], [12, 352, 116], `the folded note's place: ${box(plain.note)}`);
    assert.equal(plain.words, true, 'its words are shown');

    // ── 2. a milestone's line (D-…-2)
    await line(true);
    const band = await see('2-line');
    assert.ok(band.line, 'the line stands');
    assert.equal((band.line.l + band.line.r) / 2, w / 2, `the line is in the middle: ${box(band.line)}`);
    assert.equal(over(band.note, band.line), false, `the note ${box(band.note)} is not under the line ${box(band.line)}`);
    if (band.line.l < 360) {
      assert.ok(band.note.r <= band.line.l - 8, `8 px or more between the note ${box(band.note)} and the line ${box(band.line)}`);
      // (960 px and wider: narrower, its words wrapped; under that the room is too small for them — title and key, as high as before)
      assert.equal(band.words, w >= 960, w >= 960 ? 'beside the line the note keeps its words' : 'beside the line the note is its title and its key');
      assert.ok(band.note.b >= plain.note.b, `the note is no shorter than before (the left column starts under it): ${box(band.note)}`);
      if (w < 960) assert.equal(band.note.b, plain.note.b, 'title and key: the same foot as before');
    } else {
      assert.deepEqual(band.note, plain.note, 'with room left of the line the note is as before');
      assert.equal(band.words, true, 'and keeps its words');
    }
    if (band.wait) assert.equal(over(band.wait, band.line), false, `"While you wait" ${box(band.wait)} is not under the line ${box(band.line)}`);
    assert.equal(band.keyOnTop, true, 'Details is on top at its middle');
    assert.equal(band.lineXOnTop, true, 'the line\'s own close key is on top at its middle');
    assert.ok(band.title.l >= band.note.l && band.title.r <= band.note.r && band.key.r <= band.note.r, 'the title and the key are inside the note (nothing cut)');
    if (band.wait) assert.equal(over(band.note, band.wait), false, `the note ${box(band.note)} is not over "While you wait" ${box(band.wait)}`);
    assert.deepEqual(await pressDetails(page, band), { opened: true, folded: true }, 'Details opens the note, the same key folds it');
    // (the same beside an open drawer: under 1280 px the note has a rule of its own there)
    await page.locator('[data-tab="marches"]').first().click();
    await page.waitForFunction(() => document.body.dataset.drawer === 'open');
    await page.waitForTimeout(400);
    const drawer = await see('2b-line-drawer');
    assert.equal(over(drawer.note, drawer.line), false, `drawer open: the note ${box(drawer.note)} is not under the line ${box(drawer.line)}`);
    await page.keyboard.press('Escape');
    await page.waitForFunction(() => document.body.dataset.drawer !== 'open');
    await line(false);
    const back = await see('2c-line-gone');
    assert.deepEqual([back.note, back.words], [plain.note, true], 'the line gone: the note and its words are back');

    // ── 3. an open card of the bar (D-…-3): the village pressed, then Train
    await pressAt(page, await tileAt(page, HOME));
    await page.locator('#hand [data-hand="train"]').waitFor();
    await page.waitForTimeout(600);
    const bar = await see('3-bar');
    assert.deepEqual([bar.note, bar.words], [plain.note, true], 'the bar alone changes nothing of the note');
    await page.locator('#hand [data-hand="train"]').first().click();
    await page.waitForFunction(() => { const p = document.getElementById('hand-pop'); return p?.dataset.pop === 'train' && p.dataset.mode === 'card' && !p.hidden; });
    await page.locator('#hand-pop .unit-tok').first().waitFor();
    await page.waitForTimeout(500);
    const card = await see('4-card');
    assert.ok(card.card, 'the Train card is open');
    assert.equal(over(card.note, card.card), false, `the note ${box(card.note)} is not under the card ${box(card.card)}`);
    if (w < 1660) {
      assert.ok(card.note.b <= 148, `the note ends above any card's highest top, y 148: ${box(card.note)}`);
      assert.equal(card.words, false, 'while a card is open the note is its title and its key');
    } else {
      // (1660 px and wider: the card begins right of the note even beside an open drawer; the note keeps its words)
      assert.ok(card.card.l >= card.note.r + 8, `the card ${box(card.card)} begins right of the note ${box(card.note)}`);
      assert.deepEqual([card.note, card.words], [plain.note, true], 'the note is as before');
    }
    assert.equal(card.keyOnTop, true, 'Details is on top at its middle');
    assert.equal(card.cardXOnTop, true, 'the card\'s own close key is on top at its middle');
    assert.ok(card.key.t >= card.note.t && card.key.b <= card.note.b && card.title.b <= card.note.b, 'the title and the key inside the note');
    const pressed = await pressDetails(page, card);
    assert.equal(pressed.opened, true, 'Details opens the note with a card open');
    // (a press outside the card may close it: the card is opened again if so, then closed by its own key)
    if (pressed.folded && await page.evaluate(() => { const p = document.getElementById('hand-pop'); return p?.dataset.pop === 'train' && !p.hidden; })) {
      const again = await see('4b-card-after-details');
      assert.equal(over(again.note, again.card), false, 'folded again under the open card: still clear of it');
      await pressBox(page, again.cardX);
    }
    await page.waitForFunction(() => { const p = document.getElementById('hand-pop'); return !p || p.hidden || !p.dataset.pop; }, null, { timeout: 5000 }).catch(() => {});
    await page.evaluate(() => { const n = document.getElementById('local-play-session'); if (n.dataset.fold !== 'folded') n.querySelector('.local-play-session-fold').click(); });
    await page.waitForTimeout(400);
    const end = await see('5-card-gone');
    if (!end.card) assert.deepEqual([end.note, end.words], [plain.note, true], 'the card gone: the note and its words are back');
    assert.deepEqual(posts.filter(x => !x.endsWith('/f/nudge')), [], 'nothing sent');
    assert.deepEqual(errors, []);
  } finally { await ctx.close(); }
});
