#!/usr/bin/env node
// WYL-16 (3) bigger hosts + idle micro-animations + the screen shake switch (owner r0ze 2026-12-07, inbox
// 2026-12-07-2021-r0ze-characters-effects.md). Headless Chromium (muted) on the REAL Pages host name (dist/ routed in the
// browser as smoke-plots.mjs does: no socket, every other request refused). Visual only: the world's numbers are not read
// for any judgement except where hosts stand.
//
//   node wyl16-units-check.mjs [--dir dist] [--view 1440x900,390x844] [--shots DIR] [--perf]
//
// Premise (test only): after joining, `testPlay.standHost` stands hosts of all eight kinds and five nations on open tiles,
// on a rival village and on buildings (`testPlay.plotsFill`) near the viewer's village; fog is switched off by the
// player's own setting (FS.ui.fog) so every figure is in sight.
//
//   U1  FILL: a host alone on open ground fills 76–96 % of its hex (the figure's height BY MINI_EXTENT over the hex's
//       projected height, on the tilted board), at zoom 1, 1.4 and 2.2 (before: about 45–60 %). This is the token's
//       size times a constant, not the drawn pixels: the sheets' figures measure 72–101 % at zoom 1 and 76–107 % at 2.2
//       by kind (61–78 % / 62–84 % with the mobs-v1 pack) — verify-pr575 F-2, numbers in people/hoststage.mjs HOST_FILL
//   U2  SHARED: a host beside a village or a building, or sharing its tile, is drawn smaller than one alone (≤ 70 %),
//       and one on a building's tile stands off its centre (in front of the building)
//   U3  IDLE: with full motion the standing figures breathe (the canvas is asked for a breath's stretch, about the feet,
//       several times a frame); a page with prefers-reduced-motion (--reduced context) asks for none
//   U4  SHAKE: More → settings has "Screen shake" On/Off; Off is saved (FS.ui.shake) and survives a reload
//   U5  (--perf) frame times with the hosts in view: p50 / p95 / long frames > 50 ms, printed (headless: no gate)
//   U6  no page error, no request off the host
import { chromium } from 'playwright-core';
import { muted } from '../../scripts/browser/muted.mjs';
import { parseArgs } from 'node:util';
import { mkdirSync } from 'node:fs';
import { readFile, stat } from 'node:fs/promises';
import { extname, join, normalize, resolve, sep } from 'node:path';
import { TYPES } from './serve.mjs';

const { values: opt } = parseArgs({ options: {
  dir: { type: 'string', default: new URL('dist', import.meta.url).pathname }, origin: { type: 'string', default: 'https://r0ze998.github.io' }, prefix: { type: 'string', default: '/wylls/' },
  view: { type: 'string', default: '1440x900,390x844' }, shots: { type: 'string' }, perf: { type: 'boolean', default: false }, reduced: { type: 'string', default: '1440x900' },
} });
const say = (...a) => console.log(...a), sleep = ms => new Promise(r => setTimeout(r, ms));
const fails = [];
let TAG = '';
const check = (ok, what) => { say(`  ${ok ? 'ok  ' : 'FAIL'} [${TAG}] ${what}`); if (!ok) fails.push(`[${TAG}] ${what}`); };
if (opt.shots) mkdirSync(opt.shots, { recursive: true });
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

// the hosts stood for the pictures: [nation, unit (0 spearman … 7 settler), tile] in the viewer's province (1, 1)
const STAND = [[4, 2, 6], [2, 5, 7], [1, 1, 9], [3, 0, 9], [5, 3, 11], [0, 4, 12], [3, 6, 2], [1, 7, 19], [2, 0, 13], [5, 2, 13], [4, 0, 20], [2, 3, 21]];
// (in the page) every host token's figure height over its hex's projected height, by the sheets' measured extents
const FILL = () => {
  const m = globalThis.__wyllsMap, M = globalThis.__wyllsDemo.modules, P = M['../map.mjs'].project, G = M['fgeo.mjs'];
  const EXT = { spearman: 0.531, archer: 0.45, horseman: 0.638, pikeman: 0.512, crossbowman: 0.431, knight: 0.638, scout: 0.45, settler: 0.419 }, CELL = (2 / 0.95) * 1.15;
  return (m.art?.tokens ?? []).filter(t => !t.character && t.size).map(t => {
    const h = G.tileHex(t.p, t.q, t.tile), c = P(h.q, h.r);
    const ys = [0, 1, 2, 3, 4, 5].map(i => { const a = Math.PI / 6 + i * Math.PI / 3; return m.project(c.x + Math.cos(a) * 44, c.y + Math.sin(a) * 44 * 0.76).y; });
    const hexH = Math.max(...ys) - Math.min(...ys), k = m.standAt(t.x, t.y)?.k ?? 1, z = m.cam.drawn.zoom;
    return { kind: t.kind, tile: t.tile, village: !!t.village, groups: t.groups ?? 1, fill: (EXT[t.kind] * CELL * t.size * z * k) / hexH, off: Math.hypot(t.x - c.x, t.y - c.y) / 44 };
  });
};

const browser = await chromium.launch(muted({ headless: true }));
const runs = [...opt.view.split(',').map(view => ({ view, reduced: false })), ...(opt.reduced ? [{ view: opt.reduced, reduced: true }] : [])];
for (const { view, reduced } of runs) {
  const [vw, vh] = view.split('x').map(Number), phone = vw < 800;
  TAG = `${view}${reduced ? '-reduced' : ''}`;
  say(`\n== ${TAG}`);
  const ctx = await browser.newContext({ viewport: { width: vw, height: vh }, ...(phone ? { isMobile: true, hasTouch: true, deviceScaleFactor: 3 } : {}), locale: 'en-US', timezoneId: 'UTC', serviceWorkers: 'block', reducedMotion: reduced ? 'reduce' : 'no-preference' });
  await ctx.route('**/*', route);
  // U3: count the breath's stretch (a scale a little taller and a little narrower than 1) the canvas is asked for
  await ctx.addInitScript(() => {
    globalThis.__breaths = 0;
    const P = CanvasRenderingContext2D.prototype, scale = P.scale;
    P.scale = function (sx, sy) { if (sy > 1 && sy < 1.03 && sx < 1 && sx > 0.98) globalThis.__breaths++; return scale.call(this, sx, sy); };
  });
  const page = await ctx.newPage(), problems = [];
  page.on('pageerror', e => problems.push(`page error: ${e.message}`));
  page.on('console', m => { if (m.type() === 'error' && !/AudioContext/.test(m.text())) problems.push(`console: ${m.text()}`); });
  const shot = async (name, clipAt = null) => {
    if (!opt.shots) return;
    let clip;
    if (clipAt) { const cw = Math.min(vw, 640), ch = Math.min(vh, 440); clip = { x: Math.max(0, Math.min(vw - cw, clipAt.x - cw / 2)), y: Math.max(0, Math.min(vh - ch, clipAt.y - ch * 0.55)), width: cw, height: ch }; }
    await page.screenshot({ path: `${opt.shots}/${TAG}-${name}.png`, ...(clip ? { clip } : {}) }).catch(() => {});
  };
  const look = async (tile, zoom) => {
    const at = await page.evaluate(([tile, zoom]) => { const M = globalThis.__wyllsDemo.modules, h = M['fgeo.mjs'].tileHex(1, 1, tile), c = M['../map.mjs'].project(h.q, h.r); globalThis.__wyllsMap.setView({ x: c.x, y: c.y, zoom }); return c; }, [tile, zoom]);
    await sleep(1600);
    return page.evaluate(c => globalThis.__wyllsMap.project(c.x, c.y), at);
  };
  const press = async (sel, ms = 6000) => { const l = page.locator(sel).first(); try { await l.waitFor({ state: 'visible', timeout: ms }); if (phone) await l.tap({ timeout: 3000 }); else await l.click({ timeout: 3000 }); return true; } catch { return false; } };
  try {
    await page.goto(`${o}${pre}?lang=en`);
    await page.locator('[data-act="pick-faction"]').first().waitFor({ state: 'visible', timeout: 30_000 });
    for (let i = 0; i < 40 && await page.evaluate(() => !!document.getElementById('demo-cover')); i++) await sleep(250);
    await page.locator('[data-act="pick-faction"]').nth(0).evaluate(e => e.click());
    await page.locator('[data-stable="join-go"]:not([disabled])').first().click({ timeout: 30_000 });
    for (let i = 0; i < 120; i++) { if (await page.evaluate(async () => (await globalThis.__wyllsDemo.world()).goal()?.posted != null)) break; await sleep(250); }
    await sleep(1500);
    for (let i = 0; i < 4; i++) { await page.locator('[data-act="drawer-close"]').first().click({ timeout: 1000 }).catch(() => {}); await sleep(250); }
    // premise: fog off (the player's setting), buildings on the tiles a Farm could take, hosts of every kind stood
    const premise = await page.evaluate(async (stand) => {
      const w = await globalThis.__wyllsDemo.world(), FS = globalThis.__wyllsDemo.modules['fstate.mjs'].FS;
      FS.ui.fog = false;
      const plots = w.testPlay.plotsFill(0), built = (plots.tiles ?? []).filter(x => x.p === 1 && x.q === 1 && x.tile !== 5).map(x => x.tile);
      const extra = built.slice(0, 2).map((tile, i) => [i ? 5 : 3, i ? 2 : 0, tile]);
      const stood = [...extra, ...stand.filter(([, , t]) => !built.includes(t))].map(([f, u, tile]) => w.testPlay.standHost({ faction: f, unit: u, troops: 150 + f * 50, p: 1, q: 1, tile }).ok);
      globalThis.__wyllsMap.invalidate();
      return { built, stood };
    }, STAND);
    check(premise.stood.every(Boolean) && premise.stood.length >= 10, `premise: ${premise.stood.length} hosts stood, buildings on tiles ${premise.built.join(',')}`);
    await page.evaluate(() => { for (const id of ['demo-goal', 'demo-wait']) { const e = document.getElementById(id); if (e) e.style.visibility = 'hidden'; } });
    await page.locator('.hand [data-act="hand-close"]').first().click({ timeout: 1500 }).catch(() => {});
    if (!reduced) {
      await look(7, 1); await sleep(1500);   // (the first frames after the premise: the sheets load)
      for (const z of [1, 1.4, 2.2]) {
        const at = await look(7, z);
        const f = await page.evaluate(FILL);
        const alone = f.filter(t => !t.village && t.groups === 1), shared = f.filter(t => t.village || t.groups > 1);
        const lo = Math.min(...alone.map(t => t.fill)), hi = Math.max(...alone.map(t => t.fill));
        check(alone.length >= 5 && lo >= 0.76 && hi <= 0.96, `U1 zoom ${z}: ${alone.length} hosts alone fill ${(lo * 100).toFixed(0)}–${(hi * 100).toFixed(0)} % of their hex (${alone.map(t => `${t.kind} ${(t.fill * 100).toFixed(0)}`).join(', ')})`);
        check(shared.length >= 3 && shared.every(t => t.fill <= 0.7), `U2 zoom ${z}: ${shared.length} beside a village / building or sharing fill ≤ 70 % (${shared.map(t => `${t.kind}@${t.tile}${t.village ? 'v' : ''} ${(t.fill * 100).toFixed(0)}`).join(', ')})`);
        const onBuilt = f.filter(t => premise.built.includes(t.tile));
        check(onBuilt.length > 0 && onBuilt.every(t => t.off > 0.4), `U2 zoom ${z}: on a building's tile the host stands off its centre (${onBuilt.map(t => t.off.toFixed(2)).join(', ')} R)`);
        await shot(`afield-z${z}`, at);
        if (z === 2.2) { await shot('rival-village-z2.2', await look(13, 2.2)); if (premise.built[0] !== undefined) await shot('building-z2.2', await look(premise.built[0], 2.2)); }
      }
    } else await look(7, 1.4);
    // U3: breaths over 2 s
    await look(7, 1.4);
    const b0 = await page.evaluate(() => globalThis.__breaths); await sleep(2000); const b1 = await page.evaluate(() => globalThis.__breaths);
    if (reduced) check(b1 - b0 === 0, `U3 reduced motion: no breath asked for in 2 s (${b1 - b0})`);
    else check(b1 - b0 > 20, `U3 full motion: the standing figures breathe (${b1 - b0} stretches in 2 s)`);
    if (opt.perf && !reduced) for (const z of [1, 1.4, 2.2]) {
      await look(7, z);
      const r = await page.evaluate(() => new Promise(res => { const d = []; let last = performance.now(); const t0 = last; const f = now => { d.push(now - last); last = now; if (now - t0 < 6000) requestAnimationFrame(f); else res(d); }; requestAnimationFrame(f); }));
      const s = [...r].sort((a, b) => a - b), p = q => s[Math.floor(q * (s.length - 1))];
      say(`  perf [${TAG}] zoom ${z}: ${r.length} frames in 6 s (${(r.length / 6).toFixed(1)} fps) p50 ${p(0.5).toFixed(1)} ms p95 ${p(0.95).toFixed(1)} ms max ${s[s.length - 1].toFixed(1)} ms, long > 50 ms: ${r.filter(x => x > 50).length}`);
    }
    // U4: the shake switch (once, desktop)
    if (!phone && !reduced) {
      for (let i = 0; i < 3 && !(await page.locator('[data-act="fx-shake"][data-v="off"]').count()); i++) { await page.locator('#tabs [data-act="tab"][data-tab="more"]').evaluate(e => e.click()).catch(() => {}); await sleep(700); }
      const row = await page.evaluate(() => { const b = document.querySelector('[data-act="fx-shake"]'); const g = b?.closest('[role="group"]'); return g ? { label: g.getAttribute('aria-label'), on: !!g.querySelector('[data-v="on"][aria-pressed="true"]') } : null; });
      check(row?.label === 'Screen shake' && row.on, `U4 More → settings shows "Screen shake", On by default (${JSON.stringify(row)})`);
      await page.locator('[data-act="fx-shake"][data-v="off"]').first().evaluate(e => e.click());
      await sleep(500);
      await shot('settings-shake');
      const saved = await page.evaluate(() => globalThis.__wyllsDemo.modules['fstate.mjs'].FS.ui.shake);
      await page.reload(); await page.waitForFunction(() => globalThis.__wyllsDemo?.modules?.['fstate.mjs']?.FS?.ui, null, { timeout: 30_000 }).catch(() => {});
      await sleep(1500);
      const after = await page.evaluate(() => globalThis.__wyllsDemo.modules['fstate.mjs'].FS.ui?.shake ?? null);
      check(saved === 'off' && after === 'off', `U4 Off is saved and survives a reload (${saved} → ${after})`);
    }
  } catch (e) { check(false, `run: ${e.message.split('\n')[0]}`); }
  check(problems.length === 0, `U6 no page error${problems.length ? `: ${problems.slice(0, 3).join(' | ')}` : ''}`);
  await ctx.close();
}
check(offsite.length === 0, `U6 no request off the host${offsite.length ? `: ${offsite.slice(0, 3).join(' ')}` : ''}`);
await browser.close();
say(fails.length ? `\n${fails.length} FAILED` : '\nall passed');
process.exit(fails.length ? 1 : 0);
