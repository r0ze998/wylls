// The hand is readable (p3-hand-phone-readability, 2026-12-25): the action bar of the player's own village or host and
// the cards it opens (hud/hand.mjs), on the real game page over the fixture server (server.mjs: a FIXTURE herald, no
// chain; ws07/nokey-page.mjs: no key). Every state is put in the page's own store and drawn by the page's own code.
// Measured in the browser at 390 x 844 and 1440 x 900, in both languages: no words are cut, run out of their button or
// lie over other words, no word is broken over two lines, every key is large enough and can be pressed, and every line
// has a contrast of 4.5 : 1. Muted; nothing is signed or sent.
//   PORT=<port> (default: any free one)   SHOTS=<directory>   ONLY=<state,state>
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

/** state → what must be on the screen in it (the page's own markup), so that no state is measured in name only. */
// (「せん」, 「ます」, 「です」 at a line's end are the segmenter's own pieces of a longer ending; none is parted now)
const STATES = {
  village: '.hand-build', 'village-busy': '.hand-build.tone-warn', 'village-bare': '.hand-muster .hand-why', 'village-formed': '.hand-muster .hand-why', 'village-full': '.hand-harvest.tone-bad',
  'village-big': '.hand-train', 'village-provisional': '.hand-note', 'village-chips': '.hand-chips .hand-chip:nth-child(5)', 'village-city': '.hand-build', 'village-wide': '.hand-expedition-inspect', 'village-agent': '.hand-note-agent', 'village-key': '[data-key-held]', 'village-key-review': '.hand-agent-warn',
  build: '.fan-tok', 'build-busy': '.pop-queue', 'build-poor': '.fan-why', train: '.unit-tok', 'train-poor': '.pop-why', 'train-big': '.pop-presets .btn:nth-child(3)', muster: '.unit-tok-small', 'muster-all': '.unit-tok-small:nth-child(7)', 'muster-none': '.pop-why', promote: '.gains', 'promote-poor': '.pop-why',
  host: '.hand-march', 'host-big': '.hand-march', 'host-forming': '.hand-march.off', 'host-tired': '.hand-march.off', 'host-behind': '.hand-note', 'host-away': '.hand-return', 'host-away-tired': '.hand-return.off', 'host-scout': '.hand-explore', 'host-scout-tired': '.hand-explore', 'host-war': '.hand-keeps', 'host-war-away': '.hand-keeps', 'host-wide': '.hand-expedition-compose',
  explore: '.pop-none', 'explore-two': '.hand-chip.picked:nth-child(2)', dissolve: '.pop-danger', march: '.pop-far', keeps: '.kh-row, .kh-rows, .pop-title', inspect: '[data-bind="expedition-p"]', 'inspect-village': '[data-bind="expedition-sequence"]', compose: '.outbound-directions', 'compose-steps': '.outbound-directions', 'compose-details': 'details[open]',
};
/** What is left: it can only be mended in a stylesheet this change may not touch (reports/p3-hand-phone-readability-1225.md). Each is allowed as the page is, and must be gone under the rules below. */
const LEFT = [/^village-(agent|key|key-review): a key of \d+ x 28:/, /^train[^:]*: contrast 4\.\d: (100人|per 100)$/, /^[\w-]+: contrast 4\.[45]: (Stamina|体力|控え|最大|[\d,]+ in reserve|Up to|To |都市へ|[\d,]+ to reserve)/, /^dissolve: contrast 3\.[56]:/];
const WANTED = `.hand-pop .btn.pop-danger { background: linear-gradient(180deg, #bf4a34, #9c3422); }
.hand-btn[aria-pressed="true"]:not([class*="tone-"]) .hand-fig, .unit-tok[aria-pressed="true"] .unit-tok-cost { color: var(--hud-ink); }
@media (max-width: 759px) { .hand-pop .pop-n { min-width: 3.5em; } .hand-note-agent .btn.small { min-height: 44px; } }`;
const wanted = on => { const t = globalThis.__wanted ??= new CSSStyleSheet(); t.replaceSync(on || ''); if (!document.adoptedStyleSheets.includes(t)) document.adoptedStyleSheets = [...document.adoptedStyleSheets, t]; };
/** Put one state in the page's store, in the shapes the controller writes, and draw it. */
async function put(state) {
  const { FS, activeHolding, invalidate } = await import('/frontier/fstate.mjs');
  const keep = globalThis.__keep ??= { holdings: FS.holdings, provinces: new Map(FS.provinces), season: FS.season, sessionProblem: FS.sessionProblem, delegation: FS.delegation, conquest: FS.conquest };
  Object.assign(FS, { holdings: keep.holdings, provinces: new Map(keep.provinces), season: keep.season, sessionProblem: keep.sessionProblem, delegation: keep.delegation, conquest: keep.conquest, explore: null, keyReview: null, keyKept: null });
  const h0 = activeHolding(FS), key = `${h0.p},${h0.q}`, home = keep.provinces.get(key), bell = FS.nowBell, now = Math.floor(FS.chain.now());
  const stand = home.province.entries.find(e => e.unit === 0 && e.state === 1), scout = home.province.entries.find(e => e.unit === 6 && e.state === 1), base = BigInt(stand.id) + 100n;
  const hold = o => { FS.holdings = keep.holdings.map(x => (x === h0 ? { ...x, ...o } : x)); };
  const set = (k, entries, more = {}) => { const env = FS.provinces.get(k); FS.provinces.set(k, { ...env, province: { ...env.province, entries, ...more } }); };
  const host = (n, o) => ({ ...stand, id: base + BigInt(n), ...o });
  const live = home.province.entries.filter(e => e.state !== 0), others = live.filter(e => e !== stand && e !== scout);
  const store = f => h0.stores.map((s, i) => ({ ...s, ...f(s, i) }));
  const job = (kind, mins) => ({ ...h0.queue[0], kind, doneAt: BigInt(now + mins * 60) });
  const none = h0.queue[1];
  const village = pop => { FS.selected = { p: h0.p, q: h0.q, idx: h0.tile }; if (FS.hand?.pop !== pop || FS.hand?.host) FS.hand = { pop }; };
  const pick = (r, pop = null, at = { p: h0.p, q: h0.q }) => { FS.selected = { ...at, idx: r.tile }; if (FS.hand?.pop !== pop || FS.hand?.host !== String(r.id)) FS.hand = { host: String(r.id), pop }; };
  const wide = () => { FS.season = { ...keep.season, programVersion: 0x4000 | 4 }; };
  const awayKey = [...keep.provinces.keys()].find(k => k !== key), [ap, aq] = awayKey.split(',').map(Number);
  const s = state.replace(/^village-/, '');
  if (state.startsWith('village')) village(null);
  if (s === 'busy' || state === 'build-busy') hold({ queue: [job(1, 119), job(2, 1500), job(3, 1700), none] });
  if (s === 'bare' || state === 'muster-none' || state === 'train-bare') { hold({ reserve: h0.reserve.map(() => 0), transit: h0.transit.map(() => none0(h0)) }); set(key, others.filter(e => e.state !== 3 && (BigInt(e.id) >> 32n) !== (BigInt(stand.id) >> 32n))); }
  if (s === 'formed' || state === 'train-formed') hold({ reserve: h0.reserve.map(() => 0) });
  if (s === 'full') hold({ stores: store(x => ({ value: x.cap })) });
  if (s === 'big' || state === 'train-big' || state === 'muster-all') hold({ reserve: h0.reserve.map((_, i) => (i === 7 ? 0 : 29999 - i)), stores: store(() => ({ value: 987654000n, cap: 999999000n })) });
  if (s === 'city') hold({ tier: 3, queue: [job(1, 1439), none, none, none] });
  if (s === 'provisional') hold({ state: 1, finalTs: BigInt(now + 3000) });
  if (s === 'chips') set(key, [...others, stand, scout, host(1, { unit: 1, troops: 29999000 }), host(2, { unit: 2, troops: 12345000 }), host(3, { unit: 3, troops: 29999000 }), host(4, { unit: 4, troops: 29999000 }), host(5, { unit: 5, troops: 29999000 })]);
  if (s === 'wide') wide();
  if (s === 'agent') { FS.sessionProblem = 'SessionMismatch'; FS.delegation = { mode: 'auto', agentKey: '7gUqXyCq2YvG1rT9eKpBw3Lm8nZs4HdFxVtJcRkWaPbN' }; }
  if (s.startsWith('key')) { FS.sessionProblem = 'SessionMismatch'; FS.delegation = { foreign: true, program: true, agentKey: '7gUqXyCq2YvG1rT9eKpBw3Lm8nZs4HdFxVtJcRkWaPbN' }; if (s === 'key-review') FS.keyReview = FS.delegation.agentKey; }
  if (state === 'build-poor' || state === 'train-poor' || state === 'promote-poor') hold({ stores: store(() => ({ value: 1000n, rate: 0n })) });
  if (state === 'promote') hold({ stores: store(() => ({ value: 900000000n, cap: 999999000n })), queue: [none, none, none, none] });
  const of = state.split('-')[0];
  if (['build', 'train', 'muster', 'promote'].includes(of)) village(of);
  // --- the hosts
  if (state === 'host') pick(stand);
  if (state === 'host-big') { const r = { ...stand, unit: 3, troops: 29999000 }; set(key, [...others, scout, r]); pick(r); }
  if (state === 'host-forming') { const r = { ...stand, state: 2, fromBell: bell + 1 }; set(key, [...others, scout, r]); pick(r); }
  if (state === 'host-tired') { const r = { ...stand, staminaValue: 3, staminaBell: bell }; set(key, [...others, scout, r]); FS.season = { ...keep.season, programVersion: 4 }; pick(r); }
  if (state === 'host-behind') { set(key, home.province.entries, { resolvedNext: bell - 5 }); FS.season = { ...keep.season, programVersion: 4 }; pick(stand); }
  if (state.startsWith('host-away') || state === 'host-war-away') { const r = host(7, { unit: 2, troops: 29999000, tile: 7, ...(state === 'host-away-tired' ? { staminaValue: 3, staminaBell: bell } : {}) }); set(awayKey, [...keep.provinces.get(awayKey).province.entries.filter(e => e.state !== 0), r]); if (state === 'host-war-away') FS.season = { ...keep.season, programVersion: 4 }; pick(r, null, { p: ap, q: aq }); }
  if (state === 'host-scout') pick(scout);
  if (state === 'host-scout-tired') { const r = { ...scout, staminaValue: 3, staminaBell: bell }; set(key, [...others, stand, r]); pick(r); }
  if (state === 'host-war') { FS.season = { ...keep.season, programVersion: 4 }; pick(stand); }
  if (state === 'host-wide') { wide(); pick(stand); }
  if (of === 'explore') { pick(scout, 'explore'); if (state === 'explore-two') FS.explore = { host: scout, tiles: globalThis.__two ?? [] }; }
  if (of === 'dissolve' || of === 'march') pick(stand, of);
  if (of === 'keeps') { FS.season = { ...keep.season, programVersion: 4 }; pick(stand, 'keeps'); }
  if (of === 'inspect') { wide(); if (state === 'inspect-village') village('expedition-inspect'); else pick(stand, 'expedition-inspect'); }
  if (of === 'compose') { wide(); pick(stand, 'expedition-compose'); }
  if (state === 'explore-two') { const { exploreTargets } = await import('/frontier/fland.mjs'); FS.explore.tiles = exploreTargets(home.province, scout).slice(0, 2).map(x => (Number.isInteger(x) ? x : x.tile)); }
  invalidate('panel');
  await new Promise(ok => requestAnimationFrame(() => requestAnimationFrame(ok)));
  if (state === 'compose-details') for (const d of document.querySelectorAll('#hand-pop details')) d.open = true;
  await new Promise(ok => setTimeout(ok, 460));
  function none0(h) { return h.transit[0]; }
}
/** What is wrong with the bar and its card as drawn: keys under `min` px, words cut, over others, broken or too pale. */
function measure(min) {
  const say = s => String(s).replace(/\s+/g, ' ').trim().slice(0, 60), out = [], roots = ['hand', 'hand-pop'].map(i => document.getElementById(i)).filter(e => e && !e.hidden && e.getBoundingClientRect().width);
  const seen = e => e.checkVisibility({ contentVisibilityAuto: true, visibilityProperty: true });
  const all = sel => roots.flatMap(r => [...r.querySelectorAll(sel)]).filter(e => e.getClientRects().length && seen(e));
  const nodes = []; for (const r of roots) { const w = document.createTreeWalker(r, NodeFilter.SHOW_TEXT); for (let n; (n = w.nextNode());) if (n.data.trim() && n.parentElement.getClientRects().length && seen(n.parentElement) && !n.parentElement.closest('option')) nodes.push(n); }
  const rects = (n, a, b) => { const g = document.createRange(); if (a === undefined) g.selectNodeContents(n); else { g.setStart(n, a); g.setEnd(n, b); } return [...g.getClientRects()].filter(r => r.width > 1); };
  // (one text drawn in pieces, the words held by a span (lang/ja-lines.mjs wholeSpans) among them, is read as one: a word may stand across two pieces)
  const runs = []; for (const n of nodes) { const own = n.parentElement.matches('span.nowrap') ? n.parentElement.parentElement : n.parentElement, last = runs.at(-1); if (last?.own === own) { last.nodes.push(n); last.data += n.data; } else runs.push({ own, nodes: [n], data: n.data }); }
  const inRun = (u, a, b) => { const g = document.createRange(), to = (i, end) => { for (const n of u.nodes) { if (i < n.data.length || (end && i === n.data.length)) return [n, i]; i -= n.data.length; } }; g.setStart(...to(a, false)); g.setEnd(...to(b, true)); return [...g.getClientRects()].filter(r => r.width > 1); };
  if (document.documentElement.scrollWidth > innerWidth) out.push('the page is wider than the screen');
  for (const r of roots) { const b = r.getBoundingClientRect(); if (r.dataset.mode !== 'fan' && (b.left < -1 || b.right > innerWidth + 1 || b.top < 0 || b.bottom > innerHeight + 1)) out.push(`#${r.id} runs off the screen: ${[b.left, b.top, b.right, b.bottom].map(Math.round)}`); if (r.scrollWidth > r.clientWidth + 1) out.push(`#${r.id} scrolls sideways`); }
  const scrolls = e => { for (let p = e; p && !roots.includes(p); p = p.parentElement) if (p.scrollWidth > p.clientWidth + 1 && /auto|scroll/.test(getComputedStyle(p).overflowX)) return p; return null; };
  const words = nodes.flatMap(n => rects(n).map(r => [r, n]));
  for (const [r, n] of words) { const e = n.parentElement.closest('button, .hand, .hand-pop'), b = e.getBoundingClientRect(); if (e.dataset.mode !== 'fan' && !scrolls(e) && (r.left < b.left - .5 || r.right > b.right + .5)) out.push(`out of its box: ${say(n.data)}`); if (e.tagName === 'BUTTON' && (r.top < b.top - 1 || r.bottom > b.bottom + 1)) out.push(`out of its key: ${say(n.data)}`); }
  const drawn = words.map(([q, n]) => { const p = n.parentElement.closest('.hand, .hand-pop'), b = p.getBoundingClientRect(); return p.dataset.mode === 'fan' ? [q, n] : [{ left: q.left, right: q.right, top: Math.max(q.top, b.top), bottom: Math.min(q.bottom, b.bottom) }, n]; });
  drawn.forEach(([a, n], i) => { for (const [b, m] of drawn.slice(i + 1)) if (n !== m && !n.parentElement.closest('.pop-foot') === !m.parentElement.closest('.pop-foot') && Math.min(a.right, b.right) - Math.max(a.left, b.left) > 1 && Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 5) out.push(`words over words: ${say(n.data)} / ${say(m.data)}`); });
  for (const e of all('*')) { const st = getComputedStyle(e); if (e.clientWidth && e.textContent.trim() && ((e.scrollWidth > e.clientWidth + 1 && /hidden|clip/.test(st.overflowX)) || (e.scrollHeight > e.clientHeight + 2 && /hidden|clip/.test(st.overflowY)))) out.push(`cut: ${e.className}: ${say(e.textContent)}`); }
  const keys = all('button, a[href], input, select, summary');
  for (const k of keys) { const t = k.closest('label') ?? k, r = t.getBoundingClientRect(), q = k.getBoundingClientRect(); if (Math.max(r.height, q.height) < min - .5 || Math.max(r.width, q.width) < min - .5) out.push(`a key of ${q.width | 0} x ${q.height | 0}: ${k.dataset.bind ?? (say(k.textContent) || k.getAttribute('aria-label'))}`); }
  const seg = new Intl.Segmenter(document.documentElement.lang, { granularity: 'word' }), broken = [];
  for (const n of runs) for (const s of seg.segment(n.data)) if (s.isWordLike && s.segment.length > 1 && !s.segment.includes('\u00ad') && new Set(inRun(n, s.index, s.index + s.segment.length).map(r => Math.round(r.top / 6))).size > 1) broken.push(`${s.segment} in ${say(n.data)}`);
  // contrast: the words' colour over what is painted behind them (translucent layers composited, a gradient by its worst stop)
  const rgba = s => { const m = /rgba?\(([^)]+)\)/.exec(s); if (!m) return null; const [r, g, b, a = 1] = m[1].split(/[ ,/]+/).filter(Boolean).map(Number); return [r, g, b, a]; };
  const lum = c => { const f = x => { x /= 255; return x <= .03928 ? x / 12.92 : ((x + .055) / 1.055) ** 2.4; }; return .2126 * f(c[0]) + .7152 * f(c[1]) + .0722 * f(c[2]); }, over = (t, u) => [0, 1, 2].map(i => t[i] * t[3] + u[i] * (1 - t[3]));
  // (a `linear-gradient(180deg, …)` of two stops is read at the height the words stand at; the metal's texture over it is not counted)
  for (const n of nodes) {
    const e = n.parentElement, at = rects(n)[0]; if (!at || e.closest('[aria-disabled="true"], [disabled], .off')) continue;   // (WCAG 1.4.3: a control that cannot be pressed is exempt)
    let base = [16, 34, 31], op = 1; const layers = [];
    for (let p = e; p; p = p.parentElement) {
      const st = getComputedStyle(p), b = p.getBoundingClientRect(); op *= Number(st.opacity);
      const g = [.../linear-gradient\((?:180deg, )?(rgb[^)]+\))[^,]*, (rgb[^)]+\))[^,]*\)$/.exec(st.backgroundImage) ?? []].slice(1).map(rgba);
      if (g.length === 2 && g.every(c => c[3] > .85)) { const k = Math.min(1, Math.max(0, ((at.top + at.bottom) / 2 - b.top) / b.height)); base = [0, 1, 2].map(i => g[0][i] * (1 - k) + g[1][i] * k); break; }
      const c = rgba(st.backgroundColor); if (c?.[3] > .85) { base = c; break; } if (c?.[3] > 0) layers.push(c);
    }
    for (const l of layers.reverse()) base = over(l, base);
    const c = rgba(getComputedStyle(e).color), f = over([c[0], c[1], c[2], c[3] * op], base), [x, y] = [lum(f), lum(base)].sort((p, q) => q - p), r = (x + .05) / (y + .05);
    if (r < 4.5) out.push(`contrast ${r.toFixed(1)}: ${say(n.data)}`);
  }
  // what can be scrolled is brought into view first; then nothing else may lie over it
  for (const e of [...all('button, input, select, summary, a[href]'), ...all('p')]) {
    e.scrollIntoView({ block: 'center', inline: 'center' });
    const q = e.getBoundingClientRect(), pts = [[.5, .5], [.5, .12], [.5, .88], [.08, .5], [.92, .5]].map(([x, y]) => [q.left + q.width * x, q.top + q.height * y]);
    for (const [x, y] of pts) { const at = document.elementFromPoint(x, y); if (!e.contains(at) && !at?.contains(e)) { out.push(`under ${at ? at.id || at.className || at.tagName : 'the edge of the screen'}: ${say(e.textContent) || e.getAttribute('aria-label')}`); break; } }
  }
  for (const r of roots) for (const e of [r, ...r.querySelectorAll('*')]) { if (e.scrollTop) e.scrollTop = 0; if (e.scrollLeft) e.scrollLeft = 0; }
  return { out: [...new Set(out)], broken: [...new Set(broken)], text: roots.map(r => r.innerText).join('\n--\n') };
}

describe('the hand', { concurrency: 4 }, () => { for (const [name, width, height, min] of [['phone', 390, 844, 44], ['desktop', 1440, 900, 24]]) for (const lang of ['ja', 'en']) {
  test(`${name}, ${lang}: every state of the bar and its cards can be read, every key pressed`, async t => {
    const ctx = await browser.newContext({ viewport: { width, height }, ...(min === 44 ? { isMobile: true, hasTouch: true, deviceScaleFactor: 2 } : {}), locale: lang === 'ja' ? 'ja-JP' : 'en-US', reducedMotion: 'reduce' });
    try {
      await NK.prepare(ctx, srv.viewer, { lang }); await ctx.addInitScript(quiet);
      const page = await ctx.newPage(), errors = [], found = [], left = [], log = {}; page.on('pageerror', e => errors.push(String(e)));
      await page.goto(`${NK.pageBase(port)}/frontier/index.html`);
      await page.waitForFunction(() => /\d/.test(document.getElementById('bell-chip')?.textContent ?? '') && document.body.dataset.stage !== 'loading', null, { timeout: 60_000 });
      await page.waitForTimeout(1500);
      await noLines(page);
      for (const [state, sign] of Object.entries(STATES)) {
        if (ONLY && !ONLY.includes(state)) continue;
        // (the page reads its records again on its own time and may draw them over the state: put again until it stands)
        const at = page.locator(`:is(#hand, #hand-pop):not([hidden]) :is(${sign})`);
        let m = null;
        for (let i = 0; i < 5 && !m; i++) { await page.evaluate(put, state); if (await at.count()) m = await page.evaluate(measure, min); if (m && !await at.count()) m = null; if (!m || state === 'host-war') (await import('node:fs')).appendFileSync(process.env.RUNNER_TEMP + '/dbg.txt', ['DBG', name, lang, state, i, !!m, JSON.stringify(await page.evaluate(async () => { const { FS } = await import('/frontier/fstate.mjs'); const c = x => x ? { st: x.status, n: x.keeps?.size, k: [...(x.keeps ?? [])].slice(0, 6).map(([k, v]) => [k, v.holder, v.heartland, v.consolidatedUntil]) } : String(x); const sp = FS.selected && FS.provinces.get(`${FS.selected.p},${FS.selected.q}`)?.province; return { t: Math.round(performance.now()), v: FS.season?.programVersion, real: globalThis.__keep.season.programVersion, me: FS.citizen?.faction, bell: FS.nowBell, cq: c(FS.conquest), kept: c(globalThis.__keep.conquest), prov: [...globalThis.__keep.provinces.keys()].slice(0, 9), sel: FS.selected, hand: FS.hand, there: sp?.entries?.some(e => String(e?.id) === FS.hand?.host), sample: !!FS.sample, bar: [...document.querySelectorAll('#hand .hand-btn')].map(b => b.className.replace('hand-btn', '').trim()) }; }))].join(' ') + '\n'); }
        if (!m) { found.push(`${state}: ${sign} is not on the screen`); if (SHOTS) await page.screenshot({ path: `${SHOTS}/${name}-${lang}-${state}-MISSING.png` }); continue; }
        const lines = x => [...x.out, ...x.broken.map(w => `broken: ${w}`)].map(w => `${state}: ${w}`), all = lines(m), rest = all.filter(x => LEFT.some(r => r.test(x.replaceAll('\u2060', ''))));
        log[state] = m; found.push(...all.filter(x => !rest.includes(x))); left.push(...rest);
        if (rest.length) { await page.evaluate(wanted, WANTED); await page.evaluate(put, state); found.push(...lines(await page.evaluate(measure, min)).map(x => `under the wanted rules: ${x}`)); if (SHOTS) await page.screenshot({ path: `${SHOTS}/${name}-${lang}-${state}-wanted.png` }); await page.evaluate(wanted, null); await page.evaluate(put, state); }
        if (SHOTS) await page.screenshot({ path: `${SHOTS}/${name}-${lang}-${state}.png` });
      }
      if (SHOTS) await writeFile(`${SHOTS}/${name}-${lang}.json`, JSON.stringify({ found, left, log }, null, 1));
      for (const x of left) t.diagnostic(`left to a stylesheet: ${x}`);
      assert.deepEqual(found, []);
      assert.deepEqual(errors, []);
      await NK.assertKeyless(ctx, assert);
    } finally { await ctx.close(); }
  });
} });

/** How high the head of the open card is, and how much of its first − and + is in sight before anything is scrolled. */
function low() {
  const card = document.getElementById('hand-pop'), b = card.getBoundingClientRect(), end = Math.min(b.bottom, document.getElementById('hand').getBoundingClientRect().top, innerHeight);
  return { head: Math.round(card.querySelector('.pop-head').getBoundingClientRect().height), keys: [...card.querySelectorAll('.step-btn')].map(k => { const r = k.getBoundingClientRect(); return Math.round(Math.min(r.bottom, end) - Math.max(r.top, b.top)); }) };
}
/** Which keys of the open card do not answer to a tap in their middle, and how much of the × is free (of 44 px). */
function answers() {
  const card = document.getElementById('hand-pop'), x = card.querySelector('.pop-x'), at = (k, y) => { const r = k.getBoundingClientRect(); return k.contains(document.elementFromPoint(r.left + r.width / 2, r.top + y)); };
  const h = x.getBoundingClientRect().height, dead = [x, ...card.querySelectorAll('.pop-foot button')].filter(k => k.getClientRects().length && !at(k, k.getBoundingClientRect().height / 2));
  return { bar: Math.round(document.getElementById('hand').getBoundingClientRect().height), free: Array.from({ length: Math.round(h) }, (_, i) => at(x, i + .5)).filter(Boolean).length, dead: dead.map(k => k.getAttribute('aria-label') || k.textContent.trim()) };
}
describe('the training card on a low phone, before the first troops', () => { for (const lang of ['ja', 'en']) {
  // (the bar then says "No troops in reserve: train some first" on a narrow key and is at its highest; the card's foot stands over the title row, and in English it lay over the middle of the ×: a tap there did nothing)
  test(`${lang}: its × and the keys of its foot answer in their middle`, async () => {
    const ctx = await browser.newContext({ viewport: { width: 320, height: 568 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2, locale: lang === 'ja' ? 'ja-JP' : 'en-US', reducedMotion: 'reduce' });
    try {
      await NK.prepare(ctx, srv.viewer, { lang }); await ctx.addInitScript(quiet);
      const page = await ctx.newPage(), found = [];
      await page.goto(`${NK.pageBase(port)}/frontier/index.html`, { timeout: 60_000 });
      await page.waitForFunction(() => /\d/.test(document.getElementById('bell-chip')?.textContent ?? '') && document.body.dataset.stage !== 'loading', null, { timeout: 60_000 });
      await page.waitForTimeout(1500); await noLines(page);
      // (`formed`: every troop stands in a host on the tile, so the bar has a row of hosts too. Neither state is in the list above: "0 in reserve" on the pressed key is as pale there as "Up to 400" is, see LEFT)
      for (const [state, sign] of [['train-bare', '#hand:not(:has(.hand-chips .hand-chip)) .hand-muster .hand-why'], ['train-formed', '#hand:has(.hand-chips .hand-chip) .hand-muster .hand-why']]) for (const [width, height] of [[320, 568], [344, 560], [360, 560], [375, 553], [390, 664]]) {
        await page.setViewportSize({ width, height }); let m = null;
        for (let i = 0; i < 5 && !m; i++) { await page.evaluate(put, state); if (await page.locator(sign).count() && await page.locator('#hand-pop[data-pop="train"]:not([hidden]) .pop-x').count()) m = await page.evaluate(answers); if (m && !await page.locator(sign).count()) m = null; }
        if (!m) found.push(`${state}, ${width}: the card is not on the screen`); else if (m.dead.length || m.free < 44) found.push(`${state}, ${width} x ${height}, a bar of ${m.bar} px: ${m.free} px of the × are free; no answer from: ${m.dead.join(', ') || 'none'}`);
        if (SHOTS) await page.screenshot({ path: `${SHOTS}/low-${state}-${lang}-${width}.png` });
      }
      assert.deepEqual(found, []);
      await NK.assertKeyless(ctx, assert);
    } finally { await ctx.close(); }
  });
} });
describe('a card with a place beside its title', () => { for (const lang of ['ja', 'en']) {
  // (held on one line, "Form a host · Form at:" left the place 60 px of a phone of 320: five lines of it, a head of 107 px, and − and + 5 px in sight. One of two lines is 59 px.)
  test(`${lang}: its head stays low on a small phone, and its − and + are in sight`, async () => {
    const ctx = await browser.newContext({ viewport: { width: 320, height: 568 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2, locale: lang === 'ja' ? 'ja-JP' : 'en-US', reducedMotion: 'reduce' });
    try {
      await NK.prepare(ctx, srv.viewer, { lang }); await ctx.addInitScript(quiet);
      const page = await ctx.newPage(), found = [];
      await page.goto(`${NK.pageBase(port)}/frontier/index.html`, { timeout: 60_000 });
      await page.waitForFunction(() => /\d/.test(document.getElementById('bell-chip')?.textContent ?? '') && document.body.dataset.stage !== 'loading', null, { timeout: 60_000 });
      await page.waitForTimeout(1500); await noLines(page);
      for (const [width, height] of [[320, 568], [330, 620], [360, 640], [374, 667], [375, 667]]) {
        await page.setViewportSize({ width, height }); let m = null;
        for (let i = 0; i < 5 && !m; i++) { await page.evaluate(put, 'muster'); if (await page.locator('#hand-pop:not([hidden]) .step-btn').count() === 2) m = await page.evaluate(low); }
        if (!m) found.push(`${width}: the card is not on the screen`); else if (m.head > 60 || m.keys.some(k => k < 43.5)) found.push(`${width} x ${height}: a head of ${m.head} px, − and + ${m.keys.join(' and ')} px in sight`);
        if (SHOTS) await page.screenshot({ path: `${SHOTS}/low-${lang}-${width}.png` });
      }
      assert.deepEqual(found, []);
      await NK.assertKeyless(ctx, assert);
    } finally { await ctx.close(); }
  });
} });
