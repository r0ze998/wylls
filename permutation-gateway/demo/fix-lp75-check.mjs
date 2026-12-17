#!/usr/bin/env node
// fix-lp75 — loop-play75's four defects, in the browser: headless Chromium (muted) on the REAL Pages host name, dist/
// routed in the browser (no socket; every other request refused and counted; only GET). Real clicks / taps on the page.
//
//   node fix-lp75-check.mjs [--dir dist] [--runs en-1440x900-click-1,...] [--shots DIR]
//   (a run is lang-WxH-input-nation; input click | tap)
//
//   F1 (wide screens, Q-LP75-1 ★a) the bar's Build opens the fan round the village: the camera pans first (zoom kept);
//      no fan card over the goal card, the "While you wait" panel, the drawer or the top bar — or, with no room for the
//      arc, the card above the bar (as before)
//   F2 (wide screens, Q-LP75-2 ★a: the behaviour PLAY-DEMO §6 now describes) a fan card → the tile pick → Esc: the fan is
//      back and the Travelers / Relations tags stay aside; Esc again closes the fan and the tags come back
//   D3 (Q-LP75-3 ★a, then owner Q-MT-1 with #503's 88 px phone face) the dial's "≈N s real" line: not drawn on a phone held
//      sideways, drawn on an upright phone and a wide screen, clear of the bell; the screen reader text keeps the real length
//      everywhere
//   D4 (Q-LP75-4 ★a) once the game has a result, the dial stands at the result's turn with "Game Over" / 「ゲーム終了」 and
//      stays there over the next turns; the ring calm and full. (The result is made by wrapping the world's goal record
//      in the page — goal().result set at the current turn — so no 15-minute game is needed; the dial, the goal card and
//      the result screen are the real ones.)
// Always: no request off the host, no non-GET, no page error.
import { chromium } from 'playwright-core';
import { muted } from '../../scripts/browser/muted.mjs';
import { parseArgs } from 'node:util';
import { mkdirSync } from 'node:fs';
import { readFile, stat } from 'node:fs/promises';
import { extname, join, normalize, resolve, sep } from 'node:path';
import { TYPES } from './serve.mjs';

const { values: opt } = parseArgs({ options: {
  dir: { type: 'string', default: new URL('dist', import.meta.url).pathname }, origin: { type: 'string', default: 'https://r0ze998.github.io' }, prefix: { type: 'string', default: '/wylls/' },
  runs: { type: 'string', default: 'en-1440x900-click-1,ja-1440x900-click-1,en-390x844-tap-1,ja-390x844-tap-1,en-667x375-tap-1,ja-667x375-tap-1' }, shots: { type: 'string' },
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

for (const run of opt.runs.split(',')) {
  const [lang, view, input, nation = '1'] = run.split('-');
  const [vw, vh] = view.split('x').map(Number), phone = vw < 760;
  const TAG = run;
  say(`\n== ${TAG}`);
  const ctx = await browser.newContext({ viewport: { width: vw, height: vh }, ...(phone ? { isMobile: true, hasTouch: true, deviceScaleFactor: 2 } : {}), locale: lang === 'ja' ? 'ja-JP' : 'en-US', timezoneId: 'UTC', serviceWorkers: 'block' });
  await ctx.route('**/*', route);
  const page = await ctx.newPage();
  const problems = [];
  page.on('pageerror', e => problems.push(`page error: ${e.message}`));
  page.on('console', m => { if (m.type() === 'error' && !/AudioContext encountered an error/.test(m.text())) problems.push(`console: ${m.text()}`); });
  const shot = async (name, clip) => { if (opt.shots) await page.screenshot({ path: `${opt.shots}/${TAG}-${name}.png`, ...(clip ? { clip } : {}) }).catch(() => {}); };
  const press = async loc => {
    await loc.scrollIntoViewIfNeeded().catch(() => {});
    const b = await loc.boundingBox();
    if (!b) throw new Error('no box');
    const x = b.x + b.width / 2, y = b.y + b.height / 2;
    if (input === 'tap') await page.touchscreen.tap(x, y); else await page.mouse.click(x, y);
  };
  const tags = () => page.evaluate(() => Object.fromEntries(['demo-trav-list', 'demo-rel-btn'].map(id => { const e = document.getElementById(id); return [id, !!e && !e.hidden && e.getClientRects().length > 0 && e.classList.contains('placed') && getComputedStyle(e).visibility !== 'hidden']; })));
  const tagsSay = t => `Travelers ${t['demo-trav-list'] ? 'shown' : 'hidden'}, Relations ${t['demo-rel-btn'] ? 'shown' : 'hidden'}`;
  const pop = () => page.evaluate(() => { const p = document.getElementById('hand-pop'); return { hidden: !p || p.hidden, pop: p?.dataset.pop ?? '', mode: p?.dataset.mode ?? '', pick: document.getElementById('frontier-map')?.dataset.pick ?? null }; });
  const cam = () => page.evaluate(() => { const v = globalThis.__wyllsMap?.cam?.view ?? null; return v ? { x: v.x, y: v.y, zoom: v.zoom } : null; });
  const dial = () => page.evaluate(() => {
    const chip = document.getElementById('bell-chip'), real = chip?.querySelector('.dial-real'), pill = document.getElementById('bell-pill');
    const top = pill?.querySelector('.dial-top')?.getBoundingClientRect(), rr = real?.getBoundingClientRect();
    return { text: chip?.textContent ?? '', num: chip?.querySelector('.dial-num')?.textContent ?? '', left: chip?.querySelector('.dial-left')?.textContent ?? '', words: [...(chip?.querySelectorAll('.dial-word:not(.dial-real)') ?? [])].map(e => e.textContent),
      real: real ? { text: real.textContent, display: getComputedStyle(real).display, bottom: rr.bottom, height: rr.height } : null, btnTop: top?.top ?? null,
      urgency: pill?.dataset.urgency ?? null, f: document.getElementById('bell-fill')?.style.getPropertyValue('--f') ?? null, box: pill ? (r => ({ x: Math.max(0, r.left - 40), y: 0, width: Math.min(innerWidth, r.width + 80), height: r.bottom + 30 }))(pill.getBoundingClientRect()) : null };
  });
  try {
    await page.goto(`${o}${pre}?lang=${lang}`);
    await page.locator('[data-act="pick-faction"]').first().waitFor({ state: 'visible', timeout: 30_000 });
    for (let i = 0; i < 40 && await page.evaluate(() => !!document.getElementById('demo-cover')); i++) await sleep(250);
    for (let i = 0; i < 6 && phone && vw > vh && await page.locator('#demo-upright button').first().isVisible().catch(() => false); i++) { await page.locator('#demo-upright button').first().click({ timeout: 3_000 }).catch(() => {}); await sleep(400); }
    await page.locator('[data-act="pick-faction"]').nth(Number(nation)).evaluate(e => e.click());
    await page.locator('[data-stable="join-go"]:not([disabled])').first().click({ timeout: 30_000 });
    for (let i = 0; i < 120; i++) { if (await page.evaluate(async () => (await globalThis.__wyllsDemo.world()).goal()?.posted != null)) break; await sleep(250); }
    await sleep(2500);

    // ------------------------------------------------------------ D3
    const d3 = await dial();
    const sr = lang === 'en' ? /in real time\)/ : /（実時間で/;
    check(sr.test(d3.text), `${TAG} D3: the screen reader text keeps the real length ("${d3.text}")`);
    // (lane-d-catchup, owner Q-MT-1: an upright phone draws it on its 88 px face; only a phone held sideways leaves it off, Q-TP2-1 (b))
    if (phone && vw > vh) check(!!d3.real && d3.real.display === 'none' && d3.real.height === 0, `${TAG} D3: the "≈N s real" line is not drawn on a sideways phone (${JSON.stringify(d3.real)})`);
    else if (phone) check(!!d3.real && d3.real.display !== 'none' && d3.real.height > 0 && (d3.btnTop === null || d3.real.bottom <= d3.btnTop + 1), `${TAG} D3: upright phone: the line is drawn, clear of the bell (${JSON.stringify(d3.real)}, bell top ${d3.btnTop})`);
    else check(!!d3.real && d3.real.display !== 'none' && d3.real.height > 0 && (d3.btnTop === null || d3.real.bottom <= d3.btnTop + 1), `${TAG} D3: wide screen: the line is drawn, clear of the bell (${JSON.stringify(d3.real)}, bell top ${d3.btnTop})`);
    if (d3.box) await shot('d3-dial', d3.box);

    // ------------------------------------------------------------ F1 / F2 (wide screens)
    if (!phone) {
      for (let k = 0; k < 4; k++) {
        if (await page.locator('#hand [data-act="hand-pop"][data-pop="build"]').first().isVisible().catch(() => false)) break;
        await page.evaluate(() => document.querySelectorAll('[data-act="feed-dismiss"]').forEach(b => b.click()));
        const tab = page.locator('#tabs [data-tab="holding"]').first();
        if (await tab.isVisible().catch(() => false)) await press(tab); else await page.evaluate(() => document.querySelector('[data-tab="holding"]')?.click());
        await sleep(1200);
      }
      const goalBox = await page.evaluate(() => { const g = document.getElementById('demo-goal'); const r = g && !g.hidden && g.getClientRects().length ? g.getBoundingClientRect() : null; return r ? { l: r.left, t: r.top, r: r.right, b: r.bottom } : null; });
      const c0 = await cam();
      await press(page.locator('#hand [data-act="hand-pop"][data-pop="build"]').first());
      await sleep(1600);
      const p1 = await pop(), c1 = await cam();
      check(p1.pop === 'build' && !p1.hidden, `${TAG} F1: the bar's Build opened the build ${p1.mode} (${JSON.stringify(p1)})`);
      check(!!c0 && !!c1 && Math.abs(c0.zoom - c1.zoom) < 1e-9, `${TAG} F1: zoom kept (${c0?.zoom} → ${c1?.zoom}); camera moved ${c0 && c1 ? Math.round(Math.hypot(c1.x - c0.x, c1.y - c0.y)) : '?'} world px`);
      const over = await page.evaluate(() => {
        const box = r => ({ l: r.left, t: r.top, r: r.right, b: r.bottom });
        const shown = e => !!e && !e.hidden && e.getClientRects().length > 0 && getComputedStyle(e).visibility !== 'hidden' && getComputedStyle(e).display !== 'none';
        const pieces = [['goal card', '#demo-goal'], ['wait panel', '#rail .waitp'], ['to-do', '#rail .todo-list'], ['plate', '#rail .plate'], ['drawer', '#panel[data-drawer="open"]'], ['top bar', '#topbar'], ['dial', '#bell-pill'], ['bar', '#hand']]
          .flatMap(([n, s]) => [...document.querySelectorAll(s)].filter(shown).map(e => [n, box(e.getBoundingClientRect())]));
        const toks = [...document.querySelectorAll('#hand-pop[data-mode="fan"] .fan-tok')].map(e => [e.textContent.replace(/\s+/g, ' ').trim().slice(0, 18), box(e.getBoundingClientRect())]);
        const hit = (a, b) => a.l < b.r - 1 && b.l < a.r - 1 && a.t < b.b - 1 && b.t < a.b - 1;
        return { toks: toks.length, hits: toks.flatMap(([tn, tb]) => pieces.filter(([, pb]) => hit(tb, pb)).map(([pn]) => `${tn} × ${pn}`)), inside: toks.every(([, b]) => b.l >= 0 && b.t >= 0 && b.r <= innerWidth && b.b <= innerHeight) };
      });
      if (p1.mode === 'fan') check(over.toks >= 7 && over.hits.length === 0 && over.inside, `${TAG} F1: the fan's ${over.toks} cards stand on free map — none over the goal card / wait panel / drawer / top bar / dial / bar (${over.hits.join('; ') || 'none'})`);
      else check(p1.mode === 'card', `${TAG} F1: no room for the arc: the card above the bar, as before (mode ${p1.mode})`);
      say(`  note: free-map pieces ${JSON.stringify(await page.evaluate(() => Object.fromEntries(['#demo-goal', '#sample-tag', '#rail .waitp', '#rail .todo-list', '#rail .plate', '#panel', '#hand', '#bell-pill', '#topbar'].map(s => { const e = document.querySelector(s), r = e && e.getClientRects().length ? e.getBoundingClientRect() : null; return [s, r ? [Math.round(r.left), Math.round(r.top), Math.round(r.right), Math.round(r.bottom), e.dataset?.drawer ?? ''] : null]; }))))}`);
      say(`  note: goal card ${goalBox ? `${Math.round(goalBox.l)}–${Math.round(goalBox.r)} × ${Math.round(goalBox.t)}–${Math.round(goalBox.b)}` : 'not shown'}`);
      await shot('f1-fan');
      // F2
      if (p1.mode === 'fan') {
        const tok = page.locator('#hand-pop .fan-tok:not(.off)').first();
        await press(tok);
        for (let i = 0; i < 20 && (await pop()).pick !== 'build'; i++) await sleep(150);
        const p2 = await pop();
        check(p2.pick === 'build', `${TAG} F2: a fan card → the tile pick (${JSON.stringify(p2)})`);
        await page.keyboard.press('Escape');
        await sleep(1500);
        const p3 = await pop(), t3 = await tags();
        check(p3.pick === null && p3.pop === 'build' && !p3.hidden, `${TAG} F2: Esc → the Build ${p3.mode} is back (${JSON.stringify(p3)})`);
        say(`  note: with the fan back after Esc: ${tagsSay(t3)} (PLAY-DEMO §6, fix-lp75: they come back when it closes)`);
        await shot('f2-after-esc');
        await page.keyboard.press('Escape');
        let t4 = await tags();
        for (let i = 0; i < 30 && !(t4['demo-trav-list'] || t4['demo-rel-btn']); i++) { await sleep(200); t4 = await tags(); }
        const p4 = await pop();
        check(p4.hidden && (t4['demo-trav-list'] || t4['demo-rel-btn']), `${TAG} F2: a second Esc closes the fan and the tags are back (${tagsSay(t4)}, ${JSON.stringify(p4)})`);
      }
    }

    // ------------------------------------------------------------ D4
    const fsEnded = () => page.evaluate(() => globalThis.__wyllsDemo.modules['fstate.mjs'].FS.demoEnded ?? null);
    check(await fsEnded() === null, `${TAG} D4: no result yet`);
    // (__wyllsDemo is frozen: the world object's own goal() is wrapped instead — every reader gets the same object)
    const wrapped = await page.evaluate(async () => {
      const live = await globalThis.__wyllsDemo.world(), goal = live.goal.bind(live);
      live.goal = () => { const g = goal(); if (!g) return g; globalThis.__lp75bell ??= g.turn; return { ...g, result: { state: 'lost', bell: globalThis.__lp75bell, nations: [(g.player + 1) % 6] } }; };
      return (await globalThis.__wyllsDemo.world()).goal()?.result?.state ?? null;
    });
    say(`  note: the goal record wrapped (result ${wrapped})`);
    let end = null;
    for (let i = 0; i < 60 && !end; i++) { await sleep(250); end = await fsEnded(); }
    check(!!end && end.state === 'lost', `${TAG} D4: the result is in (FS.demoEnded ${JSON.stringify(end)})`);
    await sleep(800);
    const d4 = await dial();
    const want = lang === 'en' ? { left: 'Over', word: 'Game', line: /Game Over$/ } : { left: '終了', word: 'ゲーム', line: /ゲーム終了$/ };
    const bell = await page.evaluate(() => globalThis.__lp75bell);
    // (war-turn-dial: the bare address is the war since solo MVP PR 6, and its dial says the MATCH turn — "T/75", T = the
    //  result's turn − the turn the match was posted at; the classic demo's dial says the world's own turn, as before)
    const match = await page.evaluate(async () => { const g = (await globalThis.__wyllsDemo.world()).goal(); return g?.war && Number.isInteger(g.posted) ? { posted: g.posted, of: g.war.rules.matchBells } : null; });
    const wantNum = match ? `${Math.min(bell - match.posted, match.of)}/${match.of}` : String(bell);
    check(d4.left === want.left && d4.words.includes(want.word) && want.line.test(d4.text) && !d4.real && d4.num.replace(/,/g, '') === wantNum, `${TAG} D4: the dial says "${d4.words.join(' ')} ${d4.left}" at turn ${d4.num} (result turn ${bell}${match ? `, match turn ${wantNum}` : ''}; text "${d4.text}")`);
    check(d4.urgency === 'calm' && d4.f === '0.000', `${TAG} D4: the ring is calm and full (urgency ${d4.urgency}, --f ${d4.f})`);
    // the shown words stand inside the ring: across, within its inner edge's chord at the words' middle height (the face's
    // radius less the ring's 3 px inset and 5 px stroke); on a phone only the large word is drawn
    const fit = await page.evaluate(() => {
      const pill = document.getElementById('bell-pill').getBoundingClientRect(), cx = pill.left + pill.width / 2, cy = pill.top + pill.height / 2, r = pill.width / 2 - 8;
      const shown = [...document.querySelectorAll('#bell-chip .dial-left, #bell-chip .dial-word')].filter(e => e.getBoundingClientRect().width > 2);
      if (!shown.length) return null;
      const bs = shown.map(e => e.getBoundingClientRect()), l = Math.min(...bs.map(b => b.left)), rr = Math.max(...bs.map(b => b.right)), y = (Math.min(...bs.map(b => b.top)) + Math.max(...bs.map(b => b.bottom))) / 2;
      const half = Math.sqrt(Math.max(0, r * r - (y - cy) ** 2));
      return { text: shown.map(e => e.textContent).join(' '), left: Math.round((l - (cx - half)) * 10) / 10, right: Math.round((cx + half - rr) * 10) / 10, chord: Math.round(2 * half) };
    });
    const big = lang === 'en' ? 'Over' : '終了';
    check(!!fit && fit.left >= -0.5 && fit.right >= -0.5 && fit.text === (phone ? big : `${want.word} ${big}`), `${TAG} D4: the shown words "${fit?.text}" inside the ring (room left ${fit?.left} px, right ${fit?.right} px of a ${fit?.chord} px chord)`);
    if (d4.box) await shot('d4-dial-over', d4.box);
    await shot('d4-result');
    // a turn is 12 s: over 26 s the world goes on, the dial does not
    const turn0 = await page.evaluate(async () => (await globalThis.__wyllsDemo.world()).goal()?.turn);
    await sleep(26_000);
    const d5 = await dial(), turn1 = await page.evaluate(async () => (await globalThis.__wyllsDemo.world()).goal()?.turn);
    check(d5.num === d4.num && d5.left === want.left, `${TAG} D4: 26 s later (world turn ${turn0} → ${turn1}) the dial still says turn ${d5.num} "${d5.left}"`);
  } catch (e) { check(false, `${TAG}: ${e.message}`); }
  check(problems.length === 0, `${TAG}: no page error (${problems.slice(0, 3).join(' | ') || 'none'})`);
  await ctx.close();
}
await browser.close();
check(offsite.length === 0, `no request off the host and no non-GET (${offsite.slice(0, 3).join(' ') || 'none'})`);
say(`\n${oks} ok, ${fails.length} failed`);
if (fails.length) { for (const f of fails) say(`FAIL ${f}`); process.exit(1); }
