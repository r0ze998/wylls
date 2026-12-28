#!/usr/bin/env node
// fix-lp83 — loop-play83's findings in the browser: headless Chromium (muted, and the game's own sound off) on the REAL
// Pages host name, dist/ routed in the browser (no socket; every other request refused and counted; only GET).
// The result is DRESSED onto the world's goal record (as fix-lp77-check.mjs) instead of ~100 turns.
//
//   node fix-lp83-check.mjs [--dir dist] [--view 667x375,390x844,1366x768,1440x900] [--lang en,ja] [--shots DIR] [--nation 0] [--only R1,J1]
//
//   R1  (LP83-4) the result screen opens with its "Victory / Defeat" headline in the card's view; on a short window
//       (667x375) the first focus is the headline (tabindex -1), elsewhere "Keep looking" as before; the focused
//       element is in the card's view; Tab then goes to one of its buttons; Escape (after the grace) is "Keep looking"
//       (fix-result-screen-tab-focus-1223: the default War plays the ~3 s victory moment over the screen first —
//       #demo-result.dw-vm, warresult-hud.mjs — and while it stands any key is its skip and nothing else, by design
//       (owner Q-V751-2 a). The Tab pressed ~2 s in was that skip, so the focus stayed where it was. R1 now waits the
//       moment out, as timelapse-full-check.mjs does, and asks that the Tab MOVED the focus onto a button)
//   J1  (LP83-9) the first village's own done text: after joining, the PlaceHome toast says "Your village is placed" /
//       「あなたの村が決まりました」, not the generic "Done." / 「完了しました」
//   G1  (LP83-5) right after joining as Aster (a lake village: Food 41/h over the Hamlet's 40), before anything is built,
//       the guide's pill counts no building: "Guide 1/6" / 「ガイド 1/6」, not 2/6 "Choose troops to train" (desktop:
//       a phone shows no pill at join)
//   W1  (LP83-7) a desktop with the First village drawer open and the village bar up: every map key (zoom in, zoom out,
//       home) is the topmost element at its centre — the World key lay under the bar's Promote at 1440x900. The demo's
//       regional camera has since retired the World key (owner r0ze 2026-12-13 10:38: src/camera-start.mjs, fmap.mjs
//       MAP_TOOLS filter; the minimap is the overview), so W1 asks for the three keys that remain and for NO World key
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
  lang: { type: 'string', default: 'en,ja' }, view: { type: 'string', default: '667x375,390x844,1366x768,1440x900' }, shots: { type: 'string' }, nation: { type: 'string', default: '0' },
  only: { type: 'string', default: 'R1,J1,G1,W1' },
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
  try {
    await page.goto(`${o}${pre}?lang=${lang}`);
    await page.locator('[data-act="pick-faction"]').first().waitFor({ state: 'visible', timeout: 30_000 });
    for (let i = 0; i < 40 && await page.evaluate(() => !!document.getElementById('demo-cover')); i++) await sleep(250);
    for (let i = 0; i < 6 && phone && vw > vh && await page.locator('#demo-upright button').first().isVisible().catch(() => false); i++) { await page.locator('#demo-upright button').first().click({ timeout: 3_000 }).catch(() => {}); await sleep(400); }
    // (J1 watches every toast from the join on)
    await page.evaluate(() => { globalThis.__flp83Toasts = []; new MutationObserver(() => { for (const t of document.querySelectorAll('.toast')) { const s = t.textContent.replace(/\s+/g, ' ').trim(); if (s && !globalThis.__flp83Toasts.includes(s)) globalThis.__flp83Toasts.push(s); } }).observe(document.body, { subtree: true, childList: true, characterData: true }); });
    await page.locator('[data-act="pick-faction"]').nth(me).evaluate(e => e.click());
    await page.locator('[data-stable="join-go"]:not([disabled])').first().click({ timeout: 30_000 });
    for (let i = 0; i < 120; i++) { if (await page.evaluate(async () => (await globalThis.__wyllsDemo.world()).goal()?.posted != null)) break; await sleep(250); }
    await sleep(2500);
    const sound = await page.evaluate(() => [localStorage.getItem('ps-ffx:v1'), localStorage.getItem('wylls-bgm:v1')].join(' '));
    check(/"muted":true/.test(sound) && /"on":false/.test(sound), `${TAG} the game's sound and music are off (${sound})`);

    if (only.has('J1')) {
      const toasts = await page.evaluate(() => globalThis.__flp83Toasts);
      const want = JA ? /^あなたの村が決まりました$/ : /^Your village is placed$/;
      await shot('j1-join');
      check(toasts.some(s => want.test(s)), `${TAG} J1 the join's own done text (${JSON.stringify(toasts)})`);
      check(!toasts.some(s => /^(Done\.|完了しました。?)$/.test(s)), `${TAG} J1 no bare "Done." / 「完了しました」 for the join`);
    }

    if (only.has('G1') && !phone) {   // (a phone shows no guide pill at join)
      const g = await page.evaluate(() => { const m = document.body.innerText.match(/(?:Guide|ガイド) (\d+)\/(\d+)/); return m ? { n: Number(m[1]), of: Number(m[2]), text: m[0] } : null; });
      await shot('g1-guide');
      check(!!g && g.n === 1, `${TAG} G1 nothing built yet: the guide says ${g?.text ?? '(no pill)'}`);
    }
    if (only.has('W1') && !phone) {
      const keys = await page.evaluate(() => [...document.querySelectorAll('.map-btn')].filter(e => e.getClientRects().length).map(e => {
        const r = e.getBoundingClientRect(), top = document.elementFromPoint((r.left + r.right) / 2, (r.top + r.bottom) / 2);
        return { key: e.dataset.map ?? '', text: (e.innerText || e.getAttribute('aria-label') || '').trim().slice(0, 16), at: [Math.round(r.left), Math.round(r.top)], over: top && !e.contains(top) ? String(top.className || top.tagName).slice(0, 40) : null };
      }));
      const ctx = await page.evaluate(() => ({ drawer: document.body.dataset.drawer, hand: document.body.dataset.hand }));
      await shot('w1-map-keys');
      const ids = keys.map(k => k.key).join(',');
      check(['in', 'out', 'home'].every(id => keys.some(k => k.key === id)), `${TAG} W1 the map keys are shown: zoom in, zoom out, home (${ids}; drawer ${ctx.drawer}, hand ${ctx.hand})`);
      check(!keys.some(k => k.key === 'chart' || /World|全体図/.test(k.text)), `${TAG} W1 no World key under the regional camera (${ids})`);
      check(keys.every(k => !k.over), `${TAG} W1 no map key under another element (${JSON.stringify(keys.filter(k => k.over))})`);
    }
    if (only.has('R1')) {
      await page.evaluate(me => {
        let at = null;
        const dress = g => { at ??= g.turn; const foe = (me + 2) % 6; return { ...g, result: { state: 'lost', bell: at, nations: [foe], paths: [{ path: 'territory', nations: [foe] }], judgedBell: at } }; };
        return globalThis.__wyllsDemo.world().then(live => { const goal = live.goal.bind(live); live.goal = (...a) => { const g = goal(...a); return g && g.posted !== null ? dress(g) : g; }; });
      }, me);
      await page.locator('#demo-result').waitFor({ state: 'visible', timeout: 15_000 });
      await sleep(600);
      const look = () => page.evaluate(() => {
        const b = document.getElementById('demo-result'), card = b?.querySelector('.dr-card'), h = b?.querySelector('#demo-result-title'), a = document.activeElement;
        const c = card.getBoundingClientRect(), view = [c.top + card.clientTop, c.top + card.clientTop + card.clientHeight];
        const inView = el => { const r = el.getBoundingClientRect(); return r.top >= view[0] - 0.5 && r.bottom <= view[1] + 0.5 && r.bottom <= innerHeight + 0.5 && r.top >= -0.5; };
        return { scroll: card.scrollTop, over: card.scrollHeight > card.clientHeight + 1, head: inView(h), headText: h.textContent, focus: a === h ? 'headline' : a?.dataset?.dr === 'look' ? 'look' : a?.matches?.('[data-demo-reset]') ? 'again' : a?.tagName ?? null, focusIn: !!a && b.contains(a) && inView(a), tab: h.getAttribute('tabindex') };
      });
      const s = await look();
      await shot('r1-result');
      check(s.head, `${TAG} R1 the "${s.headText}" headline is in the card's view at first (card scrollTop ${s.scroll}, overflows ${s.over})`);
      check(s.focusIn, `${TAG} R1 the first focus (${s.focus}) is inside the screen and in the card's view`);
      check(vw === 667 && vh === 375 ? s.focus === 'headline' && s.tab === '-1' : s.focus === 'look' || (s.over && s.focus === 'headline'), `${TAG} R1 first focus: ${s.focus} (tabindex ${s.tab}); a short window → the headline, else "Keep looking"`);
      await sleep(1300);
      // (the victory moment over the screen takes every key as its skip: wait until it has ended on its own — ~3–4 s)
      const v0 = Date.now(), vm = await page.evaluate(() => !!document.querySelector('#demo-result.dw-vm'));
      for (let i = 0; i < 100 && await page.evaluate(() => !!document.querySelector('#demo-result.dw-vm')); i++) await sleep(100);
      check(!(await page.evaluate(() => !!document.querySelector('#demo-result.dw-vm'))), `${TAG} R1 no victory moment over the screen any more (${vm ? `one stood, gone after ${Date.now() - v0} ms` : 'none stood'})`);
      await sleep(300);
      const mark = () => page.evaluate(() => { const a = document.activeElement; a?.setAttribute?.('data-flp83-was', '1'); });
      const moved = () => page.evaluate(() => { const a = document.activeElement, was = document.querySelector('[data-flp83-was]'); was?.removeAttribute('data-flp83-was'); return { moved: !!a && a !== was, button: a?.tagName === 'BUTTON' && !!a.closest('#demo-result') }; });
      const u = await look();
      check(u.focusIn, `${TAG} R1 after the moment the focus (${u.focus}) is still inside the screen and in the card's view`);
      await mark();
      await page.keyboard.press('Tab'); await sleep(250);
      const t = await look(), m = await moved();
      await shot('r1-tab');
      check(m.moved && m.button, `${TAG} R1 Tab moves the focus from ${u.focus} to one of its buttons (${t.focus}; moved ${m.moved}, a button of the screen ${m.button})`);
      check(t.focusIn, `${TAG} R1 the button Tab went to is in the card's view`);
      await page.keyboard.press('Escape'); await sleep(400);
      check(!(await page.evaluate(() => !!document.getElementById('demo-result'))), `${TAG} R1 Escape closes it ("Keep looking")`);
    }
    check(problems.length === 0, `${TAG} no page error (${problems.join(' | ')})`);
  } catch (e) { check(false, `${TAG}: ${String(e?.message ?? e).split('\n').slice(0, 3).join(' / ')}`); }
  await ctx.close();
}
await browser.close();
check(offsite.length === 0, `no request left the host, none but GET (${offsite.slice(0, 3).join(' ')})`);
say(`\n${oks} ok, ${fails.length} failed`);
process.exitCode = fails.length ? 1 : 0;
