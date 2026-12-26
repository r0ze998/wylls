#!/usr/bin/env node
// The walletless demo's smoke (headless Chromium, playwright-core): the built static bundle (dist/) served by a plain
// static server under a path prefix, played through the page's own controls.
//
//   node smoke.mjs [--dir dist] [--port 0] [--prefix /play/] [--lang en|ja] [--shots DIR] [--loop] [--headed]
//                  [--origin https://r0ze998.github.io --prefix /wylls/ --path frontier/index.html] [--mobile] [--act]
//                  [--pre-join] [--camps [--reload] [--battle-fx off]] [--cpu-throttle N]
//
// --origin: no server; the browser fetches dist/ AT THAT ORIGIN (Playwright routes it, a missing path gets dist/404.html
// as GitHub Pages answers): the page runs on the real host name, not a loopback one, in a secure context. Every other
// request is refused and counted. A fresh profile, no extension, no injected wallet (fix-demo-wallet-p0: every earlier
// run was on 127.0.0.1, where the page offers its test Dev Wallet by the loopback host name; GitHub Pages is not one).
// --path: the entry under the prefix ('' = the prefix itself, which redirects to frontier/index.html).
// --mobile: a phone viewport (390×844, touch). --act: after the village, one order (train) must be accepted.
// --pre-join: stop once the start button is shown; never press it, so nothing is signed (the PR-CI run, owner Q-FDW-1 B,
// 2026-11-28 08:30). The page still derives the Dev Wallet's PUBLIC key from the sample world's fixed seed (the one
// approved exception to key-free CI, docs/ci/KEY-FREE-CI.ja.md); every crypto.subtle.sign call is counted and must be 0.
// --camps (demo-npc-camps): after the village, train 500 Spearmen, form one host and march it on the nearest bandit camp
// (a map tap on its tile); the clash clears it, the loot reaches the village, the report says it; the camp's tile card
// says its loot; --reload then reloads the page and the saved world keeps the camps (cleared, comeback turn, loot).
// --pre-join always checks the camps are on the map (18, the season record's `sample.camps`), signing nothing.
// Always: no wallet prompt ("connect a wallet", "No wallet found", ウォレットをつなぐ…) at any step, and the page plays
// as the demo's own Dev Wallet.
//
// The page runs from its esbuild bundle: the page's modules are reached through __wyllsDemo.modules (the bundle's
// own instances; importing fstate.mjs by URL would load a second, idle copy).
// Asserts: cold load → the nation picker answers within 10 s; the Relations button stands still and a real click on it is
// its own (never the map's), before joining and after (fix-relations2); one click → a village (time measured); no request
// leaves the static host (no devnet, no RPC, no herald/relay server: every /h and /gw read is answered in the page);
// no console error, no page error, no HTTP error. With --loop (the 1–3 min loop): train, form a host, march it on the
// province's camp, the clash is resolved (the rules kernel) and its report opens; the land owned by the viewer's nation.
import { chromium } from 'playwright-core';
import { mkdirSync, writeFileSync } from 'node:fs';
import { parseArgs } from 'node:util';
import { readFile, stat } from 'node:fs/promises';
import { extname, join, normalize, resolve, sep } from 'node:path';
import { serveStatic, TYPES } from './serve.mjs';
import { REL_LIMIT, REL_SETTLE, REL_WINDOW, judgeRelations } from './smoke-rel-judge.mjs';
import { hexDistance } from '../../permutation-server/web/frontier/fgeo.mjs';
import { muted } from '../../scripts/browser/muted.mjs';

/** dist/ served at `origin` + `prefix` inside the browser (no socket): `{url, route, offsite, close()}`. */
function routedHost(origin, prefix) {
  const o = new URL(origin).origin, root = resolve(opt.dir) + sep, pre = `/${String(prefix).replace(/^\/+|\/+$/g, '')}/`.replace('//', '/');
  const offsite = [];
  const file = async rel => { const full = normalize(join(root, rel)); return full.startsWith(root) && (await stat(full).catch(() => null))?.isFile() ? full : null; };
  const route = async r => {
    const u = new URL(r.request().url());
    if (u.origin !== o) { if (!/^(?:data|blob):/.test(u.protocol)) offsite.push(u.href); return r.abort('blockedbyclient'); }
    let rel = u.pathname.startsWith(pre) ? decodeURIComponent(u.pathname.slice(pre.length)) : null;
    if (rel !== null && (rel === '' || rel.endsWith('/'))) rel += 'index.html';
    const full = rel === null ? null : await file(rel);
    if (full) return r.fulfill({ status: 200, contentType: TYPES[extname(full)] ?? 'application/octet-stream', body: await readFile(full) });
    const nf = await file('404.html');
    return r.fulfill({ status: 404, contentType: nf ? TYPES['.html'] : 'text/plain', body: nf ? await readFile(nf) : 'not found' });
  };
  return { url: `${o}${pre}`, route, offsite, close: async () => {} };
}

const { values: opt } = parseArgs({ options: {
  dir: { type: 'string', default: new URL('dist', import.meta.url).pathname }, port: { type: 'string', default: '0' }, prefix: { type: 'string', default: '/play/' },
  lang: { type: 'string', default: 'en' }, shots: { type: 'string' }, loop: { type: 'boolean', default: false }, claim: { type: 'boolean', default: false }, headed: { type: 'boolean', default: false },
  origin: { type: 'string' }, path: { type: 'string', default: '' }, mobile: { type: 'boolean', default: false }, act: { type: 'boolean', default: false }, 'pre-join': { type: 'boolean', default: false },
  camps: { type: 'boolean', default: false }, reload: { type: 'boolean', default: false }, 'battle-fx': { type: 'string', default: '' },
  width: { type: 'string', default: '1440' }, height: { type: 'string', default: '900' }, budget: { type: 'string', default: '10000' }, nation: { type: 'string', default: '1' },
  'cpu-throttle': { type: 'string', default: '' },
} });
const JA = opt.lang === 'ja';
const say = (...a) => console.log(...a);
const sleep = ms => new Promise(r => setTimeout(r, ms));
const fails = [];
const check = (ok, what) => { say(`${ok ? 'ok  ' : 'FAIL'} ${what}`); if (!ok) fails.push(what); };
if (opt.shots) mkdirSync(opt.shots, { recursive: true });
const TAGNAME = `${opt.lang}${opt.mobile ? '-mobile' : ''}${opt.path ? '-' + opt.path.replace(/\W+/g, '_') : ''}`;
const shot = async (page, name) => { if (opt.shots) await page.screenshot({ path: `${opt.shots}/${TAGNAME}-${name}.png` }); };

const srv = opt.origin ? routedHost(opt.origin, opt.prefix) : await serveStatic({ dir: opt.dir, port: Number(opt.port), prefix: opt.prefix });
const browser = await chromium.launch(muted({ headless: !opt.headed }));
const view = opt.mobile ? { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 } : { viewport: { width: Number(opt.width), height: Number(opt.height) } };
const context = await browser.newContext({ ...view, locale: JA ? 'ja-JP' : 'en-US', timezoneId: 'UTC', serviceWorkers: 'block' });
if (srv.route) await context.route('**/*', srv.route);
// count every signature the page makes (its Dev Wallet signs in the window: session.mjs keyFromSeed → subtle.sign;
// workers are not counted); --pre-join requires 0, except the one load-time test below (owner Q-FDW-2 = A, 2026-11-28),
// and lets the page hold private keys only from the fixed sample seeds named in docs/ci/KEY-FREE-CI.ja.md
await context.addInitScript(() => {
  const S = globalThis.SubtleCrypto?.prototype; if (!S?.sign || !S?.importKey) return;
  // The demo's load-time Ed25519 test (src/boot.mjs cryptoCheck) is counted apart, and only when BOTH match: the key was
  // imported from the fixed throwaway seed 32 × 0x07 (pkcs8 = 16-byte prefix + seed) and the message is this fixed text.
  // Any other key or message is an ordinary signature.
  const PRE = 'Wylls demo preflight', preKeys = new WeakSet();
  // the fixed seeds a pre-join page may import: 0x07 the load-time test, 0x11 DEV_SEED, 0x22 SESSION_SEED
  // (permutation-gateway/screens/world.mjs viewer(): public keys only)
  const SEEDS = { 7: 'preflight', 17: 'dev', 34: 'session' };
  const bytes = d => { try { return d instanceof ArrayBuffer ? new Uint8Array(d) : ArrayBuffer.isView(d) ? new Uint8Array(d.buffer, d.byteOffset, d.byteLength) : null; } catch { return null; } };
  const seedOf = d => { const b = bytes(d); if (!b || b.length !== 48) return null; const s = b.subarray(16); return s.every(x => x === s[0]) ? SEEDS[s[0]] ?? null : null; };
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
const page = await context.newPage();
// --cpu-throttle N (local only, not in CI): Chromium's CPU slowed N times (CDP Emulation.setCPUThrottlingRate), a slow runner
if (opt['cpu-throttle']) await (await context.newCDPSession(page)).send('Emulation.setCPUThrottlingRate', { rate: Number(opt['cpu-throttle']) });
const problems = [], offsite = [], seen = [];
page.on('pageerror', e => problems.push(`page error: ${e.message}`));
page.on('console', m => { if (m.type() === 'error') problems.push(`console: ${m.text()}`); });
page.on('response', r => { if (r.status() >= 400) problems.push(`HTTP ${r.status()} ${r.url()}`); });
page.on('request', r => { const u = new URL(r.url()); seen.push(u.href); if (!(u.protocol === 'data:' || u.protocol === 'blob:' || u.href.startsWith(srv.url))) offsite.push(u.href); });

const demo = fn => page.evaluate(fn);
const summary = () => page.evaluate(async () => (await globalThis.__wyllsDemo.world()).summary());
const turnNow = async () => (await summary()).turn;
const mod = name => `new URL(${JSON.stringify(name)}, location.href).href`;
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
const marchCamp = host => order('march the host on the camp (sealed in this browser)', 'Depart', async () => {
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
/** An open tile of the viewer's province next to the village (passable, no village, no camp, nobody on it). */
const openTileNearHome = () => page.evaluate(async () => {
  const live = await globalThis.__wyllsDemo.world(), me = live.summary().me, [p, q] = me.village, pv = live.province(p, q);
  const { TILE_OFFSETS, hexDistance } = globalThis.__wyllsDemo.modules['fgeo.mjs'] ?? await import(new URL('fgeo.mjs', location.href).href);
  const home = TILE_OFFSETS[me.tile], d = t => hexDistance(TILE_OFFSETS[t].q, TILE_OFFSETS[t].r, home.q, home.r);
  const free = [...Array(61).keys()].filter(t => ((pv.passableMask >> BigInt(t)) & 1n) && !pv.sites.slice(0, pv.siteCount).includes(t) && !(pv.camp.state === 1 && pv.camp.tile === t) && !pv.entries.some(e => e.state && e.tile === t));
  const t = free.sort((a, b) => d(a) - d(b))[0];
  return t === undefined ? null : { p, q, tile: t };
});
const marchTile = (host, at) => order(`march the host to the open tile ${at.tile} (land)`, 'Depart', async () => {
  await tab('hosts');
  if (!(await press(`[data-act="compose"][data-host="${host}"]:not([disabled])`))) { say('      (no compose button for the host)'); await shot(page, 'x-land-compose'); return false; }
  await page.locator('#mc-title').waitFor({ timeout: 8_000 }).catch(() => {});
  const xy = await tileAt(at);
  await page.mouse.move(xy.x, xy.y); await page.mouse.down(); await sleep(90); await page.mouse.up();
  await sleep(600);
  await shot(page, 'x-land-picked');
  const ok = await press('[data-act="march-send"]:not([disabled])', { timeout: 25_000 });
  if (!ok) say(`      (the send button stayed disabled after a tap at ${Math.round(xy.x)},${Math.round(xy.y)})`);
  return ok;
});
// ------------------------------------------------------------------ the single-tile claim (demo-claim-1, Q-WD-4)
// The expected numbers are computed here, apart from the page and the world, from the decided rule as frontier-abi states
// it (TERRITORY_V1: cost 10 ore + 2 % per tile owned, rounded down; upkeep 990 milli-food/h a tile + 480 per province
// beyond 3 from the home): the card must say exactly these.
const V1 = { base: 10, bps: 200, flat: 990, perDistance: 480, free: 3 };
const expectOre = k => V1.base + Math.floor((V1.base * k * V1.bps) / 10_000);
const expectUpkeep = ds => ds.reduce((a, d) => a + V1.flat + V1.perDistance * Math.max(0, d - V1.free), 0);
const fmt3 = milli => (milli / 1000).toLocaleString(JA ? 'ja-JP' : 'en-US', { maximumFractionDigits: 3 });
const cardText = () => page.locator('#hp-own-land').first().innerText({ timeout: 800 }).then(t => t.replace(/\s+/g, ' ').trim()).catch(() => '');
const horizonText = () => page.locator('#hp-own-land-horizon').first().innerText({ timeout: 800 }).then(t => t.replace(/\s+/g, ' ').trim()).catch(() => '');
/** The village card with its "Your land" section (a milestone card or a turn banner may sit over the tabs a moment). */
async function openVillageCard() {
  for (let i = 0; i < 40; i++) {
    const close = page.locator('[data-act="mile-close"]');
    if (await close.count()) await close.first().click({ timeout: 1_000 }).catch(() => {});
    await tab('holding');
    if (await page.locator('#hp-land-claim').count()) return true;
    if (i === 10) say(`      (village card not open yet: ${JSON.stringify(await page.evaluate(() => { const { FS } = globalThis.__wyllsDemo.modules['fstate.mjs']; return { tab: FS.tab, drawer: document.getElementById('panel')?.dataset.drawer, hp: !!document.getElementById('hp-wide'), stores: !!document.querySelector('#panel [data-act="harvest"]') }; }))})`);
    await sleep(500);
  }
  return false;
}
/** One claim through the village card: "Claim a tile" on the first open row → the cost → "Claim a tile" in the preview. */
async function claimOne(k, claimed) {
  // (a turn banner or the first-march card can sit over the tabs for a few seconds: open the village until its card is there)
  await openVillageCard();
  const row = page.locator('#hp-land-claim [data-act="territory-tile"]:not([data-confirm]):not([disabled])').first();
  for (let i = 0; i < 240 && !(await row.count()); i++) await sleep(250);
  if (!(await row.count())) { check(false, `claim ${k}: an open "Claim a tile" row on the village card`); await shot(page, `x-claim-${k}-norow`); return null; }
  const where = { p: Number(await row.getAttribute('data-p')), q: Number(await row.getAttribute('data-q')) };
  await row.evaluate(el => el.scrollIntoView({ block: 'center' })); await row.click();
  const pv = page.locator('#hp-tile-preview');
  await pv.waitFor({ state: 'visible', timeout: 5_000 }).catch(() => {});
  const cost = (await pv.innerText().catch(() => '')).replace(/\s+/g, ' ').trim();
  const d = hexDistance(where.p, where.q, ...(await summary()).me.village.slice(0, 2));
  const oreWant = expectOre(k - 1), upWant = fmt3(V1.flat + V1.perDistance * Math.max(0, d - V1.free));
  check(cost.includes(String(oreWant)) && cost.includes(upWant), `claim ${k}: the cost preview for province ${where.p},${where.q} says ${oreWant} ore and ${upWant} food/h: "${cost.slice(0, 140)}"`);
  if (k === 1) await shot(page, '04a-claim-preview');
  const oreBefore = (await summary()).me.stores[3];
  const before = (await summary()).land.tiles.length;
  await press('#hp-tile-preview [data-act="territory-tile"][data-confirm]');
  let land = null;
  for (let i = 0; i < 40; i++) { land = (await summary()).land; if (land.tiles.length > before) break; await sleep(150); }
  const got = land.tiles.length > before ? land.tiles[land.tiles.length - 1] : null;
  check(!!got && got.p === where.p && got.q === where.q, `claim ${k}: the world took tile ${got?.tile} of province ${got?.p},${got?.q}`);
  const oreAfter = (await summary()).me.stores[3];
  // (whole ore as the summary reads it: the store accrues meanwhile, so the difference is the price ±1)
  check(Math.abs(oreBefore - oreAfter - oreWant) <= 1, `claim ${k}: ${oreWant} ore paid from the first village (${oreBefore} → ${oreAfter})`);
  claimed.push(d);
  const want = [fmt3(expectUpkeep(claimed)), String(expectOre(k)), String(k)];
  let text = '';
  for (let i = 0; i < 60; i++) { text = await cardText(); if (want.every(w => text.includes(w)) && new RegExp(`(\\D|^)${k}(\\D|$)`).test(text)) break; await sleep(250); }
  check(want.every(w => text.includes(w)), `claim ${k}: the card says ${k} tiles, next ${want[1]} ore, upkeep ${want[0]} food/h: "${text}"`);
  return got;
}
async function claimThree() {
  const claimed = [], horizons = [];
  let lastTurn = 0;
  for (let k = 1; k <= 3; k++) {
    if (k > 1) {
      // one claim a turn (TERRITORY_V1): a second press in the same turn is refused with the claim's own sentence
      if (k === 2) {
        await openVillageCard();
        const again = page.locator('#hp-land-claim [data-act="territory-tile"]:not([data-confirm]):not([disabled])').first();
        if (await again.count()) {
          await again.click(); await press('#hp-tile-preview [data-act="territory-tile"][data-confirm]');
          await sleep(500);
          const note = await page.evaluate(async () => { const { FS } = globalThis.__wyllsDemo.modules['fstate.mjs']; return { code: FS.notice?.programCode ?? null, text: typeof FS.notice?.text === 'function' ? FS.notice.text() : FS.notice?.text ?? '' }; });
          check(note.code === 29, `a second claim in the same turn is refused (program code ${note.code}: "${String(note.text).slice(0, 90)}")`);
          await shot(page, '04b-claim-turn-limit');
        }
      }
      await untilTurn(lastTurn + 1, 0.1);
    }
    lastTurn = (await summary()).turn;
    await claimOne(k, claimed);
    let hz = '';
    for (let i = 0; i < 40 && (!hz || hz === horizons[horizons.length - 1]); i++) { hz = await horizonText(); if (!hz || hz === horizons[horizons.length - 1]) await sleep(250); }
    horizons.push(hz);
    check(!!hz && (k === 1 || hz !== horizons[k - 2]), `claim ${k}: the logistics horizon card updated: "${hz.slice(0, 150)}"`);
  }
  await page.locator('#hp-land-claim').first().evaluate(el => el.scrollIntoView({ block: 'start' })).catch(() => {});
  await sleep(300);
  await shot(page, '04c-claimed-3');
  return { claimed, horizons };
}
const ownTiles = async () => { const s = await summary(); const [p, q] = s.me.village, t = s.territory?.find(x => x.p === p && x.q === q); return t ? t.owners.filter(o => o === s.me.nation).length : 0; };
async function untilTurn(b, into = 0.35) {
  for (let i = 0; i < 600; i++) {
    const s = await summary();
    if (s.turn > b || (s.turn === b && s.into >= into * 600)) return s;
    await sleep(250);
  }
  throw new Error(`turn ${b} never came`);
}

// the page's wallet prompts (frontier/screens/join.mjs walletButtons/renderWallets, en-frontier*.mjs): never in the demo
const WALLET_PROMPT = /connect a wallet|No wallet found|Install a Solana wallet|Connect a wallet|ウォレットをつな|ウォレットが見つかりません|ウォレットを入れて|choose your key first|Choose your key|自分の鍵を選/;   // (p2-w4-guest-join-jp-audit: with the reworded prompt — \"key\", Q-P1AO-5 — beside the earlier words)
async function noWalletPrompt(step) {
  const text = await page.locator('body').innerText().catch(() => '');
  const hit = WALLET_PROMPT.exec(text)?.[0] ?? null;
  const buttons = await page.locator('[data-act="connect"]').count();
  check(!hit && buttons === 0, `${step}: no wallet prompt${hit || buttons ? ` (FOUND "${hit}", ${buttons} connect button(s))` : ''}`);
}

// ------------------------------------------------------------------ the Relations button (㉔-3; fix-relations2)
// merge-live-381: before joining, the button jumped between two places every 200 ms (its hit test saw its own <svg> and
// <span> as something on top of it); real clicks missed it, fell to the map and closed the nation picker. Here: it stays in
// one place over 3 s; real immediate clicks (taps on a phone) at its middle open and close its card; every pointer event of
// those clicks is the button's (none reaches the map); the nation picker is still there afterwards.
async function relationsButton(step, picker) {
  // (in the page from its first poll; then placed in a frame where the map is free. A layout with no free map for it — the CI
  //  runner's phone: the picker's sheet from y 227, the goal card down to 189, 38 px for a 32 px button and its margins — keeps
  //  it hidden, the travelers' button too: nothing to tap there, nothing to miss. That must hold still as well)
  const born = await page.locator('#demo-rel-btn:not([hidden])').first().waitFor({ state: 'attached', timeout: 30_000 }).then(() => true, () => false);
  const up = born && await page.locator('#demo-rel-btn.placed').first().waitFor({ state: 'visible', timeout: 6_000 }).then(() => true, () => false);
  if (!born) { check(false, `${step}: the Relations button is in the page`); return; }
  // (hidden on a layout with no free map for it — before its first place, or once the picker's sheet grew under it)
  const hiddenForRoom = async () => {
    // (what the page had around: the button's size, the boxes it steps aside for, what stands at the left column's points)
    const lay = await page.evaluate(() => {
      const r = e => { if (!e || !e.getClientRects().length) return null; const b = e.getBoundingClientRect(); return [b.left, b.top, b.right, b.bottom].map(Math.round).join(','); };
      const b = document.getElementById('demo-rel-btn');
      const boxes = [...document.querySelectorAll('#demo-trav-list,#demo-goal,#sample-tag,#panel,.sheet-handle,#tabs,.topbar,.dial,#feed > *,.toasts > *,.banner,.home-pointer,.hand,.hand-pop,#hud-tl > *,#rail > *,.map-tools > *,#minimap > *,.nchat-toggle')].map(e => `${e.id || e.className}${e.classList?.contains('placed') ? '(placed)' : ''}@${r(e)}`).filter(x => !x.endsWith('@null'));
      const col = [160, 200, 240, 280, 320, 400, 500, 600].map(y => `${y}:${(document.elementsFromPoint(40, y)[0]?.id || document.elementsFromPoint(40, y)[0]?.className || '-').toString().slice(0, 18)}`);
      return `view ${innerWidth}x${innerHeight}; button ${b ? `${b.hidden ? 'hidden ' : ''}${b.className || '-'} ${b.offsetWidth}x${b.offsetHeight} "${b.innerText}"` : 'none'}; ${boxes.join(' ; ')}; x=40 ${col.join(' ')}`;
    });
    // hidden on a free-map-less layout: it must stay hidden (no flicker into a place and out), and say why
    const flips = await page.evaluate(() => new Promise(done => { let n = 0, was = null; const t0 = performance.now(); const tick = () => { const k = document.getElementById('demo-rel-btn')?.classList.contains('placed') ?? false; if (was !== null && k !== was) n++; was = k; if (performance.now() - t0 < 3000) requestAnimationFrame(tick); else done(n); }; requestAnimationFrame(tick); }));
    const noRoom = await page.evaluate(() => { const g = document.getElementById('demo-goal'), p = document.getElementById('panel'); if (!g?.getClientRects().length || !p?.getClientRects().length) return false; return p.getBoundingClientRect().top - g.getBoundingClientRect().bottom < document.getElementById('demo-rel-btn').offsetHeight + 16; });
    check(noRoom && flips === 0, `${step}: no free map for the Relations button on this layout, so it stays hidden — ${flips} flips in 3 s (${lay})`);
    if (picker) check(await page.evaluate(() => [...document.querySelectorAll('[data-act="pick-faction"]')].some(e => e.getClientRects().length > 0)), `${step}: the nation picker is there`);
  };
  if (!up) return hiddenForRoom();
  check(true, `${step}: the Relations button is placed on the map`);
  const where = () => page.evaluate(() => { const b = document.getElementById('demo-rel-btn'), r = b.getBoundingClientRect(); return b.classList.contains('placed') ? { k: `${Math.round(r.left)},${Math.round(r.top)}`, x: (r.left + r.right) / 2, y: (r.top + r.bottom) / 2 } : { k: 'unplaced' }; });
  // Every frame, in the page: where the button stands, and the boxes of what it steps aside for (the travelers' button its
  // slots follow, the bottom sheet, the goal card, the notices). It may move or hide only when one of those moved within the
  // last second (its placement runs at most every 200 ms; a slow CI runner's frames come late): the phone's pre-join sheet
  // jumps 40 px for a frame now and then, and a notice can cover its one free slot after joining. The bug of merge-live-381 —
  // moving every 200 ms while nothing else moved — is a move with nothing behind it.
  // (fix-smoke-flake, D-merge-queue-1-1: the 3 s used to start the moment the button was first placed, with no record of what
  //  moved just before; on a slow runner its first settle — the sheet grew, the button stepped aside a frame later — fell
  //  91 ms into the 3 s and counted as "nothing behind it". Now the record runs from here on, and the 3 s judged start only
  //  once the button has stood in one place (or stayed hidden) for 1 s: a moment, read from the frames, not a fixed delay.
  //  Changes around it from before the 3 s still explain a move in them. A button that never stands still for 1 s — the bug
  //  of merge-live-381 — never starts the 3 s and fails: its whole record is judged)
  //  (the judge itself is smoke-rel-judge.mjs; test-gaps-23 unit-tests it on the merge-live-381 jitter)
  const SETTLE = REL_SETTLE, WINDOW = REL_WINDOW, LIMIT = REL_LIMIT;
  const all = await page.evaluate(({ SETTLE, WINDOW, LIMIT }) => new Promise(done => {
    const out = [], t0 = performance.now();
    const AROUND = '#demo-trav-list.placed,#panel,.sheet-handle,#demo-goal,#feed > *,.toasts > *,.toast,.banner,.mile-banner,.hand-pop,#tabs';
    const r = e => { const b = e.getBoundingClientRect(); return `${Math.round(b.left)},${Math.round(b.top)},${Math.round(b.right)},${Math.round(b.bottom)}`; };
    let kAt = 0, settled = null;
    const tick = () => {
      const t = performance.now() - t0;
      const b = document.getElementById('demo-rel-btn');
      const k = b?.classList.contains('placed') ? r(b).split(',').slice(0, 2).join(',') : 'unplaced';
      const lay = [...document.querySelectorAll(AROUND)].filter(e => e.getClientRects().length && getComputedStyle(e).visibility !== 'hidden').map(e => `${e.id || e.className}@${r(e)}`).join(';');
      if (out.length && out.at(-1).k !== k) kAt = t;
      out.push({ t, k, lay });
      if (settled === null && t - kAt >= SETTLE) settled = t;
      if (settled !== null ? t - settled < WINDOW : t < LIMIT) requestAnimationFrame(tick); else done({ out, settled });
    };
    requestAnimationFrame(tick);
  }), { SETTLE, WINDOW, LIMIT });
  // (the page's settle and the judge's are the same rule over the same frames: smoke-rel-judge.mjs relSettled)
  const { ok: steady, settled, rec, at, hid, bare } = judgeRelations(all.out, { settle: SETTLE });
  if (settled !== all.settled) problems.push(`relations judge: settle ${settled} ≠ the page's ${all.settled}`);
  const still = all.settled === null ? `; it never stood still for ${SETTLE} ms in ${LIMIT / 1000} s` : `; judged from ${Math.round(all.settled)} ms, once it had stood still ${SETTLE} ms`;
  if (!at.size) return hiddenForRoom();
  check(steady, `${step}: the Relations button never moves or hides unless something around it moved (${rec.length} frames${still}; places ${[...at].join(' | ') || 'none'}${hid ? `; hidden ${hid} frames` : ''}${bare.length ? `; moved with nothing behind it: ${bare.slice(0, 4).join(', ')}` : ''})`);
  for (let i = 0; i < 150 && (await where()).k === 'unplaced'; i++) await sleep(100);
  if ((await where()).k === 'unplaced') return hiddenForRoom();
  await page.evaluate(() => {
    globalThis.__relHeard = [];
    if (globalThis.__relHeardOn) return;
    globalThis.__relHeardOn = true;
    for (const ev of ['pointerdown', 'pointerup', 'mousedown', 'mouseup', 'click', 'touchstart', 'touchend']) document.addEventListener(ev, e => { const t = e.target; globalThis.__relHeard?.push(`${ev}:${t?.closest?.('#demo-rel-btn') ? 'button' : t?.id || t?.tagName}`); }, true);
  });
  const pickerUp = () => page.evaluate(() => [...document.querySelectorAll('[data-act="pick-faction"]')].some(e => e.getClientRects().length > 0));
  const cardOpen = () => page.evaluate(() => { const p = document.getElementById('demo-rel-panel'); return !!p && !p.hidden; });
  // (pressed where it stands, once it has stood there 300 ms: the page may move it aside for something else meanwhile)
  const pressedAt = [];
  const press = async () => { let w = null; for (let i = 0; i < 60; i++) { const a = await where(); await sleep(300); const b = await where(); if (a.k !== 'unplaced' && a.k === b.k) { w = b; break; } } if (!w) { check(false, `${step}: the button stood still for 300 ms to be pressed`); return; } pressedAt.push(w.k); if (opt.mobile) await page.touchscreen.tap(w.x, w.y); else await page.mouse.click(w.x, w.y); await sleep(400); };
  await press();
  check(await cardOpen(), `${step}: one real ${opt.mobile ? 'tap' : 'click'} on the button opens the Relations card`);
  if (picker) check(await page.locator('#demo-rel-panel [data-rel="nojoin"]').count() === 1, `${step}: the card says to pick a nation first`);
  await shot(page, `rel-${step}-card`);
  if (picker) check(await pickerUp(), `${step}: the nation picker is still there with the card open`);
  await press();
  check(!(await cardOpen()), `${step}: a second ${opt.mobile ? 'tap' : 'click'} on the button closes the card`);
  if (picker) check(await pickerUp(), `${step}: the nation picker is still there after both ${opt.mobile ? 'taps' : 'clicks'}`);
  // (opening its card over the travelers' button moves that one aside; this one stays: the second tap finds it where the first
  //  did. After joining a notice may hide it in between, and it comes back where it fits best: said, not failed)
  const same = pressedAt.length === 2 && pressedAt[0] === pressedAt[1];
  if (picker) check(same, `${step}: both ${opt.mobile ? 'taps' : 'clicks'} found the button in the same place (${pressedAt.join(' → ')})`);
  else say(`${same ? 'ok  ' : 'note'} ${step}: the button for both ${opt.mobile ? 'taps' : 'clicks'}: ${pressedAt.join(' → ')}`);
  const heard = await page.evaluate(() => globalThis.__relHeard ?? []);
  const off = heard.filter(h => !h.endsWith(':button'));
  // (on a miss: what stood there right after, and where the button was)
  const after = off.length ? await page.evaluate(() => { const b = document.getElementById('demo-rel-btn'), r = b.getBoundingClientRect(); return `button ${b.className || '-'} @${Math.round(r.left)},${Math.round(r.top)}`; }) : '';
  check(heard.length > 0 && off.length === 0, `${step}: every pointer event of those ${opt.mobile ? 'taps' : 'clicks'} was the button's, none reached the map (${heard.length} events${off.length ? `; off it: ${[...new Set(off)].join(' ')}; then ${after}` : ''})`);

}

// ------------------------------------------------------------------ the bandit camps (demo-npc-camps)
const campsNow = () => page.evaluate(async () => (await globalThis.__wyllsDemo.world()).camps?.() ?? null);
const campsLog = () => page.evaluate(async () => (await globalThis.__wyllsDemo.world()).campsLog?.() ?? null);
async function campsOnMap(step) {
  const c = await campsNow();
  // (solo-war-p6: the war — the bare address of a bundle built with the war as its default, PR 6 — plays WITHOUT bandit
  //  camps by design (wylls-solo-mvp-handoff.md PR 1 "削るノイズ", liveworld war → camps: false): there the check is that none
  //  stands and the page has no camps rule; the classic demo, ?classic=1, keeps the 18-camp check below)
  if (await page.evaluate(() => globalThis.__wyllsDemo.war === true)) {
    check(!c || (c.camps ?? []).filter(x => x.up).length === 0, `${step}: the war: no bandit camp stands on the map (${c?.camps?.filter(x => x.up).length ?? 'none'})`);
    const rule = await page.evaluate(() => globalThis.__wyllsDemo.modules['fstate.mjs']?.FS?.sample?.camps ?? null);
    check(rule === null, `${step}: the war: the page has no camps rule (${JSON.stringify(rule)})`);
    return c;
  }
  check(c?.v === 1 && c.camps.length === 18 && c.camps.every(x => x.up), `${step}: 18 bandit camps stand on the map (${c?.camps.filter(x => x.up).length ?? 'none'})`);
  const rule = await page.evaluate(() => globalThis.__wyllsDemo.modules['fstate.mjs']?.FS?.sample?.camps ?? null);
  check(rule?.v === 1 && rule.kind === 'bandit-camps' && rule.lootMilli?.ore > 0, `${step}: the page read the camps rule from the world record (${JSON.stringify(rule)})`);
  return c;
}
/** Tap a tile with nothing composed: the tile card (inspect) opens; its text. */
async function tileCard(at) {
  await page.keyboard.press('Escape').catch(() => {});
  await press('[data-act="drawer-close"]', { timeout: 1_500 });
  const xy = await tileAt(at);
  await page.mouse.click(xy.x, xy.y);
  for (let i = 0; i < 30; i++) { const t = await page.locator('section.inspect').first().innerText({ timeout: 500 }).catch(() => ''); if (t) return t.replace(/\s+/g, ' ').trim(); await sleep(200); }
  return '';
}
async function campsPlay(result) {
  const s = await summary(), [p, q] = s.me.village;
  await train(0, 500);
  for (let i = 0; i < 240 && (await summary()).me.state !== 2; i++) await sleep(250);
  await untilTurn((await summary()).turn, 0.2);
  // (the camps are scaled by the distance from the village at its first resolve: 300 at home, +200 a province)
  let camps = null;
  for (let i = 0; i < 200 && !(camps?.posted); i++) { camps = await campsNow(); if (!camps?.posted) await sleep(250); }
  const near = camps.camps.filter(c => c.up).sort((a, b) => hexDistance(a.p, a.q, p, q) - hexDistance(b.p, b.q, p, q))[0];
  check(near && near.p === p && near.q === q && near.troops === 300, `the nearest camp is the village's own province's, 300 defenders (${JSON.stringify(near)})`);
  // the marker over the camp (camphud.mjs: the page draws a camp only in sight; the demo's camps stand away from villages)
  await press('[data-act="drawer-close"]', { timeout: 1_500 });
  await tileAt(near);
  const marker = await page.locator(`.demo-camp[data-camp="${near.p},${near.q},${near.tile}"]`).first().innerText({ timeout: 3_000 }).catch(() => null);
  const markers = await page.locator('.demo-camp').count();
  check(marker !== null && marker.trim() === String(near.troops), `a tent marker with its defenders (${marker?.trim()}) stands over the camp (${markers} markers on screen)`);
  await shot(page, 'c1-camp-marker');
  if (opt['battle-fx']) {
    // (--battle-fx off: Settings "Clash scenes" pressed like a player — the battle is then not staged by itself, and its
    // aftermath must still be laid from the record: verify-pr576b F2)
    const btn = `[data-act="battle-fx"][data-v="${opt['battle-fx']}"]`;
    for (let i = 0; i < 8 && !(await page.locator(btn).count()); i++) { await page.evaluate(() => { const S = globalThis.__wyllsDemo?.modules?.['fstate.mjs']; if (S) { S.FS.tab = 'more'; S.invalidate('panel', 'tabs'); } }); await sleep(800); }
    await page.locator(btn).first().scrollIntoViewIfNeeded().catch(() => {});
    await press(btn, { timeout: 4_000 });
    const set = await page.evaluate(() => globalThis.__wyllsDemo?.modules?.['fstate.mjs']?.FS.ui?.battleFx ?? null);
    check(set === opt['battle-fx'], `Settings "Clash scenes" set to ${opt['battle-fx']} (${set})`);
    await press('[data-act="drawer-close"]', { timeout: 1_500 });
    await tileAt(near);
  }
  await muster(0, 500);
  let host = null;
  for (let i = 0; i < 400 && !host; i++) { const m = (await summary()).me; host = m.hosts.find(h => h.unit === 0 && h.state === 1 && h.troops === 500) ?? null; if (!host) await sleep(250); }
  check(!!host, 'a host of 500 Spearmen stands in the roster');
  await untilTurn((await summary()).turn, 0.2);
  const storesBefore = (await summary()).me.stores;
  const sent = host && await marchTile(host.id, { p: near.p, q: near.q, tile: near.tile });
  check(!!sent, 'the march on the camp (a tap on its tile) was accepted');
  await shot(page, 'c2-march');
  // a march's destination is in sight (map/survey.mjs SIGHT.destination): the camp's tile card says its defenders and loot
  await sleep(1500);
  const card = await tileCard(near);
  const lootLine = JA ? `倒すと戦利品：食料 ${near.loot.food}・鉱石 ${near.loot.ore}・金 ${near.loot.gold}` : `Loot if beaten: ${near.loot.food} food · ${near.loot.ore} ore · ${near.loot.gold} gold`;
  check(card.includes(lootLine) && card.includes(String(near.troops)), `the camp's tile card says its defenders and loot: "${card.slice(0, 180)}"`);
  await shot(page, 'c2b-camp-card');
  let cleared = null;
  for (let i = 0; i < 1200 && !cleared; i++) { cleared = (await campsLog())?.find(x => x.kind === 'cleared') ?? null; if (!cleared) await sleep(250); }
  check(!!cleared && cleared.winner?.viewer === true, `the camp was cleared by the viewer's host (turn ${cleared?.bell}: ${cleared?.winner?.troops} → ${cleared?.winner?.survivors} vs ${cleared?.defenders})`);
  check(cleared && cleared.loot.ore === near.loot.ore && cleared.loot.food === near.loot.food && cleared.loot.gold === near.loot.gold, `the loot is what the card said (${JSON.stringify(cleared?.loot)})`);
  const after = (await summary()).me.stores;
  check(after[3] >= storesBefore[3] + (cleared?.loot.ore ?? 1) - 1 && after[5] >= storesBefore[5] + (cleared?.loot.gold ?? 1) - 1, `the loot reached the village's stores (ore ${storesBefore[3]} → ${after[3]}, gold ${storesBefore[5]} → ${after[5]})`);
  await sleep(2500);
  // (WYL-16) the clash leaves its aftermath on the camp's tile (fx/aftermath.mjs): a burnt-out camp mark of that turn
  const aft = await page.evaluate(([p, q, t]) => { const b = globalThis.__wyllsAftermath, m = b?.at?.(`${p},${q},${t}`); return m ? { bell: m.bell, shown: m.shown, camp: m.camp, debris: m.debris, mounts: m.mounts.length, now: b.now() } : null; }, [near.p, near.q, near.tile]);
  check(!!aft && aft.camp === true && aft.bell === cleared?.bell, `the camp's tile keeps the battle's aftermath (${JSON.stringify(aft)})`);
  // (verify-pr576 F1) its age counts from the turn it first shows, not the clash's own turn (heard of two turns late)
  check(!!aft && aft.now - aft.shown <= 1, `the aftermath is fresh when it first shows (age ${aft ? aft.now - aft.shown : '?'}, clash turn ${aft?.bell}, shown at ${aft?.shown})`);
  if (opt.shots) {
    // (the picture once the staged battle has played: the marks show at its end; the host's card is closed first — a
    // selected host's tile is drawn lifted, over what lies on it)
    for (let i = 0, calm = 0; i < 160 && calm < 12; i++) { calm = (await page.evaluate(() => !!document.body.dataset.fxPiece)) ? 0 : calm + 1; await sleep(250); }
    await press('.hand [data-act="hand-close"]', { timeout: 1_500 });
    await page.keyboard.press('Escape').catch(() => {});
    await sleep(1200);
    await tileAt(near);
    await shot(page, 'c2c-aftermath');
    await page.evaluate(([p, q, t]) => globalThis.__wyllsMap?.flyTo?.({ p, q, tile: t, zoom: 2.4 }, 1), [near.p, near.q, near.tile]);
    await sleep(1500);
    await shot(page, 'c2d-aftermath-near');
  }
  // the report: from the notice, else by the page's own report-open action on the clash's province and turn
  let opened = await press(`[data-act="report-open"][data-p="${near.p}"][data-q="${near.q}"], #feed [data-act*="report"]`, { timeout: 8_000 });
  let doc = '';
  for (let i = 0; i < 40 && !/data-demo-spoils/.test(doc); i++) { doc = await page.locator('#panel').innerHTML().catch(() => ''); if (!/data-demo-spoils/.test(doc)) await sleep(250); }
  if (!/data-demo-spoils/.test(doc)) {
    await page.evaluate(([p, q, b]) => { const el = document.createElement('button'); el.dataset.act = 'report-open'; el.dataset.p = p; el.dataset.q = q; el.dataset.bell = b; el.id = 'smoke-report-open'; document.body.append(el); }, [near.p, near.q, cleared?.bell]);
    opened = await press('#smoke-report-open');
    for (let i = 0; i < 40 && !/data-demo-spoils/.test(doc); i++) { doc = await page.locator('#panel').innerHTML().catch(() => ''); if (!/data-demo-spoils/.test(doc)) await sleep(250); }
  }
  const spoils = await page.locator('[data-demo-spoils]').first().innerText().catch(() => '');
  const want = JA ? `戦利品：食料 +${cleared?.loot.food}・鉱石 +${cleared?.loot.ore}・金 +${cleared?.loot.gold}` : `Loot: +${cleared?.loot.food} food · +${cleared?.loot.ore} ore · +${cleared?.loot.gold} gold`;
  check(opened && spoils.replace(/\s+/g, ' ').includes(want), `the battle report shows the loot: "${spoils.replace(/\s+/g, ' ').slice(0, 160)}"`);
  await shot(page, 'c3-report-spoils');
  result.camps = { near, cleared, storesBefore, storesAfter: after };
  if (opt.reload) {
    const before = await campsNow();
    await sleep(1500);
    await page.reload();
    let me2 = null;
    for (let i = 0; i < 200 && !me2; i++) { me2 = await summary().catch(() => null).then(s => s?.me ?? null); if (!me2) await sleep(250); }
    const save = await page.evaluate(() => globalThis.__wyllsDemo.save());
    check(save.restore === 'resume' && !!me2, `the reload resumed the saved world (${JSON.stringify(save)})`);
    const again = await campsNow(), log2 = await campsLog();
    const same = c => c.camps.map(x => [x.p, x.q, x.tile, x.up, x.troops, x.cleared, x.comebacks, x.backAt]);
    check(JSON.stringify(same(again)) === JSON.stringify(same(before)) && again.posted === before.posted, 'after the reload every camp is as it was (cleared, comeback turn, troops)');
    check(log2?.some(x => x.kind === 'cleared' && x.bell === cleared?.bell && JSON.stringify(x.loot) === JSON.stringify(cleared?.loot)), 'after the reload the camp\'s clearing and its loot are in the world again');
    const m2 = (await summary()).me;
    check(m2.stores[3] >= after[3] - 1, `after the reload the village keeps the loot (ore ${m2.stores[3]})`);
    await shot(page, 'c4-after-reload');
  }
}

// ------------------------------------------------------------------ cold load → the nation picker
say(`walletless demo smoke: ${srv.url} (${opt.lang})`);
const t0 = Date.now();
await page.goto(srv.url + opt.path);
await page.locator('[data-act="pick-faction"]').first().waitFor({ state: 'visible', timeout: 30_000 });
const tPicker = Date.now() - t0;
check(tPicker <= Number(opt.budget), `cold load → nation picker in ${tPicker} ms (budget ${opt.budget} ms)`);
await shot(page, '01-picker');
check(new URL(page.url()).origin === new URL(srv.url).origin && /\/frontier\/index\.html$/.test(new URL(page.url()).pathname), `the game page is open: ${page.url()}`);
check(await page.evaluate(() => !globalThis.solana && !globalThis.phantom && !globalThis.backpack && !globalThis.solflare), 'a clean browser: no injected wallet provider');
await noWalletPrompt('the nation picker');
// (solo-war-p6, Q-VSW6-1: the WAR — the bare address of a war-default bundle — says it is a practice war against AI and no
//  wallet word on its entrance (handoff §1). ui-trim-1217, owner r0ze 2026-12-17: the picker has no tag of its own any more
//  — the war's goal card says it in its first line, on the same screen; neither demo shows a wallet or sign-up word there)
const preWar = await page.evaluate(() => globalThis.__wyllsDemo?.war === true);
const picker = await page.locator('.nations').innerText().catch(() => '');
const pre = preWar ? (await page.locator('#demo-goal .dg-war-top').first().innerText().catch(() => '')).trim() : '';
check(!(await page.locator('.nations-head .nh-demo').count()) && !/wallet|ウォレット|sign.?up|登録/i.test(picker)
  && (!preWar || (JA ? /^練習戦：他の5カ国はすべてAI/.test(pre) : /^Practice war: the other 5 nations are all AI/.test(pre))),
  `the pre-join screen says what it is: no picker tag, no wallet / sign-up word${preWar ? `; the goal card: "${pre}"` : ''}`);
const preText = await page.locator('body').innerText();
check(!/1,008|1008/.test(preText), 'the pre-join screen does not show the test-world end turn (1,008)');
await relationsButton('pre-join', true);
const nation = Number(opt.nation);
await page.locator('[data-act="pick-faction"]').nth(nation).click();
const go = page.locator('[data-stable="join-go"]:not([disabled])').first();
const goSeen = await go.waitFor({ state: 'visible', timeout: 30_000 }).then(() => true, () => false);
await noWalletPrompt('a nation picked');
if (!goSeen) { await shot(page, 'x-no-start-button'); check(false, 'the start button appears once a nation is picked'); await browser.close(); say(`\n${fails.length} check(s) failed`); process.exit(1); }
const result = { tPicker, tReady: Date.now() - t0 };
if (opt['pre-join']) {
  check(true, 'the start button appears once a nation is picked (not pressed: --pre-join)');
  await shot(page, '02-start-button');
  await sleep(1000);
  await noWalletPrompt('a nation picked, 1 s later');
  const w = await page.evaluate(() => { const w = globalThis.__wyllsDemo.modules['fstate.mjs']?.FS?.wallet; return w ? { name: w.name, dev: !!w.dev } : null; });
  check(w?.dev === true, `the guest's wallet is the demo's in-browser test wallet, no extension (${JSON.stringify(w)})`);
  const joined = await page.evaluate(async () => { const FS = globalThis.__wyllsDemo.modules['fstate.mjs']?.FS; return { me: !!(await globalThis.__wyllsDemo.world()).summary().me, session: !!FS?.session, citizen: !!FS?.citizen }; });
  check(!joined.me && !joined.session && !joined.citizen, `not joined: no village, no session key, no citizen (${JSON.stringify(joined)})`);
  await campsOnMap('pre-join');
} else {
const tReady = result.tReady;
await go.click();
let me = null;
for (let i = 0; i < 160 && !me; i++) { await sleep(250); me = (await summary()).me; }
await page.locator('#tabs [data-tab="holding"]').first().waitFor({ state: 'visible', timeout: 30_000 }).catch(() => {});
const tVillage = Date.now() - t0;
check(!!me, `one click → own village (button ready at ${tReady} ms, village at ${tVillage} ms after load)`);
check(tVillage <= Number(opt.budget) + 5_000, `village within ${Number(opt.budget) + 5_000} ms of the cold load`);
await sleep(1500);
await shot(page, '02-village');
await noWalletPrompt('the village');
if (me) await relationsButton('joined', false);
const signer = await page.evaluate(() => { const w = globalThis.__wyllsDemo.modules['fstate.mjs']?.FS?.wallet; return w ? { name: w.name, dev: !!w.dev } : null; });
check(signer?.dev === true, `the guest plays as the demo's in-browser test wallet, no extension (${JSON.stringify(signer)})`);
if (opt.act) {
  const ok = await train(0, 20);
  check(ok, 'one order from the village (train 20 Spearmen) was accepted');
  await sleep(800);
  await shot(page, '03-act');
  await noWalletPrompt('after the order');
}
check(await page.evaluate(() => { const b = document.querySelector('.wide-btn[data-map="wide"]'); return !b || b.hidden; }), 'no "Records" (recorded wide world) button in the demo');
const tag = (await page.locator('#sample-tag').innerText().catch(() => '')).replace(/\s+/g, ' ').trim();
check(JA ? tag.includes('体験版') : tag.includes('Playable demo'), `the demo says what it is: "${tag}"`);
const wantLive = await page.evaluate(() => globalThis.__wyllsDemo.config.liveUrl || '');
const live = (await page.locator('#sample-tag a.sample-live').count()) ? await page.locator('#sample-tag a.sample-live').getAttribute('href') : null;
// (item 25-2: the link is the bridge address — the live world with `#wylls-from=demo…`, the guest's language and nation only)
check(wantLive ? !!live && live.startsWith(`${wantLive.replace(/#.*$/, '')}#wylls-from=demo`) && live.startsWith('https://') : live === null, wantLive ? `the tag links the live world (${live})` : `no live-world link without --live-url (${live})`);
const s0 = await summary();
check(s0.neighbours.length >= 6 && new Set(s0.neighbours.map(n => n.nation)).size === 6, `all six nations have a village on the map (${s0.neighbours.map(n => n.nation).join(',')})`);

// ------------------------------------------------------------------ the loop: train → host → camp → battle → report
result.tVillage = tVillage;
if (opt.camps) { await campsOnMap('the village'); await campsPlay(result); }
if (opt.loop) {
  const T = s0.turn;
  say(`  village founded in turn ${T} (${me.state === 1 ? 'provisional' : 'final'})`);
  const tLoop = Date.now();
  await train(0, 400);
  // a provisional hamlet trains but does not muster: the village is final after the first toll
  for (let i = 0; i < 240 && (await summary()).me.state !== 2; i++) await sleep(250);
  await untilTurn((await summary()).turn, 0.2);
  await muster(0, 300);
  await muster(0, 100);
  const free = () => summary().then(s => s.me.hosts.filter(h => h.unit === 0 && h.state === 1 && !s.me.marches.some(x => x.host === h.id)));
  let hosts = [];
  for (let i = 0; i < 400 && hosts.length < 2; i++) { hosts = await free(); if (hosts.length < 2) await sleep(250); }
  check(hosts.length >= 2, `two hosts stand in the roster (${hosts.map(h => h.troops).join(' + ')})`);
  await untilTurn((await summary()).turn, 0.2);
  await shot(page, '03-host');
  const big = hosts.sort((a, b) => b.troops - a.troops)[0]?.id, small = hosts[1]?.id;
  const tilesBefore = (await summary()).land.tiles.length;
  // (demo-claim-1: the land is claimed one tile at a time with ore — no longer taken by a host's arrival)
  result.claims = await claimThree();
  const sent = big && await marchCamp(big);
  check(!!sent, 'the march on the camp was accepted');
  await shot(page, '04-march');
  // the clash: the camp's record (kind 41 CLASH at the home province) and the report the page opens
  let clash = null;
  for (let i = 0; i < 900 && !clash; i++) {
    clash = await page.evaluate(async () => (await globalThis.__wyllsDemo.world()).records().find(r => r.kind === 41 && r.fields.engagements > 0) ?? null);
    if (!clash) await sleep(250);
  }
  check(!!clash, `the clash at the camp was resolved (turn ${clash?.bell})`);
  await sleep(2500);
  await shot(page, '05-after-clash');
  const opened = await press(`[data-act="report-open"], [data-act="open-report"], #feed [data-act*="report"]`, { timeout: 15_000 });
  await sleep(1200);
  const doc = await page.locator('#panel').innerText().catch(() => '');
  check(opened, `the battle report opened from the notice`);
  await shot(page, '06-report');
  const tilesAfter = (await summary()).land.tiles.length;
  check(tilesAfter === tilesBefore + 3, `the viewer's land grew by the three claims ${tilesBefore} → ${tilesAfter} tiles (no tile taken on arrival)`);
  await press('[data-act="drawer-close"]', { timeout: 2_000 }).catch(() => {});
  await tab('territory'); await sleep(1500);
  await shot(page, '07-land');
  // the land logistics horizon: the viewer's land costs food each turn; the village card says how long the food lasts
  let horizon = '';
  for (let i = 0; i < 120 && !horizon; i++) {
    await tab('holding');
    horizon = await horizonText();
    if (!horizon) await sleep(500);
  }
  check(!!horizon, `the land logistics horizon card is on the village card: "${horizon.slice(0, 160)}"`);
  await page.locator('#hp-own-land-horizon').first().evaluate(el => el.scrollIntoView({ block: 'center' })).catch(() => {});
  await sleep(400);
  await shot(page, '08-horizon');
  result.horizon = horizon;
  result.loopMs = Date.now() - tLoop;
  check(result.loopMs <= 180_000, `the loop (train → host → camp battle → report) took ${(result.loopMs / 1000).toFixed(0)} s`);
  const s1 = await summary();
  result.camp = s1.camp; result.territory = s1.territory?.find(t => t.p === me.village[0] && t.q === me.village[1]);
  say(`  camp now ${JSON.stringify(s1.camp)}; report text: ${doc.replace(/\s+/g, ' ').slice(0, 200)}`);
}
}

// (--claim, without --loop: the village's first toll makes it final, then three claims — demo-claim-1)
if (opt.claim && !opt.loop) {
  await tab('holding');
  await press('[data-act="harvest"]:not([disabled])', { timeout: 15_000 });
  for (let i = 0; i < 240 && (await summary()).me.state !== 2; i++) await sleep(250);
  check((await summary()).me.state === 2, 'the village is final after its first toll (Harvest)');
  const tClaim = Date.now();
  result.claims = await claimThree();
  result.claimMs = Date.now() - tClaim;
}

// ------------------------------------------------------------------ the request log
const blocked = await demo(() => globalThis.__wyllsDemo.log.blocked);
const errors = await demo(() => globalThis.__wyllsDemo.log.errors);
if (srv.offsite) offsite.push(...srv.offsite);
check(offsite.length === 0, `no request left the static host (${offsite.length}${offsite.length ? `: ${offsite.slice(0, 3).join(' ')}` : ''})`);
check(blocked.length === 0, `the page asked for no other origin (${blocked.length})`);
const chainy = seen.filter(u => { const x = new URL(u); return /devnet|mainnet|solana|helius|quicknode|triton/i.test(x.hostname) || x.port === '8899' || x.port === '8900' || /^\/(?:.*\/)?(h|gw|coop)\//.test(x.pathname.slice(new URL(srv.url).pathname.length - 1)); });
check(chainy.length === 0, `no devnet / RPC / herald / relay request over the network (${chainy.slice(0, 3).join(' ')})`);
check(errors.length === 0, `the in-page world answered every read (${errors.join(' | ')})`);
check(problems.length === 0, `no console / page / HTTP errors${problems.length ? `: ${[...new Set(problems)].slice(0, 5).join(' | ')}` : ''}`);
const signs = await demo(() => globalThis.__smokeSigns ?? null), preflight = await demo(() => globalThis.__smokePreflight ?? null);
const otherKeys = await demo(() => globalThis.__smokeOtherKeys ?? null);
if (opt['pre-join']) {
  check(signs === 0, `nothing was signed (${signs} crypto.subtle.sign call(s) besides the load-time Ed25519 test)`);
  check(preflight === 0 || preflight === 1, `the load-time Ed25519 test (seed 0x07, fixed text) signed at most once (${preflight})`);
  check(Array.isArray(otherKeys) && otherKeys.length === 0, `no private key but the fixed sample seeds 0x07 / 0x11 / 0x22 (${otherKeys?.slice(0, 3).join(', ') ?? 'not counted'})`);
}
result.preflight = preflight;
result.otherKeys = otherKeys?.length ?? null;
result.signs = signs;
result.requests = seen.length;
if (opt.shots) writeFileSync(`${opt.shots}/${TAGNAME}-result.json`, JSON.stringify({ ...result, fails }, null, 1));
say(JSON.stringify(result));
await browser.close();
await srv.close();
say(fails.length ? `\n${fails.length} check(s) failed` : '\nall checks passed');
process.exit(fails.length ? 1 : 0);
