#!/usr/bin/env node
// The demo travelers' smoke (headless Chromium, playwright-core), on the REAL Pages host name by default: dist/ is
// routed in the browser at https://r0ze998.github.io/wylls/ (as smoke.mjs --origin does: no socket, every other request
// refused and counted), so the page runs on a non-loopback secure origin, as players get it.
//
//   node smoke-travelers.mjs [--lang en|ja] [--mobile] [--pre-join] [--nation 1] [--shots DIR] [--origin URL --prefix /wylls/]
//
// Checks: the travelers' button and markers are on the map; a traveler's panel opens from the list and from a real tap
// on a visible point of a marker (with --mobile: no marker starts under the goal card or the Travelers button, before
// and after joining — fix-503-trav2, owner Q-503T-1 (a));
// Talk says its lines in order (EN/JA, never "season"); before joining no trade is offered and nothing is signed but
// the load-time Ed25519 preflight; (without --pre-join) after joining, a visiting traveler trades food ↔ ore through
// the panel at the rates it shows, refuses past the visit's limit, and a reload brings back the travelers' places, the
// trades taken and the next talk line; no request leaves the host, no wallet prompt, no console / page / HTTP error.
import { chromium } from 'playwright-core';
import { mkdirSync } from 'node:fs';
import { parseArgs } from 'node:util';
import { readFile, stat } from 'node:fs/promises';
import { extname, join, normalize, resolve, sep } from 'node:path';
import { TYPES } from './serve.mjs';
import { muted } from '../../scripts/browser/muted.mjs';

const { values: opt } = parseArgs({ options: {
  dir: { type: 'string', default: new URL('dist', import.meta.url).pathname }, origin: { type: 'string', default: 'https://r0ze998.github.io' }, prefix: { type: 'string', default: '/wylls/' },
  lang: { type: 'string', default: 'en' }, mobile: { type: 'boolean', default: false }, 'pre-join': { type: 'boolean', default: false }, nation: { type: 'string', default: '1' }, shots: { type: 'string' },
} });
const JA = opt.lang === 'ja';
const say = (...a) => console.log(...a);
const sleep = ms => new Promise(r => setTimeout(r, ms));
const fails = [];
const check = (ok, what) => { say(`${ok ? 'ok  ' : 'FAIL'} ${what}`); if (!ok) fails.push(what); };
if (opt.shots) mkdirSync(opt.shots, { recursive: true });
const TAG = `${opt.lang}${opt.mobile ? '-mobile' : ''}${opt['pre-join'] ? '-prejoin' : ''}`;
const shot = async name => { if (opt.shots) await page.screenshot({ path: `${opt.shots}/trav-${TAG}-${name}.png` }); };

// dist/ at `origin` + `prefix` inside the browser (smoke.mjs routedHost)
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
  const nf = await file('404.html');
  return r.fulfill({ status: 404, contentType: nf ? TYPES['.html'] : 'text/plain', body: nf ? await readFile(nf) : 'not found' });
};

const browser = await chromium.launch(muted({ headless: true }));
const view = opt.mobile ? { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 } : { viewport: { width: 1440, height: 900 } };
const context = await browser.newContext({ ...view, locale: JA ? 'ja-JP' : 'en-US', timezoneId: 'UTC', serviceWorkers: 'block' });
await context.route('**/*', route);
// signatures: the load-time Ed25519 test (seed 0x07, fixed text) counted apart from every other (smoke.mjs)
await context.addInitScript(() => {
  const S = globalThis.SubtleCrypto?.prototype; if (!S?.sign || !S?.importKey) return;
  const PRE = 'Wylls demo preflight', preKeys = new WeakSet();
  const bytes = d => { try { return d instanceof ArrayBuffer ? new Uint8Array(d) : ArrayBuffer.isView(d) ? new Uint8Array(d.buffer, d.byteOffset, d.byteLength) : null; } catch { return null; } };
  // the fixed seeds a pre-join page may import (smoke.mjs): 0x07 the load-time test, 0x11 DEV_SEED, 0x22 SESSION_SEED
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
let page = await context.newPage();
const problems = [];
const watch = p => {
  p.on('pageerror', e => problems.push(`page error: ${e.message}`));
  p.on('console', m => { if (m.type() === 'error') problems.push(`console: ${m.text()}`); });
  p.on('response', r => { if (r.status() >= 400) problems.push(`HTTP ${r.status()} ${r.url()}`); });
};
watch(page);
const WALLET_PROMPT = /connect a wallet|No wallet found|Install a Solana wallet|Connect a wallet|ウォレットをつな|ウォレットが見つかりません|ウォレットを入れて|choose your key first|Choose your key|自分の鍵を選/;   // (p2-w4-guest-join-jp-audit: with the reworded prompt — \"key\", Q-P1AO-5 — beside the earlier words)
async function noWalletPrompt(step) {
  const text = await page.locator('body').innerText().catch(() => '');
  const hit = WALLET_PROMPT.exec(text)?.[0] ?? null;
  check(!hit && (await page.locator('[data-act="connect"]').count()) === 0, `${step}: no wallet prompt${hit ? ` (FOUND "${hit}")` : ''}`);
}
const rec = () => page.evaluate(async () => (await globalThis.__wyllsDemo.world()).travelers());
const summary = () => page.evaluate(async () => (await globalThis.__wyllsDemo.world()).summary());
const panelText = () => page.locator('#demo-trav-panel').innerText().then(t => t.replace(/\s+/g, ' ').trim()).catch(() => '');
const click = async sel => { const l = page.locator(sel).first(); await l.waitFor({ state: 'visible', timeout: 8_000 }); await l.click(); };
// (fix-503-trav2, owner Q-503T-1 (a)) On an upright phone no traveler marker may START under the goal card or the Travelers
// button (a tap there hits them): the markers that do, once the camera has come to rest where the page put it.
async function markersUnderCard() {
  // (fix-503-btn4: at rest = no flight of the page's own under way or still to come — after joining the page flies to the
  //  landing, holds, then eases back out (fmap landingFly / landing.arriving / landingBack): a still moment between two of
  //  them is not rest. The same camera for a whole look (900 ms) and no flight pending, up to ~20 s)
  const rest = () => page.evaluate(() => { const m = globalThis.__wyllsMap ?? null, c = m?.cam; if (!c?.view) return 'none';
    return c.moving || m.landingFly || m.landing?.arriving || m.landingBack || m.reachFly ? '' : `${c.view.x}|${c.view.y}|${c.view.zoom}`; }).catch(() => 'none');
  for (let i = 0; i < 20; i++) {
    let a = '';
    for (let j = 0; j < 40 && !(a = await rest()); j++) await sleep(150);
    await sleep(900);
    if (a === 'none' || (a && a === await rest())) break;
  }
  return page.evaluate(() => {
    const seen = e => { if (!e || e.hidden || !e.getClientRects().length) return false; const s = getComputedStyle(e); return s.visibility !== 'hidden' && Number(s.opacity) > 0.05; };
    const blocks = [document.getElementById('demo-goal'), document.getElementById('demo-trav-list')].filter(seen).map(e => ({ id: e.id, r: e.getBoundingClientRect() }));
    const out = [];
    for (const m of document.querySelectorAll('#demo-travelers .demo-trav')) {
      const r = m.getBoundingClientRect();
      for (const k of blocks) if (r.left < k.r.right && r.right > k.r.left && r.top < k.r.bottom && r.bottom > k.r.top) out.push(`${m.dataset.traveler} under #${k.id} (${Math.round(r.left)},${Math.round(r.top)} ${Math.round(r.width)}x${Math.round(r.height)} vs bottom ${Math.round(k.r.bottom)})`);
    }
    const cam = globalThis.__wyllsMap?.cam;
    return { folded: !!document.getElementById('demo-goal')?.classList.contains('folded'), marks: document.querySelectorAll('#demo-travelers .demo-trav').length, card: blocks.find(b => b.id === 'demo-goal')?.r.bottom ?? null, out: out.length ? [...out, `camera moved by the player ${!!cam?.userMoved}, last look ${document.getElementById('demo-travelers')?.dataset.clear ?? 'none'}, ${(globalThis.__wyllsDemo?.world ? '' : '')}view ${cam ? [cam.view.x, cam.view.y].map(Math.round).join(',') : '-'}`] : out };
  });
}
async function openTraveler(id) {
  if (await page.locator(`#demo-trav-panel:not([hidden]) [data-dt-name="${id}"]`).count()) return;
  await click('#demo-trav-list');
  await click(`#demo-trav-panel [data-dt="open"][data-id="${id}"]`);
  await page.locator(`#demo-trav-panel [data-dt-name="${id}"]`).waitFor({ timeout: 5_000 });
}

// ------------------------------------------------------------------ load → the picker, travelers on the map
const url = `${o}${pre}frontier/index.html${JA ? '?lang=ja' : '?lang=en'}`;
say(`demo travelers smoke: ${url}${opt.mobile ? ' (phone)' : ''}`);
await page.goto(url);
await page.locator('[data-act="pick-faction"]').first().waitFor({ state: 'visible', timeout: 30_000 });
check(new URL(page.url()).origin === o, `the page runs on ${o}`);
await page.locator('#demo-trav-list').waitFor({ state: 'visible', timeout: 10_000 });
check(true, 'the travelers button is shown');
await noWalletPrompt('the nation picker');
const r0 = await rec();
check(r0.travelers.length === 3 && r0.home === null, `three travelers walk the map before joining (${r0.travelers.map(t => `${t.id}@${t.p},${t.q}:${t.tile}`).join(' ')})`);
let marks = 0;
for (let i = 0; i < 20 && !(marks = await page.locator('#demo-travelers .demo-trav').count()); i++) await sleep(300);
say(`    markers on screen: ${marks}`);
await shot('01-picker');
await openTraveler('tamsin');
let txt = await panelText();
check(txt.includes(JA ? '鉱石運びのタムシン' : 'Tamsin, ore carrier') && txt.includes(JA ? '国を選んで村を作って' : 'Pick a nation and found your village'), `the panel before joining: name and "found your village first": "${txt.slice(0, 160)}"`);
check((await page.locator('#demo-trav-panel [data-dt="trade"]').count()) === 0, 'no trade before joining');
const lines = [];
for (let i = 0; i < 4; i++) { await click('#demo-trav-panel [data-dt="talk"]'); await sleep(150); lines.push(await page.locator('#demo-trav-panel [data-dt-line]').innerText()); }
check(lines[0] !== lines[1] && lines[1] !== lines[2] && lines[3] === lines[0], `Talk says the 3 lines in turn, then the first again (${lines.map(l => l.slice(0, 24)).join(' | ')})`);
check(lines.every(l => (JA ? /[ぁ-んァ-ン一-龯]/ : /^[\x20-\x7e’—]+$/).test(l)), `the lines are in ${JA ? 'Japanese' : 'English'}`);
check(!/season|シーズン/i.test(await page.locator('#demo-trav-panel').innerText() + await page.locator('#demo-trav-list').innerText()), 'never "season"');
await shot('02-talk');
const sec0 = await page.evaluate(() => globalThis.__wyllsDemo.section.get('travelers'));
check(sec0?.v === 1 && sec0.talk?.tamsin === 1, `the talk is kept in the save's own section, v 1 (${JSON.stringify(sec0)})`);
// a marker opens its own panel (one on screen). It is tapped where it can be seen, as a player taps it: the map's
// markers lie under the HUD, and fix-503-trav found #503's goal card (top 166 px on an upright phone, owner Q-LDC2-1 (a))
// over the first marker's centre — a forced centre click pressed the card, and a press outside the panel closes it.
// (fix-503-trav2, owner Q-503T-1 (a): on a phone the opening camera now keeps every marker clear of the card — checked first —
//  and the tap must land on a point of the marker a player can see: no click sent to the element itself)
if (marks && opt.mobile) {
  const u = await markersUnderCard();
  // (owner Q-503T-1 (a): the camera is not moved while the card is unfolded — the check is for the folded card)
  if (!u.folded) say('    (the goal card is unfolded: no nudge by rule, marker check skipped)');
  else check(u.out.length === 0, `phone, before joining: no traveler marker starts under the goal card or the Travelers button (${u.marks} on screen, card bottom ${u.card}${u.out.length ? `; ${u.out.join('; ')}` : ''})`);
}
if (marks) {
  // (fix-503-btn3, owner Q-503B2-1 (b): on an upright phone the town plates are taken for the full Travelers button too, so
  //  before joining it can stand in the strip above the goal card, and the list's own panel — opened above for Tamsin —
  //  then drops over the whole map strip. A player closes it to reach a marker: so does this check, logged; the HUD may
  //  still cover nothing more than that)
  const underPanel = () => page.evaluate(() => {
    const p = document.getElementById('demo-trav-panel');
    if (!p || p.hidden) return false;
    return [...document.querySelectorAll('#demo-travelers .demo-trav')].every(m => { const r = m.getBoundingClientRect(); return [0.1, 0.25, 0.5, 0.75, 0.9].every(fy => [0.25, 0.5, 0.75].every(fx => p.contains(document.elementFromPoint(r.left + r.width * fx, r.top + r.height * fy)) || !m.contains(document.elementFromPoint(r.left + r.width * fx, r.top + r.height * fy)))) && [0.1, 0.25, 0.5, 0.75, 0.9].some(fy => [0.25, 0.5, 0.75].some(fx => p.contains(document.elementFromPoint(r.left + r.width * fx, r.top + r.height * fy)))); });
  });
  const closeIfUnder = async () => { if (await underPanel()) { say('    (the open Travelers panel covers every marker: closed first, as a player would)'); await click('#demo-trav-panel [data-dt="close"]'); await sleep(200); } };
  await closeIfUnder();
  const findTap = () => page.evaluate(() => {
    for (const m of document.querySelectorAll('#demo-travelers .demo-trav')) {
      const r = m.getBoundingClientRect();
      for (const fy of [0.5, 0.25, 0.75, 0.1, 0.9]) for (const fx of [0.5, 0.25, 0.75]) {
        const x = r.left + r.width * fx, y = r.top + r.height * fy;
        if (m.contains(document.elementFromPoint(x, y))) return { id: m.dataset.traveler, x, y };
      }
    }
    return null;
  });
  let tap = await findTap();
  // (verify-infinite-zoomout: the regional camera, owner r0ze 2026-12-13 10:38 / 13:05, shows a region of the battlefield, so
  //  before joining the one or two markers in it can all lie under the nation picker — the whole-world view always had one
  //  clear. A player pans the map to bring one out: so does this check, logged — a pan held inside the camera's limit, as a
  //  drag is. The marker must then be tappable where it shows, as before)
  for (let i = 0; i < 4 && !tap; i++) {
    const moved = await page.evaluate(i => {
      const m = globalThis.__wyllsMap, c = document.getElementById('frontier-map');
      const marks = [...document.querySelectorAll('#demo-travelers .demo-trav')];
      if (!m || !c || !marks.length) return null;
      // the middle of the widest part of the map no HUD piece covers
      let best = null;
      for (let gy = 1; gy < 20; gy++) for (let gx = 1; gx < 20; gx++) {
        const x = innerWidth * gx / 20, y = innerHeight * gy / 20;
        if (document.elementFromPoint(x, y) !== c) continue;
        let room = 0;
        for (const [dx, dy] of [[-70, 0], [70, 0], [0, -60], [0, 60], [-35, 0], [35, 0], [0, -30], [0, 30]]) if (document.elementFromPoint(x + dx, y + dy) === c) room++;
        if (!best || room > best.room) best = { x, y, room };
      }
      if (!best) return null;
      const r = marks[i % marks.length].getBoundingClientRect(), v = m.cam.view;
      m.setView({ x: v.x + (r.left + r.width / 2 - best.x) / v.zoom, y: v.y + (r.top + r.height / 2 - best.y) / v.zoom }, { auto: true, clamp: true });
      m.cam.finish?.();
      return { id: marks[i % marks.length].dataset.traveler, to: [Math.round(best.x), Math.round(best.y)] };
    }, i);
    if (!moved) break;
    say(`    (no marker clear of the HUD in the regional view: the map is panned to bring ${moved.id} out, as a player would — towards ${moved.to})`);
    await sleep(700);
    // the pan stops at the camera's limit, so the marker can come to rest under the panel this check opened itself (seen on
    // 2026-12-26: whether one of its points stayed clear hung on how far the traveler had walked by then)
    if (!(tap = await findTap())) { await closeIfUnder(); tap = await findTap(); }
  }
  check(!!tap, `a traveler marker has a point a player can tap (${tap ? `${tap.id} at ${Math.round(tap.x)},${Math.round(tap.y)}` : 'every marker is covered by the HUD'})`);
  if (tap) {
    await page.mouse.click(tap.x, tap.y);
    await sleep(200);
    check(await page.locator(`#demo-trav-panel:not([hidden]) [data-dt-name="${tap.id}"]`).count() === 1, `tapping the marker of ${tap.id} where it shows (${Math.round(tap.x)},${Math.round(tap.y)}) opens its panel`);
  } else await openTraveler('tamsin');
}
await click('#demo-trav-panel [data-dt="close"]');
check(await page.locator('#demo-trav-panel').isHidden(), 'Close hides the panel');

if (opt['pre-join']) {
  const s = await page.evaluate(() => [globalThis.__smokeSigns, globalThis.__smokePreflight, globalThis.__smokeOtherKeys]);
  check(s[0] === 0 && s[1] <= 1, `nothing signed but the load-time preflight (other ${s[0]}, preflight ${s[1]})`);
  check(s[2].length === 0, `no private key but the fixed sample seeds (${s[2].join(', ') || 'none'})`);
} else {
  // ---------------------------------------------------------------- join, then trade with a visiting traveler
  await page.locator('[data-act="pick-faction"]').nth(Number(opt.nation)).click();
  await click('[data-stable="join-go"]:not([disabled])');
  let me = null;
  for (let i = 0; i < 160 && !(me = (await summary()).me); i++) await sleep(250);
  check(!!me, `joined: a village at ${me?.village}`);
  await noWalletPrompt('the village');
  if (opt.mobile) {
    // (fix-503-trav2: the landing after joining is a place the page put the camera too)
    let u = null;
    for (let i = 0; i < 20 && !(u = await markersUnderCard()).marks; i++) await sleep(300);
    // (owner Q-503T-1 (a): at most 2 nudges per placement — a traveler that WALKS in under the card after both were used
    //  is the rule's own limit, logged, not failed; any other marker under the card fails)
    const capped = u.out.length > 0 && /last look 2:full/.test(u.out.join(' '));
    if (!u.folded) say('    (the goal card is unfolded after joining: no nudge by rule, marker check skipped)');
    else if (capped) say(`    (after joining: both nudges of this placement used — owner rule max 2 — and a traveler walked in after them: ${u.out.join('; ')})`);
    else check(u.out.length === 0, `phone, after joining: no traveler marker starts under the goal card or the Travelers button (${u.marks} on screen, card bottom ${u.card}${u.out.length ? `; ${u.out.join('; ')}` : ''})`);
  }
  // (a traveler visits within 10 turns of any village: travelers-playtest.mjs; at most ~2 min here)
  let r = null, vis = null;
  for (let i = 0; i < 600; i++) { r = await rec(); vis = r.home && r.travelers.find(t => t.visiting && t.left === r.rules.lotsPerVisit && (t.next === null)); if (vis) break; await sleep(500); }
  check(!!vis, `a traveler visits the village (${vis?.id}, turn ${r?.turn}, rates buy ${vis?.rates?.buy} / sell ${vis?.rates?.sell} food a lot)`);
  if (vis) {
    // (fix-503-btn2, verify-lane-d3 F-1 / owner Q-503B-1 (a)) the Travelers button stands at once when a traveler visits — on
    //  an upright phone as the compact chip (pack icon + count) when the full button has no room; its screen-reader name
    //  and tooltip are then the full words
    let b = null;
    for (let i = 0; i < 8; i++) {
      b = await page.evaluate(() => { const e = document.getElementById('demo-trav-list'), r = e?.getBoundingClientRect(); return e ? { placed: e.classList.contains('placed') && !e.hidden && r.width > 0, compact: e.classList.contains('compact'), label: e.getAttribute('aria-label'), title: e.title, words: e.dataset.words, box: r ? [r.left, r.top, r.width, r.height].map(Math.round).join(',') : '' } : null; });
      if (b?.placed) break; await sleep(250);
    }
    const words = JA ? `旅人・${r.travelers.filter(t => t.visiting).length}人が来訪中` : `Travelers · ${r.travelers.filter(t => t.visiting).length} visiting`;
    check(!!b?.placed, `the Travelers button stands within 2 s of the visit (turn ${r.turn}; ${b?.compact ? 'compact' : 'full'} at ${b?.box})`);
    if (b?.compact) check(b.label === b.words && b.title === b.words && b.words === words, `the compact chip's screen-reader name and tooltip are the full words ("${b.label}" / "${b.title}", want "${words}")`);
    await shot('03-visit-button');
    await openTraveler(vis.id);
    await shot('03a-opened');
    say(`    panel: ${(await panelText()).slice(0, 200)}`);
    await page.locator('#demo-trav-panel [data-dt="trade"][data-side="buy"]').waitFor({ timeout: 8_000 });
    txt = await panelText();
    check(txt.includes(JA ? `鉱石10を食料${vis.rates.buy}で買う` : `Buy 10 ore for ${vis.rates.buy} food`), `the panel shows this visit's buy rate: "${txt.slice(0, 220)}"`);
    await shot('03-trade');
    const s0 = (await summary()).me.stores, signs0 = await page.evaluate(() => globalThis.__smokeSigns);
    await click('#demo-trav-panel [data-dt="trade"][data-side="buy"]:not([disabled])');
    await page.locator('#demo-trav-panel [data-dt-result]').waitFor({ timeout: 5_000 });
    const s1 = (await summary()).me.stores;
    // (whole units as the summary reads them; the stores accrue meanwhile: ±2)
    check(Math.abs(s1[3] - s0[3] - 10) <= 2 && Math.abs(s0[0] - s1[0] - vis.rates.buy) <= 2, `bought 10 ore for ${vis.rates.buy} food (ore ${s0[3]} → ${s1[3]}, food ${s0[0]} → ${s1[0]})`);
    await click('#demo-trav-panel [data-dt="trade"][data-side="sell"]:not([disabled])');
    await sleep(400);
    await click('#demo-trav-panel [data-dt="trade"][data-side="buy"]:not([disabled])');
    await sleep(400);
    const after = (await rec()).travelers.find(t => t.id === vis.id);
    check(after.used === 3 && after.left === 0, `three lots this visit, none left (${after.used}/${after.left})`);
    check(await page.locator('#demo-trav-panel [data-dt="trade"]:disabled').count() === 2, 'the trade buttons are off at the limit');
    const refused = await page.evaluate(async id => (await fetch('/gw/f/sample/trade', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ traveler: id, side: 'buy', lots: 1 }) })).json(), vis.id);
    check(refused.ok === false && refused.code === 'Limit', `a fourth lot is refused (Limit): ${JSON.stringify(refused)}`);
    check((await page.evaluate(() => globalThis.__smokeSigns)) === signs0, 'the trades signed nothing');
    await shot('04-limit');
    // ---------------------------------------------------------------- reload: places, trades and talk come back
    await click('#demo-trav-panel [data-dt="talk"]');
    const before = await page.evaluate(async () => { const l = await globalThis.__wyllsDemo.world(); return { rec: l.travelers(), log: l.travelLog().length, talk: globalThis.__wyllsDemo.section.get('travelers') }; });
    await page.reload();
    await page.locator('#demo-trav-list').waitFor({ state: 'visible', timeout: 30_000 });
    for (let i = 0; i < 60 && !(await page.evaluate(async () => !!(await globalThis.__wyllsDemo.world()).summary().me)); i++) await sleep(250);
    const back = await page.evaluate(async () => { const l = await globalThis.__wyllsDemo.world(); return { rec: l.travelers(), log: l.travelLog().length, talk: globalThis.__wyllsDemo.section.get('travelers'), save: globalThis.__wyllsDemo.save() }; });
    check(back.save.restore === 'resume', `the reload resumed the save (${back.save.restore}, ${back.save.inputs} inputs)`);
    check(back.log === before.log, `the trades came back with the replay (${before.log} → ${back.log})`);
    check(JSON.stringify(back.talk) === JSON.stringify(before.talk), `the talk section came back (${JSON.stringify(back.talk)})`);
    const same = back.rec.turn === before.rec.turn ? back.rec.travelers.every((t, i) => t.p === before.rec.travelers[i].p && t.q === before.rec.travelers[i].q && t.tile === before.rec.travelers[i].tile) : true;
    const sameVisit = back.rec.travelers.find(t => t.id === vis.id);
    check(same, `the travelers stand where they stood (turn ${before.rec.turn} → ${back.rec.turn})`);
    if (sameVisit.visit === after.visit) check(sameVisit.used === 3 && sameVisit.left === 0, `the visit's limit came back (used ${sameVisit.used})`);
    else say(`    (the visit ended during the reload: turn ${back.rec.turn})`);
    await openTraveler(vis.id);
    await click('#demo-trav-panel [data-dt="talk"]');
    const n = before.talk.talk[vis.id];
    const want = (await import('../screens/travelers.mjs')).LINES[vis.id][n][JA ? 'ja' : 'en'];
    check((await page.locator('#demo-trav-panel [data-dt-line]').innerText()) === want, `after the reload Talk goes on with line ${n + 1}`);
    await shot('05-reloaded');
  }
  const s = await page.evaluate(() => [globalThis.__smokeSigns, globalThis.__smokePreflight]);
  say(`    signatures by the demo's in-browser test wallet (join, session): ${s[0]}; preflight ${s[1]}; trades sign nothing`);
}
check(offsite.length === 0, `no request left the host (${offsite.length}${offsite.length ? `: ${offsite.slice(0, 3).join(' ')}` : ''})`);
const blocked = await page.evaluate(() => globalThis.__wyllsDemo.log.blocked.length);
check(blocked === 0, `the world shim refused no request (${blocked})`);
check(problems.length === 0, `no console / page / HTTP errors${problems.length ? `: ${[...new Set(problems)].slice(0, 5).join(' | ')}` : ''}`);
await browser.close();
say(fails.length ? `\n${fails.length} check(s) failed` : '\nall travelers checks passed');
process.exit(fails.length ? 1 : 0);
