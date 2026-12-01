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
//   K2  Tab ×6, Shift+Tab ×2, Enter, Space, arrows, + / H / M / Escape, Tab, Enter: the focus never leaves the cover, no key
//       and no click reaches the page's document listeners, no panel opens
//   K3  a script's focus() and click() on a control under the cover (as a screen reader's "activate"): the focus goes back
//       to the cover, nothing opens
//   K4  at the cover's going the page is as a load with no keys leaves it (the same pressed / expanded count and drawer)
//   K5  after: aria-hidden / aria-busy taken back, the focus on what the page last focused (if it can take it) or the body;
//       Tab focuses a page control, keys reach the page again, Enter on Relations (where it shows) opens its panel
import { chromium } from 'playwright-core';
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
    role: c?.getAttribute('role'), live: c?.getAttribute('aria-live'), relShown: (b => !!b && !b.hidden && b.getClientRects().length > 0 && getComputedStyle(b).visibility !== 'hidden')(document.getElementById('demo-rel-btn')) };
};
const KEYS = ['Tab', 'Tab', 'Tab', 'Tab', 'Tab', 'Tab', 'Shift+Tab', 'Shift+Tab', 'Enter', 'Space', 'ArrowRight', 'ArrowDown', 'Equal', 'KeyH', 'KeyM', 'Escape', 'Tab', 'Enter'];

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
  const page = await context.newPage();
  page.on('pageerror', e => problems.push(`page error: ${e.message}`));
  page.on('console', m => { if (m.type() === 'error') problems.push(`console: ${m.text()}`); });
  await page.goto(url, { waitUntil: 'commit' });
  await page.waitForFunction(BUILT, null, { timeout: COVER_MS, polling: 'raf' }).catch(() => {});
  const s0 = await page.evaluate(STATE);
  check(s0.cover, `K1 the cover stands when the keys start (the page built under it: Relations button ${s0.relShown ? 'placed' : 'not shown here'})`);
  check(s0.inCover, `K1 the focus is on the cover (${s0.active})`);
  check(s0.role === 'status' && s0.live === 'polite', `K1 the cover is role=status, aria-live=polite (${s0.role}, ${s0.live})`);
  check(s0.parts > 0 && s0.hidden === s0.parts, `K1 every part of the page beside the cover is aria-hidden + aria-busy (${s0.hidden}/${s0.parts})`);
  const seen = [];
  for (const k of KEYS) { await page.keyboard.press(k); const s = await page.evaluate(STATE); seen.push(`${k}:${s.cover ? 'C' : '-'}${s.inCover ? '' : `!${s.active}`}`); }
  const s1 = await page.evaluate(STATE);
  check(s1.cover, `K2 the cover still stood after the keys (${seen.join(' ')})`);
  check(seen.every(x => !x.includes('!')), 'K2 Tab / Shift+Tab / Enter / Space / arrows: the focus never left the cover');
  check(s1.key === 0 && s1.click === 0, `K2 no key and no click reached the page (keys ${s1.key}, clicks ${s1.click})`);
  check(!s1.rel && !s1.trav, `K2 no panel opened (Relations ${s1.rel}, Travelers ${s1.trav})`);
  const sc = await page.evaluate(() => {
    const t = document.querySelector('#demo-rel-btn') || document.querySelector('[data-act="pick-faction"]');
    t?.focus(); const kept = document.activeElement === document.getElementById('demo-cover'); t?.click();
    return { id: t?.id || t?.tagName, kept };
  });
  const s2 = await page.evaluate(STATE);
  check(s2.cover && sc.kept, `K3 a script's focus() on ${sc.id} under the cover: the focus went back to the cover`);
  check(!s2.rel && !s2.trav && s2.click === 0, `K3 its click() reached nothing (Relations ${s2.rel}, clicks ${s2.click})`);
  await page.waitForFunction(() => !document.getElementById('demo-cover'), null, { timeout: COVER_MS, polling: 'raf' });
  const sl = await page.evaluate(STATE);
  check(sl.pressed === c0.pressed && sl.drawer === c0.drawer && !sl.rel && !sl.trav && sl.key === 0 && sl.click === 0,
    `K4 at the cover's going the page is as a load with no keys leaves it (pressed ${sl.pressed} vs ${c0.pressed}, drawer ${sl.drawer} vs ${c0.drawer}, keys ${sl.key}, clicks ${sl.click})`);
  await page.waitForTimeout(300);
  const s3 = await page.evaluate(STATE);
  check(s3.hidden === 0 && s3.busyLeft === 0, `K5 aria-hidden / aria-busy taken back (${s3.hidden} hidden, ${s3.busyLeft} busy)`);
  check(s3.active === sc.id || s3.active === 'BODY', `K5 the focus is on what the page last focused or on the body (${s3.active})`);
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

const browser = await chromium.launch({ headless: true });
for (const v of opt.view.split(',')) for (const l of opt.lang.split(',')) {
  const out = await run(v, l, browser).catch(e => { fails.push(`[${v} ${l}] ${e.message.split('\n')[0]}`); return [`FAIL [${v} ${l}] ${e.message.split('\n')[0]}`]; });
  for (const x of out) say(x);
}
await browser.close();
if (offsite.length) fails.push(`requests left the host: ${offsite.length}`);
say(`${offsite.length ? 'FAIL' : 'ok  '} no request left the host (${offsite.length})`);
say(fails.length ? `\n${fails.length} check(s) failed` : '\nall cover keyboard checks passed');
process.exit(fails.length ? 1 : 0);
