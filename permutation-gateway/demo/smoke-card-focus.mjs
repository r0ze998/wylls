#!/usr/bin/env node
// fix-loop54-kb (reports/loop-play54.md §BREAK-1): the goal card's controls by KEYBOARD at a person's pace. The card is
// written anew whenever a word in it changes (about every 1.5 s); a button reached by Tab lost the focus to <body> within
// 1–2 s, and an Enter after reading it did nothing (LP54: votes landed 3/4 at 0.3 s, 2/4 at 1 s, 1/4 at 2 s, 0/4 at 3 s).
// Headless Chromium (muted) on the REAL Pages host name (dist/ routed in the browser as smoke-diplomacy.mjs: no socket,
// every other request refused and counted). Joining is a click (not what is judged); every judged press is a real key.
//
//   node smoke-card-focus.mjs [--dir dist] [--view 1440x900,390x844] [--lang en,ja] [--waits 300,1000,2000,3000,5000] [--per 2] [--shots DIR]
//
//   F1  the card IS re-written while the player waits (a MutationObserver counts write batches anywhere in #demo-goal —
//       childList, text or attributes: with the focus on a control the card is patched in place, fix-460): a wait
//       with no write proves nothing, so the waits of 3 s or more of each view together must see at least one per press
//       (a quiet 2 s can pass without a changed word; the writes come with the turn's tick and the race line)
//   F2  Tab to a "Vote …" / "Abstain" button, wait W ms, Enter → the vote order lands (orders grow) — every press, every W;
//       and at Enter the focus is still on a connected vote button for the same nation
//   F3  "Show/Fold" focused by Tab, 5 s with no key: the focus is on the (new) Fold button
//   F4  a Contribute / caravan press by Enter (when the card offers one): after the order the focus is on that control
//       again or on the card while it is disabled — never on <body> (LP21 KB-2 on the card)
//   F5  the mouse as before: a click on a vote button lands (orders grow), the click shows no keyboard focus ring
//       (:focus-visible false on what has the focus)
//   F6  no page error, no request off the host
//   F7  (fix-460, verify-pr460 HOLD) no focus event while the player rests on a button: the focused control stays the SAME
//       node across the writes (cardMorph), so a screen reader has nothing to announce again — focusin events counted
//       during every wait (F2) and the 5 s Fold rest (F3) must be 0, and the node at Enter is the node Tab reached
import { chromium } from 'playwright-core';
import { muted } from '../../scripts/browser/muted.mjs';
import { parseArgs } from 'node:util';
import { readFile, stat } from 'node:fs/promises';
import { extname, join, normalize, resolve, sep } from 'node:path';
import { TYPES } from './serve.mjs';

const { values: opt } = parseArgs({ options: {
  dir: { type: 'string', default: new URL('dist', import.meta.url).pathname }, origin: { type: 'string', default: 'https://r0ze998.github.io' }, prefix: { type: 'string', default: '/wylls/' },
  lang: { type: 'string', default: 'en,ja' }, view: { type: 'string', default: '1440x900,390x844' }, waits: { type: 'string', default: '300,1000,2000,3000,5000' },
  per: { type: 'string', default: '2' }, shots: { type: 'string' }, nation: { type: 'string', default: '0' },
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
const WAITS = opt.waits.split(',').map(Number), PER = Number(opt.per);
const browser = await chromium.launch(muted({ headless: true }));
const tally = {};

for (const view of opt.view.split(',')) for (const lang of opt.lang.split(',')) {
  const [vw, vh] = view.split('x').map(Number), phone = vw < 700;
  const TAG = `${lang}-${view}`;
  say(`\n== ${TAG}`);
  const ctx = await browser.newContext({ viewport: { width: vw, height: vh }, ...(phone ? { isMobile: true, hasTouch: true, deviceScaleFactor: 2 } : {}), locale: lang === 'ja' ? 'ja-JP' : 'en-US', timezoneId: 'UTC', serviceWorkers: 'block' });
  await ctx.route('**/*', route);
  const page = await ctx.newPage();
  const problems = [];
  page.on('pageerror', e => problems.push(`page error: ${e.message}`));
  page.on('console', m => { if (m.type() === 'error' && !/AudioContext encountered an error/.test(m.text())) problems.push(`console: ${m.text()}`); });
  const shot = async name => { if (opt.shots) await page.screenshot({ path: `${opt.shots}/${TAG}-${name}.png` }).catch(() => {}); };
  const orders = () => page.evaluate(async () => (await globalThis.__wyllsDemo.world()).orders.length);
  const lastOrder = () => page.evaluate(async () => { const x = (await globalThis.__wyllsDemo.world()).orders.at(-1); return x ? `${x.name}${x.ok ? '' : ` REFUSED ${x.code}`}` : null; });
  const AE = () => page.evaluate(() => {
    const a = document.activeElement, card = document.getElementById('demo-goal');
    return { body: !a || a === document.body, card: a === card, inCard: !!card && card.contains(a) && a !== card, dg: a?.dataset?.dg ?? null, n: a?.dataset?.n ?? null, conn: !!a?.isConnected,
      fv: !!a?.matches?.(':focus-visible'), text: (a?.innerText || a?.getAttribute?.('aria-label') || a?.tagName || '').replace(/\s+/g, ' ').trim().slice(0, 40) };
  });
  const writes = () => page.evaluate(() => globalThis.__cardWrites ?? 0);
  const focusins = () => page.evaluate(() => globalThis.__focusins ?? 0);
  /** Mark the focused node; later: is the focus still on that very node (not a copy put in its place)? */
  const markFocus = () => page.evaluate(() => { globalThis.__marked = document.activeElement; });
  const sameNode = () => page.evaluate(() => document.activeElement === globalThis.__marked);
  let parkedFocusins = 0, parkedMs = 0, sameAtEnter = 0, pressesN = 0;
  /** Tab (real keys) until the focus is on a card control matching `sel`; how many Tabs (-1: not reached). */
  const tabTo = async (sel, max = 260) => {
    for (let i = 0; i < max; i++) {
      await page.keyboard.press('Tab');
      if (await page.evaluate(s => !!document.activeElement?.matches?.(s), sel)) return i + 1;
    }
    return -1;
  };
  try {
    await page.goto(`${o}${pre}?lang=${lang}`);
    await page.locator('[data-act="pick-faction"]').first().waitFor({ state: 'visible', timeout: 30_000 });
    for (let i = 0; i < 40 && await page.evaluate(() => !!document.getElementById('demo-cover')); i++) await sleep(250);
    for (let i = 0; i < 6 && phone && vw > vh && await page.locator('#demo-upright button').first().isVisible().catch(() => false); i++) { await page.locator('#demo-upright button').first().click({ timeout: 3_000 }).catch(() => {}); await sleep(400); }
    // (the join is not what is judged: a DOM click — at 667x375 the bottom sheet covers the banner's centre, verify-pr460.
    //  The flag is found and pressed in ONE step in the page, as in smoke-recs-a11y.mjs: between Playwright's two the drawer was
    //  written anew, the press fell on a flag that was no longer there, and "join-go" never came (once on GitHub, 2026-12-31).
    //  No flag chosen 5 s later: once more, and the log says so. That ONE press is heard is judged in smoke-recs-a11y.mjs.)
    const flag = () => page.waitForFunction(n => { const b = document.querySelectorAll('[data-act="pick-faction"]')[n]; b?.click(); return !!b; }, Number(opt.nation), { timeout: 30_000 });
    await flag();
    if (!await page.locator('[data-act="pick-faction"][aria-pressed="true"]').first().waitFor({ state: 'attached', timeout: 5_000 }).then(() => true, () => false)) { say(`  --   ${TAG}: no flag chosen 5 s after the press: pressed once more (not judged)`); await flag(); }
    await page.locator('[data-stable="join-go"]:not([disabled])').first().click({ timeout: 30_000 });
    for (let i = 0; i < 120; i++) { if (await page.evaluate(async () => (await globalThis.__wyllsDemo.world()).goal()?.posted != null)) break; await sleep(250); }
    await sleep(2500);
    // the drawer the join opens: closed (a click: not what is judged), the card shown
    for (let i = 0; i < 4 && await page.evaluate(() => document.getElementById('panel')?.dataset.drawer === 'open' || document.body.dataset.drawer === 'open'); i++) {
      await page.locator('[data-act="drawer-close"]').first().click({ timeout: 2_000 }).catch(() => {}); await sleep(600);
    }
    // (looked at and pressed in one step, for the cause told at the flag: the card, too, is written anew all the while)
    if (await page.evaluate(() => { const card = document.getElementById('demo-goal'), folded = !!card?.classList.contains('folded'); if (folded) card.querySelector('[data-dg="fold"]').click(); return folded; })) await sleep(400);
    // (the focus off the fold button. Not by a press at the window's top edge, as before: the map lies there, the press
    //  chose a tile, and on a phone the sheet it opened folds the card, so no Tab reached a vote)
    await page.evaluate(() => { document.activeElement?.blur?.(); globalThis.__cardWrites = 0; new MutationObserver(() => { globalThis.__cardWrites++; }).observe(document.getElementById('demo-goal'), { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ['class', 'disabled', 'aria-pressed', 'data-amount', 'data-load', 'hidden'] }); globalThis.__focusins = 0; document.addEventListener('focusin', () => { globalThis.__focusins++; }, true); });
    await shot('01-joined');
    // F1/F2: the votes at a person's pace
    const VOTE = '#demo-goal [data-dg="vote"]';
    if (!(await page.locator(VOTE).count())) { check(false, `${TAG}: the card shows vote buttons`); continue; }
    for (const W of WAITS) for (let k = 0; k < PER; k++) {
      const tabs = await tabTo(VOTE);
      if (tabs < 0) { check(false, `${TAG} W=${W}: Tab reached a vote button`); continue; }
      const at = await AE(), o0 = await orders(), w0 = await writes();
      if (k === 0 && W === WAITS[0]) await shot('02-vote-focused');
      await markFocus(); const fi0 = await focusins();
      await sleep(W);
      const before = await AE(), w1 = await writes(), fi1 = await focusins(), same = await sameNode();
      parkedFocusins += fi1 - fi0; parkedMs += W; pressesN++; if (same) sameAtEnter++;
      await page.keyboard.press('Enter');
      let o1 = o0;
      for (let i = 0; i < 30 && o1 <= o0; i++) { await sleep(100); o1 = await orders(); }
      const sent = o1 > o0, kept = before.inCard && before.dg === 'vote' && before.n === at.n && before.conn;
      (tally[`${TAG} ${W}`] ??= [0, 0, 0]); tally[`${TAG} ${W}`][1]++; if (sent) tally[`${TAG} ${W}`][0]++; tally[`${TAG} ${W}`][2] += w1 - w0;
      check(sent && kept, `${TAG} W=${W}ms #${k + 1}: Tab×${tabs} → "${at.text}", ${w1 - w0} card writes in the wait, focus at Enter "${before.body ? 'BODY' : before.text}" → ${sent ? `SENT (${await lastOrder()})` : 'nothing'}`);
      await sleep(1200);
    }
    const longW = Object.entries(tally).filter(([k]) => k.startsWith(`${TAG} `) && Number(k.split(' ')[1]) >= 3000);
    const longN = longW.reduce((a, [, v]) => a + v[1], 0), longWrites = longW.reduce((a, [, v]) => a + v[2], 0);
    check(longN === 0 || longWrites >= longN, `${TAG}: the card was re-written during the long waits (${longWrites} writes over ${longN} waits of 3 s or more)`);
    check(parkedFocusins === 0 && sameAtEnter === pressesN, `${TAG}: F7 parked on vote buttons ${(parkedMs / 1000).toFixed(1)} s: ${parkedFocusins} focus events (${(parkedFocusins * 60000 / Math.max(1, parkedMs)).toFixed(1)}/min); the node at Enter was the node Tab reached ${sameAtEnter}/${pressesN}`);
    const after = await AE();
    check(!after.body, `${TAG}: after the last vote the focus is not on <body> ("${after.card ? 'the card' : after.text}")`);
    // F3: Fold with no key for 5 s
    const ft = await tabTo('#demo-goal [data-dg="fold"]');
    await markFocus();
    const fw0 = await writes(), ffi0 = await focusins(); await sleep(5000);
    const fa = await AE(), ffi = (await focusins()) - ffi0, fsame = await sameNode();
    parkedFocusins += ffi; parkedMs += 5000;
    check(ffi === 0 && fsame, `${TAG}: F7 the 5 s Fold rest: ${ffi} focus events, the same node ${fsame}`);
    check(ft > 0 && fa.dg === 'fold' && fa.conn && (await writes()) > fw0, `${TAG}: "Show/Fold" by Tab×${ft}, 5 s with no key (${(await writes()) - fw0} writes): focus "${fa.body ? 'BODY' : fa.text}"`);
    // F4: Contribute / caravan by Enter, when offered
    for (const [what, sel] of [['Contribute', '#demo-goal [data-dg="sci"]:not([disabled])'], ['caravan', '#demo-goal [data-dg="eco"]:not([disabled])']]) {
      if (!(await page.locator(sel).count())) { say(`  --   ${TAG}: no ${what} button offered now (not judged)`); continue; }
      const t = await tabTo(sel);
      const o0 = await orders();
      await sleep(1000);
      await page.keyboard.press('Enter');
      await sleep(2500);
      const a = await AE(), o1 = await orders();
      check(t > 0 && o1 > o0 && !a.body && (a.card || a.inCard), `${TAG}: ${what} by Tab×${t} + 1 s + Enter → ${o1 > o0 ? `sent (${await lastOrder()})` : 'NOT sent'}; 2.5 s later focus "${a.body ? 'BODY' : a.card ? 'the card' : a.text}"`);
    }
    // F4b: a "While you wait" outlook press (hud/waitpanel.mjs data-dg-act — app.mjs waitFocusSel keeps its focus), when shown
    {
      const sel = '.waitp [data-dg-act]';
      const shown = await page.evaluate(s => [...document.querySelectorAll(s)].some(b => !b.disabled && b.getClientRects().length), sel);
      if (!shown) say(`  --   ${TAG}: no outlook press shown now (not judged)`);
      else {
        const t = await tabTo(`${sel}:not([disabled])`, 320);
        const o0 = await orders();
        await sleep(3000);
        const a = await page.evaluate(s => !!document.activeElement?.matches?.(s), sel);
        await page.keyboard.press('Enter');
        let o1 = o0;
        for (let i = 0; i < 30 && o1 <= o0; i++) { await sleep(100); o1 = await orders(); }
        check(t > 0 && a && o1 > o0, `${TAG}: outlook press by Tab×${t}, 3 s, focus kept ${a}, Enter → ${o1 > o0 ? `sent (${await lastOrder()})` : 'NOT sent'}`);
        await sleep(1500);
      }
    }
    // F5: the mouse as before
    let mouseOk = 0, ring = 0;
    for (let k = 0; k < 3; k++) {
      const b = page.locator(VOTE).nth(k % 2);
      const o0 = await orders();
      await b.click({ timeout: 3_000 }).catch(() => {});
      let o1 = o0;
      for (let i = 0; i < 30 && o1 <= o0; i++) { await sleep(100); o1 = await orders(); }
      if (o1 > o0) mouseOk++;
      await sleep(1800);
      const a = await AE();
      if (a.fv) ring++;
      await sleep(600);
    }
    check(mouseOk === 3 && ring === 0, `${TAG}: mouse clicks on vote buttons land ${mouseOk}/3; keyboard focus ring shown after a click ${ring}/3`);
    await shot('03-end');
    check(problems.length === 0, `${TAG}: no page error${problems.length ? ` (${problems.slice(0, 3).join(' | ')})` : ''}`);
  } catch (e) {
    check(false, `${TAG}: run error ${e.message}`);
  }
  await ctx.close();
}
await browser.close();
check(offsite.length === 0, `no request off the host${offsite.length ? ` (${offsite.slice(0, 3).join(' ')})` : ''}`);
say('\nvotes landed (sent/pressed, card writes during the waits):');
for (const [k, [s, n, w]] of Object.entries(tally)) say(`  ${k} ms: ${s}/${n}  (writes ${w})`);
say(fails.length ? `\n${fails.length} FAILED` : '\nall passed');
process.exit(fails.length ? 1 : 0);
