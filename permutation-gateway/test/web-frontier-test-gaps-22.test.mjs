// test-gaps-22: PR-CI gaps of #391 (㉔-3 Relations re-land), #396 (fix-loop41) and #388 (fix-v373), each shown red on a
// deliberate break (reports/test-gaps-22.md). The browser half is demo/test-gaps-22-relations.mjs (walletless-demo job).
//   #396 T-1 (verify-pr396): nothing pinned the 4th path. Dropping exploration from anyRuleOf left every test green, while
//            the demo world has had it since #386: the pre-join words of the demo's OWN world (keyless createLive with
//            boot.mjs's options) and a hand-made exploration record must name the unexplored marker; the game-over line
//            stands between that rule and "Flag castles" for an exploration result.
//   #388 B7 (verify-pr388): closing every `lead` notice at the result (not only the goal card's warnings) stayed green: a
//            page notice that leads (app.mjs `lead: true` threat / proto lines) must stay open.
//   #391: the Relations button's click handler must run in the capture phase (the page's own handlers never see a press on
//         it) and must let every other click through (a map click is not swallowed); the button must not follow the
//         travelers' button when that one steps aside (D-fix-relations2-2 — the CI smoke excuses a move "explained" by a
//         change around it, so a follow-the-travelers jitter passes there); and it stays put before and after joining at
//         every size the CI browser checks (not just 1440 and 390).
// Keyless: pure functions, the keyless in-page world, a stand-in document. No browser, no network, nothing signed.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as W from '../screens/world.mjs';
import { createLive } from '../screens/liveworld.mjs';
import * as G from '../screens/demogoal.mjs';
import { TEXT, cardModel, cardHtml, pickWords, anyRuleOf, endWarnings, alertNotice } from '../demo/src/goalhud.mjs';

const src = f => readFileSync(new URL(f, import.meta.url), 'utf8');
const MARKER = { en: 'unexplored marker', ja: '未踏の印' };
const PATHS = { en: ['flag castles', 'science', 'great work', 'unexplored marker'], ja: ['旗の城', '科学', '大建造物', '未踏の印'] };

// ------------------------------------------------------------------ #396 T-1: the 4th path
const castles = [0, 1, 2, 3, 4, 5].map(n => ({ nation: n, p: n, q: 1, tile: 7, holder: n, since: 0 }));
const expRecord = (posted, result) => ({ posted, player: 0, turn: 50, need: 3, rules: G.DEMO_GOAL, castles, progress: posted === null ? [] : G.progressOf({ castles, bell: 50, postedBell: posted, rules: G.DEMO_GOAL }),
  nextWave: null, waveTroops: 0, late: false, leader: 1, turnSecs: 12, result,
  exploration: { rules: { holdBells: 20, minTroops: 100 }, start: 10, marker: { p: 3, q: 3, tile: 5 }, holder: result ? 2 : null, held: 0, legs: [], recent: [] } });

test('#396 T-1: a world with the exploration path says the 4-path rule before Join (sheet line = card), and after a result no end line (game-over-trim)', () => {
  for (const l of ['en', 'ja']) {
    const t = TEXT[l];
    assert.ok(PATHS[l].every(p => t.anyRule4.includes(p)), `${l}: anyRule4 names all four paths`);
    const m = cardModel(expRecord(null, null));
    assert.equal(anyRuleOf(m, t), t.anyRule4);
    assert.equal(pickWords(m, t), `${t.pick(3, 20)} ${t.anyRule4}`);
    assert.ok(pickWords(m, t).includes(MARKER[l]), `${l}: the sheet line names the unexplored marker`);
    assert.ok(cardHtml(m, t).includes(t.anyRule4), `${l}: the card says it too`);
    for (const st of ['won', 'lost']) {
      const h = cardHtml(cardModel(expRecord(10, { state: st, bell: 99, nations: [st === 'won' ? 0 : 2], paths: [{ path: 'exploration', nations: [st === 'won' ? 0 : 2] }] })), t);
      // (game-over-trim, owner r0ze 2026-12-17 02:05 Q-V785-1 ★: no "The game is over: …" line; the rule still above the paths)
      const a = h.indexOf(t.anyRule4), f = h.indexOf(`<h3 class="dg-path">${t.pathName.territory}</h3>`);
      assert.ok(a >= 0 && a < f, `${l} ${st}: rule ${a} < Flag castles ${f}`);
      assert.equal(h.indexOf('data-dg-ended='), -1, 'no ended line');
      assert.doesNotMatch(h, /\bAI\b/);
    }
  }
});

test('#396 T-1: the demo\'s own world (boot.mjs\'s createLive options, keyless) names all 4 paths before Join, EN + JA', async () => {
  const boot = src('../demo/src/boot.mjs');
  const opts = boot.match(/createLive\(\{([^}]*)\}\)/)?.[1] ?? '';
  for (const k of ['goal', 'science', 'economy', 'exploration']) assert.match(opts, new RegExp(`\\b${k}: true\\b`), `boot.mjs turns on ${k}`);
  let real = 1_000_000;
  const live = createLive({ viewer: await W.viewer({ keyless: true }), keyless: true, stage: 'none', opening: true, territory: true, nations: true, landUpkeep: true, landClaim: true,
    travelers: true, camps: true, goal: true, science: true, economy: true, exploration: true, turn: 12, delay: 3, landMs: 400, wall: () => real });
  live.seen(); real += 4_000; live.clock();
  const g = live.goal();
  assert.ok(g && g.exploration, 'the goal record carries the exploration path');
  for (const l of ['en', 'ja']) {
    const words = pickWords(cardModel(g), TEXT[l]);
    assert.ok(PATHS[l].every(p => words.includes(p)), `${l}: "${words}"`);
  }
});

// ------------------------------------------------------------------ #388 B7: only the goal card's warnings close
test('#388 B7: at the result only the goal card\'s warnings close; the page\'s own leading notices (threat, proto) stay open', () => {
  const full = alertNotice({ key: 'full:3:137', kind: 'full', nation: 3, need: 3, k: 3, left: 18, bell: 137 });
  assert.equal(full.kind, 'goal'); assert.equal(full.lead, true);
  const threat = { id: 'threat:1', kind: 'threat', lead: true, bell: 150, text: 'Ember is marching on your village' };
  const proto = { id: 'proto:1', kind: 'proto', lead: true, bell: 151, text: 'A banner claim' };
  const battle = { id: 'b:1', kind: 'battle', lead: true, bell: 152, text: 'A battle' };
  const after = endWarnings([threat, full, proto, battle], { state: 'lost', bell: 157 });
  assert.deepEqual(after.map(x => !!x.over), [false, true, false, false]);
  // (the code reads the kind: app.mjs's leading lines are not 'goal')
  assert.match(src('../demo/src/goalhud.mjs'), /const past = x => x\.kind === 'goal' && x\.lead && !x\.over;/);
});

// ------------------------------------------------------------------ #391: a stand-in page (as web-frontier-fix-relations2)
class El {
  constructor(doc, tag) { Object.assign(this, { doc, tagName: tag.toUpperCase(), children: [], parent: null, style: {}, dataset: {}, hidden: false, attrs: new Map(), html: '', _id: '', rect: null, cls: new Set() }); }
  get id() { return this._id; }
  set id(v) { this._id = v; this.doc.ids.set(v, this); }
  get classList() { const c = this.cls; return { add: x => c.add(x), remove: x => c.delete(x), contains: x => c.has(x), toggle: (x, on) => { const w = on === undefined ? !c.has(x) : !!on; if (w) c.add(x); else c.delete(x); return w; } }; }
  setAttribute(k, v) { this.attrs.set(k, String(v)); }
  getAttribute(k) { return this.attrs.get(k) ?? null; }
  appendChild(c) { c.parent = this; this.children.push(c); return c; }
  contains(e) { for (let x = e; x; x = x.parent) if (x === this) return true; return false; }
  matches(sel) { return sel.split(',').map(s => s.trim()).some(s => (s.startsWith('#') ? this.id === s.slice(1) : /^\[data-([a-z-]+)\]$/.test(s) ? this.attrs.has(s.slice(1, -1)) : false)); }
  closest(sel) { for (let x = this; x; x = x.parent) if (x.matches?.(sel)) return x; return null; }
  querySelector() { return null; }
  querySelectorAll() { return []; }
  get innerHTML() { return this.html; }
  set innerHTML(v) {
    this.html = String(v); this.children = [];
    if (/^<svg/.test(this.html)) { this.appendChild(new El(this.doc, 'svg')).part = 'svg'; this.appendChild(new El(this.doc, 'span')).part = 'span'; }
  }
  get offsetWidth() { return this.w ?? 120; }
  get offsetHeight() { return this.h ?? 32; }
  get scrollHeight() { return 300; }
  getClientRects() { return this.hidden || this.box() === null ? [] : [1]; }
  box() {
    if (this.rect) return this.rect;
    if (this.part) { const b = this.parent.box(); if (!b) return null; return this.part === 'svg' ? { l: b.l + 12, t: b.t + 8, r: b.l + 28, b: b.t + 24 } : { l: b.l + 34, t: b.t + 6, r: b.r - 12, b: b.b - 6 }; }
    const l = parseFloat(this.style.left), t = parseFloat(this.style.top);
    return Number.isFinite(l) && Number.isFinite(t) ? { l, t, r: l + this.offsetWidth, b: t + this.offsetHeight } : null;
  }
  getBoundingClientRect() { const b = this.box() ?? { l: 0, t: 0, r: 0, b: 0 }; return { left: b.l, top: b.t, right: b.r, bottom: b.b, width: b.r - b.l, height: b.b - b.t }; }
}
function page({ w = 1440, h = 900, trav = false } = {}) {
  const frames = [], polls = [], listeners = [];
  let clock = 1_000_000;
  const real = { raf: globalThis.requestAnimationFrame, MO: globalThis.MutationObserver, si: globalThis.setInterval, gcs: globalThis.getComputedStyle, now: Date.now, iw: globalThis.innerWidth, ih: globalThis.innerHeight, demo: globalThis.__wyllsDemo };
  globalThis.requestAnimationFrame = f => { frames.push(f); return frames.length; };
  delete globalThis.MutationObserver;
  globalThis.setInterval = f => { polls.push(f); return polls.length; };
  Date.now = () => clock;
  globalThis.innerWidth = w; globalThis.innerHeight = h;
  const doc = { ids: new Map() };
  const mk = tag => new El(doc, tag);
  const hud = [];
  Object.assign(doc, {
    createElement: mk, getElementById: k => doc.ids.get(k) ?? null,
    addEventListener: (ev, f, capture) => listeners.push({ ev, f, capture }),
    // (relhud's HUD list: the pieces of it this page has)
    querySelectorAll: sel => hud.filter(e => sel.split(',').some(s => s.trim() === `#${e.id}` || (s.trim() === `#${e.id}.placed` && e.cls.has('placed')))),
  });
  doc.head = mk('head'); doc.body = mk('body'); doc.documentElement = mk('html');
  const main = doc.body.appendChild(mk('main')); main.id = 'frontier';
  const map = main.appendChild(mk('canvas')); map.id = 'frontier-map'; map.rect = { l: 0, t: 0, r: w, b: h };
  const goal = main.appendChild(mk('section')); goal.id = 'demo-goal'; goal.rect = { l: 12, t: 112, r: Math.min(310, w - 12), b: 200 };
  hud.push(goal);
  let travEl = null;
  if (trav) { travEl = main.appendChild(mk('button')); travEl.id = 'demo-trav-list'; travEl.cls.add('placed'); travEl.rect = { l: 12, t: 240, r: 120, b: 272 }; hud.push(travEl); }
  const visible = e => !e.hidden && globalThis.getComputedStyle(e).visibility !== 'hidden';
  const inside = (b, x, y) => !!b && x >= b.l && x < b.r && y >= b.t && y < b.b;
  doc.elementsFromPoint = (x, y) => {
    const out = [];
    for (const e of hud) if (inside(e.box(), x, y)) out.push(e);
    const panel = doc.ids.get('demo-rel-panel'), btn = doc.ids.get('demo-rel-btn');
    if (panel && visible(panel) && inside(panel.box(), x, y)) out.push(panel);
    if (btn && visible(btn)) { for (const c of btn.children) if (inside(c.box(), x, y)) out.push(c); if (inside(btn.box(), x, y)) out.push(btn); }
    out.push(map, main, doc.body);
    return out;
  };
  globalThis.getComputedStyle = e => ({ visibility: e.id === 'demo-rel-btn' && !e.cls.has('placed') ? 'hidden' : 'visible', opacity: '1' });
  let me = null;
  globalThis.__wyllsDemo = { world: async () => ({ summary: () => ({ me: me === null ? null : { nation: me } }), camps: () => null, travelers: () => null }) };
  return {
    doc, map, goal, trav: travEl, listeners,
    btn: () => doc.ids.get('demo-rel-btn'), panel: () => doc.ids.get('demo-rel-panel'),
    join: n => { me = n; },
    async poll() { for (const p of polls) await p(); await new Promise(r => setImmediate(r)); },
    frame(ms = 50) { clock += ms; const fs = frames.splice(0); for (const f of fs) f(clock); },
    watch(n, ms = 50, each = () => {}) { const at = []; let off = 0; for (let i = 0; i < n; i++) { each(i); this.frame(ms); const b = this.btn(); if (b.cls.has('placed')) { const k = `${b.style.left},${b.style.top}`; if (at.at(-1) !== k) at.push(k); } else off++; } return { at, off, distinct: [...new Set(at)] }; },
    click(target) {
      let stopped = false, prevented = false;
      const e = { type: 'click', target, stopPropagation() { stopped = true; }, preventDefault() { prevented = true; } };
      for (const l of listeners) if (l.ev === 'click') l.f(e);
      return { stopped, prevented };
    },
    restore() {
      globalThis.requestAnimationFrame = real.raf; globalThis.MutationObserver = real.MO; globalThis.setInterval = real.si; globalThis.getComputedStyle = real.gcs; Date.now = real.now;
      globalThis.innerWidth = real.iw; globalThis.innerHeight = real.ih;
      if (real.demo === undefined) delete globalThis.__wyllsDemo; else globalThis.__wyllsDemo = real.demo;
    },
  };
}
let n = 0;
const relhud = () => import(`../demo/src/relhud.mjs?tg22=${n++}`);

test('#391: the Relations click handler runs in the capture phase and lets every other click through (a map click is not swallowed)', async () => {
  const P = page();
  try {
    (await relhud()).startRelationsHud(P.doc);
    await P.poll();
    const mine = P.listeners.filter(l => l.ev === 'click');
    assert.equal(mine.length, 1, 'one click handler');
    assert.ok(mine[0].capture === true || mine[0].capture?.capture === true, 'in the capture phase: the page\'s own handlers never see a press on the button');
    const onMap = P.click(P.map);
    assert.ok(!onMap.stopped && !onMap.prevented, 'a click on the map goes on to the map');
    assert.ok(!P.click(P.goal).stopped, 'a click on the goal card goes on to it');
    assert.equal(P.panel().hidden, true, 'and opens nothing');
    const onBtn = P.click(P.btn().children[1]);
    assert.ok(onBtn.stopped && onBtn.prevented && P.panel().hidden === false, 'a press on the button\'s text is the button\'s');
  } finally { P.restore(); }
});

test('#391 D-fix-relations2-2: when the travelers\' button steps aside every 200 ms, the Relations button does not follow it', async () => {
  const P = page({ trav: true });
  try {
    (await relhud()).startRelationsHud(P.doc);
    await P.poll();
    const first = P.watch(20);
    assert.equal(first.distinct.length, 1, `placed once (${first.at})`);
    // the travelers' button between two places (its own card opening / the phone sheet's jump), far from this one's place
    const [x0, y0] = first.at[0].split(',').map(parseFloat);
    const A = { l: 12, t: 240, r: 120, b: 272 }, B = { l: 12, t: 600, r: 120, b: 632 };
    const s = P.watch(80, 50, i => { P.trav.rect = Math.floor(i / 4) % 2 ? B : A; });
    assert.deepEqual(s.distinct, first.distinct, `it stays at ${x0},${y0} while the travelers' button moves (saw ${s.at.join(' → ')})`);
    P.join(2); await P.poll();
    assert.deepEqual(P.watch(80, 50, i => { P.trav.rect = Math.floor(i / 4) % 2 ? A : B; }).distinct, first.distinct, 'after joining too');
  } finally { P.restore(); }
});

for (const [w, h] of [[320, 568], [360, 640], [375, 667], [430, 932], [768, 1024], [1280, 800], [1920, 1080]]) {
  test(`#391 ${w}×${h}: placed once, the Relations button stays put before and after joining, and with its card open`, async () => {
    const P = page({ w, h });
    try {
      (await relhud()).startRelationsHud(P.doc);
      await P.poll();
      const pre = P.watch(60);
      assert.equal(pre.distinct.length, 1, `before joining one place, saw ${pre.at.join(' → ')}`);
      assert.equal(P.watch(20, 230).distinct.length, 1, 'one place at one re-placement per frame');
      P.join(4); await P.poll();
      assert.deepEqual(P.watch(60).distinct, pre.distinct, 'joining does not move it');
      P.click(P.btn().children[1]);
      assert.equal(P.panel().hidden, false);
      assert.deepEqual(P.watch(40, 230).distinct, pre.distinct, 'its open card does not move it');
    } finally { P.restore(); }
  });
}
