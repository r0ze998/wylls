// On a phone the order card opens low, its body folded away. With no destination chosen yet that body held the only choices
// there are — the nearby places — and nothing said so: "Choose land to march to" opened a card with a Cancel button (lane 6,
// playtest problem 2 of 2026-12-26). They stand in one row above the foot now: this check opens the card as a player does,
// on the real game page over the fixture server (a FIXTURE herald, no chain, no key), at 390 x 844 and 375 x 667 in both
// languages, and presses one. Then the War's own words: a host whose stamina is back only after the war says so in the foot, which
// is all the card shows at its lowest, and the button that sends stays in reach. Muted; nothing is sent. Not run in CI.
// (launch-lane7, 2026-12-30) The row, and one press, on a phone held sideways too, 667 x 375 and 568 x 320, at every height of the sheet: the foot lay over the places there.
//   PORT=<port> (default: any free one)   SHOTS=<directory for pictures>
//   CSS_FILE=<another frontier.css to try instead: the one before this change shows the fault>
import { describe, test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdir, readFile } from 'node:fs/promises';
import { chromium } from 'playwright-core';
import { startServer } from './server.mjs';
import * as NK from './ws07/nokey-page.mjs';
import { LATEST_UNIX } from './world.mjs';
import { muted } from '../../scripts/browser/muted.mjs';

const SHOTS = process.env.SHOTS ?? null;
let srv, browser, port;
before(async () => {
  srv = await startServer({ port: Number(process.env.PORT ?? 0), keyless: true }); srv.stage('holding'); port = Number(new URL(srv.url).port);
  browser = await chromium.launch(muted(NK.launchOptions(port))); if (SHOTS) await mkdir(SHOTS, { recursive: true });
});
after(async () => { await browser?.close(); await srv?.close(); });

function quiet() {
  try { localStorage.setItem('ps-ffx:v1', JSON.stringify({ v: 1, muted: true })); localStorage.setItem('wylls-bgm:v1', JSON.stringify({ v: 1, on: false })); localStorage.setItem('wylls-bell:v1', JSON.stringify({ v: 1, on: false })); } catch { /* no storage: the browser is muted anyway */ }
  for (const C of [globalThis.AudioContext, globalThis.webkitAudioContext].filter(Boolean)) C.prototype.resume = () => Promise.resolve();
}

/** The row and the foot as drawn: which buttons a finger can reach without moving anything. */
function measure() {
  const sheet = document.getElementById('panel'), body = sheet.querySelector('.order-body'), foot = sheet.querySelector('.order-foot');
  const reach = b => { const r = b.getBoundingClientRect(), x = Math.min(r.right, innerWidth) / 2 + Math.max(r.left, 0) / 2, y = (r.top + r.bottom) / 2; return r.width > 0 && r.height > 0 && x > 0 && x < innerWidth && b.contains(document.elementFromPoint(x, y)); };
  const row = [...sheet.querySelectorAll('.quick-dest button')], tabs = document.querySelector('.tabs').getBoundingClientRect(), f = foot.getBoundingClientRect();
  return { sheet: sheet.dataset.sheet, all: row.length, reach: row.filter(reach).length, tall: Math.min(...row.map(b => b.getBoundingClientRect().height)), lines: new Set(row.filter(b => b.checkVisibility()).map(b => Math.round(b.getBoundingClientRect().top))).size,
    shown: [...body.children].filter(e => e.checkVisibility()).map(e => e.className), keys: [...foot.querySelectorAll('button')].filter(b => b.checkVisibility()).length, foot: [...foot.querySelectorAll('button')].filter(b => b.checkVisibility()).every(reach), clear: f.bottom <= tabs.top + 1, map: Math.round(sheet.getBoundingClientRect().top), wide: document.documentElement.scrollWidth <= innerWidth };
}

/** A line of the foot — the host's last march, for `left` turns of the war still to come; or, `refused`, why the order was not sent: its words, whole and in sight, with the button that sends. */
async function lastFoot({ left, refused = null, none = false }) {
  const [{ setTurnTerms, setWarLeft }, { FS, invalidate }] = await Promise.all([import('/frontier/clock.mjs'), import('/frontier/fstate.mjs')]);
  setTurnTerms(true); setWarLeft(() => left);
  if (refused) { FS.lastAct = { kind: 'act', name: 'march-send', data: {} }; FS.notice = { ok: false, code: refused, text: null }; }
  // (the card is drawn anew while the page reads the host's record again: on a busy machine a look fell into that moment. `none`: no line may come at all)
  const line = () => document.querySelector(`#panel .order-foot ${refused ? '.order-unsent' : '.mc-last-foot'}`);
  let p = null;
  for (let i = 0; i < 10 && !p; i++) { invalidate('panel'); await new Promise(r => setTimeout(r, 120)); p = line(); }
  if (!p) return null;
  if (none) return { text: p.textContent };
  const sheet = document.getElementById('panel'), foot = sheet.querySelector('.order-foot'), send = foot.querySelector('.btn.primary') ?? foot.querySelector('button.btn');
  const reach = b => { const r = b.getBoundingClientRect(), x = (r.left + r.right) / 2, y = (r.top + r.bottom) / 2; return r.height > 0 && b.contains(document.elementFromPoint(x, y)); };
  const r = p.getBoundingClientRect(), t = p.querySelector('span'), f = foot.getBoundingClientRect();
  return { sheet: sheet.dataset.sheet, text: t.textContent, shown: p.checkVisibility() && reach(t), whole: t.scrollWidth <= t.clientWidth + 1 && r.right <= innerWidth && r.bottom <= f.bottom + 1, lines: Math.round(t.getBoundingClientRect().height / parseFloat(getComputedStyle(t).lineHeight)) || null,
    send: send?.textContent.trim() ?? null, reach: !!send && reach(send), clear: f.bottom <= document.querySelector('.tabs').getBoundingClientRect().top + 1, map: Math.round(sheet.getBoundingClientRect().top) };
}

describe('the order card at its lowest on a phone', { concurrency: 1 }, () => { for (const [width, height, low = false] of [[390, 844], [375, 667], [667, 375, true], [568, 320, true]]) for (const lang of ['ja', 'en']) test(`${width} x ${height}, ${lang}: the nearby places are in sight and one press chooses`, { timeout: 120_000 }, async () => {
  const ctx = await browser.newContext({ viewport: { width, height }, isMobile: true, hasTouch: true, deviceScaleFactor: 2, locale: lang === 'ja' ? 'ja-JP' : 'en-US', timezoneId: 'UTC', reducedMotion: 'reduce' });
  try {
    await NK.prepare(ctx, srv.viewer, { lang }); await ctx.addInitScript(quiet); ctx.setDefaultTimeout(15_000);
    const page = await ctx.newPage(), errors = [], posts = [];
    page.on('pageerror', e => errors.push(String(e)));
    page.on('request', r => { if (r.method() !== 'GET' && r.method() !== 'HEAD') posts.push(`${r.method()} ${new URL(r.url()).pathname}`); });
    if (process.env.CSS_FILE) await page.route('**/frontier/frontier.css*', async r => r.fulfill({ contentType: 'text/css', body: await readFile(process.env.CSS_FILE) }));
    await page.clock.setFixedTime(new Date(LATEST_UNIX * 1000 + 500));
    await page.goto(`${NK.pageBase(port)}/frontier/index.html`, { timeout: 60_000 });
    await page.waitForFunction(() => /\d/.test(document.getElementById('bell-chip')?.textContent ?? '') && document.body.dataset.stage !== 'loading', null, { timeout: 60_000 });
    await page.waitForTimeout(1500);
    await page.locator('[data-tab="hosts"]:visible').first().tap();
    await page.locator('#panel-body button[data-act="compose"]:not([disabled])').first().tap();
    await page.locator('#panel-body > .order-empty').waitFor();
    // (the fixture has one place near this host; a war has six castles and the camps: four more of them, put in the page's own store)
    await page.evaluate(async () => {
      const { FS, invalidate } = await import('/frontier/fstate.mjs'), [first] = FS.compose.quick, o = FS.compose.origin, list = [first, { ...first, tile: 5, kind: 'home' }, { p: o.p, q: o.q, tile: 9, kind: 'castle', reinforce: true }, { p: o.p, q: o.q, tile: 11, kind: 'castle' }, { ...first, tile: 12, strong: true }];
      Object.defineProperty(FS.compose, 'quick', { configurable: true, enumerable: true, get: () => list, set() {} });
      invalidate('panel');
    });
    await page.locator('.quick-dest li').nth(4).waitFor({ state: 'attached' });
    for (let i = 0; i < 4 && (await page.locator('#panel').getAttribute('data-sheet')) !== 'peek'; i++) { await page.locator('[data-sheet-handle]').click(); await page.waitForTimeout(350); }
    await page.waitForTimeout(400);
    if (SHOTS) await page.screenshot({ path: `${SHOTS}/march-peek-${width}-${lang}.png` });
    const m = await page.evaluate(measure);
    assert.equal(m.sheet, 'peek');
    assert.ok(m.all >= 2, `the fixture has nearby places: ${m.all}`);
    assert.ok(m.reach >= 2, `at least two in sight, to be pressed as they stand: ${JSON.stringify(m)}`);
    assert.deepEqual([m.lines, m.shown.length, m.shown.at(-1)], [1, 2, 'quick-dest'], `one row under its heading, and nothing else of the folded part: ${m.shown}`);
    assert.ok(m.tall >= 40, `tall enough for a finger: ${m.tall}`);
    assert.ok(m.foot && m.keys === (low ? 1 : 2) && m.clear && m.wide, `the foot stays whole above the tabs, held sideways its one key beside the places: ${JSON.stringify(m)}`);
    assert.ok(m.map > height * (low ? .32 : .55), `the map keeps ${low ? 'its room' : 'more than half of the screen'}: the sheet begins at ${m.map} of ${height}`);
    // (held sideways the raised sheet left the places 4 px: they come into reach there too, by scrolling)
    for (const at of low ? ['half', 'full', 'peek'] : []) {
      for (let i = 0; i < 4 && (await page.locator('#panel').getAttribute('data-sheet')) !== at; i++) { await page.locator('[data-sheet-handle]').click(); await page.waitForTimeout(350); }
      await page.locator('.quick-dest button').first().evaluate(b => b.scrollIntoView({ block: 'center' })); const r = await page.evaluate(measure);
      if (SHOTS) await page.screenshot({ path: `${SHOTS}/march-peek-${width}-${lang}-${at}.png` });
      assert.deepEqual([r.sheet, r.reach > 0, r.foot, r.keys], [at, true, true, 1], JSON.stringify(r));
    }
    await page.locator('.quick-dest button').first().tap();
    await page.locator('#panel-body > .order:not(.order-empty)').waitFor();
    if (SHOTS) await page.screenshot({ path: `${SHOTS}/march-peek-${width}-${lang}-chosen.png` });
    if (low) { assert.deepEqual([errors, posts], [[], []]); await NK.assertKeyless(ctx, assert); return; }
    for (let i = 0; i < 4 && (await page.locator('#panel').getAttribute('data-sheet')) !== 'peek'; i++) { await page.locator('[data-sheet-handle]').click(); await page.waitForTimeout(350); }
    // (the last march for certain, then the first length of war at which only a fight on arrival makes it the last, then neither)
    const sure = await page.evaluate(lastFoot, { left: 1 });
    if (SHOTS) await page.screenshot({ path: `${SHOTS}/march-peek-${width}-${lang}-last.png` });
    let maybe = sure, left = 1;
    while (maybe && maybe.text === sure.text && left < 120) maybe = await page.evaluate(lastFoot, { left: ++left });
    if (SHOTS) await page.screenshot({ path: `${SHOTS}/march-peek-${width}-${lang}-maybe.png` });
    for (const [m2, words] of [[sure, lang === 'ja' ? /^この軍勢の最後の進軍です。体力が/ : /^This is the host's last march: /], [maybe, lang === 'ja' ? /^到着で戦うと、[^。]+。$/ : /^If it fights on arrival, [^.]+\.$/]]) {
      assert.match(m2?.text ?? '', words, JSON.stringify([sure, maybe, left]));
      assert.deepEqual([m2.sheet, m2.shown, m2.whole, m2.reach, m2.clear], ['peek', true, true, true, true], JSON.stringify(m2));
      assert.ok(m2.lines <= 2 && m2.map > height * .5, `two lines, and the map keeps half of the screen: ${JSON.stringify(m2)}`);
    }
    assert.equal(await page.evaluate(lastFoot, { left: 200, none: true }), null, 'a host that can march again: nothing is said');
    // (refused: the foot says why — on the demo's phone the notice that says it waits until this card is put away)
    const no = await page.evaluate(lastFoot, { left: 200, refused: 'QuotaExceeded' });
    if (SHOTS) await page.screenshot({ path: `${SHOTS}/march-peek-${width}-${lang}-refused.png` });
    assert.match(no?.text ?? '', lang === 'ja' ? /^まだ送られていません。.*使い切りました。/ : /^Not sent yet\. You have used up /, JSON.stringify(no));
    assert.deepEqual([no.sheet, no.shown, no.whole, no.reach, no.clear], ['peek', true, true, true, true], JSON.stringify(no));
    assert.deepEqual([errors, posts], [[], []]);
    await NK.assertKeyless(ctx, assert);
  } finally { await ctx.close(); }
}); });
