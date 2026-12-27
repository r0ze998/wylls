// The guided first turns are readable (p3-onboarding-phone-readability, 2026-12-25): the real game page on the fixture
// server (server.mjs: a FIXTURE herald, no chain; ws07/nokey-page.mjs: no key). The states of screens/onboarding.mjs are put
// in the page's own store and drawn by the page: the walletless demo's guide (`d-`: its six steps, the goal after them, the
// finished game), its repeat in the village drawer, the instant-home guide (`h-`) and the first guide (`b-`); and the one
// objective on the map: the row of a phone's sheet at rest, the desktop's top strip. Measured in the browser at 390 x 844 and
// 1440 x 900 in both languages: nothing is cut, runs out of its box or lies over other words; words stand out from their
// ground (4.5:1); keys are large enough; every line and key can be brought clear of the bars. Muted; nothing is sent.
// (A conquest world's guide is screens/conquestguide.mjs.)
// Two faults are listed (test output) and must be gone under WANTED, the rules that mend them; they wait for a stylesheet this
// work could not touch (reports/p3-onboarding-phone-readability-1225.md): Japanese words broken over two lines in the
// sentences (never in a heading: screens/onboarding.mjs `whole`), and the phone's row that shortens its longest press with 「…」.
// KNOWN, let through: the browser's own phrase rule reads 「もう一度」 and 「という」 as two words each; and in the instant-home
// world, which nobody plays now, the phone's row shortens the English "Check what became of the scouts' order".
//   PORT=<port> (default: any free one)   SHOTS=<directory>   MODULE_FILE=<screens/onboarding.mjs to try instead>
import { describe, test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { chromium } from 'playwright-core';
import { startServer } from './server.mjs';
import * as NK from './ws07/nokey-page.mjs';
import { muted } from '../../scripts/browser/muted.mjs';

const WANTED = ':lang(ja) :is(.onboarding, .ob-repeat) { word-break: auto-phrase; } @media (max-width: 759px) { :lang(ja) .next-guide .next-row-t strong { font-size: var(--t2); } }';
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

/** state → what its card must hold (a selector), so that no state is measured in name only. A state with `map` has an objective too. */
const act = a => `[data-act="${a}"].primary`, order = (o, p = 'tile') => `[data-guide-order="${o}"][data-place="${p}"]`;
const STATES = {
  'd-build': [act('ob-go'), 'map', 'village'], 'd-build-waits': [act('ob-go'), 'map'], 'd-train': [act('ob-go'), 'map'], 'd-muster': [act('ob-go'), 'map'],
  'd-march-none': [`${act('next-army')}[data-holding="0"]`, 'map'], 'd-march-tired': [`${act('tab')}[data-tab="hosts"]`, 'map'], 'd-march-unread': [act('guide-open'), 'map'], 'd-march': [act('compose'), 'map', 'village'], 'd-march-plain': [act('compose'), 'map'],
  'd-castle': [act('compose'), 'map', 'village'], 'd-castle-tired': [act('ob-go'), 'map'], 'd-claim': [`${act('tab')}[data-tab="territory"]`, 'map'], 'd-claim-arrival': [`${act('tab')}[data-tab="territory"]`, 'map'],
  'd-goal': ['[data-demo-goal-guide]:not([data-demo-ended])'], 'd-claimed': [act('ob-dismiss')], 'd-won-march': [act('demo-again'), 'map'], 'd-lost': ['[data-demo-ended="lost"]', 'map'], 'd-won': ['[data-demo-ended="won"]', 'map'],
  'h-build': [`${act('tab')}[data-tab="holding"]`, 'map'], 'h-build-waits': ['.guide-build-clock', 'map'], 'h-scout-train': [act('home-scout-train'), 'map'], 'h-scout-muster': [act('home-scout-muster'), 'map'],
  'h-order-accepted': [order('accepted')], 'h-order-unknown': [order('unknown'), 'map'], 'h-order-held': [order('held')], 'h-order-failed': [order('sentFailed')], 'h-order-notsent': [order('notSent')], 'h-order-earlier': [`${order('unknown')}[data-carried="1"]`], 'h-order-place': [order('accepted', 'unknown')], 'h-order-place-open': [order('unknown', 'unknown')],
  'h-forming': ['.home-status + p + p.muted'], 'h-resting': ['.home-status'], 'h-ready': [act('explore-open'), 'map'], 'h-exploring': ['.home-status + p.muted', 'map'], 'h-explored': [act('settle-explore'), 'map'], 'h-explore-seen': [act('ob-seen'), 'map'], 'h-unread': ['.home-status'], 'h-busy': ['.home-status'],
  'h-march': [act('next-army'), 'map'], 'h-report-waits': ['.home-status'], 'h-report': [act('report-open'), 'map'], 'h-done': [act('ob-dismiss')],
  'b-welcome': [act('ob-seen')], 'b-join': [act('join-open')], 'b-join-waits': ['.ck-now .muted'], 'b-build': [act('ob-go'), 'map'], 'b-scout': [act('ob-go'), 'map'], 'b-practice': [act('practice-open'), 'map'], 'b-march': [act('ob-go'), 'map'], 'b-report-waits': ['.ck-now .muted', 'map'], 'b-report': [act('report-open'), 'map'], 'b-done': ['.ck-now'],
};
/** Put one state in the page's store, in the shapes the controller writes, and draw it at `where`: card | map | village. */
async function put([state, where]) {
  const { FS, invalidate } = await import('/frontier/fstate.mjs'), { FLAG } = await import('/frontier/onboarding.mjs');
  const keep = globalThis.__keep ??= { holdings: FS.holdings, provinces: new Map(FS.provinces), season: FS.season, citizen: FS.citizen, ui: FS.ui, land: FS.land };
  const h0 = keep.holdings[0], key = `${h0.p},${h0.q}`, home = keep.provinces.get(key), bell = FS.nowBell, now = Math.floor(FS.chain.now()), me = keep.citizen.faction, [world, ...rest] = state.split('-'), at = rest.join('-'), skip = (...a) => a.map(FLAG.skip);
  Object.assign(FS, { sample: false, demoEnded: null, localPlay: null, compose: null, explore: null, hand: null, report: null, practice: null, selected: null, orders: [], ownClashes: [], marches: [], homeGrant: null, inFlight: 0, homeActionBusy: false, exploreSeedReady: false, ownLand: null, land: keep.land, joinShut: true });
  const h = { ...h0, state: 2, flags: Number(h0.flags ?? 0) & ~2, queue: [], reserve: [0, 0, 0, 0, 0, 0, 0, 0], transit: [{ state: 0 }], production: h0.production.map(() => 0), explore: { ...h0.explore, state: 0 } };
  FS.holdings = [h]; FS.citizen = { ...keep.citizen, arrivals: 0, explores: 0 }; FS.season = { ...keep.season, programVersion: world === 'b' ? 1 : 2 };
  const stand = home.province.entries.find(e => e.unit === 0 && e.state === 1), scout = 6, mine = e => (BigInt(e.id) >> 32n) === (BigInt(stand.id) >> 32n), entries = home.province.entries.filter(e => !mine(e)), base = BigInt(stand.id) + 100n;
  FS.provinces = new Map(keep.provinces);
  const host = o => FS.provinces.set(key, { ...home, province: { ...home.province, resolvedNext: bell, entries: o ? [...entries, { ...stand, id: base + 1n, unit: 0, troops: 486000, staminaValue: 120, staminaBell: bell, readyBell: bell, ...o }] : entries } });
  const working = [{ kind: 1, arg: 0, delta: 12000n, doneAt: BigInt(now + 900) }], sent = pipeline => [{ entry: null, transit: { hostId: base + 1n, arriveBell: bell - 1 }, dest: { p: h.p, q: h.q, tile: 3 }, facts: { pipeline } }];
  host(null);
  let flags = [];
  if (world === 'd') {
    const goal = !/claim/.test(at) && at !== 'march-plain', castles = [0, 1, 2, 3, 4, 5].map(n => ({ nation: n, p: h.p, q: h.q, tile: 10 + n, holder: n === (me + 1) % 6 && at === 'goal' ? me : n }));
    FS.sample = { world: 'sample', demo: true, territory: { mode: 'arrival-control', authority: 'local-preview' }, ...(at === 'claim' ? { landClaim: true } : {}), ...(goal ? { goal: { kind: 'flag-castles', need: 3, holdBells: 20, castles }, camps: { v: 1, lootMilli: { food: 300, ore: 100, gold: 50 } } } : {}) };
    const n = { build: 0, 'build-waits': 0, train: 1, muster: 2, march: 3, 'won-march': 3, castle: 4, claim: 4, goal: 5, claimed: 5, lost: 5, won: 5 }[at.replace(/-(none|tired|unread|plain|arrival)$/, '')];
    flags = skip(...['build', 'train', 'muster', 'march', goal ? 'castle' : 'claim'].slice(0, n));
    if (at === 'build-waits') h.queue = working;
    if (at === 'muster') h.reserve = [486, 0, 0, 0, 0, 0, 0, 0];
    if (['march', 'march-plain', 'castle'].includes(at)) host({});
    if (at.endsWith('tired')) host({ staminaValue: 3 });
    if (at === 'march-unread') FS.provinces.delete(key);
    if (/won|lost/.test(at)) FS.demoEnded = { state: at.startsWith('won') ? 'won' : 'lost' };
    if (at === 'claimed') { const p = FS.provinces.get(key); FS.provinces.set(key, { ...p, sampleTerritory: { owners: Array(61).fill(255), history: [], changes: [{ tile: 3, from: 255, to: me, bell: bell - 1, reason: 'arrival', hostId: String(stand.id) }] } }); }
  }
  if (world === 'h') {
    const n = { build: 0, march: 2, report: 3, done: 4 }[at.split('-')[0]] ?? 1; flags = skip(...['build', 'scout', 'march', 'report'].slice(0, n));
    if (at === 'build-waits') { h.queue = working; h.flags |= 2; }
    if (at === 'scout-muster') h.reserve = [0, 0, 0, 0, 0, 0, 0, 0].map((_, i) => (i === scout ? 100 : 0));
    const o = { id: 'o999999', kind: 'train', unit: scout, n: 100, turn: bell, tile: { p: h.p, q: h.q, tile: h.tile } };
    if (at === 'order-accepted') FS.orders = [{ ...o, state: 'accepted' }];
    if (at === 'order-unknown') FS.orders = [{ ...o, state: 'refused', sent: true, code: 'Unconfirmed' }];
    if (at === 'order-earlier') FS.orders = [{ ...o, state: 'refused', sent: true, code: 'Unconfirmed', turn: bell - 3 }];
    if (at === 'order-held') FS.orders = [{ ...o, state: 'unconfirmed', code: 'LocalActUnconfirmed' }];
    if (at === 'order-failed') FS.orders = [{ ...o, state: 'refused', sent: true, code: 'TransactionFailed' }];
    if (at === 'order-notsent') FS.orders = [{ ...o, state: 'refused', sent: false, code: 'InsufficientStore' }];
    if (at === 'order-place') FS.orders = [{ ...o, state: 'accepted', tile: { ...o.tile, tile: h.tile + 1 } }];
    if (at === 'order-place-open') FS.orders = [{ ...o, state: 'refused', sent: true, code: 'Unconfirmed', tile: { ...o.tile, tile: h.tile + 1 } }];
    if (at === 'forming') host({ unit: scout, troops: 100000, state: 2, fromBell: bell + 1 });
    if (at === 'resting') host({ unit: scout, troops: 100000, readyBell: bell + 1234 });
    if (at === 'ready') host({ unit: scout, troops: 100000 });
    if (at === 'exploring' || at === 'explored') { h.explore = { ...h.explore, state: 1 }; FS.exploreSeedReady = at === 'explored'; }
    if (at === 'explore-seen') FS.citizen.explores = 1;
    if (at === 'unread') FS.provinces.delete(key);
    if (at === 'busy') FS.inFlight = 1;
    if (at.startsWith('report')) FS.marches = sent(at === 'report' ? 'resolved' : 'sealed');
  }
  if (world === 'b') {
    const n = { welcome: 0, join: 0, build: 0, scout: 1, practice: 2, march: 3, report: 4, done: 5 }[at.split('-')[0]]; flags = [...skip(...['build', 'scout', 'practice', 'march', 'report'].slice(0, n))];
    if (at === 'welcome') FS.citizen = null;
    if (at === 'welcome' || at.startsWith('join')) FS.holdings = [];
    if (at.startsWith('join')) FS.land = at === 'join' ? { stage: 'joined' } : { stage: 'ticket', ticket: { bell } };
    if (at === 'join-waits') FS.citizen.ticketBell = bell;
    if (at.startsWith('report')) FS.marches = sent(at === 'report' ? 'resolved' : 'sealed');
  }
  FS.ui = { ...keep.ui, dismissed: flags }; FS.tab = where === 'village' ? 'holding' : 'map'; FS.guideOpen = where === 'card'; FS.todoOpen = false;
  invalidate('map', 'panel', 'tabs', 'rail', 'chips');
  await new Promise(ok => requestAnimationFrame(() => requestAnimationFrame(ok)));
  // (a "first …" milestone's banner may stand over the card for some seconds: hud/milestones.mjs, not this surface's)
  FS.mileQueue = []; const mile = document.getElementById('mile-banner'); if (mile) mile.hidden = true;
  if (where !== 'map') return '';
  const { objectiveModel } = await import('/frontier/screens/onboarding.mjs'), o = objectiveModel(FS);
  // what the row must say: not the state before (the finished game has words of its own; and the demo's first build is
  // said on a phone as the building itself, app.mjs restNext)
  return FS.demoEnded || state === 'd-build' ? '' : o.go?.label ?? o.title;
}
/** What is wrong with `sel` as drawn (null: not there, or without `sign`); words broken over two lines, and words shortened with 「…」, apart. */
function measure([min, sel, sign, says]) {
  const root = [...document.querySelectorAll(sel)].find(e => e.getClientRects().length); if (!root || !root.textContent.includes(says) || (sign && !root.matches(sign) && !root.querySelector(sign))) return null;
  const box = root.closest('#panel-body') ?? root, B = box.getBoundingClientRect(), out = [], short = [], say = s => s.replace(/\s+/g, ' ').trim().slice(0, 50), all = q => [...root.querySelectorAll(q)];
  const shown = e => e.checkVisibility() && !e.closest('.visually-hidden') && e.getClientRects().length;
  const nodes = []; { const w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT); for (let n; (n = w.nextNode());) if (n.data.trim() && shown(n.parentElement)) nodes.push(n); }
  const rects = (n, a, b) => { const g = document.createRange(); if (a === undefined) g.selectNodeContents(n); else { g.setStart(n, a); g.setEnd(n, b); } return [...g.getClientRects()].filter(r => r.width > 1); };
  if (box.scrollWidth > box.clientWidth + 1) out.push(`scrolls sideways: ${box.scrollWidth} > ${box.clientWidth}`);
  if (document.documentElement.scrollWidth > innerWidth) out.push('the page is wider than the screen');
  const cut = nodes.filter(n => { for (let e = n.parentElement; e && e !== root.parentElement; e = e.parentElement) if (getComputedStyle(e).textOverflow === 'ellipsis' && e.scrollWidth > e.clientWidth) return short.push(say(n.data)); return false; });
  const words = nodes.filter(n => !cut.includes(n)).flatMap(n => rects(n).map(r => [r, n]));
  for (const [r, n] of words) {
    if (r.left < B.left - .5 || r.right > B.right + .5) out.push(`out of the box: ${say(n.data)}`);
    for (let e = n.parentElement; e && e !== box; e = e.parentElement) { const c = e.getBoundingClientRect(), s = getComputedStyle(e); if ((s.overflowX !== 'visible' || e.matches('button')) && (r.right > c.right + .5 || r.left < c.left - .5) || (s.overflowY !== 'visible' || e.matches('button')) && (r.bottom > c.bottom + 3 || r.top < c.top - 3)) out.push(`cut by ${e.className}: ${say(n.data)}`); }
  }
  words.forEach(([a, n], i) => { for (const [b, m] of words.slice(i + 1)) if (n !== m && Math.min(a.right, b.right) - Math.max(a.left, b.left) > 1 && Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 6) out.push(`words over words: ${say(n.data)} / ${say(m.data)}`); });
  // (against the worst colour of the grounds behind the words, down to the first opaque one)
  const lum = c => { const [r, g, b] = c.map(v => ((v /= 255) <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4)); return .2126 * r + .7152 * g + .0722 * b; };
  let least = 99;
  for (const n of nodes) {
    const ink = getComputedStyle(n.parentElement).color.match(/[\d.]+/g).map(Number), grounds = [];
    for (let e = n.parentElement; e; e = e.parentElement) { const s = getComputedStyle(e), full = (`${s.backgroundColor} ${s.backgroundImage}`.match(/rgba?\([^)]*\)/g) ?? []).map(c => c.match(/[\d.]+/g).map(Number)).filter(c => c.length === 3 || c[3] === 1); grounds.push(...full); if (full.length) break; }
    const worst = Math.min(...grounds.map(g => { const [x, y] = [lum(ink.slice(0, 3)), lum(g.slice(0, 3))].sort((i, j) => j - i); return (x + .05) / (y + .05); }));
    least = Math.min(least, worst); if (worst < 4.5) out.push(`contrast ${worst.toFixed(2)}: ${say(n.data)}`);
  }
  const keys = [...(root.matches('button') ? [root] : []), ...all('button, summary')].filter(shown);
  for (const k of keys) {
    const r = k.getBoundingClientRect(), on = b => Math.min(r.right, b.right) - Math.max(r.left, b.left) > 1 && Math.min(r.bottom, b.bottom) - Math.max(r.top, b.top) > 2, name = say(k.textContent) || k.dataset.act;
    if (r.width < min - .5 || r.height < min - .5) out.push(`a key of ${Math.round(r.width)} x ${Math.round(r.height)}: ${name}`);
    for (const [b, n] of words) if (!k.contains(n.parentElement) && on(b)) out.push(`${name} over words: ${say(n.data)}`);
    for (const o of keys) if (o !== k && on(o.getBoundingClientRect())) out.push(`${name} over a key: ${say(o.textContent)}`);
  }
  const seg = new Intl.Segmenter(document.documentElement.lang, { granularity: 'word' }), broken = [];
  for (const n of nodes) for (const s of seg.segment(n.data)) if (s.isWordLike && s.segment.length > 1 && !['もう一度', 'という'].includes(s.segment) && new Set(rects(n, s.index, s.index + s.segment.length).map(r => Math.round(r.top / 6))).size > 1) broken.push(`${n.parentElement.closest('h3, button, summary') ? 'HEADING OR KEY ' : ''}${s.segment} in ${say(n.data.slice(Math.max(0, s.index - 12)))}`);
  for (const e of [...(root.matches('button') ? [root] : []), ...all('p, li, h3, button, summary')].filter(shown)) {
    if (box !== root) e.scrollIntoView({ block: 'center' });
    const q = e.getBoundingClientRect();
    for (const y of [q.top + 3, (q.top + q.bottom) / 2, q.bottom - 3]) { const at = document.elementFromPoint((q.left + q.right) / 2, y); if (!e.contains(at) && !at?.contains(e)) out.push(`under ${at?.id || at?.className || at?.tagName}: ${say(e.textContent)}`); }
  }
  if (box !== root) box.scrollTop = 0;
  return { out: [...new Set(out)], short, broken: [...new Set(broken)], least, keys: keys.map(k => { const r = k.getBoundingClientRect(); return [say(k.textContent), Math.round(r.width), Math.round(r.height)]; }), text: root.innerText };
}

describe('the guided first turns', { concurrency: 6 }, () => { for (const [name, width, height, min] of [['phone', 390, 844, 44], ['desktop', 1440, 900, 24]]) for (const lang of ['ja', 'en']) for (const world of ['d', 'h', 'b']) {
  test(`${name}, ${lang}, ${{ d: 'the demo', h: 'an instant-home world', b: 'the first guide' }[world]}: every step can be read, every key pressed`, { timeout: 240_000 }, async t => {
    const phone = name === 'phone', ctx = await browser.newContext({ viewport: { width, height }, ...(phone ? { isMobile: true, hasTouch: true, deviceScaleFactor: 2 } : {}), locale: lang === 'ja' ? 'ja-JP' : 'en-US', timezoneId: 'UTC', reducedMotion: 'reduce' });
    try {
      await NK.prepare(ctx, srv.viewer, { lang }); await ctx.addInitScript(quiet);
      const page = await ctx.newPage(), errors = [], found = [], broken = [], left = [], short = [], log = {}; page.on('pageerror', e => errors.push(String(e)));
      if (process.env.MODULE_FILE) await page.route('**/frontier/screens/onboarding.mjs*', async r => r.fulfill({ contentType: 'text/javascript', body: await readFile(process.env.MODULE_FILE) }));
      await page.goto(`${NK.pageBase(port)}/frontier/index.html`);
      await page.waitForFunction(() => /\d/.test(document.getElementById('bell-chip')?.textContent ?? '') && document.body.dataset.stage !== 'loading', null, { timeout: 60_000 });
      await page.waitForTimeout(1500);
      // (put and measured in one go: the page reads its records again on its own time and may draw them over the state)
      await page.evaluate(`globalThis.__put = ${put}; globalThis.__measure = ${measure};`);
      const once = (state, where, sel, sign, wanted) => page.evaluate(async ([state, where, sel, sign, min, wanted]) => {
        const says = await __put([state, where]), m = __measure([min, sel, sign, says]); if (!m || !wanted) return [m, null];
        const e = new CSSStyleSheet(); e.replaceSync(wanted); document.adoptedStyleSheets = [e];   // (the page's CSP takes no <style>)
        const w = __measure([min, sel, sign, says]); document.adoptedStyleSheets = []; return [m, w];
      }, [state, where, sel, sign, min, wanted]);
      for (const [state, [sign, ...more]] of Object.entries(STATES)) if (state.startsWith(`${world}-`)) for (const where of ['card', ...more]) {
        const [sel, s] = where === 'card' ? ['#panel .onboarding', sign] : where === 'village' ? ['#panel .ob-repeat', '.primary'] : [phone ? '.next-guide, .next-ended' : '.strip-r .next-btn', null], id = `${state}, ${where}`;
        let m = null, w = null; for (let i = 0; i < 12 && !m; i++) { if (i) await page.waitForTimeout(250); [m, w] = await once(state, where, sel, s, lang === 'ja' ? WANTED : null); }
        if (!m) { found.push(`${id}: not on the screen`); continue; }
        log[id] = m; found.push(...m.out.map(x => `${id}: ${x}`), ...m.broken.filter(x => x.startsWith('HEADING')).map(x => `${id}: ${x}`)); broken.push(...m.broken.map(x => `${id}: ${x}`)); short.push(...m.short.map(x => `${id}: ${x}`));
        assert.doesNotMatch(m.text, /ウォレット|接続|サインアップ|登録|wallet|connect|sign.?up/i, id);
        if (SHOTS) { await page.evaluate(async ([x, q]) => { await __put(x); for (let e = document.querySelector(q); e; e = e.parentElement) e.scrollTo({ top: 0, behavior: 'instant' }); }, [[state, where], sel]); await page.screenshot({ path: `${SHOTS}/${name}-${lang}-${state}-${where}.png` }); }
        left.push(...[...(w ?? m).broken, ...(w ?? m).short.map(x => `shortened: ${x}`), ...(w ? w.out.map(x => `with the rule: ${x}`) : [])].map(x => `${id}: ${x}`).filter(x => !x.endsWith("shortened: Check what became of the scouts' order")));
      }
      const least = Math.min(...Object.values(log).map(m => m.least));
      if (SHOTS) await writeFile(`${SHOTS}/${name}-${lang}-${world}.json`, JSON.stringify({ found, broken, left, short, least, log }, null, 1));
      t.diagnostic(`${Object.keys(log).length} views; ${broken.length} words over two lines, ${left.length} faults with the wanted rule; shortened on the map: ${JSON.stringify(short)}; least contrast ${least.toFixed(2)}`);
      assert.deepEqual({ found, left, errors }, { found: [], left: [], errors: [] });
      await NK.assertKeyless(ctx, assert);
    } finally { await ctx.close(); }
  });
} });
