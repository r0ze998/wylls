#!/usr/bin/env node
// fix-loop49 (loop-play49 BREAK-2): "Make peace: A – B" stood on the goal card while every press was refused — at the end of
// the player's truce ("Truce …: 0 turns to go." + "You are already keeping one truce") and for the pair's gap after it ("Those
// two made a truce not long ago."). Now the record says why a press would be refused (demodiplo.mjs mediateWhy) and the card
// shows the reason in place of the button.
//
//   node peace-check.mjs [--dir dist-pages] [--origin https://r0ze998.github.io] [--prefix /wylls/] [--shots DIR] [--view 375x667,390x844,667x375,1440x900] [--lang en,ja] [--nation 3] [--turns 110]
//
// Each view × language, a fresh context: joined by the in-page world's KEYLESS test join (testPlay.join: nothing signed),
// then turn by turn (in quarter turns, so the moment a truce has reached its end but the turn's npc step has not settled it
// is seen too):
//   P1  every war row of the card has a "Make peace" button exactly when the world would take the press (wars[].why null),
//       else the reason's words (data-dg-dip-medwhy) and no button
//   P2  a button shown is pressed with a real click — the world makes the truce (never refused)
//   P3  while that truce is on, and at its end, other wars say Busy; after it, the pair says Recent with its turns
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
  prefix: { type: 'string', default: '/wylls/' }, shots: { type: 'string' }, view: { type: 'string', default: '375x667,390x844,667x375,1440x900' }, lang: { type: 'string', default: 'en,ja' },
  nation: { type: 'string', default: '0' }, turns: { type: 'string', default: '120' },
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
function countSigns() {
  const S = globalThis.SubtleCrypto?.prototype; if (!S?.sign) return;
  const sign = S.sign; globalThis.__peaceSigns = 0;
  S.sign = function (...a) { let t = null; try { t = new TextDecoder().decode(a[2]); } catch {} if (t !== 'Wylls demo preflight') globalThis.__peaceSigns++; return sign.apply(this, a); };
}
// the card's war rows: pair → {button, why, text}
const rows = () => [...document.querySelectorAll('#demo-goal [data-dg-dip-war]')].map(p => ({ pair: p.dataset.dgDipWar, button: !!p.querySelector('[data-dg="med"]'), why: p.querySelector('[data-dg-dip-medwhy]')?.dataset.dgDipMedwhy ?? null, text: p.textContent.trim() }));

const browser = await chromium.launch(muted({ headless: true }));
const NATION = Number(opt.nation), TURNS = Number(opt.turns);
for (const lang of opt.lang.split(',')) for (const v of opt.view.split(',')) {
  const [w, h] = v.split('x').map(Number), touch = w < 1000, side = touch && w > h, tag = `${lang} ${v}`;
  const context = await browser.newContext({ viewport: { width: w, height: h }, ...(touch ? { isMobile: true, hasTouch: true, deviceScaleFactor: 2 } : {}), locale: lang === 'ja' ? 'ja-JP' : 'en-US', timezoneId: 'UTC', serviceWorkers: 'block' });
  const offsite = [], problems = [];
  await context.route('**/*', router(offsite));
  await context.addInitScript(countSigns);
  const page = await context.newPage();
  page.on('pageerror', e => problems.push(`page error: ${e.message}`));
  page.on('console', m => { if (m.type() === 'error' && !/^The AudioContext encountered an error from the audio device/.test(m.text())) problems.push(`console: ${m.text()}`); });
  page.on('response', r => { if (r.status() >= 400) problems.push(`HTTP ${r.status()} ${r.url()}`); });
  const world = fn => page.evaluate(async f => { const x = await globalThis.__wyllsDemo.world(); return (0, eval)(f)(x); }, String(fn));
  const shot = async name => { if (opt.shots) await page.screenshot({ path: `${opt.shots}/peace-${lang}-${v}-${name}.png` }).catch(() => {}); };
  await page.goto(`${o}${pre}?lang=${lang}`);
  await page.locator('[data-act="pick-faction"]').first().waitFor({ state: 'attached', timeout: 30_000 });
  await sleep(1200);
  if (side) {
    const up = await page.evaluate(() => { const u = document.getElementById('demo-upright'); return !!u && getComputedStyle(u).display !== 'none'; });
    if (up) { await page.locator('#demo-upright [data-du="go"]').tap(); await sleep(600); }
  }
  const j = await world(new Function(`return x => x.testPlay.join(${NATION})`)());
  check(j?.ok === true, `[${tag}] joined nation ${NATION} by the world's keyless test join`);
  const rec = () => world(x => { const g = x.goal(); return { turn: g.turn, me: g.player, result: !!g.result, wars: (g.diplomacy?.wars ?? []).filter(w => w.a !== g.player && w.b !== g.player).map(w => ({ pair: `${w.a}:${w.b}`, why: w.why ?? null, again: w.again ?? null })), mine: (g.diplomacy?.truces ?? []).filter(t => t.by === g.player).map(t => ({ ...t })) }; });
  const openCard = async () => {
    for (let i = 0; i < 3 && await page.evaluate(() => document.getElementById('panel')?.dataset.drawer === 'open'); i++) { await page.evaluate(() => document.querySelector('[data-act="drawer-close"]')?.click()); await sleep(300); }
    // (as race-side-check.mjs of #432: the hand bar closed, the notices out of the way — a notice may lie over the card by
    //  design, placeNotices; sideways on main the card itself stands under the resting sheet, loop-play48 BREAK-1 / #432)
    await page.evaluate(() => { document.querySelector('.hand [data-act="hand-close"]')?.click(); const f = document.getElementById('feed'); if (f) f.style.display = 'none'; });
    if (await page.evaluate(() => document.getElementById('demo-goal')?.classList.contains('folded'))) { await page.locator('#demo-goal [data-dg="fold"]').click().catch(() => {}); await sleep(600); }
  };
  const seen = { button: 0, Busy: 0, Recent: 0, Refused: 0, other: 0 }, words = {};
  let pressed = 0, refusedPress = 0, mismatch = 0, endSeen = false, shotBusy = false, shotRecent = false;
  for (let q = 0; q < TURNS * 4; q++) {
    await page.evaluate(() => globalThis.__wyllsDemo.skip(3_000));
    await sleep(60);
    if (q % 2) continue;
    await openCard();
    // the card redraws from the record on its own beat: compare until they agree (or 3 tries)
    let R = null, D = null;
    // (the result ends the check: after it the council part stands as judged, no war rows — #392 Q-V392B-2 (a))
    const ended = () => page.evaluate(() => !!document.querySelector('#demo-goal [data-dg-dip-frozen], #demo-result:not([hidden])') || document.getElementById('demo-goal')?.textContent.includes('Play again') || document.getElementById('demo-goal')?.textContent.includes('もう一度'));
    if ((await rec()).result || await ended()) break;
    for (let k = 0; k < 4; k++) {
      await sleep(k ? 700 : 350);
      R = await rec(); D = await page.evaluate(rows);
      const key = x => x.map(y => `${y.pair}=${y.why ?? '-'}`).sort().join(' ');
      if (key(R.wars) === key(D.map(d => ({ pair: d.pair, why: d.button ? null : d.why })))) break;
      if (k === 3 && ((await rec()).result || await ended())) { R = { ...R, result: true }; break; }
      if (k === 3) { mismatch++; console.log(`  [${tag}] turn ${R.turn}: card ${JSON.stringify(D)} vs record ${JSON.stringify(R.wars)}`); }
    }
    if (R.result) break;
    for (const d of D) {
      if (d.button && d.why) mismatch++;
      if (d.button) seen.button++; else if (d.why in seen) seen[d.why]++; else seen.other++;
      if (d.why) words[d.why] ??= d.text;
    }
    if (R.mine.some(t => t.end <= R.turn)) endSeen = true;
    if (!shotBusy && D.some(d => d.why === 'Busy')) { shotBusy = true; await page.locator('#demo-goal [data-dg-dip-medwhy="Busy"]').first().scrollIntoViewIfNeeded().catch(() => {}); await shot('busy'); }
    if (!shotRecent && D.some(d => d.why === 'Recent')) { shotRecent = true; await page.locator('#demo-goal [data-dg-dip-medwhy="Recent"]').first().scrollIntoViewIfNeeded().catch(() => {}); await shot('recent'); }
    // P2: a shown button is pressed (a real click) and the world takes it
    const btn = D.find(d => d.button);
    if (btn) {
      const [a, b] = btn.pair.split(':');
      const before = (await rec()).mine.length;
      const loc = page.locator(`#demo-goal [data-dg="med"][data-a="${a}"][data-b="${b}"]`);
      await loc.scrollIntoViewIfNeeded().catch(() => {});
      if (pressed === 0) await shot('button');
      await loc.click({ timeout: 4000 }).catch(e => problems.push(`click: ${e.message.split('\n')[0]}`));
      await sleep(900);
      const after = await rec();
      if (after.mine.length > before) pressed++; else { refusedPress++; console.log(`  [${tag}] turn ${after.turn}: press on ${btn.pair} made no truce`); }
    }
  }
  check(mismatch === 0, `[${tag}] P1 every war row: the button exactly when the world would take the press, else its reason (${JSON.stringify(seen)}, ${mismatch} mismatches)`);
  check(pressed >= 1 && refusedPress === 0, `[${tag}] P2 the buttons shown were pressed with a real click and made a truce (${pressed} truces, ${refusedPress} refused)`);
  check(seen.Busy >= 1 && endSeen, `[${tag}] P3 Busy shown while the player's truce is on (end reached in view: ${endSeen}): "${words.Busy ?? ''}"`);
  check(seen.Recent >= 1, `[${tag}] P3 Recent shown after the truce, with its turns: "${words.Recent ?? ''}"`);
  const ja = lang === 'ja';
  check(Object.values(words).every(s => (ja ? /[ぁ-ん]/.test(s) : !/[ぁ-んァ-ン]/.test(s.replace(/^\S+ (and|と) \S+/, '')))), `[${tag}] the reasons are in ${ja ? 'Japanese' : 'English'}`);
  const signs = await page.evaluate(() => globalThis.__peaceSigns ?? 0);
  check(!offsite.length && !problems.length && signs === 0, `[${tag}] no off-site / non-GET request, no error, nothing signed (${offsite.length} off-site, ${problems.length} errors${problems.length ? ': ' + problems.slice(0, 2).join(' | ') : ''}, ${signs} signatures)`);
  await context.close();
}
await browser.close();
console.log(`\n${oks} ok, ${fails.length} failed`);
if (fails.length) { for (const f of fails) console.log(`  - ${f}`); process.exit(1); }
