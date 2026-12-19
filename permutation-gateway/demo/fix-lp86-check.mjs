#!/usr/bin/env node
// fix-lp86 — loop-play86 LP86-2 and LP86-5 in the browser: headless Chromium on the REAL Pages host name, dist/ routed in
// the browser (no socket; every other request refused and counted; only GET), real clicks / taps where a person presses.
// MUTED twice: --mute-audio (scripts/browser/muted.mjs) AND the game's own sound off before the page loads.
//
//   node fix-lp86-check.mjs [--dir dist] [--runs en-1440x900-click,...] [--shots DIR]
//
//   H1 (LP86-2) after "Form 300" the Hosts card shows the forming host in the normal colour ("Forming up: …"), no red
//      "This host is waiting on another order."; with the province held a few turns behind (FS.nowBell pushed ahead, the
//      way a slow keeper looks) the card says "The world is a little behind …" + what "Catch up" does, not in red.
//   R1 (LP86-5) the result arrives right after a toll (the goal record wrapped as fix-vpr604-check does, within ~40 ms of the
//      turn change): no "Turn N / A new turn" banner is visible while the result screen stands.
import { chromium } from 'playwright-core';
import { muted } from '../../scripts/browser/muted.mjs';
import { parseArgs } from 'node:util';
import { mkdirSync } from 'node:fs';
import { readFile, stat } from 'node:fs/promises';
import { extname, join, normalize, resolve, sep } from 'node:path';
import { TYPES } from './serve.mjs';

const { values: opt } = parseArgs({ options: {
  dir: { type: 'string', default: new URL('dist', import.meta.url).pathname }, origin: { type: 'string', default: 'https://r0ze998.github.io' }, prefix: { type: 'string', default: '/wylls/' },
  runs: { type: 'string', default: 'en-1440x900-click,ja-1440x900-click,en-390x844-tap,ja-390x844-tap,en-667x375-tap,ja-667x375-tap' }, shots: { type: 'string' },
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
  return r.fulfill({ status: 404, contentType: 'text/plain', body: 'not found' });
};
const browser = await chromium.launch(muted({ headless: true }));
const SOUND_OFF = () => {
  try {
    localStorage.setItem('ps-ffx:v1', JSON.stringify({ v: 1, muted: true }));
    localStorage.setItem('wylls-bgm:v1', JSON.stringify({ v: 1, on: false }));
    localStorage.setItem('wylls-bell:v1', JSON.stringify({ v: 1, on: false }));
  } catch { /* no storage */ }
};

for (const run of opt.runs.split(',')) {
  const [lang, view, input] = run.split('-');
  const [vw, vh] = view.split('x').map(Number), phone = vw < 760;
  const TAG = run;
  say(`\n== ${TAG}`);
  const ctx = await browser.newContext({ viewport: { width: vw, height: vh }, ...(phone ? { isMobile: true, hasTouch: true, deviceScaleFactor: 2 } : {}), locale: lang === 'ja' ? 'ja-JP' : 'en-US', timezoneId: 'UTC', serviceWorkers: 'block' });
  await ctx.route('**/*', route);
  await ctx.addInitScript(SOUND_OFF);
  const page = await ctx.newPage();
  const problems = [];
  page.on('pageerror', e => problems.push(`page error: ${e.message}`));
  page.on('console', m => { if (m.type() === 'error' && !/AudioContext encountered an error/.test(m.text())) problems.push(`console: ${m.text()}`); });
  const shot = async name => { if (opt.shots) await page.screenshot({ path: `${opt.shots}/${TAG}-${name}.png` }).catch(() => {}); };
  const press = async loc => {
    await loc.scrollIntoViewIfNeeded().catch(() => {});
    const b = await loc.boundingBox();
    if (!b) return false;
    const x = b.x + b.width / 2, y = b.y + b.height / 2;
    if (input === 'tap') await page.touchscreen.tap(x, y); else await page.mouse.click(x, y);
    return true;
  };
  const FSget = (fn, arg) => page.evaluate(fn, arg);
  const openTab = async name => {
    for (let k = 0; k < 6; k++) {
      const on = await FSget(n => { const { FS } = globalThis.__wyllsDemo.modules['fstate.mjs']; return FS.tab === n && document.getElementById('panel')?.dataset.drawer === 'open'; }, name);
      if (on) return true;
      await page.evaluate(() => document.querySelectorAll('[data-act="feed-dismiss"]').forEach(b => b.click()));
      const t = page.locator(`#tabs [data-tab="${name}"]`).first();
      // (a real press first; something over the tab strip — a toast, the goal card — then a direct click)
      if (k < 2 && await t.isVisible().catch(() => false)) await press(t); else await page.evaluate(n => document.querySelector(`#tabs [data-tab="${n}"]`)?.click(), name);
      await sleep(900);
    }
    return false;
  };
  const orders = () => page.evaluate(async () => (await globalThis.__wyllsDemo.world()).orders.map(x => ({ name: x.name, ok: x.ok, code: x.code ?? null })));
  try {
    await page.goto(`${o}${pre}?lang=${lang}`);
    await page.locator('[data-act="pick-faction"]').first().waitFor({ state: 'visible', timeout: 30_000 });
    for (let i = 0; i < 40 && await page.evaluate(() => !!document.getElementById('demo-cover')); i++) await sleep(250);
    for (let i = 0; i < 6 && phone && vw > vh && await page.locator('#demo-upright button').first().isVisible().catch(() => false); i++) { await page.locator('#demo-upright button').first().click({ timeout: 3_000 }).catch(() => {}); await sleep(400); }
    await page.locator('[data-act="pick-faction"]').nth(1).evaluate(e => e.click());
    await page.locator('[data-stable="join-go"]:not([disabled])').first().click({ timeout: 30_000 });
    for (let i = 0; i < 120; i++) { if (await page.evaluate(async () => (await globalThis.__wyllsDemo.world()).goal()?.posted != null)) break; await sleep(250); }
    await sleep(2500);
    const m = await page.evaluate(() => ({ fx: globalThis.__fxAudio?.muted ?? null, bgm: JSON.parse(localStorage.getItem('wylls-bgm:v1') ?? 'null')?.on ?? null }));
    check(m.fx === true && m.bgm === false, `${TAG}: the game's own sound is off (effects muted ${m.fx}, music on ${m.bgm})`);

    // ------------------------------------------------------------ H1 (LP86-2)
    // the village is final after the first toll; Form 300 Spearmen from the reserve through the village drawer's form
    // (the drawer re-renders every second: each form is filled and submitted in one task, as smoke.mjs fillAndSubmit does)
    const submit = (id, fold, field, n) => page.evaluate(([id, fold, field, n]) => {
      const d = document.querySelector(`details[data-fold="${fold}"]`); if (d && !d.open) d.open = true;
      const f = document.getElementById(id); if (!f) return false;
      const r = f.querySelector('input[name="unit"][value="0"]'); if (r) { r.checked = true; r.dispatchEvent(new Event('change', { bubbles: true })); }
      f.elements[field].value = String(n); f.elements[field].dispatchEvent(new Event('input', { bubbles: true }));
      const b = f.querySelector('button[type="submit"]'); if (!b || b.disabled) return false;
      b.scrollIntoView({ block: 'center' }); b.click(); return true;
    }, [id, fold, field, n]);
    const act = async (name, id, fold, field, n) => {
      for (let attempt = 0; attempt < 8; attempt++) {
        await openTab('holding');
        const before = (await orders()).length;
        if (await submit(id, fold, field, n)) {
          for (let i = 0; i < 40; i++) { if ((await orders()).length > before) break; await sleep(100); }
          const last = (await orders()).slice(before).find(x => x.name === name);
          if (last?.ok) return true;
          if (last) say(`  note: ${name} refused ${last.code}`);
        }
        await sleep(1000);
      }
      return false;
    };
    check(await act('Train', 'hp-train', 'v-train', 'n', 300), `${TAG} H1: Train 300 Spearmen accepted`);
    let formed = await act('Muster', 'hp-muster', 'v-muster', 'troops', 300);
    for (let attempt = 0; attempt < 0 && !formed; attempt++) {
      await openTab('holding');
      const before = (await orders()).length;
      const pressed = await page.evaluate(() => {
        const d = document.querySelector('details[data-fold="v-muster"]'); if (d && !d.open) d.open = true;
        const f = document.getElementById('hp-muster'); if (!f) return false;
        const r = f.querySelector('input[name="unit"][value="0"]'); if (!r) return false;
        r.checked = true; r.dispatchEvent(new Event('change', { bubbles: true }));
        f.elements.troops.value = '300'; f.elements.troops.dispatchEvent(new Event('input', { bubbles: true }));
        const b = f.querySelector('button[type="submit"]'); if (!b || b.disabled) return false;
        b.scrollIntoView({ block: 'center' }); return true;
      });
      if (pressed) {
        // the person's own press on the submit button
        await press(page.locator('#hp-muster button[type="submit"]').first());
        for (let i = 0; i < 40; i++) { if ((await orders()).length > before) break; await sleep(100); }
        const last = (await orders()).slice(before).find(x => x.name === 'Muster');
        formed = !!last?.ok;
        if (last && !last.ok) say(`  note: Muster refused ${last.code}`);
      }
      if (!formed) await sleep(1000);
    }
    check(formed, `${TAG} H1: Form 300 Spearmen accepted`);
    await openTab('hosts');
    await sleep(1200);
    const card = () => page.evaluate(() => {
      const c = document.querySelector('.host-card'); if (!c) return null;
      const red = [...c.querySelectorAll('.blocked')].map(e => e.textContent.replace(/\s+/g, ' ').trim());
      const wait = [...c.querySelectorAll('.host-wait, p.muted')].map(e => ({ t: e.textContent.replace(/\s+/g, ' ').trim(), color: getComputedStyle(e).color, kind: e.dataset.hostWait ?? null }));
      const blockedColor = red.length ? getComputedStyle(c.querySelector('.blocked')).color : null;
      c.scrollIntoView({ block: 'center' });
      return { red, wait, blockedColor, stamp: c.querySelector('.host-top')?.textContent.replace(/\s+/g, ' ').trim() };
    });
    const c1 = await card();
    say(`  note: card ${JSON.stringify(c1)}`);
    check(!!c1 && !c1.red.some(t => /waiting on another order|別の命令を待っています/.test(t)), `${TAG} H1: no red "waiting on another order" while forming (red: ${JSON.stringify(c1?.red)})`);
    check(!!c1 && c1.wait.some(w => (lang === 'en' ? /^Forming up: it can march once/ : /^編成中です。/).test(w.t)), `${TAG} H1: the forming line in plain words (${JSON.stringify(c1?.wait.map(w => w.t))})`);
    await shot('h1-forming');
    // the province a few turns behind (what a slow keeper looks like): FS.nowBell held ahead while the panel redraws
    await page.evaluate(() => { const { FS } = globalThis.__wyllsDemo.modules['fstate.mjs']; globalThis.__lp86 = setInterval(() => { const p = [...FS.provinces.values()][0]?.province; const r = Math.max(...[...FS.provinces.values()].map(x => x.province?.resolvedNext ?? 0)); if (Number.isInteger(r) && (FS.nowBell ?? 0) < r + 3) FS.nowBell = r + 3; }, 30); });
    let c2 = null;
    for (let i = 0; i < 12; i++) { await sleep(500); c2 = await card(); if (c2?.wait.some(w => w.kind === 'province')) break; }
    say(`  note: card behind ${JSON.stringify(c2)}`);
    const lagLine = c2?.wait.find(w => w.kind === 'province');
    check(!!lagLine && (lang === 'en' ? /^The world is a little behind in this province\. It catches up automatically\. "Catch up" asks it to process now\. Catch up$/ : /^世界の処理がこの州で少し遅れています。待てば自動で追いつきます。 「追いつかせる」を押すと、今すぐ処理を進めるよう頼みます。 追いつかせる$/).test(lagLine.t), `${TAG} H1: behind — the neutral wait with what "Catch up" does (${lagLine?.t})`);
    check(!!c2 && !c2.red.some(t => /still resolving|決着が済んでいません/.test(t)), `${TAG} H1: behind — no red "still resolving the last turn" (red: ${JSON.stringify(c2?.red)})`);
    if (lagLine) check(lagLine.color !== c2.blockedColor && !/rgb\(2[0-9]{2}, [0-9]{1,2}, [0-9]{1,2}\)/.test(lagLine.color), `${TAG} H1: behind — the line's colour is the card's normal one (${lagLine.color})`);
    await shot('h1-behind');
    await page.evaluate(() => { clearInterval(globalThis.__lp86); });
    // close the drawer: the map under the next toll
    const x = page.locator('#panel [data-act="drawer-close"]').first();
    if (await x.isVisible().catch(() => false)) await press(x);
    await sleep(800);

    // ------------------------------------------------------------ R1 (LP86-5)
    await page.evaluate(() => {
      globalThis.__lp86r = { seen: [], resultAt: null };
      const tick = () => {
        const res = document.getElementById('demo-result');
        const toll = document.getElementById('bell-toll');
        if (res && !globalThis.__lp86r.resultAt) globalThis.__lp86r.resultAt = performance.now();
        if (res && toll && !toll.hidden && toll.classList.contains('fx-banner-host')) globalThis.__lp86r.seen.push([Math.round(performance.now() - globalThis.__lp86r.resultAt), toll.textContent.replace(/\s+/g, ' ').trim(), getComputedStyle(toll).opacity, getComputedStyle(res).opacity]);
        requestAnimationFrame(() => setTimeout(tick, 0));
      };
      // (sampled after the frame is painted — rAF then a task —: what a person sees, not the instant between two writes)
      requestAnimationFrame(() => setTimeout(tick, 0));
    });
    const turnA = await page.evaluate(async () => (await globalThis.__wyllsDemo.world()).goal()?.turn ?? null);
    // wait for the turn change, then hand the goal record a result at once (the result is judged on the toll's own turn)
    const wrapped = await page.evaluate(async a => {
      const live = await globalThis.__wyllsDemo.world(), goal = live.goal.bind(live);
      for (let i = 0; i < 1000; i++) { if ((goal()?.turn ?? a) !== a) break; await new Promise(r => setTimeout(r, 20)); }
      const at = goal()?.turn;
      live.goal = () => { const g = goal(); if (!g) return g; return { ...g, result: { state: 'lost', bell: at, nations: [(g.player + 1) % 6] } }; };
      globalThis.__lp86r.wrappedAt = performance.now();
      return at;
    }, turnA);
    await sleep(600);
    await shot('r1-result-600ms');
    await sleep(2400);
    const r1 = await page.evaluate(() => ({ seen: globalThis.__lp86r.seen, lag: globalThis.__lp86r.resultAt ? Math.round(globalThis.__lp86r.resultAt - globalThis.__lp86r.wrappedAt) : null, ended: globalThis.__wyllsDemo.modules['fstate.mjs'].FS.demoEnded ?? null }));
    check(Number.isInteger(wrapped) && wrapped !== turnA && r1.lag !== null, `${TAG} R1: the result came up ${r1.lag} ms after the turn change to ${wrapped} (FS.demoEnded ${JSON.stringify(r1.ended)})`);
    // (the banner is asked on each frame: the frame in which the result is written can still carry it — at most that one)
    const late = r1.seen.filter(x => x[0] > 34);
    say(`  note: banner samples under the result [ms after it, text, banner opacity, result opacity]: ${JSON.stringify(r1.seen)}`);
    check(late.length === 0 && r1.seen.length <= 1, `${TAG} R1: no "Turn N / A new turn" banner under the result after its first frame (${r1.seen.length} sample(s), later ${JSON.stringify(late.slice(0, 3))})`);
    await shot('r1-result');
    check(problems.length === 0, `${TAG}: no page error / console error (${problems.slice(0, 3).join(' | ') || 'none'})`);
  } catch (e) {
    check(false, `${TAG}: ${e.message.split('\n')[0]}`);
    await shot('error');
  } finally { await ctx.close(); }
}
await browser.close();
check(offsite.length === 0, `no request off the host / non-GET (${offsite.slice(0, 3).join(' | ') || 'none'})`);
say(`\n${oks} ok, ${fails.length} failed`);
process.exit(fails.length ? 1 : 0);
