// The first session's sentences are readable (p3-firststeps-phone-readability, 2026-12-25): the real game page on the
// fixture server (server.mjs: a FIXTURE herald, no chain; ws07/nokey-page.mjs: no key). What hud/firststeps.mjs words is
// put in the page's own store and drawn by the page wherever a player meets it: the village's bar and the Form a host card,
// the host's bar while its march is closed, the keeps card, the guide's card, the nation's list of keeps and the scouts'
// wait. Measured at 390 x 844 and 1440 x 900 in both languages: nothing is cut, runs out of its box or lies over other
// words, the words stand out from their ground (4.5 : 1), every key is large enough. Muted; nothing is sent.
// Japanese words broken over two lines: none on the button (firststeps.mjs keeps its short label's words whole). The longer
// sentences do break; those are listed (test output) and must be none under WANTED, the rule that mends them. It belongs in
// frontier.css, which other open changes hold (reports/p3-firststeps-phone-readability-1225.md).
// (the first host's banner is measured by the milestones' own check)
//   PORT=<port> (default: any free one)   SHOTS=<directory>
import { describe, test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import { chromium } from 'playwright-core';
import { startServer } from './server.mjs';
import * as NK from './ws07/nokey-page.mjs';
import { still } from './until.mjs';
import { muted } from '../../scripts/browser/muted.mjs';

const WANTED = ':lang(ja) :is(.hand-why, .hand-note, .pop-line, .onboarding) { word-break: auto-phrase; }';
const SHOTS = process.env.SHOTS ?? null;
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

const PHASES = ['turnEnding', 'awaitingKey', 'fairDraw', 'awaitingSeed', 'processing', 'stood', 'unknown'];
const CLOSED = ['LocalMarchNoCapability', 'LocalMarchGate', 'LocalMarchWideHolding', 'LocalMarchHeld', 'LocalMarchNotReady'];
/** place → where its sentence stands. */
const PLACES = { bar: '#hand', muster: '#hand-pop', keeps: '#hand-pop', guide: '#panel .onboarding', reach: '#panel .conquest-reach', scouts: '#panel .onboarding' };
/** [place, what it says]: every sentence of firststeps.mjs in every place that can say it. */
const STATES = [
  ['bar', 'allFormed'], ['bar', 'allFormed-forming'], ['muster', 'allFormed'], ['muster', 'rule'],
  ...CLOSED.flatMap(r => [['bar', r], ['bar', `${r}-plain`], ['guide', r]]),
  ...PHASES.flatMap(p => [['keeps', p], ['guide', p], ['reach', p], ['scouts', p]]), ['guide', 'train'], ['guide', 'build'],
];
/** Put one state in the page's store, in the shapes the controller writes, and draw it. → the sentence that must be on the screen. */
async function put([place, say]) {
  const { FS, invalidate } = await import('/frontier/fstate.mjs'), C = await import('/frontier/clock.mjs'), F = await import('/frontier/hud/firststeps.mjs'), { FLAG } = await import('/frontier/onboarding.mjs'), { hostRows } = await import('/frontier/screens/host.mjs');
  const keep = globalThis.__keep ??= { holdings: FS.holdings, provinces: new Map(FS.provinces), season: FS.season, citizen: FS.citizen, ui: FS.ui, bell: FS.nowBell, now: FS.chain.now(), clock: FS.clock };
  // (the turn stands still with 5:30 left: what a phase says depends on the clock)
  const bell = keep.bell, now = C.bellEnd(keep.clock.genesisTs, bell) - 330, set = (o, k, v) => Object.defineProperty(o, k, { configurable: true, enumerable: true, get: () => v, set: () => {} });
  set(FS.chain, 'now', () => now); set(FS, 'nowBell', bell);
  const h0 = keep.holdings[0], key = `${h0.p},${h0.q}`, home = keep.provinces.get(key), forming = place !== 'bar' && place !== 'muster' && !say.startsWith('LocalMarch'), closed = say.startsWith('LocalMarch'), scouts = place === 'scouts';
  Object.assign(FS, { sample: false, compose: null, explore: null, report: null, orders: [], ownClashes: [], homeGrant: null, selected: null, hand: null, practice: null, joinShut: false, localPlay: null });
  set(FS, 'marches', []); set(FS, 'localMarch', null); set(FS, 'localMarchFor', undefined);
  // (a season of keeps, or — the host's bar of a world without them, the scouts' wait — an earlier one)
  set(FS, 'season', { ...keep.season, programVersion: scouts || say.endsWith('-plain') ? 2 : 3, endBell: C.NO_END_BELL, conquestParams: { keepBells: 72, continuous: 1 } });
  const h = { ...h0, state: 2, queue: [], reserve: [say === 'rule' ? 12345 : 0, 0, 0, 0, 0, 0, 0, 0], transit: [{ state: 0 }], production: [...h0.production], explore: { state: 0 } };
  if (say === 'build') h.stores = h0.stores.map(s => ({ ...s, value: 0n, rate: 0n }));
  set(FS, 'holdings', [h]); set(FS, 'citizen', { ...keep.citizen, arrivals: 0, explores: 0 });
  set(FS, 'ui', { ...keep.ui, dismissed: scouts ? ['welcome', 'join', 'build', 'train', 'muster', 'march', 'castle'].map(x => FLAG.skip(x)) : [] });
  const stand = home.province.entries.find(e => e.unit === 0 && e.state === 1), own = e => (BigInt(e.id) >> 32n) === (BigInt(stand.id) >> 32n), id = BigInt(stand.id) + 101n;
  // the muster turn of each phase: this one, or the one before it with the facts the herald gives
  const last = bell - 1, phase = say === 'train' || say === 'build' ? 'turnEnding' : say;
  const a = now - FS.clock.window(last) - 1, facts = { awaitingKey: {}, fairDraw: { anchor: { a: now - 60 } }, awaitingSeed: { anchor: { a } }, processing: { anchor: { a }, seed: true }, stood: { resolvedNext: bell } }[phase];
  const from = phase === 'turnEnding' ? bell + 1 : bell;
  set(FS, 'formingBells', facts ? [{ host: String(id), bell: last, facts }] : []);
  const entry = { ...stand, id, unit: scouts ? 6 : 0, troops: 486000, tile: h.tile, staminaValue: 120, staminaBell: bell, readyBell: bell, ...(forming || say === 'allFormed-forming' ? { state: 2, fromBell: from } : {}) };
  FS.provinces = new Map(keep.provinces); FS.provinces.set(key, { ...home, province: { ...home.province, resolvedNext: bell, camp: { ...home.province.camp, state: 0 }, entries: [...home.province.entries.filter(e => !own(e)), entry] } });
  const foe = (keep.citizen.faction + 1) % 6, reach = { key: 'test', ok: true, home: true, unreachable: [], rows: [] };
  const K = { p: h.p, q: h.q, tile: 30, holder: foe, troops: 29999, heartland: false, consolidatedUntil: 0, contender: null, progress: 0, requiredBells: 72, asOfBell: bell };
  set(FS, 'conquest', { status: 'ready', control: null, keeps: new Map([[key, K]]), history: new Map(), events: [], standings: null, final: null, reach, hostReach: { host: String(id), ok: true, rows: [], unreachable: [] }, outpost: null });
  if (closed) { const m = { open: false, reason: say.replace('-plain', '') }; FS.localPlay = { clockScale: 1 }; set(FS, 'localMarch', m); set(FS, 'localMarchFor', () => m); }
  if (place === 'bar' || place === 'muster' || place === 'keeps') { FS.selected = { p: h.p, q: h.q, idx: h.tile }; FS.hand = { ...(place === 'keeps' || closed ? { host: String(id) } : {}), ...(place === 'bar' ? {} : { pop: place }) }; }
  FS.tab = place === 'reach' ? 'territory' : 'map'; FS.guideOpen = true;
  invalidate('map', 'panel', 'tabs', 'rail');
  await new Promise(ok => requestAnimationFrame(() => requestAnimationFrame(ok)));
  if (closed) return F.marchClosedReasonText(say.replace('-plain', ''));
  if (say.startsWith('allFormed')) return place === 'bar' ? F.allFormedShort() : F.allFormedText();
  if (say === 'rule') return F.musterRuleText();
  const r = hostRows(FS).find(x => String(x.id) === String(id)); if (!r) return 'the host is gone'; if (F.formingPhase(FS, r).phase !== phase) return `not ${phase}: ${F.formingPhase(FS, r).phase}`;
  return say === 'train' || say === 'build' ? F.whileWaitingLine(say === 'train' ? { kind: 'train', short: 1 } : { kind: 'build', free: 1 }).split(/[：:]/)[0] : F.formingLine(FS, r);
}
/** What is wrong with the box `sel` as drawn (null: not there, or without `want`); words broken over two lines apart. */
function measure([min, sel, want]) {
  const flat = s => s.replace(/[\s\u200b\u2060]+/g, ''), root = [...document.querySelectorAll(sel)].find(e => e.getBoundingClientRect().height && flat(e.textContent).includes(flat(want)));
  if (!root) return null;
  const box = root.closest('#panel-body') ?? root, out = [], hid = e => !!e.closest('.visually-hidden, [aria-hidden="true"]') || getComputedStyle(e).visibility !== 'visible', say = s => s.replace(/\s+/g, ' ').trim().slice(0, 50);
  const nodes = []; { const w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT); for (let n; (n = w.nextNode());) if (n.data.trim() && !hid(n.parentElement)) nodes.push(n); }
  const rects = (n, a, b) => { const g = document.createRange(); if (a === undefined) g.selectNodeContents(n); else { g.setStart(n, a); g.setEnd(n, b); } return [...g.getClientRects()].filter(r => r.width > 1); };
  // (one text drawn in pieces, the words held by a span (lang/ja-lines.mjs wholeSpans) among them, is read as one: a word may stand across two pieces)
  const runs = []; for (const n of nodes) { const own = n.parentElement.matches('span.nowrap') ? n.parentElement.parentElement : n.parentElement, last = runs.at(-1); if (last?.own === own) { last.nodes.push(n); last.data += n.data; } else runs.push({ own, nodes: [n], data: n.data }); }
  const inRun = (u, a, b) => { const g = document.createRange(), to = (i, end) => { for (const n of u.nodes) { if (i < n.data.length || (end && i === n.data.length)) return [n, i]; i -= n.data.length; } }; g.setStart(...to(a, false)); g.setEnd(...to(b, true)); return [...g.getClientRects()].filter(r => r.width > 1); };
  if (document.documentElement.scrollWidth > innerWidth) out.push('the page is wider than the screen');
  if (box.scrollWidth > box.clientWidth + 1) out.push(`scrolls sideways: ${box.scrollWidth} > ${box.clientWidth}`);
  // the sentence itself: each line of it is on top where it stands, once brought to the middle of its box
  const said = runs.filter(n => flat(want).includes(flat(n.data)) && flat(n.data).length > 5 || flat(n.data).includes(flat(want))), mine = said.flatMap(u => u.nodes);
  const lum = c => { const [r, g, b] = c.map(v => (v /= 255) <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4); return .2126 * r + .7152 * g + .0722 * b; };
  for (const n of mine) {
    const p = n.parentElement; p.scrollIntoView({ block: 'center' });
    for (const r of rects(n)) { const at = document.elementFromPoint((r.left + r.right) / 2, (r.top + r.bottom) / 2); if (!at || !(at.contains(p) || p.contains(at))) out.push(`under ${at?.id || at?.className}: ${say(n.data)}`); if (r.left < 0 || r.right > innerWidth) out.push(`off the screen: ${say(n.data)}`); }
    // (the lightest and the darkest colour of the grounds behind it, down to the first opaque one)
    const ink = getComputedStyle(p).color.match(/[\d.]+/g).map(Number), grounds = [];
    for (let e = p; e; e = e.parentElement) { const s = getComputedStyle(e), cs = `${s.backgroundColor} ${s.backgroundImage}`.match(/rgba?\([^)]*\)/g) ?? [], full = cs.map(c => c.match(/[\d.]+/g).map(Number)).filter(c => c.length === 3 || c[3] === 1); grounds.push(...full); if (full.length) break; }
    const worst = Math.min(...grounds.map(g => { const [x, y] = [lum(ink.slice(0, 3)), lum(g.slice(0, 3))].sort((i, j) => j - i); return (x + .05) / (y + .05); }));
    if (worst < 4.5) out.push(`contrast ${worst.toFixed(2)}: ${say(n.data)}`);
    globalThis.__least = Math.min(globalThis.__least ?? 99, worst);
  }
  const words = nodes.flatMap(n => rects(n).map(r => [r, n]));
  words.forEach(([a, n], i) => { for (const [b, m] of words.slice(i + 1)) if (n !== m && Math.min(a.right, b.right) - Math.max(a.left, b.left) > 1 && Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 6) out.push(`words over words: ${say(n.data)} / ${say(m.data)}`); });
  for (const [r, n] of words) for (let e = n.parentElement; e && e !== box; e = e.parentElement) { const c = e.getBoundingClientRect(), s = getComputedStyle(e); if ((s.overflowX !== 'visible' && (r.right > c.right + .5 || r.left < c.left - .5)) || (s.overflowY !== 'visible' && (r.bottom > c.bottom + 3 || r.top < c.top - 3))) out.push(`cut by ${e.className}: ${say(n.data)}`); if (e.matches('button') && (r.right > c.right + .5 || r.left < c.left - .5 || r.bottom > c.bottom + 1)) out.push(`out of its key: ${say(n.data)}`); }
  const keys = [...root.querySelectorAll('button')].filter(k => k.getBoundingClientRect().width && !hid(k));
  for (const k of keys) { const r = k.getBoundingClientRect(); if (r.width < min - .5 || r.height < min - .5) out.push(`a key of ${Math.round(r.width)} x ${Math.round(r.height)}: ${say(k.textContent) || k.dataset.act}`); }
  const seg = new Intl.Segmenter(document.documentElement.lang, { granularity: 'word' }), broken = [], lines = [];
  for (const n of said) {
    for (const s of seg.segment(n.data)) if (s.isWordLike && s.segment.length > 1 && new Set(inRun(n, s.index, s.index + s.segment.length).map(r => Math.round(r.top / 6))).size > 1) broken.push(s.segment);
    let y = null; for (let i = 0; i < n.data.length; i++) { const r = inRun(n, i, i + 1)[0]; if (!r) { if (lines.length) lines[lines.length - 1] += n.data[i]; continue; } if (y === null || r.top > y + 6) { lines.push(''); y = r.top; } lines[lines.length - 1] += n.data[i]; }
  }
  return { out: [...new Set(out)], broken, lines, least: globalThis.__least, said: said.length };
}

describe('the sentences of the first session', { concurrency: 4 }, () => { for (const [name, width, height, min] of [['phone', 390, 844, 44], ['desktop', 1440, 900, 24]]) for (const lang of ['ja', 'en']) {
  test(`${name}, ${lang}: every sentence can be read wherever it stands`, async t => {
    const phone = name === 'phone', ctx = await browser.newContext({ viewport: { width, height }, ...(phone ? { isMobile: true, hasTouch: true, deviceScaleFactor: 2 } : {}), locale: lang === 'ja' ? 'ja-JP' : 'en-US', reducedMotion: 'reduce' });
    try {
      await NK.prepare(ctx, srv.viewer, { lang }); await ctx.addInitScript(quiet);
      const page = await ctx.newPage(), errors = [], found = [], broken = [], left = [], log = {}; page.on('pageerror', e => errors.push(String(e)));
      await page.goto(`${NK.pageBase(port)}/frontier/index.html`);
      await page.waitForFunction(() => /\d/.test(document.getElementById('bell-chip')?.textContent ?? '') && document.body.dataset.stage !== 'loading', null, { timeout: 60_000 });
      await page.waitForTimeout(1500);
      // (while the states are looked at, the page's own next reads wait: they would draw the world's records over the state)
      await still(page);
      // (a constructed sheet: the page's CSP takes no <style>)
      const wanted = on => page.evaluate(css => { const t = globalThis.__wanted ??= new CSSStyleSheet(); t.replaceSync(css); if (!document.adoptedStyleSheets.includes(t)) document.adoptedStyleSheets = [...document.adoptedStyleSheets, t]; }, on ? WANTED : '');
      for (const [place, say] of STATES) {
        // (a read that was under way may still draw its records over the state: put again until it stands)
        let want = null;
        const look = async () => { let m = null; for (let i = 0; i < 5 && !m; i++) { want = await page.evaluate(put, [place, say]); await page.waitForTimeout(100); m = await page.evaluate(measure, [min, PLACES[place], want]); } return m; };
        const m = await look(), at = `${place} ${say}`;
        if (SHOTS) await page.screenshot({ path: `${SHOTS}/${name}-${lang}-${place}-${say}.png` });
        if (!m || !m.said) { found.push(`${at}: not on the screen: ${want}`); continue; }
        log[at] = m.lines; found.push(...m.out.map(x => `${at}: ${x}`)); broken.push(...m.broken.map(x => `${at}: ${x} in ${m.lines.join(' / ')}`));
        log.least = m.least;
        if (place === 'bar' && say.startsWith('allFormed') && m.broken.length) found.push(`${at}: a word of the button in two: ${m.lines.join(' / ')}`);
        if (!m.broken.length) continue;
        await wanted(true); const w = await look(); if (SHOTS) await page.screenshot({ path: `${SHOTS}/${name}-${lang}-${place}-${say}-wanted.png` }); await wanted(false);
        left.push(...(w ? [...w.broken, ...w.out].map(x => `${at}: ${x} in ${w.lines.join(' / ')}`) : [`${at}: not on the screen with the rule`]));
      }
      if (SHOTS) await writeFile(`${SHOTS}/${name}-${lang}.json`, JSON.stringify({ found, broken, left, log }, null, 1));
      t.diagnostic(`${broken.length} words over two lines, ${left.length} faults with the wanted rule; least contrast ${log.least?.toFixed(2)}`);
      if (lang === 'en') assert.deepEqual(broken, []);
      assert.deepEqual({ found, left, errors }, { found: [], left: [], errors: [] });
      await NK.assertKeyless(ctx, assert);
    } finally { await ctx.close(); }
  });
} });
