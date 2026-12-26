// (launch-lane3 2026-12-25) The march card offers, and takes, only places the host can march to.
// Seen in World 4 by a first-time player: 「近くの行き先」 offered a camp whose card then said 「そこまでの道が見つかりません」 with
// the seal off, and 「決める」 took a water tile. Causes, each with a test below:
//   R1  a place with no road was put LAST in the list, never left out;
//   R2  on the first order of a page load nothing had asked for the rules module yet, so no road was checked at all;
//   R3  a place the opening's time budget did not reach was listed unchecked;
//   R4  a blank coordinate was read as 0 (tile 0 of province (0,0)), and a typed or tapped water tile became the destination.
//   R5  on a phone the list was not seen at all: the card's body rested above its heading, over a hole of bare paper (2026-12-26).
// Runs the real controller on World 4's own rules module (frontier-v3.wasm, a season without the centre). KEY-FREE: no key, no
// wallet, nothing signed or sent; `fetch` is a stub that serves the committed rules module from disk and refuses the rest.
import { test, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as C from '../../permutation-server/web/frontier/controller.mjs';
import * as W from '../../permutation-server/web/frontier/wasm.mjs';
import { FS } from '../../permutation-server/web/frontier/fstate.mjs';
import { planRoute } from '../../permutation-server/web/frontier/fmarch.mjs';
import { hostId } from '../../permutation-server/web/frontier/faddr.mjs';
import { hexDistance, tileHex } from '../../permutation-server/web/frontier/fgeo.mjs';
import { baseProduction } from '../../permutation-server/web/frontier/fland.mjs';
import { failureText } from '../../permutation-server/web/frontier/fi18n.mjs';
import { campInBounds } from '../../permutation-server/web/frontier/hud/firstbattle.mjs';
import { campReach } from '../../permutation-server/web/frontier/screens/conquestguide.mjs';
import { settleRows } from '../../permutation-server/web/frontier/hud/drawer.mjs';

const WEB = new URL('../../permutation-server/web/frontier/', import.meta.url);
const src = f => readFileSync(new URL(f, WEB), 'utf8');
const SEEDS = Array.from({ length: 8 }, (_, d) => ({ d, seed: ((0x5a ^ (d * 37)) & 0xff).toString(16).padStart(2, '0').repeat(32) }));
const PASS = { ring: SEEDS.map(s => ({ ring: s.d, seed: s.seed })) };

let real, kernel, requests = [], serve = true;
before(async () => {
  real = globalThis.fetch;
  globalThis.fetch = async url => {
    const u = String(url);
    requests.push(u);
    if (serve && u.startsWith('file:') && /\/wasm\/frontier-v3\.wasm(\.sha256)?$/.test(u)) return new Response(readFileSync(new URL(u)));
    return new Response('{}', { status: 503 });
  };
  const bytes = readFileSync(new URL('wasm/frontier-v3.wasm', WEB));
  kernel = W.centreKernel(new W.Kernel((await WebAssembly.instantiate(bytes, {})).instance.exports), true);
});
after(() => { globalThis.fetch = real; });
beforeEach(() => { requests = []; serve = true; });

// ------------------------------------------------------------------ a small World 4: the host's village, camps around it
function terrain(p, q) {
  const ring = hexDistance(0, 0, p, q), r = kernel.call('generate_province', { ring_seed: Uint8Array.from(SEEDS[ring].seed.match(/../g), x => parseInt(x, 16)), p, q });
  return r.ok ? BigInt(r.value.passableMask) : null;
}
const land = (mask, t) => ((mask >> BigInt(t)) & 1n) === 1n;
const HOME = { p: 1, q: 0 };
const homeMask = () => terrain(HOME.p, HOME.q);
const homeTile = () => Array.from({ length: 61 }, (_, t) => t).find(t => land(homeMask(), t));
const waterTile = () => Array.from({ length: 61 }, (_, t) => t).find(t => !land(homeMask(), t));
const route = to => planRoute(kernel, { from: { ...HOME, tile: homeTile() }, to, unit: 0, seeds: PASS.ring, blocked: [] });
const prov = (p, q, camp, entries = []) => ({ province: { p, q, gen: 0, resolvedNext: 10, entries, ticketCohorts: [], siteCount: 0, siteMirror: [], camp: camp ? { state: 1, gen: 0, ...camp } : null } });
const HOST = () => ({ id: hostId({ ...HOME, site: 2, gen: 0, seq: 1 }), unit: 0, state: 1, tile: homeTile(), troops: 300000, staminaValue: 120, staminaBell: 10, readyBell: 10, pendOp: 0, fromBell: 10 });
const village = (p, q, site, tile) => ({ p, q, site, gen: 0, tile, faction: 1, state: 2, order: 1, tier: 0, flags: 0, production: baseProduction(0), upkeep: Array(8).fill(0n), stores: [], reserve: Array(8).fill(0), queue: [],
  transit: [{ state: 0 }], explore: { state: 0 }, lastOwnerAction: 1000n, finalTs: 1n, shieldUntil: 0n });

/**
 * Camps on LAND inside the planner's hard limits of the host (campInBounds: ≤ 4 provinces, ≤ 32 tiles), one a province: `no` with
 * no road all the same — the case a first-time player met; about 4 in 10 land tiles four provinces away are like that —, `yes` with one.
 */
function camps() {
  const yes = [], no = [], from = { ...HOME, tile: homeTile() };
  for (let p = -3; p <= 5; p++) for (let q = -4; q <= 4; q++) {
    const d = hexDistance(HOME.p, HOME.q, p, q), mask = d >= 1 && d <= 4 && hexDistance(0, 0, p, q) <= 7 ? terrain(p, q) : null;
    if (mask === null) continue;
    let way = null, none = null;
    for (let t = 1; t < 61 && !(way && (none || d < 4)); t += 4) {
      const at = { p, q, tile: t };
      if (!land(mask, t) || !campInBounds(from, at)) continue;
      const r = route(at);
      if (r.ok) way ??= at; else if (r.code === 'NoPath' || r.code === 'Path') none ??= at;
    }
    if (none && no.length < 5) no.push(none); else if (way) yes.push(way);
  }
  return { yes, no };
}
let found;
const world4 = () => (found ??= camps());
const key = d => `${d.p},${d.q},${d.tile}`;
const straight = d => { const a = tileHex(HOME.p, HOME.q, homeTile()), b = tileHex(d.p, d.q, d.tile); return hexDistance(a.q, a.r, b.q, b.r); };
const SEASON = () => ({ programVersion: 4, layoutVersion: 2, endBell: 9999, bellSecs: 600, minLead: 2, maxLead: 72, minRevealPriorityMilli: 1000, revealCuLimit: 200000, revealLoadedLimit: 65536,
  conquestParams: { keepBells: 72, centre: 1 }, rulesetHash: Uint8Array.from(kernel.rulesetHash().match(/../g), x => parseInt(x, 16)) });
/** `order` puts the camps with no road first in the page's own records, so a list that keeps the records' order is caught too. */
function scene({ withKernel = true, list = [...world4().no, ...world4().yes], more = {} } = {}) {
  const host = HOST(), home = village(HOME.p, HOME.q, 2, homeTile());
  const provinces = new Map([[`${HOME.p},${HOME.q}`, prov(HOME.p, HOME.q, null, [host])], ...list.map(c => [`${c.p},${c.q}`, prov(c.p, c.q, { tile: c.tile, troops: 100 })])]);
  Object.assign(FS, { mode: 'play', season: SEASON(),
    citizen: { faction: 1 }, holdings: [home], activeHolding: 0, clock: { genesisTs: 0 }, chain: { now: () => 600 * 10 + 100, rate: 1 }, nowBell: 10, inFlight: 0, compose: null, notice: null, orders: [], marches: [], wideSelect: null,
    provinces, missingProvinces: new Set(), conquest: null, tab: 'map', selected: null, hand: null, sample: null, proto: null, survey: null, localPlay: null, terrainOf: (p, q) => ({ passable: terrain(p, q) }),
    record: { rings: SEEDS }, kernel: withKernel ? kernel : null, kernelError: null, ...more });
  return host;
}
const open = host => C.ACTIONS.compose({ host: String(host.id), stay: 'map' });
const until = async (what, say) => { for (const end = Date.now() + 20_000; Date.now() < end; await new Promise(r => setTimeout(r, 5))) if (what()) return; assert.fail(say); };
const form = v => ({ elements: Object.fromEntries(Object.entries(v).map(([k, value]) => [k, { value }])), dataset: { form: 'dest' } });

test('the fixture: camps the host can walk to, and camps inside the planner\'s limits that it cannot', () => {
  const { yes, no } = world4();
  assert.ok(yes.length >= 8 && no.length >= 3, JSON.stringify({ yes: yes.length, no: no.length }));
  for (const d of no) {
    assert.equal(campInBounds({ ...HOME, tile: homeTile() }, d), true, 'only the road tells them apart');
    assert.equal(land(terrain(d.p, d.q), d.tile), true, 'on land, as a real camp is');
    assert.equal(route(d).ok, false);
  }
  assert.ok(Number.isInteger(waterTile()), 'the home province has a tile no host can stand on');
});

test('R1 a place no road leads to is not offered; every place with a road is, nearest first', async () => {
  const c = open(scene()), first = [...c.quick];
  await until(() => c.quick.length >= world4().yes.length, 'every place with a road joins the list');
  const at = c.quick.filter(d => d.kind === 'camp').map(key);
  for (const d of world4().no) assert.ok(!at.includes(key(d)), `offered with no road: ${key(d)}`);
  assert.deepEqual([...at].sort(), world4().yes.map(key).sort());
  const steps = first.filter(d => d.kind === 'camp').map(d => route(d).route.dirs.length);
  assert.ok(steps.length >= 1); assert.deepEqual(steps, [...steps].sort((a, b) => a - b), 'what the opening had time for: by the road');
  assert.deepEqual(c.quick.slice(0, first.length), first, 'the later ones join the end: no row moved');
  assert.deepEqual(requests, [], 'the rules module was there: nothing was asked for');
});

test('R1 another village of the player\'s that no road leads to is not offered either', async () => {
  const far = world4().no[0];
  const near = world4().yes[0], host = scene({ list: world4().yes.slice(1) });
  FS.holdings = [...FS.holdings, village(far.p, far.q, 5, far.tile), village(near.p, near.q, 5, near.tile)];
  const c = open(host);
  await until(() => c.quick.length >= world4().yes.length, 'the camps and the near village are listed');
  const own = c.quick.filter(d => d.kind === 'holding').map(key);
  assert.ok(own.includes(key(near)), 'a village with a road to it');
  assert.ok(!own.includes(key(far)), 'a village with no road to it');
});

test('R2 the first order of a page load: the list waits for the rules module, then offers only what has a road', async () => {
  const c = open(scene({ withKernel: false }));
  assert.ok(c, 'the card opens at once');
  assert.deepEqual(c.quick, [], 'no place is offered before its road is known');
  await until(() => c.quick.length >= world4().yes.length, 'the list comes with the rules module');
  const at = c.quick.map(key);
  for (const d of world4().no) assert.ok(!at.includes(key(d)), `offered with no road: ${key(d)}`);
  assert.ok(requests.length && requests.every(u => /\/wasm\/frontier-v3\.wasm(\.sha256)?$/.test(u)), `only the page's own rules module: ${requests}`);
});

test('R2 put away, or another order opened, while the rules module loads: nothing is written to either', async () => {
  const host = scene({ withKernel: false });
  const first = open(host);
  C.ACTIONS['compose-close']();
  await until(() => FS.kernel, 'the module still arrives');
  await new Promise(r => setTimeout(r, 30));
  assert.equal(FS.compose, null); assert.deepEqual(first.quick, []);
});

test('R3 the opening\'s time budget spent at once: nothing unchecked is listed, and what has a road joins afterwards', async t => {
  const host = scene();
  let at = 0;
  t.mock.method(globalThis.performance, 'now', () => (at += 500));
  const c = open(host);
  assert.deepEqual(c.quick, [], 'a place not asked is not offered');
  await until(() => c.quick.length >= world4().yes.length, 'they join in later slices');
  assert.deepEqual(c.quick.map(key).filter(k => world4().no.map(key).includes(k)), []);
});

test('R3 the walletless demo has an order of its own (the camps this host beats first, the stronger ones marked): its list is shown once, whole, so no row moves under a finger', async t => {
  const list = [...world4().no, ...world4().yes], host = scene({ list, more: { sample: { demo: true }, campTents: null } });
  // (whole troops: this host has 300) the nearest camps, asked at the opening, are far too strong for it; the farther ones, asked later, it beats
  const near = [...list].sort((a, b) => straight(a) - straight(b)).slice(0, 8).map(key);
  for (const c of list) FS.provinces.get(`${c.p},${c.q}`).province.camp.troops = near.includes(key(c)) ? 900 : 10;
  let at = 0;
  t.mock.method(globalThis.performance, 'now', () => (at += 20));
  const c = open(host), camps = () => c.quick.filter(d => d.kind === 'camp');
  assert.deepEqual(c.quick, [], 'the opening had time for the near, strong ones only: the ones it beats would come above them');
  await until(() => c.quick.length > 0, 'the list comes when every place has been asked');
  assert.equal(camps().length, world4().yes.length, 'at once, whole');
  const strong = camps().map(d => d.strong === true);
  assert.ok(strong.includes(false), 'some of them are beaten');
  assert.deepEqual(strong, [...strong].sort((a, b) => Number(a) - Number(b)), 'the beaten ones first');
});

test('a place with a road whose arrival is past the last turn an order may name is not offered: the list says what the guide says', async () => {
  const c = open(scene({ more: { season: { ...SEASON(), maxLead: 6 } } }));
  const row = { ...HOME, tile: homeTile(), unit: 0 }, says = d => campReach(FS, row, d), want = world4().yes.filter(d => says(d) === true), late = world4().yes.filter(d => says(d) === false);
  await until(() => c.quick.filter(d => d.kind === 'camp').length >= want.length, 'every place in time joins the list');   // (it grows between frames: a busy machine needs longer)
  await new Promise(r => setTimeout(r, 400));   // and nothing after them
  assert.ok(want.length >= 1 && late.length >= 1, JSON.stringify({ want: want.length, late: late.length }));
  assert.deepEqual(c.quick.filter(d => d.kind === 'camp').map(key).sort(), want.map(key).sort());
});

test('R3 once a place is chosen the list is not shown: no more roads are asked for it', async t => {
  const host = scene();
  let at = 0;
  t.mock.method(globalThis.performance, 'now', () => (at += 500));
  const c = open(host), asked = t.mock.method(kernel, 'call');
  c.dest = world4().yes[0];
  await new Promise(r => setTimeout(r, 60));
  assert.equal(asked.mock.calls.filter(x => /^plan_path/.test(x.arguments[0])).length, 0);
  assert.deepEqual(c.quick, []);
});

test('noWayTo: water is a certain no, a walkable place is not; not known, or land not open, is never a no', async () => {
  open(scene());
  assert.equal(C.noWayTo({ ...HOME, tile: waterTile() }), 'NoPath');
  for (const d of world4().no) assert.ok(['NoPath', 'Path'].includes(C.noWayTo(d)));
  for (const d of world4().yes) assert.equal(C.noWayTo(d), null);
  const shut = { p: 3, q: 0, tile: 5 };
  FS.kernel = null;
  assert.equal(C.noWayTo({ ...HOME, tile: waterTile() }), null, 'no rules module: not known');
  FS.kernel = { call: () => { throw new Error('x'); } };
  assert.equal(C.noWayTo(shut), null, 'a planner that throws: not known');
  FS.compose = null; FS.kernel = kernel;
  assert.equal(C.noWayTo({ ...HOME, tile: waterTile() }), null, 'no order open');
});

test('R4 「決める」: nothing typed, a tile that is not there, and water are refused in words; the order keeps its place', async () => {
  const c = open(scene()), good = world4().yes[0];
  await C.FORMS.dest(form({ p: String(good.p), q: String(good.q), tile: String(good.tile) }));
  assert.deepEqual([c.dest.p, c.dest.q, c.dest.tile, c.route?.dirs.length > 0, c.routeError], [good.p, good.q, good.tile, true, null], 'a place with a road is taken');
  const kept = c.dest, road = c.route;
  const said = async v => { FS.notice = null; await C.FORMS.dest(form(v)); assert.equal(c.dest, kept, JSON.stringify(v)); assert.equal(c.route, road); return FS.notice; };
  for (const v of [{ p: '', q: '', tile: '' }, { p: '1', q: '', tile: '3' }, { p: '1', q: '0', tile: ' ' }, { p: '1.5', q: '0', tile: '3' }, { p: 'x', q: '0', tile: '3' }]) assert.equal((await said(v))?.code, 'NoDestination', JSON.stringify(v));
  for (const tile of ['61', '-1']) assert.equal((await said({ p: '1', q: '0', tile }))?.code, 'BadTile');
  const wet = await said({ p: String(HOME.p), q: String(HOME.q), tile: String(waterTile()) });
  assert.equal(wet?.code, 'NoPath'); assert.equal(wet.text(), '山や水のマスには進めません');
  FS.terrainOf = null;
  assert.equal(failureText(await said({ p: String(HOME.p), q: String(HOME.q), tile: String(waterTile()) })), 'そこまでの道が見つかりません', 'the ground not known: the planner\'s own answer');
});

test('R4 「決める」 with nothing typed on a new order: no destination is set (it went to tile 0 of province (0,0))', async () => {
  const c = open(scene());
  await C.FORMS.dest(form({ p: '', q: '', tile: '' }));
  assert.equal(c.dest, null); assert.equal(FS.notice?.ok, false);
});

test('the rules module cannot be had: the list is the one by distance, as before, and a press says so', async () => {
  serve = false;
  const c = open(scene({ withKernel: false, more: { season: { ...SEASON(), programVersion: 3 } } }));
  await until(() => c.quick.length > 0, 'the list by distance');
  assert.equal(c.quick.filter(d => d.kind === 'camp').length, world4().yes.length + world4().no.length);
  await C.ACTIONS['dest-quick'](world4().yes[0]);
  assert.equal(c.routeUnread, true, 'the card offers to ask again');
});

test('the page (source pin): a tap and the inspector\'s button put a certain no to the map and leave the order as it is', () => {
  const app = src('app.mjs');
  assert.match(app, /function saidNoWay\(hit\) \{\n\s+const no = noWayTo\(\{ p: hit\.p, q: hit\.q, tile: hit\.idx \}\);\n\s+if \(no\) mapNote\(hit, refusalText\(no, hit\)\);\n\s+return !!no;\n\}/);
  assert.match(app, /&& hit\.idx === c\.host\.tile\) && !saidNoWay\(hit\)\) \{\n\s+const world = momentWorld\(\), going = ACTIONS\['dest-from-map'\]\(\), aim = c\.dest;/);
  assert.match(app, /'dest-from-map': \(\) => \(FS\.compose && Number\.isInteger\(FS\.selected\?\.idx\) && saidNoWay\(FS\.selected\) \? undefined : ACTIONS\['dest-from-map'\]\(\)\),/);
});

// ------------------------------------------------------------------ R5: the card's body at rest (hud/drawer.mjs settleRows)
/** The body of the card without a destination, 390 x 844, as measured in the browser: px from its top. */
function body(height, { places = 1 } = {}) {
  const el = (tag, cls, top, bottom, kids = []) => ({ tag, cls, kids, getBoundingClientRect: () => ({ top, bottom }),
    matches: sel => sel.split(', ').some(s => { const [a, b] = s.split(' > '); return b ? false : a[0] === '.' ? cls === a.slice(1) : tag === a; }),
    querySelector: sel => { const not = [...sel.matchAll(/:not\((\w+)\)/g)].map(m => m[1]); return kids.find(k => !not.includes(k.tag)) ?? null; } });
  const lines = Array.from({ length: places }, (_, i) => el('li', '', 135 + i * 54, 183 + i * 54, [el('button', 'btn small', 135 + i * 54, 183 + i * 54)])), end = lines.at(-1).getBoundingClientRect().bottom;
  const kids = [el('header', 'order-head', 0, 47, [el('div', '', 0, 47)]), el('p', 'mc-hint', 55, 76), el('p', 'muted', 84, 102), el('div', 'c-label', 114, 131), el('ul', 'quick-dest', 135, end, lines), el('details', 'fold', end + 8, end + 53, [el('summary', '', end + 8, end + 53)])];
  const props = new Map(), all = [...kids, ...lines];
  return { kids, end, props, clientHeight: height, scrollHeight: end + 53, scrollTop: 0, dataset: { scroll: 'order', gap: '' }, style: { setProperty: (k, v) => props.set(k, v), removeProperty() {} }, getBoundingClientRect: () => ({ top: 0, bottom: height }),
    querySelectorAll: sel => sel.split(', ').flatMap(s => { const m = /^(?::scope|\.order-empty) (?:\.([\w-]+) )?> (.+)$/.exec(s); return m[1] ? all.filter(x => x.cls === m[1]).flatMap(x => x.kids).filter(k => m[2] === '*' || k.tag === m[2]) : kids; }) };
}
const seenDown = part => { const was = globalThis.getComputedStyle; globalThis.getComputedStyle = () => ({ minHeight: '0px' }); try { settleRows({ querySelectorAll: () => [part] }); } finally { globalThis.getComputedStyle = was; } return part.clientHeight - parseFloat(part.props.get('--row-gap')); };

test('R5 a phone: the nearby places are in sight as the card opens, under their heading; a card too low for them hides both, never a heading alone', () => {
  assert.match(src('hud/marchcard.mjs'), /<ul class="quick-dest">\$\{quick\.map\(\(q, i\) => html`<li><button /);
  const open = body(218); assert.ok(seenDown(open) >= 183, `the body is seen down to ${seenDown(open)} px; the place ends at 183`);
  // two lines of places, the second one cut: the first stays, whole
  const two = body(218, { places: 2 }), at = seenDown(two); assert.ok(at >= 183 && at < 189, String(at));
  // no room for a single line of them: the heading goes below the fold with it, as every heading does
  assert.equal(seenDown(body(170)), 102);
  // the line under them, 「座標で指定する」, is seen whole or not at all (it was cut through its letters once the places were in sight)
  assert.equal(at, 183); assert.equal(seenDown(open), 183); assert.equal(seenDown(body(236)), 236);
  // everything fits: nothing is taken away
  assert.equal(seenDown(body(240)), 240);
});
