#!/usr/bin/env node
// recs-a11y (owner 2026-12-04 09:02: every open question = its recommended option): the keyboard / screen-reader
// answers, played with real keys in headless Chromium (muted) on the REAL Pages host name (dist/ routed in the browser, as
// smoke-card-focus.mjs: no socket, every other request refused and counted). Joining is a click (not what is judged).
//
//   node smoke-recs-a11y.mjs [--dir dist] [--view 1440x900,390x844,667x375] [--lang en,ja] [--only a4,…] [--shots DIR]
//
//   A4  (Q-A11Y-4 (b), loop-play57 nit-2) a dock tab opened by Enter; the drawer closed by Escape (desktop: on a phone
//       Escape only lowers the sheet, by design) and by its "Close" pressed by key (every size): the focus is back on the
//       SAME tab — never on <body>, never on the map canvas
//   R56 (Q-LP56-1 (b), loop-play56 nit-2) the world played to its end (the clock skipped); the result screen closed by key —
//       Escape (en) or Enter on "Keep looking" (ja) —: the focus is on the goal card's result button ("You won — Play
//       again" / 「勝利 — もう一度遊ぶ」, or the lost one), in sight; the next Tab leaves it for the card's next control
//   A2  (Q-A11Y-2 (c)) the controls standing on the map — Travelers, Relations, a traveler marker, the map tools — reached
//       by Tab show the two-colour ring of WCAG C40, as the page's own map tools already did (frontier.css
//       .map-btn:focus-visible): a light brass outline (#f0d48a) inside a dark halo (box-shadow rgba(8,18,16,.8) 7 px, which
//       reaches 2 px past the ring); brass against the halo laid on white ≥ 3:1
//   A3  (Q-A11Y-3 (b)) the notices: #feed is no live region and no toast in it is role="status" (no live region in a live
//       region); #feed-say is the one polite region, and a notice that comes is said there as a text copy — the kind, the
//       turn and the sentence with separators (": " / ". "), no button name ("Close", "View" / 「閉じる」「見る」); every
//       notice on screen during the play has its copy said
//   S54 (Q-LP54-1 (b), WCAG 2.4.1) from the top of the page (focus on nothing), Tab 1 = "Skip to the goal card" /
//       「目標のカードへ移る」 and Tab 2 = "Skip to the village tabs" / 「村のタブへ移る」, each hidden until focused (off
//       screen, then inside the window); Enter on the first → the focus on the goal card and the next Tab inside it; Enter on
//       the second → the focus on the dock's Village tab
//   A5  (Q-A11Y-5 (b)) More → Settings → Motion "Off", then "Reduced": no CSS animation runs (document.getAnimations(),
//       running CSS animations/transitions = 0, as with the system's reduce-motion setting); "Full" again: they run again
import { chromium } from 'playwright-core';
import { muted } from '../../scripts/browser/muted.mjs';
import { parseArgs } from 'node:util';
import { readFile, stat } from 'node:fs/promises';
import { extname, join, normalize, resolve, sep } from 'node:path';
import { TYPES } from './serve.mjs';

const { values: opt } = parseArgs({ options: {
  dir: { type: 'string', default: new URL('dist', import.meta.url).pathname }, origin: { type: 'string', default: 'https://r0ze998.github.io' }, prefix: { type: 'string', default: '/wylls/' },
  lang: { type: 'string', default: 'en,ja' }, view: { type: 'string', default: '1440x900,390x844,667x375' }, only: { type: 'string', default: '' }, shots: { type: 'string' },
} });
const ONLY = new Set(opt.only.split(',').filter(Boolean));
const on = k => !ONLY.size || ONLY.has(k);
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

/** A fresh page past the load cover (and, sideways, the upright notice); `join`: joined by clicks, its drawer closed. */
async function open(view, lang, { join = true } = {}) {
  const [vw, vh] = view.split('x').map(Number), phone = vw < 700;
  const ctx = await browser.newContext({ viewport: { width: vw, height: vh }, ...(phone ? { isMobile: true, hasTouch: true, deviceScaleFactor: 2 } : {}), locale: lang === 'ja' ? 'ja-JP' : 'en-US', timezoneId: 'UTC', serviceWorkers: 'block' });
  await ctx.route('**/*', route);
  const page = await ctx.newPage();
  // (A3: every line added to the notices' live region, and every notice's words, from the load on)
  await page.addInitScript(() => {
    globalThis.__said = []; globalThis.__toasts = new Set();
    new MutationObserver(ms => {
      for (const m of ms) for (const n of m.addedNodes) if (m.target?.id === 'feed-say' && n.textContent) __said.push(n.textContent);
      for (const t of document.querySelectorAll('#feed > .toast:not(.leaving) .toast-text')) __toasts.add(t.textContent.replace(/\s+/g, ' ').trim());
    }).observe(document, { childList: true, subtree: true, characterData: true });
  });
  const problems = [];
  page.on('pageerror', e => problems.push(`page error: ${e.message}`));
  page.on('console', m => { if (m.type() === 'error' && !/AudioContext encountered an error/.test(m.text())) problems.push(`console: ${m.text()}`); });
  await page.goto(`${o}${pre}?lang=${lang}`);
  await page.locator('[data-act="pick-faction"]').first().waitFor({ state: 'visible', timeout: 30_000 });
  for (let i = 0; i < 40 && await page.evaluate(() => !!document.getElementById('demo-cover')); i++) await sleep(250);
  for (let i = 0; i < 6 && phone && vw > vh && await page.locator('#demo-upright button').first().isVisible().catch(() => false); i++) { await page.locator('#demo-upright button').first().click({ timeout: 3_000 }).catch(() => {}); await sleep(400); }
  if (join) {
    // (Found and pressed in ONE step in the page, for the cause told at `set` in a5 below: between Playwright's two, on a slow
    //  machine, the drawer was written anew and the press fell on a flag that was no longer there: 7 of 12 times on a page
    //  slowed 12 to 20 times, and once on GitHub. Pressed once: a page that does not hear it stays red, at the next line.)
    await page.waitForFunction(() => { const b = document.querySelector('[data-act="pick-faction"]'); b?.click(); return !!b; }, null, { timeout: 30_000 });
    await page.locator('[data-stable="join-go"]:not([disabled])').first().click({ timeout: 30_000 });
    for (let i = 0; i < 120; i++) { if (await page.evaluate(async () => (await globalThis.__wyllsDemo.world()).goal()?.posted != null)) break; await sleep(250); }
    await sleep(2000);
    for (let i = 0; i < 4 && await page.evaluate(() => document.getElementById('panel')?.dataset.drawer === 'open'); i++) {
      await page.locator('[data-act="drawer-close"]').first().evaluate(e => e.click()).catch(() => {}); await sleep(600);
    }
    await page.evaluate(() => document.activeElement?.blur?.());
  }
  return { ctx, page, problems, phone, vw, vh };
}
const AE = page => page.evaluate(() => {
  const a = document.activeElement;
  return { body: !a || a === document.body, id: a?.id ?? '', act: a?.dataset?.act ?? null, tab: a?.dataset?.tab ?? null, inPanel: !!document.getElementById('panel')?.contains(a),
    text: (a?.innerText || a?.getAttribute?.('aria-label') || a?.tagName || '').replace(/\s+/g, ' ').trim().slice(0, 40) };
});
const say1 = a => (a.body ? 'BODY' : `${a.id ? `#${a.id}` : ''}${a.act ? `[${a.act}${a.tab ? `=${a.tab}` : ''}]` : ''} "${a.text}"`);
/** Tab (real keys) until the focus is on `sel`; how many Tabs (-1: not reached). */
async function tabTo(page, sel, max = 160) {
  for (let i = 0; i < max; i++) { await page.keyboard.press('Tab'); if (await page.evaluate(s => !!document.activeElement?.matches?.(s), sel)) return i + 1; }
  return -1;
}
/**
 * The same for something that comes and goes (a traveler's marker walks off the map). `{n, id}`: reached after n Tabs, the one
 * with that data-id. Not reached,
 * `{n: -1, stayed}`: `stayed` says whether one of those on the map as the walk began was there to its end, which no Tab found.
 */
async function tabToOne(page, sel, max) {
  const look = () => page.evaluate(s => ({ on: document.activeElement?.matches?.(s) ? document.activeElement.dataset.id : null, here: [...document.querySelectorAll(s)].filter(e => e.getClientRects().length && getComputedStyle(e).visibility !== 'hidden').map(e => e.dataset.id) }), sel);
  let stay = (await look()).here;
  for (let i = 0; i < max && stay.length; i++) { await page.keyboard.press('Tab'); const l = await look(); if (l.on) return { n: i + 1, id: l.on }; stay = stay.filter(id => l.here.includes(id)); }
  return { n: -1, stayed: stay.length > 0 };
}
const drawerOpen = page => page.evaluate(() => document.getElementById('panel')?.dataset.drawer === 'open');

/** A4: the drawer's opener gets the focus back. */
async function a4(TAG, page, phone) {
  const tabs = await page.evaluate(() => [...document.querySelectorAll('#tabs [data-act="tab"]')].map(b => b.dataset.tab).filter(t => t !== 'map'));
  const which = tabs.find(t => t === 'territory') ?? tabs[0];
  if (!which) { check(false, `${TAG} A4 the dock shows a tab`); return; }
  const SEL = `#tabs [data-act="tab"][data-tab="${which}"]`;
  const ways = phone ? ['close'] : ['escape', 'close'];
  for (const how of ways) {
    const n = await tabTo(page, SEL);
    await page.keyboard.press('Enter'); await sleep(900);
    const opened = await drawerOpen(page);
    if (how === 'escape') {
      // (from inside the drawer: Tab once, so the Escape is not pressed on the tab itself)
      await page.keyboard.press('Tab'); await sleep(200);
      await page.keyboard.press('Escape');
    } else {
      const c = await tabTo(page, '#panel [data-act="drawer-close"]', 400);
      if (c < 0) { check(false, `${TAG} A4 Tab reached the drawer's "Close"`); continue; }
      await page.keyboard.press('Enter');
    }
    await sleep(900);
    const a = await AE(page), shut = !(await drawerOpen(page));
    check(n > 0 && opened && shut && a.act === 'tab' && a.tab === which, `${TAG} A4 tab "${which}" by Enter (×${n} Tab) → drawer ${opened ? 'open' : 'NOT open'}; ${how === 'escape' ? 'Escape' : '"Close" by Enter'} → ${shut ? 'closed' : 'NOT closed'}, focus on ${say1(a)} (expected the same tab)`);
  }
}

/** A2: the two-colour focus ring on the map's own controls. */
async function a2(TAG, page) {
  const SELS = ['#demo-trav-list', '#demo-rel-btn', '#demo-travelers .demo-trav', '.map-tools button'];
  const lum = ([r, g, b]) => { const f = c => { c /= 255; return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; }; return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b); };
  const ratio = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((m, n) => n - m); return (x + 0.05) / (y + 0.05); };
  const shows = sel => page.evaluate(s => [...document.querySelectorAll(s)].some(e => e.getClientRects().length && getComputedStyle(e).visibility !== 'hidden'), sel);
  for (const sel of SELS) {
    const walker = sel.includes('.demo-trav');
    let n = -1, st = null, tries = 1;
    // (A traveler's marker walks. The one on the map as the walk by Tab begins can leave it before the focus comes round — 20
    //  to 57 Tabs, half a second to a second and a half on a runner —, or in the half second before its ring is read; no Tab
    //  finds one then until the next traveler comes. That is no fault of the ring: the walk begins again with the next one.
    //  A marker that stood there from the first Tab to the last and was not reached is one, and so is one that was reached
    //  and lost the focus where it stood — `stood`: on the map at every frame of that half second. Each ends it at once.)
    for (; ; tries++) {
      // (a traveler's marker stands on the map only while one is on the road in sight: the clock is skipped until one is)
      for (let i = 0; i < 40 && walker && !(await shows(sel)); i++) { await page.evaluate(() => globalThis.__wyllsDemo.skip(12_000)); await sleep(400); }
      if (!(await shows(sel))) break;   // (never there: said below. Gone and none came again: the line of the try before stands, red)
      await page.evaluate(() => document.activeElement?.blur?.());
      const walk = walker ? await tabToOne(page, sel, 300) : { n: await tabTo(page, sel, 300) };
      n = walk.n;
      // (half a second for the controls' own transitions: the ring is read once it has settled)
      st = await page.evaluate(([s, id]) => new Promise(done => {
        const from = performance.now(); let stood = true;
        const look = () => {
          stood &&= [...document.querySelectorAll(s)].some(e => e.dataset.id === id && e.getClientRects().length > 0 && getComputedStyle(e).visibility !== 'hidden');
          if (performance.now() - from < 500) { requestAnimationFrame(look); return; }
          const a = document.activeElement, c = getComputedStyle(a);
          done({ on: a.matches(s), stood, fv: a.matches(':focus-visible'), oc: c.outlineColor, ow: c.outlineWidth, os: c.outlineStyle, bs: c.boxShadow });
        };
        look();
      }), [sel, walk.id ?? null]);
      if (!walker || walk.stayed || (n > 0 && (st.on || st.stood)) || tries === 8) break;
    }
    if (st === null) { say(`  (skip ${sel}: not on screen in this view)`); continue; }
    const rgb = t => (t.match(/\d+(\.\d+)?/g) ?? []).slice(0, 3).map(Number);
    const hc = st.bs.match(/rgba?\([^)]*\)/)?.[0] ?? '', alpha = Number((hc.match(/[\d.]+/g) ?? [])[3] ?? 1);
    const spread = Number(st.bs.match(/0px 0px 0px (\d+)px/)?.[1] ?? 0);
    // (the halo as it shows on white map ground: its colour at its alpha over #fff)
    const halo = rgb(hc).map(c => Math.round(c * alpha + 255 * (1 - alpha))), brass = rgb(st.oc);
    const ok = n > 0 && st.on && st.fv && st.os === 'solid' && parseFloat(st.ow) >= 2 && brass.join() === '240,212,138' && rgb(hc).join() === '8,18,16' && alpha >= 0.8 && spread >= parseFloat(st.ow) + 2 && ratio(brass, halo) >= 3;
    check(ok, `${TAG} A2 ${sel} by Tab (×${n}${tries > 1 ? `, try ${tries}: the marker before it walked off the map` : ''}${walker && n > 0 && !st.on && st.stood ? ', and it lost the focus where it stood' : ''}): ring ${st.ow} ${st.os} ${st.oc}, halo ${st.bs}${brass.length === 3 && halo.length === 3 ? ` (brass vs halo ${ratio(brass, halo).toFixed(1)}:1)` : ''}`);
  }
}

/** A3: the notices' one live region and its text copies. */
async function a3(TAG, page, lang) {
  // (every text the polite region was given, and every notice's words, from the page's load: open()'s init script)
  for (let i = 0; i < 60 && (await page.evaluate(() => __said.length)) < 3; i++) { await page.evaluate(() => globalThis.__wyllsDemo.skip(6_000)); await sleep(500); }
  await sleep(800);
  const r = await page.evaluate(() => {
    const feed = document.getElementById('feed'), out = document.getElementById('feed-say');
    return { feedLive: feed?.getAttribute('aria-live'), statusIn: feed?.querySelectorAll('[role="status"]').length ?? -1, outLive: out?.getAttribute('aria-live'), outHidden: !!out && getComputedStyle(out).clip !== 'auto' && out.getBoundingClientRect().width <= 1,
      said: __said.slice(), toasts: [...__toasts] };
  });
  say(`    said: ${JSON.stringify(r.said).slice(0, 900)}`);
  check(r.feedLive === null && r.statusIn === 0 && r.outLive === 'polite' && r.outHidden, `${TAG} A3 #feed aria-live=${r.feedLive}, role=status inside it ${r.statusIn}; #feed-say aria-live=${r.outLive}, visually hidden ${r.outHidden}`);
  const BTN = lang === 'ja' ? /閉じる|見る|報告/ : /\b(Close|View|Report)\b/;
  // (every copy starts with its kind and ": "; a notice stamped with its turn reads "kind: Turn N. sentence" — a summary has
  //  no stamp of its own, its sentence names the turn)
  //  — the order's own progress ("Sending…", "Done.") is a status line with no kind, said as it is)
  const notices = r.said.filter(t => /(Turn|ターン) \d/.test(t)), kinded = notices.filter(t => /^[^:：]{1,24}: \S/.test(t)), stamped = notices.filter(t => /^[^:：]{1,24}: (Turn|ターン) \d+\. \S/.test(t));
  check(notices.length >= 1 && kinded.length === notices.length && stamped.length >= 1 && !r.said.some(t => BTN.test(t)), `${TAG} A3 ${r.said.length} copies said (${notices.length} notices), ${kinded.length} start "kind: ", ${stamped.length} "kind: Turn N. sentence", button names in none; e.g. "${(stamped[0] ?? r.said[0] ?? '').slice(0, 110)}"`);
  const flat = s => s.replace(/[:.]\s*/g, ' ').replace(/\s+/g, ' ').trim();
  const missing = r.toasts.filter(t => t && !r.said.some(x => flat(x).includes(flat(t))));
  check(r.toasts.length > 0 && missing.length === 0, `${TAG} A3 every notice shown (${r.toasts.length}) was said${missing.length ? ` — not said: ${missing.slice(0, 2).join(' | ')}` : ''}`);
}

/** The sequential-focus starting point at the very top of the document (as a page just loaded): a throw-away focusable
 *  first child of <body> takes the focus and leaves; the next Tab goes to the first focusable thing of the page. */
const fromTop = page => page.evaluate(() => { const x = document.createElement('span'); x.tabIndex = -1; document.body.prepend(x); x.focus(); x.remove(); });
/** S54: the skip links. */
async function s54(TAG, page, lang, vw, vh) {
  const WANT = lang === 'ja' ? ['目標のカードへ移る', '村のタブへ移る'] : ['Skip to the goal card', 'Skip to the village tabs'];
  const top = async () => { await page.evaluate(() => { document.activeElement?.blur?.(); window.getSelection?.()?.removeAllRanges?.(); }); await page.mouse.click(Math.round(vw / 2), Math.round(vh / 2)).catch(() => {}); await page.evaluate(() => { document.activeElement?.blur?.(); document.body.focus(); }); };
  const box = sel => page.evaluate(s => { const e = document.querySelector(s); if (!e) return null; const r = e.getBoundingClientRect(); return { x: r.left, y: r.top, b: r.bottom, w: r.width }; }, sel);
  const before = await box('#demo-skip [data-skip="goal"]');
  // (from the top: Tab once and twice)
  await page.goto(page.url()); // (a clean start of the Tab order: the page reloaded — the saved world comes back joined)
  for (let i = 0; i < 40 && await page.evaluate(() => !!document.getElementById('demo-cover')); i++) await sleep(250);
  for (let i = 0; i < 6 && vw < 700 && vw > vh && await page.locator('#demo-upright button').first().isVisible().catch(() => false); i++) { await page.locator('#demo-upright button').first().click({ timeout: 3_000 }).catch(() => {}); await sleep(400); }
  for (let i = 0; i < 30 && !(await page.evaluate(() => [...document.querySelectorAll('#demo-skip a')].every(a => !a.hidden))); i++) await sleep(300);
  for (let i = 0; i < 4 && await page.evaluate(() => document.getElementById('panel')?.dataset.drawer === 'open'); i++) { await page.locator('[data-act="drawer-close"]').first().evaluate(e => e.click()).catch(() => {}); await sleep(500); }
  await fromTop(page);
  const seen = [];
  for (let k = 0; k < 2; k++) {
    // (The link slides in, demo/src/skiplinks.mjs: 120 ms by its own words. On a slow machine the frames of that slide can
    //  come after the 250 ms: then its end is waited for, 5 s at the most. A link whose own words are longer than 250 ms, or
    //  that nothing is moving, is judged where it stands, as ever.)
    await page.keyboard.press('Tab'); await sleep(250);
    seen.push(await page.evaluate(async () => {
      const a = document.activeElement, slides = a.getAnimations();
      if (slides.every(m => m.effect.getComputedTiming().endTime <= 250)) await Promise.race([Promise.allSettled(slides.map(m => m.finished)), new Promise(ok => setTimeout(ok, 5_000))]);
      const r = a.getBoundingClientRect(); return { skip: a.dataset?.skip ?? null, text: (a.textContent || a.tagName).trim().slice(0, 40), inView: r.top >= 0 && r.bottom <= innerHeight && r.left >= 0 && r.width > 0 };
    }));
  }
  check(seen[0]?.skip === 'goal' && seen[0].text === WANT[0] && seen[0].inView && seen[1]?.skip === 'tabs' && seen[1].text === WANT[1] && seen[1].inView && (!before || before.b <= 0),
    `${TAG} S54 Tab 1 → "${seen[0]?.text}", Tab 2 → "${seen[1]?.text}" (each in sight when focused: ${seen.map(s => s.inView).join('/')}); unfocused it stood off screen (bottom ${before ? Math.round(before.b) : 'none'})`);
  // Enter on the goal link
  await fromTop(page);
  await page.keyboard.press('Tab'); await page.keyboard.press('Enter'); await sleep(400);
  const g = await page.evaluate(() => document.activeElement?.id ?? '');
  await page.keyboard.press('Tab'); await sleep(200);
  const g2 = await page.evaluate(() => !!document.getElementById('demo-goal')?.contains(document.activeElement) && document.activeElement?.id !== 'demo-goal');
  check(g === 'demo-goal' && g2, `${TAG} S54 Enter on "${WANT[0]}" → focus #${g || 'BODY'}; the next Tab inside the card ${g2}`);
  // Enter on the tabs link
  await fromTop(page);
  await page.keyboard.press('Tab'); await page.keyboard.press('Tab'); await page.keyboard.press('Enter'); await sleep(400);
  const t = await AE(page);
  check(t.act === 'tab' && t.tab === 'holding', `${TAG} S54 Enter on "${WANT[1]}" → focus on ${say1(t)} (expected the Village tab)`);
}

/** A5: the in-game motion setting stills the CSS animations. */
async function a5(TAG, page) {
  const running = () => page.evaluate(() => document.getAnimations().filter(a => a.playState === 'running' && (a instanceof CSSAnimation || a instanceof CSSTransition)).map(a => `${a.effect?.target?.id || a.effect?.target?.className?.baseVal || a.effect?.target?.className || '?'}:${a.animationName ?? a.transitionProperty}`));
  // (something that loops must be running first: the demo's own looping animations — the visiting traveler's bob, the
  //  dial — come and go; the clock is skipped until one runs)
  let before = await running();
  for (let i = 0; i < 60 && !before.length; i++) { await page.evaluate(() => globalThis.__wyllsDemo.skip(3_000)); await sleep(300); before = await running(); }
  // (The key is found and pressed in ONE step in the page. Playwright's own `locator.evaluate` is two: the element, then the
  //  press on it — and the drawer, which is written anew as the world goes on, can put a new key in its place between them:
  //  the press then falls on a key that is no longer on the page, and the setting stays as it was. A person's press is not
  //  lost so: from its first touch to its release, for two seconds, the drawer waits with its writing, app.mjs `drawerPress`.)
  const set = async v => {
    for (let i = 0; i < 3 && !(await page.locator(`[data-act="fx-level"][data-v="${v}"]`).count()); i++) { await page.locator('#tabs [data-act="tab"][data-tab="more"]').evaluate(e => e.click()).catch(() => {}); await sleep(700); }
    await page.waitForFunction(v => { const b = document.querySelector(`[data-act="fx-level"][data-v="${v}"]`); b?.click(); return !!b; }, v, { timeout: 30_000 });
    await sleep(500);
    await page.evaluate(() => globalThis.__wyllsDemo.skip(3_000)); await sleep(800);
  };
  for (const v of ['off', 'reduced']) {
    await set(v);
    const now = await running(), cls = await page.evaluate(() => document.documentElement.classList.contains('motion-calm'));
    check(before.length > 0 && now.length === 0 && cls, `${TAG} A5 Motion "${v}": running CSS animations ${before.length} → ${now.length}${now.length ? ` (${[...new Set(now)].slice(0, 4).join(' ')})` : ''}; <html class="motion-calm"> ${cls}`);
  }
  await set('full');
  const cls = await page.evaluate(() => document.documentElement.classList.contains('motion-calm'));
  check(!cls, `${TAG} A5 Motion "full" again: the class is gone`);
  for (let i = 0; i < 4 && await page.evaluate(() => document.getElementById('panel')?.dataset.drawer === 'open'); i++) { await page.locator('[data-act="drawer-close"]').first().evaluate(e => e.click()).catch(() => {}); await sleep(500); }
}

/** R56: after the result screen, the card's result button. */
async function r56(TAG, page, lang, vh) {
  for (let i = 0; i < 900 && !(await page.evaluate(() => !!document.getElementById('demo-result'))); i++) { await page.evaluate(() => globalThis.__wyllsDemo.skip(12_000)); await sleep(100); }
  if (!(await page.evaluate(() => !!document.getElementById('demo-result')))) { check(false, `${TAG} R56 the world ended (#demo-result)`); return; }
  // (verify-pr475: a goal card the player had scrolled — Tab through its rows, or the wheel — keeps its scrollTop under the
  //  result screen; the result button in its header must still come into sight when it takes the focus)
  await page.evaluate(() => { const g = document.getElementById('demo-goal'); if (g) g.scrollTop = g.scrollHeight; });
  // (fix-rwp, owner Q-RWP-1 (a): the screen takes no key in its first RESULT_GRACE_MS (1.2 s) — a player has read it by then)
  await sleep(1_500);
  const how = lang === 'ja' ? 'Enter on "Keep looking"' : 'Escape';
  if (lang === 'ja') { await tabTo(page, '#demo-result [data-dr="look"]', 4); await page.keyboard.press('Enter'); } else await page.keyboard.press('Escape');
  await sleep(600);
  const r = await page.evaluate(() => {
    const a = document.activeElement, box = a?.getBoundingClientRect?.();
    return { gone: !document.getElementById('demo-result'), again: !!a?.matches?.('#demo-goal header .dg-again'), text: (a?.innerText || a?.tagName || '').trim(), top: box?.top ?? -1, bottom: box?.bottom ?? -1 };
  });
  check(r.gone && r.again && r.top >= 0 && r.bottom <= vh, `${TAG} R56 ${how} closes the result screen (${r.gone}) → focus on "${r.text}" (expected the card's result button), in sight ${Math.round(r.top)}–${Math.round(r.bottom)} of ${vh}`);
  await page.keyboard.press('Tab'); await sleep(200);
  const t = await AE(page);
  check(!t.body, `${TAG} R56 the next Tab → ${say1(t)} (not <body>)`);
}

for (const view of opt.view.split(',')) for (const lang of opt.lang.split(',')) {
  const TAG = `${lang}-${view}`;
  say(`\n== ${TAG}`);
  const { ctx, page, problems, phone } = await open(view, lang);
  try {
    if (on('a4')) await a4(TAG, page, phone);
    if (on('a2')) await a2(TAG, page);
    if (on('a3')) await a3(TAG, page, lang);
    if (on('s54')) await s54(TAG, page, lang, ...view.split('x').map(Number));
    if (on('a5')) await a5(TAG, page);
    if (on('r56')) await r56(TAG, page, lang, Number(view.split('x')[1]));
    if (opt.shots) await page.screenshot({ path: `${opt.shots}/${TAG}-end.png` }).catch(() => {});
    check(problems.length === 0, `${TAG}: no page error${problems.length ? ` (${problems.slice(0, 3).join(' | ')})` : ''}`);
  } catch (e) {
    check(false, `${TAG}: run error ${e.message}`);
  }
  await ctx.close();
}
await browser.close();
check(offsite.length === 0, `no request off the host${offsite.length ? ` (${offsite.slice(0, 3).join(' ')})` : ''}`);
say(fails.length ? `\n${fails.length} FAILED` : '\nall passed');
process.exit(fails.length ? 1 : 0);
