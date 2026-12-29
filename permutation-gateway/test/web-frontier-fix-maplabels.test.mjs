// fix-maplabels (owner r0ze 2026-12-06 16:31 — inbox 2026-12-06-1631-r0ze-flp67.md, Q-FLP67-3 (a); question
// 2026-12-06-1620-fix-lp67-questions.md): the strict rule PR #537 gave the turn captions applies to EVERY word of the map's
// effects — 「+61 マス測量」, the survey's caption, a moment's, a refusal's, 「送信中…」, a result's, the village's name at its
// landing, the recruits', a promotion's line, the battle's numbers (a word in 'off', canvas numbers otherwise) and the sealed
// march's caption: never on the HUD's rows, the goal card, a notice or toast or the drawer; never moved aside onto them —
// over its tile, else under it, else not shown.
// Five screens (390×844, 667×375, 667×360, 740×360, 1440×900) on a fake page: the HUD's own pieces (listed) and the demo's
// goal card and a toast that only the page knows (elementsFromPoint) — the move-aside put captions there.
// Keyless: no page, no socket.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { createClock } from '../../permutation-server/web/frontier/fx/clock.mjs';
import { createBus } from '../../permutation-server/web/frontier/fx/bus.mjs';
import { createEngine } from '../../permutation-server/web/frontier/fx/engine.mjs';
import { installEffects } from '../../permutation-server/web/frontier/fx/effects.mjs';
import * as S from '../../permutation-server/web/frontier/fx/stage.mjs';
import * as B from '../../permutation-server/web/frontier/people/battle.mjs';
import { stageBattle } from '../../permutation-server/web/frontier/fx/battle.mjs';
import { DEMO_SCENES } from '../../permutation-server/web/frontier/fx/demo.mjs';
import { project } from '../../permutation-server/web/map.mjs';
import { tileHex } from '../../permutation-server/web/frontier/fgeo.mjs';
import { setLang } from '../../permutation-server/web/lang.mjs';

const WEB = fileURLToPath(new URL('../../permutation-server/web/frontier/', import.meta.url));
const src = f => readFileSync(`${WEB}${f}`, 'utf8');

/** A context that keeps the texts it was asked to fill. */
function recCtx() {
  const texts = [];
  return new Proxy({}, {
    get: (o, k) => {
      if (k in o) return o[k];
      if (k === 'texts') return texts;
      if (k === 'measureText') return () => ({ width: 10 });
      if (k === 'createRadialGradient' || k === 'createLinearGradient') return () => ({ addColorStop() {} });
      if (k === 'fillText') return text => { texts.push(String(text)); };
      return () => undefined;
    },
    set: (o, k, v) => { o[k] = v; return true; },
  });
}

/**
 * A page of `width` × `height`: the map canvas over all of it, the HUD's pieces by selector (`hud`: what fx/safe.mjs
 * measures) and pieces only the page shows (`page`: the demo's goal card, a toast — no HUD list names them). The page
 * answers elementsFromPoint as a browser does: the pieces over the point, topmost first, then the map.
 */
function fakePage({ width, height, hud = {}, page = {} }) {
  const made = [];
  const doc = { head: null, body: null, defaultView: { innerWidth: width, innerHeight: height, getComputedStyle: e => ({ display: 'block', visibility: 'visible', position: e.id === 'panel' ? 'absolute' : 'static' }) } };
  const el = tag => {
    const vars = new Map(), attrs = new Map(), classes = new Set();
    const e = {
      tag, id: '', nodeType: 1, hidden: false, dataset: {}, children: [], parent: null, textContent: '', ownerDocument: doc, vars, classes, box: [0, 0, width, height], hit: false,
      get className() { return [...classes].join(' '); }, set className(v) { classes.clear(); for (const c of String(v).split(/\s+/).filter(Boolean)) classes.add(c); },
      classList: { add: (...c) => c.forEach(x => classes.add(x)), remove: (...c) => c.forEach(x => classes.delete(x)), contains: c => classes.has(c) },
      style: { setProperty: (k, v) => vars.set(k, v), getPropertyValue: k => vars.get(k) ?? '', removeProperty: k => vars.delete(k) },
      setAttribute: (k, v) => attrs.set(k, String(v)), getAttribute: k => attrs.get(k) ?? null,
      append(...kids) { for (const k of kids) { k.parent?.children?.splice?.(k.parent.children.indexOf(k), 1); k.parent = e; e.children.push(k); } },
      replaceChildren(...kids) { e.children.length = 0; e.append(...kids); },
      after(k) { k.parent = e.parent; const list = e.parent?.children ?? []; list.splice(list.indexOf(e) + 1, 0, k); },
      remove() { const list = e.parent?.children ?? []; const i = list.indexOf(e); if (i >= 0) list.splice(i, 1); e.parent = null; },
      contains(k) { for (let x = k; x; x = x.parent) if (x === e) return true; return false; },
      get parentElement() { return e.parent; },
      closest: () => null,
      getBoundingClientRect: () => ({ left: e.box[0], top: e.box[1], width: e.box[2] - e.box[0], height: e.box[3] - e.box[1], right: e.box[2], bottom: e.box[3] }),
      offsetLeft: 0, offsetTop: 0, clientWidth: width, clientHeight: height, width: 0, height: 0,
      getContext: () => (e.ctx ??= recCtx()),
      querySelector: () => null,
    };
    made.push(e);
    return e;
  };
  const find = sel => made.filter(e => e.parent && (sel.startsWith('#') ? e.id === sel.slice(1) : sel.startsWith('.') ? e.classes.has(sel.slice(1)) : sel === 'nav.tabs' ? e.tag === 'nav' && e.classes.has('tabs') : false));
  const inside = (e, x, y) => x >= e.box[0] && x <= e.box[2] && y >= e.box[1] && y <= e.box[3];
  Object.assign(doc, {
    createElement: el, createElementNS: (_, t) => el(t), getElementById: id => find(`#${id}`)[0] ?? null, querySelector: sel => find(sel)[0] ?? null, querySelectorAll: sel => find(sel),
    elementsFromPoint: (x, y) => [...made.filter(e => e.hit && e.parent && inside(e, x, y)).reverse(), ...(inside(canvas, x, y) ? [canvas] : [])],
  });
  doc.head = el('head'); doc.body = el('body');
  const main = el('main'); doc.body.append(main);
  const canvas = el('canvas'); canvas.id = 'frontier-map'; main.append(canvas);
  const toll = el('p'); toll.id = 'bell-toll'; main.append(toll);
  const rects = [];
  for (const [sel, box] of [...Object.entries(hud), ...Object.entries(page)]) {
    const h = el(sel === 'nav.tabs' ? 'nav' : 'div');
    if (sel.startsWith('#')) h.id = sel.slice(1); else h.className = sel.replace(/^nav\./, '').replace(/^\./, '');
    h.box = box; h.hit = true; main.append(h);
    rects.push({ sel, l: box[0], t: box[1], r: box[2], b: box[3] });
  }
  return { doc, main, canvas, toll, width, height, rects };
}

// the five screens: the strip, the dial and the dock (the HUD's list), the goal card and a toast (the page only)
const SCREENS = {
  '390x844': { hud: { '#topbar': [0, 0, 390, 48], '#bell-pill': [160, 4, 230, 70], 'nav.tabs': [0, 785, 390, 844] }, page: { '#demo-goal': [8, 56, 382, 150], '#toast': [16, 640, 374, 700] } },
  '667x375': { hud: { '#topbar': [0, 0, 667, 40], '#bell-pill': [300, 2, 366, 60], 'nav.tabs': [0, 335, 667, 375] }, page: { '#demo-goal': [60, 44, 607, 120], '#toast': [500, 190, 660, 240] } },
  '667x360': { hud: { '#topbar': [0, 0, 667, 40], '#bell-pill': [300, 2, 366, 60], 'nav.tabs': [0, 320, 667, 360] }, page: { '#demo-goal': [60, 44, 607, 118], '#toast': [500, 180, 660, 230] } },
  '740x360': { hud: { '#topbar': [0, 0, 740, 40], '#bell-pill': [337, 2, 403, 60], 'nav.tabs': [0, 320, 740, 360] }, page: { '#demo-goal': [70, 44, 670, 118], '#toast': [570, 180, 732, 230] } },
  '1440x900': { hud: { '#topbar': [0, 0, 1440, 48], '#bell-pill': [678, 3, 762, 87], '#hud-tl': [12, 60, 316, 96], '#rail': [12, 702, 300, 888], '#minimap': [1260, 720, 1428, 888], 'nav.tabs': [531, 826, 909, 888] }, page: { '#demo-goal': [480, 100, 960, 170], '#toast': [1000, 300, 1420, 380] } },
};
const TILE = { p: 2, q: 0, tile: 7 };
const HEX = tileHex(TILE.p, TILE.q, TILE.tile), W0 = project(HEX.q, HEX.r);

function handClock() { let ms = 1000; const c = createClock({ now: () => ms }); c.now(); return { c, tick: d => { ms += d; } }; }

/** An engine on that screen whose camera shows the tile TILE at screen point `at` (the map's own `project`). */
function staged(view, at, { motion = 'full' } = {}) {
  const [width, height] = view.split('x').map(Number);
  const page = fakePage({ width, height, ...SCREENS[view] });
  const queue = [];
  const raf = globalThis.requestAnimationFrame, caf = globalThis.cancelAnimationFrame, docWas = globalThis.document;
  globalThis.requestAnimationFrame = fn => { queue.push(fn); return queue.length; };
  globalThis.cancelAnimationFrame = () => {};
  globalThis.document = page.doc;
  const { c: clock, tick } = handClock();
  const bus = createBus();
  const fx = installEffects(createEngine({ clock, motion: () => motion, bus, audio: () => ({ play: () => true }) }));
  const stage = S.installStage(fx, { bus });
  const Z = 1.3;
  const map = { view: { x: W0.x, y: W0.y, zoom: Z }, lod: 'tile', art: {}, size: () => ({ width, height }), invalidate() {},
    project: (x, y) => ({ x: (x - W0.x) * Z + at.x, y: (y - W0.y) * Z + at.y }) };
  fx.mount({ map, canvas: page.canvas });
  const frames = n => { for (let i = 0; i < n && queue.length; i++) queue.shift()(0); };
  return { ...page, fx, bus, map, stage, queue,
    run(ms, step = 50) { for (let t = 0; t < ms; t += step) { tick(step); frames(1); } },
    done() { fx.unmount(); stage.off(); globalThis.requestAnimationFrame = raf; globalThis.cancelAnimationFrame = caf; if (docWas === undefined) delete globalThis.document; else globalThis.document = docWas; } };
}

const px = v => parseFloat(v);
const wide = ch => /[⺀-鿿＀-￯　-ヿ]/.test(ch);
/** The screen box of a caption or word as the effects lay it out on a page without layout (effects.mjs textBox + the plate's padding). */
function boxOfNode(n) {
  const tag = n.classes.has('fx-tag');
  const text = tag ? n.children.find(k => k.classes.has('fx-tag-plate'))?.children.at(-1)?.textContent ?? '' : n.textContent;
  const size = tag ? 14 : px(n.vars.get('--fx-fs') ?? '28');
  const w = [...text].reduce((a, ch) => a + (wide(ch) ? 1 : 0.6), 0) * size + (tag ? 22 + 18 : 0), h = tag ? 26 : size * 1.3;
  const s = tag ? 1 : px(n.vars.get('--fx-s') ?? '1');
  const x = px(n.vars.get('--fx-x')), y = px(n.vars.get('--fx-y'));
  return { text, tag, x, y, ax: px(n.vars.get('--fx-ax') ?? 'NaN'), l: x - (w * s) / 2, r: x + (w * s) / 2, t: y - (h * s) / 2, b: y + (h * s) / 2 };
}
/** Every caption and word standing visibly on the effects' layer. */
const shown = s => (s.fx.hud?.children ?? []).filter(k => (k.classes.has('fx-tag') || k.classes.has('fx-word')) && !k.hidden && Number(k.vars.get('--fx-o') ?? '1') > 0.05).map(boxOfNode);
const onPiece = (b, rects) => rects.filter(o => b.l < o.r && b.r > o.l && b.t < o.b && b.b > o.t).map(o => o.sel);

// each kind of caption of the map, from its own emitter (fx/stage.mjs) at the tile TILE
const KINDS = {
  'survey gain 「+61 マス測量」': fx => S.playGain(fx, { n: 61, q: HEX.q, r: HEX.r, seq: 1 }),
  'survey caption 「新しく N マスを測量しました」': fx => S.playReveal(fx, { tiles: [0, 1, 2, 3].map(i => ({ q: HEX.q + (i % 2), r: HEX.r - (i >> 1) + (i % 2 ? 0 : 0), at: 0.05 * i })).map((t, i) => (i === 3 ? { ...t, q: HEX.q - 1, r: HEX.r + 1 } : t)) }),
  'moment 「…が完成」': fx => S.playMoment(fx, { kind: 'built', ...TILE, own: true, label: '伐採場' }),
  'moment 「到着」': fx => S.playMoment(fx, { kind: 'arrive', ...TILE, own: true, faction: 0 }),
  'refusal 「送られていません」': fx => S.playRefused(fx, { id: 'r1', name: 'Build', tile: TILE }),
  'sending 「送信中…」': fx => S.playBusy(fx, { id: 'b1', name: 'Build', faction: 0, tile: TILE }),
  'result 「開封されました」': fx => S.playResult(fx, { result: 'arrival', ...TILE, faction: 0 }),
  'result 「来襲の恐れ」': fx => S.playResult(fx, { result: 'incoming', ...TILE, faction: 1 }),
  'landing: the village name': fx => S.playLanding(fx, { ...TILE, faction: 0, name: 'ラマール', impact: 0.2 }),
  'recruits 「新兵が村に入りました」': fx => S.playRecruits(fx, { tile: TILE, faction: 0 }),
  'promotion line 「村のまわりが広がりました」': fx => S.playPromotion(fx, { ...TILE, faction: 0, grew: true }),
  'sealed, no route 「封印済み」': fx => S.playSealed(fx, { id: 's1', name: 'Depart', faction: 0, tile: TILE, dest: null }),
  'turn caption (#537)': fx => S.playPlotYields(fx, { chips: [{ ...TILE, resource: 'Food', n: 3 }], home: TILE, turn: 9 }),
  'word (battle losses with effects off)': fx => fx.play('label', { x: W0.x, y: W0.y, text: '−120', lift: 0.9, dur: 3 }),
};

/** Where the tile is put on each screen: just under the goal card (the caption's place over it lies on the card); under the strip by the dial; on the toast. */
const PLACES = view => {
  const { page, hud } = SCREENS[view], g = page['#demo-goal'], t = page['#toast'], d = hud['#bell-pill'];
  return {
    'under the goal card': { x: (g[0] + g[2]) / 2, y: g[3] + 36 },
    'under the dial': { x: (d[0] + d[2]) / 2, y: Math.max(d[3], hud['#topbar'][3]) + 30 },
    'on the toast': { x: (t[0] + t[2]) / 2, y: (t[1] + t[3]) / 2 },
  };
};

for (const view of Object.keys(SCREENS)) for (const [kind, play] of Object.entries(KINDS)) {
  test(`Q-FLP67-3 (a) ${view} ${kind}: never on the HUD's rows, the goal card or a toast, never moved aside (three places)`, () => {
    setLang('ja');
    const bad = [];
    for (const [place, at] of Object.entries(PLACES(view))) {
      const s = staged(view, at);
      try {
        play(s.fx);
        // every frame of its life, as it rises and holds
        for (let t = 0; t < 3200; t += 50) {
          s.run(50, 50);
          for (const b of shown(s)) {
            const on = onPiece(b, s.rects);
            if (on.length) bad.push(`${place}: "${b.text}" on ${on.join(',')} at ${b.x.toFixed(0)},${b.y.toFixed(0)}`);
            // never moved aside: a tag stands right over (or under) the tile its leader starts at; a word right over its tile
            const ax = b.tag ? b.ax : at.x;
            if (Math.abs(b.x - ax) > 1 || Math.abs(ax - at.x) > 1) bad.push(`${place}: "${b.text}" moved aside to ${b.x.toFixed(0)} (its tile at ${at.x.toFixed(0)})`);
          }
        }
      } finally { s.done(); }
    }
    assert.deepEqual([...new Set(bad)].slice(0, 6), [], `${view} ${kind}: on the HUD or moved aside`);
  });
}

test('Q-FLP67-3 (a): in the open map every kind still shows over its tile (the rule hides only what has no room) — 1440×900 and 390×844', () => {
  setLang('ja');
  for (const view of ['1440x900', '390x844']) {
    const [w, h] = view.split('x').map(Number);
    const at = { x: w / 2, y: Math.round(h * 0.55) };
    for (const [kind, play] of Object.entries(KINDS)) {
      if (/turn caption/.test(kind)) continue;     // (the turn caption has its own fold and zoom rules: fix-lp67 test)
      const s = staged(view, at);
      try {
        play(s.fx);
        let best = null;
        for (let t = 0; t < 3200 && !best; t += 50) { s.run(50, 50); best = shown(s)[0] ?? null; }
        assert.ok(best, `${view} ${kind}: shown in the open map`);
        assert.ok(best.y < at.y, `${view} ${kind}: over its tile (${best.y.toFixed(0)} < ${at.y})`);
      } finally { s.done(); }
    }
  }
});

test('Q-FLP67-3 (a): reduced motion unchanged — the turn caption none, the other captions still stand where they have room (no motion, never moved aside)', () => {
  setLang('ja');
  const at = { x: 720, y: 500 };
  const s = staged('1440x900', at, { motion: 'reduced' });
  try {
    assert.equal(S.playPlotYields(s.fx, { chips: [{ ...TILE, resource: 'Food', n: 3 }], home: TILE, turn: 9 }), 0, 'no turn caption');
    S.playGain(s.fx, { n: 61, q: HEX.q, r: HEX.r, seq: 1 });
    s.run(1200);
    const b = shown(s);
    assert.equal(b.length, 1);
    assert.equal(b[0].text, '+61 マス測量');
    assert.ok(Math.abs(b[0].x - at.x) < 1 && b[0].y < at.y);
  } finally { s.done(); }
  // under the goal card with reduced motion: under its tile or none, never on the card
  const g = SCREENS['390x844'].page['#demo-goal'];
  const r = staged('390x844', { x: (g[0] + g[2]) / 2, y: g[3] + 36 }, { motion: 'reduced' });
  try {
    S.playGain(r.fx, { n: 61, q: HEX.q, r: HEX.r, seq: 1 });
    for (let t = 0; t < 3000; t += 50) { r.run(50, 50); for (const b of shown(r)) assert.deepEqual(onPiece(b, r.rects), [], `reduced: on ${onPiece(b, r.rects)}`); }
  } finally { r.done(); }
});

test('Q-FLP67-3 (a): a standing caption whose place is taken later (a toast comes, the camera pans) asks again: it moves under its tile or goes — never stays on the piece', () => {
  setLang('ja');
  const at = { x: 720, y: 500 };
  const s = staged('1440x900', at);
  try {
    S.playBusy(s.fx, { id: 'b1', name: 'Build', faction: 0, tile: TILE });    // 「送信中…」 stands 75 s
    s.run(600);
    const before = shown(s);
    assert.equal(before.length, 1);
    assert.ok(before[0].y < at.y, 'over its tile');
    // a toast comes over the place above the tile
    const toast = s.doc.getElementById('toast');
    toast.box = [before[0].l - 10, before[0].t - 10, before[0].r + 10, before[0].b + 10];
    s.rects.find(o => o.sel === '#toast') && Object.assign(s.rects.find(o => o.sel === '#toast'), { l: toast.box[0], t: toast.box[1], r: toast.box[2], b: toast.box[3] });
    s.run(400);
    const after = shown(s);
    assert.ok(after.every(b => !onPiece(b, s.rects).length), `not on the toast (${JSON.stringify(after)})`);
    assert.ok(after.length === 0 || after[0].y > at.y, 'under its tile, or not shown');
  } finally { s.done(); }
});

/** Runs `ms` and tells which captions stood on each other, which jumped, and how long each was there to be read. */
function read(s, ms, told = { on: new Set(), seen: {} }) {
  const touch = (a, b) => a.l < b.r && a.r > b.l && a.t < b.b && a.b > b.t; let last = {};
  for (let t = 0; t < ms; t += 50) {
    s.run(50, 50); const list = shown(s);
    for (const [i, a] of list.entries()) for (const b of list.slice(i + 1)) if (touch(a, b)) told.on.add(`"${a.text}" and "${b.text}"`);
    for (const b of list) { told.seen[b.text] = (told.seen[b.text] ?? 0) + 50; if (Math.abs(b.y - (last[b.text] ?? b.y)) > 20) told.on.add(`"${b.text}" jumped`); }
    last = Object.fromEntries(list.map(b => [b.text, b.y]));
  }
  return told;
}
test('two captions never stand on each other: a newcomer\'s first moments — the village lands, the survey grows round it, the turn brings food —, each is there to be read', () => {
  setLang('ja');
  for (const view of ['390x844', '1440x900']) {
    const [w, h] = view.split('x').map(Number), s = staged(view, { x: w / 2, y: Math.round(h * 0.5) });
    try {
      S.playLanding(s.fx, { ...TILE, faction: 0, name: 'ラマールの新しい村', impact: 0.2 }); S.playGain(s.fx, { n: 7, q: HEX.q, r: HEX.r, seq: 1 }); S.playPlotYields(s.fx, { chips: [{ ...TILE, resource: 'Food', n: 3 }], home: TILE, turn: 9 });
      const { on, seen } = read(s, 5000);
      assert.deepEqual([...on], [], view);
      for (const k of ['ラマールの新しい村', '+7 マス測量', '食料 +3']) assert.ok(seen[k] >= 900, `${view} "${k}" was there ${seen[k]} ms`);
    } finally { s.done(); }
  }
});
test('two captions never stand on each other: the later one goes under the tile; with both places taken it waits unseen, its clock still, and is then read whole; it waits 4 s at most; the first never moves for it', () => {
  for (const view of ['390x844', '1440x900']) {
    const [w, h] = view.split('x').map(Number), at = { x: w / 2, y: Math.round(h * 0.5) }, s = staged(view, at);
    try {
      const play = (text, dur) => s.fx.play('tag', { ...TILE, text, dur }); play('いち', 2.5); read(s, 300); play('に', 30); play('さん', 1.2);
      const told = read(s, 1000), now = () => shown(s).map(b => [b.text, b.y < at.y ? 'over' : 'under']);
      assert.deepEqual([[...told.on], now()], [[], [['いち', 'over'], ['に', 'under']]], view);
      read(s, 3000, told); assert.deepEqual([[...told.on], now()], [[], [['に', 'under']]], view); assert.ok(told.seen['さん'] >= 1000, `${view}: read whole, ${told.seen['さん']} ms`);
      play('よん', 30); play('ご', 1.2); read(s, 6000, told);
      assert.deepEqual([[...told.on], now(), told.seen['ご'], s.fx.hud.children.length], [[], [['に', 'under'], ['よん', 'over']], undefined, 2], `${view}: it gave up and is gone`);
    } finally { s.done(); }
  }
});
for (const first of ['the survey', 'the harvest']) test(`two captions never stand on each other: held back together by the turn's banner, with one place free beside the goal card (a phone), they come out one after the other (${first} asked for first)`, () => {
  setLang('ja');
  for (const view of ['390x844', '1440x900']) {
    const s = staged(view, PLACES(view)['under the goal card']), was = s.doc.querySelector, all = { left: 0, top: 0, right: s.width, bottom: s.height, width: s.width, height: s.height };
    try {
      let up = true; s.doc.querySelector = sel => (sel.startsWith('#bell-toll.') ? (up ? { getBoundingClientRect: () => all } : null) : was(sel));
      // (the harvest's caption comes later than the survey's, whichever was asked for first: then the one drawn first is not the one that came onto the layer first)
      const ask = [() => S.playGain(s.fx, { n: 7, q: HEX.q, r: HEX.r, seq: 1 }), () => S.playPlotYields(s.fx, { chips: [{ ...TILE, resource: 'Food', n: 3 }], home: TILE, turn: 9 })];
      for (const f of first === 'the survey' ? ask : ask.reverse()) f();
      const { on, seen } = read(s, 3000); assert.deepEqual([[...on], seen], [[], {}], `${view}: under the banner`);
      up = false; read(s, 5000, { on, seen }); assert.deepEqual([...on], [], view);
      for (const k of ['+7 マス測量', '食料 +3']) assert.ok(seen[k] >= 1000, `${view} "${k}" was there ${seen[k]} ms`);
    } finally { s.done(); }
  }
});
for (const [away, why] of [['under the turn\'s banner', 'toll'], ['off the screen, the camera elsewhere', 'camera']]) test(`two captions never stand on each other: one that stood and was for a while ${away} comes back as one that was not there; the one that took its place never moves for it`, () => {
  setLang('ja');
  for (const view of ['390x844', '1440x900']) {
    const home = PLACES(view)['under the goal card'], at = { ...home }, s = staged(view, at), was = s.doc.querySelector, all = { left: 0, top: 0, right: s.width, bottom: s.height, width: s.width, height: s.height };
    try {
      let up = false; s.doc.querySelector = sel => (sel.startsWith('#bell-toll.') ? (up ? { getBoundingClientRect: () => all } : null) : was(sel));
      // (asked for first, drawn first; it comes onto the layer second)
      s.fx.play('tag', { ...TILE, text: 'あと', dur: 6, delay: 1 }); s.fx.play('tag', { ...TILE, text: 'さき', dur: 6 });
      const told = read(s, 600); assert.deepEqual(shown(s).map(b => b.text), ['さき'], view);
      if (why === 'toll') up = true; else at.x = -5000;
      read(s, 1000, told); assert.deepEqual(shown(s), [], `${view}: away`);
      up = false; at.x = home.x; read(s, 9000, told);
      assert.deepEqual([...told.on], [], view); for (const k of ['さき', 'あと']) assert.ok(told.seen[k] >= 2000, `${view} "${k}" was there ${told.seen[k]} ms`);
    } finally { s.done(); }
  }
});
test('two captions never stand on each other: the camera brings two that stand on different tiles together — the later one gives way, the first stays; one that has ended and is kept for the rewind (the demo switch) holds no place', () => {
  const far = { p: 2, q: 0, tile: 4 };
  // (`turned`: the one that comes onto the layer later was asked for first, so it is drawn first)
  for (const view of ['390x844', '1440x900']) for (const turned of [false, true]) {
    const [w, h] = view.split('x').map(Number), at = { x: w / 2, y: Math.round(h * 0.5) }, s = staged(view, at); let zoom = 1.3; s.map.project = (x, y) => ({ x: (x - W0.x) * zoom + at.x, y: (y - W0.y) * zoom + at.y });
    try {
      const ask = [() => s.fx.play('tag', { ...TILE, text: 'い', dur: 30 }), () => s.fx.play('tag', { ...far, text: 'ろ', dur: 30, delay: 0.2 })]; for (const f of turned ? ask.reverse() : ask) f(); s.run(600);
      const apart = shown(s); assert.deepEqual(apart.map(b => b.text), ['い', 'ろ'], view); assert.ok(apart[0].r < apart[1].l || apart[1].r < apart[0].l || apart[0].b < apart[1].t || apart[1].b < apart[0].t, `${view}: apart`);
      zoom = 0.05; s.run(50); const near = shown(s), a = near.find(b => b.text === 'い'); assert.ok(a && a.y < at.y, `${view}: the first stays over its tile (${JSON.stringify(near)})`);
      const told = read(s, 2000); assert.deepEqual([...told.on], [], view); assert.ok(told.seen['い'] >= 2000 && shown(s).some(b => b.text === 'い' && Math.abs(b.y - a.y) < 1), `${view}: and goes on standing`);
      const k = staged(view, at); try { k.fx.keep = true; k.fx.play('tag', { ...TILE, text: 'は', dur: 1 }); k.run(1500); assert.equal(k.fx.hud.children.length, 1, 'kept'); k.fx.play('tag', { ...TILE, text: 'に', dur: 3 }); k.run(300); assert.ok(shown(k).some(b => b.text === 'に' && b.y < at.y), `${view}: over its tile, where the ended one stood`); } finally { k.done(); }
    } finally { s.done(); }
  }
});

// the canvas words: the sealed march's caption beside its seal and the battle's numbers over its sides
test('Q-FLP67-3 (a): the sealed march\'s caption (canvas) stands under its seal, else over it, else is not drawn — never moved onto the screen or a piece', () => {
  setLang('ja');
  // (its ribbon ends on the tile TILE: the seal stands there)
  const from = tileHex(2, 0, 4), a = { id: 'Depart#1', name: 'Depart', faction: 0, unit: 0, tile: { p: 2, q: 0, tile: 4 }, dest: TILE, points: [project(from.q, from.r), W0] };
  const CAP = '封印済み · あなたにだけ見えます';
  const drawn = (view, at) => {
    const s = staged(view, at);
    try {
      S.playSealed(s.fx, a);
      s.run(3600);
      const ctx = recCtx();
      s.fx.paintGround(ctx, { zoom: 1.3 });
      return ctx.texts.includes(CAP);
    } finally { s.done(); }
  };
  // the seal stands at the route's end: find where the route's end falls by putting the tile in the open first
  for (const view of Object.keys(SCREENS)) {
    const [w, h] = view.split('x').map(Number);
    assert.equal(drawn(view, { x: w / 2, y: Math.round(h * 0.6) }), true, `${view}: drawn in the open map`);
    assert.equal(drawn(view, { x: -900, y: -900 }), false, `${view}: its seal off the screen — not moved onto it`);
    const t = SCREENS[view].page['#toast'];
    assert.equal(drawn(view, { x: (t[0] + t[2]) / 2, y: (t[1] + t[3]) / 2 }), false, `${view}: its seal under the toast — not drawn`);
  }
});

test('Q-FLP67-3 (a): the battle\'s numbers (canvas) stand over their sides or are not drawn — never moved aside onto the goal card', () => {
  setLang('ja');
  const scene = (at = { q: HEX.q, r: HEX.r }) => { const d = DEMO_SCENES.held(at); return { p: 2, q: 0, bell: 43, tiles: [{ idx: 7, hex: at, attackers: d.attackers, defenders: d.defenders }] }; };
  const losses = (view, at) => {
    const s = staged(view, at, { motion: 'reduced' });
    try {
      const play = B.startBattle(scene(), 0);
      stageBattle(s.fx, play, { viewerFaction: 0 });
      s.run(300);
      return s.fx.top.ctx.texts.filter(x => /^−/.test(x));
    } finally { s.done(); }
  };
  for (const view of Object.keys(SCREENS)) {
    const [w, h] = view.split('x').map(Number);
    // (the numbers and the fate plates stand ~95 px over the fight: sideways the fight is put low enough for them to clear the goal card)
    assert.ok(losses(view, { x: w / 2, y: Math.round(h * (h < 500 ? 0.82 : 0.6)) }).length > 0, `${view}: the losses over the open map`);
    const g = SCREENS[view].page['#demo-goal'];
    assert.deepEqual(losses(view, { x: (g[0] + g[2]) / 2, y: (g[1] + g[3]) / 2 + 40 }), [], `${view}: over the goal card — not drawn, not moved aside`);
  }
});

test('Q-FLP67-3 (a): no move-aside is left for a word of the effects (source)', () => {
  const eff = src('fx/effects.mjs'), pieces = src('fx/pieces.mjs'), battle = src('fx/battle.mjs');
  assert.ok(!/s\.free\.place\(/.test(eff), 'effects.mjs: tag and label never call the move-aside');
  assert.ok(!/s\.free\.place\(/.test(pieces), 'pieces.mjs: the sealed caption never calls the move-aside');
  assert.ok(!/s\.unanchor\(at\.x, at\.y\)/.test(battle), 'battle.mjs: a number is never put where the move-aside sent it');
  assert.ok(/\bstrict: true\b/.test(src('fx/stage.mjs')), 'the turn captions keep their own flag (#537)');
});
