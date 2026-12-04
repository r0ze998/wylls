#!/usr/bin/env node
// fix-cover-keyboard (verify-pr408b §3): while the load cover stands (src/loadcover.mjs), the KEYBOARD reaches nothing
// under it — as a tap does not. Before: Tab moved the focus to the Travelers / Relations buttons and the nation picker under
// the cover, and Enter / Space pressed them (Relations opened under the cover). The cover now holds the focus and the page
// gets no key, no click, no focus and is hidden from assistive tech until it goes (coverFence); after it, all as before.
// Headless Chromium on the REAL Pages host name (dist/ routed in the browser as smoke-steady.mjs does: no socket, every
// other request refused and counted). The start button is never pressed: only the page's load-time Ed25519 test signs
// (counted apart, as smoke.mjs does); any other signature or private key fails the run.
//
//   node smoke-cover-keys.mjs --pre-join [--dir dist] [--view 390x844,1440x900] [--lang en,ja] [--origin URL --prefix /wylls/]
//
//   K1  under the cover (once the page has built its HUD there): the focus is on the cover; the cover is role=status,
//       aria-live=polite; every other part of the page is aria-hidden + aria-busy
//   K2  Tab, Enter, Space, Shift+Tab, Tab, an arrow, H, Escape, Tab, Enter — each one judged while the cover still stood after
//       it (a slow runner lifts the cover sooner or later: up to 3 loads, Tab / Shift+Tab / Enter / Space at least once): the
//       focus stays on the cover, no key and no click reaches the page's document listeners, no panel opens
//   K3  a script's focus() and click() on a control under the cover (as a screen reader's "activate"): the focus goes back
//       to the cover, nothing opens
//   K4  (a load where every key came under the cover) at the cover's going the page is as a load with no keys leaves it (the same pressed / expanded count and drawer)
//   K5  after: aria-hidden / aria-busy taken back, the focus on what the page last focused (if it can take it) or the body
//       (sideways, with the upright notice standing: on its button — #458 A11Y-1);
//       Tab focuses a page control, keys reach the page again, Enter on Relations (where it shows) opens its panel
import { chromium } from 'playwright-core';
import { muted } from '../../scripts/browser/muted.mjs';
import { parseArgs } from 'node:util';
import { readFile, stat } from 'node:fs/promises';
import { extname, join, normalize, resolve, sep } from 'node:path';
import { TYPES } from './serve.mjs';

const COVER_MS = 12_000;
const { values: opt } = parseArgs({ options: {
  dir: { type: 'string', default: new URL('dist', import.meta.url).pathname }, origin: { type: 'string', default: 'https://r0ze998.github.io' }, prefix: { type: 'string', default: '/wylls/' },
  lang: { type: 'string', default: 'en,ja' }, view: { type: 'string', default: '390x844,1440x900' }, 'pre-join': { type: 'boolean', default: false },
} });
if (!opt['pre-join']) { console.error('smoke-cover-keys.mjs runs only before joining: pass --pre-join'); process.exit(2); }
const say = (...a) => console.log(...a);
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

// signatures (as smoke-steady.mjs): the load-time test (seed 0x07, fixed text) apart from every other; other private keys listed
const SIGNS = () => {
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
};
// (the page's own document listeners, as the page registers them: bubble phase on document — they count what reaches it)
const COUNT = () => { const n = globalThis.__keysProbe = { key: 0, click: 0 }; document.addEventListener('keydown', () => n.key++); document.addEventListener('click', () => n.click++); };
const BUILT = () => document.getElementById('demo-cover') && (document.querySelector('#demo-rel-btn:not([hidden])') || document.querySelectorAll('[data-act="pick-faction"]').length);
const STATE = () => {
  const c = document.getElementById('demo-cover'), a = document.activeElement;
  const parts = [...document.body.children].filter(e => e !== c && !/^(SCRIPT|STYLE|LINK|TEMPLATE|NOSCRIPT)$/.test(e.tagName));
  return { cover: !!c, inCover: !!c && (a === c || c.contains(a)), active: a ? (a.id || a.tagName) : null, key: globalThis.__keysProbe?.key, click: globalThis.__keysProbe?.click,
    pressed: document.querySelectorAll('[aria-pressed="true"],[aria-expanded="true"],[aria-selected="true"]').length, drawer: document.body.dataset.drawer,
    rel: !document.getElementById('demo-rel-panel')?.hidden, trav: !document.getElementById('demo-trav-panel')?.hidden,
    parts: parts.length, hidden: parts.filter(e => e.getAttribute('aria-hidden') === 'true' && e.getAttribute('aria-busy') === 'true').length,
    busyLeft: parts.filter(e => e.getAttribute('aria-busy') === 'true').length,
    up: (u => !!u && getComputedStyle(u).display !== 'none')(document.getElementById('demo-upright')), onGo: !!a?.closest?.('#demo-upright [data-du="go"]'),
    role: c?.getAttribute('role'), live: c?.getAttribute('aria-live'), relShown: (b => !!b && !b.hidden && b.getClientRects().length > 0 && getComputedStyle(b).visibility !== 'hidden')(document.getElementById('demo-rel-btn')) };
};
const KEYS = ['Tab', 'Enter', 'Space', 'Shift+Tab', 'Tab', 'ArrowRight', 'KeyH', 'Escape', 'Tab', 'Enter'], TRIES = 3;

async function run(view, lang, browser) {
  const [width, height] = view.split('x').map(Number), sideways = width > height && height <= 500, touch = width < 1000 || sideways, TAG = `${view} ${lang}`, out = [];
  const check = (ok, what) => { out.push(`${ok ? 'ok  ' : 'FAIL'} [${TAG}] ${what}`); if (!ok) fails.push(`[${TAG}] ${what}`); };
  const context = await browser.newContext({ viewport: { width, height }, ...(touch ? { isMobile: true, hasTouch: true } : {}), locale: lang === 'ja' ? 'ja-JP' : 'en-US', timezoneId: 'UTC', serviceWorkers: 'block' });
  await context.route('**/*', route);
  await context.addInitScript(SIGNS);
  await context.addInitScript(COUNT);
  const url = `${o}${pre}frontier/index.html?lang=${lang}`, problems = [];
  // (the control: the same load with no keys, read at the cover's going)
  const ctl = await context.newPage();
  await ctl.goto(url, { waitUntil: 'commit' });
  await ctl.waitForFunction(() => !document.getElementById('demo-cover'), null, { timeout: COVER_MS, polling: 'raf' });
  const c0 = await ctl.evaluate(STATE);
  await ctl.close();
  // (the cover stands about 1–2 s, longer or shorter on a slow runner: a key is judged only when the cover still stood after
  //  it — the fence works at the moment of the key — and the keys go on in a new load, up to TRIES, until each kind was
  //  judged; CI's first run saw the cover go after Enter, and the keys after it reach the page as they should)
  let page = null, judged = new Map(), complete = false, lastK3 = null, navs = 0;
  for (let t = 1; t <= TRIES && !complete; t++) {
    if (page) await page.close();
    page = await context.newPage();
    navs = 0; page.on('framenavigated', f => { if (f === page.mainFrame()) navs++; });
    page.on('pageerror', e => problems.push(`page error: ${e.message}`));
    // (Enter on Relations after the cover is the first gesture: the music starts, and a headless runner has no audio device —
    //  Chromium's own line about it is not the page's error)
    page.on('console', m => { if (m.type() === 'error' && !/^The AudioContext encountered an error from the audio device or the WebAudio renderer\.$/.test(m.text())) problems.push(`console: ${m.text()}`); });
    await page.goto(url, { waitUntil: 'commit' });
    await page.waitForFunction(BUILT, null, { timeout: COVER_MS, polling: 'raf' }).catch(() => {});
    const s0 = await page.evaluate(STATE);
    if (!s0.cover) { out.push(`     [${TAG}] load ${t}: the cover went before the page had built under it; again`); continue; }
    check(s0.inCover, `K1 load ${t}: the focus is on the cover (${s0.active})`);
    check(s0.role === 'status' && s0.live === 'polite', `K1 load ${t}: the cover is role=status, aria-live=polite (${s0.role}, ${s0.live})`);
    check(s0.parts > 0 && s0.hidden === s0.parts, `K1 load ${t}: every part of the page beside the cover is aria-hidden + aria-busy (${s0.hidden}/${s0.parts})`);
    // K3 first (one step): a script's focus() / click() on a control under the cover
    const sc = await page.evaluate(() => {
      const t = document.querySelector('#demo-rel-btn') || document.querySelector('[data-act="pick-faction"]');
      t?.focus(); const kept = document.activeElement === document.getElementById('demo-cover'); t?.click();
      return { id: t?.id || t?.tagName, kept, cover: !!document.getElementById('demo-cover') };
    });
    const s2 = await page.evaluate(STATE);
    lastK3 = sc.id;
    if (sc.cover) {
      check(sc.kept, `K3 load ${t}: a script's focus() on ${sc.id} under the cover: the focus went back to the cover`);
      check(!s2.rel && !s2.trav && s2.click === 0, `K3 load ${t}: its click() reached nothing (Relations ${s2.rel}, clicks ${s2.click})`);
      judged.set('K3', (judged.get('K3') ?? 0) + 1);
    }
    let prev = s2, seen = [], all = s2.cover;
    for (const k of KEYS) {
      if (!prev.cover) { all = false; break; }
      const nav0 = navs;
      await page.keyboard.press(k);
      const s = await page.evaluate(STATE).catch(() => null);
      // (the old cover: Tab reached the Wylls mark — a link — and Enter followed it, a new page under the cover)
      if (!s || navs !== nav0) { check(false, `K2 load ${t}: ${k} under the cover navigated the page`); seen.push(`${k}:navigated`); all = false; await page.waitForLoadState('domcontentloaded').catch(() => {}); break; }
      if (!s.cover) { seen.push(`${k}:(cover went)`); all = false; break; }
      const okk = s.inCover && s.key === prev.key && s.click === prev.click && !s.rel && !s.trav;
      seen.push(`${k}:${okk ? 'ok' : `!${s.active},keys${s.key},clicks${s.click},rel${s.rel}`}`);
      check(okk, `K2 load ${t}: ${k} under the cover: the focus stayed on it, no key or click reached the page, nothing opened (${s.active})`);
      judged.set(k, (judged.get(k) ?? 0) + 1);
      prev = s;
    }
    out.push(`     [${TAG}] load ${t}: keys under the cover: ${seen.join(' ') || '(none)'}`);
    await page.waitForFunction(() => !document.getElementById('demo-cover'), null, { timeout: COVER_MS, polling: 'raf' });
    const sl = await page.evaluate(STATE);
    if (all && sc.cover) {
      complete = true;
      check(sl.pressed === c0.pressed && sl.drawer === c0.drawer && !sl.rel && !sl.trav && sl.key === 0 && sl.click === 0,
        `K4 every key under the cover: at its going the page is as a load with no keys leaves it (pressed ${sl.pressed} vs ${c0.pressed}, drawer ${sl.drawer} vs ${c0.drawer}, keys ${sl.key}, clicks ${sl.click})`);
    }
  }
  const missing = ['K3', ...new Set(KEYS)].filter(k => !judged.get(k));
  check(['K3', 'Tab', 'Shift+Tab', 'Enter', 'Space'].every(k => judged.get(k)), `K2/K3 judged under the cover in ${TRIES} load(s) at most: ${[...judged].map(([k, n]) => `${k}×${n}`).join(' ')}${missing.length ? ` (not reached: ${missing.join(' ')})` : ''}`);
  if (!complete) out.push(`     [${TAG}] K4 not judged: the cover went before the whole key sequence in each of ${TRIES} loads (each key that was under it is judged above)`);
  const sc = { id: lastK3 };
  await page.waitForTimeout(300);
  const s3 = await page.evaluate(STATE);
  check(s3.hidden === 0 && s3.busyLeft === 0, `K5 aria-hidden / aria-busy taken back (${s3.hidden} hidden, ${s3.busyLeft} busy)`);
  // (#458 a11y-audit A11Y-1: on a phone held sideways the upright notice — a modal dialog over the page — stands when the
  //  cover goes and takes the focus on its one button, phonelayout.mjs uprightFence; fix-458: CI's 667x375 run)
  if (s3.up) check(s3.onGo, `K5 the upright notice stands: the focus is on "Continue sideways anyway" (${s3.active})`);
  else check(s3.active === sc.id || s3.active === 'BODY', `K5 the focus is on what the page last focused or on the body (${s3.active})`);
  await page.evaluate(() => document.activeElement?.blur());
  await page.keyboard.press('Tab');
  const a1 = await page.evaluate(() => (document.activeElement && document.activeElement !== document.body ? document.activeElement.id || document.activeElement.className || document.activeElement.tagName : null));
  check(!!a1, `K5 Tab focuses a page control again (${a1})`);
  check((await page.evaluate(STATE)).key > 0, 'K5 keys reach the page again');
  // (where the Relations button shows after the cover — 390x844 and the PC; on a small phone the sheet takes its slot)
  if (s3.relShown) {
    await page.focus('#demo-rel-btn'); await page.keyboard.press('Enter'); await page.waitForTimeout(250);
    check((await page.evaluate(STATE)).rel, 'K5 Enter on Relations opens its panel');
  }
  const s = await page.evaluate(() => [globalThis.__smokeSigns, globalThis.__smokePreflight, globalThis.__smokeOtherKeys]);
  check(s[0] === 0 && s[1] <= 1, `nothing signed but the load-time preflight (other ${s[0]}, preflight ${s[1]})`);
  check(s[2].length === 0, `no private key but the fixed sample seeds (${s[2].join(', ') || 'none'})`);
  check(problems.length === 0, `no console / page errors ${[...new Set(problems)].slice(0, 4).join(' | ')}`);
  await context.close();
  return out;
}

const browser = await chromium.launch(muted({ headless: true }));
for (const v of opt.view.split(',')) for (const l of opt.lang.split(',')) {
  const out = await run(v, l, browser).catch(e => { fails.push(`[${v} ${l}] ${e.message.split('\n')[0]}`); return [`FAIL [${v} ${l}] ${e.message.split('\n')[0]}`]; });
  for (const x of out) say(x);
}
await browser.close();
if (offsite.length) fails.push(`requests left the host: ${offsite.length}`);
say(`${offsite.length ? 'FAIL' : 'ok  '} no request left the host (${offsite.length})`);
say(fails.length ? `\n${fails.length} check(s) failed` : '\nall cover keyboard checks passed');
process.exit(fails.length ? 1 : 0);
