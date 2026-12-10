#!/usr/bin/env node
// fix-lp84 — LP84-3 (= LP83-8, Q-LP83-6 ★a) in the browser: once the walletless demo's game has a result, the
// "While you wait" panel says the game is over and offers only Play again — no timers, no outlook, no "Things you can do"
// (Build, Train, Verify …). Headless Chromium on the REAL Pages host name, dist/ routed in the browser (no socket; every
// other request refused and counted; only GET), real clicks / taps. MUTED twice: --mute-audio (scripts/browser/muted.mjs)
// AND the game's own sound off before the page loads (ps-ffx:v1 muted, wylls-bgm:v1 off, wylls-bell:v1 off).
//
//   node fix-lp84-check.mjs [--dir dist] [--runs en-1440x900-click-1-won,...] [--shots DIR]
//
//   W1 before the result the panel has its own content (no data-wait-ended, no Play again in it)
//   W2 the result (the goal record wrapped as fix-vpr604-check does, `won` or `lost` per run), Keep looking: the panel
//      (opened if folded) says "Victory/Defeat: the game is over", has the Play again button and no suggestion or timer;
//      it stays so 3 s later (the panel is redrawn as the page polls)
//   W3 the panel's Play again starts a new game (the nation picker again)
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
  runs: { type: 'string', default: 'en-1440x900-click-1-won,ja-1440x900-click-1-lost,en-390x844-tap-1-lost,ja-390x844-tap-1-won,en-667x375-tap-1-won,ja-667x375-tap-1-lost' }, shots: { type: 'string' },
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
const browser = await chromium.launch(muted({ headless: true }));
// the game's own sound off before any of its scripts run (r0ze 2026-12-08 20:12: 「ゲーム開くならミュートでね」)
const SOUND_OFF = () => {
  try {
    localStorage.setItem('ps-ffx:v1', JSON.stringify({ v: 1, muted: true }));
    localStorage.setItem('wylls-bgm:v1', JSON.stringify({ v: 1, on: false }));
    localStorage.setItem('wylls-bell:v1', JSON.stringify({ v: 1, on: false }));
  } catch { /* no storage */ }
};

for (const run of opt.runs.split(',')) {
  const [lang, view, input, nation = '1', STATE = 'lost'] = run.split('-');
  const [vw, vh] = view.split('x').map(Number), phone = vw < 760;
  const TAG = run;
  say(`\n== ${TAG}`);
  const ctx = await browser.newContext({ viewport: { width: vw, height: vh }, ...(phone ? { isMobile: true, hasTouch: true, deviceScaleFactor: 2 } : {}), locale: lang === 'ja' ? 'ja-JP' : 'en-US', timezoneId: 'UTC', serviceWorkers: 'block' });
  await ctx.route('**/*', route);
  await ctx.addInitScript(SOUND_OFF);
  const page = await ctx.newPage();
  const problems = [];
  page.on('pageerror', e => problems.push(`page error: ${e.message}`));
  page.on('console', m => { if (m.type() === 'error' && !/AudioContext encountered an error/.test(m.text())) problems.push(`console: ${m.text()}`); });
  const shot = async name => { if (opt.shots) await page.screenshot({ path: `${opt.shots}/${TAG}-${name}.png` }).catch(() => {}); };
  const press = async loc => {
    await loc.scrollIntoViewIfNeeded().catch(() => {});
    const b = await loc.boundingBox();
    if (!b) throw new Error('no box');
    const x = b.x + b.width / 2, y = b.y + b.height / 2;
    if (input === 'tap') await page.touchscreen.tap(x, y); else await page.mouse.click(x, y);
  };
  // the card / fan against the HUD pieces it must not cover
  try {
    await page.goto(`${o}${pre}?lang=${lang}`);
    await page.locator('[data-act="pick-faction"]').first().waitFor({ state: 'visible', timeout: 30_000 });
    for (let i = 0; i < 40 && await page.evaluate(() => !!document.getElementById('demo-cover')); i++) await sleep(250);
    for (let i = 0; i < 6 && phone && vw > vh && await page.locator('#demo-upright button').first().isVisible().catch(() => false); i++) { await page.locator('#demo-upright button').first().click({ timeout: 3_000 }).catch(() => {}); await sleep(400); }
    await page.locator('[data-act="pick-faction"]').nth(Number(nation)).evaluate(e => e.click());
    await page.locator('[data-stable="join-go"]:not([disabled])').first().click({ timeout: 30_000 });
    for (let i = 0; i < 120; i++) { if (await page.evaluate(async () => (await globalThis.__wyllsDemo.world()).goal()?.posted != null)) break; await sleep(250); }
    await sleep(2500);
    const muteState = await page.evaluate(() => ({ fx: globalThis.__fxAudio?.muted ?? null, bgm: JSON.parse(localStorage.getItem('wylls-bgm:v1') ?? 'null')?.on ?? null }));
    check(muteState.fx === true && muteState.bgm === false, `${TAG}: the game's own sound is off (effects muted ${muteState.fx}, music on ${muteState.bgm})`);

    const panel = () => page.evaluate(() => {
      const p = [...document.querySelectorAll('.waitp')].find(e => e.getClientRects().length > 0) ?? document.querySelector('.waitp');
      if (!p) return null;
      const r = p.getBoundingClientRect();
      return { ended: p.dataset.waitEnded ?? null, open: p.dataset.waitPanel, text: (p.textContent ?? '').replace(/\s+/g, ' ').trim(), again: !!p.querySelector('[data-act="demo-again"]'),
        sugg: p.querySelectorAll('[data-wait-suggest]').length, timers: p.querySelectorAll('[data-wait-timer]').length, outlook: p.querySelectorAll('[data-wait-outlook]').length,
        box: [Math.round(r.left), Math.round(r.top), Math.round(r.right), Math.round(r.bottom)] };
    });
    const openPanel = async () => {
      // (a phone: the panel is in the sheet at rest — the drawer (First village, the guide …) is closed first)
      for (let k = 0; k < 3 && phone && !(await page.locator('.waitp').first().isVisible().catch(() => false)); k++) {
        const x = page.locator('[data-act="drawer-close"]').first();
        if (!(await x.isVisible().catch(() => false))) break;
        await press(x); await sleep(800);
      }
      const w = await panel();
      if (w && w.open === 'closed') { const t = page.locator('.waitp [data-act="wait-toggle"]').first(); if (await t.isVisible().catch(() => false)) { await press(t); await sleep(700); } }
    };
    await openPanel();
    const w0 = await panel();
    say(`  note: before the result the panel says "${(w0?.text ?? '').slice(0, 160)}"`);
    check(!!w0 && w0.ended === null && !w0.again, `${TAG} W1: before the result the panel has its own content (ended ${w0?.ended}, Play again ${w0?.again}, suggestions ${w0?.sugg}, timers ${w0?.timers})`);
    await shot('w1-before');
    const wrapped = await page.evaluate(async st => {
      const live = await globalThis.__wyllsDemo.world(), goal = live.goal.bind(live);
      live.goal = () => { const g = goal(); if (!g) return g; globalThis.__lp84Bell ??= g.turn; return { ...g, result: { state: st, bell: globalThis.__lp84Bell, nations: [st === 'won' ? g.player : (g.player + 1) % 6] } }; };
      return (await globalThis.__wyllsDemo.world()).goal()?.result?.state ?? null;
    }, STATE);
    let end = null;
    for (let i = 0; i < 60 && !end; i++) { await sleep(250); end = await page.evaluate(() => globalThis.__wyllsDemo.modules['fstate.mjs'].FS.demoEnded ?? null); }
    check(!!end && wrapped === STATE, `${TAG} W2: the result is in (FS.demoEnded ${JSON.stringify(end)})`);
    await sleep(1500);
    await shot('w2-result');
    const keep = page.locator('[data-dr="look"]').first();
    const kept = await keep.isVisible().catch(() => false);
    if (kept) { await press(keep); await sleep(1000); }
    check(kept && !(await keep.isVisible().catch(() => false)), `${TAG} W2: "Keep looking" pressed`);
    await openPanel();
    const w1 = await panel();
    const over = lang === 'ja' ? (STATE === 'won' ? '勝利：ゲームは終わりました' : '敗北：ゲームは終わりました') : (STATE === 'won' ? 'Victory: the game is over' : 'Defeat: the game is over');
    say(`  note: after the result the panel says "${(w1?.text ?? '').slice(0, 200)}" at ${JSON.stringify(w1?.box)}`);
    check(!!w1 && w1.ended === STATE && w1.text.includes(over), `${TAG} W2: the panel says "${over}" (ended ${w1?.ended})`);
    check(!!w1 && w1.again && w1.sugg === 0 && w1.timers === 0 && w1.outlook === 0, `${TAG} W2: only Play again — no suggestion, timer or outlook (again ${w1?.again}, ${w1?.sugg}/${w1?.timers}/${w1?.outlook})`);
    check(!!w1 && !/Things you can do|できること|Build a building|建物を建てる|Train troops|兵を訓練する/.test(w1.text), `${TAG} W2: no "Things you can do", no Build / Train advice`);
    await shot('w2-panel');
    await sleep(3000);
    const w2 = await panel();
    check(!!w2 && w2.ended === STATE && w2.sugg === 0 && w2.timers === 0, `${TAG} W2: still so 3 s later (ended ${w2?.ended}, ${w2?.sugg}/${w2?.timers})`);
    const again = page.locator('.waitp [data-act="demo-again"]').first();
    let seen = await again.isVisible().catch(() => false);
    if (seen) await press(again);
    // (a phone after Keep looking: the sheet shows the village bar, the panel is in the document but not on screen — a DOM click)
    else if (phone && await again.count()) { say('  note: phone — the panel is off screen at rest; Play again pressed by a DOM click'); await again.evaluate(e => e.click()); seen = true; }
    let picker = false;
    for (let i = 0; i < 80 && seen && !picker; i++) { await sleep(250); picker = await page.locator('[data-act="pick-faction"]').first().isVisible().catch(() => false); }
    check(seen && picker, `${TAG} W3: the panel's Play again starts a new game (button seen ${seen}, nation picker ${picker})`);
    await shot('w3-again');
  } catch (e) { check(false, `${TAG}: ${e.message}`); }
  check(problems.length === 0, `${TAG}: no page error (${problems.slice(0, 3).join(' | ') || 'none'})`);
  await ctx.close();
}
await browser.close();
check(offsite.length === 0, `no request off the host and no non-GET (${offsite.slice(0, 3).join(' ') || 'none'})`);
say(`\n${oks} ok, ${fails.length} failed`);
if (fails.length) { for (const f of fails) say(`FAIL ${f}`); process.exit(1); }
