#!/usr/bin/env node
// The living world's stills (solo-war-p4, wylls-solo-mvp-handoff.md PR 4 "完了条件（Living World）"): for each of the five
// axes a still of the stages early / mid / near / check / victory, taken in the browser from REAL matches — the war page
// with `?war-seed=N` (the world seed goal-playtest --world-seeds measured) and an idle player of nation P, its clock moved on
// a turn at a time; whenever a nation reaches a stage not yet taken, the camera flies to that nation's object (its castles,
// library, great work, the marker, its council seat: __wyllsWarFx.where) and the still is taken. MUTED twice over (the
// browser's --mute-audio, the game's sound, music and bell off before the page loads). Prints which match and turn each
// still is from; `--grey` adds a greyscale copy of each. `?war-sight=all` (the stills' switch): every nation's land is in
// sight, so the art shows in colour, not under the chart's ink.
//
//   node solo-war-p4-living.mjs --shots DIR [--sessions 2:0,1:0,1:3,1:2] [--lang en] [--port 41652] [--grey]
//   (a session = worldSeed:playerNation; the defaults are the idle-player matches where each path is won — evidence
//    living-idle-40.txt)
import { chromium } from 'playwright-core';
import { mkdirSync, writeFileSync } from 'node:fs';
import { parseArgs } from 'node:util';
import { serveStatic } from './serve.mjs';
import { muted } from '../../scripts/browser/muted.mjs';

const { values: opt } = parseArgs({ options: {
  dir: { type: 'string', default: new URL('dist', import.meta.url).pathname }, port: { type: 'string', default: '41652' }, prefix: { type: 'string', default: '/wylls/' },
  lang: { type: 'string', default: 'en' }, shots: { type: 'string', default: '' }, sessions: { type: 'string', default: '2:0,1:0,1:3,1:2' }, grey: { type: 'boolean', default: false },
  width: { type: 'string', default: '1440' }, height: { type: 'string', default: '900' },
} });
if (!opt.shots) throw new Error('--shots DIR');
mkdirSync(opt.shots, { recursive: true });
const say = (...a) => console.log(...a);
const sleep = ms => new Promise(r => setTimeout(r, ms));
const AXES = ['territory', 'science', 'economy', 'exploration', 'diplomacy'], STAGES = ['early', 'mid', 'near', 'check', 'victory'];
const NAMES = ['Aster', 'Borealis', 'Cinder', 'Dunmar', 'Ember', 'Fjordal'];
const taken = new Map();   // "axis:stage" → {seed, player, nation, T, file}
const srv = await serveStatic({ dir: opt.dir, port: Number(opt.port), prefix: opt.prefix });
const browser = await chromium.launch(muted({ headless: true }));
const MUTE_GAME = () => { try { localStorage.setItem('ps-ffx:v1', JSON.stringify({ v: 1, muted: true })); localStorage.setItem('wylls-bgm:v1', JSON.stringify({ v: 1, on: false })); localStorage.setItem('wylls-bell:v1', JSON.stringify({ v: 1, on: false })); } catch { /* no storage */ } };
const problems = [];

for (const s of opt.sessions.split(',')) {
  const [seed, player] = s.split(':').map(Number);
  const ctx = await browser.newContext({ viewport: { width: Number(opt.width), height: Number(opt.height) }, locale: opt.lang === 'ja' ? 'ja-JP' : 'en-US', timezoneId: 'UTC', serviceWorkers: 'block' });
  await ctx.addInitScript(MUTE_GAME);
  const page = await ctx.newPage();
  page.on('pageerror', e => problems.push(`w${seed} p${player}: ${e.message}`));
  await page.goto(`${srv.url}?war=1&war-seed=${seed}&war-sight=all&lang=${opt.lang}`);
  await page.locator('[data-act="pick-faction"]').first().waitFor({ state: 'visible', timeout: 60_000 });
  await page.locator('[data-act="pick-faction"]').nth(player).click();
  const go = page.locator('[data-stable="join-go"]:not([disabled])').first();
  await go.waitFor({ state: 'visible', timeout: 30_000 });
  await go.click();
  for (let i = 0; i < 160; i++) { await sleep(250); if (await page.evaluate(async () => (await globalThis.__wyllsDemo.world()).summary().me).catch(() => null)) break; }
  say(`[w${seed} as ${NAMES[player]}]`);
  const tidy = async () => {
    await page.keyboard.press('Escape').catch(() => {});
    for (const sel of ['.panel-close[data-act="drawer-close"]', '[data-act="hand-close"]', '[data-act="notice-close"]', '#war-pact-card [data-wp="close"]']) for (const el of await page.locator(sel).all()) if (await el.isVisible().catch(() => false)) await el.click({ timeout: 800 }).catch(() => {});
    // (the turn's own banners — the bell's toll, the council's, the war's — are told and gone; a still shows the map)
    for (let i = 0; i < 40; i++) {
      const up = await page.evaluate(() => [...document.querySelectorAll('.bell-toll, #demo-council, #war-news, .fx-banner')].some(e => !e.hidden && e.getClientRects().length > 0 && Number(getComputedStyle(e).opacity) > 0.05));
      if (!up) break;
      await page.evaluate(() => { for (const id of ['demo-council', 'war-news']) { const n = document.getElementById(id); if (n && !n.hidden) n.click(); } });
      await sleep(150);
    }
  };
  for (let turn = 0; turn < 90; turn++) {
    const st = await page.evaluate(async () => { const g = (await globalThis.__wyllsDemo.world()).goal(); return { g: { turn: g.turn, posted: g.posted, result: g.result }, st: globalThis.__wyllsWarFx?.stages?.() ?? null }; });
    if (st.st) for (const axis of st.st.axes) for (const stage of STAGES) {
      const k = `${axis}:${stage}`;
      if (taken.has(k)) continue;
      // the nation at that stage (the stage's own: not a later one), the player's own last
      const ns = st.st.stage[axis].map((x, n) => (x === stage ? n : null)).filter(n => n !== null).sort((a, b) => (a === player) - (b === player));
      if (!ns.length || (stage === 'early' && st.g.turn - st.g.posted < 3)) continue;
      const n = ns[0];
      const at = await page.evaluate(([a, nn]) => globalThis.__wyllsWarFx.where(a, nn), [axis, n]);
      if (!at.length) continue;
      await page.evaluate(([p]) => { const m = globalThis.__wyllsMap; m.flyTo({ x: p.x, y: p.y, zoom: 0.8 }, 0, { exact: true }); }, [at[0]]);
      await sleep(1200);
      await tidy();
      // (the result's screen: "Keep looking" — the map after the win is the still)
      await page.locator('[data-dr="look"]').click({ timeout: 1500 }).catch(() => {});
      // (the page's own camera may have moved meanwhile — a landing, a battle: fly again, at once)
      await page.evaluate(([p]) => { const m = globalThis.__wyllsMap; m.flyTo({ x: p.x, y: p.y, zoom: 0.8 }, 0, { exact: true }); }, [at[0]]);
      await sleep(600);
      const file = `${axis}-${STAGES.indexOf(stage)}-${stage}`;
      // (the turn's banners — the bell's toll, the council's, the war's — are words over the map, not the map: out of the still)
      await page.addStyleTag({ content: '.bell-toll,.fx-banner,#demo-council,#war-news{visibility:hidden!important}' }).then(h => h.evaluate(e => { e.id = 'sw4-still'; }));
      await page.screenshot({ path: `${opt.shots}/${file}.png` });
      if (opt.grey) { await page.evaluate(() => { document.documentElement.style.filter = 'grayscale(1)'; }); await page.screenshot({ path: `${opt.shots}/${file}-grey.png` }); await page.evaluate(() => { document.documentElement.style.filter = ''; }); }
      await page.evaluate(() => document.getElementById('sw4-still')?.remove());
      // (the page's clock runs on in real time: a stage that moved while the camera flew is not this still's — taken again later)
      const now = await page.evaluate(([a, nn]) => globalThis.__wyllsWarFx.stages()?.stage?.[a]?.[nn] ?? null, [axis, n]);
      if (now !== stage) { say(`  ${k.padEnd(20)} ${NAMES[n]} moved on to ${now} while the camera flew: again later`); continue; }
      const T = st.g.turn - st.g.posted;
      taken.set(k, { seed, player: NAMES[player], nation: NAMES[n], T, file: `${file}.png` });
      say(`  ${k.padEnd(20)} ${NAMES[n].padEnd(8)} T${T}  → ${file}.png`);
    }
    if (st.g.result) break;
    await page.evaluate(() => globalThis.__wyllsDemo.skip(12_000));
    await sleep(700);
  }
  await ctx.close();
}
await browser.close();
await srv.close?.();
const missing = AXES.flatMap(a => STAGES.map(s => `${a}:${s}`)).filter(k => !taken.has(k));
writeFileSync(`${opt.shots}/stills.json`, JSON.stringify(Object.fromEntries(taken), null, 1));
say(missing.length ? `missing: ${missing.join(' ')}` : 'every axis × stage taken');
say(problems.length ? `page errors: ${problems.slice(0, 3).join(' | ')}` : 'no page error');
process.exit(problems.length ? 1 : 0);
