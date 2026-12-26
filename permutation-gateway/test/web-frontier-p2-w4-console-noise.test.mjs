// p2-w4-console-noise-cleanup (2026-12-23; the first-5-minute audit, reports/p2-first-5min-playtest-audit-1223.md §4–§6):
// a HEALTHY World 4 page logged 22 (desktop) / 34 (phone) failed requests, and three small controls misled.
//
//   N1  /h/overview2/{6..15}/latest.bin 404   the season record counts 0 Provinces in rings 6–15; the herald's fold lists
//       a ring only once a Province of it is on chain. Such a ring is not asked (map/overviews.mjs ringEmpty).
//   N2  /gw/f/goals/state 409                 the relay names an answer file no judge has written: an expected state, now
//       a 200 `{ok: false, code: 'WorldGoalsNotYet'}` (routes/world-goals.mjs) the page reads by name (probeGoals).
//   N3  /gw/f/devnet-play/act/context 503     the research card's read under a throttled public RPC: the gateway side is
//       tested in web-frontier-devnet-research.test.mjs and frontier-devnet-act-context-reads.test.mjs.
//   N4  /gw/f/prize 404                       the gateway's info says it has no prize pool (`feeds.prize` false): not asked.
//   N5  /coop/config, /coop/outcomes 404      read when their card is first DRAWN, not at the page's start.
//   U1  the map's World button                pressed (`aria-pressed`, `data-at-world`) while the map rests on the world
//       view, and a press that moves nothing answers (`data-flash`).
//   U2  the demo's "Start over"               at least 28 px high.
//   U3  the phone sheet's close button        no longer lies on the handle.
//
// THIS FILE MAKES NO KEY: pure modules over stand-in fetches and a stub DOM, and reads of source text. No page, no
// browser, no network, no process.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { mkdtemp, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { readOverviews, overviewRefused, forgetOverviewRefusals, ringEmpty } from '../../permutation-server/web/frontier/map/overviews.mjs';
import { worldOf, overviewRings } from '../../permutation-server/web/frontier/map/world.mjs';
import { probeGoals, GOALS_NOT_YET, goodAnswer } from '../../permutation-server/web/frontier/hud/worldgoals.mjs';
import { worldGoalsRoutes, WORLD_GOALS_ROUTE, WORLD_GOALS_NOT_YET, worldGoalsNotYet, servableGoals } from '../src/frontier/routes/world-goals.mjs';
import { devnetPlayOf } from '../../permutation-server/web/frontier/fdevnetplay.mjs';
import { DEVNET_ACT_INFO_SCHEMA, DEVNET_ACT_NAMES } from '../../permutation-server/web/frontier/flocalplay-act.mjs';
import * as CB from '../../permutation-server/web/frontier/hud/coopboard.mjs';
import * as CT from '../../permutation-server/web/frontier/hud/coopoutcomes.mjs';
import { renderCoopSlot, coopDestinations } from '../../permutation-server/web/frontier/hud/coopentry.mjs';
import { FrontierMap } from '../../permutation-server/web/frontier/map/fmap.mjs';
import { encode } from '../../permutation-server/web/sdk/base58.mjs';

const read = rel => readFileSync(new URL(rel, import.meta.url), 'utf8');
const tick = async (n = 3) => { for (let i = 0; i < n; i++) await new Promise(r => setTimeout(r, 0)); };

// ------------------------------------------------------------------ N1 the overviews of rings with no Province

/** World 4's season record as its herald served it on 2026-12-23: 16 seeded rings, Provinces on chain in rings 0–5 only. */
const W4_COUNTS = [1, 6, 12, 18, 17, 13, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0];
const w4Record = (ringProvinces = W4_COUNTS) => ({ rings: ringProvinces.map((_, d) => ({ d, seed: 'ab'.repeat(32) })), ringsOpened: ringProvinces.length, rMax: 16, ringProvinces });
/** The herald as World 4's answers: a ring with no Province on chain is 404 NoSuchRing (the client's `NotFound`). */
function herald(counts) {
  const calls = [];
  const answer = ring => ((counts()[ring] ?? 0) > 0 ? { ok: true, ring, bell: 0, provinces: [] } : { ok: false, code: 'NotFound', error: 'HTTP 404', httpStatus: 404 });
  return { calls, h: { overview: async ring => { calls.push(ring); return answer(ring); }, overview2: async ring => { calls.push(ring); return answer(ring); } } };
}
const stateOf = record => ({ world: worldOf(record), overviews: new Map(), overviewTaken: new Map(), holdings: [] });

test('N1: World 4\'s page asks the overview of rings 0–5 only — rings 6–15 hold no Province and are not asked (it was ten 404s per load)', async () => {
  const FS = stateOf(w4Record()), s = herald(() => W4_COUNTS);
  assert.deepEqual(overviewRings(FS.world, FS.overviewTaken), [...Array(16).keys()], 'the page still WANTS all sixteen: every one is seeded and open');
  const got = await readOverviews(FS, { herald: s.h, v2: true });
  assert.deepEqual(s.calls.sort((a, b) => a - b), [0, 1, 2, 3, 4, 5], 'only the rings with land on chain');
  assert.deepEqual(got, [...Array(6).fill(true), ...Array(10).fill(false)], 'a caller is answered false for an empty ring, as after a 404');
  for (let d = 6; d < 16; d++) { assert.equal(ringEmpty(FS.world, d), true); assert.equal(overviewRefused(FS, d), true, `ring ${d}: nothing is coming, and the reach list is told so`); }
  for (let d = 0; d < 6; d++) assert.equal(overviewRefused(FS, d), false);
  // every later poll (a new world object, the same extent), and an explicit re-read: still nothing asked for them
  const before = s.calls.length;
  FS.world = worldOf(w4Record());
  await readOverviews(FS, { herald: s.h, v2: true, rings: [6, 7, 15] });
  forgetOverviewRefusals(FS);
  await readOverviews(FS, { herald: s.h, v2: true, rings: [6, 15] });
  assert.equal(s.calls.length, before, 'no request for an empty ring, whoever asks');
});

test('N1: the first Province on chain in a ring changes its count, and the ring is asked then', async () => {
  let counts = W4_COUNTS;
  const FS = stateOf(w4Record()), s = herald(() => counts);
  await readOverviews(FS, { herald: s.h, v2: true });
  assert.equal(s.calls.includes(6), false);
  counts = W4_COUNTS.map((n, d) => (d === 6 ? 1 : n));            // (a keeper opened one Province of ring 6)
  FS.world = worldOf(w4Record(counts));
  assert.equal(overviewRefused(FS, 6), false, 'another extent: the note of the empty ring no longer stands');
  assert.deepEqual(await readOverviews(FS, { herald: s.h, v2: true, rings: [6, 7] }), [true, false]);
  assert.deepEqual(s.calls.filter(d => d >= 6), [6], 'ring 6 is read; ring 7, still empty, is not');
  assert.ok(FS.overviews.has(6));
});

test('N1: a record without Province counts (an older herald) says nothing of a ring — every ring is asked, as before', async () => {
  const record = { rings: Array.from({ length: 4 }, (_, d) => ({ d, seed: 'cd'.repeat(32) })) };
  const FS = stateOf(record), s = herald(() => [1, 6, 0, 0]);
  assert.equal(ringEmpty(FS.world, 2), false, 'unknown is not empty');
  await readOverviews(FS, { herald: s.h, v2: true });
  assert.deepEqual(s.calls.sort((a, b) => a - b), [0, 1, 2, 3]);
  assert.equal(overviewRefused(FS, 2), true, 'refused by the herald itself, as before (PR #46)');
});

// ------------------------------------------------------------------ N2 the goals answer that is not written yet

const res = (status, body) => ({ status, ok: status >= 200 && status < 300, json: async () => body, arrayBuffer: async () => new ArrayBuffer(0) });

test('N2: a relay whose judge has written no answer says so in a 200 — no error status for the browser to log — and the page reads it by name', async () => {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'p2w4-goals-'));
  try {
    // the relay's route with an answer file nobody has written (World 4 on 2026-12-23: --world-goals-file names a
    // directory that does not exist; no judge runs)
    const out = await worldGoalsRoutes[WORLD_GOALS_ROUTE]({ cfg: { seasonId: '4', worldGoalsFile: path.join(dir, 'world-goals-4', 'answer.json') } });
    assert.equal(out.status, undefined, 'the listener answers 200');
    assert.deepEqual(out.body, worldGoalsNotYet());
    assert.equal(out.body.ok, false); assert.equal(out.body.code, WORLD_GOALS_NOT_YET); assert.equal(GOALS_NOT_YET, WORLD_GOALS_NOT_YET, 'one name on both sides');
    assert.equal(servableGoals(out.body, '4'), false); assert.equal(goodAnswer(out.body), false, 'never taken for a goals answer');
    // the page: not read, by that name — the devnet card stays "planned, not judged yet" (hud/worldgoals.mjs render)
    assert.deepEqual(await probeGoals({ fetch: async () => res(200, out.body), base: '/gw/f' }), { read: 'unread', code: 'WorldGoalsNotYet' });
  } finally { await rm(dir, { recursive: true, force: true }); }
  // a relay WITHOUT the judge is still 404 (absent: not asked again), and a real failure is still a failure
  await assert.rejects(worldGoalsRoutes[WORLD_GOALS_ROUTE]({ cfg: { seasonId: '4', worldGoalsFile: null } }), e => e.status === 404 && e.code === 'NotFound');
  assert.deepEqual(await probeGoals({ fetch: async () => res(404, { code: 'NotFound' }) }), { read: 'absent' });
  assert.deepEqual(await probeGoals({ fetch: async () => res(502, null) }), { read: 'unread', code: 'HTTP502' });
  assert.deepEqual(await probeGoals({ fetch: async () => res(409, { code: 'WorldGoalsNotYet' }) }), { read: 'unread', code: 'HTTP409' }, 'an older relay: as before');
  assert.deepEqual(await probeGoals({ fetch: async () => res(200, { ok: false, code: 'Other' }) }), { read: 'unread', code: 'BadGoals' }, 'only that one name');
  assert.deepEqual(await probeGoals({ fetch: async () => { throw new TypeError('down'); } }), { read: 'unread', code: 'network' });
});

// ------------------------------------------------------------------ N4 the prize feed the gateway does not have

const PROGRAM = encode(new Uint8Array(32).fill(0x61)), SEASON = encode(new Uint8Array(32).fill(0x62)), HASH = 'e9'.repeat(32);
const info = (over = {}) => ({ schema: DEVNET_ACT_INFO_SCHEMA, cluster: 'devnet', program: PROGRAM, season: SEASON, season_id: '4', ruleset_hash: HASH, commands: [...DEVNET_ACT_NAMES], ...over });
const pinOf = { origin: 'http://127.0.0.1:41240', programId: PROGRAM, season: SEASON, seasonId: '4', rulesetHash: HASH };

test('N4: the gateway\'s info says whether it has a prize pool; the page keeps that word, and "says nothing" stays unknown', () => {
  assert.equal(devnetPlayOf(info({ feeds: { prize: false } }), pinOf).feeds.prize, false, 'World 4: no pool — GET /gw/f/prize is not asked');
  assert.equal(devnetPlayOf(info({ feeds: { prize: true } }), pinOf).feeds.prize, true);
  for (const feeds of [undefined, null, {}, { prize: 'no' }, { prize: 0 }, []]) assert.equal(devnetPlayOf(info({ feeds }), pinOf).feeds.prize, null, `an older or odd gateway (${JSON.stringify(feeds)}): asked as before`);
  assert.ok(Object.isFrozen(devnetPlayOf(info({ feeds: { prize: false } }), pinOf).feeds));
  assert.equal(devnetPlayOf(info({ feeds: { prize: false }, season_id: '3' }), pinOf), null, 'another world\'s info is still refused whole');
});

test('N4: the controller asks the pool only when the feed may be there — off: not asked; before the info is read: not yet; a forced read always asks', () => {
  const ctl = read('../../permutation-server/web/frontier/controller.mjs');
  const fn = ctl.slice(ctl.indexOf('export function prizeFeedState()'), ctl.indexOf('export async function refreshPrize('));
  assert.match(fn, /if \(localPlay\) return 'ask';/, 'local play: as before');
  assert.match(fn, /if \(devnetFeedsPending && io\.pinned\(\)\?\.cluster === 'devnet'\) return 'wait';/);
  assert.match(fn, /return devnetPlay\?\.feeds\?\.prize === false \? 'off' : 'ask';/, 'only an explicit "no pool" turns it off');
  const refresh = ctl.slice(ctl.indexOf('export async function refreshPrize('), ctl.indexOf('export async function refreshPrize(') + 400);
  assert.match(refresh, /^export async function refreshPrize\(\{ force = false, at = Date\.now\(\) \} = \{\}\) \{\n  if \(!force && prizeFeedState\(\) !== 'ask'\) return;\n/, 'the first line: the paid Join and the refresh button (force) still ask');
  // the mark is set when the start begins, and cleared by the gateway's own word (launch-lane3, 2026-12-27: an answer that was
  // lost is none — the page asks again until it is there, web-frontier-refusal-times.test.mjs), or where there is no gateway to ask
  assert.match(ctl, /devnetFeedsPending = !localPlay;/);
  assert.match(ctl, /if \(none\) return none;\n    devnetPlay = dp; devnetFeedsPending = false;/);
  assert.match(ctl, /; else devnetFeedsPending = false;\n/);
  assert.equal((ctl.match(/devnetFeedsPending = /g) ?? []).length, 4, 'made, set, and cleared in these two places');
  assert.match(ctl, /if \(prizeFeedState\(\) === 'ask' && !devnetPlay\) refreshPrize\(\)\.catch\(\(\) => null\);/, 'no info read: asked now, as it was at the start');
  // and the gateway says it from its own configuration
  assert.match(read('../src/frontier/devnet-play-act.mjs'), /feeds: \{ prize: !!cfg\.prizeProgram \} \}\),/);
});

// ------------------------------------------------------------------ N5 the coop reads begin with their card

const VILLAGE = { p: 2, q: -1, site: 3, gen: 4 };
const fsOf = (holdings = [VILLAGE]) => ({ season: { seasonId: 7n }, pin: { programId: PROGRAM }, holdings, activeHolding: 0, wallet: { address: 'W' } });
const boardCfg = { season: { programId: PROGRAM, seasonId: '7' } };

test('N5: the coop board is not asked at the page\'s start, nor for a viewer with no village — only when the slot is drawn for a village', async () => {
  const asked = [], timers = { setTimeout: () => 1, clearTimeout: () => {} };
  const fetch = async url => { asked.push(url); return url.endsWith('/coop/config') ? res(200, boardCfg) : res(200, { requests: [] }); };
  let changed = 0;
  const off = CB.installCoopBoard({ fetch, timers, changed: () => { changed++; } });
  try {
    await tick();
    assert.deepEqual(asked, [], 'installed: nothing asked (it was one 404 per page load on a herald alone)');
    assert.equal(String(renderCoopSlot(fsOf([]))), '', 'a visitor with no village has no slot');
    assert.deepEqual(coopDestinations(fsOf([])), []);
    await tick();
    assert.deepEqual(asked, [], 'and is not a reason to ask');
    assert.equal(String(renderCoopSlot(fsOf())), '', 'a village: drawn empty this once, and the read begins');
    await tick();
    assert.deepEqual(asked.filter(u => u.endsWith('/coop/config')), ['/coop/config'], 'asked once');
    assert.equal(changed >= 1, true, 'the card is drawn again with the answer');
    assert.match(String(renderCoopSlot(fsOf())), /data-act="coop-open"/);
    String(renderCoopSlot(fsOf())); String(renderCoopSlot(fsOf()));
    await tick();
    assert.equal(asked.filter(u => u.endsWith('/coop/config')).length, 1, 'later draws do not ask the config again');
  } finally { off(); }
  // the caravan form's destinations begin it too (no village card need be drawn first)
  const asked2 = [];
  const off2 = CB.installCoopBoard({ fetch: async url => { asked2.push(url); return res(404, {}); }, timers });
  try { coopDestinations(fsOf()); await tick(); assert.deepEqual(asked2, ['/coop/config']); } finally { off2(); }
  // stopped before any draw: never asked
  const asked3 = [];
  CB.installCoopBoard({ fetch: async url => { asked3.push(url); return res(404, {}); }, timers })();
  await tick();
  assert.deepEqual(asked3, []);
});

test('N5: the coop titles are not asked at the page\'s start — only when the page first draws their card', async () => {
  let asked = 0, changed = 0;
  const timers = { setTimeout: () => 1, clearTimeout: () => {} };
  const stop = CT.installCoopOutcomes({ fetch: async () => { asked++; return res(404, { code: 'NotFound' }); }, timers, changed: () => { changed++; } });
  try {
    await tick();
    assert.equal(asked, 0, 'installed: nothing asked');
    assert.equal(CT.current(), null, 'the page\'s render asks for the latest read: none yet, and the read begins');
    await tick();
    assert.equal(asked, 1);
    assert.deepEqual(CT.current(), { read: 'absent' });
    assert.equal(changed, 1);
    CT.current(); CT.current();
    await tick();
    assert.equal(asked, 1, 'an absent feed is not asked again');
  } finally { stop(); }
  assert.equal(CT.current(), null, 'stopped: nothing held, nothing begun');
  await tick();
  assert.equal(asked, 1);
});

test('N5: the page draws the titles card through current() and installs both readers as before (app.mjs is not changed by this fix)', () => {
  const app = read('../../permutation-server/web/frontier/app.mjs');
  assert.match(app, /coopTitles\.render\(FS, coopTitles\.current\(\)\)/);
  assert.match(app, /installCoopBoard\(\{ changed: \(\) => invalidate\('panel'\), \.\.\.\(coopOptions \?\? \{\}\) \}\)/);
});

// ------------------------------------------------------------------ U1 the map's World button

/** A stub DOM element: attributes, children, listeners (enough for FrontierMap.mountTools). */
function el(tag, doc) {
  const a = new Map(), kids = [], on = {};
  return { tag, ownerDocument: doc, dataset: {}, className: '', title: '', textContent: '', children: kids, parentElement: null, on,
    setAttribute: (k, v) => a.set(k, String(v)), getAttribute: k => (a.has(k) ? a.get(k) : null), removeAttribute: k => a.delete(k), hasAttribute: k => a.has(k),
    append(...n) { kids.push(...n); }, after() {}, addEventListener(type, f) { on[type] = f; }, querySelector: () => null };
}
function mountedMap() {
  const later = [];
  const doc = { createElement: t => el(t, doc), defaultView: { setTimeout: f => { later.push(f); return later.length; }, clearTimeout: () => {} } };
  const canvas = el('canvas', doc);
  canvas.parentElement = el('div', doc);
  const map = Object.create(FrontierMap.prototype);
  map.canvas = canvas; map.lod = 'region'; map.back = null;
  const moves = [];
  map.worldChart = () => { moves.push('chart'); };
  map.mountTools();
  const chart = map.tools.children.find(b => b.dataset.map === 'chart');
  return { map, chart, moves, later, others: map.tools.children.filter(b => b !== chart) };
}

test('U1: the World button reads as pressed while the map rests on the world view, and a press there answers by itself', () => {
  const { map, chart, moves, later, others } = mountedMap();
  assert.equal(map.worldRest(), false);
  assert.equal(chart.getAttribute('aria-pressed'), 'false'); assert.equal('atWorld' in chart.dataset, false);
  // zoomed out to the world view by the wheel, a pinch or the opening: no way back, and the button says so
  map.lod = 'world'; map.syncTools();
  assert.equal(map.worldRest(), true);
  assert.equal(chart.getAttribute('aria-pressed'), 'true', 'not a dead-looking control: it shows where the map is');
  assert.equal('atWorld' in chart.dataset, true);
  // a press there: the map's own move is made as before, and the button answers whatever the camera does
  chart.on.click();
  assert.deepEqual(moves, ['chart']);
  assert.equal('flash' in chart.dataset, true, 'the press is answered in the DOM at once');
  later.shift()();
  assert.equal('flash' in chart.dataset, false, 'and the mark goes after a moment');
  // the chart's own round trip (a way back is kept): pressed as before, and not "resting"
  map.back = { x: 0, y: 0, zoom: 1 }; map.syncTools();
  assert.equal(map.chartOn(), true); assert.equal(map.worldRest(), false);
  assert.equal(chart.getAttribute('aria-pressed'), 'true'); assert.equal('atWorld' in chart.dataset, false);
  chart.on.click();
  assert.equal('flash' in chart.dataset, false, 'a press that flies back needs no extra answer');
  // zoomed in again: not pressed
  map.back = null; map.lod = 'province'; map.syncTools();
  assert.equal(chart.getAttribute('aria-pressed'), 'false'); assert.equal('atWorld' in chart.dataset, false);
  // the other map buttons are untouched: no pressed state, no flash
  for (const b of others) { assert.equal(b.getAttribute('aria-pressed'), null); assert.equal('atWorld' in b.dataset, false); }
});

// ------------------------------------------------------------------ U1–U3 the style sheet

const css = read('../../permutation-server/web/frontier/frontier.css');
const rule = (sel, from = 0) => { const i = css.indexOf(`${sel} {`, from); assert.notEqual(i, -1, `${sel} is in frontier.css`); return css.slice(i, css.indexOf('}', i) + 1); };
const px = (r, prop) => Number(r.match(new RegExp(`(?:^|[ ;{])${prop}: (\\d+)px`))?.[1]);

test('U1: a pressed World button looks pressed, and the flash is drawn', () => {
  assert.match(rule('.map-btn[aria-pressed="true"]'), /border-color: var\(--brass-hi\); color: var\(--brass-hi\);/);
  assert.match(rule('.map-btn[data-flash]'), /box-shadow: 0 0 0 3px /);
});

test('U2: the demo\'s "Start over" is at least 28 px high on every width (it was 22 px: under the 24 px minimum)', () => {
  const r = rule('.sample-tag .sample-reset');
  assert.ok(px(r, 'min-height') >= 28, r);
  // the phone rule narrows its sides only: it sets no height of its own
  const phone = css.slice(css.indexOf('@media (max-width: 480px) { .sample-tag:has(.sample-reset)'));
  const narrow = phone.slice(phone.indexOf('.sample-tag .sample-reset {'), phone.indexOf('}', phone.indexOf('.sample-tag .sample-reset {')) + 1);
  assert.doesNotMatch(narrow, /height/);
  assert.match(narrow, /padding: 3px 8px;/);
});

test('U3: an open phone sheet\'s handle ends short of the close button — the two no longer share a place', () => {
  const open = css.indexOf('.panel[data-drawer="open"] .sheet-handle { align-self: flex-start;');
  assert.notEqual(open, -1);
  const r = css.slice(open, css.indexOf('}', open) + 1);
  assert.match(r, /width: calc\(100% - var\(--target\) - 12px\);/, 'the close button\'s column (--target wide) and 12 px between them are not the handle\'s');
  // the grip stays in the middle of the SHEET, and the band the two shared is drawn on in the corner by the head
  assert.match(css, /\.panel\[data-drawer="open"\] \.sheet-handle::before \{ left: calc\(50% \+ \(var\(--target\) \+ 12px\) \/ 2\); \}/);
  assert.match(css, /\.panel\[data-drawer="open"\] \.panel-head \{ background: linear-gradient\([^;]*\) right top \/ calc\(var\(--target\) \+ 12px\) 100% no-repeat;/);
  // the head itself takes no presses (only its close button does), so the 12 px between the two press nothing
  assert.match(css, /\n  \.panel-head \{ position: sticky;[^}]*pointer-events: none; \}/);
  assert.match(css, /\n  \.panel-close \{ pointer-events: auto;/);
  // a closed sheet has no close button: its handle keeps the full width
  assert.match(css, /\n  \.sheet-handle \{ position: sticky;[^}]*width: 100%;/);
  // the rules stand in the phone's width only, and BELOW the line the demo guide cites by number (frontier.css:920,
  // scripts/ci/demo-doc-refs.mjs): a rule added above it would move it — and not at the very end, which is the film
  // frame's own block (web-frontier-pretake-frame.test.mjs)
  const block = css.lastIndexOf('@media (max-width: 759px) {', open);
  assert.ok(block !== -1 && !css.slice(block, open).includes('\n}'), 'inside a max-width: 759px block');
  const mine = css.indexOf('p2-w4-console-noise-cleanup (2026-12-23)');
  assert.ok(css.slice(0, mine).split('\n').length > 920, 'below line 920');
  assert.ok(mine < css.indexOf('the film\'s frame: a laptop\'s width'), 'above the film frame\'s block');
  // the demo's phone layout: the band under a two-line title still spans the whole sheet, on the line it was on
  const pl = read('../demo/src/phonelayout.mjs');
  assert.match(pl, /#panel\.dpl-band\[data-drawer="open"\] \.sheet-handle::after\{right:calc\(-1 \* \(var\(--target, 44px\) \+ 12px\)\)\}\n/);
  assert.match(pl, /\n#panel\.dpl-band \.sheet-handle::after\{[^\n]*#panel\.dpl-band\[data-drawer="open"\]/, 'no new line in phonelayout.mjs');
});

// ------------------------------------------------------------------ the boundaries of this fix

test('no new player-facing word names a wallet, a connect or a sign-up; nothing of PR #901\'s files is needed', () => {
  // (this fix adds no text at all to the page: its new strings are attribute names and comments)
  for (const f of ['map/fmap.mjs', 'map/overviews.mjs', 'hud/coopboard.mjs', 'hud/coopoutcomes.mjs', 'fdevnetplay.mjs']) {
    const src = read(`../../permutation-server/web/frontier/${f}`);
    const mine = src.split('\n').filter(l => /p2-w4-console-noise-cleanup/.test(l) || /worldRest|flashTool|ringEmpty|GOALS_NOT_YET|feeds/.test(l)).join('\n');
    assert.doesNotMatch(mine, /L`[^`]*(wallet|connect|sign-?up|ウォレット)/i, f);
  }
});
