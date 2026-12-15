#!/usr/bin/env node
// The open demo: rivals stay masked during the match, and the Mask-Off names a brought-in seat.
// Headless Chromium, muted. Needs a built dist/ (node build.mjs).
//   node seat-mask-check.mjs [--dir dist] [--shots DIR]
import { chromium } from 'playwright-core';
import { mkdirSync } from 'node:fs';
import { parseArgs } from 'node:util';
import { serveStatic } from './serve.mjs';
import { muted } from '../../scripts/browser/muted.mjs';

const { values: opt } = parseArgs({ options: {
  dir: { type: 'string', default: new URL('dist', import.meta.url).pathname },
  port: { type: 'string', default: '0' }, prefix: { type: 'string', default: '/wylls/' },
  shots: { type: 'string' }, lang: { type: 'string', default: 'en' },
} });
if (opt.shots) mkdirSync(opt.shots, { recursive: true });
const say = (...a) => console.log(...a);
const sleep = ms => new Promise(r => setTimeout(r, ms));
const fails = [];
const check = (ok, what) => { say(`${ok ? 'ok  ' : 'FAIL'} ${what}`); if (!ok) fails.push(what); return ok; };

const srv = await serveStatic({ dir: opt.dir, port: Number(opt.port), prefix: opt.prefix });
const browser = await chromium.launch(muted({ headless: true, channel: 'chrome' }));
const context = await browser.newContext({ viewport: { width: 1280, height: 800 }, locale: 'en-US' });
await context.addInitScript(() => {
  try {
    localStorage.setItem('ps-ffx:v1', JSON.stringify({ v: 1, muted: true }));
    localStorage.setItem('wylls-bgm:v1', JSON.stringify({ v: 1, on: false }));
    localStorage.setItem('wylls-bell:v1', JSON.stringify({ v: 1, on: false }));
  } catch { /* no storage */ }
});
const page = await context.newPage();
page.on('pageerror', e => fails.push(`page error: ${e.message}`));
await page.goto(`${srv.url}?war=1&seed=1&lang=${opt.lang}`);
await page.locator('[data-act="pick-faction"]').first().waitFor({ state: 'visible', timeout: 60_000 });
const entrance = await page.locator('.nations').innerText();
check(!/ruled by AI|すべてAI/.test(entrance), 'the entrance does not say the other nations are ruled by AI');
check(/hidden until the end|最後まで分かりません/.test(entrance), 'the entrance says who rules them stays hidden');
await page.locator('[data-act="pick-faction"]').nth(0).click();
await page.locator('[data-stable="join-go"]:not([disabled])').click();
await page.locator('#demo-goal').waitFor({ state: 'visible', timeout: 30_000 });
await page.locator('.nations').waitFor({ state: 'hidden', timeout: 30_000 });
await sleep(600);
const top = await page.locator('#demo-goal').innerText();
check(/Rivals stay masked until the end|相手の正体は最後まで伏せたまま/.test(top), `masked line: ${top.split('\n')[0]}`);
check(!/\bAI\b|人工知能/.test(await page.locator('#demo-goal').innerText()), 'the war card does not say AI');
check(!/USDC|winner takes all|your entry|ポット|総取り|あなたの参加|Took the pot|On course/i.test(top), 'the war card does not name a pot, an entry or a payout');
if (opt.shots) {
  await page.locator('#demo-goal').screenshot({ path: `${opt.shots}/goal-card.png` });
  await page.screenshot({ path: `${opt.shots}/masked-rivals.png` });
}
const claimed = await page.evaluate(async () => {
  const r = await fetch('/gw/f/sample/pact', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ op: 'hold', nation: 1 }) });
  return r.json();
});
check(claimed.ok === true, `claimed a rival seat (${JSON.stringify(claimed)})`);
check(!/Outside AI|持ち込まれた相手/.test(await page.locator('body').innerText()), 'the brought-in seat is not named during the match');
for (let i = 0; i < 90; i++) {
  const over = await page.evaluate(async () => !!(await globalThis.__wyllsDemo.world()).goal().result);
  if (over) break;
  await page.evaluate(() => globalThis.__wyllsDemo.skip(12_000));
  await sleep(40);
}
await page.locator('#demo-result .dw-card').first().waitFor({ state: 'visible', timeout: 20_000 });
await page.evaluate(() => {
  for (const c of document.querySelectorAll('#demo-result .dw-card')) c.classList.add('dw-on');
  document.querySelector('#demo-result .dw-reveal')?.scrollIntoView({ block: 'start' });
});
await sleep(900);
const reveal = await page.locator('#demo-result .dw-reveal').innerText();
check(/The masks are off|仮面が外れました/.test(reveal), 'the Mask-Off headline');
check(/Outside AI|持ち込まれた相手/.test(reveal), 'the brought-in seat is named');
check(/AI “The |AI『/.test(reveal), 'a built-in personality is named on another card');
const timeline = await page.locator('#demo-result .dw-timeline').innerText();
check(/How the war unfolded: pacts and betrayals|戦争の流れ：同盟と裏切り/.test(timeline), `timeline title: ${timeline.split('\n')[0]}`);
check(!/USDC|pot|ポット|取り分|winner takes|your entry/i.test(timeline), 'the timeline does not name a pot or a share of one');
const kind = await page.locator('#demo-result [data-dw-kind="agent"]').count();
check(kind === 1, `one brought-in card (${kind})`);
if (opt.shots) await page.screenshot({ path: `${opt.shots}/mask-off.png` });
await browser.close();
srv.close();
if (fails.length) { say(`FAILED ${fails.length}`); process.exit(1); }
say('seat mask check passed');
