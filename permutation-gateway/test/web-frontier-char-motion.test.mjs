// char-motion (owner r0ze 2026-12-11 00:16, Phase 1; inbox 2026-12-11-0016-r0ze-char-motion.md): procedural motion on the
// characters behind ONE switch (web/frontier/people/charmotion-hook.mjs), demo only, from the demo's lazy chunk. Held here:
//   - the switch: ?charmotion=on|1|off|0, else the demo default (on since owner r0ze 2026-12-18, Q-CM-8 a; ?charmotion=off opts out);
//   - switch OFF (no hook) = the painters' old path: the same canvas calls, call for call, as before the hook existed
//     (and the same again after the motion is removed); reduced motion / Effects off with the motion installed = the
//     same still calls as OFF;
//   - every pose is a pure, seeded function of the clock (same input → same output; bounded amplitudes);
//   - the work painter draws nothing unless motion is full, and draws a builder / farmers where the record says;
//   - only the demo's lazy chunk imports the motion; the hook file imports nothing (first-load).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { CHAR_MOTION_DEMO_DEFAULT, charMotion, charMotionWanted, setCharMotion } from '../../permutation-server/web/frontier/people/charmotion-hook.mjs';
import {
  CM_DUST, CM_IDLE, CM_STRIDE, CM_VICTORY, CM_DRILL, charMotionApi, dustPuffs, drillPose, hammerPose, hoePose, idlePose, installCharMotion,
  leaderPose, noteVictory, clearVictories, paintVillageWork, seedOf, stridePose, victoryAge, victoryPose,
} from '../../permutation-server/web/frontier/people/charmotion.mjs';
import { paintToken } from '../../permutation-server/web/frontier/people/units.mjs';
import { paintMarcher } from '../../permutation-server/web/frontier/map/marcher.mjs';
import { forceMotion } from '../../permutation-server/web/frontier/fx/motion.mjs';

const src = f => readFileSync(new URL(f, import.meta.url), 'utf8');
/** A 2D context that records every call and every property set, in order (a canvas's whole output, as text). */
function recorder() {
  const log = [], props = { globalAlpha: 1 };
  const fmt = v => (typeof v === 'number' ? (Number.isFinite(v) ? +v.toFixed(6) : String(v)) : typeof v === 'object' && v !== null ? '[obj]' : v);
  const ctx = new Proxy(props, {
    get(o, k) {
      if (k === 'log') return log;
      if (k === 'getTransform') return () => ({ a: 1, b: 0, c: 0, d: 1, e: 0, f: 0 });
      if (k === 'measureText') return t => ({ width: String(t).length * 6 });
      if (k === 'createLinearGradient' || k === 'createRadialGradient') return () => ({ addColorStop() {} });
      if (k in o) return o[k];
      if (typeof k === 'symbol') return undefined;
      return (...a) => { log.push(`${String(k)}(${a.map(fmt).join(',')})`); };
    },
    set(o, k, v) { o[k] = v; log.push(`${String(k)}=${fmt(v)}`); return true; },
  });
  return ctx;
}
const tok = (over = {}) => ({ x: 100, y: 80, faction: 1, kind: 'spearman', face: 1, alpha: 1, own: true, phase: 0.37, p: 0, q: 0, tile: 5, troops: 400, ...over });
const drawToken = (t, at = 2.5) => { const ctx = recorder(); paintToken(ctx, t, { s: 30, k: 1, t: at, label: false }); return ctx.log.join('\n'); };
const withClock = (t, f) => { const old = globalThis.__fxNow; globalThis.__fxNow = () => t; try { return f(); } finally { globalThis.__fxNow = old; } };

test('char-motion: one switch — on by default in the walletless demo; ?charmotion=off|0 opts out (owner 2026-12-18, Q-CM-8 a)', () => {
  assert.equal(CHAR_MOTION_DEMO_DEFAULT, true);
  assert.equal(charMotionWanted('?charmotion=on'), true);
  assert.equal(charMotionWanted('?lang=ja&charmotion=1'), true);
  assert.equal(charMotionWanted(''), true, 'no switch: the demo default is on');
  assert.equal(charMotionWanted('?lang=ja'), true, 'another query, still the default');
  assert.equal(charMotionWanted('?charmotion=maybe'), true, 'an unknown value falls through to the default');
  assert.equal(charMotionWanted('?charmotion=off'), false);
  assert.equal(charMotionWanted('?charmotion=0'), false);
  assert.equal(charMotionWanted('?lang=en&charmotion=off'), false);
  assert.equal(charMotionWanted('?charmotion=off', true), false);
  assert.equal(charMotionWanted('?charmotion=0', true), false);
  assert.equal(charMotionWanted('', true), true);
  assert.equal(charMotionWanted('', false), false, 'a caller can still pass off');
  // the hook file is in the first-load script: no import, a few hundred bytes
  const hook = src('../../permutation-server/web/frontier/people/charmotion-hook.mjs');
  assert.doesNotMatch(hook, /^import /m);
  assert.match(hook, /export const CHAR_MOTION_DEMO_DEFAULT = true;/);
  assert.ok(hook.replace(/^\s*\/\/.*$/gm, '').replace(/\s+/g, ' ').length < 900, 'the hook stays tiny');
  // the player guide says the motion is on, and names the opt-out, in both languages
  for (const doc of ['../../docs/frontier/PLAY-DEMO.md', '../../docs/frontier/PLAY-DEMO.ja.md']) {
    const guide = src(doc);
    assert.match(guide, /charmotion=off/);
    assert.doesNotMatch(guide, /off by default until the owner has looked|オーナーが見るまで既定は OFF/);
  }
});

test('char-motion: switch OFF (no hook) = the old canvas calls; reduced / off motion with it installed = the same calls; removed = the same again', () => {
  setCharMotion(null);
  forceMotion('full');
  try {
    const cases = [tok(), tok({ kind: 'knight', phase: 0.81 }), tok({ walking: true, status: 'march' }), tok({ ghost: true, alpha: 0.5 }), tok({ lunge: 0.6 })];
    const off = withClock(4.2, () => cases.map(c => drawToken(c)));
    assert.ok(off.every(l => l.length > 0));
    // installed, but the motion level is not full: every pose is null → the painters' old path
    setCharMotion(charMotionApi);
    for (const lv of ['reduced', 'off']) {
      forceMotion(lv);
      assert.deepEqual(withClock(4.2, () => cases.map(c => drawToken(c))), off, `motion ${lv} = OFF`);
    }
    // full motion: every figure asks for its pose (node has no sheet: the stand-in figure is drawn, so only the dust of a
    // walker shows on this canvas); a fighting lunge keeps its own path (its pose is null)
    forceMotion('full');
    const asked = [];
    setCharMotion({ ...charMotionApi, host: t => { const p = charMotionApi.host(t); asked.push(p); return p; } });
    const on = withClock(4.2, () => cases.map(c => drawToken(c)));
    assert.equal(asked.length, cases.length);
    assert.ok(asked[0]?.idle && asked[1]?.idle && asked[2]?.puffs?.length && asked[3]?.lunge !== undefined, 'standing, rider, walker, drill: a pose each');
    assert.equal(asked[4], null);
    assert.notEqual(on[2], off[2], 'the walker raises dust');
    assert.equal(on[4], off[4], 'a fight’s lunge is untouched');
    // removed: OFF again, call for call
    setCharMotion(null);
    assert.deepEqual(withClock(4.2, () => cases.map(c => drawToken(c))), off);
    // the march column (map/marcher.mjs): the same rule
    const march = () => { const ctx = recorder(); paintMarcher(ctx, { x: 50, y: 60, face: 1, kind: 'mini', i: 1 }, { zoom: 1, faction: 2, unit: 0, now: 3100 }); return ctx.log.join('\n'); };
    const mOff = withClock(3.1, march);
    setCharMotion(charMotionApi); forceMotion('reduced');
    assert.equal(withClock(3.1, march), mOff);
    forceMotion('full');
    assert.notEqual(withClock(3.1, march), mOff, 'the stride and its dust when full');
  } finally { setCharMotion(null); forceMotion(null); }
});

test('char-motion: poses are pure and seeded — the same clock and phase give the same pose; amplitudes stay small', () => {
  for (const T of [0, 0.4, 3.3, 17.9, 123.45]) {
    for (const ph of [0, seedOf('a'), seedOf('host', 7)]) {
      assert.deepEqual(idlePose(T, ph, 1, 'spearman'), idlePose(T, ph, 1, 'spearman'));
      const p = idlePose(T, ph, 1, 'knight');
      assert.ok(p.idle.sy >= 1 && p.idle.sy <= 1 + CM_IDLE.up + 1e-9 && p.idle.sx <= 1 && p.idle.sx >= 1 - CM_IDLE.across - 1e-9);
      assert.ok(Math.abs(p.idle.dx) <= CM_IDLE.sway + 0.012 + 1e-9);
      assert.ok([1, -1].includes(p.face));
      const s = stridePose(T, 1.9, ph);
      assert.ok(s.lift >= 0 && s.lift <= CM_STRIDE.lift + 1e-9 && s.step >= 0 && s.step < 1);
      const L = leaderPose(T, ph);
      assert.ok(Math.abs(L.lean) < 0.06 && Math.abs(L.dx) < 0.02);
      const d = drillPose(T, ph);
      assert.ok(d.lunge >= 0 && d.lunge <= CM_DRILL.lunge + 1e-9);
      assert.ok(hammerPose(T, ph).arm <= 1.61 && hoePose(T, ph).bend <= 0.81);
    }
  }
  assert.equal(seedOf('x', 1), seedOf('x', 1)); assert.notEqual(seedOf('x', 1), seedOf('x', 2));
  // the look-around happens (some figure, some second) and the figures do not all breathe in step
  const looks = [...Array(400)].filter((_, i) => idlePose(i * 0.25, 0.3, 1).face === -1).length;
  assert.ok(looks > 0 && looks < 60, `looks ${looks}`);
  assert.notDeepEqual(idlePose(2, 0.1).idle, idlePose(2, 0.6).idle);
});

test('char-motion: dust — a puff at each foot-plant, at most 3 alive, fading; the victory hop is two hops and ends', () => {
  for (let T = 0; T < 5; T += 0.037) {
    const p = dustPuffs(T, 1.9, 0.2);
    assert.ok(p.length >= 1 && p.length <= 3, `${p.length} puffs at ${T}`);
    assert.ok(p.every(x => x.k >= 0 && x.k < 1));
  }
  assert.deepEqual([CM_DUST.life, CM_DUST.r1, CM_DUST.alpha], [0.5, 0.18, 0.42], 'the owner-approved dust (Q-CM-3 a) is the default');
  assert.equal(victoryPose(-0.1), null);
  assert.equal(victoryPose(CM_VICTORY.hops * CM_VICTORY.hop), null);
  const top = Math.max(...[...Array(100)].map((_, i) => victoryPose(i * 0.014)?.lift ?? 0));
  assert.ok(Math.abs(top - CM_VICTORY.height) < 0.01);
  assert.ok(victoryPose(0.06).sy < 1, 'anticipation: a crouch first');
  clearVictories();
  noteVictory({ p: 1, q: 2, tile: 3, faction: 0, at: 10 });
  assert.equal(victoryAge(1, 2, 3, 0, 10.5), 0.5);
  assert.equal(victoryAge(1, 2, 3, 4, 10.5), null, 'the winners only');
  assert.equal(victoryAge(1, 2, 3, 0, 10 + CM_VICTORY.secs + 0.1), null);
  clearVictories();
});

test('char-motion: the village at work — a builder at a plot under way, farmers on a finished farm and on grown fields; nothing unless full', () => {
  const R = 44;
  const tiles = [{ p: 0, pq: 0, idx: 5, q: 0, r: 0, x: 0, y: 0, hero: true, tier: 0 }, { p: 0, pq: 0, idx: 6, q: 1, r: 0, x: 76, y: 0 }, { p: 0, pq: 0, idx: 7, q: 2, r: 0, x: 152, y: 0 }];
  const work = { p: 0, q: 0, tile: 5, queue: [], plots: [{ p: 0, q: 0, tile: 6, item: 1, copies: [5000] }, { p: 0, q: 0, tile: 7, item: 0, copies: [100] }] };
  const st = mode => ({ t: 3.3, zoom: 1, px: 1, mode, tiles, work, chainNow: 1000, fields: [{ x: -20, y: 10 }], view: { x: 0, y: 0, zoom: 1 }, size: { width: 1440, height: 900 } });
  for (const m of ['reduced', 'off']) { const ctx = recorder(); assert.equal(paintVillageWork(ctx, st(m)), 0); assert.equal(ctx.log.length, 0, `${m}: no call`); }
  const ctx = recorder();
  const n = paintVillageWork(ctx, st('full'));
  const s = charMotionApi.stats();
  assert.equal(s.builders, 1); assert.equal(s.farmers, 3); assert.equal(n, 4);
  // far out (a tile radius under 30 screen px): none
  assert.equal(paintVillageWork(recorder(), { ...st('full'), zoom: 0.5 }), 0);
  assert.ok(R > 0);
});

test('char-motion: install wires the hook, hears victories and harvests on the bus, and takes it all away again', () => {
  const handlers = new Map(), painters = [];
  const bus = { on(type, fn) { handlers.set(type, fn); return () => handlers.delete(type); } };
  const fx = { onPaint(layer, fn) { painters.push(fn); return () => painters.splice(painters.indexOf(fn), 1); } };
  const h = installCharMotion(fx, { bus, viewer: () => 0 });
  try {
    assert.equal(charMotion(), charMotionApi);
    assert.equal(painters.length, 1);
    withClock(50, () => handlers.get('moment')({ kind: 'village', taken: true, p: 4, q: 5, tile: 6 }));
    assert.ok(Math.abs(victoryAge(4, 5, 6, 0, 50.2) - 0.2) < 1e-9, 'a village taken: a victory there');
    h.enable(false); assert.equal(charMotion(), null);
    h.enable(true); assert.equal(charMotion(), charMotionApi);
  } finally { h.off(); }
  assert.equal(charMotion(), null);
  assert.equal(painters.length, 0);
  assert.equal(handlers.size, 0);
});

test('char-motion: only the demo installs it — page-app behind charMotionWanted, the lazy chunk exports it, no other page imports it', () => {
  const app = src('../demo/src/page-app.mjs'), lazy = src('../demo/src/pathfx-lazy.mjs');
  assert.match(app, /if \(globalThis\.document && charMotionWanted\(\)\) pathFxChunk\(\)\.then\(\(\{ installCharMotion \}\)/);
  assert.match(app, /joined: \(\) => !!fstate\.FS\?\.citizen/, 'traveler CSS waits until a nation is chosen');
  assert.match(lazy, /export \{ installCharMotion \} from '\.\.\/\.\.\/\.\.\/permutation-server\/web\/frontier\/people\/charmotion\.mjs';/);
  assert.doesNotMatch(app, /from '[^']*people\/charmotion\.mjs'/, 'page-app never imports the motion statically');
  // no web page module imports the motion itself (only the hook): local play and the devnet page never get it
  const root = new URL('../../permutation-server/web/', import.meta.url);
  const walk = (dir, out = []) => { for (const e of readdirSync(dir, { withFileTypes: true })) { if (e.isDirectory()) { if (!['art', 'wasm', 'lang', 'node_modules'].includes(e.name)) walk(new URL(`${e.name}/`, dir), out); } else if (e.name.endsWith('.mjs')) out.push(new URL(e.name, dir)); } return out; };
  const importers = walk(root).filter(u => /from '[^']*charmotion\.mjs'/.test(readFileSync(u, 'utf8'))).map(u => u.pathname.split('/web/')[1]);
  assert.deepEqual(importers, [], `importers of people/charmotion.mjs: ${importers}`);
  // the painters read the hook and nothing else of it
  for (const f of ['frontier/people/units.mjs', 'frontier/map/marcher.mjs', 'frontier/people/onboard.mjs']) assert.match(src(`../../permutation-server/web/${f}`), /import \{ charMotion \} from '[^']*charmotion-hook\.mjs';/, f);
});

// ---- Phase 1.5 / Q-CM-5 (a) and Q-CM-7 (a) (owner 2026-12-11 00:58): road columns, battle cheer + dust, villagers, carts, travelers
import { paintVillageLife, setVillageLifeMotion } from '../../permutation-server/web/frontier/map/villagelife.mjs';
import { CM_CSS, CM_DUST_LARGE, markRoot, setDustPreset } from '../../permutation-server/web/frontier/people/charmotion.mjs';

test('char-motion B: the approved dust is the default; the larger one only when a review asks (Q-CM-8)', () => {
  assert.deepEqual([CM_DUST.r1, CM_DUST.alpha, CM_DUST.life], [0.18, 0.42, 0.5]);
  const size = () => { const ctx = recorder(); charMotionApi.paintDust(ctx, 0, 0, 100, [{ k: 0.5, side: 1 }], 1); return ctx.log.find(l => l.startsWith('ellipse(')); };
  const a = size(); setDustPreset('large'); const b = size(); setDustPreset('approved'); const c = size();
  assert.notEqual(a, b); assert.equal(a, c); assert.ok(CM_DUST_LARGE.r1 > CM_DUST.r1);
});

test('char-motion B: road columns, battle cheer, cart bump — only with the motion installed and full', () => {
  setCharMotion(null);
  assert.equal(charMotion()?.roads, undefined, 'no hook: map/fmap.mjs keeps F.KB alone');
  forceMotion('full'); assert.equal(charMotionApi.roads(), true);
  forceMotion('reduced'); assert.equal(charMotionApi.roads(), false, 'reduced motion: the marker as before'); forceMotion(null);
  forceMotion('full');
  try {
    // the cheer: two hops after the losses, staggered by the figure, then nothing
    const c = charMotionApi.cheer(0.3, 0.2);
    assert.ok(c && c.lift > 0);
    assert.equal(charMotionApi.cheer(5, 0.2), null);
    assert.ok(charMotionApi.cartBump(0.3, 'c1') >= 0 && charMotionApi.cartBump(0.3, 'c1') <= 1.6);
    assert.equal(charMotionApi.cartBump(1, 'c1'), 0);
    forceMotion('reduced');
    assert.equal(charMotionApi.cheer(0.3, 0.2), null); assert.equal(charMotionApi.cartBump(0.3, 'c1'), 0);
  } finally { forceMotion(null); }
  // the sources: each addition behind the hook, the old expression kept when it is null
  const fm = src('../../permutation-server/web/frontier/map/fmap.mjs');
  assert.match(fm, /if \(!F\.KB && charMotion\(\)\?\.roads\?\.\(\)\) spots\.push\(\.\.\.marcherSpots\(/);
  const bt = src('../../permutation-server/web/frontier/people/battle.mjs');
  assert.match(bt, /const won = !!cmB && g\.fate === 'Stays'/);
  assert.match(bt, /if \(!paintMini\(ctx, 0, 0, f\.s, f\.kind, o\)\)/, 'the battle figure painter line is main\'s');
  const eco = src('../demo/src/economyfx.mjs');
  assert.match(eco, /bump \? p\.y - q\.y - bump : p\.y - q\.y/);
  const tr = src('../demo/src/travelhud.mjs');
  assert.match(tr, /if \(charMotion\(\)\) \{ const w = m\.walk \? '1' : '0';/);
});

test('char-motion B: villagers — no hook = the old calls; hook + full = they bob / sway; reduced = the still picture', () => {
  const R = 44, SQ = Math.sqrt(3), FL = 0.76;
  const tile = (q, r, more = {}) => ({ q, r, x: SQ * R * (q + r / 2), y: R * 1.5 * r * FL, name: 'plains', cloud: false, lv: 3, fog: 'clear', p: 0, pq: 0, idx: (q + 50) * 100 + (r + 50), ...more });
  const tiles = []; for (let q = -3; q <= 3; q++) for (let r = -3; r <= 3; r++) tiles.push(q === 0 && r === 0 ? tile(0, 0, { site: 0, state: 1, owner: 1, tier: 2, hero: true }) : tile(q, r));
  const st = mode => ({ t: 3.7, zoom: 1, px: 1, mode, tiles, view: { x: 0, y: 0, zoom: 1 }, size: { width: 1440, height: 900 }, invalidate() {} });
  const draw = mode => { const ctx = recorder(); paintVillageLife(ctx, st(mode)); return ctx.log.join('\n'); };
  setVillageLifeMotion(null);
  const off = draw('full'), offStill = draw('reduced');
  setVillageLifeMotion(() => true);
  try {
    assert.notEqual(draw('full'), off, 'villagers move with the motion on');
    assert.equal(draw('reduced'), offStill, 'reduced motion: the same still picture');
  } finally { setVillageLifeMotion(null); }
  assert.equal(draw('full'), off, 'removed: as before');
});

test('char-motion B: the travelers\' CSS applies only under html[data-charmotion="full"]; reduced motion stops it', () => {
  for (const rule of CM_CSS.split('\n').filter(l => l.includes('{') && !l.startsWith('@') && !l.startsWith('}'))) assert.match(rule, /^html\[data-charmotion(="full")?\]/, rule);
  assert.match(CM_CSS, /@media \(prefers-reduced-motion: reduce\)\{html\[data-charmotion\] \.demo-trav\{animation:none!important;will-change:auto\}\}/);
  const attrs = new Map(), doc = { documentElement: { setAttribute: (k, v) => attrs.set(k, v), getAttribute: k => attrs.get(k) ?? null, hasAttribute: k => attrs.has(k), removeAttribute: k => attrs.delete(k) } };
  markRoot(doc, true); assert.equal(attrs.get('data-charmotion'), 'full');
  markRoot(doc, false); assert.equal(attrs.has('data-charmotion'), false);
  const prev = globalThis.document;
  globalThis.document = { documentElement: doc.documentElement, getElementById: () => null, createElement: () => ({ id: '' }), head: { appendChild() {} } };
  const held = installCharMotion({ onPaint: () => () => {} }, { joined: () => false });
  try {
    assert.equal(attrs.has('data-charmotion'), false, 'before a nation is chosen the traveler CSS stays off');
    assert.equal(charMotion(), charMotionApi, 'the canvas motion is installed either way');
  } finally { held.off(); globalThis.document = prev; }
  assert.equal(charMotion(), null);
});

test('char-motion (verify-pr704): a host\'s look-around is whole — 0.9 s every 9–15 s (Q-CM-4 a), never cut short by a weight shift', () => {
  let looks = 0;
  for (let i = 0; i < 60; i++) {
    const ph = (i + 0.5) / 60, starts = [];
    let prev = 1, start = null;
    for (let k = 0; k < 40_000; k++) {
      const T = k * 0.01, p = idlePose(T, ph, 1, 'spearman');
      if (p.face === -1) assert.ok(p.idle.dx === 0 && p.idle.frame === 0, `no weight shift while it looks (phase ${ph}, T ${T})`);
      if (p.face !== prev) {
        if (p.face === -1) { start = T; if (T > 0) starts.push(T); }   // (a look already under way at T = 0 began earlier)
        else if (start > 0) { looks++; assert.ok(Math.abs(T - start - CM_IDLE.lookHold) < 0.03, `a look lasts ${CM_IDLE.lookHold} s, not ${(T - start).toFixed(2)} s (phase ${ph}, T ${T.toFixed(2)})`); }
        prev = p.face;
      }
    }
    for (let j = 1; j < starts.length; j++) { const gap = starts[j] - starts[j - 1]; assert.ok(gap > CM_IDLE.lookEvery[0] - 0.03 && gap < CM_IDLE.lookEvery[1] + 0.03, `looks come every 9–15 s, not ${gap.toFixed(2)} s (phase ${ph})`); }
  }
  assert.ok(looks > 1500, `${looks} look-arounds seen`);
});

test('char-motion (verify-pr704): the page\'s handle has no dust preset — the larger Q-CM-8 dust cannot be set from the page', () => {
  const h = installCharMotion({ onPaint: () => () => {} }, {});
  try { assert.equal('dust' in h, false); assert.deepEqual(Object.keys(h).sort(), ['enable', 'harvest', 'off', 'stats', 'victory']); } finally { h.off(); }
  assert.ok(!/setDustPreset|CM_DUST_LARGE|dust\s*\(/.test(readFileSync(new URL('../demo/src/page-app.mjs', import.meta.url), 'utf8')), 'page-app never names the preset');
});
