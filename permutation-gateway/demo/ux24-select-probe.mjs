// ㉔-1 選択 evidence: one march through the walletless demo's own controls, photographed in the five states of the
// Nov 7 page (通常・選択・行動可能・命令済み・敵対) plus a refused tap, each in colour, grayscale and a deuteranopia
// simulation (Machado, Oliveira & Fernandes 2009, severity 1.0, an SVG feColorMatrix over the page).
//   OUT=<dir> [MOB=1] [LANG2=ja|en] [PORT=41851] node demo/ux24-select-probe.mjs      (after node demo/build.mjs)
// Prints the host bar's buttons and every order's answer; the shots go to OUT.
import { chromium } from 'playwright-core';
import { serveStatic } from './serve.mjs';
import { muted } from '../../scripts/browser/muted.mjs';
const OUT = process.env.OUT, MOB = process.env.MOB === '1', LANG = process.env.LANG2 || 'en';
const sleep = ms => new Promise(r => setTimeout(r, ms));
const srv = await serveStatic({ dir: new URL('dist', import.meta.url).pathname, port: Number(process.env.PORT ?? 41851), prefix: '/wylls/' });
const b = await chromium.launch(muted());
const ctx = await b.newContext(MOB ? { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 1, locale: LANG==='ja'?'ja-JP':'en-US' } : { viewport: { width: 1440, height: 900 }, locale: LANG==='ja'?'ja-JP':'en-US' });
const page = await ctx.newPage();
page.on('pageerror', e => console.log('PAGEERR', e.message));
await page.goto(srv.url + 'frontier/index.html?lang=' + LANG);
await page.locator('[data-act="pick-faction"]').first().waitFor({ timeout: 30000 });
await page.locator('[data-act="pick-faction"]').nth(1).click();
await page.locator('[data-stable="join-go"]:not([disabled])').first().click();
for (let i = 0; i < 100; i++) { if ((await page.evaluate(async () => (await globalThis.__wyllsDemo.world()).summary().me))) break; await sleep(250); }
await sleep(3000);

const say=console.log; const mod = name => `new URL(${JSON.stringify(name)}, location.href).href`;
const summary = () => page.evaluate(async () => (await globalThis.__wyllsDemo.world()).summary());
async function press(sel, { timeout = 8_000 } = {}) {
  const l = page.locator(sel).first(), t0 = Date.now();
  for (;;) {
    try { await l.waitFor({ state: 'attached', timeout: 1_000 }); await l.evaluate(el => el.scrollIntoView({ block: 'center' })); await l.click({ timeout: 1_500 }); return true; } catch { if (Date.now() - t0 > timeout) return false; await sleep(150); }
  }
}
const tab = async name => {
  const open = await page.evaluate(async ([n, m]) => { const { FS } = globalThis.__wyllsDemo.modules['fstate.mjs'] ?? await import(eval(m)); return FS.tab === n && document.getElementById('panel')?.dataset.drawer === 'open'; }, [name, mod('fstate.mjs')]);
  return open || press(`#tabs [data-tab="${name}"]`);
};
const unfold = key => page.evaluate(k => { const d = document.querySelector(`details[data-fold="${k}"]`); if (d && !d.open) d.open = true; return !!d; }, key);
async function orders() { return page.evaluate(async () => (await globalThis.__wyllsDemo.world()).orders.map(o => ({ name: o.name, ok: o.ok, code: o.code ?? null }))); }
async function order(what, name, doIt) {
  const before = (await orders()).length;
  let pressed = false;
  for (let attempt = 0; attempt < 3 && !pressed; attempt++) {
    if (attempt) { await page.keyboard.press('Escape').catch(() => {}); await press('[data-act="drawer-close"]', { timeout: 1_500 }); await sleep(800); }
    pressed = await doIt();
  }
  if (pressed === false) { say(`    ${what}: NOT PRESSED`); return false; }
  for (let i = 0; i < 60; i++) { if ((await orders()).length > before) break; await sleep(100); }
  const o = (await orders()).slice(before).find(x => x.name === name);
  say(`    ${what}: ${o ? (o.ok ? 'accepted' : `REFUSED ${o.code}`) : 'NOT SENT'}`);
  return !!o?.ok;
}
const UNIT = ['Spearman', 'Archer', 'Horseman', 'Pikeman', 'Crossbowman', 'Knight', 'Scout'];
/** Fill one of the village drawer's forms and press its submit in the same task (the drawer re-renders every second). */
async function fillAndSubmit(formId, fold, unit, field, n, timeout = 25_000) {
  const t0 = Date.now();
  for (;;) {
    await tab('holding');
    await unfold(fold);
    const ok = await page.evaluate(([id, unit, field, n]) => {
      const f = document.getElementById(id); if (!f) return false;
      const r = f.querySelector(`input[name="unit"][value="${unit}"]`); if (!r) return false;
      r.checked = true; r.dispatchEvent(new Event('change', { bubbles: true }));
      f.elements[field].value = String(n); f.elements[field].dispatchEvent(new Event('input', { bubbles: true }));
      const b = f.querySelector('button[type="submit"]'); if (!b || b.disabled) return false;
      b.scrollIntoView({ block: 'center' }); b.click(); return true;
    }, [formId, unit, field, n]);
    if (ok) return true;
    if (Date.now() - t0 > timeout) return false;
    await sleep(300);
  }
}
const train = (unit, n) => order(`train ${n} ${UNIT[unit]}`, 'Train', () => fillAndSubmit('hp-train', 'v-train', unit, 'n', n));
const muster = (unit, troops) => order(`form a host of ${troops} ${UNIT[unit]}`, 'Muster', () => fillAndSubmit('hp-muster', 'v-muster', unit, 'troops', troops));
const _mc = host => order('march the host on the camp (sealed in this browser)', 'Depart', async () => {
  await tab('hosts');
  if (!(await press(`[data-act="compose"][data-host="${host}"]:not([disabled])`))) return false;
  await page.locator('#mc-title').waitFor({ timeout: 8_000 }).catch(() => {});
  if (!(await press('[data-act="dest-quick"]'))) return false;
  return press('[data-act="march-send"]:not([disabled])', { timeout: 25_000 });
});
/** Where a tile is seen now (viewport px), once the camera rests (playthrough.mjs's tileAt, with page-relative imports). */
async function tileAt(at) {
  return page.evaluate(async at => {
    const rel = n => new URL(n, location.href).href;
    if (!window.__map) {
      const mods = globalThis.__wyllsDemo.modules;
      const { FrontierMap } = mods['map/fmap.mjs'] ?? await import(rel('map/fmap.mjs'));
      const P = FrontierMap.prototype, draw = P.draw;
      P.draw = function (...a) { window.__map = this; return draw.apply(this, a); };
      for (let i = 0; i < 80 && !window.__map; i++) { window.dispatchEvent(new Event('resize')); await new Promise(r => setTimeout(r, 50)); }
    }
    const m = window.__map, frame = () => new Promise(r => requestAnimationFrame(r));
    for (let still = 0, i = 0; still < 10 && i < 400; i++) { await frame(); still = m.cam.moving || m.reachFly ? 0 : still + 1; }
    const mods2 = globalThis.__wyllsDemo.modules;
    const { tileHex } = mods2['fgeo.mjs'] ?? await import(rel('fgeo.mjs'));
    const { project } = mods2['../map.mjs'] ?? await import(rel('../map.mjs'));
    const h = tileHex(at.p, at.q, at.tile), c = project(h.q, h.r);
    return m.project(c.x, c.y);
  }, at);
}


// ---- the five states (Nov 7 page: 通常・選択・行動可能・命令済み・敵対), each in colour, grayscale and a deuteranopia simulation
// (Machado, Oliveira & Fernandes 2009, severity 1.0, applied as an SVG feColorMatrix over the whole page)
await page.evaluate(() => { const ns = 'http://www.w3.org/2000/svg'; const s = document.createElementNS(ns, 'svg'); s.setAttribute('width', 0); s.setAttribute('height', 0); s.style.position = 'absolute';
  s.innerHTML = '<filter id="ux24-deut" color-interpolation-filters="linearRGB"><feColorMatrix type="matrix" values="0.367322 0.860646 -0.227968 0 0  0.280085 0.672501 0.047413 0 0  -0.011820 0.042940 0.968881 0 0  0 0 0 1 0"/></filter>'; document.body.appendChild(s); });
const VIEWS = [['colour', ''], ['gray', 'grayscale(1)'], ['deut', 'url(#ux24-deut)']];
async function shot(name) {
  for (const [v, f] of VIEWS) { await page.evaluate(f => { document.documentElement.style.filter = f; }, f); await page.screenshot({ path: `${OUT}/${name}-${v}.png` }); }
  await page.evaluate(() => { document.documentElement.style.filter = ''; });
}
const bar = () => page.evaluate(() => [...document.querySelectorAll('#hand [data-act], .hand-bar [data-act], [data-act^="hand-"]')].filter(e => e.offsetParent).map(e => `${e.dataset.act}:${(e.innerText || '').replace(/\s+/g, ' ').trim().slice(0, 40)}${e.classList.contains('off') ? ' (off)' : ''}`));
await train(0, 400); await muster(0, 300);
let host = null; for (let i = 0; i < 240 && !host; i++) { const s = await summary(); host = s.me.hosts.find(h => h.state === 1 && s.turn >= h.fromBell); if (host) { host.p = host.province[0]; host.q = host.province[1]; } else await sleep(250); }
say('host', JSON.stringify(host));
await page.keyboard.press('Escape'); await press('[data-act="drawer-close"]', { timeout: 1500 });
for (let i = 0; i < 4; i++) await page.locator('[data-act="mile-close"]').first().click({ timeout: 800 }).catch(() => {});
await sleep(1200);
await tileAt({ p: host.p, q: host.q, tile: host.tile });
await shot('1-normal');
const tokXY = () => page.evaluate((id) => { const m = window.__map; const t = (m.art?.tokens ?? []).find(t => (t.hosts ?? []).map(String).includes(String(id)) && !t.character); if (!t) return null; const k = m.standAt(t.x, t.y)?.k ?? 1; const a = m.project(t.x, t.y); const s = (t.size ?? 30) * m.cam.drawn.zoom * k; return { x: a.x, y: a.y - s * 0.5 }; }, host.id);
const tok = await tokXY(); say('tok', JSON.stringify(tok));
if (MOB) await page.touchscreen.tap(tok.x, tok.y); else await page.mouse.click(tok.x, tok.y);
await sleep(1600);
await shot('2-selected');
say('BAR-selected', JSON.stringify(await bar()));
const kinds = await page.evaluate(() => { const A = window.__map.source?.()?.actions; if (!A) return null; const n = {}; for (const t of A.tiles ?? []) n[t.kind] = (n[t.kind] ?? 0) + 1; return { mode: A.mode, n }; });
say('lit', JSON.stringify(kinds));
// a tile the host cannot enter (water / mountain in its province): the answer must be on the map
const geo = await page.evaluate(async (h) => { const live = await globalThis.__wyllsDemo.world(); const pv = live.province(h.p, h.q); const { TILE_OFFSETS, hexDistance } = globalThis.__wyllsDemo.modules['fgeo.mjs']; const o = TILE_OFFSETS[h.tile];
  const all = [...Array(61).keys()], d = t => hexDistance(TILE_OFFSETS[t].q, TILE_OFFSETS[t].r, o.q, o.r);
  const free = all.filter(t => ((pv.passableMask >> BigInt(t)) & 1n) && !pv.sites.slice(0, pv.siteCount).includes(t) && !pv.entries.some(e => e.state && e.tile === t)).sort((a, b) => d(a) - d(b));
  const blocked = all.filter(t => !((pv.passableMask >> BigInt(t)) & 1n)).sort((a, b) => d(a) - d(b));
  const me = live.summary().me, mine = me.nation;
  const rivals = []; for (let j = 0; j < pv.siteCount; j++) { const m = pv.siteMirror?.[j]; if (m && m.state === 1 && m.faction !== mine && pv.sites[j] !== h.tile) rivals.push({ tile: pv.sites[j], faction: m.faction }); }
  return { free: free[6], blocked: blocked[0] ?? null, rivals, mine, meKeys: Object.keys(me) }; }, host);
say('geo', JSON.stringify(geo));
const tapAt = async xy => { if (MOB) await page.touchscreen.tap(xy.x, xy.y); else await page.mouse.click(xy.x, xy.y); };
if (geo.blocked !== null) { const bxy = await tileAt({ p: host.p, q: host.q, tile: geo.blocked }); await tapAt(bxy); await sleep(500); await shot('2b-unreachable-tap'); say('PANEL-unreach', await page.evaluate(() => document.getElementById('panel')?.innerText.slice(0, 300))); }
// back to the host: select it again
if ((await page.evaluate(() => window.__map.source?.()?.actions?.mode)) !== 'select') { const t2 = await tokXY(); await tapAt(t2); await sleep(1200); }
await shot('2c-blocked-now');
for (let i = 0; i < 300; i++) { const ok = await page.evaluate(() => { const b = document.querySelector('[data-act="hand-march"]'); return !!b && !b.classList.contains('off') && window.__map.source?.()?.actions?.mode === 'select'; }); if (ok) break; await sleep(200); }
const xy2 = await tileAt({ p: host.p, q: host.q, tile: geo.free });
if (!MOB) { await page.mouse.move(xy2.x, xy2.y); await sleep(900); await shot('3-actionable-hover'); }
await tapAt(xy2); await sleep(1500);
await shot('3b-order-card');
say('PANEL-order', await page.evaluate(() => document.getElementById('panel')?.innerText.replace(/\s+/g, ' ').slice(0, 500)));
const sendOk = await press('[data-act="march-send"]:not([disabled])', { timeout: 6000 });
say('send', sendOk); await sleep(250);
await shot('4a-ordered-pending');
for (let i = 0; i < 40; i++) { const o = (await orders()).find(o => o.name === 'Depart'); if (o) break; await sleep(100); }
await sleep(1800);
await shot('4b-ordered-accepted');
say('orders', JSON.stringify(await orders()));
// the host's bar once its march is sealed (命令済み): what it says and offers
{ const t3 = await tokXY(); if (t3) { await tapAt(t3); await sleep(1200); await shot('4c-ordered-host'); say('BAR-ordered', JSON.stringify(await bar())); } else say('BAR-ordered', 'no token (host away)'); }
await page.keyboard.press('Escape').catch(() => {});
// 敵対: a rival nation's village in this province, tapped
const sm = await summary();
say('nbrs', JSON.stringify(sm.neighbours.slice(0, 4).map(n => [n.village, n.tile, n.nation, n.state])));
const vp = page.viewportSize(); let nb = null, bd = Infinity;
for (const r of geo.rivals) { const at = { p: host.p, q: host.q, tile: r.tile }; const xy = await tileAt(at); const d = Math.hypot(xy.x - vp.width / 2, xy.y - vp.height * 0.45); say('cand', r.tile, Math.round(xy.x), Math.round(xy.y)); if (xy.x > 40 && xy.x < vp.width - 40 && xy.y > 200 && xy.y < vp.height - 260 && d < bd) { bd = d; nb = at; } }
say('rival', JSON.stringify(nb), 'camp', JSON.stringify(sm.camp));
const rv = nb;
if (rv) { const rxy = await tileAt({ p: rv.p, q: rv.q, tile: rv.tile }); await tapAt(rxy); await sleep(1500); await shot('5-hostile'); say('PANEL-hostile', await page.evaluate(() => document.getElementById('panel')?.innerText.replace(/\s+/g, ' ').slice(0, 400))); }
else say('no rival village');
if (sm.camp?.state === 1) { const cxy = await tileAt({ p: host.p, q: host.q, tile: sm.camp.tile }); await tapAt(cxy); await sleep(1500); await shot('5b-hostile-camp'); say('PANEL-camp', await page.evaluate(() => document.getElementById('panel')?.innerText.replace(/\s+/g, ' ').slice(0, 300))); }
await b.close(); await srv.close?.();
