// Pot PR 1 → the PRIZE FROM WYLLS (owner r0ze 2026-12-15 22:39 JST, inbox 2026-12-15-2239; no entry fee, nobody pays in): the war's prize on the BUILT page — headless
// Chromium, MUTED twice over (the browser's --mute-audio via scripts/browser/muted.mjs, and the game's own sound, music and
// bell off in localStorage before the page loads). Keyless as the other war checks: the page signs with its test Dev Wallet
// in the browser (local / key-tests only, like solo-war-p1-check.mjs).
//   1. at the start (before and after the village is placed): the card's prize line "Prize from Wylls: 100 Demo USDC"
//      (JA: 「Wyllsが出す賞金：100 Demo USDC」) and the world's record: open, 100 from Wylls, nobody owes anything;
//   2. a full match to its result: the card's line names the payout, the result screen has the settlement line, the page
//      agrees with the world's record (winners = the result's nations, every base unit paid);
//   3. a time-up match (?war-rules=… slow paths): the first place(s) paid (Q-SW1-3);
//   4. "Demo USDC" only inside data-pot; no other crypto word on the card or the result; nothing left the static host;
//      no console error. The classic demo (?classic=1) has no pot.
//   node pot-pr1-check.mjs [--dir dist] [--port 0] [--lang en|ja] [--width 1440 --height 900] [--phone] [--nation 2] [--shots DIR]
import { chromium } from 'playwright-core';
import { mkdirSync } from 'node:fs';
import { parseArgs } from 'node:util';
import { serveStatic } from './serve.mjs';
import { muted } from '../../scripts/browser/muted.mjs';

const { values: opt } = parseArgs({ options: {
  dir: { type: 'string', default: new URL('dist', import.meta.url).pathname }, port: { type: 'string', default: '0' }, prefix: { type: 'string', default: '/wylls/' },
  lang: { type: 'string', default: 'en' }, width: { type: 'string', default: '1440' }, height: { type: 'string', default: '900' }, nation: { type: 'string', default: '2' },
  shots: { type: 'string' }, phone: { type: 'boolean', default: false },
} });
const JA = opt.lang === 'ja';
const say = (...a) => console.log(...a);
const sleep = ms => new Promise(r => setTimeout(r, ms));
const fails = [];
const check = (ok, what) => { say(`${ok ? 'ok  ' : 'FAIL'} ${what}`); if (!ok) fails.push(what); return ok; };
if (opt.shots) mkdirSync(opt.shots, { recursive: true });
const CRYPTO = /\b(wallet|token|crypto|blockchain|NFT|Solana|USDC|on-chain|lamports?|SOL|connect|sign[- ]?up)\b|ウォレット|トークン|暗号資産|ブロックチェーン/i;
const SLOW = { science: { cost: 100000 }, economy: { cost: [100000, 100000, 100000] }, exploration: { aiFromBells: 999 }, diplomacy: { firstSession: 999 } };
const U = 1_000_000;

const srv = await serveStatic({ dir: opt.dir, port: Number(opt.port), prefix: opt.prefix });
const browser = await chromium.launch(muted({ headless: true }));
const MUTE_GAME = () => { try { localStorage.setItem('ps-ffx:v1', JSON.stringify({ v: 1, muted: true })); localStorage.setItem('wylls-bgm:v1', JSON.stringify({ v: 1, on: false })); localStorage.setItem('wylls-bell:v1', JSON.stringify({ v: 1, on: false })); } catch { /* no storage */ } };
const tag = `${opt.lang}-${opt.phone ? 'phone' : 'desktop'}-${opt.width}x${opt.height}`;
const shot = async (page, name) => { if (opt.shots) await page.screenshot({ path: `${opt.shots}/${tag}-${name}.png` }); };

async function open(query) {
  const context = await browser.newContext({ viewport: { width: Number(opt.width), height: Number(opt.height) }, locale: JA ? 'ja-JP' : 'en-US', timezoneId: 'UTC', serviceWorkers: 'block', ...(opt.phone ? { isMobile: true, hasTouch: true, deviceScaleFactor: 2 } : {}) });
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
const muteOk = page => page.evaluate(() => JSON.parse(localStorage.getItem('ps-ffx:v1') ?? '{}').muted === true && JSON.parse(localStorage.getItem('wylls-bgm:v1') ?? '{}').on === false);
async function join(page) {
  // (solo-war-p1-check.mjs's: pick the nation, press the start button, wait for the player's village)
  await page.locator('[data-act="pick-faction"]').first().waitFor({ state: 'visible', timeout: 60_000 });
  await page.locator('[data-act="pick-faction"]').nth(Number(opt.nation)).click();
  const go = page.locator('[data-stable="join-go"]:not([disabled])').first();
  await go.waitFor({ state: 'visible', timeout: 30_000 });
  await go.click();
  let me = null;
  for (let i = 0; i < 160 && !me; i++) { await sleep(250); me = (await summary(page)).me; }
  return me;
}
async function skipUntil(page, until, max = 100) {
  for (let i = 0; i < max; i++) { const g = await goal(page); if (until(g)) return g; await page.evaluate(() => globalThis.__wyllsDemo.skip(12_000)); await sleep(120); }
  return goal(page);
}
/** The card's pot line, the result's settlement, and the card / result text without the pot elements. */
const potView = page => page.evaluate(() => {
  const line = document.querySelector('#demo-goal [data-pot]'), settle = document.querySelector('#demo-result [data-pot="settle"]');
  let text = '';
  for (const s of ['#demo-goal', '#demo-result']) { const el = document.querySelector(s); let t = el?.innerText ?? ''; for (const p of el?.querySelectorAll('[data-pot]') ?? []) t = t.replace(p.innerText, ''); text += `${t}\n`; }
  return { line: line?.innerText ?? null, state: line?.dataset.pot ?? null, got: line ? Number(line.dataset.potGot) : null, title: line?.getAttribute('title') ?? null,
    settle: settle?.innerText ?? null, winners: settle?.dataset.potWinners ?? null, sgot: settle ? Number(settle.dataset.potGot) : null, text };
});
const potClean = s => !CRYPTO.test(String(s ?? '').replace(/Demo USDC/g, ''));
async function unfold(page) {
  // (a phone / the war card may start folded: the pot line stands under the strip, outside the folded body — no unfold needed)
  await page.locator('#demo-goal [data-pot]').waitFor({ state: 'visible', timeout: 15_000 }).catch(() => {});
}
async function finish(w, what) {
  check(w.offsite.length === 0, `${what}: no request left the static host (${w.offsite.length})`);
  check(w.problems.length === 0, `${what}: no console / page error${w.problems.length ? `: ${[...new Set(w.problems)].slice(0, 3).join(' | ')}` : ''}`);
  await w.context.close();
}
const OPEN_RE = JA ? /^Wyllsが出す賞金：100 Demo USDC$/ : /^Prize from Wylls: 100 Demo USDC$/;

// ================================================================== 1–2. a full match
{
  const w = await open('war=1'), { page } = w;
  check(await muteOk(page), 'the game\'s own sound and music are off (and the browser is --mute-audio)');
  const pre = await goal(page);
  check(pre.prize?.state === 'open' && pre.prize.total === 100 * U && pre.prize.from === 'wylls' && pre.prize.paid.every(x => x === 0) && !('stakes' in pre.prize), `before the village: the world's prize is open, 100 from Wylls, nobody owes anything (${JSON.stringify({ state: pre.prize?.state, total: pre.prize?.total })})`);
  const g0 = await join(page);
  check(!!g0, `joined as nation ${opt.nation} (${tag})`);
  await skipUntil(page, g => g.war && g.war.T >= 2, 10);
  await unfold(page);
  await sleep(1200);
  const v0 = await potView(page);
  check(OPEN_RE.test(v0.line ?? ''), `the start: the card's pot line "${v0.line}"`);
  check(/Demo USDC/.test(v0.title ?? '') && potClean(v0.title), `its tooltip says practice money: "${v0.title}"`);
  check(potClean(v0.line) && !CRYPTO.test(v0.text), 'no crypto word but "Demo USDC" (and only in the pot line)');
  await shot(page, '1-start-pot');
  const g = await skipUntil(page, x => !!x.result, 90);
  check(!!g.result, `the match decided at T${g.result ? g.result.bell - g.posted : '?'} (${g.result?.timeout ? 'time-up' : JSON.stringify(g.result?.paths)})`);
  check(g.prize?.state === 'paid' && JSON.stringify(g.prize.winners) === JSON.stringify([...g.result.nations].sort((a, b) => a - b)) && g.prize.paid.reduce((a, b) => a + b, 0) === g.prize.total,
    `the world's pot paid to the result's winners ${JSON.stringify(g.prize?.winners)} (paid ${JSON.stringify(g.prize?.paid)})`);
  await page.locator('#demo-result [data-pot="settle"]').waitFor({ state: 'attached', timeout: 30_000 }).catch(() => {});
  await sleep(1500);
  const v1 = await potView(page);
  const mine = g.prize.paid[g.player];
  check(v1.state === 'paid' && v1.got === mine, `the card's line after the result: "${v1.line}" (got ${v1.got} = world ${mine})`);
  check(v1.settle !== null && v1.winners === g.prize.winners.join(' ') && v1.sgot === mine, `the result screen's settlement: "${v1.settle}"`);
  check(JA ? /Wyllsが出す賞金/.test(v1.settle ?? '') && /あなたの受け取り/.test(v1.settle ?? '') && !/参加費|参加 \d|差し引き|総取り/.test(v1.settle ?? '') : /Prize from Wylls/.test(v1.settle ?? '') && /You received/.test(v1.settle ?? '') && !/entry|net|takes all|\bpot\b/i.test(v1.settle ?? ''), 'the prize line names what you received; no entry, no net');
  check(potClean(v1.line) && potClean(v1.settle) && !CRYPTO.test(v1.text), 'after the result: no crypto word but "Demo USDC" (and only in the pot elements)');
  // the settlement in view: scroll the result card to it
  await page.locator('#demo-result [data-pot="settle"]').scrollIntoViewIfNeeded().catch(() => {});
  await sleep(400);
  await shot(page, '2-result-settlement');
  await page.locator('#demo-result [data-dr="look"]').click().catch(() => {});
  await sleep(800);
  await shot(page, '3-card-after-result');
  await finish(w, 'full match');
}
// ================================================================== 3. a time-up match
{
  const w = await open(`war=1&war-rules=${encodeURIComponent(JSON.stringify(SLOW))}`), { page } = w;
  check(!!(await join(page)), 'joined (time-up world)');
  const g = await skipUntil(page, x => !!x.result, 100);
  const first = (g.result?.ranks ?? []).filter(r => r.rank === 1).map(r => r.nation).sort((a, b) => a - b);
  check(g.result?.timeout === true && JSON.stringify(g.prize?.winners) === JSON.stringify(first) && g.prize.timeout === true, `time-up: the first place(s) ${JSON.stringify(first)} paid (${JSON.stringify(g.prize?.paid)})`);
  await page.locator('#demo-result [data-pot="settle"]').waitFor({ state: 'attached', timeout: 30_000 }).catch(() => {});
  await sleep(1200);
  const v = await potView(page);
  check(v.settle !== null && v.winners === first.join(' '), `the time-up settlement: "${v.settle}"`);
  await page.locator('#demo-result [data-pot="settle"]').scrollIntoViewIfNeeded().catch(() => {});
  await sleep(400);
  await shot(page, '4-timeup-settlement');
  await finish(w, 'time-up match');
}
// ================================================================== 4. the classic demo: no pot
{
  const w = await open('classic=1'), { page } = w;
  await page.locator('[data-act="pick-faction"]').first().waitFor({ state: 'visible', timeout: 60_000 });
  const g = await goal(page);
  check(g.prize === undefined && g.war === undefined, 'the classic world has no prize');
  check(await page.locator('[data-pot]').count() === 0 && !/USDC/.test(await page.locator('body').innerText()), 'the classic page shows no pot and no USDC');
  await finish(w, 'classic');
}
await browser.close();
await srv.close?.();
say(fails.length ? `\n${fails.length} FAILED` : '\nall ok');
process.exit(fails.length ? 1 : 0);
