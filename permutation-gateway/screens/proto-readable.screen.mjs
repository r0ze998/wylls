// What the prototype rule "banners" says is readable (p3-proto-phone-readability, 2026-12-25): every piece hud/proto.mjs
// draws, on the real game page over the fixture server's sample world started with `claims` (server.mjs: a FIXTURE herald,
// no chain; ws07/nokey-page.mjs: no key): the score, the plate's lines, the guide's strip and card, a host's first button,
// the card 旗 in each of its forms, the lines on the new host's, the training's, the march's and the Scout's cards, the
// march order's line, the land of a tile and of a province. (Not seen by any player, so not here: its legend, map/legend.mjs has one of its own; and
// marchLine's `crowd`, the order card says that itself.) Each state is put in the page's own store in the
// shapes the world serves, and drawn by the page's own code. Measured at 390 x 844 and 1440 x 900 in both languages:
// nothing is cut, runs out of its box, lies over other words or is broken inside a word, keys are large enough and can be
// pressed, words stand out from their ground (4.5 : 1). Muted; nothing is signed or sent.
//   PORT=<port> (default: any free one)   SHOTS=<directory>   ONLY=<state,state>
//   SCREEN_FILE=<another proto.mjs, main's say>: to see the check find a fault
import { describe, test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { chromium } from 'playwright-core';
import { startServer } from './server.mjs';
import * as NK from './ws07/nokey-page.mjs';
import { still, until } from './until.mjs';
import { muted } from '../../scripts/browser/muted.mjs';

const { SHOTS = null, SCREEN_FILE } = process.env, ONLY = process.env.ONLY?.split(',') ?? null;
let srv, browser, port;
before(async () => {
  srv = await startServer({ port: Number(process.env.PORT ?? 0), keyless: true }); srv.stage('holding'); srv.live(true, { claims: true, paused: true });
  port = Number(new URL(srv.url).port); browser = await chromium.launch(muted(NK.launchOptions(port))); if (SHOTS) await mkdir(SHOTS, { recursive: true });
});
after(async () => { await browser?.close(); await srv?.close(); });

function quiet() {
  try { localStorage.setItem('ps-ffx:v1', JSON.stringify({ v: 1, muted: true })); localStorage.setItem('wylls-bgm:v1', JSON.stringify({ v: 1, on: false })); localStorage.setItem('wylls-bell:v1', JSON.stringify({ v: 1, on: false })); } catch { /* none */ }
  for (const C of [globalThis.AudioContext, globalThis.webkitAudioContext].filter(Boolean)) C.prototype.resume = () => Promise.resolve();
}

/** state → [what is measured, what must be there in it]. */
const POP = '#hand-pop[data-pop="banner"]', ORDER = '#panel-body .mc-proto', TILE = '.proto-tile, .proto-prov', BTN = '#hand .hand-proto';
const STATES = {
  'order-ok': [ORDER, '.mc-proto-price'], 'order-no': [ORDER, '.proto-tag'], 'order-own': [ORDER, '.proto-tag'], 'order-pole': [ORDER, '.proto-tag'], 'order-enemy': [ORDER, '.mc-proto-fc'], 'order-shift': [ORDER, '.mc-proto-fc'],
  'score': ['#proto-score', '.proto-ticker'], 'score-open': ['#proto-score', '.proto-ticker.open'],
  'plate': ['.plate-proto', '.pp-land'], 'plate-full': ['.plate-proto', '.pp-land'], 'plate-count': ['.plate-proto', '.pp-land'],
  'strip-form': ['.proto-strip', '.ps-t', 'phone'], 'strip-second': ['.proto-strip', '.ps-t', 'phone'], 'strip-march': ['.proto-strip', '.ps-t', 'phone'], 'strip-answer': ['.proto-strip', '.ps-t', 'phone'], 'strip-walk': ['.proto-strip', '.ps-t', 'phone'],
  'btn-go': [BTN, '.hand-word'], 'btn-wait': [BTN, '.hand-word'], 'btn-lag': [BTN, '.hand-word'], 'btn-take': [BTN, '.hand-word'], 'btn-pull': [BTN, '.hand-word'], 'btn-walk': [BTN, '.hand-word'], 'btn-worn': [BTN, '.hand-word'], 'btn-mate': [BTN, '.hand-word'], 'btn-none': [BTN, '.hand-word'],
  'raise': [POP, '[data-act="proto-raise"]'], 'raise-more': [POP, '.proto-full.open'], 'raise-short': [POP, '.proto-short'], 'raise-widen': [POP, '[data-act="proto-widen"]'], 'raise-wait': [POP, '.pop-why'],
  'take': [POP, '[data-act="proto-take"]'], 'take-wait': [POP, '.proto-count'], 'pull': [POP, '.pop-why'],
  'own': [POP, '[data-act="proto-tend"]'], 'own-more': [POP, '.proto-full.open'], 'own-threat': [POP, '.tone-bad'], 'own-pick': [POP, '[data-act="proto-dress-pick"][aria-pressed="true"]'], 'own-picked': [POP, '[data-act="proto-dress"]'], 'own-strike': [POP, '[data-act="proto-strike"]'], 'own-mate': [POP, '[data-act="proto-tend"]'],
  'none': [POP, '.pop-why'], 'none-wait': [POP, '.pop-rule'], 'none-asking': [POP, '.pop-rule'],
  'place-ok': ['#hand-pop .proto-place', '.proto-tag'], 'place-no': ['#hand-pop .proto-place', '.proto-tag'], 'place-own': ['#hand-pop .proto-place', '.proto-tag'], 'place-pole': ['#hand-pop .proto-place', '.proto-tag'],
  'train-why': ['#hand-pop .proto-place', '.proto-tag'], 'march-step': ['#hand-pop .proto-place', '.proto-tag'], 'armed': ['.hand-note-proto', '.an-best'], 'explore': ['#hand-pop .proto-place', '.proto-tag'], 'explore-none': ['#hand-pop .proto-place', '.proto-tag'],
  'tile-own': [TILE, '[data-act="proto-strike-tile"]'], 'tile-ask': [TILE, '[data-act="proto-strike"]'], 'tile-threat': [TILE, '.tone-bad'], 'tile-foe': [TILE, '.proto-line'], 'tile-village': [TILE, '.proto-line'], 'tile-open': [TILE, '.proto-line'], 'province': ['.proto-prov', '.ps-bar'],
  'guide-form': ['.proto-guide', '.checklist'], 'guide-answer': ['.proto-guide', '.checklist'], 'guide-walk': ['.proto-guide', '.checklist'],
};

/** And what no rule here mends: on a desktop the score (from the top) and "While you wait" (from the foot) share the left edge, and with much to wait for they meet. */
const LAYOUT = /^score(-open)?(-wanted)?: under ("While you wait"|waitp|STRONG)/;
/** What is left: it can only be mended in a stylesheet this change may not touch (reports/p3-proto-phone-readability-1225.md). Allowed as the page is, and must be gone under the rules below. */
const LEFT = [/^score(-open|-moving)?: contrast 4\.4\d: 1$/, /^own-strike: contrast 2\.\d+: /, /^(score|strip)[\w-]*: under the label: /, LAYOUT, /^btn-\w+: a word on two lines: /, /^plate-(full|count): (plate-proto is cut|out of its box|cut \()/];
const WANTED = `.pt-row.mine .pt-rank { color: inherit; } .hand-pop .btn.pop-danger { background: linear-gradient(180deg, #bf4a34, #9c3422); }
:lang(ja) :is(.hud-proto-chip, .hand-proto) { word-break: auto-phrase; }
@media (max-width: 759px) {
  body[data-proto="banners"] .proto-score { top: calc(var(--strip) + 92px); }
  html:lang(ja) .hand-proto .hand-fig .num { white-space: nowrap; overflow: visible; letter-spacing: -.05em; }
  html:lang(ja) .panel[data-sheet="peek"] .plate-proto { gap: 1px 3px; letter-spacing: -.035em; }
}`;
/** Put one state in the page's store and draw it. */
async function put(state) {
  const { FS, invalidate } = await import('/frontier/fstate.mjs'), pm = await import('/frontier/proto/hand-model.mjs'), P = FS.proto, wait = ms => new Promise(ok => setTimeout(ok, ms));
  const open = act => { const b = document.createElement('button'); b.dataset.act = act; b.hidden = true; document.body.append(b); b.click(); b.remove(); };
  const K = globalThis.__keep ??= { me: structuredClone(P.me), lands: structuredClone([...P.lands]), provinces: new Map(FS.provinces), claims: P.claims, sample: FS.sample, marches: FS.marches, standings: structuredClone(P.standings) };
  const [h] = FS.holdings, key = `${h.p},${h.q}`, bell = FS.nowBell, r = bell - 1, is = (...x) => x.some(y => state === y || state.startsWith(`${y}-`));
  const pv = K.provinces.get(key), mine = pv.province.entries.find(e => e.state === 1 && e.faction === 0 && e.unit === 0), scout = pv.province.entries.find(e => e.state === 1 && e.faction === 0 && e.unit === 6), id = String(is('explore') ? scout.id : mine.id);
  // (the clock runs in it at its own pace, so that each count carries its clock time; the widest figures the rule gives)
  FS.sample = { ...K.sample, paused: false, rate: 1 }; FS.marches = is('armed', 'strip', 'march-step', 'guide') ? [] : K.marches;
  const me = P.me = structuredClone(K.me); P.lands = new Map(structuredClone(K.lands)); P.previews = new Map(); P.promised = new Map(); P.log = []; P.ask = null; P.tickerOpen = state === 'score-open'; P.guide = { threat: false, walked: false }; P.marchBest = null; P.standings = structuredClone(K.standings); P.standings.nations.forEach((n, i) => { n.share = [.263, .101, .247, .152, .118, .119][i]; });
  const land = P.lands.get(key), other = P.lands.get('1,1'); for (const l of P.lands.values()) l.resolvedNext = r;
  const at = 41, patch = [41, 40, 42, 33, 34, 48, 49, 50, 51], act = { host: id, p: h.p, q: h.q, tile: at, unit: 0, stands: true, raise: null, onPole: null, fell: null, tend: [], dress: [] };
  me.hosts = [act]; me.works = 12;
  const banner = (l, more) => { const b = { slot: 5, pole: at, nation: 0, holder: me.holder, tiles: patch, raisedTurn: r - 5, tendedTurn: r - 5, firm: true, border: [], frayed: false, walkDue: r + 427, strikeAt: null, dressedToday: false, elbowLockedUntil: null, contested: null, ...more }; l.banners.push(b); for (const t of b.tiles) l.claim[t] = 16 + b.slot; return b; };
  const own = (more = {}, slot = 5) => { const b = banner(land, { slot, ...more }); me.banners.push({ p: h.p, q: h.q, slot, pole: b.pole, tiles: b.tiles.length, frayed: b.frayed }); return b; };
  const away = () => { banner(other, { slot: 6, pole: 47, tiles: [47, 46, 48] }); me.banners.push({ p: 1, q: 1, slot: 6, pole: 47, tiles: 3, frayed: false }); };
  const threat = { host: '1', nation: 5, sinceTurn: r - 2, canTakeAtTurn: r + 36, onlyPull: null };
  // (under a march order the army stays where the order found it: the page closes the card of an army that has moved — screens/march.mjs draftHostNow)
  let pop = null, hand = {}, place = null, selected = null, tile = is('tile', 'province') ? h.tile : is('order') ? FS.compose.host.tile : at;
  const can = { ok: true, size: 10, tiles: [...patch, 32], trail: [32, 24], price: 24, waitTurns: 0 };
  if (is('plate-full', 'plate-count', 'strip-answer')) { me.tiles = 127; me.villageTiles = 19; me.perTurn = 127; me.shareOfNation = .124; own(); me.nextPrice = 24; me.cap = 9; }
  if (is('plate-full', 'plate-count')) while (me.banners.length < 9) me.banners.push({ p: me.banners.length < 2 ? h.p : 1, q: me.banners.length < 2 ? h.q : 1, slot: 7 + me.banners.length, pole: 0, tiles: 12, frayed: false });
  if (state === 'plate-count') P.plateShown = 119; else P.plateShown = me.tiles;
  if (is('strip-second')) own();
  if (is('strip-march', 'march-step', 'armed')) { own(); own({ slot: 7, pole: 56, tiles: [56, 57, 58] }, 7); }
  if (is('strip-answer', 'guide-answer')) { own({ contested: threat }); P.guide.threat = true; }
  if (is('strip-walk', 'guide-walk')) { own(); own({ slot: 7, pole: 56, tiles: [56, 57, 58] }, 7); away(); P.guide.threat = true; }
  if (is('btn-go', 'raise')) act.raise = can;
  if (is('btn-wait', 'raise-wait')) act.raise = { ...can, ok: false, code: 'StandLonger', need: { tolls: 12, atTurn: r + 12 }, atTurn: r + 12 };
  if (is('btn-lag')) act.raise = { ...can, ok: false, code: 'StandLonger', need: {}, atTurn: null };
  if (is('raise-short')) P.promised.set(`${h.p},${h.q},${at}`, { size: 12, tiles: [...patch, 32, 7, 26], turn: bell });
  if (is('raise-widen')) { own({ pole: 56, tiles: [56, 57, 58, 50] }); act.dress = [{ slot: 5, tiles: [49, 51], code: null }]; }
  if (is('btn-take', 'btn-pull', 'take', 'pull')) { banner(land, { nation: 5, holder: '2,-1,5' }); act.fell = { slot: 5, ok: !is('take-wait'), canTake: !is('btn-pull', 'pull'), ...(is('take-wait') ? { code: 'StandLonger', atTurn: r + 72 } : {}), onlyPull: is('btn-pull', 'pull') ? 'cap' : null }; me.cap = 5; }
  if (is('btn-walk', 'btn-worn', 'own') && state !== 'own-mate') {
    own(state === 'btn-worn' ? { frayed: true, strikeAt: r + 72 } : state === 'own-threat' ? { contested: threat, border: [1] } : is('own-more') ? { firm: false, walkDue: r + 40, tendedTurn: r - 104, border: [1], elbowLockedUntil: r + 432 } : {});
    act.tend = [is('own-more') ? { slot: 5, ok: false, code: 'NotArrivedSince' } : { slot: 5, ok: true, paysToday: true }]; act.dress = [is('own-more') ? { slot: 5, tiles: [], code: null } : { slot: 5, tiles: [32, 24], code: null }];
  }
  if (is('btn-mate', 'own-mate')) { banner(land, { holder: '2,-1,5' }); act.tend = [{ slot: 5, ok: state === 'own-mate', code: 'NotArrivedSince' }]; }
  if (is('btn-none', 'none') && state !== 'none-asking') act.raise = null;
  if (is('raise', 'take', 'pull', 'own', 'none')) pop = 'banner';
  if (is('raise-more', 'own-more')) hand.more = true;
  if (is('own-pick', 'own-picked')) hand.pick = { kind: 'dress', tiles: [{ p: h.p, q: h.q, tile: 32 }], origin: { p: h.p, q: h.q, tile: at }, max: 1, label: () => '', token: `t-${state}`, external: false };
  if (is('own-picked')) hand.tile = 32;
  if (is('own-strike')) hand.strike = true;
  if (is('place', 'train')) place = is('train') ? 'train' : 'muster';
  if (is('place-own')) own();
  if (is('place-pole')) banner(land, { nation: 5, holder: '2,-1,5' });
  if (is('train')) hand.protoWhy = 'walk';
  if (is('march-step')) pop = 'march';
  if (is('armed')) P.marchBest = { host: id, p: 1, q: 1, tile: 40, size: 12, r };
  if (is('explore')) { pop = 'explore'; me.exploreLeftToday = is('explore-none') ? 0 : 3; }
  if (is('tile-own', 'tile-ask', 'tile-threat')) { own(is('tile-threat') ? { frayed: true, strikeAt: r + 72, contested: threat, border: [1] } : { firm: false, walkDue: r + 40, tendedTurn: r - 104, border: [1] }); selected = { p: h.p, q: h.q, idx: at }; if (state === 'tile-ask') P.ask = `${h.p},${h.q},5`; }
  if (is('tile-foe')) { banner(land, { nation: 5, holder: '2,-1,5', contested: { ...threat, nation: 0 } }); selected = { p: h.p, q: h.q, idx: at }; }
  if (is('tile-village')) selected = { p: h.p, q: h.q, idx: 6 };
  if (is('tile-open')) selected = { p: h.p, q: h.q, idx: 45 };
  if (is('province')) { selected = { p: 2, q: -1 }; P.lands.get('2,-1').paid = [16, 9, 5, 8, 4, 19]; P.lands.get('2,-1').counted = [16, 9, 5, 8, 4, 0]; }
  FS.provinces = new Map(K.provinces); FS.provinces.set(key, { ...pv, province: { ...pv.province, resolvedNext: bell, entries: pv.province.entries.map(e => (e === mine ? { ...e, tile, unit: 0, staminaValue: 120, staminaBell: bell } : e)) } });
  if (is('order')) {
    const c = FS.compose, d = c.dest, l = P.lands.get(`${d.p},${d.q}`) ?? structuredClone(other); P.lands.set(`${d.p},${d.q}`, l); l.resolvedNext = r; c.protoShift = null;
    // (the turn the order arrives in, as the page's own line says it)
    globalThis.__W ??= Number(document.querySelector('#panel-body .mc-proto')?.textContent.match(/\d+/)?.[0]);
    l.banners = l.banners.filter(b => b.slot !== 9); if (l.claim[d.tile] === 25) l.claim[d.tile] = 255;
    if (is('order-own')) { banner(l, { slot: 9, pole: 60, tiles: [d.tile, 60, 59] }); me.banners.push({ p: d.p, q: d.q, slot: 9, pole: 60, tiles: 3 }); }
    if (is('order-pole')) banner(l, { slot: 9, nation: 5, holder: '2,-1,5', pole: d.tile, tiles: [d.tile, 60, 59] });
    P.previews.set(pm.previewKey(FS, { host: String(c.host.id), p: d.p, q: d.q, tile: d.tile }), { at: Date.now(), answer: is('order-no') ? { ok: false, code: 'NotHere', need: { why: 'muster' } } : is('order-enemy') ? { ok: false, code: 'NotOpen', need: { why: 'enemy' } } : { ...can, waitTurns: 12 } });
    if (is('order-shift')) c.protoShift = { from: globalThis.__W - 1, to: globalThis.__W };
    if (is('order-enemy')) { const { forecastKey } = await import('/frontier/hud/forecast.mjs'); c.forecast = { ok: true, runs: 12, troops: { min: 100, max: 580, start: 600 }, fates: { Stays: 4, Destroyed: 8 }, key: forecastKey(c), rev: c.forecast?.rev }; }
  } else {
    if (FS.compose) FS.compose = null;
    FS.selected = selected ?? (is('btn', 'raise', 'take', 'pull', 'own', 'none', 'strip', 'armed', 'march', 'explore') ? { p: h.p, q: h.q, idx: is('explore') ? h.tile : at } : place ? { p: h.p, q: h.q, idx: h.tile } : null);
    FS.hand = is('score', 'plate', 'tile', 'province', 'guide') ? null : place ? { ...hand, holding: 0, pop: place, unit: 0 } : { ...hand, host: id, pop };
    const hd = is('raise', 'own', 'none', 'btn') ? { host: id, p: h.p, q: h.q, tile: at } : null;
    if (hd && !act.raise) P.previews.set(pm.previewKey(FS, hd), { at: Date.now(), answer: state === 'none-wait' ? { ok: false, code: 'StandLonger', need: { tolls: 12 }, size: 10 } : state === 'none-asking' ? null : { ok: false, code: 'CapReached', need: { cap: 5, held: 5 } } });
    if (hd && state !== 'none-asking' && is('btn-none', 'none')) act.raise = state === 'none-wait' ? null : { ok: false, code: 'CapReached', need: { cap: 5, held: 5 } };
    if (is('place')) { const hm = await import('/frontier/hud/hand.mjs'), m = hm.handModel(FS), x = m && hm.musterPlace(FS, m); if (x) P.previews.set(pm.previewKey(FS, x), { at: Date.now(), answer: is('place-ok') ? { ...can, waitTurns: 12 } : is('place-no') ? { ok: false, code: 'TooFew', need: { troops: 500 } } : { ok: false, code: 'NotOpen', need: { why: 'banner', slot: 5 }, p: x.p, q: x.q, tile: at } }); }
  }
  const want = is('guide') ? 'guide-open' : null; if (want) open(want);
  invalidate('rail', 'panel', 'map'); await new Promise(ok => requestAnimationFrame(() => requestAnimationFrame(ok))); await wait(is('guide') ? 350 : 140);
}

/** What is wrong with the pieces of the prototype on the screen: keys under `min` px, words cut, over others, broken, faint, or under something. */
function measure([sel, min]) {
  const out = [], say = t => String(t).replace(/\s+/g, ' ').trim().slice(0, 60), seen = e => e.checkVisibility({ visibilityProperty: true }) && e.getClientRects().length && !e.closest('.visually-hidden') && !(e.closest('.pt-rows')?.querySelector('.pt-row')?.getAnimations().length); // (the closed score's gliding row passes behind its frame's edge)
  const roots = [...document.querySelectorAll(sel)].filter(seen); if (!roots.length) return null;
  const all = q => roots.flatMap(r => [...(r.matches(q) ? [r] : []), ...r.querySelectorAll(q)]).filter(seen);
  const nodes = []; for (const r of roots) { const w = document.createTreeWalker(r, NodeFilter.SHOW_TEXT); for (let n; (n = w.nextNode());) if (n.data.trim() && seen(n.parentElement)) nodes.push(n); }
  const rects = (n, a = 0, b = n.data.length) => { const g = document.createRange(); g.setStart(n, a); g.setEnd(n, b); return [...g.getClientRects()].filter(r => r.width > 1); };
  if (document.documentElement.scrollWidth > innerWidth) out.push('the page is wider than the screen');
  for (const r of roots) { const b = r.getBoundingClientRect(); if (b.left < -1 || b.right > innerWidth + 1) out.push(`off the screen: ${say(r.textContent)}`); if (r.scrollWidth > r.clientWidth + 1 && r.clientWidth) out.push(`${r.className || r.id} is cut or scrolls sideways: ${r.scrollWidth} > ${r.clientWidth}`); }
  const words = nodes.flatMap(n => rects(n).map(r => [r, n]));
  words.forEach(([a, n], i) => {
    const b = (n.parentElement.closest('button, li, .proto-tag, section, .plate-proto') ?? n.parentElement).getBoundingClientRect();
    // (a closing bracket at a line's end is half air: with an Android phone's font it reaches 1.5 px over)
    if (a.left < b.left - 1 || a.right > b.right + 2) out.push(`out of its box by ${Math.max(b.left - a.left, a.right - b.right).toFixed(1)}: ${say(n.data)}`);
    for (const [c, m] of words.slice(i + 1)) if (n !== m && Math.min(a.right, c.right) - Math.max(a.left, c.left) > 1 && Math.min(a.bottom, c.bottom) - Math.max(a.top, c.top) > 4) out.push(`words over words: ${say(n.data)} / ${say(m.data)}`);
  });
  for (const e of all('*')) if (e.clientWidth && getComputedStyle(e).overflowX !== 'visible' && (e.scrollWidth > e.clientWidth + 1)) out.push(`cut (${e.clientWidth} of ${e.scrollWidth}): ${e.className}: ${say(e.textContent)}`);
  const seg = new Intl.Segmenter(document.documentElement.lang, { granularity: 'word' });
  for (const n of nodes) for (const w of seg.segment(n.data)) if (w.isWordLike && w.segment.length > 1 && new Set(rects(n, w.index, w.index + w.segment.length).map(r => Math.round(r.top / 6))).size > 1) out.push(`a word on two lines: ${w.segment} in ${say(n.data)}`);
  // contrast: the words' colour over every painted ground below them, the worst colour of a pattern
  const cv = document.createElement('canvas').getContext('2d', { willReadFrequently: true });
  const rgba = c => { cv.clearRect(0, 0, 1, 1); cv.fillStyle = c; cv.fillRect(0, 0, 1, 1); const d = cv.getImageData(0, 0, 1, 1).data; return [d[0], d[1], d[2], d[3] / 255]; };
  const over = (t, u) => [0, 1, 2].map(i => t[i] * t[3] + u[i] * (1 - t[3])), lum = c => c.slice(0, 3).map(v => (v /= 255) <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4).reduce((s, v, i) => s + v * [.2126, .7152, .0722][i], 0);
  const ratio = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + .05) / (y + .05); };
  let low = 99;
  for (const e of new Set(nodes.map(n => n.parentElement))) {
    if (e.closest('[aria-disabled="true"], .off')) continue;
    const ink = rgba(getComputedStyle(e).color), under = []; let fade = 1, shut = false;
    for (let p = e; p; p = p.parentElement) { const s = getComputedStyle(p); fade *= Number(s.opacity); if (!shut) { const img = (s.backgroundImage.match(/rgba?\([^)]*\)|color\([^)]*\)/g) ?? []).map(rgba); if (img.length) { under.push(img); shut = img.every(c => c[3] === 1); } if (!shut) { const c = rgba(s.backgroundColor); if (c[3]) { under.push([c]); shut = c[3] === 1; } } } }
    let grounds = [[70, 90, 60]]; for (const layer of under.reverse()) grounds = layer.flatMap(c => grounds.slice(0, 8).map(g => over(c, g)));
    ink[3] *= fade; const k = Math.min(...grounds.map(g => ratio(over(ink, g), g))); low = Math.min(low, k);
    if (k < 4.5) out.push(`contrast ${k.toFixed(2)}: ${say(e.textContent)}`);
  }
  // (the score's own frame lets the page's other boxes over it: each of its words is asked, not only the middle of a line)
  const wait = document.querySelector('.rail .waitp'); if (wait && roots[0].id === 'proto-score') for (const [a, n] of words) for (const w of wait.querySelectorAll('.waitp-tab, .waitp-body')) { const b = w.getBoundingClientRect(); if (Math.min(a.right, b.right) - Math.max(a.left, b.left) > 1 && Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 2) out.push(`under "While you wait": ${say(n.data)}`); }
  // (the label of the design lies over whatever stands under it and lets a press through: its place is asked, not a hit)
  const chip = document.getElementById('proto-chip')?.getBoundingClientRect();
  if (chip?.width) for (const [a, n] of words) if (Math.min(a.right, chip.right) - Math.max(a.left, chip.left) > 1 && Math.min(a.bottom, chip.bottom) - Math.max(a.top, chip.top) > 2) out.push(`under the label: ${say(n.data)}`);
  for (const k of all('button, summary, a[href]')) { const r = k.getBoundingClientRect(), more = k.matches('.proto-ticker') ? k.parentElement.querySelector('div[data-act="proto-ticker"]')?.getBoundingClientRect() : null; if (r.width < min - .5 || (more ? more.bottom - r.top : r.height) < min - .5) out.push(`a key of ${Math.round(r.width)} x ${Math.round(r.height)}: ${say(k.textContent) || k.getAttribute('aria-label')}`); }
  for (const e of all('button, p, h3, h4, li, .proto-tag, .pop-title')) {
    e.scrollIntoView({ block: 'nearest' }); let q = [...e.getClientRects()].find(r => r.width > 1); if (!q) continue;
    const blocked = () => (e.matches('button') ? [.15, .5, .85] : [.5]).map(f => document.elementFromPoint(q.left + q.width / 2, q.top + q.height * f)).find(x => !e.contains(x) && !x?.contains(e));
    let hit = blocked(); if (hit !== undefined) { e.scrollIntoView({ block: 'center' }); q = [...e.getClientRects()].find(r => r.width > 1); hit = blocked(); }
    if (hit !== undefined && getComputedStyle(e).pointerEvents !== 'none') out.push(`under ${hit?.id || hit?.className?.baseVal || hit?.className || hit?.tagName}: ${say(e.textContent)}`);
  }
  return { out: [...new Set(out)], low: Math.round(low * 100) / 100, text: roots.map(r => r.innerText).join('\n') };
}

describe('the prototype rule "banners"', { concurrency: 4 }, () => { for (const [name, width, height, min] of [['phone', 390, 844, 44], ['desktop', 1440, 900, 24]]) for (const lang of ['ja', 'en']) test(`${name}, ${lang}`, { timeout: 180_000 }, async t => {
  const phone = min === 44, ctx = await browser.newContext({ viewport: { width, height }, ...(phone ? { isMobile: true, hasTouch: true, deviceScaleFactor: 2 } : {}), locale: lang === 'ja' ? 'ja-JP' : 'en-US', reducedMotion: 'reduce' });
  try {
    await NK.prepare(ctx, srv.viewer, { lang }); await ctx.addInitScript(quiet); ctx.setDefaultTimeout(15_000);
    const page = await ctx.newPage(), errors = [], posts = [], found = [], log = {}; page.on('pageerror', e => errors.push(`${e.stack}`.slice(0, 400)));
    page.on('request', r => { if (r.method() === 'POST') posts.push(new URL(r.url()).pathname); });
    if (SCREEN_FILE) await page.route('**/frontier/hud/proto.mjs*', async r => r.fulfill({ contentType: 'text/javascript', body: await readFile(SCREEN_FILE) }));
    await page.goto(`${NK.pageBase(port)}/frontier/index.html`, { timeout: 60_000 });
    await until(page, async () => { const { FS } = await import('/frontier/fstate.mjs'); return document.body.dataset.stage !== 'loading' && FS.proto?.me && FS.proto.standings && FS.proto.lands.size >= 3 && FS.holdings?.length && FS.provinces.has('2,0') && FS.provinces.has('1,1'); }, null, { timeout: 60_000 });
    await page.waitForTimeout(1500);
    const states = Object.entries(STATES).filter(([s, [, , only]]) => (!ONLY || ONLY.includes(s)) && (!only || phone));
    const press = async s => { const k = page.locator(s).first(); await (phone ? k.tap() : k.click()); };
    const hold = () => still(page);
    const look = async (state, label = state) => {
      const [sel, must] = STATES[state]; let m = null;
      for (let i = 0; i < 6 && !m; i++) { await page.evaluate(put, state); if (await page.locator(sel).locator(must).count() || await page.locator(sel).and(page.locator(must)).count()) m = await page.evaluate(measure, [sel, min]); }
      if (SHOTS) await page.screenshot({ path: `${SHOTS}/${name}-${lang}-${label}${m ? '' : '-MISSING'}.png` });
      if (!m) { found.push(`${label}: ${must} is not on the screen`); return; }
      log[label] = m; found.push(...m.out.map(x => `${label}: ${x}`));
    };
    // the march order: the page's own, to a tile of the village's own province; its turn of arrival is worked out before the reads are held
    if (states.some(([s]) => s.startsWith('order'))) {
      await press('[data-tab="hosts"]:visible'); await press('#panel-body button[data-act="compose"]:not([disabled])');
      await page.evaluate(() => { const f = document.querySelector('form[data-form="dest"]'); f.querySelector('[name=p]').value = 2; f.querySelector('[name=q]').value = 0; f.querySelector('[name=tile]').value = 41; f.requestSubmit(); });
      await page.locator('#panel-body .mc-proto').first().waitFor({ state: 'attached' });
      const grip = page.locator('[data-sheet-handle]'); if (await grip.isVisible()) for (let i = 0; i < 3 && (await page.locator('#panel').getAttribute('data-sheet')) !== 'full'; i++) { await grip.click(); await page.waitForTimeout(350); }
    }
    await hold();
    // (the held reads bring the page's own "could not reach" line: it is not the prototype's)
    await page.evaluate(() => { const x = new CSSStyleSheet(); x.replaceSync('.banner { display: none !important; }'); document.adoptedStyleSheets = [...document.adoptedStyleSheets, x]; });
    const guide = ([s]) => s.startsWith('guide');
    for (const [s] of states.filter(x => !guide(x))) {
      await look(s);
      // the closed score as it stands with motion on (one row that glides): the check itself runs with motion off
      if (phone && s === 'score') { await page.emulateMedia({ reducedMotion: 'no-preference' }); await look(s, 'score-moving'); await page.emulateMedia({ reducedMotion: 'reduce' }); }
    }
    // what only a stylesheet can mend: there as the page is, gone under the rules below
    const left = found.filter(x => LEFT.some(l => l.test(x))), rest = found.filter(x => !left.includes(x)); found.splice(0);
    await page.evaluate(css => { const x = globalThis.__wanted = new CSSStyleSheet(); x.replaceSync(css); document.adoptedStyleSheets = [...document.adoptedStyleSheets, x]; }, WANTED);
    for (const s of new Set(left.map(x => x.split(':')[0].replace('-moving', '')))) await look(s, `${s}-wanted`);
    if (!phone) found.splice(0, found.length, ...found.filter(x => !LAYOUT.test(x)));
    found.push(...rest);
    // (the guide's card opens the drawer, which stays open: last)
    await page.evaluate(() => globalThis.__wanted.replaceSync('')); for (const [s] of states.filter(guide)) await look(s);
    for (const x of left) t.diagnostic(`left to a stylesheet: ${x}`);
    if (SHOTS) await writeFile(`${SHOTS}/${name}-${lang}.json`, JSON.stringify({ found, left, log }, null, 1));
    assert.deepEqual([...new Set(found)], []);
    for (const m of Object.values(log)) assert.doesNotMatch(m.text, /ウォレット|接続|サインアップ|登録|wallet|connect|sign.?up/i);
    assert.deepEqual([errors, posts], [[], []]);
    await NK.assertKeyless(ctx, assert);
  } finally { await ctx.close(); }
}); });
