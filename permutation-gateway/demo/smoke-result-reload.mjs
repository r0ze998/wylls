#!/usr/bin/env node
// fix-458 (verify-pr458 BREAK-1/2): a FINISHED world reloaded. The save brings the result screen back while the load cover
// still stands (and, on a phone held sideways, under the upright notice: "Continue sideways anyway" lasts until a reload).
// Each of those three holds the keyboard; the result screen's focus fence (goalhud.mjs resultKeys, #458 A11Y-6) fought the
// cover's (loadcover.mjs coverFence, #408/#411) and the notice's (phonelayout.mjs uprightFence) — "Maximum call stack size
// exceeded", the focus on "Keep looking" UNDER the cover, 7 RangeErrors per Tab sideways. The stacking order in the code:
// cover (z 2147483000) > upright notice (z 1000) > result screen (z 200); the one on top holds the focus.
// Headless Chromium, muted, on the REAL Pages host name (dist/ routed in the browser as smoke-cover-keys.mjs: no socket).
// Joined THROUGH THE PAGE (banner 2, then the Join button: the join signs and is saved — a keyless `testPlay.join` world
// is not saved, so a reload would bring no result screen back), a player who gives no order, the clock skipped to the end.
//
//   node smoke-result-reload.mjs [--dir dist] [--view 390x844,1440x900,667x375] [--lang en,ja] [--origin URL --prefix /wylls/]
//                                [--query war=1] [--mute-game]
//   --query (solo-war-p5): the page's query on every load (solo-war-p6: on a bundle built with the war as its default the
//     bare address is the war already, and `classic=1` the old demo) (`war=1`: the war — its result screen is the war's parts (Pot PR 5: five, with the alliance-rate changes),
//     warresult-hud.mjs: a taller card, so its first focus follows resultFirstFocus at every size (the headline where
//     "Keep looking" is not in the card's view with it), and its Tab ring has the parts' own buttons too).
//   --mute-game (solo-war-p5, r0ze 2026-12-08 20:12): the game's own sound off too (fx/audio.mjs MUTE_KEY, the music and
//     the bell), on top of the browser's --mute-audio.
//
//   R1  the world ends (#demo-result) and is reloaded; the result screen comes back under the load cover
//   R2  while the cover stands: the focus is on the cover (#408/#411 K1), Enter / Tab / Escape under it press nothing
//   R3  sideways (667x375, coarse pointer): after the cover the upright notice holds the focus; Tab ×3 stays on
//       "Continue sideways anyway"; Escape does not press the result screen under it; pressing Continue moves the focus to
//       "Keep looking" — or, where the headline and "Keep looking" do not fit in the card together (667x375), to the
//       "Victory / Defeat" headline (fix-lp83, loop-play83 LP83-4: goalhud.mjs resultFirstFocus)
//   R4  after (every size): the focus is on "Keep looking"; Tab / Shift+Tab go round the result screen's two buttons
//   R5  no page error at any point after the reload (none at all: "Maximum call stack size exceeded" was the bug)
//   R6  (fix-loop56, loop-play56 BREAK-1) every focused button of the result screen is IN SIGHT: its box inside the window
//       and inside the card's own scroll box (.dr-card, max-height 92vh) — at 667x375 the card scrolls, and the focus came
//       with preventScroll so "Keep looking" / "Play again" sat below its fold (y 493-532 of 375); the page itself unscrolled
//   every run: at most one load-time Ed25519 preflight (the page join signs), no request off the site, no non-GET
import { chromium } from 'playwright-core';
import { muted } from '../../scripts/browser/muted.mjs';
import { parseArgs } from 'node:util';
import { readFile, stat } from 'node:fs/promises';
import { extname, join, normalize, resolve, sep } from 'node:path';
import { TYPES } from './serve.mjs';

const { values: opt } = parseArgs({ options: {
  dir: { type: 'string', default: new URL('dist', import.meta.url).pathname }, origin: { type: 'string', default: 'https://r0ze998.github.io' }, prefix: { type: 'string', default: '/wylls/' },
  lang: { type: 'string', default: 'en,ja' }, view: { type: 'string', default: '390x844,1440x900,667x375' }, shots: { type: 'string', default: '' },
  query: { type: 'string', default: '' }, 'mute-game': { type: 'boolean', default: false },
} });
const say = (...a) => console.log(...a);
const fails = [];
const check = (ok, what) => { say(`${ok ? 'ok  ' : 'FAIL'} ${what}`); if (!ok) fails.push(what); };
const o = new URL(opt.origin).origin, root = resolve(opt.dir) + sep, pre = `/${String(opt.prefix).replace(/^\/+|\/+$/g, '')}/`.replace('//', '/');
const offsite = [];
const route = async r => {
  const u = new URL(r.request().url());
  if (u.origin !== o) { if (!/^(?:data|blob):/.test(u.protocol)) offsite.push(u.href); return r.abort('blockedbyclient'); }
  if (r.request().method() !== 'GET') { offsite.push(`${r.request().method()} ${u.href}`); return r.abort('blockedbyclient'); }
  let rel = u.pathname.startsWith(pre) ? decodeURIComponent(u.pathname.slice(pre.length)) : null;
  if (rel !== null && (rel === '' || rel.endsWith('/'))) rel += 'index.html';
  const full = rel === null ? null : normalize(join(root, rel));
  if (full && full.startsWith(root) && (await stat(full).catch(() => null))?.isFile()) return r.fulfill({ status: 200, contentType: TYPES[extname(full)] ?? 'application/octet-stream', body: await readFile(full) });
  return r.fulfill({ status: 404, contentType: 'text/plain', body: 'not found' });
};
// signatures: the load-time Ed25519 test (seed 0x07, fixed text) counted apart from every other (test-gaps-33-race.mjs)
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
const sleep = ms => new Promise(r => setTimeout(r, ms));
const ACTIVE = () => { const a = document.activeElement; return a?.id || (a?.dataset?.dr && `dr:${a.dataset.dr}`) || (a?.dataset?.du && `du:${a.dataset.du}`) || (a?.dataset?.demoReset && 'again') || (a?.dataset?.dw && `dw:${a.dataset.dw}`) || a?.tagName; };
const STATE = () => { const u = document.getElementById('demo-upright'); const a = document.activeElement; return { cover: !!document.getElementById('demo-cover'), result: !!document.getElementById('demo-result'), up: !!u && getComputedStyle(u).display !== 'none', active: a?.id || (a?.dataset?.dr && `dr:${a.dataset.dr}`) || (a?.dataset?.du && `du:${a.dataset.du}`) || (a?.dataset?.demoReset && 'again') || (a?.dataset?.dw && `dw:${a.dataset.dw}`) || a?.tagName, clicks: globalThis.__clicks.slice() }; };

// the focused element's box against the window and the card's visible box (a 1-px slack for sub-pixel layout)
const SIGHT = () => {
  const a = document.activeElement, card = document.querySelector('#demo-result .dr-card');
  if (!a || !card || !card.contains(a)) return { ok: false, why: `focus not in the card (${a?.tagName})` };
  const r = a.getBoundingClientRect(), c = card.getBoundingClientRect(), top = c.top + card.clientTop, bot = top + card.clientHeight;
  const inWin = r.top >= -1 && r.bottom <= innerHeight + 1 && r.left >= -1 && r.right <= innerWidth + 1;
  const inCard = r.top >= top - 1 && r.bottom <= bot + 1;
  const page = Math.round(scrollY || document.scrollingElement?.scrollTop || 0);
  return { ok: inWin && inCard && page === 0, why: `y ${Math.round(r.top)}-${Math.round(r.bottom)} of ${innerHeight}, card ${Math.round(top)}-${Math.round(bot)} scrollTop ${Math.round(card.scrollTop)}/${card.scrollHeight - card.clientHeight}, page ${page}` };
};
// (fix-lp83, loop-play83 LP83-4) the screen's first focus: its "Victory / Defeat" headline where the headline and "Keep looking"
// do not fit in the card's view together (a phone held sideways, 667x375: goalhud.mjs resultFirstFocus), else "Keep looking"
const FIRST = () => {
  const b = document.getElementById('demo-result'), card = b?.querySelector('.dr-card'), h = b?.querySelector('#demo-result-title'), l = b?.querySelector('[data-dr="look"]');
  if (!card || !h || !l) return 'dr:look';
  return l.getBoundingClientRect().bottom - h.getBoundingClientRect().top + 16 > card.clientHeight ? 'demo-result-title' : 'dr:look';
};
const browser = await chromium.launch(muted({ headless: true }));
// (solo-war-p6: the bare address plays the war when the bundle was built with the war as its default — build.mjs
//  --default-mode, embedded in the world bundle's config —; ?classic=1 the old demo, ?war=1 / ?seed=N the war: warmode.mjs)
const DEFAULT_WAR = /defaultMode:"war"/.test(await readFile(join(resolve(opt.dir), 'frontier', 'demo-world.js'), 'utf8').catch(() => ''));
const WAR = /(^|&)war=1(&|$)/.test(opt.query) || (!/(^|&)classic=1(&|$)/.test(opt.query) && (DEFAULT_WAR || /(^|&)seed=\d+(&|$)/.test(opt.query)));
const MUTE_GAME = () => { try { localStorage.setItem('ps-ffx:v1', JSON.stringify({ v: 1, muted: true })); localStorage.setItem('wylls-bgm:v1', JSON.stringify({ v: 1, on: false })); localStorage.setItem('wylls-bell:v1', JSON.stringify({ v: 1, on: false })); } catch { /* no storage: nothing plays either */ } };
for (const view of opt.view.split(',')) for (const lang of opt.lang.split(',')) {
  const [vw, vh] = view.split('x').map(Number), phone = vw < 1000, sideways = phone && vw > vh, tag = `${view} ${lang}`;
  const ctx = await browser.newContext({ viewport: { width: vw, height: vh }, isMobile: phone, hasTouch: phone, locale: lang === 'ja' ? 'ja-JP' : 'en-US', timezoneId: 'UTC', serviceWorkers: 'block' });
  await ctx.route('**/*', route);
  await ctx.addInitScript(countSigns);
  if (opt['mute-game']) await ctx.addInitScript(MUTE_GAME);
  offsite.length = 0;
  const page = await ctx.newPage();
  const errs = [];
  page.on('pageerror', e => errs.push(e.message));
  await page.addInitScript(() => { globalThis.__clicks = []; document.addEventListener('click', e => { const t = e.target; globalThis.__clicks.push(t?.dataset?.dr || t?.dataset?.demoReset || t?.dataset?.du || t?.tagName); }, true); });
  await page.goto(`${o}${pre}frontier/index.html?lang=${lang}${opt.query ? `&${opt.query}` : ''}`);
  await page.locator('[data-act="pick-faction"]').first().waitFor({ state: 'attached', timeout: 40_000 });
  for (let i = 0; i < 200 && (await page.evaluate(() => !!document.getElementById('demo-cover'))); i++) await sleep(100);
  await page.evaluate(() => document.body.classList.add('dpl-sideways-ok'));
  await page.evaluate(() => document.querySelectorAll('[data-act="pick-faction"]')[1].click()); await sleep(300);
  const j = { ok: await page.evaluate(() => { const b = document.querySelector('[data-stable="join-go"]:not([disabled])'); b?.click(); return !!b; }) };
  check(j?.ok === true, `${tag} joined nation 1 through the page (banner, then Join)`);
  await sleep(2500);
  for (let i = 0; i < 900 && !(await page.evaluate(() => !!document.getElementById('demo-result'))); i++) { await page.evaluate(() => globalThis.__wyllsDemo.skip(12_000)); await sleep(100); }
  const ended = await page.evaluate(() => !!document.getElementById('demo-result'));
  await sleep(1500);
  // R6 on the first open too (no reload: no cover, sideways already continued) — the screen's own first focus
  const s1 = ended ? await page.evaluate(SIGHT) : { ok: false, why: 'no result' };
  const first1 = ended ? await page.evaluate(FIRST) : 'dr:look', act1 = await page.evaluate(ACTIVE);
  check(s1.ok && act1 === first1, `${tag} R6 first open: ${first1 === 'dr:look' ? '"Keep looking"' : 'the headline (short card, fix-lp83)'} focused and in sight (${act1}; ${s1.why})`);
  const e0 = errs.length;
  await page.reload();
  const seen = [];
  let pressed = false, coverResult = false, coverFocusOk = true;
  for (let i = 0; i < 120; i++) {
    const s = await page.evaluate(STATE).catch(() => null);
    if (!s) { await sleep(100); continue; }
    seen.push(s);
    if (s.cover && s.result) {
      coverResult = true;
      if (s.active !== 'demo-cover') coverFocusOk = false;
      if (!pressed) { pressed = true; for (const k of ['Enter', 'Tab', 'Escape', 'Tab']) await page.keyboard.press(k); const a = await page.evaluate(STATE); if (a.cover && a.active !== 'demo-cover') coverFocusOk = false; if (a.cover && a.clicks.length) coverFocusOk = false; }
    }
    if (!s.cover && s.result) break;
    await sleep(80);
  }
  await sleep(400);
  check(ended && coverResult, `${tag} R1 the world ended and its reload shows the result screen under the load cover`);
  check(coverFocusOk && pressed, `${tag} R2 under the cover: the focus stays on the cover, Enter/Tab/Escape press nothing`);
  let after = await page.evaluate(STATE);
  if (sideways) {
    check(after.up && after.active === 'du:go', `${tag} R3 the upright notice holds the focus over the result screen (${after.active})`);
    const tabs = [];
    for (const k of ['Tab', 'Tab', 'Shift+Tab']) { await page.keyboard.press(k); tabs.push(await page.evaluate(ACTIVE)); }
    check(tabs.every(a => a === 'du:go'), `${tag} R3 Tab ×2 / Shift+Tab stay on "Continue sideways anyway" (${tabs})`);
    await page.keyboard.press('Escape'); await sleep(150);
    check(await page.evaluate(() => !!document.getElementById('demo-result') && !globalThis.__clicks.includes('look')), `${tag} R3 Escape under the notice does not press the result screen`);
    await page.keyboard.press('Enter'); await sleep(300);
    after = await page.evaluate(STATE);
    const first3 = await page.evaluate(FIRST);
    check(!after.up && after.active === first3, `${tag} R3 "Continue sideways anyway" pressed: the focus goes to ${first3 === 'dr:look' ? '"Keep looking"' : 'the headline (short card, fix-lp83)'} (${after.active})`);
  } else if (WAR) { const f = await page.evaluate(FIRST); check(after.active === f, `${tag} R4 after the cover: the focus is on ${f === 'dr:look' ? '"Keep looking"' : 'the headline (a war card taller than its view: resultFirstFocus)'} (${after.active})`); }
  else check(after.active === 'dr:look', `${tag} R4 after the cover: the focus is on "Keep looking" (${after.active})`);
  const s0 = await page.evaluate(SIGHT);
  check(s0.ok, `${tag} R6 "Keep looking" focused in sight: in the window and the card's box, page unscrolled (${s0.why})`);
  const ring = [], sights = [];
  for (const k of ['Tab', 'Tab', 'Shift+Tab']) { await page.keyboard.press(k); ring.push(await page.evaluate(ACTIVE)); sights.push(await page.evaluate(SIGHT)); }
  if (WAR) {
    // (the war's ring: its parts' buttons (Skip while they run, All events, Replay), Same war again, New war, Keep looking)
    const all = await page.evaluate(() => [...document.querySelectorAll('#demo-result button:not([disabled])')].map(b => b.dataset.dr ? `dr:${b.dataset.dr}` : b.dataset.demoReset ? 'again' : b.dataset.dw ? `dw:${b.dataset.dw}` : b.tagName));
    check(ring.every(x => all.includes(x)) && new Set(ring.slice(0, 2)).size === 2 && ring[2] === ring[0] && all.filter(x => x === 'again').length === 2 && all.includes('dr:look'), `${tag} R4 Tab / Shift+Tab go round the war result screen (${ring}; its buttons ${all})`);
    // (Pot PR 5: + the alliance-rate changes, 履行率の変化 — five parts: reveal, rates, standing, timeline, lapse)
    const parts = await page.evaluate(() => (document.getElementById('demo-result')?.classList.contains('dr-war') ? [...document.querySelectorAll('#demo-result [data-dw-part]')].map(x => x.dataset.dwPart).join(',') : ''));
    check(parts === 'reveal,rates,standing,timeline,lapse', `${tag} R7 (war) the reloaded screen is the war's: its five parts (${parts})`);
  } else check(ring.join() === 'again,dr:look,again', `${tag} R4 Tab / Shift+Tab go round the result screen (${ring})`);
  check(sights.every(x => x.ok), `${tag} R6 after each Tab / Shift+Tab the focused button is in sight (${sights.map(x => x.why).join(' | ')})`);
  if (opt.shots) await page.screenshot({ path: join(opt.shots, `${view}-${lang}.png`) });
  const after0 = errs.slice(e0);
  check(after0.length === 0, `${tag} R5 no page error after the reload (${after0.length}${after0.length ? `: ${after0[0]}` : ''})`);
  const signs = await page.evaluate(() => [globalThis.__smokeSigns ?? 0, globalThis.__smokePreflight ?? 0, globalThis.__smokeOtherKeys ?? []]);
  check(signs[1] <= 1, `${tag} at most one load-time preflight (the page join signs) (other ${signs[0]}, preflight ${signs[1]}, keys ${signs[2].join(',') || 'none'})`);
  check(offsite.length === 0, `${tag} no request off the site, no non-GET (${offsite.slice(0, 3).join(' ')})`);
  await ctx.close();
}
await browser.close();
say(fails.length ? `${fails.length} FAILED` : 'all passed');
process.exit(fails.length ? 1 : 0);
