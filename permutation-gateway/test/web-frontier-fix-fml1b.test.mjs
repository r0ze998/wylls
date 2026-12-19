// fix-fml1b (owner r0ze 2026-12-06 22:05, Q-VPR541-1 (a)): #541's strict rule stays (a battle's number is never moved
// aside: it stands over its side or is not drawn), and a battle the camera flies to (a clash notice's "View") is framed
// clear of the walletless demo's open goal card on a PC, so the attacker's final loss number and result tag — wider than
// the running numbers — are drawn at 1440 × 900 and 1280 × 800. Before: the fight was framed in the middle of the map,
// the final number's box reached the card's right edge and was not drawn (verify-pr541 play-battle2). Phones, upright and
// held sideways, stay as decided (Q-FML-2 (a)): the frame there is what it was.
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
import * as FB from '../../permutation-server/web/frontier/fx/battle.mjs';
import { freeOf, NARROW } from '../../permutation-server/web/frontier/fx/safe.mjs';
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
      // (a word's width as a browser measures it at the 32 px the battle asks at: about 0.55 em a letter)
      if (k === 'measureText') return text => ({ width: String(text).length * 17.5 });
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

// the screens: the strip, the dial, the corner pieces, the dock and the notices' column (the HUD's list); the goal card (the page only)
const CARD = { open: [12, 112, 322, 407], folded: [12, 112, 322, 222] };
const SCREENS = {
  '1440x900': { hud: { '#topbar': [0, 0, 1440, 48], '#bell-pill': [678, 3, 762, 87], '#hud-tl': [12, 60, 316, 96], '#rail': [12, 702, 300, 888], '#minimap': [1260, 720, 1428, 888], 'nav.tabs': [531, 826, 909, 888], '#feed': [1096, 112, 1428, 300] } },
  '1280x800': { hud: { '#topbar': [0, 0, 1280, 48], '#bell-pill': [598, 3, 682, 87], '#hud-tl': [12, 60, 316, 96], '#rail': [12, 602, 300, 788], '#minimap': [1100, 620, 1268, 788], 'nav.tabs': [451, 726, 829, 788], '#feed': [936, 112, 1268, 300] } },
  '390x844': { hud: { '#topbar': [0, 0, 390, 48], '#bell-pill': [160, 4, 230, 70], 'nav.tabs': [0, 785, 390, 844] }, card: [8, 56, 382, 150] },
  '667x375': { hud: { '#topbar': [0, 0, 667, 40], '#bell-pill': [300, 2, 366, 60], 'nav.tabs': [0, 335, 667, 375] }, card: [60, 44, 607, 120] },
  // (large phones held sideways: 760 px wide or more, so the page lays them out as a wide screen, the card at the left)
  '844x390': { hud: { '#topbar': [0, 0, 844, 40], '#bell-pill': [389, 2, 455, 60], 'nav.tabs': [233, 340, 611, 386] }, card: [12, 60, 322, 330] },
  '932x430': { hud: { '#topbar': [0, 0, 932, 40], '#bell-pill': [433, 2, 499, 60], 'nav.tabs': [277, 380, 655, 426] }, card: [12, 60, 322, 370] },
  '740x360': { hud: { '#topbar': [0, 0, 740, 40], '#bell-pill': [337, 2, 403, 60], 'nav.tabs': [0, 320, 740, 360] }, card: [70, 44, 670, 118] },
};
const TILE = { p: 2, q: 0, tile: 7 };
const HEX = tileHex(TILE.p, TILE.q, TILE.tile), W0 = project(HEX.q, HEX.r);

function handClock() { let ms = 1000; const c = createClock({ now: () => ms }); c.now(); return { c, tick: d => { ms += d; } }; }

/** An engine on that screen with a camera that can fly: the map shows its view's point in the middle of the canvas. */
function staged(view, { card = 'open', motion = 'full' } = {}) {
  const [width, height] = view.split('x').map(Number);
  const box = card === null ? null : SCREENS[view].card ?? CARD[card];
  const page = fakePage({ width, height, hud: SCREENS[view].hud, page: box ? { '#demo-goal': box } : {} });
  const queue = [];
  const raf = globalThis.requestAnimationFrame, caf = globalThis.cancelAnimationFrame, docWas = globalThis.document;
  globalThis.requestAnimationFrame = fn => { queue.push(fn); return queue.length; };
  globalThis.cancelAnimationFrame = () => {};
  globalThis.document = page.doc;
  const { c: clock, tick } = handClock();
  const bus = createBus();
  const fx = installEffects(createEngine({ clock, motion: () => motion, bus, audio: () => ({ play: () => true }) }));
  const stage = S.installStage(fx, { bus });
  const flights = [];
  // (the camera starts far from the fight: the notice's "View" sends it there)
  const map = { view: { x: W0.x + 900, y: W0.y - 400, zoom: 1.3 }, lod: 'tile', art: {}, size: () => ({ width, height }), invalidate() {},
    project: (x, y) => ({ x: (x - map.view.x) * map.view.zoom + width / 2, y: (y - map.view.y) * map.view.zoom + height / 2 }),
    flyTo(to) { flights.push({ ...to }); map.view = { x: to.x, y: to.y, zoom: to.zoom ?? map.view.zoom }; } };
  fx.mount({ map, canvas: page.canvas });
  const frames = n => { for (let i = 0; i < n && queue.length; i++) queue.shift()(0); };
  return { ...page, fx, bus, map, stage, queue, flights, box,
    run(ms, step = 50) { for (let t = 0; t < ms; t += step) { tick(step); frames(1); } },
    done() { fx.unmount(); stage.off(); globalThis.requestAnimationFrame = raf; globalThis.cancelAnimationFrame = caf; if (docWas === undefined) delete globalThis.document; else globalThis.document = docWas; } };
}

// the fight of the owner's evidence: 400 of the viewer's march on a camp of 500 and are bounced home with 342 (−58)
const scene = () => ({ p: 2, q: 0, bell: 49, tiles: [{ idx: 7, hex: { q: HEX.q, r: HEX.r },
  attackers: [{ id: 'a1', faction: 0, unit: 0, stance: 1, before: 400, after: 342, fate: 'Retreated', kind: 'arrival' }],
  defenders: [{ id: 'c1', faction: -1, unit: 0, stance: 0, before: 500, after: 470, fate: 'Stays', kind: 'camp' }] }] });
const FINAL = { en: '−58 troops', ja: '−58 兵' };
const fateText = () => 'Bounced home';

/** The battle the camera flies to on that screen: what the top canvas was asked to write, the flight, the frame. */
function played(view, { card = 'open', motion = 'reduced', lang = 'en', ms = 400 } = {}) {
  setLang(lang);
  const s = staged(view, { card, motion });
  try {
    const whole = s.fx.free().stage;
    const frame = FB.battleFrame(s.fx);
    const play = B.startBattle(scene(), 0);
    FB.stageBattle(s.fx, play, { focus: true, zoom: FB.BATTLE_ZOOM, viewerFaction: 0, fateText });
    s.run(ms);
    const banner = (s.fx.hud?.children ?? []).find(k => k.classes.has('fx-banner')) ?? null;
    const title = banner ? { left: parseFloat(banner.vars.get('--fx-l')), width: parseFloat(banner.vars.get('--fx-w')) } : null;
    // (where the fight's tile stands on screen after the flight)
    const at = s.map.project(W0.x, W0.y);
    return { texts: [...s.fx.top.ctx.texts], flights: s.flights, frame, whole, box: s.box, at, title };
  } finally { s.done(); setLang('ja'); }
}

for (const view of ['1440x900', '1280x800']) {
  test(`Q-VPR541-1 (a): ${view}, goal card open — the battle the camera flies to is framed beside the card: the final loss number and the result tag are drawn`, () => {
    for (const lang of ['en', 'ja']) for (const motion of ['reduced', 'full']) {
      const r = played(view, { lang, motion, ms: motion === 'full' ? 4700 : 400 });
      const what = `${view} ${lang} ${motion}`;
      assert.equal(r.flights.length, 1, `${what}: the camera was sent once`);
      assert.ok(r.frame.clear, `${what}: the stage is cut clear of the card`);
      assert.ok(r.frame.clear.left >= r.box[2] + FB.BATTLE_CLEAR_GAP - 0.5, `${what}: the stage starts right of the card (${r.frame.clear.left} vs ${r.box[2]})`);
      assert.ok(r.frame.stage.width >= FB.BATTLE_CLEAR_MIN, `${what}: a stage wide enough is left`);
      assert.ok(Math.abs(r.at.x - r.frame.x) < 1.5, `${what}: the fight's tile stands in the middle of that stage (${r.at.x} vs ${r.frame.x})`);
      assert.ok(r.frame.x > r.whole.left + r.whole.width / 2 + 40, `${what}: right of where it stood`);
      // (#541's strict rule: a number is drawn only where nothing of the page lies under its box — so drawn is in sight)
      assert.ok(r.texts.includes(FINAL[lang]), `${what}: the final loss number is drawn (${[...new Set(r.texts.filter(x => /^−/.test(x)))].join(' ')})`);
      assert.ok(r.texts.includes('Bounced home'), `${what}: the result tag is drawn`);
      assert.ok(r.title && r.title.left >= r.frame.clear.left - 0.5 && r.title.left + r.title.width <= r.frame.clear.right + 0.5, `${what}: the verdict's title stands over the fight, not over the card (${JSON.stringify(r.title)})`);
    }
  });
}

test('Q-VPR541-1 (a): the card folded or absent on a PC — nothing reaches into the scene: the frame is what it was', () => {
  for (const view of ['1440x900', '1280x800']) for (const card of ['folded', null]) {
    const r = played(view, { card });
    assert.equal(r.frame.clear, undefined, `${view} ${card}: not cut`);
    // (lane-d-catchup: battleFrame measures the stage now — main's fx.free(true), wyl16 — so it is an equal box, not the same object)
    assert.deepEqual(r.frame.stage, r.whole, `${view} ${card}: the whole stage`);
    assert.ok(Math.abs(r.frame.x - (r.whole.left + r.whole.width / 2)) < 0.01, `${view} ${card}: in its middle`);
    assert.ok(r.texts.includes(FINAL.en) && r.texts.includes('Bounced home'), `${view} ${card}: the final number and the tag are drawn`);
    assert.equal(r.title && r.title.left <= r.whole.left + 0.5, true, `${view} ${card}: the title across the stage`);
  }
});

test('Q-FML-2 (a) stays: a phone, upright or held sideways, is not framed round the card (the strict rule alone decides there)', () => {
  for (const view of ['390x844', '667x375', '740x360', '844x390', '932x430']) {
    const [w, h] = view.split('x').map(Number);
    assert.ok(w < NARROW || h < FB.BATTLE_CLEAR_HEIGHT);
    const r = played(view);
    assert.equal(r.frame.clear, undefined, `${view}: not cut`);
    // (lane-d-catchup: battleFrame measures the stage now — main's fx.free(true), wyl16 — so it is an equal box, not the same object)
    assert.deepEqual(r.frame.stage, r.whole, `${view}: the whole stage`);
    assert.ok(Math.abs(r.frame.x - (r.whole.left + r.whole.width / 2)) < 0.01, `${view}: in its middle`);
  }
});

test('stageClearOf: a piece in the scene\'s band cuts its side off the stage; none out of the band, none that would leave too little', () => {
  const st = { left: 0, top: 96, right: 1096, bottom: 826, width: 1096, height: 730 };
  const band = { top: 300, bottom: 700 };
  assert.deepEqual(FB.stageClearOf(st, [{ left: 12, top: 112, right: 322, bottom: 407 }], band), { ...st, left: 334, width: 762 });
  assert.deepEqual(FB.stageClearOf(st, [{ left: 800, top: 112, right: 1090, bottom: 407 }], band), { ...st, right: 788, width: 788 });
  assert.equal(FB.stageClearOf(st, [{ left: 12, top: 112, right: 322, bottom: 222 }], band), st, 'over the band');
  assert.equal(FB.stageClearOf(st, [{ left: 12, top: 712, right: 322, bottom: 800 }], band), st, 'under the band');
  assert.equal(FB.stageClearOf(st, [{ left: -400, top: 112, right: -10, bottom: 407 }], band), st, 'beside the stage');
  assert.equal(FB.stageClearOf(st, [{ left: 12, top: 112, right: 600, bottom: 407 }], band), st, 'less than the least width left');
  assert.equal(FB.stageClearOf(st, [], band), st);
  assert.deepEqual(FB.BATTLE_CLEAR, ['#demo-goal']);
  assert.equal(FB.BATTLE_CLEAR_HEIGHT, S.PLOT_FOLD_HEIGHT, 'a phone held sideways: the same line as the captions\' fold');
});

test('Q-VPR541-1 (a): the strict rule of #541 is kept (source): a number is not moved aside, and the goal card is on no list of the effects', () => {
  const battle = src('fx/battle.mjs'), safe = src('fx/safe.mjs');
  assert.ok(/at\.moved \|\| numberCovered\(fx\.doc, a, w, h, takes\) \? null : \{ x, y \}/.test(battle), 'battle.mjs: where the HUD or the page is in the way a number is not drawn');
  assert.ok(!/demo-goal/.test(safe), 'safe.mjs: the free stage of the effects is what it was');
  void freeOf;
});
