#!/usr/bin/env node
// fix-0730-ui — owner batch 07:30 12-09, items 16 and 17, in the browser: headless Chromium (muted, and the game's own
// sound off) on the REAL Pages host name, dist/ routed in the browser (no socket; every other request refused and counted;
// only GET). The council's choice is DRESSED onto the world's goal record (fix-rwp-check.mjs) instead of ~90 turns.
//
//   node fix-0730-ui-check.mjs [--dir dist] [--view 1440x900,1366x768,1280x720,390x844,667x375] [--lang en,ja] [--shots DIR] [--nation 0]
//
//   P1  (item 16, Q-LP77-2 ★a) a phone, the goal card OPEN, a council chooses a rival: the banner is not up at once (it
//       waits for the turn banner), comes within a few seconds, stands under the dial — below the dial's foot, inside
//       the screen, not on the open goal card (nothing of it is met), not on the turn banner (it waits for it) — and
//       no notice says the same thing ("the world council chose …"); a tap closes it; left alone it goes after ~6 s
//   P2  the same when the council chooses the player's own nation (no "The world council chose your nation" notice)
//   D1  a desktop: as before — the banner at once, in the middle, and the notice is still written
//   B1  (item 17, Q-LP77-3 ★a) 1366x768 and 1280x720: Build from the hand bar; when it opens as the card above the bar,
//       the card meets no piece of the left column ("While you wait")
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
  lang: { type: 'string', default: 'en,ja' }, view: { type: 'string', default: '1440x900,1366x768,1280x720,390x844,667x375' }, shots: { type: 'string' }, nation: { type: 'string', default: '0' },
  only: { type: 'string', default: 'P1,P2,D1,B1' },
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
// (the game's own sound off before the page starts, on top of --mute-audio: owner rule 2026-12-08 20:12)
const SILENT = () => { try { localStorage.setItem('ps-ffx:v1', JSON.stringify({ muted: true })); localStorage.setItem('wylls-bgm:v1', JSON.stringify({ on: false })); localStorage.setItem('wylls-bell:v1', JSON.stringify({ on: false })); } catch { /* no storage */ } };
const meet = (a, b) => (a && b ? Math.max(0, Math.min(a.r, b.r) - Math.max(a.l, b.l)) * Math.max(0, Math.min(a.b, b.b) - Math.max(a.t, b.t)) : 0);
const R = r => (r ? `[${Math.round(r.l)},${Math.round(r.t)}]–[${Math.round(r.r)},${Math.round(r.b)}]` : 'none');

const browser = await chromium.launch(muted({ headless: true }));
const me = Number(opt.nation), only = new Set(opt.only.split(','));
for (const view of opt.view.split(',')) for (const lang of opt.lang.split(',')) {
  const [vw, vh] = view.split('x').map(Number), phone = vw < 800 || vh < 500, JA = lang === 'ja';
  const TAG = `${lang}-${view}`;
  say(`\n== ${TAG}`);
  const ctx = await browser.newContext({ viewport: { width: vw, height: vh }, ...(phone ? { isMobile: true, hasTouch: true, deviceScaleFactor: 2 } : {}), locale: JA ? 'ja-JP' : 'en-US', timezoneId: 'UTC', serviceWorkers: 'block' });
  await ctx.addInitScript(SILENT);
  await ctx.route('**/*', route);
  const page = await ctx.newPage();
  const problems = [];
  page.on('pageerror', e => problems.push(`page error: ${e.message}`));
  const shot = async name => { if (opt.shots) await page.screenshot({ path: `${opt.shots}/${TAG}-${name}.png` }).catch(() => {}); };
  // what stands where (client px): the banner, the dial, the goal card and its text, the turn banner, the council notices
  const look = () => page.evaluate(() => {
    const box = el => { const r = el?.getClientRects?.().length ? el.getBoundingClientRect() : null; return r && r.width > 0 && r.height > 0 ? { l: r.left, t: r.top, r: r.right, b: r.bottom } : null; };
    const cb = document.getElementById('demo-council'), card = document.getElementById('demo-goal');
    const toll = [...document.querySelectorAll('.bell-toll, #bell-toll')].find(e => box(e) && Number(getComputedStyle(e).opacity) > 0.05);
    const said = [...document.querySelectorAll('#feed > *')].map(e => e.textContent.replace(/\s+/g, ' ').trim()).filter(s => /world council chose|世界会議が/.test(s));
    return { up: !!cb && !cb.hidden && !!box(cb), cls: cb?.className ?? '', text: cb && !cb.hidden ? cb.innerText.replace(/\s+/g, ' ') : '', cb: box(cb), dial: box(document.querySelector('.dial')), card: box(card), folded: !!card?.classList.contains('folded'), body: box(card?.querySelector('.dg-body')), race: box(card?.querySelector('.dg-race')), toll: box(toll), said, vw: innerWidth, vh: innerHeight };
  });
  const dress = fn => page.evaluate(`globalThis.__f0730Dress = ${fn}`);
  const session = (who, bell, streak = 1) => `g => (g.diplomacy ? { ...g, diplomacy: { ...g.diplomacy, sessions: [...(g.diplomacy.sessions ?? []).filter(x => x.bell < ${bell}), { bell: ${bell}, chosen: ${who}, streak: ${streak}, total: [0, 0, 0, 0, 0, 0].map((_, i) => (i === ${who} ? 4 : 0)) }], streak: { nation: ${who}, count: ${streak} } } } : g)`;
  try {
    await page.goto(`${o}${pre}?lang=${lang}`);
    await page.locator('[data-act="pick-faction"]').first().waitFor({ state: 'visible', timeout: 30_000 });
    for (let i = 0; i < 40 && await page.evaluate(() => !!document.getElementById('demo-cover')); i++) await sleep(250);
    for (let i = 0; i < 6 && phone && vw > vh && await page.locator('#demo-upright button').first().isVisible().catch(() => false); i++) { await page.locator('#demo-upright button').first().click({ timeout: 3_000 }).catch(() => {}); await sleep(400); }
    await page.locator('[data-act="pick-faction"]').nth(me).evaluate(e => e.click());
    await page.locator('[data-stable="join-go"]:not([disabled])').first().click({ timeout: 30_000 });
    for (let i = 0; i < 120; i++) { if (await page.evaluate(async () => (await globalThis.__wyllsDemo.world()).goal()?.posted != null)) break; await sleep(250); }
    await sleep(2500);
    for (let i = 0; i < 4 && await page.evaluate(() => document.getElementById('panel')?.dataset.drawer === 'open' || document.body.dataset.drawer === 'open'); i++) {
      await page.locator('[data-act="drawer-close"]').first().click({ timeout: 2_000 }).catch(() => {}); await sleep(600);
    }
    const sound = await page.evaluate(() => [localStorage.getItem('ps-ffx:v1'), localStorage.getItem('wylls-bgm:v1')].join(' '));
    check(/"muted":true/.test(sound) && /"on":false/.test(sound), `${TAG} the game's sound and music are off (${sound})`);

    // ---- B1: the Build card and the left column (before anything is dressed)
    if (only.has('B1') && !phone && vw < 1400) {
      // the player's own village in hand (the page's own selection), then the bar's Build
      await page.evaluate(() => globalThis.__wyllsDemo?.selectHome?.());
      let bar = await page.locator('#hand [data-act="hand-pop"][data-pop="build"]').first().isVisible().catch(() => false);
      if (!bar) { await page.locator('[data-act="go-home"], [data-act="home"]').first().click({ timeout: 3_000 }).catch(() => {}); await sleep(900); bar = await page.locator('#hand [data-act="hand-pop"][data-pop="build"]').first().isVisible().catch(() => false); }
      check(bar, `${TAG} B1 the hand bar with Build is up`);
      if (bar) {
        await page.locator('#hand [data-act="hand-pop"][data-pop="build"]').first().click({ timeout: 5_000 });
        await sleep(1800);
        const b = await page.evaluate(() => {
          const box = el => { const r = el?.getClientRects?.().length ? el.getBoundingClientRect() : null; return r && r.width > 0 && r.height > 0 ? { l: r.left, t: r.top, r: r.right, b: r.bottom } : null; };
          const pop = document.getElementById('hand-pop');
          return { mode: pop?.dataset.mode ?? null, span: pop?.hasAttribute('data-span') ?? false, pop: pop?.hidden ? null : box(pop), left: [...document.querySelectorAll('#rail > *, #rail .waitp, #rail .plate')].map(box).filter(Boolean), toks: [...document.querySelectorAll('#hand-pop .fan-tok')].map(box).filter(Boolean) };
        });
        await shot('b1-build');
        if (b.mode === 'card') {
          const over = b.left.reduce((s, r) => Math.max(s, meet(b.pop, r)), 0);
          check(!!b.pop && over === 0, `${TAG} B1 the Build card ${R(b.pop)} meets no piece of the left column (${b.left.map(R).join(' ')}; ${Math.round(over)} px²; data-span ${b.span})`);
          check(!!b.pop && b.pop.l >= 0 && b.pop.r <= vw + 1, `${TAG} B1 the card is inside the screen`);
        } else {
          const over = b.toks.reduce((s, t) => Math.max(s, ...b.left.map(r => meet(t, r))), 0);
          check(b.mode === 'fan' && over === 0, `${TAG} B1 Build opened as the ${b.mode}: no token on the left column (${Math.round(over)} px²)`);
        }
        await page.keyboard.press('Escape'); await sleep(500);
        await page.keyboard.press('Escape'); await sleep(500);
      }
    }

    // ---- the council: the world's goal record is dressed
    await page.evaluate(async () => {
      const live = await globalThis.__wyllsDemo.world(), goal = live.goal.bind(live);
      globalThis.__f0730Dress = g => g;
      live.goal = (...a) => { const g = goal(...a); return g && g.posted !== null ? globalThis.__f0730Dress(g) : g; };
    });
    await sleep(1600);
    const rival = (me + 1) % 6;
    if (phone && (only.has('P1') || only.has('P2'))) {
      // the goal card open (a phone starts with it folded); the starting notices closed
      for (let i = 0; i < 6 && await page.locator('#feed [data-act="feed-dismiss"]').count(); i++) { await page.locator('#feed [data-act="feed-dismiss"]').first().click({ timeout: 2_000 }).catch(() => {}); await sleep(250); }
      if ((await look()).folded) { await page.locator('#demo-goal [data-dg="fold"]').click({ timeout: 5_000 }); await sleep(700); }
      const base = await look();
      check(!base.folded && !!base.body, `${TAG} the goal card is open (card ${R(base.card)}, text from ${Math.round(base.body?.t ?? 0)}; dial ${R(base.dial)})`);
      for (const [name, who] of [['P1', rival], ['P2', me]]) {
        if (!only.has(name)) continue;
        // (as in play: the council's choice comes with a turn change — the turn banner is up when the record changes)
        const turn = () => page.evaluate(async () => (await globalThis.__wyllsDemo.world()).goal()?.turn ?? null);
        const was = await turn();
        for (let i = 0; i < 160 && await turn() === was; i++) await sleep(100);
        const bell = (await turn()) - 1, tollAt0 = (await look()).toll;
        const t0 = Date.now();
        await dress(session(who, bell));
        // sampled every ~150 ms for up to 6.5 s: when it came, where it stood, what else was up with it
        let first = null, at = null; const early = [];
        for (let i = 0; i < 44; i++) {
          const s = await look(), ms = Date.now() - t0;
          if (s.up && !first) { first = s; at = ms; }
          if (ms < 900) early.push(s.up);
          if (first && ms - at > 700) break;
          await sleep(150);
        }
        const s = await look();
        await shot(`${name.toLowerCase()}-council`);
        check(!!first, `${TAG} ${name} the council banner came (${at} ms after the record; "${first?.text ?? ''}")`);
        if (first) {
          check(early.length > 0 && early.every(u => !u) && at >= 1300, `${TAG} ${name} not at once: after the turn banner (${at} ms ≥ 1300; up in the first 0.9 s: ${early.filter(Boolean).length} of ${early.length} looks)`);
          check(at <= 5600, `${TAG} ${name} and soon enough (${at} ms ≤ 5600)`);
          check(!!s.cb && !!s.dial && meet(s.cb, s.dial) === 0 && s.cb.t <= s.dial.b + 12 && s.cb.b <= (s.race?.t ?? s.vh) + 1, `${TAG} ${name} in the band under the dial, above the card's lines (banner ${R(s.cb)}, dial ${R(s.dial)}, card ${R(s.card)}; on the card's header: ${Math.max(0, Math.round(s.cb.b - (s.card?.t ?? s.vh)))} px)`);
          check(!!s.cb && s.cb.l >= 0 && s.cb.r <= s.vw + 1 && s.cb.t >= 0 && s.cb.b <= s.vh, `${TAG} ${name} inside the screen`);
          check(!!s.cb && meet(s.cb, s.card) === 0, `${TAG} ${name} not on the open goal card (race line ${R(s.race)}, text ${R(s.body)}; card ${R(s.card)})`);
          check(meet(first.cb, first.toll) === 0 && meet(s.cb, s.toll) === 0, `${TAG} ${name} not on the turn banner (at the turn change ${R(tollAt0)}; when the banner came ${R(first.toll)}; now ${R(s.toll)})`);
          check(s.said.length === 0, `${TAG} ${name} no notice with the same words (${s.said.length}: ${s.said.join(' | ').slice(0, 160)})`);
          const want = who === me ? (JA ? '世界会議：あなたの国が選ばれました（1/2）' : 'World council: your nation chosen (1/2)') : (JA ? '世界会議：' : 'World council: ');
          check(s.text.includes(want) && s.text.includes('1/2'), `${TAG} ${name} its words: "${s.text}"`);
          if (name === 'P1') {
            // left alone: gone about 6 s after it came
            await sleep(Math.max(0, 5200 - (Date.now() - t0 - at)));
            const still = (await look()).up;
            await sleep(1700);
            check(still && !(await look()).up, `${TAG} P1 stands about 6 s, then goes (up at 5.2 s: ${still})`);
          } else {
            await page.touchscreen.tap((s.cb.l + s.cb.r) / 2, (s.cb.t + s.cb.b) / 2); await sleep(400);
            check(!(await look()).up, `${TAG} P2 a tap closes it`);
          }
          const after = await look();
          check(after.said.length === 0, `${TAG} ${name} and none after it went (${after.said.length})`);
        }
        await dress('g => g'); await sleep(1800);
      }
    }
    if (!phone && only.has('D1')) {
      const t0 = Date.now();
      await dress(session(rival, await page.evaluate(async () => (await globalThis.__wyllsDemo.world()).goal().turn - 1)));
      let first = null, at = null;
      for (let i = 0; i < 20 && !first; i++) { const s = await look(); if (s.up) { first = s; at = Date.now() - t0; } else await sleep(100); }
      await sleep(900);
      const s = await look();
      await shot('d1-council');
      check(!!first && at < 1300, `${TAG} D1 a desktop: the banner at once (${at} ms; "${first?.text ?? ''}")`);
      check(!!s.cb && Math.abs((s.cb.l + s.cb.r) / 2 - s.vw / 2) <= 2 && Math.abs(s.cb.t - s.vh * 0.31) <= 12, `${TAG} D1 in the middle, at 31 % (${R(s.cb)})`);
      check(s.said.length === 1, `${TAG} D1 the notice is still written (${s.said.length}: ${s.said.join(' | ').slice(0, 140)})`);
      await dress('g => g');
    }
    check(problems.length === 0, `${TAG} no page error (${problems.join(' | ')})`);
  } catch (e) { check(false, `${TAG}: ${String(e?.message ?? e).split('\n').slice(0, 3).join(' / ')}`); }
  await ctx.close();
}
await browser.close();
check(offsite.length === 0, `no request left the host, none but GET (${offsite.slice(0, 3).join(' ')})`);
say(`\n${oks} ok, ${fails.length} failed`);
process.exit(fails.length ? 1 : 0);
