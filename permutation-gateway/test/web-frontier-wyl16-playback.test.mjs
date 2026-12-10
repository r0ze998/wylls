// wyl16-playback (r0ze WYL-16, inbox 2026-12-07-2021): the short battle playback a clash notice's 見る / View plays.
//
//   P1 the bent clock (people/warp.mjs): monotone, its inverse, the sequence ≤ 2.5 s, the kill blow at the scene's own pace
//   P2 the beats are derived from the record alone: move → (attack, hit) × 3 → attack, kill → result; the numbers each
//      beat shows are the scene's running total, ending on the record's own losses; the outcome is battleVerdict's
//   P3 the last frame of the sequence paints the record's own loss figures (the outcome shown equals the record)
//   P4 on the page, full motion: cues on the bent clock, the exchanges only nudge and the kill is the big shake; a Skip
//      button; Skip / Escape / a press on the map → the result at once, nothing left of the sequence (particles, shakes)
//   P5 reduced motion → the result at once (no travel, no particles, no shake, no Skip); effects off → numbers + title
//   P6 the screen-shake switch (fx/motion.mjs shakeOn, fui `shake`): off → no shake in full motion
//   P7 the page: the notice's View passes `short: true`; the setting row "Screen shake" with its English
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createClock } from '../../permutation-server/web/frontier/fx/clock.mjs';
import { createBus } from '../../permutation-server/web/frontier/fx/bus.mjs';
import { createEngine } from '../../permutation-server/web/frontier/fx/engine.mjs';
import { installEffects } from '../../permutation-server/web/frontier/fx/effects.mjs';
import { installStage } from '../../permutation-server/web/frontier/fx/stage.mjs';
import { stageBattle, skipStaged } from '../../permutation-server/web/frontier/fx/battle.mjs';
import { skipSpot } from '../../permutation-server/web/frontier/fx/playback.mjs';
import { setShakeSource, shakeOn } from '../../permutation-server/web/frontier/fx/motion.mjs';
import * as B from '../../permutation-server/web/frontier/people/battle.mjs';
import { warpScene, warpReal, warpEnd } from '../../permutation-server/web/frontier/people/warp.mjs';
import { playbackBeats } from '../../permutation-server/web/frontier/people/playback.mjs';
import * as fui from '../../permutation-server/web/frontier/fui.mjs';

const read = f => readFileSync(new URL(`../../permutation-server/web/${f}`, import.meta.url), 'utf8');

function recCtx() {
  const calls = new Map(), texts = [];
  const noop = () => {};
  return new Proxy({}, {
    get: (o, k) => {
      if (k in o) return o[k];
      if (k === 'calls') return calls;
      if (k === 'texts') return texts;
      if (k === 'measureText') return () => ({ width: 10 });
      if (k === 'createRadialGradient' || k === 'createLinearGradient') return () => ({ addColorStop: noop });
      if (k === 'fillText') return text => { texts.push(String(text)); };
      return () => { calls.set(k, (calls.get(k) ?? 0) + 1); return undefined; };
    },
    set: (o, k, v) => { o[k] = v; return true; },
  });
}

/** A page just large enough for the engine, with listeners (the Skip's Escape and map press). */
function fakePage() {
  const made = [];
  const listeners = new Map();
  const on = (t, k, fn) => { const key = `${t.tag}|${k}`; listeners.set(key, [...(listeners.get(key) ?? []), fn]); };
  const offL = (t, k, fn) => { const key = `${t.tag}|${k}`; listeners.set(key, (listeners.get(key) ?? []).filter(f => f !== fn)); };
  const doc = { tag: 'document', head: null, body: null, defaultView: null, addEventListener: (k, fn) => on(doc, k, fn), removeEventListener: (k, fn) => offL(doc, k, fn) };
  const el = tag => {
    const vars = new Map(), classes = new Set();
    const e = {
      tag, id: '', hidden: false, dataset: {}, children: [], parent: null, textContent: '', ownerDocument: doc, vars, classes, title: '', type: '',
      get className() { return [...classes].join(' '); }, set className(v) { classes.clear(); for (const c of String(v).split(/\s+/).filter(Boolean)) classes.add(c); },
      classList: { add: (...c) => c.forEach(x => classes.add(x)), remove: (...c) => c.forEach(x => classes.delete(x)), contains: c => classes.has(c) },
      style: { setProperty: (k, v) => vars.set(k, v), getPropertyValue: k => vars.get(k) ?? '', removeProperty: k => vars.delete(k) },
      setAttribute: () => {}, getAttribute: () => null,
      addEventListener: (k, fn) => on(e, k, fn), removeEventListener: (k, fn) => offL(e, k, fn),
      append(...kids) { for (const k of kids) { k.parent = e; e.children.push(k); } },
      replaceChildren(...kids) { e.children.length = 0; e.append(...kids); },
      after(k) { k.parent = e.parent; const list = e.parent?.children ?? []; list.splice(list.indexOf(e) + 1, 0, k); },
      remove() { const list = e.parent?.children ?? []; const i = list.indexOf(e); if (i >= 0) list.splice(i, 1); e.parent = null; },
      contains: x => x === e,
      getBoundingClientRect: () => ({ left: 280, top: 52, width: 800, height: 848 }),
      offsetLeft: 280, offsetTop: 52, clientWidth: 800, clientHeight: 848, width: 0, height: 0,
      getContext: () => (e.ctx ??= recCtx()),
      querySelector: () => null,
    };
    made.push(e);
    return e;
  };
  Object.assign(doc, { createElement: el, createElementNS: (_, t) => el(t), getElementById: id => made.find(e => e.id === id && e.parent) ?? null, querySelector: sel => (sel.startsWith('#') ? doc.getElementById(sel.slice(1)) : null), querySelectorAll: () => [] });
  doc.head = el('head'); doc.body = el('body');
  const main = el('main'); doc.body.append(main);
  const canvas = el('canvas'); canvas.id = 'frontier-map'; main.append(canvas);
  const fire = (t, k, ev) => { for (const fn of listeners.get(`${t.tag}|${k}`) ?? []) fn(ev); };
  return { doc, main, canvas, fire, listeners };
}

function staged(motion = 'full') {
  const page = fakePage();
  const queue = [];
  const raf = globalThis.requestAnimationFrame, caf = globalThis.cancelAnimationFrame, docWas = globalThis.document;
  globalThis.requestAnimationFrame = fn => { queue.push(fn); return queue.length; };
  globalThis.cancelAnimationFrame = () => {};
  globalThis.document = page.doc;
  let ms = 1000;
  const clock = createClock({ now: () => ms });
  clock.now();
  const bus = createBus();
  let level = motion;
  const sounds = [];
  const audio = () => ({ play: (name, o) => { sounds.push([name, o?.delay ?? 0]); return true; } });
  const fx = installEffects(createEngine({ clock, motion: () => level, bus, audio }));
  const stage = installStage(fx, { bus });
  const map = { view: { x: 0, y: 0, zoom: 1.3 }, lod: 'tile', art: {}, size: () => ({ width: 800, height: 848 }), invalidate: () => {} };
  fx.mount({ map, canvas: page.canvas });
  const frames = n => { for (let i = 0; i < n && queue.length; i++) queue.shift()(0); };
  return { ...page, fx, bus, clock, frames, sounds, queue,
    run(t, step = 20) { for (let x = 0; x < t; x += step) { ms += step; frames(1); } },
    done() { fx.unmount(); stage.off(); globalThis.requestAnimationFrame = raf; globalThis.cancelAnimationFrame = caf; if (docWas === undefined) delete globalThis.document; else globalThis.document = docWas; } };
}

// (the demo switch's sample sides, fx/demo.mjs DEMO_SCENES, written out: importing the switch pulls the page's state
//  module and its key paths into this test's closure, and a key test is skipped on PR CI — scripts/ci/node-key-tests.txt)
const DEMO_SCENES = Object.freeze({
  win: at => ({ attackers: [{ id: 'd1', faction: 0, unit: 0, stance: 1, before: 900, after: 760, fate: 'Stays', kind: 'arrival' }, { id: 'd2', faction: 0, unit: 1, stance: 1, before: 320, after: 290, fate: 'Stays', kind: 'arrival' }],
    defenders: [{ id: 'd3', faction: 2, unit: 3, stance: 0, before: 520, after: 0, fate: 'Destroyed', kind: 'resident' }, { id: 'g0', faction: 2, stance: 3, before: 260, after: 0, fate: 'Destroyed', kind: 'garrison' }], at }),
  camp: at => ({ attackers: [{ id: 'd1', faction: 0, unit: 2, stance: 2, before: 600, after: 510, fate: 'Stays', kind: 'arrival' }],
    defenders: [{ id: 'camp', faction: 6, stance: 0, before: 420, after: 0, fate: 'Destroyed', kind: 'camp' }], at }),
  held: at => ({ attackers: [{ id: 'd1', faction: 4, unit: 0, stance: 1, before: 1400, after: 0, fate: 'Destroyed', kind: 'arrival' }, { id: 'd2', faction: 4, unit: 4, stance: 1, before: 300, after: 300, fate: 'Retreated', kind: 'arrival' }],
    defenders: [{ id: 'g0', faction: 0, stance: 3, before: 800, after: 590, fate: 'Stays', kind: 'garrison' }, { id: 'd3', faction: 0, unit: 3, stance: 0, before: 450, after: 360, fate: 'Stays', kind: 'resident' }], at }),
  others: at => ({ attackers: [{ id: 'd1', faction: 3, unit: 5, stance: 2, before: 700, after: 420, fate: 'Stays', kind: 'arrival' }],
    defenders: [{ id: 'd3', faction: 1, unit: 0, stance: 0, before: 650, after: 0, fate: 'Destroyed', kind: 'resident' }], at }),
});
const scene = (name, at = { q: 16, r: -7 }) => { const d = DEMO_SCENES[name](at); return { p: 2, q: 0, bell: 43, tiles: [{ idx: 7, hex: at, attackers: d.attackers, defenders: d.defenders }] }; };
const K = B.PLAYBACK.knots;
const lossOf = list => list.reduce((a, x) => a + (x.before - x.after), 0);

test('P1 the bent clock: monotone, invertible, the sequence within 2.5 s, the kill blow at the scene\'s own pace', () => {
  assert.ok(B.PLAYBACK.SEQUENCE <= 2.5, 'the brief: ≤ 2.5 s');
  assert.equal(warpReal(K, B.PHASE.fates + 1.5), B.PLAYBACK.SEQUENCE, 'the result stands at the end of the sequence');
  assert.equal(K[0][1], B.PHASE.deploy, 'it begins with the move (the mist of the full scene left out)');
  assert.equal(K.at(-1)[1], B.PHASE.end, 'and ends with the scene\'s own exit');
  assert.ok(warpEnd(K) <= 3.6);
  let prev = -1;
  for (let t = 0; t <= warpEnd(K) + 0.5; t += 0.01) { const s = warpScene(K, t); assert.ok(s >= prev - 1e-9, 'never runs backwards'); prev = s; }
  for (const h of B.BATTLE_HITS) assert.ok(Math.abs(warpScene(K, warpReal(K, h)) - h) < 1e-9, 'inverse at each contact');
  // the moves of the playback, in order: the move, three exchanges, the kill
  const real = B.BATTLE_HITS.map(h => warpReal(K, h));
  assert.ok(real[0] > warpReal(K, B.PHASE.melee) && real[3] < B.PLAYBACK.SEQUENCE);
  // the kill: slope 1 around it, so the 70 ms hit-stop is 70 ms on screen; the exchanges are held ≥ 1 frame (16.7 ms)
  const slope = (a, b) => (warpScene(K, b) - warpScene(K, a)) / (b - a);
  assert.ok(Math.abs(slope(real[3] - 0.05, real[3] + 0.05) - 1) < 1e-9);
  for (const r of real.slice(0, 3)) assert.ok(B.HIT_STOP / slope(r, r + 0.01) >= 1 / 60, 'an exchange holds at least a frame');
  // a play on the bent clock lives exactly as long as its knots
  const play = B.startBattle(scene('win'), 0, 1, { warp: K });
  assert.equal(B.battleLive(play, warpEnd(K) - 0.01), true);
  assert.equal(B.battleLive(play, warpEnd(K) + 0.01), false);
  assert.equal(B.battleTime(play, 0), B.PHASE.deploy);
  // without a warp nothing changed
  assert.equal(B.battleTime(B.startBattle(scene('win'), 0), 2), 2);
  assert.equal(B.battleTime(B.startBattle(scene('win'), 0, 2.5), 2), 5);
});

test('P2 the beats come from the record alone and end on its own losses and outcome', () => {
  for (const name of ['win', 'camp', 'held', 'others']) {
    const sc = scene(name), pb = playbackBeats(sc);
    const kinds = pb.beats.map(b => b.beat);
    assert.deepEqual(kinds, ['move', 'attack', 'hit', 'attack', 'hit', 'attack', 'hit', 'attack', 'kill', 'result'], name);
    assert.ok(pb.beats.every((b, i, a) => i === 0 || b.at >= a[i - 1].at), `${name}: in time order`);
    assert.ok(pb.secs <= 2.5 && pb.beats.at(-1).at === pb.secs, `${name}: the result within 2.5 s`);
    const A = sc.tiles[0].attackers, D = sc.tiles[0].defenders;
    const res = pb.beats.at(-1);
    // the record's own figures (whole troops: before − after of each side)
    assert.deepEqual(res.tiles, [{ idx: 7, attackers: { before: A.reduce((a, x) => a + x.before, 0), after: A.reduce((a, x) => a + x.after, 0), loss: lossOf(A) }, defenders: { before: D.reduce((a, x) => a + x.before, 0), after: D.reduce((a, x) => a + x.after, 0), loss: lossOf(D) } }], name);
    const kill = pb.beats.find(b => b.beat === 'kill');
    assert.deepEqual(kill.shown, { attackers: lossOf(A), defenders: lossOf(D) }, `${name}: the kill shows the record's losses`);
    // the running total never goes down and never passes the record
    const shown = pb.beats.filter(b => b.shown).map(b => b.shown);
    for (let i = 1; i < shown.length; i++) for (const s of ['attackers', 'defenders']) assert.ok(shown[i][s] >= shown[i - 1][s] && shown[i][s] <= lossOf(s === 'attackers' ? A : D));
    // the outcome is battleVerdict's, read from the record's fates
    const v = B.battleVerdict(sc);
    assert.equal(res.verdict, v.kind); assert.equal(res.winner, v.winner);
    // a side the record says is gone has every figure down by the kill
    const plan = B.battlePlan(sc);
    for (const [i, side] of ['attackers', 'defenders'].entries()) {
      const total = plan.tiles[0].sides[i].groups.reduce((n, g) => n + g.n, 0);
      const down = pb.beats.filter(b => b.down).reduce((n, b) => n + b.down[side], 0);
      assert.equal(pb.beats[0].tiles[0][side], total);
      if ((side === 'attackers' ? A : D).every(x => x.after === 0)) assert.equal(down, total, `${name}: ${side} all fall`);
      else assert.ok(down < total, `${name}: ${side} some stand`);
    }
    assert.deepEqual(kill.fates, { attackers: plan.tiles[0].sides[0].fate, defenders: plan.tiles[0].sides[1].fate });
  }
  // nobody stood against the arrivals: nothing to play back
  assert.equal(playbackBeats({ p: 0, q: 0, bell: 1, tiles: [{ idx: 3, hex: { q: 0, r: 0 }, attackers: [{ id: 'a', faction: 1, unit: 0, stance: 0, before: 100, after: 100, fate: 'Stays', kind: 'arrival' }], defenders: [] }] }), null);
  assert.equal(playbackBeats(null), null);
});

test('P3 the end of the sequence paints the record\'s own loss figures', () => {
  for (const name of ['win', 'held']) {
    const sc = scene(name), play = B.startBattle(sc, 0, 1, { warp: K });
    const ctx = recCtx();
    assert.equal(B.paintBattle(ctx, play, { zoom: 2, now: B.PLAYBACK.SEQUENCE, lossText: n => `−${n}` }), true);
    const A = lossOf(sc.tiles[0].attackers), D = lossOf(sc.tiles[0].defenders);
    for (const n of [A, D].filter(n => n > 0)) assert.ok(ctx.texts.includes(`−${n}`), `${name}: −${n} shown (${ctx.texts.join(' ')})`);
    // and the very first frame shows no losses yet (the move)
    const first = recCtx();
    B.paintBattle(first, play, { zoom: 2, now: 0.05, lossText: n => `−${n}` });
    assert.ok(!first.texts.some(t => /^−\d/.test(t) && t !== '−0'), 'no loss before the first blow');
  }
});

test('P4 on the page: the bent clock\'s cues, the one big shake at the kill, Skip / Escape / a press on the map', () => {
  for (const how of ['button', 'escape', 'map', 'api']) {
    const s = staged('full');
    try {
      const play = B.startBattle(scene('win'), 0, 1, { warp: K });
      const h = stageBattle(s.fx, play, { focus: true, viewerFaction: 0, seed: `t|${how}` });
      assert.equal(h.dur, warpEnd(K));
      const clashes = s.sounds.filter(x => x[0] === 'clash').map(x => Math.round(x[1] * 1000));
      assert.deepEqual(clashes, B.BATTLE_HITS.map(t => Math.round(warpReal(K, t) * 1000)), 'a clash at each contact, on the bent clock');
      assert.ok(typeof h.skip === 'function');
      const btn = s.doc.body.children.find(e => e.dataset?.act === 'battle-skip');
      assert.ok(btn, 'a Skip button of the page');
      assert.equal(btn.textContent, 'スキップ');
      assert.ok(!s.main.children.includes(btn) && !btn.parent?.classes?.has?.('fx-hud'), 'not inside the aria-hidden effects layer');
      s.run(100);
      assert.equal(btn.hidden, false);
      // a moment into the exchanges: the shake of an exchange is small, the deciding blow's large
      const before = s.fx.particles.count;
      assert.ok(before > 100);
      if (how === 'button') s.fire(btn, 'click', { preventDefault() {}, stopPropagation() {} });
      else if (how === 'escape') s.fire(s.doc, 'keydown', { key: 'Escape', preventDefault() {}, stopPropagation() {} });
      else if (how === 'map') s.fire(s.doc, 'pointerdown', { target: s.canvas });
      else assert.equal(skipStaged(), true);
      assert.equal(play.warp, B.PLAYBACK.skipped, `${how}: skipped`);
      assert.ok(!s.doc.body.children.includes(btn), `${how}: the button is gone`);
      assert.equal(s.fx.particles.count, 0, `${how}: nothing of the sequence is left to fly`);
      assert.ok(s.fx.playing().includes('battle') && s.fx.playing().includes('banner'), `${how}: the result and its title at once`);
      // the result: the scene stands at the result frame from the first frame after the skip
      assert.equal(B.battleTime(play, play.t0 + 0.01), B.PHASE.fates + 1.5);
      assert.equal(skipStaged(), false, 'a skipped playback is not skipped again');
      s.run(1600);
      assert.equal(s.canvas.vars.get('--fx-sx') ?? '0.00px', '0.00px', 'no shake after the skip');
      s.run(800);
      assert.equal(s.queue.length, 0, 'everything ended');
      assert.equal((s.listeners.get('document|keydown') ?? []).length, 0, 'the Escape listener is gone');
    } finally { s.done(); }
  }
  // the shakes: the exchanges nudge (≤ 2.5 px), the kill is the big one (6 px)
  const s = staged('full');
  try {
    const amps = [];
    const was = s.fx.shake;
    s.fx.shake = (px, ms, o) => { amps.push([px, ms]); return was(px, ms, o); };
    stageBattle(s.fx, B.startBattle(scene('win'), 0, 1, { warp: K }), { viewerFaction: 0 });
    assert.deepEqual(amps, [[2, 120], [2, 120], [2.5, 130], [6, 220]]);
    // and the full scene keeps its own (wyl16-roster-impl, Q-W16R-5 a: its deciding blow, landed by a side with its leader —
    // the hero —, shakes at the engine's cap, 8 px / 250 ms, instead of 7.5 / 240; the short playback above is unchanged)
    amps.length = 0;
    stageBattle(s.fx, B.startBattle(scene('held'), 0), { viewerFaction: 0 });
    assert.deepEqual(amps, [[3, 150], [4, 160], [5, 180], [8, 250]]);
  } finally { s.done(); }
  // the full scene has no Skip
  const t = staged('full');
  try { const h = stageBattle(t.fx, B.startBattle(scene('win'), 0), { viewerFaction: 0 }); assert.equal(h.skip, undefined); assert.ok(!t.doc.body.children.some(e => e.dataset?.act === 'battle-skip')); } finally { t.done(); }
});

test('P4b the Skip stands in the bottom-right corner of the free stage, kept off the HUD by its place()', () => {
  const free = { stage: { left: 100, right: 900, top: 60, bottom: 700, width: 800, height: 640 }, place: (x, y, w, h) => ({ x, y: Math.min(y, 640 - h / 2), moved: true }) };
  assert.deepEqual(skipSpot(free), { x: 838, y: 622 });
  assert.equal(skipSpot({ stage: { left: 0, right: 150, top: 0, bottom: 50, width: 150, height: 50 } }), null, 'no room: not shown');
});

test('P5 reduced motion → the result at once; effects off → the numbers and the title', () => {
  let s = staged('reduced');
  try {
    // (lane-d-catchup: with fix-maplabels #541, owner Q-FLP67-3 (a), a loss number stands where it is struck or is not drawn —
    //  never moved aside onto the screen; the default tile (q 16, r -7) is off this 800 px stage, so the fight is put on it)
    const sc = scene('win', { q: 0, r: 0 }), play = B.startBattle(sc, 0, 1, { warp: K });
    const h = stageBattle(s.fx, play, { viewerFaction: 0 });
    assert.equal(s.fx.particles.count, 0, 'no particles');
    assert.deepEqual(s.fx.playing(), ['battle', 'banner'], 'the result and its title');
    assert.equal(h.skip, undefined, 'nothing to skip');
    assert.ok(!s.doc.body.children.some(e => e.dataset?.act === 'battle-skip'));
    s.run(60);
    const texts = s.fx.top.ctx.texts;
    for (const n of [lossOf(sc.tiles[0].attackers), lossOf(sc.tiles[0].defenders)]) assert.ok(texts.some(x => x.includes(String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ','))) || texts.some(x => x.includes(String(n))), `the record's −${n} on the first frame`);
    s.run(400);
    assert.equal(s.canvas.vars.get('--fx-sx') ?? '0.00px', '0.00px', 'no shake');
  } finally { s.done(); }
  s = staged('off');
  try {
    stageBattle(s.fx, B.startBattle(scene('win'), 0, 1, { warp: K }), { viewerFaction: 0 });
    assert.deepEqual(s.fx.playing(), ['label', 'label', 'banner']);
  } finally { s.done(); }
});

test('P6 the screen-shake switch: off → no shake even in full motion; the preference is kept', () => {
  const s = staged('full');
  try {
    assert.equal(shakeOn(), true, 'on by default');
    assert.equal(s.fx.shake(5, 180), true);
    setShakeSource(() => 'off');
    assert.equal(shakeOn(), false);
    assert.equal(s.fx.shake(5, 180), false, 'the switch takes the shake away');
    s.fx.clear();
    stageBattle(s.fx, B.startBattle(scene('win'), 0, 1, { warp: K }), { viewerFaction: 0 });
    assert.ok(s.fx.particles.count > 0, 'the rest of the playback still plays');
    s.run(2500);
    assert.equal(s.canvas.vars.get('--fx-sx') ?? '0.00px', '0.00px', 'and nothing shook');
    setShakeSource(() => null);
    assert.equal(shakeOn(), true, 'null reads as on');
    setShakeSource(() => 'on');
    assert.equal(shakeOn(), true);
  } finally { setShakeSource(() => null); s.done(); }
  assert.equal(fui.DEFAULTS.shake, 'on', "the format of #575/#576: 'on' | 'off' (fix-577, verify-pr577b F-3)");
});

test('P7 the page: the notice\'s View is the short playback; the setting row; English; the demo samples', () => {
  const app = read('frontier/app.mjs'), en = read('lang/en-frontier-play.mjs');
  assert.ok(app.includes('try { ok = await playBattle(p, q, bell, { focus: true, asked, short: true }); }'));
  assert.ok(app.includes("startBattle(scene, performance.now() / 1000, BATTLE_SPEEDS[fx] || 1, short ? { warp: PLAYBACK.knots } : {});"));
  // (fix-wyl16-stack: #575's one wiring of the shake switch — fx/index.mjs setShakeSource reads FS.ui.shake)
  assert.ok(app.includes("startFx({ map, canvas, effects: () => FS.ui?.effects, shake: () => FS.ui?.shake });"));
  assert.ok(app.includes('data-act="fx-shake"') && app.includes("'fx-shake': d =>"));
  for (const [ja, e] of [['画面の揺れ', 'Screen shake'], ['スキップ', 'Skip'], ['戦いの再生をとばして結果を見る', 'Skip the replay and see the result']]) assert.ok(en.includes(`'${ja}': '${e}'`), ja);
  const demo = read('frontier/fx/demo.mjs');
  assert.ok(demo.includes("'battle-playback': { ...battle('win', { warp: PLAYBACK.knots }), secs: 3.8 },") && demo.includes("'battle-playback-held'"));
  // the scenes the page stages by itself keep the setting's pace (no warp)
  assert.ok(app.includes("playBattle(x.battle.p, x.battle.q, x.battle.bell, { auto: true, focus: !!x.focus })"));
  // no number of the rules is touched: the playback module only reads the scene
  const pbSrc = read('frontier/people/playback.mjs');
  assert.doesNotMatch(pbSrc.replace(/^\s*\/\/.*$/gm, ''), /\.(before|after|loss)\s*=[^=]/, 'nothing assigned to a side\'s numbers');
});
