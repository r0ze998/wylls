#!/usr/bin/env node
// test-gaps-22 (#391 ㉔-3 Relations re-land, #396 fix-loop41, #388 fix-v373): what PR CI did not see in a real browser.
//
// merge-live-381 is the model case: before joining, the Relations button jumped between two places every 200 ms (its
// free-map hit test saw its own <svg>/<span> as "something on top"), LIVE clicks missed it, fell on the map and closed the
// nation picker. smoke.mjs --pre-join (CI) checks the button at two sizes only, presses it only after it has stood still for
// 300 ms, excuses any move made within 1 s of a change around it, and on the CI runner's EN phone (390x844, Linux fonts)
// the button has no free map so it never presses at all. Here, in the same clean browser (the bundle routed at the real
// Pages host name, no server, no socket, any other request refused and counted):
//
//   pre-join, 8 sizes (320x568 … 1920x1080, phones with touch) x EN/JA:
//     - the button never goes back and forth: its places over 4 s of frames, raw (no "explained" filter), never return to
//       a place it left (A→B→A) and are at most 2 (the first settle, or the phone sheet's one-frame jump D-fix-relations2-1);
//     - placed: 6 IMMEDIATE real presses (box read, pressed at once — no stillness wait, as a player does): each toggles the
//       card, every pointer/mouse/touch event is the button's, the nation picker is still there, the card says "pick a
//       nation", no "AI" in it;
//     - not placed (no free map on that layout): hidden with 0 flips over 3 s and the picker there;
//     - at least one phone run and one desktop run per language must actually press (the check cannot pass on hidden);
//     - #396 BREAK-1: at 375x667 the nations sheet's line names all 4 win paths; wherever the line or the goal card's body
//       is on screen it names all 4 (EN/JA), "unexplored marker" / 「未踏の印」 included (verify-pr396 T-1).
//   joined (EN desktop 1280x800, JA phone 430x932): the world's own keyless test join (`testPlay.join`, no signature —
//     the page's Join button is never pressed), 24 turns:
//     - the button never goes back and forth (a notice may hide it a moment), 6 immediate presses all the button's;
//     - its data-fighting = the map's own war set with the viewer; the open card's "fighting you now" rows = that set;
//       5 hostile nations listed; no "AI" in the card;
//     - #396 nit-1/2: the great work completed (testPlay.economyShare) → the result → "Keep looking": no Contribute / Send
//       caravan button, exactly one game-over line between the any-path rule (4 paths) and the "Flag castles" heading;
//     - #388: after the result every goal warning in the page's feed is closed (`over`) and none is in the notice stack.
//   joined, placement only (fix-chips-plate2, owner Q-VPR687-1 (a), verify-pr687 F-1): EN/JA 768x1024, EN 900x700, EN 1000x800
//     and EN 1280x800 with wider letters (letter-spacing: a stand-in for Linux's fonts on a mac) — windows where the turn
//     dial covers the desktop's top-row home. After the keyless join and 24 turns, over 4 s:
//     - the Travelers button AND the Relations button are placed (never hidden for the whole game), each pressable at its centre;
//     - Travelers first: no frame has Relations placed while Travelers is not;
//     - 1280 px and wider, usual letters: neither stands mid-map — each is in the top rows (top < 150) or in the bottom-left corner strip
//       (narrower: the open village bar covers the corner, so the old places are used — ★ Q-FCP2-1, not an owner decision yet).
//   every run: nothing signed but the load-time Ed25519 preflight (counted as smoke.mjs counts it), no private key, no
//   request off the site, no non-GET, no page / console / HTTP error.
//
//   node test-gaps-22-relations.mjs [--dir dist-pages] [--origin https://r0ze998.github.io] [--prefix /wylls/] [--shots DIR]
//                                   [--parallel 2] [--only pre|joined]
import { chromium } from 'playwright-core';
import { mkdirSync } from 'node:fs';
import { readFile, stat } from 'node:fs/promises';
import { extname, join, normalize, resolve, sep } from 'node:path';
import { parseArgs } from 'node:util';
import { TYPES } from './serve.mjs';
import { muted } from '../../scripts/browser/muted.mjs';

const { values: opt } = parseArgs({ options: {
  dir: { type: 'string', default: new URL('dist-pages', import.meta.url).pathname }, origin: { type: 'string', default: 'https://r0ze998.github.io' },
  prefix: { type: 'string', default: '/wylls/' }, shots: { type: 'string' }, parallel: { type: 'string', default: '2' }, only: { type: 'string', default: '' },
} });
const sleep = ms => new Promise(r => setTimeout(r, ms));
if (opt.shots) mkdirSync(opt.shots, { recursive: true });

// ------------------------------------------------------------------ the bundle at origin + prefix (smoke.mjs routedHost)
const o = new URL(opt.origin).origin, root = resolve(opt.dir) + sep, pre = `/${String(opt.prefix).replace(/^\/+|\/+$/g, '')}/`.replace('//', '/');
const file = async rel => { const full = normalize(join(root, rel)); return full.startsWith(root) && (await stat(full).catch(() => null))?.isFile() ? full : null; };
function router(offsite) {
  return async r => {
    const u = new URL(r.request().url());
    if (u.origin !== o) { if (!/^(?:data|blob):/.test(u.protocol)) offsite.push(u.href); return r.abort('blockedbyclient'); }
    if (r.request().method() !== 'GET') { offsite.push(`${r.request().method()} ${u.href}`); return r.abort('blockedbyclient'); }
    let rel = u.pathname.startsWith(pre) ? decodeURIComponent(u.pathname.slice(pre.length)) : null;
    if (rel !== null && (rel === '' || rel.endsWith('/'))) rel += 'index.html';
    const full = rel === null ? null : await file(rel);
    if (full) return r.fulfill({ status: 200, contentType: TYPES[extname(full)] ?? 'application/octet-stream', body: await readFile(full) });
    const nf = await file('404.html');
    return r.fulfill({ status: 404, contentType: nf ? TYPES['.html'] : 'text/plain', body: nf ? await readFile(nf) : 'not found' });
  };
}
// signatures: the load-time Ed25519 test (seed 0x07, fixed text) counted apart from every other (smoke.mjs, test-gaps-17-save.mjs)
function countSigns() {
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
}
// in the page from its first script: the map (to read its own war set), and every pointer event's target
function watchPage() {
  const iv = setInterval(() => {
    const M = globalThis.__wyllsDemo?.modules?.['map/fmap.mjs'];
    if (!M) return;
    clearInterval(iv);
    const P = M.FrontierMap.prototype, d = P.draw;
    P.draw = function (...a) { globalThis.__tgMap = this; return d.apply(this, a); };
  }, 20);
  globalThis.__tgHeard = null;
  for (const ev of ['pointerdown', 'pointerup', 'mousedown', 'mouseup', 'click', 'touchstart', 'touchend']) {
    addEventListener(ev, e => { const t = e.target; globalThis.__tgHeard?.push(`${ev}:${t?.closest?.('#demo-rel-btn') ? 'button' : t?.id || t?.tagName}`); }, true);
  }
}

const PATHS = { en: ['flag castles', 'science', 'great work', 'unexplored marker'], ja: ['旗の城', '科学', '大建造物', '未踏の印'] };
const W = { en: { over: 'The game is over:', flag: 'Flag castles' }, ja: { over: 'ゲームは終わりました：', flag: '旗の城' } };
const AI = /\bA\.?I\.?\b|人工知能|\bNPC\b|\bCPU\b|\bbot\b/i;

/** One browser context: its checks are collected and printed together (runs go in parallel). */
async function run(browser, { name, lang, w, h, touch, joined, place, wide }) {
  const lines = [], fails = [];
  let oks = 0;
  const check = (ok, what) => { lines.push(`${ok ? 'ok  ' : 'FAIL'} [${name}] ${what}`); if (ok) oks++; else fails.push(`[${name}] ${what}`); return ok; };
  const say = what => lines.push(`     [${name}] ${what}`);
  const view = touch ? { viewport: { width: w, height: h }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 } : { viewport: { width: w, height: h } };
  const context = await browser.newContext({ ...view, locale: lang === 'ja' ? 'ja-JP' : 'en-US', timezoneId: 'UTC', serviceWorkers: 'block' });
  const offsite = [], problems = [];
  await context.route('**/*', router(offsite));
  await context.addInitScript(countSigns);
  await context.addInitScript(watchPage);
  // (wider letters everywhere, as Linux's fonts are on the CI runner: the tag and the buttons grow, the home gets tight)
  if (wide) await context.addInitScript(() => { const on = () => { const s = document.createElement('style'); s.textContent = '*{letter-spacing:.08em !important}'; document.head.appendChild(s); }; if (document.head) on(); else document.addEventListener('DOMContentLoaded', on); });
  const page = await context.newPage();
  page.on('pageerror', e => problems.push(`page error: ${e.message}`));
  page.on('console', m => { if (m.type() === 'error') problems.push(`console: ${m.text()}`); });
  page.on('response', r => { if (r.status() >= 400) problems.push(`HTTP ${r.status()} ${r.url()}`); });
  const shot = async n => { if (opt.shots) await page.screenshot({ path: join(opt.shots, `${name.replace(/[^\w-]+/g, '_')}-${n}.png`) }).catch(() => {}); };
  const pickerUp = () => page.evaluate(() => [...document.querySelectorAll('[data-act="pick-faction"]')].some(e => e.getClientRects().length > 0));
  const cardOpen = () => page.evaluate(() => { const p = document.getElementById('demo-rel-panel'); return !!p && !p.hidden; });
  const where = () => page.evaluate(() => { const b = document.getElementById('demo-rel-btn'); if (!b || b.hidden || !b.classList.contains('placed')) return null; const r = b.getBoundingClientRect(); return { k: `${Math.round(r.left)},${Math.round(r.top)}`, x: (r.left + r.right) / 2, y: (r.top + r.bottom) / 2 }; });
  const world = fn => page.evaluate(async f => { const x = await globalThis.__wyllsDemo.world(); return (0, eval)(f)(x); }, String(fn));
  const turns = async n => { for (let i = 0; i < n; i++) { await page.evaluate(() => globalThis.__wyllsDemo.skip(12_000)); await sleep(60); } };
  let pressed = 0;
  // every frame for `ms`: the button's raw places (no "explained" filter). Back and forth = a place left and come back to.
  async function stays(step, ms) {
    const rec = await page.evaluate(ms => new Promise(done => {
      const out = [], t0 = performance.now();
      const tick = () => {
        const b = document.getElementById('demo-rel-btn'), r = b?.getBoundingClientRect();
        out.push(b && !b.hidden && b.classList.contains('placed') ? `${Math.round(r.left)},${Math.round(r.top)}` : '-');
        if (performance.now() - t0 < ms) requestAnimationFrame(tick); else done(out);
      };
      requestAnimationFrame(tick);
    }), ms);
    const seq = [];
    for (const k of rec) if (k !== '-' && seq.at(-1) !== k) seq.push(k);
    const back = seq.some((k, i) => seq.indexOf(k) < i);
    const flips = rec.reduce((n, k, i) => n + (i && (k === '-') !== (rec[i - 1] === '-') ? 1 : 0), 0);
    return { rec, seq, back, flips, placed: rec.some(k => k !== '-') };
  }
  // `n` immediate real presses (no stillness wait): each toggles the card; every event is the button's
  async function presses(step, n) {
    await page.evaluate(() => { globalThis.__tgHeard = []; });
    let toggled = 0, missing = 0;
    let open = await cardOpen();
    for (let i = 0; i < n; i++) {
      let at = null;
      for (let k = 0; k < 40 && !(at = await where()); k++) await sleep(100);         // (after joining a notice may hide it a moment)
      if (!at) { missing++; continue; }
      if (touch) await page.touchscreen.tap(at.x, at.y); else await page.mouse.click(at.x, at.y);
      await sleep(350);
      const now = await cardOpen();
      if (now !== open) toggled++;
      open = now;
    }
    const heard = await page.evaluate(() => globalThis.__tgHeard ?? []);
    const off = heard.filter(x => !x.endsWith(':button'));
    check(missing === 0 && toggled === n, `${step}: ${n} immediate real ${touch ? 'taps' : 'clicks'} each ${open ? 'opened / closed' : 'opened / closed'} the Relations card (${toggled}/${n}${missing ? `, button not there for ${missing}` : ''})`);
    check(heard.length >= n && off.length === 0, `${step}: every pointer event of those presses was the button's, none reached the map (${heard.length} events${off.length ? `; off it: ${[...new Set(off)].slice(0, 6).join(' ')}` : ''})`);
    pressed += n - missing;
    if (open) { const at = await where(); if (at) { if (touch) await page.touchscreen.tap(at.x, at.y); else await page.mouse.click(at.x, at.y); await sleep(350); } }
  }
  try {
    await page.goto(`${o}${pre}?lang=${lang}`);
    if (!check(await page.locator('[data-act="pick-faction"]').first().waitFor({ state: 'visible', timeout: 30_000 }).then(() => true, () => false), 'the nation picker shows')) return { lines, fails, oks, pressed };
    await page.locator('#demo-rel-btn').first().waitFor({ state: 'attached', timeout: 30_000 }).catch(() => {});
    await sleep(3500);                    // (past the first settle and the phone sheet's early jump; LIVE players pressed from here)
    await shot('pre');
    // ---------------------------------------------------------------- #396 BREAK-1: the win line before Join names every path
    const words = await page.evaluate(() => {
      const vis = s => [...document.querySelectorAll(s)].filter(e => e.getClientRects().length && getComputedStyle(e).visibility !== 'hidden').map(e => e.innerText).join(' ');
      return { line: vis('#panel .dg-pickline'), body: vis('#demo-goal .dg-body') };
    });
    const names = s => PATHS[lang].every(p => s.includes(p));
    if (w === 375) check(names(words.line), `#396 BREAK-1: the nations sheet's line names all 4 win paths ("${words.line.slice(0, 160)}")`);
    if (words.line) check(names(words.line), `#396: the sheet's win line names all 4 paths`);
    if (words.body) check(names(words.body), `#396: the goal card's body names all 4 paths`);
    if (!words.line && !words.body) say('#396: neither the sheet line nor the card body on screen at this size (the card is folded under the open list: D-verify-pr396-1)');
    if (!joined) {
      // ---------------------------------------------------------------- #391: before joining
      const s = await stays('pre-join', 4000);
      if (!s.placed) {
        const s2 = await stays('pre-join hidden', 3000);
        check(!s2.placed && s2.flips === 0, `pre-join: no free map for the Relations button on this layout: hidden, ${s2.flips} flips in 3 s`);
        check(await pickerUp(), 'pre-join: the nation picker is there');
      } else {
        check(!s.back && s.seq.length <= 2, `pre-join: the Relations button never goes back and forth over 4 s (${s.rec.length} frames; places ${s.seq.join(' → ')}; placed/hidden flips ${s.flips})`);
        check(s.flips <= 2, `pre-join: it does not flicker in and out (${s.flips} flips)`);
        await presses('pre-join', 6);
        check(await pickerUp(), 'pre-join: the nation picker is still there after the presses (no press fell on the map)');
        // the card before joining (opened once more to read it)
        const at = await where();
        if (at) {
          if (touch) await page.touchscreen.tap(at.x, at.y); else await page.mouse.click(at.x, at.y);
          await sleep(400);
          const card = await page.evaluate(() => { const p = document.getElementById('demo-rel-panel'); return { open: !p.hidden, nojoin: p.querySelectorAll('[data-rel="nojoin"]').length, text: p.innerText }; });
          check(card.open && card.nojoin === 1 && !AI.test(card.text), `pre-join: the card says to pick a nation first, no "AI" ("${card.text.replace(/\s+/g, ' ').slice(0, 80)}")`);
          await shot('pre-card');
          const at2 = await where();
          if (at2) { if (touch) await page.touchscreen.tap(at2.x, at2.y); else await page.mouse.click(at2.x, at2.y); }
          await sleep(300);
        }
        const s3 = await stays('pre-join after', 2000);
        check(!s3.back, `pre-join: after the presses still no back and forth (places ${s3.seq.join(' → ') || 'hidden'})`);
      }
    } else {
      // ---------------------------------------------------------------- #391: after joining (keyless test join: nothing signs)
      const NATION = 1;
      const j = await world(x => x.testPlay.join(1));
      check(j?.ok === true, `joined nation ${NATION} by the world's keyless test join (${JSON.stringify(j)?.slice(0, 80)})`);
      await turns(24);
      await sleep(2500);
      for (let i = 0; i < 3; i++) { const b = page.locator('[data-act="drawer-close"]:visible').first(); if (await b.count()) await b.click().catch(() => {}); await sleep(200); }
      await sleep(1500);
      const me = await world(x => x.summary().me);
      check(me?.nation === NATION, `the page's world has the player in nation ${NATION} (village ${me?.village})`);
      if (place) {
        // ---------------------------------------------------------------- fix-chips-plate2 (Q-VPR687-1 (a)): both buttons, every frame for 4 s
        const rec = await page.evaluate(ms => new Promise(done => {
          const out = [], t0 = performance.now();
          const one = id => { const b = document.getElementById(id); if (!b || b.hidden) return null; const r = b.getBoundingClientRect(), on = b.classList.contains('placed') && getComputedStyle(b).visibility !== 'hidden' && r.width > 0; if (!on) return '-'; const top = document.elementFromPoint((r.left + r.right) / 2, (r.top + r.bottom) / 2); return { l: Math.round(r.left), t: Math.round(r.top), b: Math.round(r.bottom), press: !!top && (top === b || b.contains(top)) }; };
          const tick = () => { out.push({ trav: one('demo-trav-list'), rel: one('demo-rel-btn') }); if (performance.now() - t0 < ms) requestAnimationFrame(tick); else done(out); };
          requestAnimationFrame(tick);
        }), 4000);
        const on = x => !!x && x !== '-', ih = h, last = rec[rec.length - 1];
        const tOn = rec.filter(f => on(f.trav)).length, rOn = rec.filter(f => on(f.rel)).length;
        const inv = rec.filter(f => on(f.rel) && f.trav === '-').length;
        const home = x => x.t < 150, cornerStrip = x => x.l < 400 && x.b > ih - 60;
        const mid = rec.filter(f => [f.trav, f.rel].some(x => on(x) && !home(x) && !cornerStrip(x))).length;
        const dead = rec.filter(f => [f.trav, f.rel].some(x => on(x) && !x.press)).length;
        const kT = [...new Set(rec.filter(f => on(f.trav)).map(f => `${f.trav.l},${f.trav.t}`))], kR = [...new Set(rec.filter(f => on(f.rel)).map(f => `${f.rel.l},${f.rel.t}`))];
        check(tOn >= rec.length * 0.9 && on(last.trav), `joined: the Travelers button is placed (${tOn}/${rec.length} frames; at ${kT.join(' → ') || 'nowhere'})`);
        check(rOn >= rec.length * 0.9 && on(last.rel), `joined: the Relations button is placed (${rOn}/${rec.length} frames; at ${kR.join(' → ') || 'nowhere'})`);
        check(inv === 0, `joined: Travelers first — Relations is never placed while Travelers is hidden (${inv} frames)`);
        // (★ Q-FCP2-1, not an owner decision yet: up to about 1000 px the open village bar covers the corner too — the old
        //  places low on the left / beside the left column are used there, so only the 1280+ rows are held to "home or corner")
        // (CI, Linux fonts + the wide letters: the bar covers the corner at 1280 too and the pair stood beside the left column, 399,599 — run 48540673117)
        if (w >= 1280 && !wide) check(mid === 0, `joined: neither button stands mid-map: the top rows or the bottom-left corner (${mid} frames elsewhere)`);
        else say(`joined: ${mid}/${rec.length} frames outside the top rows and the corner strip (the village bar covers the corner: the old places, ★ Q-FCP2-1)`);
        check(dead === 0, `joined: a placed button answers a press at its centre in every frame (${dead} frames covered)`);
        await shot('place');
      } else {
      const s = await stays('joined', 4000);
      check(s.placed, `joined: the Relations button is placed (places ${s.seq.join(' → ')}, flips ${s.flips})`);
      check(!s.back, `joined: it never goes back and forth over 4 s (places ${s.seq.join(' → ')})`);
      await presses('joined', 6);
      // its count, the card and the map's own war set (map/sprites.mjs model `war`, pairs "P,Q:a-b")
      const warOf = () => page.evaluate(n => { const m = globalThis.__tgMap?.art?.modelNow; if (!m) return null; const s = new Set(); for (const k of m.war ?? []) { const [a, b] = String(k).split(':')[1].split('-').map(Number); if (a === n) s.add(b); if (b === n) s.add(a); } return [...s].sort((x, y) => x - y); }, NATION);
      let mism = 0, wars = 0, reads = 0;
      for (let k = 0; k < 6; k++) {
        await turns(4); await sleep(1600);
        const war = await warOf(), f = Number(await page.locator('#demo-rel-btn').getAttribute('data-fighting'));
        if (war === null) continue;
        reads++;
        if (war.length !== f) { mism++; say(`sample ${k}: map war set ${JSON.stringify(war)} vs the button's ${f}`); }
        if (war.length) wars++;
      }
      check(reads >= 5 && mism === 0, `joined: the button's "fighting" count = the map's war set at ${reads} samples (${wars} with a war, ${mism} mismatches)`);
      let at = null;
      for (let i = 0; i < 40 && !(at = await where()); i++) await sleep(100);
      if (at) { if (touch) await page.touchscreen.tap(at.x, at.y); else await page.mouse.click(at.x, at.y); }
      await sleep(600);
      const card = await page.evaluate(() => { const p = document.getElementById('demo-rel-panel'); return { open: !p.hidden, fighting: [...p.querySelectorAll('[data-rel="war"][data-fighting="1"]')].map(r => Number(r.dataset.nation)).sort((a, b) => a - b), wars: p.querySelectorAll('[data-rel="war"]').length, text: p.innerText }; });
      const wnow = await warOf();
      check(card.open && JSON.stringify(card.fighting) === JSON.stringify(wnow), `joined: the card's "fighting you now" ${JSON.stringify(card.fighting)} = the map's war set ${JSON.stringify(wnow)}`);
      check(card.wars === 5, `joined: 5 hostile (no pact) nations listed (${card.wars})`);
      check(!AI.test(card.text), 'joined: the card never says AI / bot / NPC / CPU');
      if (lang === 'en') check(!/[぀-ヿ一-鿿]/.test(card.text), 'joined: no Japanese in the English card');
      await shot('joined-card');
      const at2 = await where();
      if (card.open && at2) { if (touch) await page.touchscreen.tap(at2.x, at2.y); else await page.mouse.click(at2.x, at2.y); await sleep(300); }
      // ---------------------------------------------------------------- #396 nit-1/2 and #388 at the result
      const goalWarn = () => page.evaluate(() => { const FS = globalThis.__wyllsDemo.modules['fstate.mjs']?.FS; return (FS?.feed ?? []).filter(x => x.kind === 'goal' && x.lead).map(x => ({ id: x.id, over: !!x.over, text: x.text })); });
      const before = await goalWarn();
      await world(x => x.testPlay.economyShare(1));
      let res = null;
      for (let i = 0; i < 30 && !res; i++) { await turns(1); res = await world(x => x.goal()?.result ?? null); }
      check(res?.state === 'won', `the great work completed: a result (${JSON.stringify(res)?.slice(0, 120)})`);
      await sleep(2500);
      await shot('result');
      await page.locator('#demo-result [data-dr="look"]').first().click({ timeout: 10_000 }).catch(e => say(`Keep looking: ${e.message.split('\n')[0]}`));
      await sleep(1500);
      for (let i = 0; i < 3; i++) { const b = page.locator('[data-act="drawer-close"]:visible').first(); if (await b.count()) await b.click().catch(() => {}); await sleep(200); }
      for (let i = 0; i < 3 && await page.evaluate(() => document.getElementById('demo-goal')?.classList.contains('folded')); i++) { await page.locator('#demo-goal [data-dg="fold"]').first().click().catch(() => {}); await sleep(700); }
      const st = await page.evaluate(() => {
        const c = document.getElementById('demo-goal'), b = c?.querySelector('.dg-body');
        if (!b) return null;
        const kids = [...b.children], ended = b.querySelector('[data-dg-ended]'), any = b.querySelector('.dg-any'), h3 = b.querySelector('h3.dg-path');
        return { sci: c.querySelectorAll('[data-dg="sci"]').length, eco: c.querySelectorAll('[data-dg="eco"]').length, endedN: b.querySelectorAll('[data-dg-ended]').length,
          ended: ended?.innerText ?? '', any: any?.innerText ?? '', order: [kids.indexOf(any), kids.indexOf(ended), kids.indexOf(h3)], h3: h3?.innerText ?? '', tech: c.querySelectorAll('[data-dg-tech]').length, mats: c.querySelectorAll('[data-dg-mat]').length, text: b.innerText };
      });
      check(!!st && st.sci === 0 && st.eco === 0, `#396 nit-2: after the result no Contribute / Send caravan (${st?.sci} / ${st?.eco})`);
      // (after an economy win its own work is done, so Send caravan is gone either way; Contribute is the half a browser can see)
      check(!!st && st.tech > 0 && st.mats === 3, `#396 nit-2: the tech rows and the 3 material bars stay (${st?.tech} / ${st?.mats})`);
      // (game-over-trim, owner r0ze 2026-12-17 02:05 Q-V785-1 ★: no "The game is over: …" line in the card; the any-path rule
      //  still stands above the first path heading)
      check(!!st && st.endedN === 0 && !st.text.includes(W[lang].over) && st.order[0] >= 0 && st.order[0] < st.order[2] && st.h3 === W[lang].flag,
        `#396 nit-1: no game-over line; the any-path rule above "${W[lang].flag}" (order ${st?.order}, first heading "${st?.h3}")`);
      check(!!st && names(st.any), `#396: the any-path rule above it names all 4 paths ("${st?.any}")`);
      check(!!st && !AI.test(st.text), '#396: no "AI" in the card after the result');
      await shot('ended');
      // #388: the goal warnings told before the end are closed, none is in the notice stack
      const after = await goalWarn();
      const stack = await page.evaluate(() => [...document.querySelectorAll('.toasts > *, .toast')].filter(e => e.getClientRects().length).map(e => e.innerText).join('\n'));
      const open = after.filter(x => !x.over);
      const shown = after.filter(x => x.text && stack.includes(x.text.slice(0, 30)));
      check(after.length >= 1 && open.length === 0 && shown.length === 0, `#388: after the result every goal warning is closed and none is a notice (${after.length} warnings, ${before.length} before the work was completed; open ${open.length}, shown ${shown.length})`);
      }
    }
    const signs = await page.evaluate(() => [globalThis.__smokeSigns ?? 0, globalThis.__smokePreflight ?? 0, globalThis.__smokeOtherKeys ?? []]);
    check(signs[0] === 0 && signs[1] <= 1 && signs[2].length === 0, `nothing signed but the load-time preflight (other ${signs[0]}, preflight ${signs[1]}, keys ${signs[2].join(',') || 'none'})`);
    const log = await page.evaluate(() => ({ blocked: globalThis.__wyllsDemo.log.blocked, errors: globalThis.__wyllsDemo.log.errors }));
    check(offsite.length === 0 && log.blocked.length === 0, `no request off the site, no non-GET (${[...offsite, ...log.blocked].slice(0, 3).join(' ')})`);
    check(problems.length === 0, `no page / console / HTTP error${problems.length ? `: ${[...new Set(problems)].slice(0, 4).join(' | ')}` : ''}`);
  } catch (e) {
    check(false, `the run threw: ${e.message.split('\n')[0]}`);
  } finally {
    await context.close();
  }
  return { lines, fails, oks, pressed };
}

const PRE = [[320, 568, true], [360, 640, true], [375, 667, true], [390, 844, true], [430, 932, true], [768, 1024, false], [1280, 800, false], [1920, 1080, false]];
const RUNS = [
  ...(opt.only === 'joined' ? [] : ['en', 'ja'].flatMap(lang => PRE.map(([w, h, touch]) => ({ name: `${lang} ${w}x${h}${touch ? ' touch' : ''} pre-join`, lang, w, h, touch, joined: false })))),
  ...(opt.only === 'pre' ? [] : [{ name: 'en 1280x800 joined', lang: 'en', w: 1280, h: 800, touch: false, joined: true }, { name: 'ja 430x932 touch joined', lang: 'ja', w: 430, h: 932, touch: true, joined: true }]),
  // (fix-chips-plate2, Q-VPR687-1 (a): where the dial covers the desktop's top-row home — placement only)
  ...(opt.only === 'pre' ? [] : [['en', 768, 1024], ['ja', 768, 1024], ['en', 900, 700], ['en', 1000, 800], ['en', 1280, 800, true], ['ja', 1440, 900]].map(([lang, w, h, wide]) => ({ name: `${lang} ${w}x${h}${wide ? ' wide letters' : ''} joined place`, lang, w, h, touch: false, joined: true, place: true, wide: !!wide }))),
];
const browser = await chromium.launch(muted({ headless: true }));
const results = [];
try {
  const queue = [...RUNS];
  await Promise.all(Array.from({ length: Math.max(1, Number(opt.parallel) || 1) }, async () => {
    for (let r; (r = queue.shift());) { const out = await run(browser, r); results.push({ r, ...out }); console.log(out.lines.join('\n')); }
  }));
} finally {
  await browser.close();
}
const fails = results.flatMap(x => x.fails), oks = results.reduce((n, x) => n + x.oks, 0);
// the presses must have happened somewhere: a phone and a desktop in each language (else every run was "hidden")
if (opt.only !== 'joined') {
  for (const lang of ['en', 'ja']) for (const touch of [true, false]) {
    const n = results.filter(x => !x.r.joined && x.r.lang === lang && x.r.touch === touch).reduce((s, x) => s + x.pressed, 0);
    const what = `pre-join ${lang} ${touch ? 'phone' : 'desktop'}: the Relations button was really pressed somewhere (${n} presses over the ${touch ? 'phone' : 'desktop'} sizes)`;
    console.log(`${n >= 6 ? 'ok  ' : 'FAIL'} ${what}`);
    if (n >= 6) results[0].oks++; else fails.push(what);
  }
}
console.log(fails.length ? `\n${fails.length} FAIL, ${oks} ok:\n  ${fails.join('\n  ')}` : `\nall test-gaps-22 checks passed (${oks} ok, ${results.length} runs)`);
process.exit(fails.length ? 1 : 0);
