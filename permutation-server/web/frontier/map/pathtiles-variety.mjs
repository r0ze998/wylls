// Win-path tile VARIATIONS (tile-paths; r0ze 2026-12-08 18:30 「経済とか外交などのそれぞれの勝利条件に紐づくようなものも
// ほしい」「バリエーション」): big path-coloured props that stand on the tiles round a nation's castle, its great-work site or
// the unexplored marker, more of them and more kinds as that nation goes along the path. Art: art/paths/<size>/v_*.webp
// (docs/frontier/art/paths/_src/variety3d.py, the path art's own Blender pipeline). Catalogue: map/pathtiles.mjs PATH_ART.
//
// VISUAL ONLY and pure: everything comes from the goal record the page already has (`g`, the demo's /h/goal record);
// nothing reads or writes a rule, a number or the world. The demo's feed (demo/src/pathtiles-hud.mjs) puts the list in
// its own layer ('variety') next to the default path art; `?pathvariety=off` leaves it out (`?pathtiles=off` drops both).
//
//   path         anchor                      stage (what the record already says)              looks, in unlock order (VARIETY_LOOKS)
//   science      the nation's flag castle    techs it knows, 1–3 (science.known[n])           observatory, academy, lab, great telescope,
//                                                                                              crystal site, orrery
//   economy      its great-work site         the work's stage 1–4 (workStage: share / done)    farmland, market, guild hall, mine, bank,
//                                                                                              harbour (coast tiles only), caravanserai
//   exploration  the unexplored marker       held; ⅓ / ⅔ / all of holdBells held (1–4)         outpost, explorer camp, ruins, map stone,
//                                                                                              lighthouse (coast tiles only —
//                                                                                              tile-variety-6), beacon tower, landmark
//   diplomacy    the nation's flag castle    favour or aid · chosen by the council · a streak   embassy, treaty stone, council grounds,
//                                            or a truce it mediated (1–3)                      festival grounds, monument
//                a truce                     (both castles / the midpoint)                     the partner nation's embassy flags at each
//                                                                                              castle; a friendship gate at the midpoint
//   conquest     a captured castle           just taken                                        siege camp, war-banner field, scorched field
//                                            held long (progress longAt passed)                scorched field, ruined walls, stone fort
//                                            a revealed arrival not resolved                   siege camp
//                the captor's own castle     castles it has captured (1–4)                     watchtower, war banners, fort, victory monument
//
// At stage s of a path with M stages and L looks: ⌈s·L/M⌉ looks are unlocked and ⌈s·6/M⌉ tiles (≤ 6, less where a list
// caps it) are filled. Each tile shows a different unlocked look, newest first (the moment a stage is reached a new kind
// of building stands); tiles beyond the unlocked looks pick one by the tile's hash. A look a tile does not allow (the
// harbour off the coast) passes to the next. Tiles: ring 1 then ring 2 round the anchor, each ring in the order of the
// tile's hash — never a tile that already has big path art, a castle, a work site or the marker, nor water / mountain
// (`buildable`); the painter never draws path art on a village's tile. (expansion 2026-12-08 20:15, r0ze 19:59
// 「てかタイル、上のデザイン、演出。増やしていこう」: ≥ 6 kinds per path; first version 18:30 had 3–4.)
//
// No animation here: tile-fx owns effects. VARIETY_FX / varietyFxAnchors(list) name, for each building, the effect it
// could carry (glow, smoke, fire, water, flags, sparkle) at its tile — a list tile-fx may read (pathTilesNow() has them all).
//
// Seed: tile-art's shared contract tileHash(q, r, salt) (inbox 2026-12-08-1850-tile-art-shared-seed.md), world tile
// coordinates, own copy (no shared file). This file's salts: 300..399 (tile-art 1..5, tile-props 100..199, edges 200..219).
import { DIRECTIONS, locate, tileHex } from '../fgeo.mjs';
import { PATH_ART, workStage } from './pathtiles.mjs';

const NATIONS = 6;
const isNation = n => Number.isInteger(n) && n >= 0 && n < NATIONS;
const keyOf = (p, q, tile) => `${p},${q},${tile}`;

/** tile-art's shared per-tile hash (the contract, copied): 32-bit, no state. */
export function tileHash(q, r, salt) {
  let h = Math.imul(q | 0, 0x9E3779B1) ^ Math.imul(r | 0, 0x85EBCA77) ^ Math.imul(salt | 0, 0xC2B2AE3D);
  h ^= h >>> 15; h = Math.imul(h, 0x2C1B3C6D); h ^= h >>> 12; h = Math.imul(h, 0x297A2D39); h ^= h >>> 15;
  return h >>> 0;
}

/** The looks of each path in unlock order (art ids in PATH_ART). Conquest's list names every conquest look (the anchors
 *  use their own lists below). */
export const VARIETY_LOOKS = Object.freeze({
  science: Object.freeze(['v_sci_observatory', 'v_sci_academy', 'v_sci_lab', 'v_sci_telescope', 'v_sci_crystal', 'v_sci_orrery']),
  economy: Object.freeze(['v_eco_farm', 'v_eco_market', 'v_eco_guild', 'v_eco_mine', 'v_eco_bank', 'v_eco_harbour', 'v_eco_caravanserai']),
  exploration: Object.freeze(['v_exp_outpost', 'v_exp_camp', 'v_exp_ruins', 'v_exp_mapstone', 'v_exp_lighthouse', 'v_exp_beacon', 'v_exp_landmark']),
  diplomacy: Object.freeze(['v_dip_embassy', 'v_dip_treaty', 'v_dip_council', 'v_dip_festival', 'v_dip_monument']),
  conquest: Object.freeze(['v_war_siege', 'v_war_banners', 'v_war_scorch', 'v_war_ruined', 'v_war_fort', 'v_war_tower', 'v_war_victory']),
});
/** How many stages each path's record gives (the denominators of the unlock / count rule). */
export const VARIETY_STAGES = Object.freeze({ science: 3, economy: 4, exploration: 4, diplomacy: 3 });
const TAKEN_LOOKS = Object.freeze(['v_war_siege', 'v_war_banners', 'v_war_scorch']);
const HELD_LOOKS = Object.freeze(['v_war_scorch', 'v_war_ruined', 'v_war_fort']);
const CAPTOR_LOOKS = Object.freeze(['v_war_tower', 'v_war_banners', 'v_war_fort', 'v_war_victory']);
// looks only some tiles take (`coast(t)`: a water tile next to it; without the option no tile is coast)
// (tile-variety-6, reports/tile-variety.md 探索 「前哨 → 灯台（海岸）」: the explorer's lighthouse too — inland it passes to the next look)
const COAST_ONLY = new Set(['v_eco_harbour', 'v_exp_lighthouse']);
const SALT = Object.freeze({ science: 300, economy: 301, exploration: 302, diplomacy: 303, conquest: 304, captor: 305, gate: 306, flags: 307 });
const LOOK_SALT = 320;   // + the path's index: which look an extra tile shows

/** The effect each building could carry, for tile-fx (this module draws none). */
export const VARIETY_FX = Object.freeze({
  v_sci_observatory: 'glow', v_sci_lab: 'glow', v_sci_crystal: 'sparkle', v_sci_telescope: 'glow', v_sci_orrery: 'sparkle', v_sci_academy: 'glow',
  v_eco_mine: 'smoke', v_eco_farm: 'flags', v_eco_market: 'flags', v_eco_harbour: 'water', v_eco_bank: 'sparkle', v_eco_guild: 'smoke', v_eco_caravanserai: 'flags',
  v_exp_outpost: 'fire', v_exp_camp: 'fire', v_exp_lighthouse: 'glow', v_exp_beacon: 'fire', v_exp_mapstone: 'glow', v_exp_landmark: 'glow', v_exp_ruins: null,
  v_dip_embassy: 'flags', v_dip_council: 'fire', v_dip_monument: null, v_dip_gate: 'glow', v_dip_treaty: null, v_dip_festival: 'flags',
  v_war_siege: 'fire', v_war_scorch: 'smoke', v_war_fort: 'flags', v_war_tower: 'fire', v_war_banners: 'flags', v_war_ruined: 'smoke', v_war_victory: 'flags',
  ...Object.fromEntries(Array.from({ length: 6 }, (_, f) => [`v_dip_flags_${f}`, 'flags'])),
});
/** The variation buildings of a list that could carry an effect: `[{p, q, tile, id, path, fx}]` (for tile-fx). */
export function varietyFxAnchors(list) {
  return (list ?? []).filter(e => VARIETY_FX[e?.id]).map(e => ({ p: e.p, q: e.q, tile: e.tile, id: e.id, path: PATH_ART[e.id]?.path ?? null, fx: VARIETY_FX[e.id] }));
}

/** The looks unlocked and the tiles filled at stage `stage` of `max` with `looks` kinds (≤ `cap` tiles). */
export function varietyPlan(stage, max, looks, cap = 6) {
  const s = Math.max(0, Math.min(max, stage | 0));
  if (!s || !max) return { unlocked: 0, count: 0 };
  return { unlocked: Math.ceil(s * looks / max), count: Math.min(cap, 6, Math.ceil(s * 6 / max)) };
}

const tileOf = x => (x && Number.isInteger(x.p) && Number.isInteger(x.q) && Number.isInteger(x.tile) ? { p: x.p, q: x.q, tile: x.tile } : null);
const hexTile = h => { const l = locate(h.q, h.r); return { p: l.p, q: l.q, tile: l.idx, hq: h.q, hr: h.r }; };

/** The stage of every path for every nation (and the marker), from goal record `g`. Pure; exported for the tests. */
export function varietyStages(g) {
  const out = { science: Array(NATIONS).fill(0), economy: Array(NATIONS).fill(0), diplomacy: Array(NATIONS).fill(0), captor: Array(NATIONS).fill(0), exploration: 0 };
  if (!g || typeof g !== 'object') return out;
  const s = g.science;
  if (s && Array.isArray(s.known)) for (let n = 0; n < NATIONS; n++) out.science[n] = Math.min(VARIETY_STAGES.science, Math.max(0, s.known[n] | 0));
  const e = g.economy;
  if (e && Array.isArray(e.sites)) for (const x of e.sites) if (isNation(x.nation)) out.economy[x.nation] = workStage(x.share, x.done !== null && x.done !== undefined);
  const x = g.exploration;
  if (x && isNation(x.holder)) {
    const hold = Number(x.rules?.holdBells) || 0, frac = hold > 0 ? (Number(x.held) || 0) / hold : 0;
    out.exploration = 1 + (frac >= 1 / 3 ? 1 : 0) + (frac >= 2 / 3 ? 1 : 0) + (frac >= 1 ? 1 : 0);
  }
  const d = g.diplomacy;
  if (d) {
    const truces = Array.isArray(d.truces) ? d.truces : [], sessions = Array.isArray(d.sessions) ? d.sessions : [];
    const needStreak = Number(d.rules?.needStreak) || 2;
    for (let n = 0; n < NATIONS; n++) {
      const a = (d.earned?.[n] ?? 0) > 0 || (d.aidGiven?.[n] ?? 0) > 0;
      const b = sessions.some(z => z.chosen === n) || d.streak?.nation === n;
      const c = (d.streak?.nation === n && (d.streak.count | 0) >= needStreak) || truces.some(t => t.by === n);
      out.diplomacy[n] = (a ? 1 : 0) + (b ? 1 : 0) + (c ? 1 : 0);
    }
  }
  const castles = Array.isArray(g.castles) ? g.castles : [];
  for (const c of castles) if (isNation(c.holder) && c.holder !== c.nation) out.captor[c.holder]++;
  for (let n = 0; n < NATIONS; n++) out.captor[n] = Math.min(4, out.captor[n]);
  return out;
}

/**
 * The variation art for goal record `g`: `[{p, q, tile, id}]` (ids `v_*` of PATH_ART, all big). Pure.
 * `taken`: the list already on the map (the default path art, pathTilesFromGoal) — none of its big tiles is used.
 * `buildable(t)` (optional, `{p, q, tile}` → boolean, the page's terrain): false for water / mountain.
 * `coast(t)` (optional, `{p, q, tile}` → boolean): a land tile with water next to it (the harbour stands only there).
 */
export function pathVarietyFromGoal(g, { taken = null, buildable = null, coast = null } = {}) {
  if (!g || typeof g !== 'object') return [];
  const out = [], used = new Set();
  for (const e of taken ?? []) if (PATH_ART[e.id]?.big) used.add(keyOf(e.p, e.q, e.tile));
  const castles = Array.isArray(g.castles) ? g.castles : [];
  const block = t => { if (t) used.add(keyOf(t.p, t.q, t.tile)); };
  for (const c of castles) block(tileOf(c));
  for (const s of g.economy?.sites ?? []) block(tileOf(s));
  block(tileOf(g.exploration?.marker));
  const ask = (fn, t) => { try { return typeof fn !== 'function' ? null : fn(t); } catch { return null; } };
  const okLand = t => ask(buildable, t) !== false;
  const allows = (id, t) => !COAST_ONLY.has(id) || ask(coast, t) === true;
  // the free tiles round an anchor, ring 1 then ring 2, each ring in the order of the tiles' hash for `salt`
  const around = (anchor, salt) => {
    const h = anchor && tileHex(anchor.p, anchor.q, anchor.tile);
    if (!h) return [];
    const r1 = DIRECTIONS.map(([dq, dr]) => ({ q: h.q + dq, r: h.r + dr }));
    const r2 = [];
    for (let i = 0; i < 6; i++) {
      const [aq, ar] = DIRECTIONS[i], [bq, br] = DIRECTIONS[(i + 1) % 6];
      r2.push({ q: h.q + 2 * aq, r: h.r + 2 * ar }, { q: h.q + aq + bq, r: h.r + ar + br });
    }
    const order = ring => ring.map(x => ({ x, k: tileHash(x.q, x.r, salt) })).sort((a, b) => a.k - b.k).map(o => hexTile(o.x));
    return [...order(r1), ...order(r2)];
  };
  const PATH_INDEX = { science: 0, economy: 1, exploration: 2, diplomacy: 3, conquest: 4 };
  // stage `stage` of `max` at `anchor`: the plan's tiles, each a different unlocked look (newest first), then by hash
  // (`n`: the nation whose colour the look's banners wear — conquest only: the castle's holder; fix-0730-tiles Q-LPT-1 (b))
  const place = (anchor, path, stage, max, salt, looks = VARIETY_LOOKS[path], cap = 6, n = null) => {
    const { unlocked: u, count } = varietyPlan(stage, max, looks.length, cap);
    if (!count) return;
    const open = looks.slice(0, u).reverse(), shown = new Set();
    let i = 0;
    for (const t of around(anchor, salt)) {
      if (i >= count) break;
      const k = keyOf(t.p, t.q, t.tile);
      if (used.has(k) || !okLand(t)) continue;
      const fresh = open.filter(id => !shown.has(id) && allows(id, t));
      const fit = open.filter(id => allows(id, t));
      if (!fit.length) continue;
      const id = fresh.length ? fresh[0] : fit[tileHash(t.hq, t.hr, LOOK_SALT + PATH_INDEX[path]) % fit.length];
      shown.add(id);
      used.add(k);
      out.push(isNation(n) ? { p: t.p, q: t.q, tile: t.tile, id, n } : { p: t.p, q: t.q, tile: t.tile, id });
      i++;
    }
  };
  const st = varietyStages(g);
  const home = n => tileOf(castles.find(c => c.nation === n));
  // conquest first (a captured castle's field is the most urgent thing on the map), then the others by nation
  for (const c of castles) {
    if (!isNation(c.holder) || c.holder === c.nation) continue;
    const long = (g.progress ?? []).find(x => x.nation === c.holder)?.castles?.find(z => z.p === c.p && z.q === c.q && z.tile === c.tile);
    const heldLong = !!(long && Number.isFinite(long.longAt) && Number.isFinite(g.turn) && g.turn >= long.longAt);
    // (just taken: the siege camp, the war banners and a scorched field; held long: the camp gives way to ruins and a fort)
    place(tileOf(c), 'conquest', 3, 3, SALT.conquest, heldLong ? HELD_LOOKS : TAKEN_LOOKS, 4, c.holder);
  }
  // a castle with a revealed arrival not yet resolved: one siege camp beside it (once a castle, however many arrivals)
  const besieged = new Set();
  const holderAt = t => castles.find(c => t && c.p === t.p && c.q === t.q && c.tile === t.tile)?.holder;
  for (const a of g.arriving ?? []) { const t = tileOf(a); if (!t || besieged.has(keyOf(t.p, t.q, t.tile))) continue; besieged.add(keyOf(t.p, t.q, t.tile)); place(t, 'conquest', 1, 1, SALT.conquest, ['v_war_siege'], 1, holderAt(t)); }
  for (let n = 0; n < NATIONS; n++) if (st.captor[n]) { const h = home(n), k = holderAt(h); place(h, 'conquest', st.captor[n], 4, SALT.captor, CAPTOR_LOOKS, 4, isNation(k) ? k : n); }
  for (let n = 0; n < NATIONS; n++) {
    if (st.economy[n]) place(tileOf((g.economy?.sites ?? []).find(s => s.nation === n)), 'economy', st.economy[n], VARIETY_STAGES.economy, SALT.economy);
    if (st.science[n]) place(home(n), 'science', st.science[n], VARIETY_STAGES.science, SALT.science);
    if (st.diplomacy[n]) place(home(n), 'diplomacy', st.diplomacy[n], VARIETY_STAGES.diplomacy, SALT.diplomacy);
  }
  if (st.exploration) place(tileOf(g.exploration?.marker), 'exploration', st.exploration, VARIETY_STAGES.exploration, SALT.exploration);
  // every truce: the partner's embassy flags beside each castle, a friendship gate on the road between (by the peace banner)
  for (const t of g.diplomacy?.truces ?? []) {
    const a = home(t.a), b = home(t.b);
    if (!a || !b) continue;
    if (isNation(t.b)) place(a, 'diplomacy', 1, 1, SALT.flags, [`v_dip_flags_${t.b}`], 1);
    if (isNation(t.a)) place(b, 'diplomacy', 1, 1, SALT.flags, [`v_dip_flags_${t.a}`], 1);
    const ha = tileHex(a.p, a.q, a.tile), hb = tileHex(b.p, b.q, b.tile);
    const mid = hexTile({ q: Math.round((ha.q + hb.q) / 2), r: Math.round((ha.r + hb.r) / 2) });
    place(mid, 'diplomacy', 1, 1, SALT.gate, ['v_dip_gate'], 1);
  }
  return out;
}
