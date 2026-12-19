// path-economy (owner r0ze 2026-12-07 23:41, "それぞれさらに演出などほしいね" / "タイルのデザインも含めて"): the walletless
// demo's ECONOMY path — the great work hauled by caravan (screens/demoeconomy.mjs) — given presentation. VISUAL ONLY: it
// reads the goal record the card already reads (`goal().economy`) and never writes the world, the record or the save.
//
//   tile states   a great-work site shows how far it is built: foundation (< 25 %) → scaffold (25–59 %) → rising
//                 (60–99 %) → complete; a worked plinth on the ground under it with a ring that fills with its share
//                 (OpenTTD's four house construction stages, GPL-2.0, idea only; Civ VI's wonder scaffolding on its tile).
//   routes        the player's road (gold, dashed) and every caravan's road ahead of it: the player's gold, a rival's
//                 thin and dotted in its nation's colour — visible but distinct. Only the road AHEAD of a caravan that is
//                 already seen is drawn for a rival (its site is a building in plain sight): nothing of a rival's village.
//   carts         a caravan glides along its road between the world's turns (it moves 3 tiles a turn) with a dust trail;
//                 wheels under its load; the player's keeps its ★ and gold rim.
//   feedback      a delivery: dust ring, coins and a "+N %" rising from the site (Hicks et al. 2018 "juicy" feedback:
//                 amplified, immediate, tied to the cause); a new stage: a caption, once the number has gone; a taken
//                 caravan: a red spark and a caption on its tile, and at the player's own site a red flash and the goods lost.
//   the moment    a great work completed: light, coins, a short shake (Vlambeer "the art of screenshake": small and
//                 brief; Q-W16R-8 shake on) and a banner (the Civ VI/VII wonder-completed moment, Unciv's WonderBuilt
//                 alert, MPL-2.0, idea only) once the turn's own banner has cleared; the result screen waits for it (not with
//                 effects off: then no completion banner once the record has a result — fix-lp84b, LP84-8 —, the result
//                 card says it, and the banner stood full-width behind the card).
//
// Effects follow fx/motion.mjs: full = all of it; reduced = no travel, particles or shake (states and words at once);
// off = only the information effects (the "+N %" words, captions and the banner) and the still tile states. Sound goes
// through fx/audio.mjs (muted by default). Everything per frame reuses arrays made at the 700 ms poll.
import { fx as pageFx } from '../../../permutation-server/web/frontier/fx/engine.mjs';
import { motion as pageMotion } from '../../../permutation-server/web/frontier/fx/motion.mjs';
import { TOLL_CLEAR } from '../../../permutation-server/web/frontier/fx/stage.mjs';
import { on as busOn } from '../../../permutation-server/web/frontier/fx/bus.mjs';
import { project } from '../../../permutation-server/web/map.mjs';
import { tileHex } from '../../../permutation-server/web/frontier/fgeo.mjs';
import { NATION_FILL, NATION_DARK } from '../../../permutation-server/web/frontier/palette.mjs';
import { lang } from '../../../permutation-server/web/lang.mjs';
import { CIV_NAMES } from '../../../permutation-server/web/i18n.mjs';
import { markSigil } from './marksigil.mjs';
import { charMotion } from '../../../permutation-server/web/frontier/people/charmotion-hook.mjs';

const KEYS = ['Aster', 'Borealis', 'Cinder', 'Dunmar', 'Ember', 'Fjordal'];
const nationName = n => (Number.isInteger(n) && n >= 0 && n < 6 ? CIV_NAMES[KEYS[n]] : '—');
const GOLD = '#ffd24d', GOLD_DARK = '#7a5a10', EARTH = '#cdb68a', EARTH_DARK = '#6e5a3a', RED = '#e0604f';
const R = 44, FLATTEN = 0.76, TAU = Math.PI * 2;

/** The four states of a great-work site, in order. */
export const STAGES = Object.freeze(['foundation', 'scaffold', 'rising', 'complete']);
/** The share at which each later state begins (★ thresholds: a quarter, three fifths, done). */
export const STAGE_AT = Object.freeze({ scaffold: 0.25, rising: 0.6 });
/** Seconds a cart takes to walk the tiles it covered since the last poll (full motion only). */
export const GLIDE_S = 1.6;
/** Seconds the % chip at a site stays lit after it went up. */
export const PULSE_S = 1.4;
/**
 * A great work is completed at a turn's bell, when the turn's own banner ("Turn N") stands in the same place: the site's
 * light and coins play at once (the impact), the completion banner when the toll's banner has cleared — TOLL_CLEAR after
 * the page's `bell` for that turn (fx/bus.mjs), which can come a second or two after the card's poll saw the result; with
 * no bell within BELL_WAIT_S, at once.
 */
export const MOMENT_DELAY = TOLL_CLEAR;
export const BELL_WAIT_S = 3;
/** The completion banner's seconds. */
export const MOMENT_SECS = 2.6;
/**
 * (fix-rpe, Q-RPE-1) The "+N %" number's seconds over the site, and the wait before a new state's caption: the stage
 * words ("Scaffolding up") stood exactly where the number rose. One beat after the other: the number, then the words.
 */
export const PCT_SECS = 1.25;
export const STAGE_AFTER = PCT_SECS;

/** The state of a site of `share` (0..1) built, `done` the bell it was completed (or null). Pure. */
export function siteStage(share, done = null) {
  const s = Number(share) || 0;
  if (Number.isInteger(done) || s >= 1) return 'complete';
  if (s >= STAGE_AT.rising) return 'rising';
  if (s >= STAGE_AT.scaffold) return 'scaffold';
  return 'foundation';
}
const pctOf = share => Math.floor((Number(share) || 0) * 100 + 1e-9);

/** The words (EN / JA; the page's language). */
export const WORDS = Object.freeze({
  en: Object.freeze({
    stage: Object.freeze({ foundation: 'Foundations laid', scaffold: 'Scaffolding up', rising: 'The walls rise', complete: 'Great work complete' }),
    taken: 'Caravan taken', seized: 'Caravan seized', away: 'Caravan away', lost: n => (n > 0 ? `−${n} goods` : 'Caravan lost'),
    doneMine: 'Great work complete', doneRival: n => `${n}: great work complete`,
    subMine: n => `${n} built it first`, subRival: 'Their caravans reached the end',
    stageLabel: Object.freeze({ foundation: 'foundations', scaffold: 'scaffolding', rising: 'rising', complete: 'complete' }),
  }),
  ja: Object.freeze({
    stage: Object.freeze({ foundation: '基礎ができた', scaffold: '足場が組まれた', rising: '壁が立ち上がる', complete: '大建造物が完成' }),
    taken: '隊商を奪われた', seized: '隊商を奪った', away: '隊商が出発', lost: n => (n > 0 ? `荷 −${n}` : '隊商を失った'),
    doneMine: '大建造物、完成', doneRival: n => `${n}の大建造物が完成`,
    subMine: n => `${n}が最初に築いた`, subRival: '隊商が運び終えた',
    stageLabel: Object.freeze({ foundation: '基礎', scaffold: '足場', rising: '建築中', complete: '完成' }),
  }),
});
export const wordsOf = (l = lang()) => (l === 'ja' ? WORDS.ja : WORDS.en);

// ------------------------------------------------------------------ the site's marker (one SVG per state)
/**
 * The site's marker for nation `n` in state `stage` (30×30: a building, larger than a castle's pennant; `mine` underlines it in gold). The
 * stepped monument of the old marker is the complete state; the earlier states build up to it. Pure (tests read it).
 * (ux245-marks, owner Q-UX245-1 (a)) Every state carries its nation's sigil (marksigil.mjs), so a site is never told by
 * colour alone: on the tower once it stands (complete, rising), on the second course under the frame (scaffold), inside
 * the pegged plan while only the earth-coloured first course is laid (foundation: the one state with no nation colour).
 */
export const SITE_SIGIL = Object.freeze({ foundation: [9.6, 15, 1.7], scaffold: [11, 15, 1.7], rising: [11, 10.5, 1.9], complete: [11, 8.6, 2.3] });
export function siteSvg(n, stage = 'complete', mine = false) {
  const fill = NATION_FILL[n] ?? '#9a9a92', dark = NATION_DARK[n] ?? '#4a4a44', wood = '#8a5a2b';
  const base = `<path d="M2 20h18v-3H2z" fill="${stage === 'foundation' ? EARTH : fill}" stroke="${stage === 'foundation' ? EARTH_DARK : dark}" stroke-width="1.2"/>`;
  let body = '';
  if (stage === 'foundation') {
    // a laid course of stone, the plan of the rest pegged out with a cord, a pile of blocks
    body = `<path d="M5 17V13M17 17V13M5 13h12" stroke="${EARTH_DARK}" stroke-width="1" stroke-dasharray="1.6 1.2" fill="none"/><path d="M14.5 16.8h4v-2.2h-4zM15.5 14.6h2.2v-1.6h-2.2z" fill="#b9ae93" stroke="#4a4232" stroke-width=".7"/>`;
  } else if (stage === 'scaffold') {
    // the second course up, a timber frame round where the rest will stand
    body = `<path d="M5 17h12v-4H5z" fill="${fill}" stroke="${dark}" stroke-width="1.2"/><path d="M6 13V4M16 13V4M6 4h10M6 8.5h10M6 13l10-9" stroke="${wood}" stroke-width="1.1" fill="none" stroke-linecap="round"/>`;
  } else if (stage === 'rising') {
    // the top half-built, the frame on one side, a hoist
    body = `<path d="M5 17h12v-4H5zM8 13h6V8H8z" fill="${fill}" stroke="${dark}" stroke-width="1.2"/><path d="M15.5 13V3.5M19 13V3.5M15.5 3.5H19M15.5 8h3.5" stroke="${wood}" stroke-width="1" fill="none" stroke-linecap="round"/><path d="M9 3.2h6M10.2 3.2v4" stroke="#3a2a10" stroke-width=".9" fill="none"/>`;
  } else {
    // complete: the monument, a gold finial and its nation's pennant
    body = `<path d="M5 17h12v-4H5zM8 13h6V5l-3-3-3 3z" fill="${fill}" stroke="${dark}" stroke-width="1.2"/><circle cx="11" cy="2.6" r="1.5" fill="${GOLD}" stroke="${GOLD_DARK}" stroke-width=".6"/><path d="M11 1.2V-1" stroke="#3a2a10" stroke-width=".8"/>`;
  }
  const ring = mine ? `<path d="M1 21.2h20" stroke="${GOLD}" stroke-width="1.6" stroke-linecap="round"/>` : '';
  return `<svg width="30" height="30" viewBox="0 -1 22 23" aria-hidden="true" data-eco-stage="${stage}">${base}${body}${markSigil(n, ...(SITE_SIGIL[stage] ?? SITE_SIGIL.complete))}${ring}</svg>`;
}

/** The site's whole marker body: the state's SVG and the % chip (lit for PULSE_S after it went up). Pure given `lit`. */
export function siteInner(x, { player = null, lit = false } = {}) {
  const stage = siteStage(x.share, x.done), mine = x.nation === player;
  return `${siteSvg(x.nation, stage, mine)}<span class="eco-pct${lit ? ' eco-up' : ''}${mine ? ' eco-mine' : ''}">${pctOf(x.share)}%</span>`;
}

/** The demo's style for the economy marks (its own <style>; the card's sheet is not edited). */
export const CSS = `
#demo-castles .demo-site span.eco-mine{box-shadow:0 0 0 1px ${GOLD}}
#demo-castles .demo-site span.eco-up{animation:eco-up ${PULSE_S}s cubic-bezier(.2,.9,.3,1) 1}
@keyframes eco-up{0%{transform:scale(1.45);background:#5a4208;color:#fff6c8;box-shadow:0 0 0 2px ${GOLD},0 0 12px ${GOLD}}60%{transform:scale(1);box-shadow:0 0 0 1px ${GOLD},0 0 6px rgba(255,210,77,.6)}100%{transform:scale(1)}}
.demo-caravan[data-caravan]{width:17px;height:13px;border-radius:7px 7px 2px 2px}
.demo-caravan[data-caravan]::after{content:'';position:absolute;left:-3px;right:-3px;bottom:-6px;height:5px;background:radial-gradient(circle at 22% 50%,#2a1e10 0,#2a1e10 1.8px,#c9a24a 2px,transparent 2.6px),radial-gradient(circle at 78% 50%,#2a1e10 0,#2a1e10 1.8px,#c9a24a 2px,transparent 2.6px)}
.demo-caravan[data-eco="mine"]{box-shadow:0 0 0 1.5px ${GOLD},0 1px 3px rgba(0,0,0,.6)}
.demo-caravan[data-eco="rival"]{opacity:.92}
@media (prefers-reduced-motion:reduce){#demo-castles .demo-site span.eco-up{animation:none}}
`;

// ------------------------------------------------------------------ what changed between two records (pure)
/**
 * The visual events between the economy part of two goal records (`prev`, `g`: the whole records). Nothing for the
 * first record (a reload tells nothing old) nor for a new world. Pure: neither record is touched.
 *   {kind: 'pct',      nation, from, to, mine, at}     a site's share went up (at: the site's {p, q, tile})
 *   {kind: 'stage',    nation, from, to, mine, at}     a site entered a later state
 *   {kind: 'complete', nation, mine, at}               a site was completed
 *   {kind: 'arrive',   nation, caravan, load, mine, at} a caravan delivered (the player's: from its log; a rival's: its share rose)
 *   {kind: 'taken',    nation, by, caravan, load, mine, raid, hex, site?}  the player's caravan taken (site: the player's
 *                                                   great work, where the loss is shown too), or a rival's taken by the player
 *   {kind: 'depart',   nation, caravan, mine, hex}     a new caravan on the road
 */
export function economyEvents(prev, g) {
  const a = prev?.economy, b = g?.economy;
  if (!a || !b || !Array.isArray(a.sites) || !Array.isArray(b.sites)) return [];
  if (prev.posted !== g.posted || prev.player !== g.player) return [];
  const me = g.player, out = [];
  const sum = c => (Array.isArray(c) ? c.reduce((s, k) => s + (Number(k) || 0), 0) : 0);
  const seen = new Set((a.recent ?? []).map(y => `${y.kind}:${y.caravan}`));
  const arrivedMine = new Set();
  for (const y of b.recent ?? []) {
    const key = `${y.kind}:${y.caravan}`;
    if (seen.has(key)) continue;
    if (y.kind === 'delivered' && y.nation === me) {
      const site = b.sites.find(x => x.nation === me);
      if (site) { out.push({ kind: 'arrive', nation: me, caravan: y.caravan, load: sum(y.cargo), mine: true, at: { p: site.p, q: site.q, tile: site.tile } }); arrivedMine.add(me); }
    } else if (y.kind === 'taken' && y.tile) {
      const own = y.nation === me ? b.sites.find(x => x.nation === me) : null;
      out.push({ kind: 'taken', nation: y.nation, by: y.by, caravan: y.caravan, load: sum(y.cargo), mine: y.nation === me, raid: y.nation !== me && y.mine === true, hex: { q: y.tile.q, r: y.tile.r }, ...(own ? { site: { p: own.p, q: own.q, tile: own.tile } } : {}) });
    }
  }
  for (const x of b.sites) {
    const o = a.sites.find(y => y.nation === x.nation);
    if (!o) continue;
    const at = { p: x.p, q: x.q, tile: x.tile }, mine = x.nation === me;
    const from = Number(o.share) || 0, to = Number(x.share) || 0;
    if (to > from) {
      if (!mine || !arrivedMine.has(x.nation)) out.push({ kind: 'arrive', nation: x.nation, caravan: null, load: null, mine, at });
      out.push({ kind: 'pct', nation: x.nation, from: pctOf(from), to: pctOf(to), mine, at });
    }
    const s0 = siteStage(o.share, o.done), s1 = siteStage(x.share, x.done);
    if (STAGES.indexOf(s1) > STAGES.indexOf(s0)) {
      if (s1 === 'complete') out.push({ kind: 'complete', nation: x.nation, mine, at });
      else out.push({ kind: 'stage', nation: x.nation, from: s0, to: s1, mine, at });
    }
  }
  const before = new Set((a.caravans ?? []).map(c => c.id));
  for (const c of b.caravans ?? []) if (!before.has(c.id) && c.hex) out.push({ kind: 'depart', nation: c.nation, caravan: c.id, mine: c.nation === me, hex: { q: c.hex.q, r: c.hex.r } });
  return out;
}

// ------------------------------------------------------------------ how each event looks (fx calls only)
const posOf = e => (e.at ? e.at : e.hex ? { q: e.hex.q, r: e.hex.r } : null);
/**
 * Play the events on an fx engine (`fx`: play / emit / shake / sound — the page's engine, or a test's recorder). Every
 * effect is seeded by its cause. Returns the number of the effects asked for. Never reads or writes the world.
 */
export function playEconomy(fx, events, { words = wordsOf(), mode = 'full', banner = null } = {}) {
  let n = 0;
  // (the banner: through `banner(args)` when given — the page waits for the turn's toll —, else after MOMENT_DELAY)
  const title = args => { n++; if (banner) banner(args); else { try { fx.play('banner', { ...args, delay: MOMENT_DELAY }); } catch { /* no banner */ } } };
  const ask = (name, args) => { n++; try { fx.play(name, args); } catch { /* an engine without that effect */ } };
  for (const e of events) {
    const at = posOf(e);
    if (!at) continue;
    const color = NATION_FILL[e.nation] ?? EARTH, seed = `eco|${e.kind}|${e.nation}|${e.caravan ?? ''}|${e.to ?? ''}`;
    if (e.kind === 'arrive') {
      if (e.mine) {
        ask('flash', { ...at, color: GOLD, seed });
        ask('dust', { ...at, ring: 0.55, seed });
        ask('burst', { ...at, kind: 'coin', n: 14, height: 0.4, power: 0.9, seed: `${seed}|coin` });
        try { fx.sound?.('seal', { seed }); } catch { /* no sound */ }
      } else ask('dust', { ...at, power: 0.55, color, seed });
    } else if (e.kind === 'pct') {
      ask('label', { ...at, text: `+${Math.max(1, e.to - e.from)}%`, color: e.mine ? GOLD : '#f3ead2', size: e.mine ? 26 : 17, lift: 0.95, dur: PCT_SECS, seed: `${seed}|pct` });
    } else if (e.kind === 'stage') {
      // (Q-RPE-1: after the number has gone — they stood on one spot)
      if (e.mine) { ask('tag', { ...at, text: words.stage[e.to], tone: 'gold', seed: `${seed}|tag`, dur: 2.4, delay: STAGE_AFTER }); ask('dust', { ...at, ring: 0.7, seed: `${seed}|ring`, delay: STAGE_AFTER }); }
      else ask('flash', { ...at, color, seed: `${seed}|flash` });
    } else if (e.kind === 'complete') {
      if (e.mine) {
        ask('flash', { ...at, color: GOLD, seed: `${seed}|f` });
        ask('dust', { ...at, ring: 1, power: 1.3, seed: `${seed}|ring` });
        ask('burst', { ...at, kind: 'coin', n: 36, height: 0.8, power: 1.4, radius: 0.3, seed: `${seed}|coin` });
        ask('burst', { ...at, kind: 'ember', n: 18, height: 1.2, power: 0.8, color: GOLD, seed: `${seed}|ember` });
        title({ title: words.doneMine, sub: words.subMine(nationName(e.nation)), tone: 'win', dur: MOMENT_SECS, seed: `${seed}|banner` });
        try { if (mode === 'full') fx.shake?.(6, 220, { seed }); } catch { /* no shake */ }
        try { fx.sound?.('shimmer', { seed }); } catch { /* no sound */ }
      } else {
        ask('flash', { ...at, color, seed: `${seed}|f` });
        ask('dust', { ...at, ring: 0.9, color, seed: `${seed}|ring` });
        title({ title: words.doneRival(nationName(e.nation)), sub: words.subRival, tone: 'loss', dur: MOMENT_SECS, seed: `${seed}|banner` });
      }
    } else if (e.kind === 'taken') {
      ask('spark', { ...at, color: e.mine ? RED : GOLD, power: 0.8, height: 0.25, seed });
      // (Q-RPE-3: a caption of its tile — not shown when the tile is off the map on screen or under the HUD; a floating word
      //  was moved aside onto the edge of the dock, over nothing. The notice says it either way.)
      ask('tag', { ...at, text: e.mine ? words.taken : words.seized, tone: e.mine ? 'ember' : 'gold', dur: 2.2, seed: `${seed}|w` });
      // the loss at the player's own great work: its ring flashes red, the goods that will not come
      if (e.mine && e.site) {
        ask('flash', { ...e.site, color: RED, seed: `${seed}|site` });
        ask('tag', { ...e.site, text: words.lost(e.load), tone: 'ember', dur: 2, delay: 0.35, seed: `${seed}|lost` });
      }
    } else if (e.kind === 'depart') {
      ask('dust', { ...at, power: e.mine ? 0.5 : 0.3, color: e.mine ? null : color, seed });
    }
  }
  return n;
}

// ------------------------------------------------------------------ the controller (the page)
const hk = h => `${h.q},${h.r}`;
const ease = k => (k < 0.5 ? 2 * k * k : 1 - (-2 * k + 2) ** 2 / 2);
const DASH_OWN = Object.freeze([7, 5]), DASH_RIVAL = Object.freeze([2, 4]), NO_DASH = Object.freeze([]);
const DASH = [0, 0];   // the one dash array the painter fills (no allocation per frame)
/** The yard's blocks round a site: [dx, dy, w, h] in tile radii (the last ones only once it is complete: paving). */
const YARD = Object.freeze([[0.42, 0.22, 0.14, 0.1], [0.5, 0.06, 0.1, 0.08], [-0.2, 0.5, 0.12, 0.09], [-0.7, -0.05, 0.08, 0.08], [0.62, -0.18, 0.08, 0.08], [0.1, -0.62, 0.08, 0.08], [-0.42, -0.5, 0.08, 0.08]].map(Object.freeze));

/**
 * The page's economy presentation: `step(g)` at every poll (the goal record), `siteHtml(x, player)` and `cart(c, map)`
 * for the card's map markers, `holding()` while a completion moment plays before the result screen. `fx`, `motion`,
 * `now` (ms), `doc` and `wake(ms)` (the overlays' redraw loop) can be given (tests).
 */
export function createEconomyFx({ fx = pageFx, motion = pageMotion, now = () => globalThis.performance?.now?.() ?? Date.now(), doc = globalThis.document ?? null, wake = null, onBus = busOn, timer = (f, ms) => setTimeout(f, ms) } = {}) {
  let prev = null, holdUntil = 0, painterOff = null;
  // the page's last turn bell (the toll's banner clears TOLL_CLEAR after it) and a completion banner waiting for it
  let lastBell = { turn: -Infinity, at: -Infinity }, pending = null;
  // (fix-lp84b, LP84-8) the completion banner on the page now ({handles, until} ms), and whether the record has a result
  // while effects are off: the result screen does not wait then (above), so the banner would stand full-width behind its
  // card — it is not shown, and one that stands is taken away. The card says the same ("… completed the great work first").
  let standing = null, endedOff = false;
  const offBell = typeof onBus === 'function' ? onBus('bell', p => { const t = Number(p?.turn); if (Number.isFinite(t)) lastBell = { turn: t, at: now() }; }) : null;
  function flush() {
    if (!pending) return false;
    if (endedOff) { pending = null; return false; }
    const t = now(), b = pending;
    let delay = null;
    if (lastBell.turn >= b.turn) delay = Math.max(0, MOMENT_DELAY - (t - lastBell.at) / 1000);
    else if (t - b.since >= BELL_WAIT_S * 1000) delay = 0;
    if (delay === null) { timer(flush, 200); return false; }
    pending = null;
    try { const h = fx.play('banner', { ...b.args, delay }); standing = { handles: Array.isArray(h) ? h : [], until: t + (delay + MOMENT_SECS) * 1000 }; } catch { /* no banner */ }
    if (b.hold) holdUntil = Math.max(holdUntil, t + (delay + MOMENT_SECS - 0.3) * 1000);
    return true;
  }
  const lit = new Map();        // nation → ms until its % chip is lit
  const glides = new Map();     // caravan id → {pts: [{x, y}], t0, key}
  const lastHex = new Map();    // caravan id → "q,r"
  const lastRoute = new Map();  // caravan id → its route ahead at the last poll
  // the ground drawing's data, made at the poll (never per frame)
  let sites = [], roads = [], ownRoad = null, player = null;
  const motionNow = () => { try { return motion(); } catch { return 'full'; } };

  if (doc?.createElement && doc.head && !doc.getElementById('demo-eco-style')) {
    const st = doc.createElement('style'); st.id = 'demo-eco-style'; st.textContent = CSS; doc.head.appendChild(st);
  }

  function painter(ctx, s) {
    if (!sites.length && !roads.length && !ownRoad) return 0;
    const px = s.px || 1;
    let n = 0;
    ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    // the player's road (before a caravan is sent: where to escort)
    if (ownRoad && ownRoad.length > 1) { n += line(ctx, ownRoad, 'rgba(40,24,6,.45)', 5 * px, NO_DASH, px); n += line(ctx, ownRoad, 'rgba(255,210,77,.55)', 2 * px, DASH_OWN, px); }
    // every caravan's road ahead
    for (const r of roads) {
      if (r.mine) { n += line(ctx, r.pts, 'rgba(40,24,6,.5)', 5.5 * px, NO_DASH, px); n += line(ctx, r.pts, 'rgba(255,210,77,.95)', 2.6 * px, DASH_OWN, px); }
      else { n += line(ctx, r.pts, 'rgba(20,14,6,.3)', 3.6 * px, NO_DASH, px); n += line(ctx, r.pts, r.color, 2.1 * px, DASH_RIVAL, px); }
    }
    // each site's plinth (the tile state on the ground) and its ring of the share built
    const t = now();
    for (const x of sites) {
      const shown = x.from + (x.share - x.from) * ease(Math.min(1, Math.max(0, (t - x.t0) / 900)));
      ctx.beginPath(); ctx.ellipse?.(x.x, x.y, R * 0.66, R * 0.66 * FLATTEN, 0, 0, TAU);
      ctx.fillStyle = x.stage === 'complete' ? 'rgba(232,206,140,.42)' : x.stage === 'foundation' ? 'rgba(160,130,86,.22)' : 'rgba(176,146,98,.32)';
      ctx.fill();
      if (x.stage === 'foundation') { DASH[0] = DASH_RIVAL[0] * px; DASH[1] = DASH_RIVAL[1] * px; ctx.setLineDash?.(DASH); ctx.strokeStyle = 'rgba(110,90,58,.8)'; ctx.lineWidth = 1.2 * px; ctx.stroke(); ctx.setLineDash?.(NO_DASH); }
      // the ring: dark track, then the share in the nation's colour (the player's in gold), from the top, clockwise
      ctx.beginPath(); ctx.ellipse?.(x.x, x.y, R * 0.78, R * 0.78 * FLATTEN, 0, 0, TAU);
      ctx.strokeStyle = 'rgba(20,14,6,.42)'; ctx.lineWidth = 5 * px; ctx.stroke();
      if (shown > 0) {
        ctx.beginPath(); ctx.ellipse?.(x.x, x.y, R * 0.78, R * 0.78 * FLATTEN, 0, -Math.PI / 2, -Math.PI / 2 + TAU * Math.min(1, shown));
        ctx.strokeStyle = x.mine ? GOLD : x.color; ctx.lineWidth = (x.mine ? 4 : 3) * px; ctx.stroke();
      }
      if (x.stage === 'complete') { ctx.beginPath(); ctx.ellipse?.(x.x, x.y, R * 0.9, R * 0.9 * FLATTEN, 0, 0, TAU); ctx.strokeStyle = 'rgba(255,210,77,.5)'; ctx.lineWidth = 1.2 * px; ctx.stroke(); }
      // the yard round the work: stone blocks waiting (scaffold on), a timber stack (rising), paving studs (complete)
      if (x.stage !== 'foundation') {
        ctx.fillStyle = x.stage === 'complete' ? 'rgba(232,206,140,.85)' : 'rgba(185,174,147,.95)'; ctx.strokeStyle = 'rgba(74,66,50,.8)'; ctx.lineWidth = 0.8 * px;
        const k = x.stage === 'complete' ? YARD.length : x.stage === 'rising' ? 3 : 2;
        for (let i = 0; i < k; i++) { const y = YARD[i]; ctx.beginPath(); ctx.rect(x.x + y[0] * R, x.y + y[1] * R * FLATTEN, y[2] * R, y[3] * R * FLATTEN); ctx.fill(); ctx.stroke(); }
        if (x.stage === 'rising') { ctx.strokeStyle = 'rgba(138,90,43,.95)'; ctx.lineWidth = 2 * px; for (let i = 0; i < 3; i++) { ctx.beginPath(); ctx.moveTo(x.x - R * 0.62, x.y + R * (0.18 + i * 0.07) * FLATTEN); ctx.lineTo(x.x - R * 0.34, x.y + R * (0.24 + i * 0.07) * FLATTEN); ctx.stroke(); } }
      }
      n++;
      if (shown < x.share && s.mode === 'full') s.invalidate?.();
    }
    return n;
  }
  function line(ctx, pts, color, width, dash, px) {
    ctx.beginPath();
    for (let i = 0; i < pts.length; i++) (i ? ctx.lineTo(pts[i].x, pts[i].y) : ctx.moveTo(pts[i].x, pts[i].y));
    if (dash.length) { DASH[0] = dash[0] * px; DASH[1] = dash[1] * px; ctx.setLineDash?.(DASH); } else ctx.setLineDash?.(NO_DASH);
    ctx.strokeStyle = color; ctx.lineWidth = width; ctx.stroke();
    return 1;
  }
  const world = h => { const w = project(h.q, h.r); return { x: w.x, y: w.y }; };

  /** Every poll: compare with the last record, play what changed, and make the ground drawing's data. */
  function step(g) {
    const e = g?.economy;
    if (!e || !Array.isArray(e.sites)) { prev = g ?? null; if (sites.length || roads.length || ownRoad) { sites = []; roads = []; ownRoad = null; invalidate(); } return []; }
    if (!painterOff && typeof fx?.onPaint === 'function') painterOff = fx.onPaint('ground', painter);
    const mode = motionNow(), t = now();
    const events = economyEvents(prev, g);
    player = g.player;
    endedOff = mode === 'off' && !!g.result;
    if (endedOff) {
      pending = null;
      if (standing) { if (t < standing.until) for (const h of standing.handles) { try { h?.cancel?.(); } catch { /* gone */ } } standing = null; }
    }
    const ws = wordsOf();
    if (events.length) {
      // (the result screen waits for a completion seen happen — its banner —: not after a reload, not with effects off)
      const hold = mode !== 'off' && !!g.result && events.some(ev => ev.kind === 'complete' && (g.result.nations ?? []).includes(ev.nation));
      playEconomy(fx, events, { words: ws, mode, banner: args => { if (endedOff) return; pending = { args, turn: Number(g.turn), since: t, hold }; flush(); } });
      for (const ev of events) if (ev.kind === 'pct' && mode === 'full') lit.set(ev.nation, t + PULSE_S * 1000);
      if (lit.size) wake?.(PULSE_S * 1000 + 50);
    }
    // the carts: a glide over the tiles walked since the last poll (full motion only)
    const live = new Set();
    for (const c of e.caravans ?? []) {
      if (!c.hex) continue;
      live.add(c.id);
      const k = hk(c.hex), was = lastHex.get(c.id);
      if (was && was !== k && mode === 'full') {
        const ahead = lastRoute.get(c.id) ?? [];
        const j = ahead.findIndex(h => hk(h) === k);
        const walked = j > 0 ? ahead.slice(0, j + 1) : [(() => { const [q, r] = was.split(',').map(Number); return { q, r }; })(), c.hex];
        glides.set(c.id, { pts: walked.map(world), t0: t });
        // dust behind its wheels where it set off this turn
        try { fx.play('dust', { q: walked[0].q, r: walked[0].r, power: 0.25, color: c.nation === g.player ? null : NATION_FILL[c.nation], seed: `eco|trail|${c.id}|${k}` }); } catch { /* no engine */ }
        wake?.(GLIDE_S * 1000 + 50);
      }
      lastHex.set(c.id, k);
      lastRoute.set(c.id, Array.isArray(c.route) ? c.route : []);
    }
    for (const id of [...lastHex.keys()]) if (!live.has(id)) { lastHex.delete(id); lastRoute.delete(id); glides.delete(id); }
    // the ground: sites (with the ring's animation from the last share), roads ahead, the player's road
    const old = new Map(sites.map(x => [x.nation, x]));
    sites = e.sites.map(x => {
      const w = world(tileHex(x.p, x.q, x.tile)), o = old.get(x.nation), share = Math.min(1, Number(x.share) || 0);
      const from = o ? (o.share === share ? o.from : (mode === 'full' ? o.share : share)) : share;
      return { nation: x.nation, x: w.x, y: w.y, share, from, t0: o && o.share !== share ? t : (o?.t0 ?? 0), stage: siteStage(x.share, x.done), mine: x.nation === g.player, color: NATION_FILL[x.nation] ?? EARTH };
    });
    roads = (e.caravans ?? []).filter(c => Array.isArray(c.route) && c.route.length > 1).map(c => ({ mine: c.nation === g.player, color: `${NATION_FILL[c.nation] ?? '#cccccc'}d8`, pts: c.route.map(world) }));
    const own = (e.roads ?? []).find(r => r.own && Array.isArray(r.path));
    ownRoad = own && !g.result && !(e.caravans ?? []).some(c => c.nation === g.player) ? own.path.map(world) : null;
    invalidate();
    prev = g;
    return events;
  }
  let drawnKey = '';
  function invalidate() {
    const key = `${sites.map(x => `${x.nation}:${x.share}:${x.stage}`).join('|')}/${roads.map(r => r.pts.length).join(',')}/${ownRoad?.length ?? 0}/${roads.map(r => `${r.pts[0].x},${r.pts[0].y}`).join(';')}`;
    if (key === drawnKey) return;
    drawnKey = key;
    try { const m = fx?.map; if (m?.ambient) m.ambient(); else if (m?.tick) m.tick(); else m?.invalidate?.(); } catch { /* no map */ }
  }

  /** The site marker's inner HTML (its state's SVG and % chip). */
  function siteHtml(x, me = player) {
    const on = (lit.get(x.nation) ?? 0) > now();
    if (!on) lit.delete(x.nation);
    return siteInner(x, { player: me, lit: on });
  }

  /**
   * Where cart `c` stands on the screen: on its tile (`toScreen(worldX, worldY)` → {x, y} | null, the card's own on-screen
   * test). Its glide over the tiles it walked since the last poll is laid on top by `glide` (a `translate` of its node
   * only: the markers' HTML is not written anew every frame — the card compares it with what it wrote).
   */
  function cart(c, toScreen) {
    shownBy = toScreen;
    const w = project(c.hex.q, c.hex.r);
    return toScreen(w.x, w.y);
  }
  let shownBy = null;
  /** Every frame of the overlays' loop: each gliding cart's node in `root` moved from its tile to where it walks now. */
  function glide(root) {
    if (!glides.size || !root?.querySelector) return 0;
    const full = motionNow() === 'full', t = now();
    let n = 0;
    for (const [id, gl] of glides) {
      const el = root.querySelector(`[data-caravan="${id}"]`), k = (t - gl.t0) / (GLIDE_S * 1000);
      if (!full || k >= 1 || gl.pts.length < 2 || !shownBy) { glides.delete(id); if (el?.style) el.style.translate = ''; continue; }
      if (!el?.style) continue;
      const f = ease(Math.max(0, k)) * (gl.pts.length - 1), i = Math.min(gl.pts.length - 2, Math.floor(f)), u = f - i;
      const a = gl.pts[i], b = gl.pts[i + 1], end = gl.pts[gl.pts.length - 1];
      const p = shownBy(a.x + (b.x - a.x) * u, a.y + (b.y - a.y) * u), q = shownBy(end.x, end.y);
      // (char-motion, demo only behind its switch, Q-CM-7 (a): the cart jolts over the road as it glides; 0 = as before)
      const cmC = charMotion(), bump = cmC ? cmC.cartBump(k, id) : 0;
      el.style.translate = p && q ? `${(p.x - q.x).toFixed(1)}px ${(bump ? p.y - q.y - bump : p.y - q.y).toFixed(1)}px` : '';
      n++;
    }
    if (glides.size) wake?.(16);
    return n;
  }

  return {
    step, siteHtml, cart, glide,
    /** A cart's `data-eco`: the player's (gold rim) or a rival's. */
    cartOf: c => (c.nation === player ? 'mine' : 'rival'),
    /** True while a completion moment plays (or waits for the turn's toll) before the result screen. */
    holding: () => !!pending?.hold || now() < holdUntil,
    /** (tests) the waiting completion banner, if its turn's bell has come or the wait is over. */
    flush,
    /** (tests) what the ground draws now. */
    get ground() { return { sites, roads, ownRoad }; },
    painter,
    stop() { painterOff?.(); painterOff = null; offBell?.(); },
  };
}
