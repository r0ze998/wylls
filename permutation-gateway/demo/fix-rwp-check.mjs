#!/usr/bin/env node
// fix-rwp — owner Q-RWP-1, 3, 5, 6 (a) (r0ze 2026-12-07 22:40, inbox 2026-12-07-2240-r0ze-all-recommended-wyl16-rwp.md), in
// the browser: headless Chromium (muted) on the REAL Pages host name, dist/ routed in the browser (no socket; every other
// request refused and counted; only GET). Real keys and clicks on the page; the world's own goal record is only DRESSED
// (live.goal wrapped, as smoke-diplomacy.mjs --stand-in does) to set each premise at once instead of playing ~100 turns.
// Q-RWP-4 (the confirm countdown) needs the world's real judgement turn: smoke-goal.mjs --path win shows it played.
//
//   node fix-rwp-check.mjs [--dir dist] [--runs en-1440x900,ja-390x844] [--shots DIR]
//
//   C1  (Q-RWP-3) a council that chose the player: the banner over the map ("World council: your nation chosen (1/2)" /
//       「世界会議：あなたの国が選ばれました（1/2）」), a polite status, gone after about 6 s
//   C2  (Q-RWP-5) the player's science at 3/3 (being confirmed): no Contribute on the goal card nor in "While you wait"
//   C3  (Q-RWP-1) the result comes (with the deciding council in the same look): an Escape at once does NOT close it; the
//       council banner stands above it (dcb-over); after the grace Escape closes it ("Keep looking"); the card's "Show the
//       result" opens it again; a mouse click on "Keep looking" closes it at once
//   C4  (Q-RWP-6) while the result screen stands a turn passes with no 「Turn N / A new turn」 banner (#bell-toll never the
//       effects' banner host); after "Keep looking" the next turn's banner plays again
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
  runs: { type: 'string', default: 'en-1440x900,ja-390x844' }, shots: { type: 'string' }, nation: { type: 'string', default: '0' },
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
  return r.fulfill({ status: 404, contentType: TYPES['.html'], body: 'not found' });
};

const browser = await chromium.launch(muted({ headless: true }));
const me = Number(opt.nation);
for (const run of opt.runs.split(',')) {
  const [lang, size] = run.split('-'), [w, h] = size.split('x').map(Number), JA = lang === 'ja', phone = w < 760;
  say(`\n== ${run}`);
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, ...(phone ? { isMobile: true, hasTouch: true, deviceScaleFactor: 2 } : {}), locale: JA ? 'ja-JP' : 'en-US', timezoneId: 'UTC', serviceWorkers: 'block' });
  await ctx.route('**/*', route);
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  const shot = async n => { if (opt.shots) await page.screenshot({ path: `${opt.shots}/${run}-${n}.png` }).catch(() => {}); };
  await page.goto(`${o}${pre}?lang=${lang}`);
  await page.locator('[data-act="pick-faction"]').first().waitFor({ state: 'visible', timeout: 30_000 });
  await page.locator('[data-act="pick-faction"]').nth(me).click();
  await page.locator('[data-stable="join-go"]:not([disabled])').first().click({ timeout: 30_000 });
  await page.waitForFunction(async () => (await globalThis.__wyllsDemo.world()).goal()?.posted != null, null, { timeout: 30_000 });
  await sleep(2500);
  // (the effects' turn banner: counted whenever #bell-toll becomes its host — fx/effects.mjs banner `into`)
  await page.evaluate(() => {
    globalThis.__rwpToll = 0;
    const el = document.getElementById('bell-toll');
    new MutationObserver(() => { if (el.classList.contains('fx-banner-host')) globalThis.__rwpToll++; }).observe(el, { attributes: true, attributeFilter: ['class'] });
  });
  // the dressing: `extra` is merged into every record the card reads (diplomacy sessions, science, the result)
  await page.evaluate(async () => {
    const live = await globalThis.__wyllsDemo.world(), goal = live.goal.bind(live);
    globalThis.__rwpDress = g => g;
    live.goal = (...a) => { const g = goal(...a); return g && g.posted !== null ? globalThis.__rwpDress(g) : g; };
  });

  // C1: a council chose the player (1/2)
  await page.evaluate(me => { globalThis.__rwpDress = g => (g.diplomacy ? { ...g, diplomacy: { ...g.diplomacy, sessions: [...(g.diplomacy.sessions ?? []), { bell: g.turn, chosen: me, streak: 1, total: [4, 0, 0, 0, 0, 0] }], streak: { nation: me, count: 1 } } } : g); }, me);
  const banner = page.locator('#demo-council');
  const shown = await banner.waitFor({ state: 'visible', timeout: 5_000 }).then(() => true, () => false);
  const btxt = shown ? (await banner.innerText()).replace(/\s+/g, ' ') : '';
  check(shown && (JA ? btxt.includes('世界会議：あなたの国が選ばれました（1/2）') && /次の会議（ターン \d+）でもう1回選ばれると勝ちです。/.test(btxt) : btxt.includes('World council: your nation chosen (1/2)') && /Chosen once more at the next council \(turn \d+\), you win\./.test(btxt)), `C1 the council banner: "${btxt}"`);
  check(await banner.getAttribute('role') === 'status' && await banner.getAttribute('aria-live') === 'polite', 'C1 a polite status');
  const box1 = await banner.boundingBox();
  check(!!box1 && box1.x >= 0 && box1.x + box1.width <= w + 1 && box1.y >= 0, `C1 inside the screen (${JSON.stringify(box1)})`);
  await shot('c1-council');
  await sleep(6_800);
  check(!(await banner.isVisible()), 'C1 gone after about 6 s');

  // C2: science 3/3, being confirmed — no Contribute
  await page.evaluate(me => {
    globalThis.__rwpDress = g => {
      if (!g.science) return g;
      const known = [...g.science.known]; known[me] = g.science.rules?.need ?? 3;
      return { ...g, science: { ...g.science, known, village: Math.max(60, g.science.village ?? 0) } };
    };
  }, me);
  await sleep(2_000);
  const sciCard = await page.locator('#demo-goal [data-dg="sci"]').count(), sciWait = await page.locator('[data-dg-act="sci"]').count();
  check(sciCard === 0 && sciWait === 0, `C2 science 3/3: no Contribute on the card (${sciCard}) nor in "While you wait" (${sciWait})`);
  await page.evaluate(() => { globalThis.__rwpDress = g => g; });
  await sleep(2_000);
  check(await page.locator('#demo-goal [data-dg="sci"]').count() > 0 || (await page.evaluate(async () => (await globalThis.__wyllsDemo.world()).goal().science.village)) === 0, 'C2 back to 0/3: Contribute again (or no science in the village yet)');

  // C3 + C4: the result, with the deciding council in the same look
  await page.evaluate(me => {
    let at = null;
    globalThis.__rwpDress = g => {
      at ??= g.turn;
      const foe = (me + 2) % 6;
      const d = g.diplomacy ? { ...g.diplomacy, sessions: [...(g.diplomacy.sessions ?? []), { bell: at, chosen: foe, streak: 2, total: [0, 0, 4, 0, 0, 0] }], streak: { nation: foe, count: 2 } } : g.diplomacy;
      return { ...g, diplomacy: d, result: { state: 'lost', bell: at, nations: [foe], paths: [{ path: 'diplomacy', nations: [foe] }], judgedBell: at } };
    };
  }, me);
  const box = page.locator('#demo-result');
  check(await box.waitFor({ state: 'visible', timeout: 5_000 }).then(() => true, () => false), 'C3 the result screen');
  await page.keyboard.press('Escape');
  await sleep(300);
  check(await box.isVisible(), 'C3 an Escape at once (the drawer\'s) does NOT close it');
  check(await banner.isVisible() && (await banner.getAttribute('class') ?? '').includes('dcb-over'), `C3 the deciding council's banner stands above it (${await banner.getAttribute('class')})`);
  const zb = await page.evaluate(() => [getComputedStyle(document.getElementById('demo-council')).zIndex, getComputedStyle(document.getElementById('demo-result')).zIndex]);
  check(Number(zb[0]) > Number(zb[1]), `C3 banner z ${zb[0]} > result z ${zb[1]}`);
  await shot('c3-result-council');
  // C4: a turn while the screen stands — no turn banner
  const toll0 = await page.evaluate(() => globalThis.__rwpToll);
  await page.evaluate(() => globalThis.__wyllsDemo.skip(12_000));
  await sleep(3_500);
  const toll1 = await page.evaluate(() => globalThis.__rwpToll);
  check(toll1 === toll0 && await box.isVisible(), `C4 a turn passed under the result screen with no turn banner (${toll0} → ${toll1})`);
  await page.keyboard.press('Escape');
  await sleep(400);
  check(!(await box.isVisible()), 'C3 after the grace Escape closes it ("Keep looking")');
  const again = page.locator('#demo-goal [data-dg="result"]');
  // (a phone: with a drawer open the card keeps its header only — demo-goal-polish-1 —; the player closes the drawer and opens the card)
  if (phone) {
    const close = page.locator('[data-act="drawer-close"]:visible').first();
    if (await close.count()) { await close.click(); await sleep(500); }
    if (await page.evaluate(() => document.getElementById('demo-goal')?.classList.contains('folded'))) { await page.locator('#demo-goal [data-dg="fold"]').click(); await sleep(400); }
  }
  const reopenTxt = await again.innerText().catch(() => '');
  check(reopenTxt === (JA ? '結果の画面を見る' : 'Show the result'), `C3 the card offers "${reopenTxt}"`);
  await shot('c3-reopen');
  await again.click();
  check(await box.waitFor({ state: 'visible', timeout: 3_000 }).then(() => true, () => false), 'C3 pressing it opens the result screen again');
  await box.locator('[data-dr="look"]').click();
  await sleep(300);
  check(!(await box.isVisible()), 'C3 a mouse click on "Keep looking" closes it at once (no grace for a pointer)');
  await sleep(900);
  const toll2 = await page.evaluate(() => globalThis.__rwpToll);
  await page.evaluate(() => globalThis.__wyllsDemo.skip(12_000));
  await sleep(3_500);
  const toll3 = await page.evaluate(() => globalThis.__rwpToll);
  // (merge train 2: #620 fix-vpr604, owner Q-VPR604-1 (a) 2026-12-08 21:01 — after the result the world goes on with NO
  //  "A new turn" banner, also after "Keep looking"; this line used to ask for the banner back, Q-RWP-6's older reading)
  check(toll3 === toll2, `C4 after "Keep looking" the next turns stay quiet: no turn banner after the result (${toll2} → ${toll3})`);
  check(errors.length === 0, `no page error (${errors.join(' | ')})`);
  await ctx.close();
}
await browser.close();
check(offsite.length === 0, `no request left the host, none but GET (${offsite.slice(0, 3).join(' ')})`);
say(`\n${oks} ok, ${fails.length} failed`);
process.exit(fails.length ? 1 : 0);
