#!/usr/bin/env node
// fix-loop48 (loop-play48 BREAK-1): on a phone held sideways (667x375, after "Continue sideways anyway") the goal card's race
// line — the one line #429 keeps on screen with the card folded — lay under the resting sheet on every turn (the card stood
// at the upright phone's 150 px, the sheet begins at 170 px). Now the card stands in the map's strip under the top row.
//
//   node race-side-check.mjs [--dir dist-pages] [--origin https://r0ze998.github.io] [--prefix /wylls/] [--shots DIR] [--view 667x375,375x667,390x844,1440x900] [--lang en,ja]
//
// Each view × language, a fresh context: joined by the in-page world's KEYLESS test join (testPlay.join: the start button
// is never pressed, no session key, nothing signed), 12 turns, the drawer closed (the resting sheet), then:
//   R1  the race line is there, and the element at its centre (and at its left and right ends) is the race line itself:
//       nothing lies over it (before: `.sheet-handle` at 667x375)
//   R2  it ends above the resting sheet / the hand bar on a phone, and inside the window
//   R3  667x375: the card covers none of the map's controls (search, map view, World, the demo tag's Start over) nor the
//       sheet's handle
//   R4  667x375: a race line of three lines (written into the card) is lifted (goalhud.mjs fit → phonelayout.mjs sideLift)
//       and still ends above the sheet, the card under the top bar
//   R6  667x375 (recs-lp48): a TWO-line race line (the longest prefix of R4's line that wraps to two lines in this
//       browser's fonts) leaves the card at its sideways place — not lifted over the demo tag's "Start over"
//   R5  the card folded and opened again (Show / Fold): the line still on screen
// Always: no request off the site, no non-GET, no page / console / HTTP error, no signature. Muted (scripts/browser/muted.mjs).
import { chromium } from 'playwright-core';
import { mkdirSync } from 'node:fs';
import { readFile, stat } from 'node:fs/promises';
import { extname, join, normalize, resolve, sep } from 'node:path';
import { parseArgs } from 'node:util';
import { TYPES } from './serve.mjs';
import { muted } from '../../scripts/browser/muted.mjs';

const { values: opt } = parseArgs({ options: {
  dir: { type: 'string', default: new URL('dist-pages', import.meta.url).pathname }, origin: { type: 'string', default: 'https://r0ze998.github.io' },
  prefix: { type: 'string', default: '/wylls/' }, shots: { type: 'string' }, view: { type: 'string', default: '667x375,375x667,390x844,1440x900' }, lang: { type: 'string', default: 'en,ja' },
} });
const sleep = ms => new Promise(r => setTimeout(r, ms));
if (opt.shots) mkdirSync(opt.shots, { recursive: true });
const fails = [];
let oks = 0;
const check = (ok, what) => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}`); if (ok) oks++; else fails.push(what); return ok; };

const o = new URL(opt.origin).origin, root = resolve(opt.dir) + sep, pre = `/${String(opt.prefix).replace(/^\/+|\/+$/g, '')}/`.replace('//', '/');
const file = async rel => { const full = normalize(join(root, rel)); return full.startsWith(root) && (await stat(full).catch(() => null))?.isFile() ? full : null; };
function router(offsite) {
  return async r => {
    const u = new URL(r.request().url());
    if (u.origin !== o) { if (!/^(?:data|blob):/.test(u.protocol)) offsite.push(u.href); return r.abort('blockedbyclient'); }
    if (r.request().method() !== 'GET') { offsite.push(`${r.request().method()} ${u.href}`); return r.abort('blockedbyclient'); }
    let rel = u.pathname.startsWith(pre) ? decodeURIComponent(u.pathname.slice(pre.length)) : null;
    if (rel !== null && (rel === '' || rel.endsWith('/'))) rel += 'index.html';
    const full = rel === null ? null : await file(rel);
    if (full) return r.fulfill({ status: 200, contentType: TYPES[extname(full)] ?? 'application/octet-stream', body: await readFile(full) });
    return r.fulfill({ status: 404, contentType: 'text/plain', body: 'not found' });
  };
}
// any signature but the page's load-time preflight self-test is counted (the test join signs nothing)
function countSigns() {
  const S = globalThis.SubtleCrypto?.prototype; if (!S?.sign) return;
  const sign = S.sign; globalThis.__raceSigns = 0;
  S.sign = function (...a) { let t = null; try { t = new TextDecoder().decode(a[2]); } catch {} if (t !== 'Wylls demo preflight') globalThis.__raceSigns++; return sign.apply(this, a); };
}

// the race line's geometry and what stands on it (screen px)
function look() {
  const R = e => { if (!e || !e.getClientRects().length) return null; const r = e.getBoundingClientRect(); return { l: r.left, t: r.top, r: r.right, b: r.bottom, w: r.width, h: r.height }; };
  const shown = e => !!e && e.getClientRects().length > 0 && getComputedStyle(e).visibility !== 'hidden';
  const card = document.getElementById('demo-goal'), race = card?.querySelector('.dg-race'), rr = R(race);
  const at = (x, y) => { const e = document.elementFromPoint(x, y); return e ? (race.contains(e) ? 'race' : `${e.tagName.toLowerCase()}${e.id ? '#' + e.id : ''}${e.className && typeof e.className === 'string' ? '.' + e.className.split(' ')[0] : ''}`) : 'none'; };
  const ctl = ['.hud-btn', '.lens-toggle', '.map-btn', '.sample-reset', '.sheet-handle'].flatMap(s => [...document.querySelectorAll(s)]).filter(shown).map(e => ({ what: e.className.split(' ')[0] + ':' + (e.getAttribute('aria-label') || e.textContent || '').trim().slice(0, 16), ...R(e) }));
  const panel = document.getElementById('panel'), hand = document.querySelector('.hand');
  const feet = [panel && panel.dataset.drawer !== 'open' && shown(panel) ? R(panel)?.t : null, shown(hand) ? R(hand)?.t : null].filter(x => x > 120);
  const cs = race ? getComputedStyle(race) : null;
  return { pad: cs ? parseFloat(cs.paddingTop) + parseFloat(cs.paddingBottom) + parseFloat(cs.borderTopWidth) + parseFloat(cs.borderBottomWidth) : 0, lh: cs ? parseFloat(cs.lineHeight) || 15 : 15, text: race?.textContent ?? '', race: rr, card: R(card), folded: card?.classList.contains('folded'), cls: card?.className ?? '',
    hits: rr ? [at(rr.l + rr.w / 2, rr.t + rr.h / 2), at(rr.l + 6, rr.t + rr.h / 2), at(rr.r - 6, rr.t + rr.h / 2)] : [], ctl, foot: feet.length ? Math.min(...feet) : innerHeight, vh: innerHeight, top: R(document.getElementById('topbar'))?.b ?? 0 };
}
const meets = (a, b) => !!a && !!b && a.l < b.r - 1 && b.l < a.r - 1 && a.t < b.b - 1 && b.t < a.b - 1;

const browser = await chromium.launch(muted({ headless: true }));
for (const lang of opt.lang.split(',')) for (const v of opt.view.split(',')) {
  const [w, h] = v.split('x').map(Number), touch = w < 900, side = touch && w > h, tag = `${lang} ${v}`;
  const context = await browser.newContext({ viewport: { width: w, height: h }, ...(touch ? { isMobile: true, hasTouch: true, deviceScaleFactor: 2 } : {}), locale: lang === 'ja' ? 'ja-JP' : 'en-US', timezoneId: 'UTC', serviceWorkers: 'block' });
  const offsite = [], problems = [];
  await context.route('**/*', router(offsite));
  await context.addInitScript(countSigns);
  const page = await context.newPage();
  page.on('pageerror', e => problems.push(`page error: ${e.message}`));
  // (the host's audio device, not the page: a machine with no output device logs this from the music bed's AudioContext)
  page.on('console', m => { if (m.type() === 'error' && !/^The AudioContext encountered an error from the audio device/.test(m.text())) problems.push(`console: ${m.text()}`); });
  page.on('response', r => { if (r.status() >= 400) problems.push(`HTTP ${r.status()} ${r.url()}`); });
  const world = fn => page.evaluate(async f => { const x = await globalThis.__wyllsDemo.world(); return (0, eval)(f)(x); }, String(fn));
  const turns = async n => { for (let i = 0; i < n; i++) { await page.evaluate(() => globalThis.__wyllsDemo.skip(12_000)); await sleep(80); } };
  const shot = async name => { if (opt.shots) await page.screenshot({ path: `${opt.shots}/race-side-${lang}-${v}-${name}.png` }).catch(() => {}); };
  await page.goto(`${o}${pre}?lang=${lang}`);
  await page.locator('[data-act="pick-faction"]').first().waitFor({ state: 'attached', timeout: 30_000 });
  await sleep(1200);
  if (side) {
    const up = await page.evaluate(() => { const u = document.getElementById('demo-upright'); return !!u && getComputedStyle(u).display !== 'none'; });
    check(up, `[${tag}] sideways: the page first asks to turn the phone upright`);
    if (up) { await page.locator('#demo-upright [data-du="go"]').tap(); await sleep(600); }
  }
  const j = await world(x => x.testPlay.join(1));
  check(j?.ok === true, `[${tag}] joined nation 1 by the world's keyless test join`);
  await turns(12);
  await sleep(1500);
  for (let i = 0; i < 3 && await page.evaluate(() => document.getElementById('panel')?.dataset.drawer === 'open'); i++) { await page.evaluate(() => document.querySelector('[data-act="drawer-close"]')?.click()); await sleep(400); }
  await page.evaluate(() => document.querySelector('.hand [data-act="hand-close"]')?.click());
  await page.evaluate(() => { const f = document.getElementById('feed'); if (f) f.style.display = 'none'; });   // (a notice may lie over the card by design: placeNotices)
  await sleep(1600);
  let L = await page.evaluate(look);
  check(/^(Race: |Closest rival: |You: |競争：|いちばん近いライバル：|あなた：)/.test(L.text), `[${tag}] R1 the race line is there: "${L.text}" (card ${L.folded ? 'folded' : 'open'})`);
  check(L.hits.length === 3 && L.hits.every(x => x === 'race'), `[${tag}] R1 nothing lies over the race line (centre, left, right: ${L.hits.join(', ')})`);
  check(!!L.race && L.race.b <= Math.min(L.foot, L.vh) + 0.5 && L.race.t >= L.top - 0.5, `[${tag}] R2 it ends above the sheet / window (line ${Math.round(L.race?.t)}–${Math.round(L.race?.b)}, foot ${Math.round(L.foot)}, top bar ${Math.round(L.top)})`);
  await shot('folded');
  if (side) {
    const hit = L.ctl.filter(c => meets(c, L.card));
    check(!hit.length, `[${tag}] R3 the card covers no map control (${L.ctl.map(c => c.what).join(', ')}${hit.length ? `; over: ${hit.map(c => c.what).join(', ')}` : ''})`);
    // R6 (recs-lp48) a TWO-line race line stays at the card's sideways place — no lift over the demo tag's "Start over":
    //    the longest prefix of the long line that wraps to two lines here (measured in the page: any fonts)
    const writeLine = async t => {
      let x = null;
      for (let k = 0; k < 10 && x?.text !== t; k++) {   // (the card is drawn anew at a turn: written again until a poll measured it)
        await page.evaluate(v => { const r = document.querySelector('#demo-goal .dg-race'); if (r) r.textContent = v; }, t);
        for (let w = 0; w < 4; w++) { await sleep(400); x = await page.evaluate(look); if (x.text !== t) break; }
      }
      return x?.text === t ? x : null;
    };
    const lines = r => r?.race ? Math.round((r.race.h - r.pad) / r.lh) : 0;
    // R4 a three-line race line: lifted, still above the sheet, under the top bar
    const long = lang === 'ja' ? '競争：フィヨルダル（旗の城 3/3 を保持）勝利まで約17ターン · あなた：未踏の印 47/65（約18ターン）· 競争：フィヨルダル（旗の城 3/3 を保持）勝利まで約17ターン · あなた：未踏の印 47/65（約18ターン）'
      : 'Race: Fjordal (holds 3/3 flag castles) — about 17 turns to win · You: unexplored marker 47/65, about 18 turns · Race: Fjordal (holds 3/3 flag castles) — about 17 turns to win · You: unexplored marker 47/65, about 18 turns';
    const two = await page.evaluate(t => {
      const r = document.querySelector('#demo-goal .dg-race'); if (!r) return '';
      const cs = getComputedStyle(r), pad = parseFloat(cs.paddingTop) + parseFloat(cs.paddingBottom) + parseFloat(cs.borderTopWidth) + parseFloat(cs.borderBottomWidth), lh = parseFloat(cs.lineHeight);
      let best = '';
      for (let n = 1; n <= t.length; n++) { r.textContent = t.slice(0, n); if (Math.round((r.getBoundingClientRect().height - pad) / lh) <= 2) best = t.slice(0, n); else break; }
      return best;
    }, long);
    const T2 = await writeLine(two);
    check(!!T2 && lines(T2) === 2 && Math.round(T2.card.t) === 98 && T2.race.b <= T2.foot + 0.5 && !T2.ctl.filter(c => meets(c, T2.card)).length && T2.hits.every(x => x === 'race'),
      `[${tag}] R6 a two-line race line is not lifted: the card stays at 98 (top ${Math.round(T2?.card.t)}, ${lines(T2)} lines, line ${Math.round(T2?.race.t)}–${Math.round(T2?.race.b)}, foot ${Math.round(T2?.foot)}${T2 ? `, over: ${T2.ctl.filter(c => meets(c, T2.card)).map(c => c.what).join(', ') || 'nothing'}` : ''})`);
    await shot('two');
    const lifted = await writeLine(long);
    check(!!lifted && lines(lifted) >= 3 && lifted.race.b <= lifted.foot + 0.5 && lifted.card.t >= lifted.top - 0.5 && lifted.card.t < L.card.t && lifted.hits.every(x => x === 'race'),
      `[${tag}] R4 a three-line race line is lifted and ends above the sheet (card top ${Math.round(lifted?.card.t)} < ${Math.round(L.card.t)}, line ${Math.round(lifted?.race.t)}–${Math.round(lifted?.race.b)}, foot ${Math.round(lifted?.foot)})`);
    await shot('long');
  }
  // R5 Show / Fold
  for (const step of ['toggled', 'back']) {
    await page.evaluate(() => document.querySelector('#demo-goal [data-dg="fold"]')?.click());
    await sleep(1600);
    L = await page.evaluate(look);
    check(L.hits.length === 3 && L.hits.every(x => x === 'race') && L.race.b <= Math.min(L.foot, L.vh) + 0.5, `[${tag}] R5 card ${L.folded ? 'folded' : 'open'} (${step}): the race line on screen, nothing over it (${L.hits.join(', ')})`);
    await shot(step);
  }
  if (side) check(Math.round(L.card.t) === 98, `[${tag}] R4 the card is back at its sideways place once the line is short again (top ${Math.round(L.card.t)})`);
  const signs = await page.evaluate(() => globalThis.__raceSigns ?? 0);
  check(!offsite.length && !problems.length && signs === 0, `[${tag}] no off-site / non-GET request, no error, nothing signed (${offsite.length} off-site, ${problems.length} errors${problems.length ? ': ' + problems.slice(0, 2).join(' | ') : ''}, ${signs} signatures)`);
  await context.close();
}
await browser.close();
console.log(`\n${oks} ok, ${fails.length} failed`);
if (fails.length) { for (const f of fails) console.log(`  - ${f}`); process.exit(1); }
