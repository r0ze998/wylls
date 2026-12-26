#!/usr/bin/env node
// The war mode's browser check (solo-war-p1, wylls-solo-mvp-handoff.md PR 1): headless Chromium, MUTED twice over (the
// browser's --mute-audio via scripts/browser/muted.mjs, and the game's own sound, music and bell off in localStorage before
// the page loads — r0ze 2026-12-08 20:12), on the built static bundle with `?war=1`:
//   strip     join; the card is folded to its header and the win race strip (top line "Practice war … turns left", five
//             path rows with their leaders, the guards' countdown)
//   guards    the clock moved to T41: the strip says the castle guards have left
//   win       the clock moved on until a path decides the match: the result screen (no "real world" line in the war)
//   timeout   `?war-rules=` with numbers no path reaches (a measurement query): the match ends at T75 — "Time's up" / "1st …"
// Every part: no crypto words on the war's card and result screen, no request off the static host, no console/page error.
//
//   node solo-war-p1-check.mjs [--dir dist] [--port 0] [--lang en|ja] [--width 1440 --height 900] [--nation 2] [--shots DIR] [--only strip,guards,win,timeout]
import { chromium } from 'playwright-core';
import { mkdirSync } from 'node:fs';
import { parseArgs } from 'node:util';
import { serveStatic } from './serve.mjs';
import { muted } from '../../scripts/browser/muted.mjs';
import { showWarCard } from './phone-war-card.mjs';   // (phone-goalcard-village: a phone's folded war card — Show first)

const { values: opt } = parseArgs({ options: {
  dir: { type: 'string', default: new URL('dist', import.meta.url).pathname }, port: { type: 'string', default: '0' }, prefix: { type: 'string', default: '/wylls/' },
  lang: { type: 'string', default: 'en' }, width: { type: 'string', default: '1440' }, height: { type: 'string', default: '900' }, nation: { type: 'string', default: '2' },
  shots: { type: 'string' }, only: { type: 'string', default: 'strip,guards,win,timeout' }, phone: { type: 'boolean', default: false },
} });
const PARTS = new Set(opt.only.split(','));
const say = (...a) => console.log(...a);
const sleep = ms => new Promise(r => setTimeout(r, ms));
const fails = [];
const check = (ok, what) => { say(`${ok ? 'ok  ' : 'FAIL'} ${what}`); if (!ok) fails.push(what); return ok; };
if (opt.shots) mkdirSync(opt.shots, { recursive: true });
const CRYPTO = /\b(wallet|token|crypto|blockchain|NFT|Solana|USDC|on-chain|lamports?|SOL)\b|ウォレット|トークン|暗号資産|ブロックチェーン/i;
// (Pot PR 1, owner r0ze 2026-12-13 18:09 「USDCは別に出していいよ」: "Demo USDC" is allowed in the pot UI ONLY — every pot
//  element carries data-pot (pothud.mjs). `potSplit(page, selectors)`: the elements' text WITHOUT their pot elements (the
//  crypto check below runs on it as before) and the pot elements' text, which may say "Demo USDC" and no other crypto word)
const potSplit = (pg, sels) => pg.evaluate(ss => {
  const out = { text: [], pot: [] };
  for (const s of ss) { const el = document.querySelector(s); let t = el?.innerText ?? ''; for (const p of el?.querySelectorAll('[data-pot]') ?? []) { out.pot.push(p.innerText); t = t.replace(p.innerText, ''); } out.text.push(t); }
  return { text: out.text.join('\n'), pot: out.pot.join('\n') };
}, sels);
const potOk = pot => !CRYPTO.test(pot.replace(/Demo USDC/g, ''));
const SLOW = { science: { cost: 100000 }, economy: { cost: [100000, 100000, 100000] }, exploration: { aiFromBells: 999 }, diplomacy: { firstSession: 999 } };

const srv = await serveStatic({ dir: opt.dir, port: Number(opt.port), prefix: opt.prefix });
const browser = await chromium.launch(muted({ headless: true }));
const MUTE_GAME = () => { try { localStorage.setItem('ps-ffx:v1', JSON.stringify({ v: 1, muted: true })); localStorage.setItem('wylls-bgm:v1', JSON.stringify({ v: 1, on: false })); localStorage.setItem('wylls-bell:v1', JSON.stringify({ v: 1, on: false })); } catch { /* no storage */ } };
const tag = `${opt.lang}-${opt.phone ? 'phone' : 'desktop'}`;
const shot = async (page, name) => { if (opt.shots) await page.screenshot({ path: `${opt.shots}/${tag}-${name}.png` }); };

async function open(query) {
  const context = await browser.newContext({ viewport: { width: Number(opt.width), height: Number(opt.height) }, locale: opt.lang === 'ja' ? 'ja-JP' : 'en-US', timezoneId: 'UTC', serviceWorkers: 'block', ...(opt.phone ? { isMobile: true, hasTouch: true, deviceScaleFactor: 2 } : {}) });
  await context.addInitScript(MUTE_GAME);
  const page = await context.newPage(), w = { context, page, problems: [], offsite: [] };
  page.on('pageerror', e => w.problems.push(`page error: ${e.message}`));
  page.on('console', m => { if (m.type() === 'error') w.problems.push(`console: ${m.text()}`); });
  page.on('request', r => { const u = new URL(r.url()); if (!(u.protocol === 'data:' || u.protocol === 'blob:' || u.href.startsWith(srv.url))) w.offsite.push(u.href); });
  await page.goto(`${srv.url}?${query}&lang=${opt.lang}`);
  return w;
}
const summary = page => page.evaluate(async () => (await globalThis.__wyllsDemo.world()).summary());
const goal = page => page.evaluate(async () => (await globalThis.__wyllsDemo.world()).goal());
async function join(page) {
  await page.locator('[data-act="pick-faction"]').first().waitFor({ state: 'visible', timeout: 60_000 });
  await page.locator('[data-act="pick-faction"]').nth(Number(opt.nation)).click();
  const go = page.locator('[data-stable="join-go"]:not([disabled])').first();
  await go.waitFor({ state: 'visible', timeout: 30_000 });
  await go.click();
  let me = null;
  for (let i = 0; i < 160 && !me; i++) { await sleep(250); me = (await summary(page)).me; }
  return me;
}
/** Moves the world's clock until goal record `until(g)` holds (whole turns at a time), at most `max` turns. */
async function skipUntil(page, until, max = 100) {
  for (let i = 0; i < max; i++) {
    const g = await goal(page);
    if (until(g)) return g;
    await page.evaluate(() => globalThis.__wyllsDemo.skip(12_000));
    await sleep(120);
  }
  return goal(page);
}
async function done(w, what) {
  const { text, pot } = await potSplit(w.page, ['#demo-goal', '#demo-result']);
  const hit = text.match(CRYPTO);
  check(!hit, `${what}: no crypto words on the war card / result (${hit ? hit[0] : 'none'})`);
  check(potOk(pot), `${what}: the pot says "Demo USDC" and no other crypto word (${pot.replace(/\n/g, ' | ')})`);
  check(w.offsite.length === 0, `${what}: no request left the static host (${w.offsite.length})`);
  check(w.problems.length === 0, `${what}: no console / page error${w.problems.length ? `: ${[...new Set(w.problems)].slice(0, 3).join(' | ')}` : ''}`);
  const save = await w.page.evaluate(() => globalThis.__wyllsDemo.save());
  check(/:war/.test(save.world), `${what}: the war's own save id (${save.world})`);
  await w.context.close();
}

if (PARTS.has('strip') || PARTS.has('guards') || PARTS.has('win')) {
  const w = await open('war=1'), { page } = w;
  const me = await join(page);
  check(!!me, `joined (${tag})`);
  await skipUntil(page, g => g.war && g.war.T >= 3, 10);
  // (phone-goalcard-village, owner Q-VBOT-2 (a): on a phone the folded war card is its header row — the strip one Show away)
  const phoneFold = await page.evaluate(() => globalThis.matchMedia('(max-width: 759px)').matches);
  await page.locator('#demo-goal.dg-is-war').waitFor({ state: 'visible', timeout: 15_000 }).catch(() => {});
  if (phoneFold) {
    // (verify-phone-goalcard-village: the card writes its strip at its own poll after the join — until then it holds the top
    //  line only (warStripHtml without `posted`). Wait for the strip to be in the card, hidden as it is, before counting what
    //  the fold hides; the desktop path below waits for it to be visible, as before)
    await page.locator('#demo-goal ol.dg-war').waitFor({ state: 'attached', timeout: 15_000 }).catch(() => {});
    check(await page.locator('#demo-goal.folded').count() === 1, 'phone: the war card starts folded');
    const hid = await page.evaluate(() => [...document.querySelectorAll('#demo-goal > :is(.dg-pot, .dg-war-top, ol.dg-war, .dg-war-guards, .wp-row)')].map(e => [e.className, e.getClientRects().length]));
    check(hid.length >= 4 && hid.every(([, n]) => n === 0), `phone: the folded war card is its header row — pot, strip and seats hidden (${hid.map(([c, n]) => `${c}:${n}`).join(' ')})`);
    check(await showWarCard(page), 'phone: Show opens it');
  }
  await page.locator('#demo-goal ol.dg-war').waitFor({ state: 'visible', timeout: 15_000 });
  const top = await page.locator('#demo-goal .dg-war-top').innerText();
  check(opt.lang === 'ja' ? /練習戦：他の5カ国はすべてAI · 残り\d+ターン/.test(top) : /Practice war: the other 5 nations are all AI · \d+ turns left/.test(top), `the war's top line: "${top}"`);
  check(await page.locator('#demo-goal li[data-dg-war-path]').count() === 5, 'five path rows');
  if (!phoneFold) check(await page.locator('#demo-goal.folded').count() === 1, 'the war card starts folded (the strip stands, the long card one Show away)');
  await sleep(1500);
  await shot(page, '1-strip');
  if (PARTS.has('guards') || PARTS.has('win')) {
    const g = await skipUntil(page, x => x.war.T >= 41, 60);
    check(g.war.guardsLeft !== null, `T${g.war.T}: guards left at T${g.war.guardsLeft - g.posted}`);
    await page.locator('#demo-goal [data-dg-war-guards="gone"]').waitFor({ state: 'visible', timeout: 15_000 }).catch(() => {});
    check(await page.locator('#demo-goal [data-dg-war-guards="gone"]').count() === 1, 'the strip says the guards have left');
    await sleep(1500);
    await shot(page, '2-guards-left');
  }
  if (PARTS.has('win')) {
    const g = await skipUntil(page, x => !!x.result, 60);
    check(!!g.result && g.result.bell - g.posted <= 75, `the match decided at T${g.result ? g.result.bell - g.posted : '?'} by ${JSON.stringify(g.result?.paths)}`);
    await page.locator('#demo-result').waitFor({ state: 'visible', timeout: 30_000 }).catch(() => {});
    check(await page.locator('#demo-result').count() === 1, 'the result screen');
    check(await page.locator('#demo-result [data-real-world]').count() === 0, 'no "real world" line in the war');
    await sleep(800);
    await shot(page, '3-result');
  }
  await done(w, 'war match');
}
if (PARTS.has('timeout')) {
  const w = await open(`war=1&war-rules=${encodeURIComponent(JSON.stringify(SLOW))}`), { page } = w;
  check(!!(await join(page)), 'joined (time-up world)');
  const g = await skipUntil(page, x => !!x.result, 100);
  check(g.result?.timeout === true && g.result.bell - g.posted === 75, `over on time at T${g.result ? g.result.bell - g.posted : '?'} (rank ${g.result?.rank})`);
  await page.locator('#demo-result[data-timeout="1"]').waitFor({ state: 'visible', timeout: 30_000 }).catch(() => {});
  const line = await page.locator('#demo-result [data-dr-timeup]').innerText().catch(() => '');
  // (ui-trim-1217: the headline says "Time's up" once; the line under it is the first place only)
  check(opt.lang === 'ja' ? /^1位 / .test(line) : /^1st /.test(line), `the time-up line: "${line}"`);
  await sleep(800);
  await shot(page, '4-timeout');
  await done(w, 'time-up match');
}
await browser.close();
await srv.close?.();
say(fails.length ? `\n${fails.length} FAILED` : '\nall ok');
process.exit(fails.length ? 1 : 0);
