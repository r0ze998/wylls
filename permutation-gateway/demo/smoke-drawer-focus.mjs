#!/usr/bin/env node
// fix-kb2 (LP21 KB-2; loop-play54: after Join 1/1 and after Build 3/3 the focus fell to <body>). Join and a first Build
// change the drawer's VIEW (join sheet → "First village" card → Village drawer); app.mjs keepState finds a focused button
// again only within one view, and a button disabled while its order is on its way drops the focus too. Now
// hud/kbfocus.mjs carries the control's name over the write: the same control, else the part that held it (#hp-build),
// else the drawer's body (tabindex=-1). Headless Chromium (muted) on the REAL Pages host name (dist/ routed in the browser,
// as smoke-card-focus.mjs: no socket, every other request refused and counted). Every judged press is a real key.
//
//   node smoke-drawer-focus.mjs [--dir dist] [--view 1440x900,390x844] [--lang en,ja] [--shots DIR]
//
//   J1  Join by keyboard (Tab to a nation, Enter, Tab to "Join …", Enter): from then until the "First village" card stands
//       the focus is never on <body>; when it stands the focus is on the drawer's body, and ONE Tab reaches
//       "Choose your first building" (the first useful control of the new view)
//   B1  Enter on "Choose your first building" → the first enabled "Build" (the existing rule, app.mjs 'home-begin')
//   B2  Enter on that "Build": since a building stands on a tile (bld-impl-1, owner r0ze 2026-12-05) it orders nothing yet.
//       The map asks for the tile and has the focus, its keyboard cursor on the best one; Enter there builds. Never on
//       <body>, before the tile or for 4 s after it; the map keeps the focus, and Enter once more there orders nothing
//   B3  a second Build, as a keyboard goes on: Tab to the "Village" tab, Enter, Tab to a Build, Enter, Enter on the map
//   B4  a Build given up by Escape: nothing is ordered, the Village drawer is back and the focus is on that same Build
//       (same data-item), never <body> on the way
//   T1  (fix-462, verify-pr462 F1) every form of the Village drawer — Train, Muster, Garrison, Vigil, and every other
//       `#panel-body form` with an enabled submit — pressed by Tab + Enter, then Enter pressed 3 more times without
//       moving: no order but the first press's own is ever sent (a wrong-target press: "Train" landing on Muster's
//       "Form" sent Muster), and the focus never moves by itself onto another control. After Join and after Build the
//       same: Enter pressed again sends no order of another kind
//   I1  (fix-462, verify-pr462 F2) 30 s with no input on a Build of the Village drawer while a building is under way (its
//       countdown runs there), and after the forms: at most 1 focus event each (was 61–69 a minute: the countdown's write
//       re-created #hp-build and focused it again)
//   M1  the mouse as before: a click on a Build and one on its tile's row (on a phone's width 0.7 s later) send it, and
//       afterwards nothing shows a keyboard ring (:focus-visible) and nothing was moved onto the drawer's body or a card (no
//       `data-kb-land` focus)
//   E1  no page error, no request off the host
import { chromium } from 'playwright-core';
import { muted } from '../../scripts/browser/muted.mjs';
import { parseArgs } from 'node:util';
import { readFile, stat } from 'node:fs/promises';
import { extname, join, normalize, resolve, sep } from 'node:path';
import { TYPES } from './serve.mjs';

const { values: opt } = parseArgs({ options: {
  dir: { type: 'string', default: new URL('dist', import.meta.url).pathname }, origin: { type: 'string', default: 'https://r0ze998.github.io' }, prefix: { type: 'string', default: '/wylls/' },
  lang: { type: 'string', default: 'en,ja' }, view: { type: 'string', default: '1440x900,390x844' }, shots: { type: 'string' },
} });
const say = (...a) => console.log(...a);
const sleep = ms => new Promise(r => setTimeout(r, ms));
const fails = [];
const check = (ok, what) => { say(`  ${ok ? 'ok  ' : 'FAIL'} ${what}`); if (!ok) fails.push(what); };
const o = new URL(opt.origin).origin, root = resolve(opt.dir) + sep, pre = `/${String(opt.prefix).replace(/^\/+|\/+$/g, '')}/`.replace('//', '/');
const offsite = [];
const route = async r => {
  const u = new URL(r.request().url());
  if (u.origin !== o) { if (!/^(?:data|blob):/.test(u.protocol)) offsite.push(u.href); return r.abort('blockedbyclient'); }
  let rel = u.pathname.startsWith(pre) ? decodeURIComponent(u.pathname.slice(pre.length)) : null;
  if (rel !== null && (rel === '' || rel.endsWith('/'))) rel += 'index.html';
  const full = rel === null ? null : normalize(join(root, rel));
  if (full && full.startsWith(root) && (await stat(full).catch(() => null))?.isFile()) return r.fulfill({ status: 200, contentType: TYPES[extname(full)] ?? 'application/octet-stream', body: await readFile(full) });
  return r.fulfill({ status: 404, contentType: 'text/plain', body: 'not found' });
};
const browser = await chromium.launch(muted({ headless: true }));

/** A fresh context and page at the Pages host, past the load cover (and, sideways, the upright notice). */
async function open(view, lang) {
  const [vw, vh] = view.split('x').map(Number), phone = vw < 700;
  const ctx = await browser.newContext({ viewport: { width: vw, height: vh }, ...(phone ? { isMobile: true, hasTouch: true, deviceScaleFactor: 2 } : {}), locale: lang === 'ja' ? 'ja-JP' : 'en-US', timezoneId: 'UTC', serviceWorkers: 'block' });
  await ctx.route('**/*', route);
  const page = await ctx.newPage();
  const problems = [];
  page.on('pageerror', e => problems.push(`page error: ${e.message}`));
  // every focus event (capturing focusin), and every key: I1 counts the ones with no key before them
  await page.addInitScript(() => {
    const desc = el => !el || el === document.body ? 'BODY' : el.id === 'panel-body' ? '#panel-body'
      : `${el.tagName}${el.id ? `#${el.id}` : ''}${el.dataset?.act ? `[act=${el.dataset.act}]` : ''}${el.closest?.('form') ? ` in form ${el.closest('form').dataset.form || el.closest('form').id}` : ''}`;
    globalThis.__kbfx = { ev: [], desc };
    document.addEventListener('focusin', e => __kbfx.ev.push({ t: performance.now(), d: desc(e.target) }), true);
  });
  page.on('console', m => { if (m.type() === 'error' && !/AudioContext encountered an error/.test(m.text())) problems.push(`console: ${m.text()}`); });
  await page.goto(`${o}${pre}?lang=${lang}`);
  await page.locator('[data-act="pick-faction"]').first().waitFor({ state: 'visible', timeout: 30_000 });
  for (let i = 0; i < 40 && await page.evaluate(() => !!document.getElementById('demo-cover')); i++) await sleep(250);
  if (phone && vw > vh) await page.locator('#demo-upright button').first().click({ timeout: 3_000 }).catch(() => {});
  return { ctx, page, problems, phone };
}
const AE = page => page.evaluate(() => {
  const a = document.activeElement, pb = document.getElementById('panel-body');
  return { body: !a || a === document.body, panelBody: a === pb, land: a?.dataset?.kbLand === '1', id: a?.id ?? '', act: a?.dataset?.act ?? null, item: a?.dataset?.item ?? null,
    inPanel: !!pb && pb.contains(a), fv: !!a?.matches?.(':focus-visible'), anyRing: !!document.querySelector(':focus-visible'),
    text: (a?.innerText || a?.getAttribute?.('aria-label') || a?.tagName || '').replace(/\s+/g, ' ').trim().slice(0, 40) };
});
/** I1: `ms` with no input — the focus events in that time (at most 1: a write that really replaced the focused node). */
async function idle(page, what, ms = 30_000) {
  const t0 = await page.evaluate(() => performance.now());
  await sleep(ms);
  const ev = await page.evaluate(t => __kbfx.ev.filter(e => e.t > t).map(e => e.d), t0);
  check(ev.length <= 1, `${what}: ${ms / 1000} s with no input → ${ev.length} focus event(s)${ev.length ? ` (${[...new Set(ev)].slice(0, 4).join(' | ')})` : ''}`);
}
const say1 = a => (a.body ? 'BODY' : a.panelBody ? '#panel-body' : `${a.id ? `#${a.id}` : a.act ?? ''} "${a.text}"`);
/** Tab (real keys) until the focus is on `sel`; how many Tabs (-1: not reached). */
async function tabTo(page, sel, max = 200) {
  for (let i = 0; i < max; i++) { await page.keyboard.press('Tab'); if (await page.evaluate(s => !!document.activeElement?.matches?.(s), sel)) return i + 1; }
  return -1;
}
const orders = page => page.evaluate(async () => (await globalThis.__wyllsDemo.world()).orders.length);
const lastOrder = page => page.evaluate(async () => { const x = (await globalThis.__wyllsDemo.world()).orders.at(-1); return x ? `${x.name}${x.ok ? '' : ` REFUSED ${x.code}`}` : null; });
/** Sample the focus every 100 ms for `ms`: the samples. */
async function watch(page, ms, until = null) {
  const seen = [];
  for (let t = 0; t < ms; t += 100) { seen.push(await AE(page)); if (until && await page.evaluate(until)) break; await sleep(100); }
  return seen;
}

/** The map asks for the tile of a building: the card over the village's bar lists the lit tiles. */
const picking = page => page.evaluate(() => { const p = document.getElementById('hand-pop'); return p?.dataset.pick === 'build' && p.getClientRects().length > 0; });
const onMap = a => a.id === 'frontier-map';
const places = s => [...new Set(s.map(say1))].join(' → ');
const BUILD = '#panel-body [data-act="build"]:not([disabled])';

for (const view of opt.view.split(',')) for (const lang of opt.lang.split(',')) {
  const TAG = `${lang}-${view}`;
  say(`\n== ${TAG}`);
  const { ctx, page, problems } = await open(view, lang);
  const shot = async name => { if (opt.shots) await page.screenshot({ path: `${opt.shots}/${TAG}-${name}.png` }).catch(() => {}); };
  try {
    // J1: join by keyboard
    const tn = await tabTo(page, '[data-act="pick-faction"]');
    await page.keyboard.press('Enter'); await sleep(600);
    const tj = await tabTo(page, '[data-stable="join-go"]:not([disabled])');
    check(tn > 0 && tj > 0, `${TAG}: Tab reached a nation (×${tn}) and "Join" (×${tj})`);
    const o0 = await orders(page);
    await page.keyboard.press('Enter');
    const READY = () => !!document.querySelector('#panel-body [data-act="home-begin"]');
    const seen = await watch(page, 15_000, READY);
    const bodyN = seen.filter(a => a.body).length;
    await sleep(300);
    const atReady = await AE(page);
    await shot('01-joined');
    check((await orders(page)) > o0 && bodyN === 0 && atReady.inPanel, `${TAG}: Join by Enter → ${await lastOrder(page)}; focus on <body> in ${bodyN}/${seen.length} samples until the First village card; then on ${say1(atReady)}`);
    { // T1 after Join: Enter pressed twice more where the focus rests sends nothing
      const n0 = await orders(page);
      for (let k = 0; k < 2; k++) { await page.keyboard.press('Enter'); await sleep(800); }
      const a2 = await AE(page);
      check((await orders(page)) === n0 && a2.inPanel && !a2.act, `${TAG}: after Join, Enter ×2 where the focus rests (${say1(a2)}) → ${(await orders(page)) - n0} new order(s)`);
    }
    await page.keyboard.press('Tab');
    const t1 = await AE(page);
    const pbTab = await page.evaluate(() => document.getElementById('panel-body')?.getAttribute('tabindex'));
    check(t1.act === 'home-begin' && t1.fv && pbTab == null, `${TAG}: one Tab after Join → ${say1(t1)} (expected "Choose your first building", with the keyboard ring); the drawer body's tabindex given back: ${pbTab == null}`);
    // B1/B2: home-begin, then the first Build by Enter
    if (t1.act !== 'home-begin') await tabTo(page, '#panel-body [data-act="home-begin"]', 40);
    await page.keyboard.press('Enter'); await sleep(800);
    const b0 = await AE(page);
    check(b0.act === 'build' && b0.item != null, `${TAG}: "Choose your first building" by Enter → ${say1(b0)} (item ${b0.item})`);
    /** Enter on the Build that has the focus: the map asks for a tile (nothing is ordered yet). Its item. */
    const choose = async what => {
      const at = await AE(page), n0 = await orders(page);
      await page.keyboard.press('Enter');
      const s = await watch(page, 1500), a = await AE(page), asks = await picking(page), n = (await orders(page)) - n0, bad = s.filter(x => x.body).length;
      check(at.act === 'build' && asks && n === 0 && bad === 0 && onMap(a), `${TAG}: ${what} on item ${at.item} by Enter → the map asks for a tile: ${asks}, orders ${n}; <body> ${bad}/${s.length}; focus on ${say1(a)}`);
      return at.item;
    };
    /** Enter on the map: the building goes onto the tile the keyboard's cursor is on. */
    const place = async (what, item) => {
      const n0 = await orders(page);
      await page.keyboard.press('Enter');
      const s = await watch(page, 4000), bad = s.filter(x => x.body).length, wrong = s.filter(x => !x.body && !onMap(x)).length;
      check((await orders(page)) > n0 && (await lastOrder(page)) === 'Build' && !(await picking(page)) && bad === 0 && wrong === 0, `${TAG}: ${what} on item ${item}, Enter on its tile → ${(await orders(page)) > n0 ? await lastOrder(page) : 'nothing'}; <body> ${bad}/${s.length}, elsewhere ${wrong}; places: ${places(s)}`);
    };
    /** The Village drawer by keyboard, then Tab to a Build the village can pay for; false (and red: what comes after it would be left out unseen): it has none now. */
    const toBuild = async what => {
      const t = await tabTo(page, '#tabs [data-tab="holding"]');
      check(t > 0, `${TAG}: ${what}: Tab reached the "Village" tab (×${t})`);
      // (a second press on the open drawer's own tab closes it)
      if (!(await page.evaluate(() => document.getElementById('panel')?.dataset.drawer === 'open' && !!document.querySelector('#panel-body #hp-build')))) { await page.keyboard.press('Enter'); await sleep(900); }
      if (!(await page.locator(BUILD).count())) { check(false, `${TAG}: ${what}: the village can pay for no Build now, so what follows it cannot be judged`); return false; }
      const b = await tabTo(page, BUILD);
      check(b > 0, `${TAG}: ${what}: Tab reached a Build (×${b})`);
      return b > 0;
    };
    // B2: the first Build, its tile, and Enter once more where the focus rests
    await place('first Build', await choose('first Build'));
    await shot('02-B2');
    { const n0 = await orders(page); await page.keyboard.press('Enter'); await sleep(1200); const a = await AE(page), n = (await orders(page)) - n0; check(n === 0 && !a.body, `${TAG}: after Build, Enter where the focus rests (${say1(a)}) → ${n} new order(s)`); }
    // B3: the second Build
    const second = await toBuild('second Build');
    if (second) { await place('second Build', await choose('second Build')); await shot('03-B3'); }
    // B4: one given up by Escape
    if (await toBuild('a Build given up')) {
      const item = await choose('a Build given up'), n0 = await orders(page);
      await page.keyboard.press('Escape');
      const s = await watch(page, 2500), a = await AE(page), bad = s.filter(x => x.body).length, n = (await orders(page)) - n0;
      check(n === 0 && !(await picking(page)) && bad === 0 && a.inPanel && a.act === 'build' && a.item === item, `${TAG}: Escape → orders ${n}; <body> ${bad}/${s.length}; places: ${places(s)}; on the same Build (item ${item}): ${a.act === 'build' && a.item === item}`);
      await shot('04-B4');
    }
    // I1 after Build: no input for 30 s (it says something only while that second building's countdown is written there)
    const clock = await page.evaluate(() => !!document.querySelector('#panel[data-drawer="open"] #panel-body #hp-build .queue li'));
    check(clock || !second, `${TAG}: the open Village drawer shows the second building under way: ${clock}`);
    await idle(page, `${TAG}: after Build`);
    // T1: every form by Tab + Enter, then Enter ×3 more without moving
    const forms = await page.evaluate(() => [...document.querySelectorAll('#panel-body form')].map(f => f.id ? `form#${f.id}` : f.dataset.form ? `form[data-form="${f.dataset.form}"]` : null).filter(Boolean));
    let pressed = 0;
    for (const f of [...new Set(['form#hp-train', 'form#hp-muster', 'form#hp-garrison', 'form[data-form="vigil"]', ...forms])]) {
      // its fold opened (not a user input: the modality stays the keyboard's; keepState keeps a fold as it is)
      await page.evaluate(sel => { const x = document.querySelector(`#panel-body ${sel}`); for (let d = x?.closest('details'); d; d = d.parentElement?.closest('details')) d.open = true; }, f);
      const sel = `#panel-body ${f} button[type="submit"]:not([disabled])`;
      if (!(await page.locator(sel).count())) { say(`  --   ${TAG}: ${f}: no enabled submit now (not pressed)`); continue; }
      if ((await tabTo(page, sel, 300)) < 0) { check(false, `${TAG}: ${f}: Tab did not reach its submit`); continue; }
      const n0 = await page.evaluate(async () => (await globalThis.__wyllsDemo.world()).orders.length);
      await page.keyboard.press('Enter'); await sleep(2500);
      const path = [await AE(page)];
      for (let k = 0; k < 3; k++) { await page.keyboard.press('Enter'); await sleep(1200); path.push(await AE(page)); }
      await sleep(1500);
      const got = await page.evaluate(async n => (await globalThis.__wyllsDemo.world()).orders.slice(n).map(x => x.name), n0);
      const first = got[0] ?? null, other = got.filter(x => x !== first);
      const moved = path.filter(a => !a.body && !a.panelBody && !a.land && a.act !== null && a.act !== 'submit').length, lost = path.filter(a => a.body).length;
      pressed++;
      check(other.length === 0 && lost === 0, `${TAG}: ${f} Enter, then Enter ×3 → orders ${got.join(', ') || 'none'}; another kind sent: ${other.length}; <body> ${lost}/${path.length}; focus ${[...new Set(path.map(say1))].join(' → ')}${moved ? ` (on a data-act control ${moved}×)` : ''}`);
    }
    check(pressed > 0, `${TAG}: T1 pressed ${pressed} form(s)`);
    await idle(page, `${TAG}: after the forms`);
  } catch (e) { check(false, `${TAG}: run error ${e.message}`); }
  check(problems.length === 0, `${TAG}: no page error${problems.length ? ` (${problems.slice(0, 3).join(' | ')})` : ''}`);
  await ctx.close();

  // M1: the mouse as before (a new world: join and build by clicks)
  const m = await open(view, lang);
  try {
    const p = m.page;
    await p.locator('[data-act="pick-faction"]').first().click();
    await p.locator('[data-stable="join-go"]:not([disabled])').first().click({ timeout: 30_000 });
    await p.locator('#panel-body [data-act="home-begin"]').first().waitFor({ state: 'visible', timeout: 20_000 });
    const j = await AE(p);
    await p.locator('#panel-body [data-act="home-begin"]').first().click();
    await sleep(800);
    const ob = await orders(p);
    await p.locator(BUILD).first().click({ timeout: 5_000 });
    // (on a phone a card hears no press for 450 ms after the tap that opened it — app.mjs makeDeafness: a finger that went on tapping
    //  ordered what the card put under it —, so the row is pressed as a person presses it, 0.7 s later and once: a page that never
    //  hears it stays red. With a mouse the card of buildings hears at once, and is pressed at once here)
    if (m.phone) await sleep(700);
    // (its tile: the lens card's first row — "plot-here", the best tile —, as smoke-plots.mjs)
    await p.locator('#hand-pop [data-act="plot-here"]').first().click({ timeout: 5_000 });
    await sleep(3000);
    const a = await AE(p);
    check((await orders(p)) > ob && !j.land && !j.panelBody && !a.land && !a.panelBody && !a.anyRing, `${TAG}: mouse — Join and Build by click (${await lastOrder(p)}); after Join focus ${say1(j)}, after Build ${say1(a)}; a keyboard ring shown: ${a.anyRing}`);
  } catch (e) { check(false, `${TAG}: mouse run error ${e.message}`); }
  check(m.problems.length === 0, `${TAG}: mouse — no page error${m.problems.length ? ` (${m.problems.slice(0, 3).join(' | ')})` : ''}`);
  await m.ctx.close();
}
await browser.close();
check(offsite.length === 0, `no request off the host${offsite.length ? ` (${offsite.slice(0, 3).join(' ')})` : ''}`);
say(fails.length ? `\n${fails.length} FAILED` : '\nall passed');
process.exit(fails.length ? 1 : 0);
