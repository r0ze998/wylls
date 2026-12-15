#!/usr/bin/env node
// Two browsers, one online match. Headless, muted. Needs a built dist/ (node build.mjs).
//   node online-match-check.mjs [--dir dist] [--shots DIR]
import { chromium } from 'playwright-core';
import { mkdirSync } from 'node:fs';
import { parseArgs } from 'node:util';
import { serveStatic } from './serve.mjs';
import { muted } from '../../scripts/browser/muted.mjs';

const { values: opt } = parseArgs({ options: {
  dir: { type: 'string', default: new URL('dist', import.meta.url).pathname },
  port: { type: 'string', default: '0' }, prefix: { type: 'string', default: '/wylls/' },
  shots: { type: 'string' },
} });
if (opt.shots) mkdirSync(opt.shots, { recursive: true });
const say = (...a) => console.log(...a);
const sleep = ms => new Promise(r => setTimeout(r, ms));
const fails = [];
const check = (ok, what) => { say(`${ok ? 'ok  ' : 'FAIL'} ${what}`); if (!ok) fails.push(what); return ok; };

const ROOM = 'K7MQPW';
const rules = encodeURIComponent(JSON.stringify({ matchBells: 8 }));
const q = `room=${ROOM}&seed=11&wait=12&net=local&lang=en&war-rules=${rules}`;
const srv = await serveStatic({ dir: opt.dir, port: Number(opt.port), prefix: opt.prefix });
const browser = await chromium.launch(muted({ headless: true, channel: 'chrome' }));
const context = await browser.newContext({ locale: 'en-US', viewport: { width: 1280, height: 800 } });
await context.addInitScript(() => {
  try {
    localStorage.setItem('ps-ffx:v1', JSON.stringify({ v: 1, muted: true }));
    localStorage.setItem('wylls-bgm:v1', JSON.stringify({ v: 1, on: false }));
    localStorage.setItem('wylls-bell:v1', JSON.stringify({ v: 1, on: false }));
  } catch { /* storage off */ }
});
async function open(host) {
  const page = await context.newPage();
  if (host) await page.addInitScript(room => { try { sessionStorage.setItem('wylls-host-' + room, '1'); } catch { /* storage off */ } }, ROOM);
  page.on('pageerror', e => fails.push(`page error: ${e.message}`));
  await page.goto(`${srv.url}?${q}`);
  return page;
}
const a = await open(true);
const b = await open(false);
await a.locator('[data-online-phase="lobby"]').waitFor({ state: 'visible', timeout: 60_000 });
await b.locator('[data-online-phase="lobby"]').waitFor({ state: 'visible', timeout: 60_000 });
const lobby = await a.locator('#wylls-online').innerText();
check(/Online match/.test(lobby), 'the lobby names the match');
check(/seated/.test(lobby), 'the lobby shows how many seats are filled');
check(!/\b(human|AI|ping|joined|left)\b/i.test(lobby), `the lobby does not say who is a person: ${lobby.slice(0, 180)}`);
check(!/USDC|wallet|entry fee|pot\b/i.test(lobby), 'the lobby has no entry, pot or wallet');
if (opt.shots) await a.screenshot({ path: `${opt.shots}/lobby.png` });
await a.locator('[data-online-pref="0"]').click();
await b.locator('[data-online-pref="1"]').click();
await a.locator('[data-online-phase="play"]').waitFor({ state: 'visible', timeout: 20_000 });
await b.locator('[data-online-phase="play"]').waitFor({ state: 'visible', timeout: 20_000 });
await a.locator('#demo-goal').waitFor({ state: 'visible', timeout: 30_000 });
await b.locator('#demo-goal').waitFor({ state: 'visible', timeout: 30_000 });
await a.locator('.nations').waitFor({ state: 'hidden', timeout: 20_000 });
await b.locator('.nations').waitFor({ state: 'hidden', timeout: 20_000 });
for (const page of [a, b]) {
  const close = page.locator('[data-act="drawer-close"]');
  if (await close.count()) await close.first().click().catch(() => {});
}
await sleep(400);
const youA = await a.locator('[data-online-phase="play"]').getAttribute('data-online-seat');
const youB = await b.locator('[data-online-phase="play"]').getAttribute('data-online-seat');
check(youA === '0' && youB === '1', `the two players sit different nations (${youA}, ${youB})`);
const playA = await a.locator('#wylls-online').innerText();
const playB = await b.locator('#wylls-online').innerText();
check(/You are Aster/.test(playA) && /You are Borealis/.test(playB), `each page names only its own nation`);
check(!/\b(human|AI|ping)\b/i.test(playA + playB), 'during the match the order bar does not say who is a person');
const snap = () => page => page.evaluate(async () => globalThis.__wyllsMatch.snapshot());
let sa = await snap()(a), sb = await snap()(b);
check(JSON.stringify(sa.castles) === JSON.stringify(sb.castles) && sa.turn === sb.turn, `same world at the start (turn ${sa.turn})`);
check(sa.rulers === null && sb.rulers === null, 'no ruler list during the match');
if (opt.shots) {
  await a.screenshot({ path: `${opt.shots}/match-a.png` });
  await b.screenshot({ path: `${opt.shots}/match-b.png` });
}
await a.locator('[data-online-to="2"]').click();
await a.locator('[data-online-do="offer"][data-share="35"]').click();
await b.locator('[data-online-to="4"]').click();
await b.locator('[data-online-march]').click();
await sleep(700);
for (let i = 0; i < 12; i++) {
  await a.evaluate(() => globalThis.__wyllsDemo.skip(12_000));
  await sleep(600);
  const over = await a.evaluate(async () => !!(await globalThis.__wyllsMatch.snapshot()).result);
  if (over) break;
}
await sleep(800);
sa = await snap()(a); sb = await snap()(b);
check(JSON.stringify(sa.castles) === JSON.stringify(sb.castles) && sa.turn === sb.turn, `same world after orders (turn ${sa.turn} / ${sb.turn})`);
check(!!sa.result && JSON.stringify(sa.result) === JSON.stringify(sb.result), `the same result ${JSON.stringify(sa.result)}`);
check(Array.isArray(sa.rulers) && sa.rulers[0] === 'human' && sa.rulers[1] === 'human', `Mask-Off rulers ${JSON.stringify(sa.rulers)}`);
check(sa.rulers.filter(x => x === 'builtin').length === 4, 'the other four seats are the built-in rulers');
await a.locator('#demo-result .dw-card').first().waitFor({ state: 'visible', timeout: 20_000 });
await b.locator('#demo-result .dw-card').first().waitFor({ state: 'visible', timeout: 20_000 });
for (const page of [a, b]) {
  await page.evaluate(() => {
    for (const c of document.querySelectorAll('#demo-result .dw-card')) c.classList.add('dw-on');
    document.querySelector('#demo-result .dw-reveal')?.scrollIntoView({ block: 'center' });
  });
}
await sleep(500);
const revealA = await a.locator('#demo-result .dw-reveal').innerText();
const revealB = await b.locator('#demo-result .dw-reveal').innerText();
check(/Human/.test(revealA) && /Human/.test(revealB), 'both Mask-Off screens name a person');
check(/AI “/.test(revealA), 'a built-in personality is named');
check(/Borealis/.test(revealB) && /\bYou\b/.test(revealB), 'the second player’s own card says You');
check(/Aster — Human/.test(revealB), `the other person is named on the second screen: ${revealB.split('\n').filter(Boolean).slice(0, 14).join(' | ')}`);
check(!/USDC|wallet|entry fee/i.test(revealA), 'the reveal has no entry or wallet');
if (opt.shots) {
  await a.screenshot({ path: `${opt.shots}/mask-off-a.png` });
  await b.screenshot({ path: `${opt.shots}/mask-off-b.png` });
}
await browser.close();
await srv.close();
if (fails.length) { say('FAILED ' + fails.length); process.exit(1); }
say('online match check passed');
