#!/usr/bin/env node
// The war's turn dial in a browser (war-turn-dial, owner r0ze 2026-12-13 08:01 §4.1): headless Chromium, MUTED twice over
// (--mute-audio via scripts/browser/muted.mjs, and the game's own sound, music and bell off in localStorage before the page
// loads — r0ze 2026-12-08 20:12), on the built static bundle:
//   war      the bare address (the war is the default since solo MVP PR 6): the dial before the first village ("Turn — · Before start"), right after it ("Turn 0/75 · … left"),
//            and some turns on ("Turn N/75", N the goal record's own war.T); the dial's card the same; and NO text on the
//            page (visible text, aria-label, title) names a turn by the sample world's own count (40-something)
//   links    `?war=1` and `?seed=7` (a challenge link): the same dial before and right after the first village
//   end      the clock moved on until the match has a result: the dial stands at the result's match turn ("Turn N/75 · Game
//            Over"), and the result screen names no world turn either
//   classic  the classic demo (`?classic=1`): the dial says the world's own turn, as before
// Every part: no request off the static host, no console / page error.
//
//   node war-turn-dial-check.mjs [--dir dist] [--port 0] [--lang en|ja] [--width 1440 --height 900] [--nation 2] [--turns 5] [--shots DIR] [--only war,links,end,classic] [--phone]
import { chromium } from 'playwright-core';
import { mkdirSync, writeFileSync } from 'node:fs';
import { parseArgs } from 'node:util';
import { serveStatic } from './serve.mjs';
import { muted } from '../../scripts/browser/muted.mjs';

const { values: opt } = parseArgs({ options: {
  dir: { type: 'string', default: new URL('dist', import.meta.url).pathname }, port: { type: 'string', default: '0' }, prefix: { type: 'string', default: '/wylls/' },
  lang: { type: 'string', default: 'en' }, width: { type: 'string', default: '1440' }, height: { type: 'string', default: '900' }, nation: { type: 'string', default: '2' },
  turns: { type: 'string', default: '5' }, shots: { type: 'string' }, only: { type: 'string', default: 'war,links,end,classic' }, phone: { type: 'boolean', default: false },
} });
const PARTS = new Set(opt.only.split(',')), JA = opt.lang === 'ja';
const say = (...a) => console.log(...a);
const sleep = ms => new Promise(r => setTimeout(r, ms));
const fails = [];
const check = (ok, what) => { say(`${ok ? 'ok  ' : 'FAIL'} ${what}`); if (!ok) fails.push(what); return ok; };
if (opt.shots) mkdirSync(opt.shots, { recursive: true });

const srv = await serveStatic({ dir: opt.dir, port: Number(opt.port), prefix: opt.prefix });
const browser = await chromium.launch(muted({ headless: true }));
const MUTE_GAME = () => { try { localStorage.setItem('ps-ffx:v1', JSON.stringify({ v: 1, muted: true })); localStorage.setItem('wylls-bgm:v1', JSON.stringify({ v: 1, on: false })); localStorage.setItem('wylls-bell:v1', JSON.stringify({ v: 1, on: false })); } catch { /* no storage */ } };
const tag = `${opt.lang}-${opt.width}x${opt.height}`;
const shot = async (page, name) => { if (opt.shots) await page.screenshot({ path: `${opt.shots}/${tag}-${name}.png` }); };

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
const dial = page => page.evaluate(() => document.getElementById('bell-chip')?.textContent ?? '');
/** The dial's text once it matches `re` (the page paints it on its own tick), else its last text. */
async function dialSays(page, re, ms = 8000) {
  let text = '';
  for (const end = Date.now() + ms; Date.now() < end; await sleep(100)) { text = await dial(page); if (re.test(text)) break; }
  return text;
}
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
/** Every text the page shows or says: visible text, aria-labels and titles. */
const pageWords = page => page.evaluate(() => {
  const out = [document.body.innerText];
  for (const el of document.querySelectorAll('[aria-label], [title]')) out.push(el.getAttribute('aria-label') ?? '', el.getAttribute('title') ?? '');
  for (const el of document.querySelectorAll('.visually-hidden')) out.push(el.textContent ?? '');
  return out.join('\n');
});
/** The turns `words` names ("Turn 43", "turn 43", 「ターン 43」, 「第43ターン」) that are the world's own count: ≥ `posted`
 *  (`own`: match turns the war's rules name themselves — the exile vote at turn 45 —, not the world's). */
function worldTurns(words, posted, own = []) {
  const hits = [];
  for (const m of words.matchAll(/(?:[Tt]urn|ターン|第) ?(\d{1,4})(?!\d|\/)/g)) if (Number(m[1]) >= posted && !own.includes(Number(m[1]))) hits.push(words.slice(Math.max(0, m.index - 40), m.index + 30).replace(/\s+/g, ' '));
  return [...new Set(hits)];
}
async function done(w, what) {
  check(w.offsite.length === 0, `${what}: no request left the static host (${w.offsite.length})`);
  check(w.problems.length === 0, `${what}: no console / page error${w.problems.length ? `: ${[...new Set(w.problems)].slice(0, 3).join(' | ')}` : ''}`);
  await w.context.close();
}

// (after solo MVP PR 6 the war is the page's DEFAULT: the bare address plays it; `?war=1` and a challenge link's `?seed=N` too)
if (PARTS.has('links')) {
  for (const q of ['war=1', 'seed=7']) {
    const w = await open(q), { page } = w;
    await page.locator('#demo-cover').waitFor({ state: 'detached', timeout: 30_000 }).catch(() => {});
    await page.locator('[data-act="pick-faction"]').first().waitFor({ state: 'visible', timeout: 60_000 });
    const before = await dialSays(page, JA ? /開始前/ : /Before start/);
    check(before === (JA ? 'ターン — · 開始前' : 'Turn — · Before start'), `?${q}: before the first village the dial says "${before}"`);
    check(!!(await join(page)), `?${q}: joined`);
    const first = await dialSays(page, /\d+\/75/);
    check((JA ? /^ターン [01]\/75 · 残り/ : /^Turn [01]\/75 · /).test(first), `?${q}: right after the first village the dial says "${first}"`);
    await done(w, `?${q}`);
  }
}

if (PARTS.has('war')) {
  const w = await open(''), { page } = w;
  await page.locator('[data-act="pick-faction"]').first().waitFor({ state: 'visible', timeout: 60_000 });
  await page.locator('#demo-cover').waitFor({ state: 'detached', timeout: 30_000 }).catch(() => {});
  const before = await dialSays(page, JA ? /開始前/ : /Before start/);
  check(before === (JA ? 'ターン — · 開始前' : 'Turn — · Before start'), `before the first village the dial says "${before}"`);
  await shot(page, 'war-1-before');
  const me = await join(page);
  check(!!me, `joined (${tag})`);
  const g0 = await goal(page), posted = g0.posted;
  check(Number.isInteger(posted) && posted >= 40, `the sample world stood at turn ${posted} when the match began`);
  const first = await dialSays(page, /\d+\/75/);
  check((JA ? /^ターン [01]\/75 · 残り \d+:\d\d/ : /^Turn [01]\/75 · \d+:\d\d left/).test(first), `right after the first village the dial says "${first}"`);
  await shot(page, 'war-2-joined');
  const N = Number(opt.turns);
  for (let i = 0; i < 40; i++) { const g = await goal(page); if (g.war.T >= N) break; await page.evaluate(() => globalThis.__wyllsDemo.skip(12_000)); await sleep(350); }
  await sleep(1500);
  const g = await goal(page), now = await dialSays(page, new RegExp(`${g.war.T}/75`));
  check(now.startsWith(JA ? `ターン ${g.war.T}/75 · ` : `Turn ${g.war.T}/75 · `) && g.war.T >= N, `${N} turns on the dial says "${now}" (the record: T ${g.war.T}, world turn ${g.turn}, ${g.war.left} left)`);
  check(g.war.T + g.war.left === 75, `the dial's ${g.war.T}/75 and the strip's ${g.war.left} turns left make 75`);
  await shot(page, 'war-3-turns');
  // the dial's card
  await page.locator('#bell-pill').click();
  await page.locator('#dial-pop').waitFor({ state: 'visible', timeout: 5000 });
  const pop = await page.locator('#dial-pop .dial-pop-now').innerText();
  check(pop.replace(/\s+/g, ' ').includes(JA ? `ターン ${g.war.T}/75` : `Turn ${g.war.T}/75`) || pop.includes(`${g.war.T + 1}/75`), `the dial's card says "${pop.replace(/\s+/g, ' ')}"`);
  await shot(page, 'war-4-dialcard');
  let words = await pageWords(page);
  await page.keyboard.press('Escape');
  // every tab of the page, and its lists (the notices, the chronicle): what each says
  for (const tab of ['holding', 'hosts', 'marches', 'territory', 'more', 'map']) {
    const b = page.locator(`[data-act="tab"][data-tab="${tab}"]`).first();
    if (!(await b.count()) || !(await b.isVisible().catch(() => false))) continue;
    await b.click().catch(() => {});
    await sleep(700);
    words += `\n---- tab ${tab}\n${await pageWords(page)}`;
    await shot(page, `war-5-tab-${tab}`);
  }
  if (opt.shots) writeFileSync(`${opt.shots}/${tag}-war-words.txt`, words);
  const left = worldTurns(words, posted, [g.war.rules.exileAt, g.war.rules.guardsLeaveAt, g.war.rules.pinLock, g.war.rules.lastBell, g.war.rules.matchBells]);
  check(left.length === 0, `no text names a turn by the sample world's count (≥ ${posted})${left.length ? `: ${left.slice(0, 8).join(' ‖ ')}` : ''}`);
  const named = [...new Set([...words.matchAll(/[^\n。.]*(?:[Tt]urn|ターン) ?\d{1,2}(?!\d|\/| ?turns)[^\n。.]*/g)].map(m => m[0].trim().slice(0, 90)))].slice(0, 24);
  say(`    lines that name a match turn: ${named.length ? named.join(' ‖ ') : '(none on screen)'}`);
  // a reload resumes the same war: the dial at the match turn again (never the world's own count on the way)
  const seen = new Set();
  await page.exposeFunction('__dialSeen', t => { seen.add(t); });
  await page.addInitScript(() => { const tick = () => { const t = document.getElementById('bell-chip')?.textContent; if (t) globalThis.__dialSeen(t); requestAnimationFrame(tick); }; requestAnimationFrame(tick); });
  await page.reload();
  const g2 = await goal(page), back = await dialSays(page, /\d+\/75/, 30_000);
  check(g2.posted === posted && new RegExp(`^(?:Turn|ターン) (?:${g2.war.T}|${g2.war.T + 1})/75 · `).test(back), `after a reload the dial says "${back}" (the record: T ${g2.war.T})`);
  const raw = [...seen].filter(t => /(?:Turn|ターン) \d+(?!\d|\/)/.test(t));
  check(raw.length === 0, `while the save was read the dial never said a world turn (it said: ${[...new Set([...seen].map(t => t.replace(/ ·.*$/, '')))].join(' → ')})`);
  await done(w, 'war');
}

if (PARTS.has('end')) {
  const w = await open(''), { page } = w;
  await page.locator('#demo-cover').waitFor({ state: 'detached', timeout: 30_000 }).catch(() => {});
  check(!!(await join(page)), `end: joined (${tag})`);
  let g = await goal(page);
  for (let i = 0; i < 100 && !g.result; i++) { await page.evaluate(() => globalThis.__wyllsDemo.skip(12_000)); await sleep(150); g = await goal(page); }
  check(!!g.result, `end: the match has a result (${g.result?.state}, world turn ${g.result?.bell}, posted ${g.posted})`);
  // (the page's own clock reaches the result's turn a moment after the moved world: the dial stands there from then on)
  const T = g.result.bell - g.posted, over = await dialSays(page, new RegExp(`(?:Turn|ターン) ${T}/75 · (?:Game Over|ゲーム終了)`), 30_000);
  check(T <= 75 && over === (JA ? `ターン ${T}/75 · ゲーム終了` : `Turn ${T}/75 · Game Over`), `end: the dial stands at the result's match turn: "${over}"`);
  await sleep(1500);
  await shot(page, 'end-1-result');
  // (late in the match its own turns pass 43: here a world turn is one past the match's length — the world stands at 100+)
  const words = await pageWords(page), left = worldTurns(words, 76);
  if (opt.shots) writeFileSync(`${opt.shots}/${tag}-end-words.txt`, words);
  check(left.length === 0, `end: no text names a turn by the sample world's count (the world stands at ${g.turn}; none above 75)${left.length ? `: ${left.slice(0, 8).join(' ‖ ')}` : ''}`);
  await done(w, 'end');
}

if (PARTS.has('classic')) {
  const w = await open('classic=1'), { page } = w;
  await page.locator('[data-act="pick-faction"]').first().waitFor({ state: 'visible', timeout: 60_000 });
  const before = await dialSays(page, /\d/);
  check((JA ? /^ターン 4\d · 残り \d+:\d\d/ : /^Turn 4\d · \d+:\d\d left/).test(before), `classic: before the first village the dial says "${before}"`);
  const me = await join(page);
  check(!!me, `classic: joined (${tag})`);
  await page.evaluate(() => globalThis.__wyllsDemo.skip(24_000));
  await sleep(1500);
  const g = await goal(page), now = await dialSays(page, new RegExp(`(?:Turn|ターン) ${g.turn}\\b`));
  check(!g.war && g.turn > 43 && now.startsWith(JA ? `ターン ${g.turn} · ` : `Turn ${g.turn} · `) && !/\/75/.test(now), `classic: the dial says the world's turn "${now}" (world turn ${g.turn})`);
  const words = await pageWords(page), named = [...new Set([...words.matchAll(/[^\n。.]*(?:[Tt]urn|ターン) ?4\d(?!\d)[^\n。.]*/g)].map(m => m[0].trim()))].slice(0, 8);
  // (a phone shows no notice list beside the map: nothing to read there)
  check(opt.phone || named.length > 0, `classic: its lines name the world's turn: ${named.join(' ‖ ') || '(none on screen)'}`);
  await shot(page, 'classic-1-turns');
  await done(w, 'classic');
}

await browser.close();
await srv.close();
say(fails.length ? `\n${fails.length} FAILED` : '\nall passed');
process.exit(fails.length ? 1 : 0);
