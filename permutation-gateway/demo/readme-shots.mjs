#!/usr/bin/env node
// The repository README's screenshots (readme-refresh, r0ze 2026-12-15): the built demo played in headless Chromium, MUTED
// twice over (--mute-audio via scripts/browser/muted.mjs AND the game's own sound, music and bell off + media muted +
// AudioContext suspended by an init script — r0ze 2026-12-08 20:12), the Pages host name routed in the browser (no port, no
// request off the site). English UI, the War at the plain address (seed 1).
//   desk   1440×900: join, build on the village's tiles, ally (35 %) with two rivals, then a scripted player (the "active"
//          player of goal-playtest.mjs: farm + mine, Spearmen, hosts, the nearest rival flag castle it outnumbers) plays
//          through the page's own world until the result. Stills: the map, the village's tiles, the
//          diplomacy card, the result screen and the result card's 1200×630 picture.
//          (readme-shots-win, Q-RR-1 (b)) Since the castle hold is 24 turns (#762), once the player holds the need of rival
//          flag castles it sends every ready host to the weakest of them. With that it wins by flag castles at --seed 13
//          (T65–66) and --seed 22 (T67); seeds 1–12, 14–21, 23, 24 still lose (2026-12-17 main 5dd07f35f). The
//          README's result and result-card stills are a `--seed 13` run; its other stills the plain address (seed 1).
//          RR_TRACE=1 prints the castles, the player's hosts and stores every turn.
//   phone  390×844 (touch, DPR 2): join, the goal card's Show, a few turns.
// The README's images are made from these stills by hand (pngquant / resize); this script only plays and captures.
//   node readme-shots.mjs --shots DIR [--dir dist] [--nation 1] [--seed N] [--only desk|phone]   (no --seed: the plain address, seed 1)
import { chromium } from 'playwright-core';
import { mkdirSync, writeFileSync } from 'node:fs';
import { parseArgs } from 'node:util';
import { readFile, stat } from 'node:fs/promises';
import { extname, join, normalize, resolve, sep } from 'node:path';
import { TYPES } from './serve.mjs';
import { muted } from '../../scripts/browser/muted.mjs';

const { values: opt } = parseArgs({ options: {
  dir: { type: 'string', default: new URL('dist', import.meta.url).pathname }, shots: { type: 'string' },
  nation: { type: 'string', default: '1' }, seed: { type: 'string', default: '' }, only: { type: 'string', default: '' },
} });
if (!opt.shots) { console.error('--shots DIR is required'); process.exit(2); }
mkdirSync(opt.shots, { recursive: true });
const say = (...a) => console.log(new Date().toISOString().slice(11, 19), ...a);
const sleep = ms => new Promise(r => setTimeout(r, ms));
const ME = Number(opt.nation);
const pre = '/wylls/', base = `https://r0ze998.github.io${pre}`, hostOrigin = new URL(base).origin;
const offSite = [], problems = [];
async function route(r) {
  const u = new URL(r.request().url());
  if (u.origin !== hostOrigin) { offSite.push(u.href.slice(0, 80)); return r.abort('blockedbyclient'); }
  const root = resolve(opt.dir) + sep;
  let rel = u.pathname.startsWith(pre) ? decodeURIComponent(u.pathname.slice(pre.length)) : null;
  if (rel !== null && (rel === '' || rel.endsWith('/'))) rel += 'index.html';
  const full = rel === null ? null : normalize(join(root, rel));
  if (full && full.startsWith(root) && (await stat(full).catch(() => null))?.isFile()) return r.fulfill({ status: 200, contentType: TYPES[extname(full)] ?? 'application/octet-stream', body: await readFile(full) });
  return r.fulfill({ status: 404, body: 'not found' });
}
const SOUND_OFF = () => {
  try {
    localStorage.setItem('ps-ffx:v1', JSON.stringify({ v: 1, muted: true }));
    localStorage.setItem('wylls-bgm:v1', JSON.stringify({ v: 1, on: false }));
    localStorage.setItem('wylls-bell:v1', JSON.stringify({ v: 1, on: false }));
  } catch { /* no storage */ }
  const P = globalThis.HTMLMediaElement?.prototype;
  if (P) { const play = P.play; P.play = function (...a) { this.muted = true; this.volume = 0; return play.apply(this, a); }; }
  for (const C of [globalThis.AudioContext, globalThis.webkitAudioContext].filter(Boolean)) C.prototype.resume = function () { try { this.suspend(); } catch { /* */ } return Promise.resolve(); };
};
const browser = await chromium.launch(muted({ headless: true }));

async function open({ w, h, phone }) {
  const context = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: phone ? 2 : 1, isMobile: phone, hasTouch: phone,
    locale: 'en-US', timezoneId: 'UTC', serviceWorkers: 'block', acceptDownloads: true });
  await context.addInitScript(SOUND_OFF);
  await context.route('**/*', route);
  const page = await context.newPage();
  page.on('pageerror', e => problems.push(`page error: ${e.message}`));
  const q = new URLSearchParams({ lang: 'en' }); if (opt.seed) q.set('seed', opt.seed);
  await page.goto(base + `?${q}`);
  await page.locator('[data-act="pick-faction"]').first().waitFor({ state: 'visible', timeout: 90_000 });
  return { context, page };
}
const tools = page => {
  const live = (fn, arg) => page.evaluate(async ([f, a]) => { const w = await globalThis.__wyllsDemo.world(); return new Function('w', 'a', `return (${f})(w, a)`)(w, a); }, [fn.toString(), arg ?? null]);
  const goal = () => live(w => w.goal());
  const skip = async (n = 1) => { for (let i = 0; i < n; i++) { await page.evaluate(() => globalThis.__wyllsDemo.skip(12_000)); await sleep(150); } };
  const join = async n => {
    await page.locator('[data-act="pick-faction"]').nth(n).click();
    await page.locator('[data-stable="join-go"]:not([disabled])').first().click({ timeout: 30_000 });
    for (let i = 0; i < 160; i++) { await sleep(250); if (await live(w => w.goal()?.posted != null).catch(() => false)) break; }
    await sleep(2500);   // (the first-village fly-in)
    for (let i = 0; i < 3 && await page.evaluate(() => document.getElementById('panel')?.dataset.drawer === 'open'); i++) { await page.evaluate(() => document.querySelector('[data-act="drawer-close"]')?.click()); await sleep(300); }
  };
  return { live, goal, skip, join };
};
// the page's map framed on the player's village: `zoomK` × the page's zoom at the first call, the village at screen point `at`
const fly = (page, zoomK, at) => page.evaluate(async ([zoomK, at]) => {
  const D = globalThis.__wyllsDemo, M = D.modules, live = await D.world(), v = live.plots?.()?.village, m = globalThis.__wyllsMap;
  if (!v || !m) return;
  const h = M['fgeo.mjs'].tileHex(v.p, v.q, v.tile), w = M['../map.mjs'].project(h.q, h.r), z0 = (globalThis.__rrZoom0 ??= (m.cam?.view?.zoom ?? 1.2)), zoom = z0 * zoomK;
  m.setView({ x: w.x, y: w.y, zoom }, { ms: 0 });
  const a = m.project(w.x, w.y), b = m.project(w.x + 100, w.y + 100);
  if (a && b) { const kx = (b.x - a.x) / 100, ky = (b.y - a.y) / 100; m.setView({ x: w.x - (at[0] - a.x) / kx, y: w.y - (at[1] - a.y) / ky, zoom }, { ms: 0 }); }
}, [zoomK, at]);
const mouseAway = page => page.mouse.move(2, 2).catch(() => {});

// One turn of goal-playtest.mjs's "active" scripted player (play(), strategy 'active'), run in the page against the page's
// own world: build, train, muster, then march every ready host on the nearest rival castle it outnumbers.
const playTurn = (page, traceOn = false) => page.evaluate(async traceOn => {
  const D = globalThis.__wyllsDemo, G = D.modules['fgeo.mjs'], live = await D.world();
  const st = (globalThis.__rrPlay ??= { built: new Set(), dest: new Map(), far: new Set() });
  const s = live.summary(), m = s.me, g = s.goal, b = s.turn;
  if (!m || g.result) return { done: !!g.result };
  const depart = g.war?.rules?.departStamina ?? 74;
  const out = [];
  const go = (name, d, pv) => { const r = live.order(name, d, pv); if (r?.ok) out.push(name); return r ?? {}; };
  for (const [i, item] of [0, 3, 0].entries()) if (!st.built.has(i) && go('Build', { item }, { p: m.village[0], q: m.village[1] }).ok) st.built.add(i);
  for (const n of [1000, 800, 600, 400, 300, 200]) if (go('Train', { unit: 0, n }, null).ok) break;
  const reserve = live.summary().me.reserve[0];
  if (reserve >= 200) go('Muster', { unit: 0, troops: Math.min(reserve, 30_000), tile: m.tile }, { p: m.village[0], q: m.village[1] });
  const mine = g.player, home = G.tileHex(m.village[0], m.village[1], m.tile);
  const standing = c => live.province(c.p, c.q).entries.filter(e => e.state === 1 && e.tile === c.tile);
  const foes = c => standing(c).filter(e => e.faction !== mine).reduce((a, e) => a + Math.floor(e.troops / 1000), 0);
  const ours = c => standing(c).filter(e => e.faction === mine).reduce((a, e) => a + Math.floor(e.troops / 1000), 0);
  const onCastle = h => g.castles.find(c => c.p === h.province[0] && c.q === h.province[1] && c.tile === h.tile);
  const ready = m.hosts.filter(h => h.state === 1 && h.unit === 0 && h.stamina >= depart && h.readyBell <= b && !m.marches.some(x => x.host === h.id) && h.troops >= 100 && !onCastle(h)).sort((x, y) => y.troops - x.troops);
  const d = c => { const h = G.tileHex(c.p, c.q, c.tile); return G.hexDistance(h.q, h.r, home.q, home.r); };
  const key = c => `${c.p},${c.q},${c.tile}`;
  const coming = c => m.marches.filter(x => st.dest.get(x.host) === key(c)).length;
  const send = (h, c) => { const r = live.testPlay.march(h.id, { p: c.p, q: c.q, tile: c.tile }); if (r?.ok) { st.dest.set(h.id, key(c)); out.push('March'); } else if (r?.code === 'Path') st.far.add(`${c.p},${c.q}`); return !!r?.ok; };
  const pool = [...ready];
  // (readme-shots-win) the hold: with the need of rival flag castles in hand, every ready host goes to the weakest of them
  // (its standing troops plus the hosts on their way), so an AI march does not break a hold before its 24 turns are up
  const held = g.castles.filter(c => c.holder === mine && c.nation !== mine);
  if (held.length >= (g.need ?? 3)) {
    const strength = new Map(held.map(c => [key(c), ours(c) + m.marches.filter(x => st.dest.get(x.host) === key(c)).reduce((a, x) => a + (m.hosts.find(h => h.id === x.host)?.troops ?? 0), 0)]));
    while (pool.length) {
      const c = held.reduce((a, x) => (strength.get(key(x)) < strength.get(key(a)) ? x : a)), h = pool.shift();
      if (send(h, c)) strength.set(key(c), strength.get(key(c)) + h.troops);
    }
  }
  for (const c of g.castles.filter(c => c.holder === mine && c.nation !== mine && ours(c) < 150 && !coming(c))) { const h = pool.shift(); if (!h) break; send(h, c); }
  for (const c of g.castles.filter(c => c.nation !== mine && c.holder !== mine && !coming(c) && !st.far.has(`${c.p},${c.q}`)).sort((x, y) => d(x) - d(y))) {
    const want = foes(c) * 1.3 + 50, total = pool.reduce((a, h) => a + h.troops, 0);
    if (total < want) continue;
    let sent = 0;
    while (sent < want && pool.length) { const h = pool.shift(); if (send(h, c)) sent += h.troops; }
    break;
  }
  const trace = traceOn ? { cs: g.castles.map(c => `${c.nation}:${c.holder}@${c.since ?? '-'}/${foes(c)}+${ours(c)}`).join(' '), hosts: m.hosts.map(h => `${h.troops}${onCastle(h) ? 'c' : ''}${h.state}s${h.stamina}`).join(','), res: `${m.reserve[0]} stores ${JSON.stringify(m.stores)}`, prog: JSON.stringify(g.progress?.find(x => x.nation === mine)) } : null;
  return { done: false, T: g.war?.T ?? null, out, trace };
}, traceOn);

// ================================================================== desktop
if (opt.only !== 'phone') {
  const { context, page } = await open({ w: 1440, h: 900, phone: false }), t = tools(page);
  await t.join(ME);
  say('joined', ME);
  // the village's tile buildings: every building the stores pay for now, on its best tile (the world's own order API)
  for (const item of [0, 1, 2, 3]) say('build', item, JSON.stringify(await page.evaluate(async item => { const live = await globalThis.__wyllsDemo.world(); try { const x = await live.order('Build', { item }, null); return x?.error ?? 'ok'; } catch (e) { return String(e?.message ?? e).slice(0, 60); } }, item)));
  let T = 0, allied = false;
  for (let i = 0; i < 120; i++) {
    const r = await playTurn(page, !!process.env.RR_TRACE);
    if (r.done) break;
    T = r.T ?? T;
    if (r.trace) say(`T${T}`, r.out.join(','), '|', r.trace.cs, '| hosts', r.trace.hosts, 'res', r.trace.res, r.trace.prog);
    if (!allied && T >= 11) {
      allied = true;
      for (const n of [0, 1, 2, 3, 4, 5].filter(x => x !== ME)) {
        const a = await page.evaluate(async to => (await (await fetch('/gw/f/sample/pact', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ op: 'offer', to, kind: 'ally', share_pct: 35 }) })).json()), n);
        say('ally offer to', n, a.ok ? 'sent' : a.code);
      }
    }
    await t.skip(1);
    if (T === 22) {
      await sleep(2500);
      await fly(page, 1.7, [1440 * 0.56, 900 * 0.55]); await sleep(1800); await mouseAway(page);
      // (readme-shots-1216) the village's tile captions ("Food +5", fx/stage.mjs playPlotYields) stand 1.2 s after a toll; the
      // turns skipped here come faster than that, so the last turn's captions faded under the new ones (the label drawn
      // twice) or the "Turn N" banner stood over the village. Wait (≤ 15 s, the page's own clock) for a toll whose
      // captions stand alone: the banner gone and each caption once, then let them finish rising.
      const alone = await page.waitForFunction(() => {
        const tags = [...document.querySelectorAll('.fx-tag .fx-tag-text')].map(e => e.textContent).filter(t => /\+\d/.test(t));
        return tags.length > 0 && new Set(tags).size === tags.length && !document.querySelector('#bell-toll')?.children.length;
      }, null, { timeout: 15_000, polling: 50 }).then(() => true, () => false);
      if (alone) await sleep(550);
      say('village captions alone', alone);
      await page.screenshot({ path: `${opt.shots}/desk-village.png` });
      await fly(page, 1, [1440 * 0.56, 900 * 0.55]); await sleep(1200);
      // the diplomacy card of an allied nation (a flag of the war strip's nations row)
      const ally = await t.live((w, me) => (w.goal().pact?.pacts ?? []).filter(p => p.kind === 'ally' && (p.a === me || p.b === me)).map(p => (p.a === me ? p.b : p.a))[0] ?? null, ME);
      const target = ally ?? (ME + 1) % 6;
      await page.locator(`#demo-goal [data-pact-nation="${target}"]`).first().click({ timeout: 5_000 }).catch(e => say('pact click', String(e).slice(0, 80)));
      await sleep(1200); await mouseAway(page);
      await page.screenshot({ path: `${opt.shots}/desk-diplomacy.png` });
      await page.keyboard.press('Escape').catch(() => {}); await sleep(400);
      say('stills at T22; ally', ally);
    }
    if (T === 33) {   // the wider map: the village, its neighbours, the alliance lines (after the turn's banners)
      await fly(page, 0.55, [1440 * 0.6, 900 * 0.55]); await sleep(6000); await mouseAway(page);
      await page.screenshot({ path: `${opt.shots}/desk-map.png` });
      await fly(page, 1, [1440 * 0.56, 900 * 0.55]); await sleep(800);
    }
  }
  const g = await t.goal();
  say('result', JSON.stringify({ state: g.result?.state, timeout: g.result?.timeout, nations: g.result?.nations, T: g.result ? g.result.bell - g.posted : null }));
  await page.locator('#demo-result.dr-war').waitFor({ state: 'visible', timeout: 30_000 }).catch(() => {});
  await sleep(1500);
  await page.locator('#demo-result [data-dw="skip"]').click().catch(() => {});
  await sleep(1200); await mouseAway(page);
  await page.screenshot({ path: `${opt.shots}/desk-result.png` });
  await page.locator('#demo-result').screenshot({ path: `${opt.shots}/desk-result-box.png` }).catch(() => {});
  await page.locator('#demo-result .dr-acts [data-dw="card"]').click().catch(() => {});
  await page.locator('#dw-share').waitFor({ state: 'visible', timeout: 10_000 }).catch(() => {});
  const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 15_000 }).catch(() => null), page.locator('#dw-share [data-dw="png"]').click().catch(() => {})]);
  if (dl) { const p = await dl.path(); if (p) writeFileSync(`${opt.shots}/desk-result-card.png`, await readFile(p)); say('card', dl.suggestedFilename()); }
  await context.close();
}

// ================================================================== phone 390×844
if (opt.only !== 'desk') {
  const { context, page } = await open({ w: 390, h: 844, phone: true }), t = tools(page);
  await t.join(ME);
  for (const item of [0, 1]) await page.evaluate(async item => { const live = await globalThis.__wyllsDemo.world(); try { await live.order('Build', { item }, null); } catch { /* */ } }, item);
  await t.skip(6);
  await sleep(6000);   // (the turn banner gone)
  await page.screenshot({ path: `${opt.shots}/phone-folded.png` });
  // (readme-refresh-1217) a toll's "Turn N" banner (#bell-toll, shown after a short delay) could stand over the opened card
  // and hide its prize line: wait (≤ 15 s + 10 s, the page's own clock) for one banner to show and go, so the next toll is a
  // whole turn away, then open the card.
  const BANNER = '#bell-toll.fx-banner-host:not([hidden])';
  const shown = await page.waitForSelector(BANNER, { timeout: 15_000 }).then(() => true, () => false);
  const gone = shown && await page.waitForSelector(BANNER, { state: 'detached', timeout: 10_000 }).then(() => true, () => false);
  say('phone banner shown/gone', shown, gone);
  await page.locator('#demo-goal.dg-is-war [data-dg="fold"]').first().click({ timeout: 5_000 }).catch(() => {});
  await sleep(1200);
  await page.screenshot({ path: `${opt.shots}/phone-card.png` });
  await context.close();
}

await browser.close();
say(`off-site requests ${offSite.length}; page errors ${problems.length}${problems.length ? `: ${[...new Set(problems)].slice(0, 3).join(' | ')}` : ''}`);
