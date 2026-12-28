// bld-impl-3 — buildings on tiles, slice 3 "make it understandable" (owner answers r0ze 2026-12-06 09:15, inbox
// 2026-12-06-0915-r0ze-bld3.md; plan docs/frontier/BLD-SLICE3.md on PR #527). Page only.
//   Q-BLD3-1 (a)  each build row says its best tile, or why it cannot be built now (no free tile / the queue is full);
//                 the hand's build fan says it too
//   Q-BLD3-2 (b)  one press stays; the tile list says "A building cannot be moved once placed."
//   Q-BLD3-3 (a)  where the number comes from, in the list rows and the "started" notice: "12 + 3 grassland + 3 wheat"
//   Q-BLD3-4 (a)  the "While you wait" quick button names what it does: "Build: Mine (best tile)"
//   Q-BLD3-7 (a)  Japanese player text says 科学 (not 学術)
// The browser check is demo/bld-impl-3-check.mjs.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import * as W from '../screens/world.mjs';
import { createLive } from '../screens/liveworld.mjs';
import * as PL from '../../permutation-server/web/frontier/fplots.mjs';
import { BUILD_ITEMS } from '../../permutation-server/web/frontier/fland.mjs';
import { tileHex, locate } from '../../permutation-server/web/frontier/fgeo.mjs';
import { setLang } from '../../permutation-server/web/lang.mjs';
import * as P from '../../permutation-server/web/frontier/hud/plots.mjs';

const src = f => readFileSync(new URL(f, import.meta.url), 'utf8');
const { T } = PL;
const V = tileHex(0, 0, 30);
const at = (dq, dr) => { const l = locate(V.q + dq, V.r + dr); return { p: l.p, q: l.q, tile: l.idx }; };
const FARM = BUILD_ITEMS[0].perHour, MINT_BASE = BUILD_ITEMS[4].perHour;
const wheatGrass = { ...at(1, 0), terrain: T.GRASSLAND, resource: PL.RESOURCE.WHEAT, bonus: 6, parts: { terrain: 3, resource: 3, adjacency: 0 }, level: 1, stack: false, contested: false, d: 1 };
const plains = { ...at(-1, 0), terrain: T.PLAINS, resource: 0, bonus: 2, parts: { terrain: 2, resource: 0, adjacency: 0 }, level: 1, stack: false, contested: false, d: 1 };
const bare = { ...at(0, 1), terrain: T.FOREST, resource: 0, bonus: 0, parts: { terrain: 0, resource: 0, adjacency: 0 }, level: 1, stack: false, contested: true, d: 1 };
const FS = { sample: { plots: true }, buildPick: { item: 0 }, plots: { v: 1, village: { p: 0, q: 0, tile: 30 }, plots: [], options: { 0: [wheatGrass, plains, bare], 4: [{ ...bare, terrain: T.HILLS, bonus: 2, parts: { terrain: 0, resource: 0, adjacency: 2 } }], 5: [] } } };

// ------------------------------------------------------------------ Q-BLD3-3 (a): the breakdown
test('Q-BLD3-3 (a): the number\'s breakdown from the world\'s parts — "12 + 3 grassland + 3 wheat" / 「12＋草原3＋小麦3」; nothing when the tile adds nothing', () => {
  assert.equal(FARM, 12, 'the owner\'s example: a Farm makes 12 an hour');
  setLang('en');
  assert.equal(P.plotBreakdown(0, wheatGrass), '12 + 3 grassland + 3 wheat');
  assert.equal(P.plotBreakdown(0, plains), '12 + 2 plains');
  assert.equal(P.plotBreakdown(4, FS.plots.options[4][0]), `${MINT_BASE} + 2 from neighbours`, 'slice 2 adjacency (Q-BLD-6)');
  assert.equal(P.plotBreakdown(1, bare), '', 'no bonus: the number is the building\'s own');
  assert.equal(P.plotBreakdown(0, { ...wheatGrass, parts: undefined }), '', 'a record without parts: no guess');
  setLang('ja');
  assert.equal(P.plotBreakdown(0, wheatGrass), '12＋草原3＋小麦3', 'the owner\'s own words');
  assert.equal(P.plotBreakdown(4, FS.plots.options[4][0]), `${MINT_BASE}＋となり2`);
  setLang('en');
});

test('Q-BLD3-3 (a): the list rows, the screen reader\'s line and the "started" notice carry it (EN/JA)', () => {
  setLang('en');
  const card = String(P.plotPickCard(FS));
  assert.match(card, /<strong class="plot-rate">Food \+18<\/strong><span class="plot-sum"> \(12 \+ 3 grassland \+ 3 wheat\)<\/span>/);
  assert.match(card, /<strong class="plot-rate">Food \+14<\/strong><span class="plot-sum"> \(12 \+ 2 plains\)<\/span>/);
  assert.match(card, /<strong class="plot-rate">Food \+12<\/strong>/, 'no bonus: no breakdown');
  assert.match(P.plotTileWords(FS, 0, wheatGrass), /Farm here: Food \+18\/h \(12 \+ 3 grassland \+ 3 wheat\)\. Best tile$/);
  assert.equal(P.plotPlacedWords(0, wheatGrass), 'Started a Farm on a Grassland tile (Food +18/h = 12 + 3 grassland + 3 wheat)');
  assert.equal(P.plotPlacedWords(1, bare), 'Started a Lumber camp on a Forest tile (Wood +10/h)', 'no bonus: as before');
  setLang('ja');
  assert.match(String(P.plotPickCard(FS)), /食料 \+18<\/strong><span class="plot-sum">（12＋草原3＋小麦3）<\/span>/);
  assert.equal(P.plotPlacedWords(0, wheatGrass), '農場を草原のマスに建て始めました（食料 +18/\u2060時＝12＋草原3＋小麦3）');
  setLang('en');
  // the page's notice is plotPlacedWords of the world's own option (which carries `parts`)
  assert.match(src('../../permutation-server/web/frontier/controller.mjs'), /const o = spot \? \(FS\.plots\?\.options\?\.\[item\] \?\? \[\]\)\.find\(x => x\.p === spot\.p && x\.q === spot\.q && x\.tile === spot\.tile\)/);
});

const hand = () => { let real = 1_000_000; return { wall: () => real, move: ms => { real += ms; } }; };
async function joined(nation = 0) {
  const c = hand();
  const live = createLive({ viewer: await W.viewer({ keyless: true }), keyless: true, stage: 'none', opening: true, territory: true, nations: true, landUpkeep: true, landClaim: true,
    turn: 12, delay: 3, landMs: 400, wall: c.wall, goal: true, plots: true });
  live.seen(); c.move(4_000); live.clock();
  assert.equal(live.testPlay.join(nation).ok, true);
  c.move(6_000); live.clock();
  return { live, c };
}

test('Q-BLD3-3 (a): in the demo world every option\'s parts add up to its bonus, so the breakdown adds up to the row\'s number', async () => {
  setLang('en');
  for (const nation of [0, 2, 4]) {
    const { live } = await joined(nation);
    const rec = live.plots();
    let n = 0, shown = 0;
    for (const [k, list] of Object.entries(rec.options)) {
      const item = Number(k);
      for (const o of list) {
        n++;
        assert.ok(o.parts, `item ${item}: the record carries parts`);
        assert.equal(o.parts.terrain + o.parts.resource + o.parts.adjacency, o.bonus, JSON.stringify(o));
        const s = P.plotBreakdown(item, o);
        if (!s) { assert.equal(o.bonus, 0); continue; }
        shown++;
        const sum = s.match(/\d+/g).map(Number).reduce((a, b) => a + b, 0);
        assert.equal(sum, P.plotPerHour(item, o), `${s} = ${P.plotPerHour(item, o)}`);
      }
    }
    assert.ok(n > 0, `nation ${nation}: options`);
    assert.ok(shown > 0, `nation ${nation}: at least one tile with a bonus`);
  }
});

// ------------------------------------------------------------------ Q-BLD3-2 (b): one press, one line
test('Q-BLD3-2 (b): one press still builds; the tile list says the building cannot be moved (EN/JA), on a phone over the chips', () => {
  setLang('en');
  assert.match(String(P.plotPickCard(FS)), /<p class="plot-perm">A building cannot be moved once placed\.<\/p>/);
  assert.doesNotMatch(String(P.plotPickCard({ ...FS, buildPick: { item: 5 } })), /plot-perm/, 'no tile: no line about placing');
  setLang('ja');
  assert.match(String(P.plotPickCard(FS)), /<p class="plot-perm">建てたあとは動かせません。<\/p>/);
  setLang('en');
  assert.match(src('../../permutation-server/web/frontier/app.mjs'), /'plot-here': d => \{[^\n]*mapRef\.pickEnd\(\{ p, q, tile \}\)/, 'a row press still builds at once (Q-BLD-11)');
  const css = src('../../permutation-server/web/frontier/frontier.css');
  assert.match(css, /#hand-pop\[data-pick="build"\] > \.plot-perm \{ order: -1; flex: 1 0 100%;/, 'phones: a full-width line over the chip row');
  assert.match(css, /#hand-pop\[data-pick="build"\] \.plot-list \{ flex: 1 1 0; min-width: 0; \}/, 'the chips and Cancel stay on one row');
});

// ------------------------------------------------------------------ Q-BLD3-4 (a): the quick button's name
test('Q-BLD3-4 (a): in a world with plots the quick buttons say "(best tile)"; elsewhere they read as before', async () => {
  const { outlookActs } = await import('../../permutation-server/web/frontier/hud/outlook.mjs');
  const idle = { kind: 'idle', items: [3, 5], train: null, caravan: false };
  const lever = { kind: 'troops', lever: { item: 0, resource: BUILD_ITEMS[0].resource, perHour: 12, secs: 60 }, leverTurn: 4 };
  setLang('en');
  assert.deepEqual(outlookActs({ ...idle, plots: true }).map(a => a.label), ['Build: Mine (best tile)', 'Build: Library (best tile)']);
  assert.deepEqual(outlookActs({ ...lever, plots: true }).map(a => a.label), ['Build: Farm (best tile)']);
  assert.deepEqual(outlookActs(idle).map(a => a.label), ['Build: Mine', 'Build: Library'], 'devnet / local play: unchanged');
  assert.deepEqual(outlookActs({ ...idle, plots: true }).map(a => a.data), [{ item: 3, best: 1 }, { item: 5, best: 1 }], 'still the best tile at once (Q-BLD-11)');
  setLang('ja');
  assert.deepEqual(outlookActs({ ...idle, plots: true }).map(a => a.label), ['鉱山を建てる（いちばん良いマスに）', '書庫を建てる（いちばん良いマスに）']);
  setLang('en');
  const out = src('../../permutation-server/web/frontier/hud/outlook.mjs');
  assert.match(out, /const plots = plotsOn\(FS\) \? \{ plots: true \} : \{\};/);
  assert.match(out, /out\.push\(\{ kind: 'troops', \.\.\.t, \.\.\.plots,/);
  assert.match(out, /out\.push\(\{ kind: 'idle', idle, \.\.\.u, \.\.\.plots \}\)/);
});

// ------------------------------------------------------------------ Q-BLD3-1 (a): the rows say why
test('Q-BLD3-1 (a): a full queue is said on the row; the fan\'s tokens say the best tile or "No free tile" (EN/JA)', () => {
  setLang('en');
  assert.equal(P.plotBestShort(FS, 0), 'Best: Grassland +18', 'one line in the fan\'s narrow token: terrain and number');
  assert.equal(P.plotBestShort(FS, 5), 'No free tile');
  const near = { ...FS, plots: { ...FS.plots, options: { 2: [{ ...bare, terrain: T.GRASSLAND }, { ...bare, terrain: T.PLAINS }] } } };
  assert.equal(P.plotBestShort(near, 2), `Best: Grassland +${BUILD_ITEMS[2].perHour}`);
  setLang('ja');
  assert.equal(P.plotBestShort(FS, 0), '最良：草原 +18');
  assert.equal(P.plotBestShort(FS, 5), '空きマスなし');
  setLang('en');
  const hold = src('../../permutation-server/web/frontier/screens/holding.mjs');
  assert.match(hold, /const queued = queue && why && \(c\.blocks \?\? \[\]\)\.includes\('QueueFull'\)/);
  assert.match(hold, /\$\{queued \? html`<span class="br-plot br-plot-queue">\$\{queued\}<\/span>` : plot \?/);
  assert.equal((hold.match(/buildRow\(c, whyOf\(c\), m\.have, FS, queueFull \? \{ freeIn \} : null\)/g) ?? []).length, 2, 'both lists');
  const hand = src('../../permutation-server/web/frontier/hud/hand.mjs');
  assert.match(hand, /\$\{plots && o\.kind === 'building' \? html`<span class="fan-plot\$\{plotNoTile\(FS, o\.item\) \? ' fan-plot-none' : ''\}" title="\$\{plotBestLine\(FS, o\.item\)\}">\$\{plotBestShort\(FS, o\.item\)\}<\/span>` : ''\}/);
  assert.match(hand, /\$\{plots && o\.kind === 'building' \? L`。\$\{plotBestLine\(FS, o\.item\)\}` : ''\}/, 'the token\'s spoken label says the full line');
  assert.match(hand, /plotPickCard\(FS\) : buildFan\(model, FS\);/);
});

test('Q-BLD3-1 (a): the Village card row in a rendered card — queue full says so on each building row (EN/JA)', async () => {
  const { L } = await import('../../permutation-server/web/lang.mjs');
  setLang('en');
  assert.equal(L`建設の列がいっぱい（あと ${'3m'} で空きます）`, 'Queue full (a slot frees in 3m)');
  assert.equal(L`建設の列がいっぱいです`, 'The build queue is full.');
  setLang('ja');
  assert.equal(L`建設の列がいっぱい（あと ${'3分'} で空きます）`, '建設の列がいっぱい（あと 3分 で空きます）');
  setLang('en');
});

// ------------------------------------------------------------------ Q-BLD3-7 (a): 科学
test('Q-BLD3-7 (a): Japanese player text says 科学 — the resource, the goal card, the research card; no 学術 left in the page\'s words', async () => {
  const { RESOURCES } = await import('../../permutation-server/web/frontier/fi18n.mjs');
  setLang('ja');
  assert.equal(RESOURCES.Science, '科学');
  setLang('en');
  assert.equal(RESOURCES.Science, 'Science');
  const root = new URL('../../permutation-server/web/frontier/', import.meta.url);
  const files = [];
  const walk = d => { for (const n of readdirSync(d)) { const f = new URL(n, d); if (statSync(f).isDirectory()) walk(new URL(`${n}/`, d)); else if (n.endsWith('.mjs')) files.push(f); } };
  walk(root);
  assert.ok(files.length > 50);
  const left = files.filter(f => /学術(?!院)/.test(readFileSync(f, 'utf8'))).map(f => f.pathname);
  assert.deepEqual(left, [], 'no 学術 in the frontier page');
  for (const t of ['en-frontier.mjs', 'en-frontier-play.mjs']) assert.doesNotMatch(src(`../../permutation-server/web/lang/${t}`), /学術(?!院)/, t);
  assert.match(src('../../permutation-server/web/frontier/hud/worldgoals.mjs'), /'world-first-tech': L`世界初の技術（科学）`/);
  assert.match(src('../../permutation-server/web/frontier/hud/research.mjs'), /L`世界初の技術（科学）：時代 \$\{fmtNum\(v\.era\)\}`/);
});

// ------------------------------------------------------------------ the words fit (browser: demo/bld-impl-3-check.mjs)
test('fit: the map tag at the cursor tile is short (the full sentence ran off a phone); the phone guide row says the short press', async () => {
  setLang('en');
  assert.equal(P.plotTileTag(FS, 0, wheatGrass), 'Grassland (Wheat) · Food +18 · Best');
  assert.equal(P.plotTileTag(FS, 0, plains), 'Plains · Food +14');
  setLang('ja');
  assert.equal(P.plotTileTag(FS, 0, wheatGrass), '草原（小麦） · 食料 +18 · いちばん良い');
  setLang('en');
  const app = src('../../permutation-server/web/frontier/app.mjs');
  assert.match(app, /get text\(\) \{ return \(short \?\? say\)\(\); \}/, 'the map paints `short`; the live line says `say` in full');
  assert.match(app, /mapNote\(\{ p: o\.p, q: o\.q, idx: o\.tile \}, \(\) => plotTileWords\(FS, item, o\), \(\) => plotTileTag\(FS, item, o\)\)/);
  const { outlookActs, outlookNext } = await import('../../permutation-server/web/frontier/hud/outlook.mjs');
  const idle = { kind: 'idle', items: [3], train: null, caravan: false, idle: [{ r: 1, n: 300 }], plots: true };
  setLang('ja');
  assert.equal(outlookActs(idle)[0].short, '鉱山を最良マスに建設', 'the guide row\'s one line cut 「鉱山を建てる（いちばん良…」');
  const next = outlookNext({ kind: 'guide', act: 'cg-go', data: { pop: 'build' }, kicker: 'ガイド 1/6' }, [idle]);
  assert.deepEqual([next.short, next.label], ['鉱山を最良マスに建設', '鉱山を最良マスに建設']);
  assert.match(next.text, /（鉱山を建てる（いちばん良いマスに））$/, 'the spoken label keeps the full words');
  setLang('en');
  assert.equal(outlookActs(idle)[0].short, 'Build: Mine (best tile)');
  assert.equal(outlookActs({ ...idle, plots: false })[0].short, undefined, 'no plots: no short form');
  const css = src('../../permutation-server/web/frontier/frontier.css');
  assert.match(css, /#hand-pop\[data-pick="build"\] \.plot-row \{ max-width: 100%; flex-wrap: wrap; white-space: normal; row-gap: 0; \}/, 'a chip never wider than the row');
  assert.match(css, /@media \(max-height: 500px\) \{\n  #hand-pop\[data-pick="build"\] \{ flex-wrap: nowrap; \}\n  #hand-pop\[data-pick="build"\] > \.plot-perm \{ flex: 0 0 8\.5em;/, 'sideways: the line beside the chips');
  assert.match(css, /\.hand-pop\[data-mode="fan"\] \.fan-tok:has\(\.fan-plot\) \{ padding-top: 5px; padding-bottom: 5px; gap: 1px; \}/, 'the fan\'s token keeps its height');
});
