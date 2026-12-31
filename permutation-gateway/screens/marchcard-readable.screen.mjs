// The sealed march order card (hud/marchcard.mjs) is readable in the states few orders reach
// (p3-marchcard-phone-readability, 2026-12-25): the real game page on the fixture server (a FIXTURE herald, no chain, no
// key), at 390 x 844 and 1440 x 900, in both languages. The order to a defended village is made by the page's own presses;
// each other state is put in the page's own store and drawn by the page: no destination with a full list of near places, no
// way there, the way not read, the turn moved on, the turn taken, too tired, a keep, a castle's estimate, land out of
// sight, a camp that sits out, a retreat ratio, the sending steps, not sent, and the two waiting feet (local test world, devnet).
// Measured: nothing is cut, runs out of the sheet or lies over other words; no word is on two lines; words stand out from
// their ground (4.5:1); keys are large enough; every line and key can be brought clear of the bars; the main key is in
// sight without scrolling. And in small and low windows every key stands still while the forecast and its words over the keys
// come and go, from the first draw on, and those words are not cut (2026-12-28). The page's own line (turns resolved late, no
// connection) lies on no key of the card raised on a small phone held sideways (2026-12-31). And as the card opens, a tired host's warning and
// the last march's are in sight with the key that sends (2026-12-29); and raised on a small phone held sideways every key of
// its body comes whole into sight (2026-12-30). Muted; the seal is never pressed, nothing is
// sent. Not run in CI. (The plain order and the marches: march-readable.screen.mjs; every answer of the forecast:
// forecast-readable.screen.mjs.)
//   PORT=<port> (default: any free one)   SHOTS=<directory for pictures and measurements>
//   HUD_FILE=<another marchcard.mjs to try instead: main's before this task shows the faults>
import { describe, test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { chromium } from 'playwright-core';
import { startServer } from './server.mjs';
import * as NK from './ws07/nokey-page.mjs';
import { LATEST_UNIX } from './world.mjs';
import { muted } from '../../scripts/browser/muted.mjs';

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

/** state → what the card shows in it and in no plain order (so a state that did not come up is not taken for a good one). */
const STATES = {
  order: '.mcc-row', custom: '[data-bind="ratio"]', taken: '.order-taken [data-act="mc-bell-to"]', full: '.order-taken:not(:has(button))', moved: '.mc-moved', noroute: '.order:not(:has(.mc-bell)) .problems', unread: '.mc-route-unread [data-act="dest-retry"]',
  tired: '.mc-tired', cooldown: '.order-blocked', keep: '.mc-keep.kh-n3', ownkeep: '.mc-keep:not(.kh-n3)', estimate: '.order:has(.mc-estimate) .mo-fc .mo-n', unseen: '.mc-unseen', unsurveyed: '.mc-unseen', campout: '.mc-camp-out', sending: '.send-track .now', unsent: '.order-unsent',
  local: '.order-local-rule', localwaits: '.order-pending', devnet: '.order-devnet-rule', devnetwaits: '.order-devnet-rule', quick: '.quick-strong',
};
/** Puts one state in the page's own store, held there against the page's own reads, and draws; what the last one held is given back. */
async function put(state) {
  const { FS, invalidate } = await import('/frontier/fstate.mjs'), { forecastKey, compareKey } = await import('/frontier/hud/forecast.mjs'), { composerArrival } = await import('/frontier/screens/march.mjs'), { troopsOf } = await import('/frontier/fmarch.mjs');
  for (const back of (globalThis.__back ?? []).reverse()) back();
  const back = globalThis.__back = [], c = FS.compose;
  const hold = (o, k, v) => { const d = Object.getOwnPropertyDescriptor(o, k); back.push(() => (d ? Object.defineProperty(o, k, d) : delete o[k])); Object.defineProperty(o, k, { configurable: true, enumerable: true, get: () => v, set() {} }); };
  const with_ = (o, k, v) => { const n = Object.create(o); Object.defineProperty(n, k, { value: v }); return n; };
  const w = composerArrival(FS), bell = w.value, at = `${c.dest.p},${c.dest.q}`, env = FS.provinces.get(at);
  // (a figure the page would work out again for the state put in: the same words with wide numbers)
  const figures = (estimate = false) => {
    const troops = { min: 10300, max: 11950, start: 12400 }, fates = { Stays: 7, Withdrew: 5 };
    hold(c, 'host', { ...c.host, troops: 12400 });
    hold(c, 'forecast', { ok: true, runs: 12, troops, fates, certain: true, key: forecastKey(c), ...(estimate ? { estimate } : {}) });
    hold(c, 'compare', { key: compareKey(c), rows: ['Stays', 'Withdrew', 'Bounced', 'Destroyed'].map((k, stance) => ({ stance, ok: true, runs: 8, troops, fates: { [k]: 5, Retreated: 3 } })) });
  };
  // (the army of the card stays in its province: the page closes the card of an army that is gone — screens/march.mjs draftHostNow)
  const own = env.province.entries.filter(x => x && String(x.id) === String(c.host.id));
  const land = p => { const m = new Map(FS.provinces); m.set(at, { ...env, province: { ...env.province, ...p } }); m.set = () => m; hold(FS, 'provinces', m); };
  const sight = n => hold(FS, 'survey', Object.defineProperties(Object.create(FS.survey ?? {}), { showAll: { value: false }, levelOf: { value: () => n } }));
  const keep = holder => { hold(FS, 'sample', false); hold(FS, 'season', with_(FS.season, 'programVersion', 3)); hold(FS, 'conquest', { ...(FS.conquest ?? {}), keeps: new Map([[at, { p: c.dest.p, q: c.dest.q, tile: c.dest.tile, holder, troops: 12000, requiredBells: 72 }]]) }); };
  const other = b => ({ entry: null, transit: { hostId: '999', arriveBell: b, state: 1, slot: 3 }, dest: { p: c.dest.p, q: c.dest.q }, facts: { nowBell: FS.nowBell, pipeline: null, slotPresent: false, settled: null } });
  const waits = devnet => {
    if (devnet) hold(FS, 'marchWaitOn', true); else { hold(FS, 'marchWaitOn', false); hold(FS, 'localPlay', { march: { trialEntry: true }, worldEndsAt: 4e9 }); hold(FS, 'localMarch', { open: true }); }
    hold(c, 'moved', { from: bell - 1, to: bell });
  };
  ({
    order() {}, custom() { hold(c, 'retreat', 'custom'); hold(c, 'ratio', '1.25'); figures(); },
    taken() { hold(FS, 'sample', true); hold(FS, 'marches', [other(bell)]); },
    full() { hold(FS, 'sample', true); hold(FS, 'marches', Array.from({ length: w.max - w.min + 1 }, (_, i) => other(w.min + i))); },
    moved() { hold(c, 'moved', { from: bell - 1, to: bell }); },
    noroute() { hold(c, 'route', null); hold(c, 'routeError', 'NoPath'); },
    unread() { hold(c, 'route', null); hold(c, 'routeError', 'Unavailable'); hold(c, 'routeUnread', true); hold(c, 'forecast', { key: forecastKey(c), ok: false, why: 'NoWasm', unread: true }); },
    tired() { hold(c, 'host', { ...c.host, staminaValue: undefined, stamina: 75 }); hold(c, 'arriveBell', w.min); figures(); },
    cooldown() { hold(c, 'host', { ...c.host, readyBell: FS.nowBell + 9 }); },
    keep() { keep(3); figures(); }, ownkeep() { keep(FS.citizen.faction); },
    estimate() { const e = [...FS.provinces.values()].flatMap(x => x.province.entries).find(x => x.state === 1 && troopsOf(x.troops) > 0); hold(FS, 'sample', { demo: true, goal: { kind: 'flag-castles', castles: [{ ...c.dest, nation: 3, holder: 3 }] } }); land({ entries: [...own, { ...e, tile: c.dest.tile, faction: 3 }] }); sight(1); figures(true); },
    unseen() { sight(2); hold(c, 'forecast', { key: forecastKey(c), ok: false, why: 'OutOfSight' }); hold(c, 'compare', null); },
    unsurveyed() { sight(0); hold(c, 'forecast', { key: forecastKey(c), ok: false, why: 'OutOfSight' }); hold(c, 'compare', null); },
    campout() { land({ entries: own, camp: { state: 1, tile: c.dest.tile, troops: 1200 }, siteMirror: Array.from({ length: 12 }, () => ({ state: 1, faction: 0, garrison: 100n })) }); },
    sending() { hold(c, 'sendingArrival', w); hold(c, 'sending', true); hold(c, 'step', 'saved'); },
    unsent() { hold(FS, 'notice', { ok: false, text: '' }); hold(FS, 'lastAct', { name: 'march-send' }); },
    local() { waits(false); }, localwaits() { waits(false); hold(c, 'pending', { untilBell: bell - 1 }); },
    devnet() { waits(true); }, devnetwaits() { waits(true); hold(c, 'pending', { untilBell: bell - 1 }); },
    quick() { const d = c.dest, o = c.origin; hold(c, 'dest', null); hold(c, 'quick', [{ ...d, kind: 'camp', strong: true }, { p: d.p, q: d.q, tile: 5, kind: 'home' }, { p: o.p, q: o.q, tile: 9, kind: 'castle', reinforce: true }, { p: o.p, q: o.q, tile: 21, kind: 'castle', strong: true }]); },
  })[state]();
  invalidate('panel');
}

/** What is wrong with the card as drawn. */
function measure(min) {
  const root = document.querySelector('#panel-body > .order'), body = document.getElementById('panel-body'), oBody = root.querySelector('.order-body'), foot = root.querySelector('.order-foot'), out = [], B = body.getBoundingClientRect(), say = s => s.replace(/\s+/g, ' ').trim().slice(0, 60);
  oBody.scrollTop = 0; foot.scrollTop = 0;
  const shown = e => e.checkVisibility() && !e.closest('.visually-hidden');
  // (lane6, 2026-12-26: at the peek the nearby places are one row, swiped sideways: march-peek.screen.mjs looks at it)
  const swiped = e => e.closest('.panel[data-sheet="peek"] .order-empty .quick-dest');
  // (the main key and the way out stand in sight before anything is scrolled; the order's body keeps room to be read)
  const first = [...foot.querySelectorAll('.order-acts button')].filter(shown);
  for (const k of first) { const r = k.getBoundingClientRect(), hit = document.elementFromPoint((r.left + r.right) / 2, (r.top + r.bottom) / 2); if (!k.contains(hit)) out.push(`a key not in sight at first: ${say(k.textContent)} (under ${hit?.id || hit?.className || hit?.tagName})`); }
  const room = [Math.round(oBody.getBoundingClientRect().height), Math.round(foot.getBoundingClientRect().height), foot.scrollHeight];
  const nodes = []; { const w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT); for (let n; (n = w.nextNode());) if (n.data.trim() && shown(n.parentElement)) nodes.push(n); }
  const rects = (n, a = 0, b = n.data.length) => { const g = document.createRange(); g.setStart(n, a); g.setEnd(n, b); return [...g.getClientRects()].filter(r => r.width > 1); };
  if (body.scrollWidth > body.clientWidth + 1) out.push(`the sheet scrolls sideways: ${body.scrollWidth} > ${body.clientWidth}`);
  if (document.documentElement.scrollWidth > innerWidth) out.push('the page is wider than the screen');
  const part = n => n.parentElement.closest('.order-acts, .order-body, .order-foot') ?? root, words = nodes.flatMap(n => rects(n).map(r => [r, n]));
  for (const [r, n] of words) {
    if ((r.left < B.left || r.right > B.right) && !swiped(n.parentElement)) out.push(`out of the sheet: ${say(n.data)}`);
    const box = n.parentElement.closest('button, .mo-cell, .tag, .pick')?.getBoundingClientRect(); if (box && (r.left < box.left - .5 || r.right > box.right + .5 || r.top < box.top - 2 || r.bottom > box.bottom + 2)) out.push(`out of its box: ${say(n.data)}`);
  }
  words.forEach(([a, n], i) => { for (const [b, m] of words.slice(i + 1)) if (n !== m && part(n) === part(m) && Math.min(a.right, b.right) - Math.max(a.left, b.left) > 1 && Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 6) out.push(`words over words: ${say(n.data)} / ${say(m.data)}`); });
  for (const e of [root, ...root.querySelectorAll('*')]) if (shown(e) && !swiped(e) && e.clientWidth && getComputedStyle(e).overflowX !== 'visible' && e.scrollWidth > e.clientWidth + 1) out.push(`cut: ${e.className}: ${say(e.textContent)}`);
  // a word, or a count and its 回, on two lines (LEFT: 「村へ押し戻される」 is one phrase wider than its column of the desktop's
  // stance table; 「もう一度」 may turn after もう, a word of its own)
  const LEFT = (n, w) => w === 'もう一度' || (!!n.parentElement.closest('.mcc-fate') && n.data.trim() === '村へ押し戻される');
  const seg = new Intl.Segmenter(document.documentElement.lang, { granularity: 'word' }), broken = [], split = (n, a, b) => new Set(rects(n, a, b).map(r => Math.round(r.top / 6))).size > 1;
  for (const n of nodes) {
    const where = `in <${n.parentElement.className || n.parentElement.tagName}> ${say(n.data)}`;
    for (const s of seg.segment(n.data)) if (s.isWordLike && s.segment.length > 1 && !LEFT(n, s.segment) && split(n, s.index, s.index + s.segment.length)) broken.push(`${s.segment} ${where}`);
    for (const m of n.data.matchAll(/\d+(?:[,.]\d+)*(?: ?回|%)?/g)) if (split(n, m.index, m.index + m[0].length)) broken.push(`${m[0]} ${where}`);
  }
  // contrast: the words' colour over the nearest painted grounds below them (a pattern: its darkest colour)
  const cv = document.createElement('canvas').getContext('2d', { willReadFrequently: true });
  const rgba = c => { cv.clearRect(0, 0, 1, 1); cv.fillStyle = '#000'; cv.fillStyle = c; cv.fillRect(0, 0, 1, 1); const d = cv.getImageData(0, 0, 1, 1).data; return [d[0], d[1], d[2], d[3] / 255]; };
  const over = (t, u) => [0, 1, 2].map(i => t[i] * t[3] + u[i] * (1 - t[3])), lum = c => c.slice(0, 3).map(v => (v /= 255) <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4).reduce((s, v, i) => s + v * [.2126, .7152, .0722][i], 0);
  let low = [99, ''];
  for (const e of new Set(nodes.map(n => n.parentElement))) {
    if (e.closest(':disabled')) continue;
    const under = [], ink0 = lum(rgba(getComputedStyle(e).color)), T = rects(nodes.find(n => n.parentElement === e))[0] ?? e.getBoundingClientRect(); let fade = 1;
    for (let p = e; p; p = p.parentElement) {
      const s = getComputedStyle(p); fade *= Number(s.opacity); if (under.at(-1)?.[3] === 1) continue;
      // (a plain top-to-bottom gradient, the seal's: its colours at the words' own top and bottom, not at its bright rim)
      const g = /^linear-gradient\((?:180deg, )?rgb/.test(s.backgroundImage) ? [...s.backgroundImage.matchAll(/(rgba?\([^)]*\))(?: ([\d.]+)%)?/g)].map((m, i, l) => [rgba(m[1]), m[2] ? m[2] / 100 : i / (l.length - 1)]) : null, P = p.getBoundingClientRect();
      const mix = y => { const i = Math.max(1, g.findIndex(x => x[1] >= y)), [a, b] = [g[i - 1], g[i]], t = (y - a[1]) / (b[1] - a[1] || 1); return a[0].map((v, k) => v + (b[0][k] - v) * t); };
      const all = g ? [T.top, T.bottom].map(y => mix(Math.min(1, Math.max(0, (y - P.top) / P.height)))) : (s.backgroundImage.match(/rgba?\([^)]*\)|color\([^)]*\)/g) ?? []).map(rgba);
      const near = all.filter(c => c[3] === 1).sort((a, b) => Math.abs(lum(a) - ink0) - Math.abs(lum(b) - ink0))[0];
      if (near) under.push(near); else { const c = rgba(s.backgroundColor); if (c[3]) under.push(c); }
    }
    const ground = under.reduceRight((g, c) => over(c, g), [255, 255, 255]), ink = rgba(getComputedStyle(e).color); ink[3] *= fade;
    const [a, b] = [lum(over(ink, ground)), lum(ground)].sort((x, y) => y - x), k = (a + .05) / (b + .05); if (k < low[0]) low = [k, say(e.textContent)];
    if (k < 4.5) out.push(`low contrast ${k.toFixed(2)}: ${say(e.textContent)}`);
  }
  const keys = [...new Set([...root.querySelectorAll('button, a[href], summary, input, select')].map(k => k.closest('label') ?? k))].filter(shown);
  const sizes = keys.map(k => { const r = k.getBoundingClientRect(); if (r.width < min - .5 || r.height < min - .5) out.push(`a key of ${Math.round(r.width)} x ${Math.round(r.height)}: ${k.className}: ${say(k.textContent)}`); return [k.dataset.act ?? k.tagName, Math.round(r.width), Math.round(r.height)]; });
  for (const e of new Set([...nodes.map(n => n.parentElement), ...keys])) {
    e.scrollIntoView({ block: 'center' });
    const q = [...e.getClientRects()].find(x => x.width > 1); if (!q) continue;
    const hit = document.elementFromPoint((q.left + q.right) / 2, (q.top + q.bottom) / 2), label = e.closest('label');
    if (!(e.contains(hit) || label?.contains(hit) || (hit?.contains(e) && root.contains(hit)))) out.push(`under ${hit?.id || hit?.className || hit?.tagName}: ${say(e.textContent)}`);
  }
  oBody.scrollTop = 0; foot.scrollTop = 0;
  return { out: [...new Set(out)], broken: [...new Set(broken)], room, low, keys: sizes, text: root.innerText };
}

/** Before there is a forecast, with one, while the next is made and with that one: where the order's keys stand, and whether the words over them (what the attack would leave) are whole. */
async function stand() {
  const { FS, invalidate } = await import('/frontier/fstate.mjs'), c = FS.compose, made = c.forecast, out = {}, seen = e => !!e?.getClientRects().length;
  for (const [name, f] of [['first', null], ['made', made], ['being made', { key: 'another order' }], ['made again', made]]) {
    Object.defineProperty(c, 'forecast', { configurable: true, enumerable: true, get: () => f, set() {} });
    // (the first order of a visit: the page has not yet looked where the outlook's words stand)
    if (name === 'first') delete document.getElementById('panel').dataset.low;
    invalidate('panel'); for (let i = 0; i < 8; i++) await new Promise(r => requestAnimationFrame(r));
    const keys = [...document.querySelectorAll('#panel-body .order-acts button')].filter(seen), foot = document.querySelector('.order-foot').getBoundingClientRect(), top = keys[0].getBoundingClientRect().top;
    const words = [...document.querySelectorAll('.order-foot :is(.order-left, .os-left)')].filter(seen).flatMap(e => [...e.children]).map(e => e.getBoundingClientRect());
    out[name] = { keys: keys.map(b => { const r = b.getBoundingClientRect(); return [b.dataset.act, ...[r.left, r.top, r.width, r.height].map(Math.round)].join(' '); }), words: words.length, whole: words.every(r => r.bottom < top + 2 && r.right < foot.right + 1) };
  }
  Object.defineProperty(c, 'forecast', { configurable: true, enumerable: true, writable: true, value: made }); return out;
}
/** The first sentence of the lines over the keys (that a sent order cannot be taken back), and whether all of it is above them with nothing scrolled. */
function decides() {
  const foot = document.querySelector('#panel-body .order-foot'), n = document.createTreeWalker(foot.querySelector('.order-irrev span'), NodeFilter.SHOW_TEXT).nextNode(), g = document.createRange(), end = n.data.search(/[。.]/) + 1;
  foot.scrollTop = 0; g.setStart(n, 0); g.setEnd(n, end);
  const r = g.getBoundingClientRect(); return [n.data.slice(0, end), r.top >= foot.getBoundingClientRect().top && r.bottom <= foot.querySelector('.order-acts button').getBoundingClientRect().top];
}
/** Whether the name of the place the order goes to is whole in the card as it opens. */
function place() { const b = document.querySelector('#panel-body .order-body'); b.scrollTop = 0; const v = b.getBoundingClientRect(), r = b.querySelector('.mc-dest-name').getBoundingClientRect(); return r.height > 0 && r.top >= v.top - 1 && r.bottom <= v.bottom + 1; }
/** The host of `put('tired')` on its last march in this war, with the plain order's keys or World 4's: how many times each of the two warnings stands whole in sight as the card opens, nothing scrolled, and whether the key that sends does. */
async function warned(devnet) {
  const { FS, invalidate } = await import('/frontier/fstate.mjs'), { setTurnTerms, setWarLeft } = await import('/frontier/clock.mjs'), root = '#panel-body > .order';
  setTurnTerms(true); setWarLeft(() => 1); globalThis.__back.push(() => { setTurnTerms(false); setWarLeft(null); });
  const hold = (o, k, v) => { const d = Object.getOwnPropertyDescriptor(o, k); globalThis.__back.push(() => (d ? Object.defineProperty(o, k, d) : delete o[k])); Object.defineProperty(o, k, { configurable: true, enumerable: true, get: () => v, set() {} }); };
  // (the fixture's own village is under its founding shield, and an order it cannot send says that over its keys and nothing else)
  hold(FS, 'holdings', FS.holdings.map(h => ({ ...h, shieldUntil: 0 }))); if (devnet) hold(FS, 'marchWaitOn', true);
  invalidate('panel'); for (let i = 0; i < 12; i++) await new Promise(r => requestAnimationFrame(r));
  const on = (e, x, y) => e.contains(document.elementFromPoint(x, y)), rows = e => { const g = document.createRange(); g.selectNodeContents(e.querySelector('span')); return [...g.getClientRects()].filter(r => r.width > 1); };
  const times = q => [...document.querySelectorAll(`${root} :is(${q})`)].filter(e => { const l = rows(e); return l.length && l.every(r => on(e, r.left + 3, r.top + 3) && on(e, r.right - 3, r.bottom - 3)); }).length;
  const k = document.querySelector(`${root} .seal-btn`).getBoundingClientRect();
  return { there: document.querySelectorAll(`${root} .order-body :is(.mc-tired, .mc-last)`).length, tired: times('.mc-tired, .mc-tired-foot'), last: times('.mc-last, .mc-last-foot'), send: [k.top + 4, k.bottom - 4].every(y => on(document.querySelector(`${root} .seal-btn`), (k.left + k.right) / 2, y)) };
}
/** The card raised on a small phone held sideways: the keys of its body that do not come whole into sight when they are scrolled there, whether the place and the key that sends are in sight as it opens, and whether the top bar is. */
function reached() {
  const body = document.querySelector('#panel-body .order-body'), seal = document.querySelector('#panel-body .seal-btn'), bar = getComputedStyle(document.getElementById('topbar')).visibility; if (!body.checkVisibility()) return { bar };
  for (const d of body.querySelectorAll('details')) d.open = true;
  body.scrollTop = 0; const v = body.getBoundingClientRect(), n = body.querySelector('.mc-dest-name').getBoundingClientRect(), s = seal.getBoundingClientRect(), cut = [];
  const place = n.top >= v.top - 1 && n.bottom <= v.bottom + 1, send = seal.contains(document.elementFromPoint(s.left + s.width / 2, s.top + s.height / 2));
  for (const k of new Set([...body.querySelectorAll('button, summary, input, select')].map(k => k.closest('label') ?? k))) {
    if (!k.checkVisibility()) continue; k.scrollIntoView({ block: 'center' }); const r = k.getBoundingClientRect(), b = body.getBoundingClientRect(), hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
    if (r.top < b.top - 1 || r.bottom > b.bottom + 1 || !(k.contains(hit) || hit?.contains(k))) cut.push(`${k.className} ${k.textContent.replace(/\s+/g, ' ').trim().slice(0, 30)}`);
  }
  body.scrollTop = 0; return { bar, cut, place, send };
}
/** Windows too low for the outlook: phones held sideways, with their browser's bars and without; a small one; a folded sheet. `true`: the words over the keys have their room there; 'devnet': in World 4's foot only (this world's plain order cannot be sent, and on the small phone the reason stands above its words, where they had their place). */
const LOW = [[480, 320], [653, 280], [640, 304, true], [667, 331, true], [667, 375, true], [760, 304], [760, 360, true], [800, 360, true], [812, 331, true], [844, 340, true], [844, 390, true], [915, 356, true], [320, 480, 'devnet'], [375, 667, true]];
/** The plain order can be sent (the fixture's own village is under its founding shield, and an order it cannot send says that over its keys, and nothing of what cannot be taken back). */
async function sendable() {
  const { FS, invalidate } = await import('/frontier/fstate.mjs'), was = FS.holdings, open = was.map(h => ({ ...h, shieldUntil: 0 })), d = Object.getOwnPropertyDescriptor(FS, 'holdings');
  globalThis.__back.push(() => (d ? Object.defineProperty(FS, 'holdings', d) : delete FS.holdings)); Object.defineProperty(FS, 'holdings', { configurable: true, enumerable: true, get: () => open, set() {} });
  invalidate('panel'); for (let i = 0; i < 12; i++) await new Promise(r => requestAnimationFrame(r));
}
/** The sending key's own box, the keys in the row, and those that lie on `at`: the place where that key was pressed a moment ago. */
function finger(at) {
  const keys = [...document.querySelectorAll('#panel-body .order-acts button')].filter(b => b.checkVisibility()), send = keys.find(b => b.classList.contains('seal-btn')), box = e => { const r = e.getBoundingClientRect(); return [r.left, r.top, r.width, r.height].map(Math.round); };
  const [x, y, w, h] = at ?? box(send), over = b => { const [l, t, W, H] = box(b); return Math.min(l + W, x + w) - Math.max(l, x) > 1 && Math.min(t + H, y + h) - Math.max(t, y) > 1; };
  const insight = b => { const [l, t, W, H] = box(b); return b.contains(document.elementFromPoint(l + W / 2, t + H / 2)); };
  return { box: box(send), on: keys.filter(b => b !== send && !b.disabled && over(b)).map(b => b.dataset.act), back: keys.filter(b => b.dataset.act === 'march-wait-cancel' && !b.disabled).map(insight) };
}

// (each view's states in three parts, looked at side by side: each part has its own page, and the server only answers reads)
/** The page's own lines over the map: `late` the world's turns are resolved late, `red` a read failed, `both`. Held until the next state is put. */
async function warn(said) {
  const { FS } = await import('/frontier/fstate.mjs'), { clientText } = await import('/frontier/fi18n.mjs'), hold = (k, v) => { const d = Object.getOwnPropertyDescriptor(FS, k); globalThis.__back.push(() => (d ? Object.defineProperty(FS, k, d) : delete FS[k])); Object.defineProperty(FS, k, { configurable: true, enumerable: true, get: () => v, set() {} }); };
  if (said !== 'red') hold('record', { ...FS.record, settling: { state: 'behind', turn: FS.nowBell, settledThrough: FS.nowBell - 9, provinces: 100, lateProvinces: 90 } });
  if (said !== 'late') hold('error', { source: 'x', code: 'HeraldUnreachable', text: clientText('HeraldUnreachable') });
}
/** Those lines: how many stand in one row within the window; what of the card they lie on: its keys, the row's handle and close key, the letters of the title and of what marches. */
function warnedOver() {
  const lines = [...document.querySelectorAll('#stale-banner:not([hidden]), #error-line:not([hidden])')], P = document.getElementById('panel'), on = e => { const r = e.getBoundingClientRect(); return [.1, .5, .9].every(x => [.2, .5, .8].every(y => e.contains(document.elementFromPoint(r.left + r.width * x, r.top + r.height * y)))); };
  const over = e => { const w = document.createTreeWalker(e, NodeFilter.SHOW_TEXT), g = document.createRange(), rs = []; for (let n; (n = w.nextNode());) { g.selectNodeContents(n); rs.push(...g.getClientRects()); } return lines.some(l => { const b = l.getBoundingClientRect(); return rs.some(r => b.left < r.right && b.right > r.left && b.top < r.bottom && b.bottom > r.top); }); };
  return { lines: lines.filter(l => { const r = l.getBoundingClientRect(); return r.height < 36 && r.width > 60 && r.top >= 0 && r.right <= innerWidth; }).length, under: [...P.querySelectorAll('.order-acts button, [data-act="drawer-close"]')].filter(k => k.checkVisibility() && (over(k) || !on(k))).map(k => k.dataset.act), handle: on(P.querySelector('[data-sheet-handle]')), title: over(document.getElementById('panel-title')) || over(P.querySelector('.order-titles')) };
}
describe('the sealed order card', { concurrency: 12 }, () => { for (const [name, width, height, min] of [['phone', 390, 844, 44], ['desktop', 1440, 900, 24]]) for (const lang of ['ja', 'en']) for (const k of [0, 1, 2]) test(`${name}, ${lang}, part ${k + 1} of 3`, { timeout: 600_000 }, async () => {
  const phone = min === 44, ctx = await browser.newContext({ viewport: { width, height }, ...(phone ? { isMobile: true, hasTouch: true, deviceScaleFactor: 2 } : {}), locale: lang === 'ja' ? 'ja-JP' : 'en-US', timezoneId: 'UTC', reducedMotion: 'reduce' });
  try {
    await NK.prepare(ctx, srv.viewer, { lang }); await ctx.addInitScript(quiet); ctx.setDefaultTimeout(15_000);
    const page = await ctx.newPage(), errors = [], posts = [], all = {};
    page.on('pageerror', e => errors.push(String(e)));
    page.on('request', r => { if (r.method() !== 'GET' && r.method() !== 'HEAD') posts.push(`${r.method()} ${new URL(r.url()).pathname}`); });
    if (process.env.HUD_FILE) await page.route('**/frontier/hud/marchcard.mjs*', async r => r.fulfill({ contentType: 'text/javascript', body: await readFile(process.env.HUD_FILE) }));
    await page.clock.setFixedTime(new Date(LATEST_UNIX * 1000 + 500));
    await page.goto(`${NK.pageBase(port)}/frontier/index.html`, { timeout: 60_000 });
    await page.waitForFunction(() => /\d/.test(document.getElementById('bell-chip')?.textContent ?? '') && document.body.dataset.stage !== 'loading', null, { timeout: 60_000 });
    await page.waitForTimeout(1500);
    const press = async s => { const k = page.locator(s).first(); await (phone ? k.tap() : k.click()); };
    const sheet = async want => { const h = page.locator('[data-sheet-handle]'); if (await h.isVisible()) for (let i = 0; i < 4 && (await page.locator('#panel').getAttribute('data-sheet')) !== want; i++) { await h.click(); await page.waitForTimeout(350); } };
    await press('[data-tab="hosts"]:visible');
    await press('#panel-body button[data-act="compose"]:not([disabled])');
    await sheet('full');
    // (the defended village of the fixture, through the card's own coordinates form)
    await page.evaluate(() => { const f = document.querySelector('form[data-form="dest"]'); f.querySelector('[name=p]').value = 2; f.querySelector('[name=q]').value = 0; f.querySelector('[name=tile]').value = 26; f.requestSubmit(); });
    await page.locator('.mcc-row').first().waitFor();
    await page.locator('.mc-outlook .mo-fc').filter({ hasText: /\d/ }).waitFor();
    for (const state of Object.keys(STATES).filter((_, i) => i % 3 === k)) {
      // (the page's own next read may draw the world's record over the state: put again until it stands)
      const sign = page.locator(`#panel-body ${STATES[state]}`).first();
      let there = false; for (let i = 0; i < 6 && !there; i++) { await page.evaluate(put, state); there = await sign.waitFor({ state: 'attached', timeout: 3000 }).then(() => true, () => false); }
      assert.ok(there, `${state}: not on the screen: ${there || JSON.stringify([await page.evaluate(async () => { const { FS } = await import('/frontier/fstate.mjs'); return { stage: document.body.dataset.stage, tab: FS.tab, order: !!FS.compose, says: document.getElementById('panel-body')?.innerText.slice(0, 200) }; }), errors])}`);
      await page.waitForTimeout(250);
      await page.evaluate(() => { for (const d of document.querySelectorAll('.order details')) d.open = true; });
      for (const low of phone ? [false, true] : [false]) {
        await sheet(low ? 'peek' : 'full'); const id = low ? `${state}-low` : state;
        if (SHOTS) {
          await page.screenshot({ path: `${SHOTS}/${name}-${lang}-${id}.png` });
          if (!low) for (const y of [.33, .66, 1]) { await page.evaluate(y => { const b = document.querySelector('.order-body'); b.scrollTop = (b.scrollHeight - b.clientHeight) * y; }, y); await page.screenshot({ path: `${SHOTS}/${name}-${lang}-${id}-${y * 100}.png` }); }
        }
        all[id] = await page.evaluate(measure, min);
        assert.ok(await page.locator(`#panel-body ${STATES[state]}`).count(), `${id}: the state still stands`);
      }
    }
    // (the words come and go with every forecast: the keys stepped up to 54 px with them, and a press meant for "Cancel" sent the order. The plain order and World 4's three keys)
    if (phone && k === 0) for (const [w, h, fits] of LOW) for (const foot of ['order', 'devnet']) for (const at of w > 759 ? ['drawer'] : h > 480 ? ['peek'] : ['peek', 'half', 'full']) {
      await page.setViewportSize({ width: w, height: h }); await page.evaluate(put, foot); if (at !== 'drawer') await sheet(at); await page.waitForTimeout(350);
      const { made, ...others } = await page.evaluate(stand), id = `${w} x ${h}, ${at}, ${foot}`; assert.equal(made.keys.length, foot === 'devnet' && w < 760 && h < 481 ? 3 : 2, `${id}: its keys (the one that takes a waiting send back is drawn only while one waits, but for a small phone held sideways)`); assert.equal(made.words, 3, `${id}: the foot says what the attack would leave, and the word for it`);
      if ((fits === true || fits === foot) && (at !== 'peek' || h > 480)) assert.deepEqual([made.whole, others['made again'].whole], [true, true], `${id}: its words are whole`);
      for (const [when, x] of Object.entries(others)) assert.deepEqual(x.keys, made.keys, `${id}: the keys where they stand with the words, ${when}`);
    }
    // (launch-lane7, 2026-12-30: raised, the card had 4 to 52 px for its body, and no finger reached a stance, a retreat or another place)
    if (phone && k === 1) for (const [w, h] of LOW.filter(v => v[0] < 760 && v[1] < 481)) for (const foot of ['order', 'devnet']) for (const at of ['peek', 'half', 'full']) {
      await page.setViewportSize({ width: w, height: h }); await page.evaluate(put, foot); await sheet(at); await page.waitForTimeout(350); const id = `${w} x ${h}, ${at}, ${foot}`;
      if (SHOTS) await page.screenshot({ path: `${SHOTS}/${name}-${lang}-raised-${w}x${h}-${at}-${foot}.png` });
      assert.deepEqual(await page.evaluate(reached), at === 'peek' ? { bar: 'visible' } : { bar: 'hidden', cut: [], place: true, send: true }, id);
    }
    // (2026-12-31: that line, two lines high, lay on the key that sends and on the one that puts the card away)
    if (phone && k === 1) for (const [w, h] of [[667, 331], [568, 320]]) for (const foot of ['order', 'devnet']) for (const said of ['late', 'red', 'both']) {
      await page.setViewportSize({ width: w, height: h }); await sheet('full'); await page.evaluate(put, foot); if (foot === 'order') await page.evaluate(sendable); await page.evaluate(warn, said);
      // (the page draws these lines with its next second, not with the card)
      await page.waitForFunction(said => document.getElementById('stale-banner').hidden === (said === 'red') && document.getElementById('error-line').hidden === (said === 'late'), said); await page.waitForTimeout(250);
      if (SHOTS) await page.screenshot({ path: `${SHOTS}/${name}-${lang}-line-${w}x${h}-${foot}-${said}.png` });
      assert.deepEqual(await page.evaluate(warnedOver), { lines: said === 'both' ? 2 : 1, under: [], handle: true, title: false }, `${w} x ${h}, ${foot}, ${said}: the page's own line`);
    }
    // (launch-lane7, 2026-12-29: the card opens half-high or folded, and both lay under its edge on every upright phone, and in a desktop's drawer)
    if (k === 1) for (const [w, h] of phone ? [[390, 844], [390, 664], [375, 667], [375, 553]] : [[1440, 900], [1280, 720], [1024, 768], [768, 1024]]) for (const foot of ['order', 'devnet']) for (const at of phone ? ['half', 'peek'] : ['drawer']) {
      await page.setViewportSize({ width: w, height: h }); if (phone) await sheet(at); let s = null;
      for (let i = 0; i < 6 && s?.there !== 2; i++) { await page.evaluate(put, 'tired'); s = await page.evaluate(warned, foot === 'devnet'); }
      if (SHOTS) await page.screenshot({ path: `${SHOTS}/${name}-${lang}-warned-${w}x${h}-${at}-${foot}.png` });
      assert.deepEqual(s, { there: 2, tired: 1, last: 1, send: true }, `${w} x ${h}, ${at}, ${foot}: each warning once, with the key that sends`);
    }
    // (launch-lane7, 2026-12-29: in Japanese the sending key shrank to its shorter words when its order began to wait, and the key that takes it back stood on its right half, under the finger that had pressed)
    if (k === 2) for (const [w, h] of phone ? [[390, 844], [375, 667], [360, 740], [430, 932], [320, 568], [667, 375], [844, 390], [812, 331]] : [[1440, 900], [1280, 720], [1366, 657], [1024, 600]]) for (const at of !phone || w > 759 ? ['drawer'] : ['half', 'peek']) {
      await page.setViewportSize({ width: w, height: h }); if (at !== 'drawer') await sheet(at); const id = `${w} x ${h}, ${at}`;
      await page.evaluate(put, 'devnet'); await page.waitForTimeout(350); const asked = await page.evaluate(finger, null);
      await page.evaluate(put, 'devnetwaits'); await page.waitForTimeout(350); const waits = await page.evaluate(finger, asked.box);
      if (SHOTS) await page.screenshot({ path: `${SHOTS}/${name}-${lang}-waits-${w}x${h}-${at}.png` });
      assert.deepEqual([asked.back, waits.back, waits.on], [[], [true], []], `${id}: while the order waits it can be taken back, and not where it was sent`); assert.deepEqual(waits.box, asked.box, `${id}: the sending key keeps its place`);
    }
    const first = [lang === 'ja' ? '送った命令は取り消せません。' : 'Once sent, an order cannot be taken back.', true];
    // (…a phone held sideways: the rows of keys lay over what decides, World 4's and, in English, the plain order's)
    if (phone && k === 2) for (const [w, h] of [[667, 331], [667, 375], [740, 360], [760, 360], [800, 360], [812, 331], [844, 340], [844, 390], [915, 356]]) for (const foot of ['order', 'devnet']) {
      await page.setViewportSize({ width: w, height: h }); if (w < 760) await sheet('half'); await page.evaluate(put, foot); if (foot === 'order') await page.evaluate(sendable); await page.waitForTimeout(350);
      const [says, sight] = await page.evaluate(decides); assert.ok(sight, `${w} x ${h}, ${foot}: it is in sight that ${says}`); if (foot === 'devnet') assert.equal(says, first[0]);
    }
    // (…and with its browser's bars over it, a phone 390 px wide: in World 4 the full sheet says what decides over its keys, and where the order goes. With one line more in the foot the place was out of sight)
    if (phone && k === 0) { await page.setViewportSize({ width: 390, height: 664 }); await page.evaluate(put, 'devnet'); await sheet('full'); await page.waitForTimeout(350); assert.deepEqual([await page.evaluate(decides), await page.evaluate(place)], [first, true], '390 x 664'); }
    // (World 4's long rule under the words: in a drawer lower than its lines the words' second line lay over it, and what decides, the rule's last sentence then, lay behind the keys)
    if (!phone && k === 0) for (const [w, h] of [[1024, 600], [1100, 650], [1280, 600], [1280, 665], [1366, 625], [1366, 657], [1366, 695]]) {
      await page.setViewportSize({ width: w, height: h }); await page.evaluate(put, 'devnet'); await page.waitForTimeout(350);
      assert.deepEqual((await page.evaluate(measure, min)).out.filter(x => x.startsWith('words over words')), [], `${w} x ${h}`);
      assert.deepEqual(await page.evaluate(decides), first, `${w} x ${h}: it is said first, and in sight`);
    }
    if (SHOTS) await writeFile(`${SHOTS}/${name}-${lang}-${k + 1}.json`, JSON.stringify(all, null, 1));
    assert.deepEqual([errors, posts], [[], []]);
    assert.deepEqual(Object.entries(all).flatMap(([s, m]) => [...m.out, ...m.broken.map(b => `a word on two lines: ${b}`)].map(x => `${s}: ${x}`)), []);
    await NK.assertKeyless(ctx, assert);
  } finally { await ctx.close(); }
}); });
