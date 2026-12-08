#!/usr/bin/env node
// fix-lp77 — loop-play77's two live defects, in the browser: headless Chromium (muted, and the game's own sound off) on the
// REAL Pages host name, dist/ routed in the browser (no socket; every other request refused and counted; only GET).
// Real keys, clicks and taps; the result is DRESSED onto the world's goal record (fix-rwp-check.mjs) instead of ~100 turns.
//
//   node fix-lp77-check.mjs [--dir dist] [--view 1440x900,1366x768,390x844,667x375] [--lang en,ja] [--shots DIR] [--nation 0]
//
//   E1  (LP77-3) Village → "Other buildings" opened by a click → focus on a building's Build in it → Enter (the tile lens)
//       → Escape: the lens is gone, no order; the focus is on THAT building's Build inside the Village card (#panel) —
//       not on "While you wait"'s "Build: X (best tile)" —, "Other buildings" is open and the button is in sight (the
//       drawer scrolled to it); Enter opens the lens again
//   R1  (LP77-1) the result comes; after the key grace Escape closes it: the card's "Show the result" is in sight — the
//       topmost element at its centre is the button itself, nothing over it (the bottom sheet, the hand bar) — and a real
//       tap / click at that point opens the result screen again; "Keep looking" closes it; the same with the card folded
// Always: no request off the host, no non-GET, no page error.
import { chromium } from 'playwright-core';
import { muted } from '../../scripts/browser/muted.mjs';
import { parseArgs } from 'node:util';
import { mkdirSync } from 'node:fs';
import { readFile, stat } from 'node:fs/promises';
import { extname, join, normalize, resolve, sep } from 'node:path';
import { TYPES } from './serve.mjs';

const { values: opt } = parseArgs({ options: {
  dir: { type: 'string', default: new URL('dist', import.meta.url).pathname }, origin: { type: 'string', default: 'https://r0ze998.github.io' }, prefix: { type: 'string', default: '/wylls/' },
  lang: { type: 'string', default: 'en,ja' }, view: { type: 'string', default: '1440x900,1366x768,390x844,667x375' }, shots: { type: 'string' }, nation: { type: 'string', default: '0' },
  only: { type: 'string', default: 'E1,R1' },
} });
if (opt.shots) mkdirSync(opt.shots, { recursive: true });
const say = (...a) => console.log(...a);
const sleep = ms => new Promise(r => setTimeout(r, ms));
const fails = [];
let oks = 0;
const check = (ok, what) => { say(`  ${ok ? 'ok  ' : 'FAIL'} ${what}`); if (ok) oks++; else fails.push(what); return ok; };
const o = new URL(opt.origin).origin, root = resolve(opt.dir) + sep, pre = `/${String(opt.prefix).replace(/^\/+|\/+$/g, '')}/`.replace('//', '/');
const offsite = [];
const route = async r => {
  const u = new URL(r.request().url());
  if (u.origin !== o) { if (!/^(?:data|blob):/.test(u.protocol)) offsite.push(u.href); return r.abort('blockedbyclient'); }
  if (r.request().method() !== 'GET') { offsite.push(`${r.request().method()} ${u.href}`); return r.abort('blockedbyclient'); }
  let rel = u.pathname.startsWith(pre) ? decodeURIComponent(u.pathname.slice(pre.length)) : null;
  if (rel !== null && (rel === '' || rel.endsWith('/'))) rel += 'index.html';
  const full = rel === null ? null : normalize(join(root, rel));
  if (full && full.startsWith(root) && (await stat(full).catch(() => null))?.isFile()) return r.fulfill({ status: 200, contentType: TYPES[extname(full)] ?? 'application/octet-stream', body: await readFile(full) });
  return r.fulfill({ status: 404, contentType: 'text/plain', body: 'not found' });
};
// (the game's own sound off before the page starts, on top of --mute-audio: owner rule 2026-12-08 20:12)
const SILENT = () => { try { localStorage.setItem('ps-ffx:v1', JSON.stringify({ muted: true })); localStorage.setItem('wylls-bgm:v1', JSON.stringify({ on: false })); localStorage.setItem('wylls-bell:v1', JSON.stringify({ on: false })); } catch { /* no storage */ } };

const browser = await chromium.launch(muted({ headless: true }));
const me = Number(opt.nation), only = new Set(opt.only.split(','));
for (const view of opt.view.split(',')) for (const lang of opt.lang.split(',')) {
  const [vw, vh] = view.split('x').map(Number), phone = vw < 800 || vh < 500, JA = lang === 'ja';
  const TAG = `${lang}-${view}`;
  say(`\n== ${TAG}`);
  const ctx = await browser.newContext({ viewport: { width: vw, height: vh }, ...(phone ? { isMobile: true, hasTouch: true, deviceScaleFactor: 2 } : {}), locale: JA ? 'ja-JP' : 'en-US', timezoneId: 'UTC', serviceWorkers: 'block' });
  await ctx.addInitScript(SILENT);
  await ctx.route('**/*', route);
  const page = await ctx.newPage();
  const problems = [];
  page.on('pageerror', e => problems.push(`page error: ${e.message}`));
  const shot = async name => { if (opt.shots) await page.screenshot({ path: `${opt.shots}/${TAG}-${name}.png` }).catch(() => {}); };
  const orders = () => page.evaluate(async () => (await globalThis.__wyllsDemo.world()).orders.length);
  const pickKind = () => page.evaluate(() => document.getElementById('frontier-map')?.dataset.pick ?? null);
  try {
    await page.goto(`${o}${pre}?lang=${lang}`);
    await page.locator('[data-act="pick-faction"]').first().waitFor({ state: 'visible', timeout: 30_000 });
    for (let i = 0; i < 40 && await page.evaluate(() => !!document.getElementById('demo-cover')); i++) await sleep(250);
    for (let i = 0; i < 6 && phone && vw > vh && await page.locator('#demo-upright button').first().isVisible().catch(() => false); i++) { await page.locator('#demo-upright button').first().click({ timeout: 3_000 }).catch(() => {}); await sleep(400); }
    await page.locator('[data-act="pick-faction"]').nth(me).evaluate(e => e.click());
    await page.locator('[data-stable="join-go"]:not([disabled])').first().click({ timeout: 30_000 });
    for (let i = 0; i < 120; i++) { if (await page.evaluate(async () => (await globalThis.__wyllsDemo.world()).goal()?.posted != null)) break; await sleep(250); }
    await sleep(2500);
    for (let i = 0; i < 4 && await page.evaluate(() => document.getElementById('panel')?.dataset.drawer === 'open' || document.body.dataset.drawer === 'open'); i++) {
      await page.locator('[data-act="drawer-close"]').first().click({ timeout: 2_000 }).catch(() => {}); await sleep(600);
    }
    const sound = await page.evaluate(() => [localStorage.getItem('ps-ffx:v1'), localStorage.getItem('wylls-bgm:v1')].join(' '));
    check(/"muted":true/.test(sound) && /"on":false/.test(sound), `${TAG} the game's sound and music are off (${sound})`);

    // (LP77-3 is a desktop's case — a phone has no "While you wait" column —; the upright phone is played too, for the
    //  focus in sight. Sideways the notices stand over the sheet's list at the start: not this check's subject)
    if (only.has('E1') && !(phone && vw > vh)) {
      await page.locator('#tabs [data-tab="holding"]').first().click({ timeout: 5_000 }).catch(e => say('  tab click: ' + e.message));
      for (let i = 0; i < 30 && !(await page.locator('#panel details[data-fold="v-build"]').count()); i++) await sleep(250);
      await page.locator('#panel details[data-fold="v-build"] > summary').first().click({ timeout: 5_000 });
      await sleep(300);
      // (the building "While you wait" also offers as a quick press — "Build: Mine (best tile)" —, when there is one: LP77-3's case)
      const item = await page.evaluate(() => { const all = [...document.querySelectorAll('#panel details[data-fold="v-build"][open] [data-act="build"]:not([disabled])')]; return (all.find(b => document.querySelector(`[data-act="build"][data-item="${b.dataset.item}"][data-best]`)) ?? all[0])?.dataset.item ?? null; });
      check(item !== null, `${TAG} E1 an enabled building inside the opened "Other buildings" (item ${item})`);
      if (item !== null) {
        const before = await orders();
        const twin = await page.locator(`[data-act="build"][data-item="${item}"][data-best]`).count();
        if (phone) say(`  quick presses for the same building on the page: ${twin}`); else check(twin > 0, `${TAG} E1 "While you wait" offers the same building as a quick press (best tile): ${twin}`);
        await page.locator(`#panel details[data-fold="v-build"] [data-act="build"][data-item="${item}"]`).first().focus();
        await page.keyboard.press('Enter');
        for (let i = 0; i < 30 && (await pickKind()) !== 'build'; i++) await sleep(150);
        check((await pickKind()) === 'build', `${TAG} E1 Enter opened the tile lens`);
        await shot('e1-lens');
        await page.keyboard.press('Escape');
        await sleep(1300);
        const back = () => page.evaluate(() => { const a = document.activeElement; return { tag: a?.tagName ?? null, act: a?.dataset?.act ?? null, item: a?.dataset?.item ?? null, best: a?.dataset?.best ?? null, cls: a?.className ?? '', inPanel: !!a?.closest?.('#panel'), inFold: !!a?.closest?.('details[data-fold="v-build"]'), foldOpen: document.querySelector('#panel details[data-fold="v-build"]')?.open ?? null, pick: document.getElementById('frontier-map')?.dataset.pick ?? null, seen: (() => { const r = a?.getBoundingClientRect?.(); return !!r && r.width > 0 && document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2) === a; })(), y: Math.round(a?.getBoundingClientRect?.().top ?? -1) }; });
        const b1 = await back();
        await shot('e1-after-esc');
        say(`  after Escape: ${JSON.stringify(b1)}`);
        check(b1.pick !== 'build' && (await orders()) === before, `${TAG} E1 the lens is gone, no order sent`);
        check(b1.act === 'build' && b1.item === item && b1.inPanel && b1.inFold && b1.best === null, `${TAG} E1 the focus is on the same building's Build in the Village card (not on "While you wait")`);
        check(b1.foldOpen === true, `${TAG} E1 "Other buildings" is open (${b1.foldOpen})`);
        check(b1.seen, `${TAG} E1 the button with the focus is in sight, nothing over it (y ${b1.y} of ${vh})`);
        const moved = await page.evaluate(() => [scrollX, scrollY, document.scrollingElement?.scrollTop ?? 0, document.body.scrollTop].join(','));
        check(moved === '0,0,0,0', `${TAG} E1 the page itself did not scroll (${moved})`);
        await page.keyboard.press('Enter');
        for (let i = 0; i < 30 && (await pickKind()) !== 'build'; i++) await sleep(150);
        check((await pickKind()) === 'build', `${TAG} E1 Enter right after opens the lens for the same building again`);
        await page.keyboard.press('Escape'); await sleep(1300);
        const b2 = await back();
        check(b2.act === 'build' && b2.item === item && b2.inPanel && b2.best === null && b2.foldOpen === true && b2.seen, `${TAG} E1 second Escape: the same place again (${JSON.stringify(b2)})`);
      }
      for (let i = 0; i < 4 && await page.evaluate(() => document.getElementById('panel')?.dataset.drawer === 'open' || document.body.dataset.drawer === 'open'); i++) {
        await page.locator('[data-act="drawer-close"]').first().click({ timeout: 2_000 }).catch(() => {}); await sleep(600);
      }
    }

    if (only.has('R1')) {
      // (a phone starts with the card folded to its header: the player reading the card has it open — loop-play77 e1)
      if (await page.evaluate(() => document.getElementById('demo-goal')?.classList.contains('folded'))) { await page.locator('#demo-goal [data-dg="fold"]').click(); await sleep(500); }
      await page.evaluate(me => {
        let at = null;
        const dress = g => { at ??= g.turn; const foe = (me + 2) % 6; return { ...g, result: { state: 'lost', bell: at, nations: [foe], paths: [{ path: 'territory', nations: [foe] }], judgedBell: at } }; };
        return globalThis.__wyllsDemo.world().then(live => { const goal = live.goal.bind(live); live.goal = (...a) => { const g = goal(...a); return g && g.posted !== null ? dress(g) : g; }; });
      }, me);
      const box = page.locator('#demo-result');
      check(await box.waitFor({ state: 'visible', timeout: 8_000 }).then(() => true, () => false), `${TAG} R1 the result screen`);
      await sleep(1_500);
      await page.keyboard.press('Escape');
      await sleep(900);
      check(!(await box.isVisible()), `${TAG} R1 Escape (after the grace) closes it`);
      await shot('r1-closed');
      // (what the player sees right after the close — no scroll by the harness; an idle game's auto-folded card is not this case)
      const at = await page.evaluate(() => {
        const card = document.getElementById('demo-goal'), b = card?.querySelector('[data-dg="result"]');
        if (!b) return { none: true, cls: card?.className ?? null };
        const r = b.getBoundingClientRect(), x = r.left + r.width / 2, y = r.top + r.height / 2, top = document.elementFromPoint(x, y), c = card.getBoundingClientRect();
        const corners = [[r.left + 2, r.top + 2], [r.right - 2, r.top + 2], [r.left + 2, r.bottom - 2], [r.right - 2, r.bottom - 2]].map(([px, py]) => document.elementFromPoint(px, py) === b);
        return { x, y, rect: [r.left, r.top, r.right, r.bottom].map(Math.round), card: [c.left, c.top, c.right, c.bottom].map(Math.round), cls: card.className, text: b.textContent, hit: top === b, top: top ? `${top.tagName}.${String(top.className).slice(0, 40)}#${top.id}` : null, corners, focus: `${document.activeElement?.tagName}.${String(document.activeElement?.className).slice(0, 30)}`, vh: innerHeight };
      });
      say(`  the button: ${JSON.stringify(at)}`);
      check(!at.none && at.text === (JA ? '結果の画面を見る' : 'Show the result'), `${TAG} R1 the card offers "${at.text}"`);
      check(!at.none && at.hit && at.corners.every(Boolean), `${TAG} R1 "${at.text}" is in sight and on top (button ${JSON.stringify(at.rect)}; topmost at its centre: ${at.top}; corners ${JSON.stringify(at.corners)})`);
      if (!at.none) {
        if (phone) await page.touchscreen.tap(at.x, at.y); else await page.mouse.click(at.x, at.y);
        check(await box.waitFor({ state: 'visible', timeout: 3_000 }).then(() => true, () => false), `${TAG} R1 a real ${phone ? 'tap' : 'click'} at its centre opens the result screen again`);
        await shot('r1-reopened');
        if (await box.isVisible()) { await box.locator('[data-dr="look"]').click(); await sleep(400); check(!(await box.isVisible()), `${TAG} R1 "Keep looking" closes it`); }
        const f = await page.evaluate(() => { const a = document.activeElement, r = a?.getBoundingClientRect?.(); return { cls: String(a?.className ?? ''), reset: a?.hasAttribute?.('data-demo-reset') ?? false, hit: r ? document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2) === a : false }; });
        check(f.reset && f.hit, `${TAG} R1 the focus is on the card's result pill, in sight (${JSON.stringify(f)})`);
        await shot('r1-closed-again');
        // the folded card (its body hidden): the button stays, on top, and opens the screen
        await page.locator('#demo-goal [data-dg="fold"]').click(); await sleep(500);
        const fo = await page.evaluate(() => { const card = document.getElementById('demo-goal'), b = card.querySelector('[data-dg="result"]'), r = b?.getBoundingClientRect(), body = card.querySelector('.dg-body'); return { bodyShown: !!body?.getClientRects().length, x: r ? r.left + r.width / 2 : 0, y: r ? r.top + r.height / 2 : 0, hit: !!r && r.width > 0 && document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2) === b }; });
        check(!fo.bodyShown && fo.hit, `${TAG} R1 folded card: "Show the result" still in sight and on top (${JSON.stringify(fo)})`);
        await shot('r1-folded');
        if (fo.hit) { if (phone) await page.touchscreen.tap(fo.x, fo.y); else await page.mouse.click(fo.x, fo.y); check(await box.waitFor({ state: 'visible', timeout: 3_000 }).then(() => true, () => false), `${TAG} R1 folded card: a press opens the result screen`); }
      }
    }
    check(problems.length === 0, `${TAG} no page error (${problems.join(' | ')})`);
  } catch (e) { check(false, `${TAG}: ${String(e?.message ?? e).split("\n").slice(0, 3).join(" / ")}`); }
  await ctx.close();
}
await browser.close();
check(offsite.length === 0, `no request left the host, none but GET (${offsite.slice(0, 3).join(' ')})`);
say(`\n${oks} ok, ${fails.length} failed`);
process.exit(fails.length ? 1 : 0);
