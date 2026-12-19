// The five WIN PATHS' VICTORY MOMENTS (victory-moments, Week 4 item 1; spec canvas ch.2 「勝利の瞬間」):
//   - the path → moment mapping (momentPlan): which moments a result plays, the player's path first, the lead nation, no
//     moment for a time-up or an unknown path, the key a reload is told by;
//   - the painter (drawVictoryFrame): each path paints, the five final frames differ, the winner's colour is in it, the only
//     words are the path's name (the result screen's own, goalhud.mjs TEXT pathName), no currency / wallet word;
//   - the overlay (playMoment): a tap, a click or a stop ends it and calls onEnd once — a tap / click / skip in its first
//     0.3 s is ignored (vm-veil-skip, Q-V751-2 a), stop() is not; the veil's dark base is ~0.9 (Q-V751-1 a); reduced motion
//     paints the END frame only, held, and ends without a fade; the pace stays within ~2–4 s;
//   - (judge-lines-d, owner Q-JL-9 a) the TIME-UP RANKING moment: rankPlan (first places, then the next two ranks on the side
//     steps), its own picture, the result screen's "Final standings" / 「最終順位」 its only words, the hud plays it on a time-up;
//   - the wiring: fetched lazily by warresult-hud.mjs only (never the first load), once per result (the save's `vm` section),
//     none with effects off, the result screen's parts started after it.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import * as VM from '../demo/src/victorymoment.mjs';
import { NATION_FILL } from '../../permutation-server/web/frontier/palette.mjs';

const src = f => readFile(new URL(`../demo/src/${f}`, import.meta.url), 'utf8');
const PATHS = ['territory', 'science', 'economy', 'exploration', 'diplomacy'];

/** A recording 2D context: every call and every style set, in order. */
function rec() {
  const calls = [];
  const grad = () => ({ addColorStop: (o, c) => calls.push(['stop', o, c]) });
  const ctx = new Proxy({}, {
    get(t, k) {
      if (k === 'calls') return calls;
      if (k === 'measureText') return s => ({ width: String(s).length * 10 });
      if (k === 'createRadialGradient' || k === 'createLinearGradient') return (...a) => { calls.push([k, ...a.map(x => Math.round(x))]); return grad(); };
      if (k in t) return t[k];
      return (...a) => { calls.push([k, ...a.map(x => (typeof x === 'number' ? Math.round(x * 10) / 10 : x))]); };
    },
    set(t, k, v) { t[k] = v; calls.push(['set', k, typeof v === 'string' ? v : typeof v === 'number' ? Math.round(v * 1000) / 1000 : 'obj']); return true; },
  });
  return ctx;
}
const frame = (path, n, o = {}) => { const c = rec(); const ok = VM.drawVictoryFrame(c, path, n, { w: 1440, h: 900 }, o); return { ok, calls: c.calls }; };
const texts = calls => calls.filter(c => c[0] === 'fillText').map(c => c[1]);
const rgbOf = hex => { const n = parseInt(hex.slice(1), 16); return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},`; };

test('momentPlan: every path maps to its own moment; time-up, no result or an unknown path → none', () => {
  for (const p of PATHS) {
    const plan = VM.momentPlan({ bell: 90, state: 'lost', paths: [{ path: p, nations: [3] }], nations: [3] }, 0);
    assert.deepEqual(plan.segs, [{ path: p, nations: [3] }]);
    assert.equal(plan.nation, 3, 'an AI rival\'s win: the rival\'s colour leads');
    assert.equal(plan.mine, false);
  }
  assert.equal(VM.momentPlan(null, 0), null);
  assert.equal(VM.momentPlan({ bell: 90, state: 'won', timeout: true, rank: 1, paths: [], nations: [0] }, 0), null, 'a time-up without a ranking has no moment');
  assert.deepEqual(VM.momentPlan({ bell: 90, state: 'won', timeout: true, rank: 1, paths: [{ path: 'science', nations: [0] }], nations: [0], ranks: [{ nation: 0, rank: 1 }] }, 0).segs.map(s => s.path), ['ranking'], 'a time-up never plays a path\'s moment (its paths are only the first places\' best)');
  assert.equal(VM.momentPlan({ bell: 90, state: 'won', paths: [{ path: 'cheese', nations: [0] }] }, 0), null);
  assert.equal(VM.momentPlan({ bell: 90, state: 'won', paths: [{ path: 'science', nations: [9] }] }, 0), null, 'no valid nation');
});

test('momentPlan: the player\'s own path first and the player leads a shared win; the key names the result', () => {
  const r = { bell: 120, state: 'won', paths: [{ path: 'territory', nations: [4] }, { path: 'science', nations: [1, 2] }], nations: [4, 1, 2] };
  const p = VM.momentPlan(r, 2);
  assert.deepEqual(p.segs.map(s => s.path), ['science', 'territory']);
  assert.deepEqual(p.segs[0].nations, [2, 1], 'the player\'s crest first in a shared win');
  assert.equal(p.nation, 2); assert.equal(p.mine, true);
  const q = VM.momentPlan(r, 0);
  assert.deepEqual(q.segs.map(s => s.path), ['territory', 'science'], 'a loser sees the record\'s order');
  assert.equal(q.nation, 4); assert.equal(q.mine, false);
  assert.equal(VM.momentPlan(r, 2).key, p.key, 'the same result → the same key');
  assert.notEqual(VM.momentPlan({ ...r, bell: 121 }, 2).key, p.key);
});

test('momentTiming: one path ~3 s, two paths ≤ ~4.5 s; reduced motion holds the end frame, no fade', () => {
  const one = VM.momentTiming(1), two = VM.momentTiming(2), still = VM.momentTiming(1, true);
  assert.ok(one.total >= 2000 && one.total <= 4000, `one path ${one.total} ms`);
  assert.ok(two.total <= 4500, `two paths ${two.total} ms`);
  assert.ok(still.total >= 1500 && still.total <= 4000);
  assert.ok(VM.VM_PACE.loadWait <= 2000, 'a chunk not in after ~1.5 s: no moment, the result screen at once');
});

test('drawVictoryFrame: each path paints; the five final frames differ; the winner\'s colour is in each', () => {
  const sigs = new Map();
  for (const p of PATHS) for (const n of [0, 3, 5]) {
    const f = frame(p, n);
    assert.equal(f.ok, true, `${p} ${n}`);
    assert.ok(f.calls.length > 40, `${p}: a real picture (${f.calls.length} calls)`);
    const col = NATION_FILL[n], rgb = rgbOf(col);
    assert.ok(f.calls.some(c => (c[0] === 'set' && c[1] === 'fillStyle' && c[2] === col) || (c[0] === 'stop' && String(c[2]).startsWith(rgb))), `${p}: nation ${n}'s colour`);
    if (n === 0) sigs.set(p, JSON.stringify(f.calls.filter(c => c[0] !== 'fillText')));
  }
  assert.equal(new Set(sigs.values()).size, 5, 'five different pictures');
  // another nation's moment of the same path is another picture too
  assert.notEqual(JSON.stringify(frame('territory', 1).calls), JSON.stringify(frame('territory', 2).calls));
  // a shared win draws a crest for each (the lead's first)
  const crestsIn = calls => calls.filter(c => c[0] === 'quadraticCurveTo').length / 2;
  for (const p of PATHS) assert.equal(crestsIn(frame(p, [2, 4]).calls) - crestsIn(frame(p, 2).calls), 1, `${p}: one more crest`);
  assert.equal(frame('nope', 0).ok, false); assert.equal(frame('science', 7).ok, false);
  assert.equal(VM.drawVictoryFrame(rec(), 'science', 0, { w: 0, h: 10 }), false);
  assert.equal(VM.drawVictoryFrame(rec(), 'science', 0, 300), true, 'a number: a square');
});

test('drawVictoryFrame: the only words are the path\'s name — the result screen\'s own (EN / JA), no currency or wallet word', async () => {
  // (goalhud.mjs's own table, read as text: importing goalhud here would pull the page's whole closure into this test)
  const gh = await src('goalhud.mjs');
  for (const l of ['en', 'ja']) {
    const n = VM.VM_NAMES[l], line = `pathName: { territory: '${n.territory}', science: '${n.science}', economy: '${n.economy}', exploration: '${n.exploration}', diplomacy: '${n.diplomacy}' },`;
    assert.ok(gh.includes(line), `${l}: the same names as the result screen's path line (goalhud TEXT.${l}.pathName)`);
  }
  const banned = /USDC|\$|POT|pot|wallet|ウォレット|token|トークン|chain|チェーン|crypto|SOL\b|ドル/;
  for (const p of PATHS) for (const l of ['en', 'ja']) {
    for (const t of [0.05, 0.3, 0.6, 1]) {
      const w = texts(frame(p, 1, { t, lang: l }).calls);
      for (const s of w) { assert.equal(s, VM.VM_NAMES[l][p]); assert.doesNotMatch(s, banned); }
    }
    assert.deepEqual(texts(frame(p, 1, { lang: l }).calls), [VM.VM_NAMES[l][p]], 'the final frame names its path once');
    assert.deepEqual(texts(frame(p, 1, { label: false }).calls), [], 'label: false → no words at all');
  }
});

test('drawVictoryFrame: t moves the picture (an animation) and t = 1 is the default (the final frame)', () => {
  for (const p of PATHS) {
    const a = JSON.stringify(frame(p, 2, { t: 0.2 }).calls), b = JSON.stringify(frame(p, 2, { t: 0.6 }).calls), z = JSON.stringify(frame(p, 2, { t: 1 }).calls);
    assert.notEqual(a, b, `${p}: 0.2 ≠ 0.6`); assert.notEqual(b, z, `${p}: 0.6 ≠ 1`);
    assert.equal(JSON.stringify(frame(p, 2).calls), z);
    assert.equal(JSON.stringify(frame(p, 2, { t: 3 }).calls), z, 't is clamped');
  }
  assert.ok(!frame('science', 0, { veil: false }).calls.some(c => c[0] === 'createRadialGradient' && c[1] === 720 && c[2] === 405), 'veil: false → no veil');
});

test('drawVictoryFrame: the veil\'s dark base is ~0.9 at full strength (the page\'s words do not read through); veil: false unchanged', () => {
  assert.equal(VM.VM_VEIL, 0.9);
  for (const p of PATHS) {
    const c = frame(p, 1).calls, i = c.findIndex(x => x[0] === 'fillRect');
    assert.deepEqual(c[i - 1], ['set', 'fillStyle', 'rgba(5,9,10,0.900)'], `${p}: the first fill is the dark base at 0.9`);
    assert.deepEqual(c[i], ['fillRect', 0, 0, 1440, 900], `${p}: over the whole page`);
    // (the tint over it ends dark at the edges: base 0.9 then the edge stop 0.8 → ≥ 0.98 covered; the centre ≥ 0.97)
    const stops = c.filter(x => x[0] === 'stop').slice(0, 2).map(x => Number(/,([\d.]+)\)$/.exec(x[2])[1]));
    assert.ok(1 - (1 - 0.9) * (1 - stops[0]) >= 0.97 && 1 - (1 - 0.9) * (1 - stops[1]) >= 0.97, `${p}: ${stops}`);
    assert.ok(!frame(p, 1, { veil: false }).calls.some(x => x[0] === 'set' && x[1] === 'fillStyle' && x[2] === 'rgba(5,9,10,0.900)'), `${p}: veil: false paints no veil`);
  }
  const early = frame('science', 1, { t: 0.03 }).calls.find(x => x[0] === 'set' && x[1] === 'fillStyle');
  assert.ok(Number(/,([\d.]+)\)$/.exec(early[2])[1]) < 0.9, 'the veil still fades in over the first frames');});

test('playMoment: the overlay also blurs the page under it (a bright word\'s faint trace no longer reads), reduced motion too', async () => {
  assert.equal(VM.VM_BLUR, 8);
  const vm = await src('victorymoment.mjs');
  assert.match(vm, /#victory-moment\{position:fixed;inset:0;z-index:250;[^\n]*?ease;-webkit-backdrop-filter:blur\(\$\{VM_BLUR\}px\);backdrop-filter:blur\(\$\{VM_BLUR\}px\)\}/, 'on the overlay itself (every mode), not in drawVictoryFrame');
  assert.doesNotMatch(vm.slice(vm.indexOf('export function drawVictoryFrame'), vm.indexOf('// ------------------------------------------------------------------ the page: the overlay')), /blur|backdrop|ctx\.filter/, 'drawVictoryFrame (the timelapse\'s last frame) has no blur');
});

// ------------------------------------------------------------------ the overlay (a small fake page)
function fakeDoc() {
  const els = new Set(), body = { children: [], appendChild(e) { this.children.push(e); e.parent = this; els.add(e); } };
  const mk = tag => {
    const ls = {};
    const e = { tag, id: '', dataset: {}, style: {}, children: [], attrs: {}, listeners: ls, removed: false,
      classList: { s: new Set(), add(c) { this.s.add(c); }, remove(c) { this.s.delete(c); }, contains(c) { return this.s.has(c); } },
      setAttribute(k, v) { this.attrs[k] = v; }, appendChild(c) { this.children.push(c); }, addEventListener(k, f) { (ls[k] ??= []).push(f); },
      remove() { this.removed = true; els.delete(this); }, getContext: () => (e.ctx ??= rec()) };
    return e;
  };
  const win = { innerWidth: 390, innerHeight: 844, devicePixelRatio: 2, addEventListener() {}, removeEventListener() {}, requestAnimationFrame: () => 1, cancelAnimationFrame() {} };
  return { defaultView: win, head: { appendChild() {} }, body, createElement: mk, getElementById: id => [...els].find(e => e.id === id) ?? null };   // (by the id it has now: verify-pr766)
}
const PLAN = VM.momentPlan({ bell: 80, state: 'lost', paths: [{ path: 'exploration', nations: [3] }] }, 0);

test('playMoment: the overlay names the path and the winner; a tap, a click or stop() ends it at once, onEnd once', () => {
  for (const how of ['pointerdown', 'click', 'stop']) {
    const doc = fakeDoc();
    let ends = 0, clock = 1000;
    const p = VM.playMoment(doc, PLAN, { onEnd: () => ends++, raf: () => 1, now: () => clock });
    clock += 400;
    const el = doc.getElementById('victory-moment');
    assert.ok(el, 'the overlay is on the page');
    assert.equal(el.dataset.vmPath, 'exploration'); assert.equal(el.dataset.vmNation, '3'); assert.equal(el.dataset.vmMine, '0'); assert.equal(el.dataset.vmStill, '0');
    assert.equal(el.attrs['aria-hidden'], 'true', 'a picture: the result dialog under it says it in words');
    assert.equal(ends, 0);
    if (how === 'stop') p.stop(); else el.listeners[how][0]({ preventDefault() {}, stopPropagation() {} });
    assert.equal(ends, 1, how); assert.equal(doc.getElementById('victory-moment'), null, 'gone from the page');
    assert.equal(el.removed, how !== 'pointerdown', 'a press: the emptied overlay waits for its click (verify-pr766)');
    p.stop(); assert.equal(ends, 1, 'onEnd once'); assert.equal(el.removed, true);
  }
});

const EV = { preventDefault() {}, stopPropagation() {} };
test('playMoment: a tap, a click or a key (skip) in the first 0.3 s is ignored; at 0.35 s it ends the moment; stop() at once', () => {
  for (const how of ['pointerdown', 'click', 'skip']) {
    for (const still of [false, true]) {
      const doc = fakeDoc();
      let ends = 0, clock = 5000;
      const p = VM.playMoment(doc, PLAN, { still, onEnd: () => ends++, raf: () => 1, now: () => clock });
      const el = doc.getElementById('victory-moment');
      const hit = () => (how === 'skip' ? p.skip() : el.listeners[how][0](EV));
      clock = 5000 + 200; assert.equal(hit(), how === 'skip' ? false : undefined); assert.equal(ends, 0, `${how} at 0.2 s (still ${still}): ignored`);
      assert.equal(el.removed, false);
      clock = 5000 + 299; hit(); assert.equal(ends, 0, `${how} at 0.299 s: ignored`);
      clock = 5000 + 350; hit(); assert.equal(ends, 1, `${how} at 0.35 s (still ${still}): skipped`); assert.equal(doc.getElementById('victory-moment'), null);
      assert.equal(p.skip(), true, 'already ended'); assert.equal(ends, 1);
    }
  }
  const doc = fakeDoc();
  let ends = 0;
  const p = VM.playMoment(doc, PLAN, { onEnd: () => ends++, raf: () => 1, now: () => 0 });
  p.stop(); assert.equal(ends, 1, 'stop() (the chunk-late path, a reload) is not held back');
  assert.equal(VM.VM_PACE.skipAfter, 300);
});

test('playMoment: the click of a press that began in the first 0.3 s does not skip, even when it lands after 0.3 s', () => {
  const doc = fakeDoc();
  let ends = 0, clock = 0;
  const p = VM.playMoment(doc, PLAN, { onEnd: () => ends++, raf: () => 1, now: () => clock });
  const el = doc.getElementById('victory-moment');
  clock = 250; el.listeners.pointerdown[0](EV);
  clock = 420; assert.equal(p.skip('click'), false); assert.equal(ends, 0, 'the early press\'s click (the page\'s capture listener calls skip(\'click\'))');
  clock = 600; el.listeners.pointerdown[0](EV); assert.equal(ends, 1, 'a fresh press skips');
});

test('playMoment: the press that ends the moment takes its own click with it — the emptied overlay catches it (verify-pr766)', () => {
  const ev = () => ({ stopped: 0, prevented: 0, preventDefault() { this.prevented++; }, stopPropagation() { this.stopped++; } });
  const start = (o = {}) => { const doc = fakeDoc(); let ends = 0, clock = 0; const p = VM.playMoment(doc, PLAN, { onEnd: () => ends++, raf: () => 1, now: () => clock, ...o }); return { doc, el: doc.getElementById('victory-moment'), p, ends: () => ends, at: t => { clock = t; } }; };
  const fire = (m, k) => { const e = ev(); m.el.listeners[k][0](e); return e; };
  for (const still of [false, true]) {
    // a tap at 0.4 s: the pointerdown ends the moment at once (onEnd: the result screen comes up) — the element stays, emptied
    // and unseen, no longer `#victory-moment`; the tap's click lands on it, is swallowed, and the element goes
    const m = start({ still }); m.at(400);
    let e = fire(m, 'pointerdown');
    assert.equal(m.ends(), 1, 'ended at the press'); assert.deepEqual([e.prevented, e.stopped], [1, 1]);
    assert.equal(m.el.removed, false, 'kept for the press\'s own click'); assert.equal(m.el.id, 'victory-moment-catch');
    assert.equal(m.doc.getElementById('victory-moment'), null, 'the moment itself is gone from the page');
    assert.match(m.el.style.cssText, /position:fixed;inset:0;z-index:250;opacity:0/, 'unseen, over the whole page'); assert.doesNotMatch(m.el.style.cssText, /backdrop|blur/, 'no blur left');
    assert.deepEqual([m.el.children[0].width, m.el.children[0].height, m.el.children[0].removed], [0, 0, false], 'the picture is gone (the canvas emptied, still there: a mouse click needs its pressed element on the page)');
    e = fire(m, 'click');
    assert.deepEqual([e.prevented, e.stopped], [1, 1], 'the click goes nowhere'); assert.equal(m.el.removed, true, '…and the sheet with it');
    assert.equal(m.ends(), 1); assert.equal(m.p.skip('press', 900), true);
  }
  // a page that lags: the clicks of earlier (ignored) taps arrive after the ending press — swallowed, the sheet stays for its own
  {
    const q = start(); q.at(700);
    q.el.listeners.pointerdown[0]({ ...ev(), timeStamp: 120 }); q.el.listeners.pointerdown[0]({ ...ev(), timeStamp: 250 });
    assert.equal(q.ends(), 0, 'two early taps, handled late: ignored');
    q.el.listeners.pointerdown[0]({ ...ev(), timeStamp: 420 }); assert.equal(q.ends(), 1); assert.equal(q.el.id, 'victory-moment-catch');
    for (const ts of [120, 250]) { const c = { ...ev(), timeStamp: ts }; q.el.listeners.click[0](c); assert.deepEqual([c.prevented, c.stopped, q.el.removed], [1, 1, false], `the click of the tap at ${ts} ms: swallowed, the sheet stays`); }
    const c = { ...ev(), timeStamp: 420.2 }; q.el.listeners.click[0](c); assert.deepEqual([c.prevented, c.stopped, q.el.removed], [1, 1, true], 'the ending tap\'s own click: swallowed, the sheet goes');
  }
  // no click comes (a drag, a long press): the next press goes with the sheet, or 0.7 s (VM_PACE.eatClick), or stop()
  let m = start(); m.at(500); fire(m, 'pointerdown'); assert.equal(m.el.removed, false);
  const e = fire(m, 'pointerdown'); assert.deepEqual([e.prevented, e.stopped], [1, 1]); assert.equal(m.el.removed, true, 'the next press');
  assert.equal(VM.VM_PACE.eatClick, 700);
  const st = globalThis.setTimeout; const timers = [];
  globalThis.setTimeout = (f, t) => { timers.push([f, t]); return 7; };
  try { m = start(); m.at(500); fire(m, 'pointerdown'); } finally { globalThis.setTimeout = st; }
  assert.equal(timers.at(-1)[1], 700); assert.equal(m.el.removed, false); timers.at(-1)[0](); assert.equal(m.el.removed, true, 'after 0.7 s');
  m = start(); m.at(500); fire(m, 'pointerdown'); m.p.stop(); assert.equal(m.el.removed, true, 'stop()'); assert.equal(m.ends(), 1);
  // nothing is kept after a key or a click skip, stop(), an early (ignored) press
  m = start(); m.at(500); assert.equal(m.p.skip('key', 500), true); assert.equal(m.el.removed, true, 'a key: removed at once'); assert.equal(m.el.id, 'victory-moment');
  m = start(); m.at(500); fire(m, 'click'); assert.equal(m.el.removed, true, 'a click: removed at once');
  m = start(); m.p.stop(); assert.equal(m.el.removed, true, 'stop()');
  m = start(); m.at(100); fire(m, 'pointerdown'); assert.equal(m.ends(), 0); assert.equal(m.el.id, 'victory-moment', 'an ignored press: the moment stands');
});

test('playMoment: a press is judged by when it HAPPENED (event timeStamp), not when a busy page runs its handler', () => {
  const doc = fakeDoc();
  let ends = 0, clock = 1000;
  const p = VM.playMoment(doc, PLAN, { onEnd: () => ends++, raf: () => 1, now: () => clock });
  const el = doc.getElementById('victory-moment');
  clock = 1000 + 420; el.listeners.pointerdown[0]({ ...EV, timeStamp: 1000 + 100 });
  assert.equal(ends, 0, 'tapped at 0.1 s, handled at 0.42 s: ignored');
  assert.equal(p.skip('click', 1000 + 110), false, 'its click too');
  assert.equal(p.skip('key', 1000 - 50), false, 'pressed before the overlay was in (on its way at the win): ignored');
  clock = 1000 + 450; assert.equal(p.skip('key', 'x'), true, 'no usable timeStamp: the handler\'s time (0.45 s) → skipped');
  assert.equal(ends, 1);
  const q = VM.playMoment(fakeDoc(), PLAN, { raf: () => 1, now: () => clock });
  clock += 120; assert.equal(q.skip('key', 99_999), false, 'a timeStamp from the future is not trusted: the handler\'s time (0.12 s) → ignored');
  clock += 300; assert.equal(q.skip('key', 99_999), true, '…and at 0.42 s skipped');
});

test('playMoment: reduced motion paints the END frame only (no movement) and ends after its hold, without a fade', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const doc = fakeDoc();
  let ends = 0;
  VM.playMoment(doc, PLAN, { still: true, onEnd: () => ends++ });
  const el = doc.getElementById('victory-moment');
  assert.equal(el.dataset.vmStill, '1');
  const cv = el.children[0], drawn = cv.ctx.calls.filter(c => !(c[0] === 'clearRect' || c[0] === 'setTransform'));
  const end = rec(); end.setTransform?.(2, 0, 0, 2, 0, 0);
  VM.drawVictoryFrame(end, 'exploration', [3], { w: 390, h: 844 }, { t: 1, lang: 'en' });
  const want = end.calls.filter(c => !(c[0] === 'setTransform'));
  assert.deepEqual(drawn.filter(c => !(c[0] === 'set' && (c[1] === 'width' || c[1] === 'height'))), want, 'the first paint is the final frame');
  t.mock.timers.tick(VM.momentTiming(1, true).total - 10);
  assert.equal(ends, 0);
  t.mock.timers.tick(20);
  assert.equal(ends, 1, 'held, then the result screen');
  assert.ok(!el.classList.contains('vm-out'), 'no fade under reduced motion');
});

test('playMoment: full motion runs frame by frame, then fades out and ends', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const doc = fakeDoc();
  let clock = 0, ends = 0, queued = null;
  VM.playMoment(doc, PLAN, { onEnd: () => ends++, now: () => clock, raf: f => { queued = f; return 1; } });
  const el = doc.getElementById('victory-moment');
  const { total } = VM.momentTiming(1);
  for (clock = 0; clock < total && queued; clock += 250) { const f = queued; queued = null; f(); }
  clock = total + 1; queued?.();
  assert.ok(el.classList.contains('vm-out'), 'fading');
  t.mock.timers.tick(VM.VM_PACE.fade + 5);
  assert.equal(ends, 1);
});

// (nits-1216, D-verify-pr751-5) data-vm-nation kept the first segment's nation through the second segment
test('playMoment: two paths — data-vm-nation follows the segment on screen (its lead crest), as data-vm-path does', () => {
  const plan = VM.momentPlan({ bell: 80, state: 'lost', paths: [{ path: 'science', nations: [2] }, { path: 'diplomacy', nations: [4, 1] }] }, 0);
  for (const still of [false, true]) {
    const doc = fakeDoc();
    let clock = 0, queued = null;
    const timers = [];
    const realSet = globalThis.setTimeout;
    globalThis.setTimeout = (f, ms) => { timers.push(f); return 0; };
    try {
      VM.playMoment(doc, plan, { still, now: () => clock, raf: f => { queued = f; return 1; } });
      const el = doc.getElementById('victory-moment');
      assert.deepEqual([el.dataset.vmPhase, el.dataset.vmPath, el.dataset.vmNation], ['0', 'science', '2'], `still=${still}: first segment`);
      const { each } = VM.momentTiming(2, still);
      clock = each + 10;
      if (still) timers.shift()(); else { const f = queued; queued = null; f(); }
      assert.deepEqual([el.dataset.vmPhase, el.dataset.vmPath, el.dataset.vmNation], ['1', 'diplomacy', '4'], `still=${still}: second segment, its own lead`);
    } finally { globalThis.setTimeout = realSet; }
  }
});

test('wiring: a lazy chunk at the win (never the first load), once per result, none with effects off, the parts after it', async () => {
  const hud = await src('warresult-hud.mjs');
  assert.match(hud, /import\('\.\/victorymoment\.mjs'\)/, 'fetched by a dynamic import');
  assert.doesNotMatch(hud, /^import[^;]*victorymoment/m, 'never a static import');
  assert.match(hud, /runs = \[reveal, line, lapse, flow\];\n.*\n    moment\(box, \(\) => \{ reveal\.start\(\(\) => line\.start\(\(\) => lapse\.start\(\)\)\); flow\.start\(\); \}\);/, 'the result screen\'s parts start after the moment');
  assert.match(hud, /demo\(\)\?\.section\?\.set\('vm', \{ v: 1, key \}\)/, 'the save remembers the played result');
  assert.match(hud, /seen\.key === key\)\) return go\(\);/, 'a reload at the result: the screen at once');
  assert.match(hud, /lvl === 'off'/, 'effects off: no moment');
  assert.match(hud, /still: lvl !== 'full'/, 'reduced motion: the end frame');
  assert.match(hud, /#demo-result\.dw-vm\{opacity:0;pointer-events:none\}/, 'the screen waits under the moment, focusable');
  assert.match(hud, /win\.addEventListener\('keydown', e => \{ if \(!vmEnd/, 'any key skips');
  // (verify-pr751) …but the browser's own chords (Ctrl / ⌘ / Alt + key, F-keys) pass through, and a held key's repeats do not skip
  assert.match(hud, /if \(!vmEnd \|\| e\.ctrlKey \|\| e\.metaKey \|\| e\.altKey \|\| \/\^F\\d\{1,2\}\$\/\.test\(e\.key\)/, 'browser chords and F-keys are left alone');
  assert.match(hud, /if \(!e\.repeat\) vmSkip\('key', e\.timeStamp\);/, 'an auto-repeat does not skip; a key is judged by when it was pressed');
  // (vm-veil-skip, Q-V751-2 a) keys and clicks go through the moment's own skip (ignored in its first 0.3 s; nothing while the
  // chunk is still coming); the chunk-late timer still ends it at once
  assert.match(hud, /vmSkip = \(how, at\) => \{ if \(play\?\.skip\?\.\(how, at\) \?\? false\) go\(\); \};/, 'a skip only when the moment took it');
  assert.match(hud, /e\.stopPropagation\(\); vmSkip\('click', e\.timeStamp\); \}, true\);/, 'a click: the moment decides, by when it happened');
  assert.match(hud, /const late = setTimeout\(\(\) => \{ if \(!play\) vmEnd\?\.\(\); \}, 1_500\);/, 'chunk late: the screen at once');
  for (const f of ['goalhud.mjs', 'page-app.mjs', 'boot.mjs']) assert.doesNotMatch(await src(f), /victorymoment/, `${f} (first load) does not name it`);
  const vm = await src('victorymoment.mjs');
  assert.doesNotMatch(vm.replace(/^\s*\/\/.*$/gm, ''), /\bfetch\(|sendBeacon|XMLHttpRequest|localStorage|new Audio|AudioContext|\.play\(\)/, 'nothing sent, nothing kept, no sound');
  assert.match(vm, /^import \{ NATION_FILL, NATION_DARK, NATION_ON, NATION_LIGHT \} from '\.\.\/\.\.\/\.\.\/permutation-server\/web\/frontier\/palette\.mjs';$/m, 'one import: the palette');
});

// ------------------------------------------------------------------ (judge-lines-d, owner Q-JL-9 a) the time-up ranking's moment
const timeUp = (ranks, o = {}) => ({ bell: 400, state: o.state ?? 'lost', timeout: true, nations: ranks.filter(r => r.rank === 1).map(r => r.nation), paths: [], ranks, rank: o.rank ?? null });
const R = (...xs) => xs.map(([nation, rank]) => ({ nation, rank, path: 'science', frac: 0.5, tiles: 3 }));

test('rankPlan: a time-up plays the ranking moment — the first place leads, the next two ranks stand on the side steps', () => {
  const r = timeUp(R([4, 1], [1, 2], [0, 3], [2, 4], [3, 5], [5, 6]));
  const p = VM.momentPlan(r, 0);
  assert.deepEqual(p.segs, [{ path: 'ranking', nations: [4], places: [[1], [0]] }]);
  assert.equal(p.nation, 4); assert.equal(p.mine, false);
  assert.equal(VM.momentPlan({ ...r, state: 'won', rank: 1 }, 4).mine, true, 'the player first: their own win by rule');
  assert.notEqual(VM.momentPlan(r, 0).key, VM.momentPlan({ ...r, bell: 401 }, 0).key, 'the key names the result');
  assert.ok(p.key.includes('ranking=4'));
  // a shared first (competition ranking 1, 1, 3, …): both crests on top, the player's first; the 3rd place on the 2nd step
  const s = VM.momentPlan(timeUp(R([2, 1], [5, 1], [0, 3], [1, 4], [3, 4], [4, 6])), 5);
  assert.deepEqual(s.segs[0], { path: 'ranking', nations: [5, 2], places: [[0], [1, 3]] });
  assert.equal(s.nation, 5); assert.equal(s.mine, true);
  // no ranks / no first place / junk rows → none
  assert.equal(VM.momentPlan(timeUp([]), 0), null);
  assert.equal(VM.momentPlan(timeUp(R([1, 2], [2, 3])), 0), null);
  assert.equal(VM.momentPlan(timeUp([{ nation: 9, rank: 1 }, { nation: 'x', rank: 1 }]), 0), null);
  // ≤ 3 crests a step
  assert.equal(VM.momentPlan(timeUp(R([0, 1], [1, 2], [2, 2], [3, 2], [4, 2], [5, 2])), 0).segs[0].places[0].length, 3);
});

test('ranking frame: its own picture (≠ every path\'s), the first place\'s colour, the side steps\' crests, t animates', () => {
  const places = [[1], [3]];
  const f = frame('ranking', 4, { places });
  assert.equal(f.ok, true); assert.ok(f.calls.length > 60, `a real picture (${f.calls.length} calls)`);
  const sig = c => JSON.stringify(c.filter(x => x[0] !== 'fillText'));
  for (const p of PATHS) assert.notEqual(sig(frame(p, 4).calls), sig(f.calls), `≠ ${p}`);
  assert.ok(f.calls.some(c => c[0] === 'set' && c[1] === 'fillStyle' && c[2] === NATION_FILL[4]), 'the first place\'s colour');
  const crestsIn = calls => calls.filter(c => c[0] === 'quadraticCurveTo').length / 2;
  assert.equal(crestsIn(f.calls), 3, 'first + 2nd + 3rd');
  assert.equal(crestsIn(frame('ranking', 4).calls), 1, 'no places: the first place alone');
  assert.equal(crestsIn(frame('ranking', [4, 2], { places }).calls), 4, 'a shared first: two on top');
  const a = JSON.stringify(frame('ranking', 4, { t: 0.2, places }).calls), b = JSON.stringify(frame('ranking', 4, { t: 0.6, places }).calls);
  assert.notEqual(a, b); assert.notEqual(b, JSON.stringify(f.calls));
  assert.equal(JSON.stringify(frame('ranking', 4, { t: 1, places }).calls), JSON.stringify(f.calls), 't = 1 is the default');
  // (reduced motion is the end frame: the crest on top is there at t = 1)
  assert.ok(crestsIn(frame('ranking', 4, { t: 0.5, places }).calls) < 3, 'the crests come in over the moment');
  assert.equal(frame('ranking', 9).ok, false);
});

test('ranking frame: its only words are the result screen\'s "Final standings" / 「最終順位」 — no numerals, no currency or wallet word', async () => {
  const gh = await src('goalhud.mjs');
  assert.ok(gh.includes(`    standings: '${VM.VM_RANK_NAMES.en}',`), 'EN: goalhud TEXT.en.standings');
  assert.ok(gh.includes(`    standings: '${VM.VM_RANK_NAMES.ja}',`), 'JA: goalhud TEXT.ja.standings');
  const banned = /USDC|\$|POT|pot|wallet|ウォレット|token|トークン|chain|チェーン|crypto|SOL\b|ドル|\d/;
  for (const l of ['en', 'ja']) {
    for (const t of [0.05, 0.3, 0.6, 1]) for (const s of texts(frame('ranking', 2, { t, lang: l, places: [[0], [1]] }).calls)) { assert.equal(s, VM.VM_RANK_NAMES[l]); assert.doesNotMatch(s, banned); }
    assert.deepEqual(texts(frame('ranking', 2, { lang: l }).calls), [VM.VM_RANK_NAMES[l]]);
  }
  assert.deepEqual(VM.VM_PATHS, PATHS, 'the win paths stay five: the ranking is not a path');
  assert.equal(VM.VM_NAMES.en.ranking, undefined);
});

test('ranking: plays through playMoment like a path (skip guard 0.3 s, the same pace), the overlay names it', () => {
  const plan = VM.momentPlan(timeUp(R([3, 1], [0, 2], [5, 3])), 0);
  let now = 0, ended = 0;
  const doc = fakeDoc();
  const m = VM.playMoment(doc, plan, { now: () => now, raf: () => 1, onEnd: () => ended++ });
  assert.equal(m.el.dataset.vmPath, 'ranking'); assert.equal(m.el.dataset.vmNation, '3'); assert.equal(m.el.dataset.vmMine, '0');
  now = 100; assert.equal(m.skip('press', 100), false, 'ignored in the first 0.3 s');
  now = 400; assert.equal(m.skip('key', 400), true); assert.equal(ended, 1);
  const tm = VM.momentTiming(plan.segs.length);
  assert.ok(tm.total >= 2000 && tm.total <= 4000, `${tm.total} ms`);
});

test('wiring (judge-lines-d): the hud plays the ranking moment on a time-up with a first place, and fetches it near the end', async () => {
  const hud = await src('warresult-hud.mjs');
  assert.match(hud, /const ranked = !!r\?\.timeout && \(r\.ranks \?\? \[\]\)\.some\(x => x\?\.rank === 1\);/);
  assert.match(hud, /if \(!r \|\| \(r\.timeout \? !ranked : !paths\.length\) \|\| lvl === 'off' \|\| \(seen && seen\.v === 1 && seen\.key === key\)\) return go\(\);/);
  assert.match(hud, /else if \(Number\.isInteger\(g\.war\?\.left\) && g\.war\.left <= 3\) loadMoment\(\);/);
  // (the timelapse still ends with no victory frame on a time-up: D-judge-lines-11 / Q-JLD-1)
  assert.match(hud, /if \(!ctx \|\| !result \|\| result\.timeout \|\| !paths\.length \|\| motionLevel\(\) === 'off'\) return;/);
});
