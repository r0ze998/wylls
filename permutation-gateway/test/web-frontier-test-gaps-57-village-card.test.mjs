// test-gaps-57 — the Village card's building rows and the bar's Build fan AS RENDERED in a world with buildings on tiles
// (#531 fix-lp66b Q-LP66-1 (a), #533 bld-impl-3 Q-BLD3-1 (a)). The tests of those PRs pin the source lines of
// screens/holding.mjs buildRow and hud/hand.mjs buildFan by regex; nothing rendered a card. Here the real card and the real
// fan are rendered from a Holding record and a world's plots record (the shape /h/me serves: hud/plots.mjs plotOptions).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { decode } from '../../permutation-server/web/frontier/fcodec.mjs';
import { encodeAccount } from '../../permutation-server/web/sdk/frontier/codec.mjs';
import { setLang } from '../../permutation-server/web/lang.mjs';
import * as holdingScreen from '../../permutation-server/web/frontier/screens/holding.mjs';
import * as hand from '../../permutation-server/web/frontier/hud/hand.mjs';
import { T, RESOURCE } from '../../permutation-server/web/frontier/fplots.mjs';
import { plotNoTile } from '../../permutation-server/web/frontier/hud/plots.mjs';
import { demoOutlook, outlookActs, outlookNext } from '../../permutation-server/web/frontier/hud/outlook.mjs';

const FIX = new URL('fixtures/frontier/', import.meta.url);
const SEASON = decode('Season', Buffer.from(JSON.parse(readFileSync(new URL('season.json', FIX), 'utf8')).bytes_b64, 'base64'));
const acct = (kind, values) => decode(kind, encodeAccount(kind, { SEASON_ID: 1n, ...values }), { seasonId: 1 });
const flat = x => [x].flat(Infinity).map(String).join('');
const NOW = 1_000;
/** `n` buildings under way (a town has 3 slots), the first done in 10 minutes. */
const under = n => Array.from({ length: n }, (_, i) => ({ DONE_AT: BigInt(NOW + 600 * (i + 1)), KIND: 1, ARG: 1, DELTA: 10_000n }));
const o = (tile, x = {}) => ({ p: 2, q: 0, tile, terrain: T.GRASSLAND, resource: 0, bonus: 3, parts: { terrain: 3, resource: 0, adjacency: 0 }, level: 1, stack: false, contested: false, cost: 0, d: 1, ...x });
/**
 * A town of nation A with stores for every building. `plots`: the world's record — a Farm's best tile is a Wheat grassland
 * (+6), the Lumber camp has two equal tiles (the best is "nearest"), the Mine and the Mint one tile each, and NO tile is
 * free for the Quarry (2) or the Library (5).
 */
function world({ queue = [], plots = true, stores = [1220, 815, 662, 305, 122, 90, 40, 20], rates = [40, 30, 25, 10, 5, 0, 0, 0], opts = null, demo = false } = {}) {
  const holding = acct('Holding', { P: 2, Q: 0, SITE: 3, GEN: 1, TILE: 30, STATE: 2, FACTION: 0, TIER: 1, FINAL_TS: 0, RESERVE: [400, 0, 0, 0, 0, 0, 100, 0], QUEUE: queue,
    STORES: stores.map((v, i) => ({ VALUE: BigInt(v * 1000), RATE: BigInt(rates[i] * 1000), CAP: BigInt(6_000_000), T0: 0n })) });
  const province = acct('Province', { P: 2, Q: 0, RESOLVED_NEXT: 41, SITE_COUNT: 1, SITES: Uint8Array.of(30, ...new Array(11).fill(0)), PASSABLE_MASK: (1n << 61n) - 1n,
    SITE_MIRROR: [{ STATE: 1, FACTION: 0, TIER: 1 }, ...Array.from({ length: 11 }, () => ({ STATE: 0 }))], ENTRIES: [] });
  const options = opts ?? { 0: [o(31, { resource: RESOURCE.WHEAT, bonus: 6, parts: { terrain: 3, resource: 3, adjacency: 0 } }), o(29)], 1: [o(31, { bonus: 0 }), o(29, { bonus: 0 })], 2: [], 3: [o(31, { bonus: 0 })], 4: [o(29, { bonus: 0 })], 5: [] };
  const FS = { mode: 'play', tab: 'holding', season: SEASON, nowBell: 42, chain: { now: () => NOW }, citizen: { faction: 0, vigilStartMin: 0, exploresFloorLeft: 3 }, land: { stage: 'final' },
    holdings: [holding], provinces: new Map([['2,0', { province }]]), view: { fog: true }, ui: { dismissed: ['onboarding'] }, marches: [], chronicle: [], incoming: [], feed: [],
    ...(plots ? { sample: { plots: true, ...(demo ? { demo: true } : {}) }, plots: { v: 1, village: { p: 2, q: 0, tile: 30 }, plots: [], options } } : demo ? { sample: { demo: true } } : {}) };
  return FS;
}
/** The card's rows by building item: `{cls, line, lineCls, disabled}` (`line`: the row's br-plot span, null when none). */
function rows(FS) {
  const out = new Map();
  for (const m of flat(holdingScreen.render(FS)).matchAll(/<li class="(build-row[^"]*)">([\s\S]*?)<\/li>/g)) {
    const item = /data-act="build" data-item="(\d+)"/.exec(m[2]);
    if (!item || m[1].includes('promo-row')) continue;
    const line = /<span class="(br-plot[^"]*)">([^<]*)<\/span>/.exec(m[2]);
    assert.equal([...m[2].matchAll(/class="br-plot/g)].length, line ? 1 : 0, 'one line a row at most');
    out.set(Number(item[1]), { cls: m[1], line: line ? line[2] : null, lineCls: line ? line[1] : null, disabled: /<button[^>]*data-act="build"[^>]*\sdisabled>/.test(m[2]) });
  }
  return out;
}

test('tg57: Q-LP66-1 (a), rendered: every building row says its best tile; a kind with no free tile says so in red and keeps its button', () => {
  setLang('en');
  const r = rows(world());
  assert.deepEqual([...r.keys()].sort((a, b) => a - b), [0, 1, 2, 3, 4, 5, 6], 'the six buildings and the walls, in both lists (shown + "Other buildings")');
  assert.deepEqual(r.get(0), { cls: 'build-row', line: 'Best tile: Grassland (Wheat) +18/h', lineCls: 'br-plot', disabled: false }, 'the Farm: its resource tile is named');
  assert.deepEqual(r.get(1), { cls: 'build-row', line: 'Best tile (nearest): Grassland +10/h', lineCls: 'br-plot', disabled: false }, 'two equal tiles: "nearest"');
  assert.deepEqual(r.get(3), { cls: 'build-row', line: 'Best tile: Grassland +6/h', lineCls: 'br-plot', disabled: false });
  assert.deepEqual(r.get(4), { cls: 'build-row', line: 'Best tile: Grassland +6/h', lineCls: 'br-plot', disabled: false });
  for (const item of [2, 5]) {
    assert.deepEqual(r.get(item), { cls: 'build-row no-plot', line: 'No free tile', lineCls: 'br-plot br-plot-none', disabled: false },
      `item ${item}: no tile — said on the row, in red; the button stays (its press shows the visible refusal)`);
  }
  assert.deepEqual(r.get(6), { cls: 'build-row', line: null, lineCls: null, disabled: false }, 'the walls stand on no tile: no line');
  setLang('ja');
  const j = rows(world());
  assert.equal(j.get(0).line, 'いちばん良いマス：草原（小麦） +18/\u2060時');
  assert.equal(j.get(1).line, 'いちばん良いマス（いちばん近い）：草原 +10/\u2060時');
  assert.equal(j.get(5).line, '空いているマスがありません');
  setLang('en');
});

test('tg57: Q-LP66-1 (a), rendered: a world without buildings on tiles has no such line on any row (devnet / local play unchanged)', () => {
  setLang('en');
  const r = rows(world({ plots: false }));
  assert.equal(r.size, 7);
  for (const [item, x] of r) assert.deepEqual([x.cls, x.line, x.disabled], ['build-row', null, false], `item ${item}`);
  // a sample world whose record was not read yet (plotsOn: the flag AND the record): no line either, no "No free tile" scare
  const unread = world();
  delete unread.plots;
  for (const [item, x] of rows(unread)) assert.deepEqual([x.cls, x.line], ['build-row', null], `item ${item}`);
  assert.doesNotMatch(flat(holdingScreen.render(world({ plots: false }))), /br-plot|no-plot/);
  // "no free tile" is asked of buildings that stand on tiles only: never of the walls (6) or the promotion (7)
  for (const item of [6, 7, -1, 2.5]) assert.equal(plotNoTile(world(), item), false, `item ${item}`);
  assert.equal(plotNoTile(world(), 2), true);
  assert.equal(plotNoTile(world({ plots: false }), 2), false);
  // the two reasons a row gives in red (the stylesheet can only be pinned)
  const css = readFileSync(new URL('../../permutation-server/web/frontier/frontier.css', import.meta.url), 'utf8');
  assert.match(css, /\n\.br-plot-none \{ font-weight: 650; color: var\(--err-ink\); \}\n/);
  assert.match(css, /\n\.br-plot-queue \{ font-weight: 650; color: var\(--err-ink\); \}\n/);
});

test('tg57: Q-BLD3-1 (a), rendered: with every slot taken each row says "Queue full (a slot frees in …)" instead, and is off; one slot free: the tile lines', () => {
  setLang('en');
  const two = rows(world({ queue: under(2) }));
  assert.equal(two.get(0).line, 'Best tile: Grassland (Wheat) +18/h', '2 of 3 slots: not full');
  assert.equal(two.get(2).line, 'No free tile');
  assert.ok([...two.values()].every(x => !x.disabled && x.lineCls !== 'br-plot br-plot-queue'));
  const full = rows(world({ queue: under(3) }));
  assert.equal(full.size, 7);
  for (const [item, x] of full) {
    assert.deepEqual([x.line, x.lineCls, x.disabled], ['Queue full (a slot frees in 10:00)', 'br-plot br-plot-queue', true], `item ${item}: the reason on the row itself (loop-play66 nit-5), with the wait for the first slot`);
  }
  const card = flat(holdingScreen.render(world({ queue: under(3) })));
  assert.doesNotMatch(card, /Best tile|No free tile/, 'the queue line stands in the tile line\'s place');
  assert.equal([...card.matchAll(/Queue full \(a slot frees in 10:00\)/g)].length, 7);
  // without plots the queue line is said all the same (the row was disabled with no reason in every world)
  const plain = rows(world({ queue: under(3), plots: false }));
  for (const [item, x] of plain) assert.deepEqual([x.line, x.disabled], ['Queue full (a slot frees in 10:00)', true], `item ${item}`);
  setLang('ja');
  const j = rows(world({ queue: under(3) }));
  assert.match(j.get(0).line, /^建設の列がいっぱい（あと .+ で空きます）$/);
  setLang('en');
});

// ------------------------------------------------------------------ the bar's Build fan
/** The fan's tokens by item: `{line, lineCls, title, aria}`. */
function fan(FS) {
  FS.selected = { kind: 'tile', p: 2, q: 0, idx: 30 };
  FS.hand = { pop: 'build' };
  const model = hand.handModel(FS);
  assert.equal(model.pop, 'build');
  const out = new Map();
  for (const m of String(hand.renderPop(FS, model)).matchAll(/<button type="button" class="fan-tok[^"]*" data-act="build" data-item="(\d+)"[^>]*aria-label="([^"]*)">([\s\S]*?)<\/button>/g)) {
    const line = /<span class="(fan-plot[^"]*)" title="([^"]*)">([^<]*)<\/span>/.exec(m[3]);
    out.set(Number(m[1]), { aria: m[2], line: line ? line[3] : null, lineCls: line ? line[1] : null, title: line ? line[2] : null });
  }
  return out;
}

test('tg57: Q-BLD3-1 (a), rendered: the fan\'s tokens say the best tile in a few words, the full line in the title and the spoken label; none for the walls', () => {
  setLang('en');
  const f = fan(world());
  assert.deepEqual([...f.keys()].sort((a, b) => a - b), [0, 1, 2, 3, 4, 5, 6]);
  assert.deepEqual([f.get(0).line, f.get(0).lineCls, f.get(0).title], ['Best: Grassland +18', 'fan-plot', 'Best tile: Grassland (Wheat) +18/h']);
  assert.match(f.get(0).aria, /^Build Farm: .*\. Best tile: Grassland \(Wheat\) \+18\/h$/, 'the spoken label ends with the full line');
  assert.deepEqual([f.get(1).line, f.get(1).title], ['Best: Grassland +10', 'Best tile (nearest): Grassland +10/h'], 'the short line leaves "nearest" to the title');
  for (const item of [2, 5]) {
    assert.deepEqual([f.get(item).line, f.get(item).lineCls, f.get(item).title], ['No free tile', 'fan-plot fan-plot-none', 'No free tile'], `item ${item}`);
    assert.match(f.get(item).aria, /\. No free tile$/);
  }
  assert.deepEqual([f.get(6).line, f.get(6).title], [null, null], 'the walls: no tile line');
  assert.doesNotMatch(f.get(6).aria, /tile/i);
  setLang('ja');
  const j = fan(world());
  assert.deepEqual([j.get(0).line, j.get(0).title], ['最良：草原 +18', 'いちばん良いマス：草原（小麦） +18/\u2060時']);
  assert.deepEqual([j.get(5).line, j.get(5).title], ['空きマスなし', '空いているマスがありません']);
  setLang('en');
  // a world without buildings on tiles: the fan as before
  const plain = fan(world({ plots: false }));
  assert.equal(plain.size, 7);
  for (const [item, x] of plain) { assert.equal(x.line, null, `item ${item}`); assert.doesNotMatch(x.aria, /Best tile|No free tile/); }
});

test('tg57: Q-BLD3-1 (a) / buildings on tiles: while a tile is picked the bar\'s card is the tile list, not the fan', () => {
  setLang('en');
  const FS = world();
  FS.selected = { kind: 'tile', p: 2, q: 0, idx: 30 };
  FS.hand = { pop: 'build' };
  FS.buildPick = { item: 0, token: 1 };
  const card = String(hand.renderPop(FS, hand.handModel(FS)));
  assert.doesNotMatch(card, /fan-tok/);
  assert.equal([...card.matchAll(/data-act="plot-here"/g)].length, 2, 'the Farm\'s two tiles');
  assert.match(card, /<span class="plot-best">Best<\/span>/);
  // no plots world: a stray buildPick never swaps the fan away
  const plain = world({ plots: false });
  Object.assign(plain, { selected: FS.selected, hand: { pop: 'build' }, buildPick: { item: 0, token: 1 } });
  assert.match(String(hand.renderPop(plain, hand.handModel(plain))), /fan-tok/);
});

// ------------------------------------------------------------------ "While you wait" (hud/outlook.mjs demoOutlook), from the page's state
const ALL = { 0: [o(31)], 1: [o(31)], 2: [o(31)], 3: [o(31)], 4: [o(31)], 5: [o(31)] };
const LOW_ORE = { stores: [1220, 815, 662, 5, 122, 90, 40, 20], rates: [40, 30, 25, 1, 5, 0, 0, 0] };
const LOW_FOOD = { stores: [5, 815, 662, 305, 122, 90, 40, 20], rates: [1, 30, 25, 10, 5, 0, 0, 0] };
const labels = x => outlookActs(x).filter(a => a.act === 'build').map(a => [a.label, a.short ?? null, a.data]);

test('tg57: Q-LP66-1 (a), from the page\'s state: "While you wait" offers no building that has no free tile; with a tile it does', () => {
  setLang('en');
  // idle food, wood and stone; the next troops can be trained now. Every kind has a tile: Mine and Library are offered
  const all = demoOutlook(world({ demo: true, opts: ALL }));
  assert.deepEqual(all.map(x => x.kind), ['troops', 'idle']);
  assert.deepEqual(all[1].items, [3, 5]);
  // no tile for the Library: "Build: Library" is gone, the Mine stays
  const noLib = demoOutlook(world({ demo: true, opts: { ...ALL, 5: [] } }));
  assert.deepEqual(noLib[1].items, [3]);
  assert.deepEqual(labels(noLib[1]), [['Build: Mine (best tile)', 'Build: Mine (best tile)', { item: 3, best: 1 }]]);
  // no tile for the Mine either: no building is offered; the idle line still offers the training (food is idle)
  const none = demoOutlook(world({ demo: true, opts: { ...ALL, 3: [], 5: [] } }));
  assert.deepEqual(none[1].items, []);
  assert.deepEqual(outlookActs(none[1]).map(a => a.act), ['train']);
  // a kind with no tile that is not one of the idle uses changes nothing
  assert.deepEqual(demoOutlook(world({ demo: true, opts: { ...ALL, 1: [], 2: [], 4: [] } }))[1].items, [3, 5]);
});

test('tg57: Q-LP66-1 (a), from the page\'s state: the troop line\'s "Another Mine / Farm …" lever is dropped when that building has no free tile', () => {
  setLang('en');
  // ore binds the next troops: a Mine gets there sooner → the lever and its quick button
  const ore = demoOutlook(world({ demo: true, opts: ALL, ...LOW_ORE }));
  assert.deepEqual([ore[0].kind, ore[0].lever?.item], ['troops', 3]);
  assert.deepEqual(labels(ore[0]), [['Build: Mine (best tile)', 'Build: Mine (best tile)', { item: 3, best: 1 }]]);
  const oreNo = demoOutlook(world({ demo: true, opts: { ...ALL, 3: [] }, ...LOW_ORE }));
  assert.deepEqual([oreNo[0].kind, oreNo[0].lever, oreNo[0].secs], ['troops', null, ore[0].secs], 'no Mine tile: the wait is said without the lever');
  assert.deepEqual(labels(oreNo[0]), []);
  assert.deepEqual(oreNo[1].items, [5], 'and the idle line does not offer the Mine either');
  // food binds: the Farm's lever
  const food = demoOutlook(world({ demo: true, opts: ALL, ...LOW_FOOD }));
  assert.equal(food[0].lever?.item, 0);
  assert.deepEqual(labels(food[0]), [['Build: Farm (best tile)', 'Build: Farm (best tile)', { item: 0, best: 1 }]]);
  const foodNo = demoOutlook(world({ demo: true, opts: { ...ALL, 0: [] }, ...LOW_FOOD }));
  assert.equal(foodNo[0].lever, null);
  assert.ok(!foodNo[1].items.includes(0));
});

test('tg57: Q-BLD3-4 (a), from the page\'s state: the quick buttons say "(best tile)" only in a world with buildings on tiles', () => {
  setLang('en');
  const on = demoOutlook(world({ demo: true, opts: ALL, ...LOW_ORE }));
  assert.deepEqual(on.map(x => [x.kind, x.plots]), [['troops', true], ['idle', true]], 'both lines carry the world\'s flag');
  // the demo without buildings on tiles (no plots record): the old names, no short form, and every kind is offered
  const off = demoOutlook(world({ demo: true, plots: false, ...LOW_ORE }));
  assert.deepEqual(off.map(x => [x.kind, 'plots' in x]), [['troops', false], ['idle', false]]);
  assert.deepEqual(labels(off[0]), [['Build: Mine', null, { item: 3, best: 1 }]]);
  assert.deepEqual(off[1].items, [3, 5], 'no plots world: "no free tile" is never the case');
  assert.deepEqual(labels(off[1]).map(l => l[0]), ['Build: Mine', 'Build: Library']);
  // a plots world whose record is not read yet: as without plots
  const unread = world({ demo: true, opts: { ...ALL, 5: [] } });
  delete unread.plots;
  const u = demoOutlook(unread);
  assert.deepEqual(u[1].items, [3, 5]);
  assert.deepEqual(labels(u[1]).map(l => l[0]), ['Build: Mine', 'Build: Library']);
  // the phone's guide row: the short words on the button, the full name in the spoken text; without plots the plain name
  setLang('ja');
  const guide = { kind: 'guide', act: 'cg-go', data: { pop: 'build' }, kicker: 'ガイド 1/6' };
  const nx = outlookNext(guide, demoOutlook(world({ demo: true, opts: ALL, ...LOW_ORE })));
  assert.deepEqual([nx.short, nx.label, nx.act, nx.data, nx.outlook], ['鉱山を最良マスに建設', '鉱山を最良マスに建設', 'build', { item: 3, best: 1 }, 'troops']);
  assert.match(nx.text, /（鉱山を建てる（いちばん良いマスに））$/);
  const nx0 = outlookNext(guide, demoOutlook(world({ demo: true, plots: false, ...LOW_ORE })));
  assert.deepEqual([nx0.short, nx0.label], ['鉱山を建てる', '鉱山を建てる']);
  assert.match(nx0.text, /（鉱山を建てる）$/);
  setLang('en');
  // not the demo: no outlook at all
  assert.deepEqual(demoOutlook(world({ opts: ALL })), []);
});
