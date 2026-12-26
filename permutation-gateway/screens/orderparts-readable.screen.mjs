// The shared order pieces are readable (p3-orderparts-phone-readability, 2026-12-25): what hud/orderparts.mjs writes (a cost
// as marks, what is short, what a unit is good at, why an order cannot be given, how long a thing takes, when an exploration
// answers), wherever a player meets it: the hand's bar and cards (hud/hand.mjs), the village drawer (screens/holding.mjs) and
// the list of the turn's orders (hud/turnlist.mjs). The real game page on the fixture server (server.mjs: a FIXTURE herald,
// no chain; ws07/nokey-page.mjs: no key), at 390 x 844 and 1440 x 900, in both languages, by the clock and in turns.
// Every state is put in the page's own store. A reason the fixture cannot reach is written, by whyText itself, in the place
// the page has for it. Only the pieces are judged here; the bar and the drawer have checks of their own. Muted; nothing is sent.
//   PORT=<port> (default: any free one)   SHOTS=<directory>   ONLY=<a pattern of states>   PAGE_DIR=<another web/frontier to serve hud/*.mjs from>
import { describe, test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { chromium } from 'playwright-core';
import { startServer } from './server.mjs';
import * as NK from './ws07/nokey-page.mjs';
import { still } from './until.mjs';
import { muted } from '../../scripts/browser/muted.mjs';

const { SHOTS = null, PAGE_DIR = null, ONLY = '' } = process.env;
let srv, browser, port, clockSource;
before(async () => {
  clockSource = (await readFile(new URL('../../permutation-server/web/frontier/clock.mjs', import.meta.url), 'utf8')).replace('export const turnTermsOn = () => {', '$& if (globalThis.__terms) return globalThis.__terms.on;').replace('export function warTurnsLeft() {', '$& if (globalThis.__terms) return globalThis.__terms.left;');
  assert.equal(clockSource.split('globalThis.__terms.').length, 3);
  srv = await startServer({ port: Number(process.env.PORT ?? 0), keyless: true }); srv.stage('holding'); port = Number(new URL(srv.url).port);
  browser = await chromium.launch(muted(NK.launchOptions(port))); if (SHOTS) await mkdir(SHOTS, { recursive: true });
});
after(async () => { await browser?.close(); await srv?.close(); });

function quiet() {
  try { localStorage.setItem('ps-ffx:v1', JSON.stringify({ v: 1, muted: true })); localStorage.setItem('wylls-bgm:v1', JSON.stringify({ v: 1, on: false })); localStorage.setItem('wylls-bell:v1', JSON.stringify({ v: 1, on: false })); } catch { /* none */ }
  for (const C of [globalThis.AudioContext, globalThis.webkitAudioContext].filter(Boolean)) C.prototype.resume = () => Promise.resolve();
}

/** state → what must be on the screen in it. `why:<place>:<code>`: that reason in that place. */
const WHY = {
  muster: ['NotFinal', 'NoReserve'], harvest: ['NotFinal'], march: ['Forming', 'Resting', 'Stamina', 'MarchSlots', 'HostInTransit'], explore: ['Forming', 'Resting', 'Stamina', 'NoTargets', 'Explored', 'HostInTransit'], dissolve: ['Forming', 'HostInTransit'],
  fan: ['WallsBusy', 'AboveWalls', 'NotFinal'],   // ('Insufficient': the state build-poor, in the real costs)
  card: ['Promoting', 'TopTier', 'QueueFull', 'QueueFullWar', 'Insufficient', 'Stamina', 'NoTargets', 'Explored', 'HostInTransit', 'AtHome', 'OnlyOne'], drawer: ['QueueFull', 'QueueFullWar', 'Insufficient'],
};
const STATES = {
  bar: '.hand-build', 'bar-busy': '.hand-build.tone-warn', 'bar-poor': '.hand-train',
  build: '.fan-tok', 'build-busy': '.pop-queue', 'build-poor': '.fan-why', 'build-rich': '.fan-tok',
  ...Object.fromEntries([0, 1, 2, 3, 4, 5, 6].map(u => [`train-${u}`, `.unit-tok[data-unit="${u}"][aria-pressed="true"]`])), 'train-poor': '.pop-why', 'train-most': '.pop-total',
  promote: '.pop-total', 'promote-poor': '.pop-why', explore: '.pop-rule',
  drawer: '.unit-good', 'drawer-poor': '.br-short', 'drawer-busy': '.queue', 'drawer-most': '.training-cost .cost', orders: '.tl-row',
};
/** What is left on main: it can only be mended in a stylesheet or in hud/hand.mjs, closed to this change (reports/p3-orderparts-phone-readability-1225.md). Allowed as the page is; it must be gone under the rules below. */
const LEFT = [/: contrast 4\.\d: (unit-tok-cost|num): /, /^(bar|build)-busy: (cut|out of its hand-btn[^:]*): この戦争では終わりません$/, /^build-busy: (out of its (fan-tok|hand-pop)|words over words|under )/, /^why:fan:(WallsBusy|AboveWalls): (under fan-tok|words over words)/];
const HAND_OWN = /^explore: broken: 必ず in /;   // (hud/hand.mjs's own sentence: PR #965)
const WANTED = `.hand-pop[data-mode="fan"] .fan-tok { translate: -50% -64px; }
.fan-time { white-space: normal; }
.fan-tok { min-width: 0; }
.hand-pop[data-mode="fan"] .pop-queue { flex-direction: column; gap: 2px; }
.hand-pop[data-mode="fan"] .pop-queue:has(li:nth-child(2)) + .fan-full { top: calc(var(--ay) + 194px); }
.hand-pop[data-mode="fan"] .pop-queue:has(li:nth-child(3)) + .fan-full { top: calc(var(--ay) + 214px); }
.hand-fig .num { white-space: normal; }
.hand-btn[aria-pressed="true"]:not([class*="tone-"]) .hand-fig, .unit-tok[aria-pressed="true"] .unit-tok-cost { color: var(--hud-ink); }`;
const wanted = on => { const t = globalThis.__wanted ??= new CSSStyleSheet(); t.replaceSync(on || ''); if (!document.adoptedStyleSheets.includes(t)) document.adoptedStyleSheets = [...document.adoptedStyleSheets, t]; };
/** Put one state in the page's store, in the shapes the controller writes, and draw it. */
async function put({ state, turns }) {
  const { FS, activeHolding, invalidate } = await import('/frontier/fstate.mjs');
  globalThis.__terms = { on: turns, left: turns && /busy/.test(state) ? 3 : null };
  const keep = globalThis.__keep ??= { holdings: FS.holdings, provinces: new Map(FS.provinces), orders: FS.orders };
  Object.assign(FS, { holdings: keep.holdings, provinces: new Map(keep.provinces), orders: keep.orders, explore: null, trainingDraft: null });
  const h0 = activeHolding(FS), now = Math.floor(FS.chain.now()), none = h0.queue[1], big = v => (typeof h0.stores[0].value === 'bigint' ? BigInt(v) : v);
  const hold = o => { FS.holdings = keep.holdings.map(x => (x === h0 ? { ...x, ...o } : x)); };
  const job = (kind, mins) => ({ ...h0.queue[0], kind, doneAt: (typeof h0.queue[0].doneAt === 'bigint' ? BigInt : Number)(now + mins * 60) });
  if (/busy/.test(state)) hold({ queue: [job(1, 119), job(2, 1500), job(3, 1700), none] });
  if (/poor/.test(state)) hold({ stores: h0.stores.map(s => ({ ...s, value: big(1_000), rate: big(0) })), queue: [none, none, none, none] });
  if (/most|rich/.test(state)) hold({ stores: h0.stores.map(s => ({ ...s, value: big(987_654_000), cap: big(999_999_000) })), queue: [none, none, none, none], ...(state === 'build-rich' ? { tier: 3 } : {}) });
  const at = state.split('-')[0], entries = FS.provinces.get(`${h0.p},${h0.q}`).province.entries, scout = entries.find(e => e.unit === 6 && e.state === 1), stand = entries.find(e => e.unit === 0 && e.state === 1);
  if (at === 'host' || at === 'explore') { const r = at === 'host' ? (state === 'host-explore' ? scout : stand) : scout; FS.selected = { p: h0.p, q: h0.q, idx: r.tile }; FS.hand = { host: String(r.id), pop: at === 'explore' ? 'explore' : null }; }
  else if (at === 'drawer') { FS.selected = null; FS.hand = null; if (state === 'drawer-most') FS.trainingDraft = { ...(FS.trainingDraft ?? {}), unit: 5, n: 30_000 }; FS.tab = 'holding'; }
  else if (at === 'closed') { FS.selected = null; FS.hand = null; }
  else if (at === 'orders') FS.orders = [
    { kind: 'build', item: 0, doneAt: now + 1500 * 60, turn: FS.nowBell }, { kind: 'promote', to: 1, doneAt: now + 1700 * 60, turn: FS.nowBell }, { kind: 'explore', tiles: [1, 2], resultTurn: FS.nowBell + 2, turn: FS.nowBell }, { kind: 'explore', tiles: [1], turn: FS.nowBell }].map((o, i) => ({ id: `t${i}`, ...o }));
  else { const u = Number(state.split('-')[1]); FS.selected = { p: h0.p, q: h0.q, idx: h0.tile }; FS.hand = { pop: at === 'bar' ? null : at, ...(state === 'train-most' ? { unit: 5, n: 29_900 } : Number.isInteger(u) ? { unit: u } : {}) }; }
  invalidate('panel', 'map');
  await new Promise(ok => requestAnimationFrame(() => requestAnimationFrame(ok))); await new Promise(ok => setTimeout(ok, 120));
  if (at === 'drawer') for (const d of document.querySelectorAll('#panel-body details')) d.open = true;
  await new Promise(ok => requestAnimationFrame(ok));
}
/** What is wrong with the pieces as drawn, `say` first written in `place` (in one go with the measuring: the page may draw over it later). */
async function measure({ min, place, code, only }) {
  const OP = await import('/frontier/hud/orderparts.mjs'), out = [], broken = [], one = s => String(s).replaceAll('\u2060', '').replaceAll('\u00a0', ' ').replace(/\s+/g, ' ').trim().slice(0, 70);
  if (place) {
    const X = { Resting: { turn: 1234 }, Stamina: { stamina: 3, need: 74, turn: 1234 }, QueueFull: { tier: 3, freeIn: 86_000 }, QueueFullWar: { tier: 3, freeIn: 9e6 }, Insufficient: { short: [0, 1, 2, 3, 4].map(r => ({ r, need: 29_999 })) }, AboveWalls: { walls: true } };
    const words = code === 'QueueFullWar' ? (() => { globalThis.__terms = { on: true, left: 3 }; const t = OP.whyText('QueueFull', X.QueueFullWar); globalThis.__terms = { on: false, left: null }; return t; })() : OP.whyText(code === 'AboveWalls' ? 'AboveCap' : code, X[code] ?? {});
    if (place === 'fan') for (const k of document.querySelectorAll(/Walls/.test(code) ? '#hand-pop .fan-tok:last-child' : '#hand-pop .fan-tok')) { k.querySelector('.fan-why')?.remove(); const w = document.createElement('span'); w.className = 'fan-why'; w.innerHTML = String((await import('/util.mjs')).html`${await import('/lang/ja-lines.mjs').then(m => m.wholeSpans(words), () => words)}`);   // (as hud/hand.mjs draws it; a page without that list draws the words as they are)
      k.append(w); k.classList.add('off'); k.setAttribute('aria-disabled', 'true'); }
    else if (place === 'card') { document.querySelector('#hand-pop .pop-why').textContent = words; }
    else if (place === 'drawer') { let p = document.querySelector('#hp-build > .blocked'); if (!p) { p = document.createElement('p'); p.className = 'blocked'; document.querySelector('#hp-build').append(p); } p.textContent = words; }
    else {   // (a bar's button: the page's own renderer with the reason on it)
      const H = await import('/frontier/hud/hand.mjs'), { FS } = await import('/frontier/fstate.mjs'), { setHtml } = await import('/util.mjs'), m = H.handModel(FS), b = m.buttons.find(x => x.id === place);
      if (!b) return { out: [`no button ${place}`], broken, n: 0, text: '' };
      b.why = words; delete b.said; setHtml(document.getElementById('hand'), H.renderHand(m));
    }
  }
  const PIECE = '.cost, .cost-i, .unit-tok-good, .unit-tok-str, .unit-tok-cost, .unit-good, .unit-cost, .hand-why, .hand-fig, .fan-why, .fan-time, .fan-cost, .pop-why, .pop-rule, .pop-total, .pop-queue li, .br-meta, .br-short, .br-plot-queue, .training-cost, #hp-build .blocked, #hp-train .blocked, .queue-t, .tl-text';
  const shown = e => e.getClientRects().length && e.checkVisibility({ visibilityProperty: true, opacityProperty: true }) && !e.closest('.visually-hidden, [hidden]');
  const roots = [...document.querySelectorAll(only ?? '#hand, #hand-pop, #panel-body')].filter(e => shown(e) && (e.id !== 'panel-body' || e.querySelector('#hp-build')));
  const all = roots.flatMap(r => [...r.querySelectorAll(PIECE)]).filter(shown), top = all.filter(e => !all.some(o => o !== e && o.contains(e)));
  const nodes = []; for (const r of roots) { const w = document.createTreeWalker(r, NodeFilter.SHOW_TEXT); for (let n; (n = w.nextNode());) if (n.data.trim() && shown(n.parentElement)) nodes.push(n); }
  const rects = (n, a, b) => { const g = document.createRange(); if (a === undefined) g.selectNodeContents(n); else { g.setStart(n, a); g.setEnd(n, b); } return [...g.getClientRects()].filter(r => r.width > 1); };
  const mine = nodes.filter(n => top.some(e => e.contains(n))), lines = nodes.flatMap(n => rects(n).map(r => [r, n]));
  // (one text drawn in pieces, the words held by a span (lang/ja-lines.mjs wholeSpans) among them, is read as one: a word may stand across two pieces)
  const runs = []; for (const n of nodes) { const own = n.parentElement.matches('span.nowrap') ? n.parentElement.parentElement : n.parentElement, last = runs.at(-1); if (last?.own === own) { last.nodes.push(n); last.data += n.data; } else runs.push({ own, nodes: [n], data: n.data }); }
  const inRun = (u, a, b) => { const g = document.createRange(), to = (i, end) => { for (const n of u.nodes) { if (i < n.data.length || (end && i === n.data.length)) return [n, i]; i -= n.data.length; } }; g.setStart(...to(a, false)); g.setEnd(...to(b, true)); return [...g.getClientRects()].filter(r => r.width > 1); };
  if (document.documentElement.scrollWidth > innerWidth) out.push('the page is wider than the screen');
  for (const e of top) {
    for (let p = e; p && !roots.includes(p.parentElement); p = p.parentElement) { const s = getComputedStyle(p); if ((/hidden|clip/.test(s.overflowX) && p.scrollWidth > p.clientWidth + 1) || (/hidden|clip/.test(s.overflowY) && p.scrollHeight > p.clientHeight + 2)) { out.push(`cut by ${p.className}: ${one(e.textContent)}`); break; } }
    if (e.matches('.hand-fig') && [...e.querySelectorAll('.num')].some(n => n.scrollWidth > n.clientWidth + 1 && getComputedStyle(n).overflowX === 'hidden')) out.push(`cut: ${one(e.textContent)}`);
    const box = e.closest('button, li, .vform, .vcard, .pop-foot, .hand-pop, .dial-pop') ?? e.parentElement, B = box.getBoundingClientRect(), fan = box.matches('.hand-pop[data-mode="fan"]');
    // (1.5 px: the blank half of a closing 「）」 may stand over the edge)
    for (const n of mine.filter(x => e.contains(x))) for (const r of rects(n)) if (r.left < Math.max(0, fan ? 0 : B.left) - 1.5 || r.right > Math.min(innerWidth, fan ? innerWidth : B.right) + 1.5 || (box.matches('button') && (r.top < B.top - 1 || r.bottom > B.bottom + 1))) out.push(`out of its ${box.className || box.tagName}: ${one(n.data)}`);
  }
  // (a card's foot is stuck over what scrolls under it: words are compared inside it, or outside it)
  for (const n of mine) for (const a of rects(n)) for (const [b, m] of lines) if (n !== m && roots.find(r => r.contains(n)) === roots.find(r => r.contains(m)) && !n.parentElement.closest('.pop-foot') === !m.parentElement.closest('.pop-foot') && Math.min(a.right, b.right) - Math.max(a.left, b.left) > 1 && Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 5) out.push(`words over words: ${one(n.data)} / ${one(m.data)}`);
  // a cost's mark and its amount stand together, on one line
  for (const c of all.filter(e => e.matches('.cost-i'))) { const i = c.querySelector('.ic, svg, img')?.getBoundingClientRect(), t = c.querySelector('.num').getBoundingClientRect(); if (!i || i.width < 12 || i.right > t.left + 4 || Math.abs((i.top + i.bottom) / 2 - (t.top + t.bottom) / 2) > 6) out.push(`a mark away from its amount: ${one(c.textContent)}`); }
  for (const e of top) { const k = e.closest('button'); if (k) { const r = k.getBoundingClientRect(); if (r.width < min - .5 || r.height < min - .5) out.push(`a key of ${r.width | 0} x ${r.height | 0}: ${one(k.textContent)}`); } }
  const seg = new Intl.Segmenter(document.documentElement.lang, { granularity: 'word' });
  // (a number and its unit or mark too: 「1.5 | 倍」, 「× | 1.5」 read as two things)
  const units = /[\d.,:/]+\s?(?:ターン|時間|分|日|倍|つ|人|回)|×[\d.]+/g;
  // (「調べて | いない」 is a good break: the segmenter's own piece 「てい」 lies over it)
  // (the words are found in the text without its joiners, U+2060, and measured where they stand in the drawn one)
  for (const n of runs.filter(u => u.nodes.some(x => mine.includes(x)))) { const at = [...n.data].flatMap((c, i) => (c === '\u2060' ? [] : [i])), text = n.data.replaceAll('\u2060', '').replaceAll('\u00a0', ' '), whole = [...[...seg.segment(text)].filter(s => s.isWordLike && s.segment.length > 1 && s.segment !== 'てい').map(s => [s.index, s.segment]), ...[...text.matchAll(units)].map(m => [m.index, m[0]])]; for (const [i, w] of whole) if (new Set(inRun(n, at[i], at[i + w.length - 1] + 1).map(r => Math.round(r.top / 6))).size > 1) broken.push(`${w} in ${one(text)}`); }
  // contrast: the colour of the words over what is painted behind them (translucent layers composited, a gradient by its nearer stop)
  const rgba = s => { const m = /rgba?\(([^)]+)\)/.exec(s); if (!m) return null; const [r, g, b, a = 1] = m[1].split(/[ ,/]+/).filter(Boolean).map(Number); return [r, g, b, a]; };
  const lum = c => { const f = x => { x /= 255; return x <= .03928 ? x / 12.92 : ((x + .055) / 1.055) ** 2.4; }; return .2126 * f(c[0]) + .7152 * f(c[1]) + .0722 * f(c[2]); }, over = (t, u) => [0, 1, 2].map(i => t[i] * t[3] + u[i] * (1 - t[3]));
  for (const n of mine) {
    const e = n.parentElement, at = rects(n)[0]; if (!at) continue;
    let base = e.closest('#panel-body') ? [240, 230, 208] : [16, 34, 31], op = 1; const layers = [];
    for (let p = e; p; p = p.parentElement) {
      const st = getComputedStyle(p), b = p.getBoundingClientRect(); op *= Number(st.opacity);
      const g = [.../linear-gradient\((?:180deg, )?(rgb[^)]+\))[^,]*, (rgb[^)]+\))[^,]*\)$/.exec(st.backgroundImage) ?? []].slice(1).map(rgba);
      if (g.length === 2 && g.every(c => c[3] > .85)) { const k = Math.min(1, Math.max(0, ((at.top + at.bottom) / 2 - b.top) / b.height)); base = [0, 1, 2].map(i => g[0][i] * (1 - k) + g[1][i] * k); break; }
      const c = rgba(st.backgroundColor); if (c?.[3] > .85) { base = c; break; } if (c?.[3] > 0) layers.push(c);
    }
    for (const l of layers.reverse()) base = over(l, base);
    const c = rgba(getComputedStyle(e).color), f = over([c[0], c[1], c[2], c[3] * op], base), [x, y] = [lum(f), lum(base)].sort((p, q) => q - p), r = (x + .05) / (y + .05);
    if (r < 4.5) out.push(`contrast ${r.toFixed(1)}: ${e.className}: ${one(n.data)}`);
  }
  // each piece can be brought clear of everything else
  for (const e of top) { e.scrollIntoView({ block: 'center', inline: 'center' }); const q = rects(mine.find(n => e.contains(n)) ?? e)[0] ?? e.getBoundingClientRect(), at = document.elementFromPoint((q.left + q.right) / 2, (q.top + q.bottom) / 2); if (!e.contains(at) && !at?.contains(e) && !at?.closest('.unit-pick')?.contains(e)) out.push(`under ${at ? at.id || at.className || at.tagName : 'the edge of the screen'}: ${one(e.textContent)}`); }
  for (const r of roots) r.scrollTop = 0;
  return { out: [...new Set(out)], broken: [...new Set(broken)], n: top.length, mode: document.getElementById('hand-pop')?.dataset.mode ?? null, text: top.map(e => e.innerText).join('\n') };
}

const PARTS = { hand: 'the bar and its cards', why: 'every reason on them', drawer: 'the list of orders and the village drawer' };
describe('the shared order pieces', { concurrency: 8 }, () => { for (const [name, width, height, min] of [['phone', 390, 844, 44], ['desktop', 1440, 900, 24]]) for (const lang of ['ja', 'en']) for (const [part, turns] of [['hand', false], ['hand', true], ['why', false], ['drawer', false], ['drawer', true]]) {
  test(`${name}, ${lang}: ${PARTS[part]}, ${turns ? 'in turns' : 'by the clock'}`, { timeout: 600_000 }, async t => {
    const phone = min === 44, ctx = await browser.newContext({ viewport: { width, height }, ...(phone ? { isMobile: true, hasTouch: true, deviceScaleFactor: 2 } : {}), locale: lang === 'ja' ? 'ja-JP' : 'en-US', timezoneId: 'UTC', reducedMotion: 'reduce' });
    const tag = `${name}-${lang}-${part}-${turns ? 'turns' : 'clock'}`, found = [], left = [], log = {}, errors = [];
    try {
      await NK.prepare(ctx, srv.viewer, { lang }); await ctx.addInitScript(quiet);
      const page = await ctx.newPage(); page.on('pageerror', e => errors.push(String(e)));
      if (PAGE_DIR) await page.route(/\/frontier\/hud\/(hand|turnlist|dialcard)\.mjs/, async r => { const f = new URL(r.request().url()).pathname.split('/').pop(); const body = await readFile(`${PAGE_DIR}/hud/${f}`, 'utf8').catch(() => null); return body ? r.fulfill({ contentType: 'text/javascript', body }) : r.continue(); });
      // (the page sets the War's terms again as it draws: here they are the state's)
      await page.route(/\/frontier\/clock\.mjs/, r => r.fulfill({ contentType: 'text/javascript', body: clockSource }));
      await page.goto(`${NK.pageBase(port)}/frontier/index.html`, { timeout: 60_000 });   // (eight pages at once: more than 30 s on a busy machine)
      await page.waitForFunction(() => /\d/.test(document.getElementById('bell-chip')?.textContent ?? '') && document.body.dataset.stage !== 'loading', null, { timeout: 60_000 });
      await page.waitForTimeout(1500);
      // (while the states are looked at, the page's own next reads wait: they would draw the world's records over the state)
      await still(page);
      const look = async (label, state, sign, extra = {}) => {
        if (!new RegExp(ONLY).test(label)) return;
        let m = null;
        for (let i = 0; i < 5 && !m; i++) { await page.evaluate(put, { state, turns }); if (await page.locator(`:is(#hand, #hand-pop, #panel-body, #dial-pop) :is(${sign})`).count()) m = await page.evaluate(measure, { min, ...extra }); }
        if (!m?.n) { found.push(`${label}: not on the screen`); if (SHOTS) await page.screenshot({ path: `${SHOTS}/${tag}-${label.replaceAll(':', '-')}-MISSING.png` }); return; }
        const said = x => [...x.out, ...x.broken.map(b => `broken: ${b}`)].map(w => `${label}: ${w}`).filter(w => !HAND_OWN.test(w)), rest = said(m).filter(x => LEFT.some(l => l.test(x)));
        log[label] = m; found.push(...said(m).filter(x => !rest.includes(x))); left.push(...rest);
        if (rest.length) { await page.evaluate(wanted, WANTED); await page.evaluate(put, { state, turns }); found.push(...said(await page.evaluate(measure, { min, ...extra })).map(x => `under the wanted rules: ${x}`)); if (SHOTS) await page.screenshot({ path: `${SHOTS}/${tag}-${label.replaceAll(':', '-')}-wanted.png` }); await page.evaluate(wanted, null); await page.evaluate(put, { state, turns }); if (extra.place) await page.evaluate(measure, { min, ...extra }); }
        if (SHOTS) await page.screenshot({ path: `${SHOTS}/${tag}-${label.replaceAll(':', '-')}.png` });
      };
      const own = Object.entries(STATES);
      if (part === 'hand') for (const [s, sign] of own.filter(([k]) => !/^(drawer|orders)/.test(k))) await look(s, s, sign);
      if (part === 'why') {
        for (const p of ['muster', 'harvest']) for (const code of WHY[p]) await look(`why:${p}:${code}`, 'bar', '.hand-btn', { place: p, code });
        for (const p of ['march', 'explore', 'dissolve']) for (const code of WHY[p]) await look(`why:${p}:${code}`, p === 'explore' ? 'host-explore' : 'host', '.hand-march', { place: p, code });
        for (const code of WHY.fan) await look(`why:fan:${code}`, 'build', '.fan-tok', { place: 'fan', code });
        for (const code of WHY.card) await look(`why:card:${code}`, 'promote-poor', '.pop-why', { place: 'card', code });
      }
      if (part === 'drawer') {
        // the list of the turn's orders, by its own key on the bar
        await page.evaluate(put, { state: 'bar', turns }); await page.evaluate(put, { state: 'orders', turns });
        await page.locator('#hand [data-act="hand-turn"]').click();
        await look('orders', 'orders', STATES.orders, { only: '#dial-pop' });
        await page.keyboard.press('Escape'); await page.evaluate(put, { state: 'closed', turns });
        await page.locator('[data-tab="holding"]:visible').first().click(); await page.locator('#holding-title').waitFor({ state: 'attached', timeout: 20_000 });
        if (phone) { for (let i = 0; i < 3 && (await page.locator('#panel').getAttribute('data-sheet')) !== 'full'; i++) await page.locator('[data-sheet-handle]').click(); await page.waitForTimeout(400); }
        for (const [s, sign] of own.filter(([k]) => k.startsWith('drawer'))) await look(s, s, sign);
        if (!turns) for (const code of WHY.drawer) await look(`why:drawer:${code}`, 'drawer', '#hp-build', { place: 'drawer', code });
      }
      if (SHOTS) await writeFile(`${SHOTS}/${tag}.json`, JSON.stringify({ found, left, log }, null, 1));
      for (const [k, m] of Object.entries(log)) assert.doesNotMatch(m.text, /ウォレット|接続|サインアップ|登録|wallet|connect|sign.?up/i, k);
      for (const x of left) t.diagnostic(`left to a stylesheet: ${x}`);
      assert.deepEqual(found, []);
      assert.deepEqual(errors, []);
      await NK.assertKeyless(ctx, assert);
    } finally { await ctx.close(); }
  });
} });
