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
  { id: 'border', t0: 0, t1: 2 },
  { id: 'march', t0: 2, t1: 5.6 },
  { id: 'clash', t0: 5.6, t1: 7.6 },
  { id: 'fall', t0: 7.6, t1: 10.4 },
  { id: 'counter', t0: 10.4, t1: 13.8 },
  { id: 'retake', t0: 13.8, t1: 17.2 },
  { id: 'payoff', t0: 17.2, t1: 20 },
]);

/** The delivered film is the take itself. */
export const EDIT = Object.freeze(SHOTS.map(s => ({ id: s.id, start: s.t0, end: s.t1 })));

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
    const back = row * 78;
    const lat = (col - (cols - 1) / 2) * spread;
    out.push({ x: p.x - dx * back + px * lat, y: p.y - dy * back + py * lat, face: dx >= 0 ? 1 : -1 });
  }
  return out;
}

/**
 * The banner on the keep. It stays the defender's until the attackers have stepped onto the tile,
 * then the defender's again after the retake. `fall` and `rise` are 0..1 for the banner painter.
 */
export function bannerOf(t, attacker, defender) {
  const phase = (t0, t1) => easeOut((t - t0) / (t1 - t0));
  if (t < 7.7) return { nation: defender, fall: 0, rise: 1 };
  if (t < 8.5) return { nation: defender, fall: phase(7.7, 8.5), rise: 0 };
  if (t < 9.4) return { nation: attacker, fall: 0, rise: phase(8.5, 9.4) };
  if (t < 15.7) return { nation: attacker, fall: 0, rise: 1 };
  if (t < 16.5) return { nation: attacker, fall: phase(15.7, 16.5), rise: 0 };
  if (t < 17.4) return { nation: defender, fall: 0, rise: phase(16.5, 17.4) };
  return { nation: defender, fall: 0, rise: 1 };
}

/** 0 the defender still holds the castle land, 1 the attacker has swallowed it. The rise starts only once the army is standing on the tile. */
export function holdOf(t) {
  if (t < 7.8) return 0;
  if (t < 10.2) return easeInOut((t - 7.8) / 2.4);
  if (t < 15.8) return 1;
  if (t < 18.2) return 1 - easeInOut((t - 15.8) / 2.4);
  return 0;
}

/** How far the attacker's colour has spread, out from the castle tile and then back. */
export function spreadOf(t) {
  return holdOf(t);
}

/** A short shake while the two lines are actually hitting each other. None on the march or the colour change. */
function shakeAt(t) {
  const burst = (t0, t1) => {
    if (t < t0 || t > t1) return { x: 0, y: 0 };
    const k = Math.sin(Math.PI * (t - t0) / (t1 - t0));
    return { x: Math.sin(t * 46) * 8 * k, y: Math.cos(t * 37) * 5 * k };
  };
  const a = burst(5.6, 7.6), b = burst(13.8, 15.8);
  return { x: a.x + b.x, y: a.y + b.y };
}

const MARKED = { own: false, pennon: true, s: 112 };

/** Share of `path` for a body that steps from hex index `from` to `to`, one hex at a time. */
function marchShare(path, from, to, t0, t1, t) {
  const last = Math.max(1, (path?.length ?? 1) - 1);
  const a = Math.max(0, Math.min(last, from));
  const b = Math.max(0, Math.min(last, to));
  if (t <= t0) return a / last;
  if (t >= t1) return b / last;
  const steps = Math.max(1, Math.round(Math.abs(b - a)));
  const dir = b >= a ? 1 : -1;
  const f = ((t - t0) / (t1 - t0)) * steps;
  const step = Math.min(steps - 1, Math.floor(f));
  const local = f - step;
  const e = local < 0.62 ? easeInOut(local / 0.62) : 1;
  return (a + dir * (step + e)) / last;
}

function approachDir(path) {
  const last = path[path.length - 1];
  const prev = path[Math.max(0, path.length - 2)];
  let dx = last.x - prev.x, dy = last.y - prev.y;
  const len = Math.hypot(dx, dy) || 1;
  return { dx: dx / len, dy: dy / len, last, prev };
}

/** Two ranks on one hex, facing `face`. The gap is wide enough that the figures do not stand on each other. */
function rank(origin, dirx, diry, n, gap, face) {
  const px = -diry, py = dirx;
  const cols = 4;
  const out = [];
  for (let i = 0; i < n; i++) {
    const col = i % cols, row = Math.floor(i / cols);
    const lat = (col - (Math.min(n, cols) - 1) / 2) * gap;
    out.push({
      x: origin.x - dirx * row * gap * 1.7 + px * lat,
      y: origin.y - diry * row * gap * 1.7 + py * lat,
      face,
    });
  }
  return out;
}

function dress(spots, faction, t, { walking = false, lunge = 0, down = () => false, alpha = () => 1, face = null } = {}) {
  return spots.map((p, i) => {
    const fallen = down(i);
    return {
      ...p,
      ...MARKED,
      face: face ?? p.face,
      faction,
      kind: KINDS[i % KINDS.length],
      walking: walking && !fallen,
      lunge: fallen ? 0 : lunge,
      alpha: alpha(i),
      down: fallen,
      phase: i * 0.17,
    };
  });
}

function attackers(t, world) {
  const path = world.path?.length ? world.path : [world.home, world.castle];
  const { dx, dy } = approachDir(path);
  const last = path.length - 1;
  const start = Math.max(0, last - 5);
  const beside = Math.max(0, last - 2);
  const onto = last - 0.85;
  let share = marchShare(path, start, beside, 2, 5.6, t);
  let walking = t >= 2 && t < 5.6;
  let lunge = 0;
  if (t >= 5.6 && t < 7.6) { share = marchShare(path, beside, beside, 0, 1, 1); lunge = 0.75; }
  else if (t >= 7.6 && t < 8.6) { share = marchShare(path, beside, onto, 7.6, 8.6, t); walking = true; }
  else if (t >= 8.6 && t < 15.6) share = marchShare(path, onto, onto, 0, 1, 1);
  else if (t >= 15.6) { share = marchShare(path, onto, start, 15.6, 18.2, t); walking = t < 18.2; }
  const at = along(path, share);
  const face = dx >= 0 ? 1 : -1;
  const body = rank(at, dx, dy, 8, 160, t >= 15.6 ? -face : face);
  const clash = t >= 5.6 && t < 7.6;
  return dress(body, world.attacker, t, {
    walking, lunge: clash ? lunge : 0,
    down: i => t >= 15.8 && i % 4 === 0,
    alpha: i => (t >= 15.8 && i % 4 === 0 ? 0.55 : 1),
  });
}

function defenders(t, world) {
  const path = world.path?.length ? world.path : [world.home, world.castle];
  const { dx, dy, last } = approachDir(path);
  const face = dx >= 0 ? -1 : 1;
  const origin = { x: last.x - dx * 108, y: last.y - dy * 108 };
  const spots = rank(origin, dx, dy, 6, 160, face);
  const relief = world.relief?.length ? world.relief : [last, last];
  const rout = t >= 7.0 && t < 9.2 ? easeInOut((t - 7.0) / 2.2) : (t >= 9.2 ? 1 : 0);
  return dress(spots, world.defender, t, {
    walking: rout > 0 && rout < 1,
    lunge: t >= 5.6 && t < 7.0 ? 0.7 : 0,
    face,
    down: i => t >= 6.6 && i % 2 === 0,
    alpha: i => (t >= 6.6 && i % 2 === 0 ? Math.max(0.4, 1 - Math.max(0, t - 6.6) / 1.4) : 1),
  }).map((p, i) => {
    if (i % 2 === 0 || rout <= 0) return p;
    const away = along(relief, Math.min(0.55, rout * 0.55));
    return { ...p, x: lerp(p.x, away.x, rout), y: lerp(p.y, away.y, rout), face: dx >= 0 ? 1 : -1, walking: rout < 1 };
  });
}

function reliefArmy(t, world) {
  const path = world.relief?.length ? world.relief : [world.castle, world.castle];
  const last = path.length - 1;
  const beside = Math.max(0, last - 2);
  const onto = Math.max(0, last - 0.85);
  let share = 0;
  let walking = false;
  if (t >= 10.4 && t < 13.8) { share = marchShare(path, 0, beside, 10.4, 13.8, t); walking = true; }
  else if (t >= 13.8 && t < 15.6) share = marchShare(path, beside, beside, 0, 1, 1);
  else if (t >= 15.6 && t < 16.6) { share = marchShare(path, beside, onto, 15.6, 16.6, t); walking = true; }
  else if (t >= 16.6) share = marchShare(path, onto, onto, 0, 1, 1);
  const clash = t >= 13.8 && t < 15.6;
  const at = along(path, share);
  const { dx, dy } = approachDir(world.path?.length ? world.path : [world.castle, world.castle]);
  const face = dx >= 0 ? -1 : 1;
  return dress(rank(at, -dx, -dy, 8, 160, face), world.defender, t, { walking, lunge: clash ? 0.75 : 0 });
}

function arrows(from, to, t, t0, t1, faction) {
  if (t < t0 || t > t1 || !from?.length) return [];
  const u = ((t - t0) * 1.35) % 1;
  return from.filter((_, i) => i % 2 === 1).slice(0, 4).map((a, i) => ({
    x0: a.x, y0: a.y - 70, x1: to.x + (i - 1.5) * 22, y1: to.y - 36, u, faction,
  }));
}

function camera(t, world) {
  const path = world.path?.length ? world.path : [world.home, world.castle];
  const last = path.length - 1;
  const start = path[Math.max(0, last - 5)];
  const castle = path[last];
  // Hold on the ground the march crosses. One pull outward, after the retake, and nothing before it.
  const hold = mix(start, castle, 0.62);
  const wide = world.overview ?? { x: hold.x, y: hold.y, zoom: 0.5 };
  const pull = t < 17.2 ? 0 : easeInOut((t - 17.2) / 2.8);
  const at = mix(hold, wide, pull * 0.35);
  const sh = shakeAt(t);
  return { x: at.x + sh.x, y: at.y + sh.y, zoom: lerp(1.05, Math.min(0.58, wide.zoom + 0.06), pull) };
}

/**
 * One frame of the castle storm.
 * `world` = { home, castle, path, relief, attacker, defender, buildings }.
 * Points are world pixels. `buildings` is `{x, y, kind, level}[]`.
 */
export function frameAt(t, world) {
  const time = Math.max(0, Math.min(DURATION, Number(t) || 0));
  const red = attackers(time, world);
  const hold = defenders(time, world);
  const purple = reliefArmy(time, world);
  const banner = { ...bannerOf(time, world.attacker, world.defender), x: world.castle.x, y: world.castle.y, mine: false };
  const meet = world.path?.length > 1 ? world.path[world.path.length - 2] : world.castle;
  const clash = (time >= 5.6 && time < 7.6) || (time >= 13.8 && time < 15.8);
  const shots = [
    ...arrows(red, world.castle, time, 5.7, 7.5, world.attacker),
    ...arrows(purple, world.castle, time, 13.9, 15.7, world.defender),
  ];
  return {
    t: time,
    shot: shotAt(time).id,
    cam: camera(time, world),
    tokens: [...red, ...hold, ...purple],
    banner,
    hold: holdOf(time),
    spread: spreadOf(time),
    wave: holdOf(time),
    buildings: world.buildings ?? [],
    shots,
    meet,
    clash,
    dust: clash,
    fire: false,
    shake: clash,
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
