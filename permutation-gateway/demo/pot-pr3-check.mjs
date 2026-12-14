// Pot PR 3 (owner r0ze 2026-12-13 18:09 JST, spec ch.6 Pot PR 3 row; Q-POT2-2 (a), Q-POT2-5 (a)): the persona AIs choose
// the share of their alliance offers (screens/demopersona.mjs shareOffer) — on the BUILT page, headless Chromium MUTED
// twice over (--mute-audio via scripts/browser/muted.mjs, and the game's sound, music and bell off in localStorage before
// the page loads). Keyless, as the other war checks.
//   0. (kept from pot-pr2-check.mjs) the player's own offers at 20 / 35 / 50 and an alliance's share on the strip, card and map;
//   1. join, then play the turns T10 → T59 without answering: every AI alliance offer to the player is read on the strip —
//      its share and the proposer's record (= warmask seatRep, the number the AI also reads) — and in the world's log;
//   2. the offers to the player carry VARIED shares (at least two of 20 / 35 / 50 over the match);
//   3. at the result the personas are revealed: each offer's persona (the Backstabber's offers, if any, are 50 % most);
//   4. no crypto word outside the pot; nothing left the static host; no console error.
//   node pot-pr3-check.mjs [--dir dist] [--port 0] [--lang en|ja] [--width 1440 --height 900] [--phone] [--nation 2] [--seed N] [--shots DIR]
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

// ------------------------------------------------------------------ 1–2. the AI offers to the player through the match
const seen = new Map();
for (let i = 0; i < 80; i++) {
  g = await goal();
  if (g.result || g.pact.T >= 60) break;
  for (const o of g.pact.offers.filter(x => x.to === ME && x.kind === 'ally' && !seen.has(x.id))) {
    const line = page.locator(`#demo-goal [data-wp-offer="${o.id}"]`).first();
    await line.waitFor({ state: 'attached', timeout: 10_000 }).catch(() => {});
    await line.scrollIntoViewIfNeeded().catch(() => {});
    const text = await line.innerText().catch(() => '');
    const rep = seatRep(g, o.from);
    const repText = rep && Number.isInteger(rep.rate) ? (JA ? `同盟履行率${rep.rate}%（${rep.matches}戦）` : `kept ${rep.rate}% of alliances (${rep.matches} matches)`) : (JA ? `${rep?.matches ?? 0}戦` : `${rep?.matches ?? 0} matches`);
    seen.set(o.id, { id: o.id, from: o.from, share: o.share, T: g.pact.T, rate: rep?.rate ?? null, matches: rep?.matches ?? 0 });
    check([20, 35, 50].includes(o.share) && new RegExp(JA ? `取り分${o.share}%` : `share ${o.share}%`).test(text) && text.includes(repText), `T${g.pact.T}: nation ${o.from} offers ${o.share}% — the strip line: "${text}"`);
    if (opt.shots) await line.screenshot({ path: `${opt.shots}/${tag}-offer-T${g.pact.T}-from${o.from}-${o.share}.png` }).catch(() => {});
  }
  await page.evaluate(() => globalThis.__wyllsDemo.skip(12_000));
  await sleep(150);
}
await shot('1-offers');
const offers = [...seen.values()], shares = new Set(offers.map(x => x.share));
check(offers.length >= 2, `${offers.length} AI alliance offers to the player by T60`);
check(shares.size >= 2, `the AI offers to the player carry varied shares: ${[...shares].sort().join(' / ')}`);
// the world's log agrees with what the strip showed
const log = await page.evaluate(async () => (await globalThis.__wyllsDemo.world()).pactLog());
check(offers.every(o => log.some(x => x.kind === 'offer' && x.offer === o.id && x.share === o.share && x.a === o.from && x.b === ME)), 'every offer line = the world\'s offer log (share, from)');
await scan('the offers');
// ------------------------------------------------------------------ 3. the result: who offered what
g = await skipUntil(x => !!x.result, 60);
if (check(!!g.result, `the result at T${g.result ? g.result.bell - g.posted : '?'}`)) {
  const ps = await page.evaluate(async () => { const w = await globalThis.__wyllsDemo.world(); return [0, 1, 2, 3, 4, 5].map(n => w.persona(n)); });
  say('\n| T | from | persona (revealed) | share | shown rate (matches) |\n|---|---|---|---|---|');
  for (const o of offers) say(`| ${o.T} | ${o.from} | ${ps[o.from]} | ${o.share} % | ${o.rate ?? '-'} % (${o.matches}) |`);
  const allOffers = log.filter(x => x.kind === 'offer' && x.what === 'ally');
  const by = {};
  for (const x of allOffers) { const k = ps[x.a] ?? 'player'; by[k] = by[k] ?? { 20: 0, 35: 0, 50: 0 }; by[k][x.share]++; }
  say(`\nall alliance offers this match by persona: ${JSON.stringify(by)}`);
  if (by.backstabber) check(by.backstabber[50] >= by.backstabber[20] + by.backstabber[35], `the Backstabber lures with 50: ${JSON.stringify(by.backstabber)}`);
  await page.locator('#demo-result [data-pot="settle"]').waitFor({ state: 'attached', timeout: 30_000 }).catch(() => {});
  await sleep(1000);
  await shot('2-result');
}
check(offsite.length === 0, `no request left the static host (${offsite.length})`);
check(problems.length === 0, `no console / page error${problems.length ? `: ${[...new Set(problems)].slice(0, 3).join(' | ')}` : ''}`);
await context.close();
await browser.close();
await srv.close?.();
say(fails.length ? `\n${fails.length} FAILED` : '\nall ok');
process.exit(fails.length ? 1 : 0);
