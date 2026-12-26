// The rulebook's numbers are readable (p3-rulebook-phone-readability, 2026-12-25). hud/rulebook.mjs draws nothing: it
// gives the numbers of the village's orders, and the player reads them in the village drawer (screens/holding.mjs) and in
// the build and promotion cards of the hand (hud/hand.mjs); its training card has a check of its own. Here the village is put at the ends of every table
// of the rulebook — each tier, the first, 12th, 64th and 65th copy, walls none, almost full and full, empty and full
// stores, a free and a full queue —, on the real game page over the fixture server (server.mjs: a FIXTURE herald, no
// chain; ws07/nokey-page.mjs: no key), and the figures are looked for on the screen as the player sees them: whole, in
// their box, clear of other words, 4.5 : 1 against what is behind them, on keys of 44 px on a phone. In both languages, at
// 390 x 844 and 1440 x 900, with times in hours and in the War's turns. Muted; nothing is signed or sent.
// KNOWN, NOT FIXED HERE: on a desktop the build list's words run out of their tokens and under each other (LEFT). The
// rules that mend it belong in frontier.css (WANTED); this check puts them on and sees every one of those faults go.
//   PORT=<port> (default: any free one)   SHOTS=<directory>   ONLY=<state,state>   VIEW=<desktop size, 1280x720: the list as a card>
import { describe, test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import { chromium } from 'playwright-core';
import { startServer } from './server.mjs';
import * as NK from './ws07/nokey-page.mjs';
import { noLines } from './until.mjs';
import { muted } from '../../scripts/browser/muted.mjs';

const SHOTS = process.env.SHOTS ?? null, ONLY = process.env.ONLY?.split(',') ?? null;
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

/** state → the village in it: its tier, how many copies of each building stand, its walls, stores (whole units, or 'cap') and queue. */
const STATES = {
  first: { tier: 0, copies: 0, walls: 0, stores: 2_000, intro: true },
  hamlet: { tier: 0, copies: 1, walls: 100, stores: 0 },
  town: { tier: 1, copies: 11, walls: 1_100, stores: 6_000, queue: 1 },
  'town-poor': { tier: 1, copies: 11, walls: 1_100, stores: 0 },
  full: { tier: 1, copies: 11, walls: 1_100, stores: 6_000, queue: 3 },
  city: { tier: 2, copies: 63, walls: 1_100, stores: 15_000 },
  'city-poor': { tier: 2, copies: 63, walls: 1_200, stores: 0 },
  promoting: { tier: 2, copies: 3, walls: 0, stores: 15_000, queue: 1, promoting: true },
  top: { tier: 3, copies: 64, walls: 1_200, stores: 40_000 },
  s1: { tier: 2, copies: 63, walls: 1_100, stores: 0, s1: true },
};
const PLACES = ['drawer', 'build', 'promote'];
const LEFT = /^build-[\w-]+: (covered by|out of its BUTTON:|words over words:|broken: 石材 in 足りない)/;
const DESK = (process.env.VIEW ?? '1440x900').split('x').map(Number);

/** The rules the build list wants of a stylesheet this change may not touch (reports/p3-rulebook-phone-readability-1225.md). */
const WANTED = `@media (min-width: 760px) {
  .fan-tok { grid-template-columns: minmax(0, 1fr); }
  .fan-name, .fan-yield { white-space: normal; }
  .fan-nth { display: inline-block; }
  .fan-cost .cost { justify-content: center; gap: 0 5px; }
  :lang(ja) .fan-why { word-break: auto-phrase; }
  .hand-pop[data-mode="fan"] .fan-tok.short .fan-why { display: none; }
  .hand-pop[data-mode="fan"] .pop-queue { box-sizing: border-box; width: max-content; max-width: 396px; flex-wrap: wrap; justify-content: center; }
  .hand-pop[data-mode="fan"]:has(.pop-queue li:nth-child(3)) .fan-full { top: calc(var(--ay) + 194px); }
}`;
/** Put the rules on or off; the leader's words and the notices about a village that grew, which jumping from state to state calls up, are always away. */
function dress(css) { const t = globalThis.__dress ??= new CSSStyleSheet(); t.replaceSync(`#mile-banner, #feed { display: none !important; }\n${css}`); document.adoptedStyleSheets = [t]; }

/** Put the village in one state and open one place; answers the figures the rulebook gives for it, by what they are. */
async function put([o, place, war]) {
  const { FS, activeHolding, invalidate } = await import('/frontier/fstate.mjs'), RB = await import('/frontier/hud/rulebook.mjs'), clock = await import('/frontier/clock.mjs');
  const { baseProduction, BUILD_ITEMS } = await import('/frontier/fland.mjs'), { RESOURCE_ORDER } = await import('/frontier/resources.mjs'), { fmtNum } = await import('/lang.mjs'), { setS1 } = await import('/frontier/fs1.mjs');
  const { holdingModel } = await import('/frontier/screens/holding.mjs');
  const keep = globalThis.__keep ??= { holdings: FS.holdings, season: FS.season };
  // (the page reads its records and the season again on its own time: what it reads then does not replace the state)
  const mine = globalThis.__mine ??= { ...keep };
  for (const k of Object.keys(mine)) Object.defineProperty(FS, k, { configurable: true, enumerable: true, get: () => mine[k], set: () => {} });
  const hold = v => { mine.holdings = v; };
  hold(keep.holdings); mine.season = o.s1 ? { ...keep.season, programVersion: 4 } : keep.season; setS1(FS.season);
  clock.setTurnTerms(() => war);
  const h = activeHolding(FS), now = Math.floor(FS.chain.now()), production = [...baseProduction(o.tier)].map(BigInt);
  for (const b of BUILD_ITEMS) if (b.perHour > 0) production[RESOURCE_ORDER.indexOf(b.resource)] += BigInt(b.perHour * 1000 * o.copies);
  const none = { ...h.queue[0], kind: 0, doneAt: 0n }, job = i => ({ ...h.queue[0], kind: o.promoting ? 3 : 4, delta: 0, doneAt: BigInt(now + 90 * 60 * (i + 1) + 40) });
  hold(keep.holdings.map(x => (x !== h ? x : { ...x, tier: o.tier, flags: (Number(x.flags ?? 0) & ~2) | (o.intro ? 2 : 0), production, walls: o.walls, settledAt: BigInt(now),
    stores: x.stores.map(s => ({ ...s, value: BigInt(o.stores) * 1000n, cap: BigInt(RB.STORE_CAP[o.tier]) * 1000n, rate: 0n })), queue: [0, 1, 2, 3].map(i => (i < (o.queue ?? 0) ? job(i) : none)) })));
  FS.selected = { p: h.p, q: h.q, idx: h.tile };
  // (the arc over the village is laid out when the card opens: it is opened anew in every state)
  if (place === 'build') { FS.hand = { pop: null }; FS.tab = 'map'; invalidate('panel'); await new Promise(ok => requestAnimationFrame(() => requestAnimationFrame(ok))); }
  FS.hand = place === 'drawer' ? { pop: null } : FS.hand?.pop === place ? FS.hand : { pop: place };
  FS.tab = place === 'drawer' ? 'holding' : 'map'; invalidate('panel');
  const frame = () => new Promise(ok => requestAnimationFrame(() => requestAnimationFrame(ok)));
  await frame();
  if (place === 'drawer') { for (const d of document.querySelectorAll('#panel-body details')) d.open = true; await frame(); } else await new Promise(ok => setTimeout(ok, 350));
  const m = holdingModel(FS), costs = c => c.filter(x => x > 0).map(x => fmtNum(x)), want = [];
  if (place === 'drawer' || place === 'build') for (const x of m.offers) want.push([`item ${x.item}`, costs(x.cost)]);
  if ((place === 'drawer' || place === 'promote') && m.promotion && !m.promotion.running) want.push(['promotion', [...costs(m.promotion.cost), fmtNum(m.promotion.gives.cap[1])]]);
  if (place === 'drawer') for (let u = 0; u < 7; u++) want.push([`unit ${u}`, costs(RB.trainCost(u, 100, m.programVersion, m.techs))]);
  return { want, copies: m.offers.map(x => x.n), mode: document.getElementById('hand-pop')?.dataset.mode ?? null };
}
/** What is wrong with the place as drawn. */
function measure([place, min, want]) {
  const say = s => String(s).replace(/\s+/g, ' ').trim().slice(0, 60), out = [];
  const roots = (place === 'drawer' ? ['#hp-build', '#hp-train'] : ['#hand-pop']).map(q => document.querySelector(q)).filter(e => e && !e.hidden && e.getClientRects().length);
  if (!roots.length) return { out: ['NOT ON THE SCREEN'], broken: [], text: '' };
  const fan = roots[0].dataset.mode === 'fan', box = place === 'drawer' ? document.getElementById('panel-body') : roots[0], B = fan ? { left: 0, right: innerWidth } : box.getBoundingClientRect();
  const all = q => roots.flatMap(r => [...r.querySelectorAll(q)]).filter(e => e.getClientRects().length && e.checkVisibility({ visibilityProperty: true }) && !e.closest('.visually-hidden'));
  const nodes = []; for (const r of roots) { const w = document.createTreeWalker(r, NodeFilter.SHOW_TEXT); for (let n; (n = w.nextNode());) if (n.data.trim() && n.parentElement.getClientRects().length && n.parentElement.checkVisibility() && !n.parentElement.closest('.visually-hidden')) nodes.push(n); }
  const rects = (n, a, b) => { const g = document.createRange(); if (a === undefined) g.selectNodeContents(n); else { g.setStart(n, a); g.setEnd(n, b); } return [...g.getClientRects()].filter(r => r.width > 1); };
  if (document.documentElement.scrollWidth > innerWidth) out.push('the page is wider than the screen');
  if (!fan && box.scrollWidth > box.clientWidth + 1) out.push(`scrolls sideways: ${box.scrollWidth} > ${box.clientWidth}`);
  // the rulebook's figures stand in the place, each whole and on one line
  const rowOf = k => { const [t, i] = k.split(' '); return t === 'promotion' ? (place === 'drawer' ? '.promo-row' : '#hand-pop') : t === 'unit' ? `#hp-train .unit-pick:has(input[value="${i}"])` : place === 'drawer' ? `.build-row:has([data-item="${i}"])` : `.fan-tok[data-item="${i}"]`; };
  for (const [k, figures] of want) { const e = document.querySelector(`${place === 'drawer' ? '#panel ' : ''}${rowOf(k)}`); for (const f of figures) if (!e?.innerText.includes(f)) out.push(`${k}: ${f} is not there`); }
  for (const n of nodes) for (const f of n.data.matchAll(/\d[\d,.]*\d/g)) if (new Set(rects(n, f.index, f.index + f[0].length).map(r => Math.round(r.top / 6))).size > 1) out.push(`a figure on two lines: ${say(n.data)}`);
  const words = nodes.flatMap(n => rects(n).map(r => [r, n]));
  for (const [r, n] of words) {
    if (r.left < B.left - .5 || r.right > B.right + .5) out.push(`out of the place: ${say(n.data)}`);
    const e = n.parentElement.closest('button, .unit-pick, .build-row'), b = e?.getBoundingClientRect(); if (b && (r.left < b.left - .5 || r.right > b.right + .5 || r.top < b.top - 1 || r.bottom > b.bottom + 1)) out.push(`out of its ${e.tagName}: ${say(n.data)}`);
  }
  const foot = n => !!n.parentElement.closest('.pop-foot');
  words.forEach(([a, n], i) => { for (const [b, m] of words.slice(i + 1)) if (n !== m && foot(n) === foot(m) && Math.min(a.right, b.right) - Math.max(a.left, b.left) > 1 && Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 5) out.push(`words over words: ${say(n.data)} / ${say(m.data)}`); });
  // on the arc over the village nothing scrolls: every word must stand clear of the other tokens as it is
  if (fan) for (const [r, n] of words) for (const x of [r.left + 2, (r.left + r.right) / 2, r.right - 2]) { const at = document.elementFromPoint(x, (r.top + r.bottom) / 2), mine = n.parentElement.closest('button, li, .pop-head, .pop-line'); if (at && !mine.contains(at) && !at.contains(mine)) { out.push(`covered by ${say(at.closest('.fan-tok')?.querySelector('.fan-name')?.textContent ?? (at.id || at.className))}: ${say(n.data)}`); break; } }
  // a coin or an hourglass is not parted from its figure
  for (const c of all('.cost-i')) { const i = c.querySelector('.ic')?.getBoundingClientRect(), n = c.querySelector('.num').getBoundingClientRect(); if (i && (n.top >= i.bottom || i.top >= n.bottom)) out.push(`a mark parted from its figure: ${say(c.textContent)}`); }
  for (const e of all('*')) if (e.clientWidth && e.textContent.trim() && e.scrollWidth > e.clientWidth + 1 && /hidden|clip/.test(getComputedStyle(e).overflowX)) out.push(`cut: ${e.className}: ${say(e.textContent)}`);
  const keys = all('button, summary, input:not([type="radio"]), .unit-pick');
  for (const k of keys) { const r = k.getBoundingClientRect(); if (r.width < min - .5 || r.height < min - .5) out.push(`a key of ${Math.round(r.width)} x ${Math.round(r.height)}: ${say(k.getAttribute('aria-label') || k.textContent)}`); }
  // (the browser's own phrase rule reads the scout's 「戦いません。となりの…」 as 「と|なりの」: known, as in holding-readable.screen.mjs)
  const broken = [], seg = new Intl.Segmenter(document.documentElement.lang, { granularity: 'word' });
  for (const n of nodes) for (const s of seg.segment(n.data)) if (s.isWordLike && s.segment.length > 1 && !(s.segment === 'となり' && n.data.startsWith('戦いません。')) && new Set(rects(n, s.index, s.index + s.segment.length).map(r => Math.round(r.top / 6))).size > 1) broken.push(`${s.segment} in ${say(n.data)}`);
  // contrast: the words over what is painted behind them (translucent layers put together; a gradient of two stops at the words' height)
  const rgba = s => { const m = /rgba?\(([^)]+)\)/.exec(s); if (!m) return null; const [r, g, b, a = 1] = m[1].split(/[ ,/]+/).filter(Boolean).map(Number); return [r, g, b, a]; };
  const lum = c => { const f = x => { x /= 255; return x <= .03928 ? x / 12.92 : ((x + .055) / 1.055) ** 2.4; }; return .2126 * f(c[0]) + .7152 * f(c[1]) + .0722 * f(c[2]); }, over = (t, u) => [0, 1, 2].map(i => t[i] * t[3] + u[i] * (1 - t[3]));
  let least = 99;
  for (const n of nodes) {
    const e = n.parentElement, at = rects(n)[0]; if (!at || e.closest('[aria-disabled="true"], [disabled]')) continue;   // (WCAG 1.4.3: a control that cannot be pressed is exempt)
    let base = place === 'drawer' ? [243, 230, 200] : [16, 34, 31], op = 1; const layers = [];
    for (let p = e; p; p = p.parentElement) {
      const st = getComputedStyle(p), b = p.getBoundingClientRect(); op *= Number(st.opacity);
      const g = [.../linear-gradient\((?:180deg, )?(rgb[^)]+\))[^,]*, (rgb[^)]+\))[^,]*\)$/.exec(st.backgroundImage) ?? []].slice(1).map(rgba);
      if (g.length === 2 && g.every(c => c[3] > .85)) { const k = Math.min(1, Math.max(0, ((at.top + at.bottom) / 2 - b.top) / b.height)); base = [0, 1, 2].map(i => g[0][i] * (1 - k) + g[1][i] * k); break; }
      const c = rgba(st.backgroundColor); if (c?.[3] > .85) { base = c; break; } if (c?.[3] > 0) layers.push(c);
    }
    if (e.closest('.btn.primary') && place === 'drawer') base = [28, 82, 73];   // (its gradient has three stops: the middle one)
    for (const l of layers.reverse()) base = over(l, base);
    const c = rgba(getComputedStyle(e).color), [x, y] = [lum(over([c[0], c[1], c[2], c[3] * op], base)), lum(base)].sort((p, q) => q - p), r = (x + .05) / (y + .05);
    least = Math.min(least, r); if (r < 4.5) out.push(`contrast ${r.toFixed(1)}: ${say(n.data)}`);
  }
  // everything can be brought clear of the bars and pressed
  for (const e of [...keys, ...all('.br-meta, .br-short, .fan-cost, .gains li, .unit-cost')]) {
    e.scrollIntoView({ block: 'center' });
    const q = e.getBoundingClientRect(), at = document.elementFromPoint((q.left + q.right) / 2, (q.top + q.bottom) / 2);
    if (!e.contains(at) && !at?.contains(e) && !e.closest('.unit-pick')?.contains(at)) out.push(`under ${at?.id || at?.className || at?.tagName}: ${say(e.textContent) || e.getAttribute('aria-label')}`);
  }
  for (const r of [box, ...box.querySelectorAll('*')]) if (r.scrollTop) r.scrollTop = 0;
  return { fan, out: [...new Set(out)], broken: [...new Set(broken)], least, text: roots.map(r => r.innerText).join('\n--\n') };
}

describe("the rulebook's numbers", { concurrency: 8 }, () => { for (const place of PLACES) for (const [name, width, height, min] of [['phone', 390, 844, 44], ['desktop', ...DESK, 24]]) for (const lang of ['ja', 'en']) test(`${name}, ${lang}, ${place}: every table's ends can be read`, { timeout: 400_000 }, async t => {
  const ctx = await browser.newContext({ viewport: { width, height }, ...(min === 44 ? { isMobile: true, hasTouch: true, deviceScaleFactor: 2 } : {}), locale: lang === 'ja' ? 'ja-JP' : 'en-US', reducedMotion: 'reduce' });
  try {
    await NK.prepare(ctx, srv.viewer, { lang }); await ctx.addInitScript(quiet);
    const page = await ctx.newPage(), errors = [], found = [], under = [], log = {}; page.on('pageerror', e => errors.push(String(e)));
    await page.goto(`${NK.pageBase(port)}/frontier/index.html`, { timeout: 60_000 });   // (eight pages at once: more than 30 s on a busy machine)
    await page.waitForFunction(() => /\d/.test(document.getElementById('bell-chip')?.textContent ?? '') && document.body.dataset.stage !== 'loading', null, { timeout: 60_000 });
    await page.waitForTimeout(1500); await page.evaluate(dress, ''); await noLines(page);   // (a busy machine answers late: the page says that its records are old, over the build list)
    {
      if (place === 'drawer') {
        await page.locator('[data-tab="holding"]:visible').first().click(); await page.locator('#holding-title').waitFor({ state: 'attached', timeout: 20_000 });
        if (min === 44) { for (let i = 0; i < 3 && (await page.locator('#panel').getAttribute('data-sheet')) !== 'full'; i++) await page.locator('[data-sheet-handle]').click(); await page.waitForTimeout(400); }
      }
      for (const [state, o] of Object.entries(STATES)) for (const war of [false, true]) {
        const key = `${place}-${state}${war ? '-war' : ''}`;
        if (ONLY && !ONLY.includes(state) && !ONLY.includes(place)) continue;
        // (the page reads its records again on its own time and may draw them over the state: put again until it stands)
        let m = null, g = null;
        for (let i = 0; i < 8; i++) { g = await page.evaluate(put, [o, place, war]); m = await page.evaluate(measure, [place, min, g.want]); if (!m.out.some(x => /is not there|NOT ON/.test(x)) ) break; }
        assert.equal(g.copies[0], o.copies + 1, `${key}: the next copy`);
        const lines = x => [...x.out, ...x.broken.map(w => `broken: ${w}`)].map(w => `${key}: ${w}`);
        log[key] = { ...m, ...g }; found.push(...lines(m));
        if (lines(m).length) { await page.evaluate(dress, WANTED); under.push(...lines(await page.evaluate(measure, [place, min, g.want]))); if (SHOTS) await page.screenshot({ path: `${SHOTS}/${name}-${lang}-${key}-wanted.png` }); await page.evaluate(dress, ''); }
        if (SHOTS) for (const [i, q] of (place === 'drawer' ? ['#hp-build', '#hp-train'] : [null]).entries()) { if (q) await page.evaluate(x => document.querySelector(x)?.scrollIntoView({ block: 'start' }), q); await page.screenshot({ path: `${SHOTS}/${name}-${lang}-${key}${i ? '-train' : ''}.png` }); }
      }
    }
    t.diagnostic(`least contrast ${Math.min(...Object.values(log).map(m => m.least ?? 99)).toFixed(2)}`);
    if (SHOTS) await writeFile(`${SHOTS}/${name}-${lang}-${place}.json`, JSON.stringify({ found, under, log }, null, 1));
    // what is left to the stylesheet is only the desktop's build list, and nothing of it stands under the wanted rules
    const left = min === 24 && place === 'build' ? found.filter(x => LEFT.test(x)) : [];
    for (const x of left) t.diagnostic(`left to a stylesheet: ${x}`);
    assert.deepEqual(found.filter(x => !left.includes(x)), []);
    assert.deepEqual(under, [], 'under the wanted rules');
    assert.deepEqual(errors, []);
    await NK.assertKeyless(ctx, assert);
  } finally { await ctx.close(); }
}); });
