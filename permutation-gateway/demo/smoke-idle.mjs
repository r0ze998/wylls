#!/usr/bin/env node
// demo-overlay-perf (verify-pr336 Q-V336-1): the demo's overlays (camp markers, goal card + castle flags, travelers) are
// placed again only when something moved (src/redraw.mjs) — before, three always-on requestAnimationFrame loops read
// the page's boxes and hit-tested it every frame (≈115 forced layouts/s on a resting page). BEFORE joining, headless
// Chromium on the REAL Pages host name (dist/ routed in the browser as smoke-trav-place.mjs does: no socket, every other
// request refused and counted). The start button is never pressed: only the page's load-time Ed25519 test signs
// (counted apart, as smoke.mjs does); any other signature or private key fails the run.
//
//   node smoke-idle.mjs --pre-join [--dir dist] [--view 390x844,1280x800] [--lang en,ja] [--origin URL --prefix /wylls/]
//
// Per context (touch below 1000 px wide):
//   I1  the overlays run on change (`__wyllsDemoRedraw.mode`), not every frame
//   I2  resting page, 6 s: the overlays run in at most IDLE_SHARE of the browser's frames, and the page lays out at most
//       LAYOUT_PER_FRAME times a frame (CDP Performance metrics; before: every frame, ≈2.3 layouts a frame pre-join)
//   I2b resting: no overlay layer is rebuilt with the very markup it already shows (before: the camp markers, every frame —
//       innerHTML read back never equals the SVG written, <path/> comes back as <path></path>)
//   I3  a hidden tab: no overlay frame in 1.5 s; shown again: placed within 500 ms
//   I4  a pan of the map: each camp marker on screen sits where the map shows its tile (±1 px) two frames after the last
//       move, and the markers did move (the check is not empty: counted over all contexts)
import { chromium } from 'playwright-core';
import { parseArgs } from 'node:util';
import { readFile, stat } from 'node:fs/promises';
import { extname, join, normalize, resolve, sep } from 'node:path';
import { TYPES } from './serve.mjs';
import { muted } from '../../scripts/browser/muted.mjs';

export const IDLE_SHARE = 0.6, LAYOUT_PER_FRAME = 0.5;
const { values: opt } = parseArgs({ options: {
  dir: { type: 'string', default: new URL('dist', import.meta.url).pathname }, origin: { type: 'string', default: 'https://r0ze998.github.io' }, prefix: { type: 'string', default: '/wylls/' },
  lang: { type: 'string', default: 'en' }, view: { type: 'string', default: '390x844,1280x800' }, 'pre-join': { type: 'boolean', default: false },
} });
if (!opt['pre-join']) { console.error('smoke-idle.mjs runs only before joining: pass --pre-join'); process.exit(2); }
const say = (...a) => console.log(...a), sleep = ms => new Promise(r => setTimeout(r, ms));
const fails = [];
const o = new URL(opt.origin).origin, root = resolve(opt.dir) + sep, pre = `/${String(opt.prefix).replace(/^\/+|\/+$/g, '')}/`.replace('//', '/');
const offsite = [];
const file = async rel => { const full = normalize(join(root, rel)); return full.startsWith(root) && (await stat(full).catch(() => null))?.isFile() ? full : null; };
const route = async r => {
  const u = new URL(r.request().url());
  if (u.origin !== o) { if (!/^(?:data|blob):/.test(u.protocol)) offsite.push(u.href); return r.abort('blockedbyclient'); }
  let rel = u.pathname.startsWith(pre) ? decodeURIComponent(u.pathname.slice(pre.length)) : null;
  if (rel !== null && (rel === '' || rel.endsWith('/'))) rel += 'index.html';
  const full = rel === null ? null : await file(rel);
  if (full) return r.fulfill({ status: 200, contentType: TYPES[extname(full)] ?? 'application/octet-stream', body: await readFile(full) });
  return r.fulfill({ status: 404, contentType: 'text/plain', body: 'not found' });
};

async function run(view, lang, browser) {
  const [width, height] = view.split('x').map(Number), touch = width < 1000, TAG = `${view} ${lang}`, out = [];
  const check = (ok, what) => { out.push(`${ok ? 'ok  ' : 'FAIL'} [${TAG}] ${what}`); if (!ok) fails.push(`[${TAG}] ${what}`); };
  const context = await browser.newContext({ viewport: { width, height }, ...(touch ? { isMobile: true, hasTouch: true } : {}), locale: lang === 'ja' ? 'ja-JP' : 'en-US', timezoneId: 'UTC', serviceWorkers: 'block' });
  await context.route('**/*', route);
  // signatures (smoke-trav-place.mjs): the load-time test (seed 0x07, fixed text) apart from every other; other private keys listed
  await context.addInitScript(() => {
    globalThis.__smokeFrames = 0; const f = () => { globalThis.__smokeFrames++; requestAnimationFrame(f); }; requestAnimationFrame(f);
    const S = globalThis.SubtleCrypto?.prototype; if (!S?.sign || !S?.importKey) return;
    const PRE = 'Wylls demo preflight', preKeys = new WeakSet();
    const bytes = d => { try { return d instanceof ArrayBuffer ? new Uint8Array(d) : ArrayBuffer.isView(d) ? new Uint8Array(d.buffer, d.byteOffset, d.byteLength) : null; } catch { return null; } };
    const SEEDS = { 7: 'preflight', 17: 'dev', 34: 'session' };
    const seedOf = d => { const b = bytes(d); if (!b || b.length !== 48) return null; const x = b.subarray(16); return x.every(y => y === x[0]) ? SEEDS[x[0]] ?? null : null; };
    const importKey = S.importKey, generateKey = S.generateKey, sign = S.sign;
    globalThis.__smokeSigns = 0; globalThis.__smokePreflight = 0; globalThis.__smokeOtherKeys = [];
    S.importKey = async function (...a) {
      const k = await importKey.apply(this, a);
      const priv = a[0] === 'pkcs8' || (a[0] === 'jwk' && a[1]?.d != null);
      if (priv) { const seed = a[0] === 'pkcs8' ? seedOf(a[1]) : null; if (seed === 'preflight') preKeys.add(k); else if (!seed) globalThis.__smokeOtherKeys.push(`importKey ${a[0]}`); }
      return k;
    };
    if (generateKey) S.generateKey = function (...a) { globalThis.__smokeOtherKeys.push(`generateKey ${a[0]?.name ?? a[0]}`); return generateKey.apply(this, a); };
    S.sign = function (...a) {
      let txt = null; try { txt = new TextDecoder('utf-8', { fatal: true }).decode(bytes(a[2])); } catch {}
      if (txt === PRE && preKeys.has(a[1])) globalThis.__smokePreflight++; else globalThis.__smokeSigns++;
      return sign.apply(this, a);
    };
  });
  const page = await context.newPage(), problems = [];
  page.on('pageerror', e => problems.push(`page error: ${e.message}`));
  page.on('console', m => { if (m.type() === 'error') problems.push(`console: ${m.text()}`); });
  const cdp = await context.newCDPSession(page);
  await cdp.send('Performance.enable');
  const metrics = async () => Object.fromEntries((await cdp.send('Performance.getMetrics')).metrics.map(x => [x.name, x.value]));
  await page.goto(`${o}${pre}frontier/index.html?lang=${lang}`);
  await page.locator('[data-act="pick-faction"]').first().waitFor({ state: 'visible', timeout: 30_000 });
  await page.locator('#demo-camps').waitFor({ state: 'attached', timeout: 10_000 });
  // (the map instance, from the bundle's own FrontierMap: its draws are wrapped once more to learn it)
  await page.evaluate(() => { const P = globalThis.__wyllsDemo.modules['map/fmap.mjs'].FrontierMap.prototype, d = P.draw; P.draw = function (...a) { globalThis.__smokeMap = this; return d.apply(this, a); }; });
  await sleep(3000);
  const stats = { checked: 0, moved: 0 };

  // ---- I1
  const mode = await page.evaluate(() => globalThis.__wyllsDemoRedraw?.mode ?? 'none');
  check(mode === 'on-change', `I1 the overlays run on change (${mode})`);

  // ---- I2: a resting page
  const red = () => page.evaluate(() => [globalThis.__wyllsDemoRedraw?.frames ?? null, globalThis.__smokeFrames, { ...(globalThis.__wyllsDemoRedraw?.why ?? {}) }]);
  await page.evaluate(() => {
    const ids = ['demo-camps', 'demo-castles', 'demo-travelers', 'demo-goal', 'demo-trav-list'], last = new Map(ids.map(i => [i, document.getElementById(i)?.innerHTML]));
    globalThis.__smokeSame = {};
    globalThis.__smokeObs = new MutationObserver(rs => {
      const hit = new Set(rs.filter(r => r.type === 'childList').map(r => r.target).filter(t => ids.includes(t.id)));
      for (const t of hit) { if (t.innerHTML === last.get(t.id)) globalThis.__smokeSame[t.id] = (globalThis.__smokeSame[t.id] ?? 0) + 1; last.set(t.id, t.innerHTML); }
    });
    for (const i of ids) { const e = document.getElementById(i); if (e) globalThis.__smokeObs.observe(e, { childList: true }); }
  });
  const [f0, b0, w0] = await red(), m0 = await metrics();
  await sleep(6000);
  const [f1, b1, w1] = await red(), m1 = await metrics();
  const browserFrames = b1 - b0, overlayFrames = f0 === null ? browserFrames : f1 - f0, layouts = m1.LayoutCount - m0.LayoutCount;
  const why = Object.entries(w1).map(([k, v]) => [k, v - (w0[k] ?? 0)]).filter(x => x[1]).map(x => x.join(' ')).join(', ');
  check(overlayFrames <= IDLE_SHARE * browserFrames, `I2 resting: overlays ran in ${overlayFrames} of ${browserFrames} frames (≤ ${IDLE_SHARE}; woken by: ${why || '-'})`);
  const same = await page.evaluate(() => { globalThis.__smokeObs.disconnect(); return globalThis.__smokeSame; });
  check(Object.keys(same).length === 0, `I2b resting: no overlay layer rebuilt with what it already shows (${Object.entries(same).map(x => x.join(' ×')).join(', ') || 'none'})`);
  check(layouts <= LAYOUT_PER_FRAME * browserFrames, `I2 resting: ${layouts} layouts in ${browserFrames} frames (${(layouts / Math.max(1, browserFrames)).toFixed(2)} a frame, ≤ ${LAYOUT_PER_FRAME})`);

  // ---- I3: hidden, shown again
  const hid = await page.evaluate(async () => {
    const R = globalThis.__wyllsDemoRedraw; if (!R) return null;
    Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'hidden' });
    document.dispatchEvent(new Event('visibilitychange'));
    await new Promise(r => setTimeout(r, 100));
    const a = R.frames;
    // (the page keeps changing meanwhile: a node, as a turn's notice would)
    const n = document.createElement('div'); document.getElementById('frontier').appendChild(n);
    await new Promise(r => setTimeout(r, 1500));
    const hiddenFrames = R.frames - a;
    n.remove();
    delete document.visibilityState;
    document.dispatchEvent(new Event('visibilitychange'));
    const b = R.frames;
    await new Promise(r => setTimeout(r, 500));
    return { hiddenFrames, shownFrames: R.frames - b };
  });
  check(!!hid && hid.hiddenFrames === 0, `I3 a hidden tab: no overlay frame in 1.5 s (${hid?.hiddenFrames ?? 'no loop'})`);
  check(!!hid && hid.shownFrames > 0, `I3 shown again: placed within 500 ms (${hid?.shownFrames ?? 'no loop'} frames)`);

  // ---- I4: a pan; then every camp marker on screen is where the map shows its tile
  const before = await page.evaluate(() => [...document.querySelectorAll('#demo-camps .demo-camp')].map(e => `${e.dataset.camp}@${e.style.left},${e.style.top}`));
  const cx = Math.round(width * 0.5), cy = Math.round(height * 0.62);
  for (const [dx, dy] of [[-90, -40], [70, 50]]) {
    if (touch) {
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: cx, y: cy }] });
      for (let s = 1; s <= 12; s++) { await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: cx + (dx * s) / 12, y: cy + (dy * s) / 12 }] }); await sleep(16); }
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    } else {
      await page.mouse.move(cx, cy); await page.mouse.down();
      for (let s = 1; s <= 12; s++) { await page.mouse.move(cx + (dx * s) / 12, cy + (dy * s) / 12); await sleep(16); }
      await page.mouse.up();
    }
    await sleep(900);   // the camera's glide after the finger lifts
  }
  const at = await page.evaluate(async () => {
    const M = globalThis.__wyllsDemo.modules, map = globalThis.__smokeMap, fr = () => new Promise(r => requestAnimationFrame(r));
    await fr(); await fr();
    const rows = [];
    for (const e of document.querySelectorAll('#demo-camps .demo-camp')) {
      const [p, q, tile] = e.dataset.camp.split(',').map(Number), h = M['fgeo.mjs'].tileHex(p, q, tile), w = M['../map.mjs'].project(h.q, h.r), s = map.project(w.x, w.y);
      rows.push({ id: e.dataset.camp, dx: Math.abs(parseFloat(e.style.left) - Math.round(s.x)), dy: Math.abs(parseFloat(e.style.top) - Math.round(s.y)), now: `${e.dataset.camp}@${e.style.left},${e.style.top}` });
    }
    return rows;
  });
  const off = at.filter(r => r.dx > 1 || r.dy > 1);
  stats.checked = at.length; stats.moved = at.filter(r => !before.includes(r.now)).length;
  check(off.length === 0, `I4 after a pan, each camp marker on its tile (${at.length} on screen, ${stats.moved} moved; off: ${off.map(r => `${r.id} ${r.dx},${r.dy}`).join(' ') || '-'})`);

  const s = await page.evaluate(() => [globalThis.__smokeSigns, globalThis.__smokePreflight, globalThis.__smokeOtherKeys]);
  check(s[0] === 0 && s[1] <= 1, `nothing signed but the load-time preflight (other ${s[0]}, preflight ${s[1]})`);
  check(s[2].length === 0, `no private key but the fixed sample seeds (${s[2].join(', ') || 'none'})`);
  check(problems.length === 0, `no console / page errors ${[...new Set(problems)].slice(0, 4).join(' | ')}`);
  await context.close();
  return { out, stats };
}

const browser = await chromium.launch(muted({ headless: true }));
const results = [];
// (one context at a time: the frame counts are the point)
for (const v of opt.view.split(',')) for (const l of opt.lang.split(',')) {
  const r = await run(v, l, browser).catch(e => { fails.push(`[${v} ${l}] ${e.message.split('\n')[0]}`); return { out: [`FAIL [${v} ${l}] ${e.message.split('\n')[0]}`], stats: {} }; });
  for (const x of r.out) say(x);
  results.push(r.stats);
}
await browser.close();
const ok = (c, w) => { say(`${c ? 'ok  ' : 'FAIL'} ${w}`); if (!c) fails.push(w); };
const moved = results.reduce((n, s) => n + (s.moved ?? 0), 0);
ok(moved > 0, `I4 is not empty: ${moved} camp marker(s) moved with the pan and were checked, over ${results.length} contexts`);
ok(offsite.length === 0, `no request left the host (${offsite.length})`);
say(fails.length ? `\n${fails.length} check(s) failed` : '\nall overlay redraw checks passed');
process.exit(fails.length ? 1 : 0);
