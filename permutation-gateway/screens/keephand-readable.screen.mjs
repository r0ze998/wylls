// "March on a keep" is readable (p3-keephand-phone-readability, 2026-12-25): the card a fighting host opens on a conquest
// season (hud/keephand.mjs renderKeepsPop), on the real game page over the fixture server (server.mjs: a FIXTURE herald,
// no chain; ws07/nokey-page.mjs: no key). Every state is put in the page's own store, in the shapes the controller writes,
// and drawn by the page's own code. Measured in the browser at 390 x 844 and 1440 x 900, in both languages: nothing is
// cut, runs out of its box, lies over other words or is broken inside a word, every key is large enough and can be
// pressed, words stand out from their ground (4.5 : 1), and a row pressed opens the order. Muted; nothing is signed or sent.
//   PORT=<port> (default: any free one)   SHOTS=<directory>   ONLY=<state,state>
//   SCREEN_FILE=<another keephand.mjs, main's say>, CSS_FILE=<another conquest-hand.css>: to see the check find a fault
import { describe, test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { chromium } from 'playwright-core';
import { startServer } from './server.mjs';
import * as NK from './ws07/nokey-page.mjs';
import { still, until } from './until.mjs';
import { muted } from '../../scripts/browser/muted.mjs';

const { SHOTS = null, SCREEN_FILE, CSS_FILE } = process.env, ONLY = process.env.ONLY?.split(',') ?? null;
let srv, browser, port;
before(async () => {
  srv = await startServer({ port: Number(process.env.PORT ?? 0), keyless: true }); srv.stage('holding'); port = Number(new URL(srv.url).port);
  browser = await chromium.launch(muted(NK.launchOptions(port))); if (SHOTS) await mkdir(SHOTS, { recursive: true });
});
after(async () => { await browser?.close(); await srv?.close(); });

function quiet() {
  try { localStorage.setItem('ps-ffx:v1', JSON.stringify({ v: 1, muted: true })); localStorage.setItem('wylls-bgm:v1', JSON.stringify({ v: 1, on: false })); localStorage.setItem('wylls-bell:v1', JSON.stringify({ v: 1, on: false })); } catch { /* none */ }
  for (const C of [globalThis.AudioContext, globalThis.webkitAudioContext].filter(Boolean)) C.prototype.resume = () => Promise.resolve();
}

/** state → what must be on the card in it (the page's own markup), so that no state is measured in name only. */
const WAIT = '.kh-wait-slot > .kh-wait-line';
const STATES = {
  'first-turn': '.kh-first', loading: '.kh-loading', error: '.pop-why', none: 'p:not(.kh-loading):not(.kh-fog-next)', fog: '.kh-fog-next + .pop-foot .btn',
  one: '.kh-rows > li:only-child', odds: '.kh-odds-good', 'odds-poor': '.kh-odds-poor', tired: '.kh-odds-good', hosts: '.kh-odds-hosts', contest: '.kh-fig-hold', defend: '.kh-row-defend', demo: '.kh-row-demo', many: '.kh-rows > li:nth-child(9)',
  settling: `${WAIT} .btn`, forming: WAIT, resting: WAIT, stamina: WAIT,
};
/** What is left: it can only be mended in a stylesheet this change may not touch (reports/p3-keephand-phone-readability-1225.md). Allowed as the page is, and must be gone under the rules below. */
const LEFT = [/: contrast [23]\.\d+: (デモの目標|Demo target)$/, /: contrast 4\.[2-4]\d*: (エンバーが保持 ·|Held by Ember ·|州 -104,23|Province -104,23|守備兵|defenders)$/, /: the card stands off the middle/, /-drawer: the card lies over the host's bar/];
const WANTED = `.kh-row-demo { color: #14251f; } .kh-row-holder, .kh-fig-k { color: #b9c6c0; }
@media (max-width: 759px) { .hand-pop[data-pop="keeps"][data-mode="card"] { width: auto; } }
@media (min-width: 1200px) { body[data-drawer="open"][data-doc=""][data-hand="host"] .hand-pop[data-pop="keeps"][data-mode="card"] { left: calc(519px + 2 * var(--edge)); right: auto; translate: none; width: min(760px, calc(100vw - 519px - 3 * var(--edge))); max-width: none; } }`;
const wanted = css => { const t = globalThis.__wanted ??= new CSSStyleSheet(); t.replaceSync(css); if (!document.adoptedStyleSheets.includes(t)) document.adoptedStyleSheets = [...document.adoptedStyleSheets, t]; };
/** Put one state in the page's store and draw it. */
async function put(state) {
  const { FS, activeHolding, invalidate } = await import('/frontier/fstate.mjs'), fog = await import('/frontier/map/fog.mjs');
  const keep = globalThis.__keep ??= { holdings: FS.holdings, provinces: new Map(FS.provinces), season: FS.season };
  const h = activeHolding(FS), key = `${h.p},${h.q}`, home = keep.provinces.get(key), bell = FS.nowBell, me = FS.citizen.faction, foe = (me + 1) % 6, far = (me + 4) % 6;
  Object.assign(FS, { sample: false, compose: null, explore: null, holdings: keep.holdings, provinces: new Map(keep.provinces), season: { ...keep.season, programVersion: 3, conquestParams: { keepBells: 72, continuous: 1 } } });
  const stand = home.province.entries.find(e => e.unit === 0 && e.state === 1);
  // (one host of the largest count and the longest name; the short one where the odds are to be poor)
  const small = ['odds-poor', 'defend'].includes(state);
  let r = { ...stand, unit: small ? 0 : 2, troops: small ? 486000 : 29999000, staminaValue: 120, staminaBell: bell, readyBell: bell };
  if (state === 'forming') r = { ...r, state: 2, fromBell: bell + 1 };
  if (state === 'resting') r = { ...r, readyBell: bell + 3 };
  if (state === 'stamina') r = { ...r, staminaValue: 3 };
  if (state === 'tired') r = { ...r, staminaValue: 24 };
  const others = home.province.entries.filter(e => e.state !== 0 && e !== stand && !(BigInt(e.id) >> 32n === BigInt(stand.id) >> 32n && e.unit !== 6));
  FS.provinces.set(key, { ...home, province: { ...home.province, resolvedNext: state === 'settling' ? bell - 2 : bell, entries: [...others, r] } });
  const at = (p, q, holder, troops, hexes, secs, more = {}) => ({ p, q, tile: 26, holder, troops, route: { hexes, provinces: [0, 1, 2], secs }, ...more });
  const rows = {
    one: [at(12, -3, foe, 50, 1, 120)], odds: [at(12, -3, foe, 50, 9, 900), at(-104, 23, far, 29999, 44, 5280)], 'odds-poor': [at(12, -3, foe, 50, 9, 900), at(-104, 23, far, 12345, 44, 5280), at(14, -9, far, undefined, 44, 5280)],
    tired: [at(12, -3, foe, 50, 44, 5280)], hosts: [at(h.p, h.q, foe, 50, 9, 900)], contest: [at(-104, 23, foe, 12345, 12, 1440)], defend: [at(12, -3, me, 12345, 12, 1440, { defend: true }), at(-104, 23, foe, 50, 12, 1440)],
    demo: [at(12, -3, foe, undefined, 12, 1440), at(-104, 23, far, 50, 12, 1440)],
    many: [0, 1, 2, 3, 4, 5].filter(f => f !== me).flatMap((f, i) => [at(100 + i, -28, f, 29999, 24 + i, 2880), at(-3 - i, 1, f, 480, 3, 360)]),
  }[state] ?? (['settling', 'forming', 'resting', 'stamina'].includes(state) ? [at(12, -3, foe, 50, 9, 900), at(-104, 23, far, 29999, 44, 5280)] : []);
  const cq = FS.conquest = { ...(FS.conquest ?? {}), status: state === 'first-turn' ? 'loading' : 'ready', control: null, keeps: new Map(), keepsPending: 0,
    hostReach: ['loading', 'first-turn'].includes(state) ? null : { key: 'test', host: String(r.id), ok: state !== 'error', code: 'NoKernel', rows, unreachable: [] } };
  for (const x of rows) cq.keeps.set(`${x.p},${x.q}`, { p: x.p, q: x.q, tile: x.tile, holder: x.holder, troops: x.troops, heartland: false, consolidatedUntil: 0, contender: x.defend || state === 'contest' ? far : null, progress: 44, requiredBells: 72, asOfBell: bell, ...(state === 'demo' && x.troops === undefined ? { demoFort: true, fog: 'demo' } : {}) });
  // (other nations' hosts are said of a tile in sight only: one of the home province's)
  if (state === 'hosts') FS.provinces.get(key).province.entries.push({ ...stand, id: BigInt(stand.id) + (77n << 32n), faction: far, troops: 28900000, tile: 26 }, { ...stand, id: BigInt(stand.id) + (78n << 32n), faction: (me + 3) % 6, troops: 12345000, tile: 26 });
  FS.selected = { p: h.p, q: h.q, idx: r.tile }; FS.hand = { host: String(r.id), pop: 'keeps' };
  // (the fog of a local world: the page's own maker is asked for it, over a survey that has seen nothing)
  if (state === 'fog') fog.createFogger({ storage: null })({ active: true, survey: { showAll: false, rev: 1, levelOf: () => 0 }, overviews: new Map(), viewer: { faction: me } }); else fog.resetFogNow();
  invalidate('rail', 'panel');
  await new Promise(ok => requestAnimationFrame(() => requestAnimationFrame(ok)));
  await new Promise(ok => setTimeout(ok, 90));
}

/** What is wrong with the card as drawn: keys under `min` px, words cut, over others or broken. */
function measure(min) {
  const card = document.getElementById('hand-pop'), out = [], say = t => String(t).replace(/\s+/g, ' ').trim().slice(0, 70);
  if (!card || card.hidden || card.dataset.pop !== 'keeps') return null;
  const seen = e => e.checkVisibility({ visibilityProperty: true }) && e.getClientRects().length && !e.closest('.visually-hidden'), all = q => [...card.querySelectorAll(q)].filter(seen);
  const nodes = []; { const w = document.createTreeWalker(card, NodeFilter.SHOW_TEXT); for (let n; (n = w.nextNode());) if (n.data.trim() && seen(n.parentElement)) nodes.push(n); }
  const rects = (n, a = 0, b = n.data.length) => { const g = document.createRange(); g.setStart(n, a); g.setEnd(n, b); return [...g.getClientRects()].filter(r => r.width > 1); };
  const B = card.getBoundingClientRect(), list = card.querySelector('.kh-rows');
  if (B.left < -1 || B.right > innerWidth + 1 || B.top < 0 || B.bottom > innerHeight + 1) out.push(`the card runs off the screen: ${[B.left, B.top, B.right, B.bottom].map(Math.round)}`);
  if (min === 44 && Math.abs(B.left - (innerWidth - B.right)) > 2) out.push(`the card stands off the middle: ${Math.round(B.left)} px on the left, ${Math.round(innerWidth - B.right)} on the right`);
  const bar = document.getElementById('hand')?.getBoundingClientRect();
  if (bar?.width && Math.min(B.right, bar.right) - Math.max(B.left, bar.left) > 1 && Math.min(B.bottom, bar.bottom) - Math.max(B.top, bar.top) > 1) out.push(`the card lies over the host's bar: ${[B.left, B.top, B.right, B.bottom].map(Math.round)} on ${[bar.left, bar.top, bar.right, bar.bottom].map(Math.round)}`);
  for (const e of [document.documentElement, card, list].filter(Boolean)) if (e.scrollWidth > e.clientWidth + 1) out.push(`${e.id || e.className || 'the page'} scrolls sideways: ${e.scrollWidth} > ${e.clientWidth}`);
  // (inside the list the words are compared with one another only: it scrolls over the lines under it)
  const words = nodes.flatMap(n => rects(n).map(r => [r, n])), inList = n => !!list?.contains(n);
  words.forEach(([a, n], i) => {
    const b = (n.parentElement.closest('.kh-fig, .kh-row-names, button') ?? card).getBoundingClientRect();
    // (「守りに向かう」 stands 2 px into the 10 px between two figures: nothing is there)
    if (a.left < b.left - 4 || a.right > b.right + 4) out.push(`out of its box by ${Math.max(b.left - a.left, a.right - b.right).toFixed(1)}: ${say(n.data)}`);
    for (const [c, m] of words.slice(i + 1)) if (n !== m && inList(n) === inList(m) && Math.min(a.right, c.right) - Math.max(a.left, c.left) > 1 && Math.min(a.bottom, c.bottom) - Math.max(a.top, c.top) > 4) out.push(`words over words: ${say(n.data)} / ${say(m.data)}`);
  });
  for (const e of all('*')) if (e.clientWidth && e !== list && getComputedStyle(e).overflowX !== 'visible' && e.scrollWidth > e.clientWidth + 1) out.push(`cut (${e.clientWidth} of ${e.scrollWidth}): ${e.className}: ${say(e.textContent)}`);
  const seg = new Intl.Segmenter(document.documentElement.lang, { granularity: 'word' });
  for (const n of nodes) for (const w of seg.segment(n.data)) if (w.isWordLike && w.segment.length > 1 && new Set(rects(n, w.index, w.index + w.segment.length).map(r => Math.round(r.top / 6))).size > 1) out.push(`a word on two lines: ${w.segment} in ${say(n.data)}`);
  for (const k of all('button')) {
    const r = k.getBoundingClientRect(), name = say(k.textContent);
    if (r.width < min - .5 || r.height < min - .5) out.push(`a key of ${Math.round(r.width)} x ${Math.round(r.height)}: ${name}`);
  }
  // each key and line can be brought clear of whatever stands around the card
  for (const e of all('button, p, .pop-title')) {
    e.scrollIntoView({ block: 'center' });
    const q = [...e.getClientRects()].find(r => r.width > 1); for (const fy of e.matches('button') ? [.15, .5, .85] : [.5]) { const hit = document.elementFromPoint(q.left + q.width / 2, q.top + q.height * fy); if (!e.contains(hit) && !hit?.contains(e)) { out.push(`under ${hit?.id || hit?.className || hit?.tagName}: ${say(e.textContent)}`); break; } }
  }
  for (const e of [card, list].filter(Boolean)) e.scrollTop = 0;
  return { out: [...new Set(out)], text: card.innerText };
}
/** The card's words in sight with their ink (a shut row's are exempt, as WCAG has it), after a scroll of `step` screens of the list and of the card. */
function inkNow(step) {
  const card = document.getElementById('hand-pop'), list = card.querySelector('.kh-rows'), out = [], w = document.createTreeWalker(card, NodeFilter.SHOW_TEXT);
  card.scrollTop = step * card.clientHeight * .7; if (list) list.scrollTop = step * list.clientHeight * .7;
  for (let n; (n = w.nextNode());) {
    const e = n.parentElement; if (!n.data.trim() || !e.checkVisibility({ visibilityProperty: true }) || e.closest('.off, [disabled]')) continue;
    const g = document.createRange(); g.selectNodeContents(n); let op = 1; for (let p = e; p !== card; p = p.parentElement) op *= Number(getComputedStyle(p).opacity);
    for (const r of g.getClientRects()) { const hit = y => e.contains(document.elementFromPoint(r.x + r.width / 2, y)); if (r.width > 1 && hit(r.y + 2) && hit(r.bottom - 2)) out.push({ t: n.data.replace(/\s+/g, ' ').trim(), x: r.x, y: r.y, w: r.width, h: r.height, color: getComputedStyle(e).color, op }); }
  }
  return { boxes: out, more: [card, list].some(e => e && e.scrollTop + e.clientHeight < e.scrollHeight - 2) };
}
/** Each word's contrast against the ground in the picture. */
const contrast = (page, png, boxes, scale) => page.evaluate(async ([b64, bs, k]) => {
  const bmp = await createImageBitmap(new Blob([Uint8Array.from(atob(b64), c => c.charCodeAt(0))], { type: 'image/png' })), g = new OffscreenCanvas(bmp.width, bmp.height).getContext('2d'); g.drawImage(bmp, 0, 0);
  const lum = c => { const f = v => ((v /= 255) <= .03928 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4); return .2126 * f(c[0]) + .7152 * f(c[1]) + .0722 * f(c[2]); };
  return bs.map(b => {
    const ink = b.color.match(/[\d.]+/g).slice(0, 3).map(Number), d = g.getImageData(Math.round(b.x * k), Math.round(b.y * k), Math.max(1, Math.round(b.w * k)), Math.max(1, Math.round(b.h * k))).data, px = [];
    for (let i = 0; i < d.length; i += 4) px.push([d[i], d[i + 1], d[i + 2]]);
    // the ground: the middle of the half of the pixels that are furthest from the ink; a faded word's ink is laid over it
    px.sort((p, q) => Math.abs(lum(q) - lum(ink)) - Math.abs(lum(p) - lum(ink))); const bg = px[Math.floor(px.length / 4)], [x, y] = [lum(bg), lum(ink.map((v, i) => v * b.op + bg[i] * (1 - b.op)))].sort((p, q) => q - p);
    return { t: b.t, ratio: +((x + .05) / (y + .05)).toFixed(2) };
  });
}, [png.toString('base64'), boxes, scale]);

describe('the card "March on a keep"', { concurrency: 4 }, () => { for (const [name, width, height, min] of [['phone', 390, 844, 44], ['desktop', 1440, 900, 24]]) for (const lang of ['ja', 'en']) test(`${name}, ${lang}`, { timeout: 180_000 }, async t => {
  const phone = min === 44, scale = phone ? 2 : 1, ctx = await browser.newContext({ viewport: { width, height }, ...(phone ? { isMobile: true, hasTouch: true, deviceScaleFactor: 2 } : {}), locale: lang === 'ja' ? 'ja-JP' : 'en-US', reducedMotion: 'reduce' });
  try {
    await NK.prepare(ctx, srv.viewer, { lang }); await ctx.addInitScript(quiet);
    const page = await ctx.newPage(), blank = await ctx.newPage(), errors = [], posts = [], found = [], log = {}, read = new Set(), texts = new Set(); page.on('pageerror', e => errors.push(String(e)));
    page.on('request', r => { if (r.method() === 'POST') posts.push(new URL(r.url()).pathname); });
    if (SCREEN_FILE) await page.route('**/frontier/hud/keephand.mjs*', async r => r.fulfill({ contentType: 'text/javascript', body: await readFile(SCREEN_FILE) }));
    if (CSS_FILE) await page.route('**/frontier/conquest-hand.css*', async r => r.fulfill({ contentType: 'text/css', body: await readFile(CSS_FILE) }));
    await page.bringToFront();
    await page.goto(`${NK.pageBase(port)}/frontier/index.html`);
    await page.waitForFunction(() => /\d/.test(document.getElementById('bell-chip')?.textContent ?? '') && document.body.dataset.stage !== 'loading', null, { timeout: 60_000 });
    await page.waitForTimeout(1500);
    // (while the states are looked at the page's own next reads wait: they would draw the fixture's world over the state)
    await still(page);
    // (the fixture's records grow old while the states are looked at: the page's "this view is late" banner is not the card's)
    await page.evaluate(() => { const x = new CSSStyleSheet(); x.replaceSync('.banner { display: none !important; }'); document.adoptedStyleSheets = [...document.adoptedStyleSheets, x]; });
    const look = async (state, label = state) => {
      // (an answer still on its way when the reads were held may be drawn over the state: put again until it stands)
      const at = page.locator(`#hand-pop[data-pop="keeps"]:not([hidden]) :is(${STATES[state]})`), out = [], shot = `${SHOTS}/${name}-${lang}-${label}`;
      let m = null;
      for (let i = 0; i < 6 && !m; i++) { await page.evaluate(put, state); if (await at.count()) m = await page.evaluate(measure, min); if (m && !await at.count()) m = null; }
      if (!m) { if (SHOTS) await page.screenshot({ path: `${shot}-MISSING.png` }); return [`${label}: ${STATES[state]} is not on the screen`]; }
      log[label] = m; m.contrast = []; out.push(...m.out);
      // (words already read are not read again; a picture is used only if the card did not change while it was taken)
      for (let i = 0, more = true, tries = 0; more && i < 6;) {
        if (!await at.count()) { assert.ok(tries++ < 30, `${label}: the page keeps drawing over it`); await page.evaluate(put, state); continue; }
        const w = await page.evaluate(inkNow, i), clip = await page.locator('#hand-pop').boundingBox(), png = clip && await page.screenshot({ clip }), still = await page.evaluate(inkNow, i);
        if (!clip) continue;
        if (JSON.stringify(w) !== JSON.stringify(still) && tries++ < 5) continue;
        const id = b => `${b.t}|${b.color}|${b.op}|${Math.round(b.x)}`, fresh = w.boxes.filter(b => !read.has(id(b))); for (const b of fresh) { read.add(id(b)); texts.add(b.t); }
        if (fresh.length) m.contrast.push(...await contrast(blank, png, fresh.map(b => ({ ...b, x: b.x - clip.x, y: b.y - clip.y })), scale));
        if (SHOTS && !i) await page.screenshot({ path: `${shot}.png` });
        more = w.more && i < 5 && !(await page.evaluate(() => document.getElementById('hand-pop').innerText)).split('\n').map(x => x.trim()).filter(Boolean).every(x => texts.has(x)); i++; tries = 0;
      }
      return [...out, ...m.contrast.filter(c => c.ratio < 4.5).map(c => `contrast ${c.ratio}: ${c.t.slice(0, 60)}`)].map(x => `${label}: ${x}`);
    };
    const states = Object.keys(STATES).filter(x => !ONLY || ONLY.includes(x)), left = [];
    for (const state of states) { const all = await look(state); left.push(...all.filter(x => LEFT.some(r => r.test(x)))); found.push(...all.filter(x => !LEFT.some(r => r.test(x)))); }
    await page.evaluate(wanted, WANTED);
    for (const state of ['odds', 'demo'].filter(x => states.includes(x))) found.push(...await look(state, `${state}-wanted`));
    // beside the open side panel the card is narrower: its rows stand on two lines, as on a phone
    await page.evaluate(wanted, '');
    if (!phone && !ONLY) {
      await page.locator('[data-tab="holding"]:visible').first().click(); await page.waitForFunction(() => document.body.dataset.drawer === 'open');
      for (const state of ['odds', 'contest', 'defend', 'demo', 'settling']) { const all = await look(state, `${state}-drawer`); left.push(...all.filter(x => LEFT.some(r => r.test(x)))); found.push(...all.filter(x => !LEFT.some(r => r.test(x)))); }
      await page.evaluate(wanted, WANTED); found.push(...await look('odds', 'odds-drawer-wanted'));
    }
    for (const x of left) t.diagnostic(`left to a stylesheet: ${x}`);
    // a row pressed opens the order (which holds the seal: nothing is sent)
    // (it does in a conquest season only: layout 2, version 3; the fixture's own has layout 1, and the press did nothing there)
    await page.evaluate(put, 'one'); await page.evaluate(async () => { (await import('/frontier/fstate.mjs')).FS.season.layoutVersion = 2; });
    const row = page.locator('#hand-pop .kh-row').first(); await (phone ? row.tap() : row.click());
    await until(page, async () => !!(await import('/frontier/fstate.mjs')).FS.compose, null, { timeout: 8_000 });
    if (SHOTS) await writeFile(`${SHOTS}/${name}-${lang}.json`, JSON.stringify({ found, left, log }, null, 1));
    assert.deepEqual([...new Set(found)], []);
    assert.deepEqual(errors, []);
    assert.deepEqual(posts, []);
    await NK.assertKeyless(ctx, assert);
  } finally { await ctx.close(); }
}); });
