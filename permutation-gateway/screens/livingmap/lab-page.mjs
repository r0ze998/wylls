// Living map (workstream 07): a bench for the pictures the map draws by code, run IN the game page (served by
// serve.mjs as /__lm/lab.mjs).
//
//   const { lab, closeLab } = await import('/__lm/lab.mjs');
//   await lab('villages')                  // the four tiers at the sizes the map draws them at, on plain ground
//   await lab('villages', { detail: false })   // the same without the living map's detail (the pictures as they were)
//   await lab('town', { u: 640 })          // one town, very large: every stroke of a house can be looked at
//   await lab('pair')                      // one town twice, side by side: as it was, and with the detail
//   await lab('tiers')                     // a hamlet, a town, a city and a stronghold at one size
//   await lab('relief', { u: 200 })        // the three massifs, the three firs and the three crowns
//   await lab('things', { u: 9 })          // every picture of every kind of thing the land scatters (`u`: px a world px)
//   await lab('structures')                // the store, the watchtower, the palisade, the fort, the cart: with the detail above
//   await lab('figure')                    // the viewer's town with its character at three sizes (how it stood, 0.72, the living map's)
//   await lab('flora')                     // every kind of tree, bush, rock and reeds, four pictures of each
//   await lab('woods')                     // the stands of a wood: one long wood through the whole order, a small wood of each stand
//   await lab('woods', { tier: 9 })        // one wide wood of the country itself (eleven hexes by six), its stands as the game's own noise gives them
//   await lab('nations', { nations: [0, 1, 2], tiers: [1, 3] })   // the nations' villages: which columns (nations) and rows (tiers)
//   await lab('nation', { faction: 4 })    // one nation: its town and its stronghold above, its hamlet and its city below
//   await lab('castles')                   // a province's keep: a row a build (its own number), a column a holder
//   await lab('seals')                     // another nation's seal in its own wax, a column a nation; then one of no nation and the page's own
//   await keepLab('seals')                 // the sheet as a file under the server's `--out` folder (strip-files.mjs writes the picture)
//   closeLab()
//
// It draws on a canvas laid over the page and changes nothing of the game: the village painter's detail is put back
// as it was when the bench has drawn. A person runs it from the console; a tool may run it the same way.
// Why a bench: on the board a village stands among labels, hosts and effects, on ground of many colours, and is made
// at one of eleven sizes; what a change to a house's picture does cannot be seen there stroke by stroke.
const GROUND = '#6f8f47';

function canvas() {
  document.getElementById('lm-lab')?.remove();
  const dpr = globalThis.devicePixelRatio || 1, w = innerWidth, h = innerHeight;
  const cv = document.createElement('canvas');
  cv.id = 'lm-lab';
  cv.width = Math.round(w * dpr); cv.height = Math.round(h * dpr);
  // (the page's style rules allow no inline style attribute; properties set from script are allowed)
  Object.assign(cv.style, { position: 'fixed', left: '0', top: '0', width: `${w}px`, height: `${h}px`, zIndex: '99999' });
  document.body.append(cv);
  const g = cv.getContext('2d');
  g.fillStyle = GROUND; g.fillRect(0, 0, cv.width, cv.height);
  return { cv, g, W: cv.width, H: cv.height };
}

/** The living map's detail for the village painter, or null where it is not on this page (an older build). */
async function townDetail() {
  try { return (await import('/frontier/living/detail/town.mjs')).TOWN_DETAIL ?? null; } catch { return null; }
}

export function closeLab() { document.getElementById('lm-lab')?.remove(); }
/**
 * Keep the sheet the bench has drawn as a file, at its own pixels: handed to the server this bench comes from as a
 * strip's sheet is (POST /__lm/save → `<as>.json` under its `--out` folder; livingmap/strip-files.mjs writes the
 * picture out of it). Returns `{ok, bytes}`.
 */
export async function keepLab(as = 'lab', quality = 0.92) {
  const cv = document.getElementById('lm-lab');
  if (!cv) return { ok: false, code: 'NoSheet' };
  const image = cv.toDataURL('image/jpeg', quality);
  try {
    const r = await fetch(`/__lm/save?name=${encodeURIComponent(as)}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name: as, from: 0, cols: 1, n: 1, w: cv.width, h: cv.height, times: [0], image }) });
    return { ok: r.ok, bytes: image.length };
  } catch (e) { return { ok: false, code: String(e?.message ?? e) }; }
}

// ------------------------------------------------------------------ looking at the board itself, pixel for pixel
//   const { ready, view, peep, unpeep, timeOver } = await import('/__lm/lab.mjs');
//   await ready()                 // the map is up, the opening has played; returns where the viewer's own town stands
//   view(1.15, 0, 0)              // the camera on the town (zoom, and how far from it in world px)
//   await peep(2.2, 150, 110)     // …and the page enlarged about that point, so a screenshot taken at a part of the
//                                 // screen's size shows the canvas's own pixels (`k` 3.6: one a pixel at 1440 × 900)
//   unpeep()
//   await crop(2.2, 150, 110, { oy: 230 })   // the map's own pixels about that point, one a pixel of a screenshot
//                                 // (`fx: false`: the ground alone, without the effects' canvas); uncrop()
//   await shade({ oy: 230 })      // where the cloud shadows lie in that copy now, and how much light they take
//   await cropClear(2.2, 150, 110, { oy: 230 })   // the copy, taken at a moment when no cloud's shadow lies on it
//                                 // (`{ rects: [[300, 250, 520, 380]] }`: on those parts of it, px of the copy;
//                                 // `{ world: […] }`: on those pieces of the world); `await whenClear(o, guard)`:
//                                 // in how many seconds that will be, and for how long; `await clearOf({ w: 0 },
//                                 // guard)`: the same wait for the ground canvas itself, before a screenshot of the page
//   await strip({ x, y }, { when: () => …, n: 8 })   // eight copies of the map about a world point, one every 150 ms,
//                                 // from the moment the condition holds; `showStrip(0)`, `showStrip(4)`: four of them
//                                 // over the page, for a screenshot — what lasts a second: a seal that breaks
//   await saveStrip(0, { name: 'strip', cols: 4, rows: 2, as: 'seal-breaks' })   // the same sheet kept as a file, at
//                                 // its own pixels (the server's `--out` folder; livingmap/strip-files.mjs)
//   await strip({ x, y }, { layer: 'labels', n: 1 })   // the map's words about that point, sharp
//   await runThrough({ prefix: 'run' })   // armed right after the page opened: the whole four-minute story of the
//                                 // sample world kept as a record (what changed and when, the page's own notices,
//                                 // strips of every step), `<prefix>-log.json` and pictures under `--out`
//   timeOver()                    // times the land's second pass from now on; read `timeOver.log`
//   timeBake()                    // has every province's ground made anew and times the land's first pass; read `timeBake.log`
const sleep = ms => new Promise(r => setTimeout(r, ms));
const board = () => globalThis.__wyllsMap;
let home = null;
/** Wait for the map and the end of its opening; mute the sound; returns `{x, y, tiles}`. */
export async function ready({ wait = 40000 } = {}) {
  for (let n = 0; !board()?.art?.lastModel && n < 80; n++) await sleep(500);
  const m = board();
  if (!m?.art?.lastModel) return null;
  try { globalThis.__fxAudio?.setMuted?.(true); } catch { /* no sound engine */ }
  // (the opening has played and the camera rests: nothing of it for three looks in a row)
  for (let t = 0, calm = 0; calm < 3 && t < wait; t += 300) { calm = m.piece || m.dive || m.cam.moving ? 0 : calm + 1; await sleep(300); }
  await sleep(300);
  // (the viewer's own town is in the model once the page has read its village: waited for, ten seconds at most. A
  // first model without it gave the camera a home thirteen tiles off — seen 2026-11-19, on a page asked the moment
  // it had loaded: every photograph taken from that home was of clouds)
  const ownOf = () => [...(board()?.art?.lastModel?.byHex?.values?.() ?? [])].find(t => t.hero && t.state === 1);
  for (let n = 0; n < 40 && !ownOf(); n++) await sleep(250);
  // (`own`: whether the viewer's own town was found. Where it was not, the home given back is some other tile's and
  // every photograph taken from it is of another place — a page that loaded while its pane was hidden reads neither
  // the survey nor a village, and shows the land as flat fields of the nations' colours: seen twice, 2026-11-20. The
  // caller looks at `own` before it trusts the home, and loads the page again with its pane shown)
  const mine = ownOf(), tiles = [...m.art.lastModel.byHex.values()], own = mine ?? tiles.find(t => t.site !== undefined) ?? tiles[0];
  home = { x: own.x, y: own.y };
  return { ...home, tiles: tiles.length, zoom: m.cam.view.zoom, dpr: globalThis.devicePixelRatio, own: !!mine };
}
let holding = null;
/** Say, now and every second from now on, that a person has just moved the map (the map's own clock for it). `release()` ends it. */
function hold() {
  const touch = () => { const m = board(); if (m) m.touchedAt = performance.now(); };
  touch();
  holding ??= setInterval(touch, 1000);
}
export function release() { if (holding) clearInterval(holding); holding = null; }
/** Put the camera `dx`, `dy` world px from the viewer's own town at `zoom`. */
export function view(zoom, dx = 0, dy = 0) {
  const m = board();
  if (!m || !home) return null;
  // (as a person's own move of the map, made now: the page does not take the camera back to the village while one is
  // busy with it — `hold` says so again for as long as a picture is being looked at)
  hold();
  m.cam.halt?.(); m.cam.set({ x: home.x + dx, y: home.y + dy, zoom }); m.invalidate?.();
  return { zoom, x: home.x + dx, y: home.y + dy };
}
// (the whole page is enlarged, not the map's own element: the map writes that element's transform itself, for the
// board's tilt, and an enlargement written there is lost with the next change of the camera, or takes the tilt away)
const frame = () => document.body;
/** Take the enlargement off. */
export function unpeep() { const a = frame(); if (a) { a.style.transform = ''; a.style.transformOrigin = ''; } }
/** The camera at `zoom` on a point `dx`, `dy` from the town, then the page enlarged `k` times about that point. */
export async function peep(zoom, dx = 0, dy = 0, k = 3.6, { settle = 2200 } = {}) {
  const m = board(), a = frame();
  if (!m || !a || !home) return null;
  unpeep();
  // (until a frame has been painted for that camera, and a little longer for what a first frame leaves to the next;
  // and again if the page moved the camera meanwhile: its opening, a moment it flies to)
  const there = v => v && Math.abs(v.zoom - zoom) < 1e-6 && Math.abs(v.x - (home.x + dx)) < 0.5 && Math.abs(v.y - (home.y + dy)) < 0.5;
  for (let go = 0; go < 4; go++) {
    view(zoom, dx, dy);
    for (let t = 0; t < 4000 && !there(m.cam.drawn); t += 100) { m.tick?.(); await sleep(100); }
    await sleep(settle);
    if (there(m.cam.view) && there(m.cam.drawn) && !m.cam.moving) break;
  }
  const p = m.project(home.x + dx, home.y + dy, { box: true }), c = m.canvas.getBoundingClientRect(), ox = c.left + p.x, oy = c.top + p.y;
  if (k !== 1) { a.style.transformOrigin = `${(k * ox - innerWidth / 2) / (k - 1)}px ${(k * oy - innerHeight / 2) / (k - 1)}px`; a.style.transform = `scale(${k})`; }
  await sleep(150);
  return { zoom, k };
}
/**
 * The page enlarged `k` times about the place the world point (x, y) is seen at: a screenshot then shows that part
 * of the page as it is seen — the tilted ground, what stands on it, the flat canvas of the labels over it — at more
 * of its own pixels (`unpeep()` takes the enlargement off). For what a copy of one canvas cannot show: what lies on
 * the ground together with what stands over it on the label canvas — a ring on the ground under a figure, a troop
 * flag, a name plate. Returns (a promise of) `{k, x, y, goes, off}`: where that point is seen, client px of the
 * page before its enlargement; how many times the enlargement was laid; how far the point last moved between two
 * of them, px (under 1: the point is in the middle of the picture).
 * (This function moves no camera, but the camera does NOT stay where it was: an enlarged page looks to the map as
 * if its panels covered the board, and the map moves its camera once — some forty to fifty world px on the sample
 * world, from its home view; `hold()`, which `view` uses and which is called here too, keeps the page from taking
 * the camera home at that zoom but not from that move. A first picture taken this way was a third of the screen
 * off, and a first version of this function, which only held, was off by that move. So the enlargement is laid, the
 * camera is left `settle` ms to come to rest, and the enlargement is laid again about the place the point is seen
 * at THEN — until that place no longer moves. The labels may have taken other seats meanwhile: the map measures
 * the room its panels leave from the enlarged page. `release()` lets the camera go again, after `unpeep()`.
 * At the home zoom only: farther out the map takes its camera home, zoom and all, when the page is enlarged — seen
 * at zoom 0.65, 2026-11-23 —, and what is wanted there is taken a layer at a time, with `strip`.
 * It does not always come to rest: with the point at the lower right of the picture it was still 79.5 px off after
 * four goes (the same day; `off` in what is returned says so, and the picture is then not about the point).
 * A picture of the page as it is seen from farther out was taken another way that day, by hand: the camera put on
 * the point with `view`, its own `set`, `from`, `retarget` and `fling` put out of use in the page for as long as
 * the page is enlarged — the map then cannot take its camera home —, and the enlargement laid about the middle of
 * the picture; workstreams/07-player-experience/living-map/VERIFY.ja.md, row 80, has the lines.)
 */
export async function magnify(x, y, k = 2, { settle = 1100, goes = 4 } = {}) {
  const m = board(), a = frame();
  if (!m || !a || !(k > 1)) return null;
  unpeep();
  hold();
  // (the map's canvas where the page lays it out: read with the enlargement off — a transform does not move it)
  const c = m.canvas.getBoundingClientRect(), left = c.left, top = c.top;
  // (where the point is seen in the picture last painted: px from the canvas's own corner, whatever the enlargement)
  const seenAt = () => { const p = m.project(x, y, { box: true }); return p && Number.isFinite(p.x) && Number.isFinite(p.y) ? { x: left + p.x, y: top + p.y } : null; };
  let at = seenAt(), n = 0, off = Infinity;
  if (!at) return null;
  for (; n < goes; n++) {
    a.style.transformOrigin = `${(k * at.x - innerWidth / 2) / (k - 1)}px ${(k * at.y - innerHeight / 2) / (k - 1)}px`; a.style.transform = `scale(${k})`;
    await sleep(settle);
    const now = seenAt();
    if (!now) break;
    off = Math.hypot(now.x - at.x, now.y - at.y);
    at = now;
    if (off < 1 && !m.cam.moving) { n++; break; }
  }
  return { k, x: at.x, y: at.y, goes: n, off: +off.toFixed(2) };
}
/** Take the copy of the map's pixels off. */
export function uncrop() { document.getElementById('lm-crop')?.remove(); }
/**
 * The map's own pixels, one a pixel of a screenshot: the camera at `zoom` on a point `dx`, `dy` from the town, then a
 * copy of the middle `w` × `h` device px of the map's ground canvas (and of the effects' canvas over it) laid over
 * the page, enlarged to fill it. Nothing of the page is enlarged, moved or measured anew (an enlargement of the page
 * itself makes the map's panels look as if they covered the board, and the map then takes its camera home). The
 * ground canvas is the board before its tilt: what stands on it is a tenth taller here than on screen.
 * `ox`, `oy`: move the copy off the middle (device px). `fx: false`: leave the effects' canvas out.
 */
export async function crop(zoom, dx = 0, dy = 0, { settle = 1500, w = 800, h = 500, ox = 0, oy = 0, fx = true } = {}) {
  const m = board();
  if (!m || !home) return null;
  uncrop(); unpeep();
  const there = v => v && Math.abs(v.zoom - zoom) < 1e-6 && Math.abs(v.x - (home.x + dx)) < 0.5 && Math.abs(v.y - (home.y + dy)) < 0.5;
  for (let go = 0; go < 4; go++) {
    view(zoom, dx, dy);
    for (let t = 0; t < 4000 && !there(m.cam.drawn); t += 100) { m.tick?.(); await sleep(100); }
    await sleep(settle);
    if (there(m.cam.view) && there(m.cam.drawn) && !m.cam.moving) break;
  }
  const G = m.ground, F = document.getElementById('fx-top');
  if (!G?.width) return null;
  const cv = document.createElement('canvas');
  cv.id = 'lm-crop'; cv.width = w; cv.height = h;
  Object.assign(cv.style, { position: 'fixed', left: '0', top: '0', width: `${innerWidth}px`, height: `${innerHeight}px`, zIndex: '99998' });
  const g = cv.getContext('2d'), sx = Math.round(G.width / 2 - w / 2 + ox), sy = Math.round(G.height / 2 - h / 2 + oy);
  g.drawImage(G, sx, sy, w, h, 0, 0, w, h);
  // (`fx: false`: the ground alone, without what the effects' top canvas lays over it — the turn's light, an effect's
  // sparks. The water's glints, the cloud shadows and the smoke are painted into the map's own canvas, fx/idle.mjs,
  // and stay: a note here said they went with the effects' canvas, and a first tool that looked for the shadows there
  // found none in forty-eight seconds — 2026-11-20)
  if (fx && F?.width === G.width) g.drawImage(F, sx, sy, w, h, 0, 0, w, h);
  document.body.append(cv);
  await sleep(200);
  return { zoom, at: [Math.round(m.cam.view.x), Math.round(m.cam.view.y), m.cam.view.zoom], ground: [G.width, G.height] };
}
// ------------------------------------------------------------------ the cloud shadows, and a copy taken clear of them
// Seven cloud shadows drift over the land (fx/idle.mjs paints them into the map's own canvas, over the props, from
// the effects' clock): each takes up to a quarter of the light where it lies. They are not looked for in the
// pixels: the painter itself is asked where it would draw them now, with a pen that only notes what it is told.
let cloudPainter = null;
/**
 * The cloud shadows that can reach into a piece of the world now (`box`: `[x0, y0, x1, y1]`, world px; without one,
 * the middle of the ground canvas): `[{ x, y, r, flat, r0, stops }]` — the middle, the radius, how far it is
 * flattened, and the painter's own gradient (`stops`: `[share of the way from r0 to r, share of the light taken]`).
 */
export async function clouds(box = null, ahead = 0) {
  const m = board();
  if (!m?.groundView || !globalThis.__fxNow) return null;
  cloudPainter ??= (await import('/frontier/fx/idle.mjs')).paintClouds;
  // (`ahead`: where they will be that many seconds from now — they drift by the effects' clock alone)
  const gv = m.groundView(), [x0, y0, x1, y1] = box ?? [gv.x, gv.y, gv.x, gv.y], t = globalThis.__fxNow() + ahead, seen = new Map();
  let at = null;
  const pen = {
    save() {}, restore() {}, beginPath() {}, fill() {},
    translate(x, y) { at = { x, y, r: 0, flat: 1, r0: 0, stops: [] }; },
    scale(_sx, sy) { if (at) at.flat = sy; },
    createRadialGradient(_x0, _y0, r0) {
      const c = at;
      if (c) c.r0 = r0;
      return { addColorStop(s, colour) { c?.stops.push([s, Number(/,\s*([\d.]+)\s*\)\s*$/.exec(colour)?.[1] ?? 1)]); } };
    },
    arc(_x, _y, r) { if (at) { at.r = r; seen.set(`${Math.round(at.x)},${Math.round(at.y)}`, at); } },
  };
  // (the painter draws, of each shadow, the copy nearest its view's middle: asked from points no more than 400 world
  // px apart, it names every copy that can reach into the box)
  const nx = Math.max(1, Math.ceil((x1 - x0) / 400)), ny = Math.max(1, Math.ceil((y1 - y0) / 400));
  for (let i = 0; i <= nx; i++) for (let j = 0; j <= ny; j++) {
    cloudPainter(pen, { t, zoom: 1, tiles: [], size: { width: 1e7, height: 1e7 }, view: { x: x0 + ((x1 - x0) * i) / nx, y: y0 + ((y1 - y0) * j) / ny } });
  }
  return [...seen.values()];
}
/** The share of the light the shadows take at the darkest point of a piece of the world (`[x0, y0, x1, y1]`, world px): 0 where none reaches it. */
function shadowIn(list, [x0, y0, x1, y1]) {
  let worst = 0;
  for (const c of list) {
    // (the box's point nearest the shadow's middle, in the shadow's own measure: a circle before it is flattened)
    const px = Math.min(Math.max(c.x, x0), x1), py = Math.min(Math.max(c.y, y0), y1), d = Math.hypot(px - c.x, (py - c.y) / c.flat);
    if (d >= c.r || !c.stops.length) continue;
    const s = (d - c.r0) / (c.r - c.r0);
    let a = c.stops[0][1];
    for (let i = 1; i < c.stops.length; i++) {
      const [s0, a0] = c.stops[i - 1], [s1, a1] = c.stops[i];
      if (s >= s0) a = s >= s1 ? a1 : a0 + ((a1 - a0) * (s - s0)) / (s1 - s0);
    }
    if (a > worst) worst = a;
  }
  return worst;
}
/**
 * Where the cloud shadows lie now in the copy `crop` would take (`o`: its `w`, `h`, `ox`, `oy`; `{ w: 0 }`: the whole
 * ground canvas, for a screenshot of the page itself). Returns `{ worst, whole, shadows }`: the share of the light
 * the darkest point loses to one (0 … 0.26) — of `rects` of the copy (`[[x0, y0, x1, y1], …]`, px of the copy) and
 * of `world` (the same in world px), where either is given —, the same for the whole copy, and the shadows that
 * reach into it (`[x, y, rx, ry]`: middle and half-axes, px of the copy). `ahead`: as it will be that many seconds
 * from now. A shadow is cut to the land in sight: one named here may lie on the chart and show nothing.
 */
export async function shade(o = {}, { rects = null, world = null, ahead = 0 } = {}) {
  const m = board(), G = m?.ground;
  if (!G?.width || !m.groundView) return null;
  let { w = 800, h = 500, ox = 0, oy = 0 } = o;
  if (!w) { w = G.width; h = G.height; ox = 0; oy = 0; }
  // (the ground canvas shows `groundView()` at its middle, `k` device px a world px: map/fmap.mjs paintScene)
  const gv = m.groundView(), k = gv.zoom * (G.width / m.groundSize().width);
  const toWorld = ([a, b, c, d]) => [gv.x + (ox - w / 2 + a) / k, gv.y + (oy - h / 2 + b) / k, gv.x + (ox - w / 2 + c) / k, gv.y + (oy - h / 2 + d) / k];
  const all = toWorld([0, 0, w, h]), parts = [...(rects ?? []).map(toWorld), ...(world ?? [])];
  // (the shadows are asked for over the copy and over every part named, which may lie outside it)
  const reach = parts.reduce((b, p) => [Math.min(b[0], p[0]), Math.min(b[1], p[1]), Math.max(b[2], p[2]), Math.max(b[3], p[3])], all);
  const list = await clouds(reach, ahead);
  if (!list) return null;
  const whole = shadowIn(list, all), worst = parts.length ? Math.max(0, ...parts.map(p => shadowIn(list, p))) : whole;
  const shadows = list.filter(c => shadowIn([c], all) > 0).map(c => [(c.x - gv.x) * k + w / 2 - ox, (c.y - gv.y) * k + h / 2 - oy, c.r * k, c.r * c.flat * k].map(Math.round));
  return { worst: Math.round(worst * 1000) / 1000, whole: Math.round(whole * 1000) / 1000, shadows };
}
/**
 * When the copy `crop` would take (`o`, as `shade`) will be clear of the cloud shadows — its `rects` and `world`
 * parts, where given —, and for how long: `[[in, for], …]` in seconds from now, every such stretch of the next
 * `within` seconds (none: it will not be). The seven drift as one: whether a piece of the world comes clear, and
 * when, is known ahead.
 */
export async function whenClear(o = {}, { rects = null, world = null, tol = 0.02, within = 600, step = 0.5 } = {}) {
  const out = [];
  let from = null;
  for (let s = 0; s <= within; s += step) {
    const sh = await shade(o, { rects, world, ahead: s });
    if (!sh) return null;
    if (sh.worst <= tol) { if (from === null) from = s; } else if (from !== null) { out.push([from, s - from]); from = null; }
  }
  if (from !== null) out.push([from, within - from]);
  return out;
}
/**
 * The greatest change the effects' canvas makes, now, to the mean of a cell of the copy `crop` would take (luma,
 * Rec. 709; `nx` × `ny` cells, read small): the turn's light lies over whole pieces of the land for a few seconds of
 * every turn; a glint on the water or a wisp of smoke changes a cell by less than one. 0 where the effects have no
 * canvas of the ground's size.
 */
export function fxOver({ w = 800, h = 500, ox = 0, oy = 0, nx = 8, ny = 5 } = {}) {
  const G = board()?.ground, F = document.getElementById('fx-top');
  if (!G?.width) return null;
  if (F?.width !== G.width) return 0;
  if (!w) { w = G.width; h = G.height; ox = 0; oy = 0; }
  const cw = 40 * nx, ch = 40 * ny, cv = document.createElement('canvas');
  cv.width = cw; cv.height = ch;
  const g = cv.getContext('2d', { willReadFrequently: true }), sx = Math.round(G.width / 2 - w / 2 + ox), sy = Math.round(G.height / 2 - h / 2 + oy);
  const read = fx => {
    g.clearRect(0, 0, cw, ch); g.drawImage(G, sx, sy, w, h, 0, 0, cw, ch);
    if (fx) g.drawImage(F, sx, sy, w, h, 0, 0, cw, ch);
    const d = g.getImageData(0, 0, cw, ch).data, sum = new Float64Array(nx * ny);
    for (let y = 0; y < ch; y++) for (let x = 0; x < cw; x++) {
      const i = (y * cw + x) * 4;
      sum[Math.floor(y / 40) * nx + Math.floor(x / 40)] += 0.2126 * d[i] + 0.7152 * d[i + 1] + 0.0722 * d[i + 2];
    }
    return sum;
  };
  const bare = read(false), lit = read(true);
  let most = 0;
  for (let k = 0; k < bare.length; k++) most = Math.max(most, Math.abs(bare[k] - lit[k]) / 1600);
  return Math.round(most * 10) / 10;
}
/**
 * Wait for a moment when no cloud's shadow lies on the copy `crop` would take (`o`, as `shade`) — on its `rects` and
 * `world` parts, where given — and the turn's light is not over it. Looks every 250 ms, `wait` ms at most. `tol`:
 * the share of the light a shadow's rim may still take there (0.02: two of a hundred at its darkest point, less
 * than one of a patch's mean). `quiet`: the most the effects' canvas may change a cell's mean (`fxOver`).
 * Returns `{ clear, waited, worst, whole, shadows, fx }` (as `shade` and `fxOver`, of the last look).
 */
export async function clearOf(o = {}, { wait = 25000, tol = 0.02, quiet = 2, rects = null, world = null } = {}) {
  let s = null, fx = 0;
  for (let t = 0; t <= wait; t += 250) {
    s = await shade(o, { rects, world });
    if (!s) return null;
    fx = fxOver(o) ?? 0;
    if (s.worst <= tol && fx <= quiet) return { clear: true, waited: t, fx, ...s };
    await sleep(250);
  }
  return { clear: false, waited: wait, fx, ...s };
}
/**
 * `crop`, taken at such a moment (`clearOf`): the copy is made the moment the shadows are off it. Returns crop's
 * answer and `clearOf`'s; where no such moment came within `wait` ms, `clear: false` and the copy is of the first look.
 * Why: a copy taken under a cloud's shadow reads ten to thirty darker there than its pair of another hour, and the
 * difference can be read as a change of the picture — seen 2026-11-20 on three rounds' photographs of the woods; one
 * patch of the land, measured beside the wood, did not see a shadow that lay on the other half of the copy.
 * A copy of the usual distance's size (1600 × 1000) is hardly ever clear as a whole: give it the `rects` that matter.
 */
export async function cropClear(zoom, dx = 0, dy = 0, o = {}, guard = {}) {
  const first = await crop(zoom, dx, dy, o);
  if (!first) return null;
  const c = await clearOf(o, guard);
  if (!c) return null;
  return { ...(c.clear ? await crop(zoom, dx, dy, { ...o, settle: 0 }) : first), ...c };
}
// ------------------------------------------------------------------ a strip of pictures, of what lasts a second
// A seal that breaks, a ring that closes, a spark that flies: gone before a screenshot can be asked for. `strip`
// keeps copies of the map's own pixels about a world point, taken a few times a second from the moment a condition
// first holds; `showStrip` lays four of them over the page, each a pixel of a screenshot at 1440 × 900, with its time.
// (The words — the map's tags, the page's captions — are not on these canvases: they are read from the page itself.)
// (kept on the page, not in this module: the bench is loaded anew under another address whenever its file has
// changed, and a strip taken by the copy before could not be shown by the copy after — 2026-11-21)
const strips = globalThis.__lmStrips ??= new Map();
/** The times of the pictures kept by the strip `name`, ms from its first: `[ms]`. */
export const stripTimes = (name = 'strip') => (strips.get(name) ?? []).map(f => f.ms);
/**
 * Keep `n` copies of `w` × `h` device px of the map about the world point `at` (`{x, y}`, or a function that gives
 * it), one every `every` ms, from now — or from `lead` ms after `when()` first holds, waited for `wait` ms at most.
 * `fx: false` leaves the effects' canvas out. `name`: the strip's (two may be taken at once, of two places).
 * `layer: 'labels'`: the map's upright canvas instead — its words (the villages' plates, the hosts' badges, the
 * cast's tags), sharp, on a plain ground: whether two lines lie on each other cannot be read from a screenshot of
 * the pane, which is the page at little more than half its size. (The captions of a moment are elements of the
 * page and on neither canvas.) Returns `{taken, waited}`.
 */
export async function strip(at, { w = 400, h = 250, every = 150, n = 8, when = null, wait = 30000, lead = 0, fx = true, name = 'strip', layer = 'ground' } = {}) {
  const m = board();
  if (!m?.ground?.width || !m.groundView) return null;
  const t0 = performance.now();
  if (when) {
    while (!when() && performance.now() - t0 < wait) await sleep(40);
    if (!when()) return { taken: 0, waited: Math.round(performance.now() - t0) };
    if (lead > 0) await sleep(lead);
  }
  const waited = Math.round(performance.now() - t0), start = performance.now(), frames = [];
  strips.set(name, frames);
  for (let i = 0; i < n; i++) {
    const G = m.ground, F = document.getElementById('fx-top'), pt = typeof at === 'function' ? at() : at;
    const cv = document.createElement('canvas');
    cv.width = w; cv.height = h;
    const g = cv.getContext('2d');
    if (layer === 'labels') {
      const C = m.canvas, box = C.getBoundingClientRect(), p = m.project(pt.x, pt.y, { box: true }), k = C.width / Math.max(1, box.width);
      g.fillStyle = '#5c7244'; g.fillRect(0, 0, w, h);
      g.drawImage(C, Math.round(p.x * k - w / 2), Math.round(p.y * k - h / 2), w, h, 0, 0, w, h);
    } else {
      const gv = m.groundView(), k = gv.zoom * (G.width / m.groundSize().width);
      const sx = Math.round((pt.x - gv.x) * k + G.width / 2 - w / 2), sy = Math.round((pt.y - gv.y) * k + G.height / 2 - h / 2);
      g.drawImage(G, sx, sy, w, h, 0, 0, w, h);
      if (fx && F?.width === G.width) g.drawImage(F, sx, sy, w, h, 0, 0, w, h);
    }
    frames.push({ cv, ms: Math.round(performance.now() - start) });
    await sleep(Math.max(0, start + (i + 1) * every - performance.now()));
  }
  return { taken: frames.length, waited };
}
/**
 * Lay pictures of the strip `name` over the page, `cols` a row and `rows` rows, from picture `from` on, each with
 * its time (ms from the strip's first). The sheet keeps its shape: it is as large as fits the page (four pictures of
 * 400 × 250, two by two, are a pixel of a screenshot each at 1440 × 900). `step` 3: every third picture (a long
 * strip at a glance). Returns how many are shown (`uncrop()` takes them off).
 */
export function showStrip(from = 0, { name = 'strip', cols = 2, rows = 2, step = 1 } = {}) {
  uncrop();
  const s = sheetOf(from, { name, cols, rows, step });
  if (!s) return 0;
  const cv = s.cv, fit = Math.min(innerWidth / cv.width, innerHeight / cv.height);
  cv.id = 'lm-crop';
  Object.assign(cv.style, { position: 'fixed', left: '0', top: '0', width: `${cv.width * fit}px`, height: `${cv.height * fit}px`, zIndex: '99998', boxShadow: '0 0 0 4000px #1c2622' });
  document.body.append(cv);
  return s.n;
}
/** The pictures of a strip on one sheet, each with its time: `{cv, n, times}`, or null for a strip that has none there. */
function sheetOf(from, { name, cols, rows, step }) {
  const list = (strips.get(name) ?? []).slice(from).filter((_, i) => i % Math.max(1, step) === 0).slice(0, cols * rows);
  if (!list.length) return null;
  const w = list[0].cv.width, h = list[0].cv.height, cv = document.createElement('canvas');
  cv.width = w * Math.min(cols, list.length); cv.height = h * Math.ceil(list.length / cols);
  const g = cv.getContext('2d');
  g.fillStyle = '#1c2622'; g.fillRect(0, 0, cv.width, cv.height);
  list.forEach((f, i) => {
    const x = (i % cols) * w, y = Math.floor(i / cols) * h;
    g.drawImage(f.cv, x, y);
    g.fillStyle = 'rgba(14,22,20,.82)'; g.fillRect(x, y, 92, 22);
    g.fillStyle = '#f4efe0'; g.font = '600 14px ui-monospace, Menlo, monospace'; g.fillText(`${f.ms} ms`, x + 6, y + 16);
    g.strokeStyle = '#1c2622'; g.lineWidth = 2; g.strokeRect(x + 1, y + 1, w - 2, h - 2);
  });
  return { cv, n: list.length, times: list.map(f => f.ms) };
}
/**
 * Keep a sheet of a strip as a file, every picture at its own pixels: it is handed to the server this bench comes
 * from (POST /__lm/save, which keeps what it is given under the folder it was started with — `--out` — as
 * `<as>.json`: `{name, from, cols, n, w, h, times, image}`, the sheet a JPEG in `image` as a data address;
 * livingmap/strip-files.mjs writes the pictures out of such files). A strip lives in the page: a pane that is
 * closed takes every strip not yet kept with it (seen 2026-11-21, two minutes into a four-minute take), and a
 * screenshot of the pane shows a sheet at little more than half its size. Returns `{ok, n, bytes}`.
 */
export async function saveStrip(from = 0, { name = 'strip', cols = 2, rows = 2, step = 1, as = name, quality = 0.9 } = {}) {
  const s = sheetOf(from, { name, cols, rows, step });
  if (!s) return { ok: false, code: 'NoStrip' };
  const image = s.cv.toDataURL('image/jpeg', quality);
  try {
    const r = await fetch(`/__lm/save?name=${encodeURIComponent(as)}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name, from, cols, n: s.n, w: s.cv.width, h: s.cv.height, times: s.times, image }) });
    return { ok: r.ok, n: s.n, bytes: image.length };
  } catch (e) { return { ok: false, code: String(e?.message ?? e) }; }
}
/** Time every call of the land's second pass from now on: `timeOver.log` is `[[ms, things, px a world px, canvas width, travelling], …]`. */
export function timeOver() {
  const art = board()?.art, over = art?.landOver;
  if (!over || over.timed) return !!over;
  timeOver.log = [];
  art.landOver = Object.assign((...a) => { const t0 = performance.now(), n = over(...a); timeOver.log.push([+(performance.now() - t0).toFixed(2), n, +a[0].getTransform().a.toFixed(2), a[0].canvas.width, !!a[2]?.passing]); return n; }, { timed: true });
  return true;
}

/**
 * Time every call of the land's first pass (into a province's bitmap) from now on, and have every province's bitmap
 * made anew: `timeBake.log` is `[[ms, things, px a world px, tiles, kept], …]`. (The bitmaps are made a few a frame:
 * wait a moment before reading the log.)
 */
export function timeBake() {
  const m = board(), art = m?.art, first = art?.landDetail;
  if (!first) return false;
  if (!first.timed) {
    timeBake.log = [];
    art.landDetail = Object.assign((...a) => { const t0 = performance.now(), n = first(...a); timeBake.log.push([+(performance.now() - t0).toFixed(2), n, +a[0].getTransform().a.toFixed(2), a[1].length, !!a[2]?.kept]); return n; }, { timed: true });
  }
  // (a signature of its own: no bitmap made before this call is found again. The living map says its signature
  // through a getter — it changes with the keeps on the map —, so what is there, a getter or a plain value, is
  // wrapped; assigning to it threw once the getter came, and this timer was dead: seen 2026-11-19)
  const was = (timeBake.sigWas ??= Object.getOwnPropertyDescriptor(art, 'landDetailSig') ?? { value: art.landDetailSig });
  const base = () => String((was.get ? was.get.call(art) : was.value) ?? ''), stamp = Date.now() % 100000;
  Object.defineProperty(art, 'landDetailSig', { configurable: true, enumerable: true, get: () => `${base()}#${stamp}` });
  m.invalidate?.();
  return true;
}

// ------------------------------------------------------------------ a whole run of the sample world, kept as a record
// The showcase's story takes four minutes and most of its steps last a second or less. `runThrough` is armed once,
// right after the page has opened (the world's clock runs from then), and keeps by itself:
//  - a line whenever the cast of the seal's story, its tags, its parts on the map or the page's own captions change,
//    looked at ten times a second: `log`, `[seconds, cast, tags, parts, captions]`;
//  - the page's own notices — the effects' bus: `turn:results`, `turn:scene`, `feed`, `board:arrival` — in `notes`,
//    when a turn began in `turns`, and when the map's close view of a battle began and ended in `piece`;
//  - with `pictures`, strips and wide pictures of the story's steps (the first seal, two seals of one place, the due
//    ring, each opening and its spark, each opened seal, the viewer's own march, its wait, its opening, the stages
//    of the wait for the draw, what follows it), kept as `<prefix>-<name>.json` under the server's `--out` folder;
//  - and, `until` seconds in, the whole record as `<prefix>-log.json` there (with the script's own log, where the
//    server runs one). The record is also the page's `globalThis.__lmRun` while the page lives.
// It moves nothing: no camera, no order, no click. (Written out of the script that was pasted into the page for the
// runs of 2026-11-21 — data/unseal-run-*.json —, so that a run can be repeated with one line:
//   const L = await import('/__lm/lab.mjs?<n>'); await L.runThrough({ prefix: 'run' })   )
export async function runThrough({ prefix = 'run', until = 256, pictures = true } = {}) {
  const O = await import('/frontier/map/opening.mjs'), { bus } = await import('/frontier/fx/bus.mjs');
  const now = () => performance.now(), T = () => +(now() / 1000).toFixed(2);
  const C = globalThis.__lmRun = { prefix, log: [], turns: [], notes: [], tok: [], saved: [], out: {}, snaps: {}, errs: [], piece: [], ready: null, kept: null };
  globalThis.addEventListener('error', e => C.errs.push([T(), 'error', String(e.message).slice(0, 200)]));
  globalThis.addEventListener('unhandledrejection', e => C.errs.push([T(), 'rejection', String(e.reason?.message ?? e.reason).slice(0, 200)]));
  document.addEventListener('securitypolicyviolation', e => C.errs.push([T(), 'csp', `${e.violatedDirective} ${e.blockedURI}`]));
  const wait = async (f, ms = 300000) => { const t = now(); let v; while (!(v = f()) && now() - t < ms) await sleep(25); return v || null; };
  bus.on('bell', p => C.turns.push([T(), p?.turn]));
  await wait(() => globalThis.__wyllsLiving && board()?.ground?.width, 30000);
  const lv = globalThis.__wyllsLiving, m = board();
  if (!lv || !m) return { ok: false, at: T() };
  // (the sound is put off and the viewer's own town looked for — `own` false: the page read no land, see `ready`)
  ready({ wait: 12000 }).then(r => { C.ready = [T(), r]; }).catch(e => { C.ready = [T(), String(e)]; });
  const kinds = ['seal', 'landed', 'await', 'pending', 'march', 'threat', 'forming'], story = /^(seal|await|pending|march|landed|threat|forming)/;
  const short = id => String(id).replace(/\d{8,}(\d{4})/, '$1');
  const brief = i => `${String(i.id).slice(0, 3)}${String(i.id).slice(-4)} ${i.kind ?? ''} ${String(i.text ?? '').slice(0, 40)}`;
  bus.on('board:arrival', p => {
    C.notes.push([T(), 'board:arrival', p?.tile]);
    const o = Object.values(C.out).find(x => x && x.place && x.place.tile === p?.tile && x.awaitAt && !x.arrivalAt);
    if (o) o.arrivalAt = T();
  });
  bus.on('turn:results', p => C.notes.push([T(), 'turn:results', (p?.items ?? []).map(brief)]));
  bus.on('turn:scene', p => C.notes.push([T(), 'turn:scene', `${String(p?.id ?? '').slice(-8)} ${p?.kind} t${p?.tile}`]));
  bus.on('feed', p => C.notes.push([T(), 'feed', (p?.fresh ?? []).map(brief)]));
  let sig = '', tsig = '', psig = '';
  C.timer = setInterval(() => {
    try {
      const cast = lv.cast().filter(a => kinds.includes(a.kind)).map(a => short(a.id) + (a.due ? ':due' : '') + (a.stage ? `:${a.stage}` : '') + (a.evidence?.opened ? ':held' : '') + (a.kind === 'landed' ? `:t${a.place.tile}:e${a.earliest}` : ''));
      const dr = lv.drawn();
      const tags = dr.filter(d => d.part === 'tag' && (story.test(String(d.id)) || /軍勢|槍兵|決着|開封|来襲|到着/.test(String(d.text)))).map(d => d.text + (d.seat ? ` [seat ${d.seat}]` : '') + (d.led ? ' [led]' : ''));
      const parts = dr.filter(d => ['seal', 'await', 'wait', 'landed'].includes(d.part)).map(d => `${d.part}:${short(d.id)}${d.due ? ':due' : ''}${d.part !== 'seal' ? `:${Number(d.share).toFixed(2)}` : ''}`);
      const said = [...document.querySelectorAll('.fx-tag-text, .fx-banner, .fx-word')].map(e => e.textContent.trim()).filter(Boolean);
      const s = JSON.stringify([cast, tags, parts.map(x => x.replace(/:\d\.\d\d$/, '')), said]);
      if (s !== sig) { sig = s; C.log.push([T(), cast.join(' '), tags.join(' | '), parts.join(' '), said.join(' | ')]); }
      const ts = (m.art?.tokens ?? []).filter(t => !t.own).map(t => `${(t.hosts ?? []).map(short).join('+')}:${t.status}:t${t.tile}:${t.troops}`).join(' ');
      if (ts !== tsig) { tsig = ts; C.tok.push([T(), ts]); }
      const ps = (m.piece ? 'piece' : '') + (m.dive ? ' dive' : '');
      if (ps !== psig) { psig = ps; C.piece.push([T(), ps]); }
    } catch (e) { C.log.push([T(), 'err', String(e)]); }
  }, 100);
  const P = o => O.placePoint(o), K = () => m.groundView().zoom * (m.ground.width / m.groundSize().width);
  const keep = (name, o = {}) => saveStrip(o.from ?? 0, { name, cols: o.cols ?? 4, rows: o.rows ?? 2, step: o.step ?? 1, as: `${prefix}-${o.as ?? name}` }).then(x => { C.saved.push([o.as ?? name, x.ok, x.n, x.bytes ?? x.code]); return x; });
  const take = (at, o) => (pictures ? strip(at, o) : Promise.resolve(null));
  const snap = name => { try { C.snaps[name] = [T(), lv.drawn().filter(d => d.part === 'tag').map(d => `${short(d.id)}=${d.text}${d.seat ? ` [seat ${d.seat}]` : ''}${d.led ? ' [led]' : ''}`)]; } catch (e) { C.snaps[name] = [T(), `err ${e}`]; } };
  // (the words and the ground of the home province's east half, where the story plays: 1900 × 1200 device px)
  const WIDE = { x: 1080, y: -450 };
  const wide = async (as, lead = 0) => {
    if (lead) await sleep(lead);
    snap(as);
    if (!pictures) return;
    await strip(WIDE, { name: as, w: 1900, h: 1200, n: 1, layer: 'labels' }); await keep(as, { cols: 1, rows: 1 });
    await strip(WIDE, { name: `${as}-g`, w: 1900, h: 1200, n: 1 }); await keep(`${as}-g`, { cols: 1, rows: 1 });
  };
  const kept = (name, o) => () => (pictures ? keep(name, o) : null);
  // the first seal
  (async () => {
    const s = await wait(() => lv.cast().find(a => a.kind === 'seal'), 40000);
    if (!s) return;
    const p = P(s.place);
    C.out.seal = { at: T(), id: short(s.id), p: [Math.round(p.x), Math.round(p.y)] };
    await take({ x: p.x, y: p.y - 26 }, { name: 'road', w: 440, h: 300, n: 1, when: () => true, lead: 1500 }).then(kept('road', { cols: 1, rows: 1 }));
    await wide('w1-seal', 1500);
  })();
  // two seals of one place: their lines early, in the middle and late
  (async () => {
    if (!await wait(() => lv.cast().filter(a => a.kind === 'seal').length >= 2)) return;
    C.out.two = { at: T() };
    for (const [as, lead] of [['two-early', 1500], ['two-mid', 5500], ['two-late', 10000]]) {
      await sleep(lead);
      snap(as);
      if (!pictures) continue;
      await strip({ x: 915, y: -600 }, { name: as, w: 1100, h: 620, n: 1, layer: 'labels' }); await keep(as, { cols: 1, rows: 1 });
      await strip({ x: 915, y: -560 }, { name: `${as}-g`, w: 900, h: 560, n: 1 }); await keep(`${as}-g`, { cols: 1, rows: 1 });
    }
  })();
  // the due ring
  (async () => {
    const s = await wait(() => lv.cast().find(a => a.kind === 'seal' && a.due));
    if (!s) return;
    const p = P(s.place);
    C.out.due = { at: T(), id: short(s.id) };
    await take({ x: p.x, y: p.y - 26 }, { name: 'due', w: 440, h: 300, n: 8, every: 3300, when: () => true, lead: 1500 }).then(kept('due', { cols: 4, rows: 2 }));
  })();
  // each opening of another nation's seal, and its spark
  (async () => {
    const seen = new Set();
    for (let k = 1; k <= 2; k++) {
      const o = await wait(() => lv.moments().find(x => x.kind === 'opening' && x.played && !seen.has(x.host)));
      if (!o) break;
      seen.add(o.host);
      const turnAt = C.turns.length ? C.turns[C.turns.length - 1][0] : -99, since = T() - turnAt, hold = Math.max(0, 1.88 - since);
      const a = P(o.from), b = o.to ? P(o.to) : null, kk = K();
      const out = C.out[`open${k}`] = { at: T(), since: +since.toFixed(2), host: short(o.host), from: o.from, to: o.to, troops: o.troops };
      if (k === 1) wide('w2-opening', 2000).then(() => wide('w3-landed', 3500));
      const jobs = [take({ x: a.x, y: a.y - 26 }, { name: `open${k}`, w: 440, h: 300, n: 36, every: 120 }).then(v => { kept(`open${k}`, { from: 8, cols: 4, rows: 3 })(); return v; })];
      if (b) {
        const w = Math.min(1300, Math.round(Math.abs(b.x - a.x) * kk + 380)), h = Math.min(1300, Math.round(Math.abs(b.y - a.y) * kk + 340));
        out.spark = [w, h];
        jobs.push(take({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 - 20 }, { name: `spark${k}`, w, h, n: 18, every: 80, when: () => true, lead: Math.max(0, hold * 1000 + 180) }).then(v => { kept(`spark${k}`, w > 800 ? { from: 3, cols: 3, rows: 3 } : { from: 1, cols: 8, rows: 2 })(); return v; }));
        // (the ring on the tile it arrived on, for as long as it stands — it stays for seconds since 2026-11-22)
        jobs.push(take({ x: b.x, y: b.y - 6 }, { name: `ring${k}`, w: 440, h: 300, n: 10, every: 480, when: () => true, lead: Math.max(0, hold * 1000 + 700) }).then(v => { kept(`ring${k}`, { cols: 5, rows: 2 })(); return v; }));
      }
      out.res = await Promise.all(jobs);
    }
  })();
  // each opened seal where a host arrived
  (async () => {
    const seen = new Set();
    for (let k = 1; k <= 2; k++) {
      const a = await wait(() => lv.cast().find(x => x.kind === 'landed' && !seen.has(x.id)));
      if (!a) break;
      seen.add(a.id);
      const p = P(a.place);
      C.out[`landed${k}`] = { at: T(), id: short(a.id), place: a.place, earliest: a.earliest };
      take({ x: p.x, y: p.y - 10 }, { name: `landw${k}`, w: 900, h: 560, n: 3, every: 7000, layer: 'labels', when: () => true, lead: 5000 }).then(kept(`landw${k}`, { cols: 1, rows: 3 }));
      take({ x: p.x, y: p.y - 14 }, { name: `land${k}`, w: 600, h: 400, n: 6, every: 3500, when: () => true, lead: 1500 }).then(kept(`land${k}`, { cols: 3, rows: 2 }));
    }
  })();
  // the viewer's own march on its way, and the threat at the gate
  (async () => {
    const a = await wait(() => lv.cast().find(x => x.kind === 'march'));
    if (!a) return;
    C.out.march = { at: T(), id: short(a.id) };
    await wide('w4-own-march', 2500); await wide('w4b-own-march', 12000);
  })();
  (async () => {
    const a = await wait(() => lv.cast().find(x => x.kind === 'threat'));
    if (!a) return;
    C.out.threat = { at: T(), id: short(a.id) };
    await wide('w5-threat', 2500);
  })();
  // each of the viewer's own marches: arrived and sealed, opened, the stages of its wait, what follows
  (async () => {
    const seen = new Set();
    for (let k = 1; k <= 2; k++) {
      const a = await wait(() => lv.cast().find(x => x.kind === 'await' && !seen.has(x.id)));
      if (!a) break;
      seen.add(a.id);
      const host = a.id.slice(6), p = P(a.place), at = { x: p.x, y: p.y - 20 };
      const out = C.out[`own${k}`] = { awaitAt: T(), host: short(host), place: a.place, arrive: a.arriveBell };
      take(at, { name: `own${k}`, w: 440, h: 300, n: 64, every: 120 }).then(v => { out.ownRes = v; kept(`own${k}`, { cols: 8, rows: 4, step: 2 })(); });
      take(at, { name: `awaitw${k}`, w: 900, h: 560, n: 1, layer: 'labels', when: () => true, lead: 1500 }).then(kept(`awaitw${k}`, { cols: 1, rows: 1 }));
      (async () => {
        const pd = await wait(() => lv.cast().find(x => x.id === `pending:${host}`), 90000);
        if (!pd) return;
        out.pendingAt = T(); out.earliest = pd.earliest; out.stage0 = pd.stage;
        if (k === 1) wide('w6-pending', 4000);
        take(at, { name: `pendw${k}`, w: 900, h: 560, n: 2, every: 12000, layer: 'labels', when: () => true, lead: 5000 }).then(kept(`pendw${k}`, { cols: 1, rows: 2 }));
        take(at, { name: `pend${k}`, w: 440, h: 300, n: 8, every: 3000, when: () => true, lead: 2500 }).then(kept(`pend${k}`, { cols: 4, rows: 2 }));
        let stage = pd.stage;
        for (let n = 2; n <= 3; n++) {
          const nx = await wait(() => { const q = lv.cast().find(x => x.id === `pending:${host}`); return q && q.stage !== stage ? q : null; }, 120000);
          if (!nx) break;
          stage = nx.stage;
          out[`stage${n}`] = [T(), nx.stage];
          if (k === 1) wide(`w${5 + n}-stage-${nx.stage}`, 3000);
          take(at, { name: `stagew${n}-${k}`, w: 900, h: 560, n: 1, layer: 'labels', when: () => true, lead: 3000 }).then(kept(`stagew${n}-${k}`, { cols: 1, rows: 1 }));
          take(at, { name: `stage${n}-${k}`, w: 440, h: 300, n: 4, every: 1500, when: () => true, lead: 1500 }).then(kept(`stage${n}-${k}`, { cols: 4, rows: 1 }));
        }
      })();
      (async () => {
        await wait(() => out.pendingAt && !lv.cast().some(x => x.id === `pending:${host}`), 200000);
        out.goneAt = T();
        if (k === 1) wide('w9-battle', 2500).then(() => wide('w10-battle-b', 6000)).then(() => wide('w11-after', 14000));
        take({ x: p.x, y: p.y - 30 }, { name: `afterw${k}`, w: 900, h: 560, n: 3, every: 7000, layer: 'labels', when: () => true, lead: 2000 }).then(kept(`afterw${k}`, { cols: 1, rows: 3 }));
        out.afterRes = await take({ x: p.x, y: p.y - 30 }, { name: `after${k}`, w: 600, h: 400, n: 96, every: 250 });
        kept(`after${k}`, { cols: 8, rows: 4, step: 3 })();
      })();
    }
  })();
  // the whole record, kept as a file `until` seconds in
  setTimeout(async () => {
    try {
      const director = await fetch('/__lm/director.json').then(r => (r.ok ? r.json() : null)).catch(() => null);
      const body = { at: T(), href: location.href, prefix, log: C.log, turns: C.turns, notes: C.notes, tok: C.tok, saved: C.saved, out: C.out, snaps: C.snaps, errs: C.errs, piece: C.piece, ready: C.ready, cam: [m.cam.view.x, m.cam.view.y, m.cam.view.zoom], director };
      const r = await fetch(`/__lm/save?name=${encodeURIComponent(`${prefix}-log`)}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
      C.kept = r.ok;
    } catch (e) { C.kept = String(e); }
  }, Math.max(1000, until * 1000 - now()));
  return { ok: true, at: T(), prefix, until, pictures, path: location.pathname + location.search, hidden: document.hidden };
}

/**
 * Draw a sheet: 'villages' | 'town' | 'pair' | 'tiers' | 'relief' | 'things' | 'structures' | 'figure' | 'seals' (and the others named at the head of this file). `detail`: with the living map's detail (default true). `u`: the size a
 * 'town', a 'pair' or the 'tiers' are drawn at (device px for one hex radius of the village's own scale). `tier`, `faction`,
 * `annex`: what is drawn. Returns `{sheet, detail, sizes}`.
 */
export async function lab(sheet = 'villages', { detail = true, u = 640, tier = 1, faction = 0, annex = [1, 1, 1, 1, 1, 1, 1], nations = [0, 1, 2, 3, 4, 5], tiers = [0, 1, 2, 3], walls = false } = {}) {
  const V = await import('/frontier/map/village.mjs');
  const D = detail ? await townDetail() : null;
  const { g, W, H } = canvas();
  const put = (d, fn) => { V.setVillageDetail?.(d); try { fn(); } finally { V.setVillageDetail?.(globalThis.__wyllsLiving ? D0 : null); } };
  // (what the page had set: the living map sets the detail when it starts; the bench leaves it so)
  const D0 = globalThis.__wyllsLiving ? await townDetail() : null;
  let sizes = [];
  if (sheet === 'town') {
    sizes = [u];
    put(D, () => V.paintVillage(g, W * 0.48, H * 0.66, u, { tier, faction, annex }));
  } else if (sheet === 'tiers') {
    // the four tiers at one size, two by two (a hamlet, a town, a city, a stronghold), each with every annex
    const uu = Math.min(u, W * 0.105, H * 0.17);
    sizes = [uu];
    put(D, () => [[0.27, 0.36], [0.74, 0.36], [0.27, 0.86], [0.74, 0.86]].forEach(([fx, fy], t) => V.paintVillage(g, W * fx, H * fy, uu, { tier: t, faction: (faction + t) % 6, annex })));
  } else if (sheet === 'relief') {
    // the three massifs, then the three firs and the three crowns, at the size of the closest view (`u`: px for one
    // hex radius of the piece's own scale); `detail: false` shows them as the map draws them without the living map
    const Rl = await import('/frontier/map/relief.mjs'), RD = detail ? (await import('/frontier/living/detail/relief.mjs').catch(() => null))?.RELIEF_DETAIL ?? null : null;
    const uu = Math.min(u, W * 0.14, H * 0.2);
    sizes = [uu];
    Rl.setReliefDetail?.(RD);
    try {
      [0, 1, 2].forEach(v => Rl.paintMountain(g, W * (0.18 + v * 0.32), H * 0.44, uu, { variant: v }));
      [0, 1, 2].forEach(v => Rl.paintTree(g, W * (0.1 + v * 0.14), H * 0.94, uu * 1.1, { kind: 'fir', variant: v }));
      [0, 1, 2].forEach(v => Rl.paintTree(g, W * (0.56 + v * 0.15), H * 0.94, uu * 1.1, { kind: 'leaf', variant: v }));
    } finally { Rl.setReliefDetail?.(globalThis.__wyllsLiving ? (await import('/frontier/living/detail/relief.mjs').catch(() => null))?.RELIEF_DETAIL ?? null : null); }
  } else if (sheet === 'figure') {
    // the viewer's own town with its character, three times at `u` px a world px (default 3): at the size of
    // 2026-10-10 on the ground it stood on then, by the standard's pole; at 0.72 of it as the living map stands a
    // figure (before the town at a front corner, below the field's sheaves, on its plinth, with its edge:
    // living/detail/figure.mjs); and at the living map's own size. A full field's sheaves are laid as the map lays
    // them (over what stands before them), so a figure that reaches them shows it.
    // The figure is the map's own painter's (people/onboard.mjs), so its sheet must have arrived: call it again a
    // moment later if a figure is missing (`figures` in the result says how many were drawn)
    const O = await import('/frontier/people/onboard.mjs'), F = await import('/frontier/living/detail/figure.mjs'), P = await import('/frontier/map/plates.mjs');
    // (three towns side by side: the size of 2026-10-10 as it stood then; the living map's; a smaller one for comparing)
    const res = u > 12 ? 3 : u, R = 44, U = R * P.HERO.scale * res;
    sizes = [res];
    let figures = 0;
    const Wk = await import('/frontier/map/villagework.mjs');
    const scene = (cx, cy, { share, ground, spot, asked = false, edge = null }) => {
      put(D, () => V.paintVillage(g, cx + P.HERO.at.x * res, cy + P.HERO.at.y * res, U, { tier, faction, annex }));
      // (a full field's sheaves, as the map lays them over what stands before them)
      Wk.paintSheaves(g, cx + P.HERO.at.x * res, cy + P.HERO.at.y * res, U, { tier, farm: !!annex?.[0], share: 1 });
      O.setCharacterShare(share);
      const usual = O.characterSpots(true, tier), Fl = 0.76 * 0.8;
      const fields = Wk.fieldSpots(tier, { farm: true }).map(([gx, gy, w]) => [P.HERO.at.x / R + gx * P.HERO.scale, P.HERO.at.y / R + gy * Fl * P.HERO.scale, w * P.HERO.scale]);
      const [sx, sy] = asked ? F.figurePlaces(usual, fields, O.characterBody(O.villageShare(true)), P.HERO.scale)[0] : usual[spot];
      O.setCharacterGround(ground); O.setCharacterEdge?.(edge);
      // (the wait view's painter draws the one figure this page has a sheet for: its unit is asked for through the standard's)
      const unit = O.characterUnit(share) * res, su = unit / O.waitCharacterUnit(1);
      const fx = cx + sx * R * res, fy = cy + sy * R * res;
      if (O.paintWaitCharacter(g, { x: fx, y: fy + unit * O.WAIT_LIFT, u: su, box: { h: su * 1.48 } }, { faction, level: 'still' })) figures++;
    };
    const had = globalThis.__wyllsLiving ? F.figureGround : null;
    const larger = 0.72, living = !!globalThis.__wyllsLiving, shareWas = O.characterShare?.() ?? 1;
    try {
      scene(W * 0.17, H * 0.5, { share: 1, ground: null, spot: 0 });
      scene(W * 0.5, H * 0.5, { share: larger, ground: F.figureGround, asked: true, edge: F.figureEdge });
      scene(W * 0.83, H * 0.5, { share: F.FIGURE.share, ground: F.figureGround, asked: true, edge: F.figureEdge });
    } finally { O.setCharacterGround(had); O.setCharacterShare(shareWas); O.setCharacterEdge?.(living ? F.figureEdge : null); }
    return { sheet, detail: !!D, sizes, figures, shares: [1, larger, F.FIGURE.share] };
  } else if (sheet === 'structures') {
    // the store, the watchtower, the palisade, the fort and the cart (map/structures.mjs: they are drawn with the
    // village's kit, so the buildings' detail reaches them): above with the detail, below as they were, at `u` px
    const S = await import('/frontier/map/structures.mjs'), uu = Math.min(u, W * 0.09, H * 0.2), all = await townDetail();
    sizes = [uu];
    const row = (y, d) => put(d, () => {
      S.paintVaultArt(g, W * 0.12, y, uu, { faction, own: true });
      S.paintTowerArt(g, W * 0.31, y, uu, { faction });
      S.paintPalisadeArt(g, W * 0.5, y, uu, { faction });
      S.paintFortArt(g, W * 0.69, y, uu, { faction });
      S.paintCartArt(g, W * 0.88, y, uu, { faction, load: null });
    });
    row(H * 0.42, all); row(H * 0.9, null);
  } else if (sheet === 'seals') {
    // another nation's seal in its own wax (living/seal.mjs), a column a nation — then one of no nation, then, for
    // comparison, the page's own red seal, which is the viewer's (fx/draw.mjs) —: large, whole and opened; and at
    // the sizes the board draws it at: on the road, its turn come with the ring of that turn half full, opened with
    // the ring of its wait — once on green ground, once on pale
    const S = await import('/frontier/living/seal.mjs'), X = await import('/frontier/fx/draw.mjs'), d = globalThis.devicePixelRatio || 1;
    g.fillStyle = '#d8c690'; g.fillRect(0, H * 0.78, W, H * 0.22);
    const cols = [0, 1, 2, 3, 4, 5, null, 'own'], cw = W / cols.length, big = Math.min(cw * 0.3, H * 0.13);
    sizes = [big];
    const seal = (f, x, y, r, o = {}) => (f === 'own' ? X.waxSeal(g, x, y, r, o) : S.paintSeal(g, x, y, r, { faction: f, px: d, ...o }));
    const ring = (f, x, y, r, share) => {
      const arc = (a0, a1) => { g.beginPath(); g.arc(x, y, r, a0, a1); g.stroke(); };
      g.save(); g.lineCap = 'round';
      g.strokeStyle = 'rgba(20,14,6,.42)'; g.lineWidth = 2 * d; g.setLineDash([3.5 * d, 3.5 * d]); arc(0, Math.PI * 2); g.setLineDash([]);
      g.strokeStyle = 'rgba(14,22,20,.6)'; g.lineWidth = 4.6 * d; arc(-Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * share);
      g.strokeStyle = f === 'own' ? '#ffd24d' : S.sealWax(f).mid; g.lineWidth = 2.6 * d; arc(-Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * share);
      g.restore();
    };
    cols.forEach((f, i) => {
      const x = cw * (i + 0.5);
      seal(f, x, H * 0.17, big); seal(f, x, H * 0.47, big, { split: 0.36 });
      for (const y of [H * 0.7, H * 0.89]) {
        seal(f, x - cw * 0.3, y, 10 * d);
        ring(f, x, y, 13.5 * d * 1.62, 0.5); seal(f, x, y, 13.5 * d);
        ring(f, x + cw * 0.3, y, 10.5 * d * 1.85, 0.7); seal(f, x + cw * 0.3, y, 10.5 * d, { split: 0.36 });
      }
    });
  } else if (sheet === 'nations') {
    // the six nations' ways of building (living/detail/styles.mjs): a column a nation, a row a tier (a hamlet, a
    // town, a city, a stronghold), each village with its own number `tier` (0: the village the kit draws without one)
    // (`nations` and `tiers`: which columns and rows — fewer of them, each village larger; `walls`: a hamlet's and a
    // town's ring in stone)
    const cw = W / nations.length, ch = H / tiers.length, uu = Math.min(u, cw / 3.3, ch / 2.86);
    sizes = [uu];
    put(D, () => { nations.forEach((f, i) => tiers.forEach((t, j) => V.paintVillage(g, cw * (i + 0.47), ch * (j + 0.64), uu, { tier: t, faction: f, look: tier, walls }))); });
  } else if (sheet === 'nation') {
    // one nation's villages, two to each half of the sheet's left side, so that one photograph at half the sheet's
    // size holds a pair: its town and its stronghold above, its hamlet and its city below. `faction`: the nation;
    // `tier`: the villages' own number
    const uu = Math.min(u, 300);
    sizes = [uu];
    put(D, () => {
      V.paintVillage(g, 380, 590, uu, { tier: 1, faction, look: tier, walls }); V.paintVillage(g, 1010, 610, uu, { tier: 3, faction, look: tier });
      V.paintVillage(g, 380, 1490, uu, { tier: 0, faction, look: tier, walls }); V.paintVillage(g, 1010, 1510, uu, { tier: 2, faction, look: tier });
    });
  } else if (sheet === 'castles') {
    // the keeps of a province (map/village.mjs paintFortress)
    // (a row a build — the keep's own number 0, 1, 2: living/detail/styles.mjs FORTS —, a column a holder: nobody,
    // the viewer's nation, two others. A keep is one building whoever holds it; `tiers`: which builds)
    const builds = tiers.filter(t => t >= 0 && t <= 2), holders = [null, 0, 2, 5], cw = W / holders.length, ch = H / builds.length, uu = Math.min(u, cw / 2.4, ch * 0.4);
    sizes = [uu];
    put(D, () => { builds.forEach((look, j) => holders.forEach((f, i) => V.paintFortress(g, cw * (i + 0.46), ch * (j + 0.68), uu, { faction: f, mine: f === 0, look }))); });
  } else if (sheet === 'flora') {
    // every picture of every kind of tree, bush and rock (living/detail/flora.mjs), a cell a kind and its variants side
    // by side, four cells a row, in the order of FLORA; the last cell holds the relief's own fir and crown for
    // comparing. `u`: px for one hex radius of a piece's own scale (the closest view's is about 180)
    const Fl = await import('/frontier/living/detail/flora.mjs'), Rl = await import('/frontier/map/relief.mjs'), RD = (await import('/frontier/living/detail/relief.mjs')).RELIEF_DETAIL;
    const cols = 4, rows = Math.ceil((Fl.FLORA.length + 1) / cols), cw = W / cols, ch = H / rows, uu = Math.min(u, (cw / Fl.FLORA_VARIANTS) * 0.98, ch * 0.9);
    sizes = [uu];
    const cell = (i) => [(i % cols) * cw, Math.floor(i / cols) * ch + ch * 0.92];
    Fl.FLORA.forEach((kind, i) => { const [x0, y0] = cell(i); for (let v = 0; v < Fl.FLORA_VARIANTS; v++) Fl.paintFlora(g, x0 + (v + 0.5) * (cw / Fl.FLORA_VARIANTS), y0, uu, { kind, variant: v }); });
    Rl.setReliefDetail?.(RD);
    try { const [x0, y0] = cell(Fl.FLORA.length); [0, 1].forEach(v => Rl.paintTree(g, x0 + (v + 0.5) * (cw / 4), y0, uu, { kind: 'fir', variant: v })); [0, 1].forEach(v => Rl.paintTree(g, x0 + (v + 2.5) * (cw / 4), y0, uu, { kind: 'leaf', variant: v })); }
    finally { Rl.setReliefDetail?.(globalThis.__wyllsLiving ? RD : null); }
    return { sheet, detail: true, sizes, kinds: [...Fl.FLORA] };
  } else if (sheet === 'woods') {
    // the stands of a wood (living/detail/flora.mjs STANDS), drawn as the map draws a wood — the map's own places for
    // the trees (map/relief.mjs woodOf), its floor, then the stand's floor and its trees — at `u` px a world px
    // (default 2.3: the view the page opens at, on a screen of ratio 2). Above: one long wood across which the
    // country runs through the whole order of the stands, the darkest at the left, the lightest at the right. In the
    // middle: a small wood of each stand, in that order. Below: the wood as the map draws it without the
    // kinds, and the small woods once more at half the size (a screen of ratio 1)
    const Fl = await import('/frontier/living/detail/flora.mjs'), Rl = await import('/frontier/map/relief.mjs'), M = await import('/map.mjs'), RD = (await import('/frontier/living/detail/relief.mjs')).RELIEF_DETAIL;
    const k0 = u > 12 ? 2.3 : u, R = M.RADIUS, FL = M.FLATTEN;
    sizes = [k0];
    const wood = (hexes, ox, oy, k, valueAt, kinds = true) => {
      const set = new Set(hexes.map(([q, r]) => `${q},${r}`)), nameAt = (q, r) => (set.has(`${q},${r}`) ? 'forest' : 'grassland');
      const tiles = hexes.map(([q, r]) => {
        const t = { q, r, x: R * Math.sqrt(3) * (q + r / 2), y: R * 1.5 * r * FL, name: 'forest', lv: 3, v: 1 + ((((q * 7 + r * 13) % 3) + 3) % 3) };
        const trees = Rl.woodOf(q, r, t.v);
        t.wood = kinds ? Fl.woodKinds(t, trees, { nameAt, valueAt }) : trees;
        return t;
      });
      g.save(); g.setTransform(k, 0, 0, k, ox, oy);
      g.lineWidth = 0.5; g.strokeStyle = 'rgba(34,52,26,.22)';
      for (const t of tiles) { g.beginPath(); M.hexPoints(t.x, t.y, 0).forEach(([px, py], j) => (j ? g.lineTo(px, py) : g.moveTo(px, py))); g.closePath(); g.stroke(); }
      for (const t of tiles) Rl.paintWoodFloor(g, t.x, t.y, R, t.wood);
      if (kinds) Fl.woodFloor?.(g, tiles);
      g.restore();
      const all = tiles.flatMap(t => t.wood.map(tr => ({ tr, x: ox + (t.x + tr.x * R) * k, y: oy + (t.y + tr.y * R) * k }))).sort((a, b) => a.y - b.y || a.x - b.x);
      for (const { tr, x, y } of all) { const uu = R * tr.s * k; if (tr.kind === 'fir' || tr.kind === 'leaf') Rl.paintTree(g, x, y, uu, { kind: tr.kind, variant: tr.variant }); else Fl.paintFlora(g, x, y, uu, { kind: tr.kind, variant: tr.variant }); }
      return tiles.reduce((n, t) => n + t.wood.length, 0);
    };
    const label = (text, x, y) => { g.font = '26px sans-serif'; g.textAlign = 'center'; g.fillStyle = 'rgba(24,36,18,.86)'; g.fillText(text, x, y); };
    Rl.setReliefDetail?.(RD);
    let trees = 0;
    if (tier === 9) {
      // (`tier: 9`: instead, one wide wood of the country itself — eleven hexes by six, at a place where the country
      // runs through most of its stands —, with the stands the game's own noise gives: how two stands meet, and
      // that the line between them is not the hexes')
      const cols = 11, rows = 6, at = (q0, r0) => { const out = []; for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) out.push([q0 + c - Math.floor(r / 2), r0 + r]); return out; };
      let best = null;
      for (let q0 = -60; q0 <= 60; q0 += 3) for (let r0 = -60; r0 <= 60; r0 += 3) {
        const names = new Set(at(q0, r0).map(([q, r]) => Fl.standAt(R * Math.sqrt(3) * (q + r / 2), R * 1.5 * r * FL).name));
        if (!best || names.size > best.n) best = { q0, r0, n: names.size };
      }
      const hexes = at(best.q0, best.r0), x0 = R * Math.sqrt(3) * (best.q0 + best.r0 / 2), y0 = R * 1.5 * best.r0 * FL;
      try { trees = wood(hexes, 120 - (x0 - R) * k0, H * 0.2 - y0 * k0, k0, undefined); } finally { Rl.setReliefDetail?.(globalThis.__wyllsLiving ? RD : null); }
      return { sheet, detail: true, sizes, at: [best.q0, best.r0], stands: best.n, trees };
    }
    try {
      // one long wood, two rows of hexes: the order of the stands from its left end to its right
      const cols = Math.max(4, Math.min(12, Math.floor((W - 160) / (R * Math.sqrt(3) * k0)) - 1)), long = [];
      for (let q = 0; q < cols; q++) { long.push([q, 0]); long.push([q, 1]); }
      const span = R * Math.sqrt(3) * (cols + 0.5);
      trees += wood(long, 80 + R * k0, H * 0.14, k0, (wx) => Math.max(0, Math.min(0.9999, (wx + R * 0.87) / span)));
      Fl.STANDS.forEach((s, i) => label(s.name, 80 + span * k0 * ((i + 0.5) / Fl.STANDS.length), H * 0.14 + R * 2.7 * FL * k0 + 34));
      // a small wood of each stand
      const three = [[0, 0], [1, 0], [0, 1]], cw = W / Fl.STANDS.length;
      Fl.STANDS.forEach((s, i) => { trees += wood(three, cw * i + cw * 0.5 - R * 0.87 * k0, H * 0.5, k0, () => (i + 0.5) / Fl.STANDS.length); label(s.name, cw * (i + 0.5), H * 0.5 + R * 2.7 * FL * k0 + 34); });
      // the wood without the kinds (the map's own fir and crown), and the small woods at half the size
      wood(three, cw * 0.5 - R * 0.87 * k0, H * 0.84, k0, null, false); label('the map\'s own', cw * 0.5, H * 0.84 + R * 2.7 * FL * k0 + 34);
      const sw = (W - cw) / Fl.STANDS.length;
      Fl.STANDS.forEach((s, i) => { wood(three, cw + sw * (i + 0.5) - R * 0.87 * k0 * 0.5, H * 0.86, k0 / 2, () => (i + 0.5) / Fl.STANDS.length); label(s.name, cw + sw * (i + 0.5), H * 0.86 + R * 2.7 * FL * k0 * 0.5 + 30); });
    } finally { Rl.setReliefDetail?.(globalThis.__wyllsLiving ? RD : null); }
    return { sheet, detail: true, sizes, stands: Fl.STANDS.map(s => s.name), trees };
  } else if (sheet === 'things') {
    // every picture of every kind of thing the land scatters, a row a kind, at `u` px a world px (default: the closest view's 4.4)
    const G = await import('/frontier/living/detail/ground.mjs'), res = u > 12 ? 4.4 : u;
    sizes = [res];
    g.lineCap = 'round'; g.lineJoin = 'round';
    G.KINDS.forEach((kind, k) => { for (let v = 0; v < G.VARIANTS; v++) { g.save(); g.translate(W * 0.04 + v * (W * 0.92 / G.VARIANTS) + 30, 70 + k * (H - 90) / G.KINDS.length + 40); g.scale(res, res); G.paintThing(g, kind, v, 0, 0); g.restore(); } });
  } else if (sheet === 'pair') {
    const uu = Math.min(u, W * 0.16);
    sizes = [uu];
    put(null, () => V.paintVillage(g, W * 0.25, H * 0.62, uu, { tier, faction, annex }));
    put(D, () => V.paintVillage(g, W * 0.75, H * 0.62, uu, { tier, faction, annex }));
  } else {
    // the sizes of the board at 1440 × 900 on a screen of ratio 2: the viewer's own town at the closest view (319),
    // at the view the page opens at (167), another village there (105) and at the far end of the tile view (60)
    sizes = [319, 167, 105, 60];
    put(D, () => {
      V.paintVillage(g, W * 0.27, H * 0.64, 319, { tier: 1, faction: 0, annex });
      V.paintVillage(g, W * 0.64, H * 0.3, 167, { tier: 1, faction: 0, annex });
      V.paintVillage(g, W * 0.86, H * 0.3, 105, { tier: 1, faction: 2 });
      V.paintVillage(g, W * 0.6, H * 0.66, 105, { tier: 0, faction: 3 });
      V.paintVillage(g, W * 0.76, H * 0.7, 167, { tier: 2, faction: 4 });
      V.paintVillage(g, W * 0.92, H * 0.7, 105, { tier: 3, faction: 5 });
      V.paintVillage(g, W * 0.52, H * 0.9, 60, { tier: 1, faction: 1 });
      V.paintVillage(g, W * 0.6, H * 0.9, 60, { tier: 0, faction: 4 });
    });
  }
  return { sheet, detail: !!D, sizes };
}
