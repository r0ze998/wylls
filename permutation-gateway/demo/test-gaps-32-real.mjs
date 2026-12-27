#!/usr/bin/env node
// test-gaps-32 (#389 fix-loop40): on the BUILT page, joined, in a real browser — what PR CI never saw.
//
// #389's map tests press a fake map holding one hand-made token (FrontierMap.prototype with `art.tokens` typed in the
// test); the browser checks of the press (own figure, rival figure, phone and desktop) were the verifier's and the
// merger's play-throughs, which join through the page and so sign: key-tests / by hand only. If the board's real tokens
// stop carrying what `lordAt` reads (`character.at`, `place.at`, `alpha`), or the page's tap path stops asking it, every
// PR-CI test stays green and the press selects the bare tile again (loop-play40 BREAK-1). Here, in a clean browser (the
// bundle routed at the real Pages host name, no server, no socket, any other request refused and counted), joined by the
// world's own keyless test join (`testPlay.join`: the page's Join button is never pressed, nothing signs — as
// test-gaps-22-relations.mjs), EN desktop (mouse) and JA phone (touch):
//   Q-LP40-1 (a)  a real press on the player's own figure standing by its village selects the VILLAGE's tile (the page's
//                 selection, `lord.own`), not the tile under its feet; the village's bar is up;
//   Q-FL40-1 (a)  a real press on a RIVAL's figure selects that rival's village (`lord.own` false), not the bare tile;
//   Q-LP40-5 / Q-VPR389-1 (a) on the REAL page: the great work completed (testPlay.economyShare) → the result → Keep
//                 looking: every part's frozen mark = the result's turn, no rival line, no button that orders; 8 turns
//                 on the card's text but "Since then" is the same; the page's chronicle list (FS.demoCastles) holds one
//                 end line, the player's own, naming the great work (Q-LP40-4 (b)).
//   every run: nothing signed but the load-time Ed25519 preflight, no request off the site, no non-GET, no page error.
//
//   node test-gaps-32-real.mjs [--dir dist-pages] [--origin https://r0ze998.github.io] [--prefix /wylls/] [--shots DIR] [--parallel 2]
import { chromium } from 'playwright-core';
import { mkdirSync } from 'node:fs';
import { readFile, stat } from 'node:fs/promises';
import { extname, join, normalize, resolve, sep } from 'node:path';
import { parseArgs } from 'node:util';
import { TYPES } from './serve.mjs';
import { muted } from '../../scripts/browser/muted.mjs';

const { values: opt } = parseArgs({ options: {
  dir: { type: 'string', default: new URL('dist-pages', import.meta.url).pathname }, origin: { type: 'string', default: 'https://r0ze998.github.io' },
  prefix: { type: 'string', default: '/wylls/' }, shots: { type: 'string' }, parallel: { type: 'string', default: '2' },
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
    addEventListener(ev, e => { const t = e.target; globalThis.__tgHeard?.push(`${ev}:${t?.id || t?.tagName}`); }, true);
  }
}


const W = { en: { eco: 'great work' }, ja: { eco: '大建造物' } };
const AI = /\bA\.?I\.?\b|人工知能|\bNPC\b|\bCPU\b|\bbot\b/i;
const ACT = /^(dest-quick|sci|eco|exp-go|raid)$/;

async function run(browser, { name, lang, w, h, touch }) {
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
  const page = await context.newPage();
  page.on('pageerror', e => problems.push(`page error: ${e.message}`));
  page.on('response', r => { if (r.status() >= 400) problems.push(`HTTP ${r.status()} ${r.url()}`); });
  const shot = async n => { if (opt.shots) await page.screenshot({ path: join(opt.shots, `${name.replace(/[^\w-]+/g, '_')}-${n}.png`) }).catch(() => {}); };
  const world = fn => page.evaluate(async f => { const x = await globalThis.__wyllsDemo.world(); return (0, eval)(f)(x); }, String(fn));
  const turns = async n => { for (let i = 0; i < n; i++) { await page.evaluate(() => globalThis.__wyllsDemo.skip(12_000)); await sleep(60); } };
  // A player's own press on the board, and what the page heard of it (watchPage). It goes through the board's locator, not
  // through page.mouse / page.touchscreen: a raw press here was lost now and then (no lord selected: 1 run of 18 on GitHub), and
  // not by the page. tidy()'s short presses on the milestone line give up after 400 ms; one that gives up while Playwright's
  // press guard is on its way into the page leaves the guard there, for only the press that got its handle takes it out again
  // (playwright-core 1.58.2, server/dom.js _performPointerAction → setupHitTargetInterceptor). The guard then stops the next raw
  // press at the window, before the board hears it. A locator's press puts its own guard in that place and takes it out. While
  // something lies over the board at that point it waits (≤ 10 s); the line says what lay there, and how long the press took.
  // A press that never came to the board is red by itself: the player's own village is selected before its figure is pressed,
  // so the checks after that press would not miss it. (The board's own ear: a listener on the board. The page's list is the
  // window's, which hears a press first, also one that something in the page stops on its way down.)
  const board = page.locator('#frontier-map');
  const press = async at => {
    const r = await board.boundingBox(), how = { position: { x: at.x - r.x, y: at.y - r.y }, timeout: 10_000 };
    const over = await page.evaluate(([x, y]) => { globalThis.__tgHeard = []; document.getElementById('frontier-map').addEventListener('pointerdown', () => globalThis.__tgHeard.push('BOARD'), { capture: true, once: true }); const e = document.elementFromPoint(x, y); return e?.id === 'frontier-map' ? '' : `under ${e?.tagName}#${e?.id} "${(e?.innerText ?? '').replace(/\s+/g, ' ').slice(0, 40)}" at first, `; }, [at.x, at.y]), t0 = Date.now();
    const failed = await (touch ? board.tap(how) : board.click(how)).then(() => '', e => { const m = String(e.message).split('\n').map(x => x.trim()); return `; ${m[0]} ${m.findLast(x => x.endsWith('intercepts pointer events')) ?? ''}`; });
    const took = Date.now() - t0;
    await sleep(200);
    const heard = await page.evaluate(() => globalThis.__tgHeard);
    check(heard.includes('BOARD'), `the board heard the press at ${Math.round(at.x)},${Math.round(at.y)} (${over}${took} ms; the page heard ${heard.join(' ') || 'nothing'}${failed})`);
  };
  const tidy = async () => {
    await page.keyboard.press('Escape').catch(() => {});
    for (let i = 0; i < 3; i++) { const b = page.locator('[data-act="drawer-close"]:visible').first(); if (await b.count()) await b.click({ timeout: 1500 }).catch(() => {}); await sleep(150); }
    // (fix-ci-demo-flakes-1222: a drawer still sliding in when the three presses above were made stayed open — the press
    //  timed out, unseen. While the page still says the drawer is open, its × is pressed again: ≤ 8 more real presses)
    for (let i = 0; i < 8 && await page.evaluate(() => document.getElementById('panel')?.dataset.drawer === 'open'); i++) { await page.locator('[data-act="drawer-close"]:visible').first().click({ timeout: 1500 }).catch(() => {}); await sleep(300); }
    if (await page.evaluate(() => document.getElementById('panel')?.dataset.drawer === 'open')) say('tidy: the drawer is still open after 11 presses on its ×');
    for (let i = 0; i < 4; i++) await page.locator('[data-act="mile-close"]:visible').first().click({ timeout: 400 }).catch(() => {});
  };
  // the map at rest (the camera not moving for 10 frames)
  const still = () => page.evaluate(async () => { const m = globalThis.__tgMap, frame = () => new Promise(r => requestAnimationFrame(r)); if (!m) return false; for (let s = 0, i = 0; s < 10 && i < 400; i++) { await frame(); s = m.cam.moving ? 0 : s + 1; } return true; });
  const fly = async at => { await page.evaluate(a => globalThis.__tgMap.flyTo({ ...a, zoom: 1.6 }, 0), at); await still(); await sleep(900); };
  const sel = () => page.evaluate(() => {
    const FS = globalThis.__wyllsDemo.modules['fstate.mjs'].FS, s = FS.selected, hand = document.querySelector('.hand'), r = hand?.getBoundingClientRect();
    return { sel: s ? { p: s.p, q: s.q, idx: s.idx, lord: s.lord ? { own: !!s.lord.own, tile: s.lord.tile } : null } : null, hand: !!hand && !hand.hidden && (r?.height ?? 0) > 0 && getComputedStyle(hand).visibility !== 'hidden' };
  });
  // a figure standing by its village on the board now: where to press it (a little above its feet), the tile under it, its village
  const figure = own => page.evaluate(own => {
    const M = globalThis.__wyllsDemo.modules['map/fmap.mjs'], m = globalThis.__tgMap;
    const t = (m?.art?.tokens ?? []).find(t => t.character && !!t.character.own === own && !t.character.host && !t.character.leave && t.alpha > 0);
    if (!t) return null;
    const a = m.project(t.x, t.y), at = String(t.character.at).split(',').map(Number), r = m.canvas.getBoundingClientRect();
    // up the figure from its feet: the first point that is the figure's (lordAt) while the board's own hit there — the
    // tile a press selected before #389 — is another tile than its village's
    const seen = [];   // (what each point failed on, for the log: no figure there / no tile / what lies over the board / its village's own tile)
    for (const dy of [14, 22, 30, 40, 52, 66, 80, 96]) {
      const x = a.x, y = a.y - dy, lord = m.lordAt(x, y), hit = M.pick(m.cam.drawn, m.size(), x - r.left, y - r.top), top = document.elementFromPoint(x, y);
      if (!lord || !hit || !Number.isInteger(hit.idx) || top !== m.canvas) { seen.push(!lord ? 'no figure' : top !== m.canvas ? `under ${top?.id || (typeof top?.className === 'string' && top.className.split(' ')[0]) || top?.tagName}` : 'no tile'); continue; }
      if ([hit.p, hit.q, hit.idx].join() !== at.join()) return { x, y, dy, under: [hit.p, hit.q, hit.idx], village: at, lord, host: !!m.hostAt?.(x, y) };
      seen.push('its village');
    }
    return { x: null, village: at, why: 'no point of the figure lies over another tile than its village\'s', zoom: m.cam.drawn.zoom, at: [Math.round(a.x), Math.round(a.y)], points: seen.join('|') };
  }, own);
  try {
    await page.goto(`${o}${pre}?lang=${lang}`);
    if (!check(await page.locator('[data-act="pick-faction"]').first().waitFor({ state: 'visible', timeout: 30_000 }).then(() => true, () => false), 'the nation picker shows')) return { lines, fails, oks };
    await sleep(2500);
    const NATION = 1;
    const j = await world(x => x.testPlay.join(1));
    check(j?.ok === true, `joined nation ${NATION} by the world's keyless test join (${JSON.stringify(j)?.slice(0, 80)})`);
    await turns(24);
    await sleep(2500);
    // (fix-ci-demo-flakes-1222: the first village's welcome drawer comes 24–689 ms after the join here and up to 9.3 s with
    //  the page slowed 6x (checks-hygiene-2, fix-lp66-check.mjs). One that came after the tidy below stayed up for the rest of
    //  the run: on the phone the camera then centres above the sheet and the rival's figure lies under the goal card
    //  (seen in 2 of 24 runs with 15 browsers at once). Wait for it — the drawer OPEN with the welcome in it, not only
    //  named: the panel is named 'home' before its drawer opens — (≤ 10 s; a world where it never comes goes on as before)
    //  so that the tidy puts it away: the order is certain, not observed.)
    const welcomed = await page.waitForFunction(() => { const p = document.getElementById('panel'); return p?.dataset.kind === 'home' && p.dataset.drawer === 'open'; }, null, { timeout: 10_000 }).then(() => true, () => false);
    say(`the first village's welcome ${welcomed ? 'came' : 'did not come in 10 s'}`);
    await sleep(600);
    await tidy();
    const me = await world(x => x.summary().me);
    check(me?.nation === NATION, `the page's world has the player in nation ${NATION} (village ${me?.village})`);
    if (!(await page.evaluate(() => document.getElementById('demo-goal')?.classList.contains('folded')))) await page.locator('#demo-goal [data-dg="fold"]').first().click({ timeout: 3000 }).catch(() => {});
    const home = await page.evaluate(() => { const h = globalThis.__wyllsDemo.modules['fstate.mjs'].FS.holdings?.[0]; return h ? { p: h.p, q: h.q, tile: h.tile } : null; });
    check(!!home && await still(), `the page knows the player's village (${JSON.stringify(home)}) and the map draws`);
    // ---------------------------------------------------------------- Q-LP40-1 (a): the player's own figure
    await fly(home);
    let fig = null;
    for (let i = 0; i < 20 && !(fig = await figure(true)); i++) await sleep(300);
    say(`own figure: ${JSON.stringify(fig)}`);
    if (check(!!fig && fig.x !== null, 'Q-LP40-1: the player\'s figure stands by its village on the board, part of it over another tile')) {
      check(fig.village.join() === [home.p, home.q, home.tile].join() && fig.lord.own === true && !fig.host, `Q-LP40-1: the board's own hit under the press is tile ${fig.under[2]}, its village is tile ${fig.village[2]}`);
      await press(fig); await sleep(1500);
      const st = await sel();
      await shot('1-own-figure');
      check(!!st.sel && [st.sel.p, st.sel.q, st.sel.idx].join() === fig.village.join(), `Q-LP40-1: a real ${touch ? 'tap' : 'click'} on the figure selects its VILLAGE's tile (${JSON.stringify(st.sel)}; the tile under the press is ${fig.under[2]})`);
      check(st.hand, 'Q-LP40-1: the village\'s bar is up');
    }
    // ---------------------------------------------------------------- Q-FL40-1 (a): a rival's figure
    // (the page draws another nation's lord by its SELECTED village only — app.mjs boardCharactersNow — so: the rival
    //  village selected through the board's own tap path, then a real press on the figure that appears)
    const rivals = await page.evaluate(() => {
      const FS = globalThis.__wyllsDemo.modules['fstate.mjs'].FS, mine = FS.citizen?.faction, h = FS.holdings?.[0], out = [];
      const provs = FS.provinces instanceof Map ? [...FS.provinces.values()] : Object.values(FS.provinces ?? {});
      for (const raw of provs) { const pv = raw?.province ?? raw, mir = pv?.siteMirror ?? [], sites = Array.from(pv?.sites ?? []);
        mir.forEach((m, k) => { if (m && m.state === 1 && Number.isInteger(m.faction) && m.faction !== mine && Number.isInteger(sites[k])) out.push({ p: pv.p, q: pv.q, tile: sites[k], faction: m.faction, d: Math.abs(pv.p - h.p) + Math.abs(pv.q - h.q) }); }); }
      return out.sort((a, b) => a.d - b.d).slice(0, 12);
    });
    // (small-start, owner r0ze 2026-12-10 11:15: a Hamlet sees 1 tile, so no rival village is in sight at the start and the
    //  page draws no rival figure there. A host of the player's own stands beside the nearest rival — it sees 2, as a march
    //  there would — so that village is in sight; testPlay.standHost, nothing paid or signed)
    if (rivals[0]) {
      const stood = await page.evaluate(async v => { const G = globalThis.__wyllsDemo.modules['fgeo.mjs'], FS = globalThis.__wyllsDemo.modules['fstate.mjs'].FS, h = G.tileHex(v.p, v.q, v.tile), l = G.locate(h.q + 1, h.r);
        return (await globalThis.__wyllsDemo.world()).testPlay.standHost({ faction: FS.citizen.faction, unit: 0, troops: 50, p: l.p, q: l.q, tile: l.idx }); }, rivals[0]);
      say(`a host of the player's beside ${JSON.stringify(rivals[0])}: ${JSON.stringify(stood)}`);
      await turns(1); await sleep(2500);
    }
    let done = false;
    for (const v of rivals) {
      // (fix-ci-demo-flakes-1222, PR #861 job 157453727271: only the village the player's host stands by draws a figure, and
      //  the first read of it was final — a milestone card over it for 2.3 s (seen in 1 of the same 24 loaded runs), or a drawer that
      //  came late and moved the camera, and no rival was pressed at all. As a player would: what lies over the board is put
      //  away before the village is selected, and a figure that is there but covered is looked at again (≤ 8 s, a milestone
      //  card over it closed) before the next village is tried. A figure that never shows is given the same 3.2 s as before.)
      await tidy();
      await fly(v);
      await page.evaluate(({ p, q, tile }) => { const hx = globalThis.__wyllsDemo.modules['fgeo.mjs'].tileHex(p, q, tile); globalThis.__tgMap.tap({ tileQ: hx.q, tileR: hx.r, p, q, idx: tile }); }, v);
      let rf = null;
      for (let i = 0; i < 20 && (!(rf = await figure(false)) ? i < 8 : rf.x === null); i++) {
        if (rf) await page.locator('[data-act="mile-close"]:visible').first().click({ timeout: 300 }).catch(() => {});
        await sleep(400);
      }
      say(`rival village ${JSON.stringify(v)}: figure ${JSON.stringify(rf)}; selected ${JSON.stringify((await sel()).sel)}`);
      if (!rf || rf.x === null || rf.village.join() !== [v.p, v.q, v.tile].join()) continue;
      await press(rf); await sleep(1500);
      const st = await sel();
      await shot('2-rival-figure');
      check(!!st.sel && [st.sel.p, st.sel.q, st.sel.idx].join() === rf.village.join(), `Q-FL40-1: a real ${touch ? 'tap' : 'click'} on nation ${v.faction}'s figure selects ITS village's tile (${JSON.stringify(st.sel)}; the tile under the press is ${rf.under[2]})`);
      check(st.sel?.lord?.own === false, 'Q-FL40-1: the selection is a rival lord\'s');
      const text = await page.evaluate(() => `${document.querySelector('.hand')?.innerText ?? ''} ${document.getElementById('panel')?.innerText ?? ''}`.replace(/\s+/g, ' ').slice(0, 400));
      check(!AI.test(text), 'Q-FL40-1: its card never says AI');
      done = true;
      break;
    }
    check(done, `Q-FL40-1: a rival's figure was pressed (${rivals.length} rival villages known to the page)`);
    await page.keyboard.press('Escape').catch(() => {});
    // ---------------------------------------------------------------- the result on the real page
    await world(x => x.testPlay.economyShare(1));
    let res = null;
    for (let i = 0; i < 30 && !res; i++) { await turns(1); res = await world(x => x.goal()?.result ?? null); }
    check(res?.state === 'won' && (res.paths ?? []).some(p => p.path === 'economy'), `the great work completed: the result (${JSON.stringify(res)?.slice(0, 140)})`);
    await sleep(2500);
    await page.locator('#demo-result [data-dr="look"]').first().click({ timeout: 10_000 }).catch(e => say(`Keep looking: ${e.message.split('\n')[0]}`));
    await sleep(1200); await tidy();
    for (let i = 0; i < 3 && await page.evaluate(() => document.getElementById('demo-goal')?.classList.contains('folded')); i++) { await page.locator('#demo-goal [data-dg="fold"]').first().click().catch(() => {}); await sleep(700); }
    const card = () => page.evaluate(() => {
      const c = document.getElementById('demo-goal'), clone = c.cloneNode(true), q = s => c.querySelector(s);
      clone.querySelectorAll('.dg-since').forEach(e => e.remove());
      const FS = globalThis.__wyllsDemo.modules['fstate.mjs'].FS;
      return { core: clone.querySelector('.dg-body')?.textContent.replace(/\s+/g, ' ').trim() ?? '', frozen: q('[data-dg-frozen]')?.dataset.dgFrozen ?? null, sci: q('[data-dg-sci-frozen]')?.dataset.dgSciFrozen ?? null,
        eco: q('[data-dg-eco-frozen]')?.dataset.dgEcoFrozen ?? null, exp: q('[data-dg-exp-frozen]')?.dataset.dgExpFrozen ?? null, rivals: c.querySelectorAll('.dg-rival, [data-dg-rivalwork], [data-dg-blocked]').length,
        btns: [...c.querySelectorAll('button')].map(b => b.getAttribute('data-act') || b.getAttribute('data-dg') || (b.hasAttribute('data-dg-exp-go') ? 'exp-go' : '') || (b.hasAttribute('data-dg-raid') ? 'raid' : '') || 'other'),
        ends: (FS.demoCastles ?? []).filter(e => String(e.seq).startsWith('dg-end:')).map(e => ({ bell: e.bell, mine: e.mine, words: e.words })), text: c.innerText };
    });
    const bell = String(res?.bell);
    let c = await card();
    await shot('3-ended');
    check(c.frozen === bell && c.sci === bell && c.eco === bell && c.exp === bell, `after the result every part is marked frozen at the result's turn ${bell} (castles ${c.frozen}, science ${c.sci}, great work ${c.eco}, marker ${c.exp})`);
    check(c.rivals === 0, `no rival line, rival bar or blocked-road line on the card (${c.rivals})`);
    check(!c.btns.some(b => ACT.test(b)), `no button that orders on the card (${c.btns.join(',')})`);
    check(c.ends.length === 1 && c.ends[0].bell === res?.bell && c.ends[0].mine === true && (c.ends[0].words?.[lang] ?? '').includes(W[lang].eco), `Q-LP40-4: the chronicle got one end line, the player's, naming the great work ("${c.ends[0]?.words?.[lang]}")`);
    check(!AI.test(c.text), 'no "AI" on the card after the result');
    const core0 = c.core;
    await turns(8); await sleep(2000);
    c = await card();
    check(c.core === core0 && core0.length > 200, `8 turns on, the card's text but "Since then" is the result's${c.core === core0 ? '' : `\n   was ${core0.slice(0, 600)}\n   now ${c.core.slice(0, 600)}`}`);
    check(c.frozen === bell && c.ends.length === 1, `8 turns on: still frozen at ${bell}, still one end line (${c.frozen}, ${c.ends.length})`);
    const signs = await page.evaluate(() => [globalThis.__smokeSigns ?? 0, globalThis.__smokePreflight ?? 0, globalThis.__smokeOtherKeys ?? []]);
    check(signs[0] === 0 && signs[1] <= 1 && signs[2].length === 0, `nothing signed but the load-time preflight (other ${signs[0]}, preflight ${signs[1]}, keys ${signs[2].join(',') || 'none'})`);
    const log = await page.evaluate(() => ({ blocked: globalThis.__wyllsDemo.log.blocked }));
    check(offsite.length === 0 && log.blocked.length === 0, `no request off the site, no non-GET (${[...offsite, ...log.blocked].slice(0, 3).join(' ')})`);
    check(problems.length === 0, `no page / HTTP error${problems.length ? `: ${[...new Set(problems)].slice(0, 4).join(' | ')}` : ''}`);
  } catch (e) {
    check(false, `the run threw: ${e.message.split('\n')[0]}`);
  } finally {
    await context.close();
  }
  return { lines, fails, oks };
}

const RUNS = [{ name: 'en 1280x800', lang: 'en', w: 1280, h: 800, touch: false }, { name: 'ja 390x844 touch', lang: 'ja', w: 390, h: 844, touch: true }];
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
console.log(fails.length ? `\n${fails.length} FAIL, ${oks} ok:\n  ${fails.join('\n  ')}` : `\nall test-gaps-32 real-page checks passed (${oks} ok, ${results.length} runs)`);
process.exit(fails.length ? 1 : 0);
