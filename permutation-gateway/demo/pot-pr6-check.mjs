// Pot PR 6 (owner r0ze 2026-12-13 18:09 JST; spec ch.6 Pot PR 6 「結果カードのポットの行、「本番の卓なら」の1行と席の予約」):
// the war's result screen and result card with the Demo USDC pot, on the BUILT page — headless Chromium, MUTED twice over
// (the browser's --mute-audio via scripts/browser/muted.mjs, and the game's own sound, music and bell off in localStorage
// before the page loads — r0ze 2026-12-08 20:12).
//   1. play to the result (the player offers alliances at T11, so a record forms);
//   2. "Your result": the pot row = sharecard.mjs potCard of the world's own pot record (payout, net, shares in / out), the
//      record = repCard of the world's pact log (demopact tally + demopersona repHistory, recomputed here in Node), the
//      real-table line word for word, NO seat button (SEAT_URL is empty until r0ze sets it, Q-POT6-1);
//   3. the card: its lines hold the record / pot / share / real-table lines exactly as cardText makes them from those facts;
//      "Copy text" → the clipboard holds the card; "Save picture" → a 1200×630 PNG; "Copy challenge link" → ?war=1&seed=N;
//   4. a reload at the result: the same box;
//   5. (--film) filming mode: POT numbers, no "USDC" anywhere on the page or the card, no real-table line, no seat button;
//   6. no crypto word outside the pot's own elements (data-pot: "Demo USDC" + the real-table line only); nothing left the
//      static host; no console error.
//   node pot-pr6-check.mjs [--dir dist] [--port 0] [--lang en|ja] [--width 1440 --height 900] [--phone] [--nation 2] [--seed N]
//                          [--film] [--preview] [--shots DIR]
// (--preview: after the real result, a STILL of the box with shares received and paid, from SYNTHETIC records — labelled as
//  such in its file name; a real match rarely pays a share under the T60 bell, Q-POT2-2)
import { chromium } from 'playwright-core';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { parseArgs } from 'node:util';
import { serveStatic } from './serve.mjs';
import { muted } from '../../scripts/browser/muted.mjs';
import * as SC from './src/sharecard.mjs';
import { prizeRecord, DEMO_PRIZE } from '../screens/demopot.mjs';
import { tally } from '../screens/demopact.mjs';
import { repHistory } from '../screens/demopersona.mjs';

const { values: opt } = parseArgs({ options: {
  dir: { type: 'string', default: new URL('dist', import.meta.url).pathname }, port: { type: 'string', default: '0' }, prefix: { type: 'string', default: '/wylls/' },
  lang: { type: 'string', default: 'en' }, width: { type: 'string', default: '1440' }, height: { type: 'string', default: '900' }, nation: { type: 'string', default: '2' },
  seed: { type: 'string', default: '' }, shots: { type: 'string' }, phone: { type: 'boolean', default: false }, film: { type: 'boolean', default: false },
  preview: { type: 'boolean', default: false },
} });
const JA = opt.lang === 'ja', ME = Number(opt.nation), L = JA ? 'ja' : 'en';
const say = (...a) => console.log(...a);
const sleep = ms => new Promise(r => setTimeout(r, ms));
const fails = [];
const check = (ok, what) => { say(`${ok ? 'ok  ' : 'FAIL'} ${what}`); if (!ok) fails.push(what); return ok; };
if (opt.shots) mkdirSync(opt.shots, { recursive: true });
const CRYPTO = /\b(wallet|token|crypto|blockchain|NFT|Solana|USDC|on-chain|lamports?|SOL|connect|sign[- ]?up|gas|chain|hash)\b|ウォレット|トークン|暗号資産|ブロックチェーン|ハッシュ|接続/i;
// (2026-12-15: the real-table line is GONE — it implied a pooled real-money table; it must appear nowhere)
const REAL = ['At a real table, this would be real USDC', '本番の卓なら、これが本物のUSDC'];
const potFree = t => REAL.reduce((s, r) => s.split(r).join(''), String(t)).replace(/Demo USDC/g, '');

const srv = await serveStatic({ dir: opt.dir, port: Number(opt.port), prefix: opt.prefix });
const browser = await chromium.launch(muted({ headless: true }));
const MUTE_GAME = () => { try { localStorage.setItem('ps-ffx:v1', JSON.stringify({ v: 1, muted: true })); localStorage.setItem('wylls-bgm:v1', JSON.stringify({ v: 1, on: false })); localStorage.setItem('wylls-bell:v1', JSON.stringify({ v: 1, on: false })); } catch { /* no storage */ } };
const tag = `${opt.lang}-${opt.phone ? 'phone' : 'desktop'}-${opt.width}x${opt.height}${opt.film ? '-film' : ''}`;
const context = await browser.newContext({ viewport: { width: Number(opt.width), height: Number(opt.height) }, locale: JA ? 'ja-JP' : 'en-US', timezoneId: 'UTC', serviceWorkers: 'block', acceptDownloads: true,
  ...(opt.phone ? { isMobile: true, hasTouch: true, deviceScaleFactor: 2 } : {}) });
await context.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: new URL(srv.url).origin });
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
/** The result screen's text without the pot's own elements, and the pot elements' text. */
const surface = () => page.evaluate(() => {
  const el = document.querySelector('#demo-result'), pot = [];
  let text = el?.innerText ?? '';
  for (const p of el?.querySelectorAll('[data-pot]') ?? []) { pot.push(p.innerText); text = text.replace(p.innerText, ''); }
  return { text, pot: pot.join('\n') };
});
async function scan(what) {
  const { text, pot } = await surface(), hit = text.match(CRYPTO), phit = potFree(pot).match(CRYPTO);
  check(!hit, `${what}: no crypto word outside the pot (${hit ? hit[0] : 'none'})`);
  check(!phit, `${what}: the pot's elements say only "Demo USDC" / the real-table line (${phit ? phit[0] : 'ok'})`);
}
/** (--film) the whole page: its text, every title / aria-label / alt — no "USDC" at all. */
async function filmScan(what) {
  if (!opt.film) return;
  const hits = await page.evaluate(() => {
    const out = [], re = /USDC/;
    if (re.test(document.body.innerText)) out.push(`text: …${document.body.innerText.match(/.{0,30}USDC.{0,20}/)?.[0]}…`);
    for (const el of document.querySelectorAll('[title],[aria-label],[alt]')) for (const a of ['title', 'aria-label', 'alt']) { const v = el.getAttribute(a); if (v && re.test(v)) out.push(`${a}: ${v.slice(0, 60)}`); }
    return out;
  });
  check(hits.length === 0, `filming mode, ${what}: no "USDC" anywhere on the page${hits.length ? ` — ${hits.slice(0, 3).join(' | ')}` : ''}`);
}

// ------------------------------------------------------------------ join
await page.locator('[data-act="pick-faction"]').first().waitFor({ state: 'visible', timeout: 60_000 });
check(await page.evaluate(() => JSON.parse(localStorage.getItem('ps-ffx:v1') ?? '{}').muted === true && JSON.parse(localStorage.getItem('wylls-bgm:v1') ?? '{}').on === false && JSON.parse(localStorage.getItem('wylls-bell:v1') ?? '{}').on === false), 'the game\'s sound, music and bell are off (and the browser is --mute-audio)');
if (await page.locator('#demo-upright [data-du="go"]').isVisible().catch(() => false)) { await page.locator('#demo-upright [data-du="go"]').click(); await sleep(400); }
await page.locator('[data-act="pick-faction"]').nth(ME).click();
const go = page.locator('[data-stable="join-go"]:not([disabled])').first();
await go.waitFor({ state: 'visible', timeout: 30_000 });
await go.click();
let me = null;
for (let i = 0; i < 160 && !me; i++) { await sleep(250); me = (await summary()).me; }
check(!!me, `joined as nation ${ME} (${tag})`);
await page.locator('#demo-goal [data-pact-nation]').first().waitFor({ state: 'visible', timeout: 30_000 }).catch(() => {});

// ------------------------------------------------------------------ 1. to the result (alliances offered at T11)
await skipUntil(x => (x.war?.T ?? 0) >= 11, 30);
for (const n of [0, 1, 2, 3, 4, 5].filter(x => x !== ME)) {
  await page.evaluate(async b => fetch('/gw/f/sample/pact', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(b) }), { op: 'offer', to: n, kind: 'ally', share_pct: [20, 35, 50][n % 3] });
}
let g = await skipUntil(x => !!x.result, 110);
check(!!g.result && g.prize?.state === 'paid', `the result at T${g.result ? g.result.bell - g.posted : '?'} (winners ${g.prize?.winners?.join(',')}, shares paid ${g.prize?.shares?.length ?? 0})`);
const box = page.locator('#demo-result.dr-war');
await box.waitFor({ state: 'visible', timeout: 20_000 }).catch(() => {});
await page.locator('#demo-result[data-dw-card="1"]').waitFor({ state: 'attached', timeout: 20_000 }).catch(() => {});
await page.locator('#demo-result [data-dw="skip"]').click().catch(() => {});
await page.locator('#demo-result .pf [data-pf="skip"]').click().catch(() => {});
await page.locator('#demo-result .dw-yours').waitFor({ state: 'attached', timeout: 20_000 }).catch(() => {});
await sleep(600);

// ------------------------------------------------------------------ 2. "Your result"
const log = await page.evaluate(async () => (await globalThis.__wyllsDemo.world()).pactLog());
const hist = repHistory(g.pact.rep, log, { posted: g.posted, end: g.result.bell });
const wantPot = SC.potCard(g.prize, ME), wantRep = SC.repCard(tally(log, { over: true })[ME], hist[ME]);
const mine = await page.evaluate(() => {
  const el = document.querySelector('#demo-result .dw-yours');
  if (!el) return { dbg: [...document.querySelectorAll('#demo-result')].map(b => `${b.className}|${b.dataset.dwTaken}|${b.querySelectorAll('.dw-yours').length}`).join(' ; ') + ' all-mine=' + document.querySelectorAll('.dw-yours').length };
  const p = el.querySelector('[data-pot="mine"]'), r = el.querySelector('.dw-yours-rep'), real = el.querySelector('.dw-real');
  return { pot: p && { got: Number(p.dataset.potGot), in: p.dataset.potIn, out: p.dataset.potOut, text: p.innerText, film: p.dataset.film === '1' },
    rep: r && { kept: Number(r.dataset.repKept), broke: Number(r.dataset.repBroke), from: r.dataset.repFrom, to: r.dataset.repTo, text: r.innerText },
    real: real?.innerText ?? null, seat: !!el.querySelector('[data-dw-seat]'), h: el.querySelector('h3')?.innerText, inStanding: !!el.closest('.dw-standing'), afterFlow: el.previousElementSibling?.classList.contains('pf') ?? false };
});
if (mine?.dbg) say('     dbg', mine.dbg);
check(!!mine && mine.h === (JA ? 'あなたの結果' : 'Your result') && mine.inStanding, `"${mine?.h}" box in the standings part${mine?.afterFlow ? ', under the pot\'s flow' : ''}`);
const p_noNet = m => !!m?.pot && !/net|entry|−\d/i.test(m.pot.text ?? '');
const sides = x => `${x.matches > 0 && Number.isInteger(x.rate) ? x.rate : ''}/${x.matches}`;
check(!!mine?.pot && mine.pot.got === wantPot.got && p_noNet(mine) && mine.pot.in === wantPot.shareIn.map(x => `${x.nation}:${x.pct}:${x.amt}`).join(' ') && mine.pot.out === wantPot.shareOut.map(x => `${x.nation}:${x.pct}:${x.amt}`).join(' '),
  `the pot row = potCard of the record: "${mine?.pot?.text?.replace(/\n/g, ' / ')}" (got ${wantPot.got}, in [${mine?.pot?.in}], out [${mine?.pot?.out}])`);
check(opt.film ? /^PRIZE 100\b/.test(mine?.pot?.text ?? '') && mine.pot.film : (JA ? /^Wyllsが出す賞金：100 Demo USDC/ : /^Prize from Wylls: 100 Demo USDC/).test(mine?.pot?.text ?? ''), `the prize row's head: "${mine?.pot?.text?.split('\n')[0]}"`);
check(!!mine?.rep && mine.rep.kept === wantRep.kept && mine.rep.broke === wantRep.broke && mine.rep.from === sides(wantRep.from) && mine.rep.to === sides(wantRep.to),
  `the record = tally + repHistory of the world's log: "${mine?.rep?.text}" (kept ${wantRep.kept}, broke ${wantRep.broke}, ${sides(wantRep.from)} → ${sides(wantRep.to)})`);
check(mine?.real === null, 'no real-table line (gone since 2026-12-15)');
check(mine?.seat === false, 'no seat button while SEAT_URL is empty (Q-POT6-1: r0ze supplies the page)');
await page.locator('#demo-result .dw-yours').scrollIntoViewIfNeeded().catch(() => {});
await shot('1-result-your-result');
if (opt.shots) await page.locator('#demo-result .dw-yours').screenshot({ path: `${opt.shots}/${tag}-1b-your-result-box.png` }).catch(() => {});
await scan('the result screen');
await filmScan('the result screen');

// ------------------------------------------------------------------ 3. the card
await page.locator('#demo-result .dr-acts [data-dw="card"]').click();
await page.locator('#dw-share').waitFor({ state: 'visible', timeout: 10_000 }).catch(() => {});
const card = await page.evaluate(() => globalThis.__wyllsWarResult.card());
const lines = card.text.split('\n');
const wantM = SC.cardModel({ l: L, no: 0, turns: 0, nation: '', rank: 1, stats: { pacts: 0, kept: 0, betrayed: 0 }, score: { correct: 0, of: 5 }, link: '', pot: card.pot, rep: card.rep, film: opt.film, names: [] });
check(JSON.stringify(card.pot) === JSON.stringify(wantPot) && JSON.stringify(card.rep) === JSON.stringify(wantRep) && card.film === opt.film, 'the card carries the same pot, record and filming flag');
// (main-fixes-1216, D-online-match-18) a record over 60 characters is two card lines (sharecard repLines): both are checked
// here, then the second is taken out of `lines`, so the record is line 4 and the pot row line 5 below as before
const rls = SC.repLines(wantM), rl = rls[0];
check(rls.length >= 1 && rls.every((x, i) => lines[3 + i] === x && [...x].length <= SC.CARD_LINE_MAX) && rls.join('').replace(/[ ·・]/g, '') === SC.repLine(wantM).replace(/[ ·・]/g, ''), `the record on ${rls.length} card line(s), each ≤ ${SC.CARD_LINE_MAX} characters, the same words as the result box: "${rls.join(' / ')}"`);
lines.splice(4, rls.length - 1);
check(lines[3] === rl, `card line 4 = the record: "${lines[3]}"`);
const potHead = lines[4] ?? '';
check(opt.film ? /^PRIZE 100 → /.test(potHead) : (JA ? /^Wyllsが出す賞金：100 Demo USDC → / : /^Prize from Wylls: 100 Demo USDC → /).test(potHead), `card line 5 = the prize row: "${potHead}"`);
const shareLines = lines.filter(x => /^(Ally share |同盟の取り分 )/.test(x));
check(shareLines.length === wantPot.shareIn.length + wantPot.shareOut.length, `card: one line per share moved (${shareLines.length}${shareLines.length ? `: ${shareLines.join(' / ')}` : ''})`);
check(!lines.some(x => REAL.includes(x)) && (!opt.film || !/USDC/.test(card.text)), opt.film ? 'filming mode: the card has no currency word and no real-table line' : 'the card has no real-table line');
check(!CRYPTO.test(potFree(card.text)), 'the card: no crypto word but "Demo USDC" / the real-table line');
check(lines.every(x => x === x.trim() && (/https?:/.test(x) || [...x].length <= 60)), 'the card: every line but the link ≤ 60 characters, no edge space');
check(await page.locator('#dw-share [data-dw-text]').innerText() === card.text, 'the card\'s text is shown as it will be copied');
await page.locator('#dw-share [data-dw="copy"]').click();
await sleep(500);
const clip = await page.evaluate(() => navigator.clipboard.readText());
check(clip === card.text, `copied: the clipboard holds the card exactly (${lines.length} lines)`);
const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 15_000 }).catch(() => null), page.locator('#dw-share [data-dw="png"]').click()]);
let png = null;
if (dl) { const p = await dl.path(); png = p ? readFileSync(p) : null; }
check(!!png && png.subarray(1, 4).toString() === 'PNG' && png.readUInt32BE(16) === 1200 && png.readUInt32BE(20) === 630, `the picture saved: ${dl?.suggestedFilename()} ${png ? `${png.readUInt32BE(16)}×${png.readUInt32BE(20)}, ${png.length} B` : '(none)'}`);
if (png && opt.shots) writeFileSync(`${opt.shots}/${tag}-card.png`, png);
await page.locator('#dw-share [data-dw="link"]').click();
await sleep(400);
const seed = await page.evaluate(() => globalThis.__wyllsDemo.mode.seed);
const linkClip = await page.evaluate(() => navigator.clipboard.readText());
check(linkClip === card.link && new URL(card.link).search === `?war=1&seed=${seed}`, `the challenge link copied: ${card.link}`);
await page.locator('#dw-share').scrollIntoViewIfNeeded().catch(() => {});
await sleep(400);
await shot('2-card');
await scan('the card open');
await filmScan('the card open');

// ------------------------------------------------------------------ (--preview) synthetic shares, labelled
if (opt.preview && opt.shots) {
  const w = (ME + 1) % 6, rec = { kept: 1, broke: 0, from: { rate: null, matches: 0 }, to: { rate: 100, matches: 1 } }, names6 = card.names;
  const html = [SC.potCard(prizeRecord(DEMO_PRIZE, { nations: [w] }, { shares: [{ from: w, to: ME, pct: 35 }] }), ME), SC.potCard(prizeRecord(DEMO_PRIZE, { nations: [ME] }, { shares: [{ from: ME, to: w, pct: 50 }] }), ME)]
    .map(pot => SC.mineHtml(SC.cardModel({ l: L, no: 0, turns: 0, nation: '', rank: 1, stats: { pacts: 0, kept: 0, betrayed: 0 }, score: { correct: 0, of: 5 }, link: '', pot, rep: rec, film: opt.film, names: names6 }))).join('');
  await page.evaluate(h => { document.querySelector('#demo-result .dw-yours')?.insertAdjacentHTML('afterend', `<div data-preview="1">${h}</div>`); }, html);
  const pv = page.locator('[data-preview="1"]');
  await pv.scrollIntoViewIfNeeded().catch(() => {});
  await pv.screenshot({ path: `${opt.shots}/${tag}-9-PREVIEW-synthetic-shares-in-and-out.png` }).catch(() => {});
  await page.evaluate(() => document.querySelector('[data-preview="1"]')?.remove());
}
// ------------------------------------------------------------------ 4. reload at the result
await page.reload();
await page.locator('#demo-result .dw-yours').waitFor({ state: 'attached', timeout: 40_000 }).catch(() => {});
const again = await page.evaluate(() => { const p = document.querySelector('#demo-result .dw-yours [data-pot="mine"]'), r = document.querySelector('#demo-result .dw-yours-rep'); return p && r ? `${p.dataset.potGot}|${r.dataset.repFrom}|${r.dataset.repTo}` : null; });
check(again === `${wantPot.got}|${sides(wantRep.from)}|${sides(wantRep.to)}`, `reloaded at the result: the same box (${again})`);

check(offsite.length === 0, `no request left the static host (${offsite.length}${offsite.length ? `: ${offsite.slice(0, 2).join(' ')}` : ''})`);
check(problems.length === 0, `no console / page error${problems.length ? `: ${[...new Set(problems)].slice(0, 3).join(' | ')}` : ''}`);
await context.close();
await browser.close();
await srv.close?.();
say(fails.length ? `\n${fails.length} FAILED` : '\nall ok');
process.exit(fails.length ? 1 : 0);
