// MOCK renderer (bld-design): serves the built demo (permutation-gateway/demo/dist) on 127.0.0.1:<port>/play/ and this
// folder at /play/mock/, then screenshots (1) the tile sheet and (2) the REAL demo map with mock buildings drawn on
// real tiles of the guest's village, and the placement lens (the map's own pickTile highlight + yield badges).
// Muted headless Chromium, a throwaway context; nothing is saved. Usage (from permutation-gateway/demo after node build.mjs):
//   node ../../docs/frontier/buildings-on-tiles/mock/render.mjs --port 41752 --out <dir>
import { chromium } from 'playwright-core';
import { readFile } from 'node:fs/promises';
import { parseArgs } from 'node:util';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { serveStatic } from '../../../../permutation-gateway/demo/serve.mjs';
import { muted } from '../../../../scripts/browser/muted.mjs';
const HERE = dirname(fileURLToPath(import.meta.url));
const { values: opt } = parseArgs({ options: { port: { type: 'string', default: '41752' }, out: { type: 'string', default: '.' }, nation: { type: 'string', default: '1' }, only: { type: 'string', default: '' } } });
const sleep = ms => new Promise(r => setTimeout(r, ms));
const srv = await serveStatic({ dir: join(HERE, '../../../../permutation-gateway/demo/dist'), port: Number(opt.port), prefix: '/play/' });
const browser = await chromium.launch(muted({ headless: true }));
const TYPES = { '.mjs': 'text/javascript', '.html': 'text/html', '.js': 'text/javascript' };
try {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2, locale: 'en-US', timezoneId: 'UTC', serviceWorkers: 'block' });
  await ctx.route('**/play/mock/**', async r => { const name = new URL(r.request().url()).pathname.split('/play/mock/')[1]; const ext = name.slice(name.lastIndexOf('.')); try { r.fulfill({ status: 200, contentType: TYPES[ext] ?? 'application/octet-stream', body: await readFile(join(HERE, name)) }); } catch { r.fulfill({ status: 404, body: 'nf' }); } });
  const page = await ctx.newPage();
  page.on('pageerror', e => console.log('pageerror', e.message));
  if (!opt.only || opt.only === 'sheet') {
    await page.goto(`http://127.0.0.1:${opt.port}/play/mock/sheet.html`);
    await page.waitForFunction(() => document.title === 'ready', null, { timeout: 30000 });
    await page.locator('#c').screenshot({ path: join(opt.out, 'mock-tile-sheet.png') });
    console.log('sheet ok');
  }
  if (!opt.only || opt.only === 'map') {
    await page.goto(`http://127.0.0.1:${opt.port}/play/frontier/index.html`);
    await page.locator('[data-act="pick-faction"]').nth(Number(opt.nation)).click({ timeout: 30000 });
    await page.locator('[data-stable="join-go"]:not([disabled])').first().click({ timeout: 30000 });
    for (let i = 0; i < 120; i++) { if (await page.evaluate(async () => !!(await globalThis.__wyllsDemo.world()).summary().me)) break; await sleep(250); }
    await sleep(2500);
    // close the first-village card and notices, stop the clock so the picture holds still
    await page.evaluate(async () => { (await globalThis.__wyllsDemo.world()).pause(true); });
    for (let i = 0; i < 4; i++) { await page.keyboard.press('Escape').catch(() => {}); await sleep(200); }
    await page.evaluate(() => { for (const s of ['[data-act="drawer-close"]', '[data-act="feed-dismiss"]', '[data-act="hand-close"]']) document.querySelectorAll(s).forEach(b => b.click?.()); });
    await sleep(800);
    await page.evaluate(async () => {
      const mods = globalThis.__wyllsDemo.modules, { FrontierMap } = mods['map/fmap.mjs'];
      const P = FrontierMap.prototype, draw = P.draw;
      P.draw = function (...a) { window.__map = this; const r = draw.apply(this, a); try { window.__mockPaint?.(this); } catch (e) { console.log(e); } return r; };
      for (let i = 0; i < 80 && !window.__map; i++) { window.dispatchEvent(new Event('resize')); await new Promise(r => setTimeout(r, 50)); }
    });
    const plan = await page.evaluate(async () => {
      const live = await globalThis.__wyllsDemo.world(), s = live.summary(), G = globalThis.__wyllsDemo.modules['fgeo.mjs'];
      const [p, q] = s.me.village, h = G.tileHex(p, q, s.me.tile), T = ['grassland', 'plains', 'forest', 'hills', 'mountain', 'water'];
      const DIRS = [[1, 0], [1, -1], [0, -1], [-1, 0], [-1, 1], [0, 1]];
      const at = (hq, hr) => { const L = G.locate(hq, hr), pv = live.province(L.p, L.q); return pv ? { p: L.p, q: L.q, tile: L.idx, hq, hr, t: T[pv.terrain[L.idx]], res: pv.resource[L.idx] } : null; };
      const ring1 = DIRS.map(([a, b]) => at(h.q + a, h.r + b)).filter(Boolean);
      const ring2 = []; for (let dq = -2; dq <= 2; dq++) for (let dr = Math.max(-2, -dq - 2); dr <= Math.min(2, -dq + 2); dr++) { if (Math.max(Math.abs(dq), Math.abs(dr), Math.abs(dq + dr)) === 2) { const x = at(h.q + dq, h.r + dr); if (x) ring2.push(x); } }
      return { home: { p, q, tile: s.me.tile, hq: h.q, hr: h.r }, faction: s.me.nation, ring1, ring2 };
    });
    console.log(JSON.stringify(plan.ring1.map(t => t.t)), JSON.stringify(plan.ring2.map(t => t.t)));
    // place: one per tile on ring 1 (the hamlet's land), the best-fitting kind first; a plot under way on ring 2
    const FIT = { farm: ['grassland', 'plains'], lumber: ['forest'], quarry: ['hills'], mine: ['hills', 'mountain'], mint: ['plains', 'grassland'], library: ['grassland', 'plains'] };
    const open = plan.ring1.filter(t => t.t !== 'water' && t.t !== 'mountain');
    const want = ['lumber', 'farm', 'library', 'mint', 'farm', 'quarry'];
    const placed = [];
    for (const k of want) { const i = open.findIndex(t => FIT[k].includes(t.t)); const j = i >= 0 ? i : 0; if (!open.length) break; placed.push({ ...open[j], kind: k, level: k === 'farm' && placed.some(x => x.kind === 'farm') ? 2 : 1 }); open.splice(j, 1); }
    const r2open = plan.ring2.filter(t => t.t !== 'water' && t.t !== 'mountain');
    if (r2open[0]) placed.push({ ...r2open[0], kind: 'plot', share: 0.6 });
    console.log('placed', JSON.stringify(placed.map(x => `${x.kind}@${x.t}`)));
    await page.evaluate(async ({ placed, faction, home }) => {
      const { paintBuildingTile } = await import(new URL('../mock/tileart.mjs', location.href).href);
      const mods = globalThis.__wyllsDemo.modules, { project } = mods['../map.mjs'], G = mods['fgeo.mjs'];
      window.__mockPaint = m => {
        const g = m.canvas.getContext('2d'), d = m.dpr();
        g.save(); g.setTransform(d, 0, 0, d, 0, 0);
        const list = placed.map(t => { const c = project(t.hq, t.hr), a = m.project(c.x, c.y, { box: true }), b = m.project(c.x + 44, c.y, { box: true }); return { ...t, x: a.x, y: a.y, u: Math.hypot(b.x - a.x, b.y - a.y) }; }).sort((a, b) => a.y - b.y);
        for (const t of list) paintBuildingTile(g, t.x, t.y, t.u, { kind: t.kind, level: t.level ?? 1, faction, own: true, share: t.share ?? 0 });
        if (window.__mockBadges) for (const t of window.__mockBadges) { const c = project(t.hq, t.hr), a = m.project(c.x, c.y, { box: true }), b = m.project(c.x + 44, c.y, { box: true }), u = Math.hypot(b.x - a.x, b.y - a.y); const w = Math.max(54, t.text.length * 8.4), h = 24, x = a.x - w / 2, y = a.y - u * 0.15 - h / 2; g.fillStyle = t.best ? 'rgba(20,52,46,.94)' : 'rgba(20,32,30,.86)'; g.strokeStyle = t.best ? '#f6dc8a' : 'rgba(222,238,150,.9)'; g.lineWidth = t.best ? 2.4 : 1.4; g.beginPath(); g.roundRect?.(x, y, w, h, 7); g.fill(); g.stroke(); g.fillStyle = t.best ? '#f6dc8a' : '#eef3d8'; g.font = '700 14px system-ui, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(t.text, a.x, y + h / 2 + 1); }
        g.restore();
      };
      const m = window.__map; const c = project(home.hq, home.hr);
      m.flyTo?.({ x: c.x + 10, y: c.y - 10, zoom: m.cam.view.zoom * 1.45 }, 10, { seat: true });
      m.invalidate?.();
    }, { placed, faction: plan.faction, home: plan.home });
    await sleep(2500);
    await page.evaluate(() => window.__map.invalidate?.());
    await sleep(600);
    await page.screenshot({ path: join(opt.out, 'mock-village-buildings.png') });
    // the placement lens: pick a Farm → the map's own pick highlight on the free tiles + predicted yield badges
    const free = [...plan.ring1, ...plan.ring2].filter(t => t.t !== 'water' && t.t !== 'mountain' && !placed.some(x => x.hq === t.hq && x.hr === t.hr));
    const YIELD = t => (t.t === 'grassland' ? 15 : t.t === 'plains' ? 14 : 12) + (t.res === 1 ? 3 : 0);
    const ranked = free.filter(t => Math.max(Math.abs(t.hq - plan.home.hq), Math.abs(t.hr - plan.home.hr), Math.abs(t.hq + t.hr - plan.home.hq - plan.home.hr)) <= 2).map(t => ({ ...t, y: YIELD(t) })).sort((a, b) => b.y - a.y);
    await page.evaluate(async ({ ranked }) => {
      window.__mockBadges = ranked.map((t, i) => ({ hq: t.hq, hr: t.hr, text: `+${t.y} food`, best: i === 0 }));
      window.__map.pickTile({ kind: 'muster', tiles: ranked.map(t => ({ p: t.p, q: t.q, tile: t.tile })), label: 'Build a Farm: choose a tile' });
    }, { ranked });
    await sleep(2200);
    await page.evaluate(() => window.__map.invalidate?.());
    await sleep(600);
    await page.screenshot({ path: join(opt.out, 'mock-placement-lens.png') });
    console.log('map ok', ranked.length, 'candidates');
  }
} finally { await browser.close(); await srv.close?.(); }
