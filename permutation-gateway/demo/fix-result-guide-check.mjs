#!/usr/bin/env node
// fix-result-guide — LP86-4 (owner r0ze 2026-12-10 17:58 Q-LP86-3 (a)) in the browser: once the walletless demo's game has a
// result (Victory/Defeat), the one prompt — the top strip's pill (desktop, landscape phone) or the row under the village
// plate (portrait phone) — reads only "Game Over · Play again" / 「ゲーム終了 · もう一度遊ぶ」: no "Guide n/6", no step, no
// "· N more", no steps button; and the "To do this turn" chip is gone. Effects Full and Off (FS.ui.effects). Headless
// Chromium on the REAL Pages host name, dist/ routed in the browser (no socket; every other request refused and counted;
// only GET), real clicks / taps. MUTED twice: --mute-audio (scripts/browser/muted.mjs) AND the game's own sound off.
//
//   node fix-result-guide-check.mjs [--dir dist] [--runs en-1440x900-click-1-won-full,...] [--shots DIR]
//
//   G1 before the result the prompt is the guide's (a kicker "Guide n/6" / 「ガイド n/6」)
//   G2 the result (the goal record wrapped as fix-lp84-check does), Keep looking: every visible prompt reads only
//      "Game Over · Play again", no steps button, no visible "To do this turn"; still so 3 s later
//   G3 the prompt's Play again starts a new game (the nation picker again)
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
  runs: { type: 'string', default: ['en', 'ja'].flatMap(l => ['1440x900-click', '390x844-tap', '667x375-tap'].flatMap(v => [`${l}-${v}-1-won-full`, `${l}-${v}-2-lost-off`])).join(',') }, shots: { type: 'string' },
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
  const [lang, view, input, nation = '1', STATE = 'lost', EFFECTS = 'full'] = run.split('-');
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
  // every prompt on screen: the top strip's pill and the phone row under the plate; the steps buttons; the to-do tab
  const prompts = () => page.evaluate(() => {
    const vis = e => !!e && !e.hidden && e.getClientRects().length > 0 && getComputedStyle(e).visibility !== 'hidden' && (() => { const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0 && r.bottom > 0 && r.top < innerHeight && r.right > 0 && r.left < innerWidth; })();
    const txt = e => (e.textContent ?? '').replace(/\s+/g, ' ').trim();
    // the prompt's visible parts, one by one (kicker, name, press, count): the separator between them is drawn by CSS
    const parts = e => [...e.querySelectorAll('.next-kicker, strong, .next-do, .next-more, .todo-n, .next-row-do')].map(txt).filter(Boolean).join(' ');
    const shown = [...document.querySelectorAll('#attn-pill, .next-row-go')].filter(vis);
    return { prompts: shown.map(e => ({ id: e.id || e.className, text: parts(e), all: txt(e), act: e.dataset.act ?? null, label: e.getAttribute('aria-label') })),
      steps: [...document.querySelectorAll('#next-steps, .next-row-steps')].filter(vis).length,
      todo: [...document.querySelectorAll('.todo-tab')].filter(vis).map(txt) };
  });
  try {
    await page.goto(`${o}${pre}?lang=${lang}`);
    await page.locator('[data-act="pick-faction"]').first().waitFor({ state: 'visible', timeout: 30_000 });
    for (let i = 0; i < 40 && await page.evaluate(() => !!document.getElementById('demo-cover')); i++) await sleep(250);
    for (let i = 0; i < 6 && phone && vw > vh && await page.locator('#demo-upright button').first().isVisible().catch(() => false); i++) { await page.locator('#demo-upright button').first().click({ timeout: 3_000 }).catch(() => {}); await sleep(400); }
    await page.locator('[data-act="pick-faction"]').nth(Number(nation)).evaluate(e => e.click());
    await page.locator('[data-stable="join-go"]:not([disabled])').first().click({ timeout: 30_000 });
    for (let i = 0; i < 120; i++) { if (await page.evaluate(async () => (await globalThis.__wyllsDemo.world()).goal()?.posted != null)) break; await sleep(250); }
    await sleep(2500);
    await page.evaluate(m => { const FS = globalThis.__wyllsDemo.modules['fstate.mjs'].FS; FS.ui = { ...(FS.ui ?? {}), effects: m }; }, EFFECTS);
    const muteState = await page.evaluate(() => ({ fx: globalThis.__fxAudio?.muted ?? null, bgm: JSON.parse(localStorage.getItem('wylls-bgm:v1') ?? 'null')?.on ?? null, effects: globalThis.__wyllsDemo.modules['fstate.mjs'].FS.ui?.effects ?? null }));
    check(muteState.fx === true && muteState.bgm === false && muteState.effects === EFFECTS, `${TAG}: the game's own sound is off (effects muted ${muteState.fx}, music on ${muteState.bgm}); effects ${muteState.effects}`);
    // a phone: the drawer (First village …) closed, so the sheet at rest shows the plate and its row
    const closeDrawer = async () => {
      for (let k = 0; k < 3 && phone; k++) { const x = page.locator('[data-act="drawer-close"]').first(); if (!(await x.isVisible().catch(() => false))) break; await press(x); await sleep(800); }
      // (and the village bar: the selected village's hand stands where the sheet's plate and its row would be)
      for (let k = 0; k < 2 && phone; k++) { const x = page.locator('[data-act="hand-close"]').first(); if (!(await x.isVisible().catch(() => false))) break; await press(x); await sleep(800); }
    };
    await closeDrawer();
    const p0 = await prompts();
    say(`  note: before the result ${JSON.stringify(p0)}`);
    const guideRe = lang === 'ja' ? /ガイド \d\/\d/ : /Guide \d\/\d/;
    check(p0.prompts.some(p => guideRe.test(p.text)), `${TAG} G1: before the result the prompt is the guide's (${p0.prompts.map(p => p.text).join(' | ')})`);
    await shot('g1-before');
    const wrapped = await page.evaluate(async st => {
      const live = await globalThis.__wyllsDemo.world(), goal = live.goal.bind(live);
      live.goal = () => { const g = goal(); if (!g) return g; globalThis.__frgBell ??= g.turn; return { ...g, result: { state: st, bell: globalThis.__frgBell, nations: [st === 'won' ? g.player : (g.player + 1) % 6] } }; };
      return (await globalThis.__wyllsDemo.world()).goal()?.result?.state ?? null;
    }, STATE);
    let end = null;
    for (let i = 0; i < 60 && !end; i++) { await sleep(250); end = await page.evaluate(() => globalThis.__wyllsDemo.modules['fstate.mjs'].FS.demoEnded ?? null); }
    check(!!end && wrapped === STATE, `${TAG} G2: the result is in (FS.demoEnded ${JSON.stringify(end)})`);
    await sleep(1500);
    await shot('g2-result');
    const keep = page.locator('[data-dr="look"]').first();
    const kept = await keep.isVisible().catch(() => false);
    if (kept) { await press(keep); await sleep(1000); }
    check(kept && !(await keep.isVisible().catch(() => false)), `${TAG} G2: "Keep looking" pressed`);
    await closeDrawer();
    await sleep(1200);
    const over = lang === 'ja' ? 'ゲーム終了 もう一度遊ぶ' : 'Game Over Play again';
    const look = async (when) => {
      const p = await prompts();
      say(`  note: ${when} ${JSON.stringify(p)}`);
      check(p.prompts.length > 0 && p.prompts.every(x => x.text === over && x.act === 'demo-again'), `${TAG} G2 ${when}: every visible prompt reads only "${over}" (${p.prompts.map(x => `${x.id}: ${x.text}`).join(' | ') || 'none'})`);
      check(p.prompts.every(x => !/Guide|ガイド|more|ほか|build list|建設/.test(`${x.all} ${x.label}`)), `${TAG} G2 ${when}: no guide step, no count (labels ${p.prompts.map(x => x.label).join(' | ')})`);
      check(p.steps === 0 && p.todo.length === 0, `${TAG} G2 ${when}: no steps button (${p.steps}), no "To do this turn" (${p.todo.join(' | ') || 'none'})`);
    };
    await look('after Keep looking');
    await shot('g2-prompt');
    await sleep(3000);
    await look('3 s later');
    const pill = page.locator('#attn-pill:visible, .next-row-go:visible').first();
    let seen = await pill.isVisible().catch(() => false);
    if (seen) await press(pill);
    let picker = false;
    for (let i = 0; i < 80 && seen && !picker; i++) { await sleep(250); picker = await page.locator('[data-act="pick-faction"]').first().isVisible().catch(() => false); }
    check(seen && picker, `${TAG} G3: the prompt's Play again starts a new game (prompt seen ${seen}, nation picker ${picker})`);
    await shot('g3-again');
  } catch (e) { check(false, `${TAG}: ${e.message}`); }
  check(problems.length === 0, `${TAG}: no page error (${problems.slice(0, 3).join(' | ') || 'none'})`);
  await ctx.close();
}
await browser.close();
check(offsite.length === 0, `no request off the host and no non-GET (${offsite.slice(0, 3).join(' ') || 'none'})`);
say(`\n${oks} ok, ${fails.length} failed`);
if (fails.length) { for (const f of fails) say(`FAIL ${f}`); process.exit(1); }
