#!/usr/bin/env node
// fix-lp70 (owner r0ze 2026-12-07 18:55, Q-LP70-1..3 (a); reports/loop-play70.md) in the built walletless demo, through the
// page's own controls, in headless Chromium (muted: scripts/browser/muted.mjs):
//   P   the nation picker: each banner's line says its doctrine's bonus (Q-LP70-3), whole (not clipped) in the view
//   C1  host 1 → a rival flag castle out of sight (the goal card's "March here"): the outlook says the castle garrison
//       "Opposing N · Estimate (castle garrison)" and a forecast tagged "Forecast (estimate)" (Q-LP70-2); the nation's
//       drilled stance button carries "Doctrine +N%" (Q-LP70-3); sealed and sent
//   C2  host 2 → the same castle, the same turn: the seal is disabled, the foot says the turn is taken and offers the next
//       free turn (Q-LP70-1), whole in the view; the offer pressed → the turn moves on by one, the seal is enabled; sealed
//   A   (--arrive) both arrivals resolve: the world refused no reveal (no QuotaRefused), and host 2 did not come home
//       routed (troops never halved)
// Always: no request off the site, no non-GET, no page / console / HTTP error. Screenshots with --shots.
//
//   node fix-lp70-check.mjs [--dir dist] [--view 390x844,667x375,1440x900] [--lang en,ja] [--nation 2] [--arrive en:390x844] [--shots DIR]
import { chromium } from 'playwright-core';
import { mkdirSync } from 'node:fs';
import { readFile, stat } from 'node:fs/promises';
import { extname, join, normalize, resolve, sep } from 'node:path';
import { parseArgs } from 'node:util';
import { TYPES } from './serve.mjs';
import { muted } from '../../scripts/browser/muted.mjs';

const { values: opt } = parseArgs({ options: {
  dir: { type: 'string', default: new URL('dist', import.meta.url).pathname }, origin: { type: 'string', default: 'https://r0ze998.github.io' },
  prefix: { type: 'string', default: '/wylls/' }, shots: { type: 'string' }, view: { type: 'string', default: '390x844,667x375,1440x900' }, lang: { type: 'string', default: 'en,ja' },
  nation: { type: 'string', default: '2' }, arrive: { type: 'string', default: 'en:390x844' },
} });
const sleep = ms => new Promise(r => setTimeout(r, ms));
const say = (...a) => console.log(new Date().toISOString().slice(11, 19), ...a);
if (opt.shots) mkdirSync(opt.shots, { recursive: true });
const fails = [];
let oks = 0;
const check = (ok, what) => { say(`${ok ? 'ok  ' : 'FAIL'} ${what}`); if (ok) oks++; else fails.push(what); return ok; };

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
/** Whether the element (selector) is shown whole: inside the viewport, its text not clipped (no overflow of its own box). */
function wholeIn(sel) {
  const e = document.querySelector(sel);
  if (!e || !e.getClientRects().length) return { shown: false };
  const r = e.getBoundingClientRect(), vw = innerWidth, vh = innerHeight;
  const clipped = [e, ...e.querySelectorAll('*')].some(x => x.scrollWidth > x.clientWidth + 1 && getComputedStyle(x).overflowX !== 'visible' && x.clientWidth > 0)
    || (e.scrollHeight > e.clientHeight + 1 && getComputedStyle(e).overflowY !== 'visible');
  return { shown: true, inside: r.left >= -0.5 && r.top >= -0.5 && r.right <= vw + 0.5 && r.bottom <= vh + 0.5, clipped, text: e.textContent.replace(/\s+/g, ' ').trim(), rect: [Math.round(r.left), Math.round(r.top), Math.round(r.right), Math.round(r.bottom)] };
}

const browser = await chromium.launch(muted({ headless: true }));
const NATION = Number(opt.nation);
const arriveCases = new Set(String(opt.arrive).split(',').filter(Boolean));
for (const lang of opt.lang.split(',')) for (const v of opt.view.split(',')) {
  const [w, h] = v.split('x').map(Number), phone = w < 760 || h < 500, tag = `${lang} ${v}`, JA = lang === 'ja';
  const context = await browser.newContext({ viewport: { width: w, height: h }, ...(phone ? { isMobile: true, hasTouch: true, deviceScaleFactor: 2 } : {}), locale: JA ? 'ja-JP' : 'en-US', timezoneId: 'UTC', serviceWorkers: 'block' });
  const offsite = [], problems = [];
  await context.route('**/*', router(offsite));
  const page = await context.newPage();
  page.on('pageerror', e => problems.push(`page error: ${e.message}`));
  page.on('console', m => { if (m.type() === 'error' && !/^The AudioContext encountered an error from the audio device/.test(m.text())) problems.push(`console: ${m.text()}`); });
  page.on('response', r => { if (r.status() >= 400) problems.push(`HTTP ${r.status()} ${r.url()}`); });
  const shot = async name => { if (opt.shots) await page.screenshot({ path: `${opt.shots}/lp70-${lang}-${v}-${name}.png` }).catch(() => {}); };
  const W = () => page.evaluate(async () => { const w = await globalThis.__wyllsDemo.world(); return { s: w.summary(), g: w.goal(), reveals: w.reveals.map(x => ({ ...x, host: String(x.host) })) }; });
  const press = async (sel, timeout = 8000) => { const l = page.locator(sel).first(), t0 = Date.now(); for (;;) { try { await l.waitFor({ state: 'attached', timeout: 1000 }); await l.evaluate(el => el.scrollIntoView({ block: 'center' })); if (phone) await l.tap({ timeout: 1500 }); else await l.click({ timeout: 1500 }); return true; } catch { if (Date.now() - t0 > timeout) return false; await sleep(150); } } };
  const closeDrawer = async () => { for (let i = 0, calm = 0; i < 12 && calm < 2; i++) { if (await page.evaluate(() => document.getElementById('panel')?.dataset.drawer === 'open')) { calm = 0; await page.evaluate(() => document.querySelector('[data-act="drawer-close"]')?.click()); } else calm++; await sleep(300); } };
  const tab = async n => (await page.evaluate(x => globalThis.__wyllsDemo.modules['fstate.mjs']?.FS?.tab === x && document.getElementById('panel')?.dataset.drawer === 'open', n)) || press(`#tabs [data-tab="${n}"]`);
  async function form(id, fold, field, n) {
    await tab('holding');
    await page.evaluate(k => { const d = document.querySelector(`details[data-fold="${k}"]`); if (d && !d.open) d.open = true; }, fold);
    return page.evaluate(([id, field, n]) => {
      const f = document.getElementById(id); if (!f) return false;
      const r = f.querySelector('input[name="unit"][value="0"]'); if (r) { r.checked = true; r.dispatchEvent(new Event('change', { bubbles: true })); }
      f.elements[field].value = String(n); f.elements[field].dispatchEvent(new Event('input', { bubbles: true }));
      const b = f.querySelector('button[type="submit"]'); if (!b || b.disabled) return false; b.click(); return true;
    }, [id, field, n]);
  }
  const skip = n => page.evaluate(async k => { for (let i = 0; i < k; i++) globalThis.__wyllsDemo.skip(12000); }, n);

  await page.goto(`${o}${pre}?lang=${lang}`);
  await page.locator('[data-act="pick-faction"]').first().waitFor({ state: 'attached', timeout: 30000 });
  await sleep(1200);
  if (w > h && phone) { // the "turn your phone upright" offer: play sideways
    if (await page.evaluate(() => { const u = document.getElementById('demo-upright'); return !!u && getComputedStyle(u).display !== 'none'; })) await press('#demo-upright [data-du="go"]', 10000);
    await sleep(500);
  }
  // ---------------------------------------------------------------- P: the picker's banner line
  // every nation: its line whole, and the strip under the banners never over a banner's name
  for (let f = 0; f < 6; f++) {
    await press(`[data-act="pick-faction"][data-f="${f}"]`);
    await sleep(700);
    // (compared with the same page without the line — its own flavour line shown again —: EN sideways already laid the
    //  strip 5 px over the names' lower edge before fix-lp70)
    const q = await page.evaluate(async n => {
      const over = () => { const top = document.querySelector('.nation-confirm')?.getBoundingClientRect().top ?? Infinity; return Math.max(0, ...[...document.querySelectorAll('.banner-pick .bn-name')].map(e => Math.round(e.getBoundingClientRect().bottom - top))); };
      const line = document.querySelector(`.nc-item[data-n="${n}"] .nc-bonus`);
      const whole = !!line && line.getClientRects().length > 0 && line.scrollHeight <= line.clientHeight + 1 && line.scrollWidth <= line.clientWidth + 1;
      const now = over();
      const st = document.createElement('style'); st.textContent = '.nc-bonus{display:none!important}.nc-what .nc-pitch{display:-webkit-box!important}'; document.head.append(st);
      await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)));
      const before = over(); st.remove();
      return { whole, now, before };
    }, f);
    check(q.whole && q.now <= q.before + 1, `[${tag}] P nation ${f}: the bonus line whole; the strip over the banner names ${q.now} px (${q.before} px without the line)`);
  }
  await press(`[data-act="pick-faction"][data-f="${NATION}"]`);
  await sleep(900);
  const P = await page.evaluate(wholeIn, `.nc-item[data-n="${NATION}"] .nc-bonus`);
  const want = JA ? /教義の効果：/ : /Doctrine: /;
  check(P.shown && want.test(P.text) && P.inside && !P.clipped, `[${tag}] P the chosen banner's line says the doctrine's bonus, whole in view: "${P.text}" ${JSON.stringify(P.rect)}${P.clipped ? ' CLIPPED' : ''}`);
  const all = await page.evaluate(() => [...document.querySelectorAll('.nc-item .nc-bonus')].map(e => e.textContent.trim()));
  check(all.length === 6 && new Set(all).size >= 5, `[${tag}] P every nation's line has its own words (${all.join(' | ')})`);
  await shot('01-picker');
  // ---------------------------------------------------------------- join, an army of two hosts
  await press('[data-stable="join-go"]:not([disabled])', 30000);
  let st = null;
  for (let i = 0; i < 120 && !(st?.g?.posted); i++) { await sleep(250); st = await W(); }
  check(st?.g?.player === NATION, `[${tag}] joined nation ${NATION} through the picker`);
  await sleep(1500); await closeDrawer();
  await skip(18); await sleep(1500);
  for (let i = 0; i < 6; i++) { const { s } = await W(); const c = Math.floor(Math.min(s.me.stores[0] / 60, s.me.stores[3] / 20, s.me.stores[5] / 10)) * 100; if (c >= 400) { await form('hp-train', 'v-train', 'n', 400); break; } await skip(4); await sleep(600); }
  for (let i = 0; i < 30; i++) { const { s } = await W(); if (s.me.reserve[0] >= 400) break; await skip(2); await sleep(400); }
  for (let k = 0; k < 2; k++) { for (let i = 0; i < 10; i++) { if (await form('hp-muster', 'v-muster', 'troops', 200)) break; await sleep(500); } await sleep(1200); }
  let hosts = [];
  for (let i = 0; i < 40; i++) { const { s } = await W(); hosts = s.me.hosts.filter(x => x.state === 1 && x.troops >= 200 && x.stamina >= 74 && x.readyBell <= s.turn); if (hosts.length >= 2) break; await skip(1); await sleep(400); }
  check(hosts.length >= 2, `[${tag}] two hosts of 200 ready (${hosts.map(x => `${x.id}:${x.troops}`).join(', ')})`);
  if (hosts.length < 2) { await context.close(); continue; }
  await closeDrawer();
  // the rival castle: the nearest by the goal record, Aster's for Cinder
  const { g } = await W();
  const castle = g.castles.find(c => c.nation !== NATION && c.holder === c.nation && c.nation === (NATION === 1 ? 0 : (NATION + 5) % 6)) ?? g.castles.find(c => c.nation !== NATION && c.holder !== NATION);
  const compose = async host => {
    await tab('hosts');
    if (!(await press(`[data-act="compose"][data-host="${host}"]:not([disabled])`))) return false;
    await page.locator('#mc-title').waitFor({ timeout: 8000 }).catch(() => {});
    if (await page.evaluate(() => document.getElementById('demo-goal')?.classList.contains('folded'))) { await press('#demo-goal [data-dg="fold"]', 4000); await sleep(300); }
    await sleep(900);
    // (sideways the goal card may be folded under the sheet: the order's own "nearby destinations" name the castles too)
    return (await press(`#demo-goal li[data-castle="${castle.nation}"] [data-act="dest-quick"]`, 4000))
      || press(`.order .quick-dest [data-act="dest-quick"][data-p="${castle.p}"][data-q="${castle.q}"][data-tile="${castle.tile}"]`, 6000);
  };
  /** The card's arrival turn stepped to `b` with its own stepper (as a player does). */
  const stepTo = async b => {
    for (let i = 0; i < 12; i++) {
      const now = await page.evaluate(() => globalThis.__wyllsDemo.modules['fstate.mjs'].FS.compose?.arriveBell ?? null);
      if (now === b) return true;
      await page.evaluate(d => document.querySelector(`.order [data-act="mc-bell"][data-d="${d}"]:not([disabled])`)?.click(), now < b ? 1 : -1);
      await sleep(250);
    }
    return false;
  };
  // ---------------------------------------------------------------- C1: host 1, the estimate and the drilled stance's tag
  check(await compose(hosts[0].id), `[${tag}] C1 host ${hosts[0].id} → ${castle.nation}'s castle from the goal card`);
  let C1 = null;
  for (let i = 0; i < 40; i++) {
    C1 = await page.evaluate(() => ({ foe: document.querySelector('.mc-outlook .mo-cell:nth-child(3)')?.textContent.replace(/\s+/g, ' ').trim() ?? '', fc: document.querySelector('.mc-outlook .mo-fc')?.textContent.replace(/\s+/g, ' ').trim() ?? '',
      drill: [...document.querySelectorAll('.order .pick-drill')].map(e => [e.closest('[data-v]')?.dataset.v, e.textContent.trim()]), sight: (() => { const FS = globalThis.__wyllsDemo.modules['fstate.mjs'].FS, d = FS.compose?.dest; return d ? FS.survey?.levelOf(d.p, d.q, d.tile) : null; })() }));
    if (/\d/.test(C1.fc) && !/…/.test(C1.fc)) break;
    await sleep(500);
  }
  check(C1.sight < 3, `[${tag}] C1 the castle is out of sight (survey level ${C1.sight})`);
  check((JA ? /守り \d+.*推定（城の守備兵）/ : /Opposing.*\d+.*Estimate \(castle garrison\)/).test(C1.foe), `[${tag}] C1 the defenders: the castle garrison, an estimate — "${C1.foe}"`);
  check((JA ? /予測（推定）.*残る兵 [\d,]+/ : /Forecast \(estimate\).*\d/).test(C1.fc), `[${tag}] C1 a forecast tagged an estimate — "${C1.fc}"`);
  const drilled = { 0: ['3', '+10%'], 2: ['1', '+10.25%'], 3: ['2', '+5%'] }[NATION];
  if (drilled) check(C1.drill.length === 1 && C1.drill[0][0] === drilled[0] && C1.drill[0][1].endsWith(drilled[1]), `[${tag}] C1 only the drilled stance carries the doctrine tag (${JSON.stringify(C1.drill)})`);
  else check(C1.drill.length === 0, `[${tag}] C1 no doctrine tag for a nation without a drill (${JSON.stringify(C1.drill)})`);
  const fcCell = await page.evaluate(wholeIn, '.mc-outlook .mo-fc');
  check(fcCell.shown && !fcCell.clipped, `[${tag}] C1 the forecast cell is whole (not clipped) ${JSON.stringify(fcCell.rect)}`);
  if (drilled) { const tg = await page.evaluate(wholeIn, '.order .pick-drill'); check(tg.shown && !tg.clipped, `[${tag}] C1 the doctrine tag is whole ${JSON.stringify(tg.rect)}`); }
  await page.evaluate(() => document.querySelector('.order .mc-outlook')?.scrollIntoView({ block: 'start' }));
  await sleep(300);
  await shot('02-castle-estimate');
  await page.evaluate(() => document.querySelector('.order .mc-compare, .order .picks-4')?.scrollIntoView({ block: 'center' }));
  await sleep(300);
  await shot('02b-stances');
  // (three turns after the earliest: host 2, composed a few seconds later, can still reach the same turn)
  const first = await page.evaluate(() => globalThis.__wyllsDemo.modules['fstate.mjs'].FS.compose?.arriveBell ?? null);
  await stepTo(first + 3);
  const arrive1 = await page.evaluate(() => globalThis.__wyllsDemo.modules['fstate.mjs'].FS.compose?.arriveBell ?? null);
  check(await press('[data-act="march-send"]:not([disabled])', 15000), `[${tag}] C1 sealed and sent (arrives turn ${arrive1})`);
  for (let i = 0; i < 40; i++) { const { s } = await W(); if (s.me.marches.some(m => m.host === hosts[0].id)) break; await sleep(300); }
  await sleep(1500); await closeDrawer();
  // ---------------------------------------------------------------- C2: host 2, the same turn — refused before the seal, the next free turn offered
  check(await compose(hosts[1].id), `[${tag}] C2 host ${hosts[1].id} → the same castle`);
  // the same arrival turn as host 1 (the card starts at the earliest; set it to host 1's)
  await page.locator('.order [data-act="mc-bell"]').first().waitFor({ timeout: 10000 }).catch(() => {});
  await stepTo(arrive1);
  let C2 = null;
  for (let i = 0; i < 30; i++) { C2 = await page.evaluate(wholeIn, '.order-foot .order-taken'); if (C2.shown) break; await sleep(400); }
  const sealOff = await page.evaluate(() => !!document.querySelector('[data-act="march-send"][disabled], [data-act="march-send-wait"][disabled]'));
  const turnNow = await page.evaluate(() => globalThis.__wyllsDemo.modules['fstate.mjs'].FS.compose?.arriveBell ?? null);
  check(turnNow === arrive1, `[${tag}] C2 the card stands at host 1's arrival turn ${arrive1} (${turnNow})`);
  check(C2.shown && C2.inside && !C2.clipped && (JA ? new RegExp(`ターン ${arrive1} には、あなたの別の軍勢がこの州に着きます。.*ターン ${arrive1 + 1} に着く`) : new RegExp(`arrives in this province on turn ${arrive1}\\. Only one may arrive per turn\\..*Arrive on turn ${arrive1 + 1}`)).test(C2.text),
    `[${tag}] C2 the foot says the turn is taken and offers turn ${arrive1 + 1}, whole in view: "${C2.text}" ${JSON.stringify(C2.rect)}${C2.clipped ? ' CLIPPED' : ''}`);
  check(sealOff, `[${tag}] C2 the seal is disabled`);
  const body = await page.evaluate(() => document.querySelector('.order ul.problems')?.textContent.trim() ?? '');
  check((JA ? /同じターンにひとつの州へ着けるのは、ひとりにつき1軍勢です/ : /only one host of each player may arrive in a province per turn/).test(body), `[${tag}] C2 the reason in the card's body: "${body.slice(0, 90)}…"`);
  await shot('03-turn-taken');
  check(await press('.order-foot [data-act="mc-bell-to"]'), `[${tag}] C2 the offer pressed`);
  let turn2 = null, after = null;
  for (let i = 0; i < 20; i++) {   // (the card is drawn again at its next look)
    await sleep(300);
    turn2 = await page.evaluate(() => globalThis.__wyllsDemo.modules['fstate.mjs'].FS.compose?.arriveBell ?? null);
    after = await page.evaluate(() => ({ taken: !!document.querySelector('.order-taken'), on: !!document.querySelector('[data-act="march-send"]:not([disabled])') }));
    if (!after.taken && after.on) break;
  }
  check(turn2 === arrive1 + 1 && !after.taken && after.on, `[${tag}] C2 the arrival is turn ${turn2}, nothing in the way, the seal enabled`);
  await shot('04-next-turn');
  check(await press('[data-act="march-send"]:not([disabled])', 15000), `[${tag}] C2 sealed and sent (arrives turn ${turn2})`);
  let both = null;
  for (let i = 0; i < 40; i++) { const { s } = await W(); both = s.me.marches; if (both.some(m => m.host === hosts[1].id)) break; await sleep(300); }
  const m2 = both.find(m => m.host === hosts[1].id);
  check(m2?.arriveBell === arrive1 + 1, `[${tag}] C2 the world holds host 2's march for turn ${m2?.arriveBell}`);
  // ---------------------------------------------------------------- A: both arrive, nobody routed
  if (arriveCases.has(`${lang}:${v}`)) {
    await closeDrawer();
    const t0 = Date.now();
    for (;;) { const { s } = await W(); if (!s.me.marches.length || Date.now() - t0 > 6 * 60000) break; await sleep(3000); }
    const { s, reveals } = await W();
    const mine = reveals.filter(r => r.host === hosts[0].id || r.host === hosts[1].id);
    check(mine.length >= 2 && mine.every(r => r.ok), `[${tag}] A both seals opened, none refused (${JSON.stringify(mine)})`);
    const h2 = s.me.hosts.find(x => x.id === hosts[1].id);
    const settled = await page.evaluate(() => (globalThis.__wyllsDemo.modules['fstate.mjs'].FS.feed ?? []).map(x => String(typeof x.text === 'function' ? x.text() : x.text ?? '')).filter(t => /routed|敗走/.test(t)));
    check(!s.me.marches.length && settled.length === 0, `[${tag}] A no march left out, no "routed" line (${settled.join(' | ') || 'none'}); host 2 now: ${h2 ? `${h2.troops} troops, stamina ${h2.stamina}` : 'gone (fell in battle or merged)'}`);
    await shot('05-arrived');
  }
  check(!offsite.length, `[${tag}] no request off the site, no non-GET (${offsite.slice(0, 3).join(', ') || 'none'})`);
  check(!problems.length, `[${tag}] no page / console / HTTP error (${problems.slice(0, 3).join(' | ') || 'none'})`);
  await context.close();
}
await browser.close();
console.log(`\n${oks} ok, ${fails.length} failed`);
if (fails.length) { for (const f of fails) console.log(`  - ${f}`); process.exit(1); }
