#!/usr/bin/env node
// test-gaps-14: the travelers panel and markers on every screen size, BEFORE joining (verify-pr332's fixes 1-4 to #332,
// fix-loop33). Headless Chromium on the REAL Pages host name (dist/ routed in the browser as smoke-travelers.mjs does: no
// socket, every other request refused and counted). The start button is never pressed: only the page's load-time Ed25519
// test signs (counted apart, as smoke.mjs does); any other signature or private key fails the run.
//
//   node smoke-trav-place.mjs --pre-join [--dir dist] [--view 320x568,…] [--lang en,ja] [--origin URL --prefix /wylls/]
//
// Per context (default: verify-pr332's 8 sizes × EN/JA; touch below 1000 px wide):
//   F1  (4d5b7ee2c) with the list open, the Travelers button keeps its place: its `placed` class never flips for 3 s, and placed when pressed it is still placed
//       (the open panel was "taken map" for the button's own hit test: it blinked every 200 ms on a phone held sideways).
//   F1/F3 (4d5b7ee2c, 0e10a3fd4) the open panel lies inside the window, never under the top bar or its dial, and its
//       Close answers a tap at its centre (before: pushed up 8 px under the bar, Close covered — CI smoke-travelers).
//   F2  (23e80ac94) after Talk (new content, a new height) the panel is where it settles already two frames later: the
//       place 2 frames after the press equals the place 600 ms after it, 4 presses (before: up to 200 ms late, a tap in
//       between landed on the map). Counted: in how many contexts Talk moved the panel at all (the check is not empty).
//   F4  (7af73af36) a traveler's marker is one element for as long as it is on screen: the same node every frame while it
//       walks, never replaced (before: rebuilt at every step, a press could end on its replacement). Counted: how many
//       markers moved while watched (the check is not empty).
// The post-join part (join, trade) is not here: that signs (Q-FL33-1, r0ze's).
import { chromium } from 'playwright-core';
import { parseArgs } from 'node:util';
import { readFile, stat } from 'node:fs/promises';
import { extname, join, normalize, resolve, sep } from 'node:path';
import { TYPES } from './serve.mjs';
import { muted } from '../../scripts/browser/muted.mjs';

const { values: opt } = parseArgs({ options: {
  dir: { type: 'string', default: new URL('dist', import.meta.url).pathname }, origin: { type: 'string', default: 'https://r0ze998.github.io' }, prefix: { type: 'string', default: '/wylls/' },
  lang: { type: 'string', default: 'en,ja' }, view: { type: 'string', default: '320x568,360x640,390x844,430x932,768x1024,844x390,932x430,1280x800,1920x1080' }, 'pre-join': { type: 'boolean', default: false },
  parallel: { type: 'string', default: '4' },
} });
if (!opt['pre-join']) { console.error('smoke-trav-place.mjs runs only before joining: pass --pre-join'); process.exit(2); }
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

// in the page: the open panel's place, against the top bar / dial and the window, and what answers its Close
const panelState = () => {
  const p = document.getElementById('demo-trav-panel'), r = p.getBoundingClientRect();
  const seen = e => e.getClientRects().length && getComputedStyle(e).visibility !== 'hidden';
  const under = [...document.querySelectorAll('.topbar,.dial')].filter(seen).map(e => e.getBoundingClientRect())
    .filter(b => b.bottom < innerHeight / 2 && b.left < r.right && b.right > r.left && r.top < b.bottom - 0.5).map(b => Math.round(b.bottom));
  const c = p.querySelector('[data-dt="close"]'), cr = c?.getBoundingClientRect();
  const top = cr ? document.elementFromPoint((cr.left + cr.right) / 2, (cr.top + cr.bottom) / 2) : null;
  const name = e => (e ? `${e.tagName.toLowerCase()}${e.id ? `#${e.id}` : ''}.${String(e.className).split(' ')[0]}` : 'nothing');
  return { hidden: p.hidden, rect: [r.left, r.top, r.right, r.bottom].map(Math.round), inView: r.left >= 0 && r.top >= 0 && r.right <= innerWidth + 0.5 && r.bottom <= innerHeight + 0.5,
    under, closeOk: !!top && (top === c || c.contains(top)), closeTop: name(top) };
};

async function run(view, lang, browser) {
  const [width, height] = view.split('x').map(Number), touch = width < 1000, TAG = `${view} ${lang}`, out = [];
  const check = (ok, what) => { out.push(`${ok ? 'ok  ' : 'FAIL'} [${TAG}] ${what}`); if (!ok) fails.push(`[${TAG}] ${what}`); };
  const context = await browser.newContext({ viewport: { width, height }, ...(touch ? { isMobile: true, hasTouch: true } : {}), locale: lang === 'ja' ? 'ja-JP' : 'en-US', timezoneId: 'UTC', serviceWorkers: 'block' });
  await context.route('**/*', route);
  // signatures (smoke-travelers.mjs): the load-time test (seed 0x07, fixed text) apart from every other; other private keys listed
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
  const page = await context.newPage(), problems = [];
  page.on('pageerror', e => problems.push(`page error: ${e.message}`));
  page.on('console', m => { if (m.type() === 'error') problems.push(`console: ${m.text()}`); });
  await page.goto(`${o}${pre}frontier/index.html?lang=${lang}`);
  await page.locator('[data-act="pick-faction"]').first().waitFor({ state: 'visible', timeout: 30_000 });
  await page.locator('#demo-trav-list').waitFor({ state: 'attached', timeout: 10_000 });
  await sleep(1500);
  // (demo-phone-layout, verify-pr345) a phone held sideways shows "turn your phone upright" over the whole page: the
  // player who presses "Continue sideways anyway" gets the page below it, and that page is what is checked here
  const upright = await page.evaluate(() => { const u = document.getElementById('demo-upright'); return !!u && getComputedStyle(u).display !== 'none'; });
  if (upright) {
    const go = page.locator('#demo-upright [data-du="go"]');
    if (touch) await go.tap({ timeout: 5000 }); else await go.click({ timeout: 5000 });
    const gone = await page.evaluate(() => getComputedStyle(document.getElementById('demo-upright')).display === 'none');
    check(gone, 'held sideways: "Continue sideways anyway" puts the upright notice away (the checks below are on the page under it)');
    await sleep(300);
  }
  const stats = { moved: 0, watched: 0, talkMoved: false };

  // ---- F4: the markers, watched for up to 12 s (a turn is 12 s: a traveler walks in some of them)
  const m = await page.evaluate(async () => {
    // (a marker that leaves the screen is removed and made again when it comes back: only a new node for a marker that was
    //  on screen in the frame before counts as a replacement)
    const box = document.getElementById('demo-travelers'), el0 = new Map(), at0 = new Map(), ids = new Set(), moved = new Set();
    let replaced = 0;
    const t0 = performance.now();
    while (performance.now() - t0 < 3_000 || (moved.size === 0 && performance.now() - t0 < 12_000)) {
      await new Promise(r => requestAnimationFrame(r));
      const now = new Map([...box.children].map(e => [e.dataset.id ?? e.dataset.traveler, e]));
      for (const id of [...el0.keys()]) if (!now.has(id)) el0.delete(id);
      for (const [id, el] of now) {
        ids.add(id);
        const at = `${el.style.left || el.getBoundingClientRect().left},${el.style.top || el.getBoundingClientRect().top}`;
        if (!el0.has(id)) { el0.set(id, el); at0.set(id, at); continue; }
        if (el0.get(id) !== el) { replaced++; el0.set(id, el); }
        if (at0.get(id) !== at) moved.add(id);
      }
    }
    return { ids: [...ids], moved: [...moved], replaced, rebuilt: 0 };
  });
  stats.watched = m.ids.length; stats.moved = m.moved.length;
  check(m.replaced === 0, `F4 a marker stays one element while it is on screen (${m.ids.length} watched, ${m.moved.length} walked: ${m.moved.join(',') || '-'}; replaced ${m.replaced})`);

  // ---- F1/F3: the list open, from the button (or, when it has no free place, as its press does)
  const pillPlaced = await page.evaluate(() => document.getElementById('demo-trav-list').classList.contains('placed'));
  if (pillPlaced) { const l = page.locator('#demo-trav-list'); if (touch) await l.tap(); else await l.click(); }
  else await page.evaluate(() => document.getElementById('demo-trav-list').click());
  await page.locator('#demo-trav-panel:not([hidden])').waitFor({ timeout: 5000 });
  const flips = await page.evaluate(async () => {
    const b = document.getElementById('demo-trav-list');
    await new Promise(r => setTimeout(r, 300));
    let n = 0, was = b.classList.contains('placed');
    const obs = new MutationObserver(() => { const now = b.classList.contains('placed'); if (now !== was) { n++; was = now; } });
    obs.observe(b, { attributes: true, attributeFilter: ['class'] });
    await new Promise(r => setTimeout(r, 3000));
    obs.disconnect();
    return { n, placed: was };
  });
  // (verify-pr335: and a button that was placed when pressed is still placed — with the open panel taken for map, 4d5b7ee2c
  //  reverted, it was hidden at once and stayed hidden: no flip after the settle, so the flip count alone passed)
  check(flips.n === 0 && (!pillPlaced || flips.placed), `F1 the list open, the Travelers button keeps its place for 3 s (${flips.n} flips; ${flips.placed ? 'placed' : 'hidden'}; reached by ${pillPlaced ? 'a press on it' : 'its click: no free place'})`);
  let ps = await page.evaluate(panelState);
  check(!ps.hidden && ps.inView, `F1 the open list lies inside the window (${ps.rect})`);
  check(ps.under.length === 0, `F3 the open list is not under the top bar / dial (top ${ps.rect[1]}${ps.under.length ? `, bar bottom ${ps.under}` : ''})`);
  check(ps.closeOk, `F3 the list's Close answers a tap at its centre (${ps.closeTop})`);

  // ---- F2: a traveler's panel, Talk 4 times: placed two frames after each press as it is 600 ms later
  const id = 'tamsin';
  const it = page.locator(`#demo-trav-panel [data-dt="open"][data-id="${id}"]`);
  // (a real press, with Playwright's own check that nothing else receives it: under the top bar it would not land)
  const landed = await (touch ? it.tap({ timeout: 5000 }) : it.click({ timeout: 5000 })).then(() => true, e => e.message.split('\n').find(l => /intercepts|not visible|outside/.test(l))?.trim() ?? 'timeout');
  check(landed === true, `F3 a press on a traveler in the open list lands on it${landed === true ? '' : ` (${landed})`}`);
  if (landed !== true) await it.evaluate(e => e.click());
  await page.locator(`#demo-trav-panel [data-dt-name="${id}"]`).waitFor({ timeout: 5000 });
  await sleep(500);
  const talks = await page.evaluate(async () => {
    const p = document.getElementById('demo-trav-panel'), frame = () => new Promise(r => requestAnimationFrame(r));
    const place = () => `${p.style.top}|${p.style.left}|${p.style.maxHeight}`;
    const res = [];
    for (let i = 0; i < 4; i++) {
      const before = place();
      p.querySelector('[data-dt="talk"]').click();
      await frame(); await frame();
      const soon = place();
      await new Promise(r => setTimeout(r, 600));
      res.push({ before, soon, later: place() });
    }
    return res;
  });
  const late = talks.filter(t => t.soon !== t.later);
  stats.talkMoved = talks.some(t => t.later !== t.before);
  check(late.length === 0, `F2 after Talk the panel is placed within two frames (${talks.length} presses, late ${late.length}${late.length ? `: ${late.map(t => `${t.soon} → ${t.later}`).join(' ; ')}` : ''}; Talk moved it: ${stats.talkMoved})`);
  ps = await page.evaluate(panelState);
  check(ps.inView && ps.under.length === 0 && ps.closeOk, `F1/F3 after Talk: inside the window, below the top bar, Close answers (${ps.rect}; ${ps.closeTop})`);
  await page.locator('#demo-trav-panel [data-dt="close"]').evaluate(e => e.click());
  check(await page.locator('#demo-trav-panel').isHidden(), 'Close hides the panel');

  const s = await page.evaluate(() => [globalThis.__smokeSigns, globalThis.__smokePreflight, globalThis.__smokeOtherKeys]);
  check(s[0] === 0 && s[1] <= 1, `nothing signed but the load-time preflight (other ${s[0]}, preflight ${s[1]})`);
  check(s[2].length === 0, `no private key but the fixed sample seeds (${s[2].join(', ') || 'none'})`);
  check(problems.length === 0, `no console / page errors ${[...new Set(problems)].slice(0, 4).join(' | ')}`);
  await context.close();
  return { out, stats };
}

const browser = await chromium.launch(muted({ headless: true }));
const jobs = opt.view.split(',').flatMap(v => opt.lang.split(',').map(l => [v, l]));
const results = [];
for (let i = 0; i < jobs.length; i += Number(opt.parallel)) {
  const batch = await Promise.all(jobs.slice(i, i + Number(opt.parallel)).map(([v, l]) => run(v, l, browser).catch(e => { fails.push(`[${v} ${l}] ${e.message.split('\n')[0]}`); return { out: [`FAIL [${v} ${l}] ${e.message.split('\n')[0]}`], stats: {} }; })));
  for (const r of batch) { for (const l of r.out) say(l); results.push(r.stats); }
}
await browser.close();
// (the checks are not empty: somewhere a marker walked while watched, and somewhere Talk moved the panel)
const walked = results.reduce((n, s) => n + (s.moved ?? 0), 0), talkMoved = results.filter(s => s.talkMoved).length;
const ok = (c, w) => { say(`${c ? 'ok  ' : 'FAIL'} ${w}`); if (!c) fails.push(w); };
ok(walked > 0, `F4 is not empty: ${walked} marker(s) walked while watched, over ${results.length} contexts`);
ok(talkMoved > 0, `F2 is not empty: Talk moved the panel in ${talkMoved} of ${results.length} contexts`);
ok(offsite.length === 0, `no request left the host (${offsite.length})`);
say(fails.length ? `\n${fails.length} check(s) failed` : '\nall travelers placement checks passed');
process.exit(fails.length ? 1 : 0);
