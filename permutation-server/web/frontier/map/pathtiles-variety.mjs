// Win-path tile VARIATIONS (tile-paths; r0ze 2026-12-08 18:30 「経済とか外交などのそれぞれの勝利条件に紐づくようなものも
// ほしい」「バリエーション」): big path-coloured props that stand on the tiles round a nation's castle, its great-work site or
// the unexplored marker, more of them and more kinds as that nation goes along the path. Art: art/paths/<size>/v_*.webp
// (docs/frontier/art/paths/_src/variety3d.py, the path art's own Blender pipeline). Catalogue: map/pathtiles.mjs PATH_ART.
//
// VISUAL ONLY and pure: everything comes from the goal record the page already has (`g`, the demo's /h/goal record);
// nothing reads or writes a rule, a number or the world. The demo's feed (demo/src/pathtiles-hud.mjs) puts the list in
// its own layer ('variety') next to the default path art; `?pathvariety=off` leaves it out (`?pathtiles=off` drops both).
//
//   path         anchor                      stage (what the record already says)                      looks, in unlock order
//   science      the nation's flag castle    techs it knows (science.known[n])                        observatory, lab, crystal site
//   economy      its great-work site         the work's stage (workStage: share / done)              farmland, market, mine, caravanserai
//   exploration  the unexplored marker       held, then a third / two thirds / all of holdBells held  outpost, ruins, lighthouse, landmark
//   diplomacy    the nation's flag castle    favour earned or aid sent · chosen by the council ·      embassy, council grounds, monument
//                                            a council streak or a truce it mediated                  (+ a friendship gate by every truce)
//   conquest     a captured castle           captured (siege camp, scorched field) · held long (fort    siege camp, scorch, fort
//                                            and scorch: the camp is gone) · a revealed arrival (camp)
//                the captor's own castle     castles it has captured                                  watchtowers (a fort from the 3rd)
//
// Count at an anchor = stage + ⌊stage / 2⌋ (at most 6). The first `stage` tiles show the looks unlocked so far, one
// each, the newest included (the moment a stage is reached, a new kind of building stands); any more pick a look by the
// tile's hash. Tiles: ring 1 then ring 2 round the anchor, each ring in the order of the tile's hash — never a tile that
// already has big path art, a castle, a work site or the marker, nor water / mountain (`buildable`); the painter never
// draws path art on a village's tile.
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

/** The looks of each path in unlock order (art ids in PATH_ART). */
export const VARIETY_LOOKS = Object.freeze({
  science: Object.freeze(['v_sci_observatory', 'v_sci_lab', 'v_sci_crystal']),
  economy: Object.freeze(['v_eco_farm', 'v_eco_market', 'v_eco_mine', 'v_eco_caravanserai']),
  exploration: Object.freeze(['v_exp_outpost', 'v_exp_ruins', 'v_exp_lighthouse', 'v_exp_landmark']),
  diplomacy: Object.freeze(['v_dip_embassy', 'v_dip_council', 'v_dip_monument']),
  conquest: Object.freeze(['v_war_siege', 'v_war_scorch', 'v_war_fort', 'v_war_tower']),
});
// the captor's own castle: watchtowers, and from its third castle on a stone fort among them (newest first)
const CAPTOR_LOOKS = Object.freeze(['v_war_tower', 'v_war_tower', 'v_war_fort', 'v_war_fort']);
const SALT = Object.freeze({ science: 300, economy: 301, exploration: 302, diplomacy: 303, conquest: 304, captor: 305, gate: 306 });
const LOOK_SALT = 320;   // + the path's index: which look an extra tile shows

/** How many tiles a stage fills round its anchor. */
export const varietyCount = stage => Math.min(6, Math.max(0, stage | 0) + Math.floor(Math.max(0, stage | 0) / 2));

const tileOf = x => (x && Number.isInteger(x.p) && Number.isInteger(x.q) && Number.isInteger(x.tile) ? { p: x.p, q: x.q, tile: x.tile } : null);
const hexTile = h => { const l = locate(h.q, h.r); return { p: l.p, q: l.q, tile: l.idx, hq: h.q, hr: h.r }; };

/** The stage of every path for every nation (and the marker), from goal record `g`. Pure; exported for the tests. */
export function varietyStages(g) {
  const out = { science: Array(NATIONS).fill(0), economy: Array(NATIONS).fill(0), diplomacy: Array(NATIONS).fill(0), captor: Array(NATIONS).fill(0), exploration: 0 };
  if (!g || typeof g !== 'object') return out;
  const s = g.science;
  if (s && Array.isArray(s.known)) for (let n = 0; n < NATIONS; n++) out.science[n] = Math.min(VARIETY_LOOKS.science.length, Math.max(0, s.known[n] | 0));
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
 */
export function pathVarietyFromGoal(g, { taken = null, buildable = null } = {}) {
  if (!g || typeof g !== 'object') return [];
  const out = [], used = new Set();
  for (const e of taken ?? []) if (PATH_ART[e.id]?.big) used.add(keyOf(e.p, e.q, e.tile));
  const castles = Array.isArray(g.castles) ? g.castles : [];
  const block = t => { if (t) used.add(keyOf(t.p, t.q, t.tile)); };
  for (const c of castles) block(tileOf(c));
  for (const s of g.economy?.sites ?? []) block(tileOf(s));
  block(tileOf(g.exploration?.marker));
  const okLand = t => { try { return typeof buildable !== 'function' || buildable(t) !== false; } catch { return true; } };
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
  const place = (anchor, path, stage, salt, looks = VARIETY_LOOKS[path]) => {
    const n = varietyCount(stage), unlocked = looks.slice(0, Math.min(stage, looks.length));
    if (!n || !unlocked.length) return;
    let i = 0;
    for (const t of around(anchor, salt)) {
      if (i >= n) break;
      const k = keyOf(t.p, t.q, t.tile);
      if (used.has(k) || !okLand(t)) continue;
      const id = i < unlocked.length ? unlocked[unlocked.length - 1 - i] : unlocked[tileHash(t.hq, t.hr, LOOK_SALT + Object.keys(VARIETY_LOOKS).indexOf(path)) % unlocked.length];
      used.add(k);
      out.push({ p: t.p, q: t.q, tile: t.tile, id });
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
    // (just taken: the siege camp and a scorched field; held long: the camp gives way to a stone fort)
    if (heldLong) place(tileOf(c), 'conquest', 2, SALT.conquest, ['v_war_scorch', 'v_war_fort']);
    else place(tileOf(c), 'conquest', 2, SALT.conquest);
  }
  // a castle with a revealed arrival not yet resolved: one siege camp beside it (once a castle, however many arrivals)
  const besieged = new Set();
  for (const a of g.arriving ?? []) { const t = tileOf(a); if (!t || besieged.has(keyOf(t.p, t.q, t.tile))) continue; besieged.add(keyOf(t.p, t.q, t.tile)); place(t, 'conquest', 1, SALT.conquest); }
  for (let n = 0; n < NATIONS; n++) if (st.captor[n]) place(home(n), 'conquest', st.captor[n], SALT.captor, CAPTOR_LOOKS);
  for (let n = 0; n < NATIONS; n++) {
    if (st.economy[n]) place(tileOf((g.economy?.sites ?? []).find(s => s.nation === n)), 'economy', st.economy[n], SALT.economy);
    if (st.science[n]) place(home(n), 'science', st.science[n], SALT.science);
    if (st.diplomacy[n]) place(home(n), 'diplomacy', st.diplomacy[n], SALT.diplomacy);
  }
  if (st.exploration) place(tileOf(g.exploration?.marker), 'exploration', st.exploration, SALT.exploration);
  // a friendship gate on the road between the two castles of every truce (beside the peace banner at the midpoint)
  for (const t of g.diplomacy?.truces ?? []) {
    const a = home(t.a), b = home(t.b);
    if (!a || !b) continue;
    const ha = tileHex(a.p, a.q, a.tile), hb = tileHex(b.p, b.q, b.tile);
    const mid = hexTile({ q: Math.round((ha.q + hb.q) / 2), r: Math.round((ha.r + hb.r) / 2) });
    place(mid, 'diplomacy', 1, SALT.gate, ['v_dip_gate']);
  }
  return out;
}
