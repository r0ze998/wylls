// Each nation's touch in a battle (WYL-16 roster, owner r0ze 2026-12-07 Q-W16R-2 a): the MATERIAL of its doctrine, never
// magic — Wylls has none (docs WYL16-ROSTER §4). At every contact a nation's line throws a little of its own material
// beside the shared sparks and dust (fx/battle.mjs), and on the blow that decides a battle its leader — the side's hero,
// Q-W16R-5 a — throws a burst of it.
//
//   0 Aster    stone     shards of stone and ochre dust
//   1 Borealis tide      spray (pale cyan droplets) and a drift of sea mist
//   2 Cinder   flame     embers and red-orange sparks (fire itself only where the record burned a camp, as before)
//   3 Dunmar   verdant   leaves
//   4 Ember    lumen     brass glints and ink
//   5 Fjordal  iron      white-hot iron sparks and dark iron chips
//
// Only the particle kinds and the pool the effects layer already has (fx/particles.mjs). How much: a medium amount per
// contact, more only on the deciding blow (Eternum's 12/24/48/96 tiers, WYL16-ROSTER §3; Hicks et al. 2018: juice "applied
// strategically as to not overwhelm"). Pure data and one function: what to emit, never when — fx/battle.mjs schedules it
// on the scene's clock, so a skip cuts it with the rest and reduced motion / effects off never reach it.

/** Per nation: the doctrine's material and the particles it throws per contact (counts at a contact of power 1). */
export const DOCTRINE_FX = Object.freeze([
  Object.freeze({ key: 'aster', material: 'stone', bursts: Object.freeze([
    Object.freeze({ kind: 'shard', n: 4, colors: Object.freeze(['#8a7a5c', '#a08a62', '#6b6253']), power: 0.8, up: 0.9, size: 0.8 }),
    Object.freeze({ kind: 'dust', n: 3, colors: Object.freeze(['#c9a36a', '#b58a4e', '#e0c08a']), power: 0.5, up: 0.5, size: 1 }),
  ]) }),
  Object.freeze({ key: 'borealis', material: 'tide', bursts: Object.freeze([
    Object.freeze({ kind: 'spark', n: 6, colors: Object.freeze(['#e8fbff', '#bfeaf4', '#8fd6e6']), power: 0.7, up: 1.1, size: 0.8 }),
    Object.freeze({ kind: 'mist', n: 1, colors: Object.freeze(['#eef9fb', '#d4eef4']), power: 0.4, up: 0, size: 0.5 }),
  ]) }),
  Object.freeze({ key: 'cinder', material: 'flame', bursts: Object.freeze([
    Object.freeze({ kind: 'ember', n: 6, colors: null, power: 1, up: 1, size: 1 }),
    Object.freeze({ kind: 'spark', n: 3, colors: Object.freeze(['#ff9a3c', '#e2553d', '#ffd27a']), power: 0.8, up: 1, size: 0.8 }),
  ]) }),
  Object.freeze({ key: 'dunmar', material: 'verdant', bursts: Object.freeze([
    Object.freeze({ kind: 'leaf', n: 5, colors: null, power: 0.8, up: 0.9, size: 0.8 }),
  ]) }),
  Object.freeze({ key: 'ember', material: 'lumen', bursts: Object.freeze([
    Object.freeze({ kind: 'coin', n: 3, colors: Object.freeze(['#f0d48a', '#c9a24a', '#ffe9ae']), power: 0.6, up: 0.7, size: 0.5 }),
    Object.freeze({ kind: 'ink', n: 2, colors: null, power: 0.5, up: 0, size: 0.8 }),
  ]) }),
  Object.freeze({ key: 'fjordal', material: 'iron', bursts: Object.freeze([
    Object.freeze({ kind: 'spark', n: 6, colors: Object.freeze(['#ffffff', '#ffd9a8', '#f19232']), power: 1.2, up: 1, size: 0.9 }),
    Object.freeze({ kind: 'shard', n: 2, colors: Object.freeze(['#5d6166', '#7c8187', '#45484c']), power: 0.9, up: 0.8, size: 0.6 }),
  ]) }),
]);

/** The deciding blow's hero burst: how many particles at most, in all (the top tier). */
export const HERO_BURST_MAX = 96;

/**
 * The emits of a nation's material at a contact: `[{kind, opts}]` for `fx.emit(kind, opts)`. `power` the contact's
 * (people/battle.mjs HIT_POWER), `scale` how much more (the hero's burst); `at` {x, y, z, s, dir, t, seed, tag}.
 * Nothing for a side that is not a nation (a camp). The total never passes HERO_BURST_MAX.
 */
export function doctrineBursts(faction, at, { power = 1, scale = 1 } = {}) {
  const d = DOCTRINE_FX[faction];
  if (!d || !at) return [];
  // (clouds — dust, mist, ink — grow little with the hero's scale: a cloud that hides the hero would undo the burst)
  const cloud = b => b.kind === 'dust' || b.kind === 'mist' || b.kind === 'ink';
  const want = d.bursts.map(b => Math.max(1, Math.round(b.n * power * (cloud(b) ? Math.min(scale, 1.5) : scale))));
  const total = want.reduce((a, n) => a + n, 0), k = total > HERO_BURST_MAX ? HERO_BURST_MAX / total : 1;
  return d.bursts.map((b, i) => ({ kind: b.kind, opts: {
    tag: at.tag ?? null, x: at.x, y: at.y, z: (at.z ?? 0) * (b.kind === 'mist' || b.kind === 'ink' ? 0 : 1), n: Math.max(1, Math.floor(want[i] * k)),
    seed: `${at.seed}|doc|${d.key}|${i}`, t: at.t, radius: (at.s ?? 40) * (scale > 1 ? 0.45 : 0.28), power: b.power * Math.min(1.6, power) * (scale > 1 ? 1.3 : 1),
    up: b.up, size: b.size * (scale > 1 ? 1.2 : 1), ...(b.kind === 'mist' || b.kind === 'ink' ? {} : { dir: at.dir ?? 0, spread: Math.PI * (scale > 1 ? 2 : 1.1) }),
    ...(b.colors ? { colors: [...b.colors] } : {}),
  } }));
}
