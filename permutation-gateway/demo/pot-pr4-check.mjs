// Pot PR 4 (owner r0ze 2026-12-13 18:09 JST; spec ch.6 Pot PR 4): the war's pot box, share lines, the line break, the
// winner-takes-all flow and filming mode on the BUILT page — headless Chromium, MUTED twice over (the browser's --mute-audio
// via scripts/browser/muted.mjs, and the game's own sound, music and bell off in localStorage before the page loads).
//   1. the pot box: the pot line + "On course: …" — its leaders and moves are potbox.mjs potCourse of the world's own record;
//      it follows the turns;
//   2. share lines: the map's alliance links with their shares (crops of each share seen);
//   3. a betrayal by the player: the break moment plays (the share tag snaps), the broken link carries the share;
//   4. the result: the pot row's flow — its steps = 3 + the record's moves, it lights step by step, Skip ends it; its final
//      amounts = the record's prize.paid; with --reduced: the end at once (pf-still);
//   5. (--film) filming mode: "PRIZE 100", and no "USDC" anywhere on the page (text, titles, labels) from start to the result;
//   6. no crypto word outside data-pot; nothing left the static host; no console error.
//   node pot-pr4-check.mjs [--dir dist] [--port 0] [--lang en|ja] [--width 1440 --height 900] [--phone] [--nation 2] [--seed N]
//                          [--film] [--reduced] [--preview] [--shots DIR]
// (--preview: after the real result, a STILL of the flow from a synthetic record with shares — labelled as such in its file
//  name; a real match's winner rarely has a standing alliance under the T60 bell, Q-POT2-2)
import { chromium } from 'playwright-core';
import { mkdirSync } from 'node:fs';
import { parseArgs } from 'node:util';
import { serveStatic } from './serve.mjs';
import { muted } from '../../scripts/browser/muted.mjs';
import * as B from './src/potbox.mjs';
import { prizeRecord, DEMO_PRIZE } from '../screens/demopot.mjs';
import { showWarCard } from './phone-war-card.mjs';   // (phone-goalcard-village: a phone's folded war card — Show first)

const { values: opt } = parseArgs({ options: {
  dir: { type: 'string', default: new URL('dist', import.meta.url).pathname }, port: { type: 'string', default: '0' }, prefix: { type: 'string', default: '/wylls/' },
  lang: { type: 'string', default: 'en' }, width: { type: 'string', default: '1440' }, height: { type: 'string', default: '900' }, nation: { type: 'string', default: '2' },
  seed: { type: 'string', default: '' }, shots: { type: 'string' }, phone: { type: 'boolean', default: false }, film: { type: 'boolean', default: false },
  reduced: { type: 'boolean', default: false }, preview: { type: 'boolean', default: false },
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
const tag = `${opt.lang}-${opt.phone ? 'phone' : 'desktop'}-${opt.width}x${opt.height}${opt.film ? '-film' : ''}${opt.reduced ? '-reduced' : ''}`;
const context = await browser.newContext({ viewport: { width: Number(opt.width), height: Number(opt.height) }, locale: JA ? 'ja-JP' : 'en-US', timezoneId: 'UTC', serviceWorkers: 'block',
  reducedMotion: opt.reduced ? 'reduce' : 'no-preference', ...(opt.phone ? { isMobile: true, hasTouch: true, deviceScaleFactor: 2 } : {}) });
await context.addInitScript(MUTE_GAME);
const page = await context.newPage(), problems = [], offsite = [];
page.on('pageerror', e => problems.push(`page error: ${e.message}`));
page.on('console', m => { if (m.type() === 'error') problems.push(`console: ${m.text()}`); });
page.on('request', r => { const u = new URL(r.url()); if (!(u.protocol === 'data:' || u.protocol === 'blob:' || u.href.startsWith(srv.url))) offsite.push(u.href); });
await page.goto(`${srv.url}?war=1${opt.seed ? `&seed=${opt.seed}` : ''}&lang=${opt.lang}${opt.film ? '&film=1' : ''}`);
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
const mineAlly = g => g.pact.pacts.filter(p => p.kind === 'ally' && (p.a === ME || p.b === ME));
const other = p => (p.a === ME ? p.b : p.a);
/** The war card / pact card / result text without the pot's own elements. */
const surface = () => page.evaluate(() => {
  let text = '';
  for (const s of ['#demo-goal', '#war-pact-card', '#demo-result']) { const el = document.querySelector(s); let t = el?.innerText ?? ''; for (const p of el?.querySelectorAll('[data-pot]') ?? []) t = t.replace(p.innerText, ''); text += `${t}\n`; }
  return text;
});
async function scan(what) { const t = await surface(), hit = t.match(CRYPTO); check(!hit, `${what}: no crypto word outside the pot (${hit ? hit[0] : 'none'})`); }
/** (--film) the whole page: its text, every title / aria-label / alt — no "USDC" at all. */
async function filmScan(what) {
  if (!opt.film) return;
  const hits = await page.evaluate(() => {
    const out = [], re = /USDC/;
    if (re.test(document.body.innerText)) out.push(`text: …${document.body.innerText.match(/.{0,30}USDC.{0,20}/)?.[0]}…`);
    for (const el of document.querySelectorAll('[title],[aria-label],[alt]')) for (const a of ['title', 'aria-label', 'alt']) { const v = el.getAttribute(a); if (v && re.test(v)) out.push(`${a}: ${v.slice(0, 60)}`); }
    if (re.test(document.title)) out.push(`document.title: ${document.title}`);
    return out;
  });
  check(hits.length === 0, `filming mode, ${what}: no "USDC" anywhere on the page${hits.length ? ` — ${hits.slice(0, 3).join(' | ')}` : ''}`);
}
/** Centre the map on world point(s) (a link's middle), then a crop around it. */
async function lookAt(l, name = null, zoom = 0.5) {
  if (!l) return;
  await page.evaluate(() => { for (const x of document.querySelectorAll('.toast-x')) x.click(); }).catch(() => {});
  await page.evaluate(([x, z]) => { globalThis.__wyllsMap?.setView?.({ x: (x.ax + x.bx) / 2, y: (x.ay + x.by) / 2, zoom: z }); globalThis.__wyllsMap?.invalidate?.(); }, [l, zoom]).catch(() => {});
  await sleep(1200);
  if (name) await crop(l, name);
}
async function crop(l, name) {
  if (!opt.shots) return;
  const at = await page.evaluate(x => { const m = globalThis.__wyllsMap, s = m.project((x.ax + x.bx) / 2, (x.ay + x.by) / 2), r = document.getElementById('frontier-map').getBoundingClientRect(); return { x: r.left + s.x, y: r.top + s.y }; }, l).catch(() => null);
  if (!at) return;
  const W = Number(opt.width), H = Number(opt.height), cw = Math.min(420, W), ch = Math.min(300, H);
  const clip = { x: Math.max(0, Math.min(W - cw, at.x - cw / 2)), y: Math.max(0, Math.min(H - ch, at.y - ch / 2)), width: cw, height: ch };
  await page.screenshot({ path: `${opt.shots}/${tag}-${name}.png`, clip }).catch(() => {});
}
/** The box's second line as the page shows it, polled until it agrees with potCourse of the world's record now (≤ 6 s). */
async function boxAgrees(what) {
  let last = null, want = null;
  for (let i = 0; i < 30; i++) {
    const g = await goal(), c = B.potCourse(g);
    want = { lead: c.leaders.join(' '), moves: c.moves.map(x => `${x.from}>${x.to}:${x.pct}:${x.amt}`).join(' ') };
    last = await page.evaluate(() => { const el = document.querySelector('#demo-goal [data-pot="course"]'); return el ? { lead: el.dataset.potLead, moves: el.dataset.potMoves, text: el.innerText } : null; });
    if (last && last.lead === want.lead && last.moves === want.moves) break;
    await sleep(200);
  }
  return check(!!last && last.lead === want.lead && last.moves === want.moves, `${what}: the box "${last?.text}" = potCourse of the record (leaders [${want.lead}], moves [${want.moves}])`);
}

// ------------------------------------------------------------------ join
await page.locator('[data-act="pick-faction"]').first().waitFor({ state: 'visible', timeout: 60_000 });
check(await page.evaluate(() => JSON.parse(localStorage.getItem('ps-ffx:v1') ?? '{}').muted === true && JSON.parse(localStorage.getItem('wylls-bgm:v1') ?? '{}').on === false && JSON.parse(localStorage.getItem('wylls-bell:v1') ?? '{}').on === false), 'the game\'s sound, music and bell are off (and the browser is --mute-audio)');
await filmScan('the entrance');
// (a phone held sideways: the page asks to turn it upright first — "Continue sideways anyway")
if (await page.locator('#demo-upright [data-du="go"]').isVisible().catch(() => false)) { await page.locator('#demo-upright [data-du="go"]').click(); await sleep(400); }
await page.locator('[data-act="pick-faction"]').nth(ME).click();
const go = page.locator('[data-stable="join-go"]:not([disabled])').first();
await go.waitFor({ state: 'visible', timeout: 30_000 });
await go.click();
let me = null;
for (let i = 0; i < 160 && !me; i++) { await sleep(250); me = (await summary()).me; }
check(!!me, `joined as nation ${ME} (${tag})`);
await showWarCard(page);
await page.locator('#demo-goal [data-pact-nation]').first().waitFor({ state: 'visible', timeout: 30_000 }).catch(() => {});

// ------------------------------------------------------------------ 1. the pot box
let g = await skipUntil(x => x.pact && x.pact.T >= 3, 10);
const line1 = await page.locator('#demo-goal .dg-pot[data-pot="open"]').innerText().catch(() => '');
check(opt.film ? /^PRIZE 100\b/.test(line1) && !/USDC/.test(line1) : (JA ? /^Wyllsが出す賞金：100 Demo USDC/ : /^Prize from Wylls: 100 Demo USDC/).test(line1), `the prize line: "${line1}"`);
await page.locator('#demo-goal [data-pot="course"]').waitFor({ state: 'attached', timeout: 10_000 }).catch(() => {});
await boxAgrees(`T${g.pact.T}`);
await shot('1-pot-box');
if (opt.shots) await page.locator('#demo-goal').screenshot({ path: `${opt.shots}/${tag}-1b-pot-box-card.png` }).catch(() => {});
await filmScan('the war card');
g = await skipUntil(x => x.pact.T >= 22, 30);
await boxAgrees(`T${g.pact.T}`);

// ------------------------------------------------------------------ 2. share lines
for (let round = 0; round < 6 && !mineAlly(g).length; round++) {
  for (const n of [0, 1, 3, 4, 5].filter(x => x !== ME)) await page.evaluate(async b => fetch('/gw/f/sample/pact', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(b) }), { op: 'offer', to: n, kind: 'ally', share_pct: [20, 35, 50][round % 3] });
  g = await skipUntil(x => mineAlly(x).length > 0, 4);
}
await sleep(1500);
let links = await page.evaluate(() => globalThis.__wyllsWarFx?.links?.() ?? null);
const allies = (links?.links ?? []).filter(l => l.kind === 'ally');
check(allies.length > 0 && allies.every(l => [20, 35, 50].includes(l.share)), `the map's alliance links carry their shares (${allies.map(l => `${l.a}–${l.b} ${l.share}%`).join(', ') || 'none'})`);
for (const s of [20, 35, 50]) { const l = allies.find(x => x.share === s); if (l) await lookAt(l, `2-share-line-${s}`); }
await boxAgrees(`T${g.pact.T}, with alliances`);
await shot('2-map-share-lines');

// ------------------------------------------------------------------ 3. betray: the break
g = await goal();
const victim = mineAlly(g).sort((a, b) => b.end - a.end)[0];
if (check(!!victim, `an alliance of the player's to break (${victim ? `with ${other(victim)}, share ${victim.share}%` : 'none'})`)) {
  const l = (await page.evaluate(() => globalThis.__wyllsWarFx?.links?.() ?? null))?.links.find(x => x.kind === 'ally' && [x.a, x.b].includes(ME) && [x.a, x.b].includes(other(victim)));
  await lookAt(l, '3a-before-break');
  await openCard(other(victim));
  await card().locator('[data-wp="betray"]').click();
  await card().locator('[data-wp="close"]').click().catch(() => {});
  // the moment: 1.6 s from the look that sees it (≤ 0.7 s) — a still in the middle of it
  await sleep(1100);
  if (l) await crop(l, '3b-break-moment');
  await sleep(1500);
  const played = await page.evaluate(() => globalThis.__wyllsWarFx?.played?.() ?? []);
  check(played.includes('betray'), `the break moment played (${played.filter(x => x === 'betray').length}×)`);
  links = await page.evaluate(() => globalThis.__wyllsWarFx?.links?.() ?? null);
  const b = links?.broken.find(x => [x.a, x.b].includes(ME) && [x.a, x.b].includes(other(victim)));
  check(b?.share === victim.share, `the broken link carries the voided share ${b?.share}`);
  if (b) await crop(b, '3c-broken-link');
  await boxAgrees('after the betrayal');
}
await scan('the betrayal');

// ------------------------------------------------------------------ 4. the result: the flow
g = await skipUntil(x => !!x.result, 90);
if (check(!!g.result, `the result at T${g.result ? g.result.bell - g.posted : '?'} (winners ${g.prize?.winners?.join(',')}, shares ${g.prize?.shares?.length})`)) {
  const flow = page.locator('#demo-result .pf[data-pot="flow"]');
  await flow.waitFor({ state: 'attached', timeout: 30_000 }).catch(() => {});
  const m = B.flowModel(g.prize);
  const steps = Number(await flow.getAttribute('data-pf-steps').catch(() => null));
  check(steps === m.steps, `the pot row's flow: ${steps} steps (3 + ${m.moves.length} shares moved)`);
  const lit0 = await flow.evaluate(el => [...el.querySelectorAll('.pf-on')].length).catch(() => -1);
  if (opt.reduced) check(await flow.evaluate(el => el.classList.contains('pf-still') && el.dataset.pfDone === '1').catch(() => false), 'reduced motion: the flow shows its end at once (no travel)');
  else {
    check(lit0 >= 1 && !(await flow.getAttribute('data-pf-done')), `the flow starts at its first step (${lit0} lit)`);
    await flow.scrollIntoViewIfNeeded().catch(() => {});
    await sleep(1000);
    await shot('4a-flow-running');
    if (opt.shots) await flow.screenshot({ path: `${opt.shots}/${tag}-4b-flow-running-row.png` }).catch(() => {});
    await flow.locator('[data-pf="skip"]').click().catch(() => {});
    await sleep(300);
    check(await flow.getAttribute('data-pf-done') === '1', 'Skip: the flow shows its end at once');
  }
  const fin = await flow.evaluate(el => [...el.querySelectorAll('.pf-final .pf-who')].map(x => ({ n: Number(x.dataset.pfNation), amt: x.querySelector('b').innerText }))).catch(() => []);
  const want = m.final.map(x => ({ n: x.nation, amt: String(Math.floor(x.amt / 1e6)) + (x.amt % 1e6 ? `.${String(Math.floor((x.amt % 1e6) / 1e4)).padStart(2, '0')}` : '') }));
  check(JSON.stringify(fin) === JSON.stringify(want), `the flow's final amounts = the record's prize.paid (${fin.map(x => `${x.n}:${x.amt}`).join(' ')})`);
  await flow.scrollIntoViewIfNeeded().catch(() => {});
  await shot('4c-flow-end');
  if (opt.shots) await flow.screenshot({ path: `${opt.shots}/${tag}-4d-flow-end-row.png` }).catch(() => {});
  await filmScan('the result screen');
  await scan('the result');
  // (--preview) a still of the flow with shares, from a SYNTHETIC record (not this match's): the winner's two alliances
  if (opt.preview && opt.shots) {
    const w = g.result.nations[0], syn = prizeRecord(DEMO_PRIZE, { nations: [w] }, { shares: [{ from: w, to: (w + 1) % 6, pct: 35 }, { from: w, to: (w + 3) % 6, pct: 20 }] });
    await page.evaluate(([pot, l]) => {
      const box = globalThis.__wyllsPotBox, el = document.querySelector('#demo-result .pf');
      if (!box || !el) return;
      el.insertAdjacentHTML('afterend', `<div data-preview="1">${box.flowHtml(pot, l, { me: null })}</div>`);
      const pv = document.querySelector('[data-preview="1"] .pf');
      pv.classList.add('pf-still');
      for (const x of pv.querySelectorAll('[data-pf-step]')) x.classList.add('pf-on');
    }, [syn, opt.lang]);
    const pv = page.locator('[data-preview="1"] .pf');
    await pv.scrollIntoViewIfNeeded().catch(() => {});
    await pv.screenshot({ path: `${opt.shots}/${tag}-9-PREVIEW-synthetic-flow-with-shares.png` }).catch(() => {});
    await page.evaluate(() => document.querySelector('[data-preview="1"]')?.remove());
  }
}
check(offsite.length === 0, `no request left the static host (${offsite.length})`);
check(problems.length === 0, `no console / page error${problems.length ? `: ${[...new Set(problems)].slice(0, 3).join(' | ')}` : ''}`);
await context.close();
await browser.close();
await srv.close?.();
say(fails.length ? `\n${fails.length} FAILED` : '\nall ok');
process.exit(fails.length ? 1 : 0);
