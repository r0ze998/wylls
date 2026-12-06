// Castle-storm trailer script. Pure: no DOM, no map, no clock. The browser director
// (director.mjs) resolves the live world's village and flag castle into world points
// and asks frameAt() each frame. The same inputs always return the same frame, so a
// capture of ?trailer=1&director=castle-storm can be cut on these timestamps.
//
// The pictures themselves are the game's painters (units, tile buildings, banners)
// on the live map. This file only decides where they stand and where the camera looks.

export const SCRIPT_ID = 'castle-storm';

/** Seconds of the master take. Short on purpose: a film for X, not a slow recording. */
export const DURATION = 20;

/** Frames per second of a stepped capture. The file is exactly DURATION seconds. */
export const FPS = 60;

/** How many frames a stepped capture writes: FPS × DURATION, so the file is exactly DURATION seconds. */
export function frameCount(fps = FPS) {
  const n = Math.round(DURATION * fps);
  return n > 0 ? n : 1;
}

/** Script time of frame `i` (0 .. frameCount−1). The last frame is one step before DURATION. */
export function frameTime(i, fps = FPS) {
  const n = frameCount(fps);
  const k = Math.max(0, Math.min(n - 1, i | 0));
  return k / fps;
}

/**
 * Master-take shots, in play order. `t0`/`t1` are seconds from roll.
 * The camera eases inside each shot; the cut list below drops the slow open.
 */
export const SHOTS = Object.freeze([
  { id: 'fall', t0: 0, t1: 2.2 },
  { id: 'swallow', t0: 2.2, t1: 7.4 },
  { id: 'counter', t0: 7.4, t1: 12 },
  { id: 'retake', t0: 12, t1: 16.6 },
  { id: 'payoff', t0: 16.6, t1: 20 },
]);

/** The delivered film is the take itself: open on the flip, end on the retake. */
export const EDIT = Object.freeze([
  { id: 'fall', start: 0, end: 2.2 },
  { id: 'swallow', start: 2.2, end: 7.4 },
  { id: 'counter', start: 7.4, end: 12 },
  { id: 'retake', start: 12, end: 16.6 },
  { id: 'payoff', start: 16.6, end: 20 },
]);

const KINDS = Object.freeze(['spearman', 'archer', 'horseman', 'knight', 'pikeman', 'crossbowman']);

const clamp01 = x => Math.max(0, Math.min(1, x));
const lerp = (a, b, t) => a + (b - a) * t;
const smooth = k => { const x = clamp01(k); return x * x * (3 - 2 * x); };
/** A push that arrives and settles, rather than drifting at one speed. */
const easeOut = k => 1 - Math.pow(1 - clamp01(k), 4);
/** Slow off the mark, fast through the middle, settle at the end. */
const easeInOut = k => { const x = clamp01(k); return x < 0.5 ? 8 * x * x * x * x : 1 - Math.pow(-2 * x + 2, 4) / 2; };
const mix = (p, q, t) => ({ x: lerp(p.x, q.x, t), y: lerp(p.y, q.y, t) });

/** True when the address asks for the director. Absent: the page is the normal demo. */
export function wantsDirector(search = '') {
  const q = new URLSearchParams(String(search).replace(/^\?/, ''));
  return q.has('trailer') || q.has('director');
}

/** Which named script the address asks for. Anything else is the castle storm. */
export function scriptId(search = '') {
  const id = new URLSearchParams(String(search).replace(/^\?/, '')).get('director');
  return !id || id === '1' || id === SCRIPT_ID ? SCRIPT_ID : id;
}

export function shotAt(t) {
  const x = Math.max(0, Math.min(DURATION, t));
  return SHOTS.find(s => x >= s.t0 && x < s.t1) ?? SHOTS[SHOTS.length - 1];
}

/** Seconds of the cut list. */
export function editDuration(edit = EDIT) {
  return edit.reduce((n, c) => n + Math.max(0, c.end - c.start), 0);
}

function along(path, share) {
  if (!path?.length) return { x: 0, y: 0 };
  if (path.length === 1) return { x: path[0].x, y: path[0].y };
  const s = clamp01(share) * (path.length - 1);
  const i = Math.min(path.length - 2, Math.floor(s));
  const u = s - i;
  return mix(path[i], path[i + 1], u);
}

/** A body of troops: files of four, so a dozen figures read as an army rather than a handful of tokens. */
function column(path, share, n, spread = 34) {
  const p = along(path, share);
  const ahead = along(path, Math.min(1, share + 0.04));
  let dx = ahead.x - p.x, dy = ahead.y - p.y;
  const len = Math.hypot(dx, dy) || 1;
  dx /= len; dy /= len;
  const px = -dy, py = dx;
  const out = [];
  const cols = 4;
  for (let i = 0; i < n; i++) {
    const row = Math.floor(i / cols), col = i % cols;
    const back = row * 38;
    const lat = (col - (cols - 1) / 2) * spread;
    out.push({ x: p.x - dx * back + px * lat, y: p.y - dy * back + py * lat, face: dx >= 0 ? 1 : -1 });
  }
  return out;
}

/**
 * The banner on the castle. `fall` and `rise` are 0..1 for the game's banner painter.
 * The attacker takes it, then the defenders take it back.
 */
export function bannerOf(t, attacker, defender) {
  const phase = (t0, t1, from, to) => {
    if (t < t0) return from;
    if (t >= t1) return to;
    return lerp(from, to, easeOut((t - t0) / (t1 - t0)));
  };
  // Already falling as the film opens, so the first two seconds are the castle changing hands.
  if (t < 0.7) return { nation: defender, fall: phase(0, 0.7, 0.2, 1), rise: 0 };
  if (t < 1.8) return { nation: attacker, fall: 0, rise: phase(0.7, 1.8, 0, 1) };
  if (t < 12.4) return { nation: attacker, fall: 0, rise: 1 };
  if (t < 13.3) return { nation: attacker, fall: phase(12.4, 13.3, 0, 1), rise: 0 };
  if (t < 14.6) return { nation: defender, fall: 0, rise: phase(13.3, 14.6, 0, 1) };
  return { nation: defender, fall: 0, rise: 1 };
}

/** 0 the defender still holds the castle land, 1 the attacker has swallowed it. */
export function holdOf(t) {
  if (t < 2) return 0.2 + 0.8 * easeOut(t / 2);
  if (t < 11.6) return 1;
  if (t < 15.6) return 1 - easeOut((t - 11.6) / 4);
  return 0;
}

/** How far the attacker's colour has spread past the castle, then how far it has been pushed back. */
export function spreadOf(t) {
  if (t < 2) return 0.15 * easeOut(t / 2);
  if (t < 7.2) return 0.15 + 0.85 * easeInOut((t - 2) / 5.2);
  if (t < 11.6) return 1;
  if (t < 16.2) return 1 - easeOut((t - 11.6) / 4.6);
  return 0;
}

function kick(t) {
  const burst = at => {
    const d = t - at;
    if (d < 0 || d > 0.35) return { x: 0, y: 0 };
    const a = (1 - d / 0.35) * Math.sin(d * 95);
    return { x: a * 16, y: a * 9 };
  };
  const a = burst(0.35), b = burst(12.7);
  return { x: a.x + b.x, y: a.y + b.y };
}

const PLAIN = { own: false, pennon: false };

function attackers(t, world) {
  const n = 18;
  // The film opens with the army already on the castle. It is thrown back as the land returns.
  let share = 0.9, walking = false, lunge = 0.5;
  if (t < 7.4) { share = 0.88 + 0.06 * easeOut(t / 7.4); walking = t < 2.2; lunge = 0.35 + 0.4 * Math.sin(t * 16); }
  else if (t < 16) { share = 0.94 * (1 - easeInOut((t - 7.4) / 8.6)); walking = true; lunge = t < 15 ? 0.2 : 0; }
  else { share = 0.12; walking = false; lunge = 0; }
  return column(world.path, share, n, 30).map((p, i) => {
    const down = t > 12.6 && i % 3 === 0;
    return { ...p, ...PLAIN, faction: world.attacker, kind: KINDS[i % KINDS.length], walking: walking && !down, lunge: down ? 0 : lunge, alpha: down ? 0.25 : 1, down, phase: i * 0.11 };
  });
}

function defenders(t, world) {
  const n = 8;
  return column([world.castle, world.castle], 0, n, 28).map((p, i) => {
    const down = t < 11.5 && i % 2 === 0;
    return { ...p, ...PLAIN, faction: world.defender, kind: KINDS[(i + 1) % KINDS.length], face: -1, walking: t < 2, lunge: t < 2 && !down ? 0.3 : 0, alpha: down ? 0.22 : (t < 14 ? 0.7 : 1), down, phase: i * 0.17 };
  });
}

function relief(t, world) {
  if (t < 6.8) return [];
  const share = t < 13.2 ? easeInOut((t - 6.8) / 6.4) : 1;
  const fighting = t >= 12 && t < 16;
  return column(world.relief, share, 16, 30).map((p, i) => ({
    ...p, ...PLAIN, faction: world.defender, kind: KINDS[(i + 2) % KINDS.length], walking: share < 0.98, lunge: fighting ? 0.45 : 0, alpha: 1, phase: i * 0.09,
  }));
}

function camera(t, world) {
  const wide = world.overview ?? { x: (world.home.x + world.castle.x) / 2, y: (world.home.y + world.castle.y) / 2, zoom: 0.42 };
  const pair = mix(world.home, world.castle, 0.55);
  const shot = shotAt(t);
  const u = (t - shot.t0) / Math.max(0.001, shot.t1 - shot.t0);
  const kickAt = kick(t);
  let cam;
  if (shot.id === 'fall') cam = { ...world.castle, zoom: lerp(0.95, 1.2, easeOut(u)) };
  else if (shot.id === 'swallow') cam = { ...mix(world.castle, pair, easeOut(u)), zoom: lerp(1.15, 0.62, easeOut(u)) };
  else if (shot.id === 'counter') cam = { ...mix(along(world.relief, easeOut(u) * 0.85), world.castle, 0.4), zoom: lerp(0.7, 0.78, easeOut(u)) };
  else if (shot.id === 'retake') cam = { ...world.castle, zoom: lerp(0.8, 1.18, easeOut(Math.min(1, u * 1.5))) };
  else cam = { ...mix(world.castle, wide, easeOut(u)), zoom: lerp(0.9, wide.zoom, easeOut(u)) };
  return { x: cam.x + kickAt.x, y: cam.y + kickAt.y, zoom: cam.zoom };
}

/**
 * One frame of the castle storm.
 * `world` = { home, castle, path, relief, attacker, defender, buildings }.
 * Points are world pixels. `buildings` is `{x, y, kind, level}[]`.
 */
export function frameAt(t, world) {
  const time = Math.max(0, Math.min(DURATION, Number(t) || 0));
  const banner = { ...bannerOf(time, world.attacker, world.defender), x: world.castle.x, y: world.castle.y, mine: false };
  return {
    t: time,
    shot: shotAt(time).id,
    cam: camera(time, world),
    tokens: [...attackers(time, world), ...defenders(time, world), ...relief(time, world)],
    banner,
    hold: holdOf(time),
    spread: spreadOf(time),
    buildings: world.buildings ?? [],
    dust: time < 2.4 || (time >= 12.2 && time < 15.2),
    fire: holdOf(time) > 0.65 && time < 12.2,
    shake: time < 1.1 || (time >= 12.4 && time < 13.6),
  };
}

/** Axial hexes from `a` to `b` (`{q, r}`), inclusive. Cube lerp, so the line stays on the grid. */
export function hexLine(a, b) {
  const ax = a.q, az = a.r, ay = -ax - az;
  const bx = b.q, bz = b.r, by = -bx - bz;
  const n = Math.max(Math.abs(ax - bx), Math.abs(ay - by), Math.abs(az - bz));
  const out = [];
  for (let i = 0; i <= n; i++) {
    const t = n ? i / n : 0;
    let x = lerp(ax, bx, t), y = lerp(ay, by, t), z = lerp(az, bz, t);
    let rx = Math.round(x), ry = Math.round(y), rz = Math.round(z);
    const dx = Math.abs(rx - x), dy = Math.abs(ry - y), dz = Math.abs(rz - z);
    if (dx > dy && dx > dz) rx = -ry - rz;
    else if (dy > dz) ry = -rx - rz;
    else rz = -rx - ry;
    const q = rx, r = rz;
    const prev = out[out.length - 1];
    if (!prev || prev.q !== q || prev.r !== r) out.push({ q, r });
  }
  return out;
}
