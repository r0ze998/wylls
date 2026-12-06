// Castle-storm trailer script. Pure: no DOM, no map, no clock. The browser director
// (director.mjs) resolves the live world's village and flag castle into world points
// and asks frameAt() each frame. The same inputs always return the same frame, so a
// capture of ?trailer=1&director=castle-storm can be cut on these timestamps.
//
// The pictures themselves are the game's painters (units, tile buildings, banners)
// on the live map. This file only decides where they stand and where the camera looks.

export const SCRIPT_ID = 'castle-storm';

/** Seconds of the master take, from roll() to the last frame. */
export const DURATION = 48;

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
  { id: 'establish', t0: 0, t1: 5 },
  { id: 'village', t0: 5, t1: 11 },
  { id: 'march', t0: 11, t1: 20 },
  { id: 'siege', t0: 20, t1: 28 },
  { id: 'counter', t0: 28, t1: 36 },
  { id: 'retake', t0: 36, t1: 44 },
  { id: 'hold', t0: 44, t1: 48 },
]);

/**
 * The cut, action first: the siege and the marches, then a short look at the
 * buildings and the valley. Length is the sum of (end − start), kept between
 * 30 and 60 seconds. Times are seconds on the master take.
 */
export const EDIT = Object.freeze([
  { id: 'siege', start: 20, end: 28 },
  { id: 'march', start: 11.5, end: 20 },
  { id: 'counter', start: 28, end: 36 },
  { id: 'retake', start: 36, end: 42 },
  { id: 'village', start: 6, end: 11 },
  { id: 'establish', start: 1, end: 5 },
  { id: 'hold', start: 44, end: 48 },
]);

const KINDS = Object.freeze(['spearman', 'archer', 'horseman', 'knight', 'pikeman', 'crossbowman']);

const clamp01 = x => Math.max(0, Math.min(1, x));
const lerp = (a, b, t) => a + (b - a) * t;
const smooth = k => { const x = clamp01(k); return x * x * (3 - 2 * x); };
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

/** A column of `n` figures around a point on `path`, spaced so they read as a body of troops. */
function column(path, share, n, spread = 26) {
  const p = along(path, share);
  const ahead = along(path, Math.min(1, share + 0.03));
  let dx = ahead.x - p.x, dy = ahead.y - p.y;
  const len = Math.hypot(dx, dy) || 1;
  dx /= len; dy /= len;
  const px = -dy, py = dx;
  const out = [];
  for (let i = 0; i < n; i++) {
    const back = Math.floor(i / 2) * 30;
    const lat = (i % 2 === 0 ? -1 : 1) * spread * (1 + Math.floor(i / 2) * 0.15);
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
    return lerp(from, to, smooth((t - t0) / (t1 - t0)));
  };
  if (t < 24) return { nation: defender, fall: 0, rise: 1 };
  if (t < 25.4) return { nation: defender, fall: phase(24, 25.4, 0, 1), rise: 0 };
  if (t < 26.8) return { nation: attacker, fall: 0, rise: phase(25.4, 26.8, 0, 1) };
  if (t < 38) return { nation: attacker, fall: 0, rise: 1 };
  if (t < 39.3) return { nation: attacker, fall: phase(38, 39.3, 0, 1), rise: 0 };
  if (t < 40.7) return { nation: defender, fall: 0, rise: phase(39.3, 40.7, 0, 1) };
  return { nation: defender, fall: 0, rise: 1 };
}

function attackers(t, world) {
  const n = 5;
  let share = 0, walking = false, lunge = 0, alpha = 1;
  if (t < 11) { share = 0; walking = t > 8; }
  else if (t < 20) { share = smooth((t - 11) / 9) * 0.92; walking = true; }
  else if (t < 36) { share = 0.92; walking = false; lunge = t < 27 ? 0.35 + 0.25 * Math.sin(t * 9) : 0.1; }
  else if (t < 43) { share = 0.92 * (1 - smooth((t - 36) / 7)); walking = true; lunge = 0; alpha = 1 - smooth((t - 40) / 3) * 0.35; }
  else { share = 0; walking = false; alpha = 0.7; }
  return column(world.path, share, n, 28).map((p, i) => ({
    ...p, faction: world.attacker, kind: KINDS[i % KINDS.length], walking, lunge, alpha, own: true, pennon: share > 0.04, phase: i * 0.17,
  }));
}

function defenders(t, world) {
  const n = 4;
  const parked = column([world.castle, world.castle], 0, n, 22).map((p, i) => ({
    ...p,
    x: world.castle.x + (i - (n - 1) / 2) * 24,
    y: world.castle.y + (i % 2 === 0 ? 18 : -14),
    face: -1,
  }));
  return parked.map((p, i) => ({
    ...p, faction: world.defender, kind: KINDS[(i + 2) % KINDS.length], walking: t > 22 && t < 27, lunge: t > 22 && t < 27 ? 0.28 : 0,
    alpha: t > 24 && t < 38 ? 0.45 : 1, own: false, pennon: true, phase: 0.4 + i * 0.13,
  }));
}

function relief(t, world) {
  if (t < 28 || t > 44) return [];
  const share = t < 35 ? smooth((t - 28) / 7) : 1;
  const fighting = t >= 35 && t < 41;
  return column(world.relief, share, 4, 26).map((p, i) => ({
    ...p, faction: world.defender, kind: KINDS[(i + 3) % KINDS.length], walking: share < 0.98, lunge: fighting ? 0.32 : 0,
    alpha: 1, own: false, pennon: true, phase: i * 0.2,
  }));
}

function camera(t, world, attackLead) {
  const mid = mix(world.home, world.castle, 0.42);
  const shot = shotAt(t);
  const u = smooth((t - shot.t0) / Math.max(0.001, shot.t1 - shot.t0));
  if (shot.id === 'establish') return { x: lerp(mid.x, mix(mid, world.home, 0.35).x, u), y: lerp(mid.y, mix(mid, world.home, 0.35).y, u), zoom: lerp(0.38, 0.52, u) };
  if (shot.id === 'village') return { ...mix(mix(mid, world.home, 0.7), world.home, u), zoom: lerp(0.95, 1.28, u) };
  if (shot.id === 'march') {
    const look = mix(attackLead, along(world.path, Math.min(0.92, (smooth((t - 11) / 9) * 0.92) + 0.08)), 0.35);
    return { ...look, zoom: lerp(1.18, 1.32, u) };
  }
  if (shot.id === 'siege') return { ...mix(attackLead, world.castle, 0.55 + 0.45 * u), zoom: lerp(1.28, 1.55, u) };
  if (shot.id === 'counter') return { ...mix(along(world.relief, u * 0.85), world.castle, 0.45), zoom: lerp(1.22, 1.4, u) };
  if (shot.id === 'retake') return { ...world.castle, zoom: lerp(1.5, 1.22, u) };
  return { ...mix(world.castle, mid, u), zoom: lerp(0.85, 0.46, u) };
}

/**
 * One frame of the castle storm.
 * `world` = { home, castle, path, relief, attacker, defender, buildings }.
 * Points are world pixels. `buildings` is `{x, y, kind, level}[]`.
 */
export function frameAt(t, world) {
  const time = Math.max(0, Math.min(DURATION, Number(t) || 0));
  const attack = attackers(time, world);
  const lead = attack[0] ?? world.home;
  const banner = { ...bannerOf(time, world.attacker, world.defender), x: world.castle.x, y: world.castle.y, mine: false };
  banner.mine = banner.nation === world.attacker && banner.fall < 0.5 && banner.rise > 0.4;
  return {
    t: time,
    shot: shotAt(time).id,
    cam: camera(time, world, lead),
    tokens: [...attack, ...defenders(time, world), ...relief(time, world)],
    banner,
    buildings: world.buildings ?? [],
    dust: time >= 22 && time < 27 || time >= 36.5 && time < 41,
    shake: (time >= 24 && time < 25.6) || (time >= 38 && time < 39.5),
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
