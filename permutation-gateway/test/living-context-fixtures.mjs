// A canvas context for the tests of the living map's detail (permutation-server/web/frontier/living/detail/): it draws
// nothing, keeps all that a canvas keeps between calls, and keeps a mark of everything drawn through it — where on the
// device it reached, and under which transform, clips, alpha and compositing it was drawn.
// (the detail's painters are lent the map's own contexts — a province's bitmap, the board, a village's picture —, and
// whatever a painter leaves changed there is what the map's next picture is drawn through)

/** What a canvas keeps between calls besides its transform, its clips and its dash: as a fresh one has it. */
const FRESH = Object.freeze({
  globalAlpha: 1, globalCompositeOperation: 'source-over', fillStyle: '#000000', strokeStyle: '#000000', lineWidth: 1,
  lineCap: 'butt', lineJoin: 'miter', miterLimit: 10, lineDashOffset: 0, font: '10px sans-serif', textAlign: 'start',
  textBaseline: 'alphabetic', filter: 'none', shadowBlur: 0, shadowColor: 'rgba(0, 0, 0, 0)', shadowOffsetX: 0,
  shadowOffsetY: 0, imageSmoothingEnabled: true, imageSmoothingQuality: 'low',
});
let made = 0;

/**
 * A context of a canvas `w` × `h`, at the state a fresh canvas has. `ctx.now()`: its state as a string (to compare
 * before a painter is called and after); `ctx.marks`: what was drawn, each `{how, box, clips, alpha, comp, m, style}`
 * (and an image's `{img, at, part}`) — `box` [left, top, right, bottom] on the device, `clips` the clips in force
 * (`{rule, box}`), `m` the transform it was drawn under, `at` where an image was asked to go (its own units).
 * Gradients and patterns are things that take stops; a pattern keeps the transform it is given.
 */
export function context(w = 1600, h = 1000, canvas = null) {
  let s = { m: [1, 0, 0, 1, 0, 0], clips: [], dash: [], ...FRESH };
  let path = [];
  const stack = [], marks = [];
  const on = (x, y) => { const [a, b, c, d, e, f] = s.m; return [a * x + c * y + e, b * x + d * y + f]; };
  const corners = (x0, y0, x1, y1) => { for (const [x, y] of [[x0, y0], [x1, y0], [x1, y1], [x0, y1]]) path.push(on(x, y)); };
  const boxOf = (pts, grow = 0) => (pts.length ? [Math.min(...pts.map(p => p[0])) - grow, Math.min(...pts.map(p => p[1])) - grow, Math.max(...pts.map(p => p[0])) + grow, Math.max(...pts.map(p => p[1])) + grow] : null);
  const mark = (how, pts, more = {}) => { marks.push({ how, box: boxOf(pts, more.grow ?? 0), clips: s.clips.map(c => ({ ...c })), alpha: s.globalAlpha, comp: s.globalCompositeOperation, m: [...s.m], style: how === 'stroke' || how === 'strokeRect' || how === 'strokeText' ? s.strokeStyle : s.fillStyle, ...more }); };
  const by = ([A, B, C, D, E, F]) => { const [a, b, c, d, e, f] = s.m; s.m = [a * A + c * B, b * A + d * B, a * C + c * D, b * C + d * D, a * E + c * F + e, b * E + d * F + f]; };
  const paint = (kind, args) => ({ id: ++made, kind, args, stops: [], matrix: null, addColorStop(at, colour) { this.stops.push([at, colour]); }, setTransform(m) { this.matrix = m; } });
  const g = {
    canvas: canvas ?? { width: w, height: h },
    marks,
    save() { stack.push({ ...s, m: [...s.m], clips: s.clips.map(c => ({ ...c })), dash: [...s.dash] }); },
    restore() { if (stack.length) s = stack.pop(); },
    getTransform() { const [a, b, c, d, e, f] = s.m; return { a, b, c, d, e, f, is2D: true }; },
    setTransform(a, b, c, d, e, f) { s.m = a && typeof a === 'object' ? [a.a, a.b, a.c, a.d, a.e, a.f] : [a, b, c, d, e, f]; },
    resetTransform() { s.m = [1, 0, 0, 1, 0, 0]; },
    transform(a, b, c, d, e, f) { by([a, b, c, d, e, f]); },
    translate(x, y) { by([1, 0, 0, 1, x, y]); },
    scale(x, y) { by([x, 0, 0, y, 0, 0]); },
    rotate(r) { const c = Math.cos(r), n = Math.sin(r); by([c, n, -n, c, 0, 0]); },
    beginPath() { path = []; }, closePath() {},
    moveTo(x, y) { path.push(on(x, y)); }, lineTo(x, y) { path.push(on(x, y)); },
    quadraticCurveTo(cx, cy, x, y) { path.push(on(cx, cy), on(x, y)); },
    bezierCurveTo(ax, ay, bx, by2, x, y) { path.push(on(ax, ay), on(bx, by2), on(x, y)); },
    arc(x, y, r) { corners(x - r, y - r, x + r, y + r); },
    ellipse(x, y, rx, ry, turn = 0) { const hx = Math.hypot(rx * Math.cos(turn), ry * Math.sin(turn)), hy = Math.hypot(rx * Math.sin(turn), ry * Math.cos(turn)); corners(x - hx, y - hy, x + hx, y + hy); },
    rect(x, y, rw, rh) { corners(x, y, x + rw, y + rh); },
    clip(rule) { s.clips.push({ rule: typeof rule === 'string' ? rule : 'nonzero', box: boxOf(path) }); },
    fill() { mark('fill', path); },
    stroke() { const [a, b] = s.m; mark('stroke', path, { grow: (s.lineWidth / 2) * Math.hypot(a, b) }); },
    fillRect(x, y, rw, rh) { const keep = path; path = []; corners(x, y, x + rw, y + rh); mark('fillRect', path); path = keep; },
    strokeRect(x, y, rw, rh) { const keep = path; path = []; corners(x, y, x + rw, y + rh); mark('strokeRect', path); path = keep; },
    clearRect(x, y, rw, rh) { const keep = path; path = []; corners(x, y, x + rw, y + rh); mark('clearRect', path); path = keep; },
    fillText(text, x, y) { mark('fillText', [on(x, y)]); }, strokeText(text, x, y) { mark('strokeText', [on(x, y)]); },
    // (`part`: a part of the image is drawn — a cell of a sheet —, not the whole of it)
    drawImage(img, ...a) {
      const [dx, dy, dw, dh] = a.length >= 8 ? a.slice(4) : a.length >= 4 ? a : [a[0], a[1], img?.width ?? 0, img?.height ?? 0];
      const keep = path; path = []; corners(dx, dy, dx + dw, dy + dh); mark('drawImage', path, { img, at: [dx, dy, dw, dh], part: a.length >= 8 }); path = keep;
    },
    // (pixels that can be set and not read: a picture made of greys can be made; nothing is read back from one)
    createImageData: (iw, ih) => ({ width: iw, height: ih, data: new Uint8ClampedArray(iw * ih * 4) }), putImageData() {},
    setLineDash(d) { s.dash = [...d]; }, getLineDash() { return [...s.dash]; },
    createLinearGradient: (...a) => paint('linear', a), createRadialGradient: (...a) => paint('radial', a),
    createConicGradient: (...a) => paint('conic', a), createPattern: (...a) => paint('pattern', a),
    measureText: (text) => ({ width: String(text).length * 6 }),
    now() {
      const style = v => (v && typeof v === 'object' ? `#${v.kind} ${v.id}` : v);
      return JSON.stringify({ saved: stack.length, ...s, m: s.m.map(v => +v.toFixed(9)), fillStyle: style(s.fillStyle), strokeStyle: style(s.strokeStyle) });
    },
  };
  for (const key of Object.keys(FRESH)) Object.defineProperty(g, key, { get: () => s[key], set: (v) => { s[key] = v; }, enumerable: true });
  return g;
}

/**
 * A context as a caller lends it: the caller has saved once and set its own transform `m` ([a, b, c, d, e, f]), its
 * alpha, its line ends and its styles. A painter that restores once more than it saved gives back the caller's earlier
 * state, and is seen.
 */
export function lent(m = [1, 0, 0, 1, 0, 0], { alpha = 0.9, size = [1600, 1000] } = {}) {
  const g = context(...size);
  g.save();
  g.setTransform(...m);
  Object.assign(g, { globalAlpha: alpha, lineCap: 'square', lineJoin: 'bevel', lineWidth: 3, fillStyle: '#123456', strokeStyle: '#654321' });
  g.marks.length = 0;
  return g;
}

/**
 * Draw `paint(g)` through `g` and return the marks it drew. Throws (naming `what`) where `g` is not given back as it
 * was lent: its transform, saves, clips, alpha, compositing, dash, line ends and joins, styles, filter, shadow and
 * smoothing.
 */
export function given(g, paint, what = '') {
  const before = g.now(), from = g.marks.length;
  paint(g);
  const after = g.now();
  if (after !== before) throw new Error(`${what}: the context is not given back as it was lent\n  lent:  ${before}\n  given: ${after}`);
  return g.marks.slice(from);
}

// (what a painter of the map sets afresh before each stroke and fill of its own: a painter of the detail may leave them)
const PAINT = ['fillStyle', 'strokeStyle', 'lineWidth'];
const held = (g) => JSON.stringify(JSON.parse(g.now()), (k, v) => (PAINT.includes(k) ? undefined : v));
// (the context a painter of the detail is called with: one of its arguments, or an argument's `g`)
const contextOf = (a) => a.find(x => typeof x?.now === 'function') ?? a.find(x => typeof x?.g?.now === 'function')?.g ?? null;
// (`on(g, paint, what)`: `paint`, drawn through `g`, checked or sealed. A painter of the detail may hand the map's
// painter things of its own to draw later — `add(gy, fn)` in an argument, map/village.mjs paintVillage: a yard's
// bench, rail, stump and bush —, which the map's painter draws after the detail's painter has returned, in depth order
// with the houses: each is checked, or sealed, as it is drawn. The AI check of unit 3b, its second: a bench that left
// the alpha halved was not seen)
const wrap = (paint, on, what) => (...a) => {
  const g = contextOf(a);
  if (!g) return paint(...a);
  const handing = a.map(x => (x && typeof x === 'object' && Object.getPrototypeOf(x) === Object.prototype && typeof x.add === 'function'
    ? { ...x, add: (gy, fn) => x.add(gy, typeof fn === 'function' ? on(g, fn, `${what}, a thing it adds`) : fn) }
    : x));
  return on(g, paint, what)(...handing);
};
const hooks = (detail, on, name) => (detail && typeof detail === 'object' && !Array.isArray(detail)
  ? Object.fromEntries(Object.entries(detail).map(([key, v]) => [key, typeof v === 'function' ? wrap(v, on, `${name}.${key}`) : hooks(v, on, `${name}.${key}`)]))
  : detail);
const checkOn = (g, paint, what) => (...a) => {
  const before = held(g), out = paint(...a), after = held(g);
  if (after !== before) throw new Error(`${what}: the context is not given back as it was lent\n  lent:  ${before}\n  given: ${after}`);
  return out;
};
const sealOn = (g, paint) => (...a) => {
  g.save();
  try { return paint(...a); } finally { g.restore(); }
};

/**
 * `detail` (the set of painters a painter of the map calls: map/village.mjs `setVillageDetail`, map/relief.mjs
 * `setReliefDetail`) with each of its painters checked as it is called, between two strokes of the map's own picture,
 * and each thing a painter hands on to be drawn later (`add`) as it is drawn: throws (naming the painter) where the
 * context is not given back with its transform, saves, clips, alpha, compositing, dash, line ends and joins, filter,
 * shadow and smoothing as it was lent. Its paint and its line's width a painter of the detail may leave (see `sealed`).
 */
export function checked(detail, name = 'the detail') {
  return hooks(detail, checkOn, name);
}

/**
 * `detail` with each of its painters, and each thing a painter hands on to be drawn later, drawn inside a save and a
 * restore of its own: nothing it sets outlives it.
 */
export function sealed(detail) {
  return hooks(detail, sealOn, '');
}

/**
 * A mark as a string, to compare two pictures by: what was drawn, where on the device, under which transform, clips,
 * alpha and compositing, in what paint (a gradient or a pattern by what it is made of, not by which one it is).
 */
export const markKey = (m) => JSON.stringify({
  how: m.how, box: m.box?.map(n => +n.toFixed(6)), clips: m.clips, alpha: m.alpha, comp: m.comp, m: m.m.map(n => +n.toFixed(6)),
  style: m.style && typeof m.style === 'object' ? { kind: m.style.kind, args: m.style.args, stops: m.style.stops, matrix: m.style.matrix } : m.style,
  at: m.at, part: m.part,
});

/** Whether the marks `part` are all in `whole`, in their order (with other marks between them or not). */
export const within = (part, whole) => {
  let at = 0;
  for (const k of part) { at = whole.indexOf(k, at); if (at < 0) return false; at++; }
  return true;
};

/** `OffscreenCanvas` for a test's own: each canvas a `context` of its size; `canvases` all of them made since. */
export function spareCanvases() {
  const canvases = [];
  class Spare { constructor(w, h) { this.width = w; this.height = h; this.ctx = context(w, h, this); canvases.push(this); } getContext() { return this.ctx; } }
  return { Spare, canvases };
}

/** The box of a list of marks (on the device): [left, top, right, bottom]; null where none has a box. */
export const reachOf = (marks) => {
  const boxes = marks.map(m => m.box).filter(Boolean);
  return boxes.length ? [Math.min(...boxes.map(b => b[0])), Math.min(...boxes.map(b => b[1])), Math.max(...boxes.map(b => b[2])), Math.max(...boxes.map(b => b[3]))] : null;
};
