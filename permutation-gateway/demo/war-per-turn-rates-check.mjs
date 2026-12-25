#!/usr/bin/env node
// The War's rates per turn in a browser (war-per-turn-rates, owner Q-LPT-8 (a), r0ze 2026-12-17 09:27 — slice 2 of Q-LPT-7):
// headless Chromium, MUTED twice over (--mute-audio via scripts/browser/muted.mjs, and the game's own sound, music and bell
// off in localStorage before the page loads — r0ze 2026-12-08 20:12), on the built static bundle.
//   war      the bare address (the War): join, let a few turns pass, then read every place a rate is shown — the
//            resource strip (its tokens, their hover text, the "every resource" and one-resource popovers), the village
//            card's Resources table and build list, the hand bar's build card, the goal card's science — and ask that
//            none of it says a rate by the hour (/h, per hour, an hour, 毎時, /時 …) and that the per-turn words are there
//   classic  `?classic=1`: the same places still say the hour (turn terms are the War's only)
// Every part: no request off the static host, no console / page error, no wallet / connect / sign-up words.
//
//   node war-per-turn-rates-check.mjs [--dir dist] [--port 0] [--lang en|ja] [--width 1440 --height 900] [--phone]
//        [--nation 2] [--turns 3] [--shots DIR] [--only war,classic] [--report-only]
// (--report-only: print what was found and exit 0 — for a look at a build that is not meant to pass, e.g. main's)
import { chromium } from 'playwright-core';
import { mkdirSync, writeFileSync } from 'node:fs';
import { parseArgs } from 'node:util';
import { serveStatic } from './serve.mjs';
import { muted } from '../../scripts/browser/muted.mjs';

const { values: opt } = parseArgs({ options: {
  dir: { type: 'string', default: new URL('dist', import.meta.url).pathname }, port: { type: 'string', default: '0' }, prefix: { type: 'string', default: '/wylls/' },
  lang: { type: 'string', default: 'en' }, width: { type: 'string', default: '1440' }, height: { type: 'string', default: '900' }, nation: { type: 'string', default: '2' },
  turns: { type: 'string', default: '3' }, shots: { type: 'string' }, only: { type: 'string', default: 'war,classic' }, phone: { type: 'boolean', default: false },
  'report-only': { type: 'boolean', default: false }, tag: { type: 'string', default: '' },
} });
const PARTS = new Set(opt.only.split(',')), JA = opt.lang === 'ja';
const say = (...a) => console.log(...a);
const sleep = ms => new Promise(r => setTimeout(r, ms));
const fails = [];
const check = (ok, what) => { say(`${ok ? 'ok  ' : 'FAIL'} ${what}`); if (!ok) fails.push(what); return ok; };
if (opt.shots) mkdirSync(opt.shots, { recursive: true });

/** A rate said by the hour, EN and JA (the words of Q-LPT-8's brief). */
const HOURLY = /\/h\b|\bper hour\b|\ban hour\b|\bevery hour\b|\bhourly\b|毎時|\/\u2060?時|1時間に|時間ごと|時間あたり/i;
/** A rate said by the turn. */
const PER_TURN = JA ? /\/\u2060?ターン|毎ターン/ : /\/turn\b|\bper turn\b|\ba turn\b/i;
const WALLET = /\bwallet\b|\bconnect\b|sign[- ]?up|ウォレット|接続して|登録して/i;

const srv = await serveStatic({ dir: opt.dir, port: Number(opt.port), prefix: opt.prefix });
const browser = await chromium.launch(muted({ headless: true }));
const MUTE_GAME = () => { try { localStorage.setItem('ps-ffx:v1', JSON.stringify({ v: 1, muted: true })); localStorage.setItem('wylls-bgm:v1', JSON.stringify({ v: 1, on: false })); localStorage.setItem('wylls-bell:v1', JSON.stringify({ v: 1, on: false })); } catch { /* no storage */ } };
const tag = `${opt.tag ? `${opt.tag}-` : ''}${opt.lang}-${opt.width}x${opt.height}`;
const shot = async (page, name, el = null) => {
  if (!opt.shots) return;
  try { if (el && (await el.count()) && (await el.first().isVisible())) { await el.first().screenshot({ path: `${opt.shots}/${tag}-${name}.png` }); return; } } catch { /* the page instead */ }
  await page.screenshot({ path: `${opt.shots}/${tag}-${name}.png` }).catch(() => {});
};

async function open(query) {
  const context = await browser.newContext({ viewport: { width: Number(opt.width), height: Number(opt.height) }, locale: JA ? 'ja-JP' : 'en-US', timezoneId: 'UTC', serviceWorkers: 'block', ...(opt.phone ? { isMobile: true, hasTouch: true, deviceScaleFactor: 2 } : {}) });
  await context.addInitScript(MUTE_GAME);
  const page = await context.newPage(), w = { context, page, problems: [], offsite: [] };
  page.on('pageerror', e => w.problems.push(`page error: ${e.message}`));
  page.on('console', m => { if (m.type() === 'error') w.problems.push(`console: ${m.text()}`); });
  page.on('request', r => { const u = new URL(r.url()); if (!(u.protocol === 'data:' || u.protocol === 'blob:' || u.href.startsWith(srv.url))) w.offsite.push(u.href); });
  await page.goto(`${srv.url}?${query ? `${query}&` : ''}lang=${opt.lang}`);
  return w;
}
const summary = page => page.evaluate(async () => (await globalThis.__wyllsDemo.world()).summary());
const goal = page => page.evaluate(async () => (await globalThis.__wyllsDemo.world()).goal());
async function join(page) {
  for (let i = 0; i < 6 && opt.phone && await page.locator('#demo-upright button').first().isVisible().catch(() => false); i++) { await page.locator('#demo-upright button').first().click().catch(() => {}); await sleep(300); }
  await page.locator('[data-act="pick-faction"]').first().waitFor({ state: 'visible', timeout: 60_000 });
  await page.locator('#demo-cover').waitFor({ state: 'detached', timeout: 30_000 }).catch(() => {});
  await page.locator('[data-act="pick-faction"]').nth(Number(opt.nation)).evaluate(e => e.click());
  const go = page.locator('[data-stable="join-go"]:not([disabled])').first();
  await go.waitFor({ state: 'attached', timeout: 30_000 });
  await go.evaluate(e => e.click());
  let me = null;
  for (let i = 0; i < 160 && !me; i++) { await sleep(250); me = (await summary(page)).me; }
  return me;
}
/** Every text the page shows or says: visible text, aria-labels and titles. */
const pageWords = (page, sel = 'body') => page.evaluate(s => {
  const root = document.querySelector(s);
  if (!root) return '';
  const out = [root.innerText];
  for (const el of root.querySelectorAll('[aria-label], [title]')) out.push(el.getAttribute('aria-label') ?? '', el.getAttribute('title') ?? '');
  for (const el of root.querySelectorAll('.visually-hidden')) out.push(el.textContent ?? '');
  return out.join('\n');
}, sel);
/** The lines of `words` that match `re` (each once). */
const linesOf = (words, re) => [...new Set(words.split('\n').map(x => x.trim()).filter(x => re.test(x)))];
async function press(page, sel, timeout = 6_000) {
  const l = page.locator(sel).first(), t0 = Date.now();
  for (;;) {
    try { await l.waitFor({ state: 'attached', timeout: 1_000 }); await l.evaluate(el => el.scrollIntoView({ block: 'center' })); await l.evaluate(el => el.click()); return true; } catch { if (Date.now() - t0 > timeout) return false; await sleep(150); }
  }
}
const tab = async (page, name) => {
  const open = await page.evaluate(n => { const FS = globalThis.__wyllsDemo.modules['fstate.mjs']?.FS; return FS?.tab === n && document.getElementById('panel')?.dataset.drawer === 'open'; }, name);
  return open || press(page, `#tabs [data-tab="${name}"]`);
};
const unfold = (page, key) => page.evaluate(k => { const d = document.querySelector(`details[data-fold="${k}"]`); if (d && !d.open) d.open = true; return !!d; }, key);
async function done(w, what) {
  check(w.offsite.length === 0, `${what}: no request left the static host (${w.offsite.length})`);
  check(w.problems.length === 0, `${what}: no console / page error${w.problems.length ? `: ${[...new Set(w.problems)].slice(0, 3).join(' | ')}` : ''}`);
  await w.context.close();
}

/** Join, let turns pass, open every place that shows a rate; `{places: {name: words}, all}`. */
async function readRates(w, part) {
  const { page } = w;
  check(!!(await join(page)), `${part}: joined (${tag})`);
  for (let i = 0; i < Number(opt.turns); i++) { await page.evaluate(() => globalThis.__wyllsDemo.skip(12_000)); await sleep(400); }
  await sleep(1200);
  const places = {};
  // the strip: its tokens (text, hover text, names)
  places.strip = await pageWords(page, '#res-strip');
  await shot(page, `${part}-1-strip`);
  // the popover of every resource / of one resource
  if (await press(page, 'button.res[data-act="res-open"]', 4_000)) {
    await sleep(500);
    places.stripPop = await pageWords(page, '#res-pop');
    await shot(page, `${part}-2-strip-pop`, page.locator('#res-pop, .res-pop'));
    if (await press(page, '#res-pop [data-act="res-open"][data-r], .res-pop [data-act="res-open"][data-r]', 1_500)) { await sleep(400); places.stripPopOne = await pageWords(page, '#res-pop, .res-pop'); }
    await page.keyboard.press('Escape').catch(() => {});
    await sleep(300);
  }
  // the village card: the Resources table and the build list
  if (await tab(page, 'holding')) {
    await sleep(700);
    await unfold(page, 'v-build'); await unfold(page, 'v-facts');
    await sleep(500);
    places.holding = await pageWords(page, '#panel');
    const ledger = page.locator('#panel table.ledger');
    if (await ledger.count()) { await ledger.first().evaluate(e => e.scrollIntoView({ block: 'center' })); await sleep(300); }
    await shot(page, `${part}-3-resources-table`, opt.phone ? null : ledger);
    const build = page.locator('#hp-build, #panel .build-row');
    if (await build.count()) { await build.first().evaluate(e => e.scrollIntoView({ block: 'start' })); await sleep(300); }
    await shot(page, `${part}-4-build-list`, opt.phone ? null : page.locator('#hp-build'));
    await press(page, '[data-act="drawer-close"]', 1_500);
    await sleep(400);
  }
  // the hand bar's build card (the quick buttons and the tile lens)
  if (await press(page, '[data-act="hand-pop"][data-pop="build"]', 2_000)) {
    await sleep(600);
    places.handBuild = await pageWords(page, '#hand-pop');
    await shot(page, `${part}-5-hand-build`, opt.phone ? null : page.locator('#hand-pop'));
    if (await press(page, '#hand-pop [data-act="build"][data-item="0"]', 1_500)) { await sleep(700); places.handLens = await pageWords(page, '#hand-pop'); await shot(page, `${part}-6-hand-lens`); }
    await page.keyboard.press('Escape').catch(() => {});
    await sleep(300);
  }
  // the goal card (science: what the village grows)
  if (await page.evaluate(() => document.getElementById('demo-goal')?.classList.contains('folded'))) { await press(page, '#demo-goal [data-dg="fold"]', 3_000); await sleep(400); }
  places.goal = await pageWords(page, '#demo-goal');
  const sci = page.locator('#demo-goal .dg-sci');
  if (await sci.count()) { await sci.first().evaluate(e => e.scrollIntoView({ block: 'center' })); await sleep(300); }
  await shot(page, `${part}-7-goal-science`, opt.phone ? null : sci);
  places.body = await pageWords(page);
  const all = Object.values(places).join('\n');
  if (opt.shots) writeFileSync(`${opt.shots}/${tag}-${part}-words.txt`, Object.entries(places).map(([k, v]) => `==== ${k}\n${v}`).join('\n'));
  return { places, all };
}

if (PARTS.has('war')) {
  const w = await open('');
  const { places, all } = await readRates(w, 'war');
  const g = await goal(w.page);
  check(!!g?.war, `war: the page plays the War (goal record has war: ${!!g?.war}, T ${g?.war?.T})`);
  const hourly = linesOf(all, HOURLY), perTurn = linesOf(all, PER_TURN);
  say(`    hourly lines (${hourly.length}): ${hourly.slice(0, 30).join(' ‖ ') || '(none)'}`);
  say(`    per-turn lines (${perTurn.length}): ${perTurn.slice(0, 30).join(' ‖ ') || '(none)'}`);
  if (!opt['report-only']) {
    check(hourly.length === 0, `war: no rate is said by the hour anywhere read${hourly.length ? `: ${hourly.slice(0, 8).join(' ‖ ')}` : ''}`);
    check(linesOf(places.strip ?? '', PER_TURN).length > 0, 'war: the strip says its rates per turn');
    check(linesOf(places.holding ?? '', JA ? /毎ターン/ : /Per turn/).length > 0, `war: the Resources table's column is ${JA ? '「毎ターン」' : '"Per turn"'}`);
    check(linesOf(places.holding ?? '', PER_TURN).length > 1, 'war: the build list and the table say per turn');
    check(linesOf(places.goal ?? '', PER_TURN).length > 0 || !/science|科学/i.test(places.goal ?? ''), 'war: the goal card\'s science says per turn');
    check(!WALLET.test(all), `war: no wallet / connect / sign-up words${WALLET.test(all) ? ` (${WALLET.exec(all)[0]})` : ''}`);
  }
  await done(w, 'war');
}

if (PARTS.has('classic')) {
  const w = await open('classic=1');
  const { all } = await readRates(w, 'classic');
  const hourly = linesOf(all, HOURLY), perTurn = linesOf(all, /\/turn\b|\/\u2060?ターン/);
  say(`    classic hourly lines (${hourly.length}): ${hourly.slice(0, 12).join(' ‖ ') || '(none)'}`);
  if (!opt['report-only']) {
    check(hourly.length > 0, 'classic: the rates are still said by the hour (turn terms are the War\'s only)');
    check(perTurn.length === 0, `classic: no rate per turn${perTurn.length ? `: ${perTurn.slice(0, 4).join(' ‖ ')}` : ''}`);
  }
  await done(w, 'classic');
}

await browser.close();
await srv.close();
say(fails.length ? `\n${fails.length} FAILED` : '\nall passed');
process.exit(fails.length && !opt['report-only'] ? 1 : 0);
