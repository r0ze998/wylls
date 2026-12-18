// path-economy (owner r0ze 2026-12-07 23:41: more presentation per win path, tile design included; VISUAL ONLY): the
// walletless demo's great-work effects (demo/src/economyfx.mjs) — the site's four tile states, the carts' glide, the
// roads, the "+N %" at the site, the completion moment — trigger on the right game events of the real in-page world and
// never change its state, its record or the rules. EN + JA words.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as W from '../screens/world.mjs';
import { createLive } from '../screens/liveworld.mjs';
import * as F from '../demo/src/economyfx.mjs';
import { project } from '../../permutation-server/web/map.mjs';

const src = f => readFileSync(new URL(f, import.meta.url), 'utf8');
const hand = () => { let real = 1_000_000; return { wall: () => real, move: ms => { real += ms; } }; };
async function joined(nation, { science = true } = {}) {
  const c = hand();
  const live = createLive({ viewer: await W.viewer({ keyless: true }), keyless: true, stage: 'none', opening: true, territory: true, nations: true, landUpkeep: true, landClaim: true,
    turn: 12, delay: 3, landMs: 400, wall: c.wall, goal: true, science, economy: true });
  live.seen(); c.move(4_000); live.clock();
  assert.equal(live.testPlay.join(nation).ok, true);
  c.move(6_000); live.clock();
  return { live, turn: () => { c.move(12_000); live.clock(); } };
}
/** A recording fx engine (the page's engine has the same calls). */
function recorder() {
  const calls = [], painters = [];
  return { calls, painters, play(name, args) { calls.push({ name, args }); return []; }, shake(px, ms) { calls.push({ name: 'shake', args: { px, ms } }); return true; }, sound(name) { calls.push({ name: `sound:${name}`, args: {} }); return false; },
    onPaint(layer, fn) { painters.push({ layer, fn }); return () => {}; }, map: null };
}
/** A 2-D context that accepts every call (tests draw into it). */
const anyCtx = () => new Proxy({}, { get: (o, k) => (k in o ? o[k] : () => undefined), set: (o, k, v) => { o[k] = v; return true; } });
const deepFreeze = o => { if (o && typeof o === 'object' && !Object.isFrozen(o)) { Object.freeze(o); for (const v of Object.values(o)) deepFreeze(v); } return o; };
const clone = o => JSON.parse(JSON.stringify(o));

test('tile states: foundation → scaffold → rising → complete by the share built; one SVG per state, the player\'s rimmed in gold', () => {
  assert.deepEqual([0, 0.1, 0.249, 0.25, 0.59, 0.6, 0.999, 1].map(s => F.siteStage(s)), ['foundation', 'foundation', 'foundation', 'scaffold', 'scaffold', 'rising', 'rising', 'complete']);
  assert.equal(F.siteStage(0.4, 77), 'complete', 'a site the world says is done is complete');
  const svgs = F.STAGES.map(s => F.siteSvg(2, s));
  assert.equal(new Set(svgs).size, 4, 'four different markers');
  F.STAGES.forEach((s, i) => assert.match(svgs[i], new RegExp(`data-eco-stage="${s}"`)));
  assert.doesNotMatch(F.siteSvg(2, 'rising', false), /#ffd24d/i); assert.match(F.siteSvg(2, 'rising', true), /#ffd24d/i);
  const inner = F.siteInner({ nation: 1, share: 0.63, done: null }, { player: 1, lit: true });
  assert.match(inner, /data-eco-stage="rising"/); assert.match(inner, /class="eco-pct eco-up eco-mine">63%</);
  assert.match(F.siteInner({ nation: 4, share: 0.2, done: null }, { player: 1 }), /class="eco-pct">20%</);
});

test('EN / JA: the same words in both languages', () => {
  const keys = o => Object.keys(o).sort();
  assert.deepEqual(keys(F.WORDS.en), keys(F.WORDS.ja));
  assert.deepEqual(keys(F.WORDS.en.stage), F.STAGES.slice().sort()); assert.deepEqual(keys(F.WORDS.ja.stage), F.STAGES.slice().sort());
  assert.equal(F.WORDS.ja.doneRival('フィヨルダル'), 'フィヨルダルの大建造物が完成');
  assert.equal(F.wordsOf('ja'), F.WORDS.ja); assert.equal(F.wordsOf('en'), F.WORDS.en);
});

test('events from records: nothing on the first look or a new world; share up → arrive + "+N %"; stage, completion, taken, depart', () => {
  const site = (nation, share, done = null) => ({ nation, p: 1, q: 2, tile: 3 + nation, share, done });
  const rec = (sites, extra = {}) => deepFreeze({ posted: 10, player: 1, economy: { sites, recent: [], caravans: [], ...extra } });
  const a = rec([site(1, 0.2), site(5, 0.55)]);
  assert.deepEqual(F.economyEvents(null, a), []);
  assert.deepEqual(F.economyEvents({ ...a, posted: 9 }, rec([site(1, 0.5), site(5, 0.55)])), [], 'a new world tells nothing old');
  const b = rec([site(1, 0.3), site(5, 0.62)], { recent: [{ kind: 'delivered', nation: 1, caravan: 7, cargo: [240, 0, 0] }], caravans: [{ id: 9, nation: 5, hex: { q: 4, r: -2 } }] });
  const ev = F.economyEvents(a, b);
  assert.deepEqual(ev.map(e => `${e.kind}:${e.nation}`), ['arrive:1', 'pct:1', 'stage:1', 'arrive:5', 'pct:5', 'stage:5', 'depart:5']);
  assert.equal(ev[0].caravan, 7); assert.equal(ev[0].load, 240); assert.equal(ev[0].mine, true);
  assert.deepEqual([ev[1].from, ev[1].to], [20, 30]); assert.deepEqual([ev[2].from, ev[2].to], ['foundation', 'scaffold']);
  assert.deepEqual([ev[5].from, ev[5].to], ['scaffold', 'rising']); assert.equal(ev[5].mine, false);
  const c = rec([site(1, 0.3), site(5, 1, 40)], { recent: [{ kind: 'delivered', nation: 1, caravan: 7, cargo: [240, 0, 0] }, { kind: 'taken', nation: 1, caravan: 8, by: 5, cargo: [0, 120, 0], tile: { q: 3, r: 1 } }, { kind: 'taken', nation: 2, caravan: 11, by: 1, mine: true, cargo: [50, 0, 0], tile: { q: 6, r: 0 } }] });
  const ev2 = F.economyEvents(b, c);
  assert.deepEqual(ev2.map(e => `${e.kind}:${e.nation}`), ['taken:1', 'taken:2', 'arrive:5', 'pct:5', 'complete:5']);
  assert.equal(ev2[0].mine, true); assert.equal(ev2[0].raid, false); assert.equal(ev2[1].raid, true); assert.equal(ev2[1].load, 50);
  assert.deepEqual(ev2[0].hex, { q: 3, r: 1 });
});

test('how they look: a delivery puffs and pays coins at the site; the moment has a banner and a short shake; rivals distinct; off = no shake', () => {
  const at = { p: 1, q: 2, tile: 3 };
  const fx = recorder();
  F.playEconomy(fx, [{ kind: 'arrive', nation: 1, mine: true, caravan: 7, at }, { kind: 'pct', nation: 1, from: 20, to: 32, mine: true, at }], { words: F.WORDS.en });
  assert.deepEqual(fx.calls.map(c => c.name), ['flash', 'dust', 'burst', 'sound:seal', 'label']);
  assert.equal(fx.calls[2].args.kind, 'coin'); assert.equal(fx.calls[4].args.text, '+12%'); assert.equal(fx.calls[4].args.color, '#ffd24d');
  assert.ok(fx.calls.every(c => !c.args.seed || String(c.args.seed).startsWith('eco|')), 'seeded by the cause');
  const rv = recorder();
  F.playEconomy(rv, [{ kind: 'arrive', nation: 5, mine: false, at }, { kind: 'pct', nation: 5, from: 50, to: 55, mine: false, at }], { words: F.WORDS.en });
  assert.deepEqual(rv.calls.map(c => c.name), ['dust', 'label'], 'a rival: a small puff in its colour, a smaller ivory number');
  assert.ok(rv.calls[1].args.size < 26 && rv.calls[1].args.color !== '#ffd24d');
  const won = recorder();
  F.playEconomy(won, [{ kind: 'complete', nation: 1, mine: true, at }], { words: F.WORDS.ja, mode: 'full' });
  const names = won.calls.map(c => c.name);
  assert.ok(names.includes('banner') && names.includes('shake'), names.join());
  const b = won.calls.find(c => c.name === 'banner').args;
  assert.equal(b.title, '大建造物、完成'); assert.equal(b.tone, 'win');
  const sh = won.calls.find(c => c.name === 'shake').args; assert.ok(sh.px <= 8 && sh.ms <= 250, 'Vlambeer-small: ≤ 8 px, ≤ 250 ms (the engine clamps too)');
  const off = recorder();
  F.playEconomy(off, [{ kind: 'complete', nation: 1, mine: true, at }], { words: F.WORDS.en, mode: 'off' });
  assert.ok(!off.calls.some(c => c.name === 'shake'));
  const lost = recorder();
  F.playEconomy(lost, [{ kind: 'complete', nation: 5, mine: false, at }], { words: F.WORDS.en });
  assert.equal(lost.calls.find(c => c.name === 'banner').args.tone, 'loss'); assert.ok(!lost.calls.some(c => c.name === 'shake'));
  const tk = recorder();
  F.playEconomy(tk, [{ kind: 'taken', nation: 1, mine: true, raid: false, hex: { q: 3, r: 1 }, caravan: 8 }], { words: F.WORDS.en });
  assert.deepEqual(tk.calls.map(c => [c.name, c.args.text ?? c.args.color]), [['spark', '#e0604f'], ['tag', 'Caravan taken']]);
});

// fix-rpe (rec-path-effects Q-RPE-1 / Q-RPE-3): the clips showed the stage words on the "+N %" number and the raid's word
// pushed onto the dock with no loss at the site
test('fix-rpe: a new stage\'s words come after the "+N %" number has gone (Q-RPE-1)', () => {
  const at = { p: 1, q: 2, tile: 3 };
  const fx = recorder();
  F.playEconomy(fx, [{ kind: 'pct', nation: 1, from: 17, to: 34, mine: true, at }, { kind: 'stage', nation: 1, from: 'foundation', to: 'scaffold', mine: true, at }], { words: F.WORDS.en });
  const num = fx.calls.find(c => c.name === 'label'), words = fx.calls.find(c => c.name === 'tag'), ring = fx.calls.find(c => c.name === 'dust');
  assert.equal(num.args.text, '+17%'); assert.equal(num.args.dur, F.PCT_SECS); assert.ok(!num.args.delay, 'the number at once');
  assert.equal(words.args.text, 'Scaffolding up');
  assert.ok(words.args.delay >= num.args.dur, `the words wait ${words.args.delay} s ≥ the number's ${num.args.dur} s`);
  assert.equal(ring.args.delay, words.args.delay, 'the stage ring plays with its words');
  const ja = recorder();
  F.playEconomy(ja, [{ kind: 'pct', nation: 1, from: 51, to: 64, mine: true, at }, { kind: 'stage', nation: 1, from: 'scaffold', to: 'rising', mine: true, at }], { words: F.WORDS.ja });
  assert.equal(ja.calls.find(c => c.name === 'tag').args.text, '壁が立ち上がる');
  assert.ok(ja.calls.find(c => c.name === 'tag').args.delay >= F.PCT_SECS);
});

test('fix-rpe: a taken caravan is a caption of its tile (never a floating word moved aside), and the player\'s great work shows the loss (Q-RPE-3)', () => {
  const site = (nation, share) => ({ nation, p: 1, q: 2, tile: 3 + nation, share, done: null });
  const rec = (extra = {}) => deepFreeze({ posted: 10, player: 1, economy: { sites: [site(1, 0.51), site(5, 0.6)], recent: [], caravans: [], ...extra } });
  const a = rec(), b = rec({ recent: [{ kind: 'taken', nation: 1, caravan: 8, by: 4, cargo: [46, 24, 0], tile: { q: 3, r: 1 } }, { kind: 'taken', nation: 5, caravan: 9, by: 1, mine: true, cargo: [10, 0, 0], tile: { q: 6, r: 0 } }] });
  const ev = F.economyEvents(a, b);
  assert.deepEqual(ev[0].site, { p: 1, q: 2, tile: 4 }, 'the player\'s own site rides on the event');
  assert.equal(ev[0].load, 70);
  assert.equal(ev[1].site, undefined, 'a rival\'s caravan the player took: no site of the player\'s is told');
  const fx = recorder();
  F.playEconomy(fx, ev, { words: F.WORDS.en });
  assert.ok(!fx.calls.some(c => c.name === 'label'), 'no floating word (a label is moved aside onto the HUD when its tile is off screen)');
  const tags = fx.calls.filter(c => c.name === 'tag');
  assert.deepEqual(tags.map(c => [c.args.text, c.args.tone]), [['Caravan taken', 'ember'], ['−70 goods', 'ember'], ['Caravan seized', 'gold']]);
  assert.deepEqual([tags[0].args.q, tags[0].args.r], [3, 1], 'the raid\'s caption on the raid\'s tile');
  assert.deepEqual([tags[1].args.p, tags[1].args.q, tags[1].args.tile], [1, 2, 4], 'the loss on the player\'s great work');
  const flash = fx.calls.find(c => c.name === 'flash');
  assert.equal(flash.args.color, '#e0604f'); assert.equal(flash.args.tile, 4, 'the site flashes red');
  assert.ok(fx.calls.every(c => !c.args.seed || String(c.args.seed).startsWith('eco|')));
  const ja = recorder();
  F.playEconomy(ja, [ev[0]], { words: F.WORDS.ja });
  assert.deepEqual(ja.calls.filter(c => c.name === 'tag').map(c => c.args.text), ['隊商を奪われた', '荷 −70']);
  assert.equal(F.WORDS.en.lost(0), 'Caravan lost'); assert.equal(F.WORDS.ja.lost(0), '隊商を失った');
});

test('the real world: a caravan sent, walked and delivered plays depart, glide, arrive and "+N %" — and the world is not changed by it', async () => {
  const { live, turn } = await joined(1);
  let ms = 0;
  const fx = recorder(), eco = F.createEconomyFx({ fx, motion: () => 'full', now: () => ms, doc: null });
  const look = () => { const g = live.goal(), before = JSON.stringify(g), logAt = live.economyLog().length; const ev = eco.step(g); assert.equal(JSON.stringify(g), before, 'the record is not touched'); assert.equal(live.economyLog().length, logAt); assert.equal(JSON.stringify(live.goal()), before, 'nor the world'); return ev; };
  assert.deepEqual(look(), [], 'the first look tells nothing');
  assert.equal(fx.painters.length, 1, 'one ground painter'); assert.equal(fx.painters[0].layer, 'ground');
  const own = eco.ground.ownRoad; assert.ok(own && own.length >= 3, 'the player\'s road is drawn before a caravan goes');
  assert.equal((await live.relay('POST', '/gw/f/sample/caravan', {})).body.ok, true);
  const ev1 = look();
  assert.ok(ev1.some(e => e.kind === 'depart' && e.mine), JSON.stringify(ev1));
  assert.equal(eco.ground.ownRoad, null, 'with its caravan on the road, the road ahead of the caravan is drawn instead');
  const mineRoad = eco.ground.roads.find(r => r.mine); assert.ok(mineRoad && mineRoad.pts.length >= 2);
  const c0 = live.goal().economy.caravans.find(c => c.nation === 1);
  assert.deepEqual(c0.route[0], c0.hex, 'route: the caravan\'s road ahead, from where it stands'); assert.deepEqual(c0.route.at(-1), c0.dest);
  // a turn: the cart walks; between the polls it glides along the tiles it walked
  turn(); ms += 700;
  look();
  const c1 = live.goal().economy.caravans.find(c => c.id === c0.id);
  if (c1) {
    const el = { style: { translate: '' } }, root = { querySelector: sel => (sel === `[data-caravan="${c1.id}"]` ? el : null) }, id = (x, y) => ({ x, y });
    assert.deepEqual(eco.cart(c1, id), project(c1.hex.q, c1.hex.r), 'the marker\'s HTML stays on its tile (written once, not every frame)');
    ms += F.GLIDE_S * 300;
    assert.equal(eco.glide(root), 1); const mid = el.style.translate;
    assert.match(mid, /^-?\d+(\.\d)?px -?\d+(\.\d)?px$/); assert.notEqual(mid, '0.0px 0.0px', 'it glides: moved back along the road it walked');
    ms += F.GLIDE_S * 1000;
    eco.glide(root); assert.equal(el.style.translate, '', 'and lands on its tile');
    assert.ok(fx.calls.some(c => c.name === 'dust' && String(c.args.seed).startsWith('eco|trail|')), 'dust behind its wheels');
  }
  let got = null;
  for (let i = 0; i < 12 && !got; i++) { turn(); ms += 700; const ev = look(); got = ev.find(e => e.kind === 'arrive' && e.mine) ?? null; if (got) assert.ok(ev.some(e => e.kind === 'pct' && e.mine && e.to > e.from)); }
  assert.ok(got, 'the delivery was played');
  assert.ok(fx.calls.some(c => c.name === 'label' && /^\+\d+%$/.test(c.args.text)), '"+N %" at the site');
  // the painter draws the plinths, rings and roads into any context without throwing
  const n = fx.painters[0].fn(anyCtx(), { px: 1, mode: 'full', invalidate: () => {} });
  assert.ok(n >= 6, `drew ${n} things`);
});

test('the moment: a rival completing plays its banner once the turn\'s toll has cleared, and the result screen waits for it — not with effects off; reduced: no glide', async () => {
  const run = async (mode, bell = true) => {
    const { live, turn } = await joined(0, { science: false });
    let ms = 0, bellFn = null;
    const fx = recorder(), eco = F.createEconomyFx({ fx, motion: () => mode, now: () => ms, doc: null, onBus: (type, fn) => { if (type === 'bell') bellFn = fn; return () => {}; }, timer: () => {} });
    let g = live.goal(), n = 0;
    eco.step(g);
    while (!g.result && n++ < 300) { turn(); ms += 700; g = live.goal(); if (bell) bellFn?.({ turn: g.turn - 1 }); eco.step(g); }
    return { g, fx, eco, bellFn, tick: d => { ms += d; } };
  };
  const full = await run('full');
  assert.deepEqual(full.g.result.paths, [{ path: 'economy', nations: [5] }]);
  const banners = () => full.fx.calls.filter(c => c.name === 'banner');
  assert.equal(banners().length, 0, 'not over the turn\'s own banner: it waits for that turn\'s bell');
  assert.equal(full.eco.holding(), true, 'the result screen waits meanwhile');
  full.tick(1200); full.bellFn({ turn: full.g.turn }); full.tick(500); assert.equal(full.eco.flush(), true);
  assert.equal(banners().length, 1); const b = banners()[0].args;
  assert.equal(b.tone, 'loss'); assert.match(b.title, /great work complete|大建造物が完成/);
  assert.ok(Math.abs(b.delay - (F.MOMENT_DELAY - 0.5)) < 1e-6, `starts when the toll has cleared (${b.delay})`);
  assert.equal(full.eco.holding(), true);
  full.tick((b.delay + F.MOMENT_SECS) * 1000); assert.equal(full.eco.holding(), false, 'then the result screen');
  const nobell = await run('full', false);
  assert.equal(nobell.fx.calls.filter(c => c.name === 'banner').length, 0);
  nobell.tick(F.BELL_WAIT_S * 1000); assert.equal(nobell.eco.flush(), true, 'no bell within the wait: at once');
  assert.equal(nobell.fx.calls.find(c => c.name === 'banner').args.delay, 0);
  const off = await run('off');
  assert.equal(off.eco.holding(), false, 'effects off: the result at once');
  const red = await run('reduced');
  const c = red.g.economy.caravans[0];
  if (c) { assert.deepEqual(red.eco.cart(c, (x, y) => ({ x, y })), project(c.hex.q, c.hex.r)); const el = { style: { translate: '' } }; assert.equal(red.eco.glide({ querySelector: () => el }), 0, 'reduced motion: no glide'); assert.equal(el.style.translate, ''); }
});

test('wiring: the card\'s markers and poll call the economy presentation; the old static site marker is gone (tiny hunks only)', () => {
  const s = src('../demo/src/goalhud.mjs');
  // (lazy-pathfx: economyfx.mjs comes in the path effects' chunk, pathfx-lazy.mjs; the card makes it at its first poll)
  assert.match(src('../demo/src/pathfx-lazy.mjs'), /export \{ createEconomyFx \} from '\.\/economyfx\.mjs';/);
  // (fix-lp76: through the shared loader, pathfx-load.mjs — its one import('./pathfx-lazy.mjs') and one retry)
  assert.match(s, /^import \{ pathFxChunk, pathFxFirst \} from '\.\/pathfx-load\.mjs';$/m);
  assert.match(src('../demo/src/pathfx-load.mjs'), /import\('\.\/pathfx-lazy\.mjs'\)/);
  assert.match(s, /eco = pathMods\.createEconomyFx\(\{ doc, wake: ms => loop\.wakeIn\(ms\) \}\);/);
  assert.match(s, /try \{ eco\.step\(last\); \} catch/);
  assert.match(s, /!doc\.getElementById\('demo-result'\) && !eco\.holding\(\)\) \{/);
  assert.match(s, /\$\{eco\.siteHtml\(x, m\.player\)\}/);
  assert.match(s, /<div class="demo-caravan" data-caravan="\$\{c\.id\}" data-nation="\$\{c\.nation\}" data-eco="\$\{eco\.cartOf\(c\)\}"/);
  assert.match(s, /loop\.add\(\(\) => eco\.glide\(flags\)\);/);
  assert.doesNotMatch(s, /function siteSvg\(/);
  // visual only: the module imports no rule, world or save code and writes no record
  const m = src('../demo/src/economyfx.mjs');
  assert.doesNotMatch(m, /from '\.\.\/\.\.\/screens\//); assert.doesNotMatch(m, /section\?\.set|localStorage|relay\(/);
});
