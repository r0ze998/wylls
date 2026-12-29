#!/usr/bin/env node
// The demo's hit-test (fix-loop33, loop-play33 BREAK-1): no control of the page may lie under one of the demo's own
// overlays (the Travelers button, the goal card, the markers). Headless Chromium on the REAL Pages host name (dist/ routed
// in the browser, as smoke-travelers.mjs: no socket, every other request refused and counted).
//
//   node smoke-hit.mjs [--lang en,ja] [--view 360x640,390x844,768x1024,1280x800] [--pre-join | --keyless] [--shots DIR]
//
// --keyless (triage-hit-postjoin, owner Q-THP-1 (a), r0ze 2026-12-10 23:27): the screens after joining WITHOUT a key. The
// start button is never pressed: the viewer joins by the in-page world's keyless test join (testPlay.join, as
// postjoin-landing-check.mjs), and the host the host card / march card / order sheet need is the world's test premise
// (testPlay.placeHost) — no session key, so the page's Train and "Form a host" orders and the "form card" are left to
// the signed run (no flag: the manual key-tests job). At the end nothing but the load-time Ed25519 test may have signed
// and no private key but the fixed sample seeds may have been made (counted as --pre-join counts them). Pull requests
// run it through postjoin-hit-check.mjs, which can run nothing else.
//
// On each screen — the nation picker (start button), the village card (Build / Train …, its name), the guide pill, the
// host card (March), the order sheet (cancel), the drawers, a report — the browser's own elementFromPoint at the centre of
// every visible control, and at points across it, must not answer a demo overlay; the screen's named primary controls
// must be there and answer themselves; and the Travelers button itself must be pressable on the map screens or hidden.
// A phone held sideways (touch, landscape, 500 px high or less: 844x390, 932x430) must show the "turn your phone upright"
// notice over the page (demo-phone-layout, Q-V332-1) and nothing else is checked there; every other size must not show it.
import { chromium } from 'playwright-core';
import { mkdirSync } from 'node:fs';
import { parseArgs } from 'node:util';
import { readFile, stat } from 'node:fs/promises';
import { extname, join, normalize, resolve, sep } from 'node:path';
import { TYPES } from './serve.mjs';
import { muted } from '../../scripts/browser/muted.mjs';

const { values: opt } = parseArgs({ options: {
  dir: { type: 'string', default: new URL('dist', import.meta.url).pathname }, origin: { type: 'string', default: 'https://r0ze998.github.io' }, prefix: { type: 'string', default: '/wylls/' },
  lang: { type: 'string', default: 'en,ja' }, view: { type: 'string', default: '360x640,390x844,768x1024,1280x800' }, 'pre-join': { type: 'boolean', default: false }, keyless: { type: 'boolean', default: false }, shots: { type: 'string' }, nation: { type: 'string', default: '2' },
} });
if (opt['pre-join'] && opt.keyless) { console.error('smoke-hit: --pre-join and --keyless are two different runs'); process.exit(64); }
const say = (...a) => console.log(...a), sleep = ms => new Promise(r => setTimeout(r, ms));
const fails = [];
let TAG = '';
const check = (ok, what) => { say(`${ok ? 'ok  ' : 'FAIL'} [${TAG}] ${what}`); if (!ok) fails.push(`[${TAG}] ${what}`); };
if (opt.shots) mkdirSync(opt.shots, { recursive: true });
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

/** In the page: every visible control whose points a demo overlay answers, and what the named ones answer. */
const probe = named => {
  const OVER = '#demo-trav-list,#demo-trav-panel,#demo-goal,#demo-castles,#demo-camps,#demo-travelers';
  const name = e => `${e.tagName.toLowerCase()}${e.id ? `#${e.id}` : ''}${e.dataset?.act ? `[${e.dataset.act}]` : ''} "${(e.innerText || e.getAttribute('aria-label') || '').replace(/\s+/g, ' ').trim().slice(0, 28)}"`;
  const shown = e => { const r = e.getBoundingClientRect(), s = getComputedStyle(e); return r.width > 1 && r.height > 1 && s.visibility !== 'hidden' && s.display !== 'none' && Number(s.opacity) > 0.05 && e.getClientRects().length > 0; };
  // (the part of the control its scrolling ancestors and the window show)
  const clip = e => { let r = e.getBoundingClientRect(), b = { l: Math.max(0, r.left), t: Math.max(0, r.top), r: Math.min(innerWidth, r.right), b: Math.min(innerHeight, r.bottom) };
    for (let p = e.parentElement; p && p !== document.body; p = p.parentElement) { const s = getComputedStyle(p); if (/(auto|scroll|hidden|clip)/.test(s.overflowX + s.overflowY)) { const q = p.getBoundingClientRect(); b = { l: Math.max(b.l, q.left), t: Math.max(b.t, q.top), r: Math.min(b.r, q.right), b: Math.min(b.b, q.bottom) }; } }
    return b; };
  const covered = [];
  let n = 0;
  for (const e of document.querySelectorAll('button,a[href],input,select,textarea,summary,[role="button"],[data-act],h2,h3')) {
    if (e.closest(OVER) || !shown(e)) continue;
    const b = clip(e), w = b.r - b.l, h = b.b - b.t;
    if (w < 4 || h < 4) continue;
    n++;
    for (const [fx, fy, at] of [[.5, .5, 'centre'], [.1, .5, 'left'], [.9, .5, 'right'], [.5, .15, 'top'], [.5, .85, 'bottom'], [.25, .5, 'mid-left'], [.75, .5, 'mid-right']]) {
      const top = document.elementFromPoint(b.l + w * fx, b.t + h * fy), over = top?.closest?.(OVER);
      if (over) { covered.push(`${name(e)} ${at} ← #${over.id || over.parentElement?.id}`); break; }
    }
  }
  const primary = named.map(sel => {
    const e = [...document.querySelectorAll(sel)].find(shown);
    if (!e) return { sel, ok: false, why: 'not shown' };
    const b = clip(e), top = document.elementFromPoint((b.l + b.r) / 2, (b.t + b.b) / 2);
    return { sel, ok: !!top && (top === e || e.contains(top)), why: top ? name(top) : 'nothing' };
  });
  const pill = document.getElementById('demo-trav-list');
  let self = 'hidden';
  if (pill && shown(pill)) { const r = pill.getBoundingClientRect(), top = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); self = top === pill ? 'pressable' : `under ${top ? name(top) : 'nothing'}`; self += ` @${Math.round(r.left)},${Math.round(r.top)} ${Math.round(r.width)}x${Math.round(r.height)}`; }
  return { n, covered, primary, self };
};

const VILLAGE = ['.hand-build', '.hand-train', '.hand-muster', '.hand .hand-acts button:last-child', '.hand [data-act="hand-close"]'], HOST = ['.hand-march', '.hand .hand-acts button:nth-child(2)', '.hand [data-act="hand-close"]'];
const browser = await chromium.launch(muted({ headless: true }));
for (const view of opt.view.split(',')) for (const lang of opt.lang.split(',')) {
  const [width, height] = view.split('x').map(Number), touch = width < 1000;
  TAG = `${view} ${lang}`;
  const context = await browser.newContext({ viewport: { width, height }, ...(touch ? { isMobile: true, hasTouch: true } : {}), locale: lang === 'ja' ? 'ja-JP' : 'en-US', timezoneId: 'UTC', serviceWorkers: 'block' });
  await context.route('**/*', route);
  // signatures (as smoke-trav-place.mjs / smoke-travelers.mjs): the load-time Ed25519 test — the fixed text signed with a key
  // imported from the throwaway seed 32 x 0x07 — counted apart from every other signature; a private key from any seed but
  // the fixed sample seeds (0x07 preflight, 0x11 dev, 0x22 session), a private JWK, or a generateKey is listed (Q-FL33-1:
  // --pre-join allows only the preflight and no other key)
  await context.addInitScript(() => {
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
  // the game's own sound off before any script of the page runs (r0ze 2026-12-08: muted in the page too; as postjoin-landing-check.mjs)
  await context.addInitScript(() => {
    try { localStorage.setItem('ps-ffx:v1', JSON.stringify({ v: 1, muted: true })); localStorage.setItem('wylls-bgm:v1', JSON.stringify({ v: 1, on: false })); localStorage.setItem('wylls-bell:v1', JSON.stringify({ v: 1, on: false })); } catch {}
    document.addEventListener('play', e => { if (e.target && 'muted' in e.target) e.target.muted = true; }, true);
  });
  const page = await context.newPage(), problems = [];
  page.on('pageerror', e => problems.push(`page error: ${e.message}`));
  page.on('console', m => { if (m.type() === 'error') problems.push(`console: ${m.text()}`); });
  let pillSeen = 0;
  // (The page gives a new notice its place in the frame after it came, and looks for free map for the Travelers button at most
  //  every 200 ms — src/phonelayout.mjs placeNotices, src/travelhud.mjs placeList. A reading that falls between the two finds
  //  the button under what is about to go: the turn's summary at @12,136 in one run of many. That moment is no covered button,
  //  and it is not passed over either: the button is read again until it has been free for FREE ms in a row, which is longer
  //  than the page's own look (one free moment is not enough: a button that is covered again and again has those too), and the
  //  line says what lay over it and how long. Still or again under something after PASSING ms: red, as before.
  //  The goal card is the same case for whatever stands below it: at a turn's end "While you wait" grows by a line, and the card
  //  steps up in one of the next frames — 30 to 88 ms at each of 18 turns looked at frame by frame, 1440 × 900. So everything
  //  that is found under an overlay is read again in this way. FREE was 300 ms at first: a cover that came back after 350 ms got
  //  through — the check of 2026-12-28.)
  const PASSING = 1000, FREE = 1000;
  const under = r => r.covered[0] ?? (r.self.startsWith('under') ? `the Travelers button ${r.self}` : '');
  const passing = async (first, named) => {
    if (!under(first)) return first;
    const from = Date.now(); let r = first, free = 0;
    for (;;) {
      await sleep(40); r = await page.evaluate(probe, named); const t = Date.now();
      if (under(r)) { free = 0; if (t - from >= PASSING) break; } else if (t - (free ||= t) >= FREE) break;
    }
    say(`     [${TAG}] when it was read: ${under(first)}; ${free ? `free ${free - from} ms later or sooner, and it stayed so` : `still or again after ${Date.now() - from} ms: ${under(r)}`}`);
    return r;
  };
  const screen = async (label, named = [], { pill = null } = {}) => {
    await sleep(900);   // (the demo's overlays are placed on the next frame / poll; sheets slide in)
    const r = await passing(await page.evaluate(probe, named), named);
    if (opt.shots) await page.screenshot({ path: `${opt.shots}/hit-${view}-${lang}-${label.replace(/\W+/g, '-')}.png` });
    check(r.covered.length === 0, `${label}: no control of ${r.n} under a demo overlay${r.covered.length ? `: ${r.covered.slice(0, 6).join(' | ')}` : ''} (Travelers ${r.self})`);
    for (const p of r.primary) check(p.ok, `${label}: ${p.sel} answers a tap at its centre${p.ok ? '' : ` (${p.why})`}`);
    check(!r.self.startsWith('under'), `${label}: the Travelers button is pressable or hidden (${r.self})`);
    if (r.self.startsWith('pressable')) pillSeen++;
    if (pill) check(r.self.startsWith('pressable'), `${label}: the Travelers button is there (${r.self})`);
  };
  let covered = false;   // (the last press was not made because something lay over the control)
  const press = async (sel, ms = 8000) => { const l = page.locator(sel).first(); covered = false; try { await l.waitFor({ state: 'visible', timeout: ms }); if (touch) await l.tap({ timeout: 3000 }); else await l.click({ timeout: 3000 }); return true; } catch (e) { covered = /intercepts pointer events/.test(e.message); return false; } };
  const world = () => page.evaluate(async () => (await globalThis.__wyllsDemo.world()).summary());
  const skip = async n => { for (let i = 0; i < n; i++) { await page.evaluate(() => globalThis.__wyllsDemo.skip(11_000)); await sleep(1300); } };
  const tab = async t => { const is = await page.evaluate(n => globalThis.__wyllsDemo.modules['fstate.mjs']?.FS?.tab === n && document.getElementById('panel')?.dataset.drawer === 'open', t); if (!is) await press(`#tabs [data-tab="${t}"]`); await sleep(400); };
  const closeDrawer = () => press('[data-act="drawer-close"]', 1000);

  await page.goto(`${o}${pre}frontier/index.html?lang=${lang}`);
  await page.locator('[data-act="pick-faction"]').first().waitFor({ state: 'visible', timeout: 30_000 });
  // (fix-loop43: the page opens under its load cover, src/loadcover.mjs — every hit-test below reads the page once it went)
  await page.waitForFunction(() => !document.getElementById('demo-cover'), null, { timeout: 15_000 }).catch(() => {});
  await page.locator('#demo-goal').waitFor({ state: 'attached', timeout: 10_000 });
  // (demo-phone-layout, Q-V332-1: a phone held sideways — touch, landscape, 500 px high or less — gets "turn your phone
  //  upright" over the page instead of its cramped layout; every other size never sees it)
  const sideways = touch && width > height && height <= 500;
  const up = await page.evaluate(() => { const e = document.getElementById('demo-upright'); if (!e) return { shown: false };
    const s = getComputedStyle(e), b = document.querySelector('[data-act="pick-faction"]')?.getBoundingClientRect(), go = e.querySelector('[data-du="go"]');
    const top = b ? document.elementFromPoint(b.left + b.width / 2, b.top + b.height / 2) : null, gr = go?.getBoundingClientRect();
    return { shown: s.display !== 'none' && s.visibility !== 'hidden', covers: !!top?.closest?.('#demo-upright'), title: e.querySelector('h2')?.textContent ?? '', lang: e.lang,
      go: !!gr && gr.height >= 44 && document.elementFromPoint(gr.left + gr.width / 2, gr.top + gr.height / 2)?.closest?.('[data-du="go"]') === go }; });
  if (sideways) {
    check(up.shown && up.covers, `held sideways: the "turn your phone upright" notice is over the page (${JSON.stringify(up)})`);
    check(up.lang === lang && (lang === 'en' ? /turn your phone upright/i.test(up.title) : /縦に/.test(up.title)), `held sideways: the notice speaks ${lang} ("${up.title}")`);
    check(up.go, 'held sideways: its "continue sideways" answers a tap at its centre (44 px high or more)');
    if (opt.shots) await page.screenshot({ path: `${opt.shots}/hit-${view}-${lang}-upright.png` });
  } else check(!up.shown, `not held sideways: no "turn your phone upright" notice (${JSON.stringify(up)})`);
  if (!sideways) {
  await screen('picker');
  await press(`[data-act="pick-faction"] >> nth=${opt.nation}`);
  await screen('picker chosen', ['[data-stable="join-go"]']);
  }
  if (!opt['pre-join'] && !sideways) {
    const dump = async () => { if (process.env.HIT_SIGNS) say('    signs:', JSON.stringify(await page.evaluate(() => [globalThis.__smokeSigns, globalThis.__smokePreflight, globalThis.__smokeOtherKeys]))); if (process.env.HIT_DUMP) say('    acts:', await page.evaluate(() => [...document.querySelectorAll('button,[data-act]')].filter(e => e.getClientRects().length).map(e => `${e.dataset.act ?? ''}|${e.dataset.hand ?? e.dataset.pop ?? ''}|${e.className.split(' ').slice(0, 2).join('.')}`).join('  '))); };
    if (opt.keyless) {
      const faction = await page.evaluate(n => { const b = document.querySelectorAll('[data-act="pick-faction"]')[n]; return Number(b?.dataset.faction ?? b?.dataset.nation ?? n); }, Number(opt.nation));
      const j = await page.evaluate(async f => { const r = await (await globalThis.__wyllsDemo.world()).testPlay.join(f); return { ok: r?.ok ?? null, code: r?.code ?? null }; }, faction);
      check(j.ok === true, `joined nation ${faction} by the world's keyless test join${j.ok ? '' : ` (${j.code})`}`);
    } else await press('[data-stable="join-go"]:not([disabled])');
    for (let i = 0; i < 160 && !(await world()).me; i++) await sleep(250);
    check(!!(await world()).me, 'joined');
    await sleep(2500);
    await screen('welcome');
    await closeDrawer();
    // a traveler at the village makes the button its widest ("Travelers · 2 visiting"): the widest text it can have is put in
    // (triage-hit-postjoin: INTO the button's own parts — src/travelhud.mjs renderList: the words in .tl-full, the visitor
    //  count in .tl-mini's <b> — never over them. Writing the button's textContent removed both parts, so on an upright
    //  phone the compact chip of owner Q-503B-1 (a) could not be shown — "compact" then still held the full words — and
    //  the button found no place at 360x640 beside the village card: "the Travelers button is there (hidden)")
    await page.evaluate(() => { globalThis.__hitWide = setInterval(() => { const b = document.getElementById('demo-trav-list'); if (!b) return; const t = document.documentElement.lang === 'en' ? 'Travelers · 3 visiting' : '旅人・3人が来訪中';
      const full = b.querySelector('.tl-full'), count = b.querySelector('.tl-mini b');
      if (full && full.textContent !== t) full.textContent = t;
      if (count && count.textContent !== '3') count.textContent = '3'; }, 50); });
    await screen('village', VILLAGE, { pill: true });
    const parts = await page.evaluate(() => { const b = document.getElementById('demo-trav-list'); return { full: b?.querySelector('.tl-full')?.textContent ?? null, count: b?.querySelector('.tl-mini b')?.textContent ?? null, kids: b?.children.length ?? 0 }; });
    check(parts.kids === 2 && /3/.test(parts.full ?? '') && parts.count === '3', `village: the Travelers button keeps its two parts with the widest words in them (${JSON.stringify(parts)})`);
    await dump();
    // the village card's own cards: Build, Train (trains), Form a host (forms), then the host's card
    await press('.hand-build'); await screen('build card', ['.hand-pop [data-act="build"]']);
    await press('.hand-train'); await screen('train card', ['.hand-pop [data-act="train"]']);
    await dump();
    if (opt.keyless) {
      // (--keyless: no session key, so the page's Train and "Form a host" orders cannot be sent — they and the "form card"
      //  stay with the signed run in key-tests. The host the next screens need is the world's own test premise, placeHost:
      //  500 troops of the viewer's village standing on its tile, nothing ordered, nothing signed)
      const made = await page.evaluate(async () => { const w = await globalThis.__wyllsDemo.world(), me = w.summary().me; const r = w.testPlay.placeHost({ p: me.village[0], q: me.village[1], tile: me.tile }, 500); return { ok: r?.ok ?? null, code: r?.code ?? null }; });
      check(made.ok === true, `a host stands at the village by the world's test premise${made.ok ? '' : ` (${made.code})`}`);
      if (await page.locator('.hand-pop .pop-x').count()) await press('.hand-pop .pop-x', 1500);
      await sleep(2500);
    } else {
      await press('.hand-pop .pop-presets button:last-child', 2000);
      await press('.hand-pop [data-act="train"]:not([disabled])');
      for (let i = 0; i < 30 && !((await world()).me.reserve[0] >= 100); i++) await sleep(300);
      await sleep(1200);
      if (!(await page.locator('.hand-pop [data-act="muster"]').count())) await press('.hand-muster');
      await screen('form card', ['.hand-pop [data-act="muster"]']);
      await press('.hand-pop .pop-presets button:last-child', 2000);
      for (let i = 0; i < 4 && !(await world()).me.hosts.length; i++) { await press('.hand-pop [data-act="muster"]:not([disabled])', 4000); await sleep(2500); }
    }
    const host = (await world()).me.hosts[0];
    check(!!host, `a host is formed (${host?.troops})`);
    for (let i = 0; i < 8; i++) { const w = await world(), h = w.me.hosts[0]; if (h && h.state === 1 && h.readyBell < w.turn) break; await skip(1); }
    if (await page.locator('.hand-pop .pop-x').count()) await press('.hand-pop .pop-x', 1500);
    // (a slow page writes its bar anew while Playwright waits for the button to stand still, until Playwright gives up: press()
    //  says false, nothing was pressed, and it is tried again — a person's press is safe there, app.mjs `handPress`. A press
    //  that was made is never repeated, nor one that something lay over: what came of it is looked at)
    for (let i = 0; i < 4 && !(await page.locator('.hand-march').count()) && !(await press(`.hand [data-act="hand-host"][data-host="${host?.id}"]`, 4000)) && !covered; i++) await sleep(300);
    await screen('host card', HOST, { pill: true });
    await dump();
    for (let i = 0; i < 4 && !(await page.locator('.hand-pop .pop-x').count()); i++) { await press('.hand-march', 3000); await sleep(1200); }
    await screen('march card', ['.hand-pop [data-act="hand-pop"]']);
    if (await page.locator('.hand-pop .pop-x').count()) await press('.hand-pop .pop-x', 1500);
    // the order sheet, as the guide and the Hosts drawer open it
    for (let i = 0; i < 4 && !(await page.locator('#mc-title').count()); i++) { await tab('hosts'); await press(`[data-act="compose"][data-host="${host?.id}"]:not([disabled])`, 4000); await page.locator('#mc-title').waitFor({ timeout: 4000 }).catch(() => {}); }
    await screen('order sheet', ['[data-act="compose-close"]']);
    await dump();
    await press('#panel [data-act="dest-quick"]', 4000);
    await screen('order with a destination', ['[data-act="compose-close"]']);
    await press('[data-act="compose-close"]');
    await closeDrawer();
    if (await page.locator('.hand [data-act="hand-close"]').count()) await press('.hand [data-act="hand-close"]', 2000);
    // (triage-hit-postjoin: the phone's guide row is named by its own class, .next-row-go — hud/hud.mjs renderNextRow —, not
    //  by what its press does: since recs-lp45-46 (owner Q-LP45-1 (a), 2026-12-02) the demo's row carries the wait panel's
    //  first press, "Build: Farm (best tile)" = data-act "build", where it was "Open the build list" = data-act "ob-go")
    await screen('plate and guide', width < 760 ? ['.next-row-go'] : [], { pill: true });
    await dump();
    for (const t of ['holding', 'hosts', 'marches', 'nation', 'more']) { if (await page.locator(`#tabs [data-tab="${t}"]`).count()) { await tab(t); await screen(`drawer ${t}`); await closeDrawer(); } }
    await screen('map again', [], { pill: true });
    // a report over the dimmed page (the practice battle's: the same wide document): neither the button nor the goal card on it
    if (await page.locator('[data-act="practice-first"]').first().isVisible().catch(() => false)) {
      await press('[data-act="practice-first"]'); await sleep(1500);
      const r = await page.evaluate(() => { const vis = id => { const e = document.getElementById(id); return !!e && e.getClientRects().length > 0 && getComputedStyle(e).visibility !== 'hidden'; }; return { doc: document.body.dataset.doc, pill: vis('demo-trav-list'), goal: vis('demo-goal') }; });
      await screen('report page');
      check(r.doc !== 'wide' || (!r.pill && !r.goal), `a wide report: no Travelers button, no goal card on its dimmed page (${JSON.stringify(r)})`);
      await closeDrawer(); if (await page.locator('[data-act="drawer-close"]').first().isVisible().catch(() => false)) await closeDrawer();
      await sleep(600);
    }
    // the list opens from the button, and a press on a control outside it closes it and works
    await press('#demo-trav-list');
    await sleep(400);
    check(await page.locator('#demo-trav-panel').isVisible(), 'the Travelers button opens the list');
    const inView = await page.evaluate(() => { const r = document.getElementById('demo-trav-panel').getBoundingClientRect(); return r.left >= 0 && r.top >= 0 && r.right <= innerWidth && r.bottom <= innerHeight; });
    check(inView, 'the list is inside the window');
    if (opt.shots) await page.screenshot({ path: `${opt.shots}/hit-${view}-${lang}-list.png` });
    await press('#tabs [data-tab="hosts"]'); await sleep(500);
    check(await page.locator('#demo-trav-panel').isHidden() && await page.evaluate(() => document.getElementById('panel').dataset.drawer === 'open'), 'a press on a tab closes the list and opens the tab');
    await closeDrawer();
  }
  if (opt['pre-join'] || opt.keyless) {
    const g = await page.evaluate(() => [globalThis.__smokeSigns, globalThis.__smokePreflight, globalThis.__smokeOtherKeys]);
    check(g[0] === 0 && g[1] <= 1, `nothing signed but the load-time preflight (other ${g[0]}, preflight ${g[1]})`);
    check(Array.isArray(g[2]) && g[2].length === 0, `no private key but the fixed sample seeds (${g[2]?.join(', ') || 'none'})`);
  }
  check(problems.length === 0, `no console / page errors ${[...new Set(problems)].slice(0, 4).join(' | ')}`);
  await context.close();
}
check(offsite.length === 0, `no request left the host (${offsite.length})`);
await browser.close();
say(fails.length ? `\n${fails.length} check(s) failed` : '\nall hit-test checks passed');
process.exit(fails.length ? 1 : 0);
