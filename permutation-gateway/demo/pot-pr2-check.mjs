// Pot PR 2 (owner r0ze 2026-12-13 18:09 JST + Q-1 (a) 18:29; spec ch.3 「1×3設計」): the war's 1×3 alliance share on the BUILT
// page — headless Chromium, MUTED twice over (the browser's --mute-audio via scripts/browser/muted.mjs, and the game's own
// sound, music and bell off in localStorage before the page loads). Keyless as the other war checks.
//   1. an offer at each share from the card, two presses: Ally (the row turns into 20% / 35% / 50%, each saying what it
//      means) → a share (sent: the world's offer carries share_pct);
//   2. an alliance: its share on the card's status, the strip flag's title and the map (a share tag by the link);
//   3. an AI's alliance offer to the player: the strip line shows its share AND the proposer's record (fulfilment rate,
//      matches) = the world's simulated past;
//   4. a betrayal by the player: the strip says the share is void, the map's broken link carries it struck out;
//   5. the T60 last bell: every alliance and its share gone; then the result: the pot's shares are the alliances standing at it;
//   6. no crypto word but "Demo USDC" (and only in data-pot); nothing left the static host; no console error.
//   node pot-pr2-check.mjs [--dir dist] [--port 0] [--lang en|ja] [--width 1440 --height 900] [--phone] [--nation 2] [--seed N] [--shots DIR]
import { chromium } from 'playwright-core';
import { mkdirSync } from 'node:fs';
import { parseArgs } from 'node:util';
import { serveStatic } from './serve.mjs';
import { seatRep } from './src/warmask.mjs';
import { muted } from '../../scripts/browser/muted.mjs';
import { showWarCard } from './phone-war-card.mjs';   // (phone-goalcard-village: a phone's folded war card — Show first)

const { values: opt } = parseArgs({ options: {
  dir: { type: 'string', default: new URL('dist', import.meta.url).pathname }, port: { type: 'string', default: '0' }, prefix: { type: 'string', default: '/wylls/' },
  lang: { type: 'string', default: 'en' }, width: { type: 'string', default: '1440' }, height: { type: 'string', default: '900' }, nation: { type: 'string', default: '2' },
  seed: { type: 'string', default: '' }, shots: { type: 'string' }, phone: { type: 'boolean', default: false },
} });
const JA = opt.lang === 'ja', ME = Number(opt.nation);
const say = (...a) => console.log(...a);
const sleep = ms => new Promise(r => setTimeout(r, ms));
const fails = [];
const check = (ok, what) => { say(`${ok ? 'ok  ' : 'FAIL'} ${what}`); if (!ok) fails.push(what); return ok; };
if (opt.shots) mkdirSync(opt.shots, { recursive: true });
const CRYPTO = /\b(wallet|token|crypto|blockchain|NFT|Solana|USDC|on-chain|lamports?|SOL|connect|sign[- ]?up|gas)\b|ウォレット|トークン|暗号資産|ブロックチェーン/i;

const srv = await serveStatic({ dir: opt.dir, port: Number(opt.port), prefix: opt.prefix });
const browser = await chromium.launch(muted({ headless: true }));
const MUTE_GAME = () => { try { localStorage.setItem('ps-ffx:v1', JSON.stringify({ v: 1, muted: true })); localStorage.setItem('wylls-bgm:v1', JSON.stringify({ v: 1, on: false })); localStorage.setItem('wylls-bell:v1', JSON.stringify({ v: 1, on: false })); } catch { /* no storage */ } };
const tag = `${opt.lang}-${opt.phone ? 'phone' : 'desktop'}-${opt.width}x${opt.height}`;
const context = await browser.newContext({ viewport: { width: Number(opt.width), height: Number(opt.height) }, locale: JA ? 'ja-JP' : 'en-US', timezoneId: 'UTC', serviceWorkers: 'block', ...(opt.phone ? { isMobile: true, hasTouch: true, deviceScaleFactor: 2 } : {}) });
await context.addInitScript(MUTE_GAME);
const page = await context.newPage(), problems = [], offsite = [];
page.on('pageerror', e => problems.push(`page error: ${e.message}`));
page.on('console', m => { if (m.type() === 'error') problems.push(`console: ${m.text()}`); });
page.on('request', r => { const u = new URL(r.url()); if (!(u.protocol === 'data:' || u.protocol === 'blob:' || u.href.startsWith(srv.url))) offsite.push(u.href); });
await page.goto(`${srv.url}?war=1${opt.seed ? `&seed=${opt.seed}` : ''}&lang=${opt.lang}`);
const shot = async name => { if (opt.shots) await page.screenshot({ path: `${opt.shots}/${tag}-${name}.png` }); };
const goal = () => page.evaluate(async () => (await globalThis.__wyllsDemo.world()).goal());
const summary = () => page.evaluate(async () => (await globalThis.__wyllsDemo.world()).summary());
async function skipUntil(until, max = 100) {
  for (let i = 0; i < max; i++) { const g = await goal(); if (until(g)) return g; await page.evaluate(() => globalThis.__wyllsDemo.skip(12_000)); await sleep(150); }
  return goal();
}
const card = () => page.locator('#war-pact-card');
const flag = n => page.locator(`#demo-goal [data-pact-nation="${n}"]`);
async function openCard(n) {
  await flag(n).scrollIntoViewIfNeeded().catch(() => {});
  await flag(n).click();
  await card().waitFor({ state: 'visible', timeout: 10_000 }).catch(() => {});
  return card().isVisible();
}
async function closeCard() { await card().locator('[data-wp="close"]').click().catch(() => {}); await sleep(200); }
const said = () => page.locator('#war-pact-card .wp-said').innerText().catch(() => '');
const mineAlly = g => g.pact.pacts.filter(p => p.kind === 'ally' && (p.a === ME || p.b === ME));
const other = p => (p.a === ME ? p.b : p.a);
/** The war card / strip / pact card text without the pot's own elements. */
const surface = () => page.evaluate(() => {
  let text = '';
  for (const s of ['#demo-goal', '#war-pact-card', '#demo-result']) { const el = document.querySelector(s); let t = el?.innerText ?? ''; for (const p of el?.querySelectorAll('[data-pot]') ?? []) t = t.replace(p.innerText, ''); text += `${t}\n`; }
  return text;
});
async function scan(what) { const t = await surface(), hit = t.match(CRYPTO); check(!hit, `${what}: no crypto word outside the pot (${hit ? hit[0] : 'none'})`); }
/** Centre the map on a pact link's middle (world points) for the screenshot; then a close crop around it (`name`). */
async function lookAt(l, name = null) {
  if (!l) return;
  // (the notices may stand over the map's centre: put them away for the map shot, as a player would)
  await page.evaluate(() => { for (const x of document.querySelectorAll('.toast-x')) x.click(); }).catch(() => {});
  await page.evaluate(x => { globalThis.__wyllsMap?.setView?.({ x: (x.ax + x.bx) / 2, y: (x.ay + x.by) / 2, zoom: 0.5 }); globalThis.__wyllsMap?.invalidate?.(); }, l).catch(() => {});
  await sleep(1500);
  if (!name || !opt.shots) return;
  const at = await page.evaluate(x => { const m = globalThis.__wyllsMap, s = m.project((x.ax + x.bx) / 2, (x.ay + x.by) / 2), r = document.getElementById('frontier-map').getBoundingClientRect(); return { x: r.left + s.x, y: r.top + s.y }; }, l).catch(() => null);
  if (!at) return;
  const W = Number(opt.width), H = Number(opt.height), cw = Math.min(360, W), ch = Math.min(260, H);
  const clip = { x: Math.max(0, Math.min(W - cw, at.x - cw / 2)), y: Math.max(0, Math.min(H - ch, at.y - ch / 2)), width: cw, height: ch };
  await page.screenshot({ path: `${opt.shots}/${tag}-${name}.png`, clip }).catch(() => {});
}

// ------------------------------------------------------------------ join, T10
await page.locator('[data-act="pick-faction"]').first().waitFor({ state: 'visible', timeout: 60_000 });
check(await page.evaluate(() => JSON.parse(localStorage.getItem('ps-ffx:v1') ?? '{}').muted === true && JSON.parse(localStorage.getItem('wylls-bgm:v1') ?? '{}').on === false && JSON.parse(localStorage.getItem('wylls-bell:v1') ?? '{}').on === false), 'the game\'s sound, music and bell are off (and the browser is --mute-audio)');
await page.locator('[data-act="pick-faction"]').nth(ME).click();
const go = page.locator('[data-stable="join-go"]:not([disabled])').first();
await go.waitFor({ state: 'visible', timeout: 30_000 });
await go.click();
let me = null;
for (let i = 0; i < 160 && !me; i++) { await sleep(250); me = (await summary()).me; }
check(!!me, `joined as nation ${ME} (${tag})`);
await showWarCard(page);
await page.locator('#demo-goal [data-pact-nation]').first().waitFor({ state: 'visible', timeout: 30_000 }).catch(() => {});
let g = await skipUntil(x => x.pact && x.pact.T >= 10, 20);
check(g.pact.T >= 10, `T${g.pact.T}: alliances open`);

// ------------------------------------------------------------------ 1. an offer at each share, two presses from the card
const rivals = [0, 1, 2, 3, 4, 5].filter(n => n !== ME);
const WHAT = JA ? { 20: '安く買う', 35: '標準', 50: '本気の折半' } : { 20: 'Cheap: buys them cheaply', 35: 'Standard', 50: 'Real split: half and half' };
for (const [i, pct] of [[0, 20], [1, 35], [2, 50]]) {
  const n = rivals[i];
  if (!check(await openCard(n), `share ${pct}: the pact card of nation ${n} opened (from the strip flag)`)) continue;
  await card().locator('[data-wp="ally"]').click();                                         // press 1
  await card().locator('[data-wp="share"]').first().waitFor({ state: 'visible', timeout: 5_000 }).catch(() => {});
  const row = await card().locator('[data-wp="share"]').evaluateAll(bs => bs.map(b => ({ pct: Number(b.dataset.wpShare), b: b.querySelector('b')?.innerText, small: b.querySelector('small')?.innerText })));
  check(row.length === 3 && row.every(x => x.b === `${x.pct}%` && x.small === WHAT[x.pct]) && (await card().locator('[data-wp="truce"]').count()) === 0,
    `share ${pct}: Ally turned the row into ${row.map(x => `${x.b} "${x.small}"`).join(' / ')}`);
  if (i === 0) await shot('1-share-row');
  const before = await said();
  await card().locator(`[data-wp="share"][data-wp-share="${pct}"]`).click();               // press 2: sent
  let s = '';
  for (let k = 0; k < 40; k++) { s = await said(); if (s && s !== before) break; await sleep(150); }
  check(new RegExp(`${pct}%`).test(s) && (JA ? /申し込みました/ : /offered/).test(s), `share ${pct}: the second press sent the offer: "${s}"`);
  g = await goal();
  const o = g.pact.offers.find(x => x.from === ME && x.to === n && x.kind === 'ally');
  check(o?.share === pct, `share ${pct}: the world's offer to ${n} carries share ${o?.share}`);
  if (i === 2) await shot('2-share-sent');
  await closeCard();
}
await scan('the offers');

// ------------------------------------------------------------------ 2. an alliance: its share on the card, the flag and the map
g = await skipUntil(x => mineAlly(x).length > 0 || !x.pact.offers.some(o => o.from === ME), 4);
for (let round = 0; round < 6 && !mineAlly(g).length; round++) {
  for (const n of rivals) await page.evaluate(async b => fetch('/gw/f/sample/pact', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(b) }), { op: 'offer', to: n, kind: 'ally', share_pct: 50 });
  g = await skipUntil(x => mineAlly(x).length > 0, 4);
}
const pact = mineAlly(g)[0];
if (check(!!pact, `an alliance of the player's: ${pact ? `with ${other(pact)}, share ${pact.share}%` : 'none'}`)) {
  // (the page's pact HUD reads the world once a second: wait for its strip to show the alliance)
  await page.locator(`#demo-goal [data-pact-nation="${other(pact)}"][data-wp-pact="ally"]`).waitFor({ state: 'attached', timeout: 10_000 }).catch(() => {});
  const title = await flag(other(pact)).getAttribute('title');
  check(new RegExp(JA ? `取り分${pact.share}%` : `share ${pact.share}%`).test(title ?? ''), `the strip flag's title: "${title}"`);
  await openCard(other(pact));
  const st = await card().locator('.wp-status').innerText().catch(() => '');
  check(new RegExp(JA ? `取り分${pact.share}%` : `share ${pact.share}%`).test(st), `the card's status: "${st}"`);
  await closeCard();
  await sleep(1200);
  const links = await page.evaluate(() => globalThis.__wyllsWarFx?.links?.() ?? null);
  const l = links?.links.find(x => x.kind === 'ally' && [x.a, x.b].includes(ME) && [x.a, x.b].includes(other(pact)));
  check(l?.share === pact.share, `the map's alliance link carries its share ${l?.share}`);
  await lookAt(l, '3b-map-share-crop');
  await shot('3-map-share');
}

// ------------------------------------------------------------------ 3. an AI's alliance offer to the player: share + record
g = await skipUntil(x => x.pact.offers.some(o => o.to === ME && o.kind === 'ally') || x.pact.T >= 58, 60);
const offerIn = g.pact.offers.find(o => o.to === ME && o.kind === 'ally');
if (check(!!offerIn, `an AI offered the player an alliance (${offerIn ? `from ${offerIn.from}, share ${offerIn.share}% at T${g.pact.T}` : 'none by T58'})`)) {
  const line = page.locator(`#demo-goal [data-wp-offer="${offerIn.id}"]`).first();
  await line.waitFor({ state: 'attached', timeout: 10_000 }).catch(() => {});
  await line.scrollIntoViewIfNeeded().catch(() => {});
  const text = await line.innerText().catch(() => '');
  // (Pot PR 5: the line shows the masked seat's numbers now — the past + this match's ended alliances, warmask.mjs seatRep)
  const rep = seatRep(g, offerIn.from);
  const repText = rep && Number.isInteger(rep.rate) ? (JA ? `同盟履行率${rep.rate}%（${rep.matches}戦）` : `kept ${rep.rate}% of alliances (${rep.matches} matches)`) : (JA ? `${rep?.matches ?? 0}戦` : `${rep?.matches ?? 0} matches`);
  // (war-seat-row, owner Q-WSR-1 (c) 12-13 23:32: the line says the share only; the record stands under the proposer's flag, in the row above)
  const mini = await page.locator(`#demo-goal .wm-mini[data-wm-seat="${offerIn.from}"]`).first().evaluate(m => ({ rate: m.dataset.wmRate ?? null, matches: m.dataset.wmMatches })).catch(() => null);
  check(new RegExp(JA ? `取り分${offerIn.share}%` : `share ${offerIn.share}%`).test(text) && !text.includes(repText), `the strip line says the share and not the record: "${text}"`);
  check(!!mini && Number(mini.matches) === (rep?.matches ?? 0) && (Number.isInteger(rep?.rate) && rep.matches > 0 ? Number(mini.rate) === rep.rate : mini.rate === null), `the record is under the proposer's flag: ${JSON.stringify(mini)} (record: ${JSON.stringify(rep)})`);
  check(PCT_OK(offerIn.share), 'the AI\'s offer has a share of 20 / 35 / 50');
  await line.scrollIntoViewIfNeeded().catch(() => {});
  await shot('4-offer-in');
  if (opt.shots) await line.screenshot({ path: `${opt.shots}/${tag}-4b-offer-line.png` }).catch(() => {});
  await page.locator(`#demo-goal [data-wp="accept"][data-wp-offer="${offerIn.id}"]`).click().catch(() => {});
  await sleep(800);
  g = await goal();
  check(mineAlly(g).some(p => other(p) === offerIn.from && p.share === offerIn.share), `accepted: the alliance with ${offerIn.from} keeps share ${offerIn.share}%`);
}
function PCT_OK(x) { return [20, 35, 50].includes(x); }
await scan('the offer in');

// ------------------------------------------------------------------ 4. betray: the share is void
g = await goal();
const victim = mineAlly(g).sort((a, b) => b.end - a.end)[0];
if (check(!!victim, `an alliance to break (${victim ? `with ${other(victim)}, share ${victim.share}%` : 'none'})`)) {
  await openCard(other(victim));
  await card().locator('[data-wp="betray"]').click();
  let news = '';
  for (let i = 0; i < 40 && !news; i++) { await sleep(150); news = await page.locator('#demo-goal [data-wp-news="betrayMine"]').innerText().catch(() => ''); }
  check(new RegExp(JA ? `取り分${victim.share}%は無効` : `the ${victim.share}% share is void`).test(news), `the strip: "${news}"`);
  g = await goal();
  check(!g.pact.pacts.some(p => p.id === victim.id), 'the pact is gone from the world');
  await sleep(1500);
  const links = await page.evaluate(() => globalThis.__wyllsWarFx?.links?.() ?? null);
  const b = links?.broken.find(x => [x.a, x.b].includes(ME) && [x.a, x.b].includes(other(victim)));
  check(b?.share === victim.share, `the map's broken link carries the voided share ${b?.share}`);
  await lookAt(b, '5b-map-share-void-crop');
  await shot('5-betrayed-share-void');
}
await scan('the betrayal');

// ------------------------------------------------------------------ 5. the last bell, then the result
g = await skipUntil(x => !!x.result || (x.pact.T >= 60 && Number.isInteger(x.pact.lastBellRung)), 60);   // (the bell rings in the turn's pact step)
if (!g.result) {
  check(g.pact.pacts.length === 0 && g.pact.lastBellRung - g.posted === 60, `T${g.pact.T}: the last bell rang, every alliance and its share gone (${g.pact.pacts.length} left)`);
  const lb = await page.locator('#demo-goal [data-wp-news="last-bell"]').innerText().catch(() => '');
  check(lb.length > 0, `the strip: "${lb}"`);
  const links = await page.evaluate(() => globalThis.__wyllsWarFx?.links?.() ?? null);
  check((links?.links ?? []).length === 0, 'no alliance link (no share tag) on the map');
  await shot('6-last-bell');
} else say(`     (the match ended at T${g.result.bell - g.posted}, before the last bell)`);
g = await skipUntil(x => !!x.result, 40);
if (check(!!g.result, `the result at T${g.result ? g.result.bell - g.posted : '?'}`)) {
  const at = g.result.judgedBell ?? g.result.bell;
  const want = g.pact.pacts.filter(p => p.kind === 'ally' && at < p.end && at >= p.from).length * 2;
  check(g.prize.shares.length === want && g.prize.paid.reduce((a, c) => a + c, 0) === g.prize.total, `the prize's shares = the alliances standing at the result (${g.prize.shares.length}); every unit paid`);
  await page.locator('#demo-result [data-pot="settle"]').waitFor({ state: 'attached', timeout: 30_000 }).catch(() => {});
  await sleep(1000);
  await shot('7-result');
}
check(offsite.length === 0, `no request left the static host (${offsite.length})`);
check(problems.length === 0, `no console / page error${problems.length ? `: ${[...new Set(problems)].slice(0, 3).join(' | ')}` : ''}`);
await context.close();
await browser.close();
await srv.close?.();
say(fails.length ? `\n${fails.length} FAILED` : '\nall ok');
process.exit(fails.length ? 1 : 0);
