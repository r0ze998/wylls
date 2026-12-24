// The battle as a set piece (UX-DESIGN §8.3). people/battle.mjs paints the
// scene itself (figures, arrows, contact flashes, bars, numbers) as a pure
// function of a time; this file puts it on the page:
//
//   the rest of the map dims around the tile (a spotlight on the top canvas),
//     its labels make way and the HUD's corner pieces step back (`fx.piece`)
//   the scene fills the stage the HUD leaves free (battleLayout) and is drawn
//     above the dim at the display's frame rate, on the effects clock
//   each contact throws sparks and textured dust in both nations' colours,
//     shakes the world layer (never the HUD) and sounds
//   at the verdict a title stands over the scene in the winner's colour,
//     under the top strip and inside the free stage on every size of screen
//   afterwards the tile and its neighbours pulse in that colour; a camp that
//     was destroyed burns down
//   from far away, where figures cannot be read, crossed swords pulse on the
//     tile instead
//
// The scene keeps its 7.0 s (people/battle.mjs PHASE); a faster playback
// speed shortens everything together. Every cue is scheduled once, at the
// start, as a function of the clock, so a frozen or rewound clock (the demo
// switch) shows any frame of it.
//
// Reduced motion: no travel, particles or shake; the field as the fates left
// it is shown at once with the losses and the title. Effects off: the title
// and the two loss numbers only.
import { L, fmtNum } from '../../lang.mjs';
import { RADIUS, FLATTEN } from '../../map.mjs';
import { factionName, FATES, VERDICTS } from '../fi18n.mjs';
import { sideOutcome, verdictKey } from '../people/outcome.mjs';
import { PHASE, PLAYBACK, BATTLE_HITS, HIT_POWER, BATTLE_ABOVE, battlePlan, battleStage, battleFit, battleLayout, battleVerdict, paintBattle, preloadBattle, characterStandUnit, characterSpot, sideColors, crossedSwords } from '../people/battle.mjs';
import { doctrineBursts } from './doctrine.mjs';
import { span, lerp, inQuad, outCubic, outExpo, outBack, envelope } from './ease.mjs';
import { REDUCED_FADE } from './motion.mjs';
import { noise1, hashSeed } from './rand.mjs';
import { TONE, rgba, pageCovers } from './effects.mjs';
import { NARROW } from './safe.mjs';
import { hexMix } from './draw.mjs';
import { warpScene, warpReal, warpEnd } from '../people/warp.mjs';
import { skipControl } from './playback.mjs';
import { emit as busEmit } from './bus.mjs';

const TAU = Math.PI * 2;
/** Below this many screen px of hex radius the figures give way to the far view's mark. */
export const BATTLE_FAR_R = 17;
/** The zoom the camera takes when it flies to a battle. */
export const BATTLE_ZOOM = 2.1;
/** The room a focused scene leaves in its stage for the tilted board's stretch of what is drawn under its tile's centre (screen px; `battleFrame`). */
export const TILT_ROOM = 24;
/** The height kept over the scene for the verdict's title (screen px): wide stages, and narrow ones. */
export const TITLE_ROOM = Object.freeze({ wide: 128, narrow: 96 });

/** The dust a nation's line kicks up: earth with its colour in it (never grey). */
export const dustColors = col => (col.fill === NEUTRAL_DUST.of ? NEUTRAL_DUST.colors : [hexMix(col.fill, '#e4d3ab', 0.42), hexMix(col.fill, '#d6c296', 0.25), hexMix(col.light, col.fill, 0.35)]);
/** A camp has no nation's colour: its dust is warm earth (its leather mixed with pale dust read as grey smoke over a dimmed map). */
const NEUTRAL_DUST = Object.freeze({ of: sideColors(-1).fill, colors: Object.freeze(['#dcb27a', '#b98a4a', '#efd9ae']) });
/** What the map asks of a thing that stands on its tilted board (map.standAt), for the scene's figures and numbers; null on a flat one. */
const standOf = () => { const map = globalThis.__wyllsMap; return typeof map?.standAt === 'function' ? (x, y) => map.standAt(x, y) : null; };

/**
 * (fix-fml1b — owner r0ze 2026-12-06 22:05, Q-VPR541-1 (a)) The pieces of the page a battle the camera flies to is framed
 * clear of on a wide screen: the walletless demo's goal card. It is on no list of the HUD's (the effects ask the page what
 * lies at a word's place and never move it: #541), so the fight was framed in the middle of the map and the attacker's
 * final number and result tag ("−58 troops", "Bounced home"), wider than the running numbers, fell on the open card's
 * right edge and were not drawn (1440 × 900, verify-pr541 play-battle2). A phone, upright or held sideways, is left as
 * it was decided (Q-FML-2 (a)): a page under NARROW wide, and one under BATTLE_CLEAR_HEIGHT high (a large phone held
 * sideways, 844 × 390 or 932 × 430, has the wide layout with the card at the left: it is a phone all the same).
 */
export const BATTLE_CLEAR = Object.freeze(['#demo-goal']);
/** The air between such a piece and the stage cut clear of it, and the least width of a stage that is cut (screen px). */
export const BATTLE_CLEAR_GAP = 12, BATTLE_CLEAR_MIN = 520;
/** Below this height a page is a phone held sideways (the same line as fx/stage.mjs PLOT_FOLD_HEIGHT and the page's own SIDEWAYS rule, max-height 500 px). */
export const BATTLE_CLEAR_HEIGHT = 500;

/**
 * Stage `st` without the side columns that `boxes` (rectangles, client px) stand in, where a box reaches into the band
 * of heights `top`..`bottom` (the scene's numbers, figures and bars): a box left of the stage's middle cuts the left off,
 * one right of it the right. The stage itself when nothing reaches in, or when less than `min` px would be left.
 */
export function stageClearOf(st, boxes, { top, bottom, gap = BATTLE_CLEAR_GAP, min = BATTLE_CLEAR_MIN } = {}) {
  let left = st.left, right = st.left + st.width;
  const mid = (left + right) / 2;
  for (const b of boxes ?? []) {
    if (!b || !(b.right > st.left && b.left < st.left + st.width && b.bottom > top && b.top < bottom)) continue;
    if ((b.left + b.right) / 2 < mid) left = Math.max(left, b.right + gap); else right = Math.min(right, b.left - gap);
  }
  if ((left === st.left && right === st.left + st.width) || right - left < min) return st;
  return { ...st, left, right, width: right - left };
}

/** The shown boxes of BATTLE_CLEAR on a wide page (client px); none on a phone (narrow, or held sideways: short) or without a page. */
function clearBoxes(doc) {
  const view = doc?.defaultView;
  if (!doc?.querySelectorAll || !view || !((view.innerWidth ?? 0) >= NARROW) || !((view.innerHeight ?? 0) >= BATTLE_CLEAR_HEIGHT)) return [];
  const out = [];
  for (const sel of BATTLE_CLEAR) {
    let els = [];
    try { els = [...doc.querySelectorAll(sel)]; } catch { els = []; }
    for (const el of els) {
      if (!el || el.hidden) continue;
      let cs = null;
      try { cs = view.getComputedStyle?.(el) ?? null; } catch { cs = null; }
      if (cs && (cs.display === 'none' || cs.visibility === 'hidden')) continue;
      const r = el.getBoundingClientRect?.();
      if (r && r.width > 2 && r.height > 2) out.push({ left: r.left, top: r.top, right: r.right, bottom: r.bottom });
    }
  }
  return out;
}

/**
 * The stage a focused battle is sized to and where its tile's centre belongs on it (client px): the part of
 * the map the HUD leaves free while a set piece plays (its corner pieces step back: fx.css), with room for
 * the title over the scene and the strength bars under it — and, on a wide screen, beside the demo's open goal
 * card (`stageClearOf`; `clear`: that part's `{left, right}` when it was cut, for the title). Null without a page.
 */
export function battleFrame(fx) {
  // (measured now, not the quarter-second-old answer: the page may have just changed, e.g. a report left for the replay)
  const free = fx.free?.(true);
  const whole = free?.stage ?? free?.centre;
  if (!whole || !(whole.width > 40) || !(whole.height > 40)) return null;
  // (a tilted board draws what lies under a point of the picture larger than the layout's flat count: on the film's
  // frame, 1280 × 720, where the block fills the stage, the strength bars' names ran 15 px under the tab bar. Measured
  // there on the local test chain, 2026-10-11: 100 world px under the scene's centre were 229 screen px at zoom 2.1,
  // not 210. The block is laid out in a stage shorter by `TILT_ROOM`, and stands a quarter of that higher: the rest
  // of the room is under it, where the board stretches it)
  let tilted = false;
  try { const v = fx.view?.(); tilted = !!(v && fx.map?.standAt?.(v.x, v.y)); } catch { tilted = false; }
  const frameIn = st => {
    const title = st.width < 520 ? TITLE_ROOM.narrow : TITLE_ROOM.wide;
    const room = tilted ? Math.min(TILT_ROOM, st.height / 8) : 0;
    const layout = battleLayout(room > 0 ? { width: st.width, height: st.height - room } : st, { title });
    if (!layout) return null;
    const used = title + layout.above + layout.below;
    // the whole block (title, numbers, figures, bars) in the middle of the stage
    const top = st.top + Math.max(0, (st.height - used) / 2);
    return { stage: st, layout, title, x: st.left + st.width / 2, y: top + title + layout.above - room / 4, titleY: top + title / 2 };
  };
  const frame = frameIn(whole);
  if (!frame) return null;
  let boxes = [];
  try { boxes = clearBoxes(fx.doc ?? fx.map?.canvas?.ownerDocument ?? globalThis.document); } catch { boxes = []; }
  if (!boxes.length) return frame;
  // (the band the scene's own words and figures stand in: from the tops of the numbers to the names under the bars)
  const st = stageClearOf(whole, boxes, { top: frame.y - frame.layout.above, bottom: frame.y + frame.layout.below });
  if (st === whole) return frame;
  const cut = frameIn(st);
  return cut ? { ...cut, clear: { left: st.left, right: st.left + st.width } } : frame;
}
/** How dark the rest of the map goes: when the camera was sent there, and when the scene plays where the viewer already looks. */
export const BATTLE_DIM = Object.freeze({ focus: 0.66, passing: 0.42 });

const defaultTexts = () => ({
  lossText: n => L`−${fmtNum(n)} 兵`,
  numText: n => fmtNum(n),
  // (fi18n.mjs FATES itself: one vocabulary for an outcome, UX design 11.13)
  fateText: f => FATES[f] ?? null,
  nameText: side => sideName(side),
});

const sideName = side => {
  const g = [...(side?.groups ?? [])].sort((a, b) => b.before - a.before)[0];
  return !g ? '' : g.kind === 'camp' ? L`蛮族の野営地` : factionName(g.faction);
};

/**
 * The title of a clash for this viewer: `{title, sub, color, tone, won}` or
 * null when there is nothing to announce (nobody stood against the arrivals,
 * both sides remain, or the outcome is not known yet). The words follow the
 * fates of the record; `viewerFaction` only chooses whose words they are.
 *
 * One outcome word per result (UX design 13.6): the viewer's word is
 * people/outcome.mjs `verdictKey` of what became of the two sides
 * (`sideOutcome`), the very function the tag under each side's losses
 * (people/battle.mjs: the side's `fate`) and the report's stamp ask. So 撃退
 * stands only over attackers who left with troops (their tag says they
 * withdrew), and attackers of whom nothing is left are 壊滅 on their tag
 * under a title that says 勝利.
 */
export function verdictTitle(scene, viewerFaction = null) {
  // (live-playtest-1215, owner Q-LPT-5 (a): a clash between two other nations is 「シンダーが制す」 / "Cinder takes the field" —
  //  "Cinder wins" in the banner's large type read as the war's result; "wins" is kept for the war)
  const v = battleVerdict(scene);
  if (!['taken', 'cleared', 'held', 'ruin'].includes(v.kind)) return null;
  const plan = battlePlan(scene);
  const T = plan.tiles.find(x => x.idx === v.tile) ?? plan.tiles[0];
  const [A, D] = T.sides;
  const inA = viewerFaction !== null && A.groups.some(g => g.faction === viewerFaction);
  const inD = viewerFaction !== null && D.groups.some(g => g.faction === viewerFaction);
  const mine = inA && !inD ? 'attackers' : inD && !inA ? 'defenders' : null;
  const sub = L`${sideName(A)} 対 ${sideName(D)}`;
  const color = v.winner !== null ? sideColors(v.winner).fill : TONE.brass;
  if (mine) {
    const tile = scene.tiles.find(x => x.idx === T.idx) ?? scene.tiles[0];
    const side = mine === 'attackers' ? tile.attackers ?? [] : tile.defenders ?? [], other = mine === 'attackers' ? tile.defenders ?? [] : tile.attackers ?? [];
    const key = verdictKey({ own: sideOutcome(side.filter(x => x.faction === viewerFaction)), foe: sideOutcome(other), role: mine === 'attackers' ? 'attack' : 'defend' });
    // (both hold, or not known: nothing to announce)
    if (!['won', 'repelled', 'fell', 'turned'].includes(key)) return null;
    const won = key === 'won' || key === 'repelled';
    // (a keep's own defenders beaten by the viewer's nation, whose host stays on the keep's tile: said plainly under
    // the word, for this is where the hold of the keep begins. The record's own rows: nothing of the keep's troops
    // is left after the turn and the host stays; `v.winner` is the nation of the host that stays)
    const keepWon = key === 'won' && mine === 'attackers' && v.winner !== null && other.some(x => x.keep) && other.every(x => x.after === 0);
    return { title: VERDICTS[key], key, sub: keepWon ? L`砦の守備兵を破りました。${factionName(v.winner)}の軍勢が砦のマスを押さえています` : sub, color, tone: won ? 'win' : 'loss', won, verdict: v };
  }
  if (v.kind === 'ruin') return { title: VERDICTS.ruin, key: 'ruin', sub, color: TONE.brass, tone: 'loss', won: false, verdict: v };
  const name = v.winner !== null ? factionName(v.winner) : '';
  return { title: v.kind === 'cleared' ? VERDICTS.cleared : v.kind === 'held' ? L`${name}が守り切った` : L`${name}が制す`, key: v.kind, sub, color, tone: 'brass', won: null, verdict: v };
}

/** The spotlight: everything darkens but a soft disc around (x, y). */
function paintDim(ctx, s, x, y, radius, alpha) {
  if (alpha <= 0.004) return;
  const hw = s.size.width / 2 / s.zoom, hh = s.size.height / 2 / s.zoom;
  const rect = [s.view.x - hw - 8, s.view.y - hh - 8, hw * 2 + 16, hh * 2 + 16];
  // (the same picture from a still of it: wyl16-perf. A radial gradient over the whole stage is the costliest thing a
  // software rasteriser is asked for in a frame — 15–17 ms at 1440×900, measured — and the dim does not change while
  // the camera rests; its strength does, and that is the still's opacity, for every stop is a multiple of it)
  if (dimStill(ctx, x, y, radius, rect, alpha)) return;
  const g = ctx.createRadialGradient?.(x, y, radius * 0.62, x, y, radius * 1.75);
  if (g?.addColorStop) {
    g.addColorStop(0, rgba('#081210', 0)); g.addColorStop(0.5, rgba('#081210', alpha * 0.72)); g.addColorStop(1, rgba('#081210', alpha));
    ctx.fillStyle = g;
  } else ctx.fillStyle = rgba('#081210', alpha * 0.5);
  ctx.fillRect(rect[0], rect[1], rect[2], rect[3]);
}

/**
 * The dim at full strength, painted once into a canvas of the target's size through the target's own transform, then
 * laid over it at `alpha` (`globalAlpha`): the gradient's stops are 0, 0.72·a and a, so the still at a = 1 drawn at
 * opacity a is the same picture (to the rounding of one 8-bit step). Kept while the geometry is the same; a geometry
 * that changed in the last frame too (the camera flying in) is drawn directly, so a flight makes no stills.
 * Returns false where it cannot help (a context without a transform or canvas: the node tests' proxies).
 */
const DIM_STILL = { key: '', cv: null, seen: '' };
export function dimStill(ctx, x, y, radius, rect, alpha) {
  const m = ctx?.getTransform?.(), cv = ctx?.canvas;
  // (`globalThis.__wyllsPerf.dimStill = false`: the A/B seam of the performance checks)
  if (globalThis.__wyllsPerf?.dimStill === false) return false;
  if (!m || !cv || !(cv.width > 0) || !(cv.height > 0) || typeof ctx.drawImage !== 'function') return false;
  const key = [cv.width, cv.height, m.a, m.b, m.c, m.d, m.e, m.f, x, y, radius, ...rect].join(',');
  if (DIM_STILL.key !== key) {
    // (asked for twice in a row with the same geometry before a still is made)
    if (DIM_STILL.seen !== key) { DIM_STILL.seen = key; return false; }
    let c = DIM_STILL.cv;
    if (!c || c.width !== cv.width || c.height !== cv.height) {
      c = typeof globalThis.OffscreenCanvas === 'function' ? new globalThis.OffscreenCanvas(cv.width, cv.height) : globalThis.document?.createElement?.('canvas') ?? null;
      if (!c) return false;
      c.width = cv.width; c.height = cv.height;
    }
    const g = c.getContext?.('2d'), grad = g?.createRadialGradient?.(x, y, radius * 0.62, x, y, radius * 1.75);
    if (!g || !grad?.addColorStop) return false;
    g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, c.width, c.height);
    g.setTransform(m.a, m.b, m.c, m.d, m.e, m.f);
    grad.addColorStop(0, rgba('#081210', 0)); grad.addColorStop(0.5, rgba('#081210', 0.72)); grad.addColorStop(1, rgba('#081210', 1));
    g.fillStyle = grad; g.fillRect(rect[0], rect[1], rect[2], rect[3]);
    DIM_STILL.cv = c; DIM_STILL.key = key;
  }
  ctx.save();
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.globalAlpha *= alpha;
  ctx.drawImage(DIM_STILL.cv, 0, 0);
  ctx.restore();
  return true;
}
/** Let the dim's still go (the scene is over): its canvas is as large as the stage. */
export function dropDimStill() { if (DIM_STILL.cv) { DIM_STILL.cv.width = 0; DIM_STILL.cv.height = 0; } DIM_STILL.cv = null; DIM_STILL.key = ''; DIM_STILL.seen = ''; }

/** The far view's mark: crossed swords on a dark disc, a ring beating in the two sides' colours at each contact. */
function paintFar(ctx, s, T, ts, win) {
  const x = T.c.x, y = T.c.y, k = s.px;
  const inn = outBack(span(ts, 0.1, 0.5), 2), out = 1 - span(ts, PHASE.end - 0.5, PHASE.end);
  if (inn <= 0 || out <= 0) return;
  const colA = sideColors(T.sides[0].faction).fill, colB = sideColors(T.sides[1].faction ?? -1).fill;
  ctx.save();
  ctx.globalAlpha = out;
  for (let j = 0; j < BATTLE_HITS.length; j++) {
    const u = ts - BATTLE_HITS[j];
    if (u < 0 || u > 0.7) continue;
    const kk = u / 0.7, r = lerp(20, 62 * Math.sqrt(HIT_POWER[j]), outExpo(kk)) * k;
    ctx.strokeStyle = rgba(j % 2 ? colB : colA, (1 - kk) ** 1.5); ctx.lineWidth = lerp(5, 1.2, kk) * k;
    ctx.beginPath(); ctx.arc(x, y, r, 0, TAU); ctx.stroke();
    ctx.strokeStyle = rgba(TONE.white, 0.8 * (1 - span(kk, 0, 0.3))); ctx.lineWidth = 1.5 * k;
    ctx.beginPath(); ctx.arc(x, y, r, 0, TAU); ctx.stroke();
  }
  const beat = 1 + 0.1 * Math.max(0, ...BATTLE_HITS.map(h => { const u = ts - h; return u >= 0 && u < 0.25 ? 1 - u / 0.25 : 0; }));
  const r = 22 * k * inn * beat;
  const after = ts >= PHASE.fates + 0.3 && win ? span(ts, PHASE.fates + 0.3, PHASE.fates + 0.6) : 0;
  ctx.fillStyle = rgba('#0c1614', 0.92); ctx.beginPath(); ctx.arc(x, y, r, 0, TAU); ctx.fill();
  // the rim: half and half in the two sides' colours while it is fought, the holder's when it is decided
  ctx.lineWidth = 3 * k;
  ctx.strokeStyle = colA; ctx.beginPath(); ctx.arc(x, y, r, Math.PI / 2, Math.PI * 1.5); ctx.stroke();
  ctx.strokeStyle = colB; ctx.beginPath(); ctx.arc(x, y, r, -Math.PI / 2, Math.PI / 2); ctx.stroke();
  if (after > 0) { ctx.strokeStyle = rgba(win, after); ctx.beginPath(); ctx.arc(x, y, r, 0, TAU); ctx.stroke(); }
  ctx.strokeStyle = rgba(TONE.brassHi, 0.9); ctx.lineWidth = 1 * k; ctx.beginPath(); ctx.arc(x, y, r + 2.6 * k, 0, TAU); ctx.stroke();
  crossedSwords(ctx, x, y, r * 0.6);
  ctx.restore();
}

// ------------------------------------------------------------------ burn: a camp burns down
/**
 * `{…position (world x, y), size (world px of the fire's width), dur}`: fire
 * takes the tile, stands, and dies down to embers over a scorched mark;
 * smoke climbs for as long as it burns.
 */
export function burn(a, env) {
  const x = a.x, y = a.y, w = a.size ?? RADIUS * 0.9, dur = Math.max(1.2, a.dur ?? 3.2);
  const seed = hashSeed(env.seed);
  if (env.mode !== 'full') {
    return { layer: 'top', dur: 1.2, draw(ctx, s) {
      const o = envelope(s.t, 1.2, REDUCED_FADE, REDUCED_FADE);
      ctx.fillStyle = rgba('#1a120c', 0.5 * o); ctx.beginPath(); ctx.ellipse?.(x, y, w * 0.6, w * 0.6 * FLATTEN * 0.7, 0, 0, TAU); ctx.fill();
    } };
  }
  env.fx.emit('smoke', { x, y, z: w * 0.5, n: 26, seed: `${env.seed}|smoke`, t: env.now + 0.15, radius: w * 0.3, stagger: dur * 0.85, size: 1.5, life: 1.3, power: 1.2 });
  env.fx.emit('ember', { x, y, z: w * 0.3, n: 34, seed: `${env.seed}|ember`, t: env.now + 0.1, radius: w * 0.35, stagger: dur * 0.8, power: 1.5, size: 1.2 });
  env.fx.emit('spark', { x, y, z: w * 0.2, n: 14, seed: `${env.seed}|pop`, t: env.now + 0.05, power: 0.7, up: 1.2, colors: ['#ffd27a', '#ff8a3c', '#fff6dc'] });
  const tongues = Array.from({ length: 11 }, (_, i) => ({ ox: ((i / 10) - 0.5) * w * 0.86, h: 0.6 + 0.6 * ((i * 37) % 10) / 10, f: 2.4 + ((i * 13) % 7) * 0.4, ph: i * 1.7, wd: 0.13 + 0.07 * ((i * 7) % 5) / 4 }));
  /** One tongue: a teardrop that leans as it climbs, round at the foot. */
  const tongue = (ctx, bx, by, wd, hgt, sway) => {
    ctx.beginPath();
    ctx.moveTo(bx - wd, by);
    ctx.bezierCurveTo(bx - wd * 1.25, by - hgt * 0.38, bx - wd * 0.25 + sway * 0.5, by - hgt * 0.62, bx + sway, by - hgt);
    ctx.bezierCurveTo(bx + wd * 0.5 + sway * 0.5, by - hgt * 0.6, bx + wd * 1.25, by - hgt * 0.34, bx + wd, by);
    ctx.quadraticCurveTo(bx, by + wd * 0.7, bx - wd, by);
    ctx.closePath(); ctx.fill();
  };
  return { layer: 'top', dur, draw(ctx, s) {
    const t = s.t;
    const level = outCubic(span(t, 0, 0.3)) * (1 - inQuad(span(t, dur * 0.5, dur * 0.97)));
    // what it leaves: a scorched mark that stays to the end
    const char = ctx.createRadialGradient?.(x, y + w * 0.04, 0, x, y + w * 0.04, w * 0.62);
    const ca = 0.62 * span(t, 0.2, 1.2) * (1 - span(t, dur - 0.4, dur));
    if (char?.addColorStop) { char.addColorStop(0, rgba('#120c07', ca)); char.addColorStop(0.6, rgba('#17100a', ca * 0.7)); char.addColorStop(1, rgba('#17100a', 0)); ctx.fillStyle = char; } else ctx.fillStyle = rgba('#17100a', ca * 0.5);
    ctx.save(); ctx.translate(x, y + w * 0.04); ctx.scale(1, FLATTEN * 0.7); ctx.translate(-x, -(y + w * 0.04));
    ctx.beginPath(); ctx.arc(x, y + w * 0.04, w * 0.62, 0, TAU); ctx.fill(); ctx.restore();
    if (level <= 0.01) return;
    ctx.globalCompositeOperation = 'lighter';
    // the light it throws on the ground and into the air
    const flick = 0.85 + 0.15 * noise1(t * 9, seed & 255);
    const gl = ctx.createRadialGradient?.(x, y, 0, x, y, w * 1.7);
    if (gl?.addColorStop) { gl.addColorStop(0, rgba('#ff9a3c', 0.5 * level * flick)); gl.addColorStop(0.5, rgba('#e2553d', 0.18 * level * flick)); gl.addColorStop(1, rgba('#e2553d', 0)); ctx.fillStyle = gl; ctx.beginPath(); ctx.ellipse?.(x, y, w * 1.7, w * 1.7 * FLATTEN, 0, 0, TAU); ctx.fill(); }
    const halo = ctx.createRadialGradient?.(x, y - w * 0.45, 0, x, y - w * 0.45, w * 0.95);
    if (halo?.addColorStop) { halo.addColorStop(0, rgba('#ffb347', 0.34 * level * flick)); halo.addColorStop(1, rgba('#e2553d', 0)); ctx.fillStyle = halo; ctx.beginPath(); ctx.arc(x, y - w * 0.45, w * 0.95, 0, TAU); ctx.fill(); }
    // two passes: the red and orange body of the fire, then its yellow-white heart, smaller and lower
    for (const pass of [0, 1]) for (const [i, g] of tongues.entries()) {
      if (pass && i % 2) continue;
      const n = 0.55 + 0.45 * noise1(t * g.f + g.ph, i + 3 + pass * 17);
      const edge = 1 - (Math.abs(g.ox) / (w * 0.5)) ** 2 * 0.6;
      const hgt = w * (pass ? 0.72 : 1.35) * g.h * level * n * edge;
      const bx = x + g.ox * (pass ? 0.7 : 1), by = y + w * 0.05 - (1 - edge) * w * 0.05;
      const sway = noise1(t * 3.1 + g.ph, i + 40) * w * 0.16;
      const wd = w * g.wd * (0.8 + 0.3 * n) * (pass ? 0.62 : 1);
      const fill = ctx.createLinearGradient?.(0, by, 0, by - hgt);
      if (fill?.addColorStop) {
        if (pass) { fill.addColorStop(0, rgba('#fffbe6', 0.95 * level)); fill.addColorStop(0.5, rgba('#ffe08a', 0.7 * level)); fill.addColorStop(1, rgba('#ffb347', 0)); }
        else { fill.addColorStop(0, rgba('#ffc45a', 0.75 * level)); fill.addColorStop(0.35, rgba('#ff8a3c', 0.62 * level)); fill.addColorStop(0.75, rgba('#d8432b', 0.34 * level)); fill.addColorStop(1, rgba('#b02a1c', 0)); }
        ctx.fillStyle = fill;
      } else ctx.fillStyle = rgba('#ffb347', 0.4 * level);
      tongue(ctx, bx, by, wd, hgt, sway);
    }
  } };
}

/** The zoom the map's camera is on its way to (its view at rest), where the map says it; null otherwise. */
const aimZoom = fx => { try { const z = fx.map?.view?.zoom; return z > 0 ? z : null; } catch { return null; } };

const staged = new Map();   // "p,q" → the handles of the scene playing there
/**
 * Call off what this layer staged for one play (2026-11-17, ⑦: the page ends a scene of a pinned world it has left — app
 * endOtherWorldBattles — and its dimming, figures and title must not go on over the new world's map). Only that play's
 * handles: a later scene staged at the same place is another play and is left alone. True when something was called off.
 */
export function cancelStagedPlay(play) {
  let n = 0;
  for (const h of [...staged.values()]) if (h.play === play) { h.cancel(); n++; }
  return n > 0;
}

/**
 * Stage a playing scene (`startBattle`'s `{scene, t0, speed}`) on the
 * effects layer. Options: `focus` (the camera was sent there: a deeper
 * dim), `zoom` (the zoom the scene will be watched at; default the view's
 * now), `viewerFaction`, the three text functions, `seed`. Marks the play
 * `staged` so the map's own painter leaves it to this layer. Returns
 * `{cancel()}` or null when there is no mounted engine.
 */
export function stageBattle(fx, play, opts = {}) {
  const { focus = false, zoom = null, viewerFaction = null, lossText, fateText, numText, seed = null, mode = null, fly = true } = opts;
  const scene = play?.scene;
  if (!scene || !fx?.mounted) return null;
  const texts = { ...defaultTexts(), ...(lossText ? { lossText } : {}), ...(fateText ? { fateText } : {}), ...(numText ? { numText } : {}) };
  const plan = battlePlan(scene);
  // (wyl16-playback: a play on a bent clock — the notice's short playback, people/battle.mjs PLAYBACK — is drawn and
  //  cued through its warp; `speed` then only paces what is not the scene's own (the dim's fades, the title's stay))
  const warp = Array.isArray(play.warp) && play.warp.length ? play.warp : null;
  const speed = warp ? 2 : play.speed > 0 ? play.speed : 1;
  const t0 = warp ? warp[0][1] : plan.residents ? PHASE.deploy : 0;
  const dur = warp ? warpEnd(warp) : (PHASE.end - t0) / speed;
  const at = ts => (warp ? warpReal(warp, ts) : Math.max(0, (ts - t0) / speed));
  const sceneAt = t => (warp ? warpScene(warp, t) : t0 + t * speed);
  // (what this staging launched — particles, shakes — carries its tag: a skip takes it all off, fx/engine.mjs cut)
  const tag = `stage|${seed ?? `battle|${scene.p},${scene.q}@${scene.bell}`}|${(fx.clock?.now?.() ?? 0).toFixed(3)}`;
  const id = seed ?? `battle|${scene.p},${scene.q}@${scene.bell}`;
  const key = `${scene.p},${scene.q}`;
  staged.get(key)?.cancel();
  const handles = [];
  const keep = h => { if (h) handles.push(...(Array.isArray(h) ? h : [h])); };
  const level = mode ?? fx.motionLevel?.() ?? 'full';
  // (for the board, people/onstage.mjs: the scene is on stage from now for as long as its effect lasts on the effects
  // clock, which the demo switch can hold still or rewind, and no longer once it is cancelled)
  let off = false;
  const began = fx.clock?.now?.() ?? 0;
  const onStageFor = secs => () => { if (off) return false; const a = (fx.clock?.now?.() ?? 0) - began; return a >= 0 && a < secs; };
  const fights = plan.tiles.filter(T => T.fight);
  const main = fights[0] ?? plan.tiles[0];
  const title = fights.length ? verdictTitle(scene, viewerFaction) : null;
  const z = zoom ?? fx.view().zoom;
  // a battle the camera is sent to fills the stage the HUD leaves free; one that plays where the viewer already looks keeps to its tile
  const frame = focus ? battleFrame(fx) : null;
  const layout = frame?.layout ?? null;
  // on a phone even a battle in passing has the stage (the HUD's pieces and the notices step back, the other labels
  // go: fx.css, map.setPiece): there is no room beside them. The camera stays where it is.
  const takes = !!frame || (fx.doc?.defaultView?.innerWidth ?? Infinity) < NARROW;
  // (how wide the map is on screen: under a tilt the effects' canvas is wider than the picture)
  const fit = battleFit(fx.map?.size?.().width ?? fx.size().width);
  const stage = battleStage(main, z, fit, layout);
  play.staged = true;
  // (the characters' size on screen: their sheets come in the set that size calls for. A scene that plays where the
  // viewer already looks is watched at the zoom the camera is on its way to, not the one of a flight's frame it
  // was staged in: a sheet asked for at that frame's size was fetched in both sets)
  const zAim = zoom ?? aimZoom(fx) ?? z, aim = zAim === z ? stage : battleStage(main, zAim, fit, layout);
  preloadBattle(scene, characterStandUnit(aim.s, aim.rest, layout?.half > 0 ? layout.half / Math.max(0.05, zAim) : 0) * zAim);
  // the camera: the tile's centre where the whole block (title, numbers, figures, bars) sits in the middle of the stage
  if (frame && fly && fx.map?.flyTo && level !== 'off') {
    // (a tilted board says itself which view shows a point at a place on screen: map.viewShowing; a flat one is plain arithmetic)
    let to = null;
    try { to = fx.map.viewShowing?.({ x: stage.cx, y: stage.cy }, frame.x, frame.y, z) ?? null; } catch { to = null; }
    if (!to) {
      const sz = fx.size(), o = fx.anchor(0, 0), v = fx.view(), r = { left: o.x - (sz.width / 2 - v.x * v.zoom), top: o.y - (sz.height / 2 - v.y * v.zoom) };
      to = { x: stage.cx - (frame.x - r.left - sz.width / 2) / z, y: stage.cy - (frame.y - r.top - sz.height / 2) / z, zoom: z };
    }
    try { fx.map.flyTo(to, level === 'full' ? 500 : 1, { exact: true }); } catch { /* a map that cannot fly */ }
  }
  // the title stands over the scene: above the loss numbers, inside the free stage (the banner keeps it there)
  const titleY = (s, h) => {
    const c = s.anchor(stage.cx, stage.cy), px = stage.s * s.zoom;
    // (the loss numbers are screen-sized (LOSS_PX) over a figure that shrinks with the zoom: on a phone the band met
    // their tops; 18 px more air keeps them whole: the design review of 2026-10-24)
    const above = c.y - BATTLE_ABOVE * px - 36 - 18 - h / 2;
    const fr = (takes ? s.free.stage : null) ?? s.free.centre;
    return above - h / 2 >= fr.top ? above : Math.max(above, fr.top + h / 2 + 4);
  };
  // a number keeps on the free part of the screen (people/battle.mjs paintLosses asks)
  // (a scene that has the stage keeps off what stays, not off the pieces that stepped back for it: on a phone the
  // numbers were pushed under the figures by the hidden card of the turn)
  // (fix-maplabels — owner r0ze 2026-12-06 16:31, Q-FLP67-3 (a): a number is never moved aside onto the HUD's rows, the
  //  goal card, a notice or the drawer: it stands where it is struck, or is not drawn (null: people/battle.mjs paintLosses))
  const placer = s => (x, y, hw, hh) => { const a = s.anchor(x, y), w = hw * 2 * s.zoom, h = hh * 2 * s.zoom, put = takes && s.free.placeStage ? s.free.placeStage : s.free.place, at = put(a.x, a.y, w, h, 4); return at.moved || numberCovered(fx.doc, a, w, h, takes) ? null : { x, y }; };
  // the map's labels on the fight's tiles make way for as long as it plays; a battle the camera was sent to has the whole
  // stage (every other label goes and the HUD's corner pieces step back), one that plays in passing does not take it
  const tiles = plan.tiles.map(T => `${scene.p},${scene.q},${T.idx}`);

  if (level === 'off') {
    // numbers and the title only; the map's tokens stay as they are
    play.t0 = -1e9;
    for (const T of fights) for (const side of T.sides) if (side.loss) keep(fx.play('label', { x: T.c.x + side.sgn * RADIUS * 1.1, y: T.c.y, text: texts.lossText(side.loss), color: '#ffb7a3', size: 24, lift: 0.9, dur: 3, seed: `${id}|loss|${side.sgn}`, mode: level }));
    if (title) keep(fx.play('banner', { title: title.title, sub: title.sub, color: title.color, tone: title.tone, y: 0, dur: 2.8, seed: `${id}|title`, mode: level }));
    // (p1-live-w4-audio: effects off is not sound off — the battle is heard once, and its verdict; it was silent)
    fx.sound('clash', { seed: id, tag });
    if (title?.won) fx.sound('shimmer', { delay: 0.3, seed: id, tag }); else if (title?.won === false) fx.sound('drum', { delay: 0.3, seed: `${id}|lost`, level: 0.6, tag });
    const h = { play, cancel() { off = true; handles.forEach(x => x.cancel?.()); staged.delete(key); } };
    staged.set(key, h);
    return h;
  }

  if (level === 'reduced') {
    // the field as the fates left it, shown at once
    const hold = Math.min(4.2, Math.max(2.4, dur));
    keep(fx.add({ name: 'battle', layer: 'top', dur: hold, seed: id, mode: level, info: true, onEnd: dropDimStill, draw(ctx, s) {
      const o = envelope(s.t, hold, REDUCED_FADE, REDUCED_FADE);
      if (fights.length) paintDim(ctx, s, stage.cx, stage.cy, stage.s * (layout ? 3.3 : 2.4), (focus ? BATTLE_DIM.focus : BATTLE_DIM.passing) * o);
      ctx.globalAlpha = o;
      if (s.zoom * RADIUS < BATTLE_FAR_R) { for (const T of plan.tiles) if (T.fight) paintFar(ctx, s, T, PHASE.fates + 1, title?.color ?? null); }
      else paintBattle(ctx, play, { zoom: s.zoom, at: PHASE.fates + 1.5, top: true, fit: battleFit(s.stage?.width ?? s.size.width), layout, place: placer(s), up: standOf(), live: onStageFor(hold), ...texts });
    } }));
    keep(fx.piece('battle', { dur: hold, tiles, stage: takes }));
    if (title) keep(fx.play('banner', { title: title.title, sub: title.sub, color: title.color, tone: title.tone, vy: titleY, room: takes ? 'stage' : null, within: frame?.clear ?? null, dur: Math.min(hold, 2.8), seed: `${id}|title`, mode: level }));
    const h = { play, cancel() { off = true; handles.forEach(x => x.cancel?.()); staged.delete(key); } };
    staged.set(key, h);
    return h;
  }

  const now = fx.clock.now();
  const dim = fights.length ? (focus ? BATTLE_DIM.focus : BATTLE_DIM.passing) : 0;
  // 1. the rest of the map dims (first, so everything of the scene is drawn over it)
  if (dim > 0) keep(fx.add({ name: 'battle-dim', layer: 'top', dur, seed: id, onEnd: dropDimStill, draw(ctx, s) {
    if (s.zoom * RADIUS < BATTLE_FAR_R) return;
    const a = outCubic(span(s.t, 0, 0.5 / speed)) * (1 - inQuad(span(s.t, dur - 0.75 / speed, dur)));
    // a breath darker at each contact
    const ts = sceneAt(s.t);
    let punch = 0;
    for (const h of BATTLE_HITS) { const u = ts - h; if (u >= 0 && u < 0.3) punch = Math.max(punch, 1 - u / 0.3); }
    const st = battleStage(main, s.zoom, battleFit(s.stage?.width ?? s.size.width), layout);
    paintDim(ctx, s, st.cx, st.cy - st.s * 0.2, st.s * (layout ? 3.3 : 2.7), Math.min(0.85, dim * a * (1 + 0.12 * punch)));
  } }));
  keep(fx.piece('battle', { dur, tiles, stage: takes }));
  // 2. the scene itself
  keep(fx.add({ name: 'battle', layer: 'top', dur, seed: id, draw(ctx, s) {
    const ts = sceneAt(s.t);
    if (s.zoom * RADIUS < BATTLE_FAR_R) { for (const T of plan.tiles) if (T.fight) paintFar(ctx, s, T, ts, title?.color ?? null); return; }
    paintBattle(ctx, play, { zoom: s.zoom, at: ts, top: true, fit: battleFit(s.stage?.width ?? s.size.width), layout, place: placer(s), up: standOf(), live: onStageFor(dur), ...texts });
  } }));
  // 3. every contact: sparks in both colours, dust at both lines, the shake, the sound
  for (const T of fights) {
    const st = battleStage(T, z, fit, layout), s = st.s;
    const colA = sideColors(T.sides[0].faction), colB = sideColors(T.sides[1].faction);
    const dustA = dustColors(colA), dustB = dustColors(colB);
    BATTLE_HITS.forEach((h, j) => {
      // (a skipped playback starts at its result: the contacts before it are not thrown again)
      if (warp && h < t0) return;
      const p = HIT_POWER[j], t = now + at(h), sd = `${id}|${T.idx}|${j}`, last = j === BATTLE_HITS.length - 1;
      fx.emit('spark', { tag, x: st.cx, y: st.feet.y, z: s * 0.5, n: Math.round(16 * p), seed: `${sd}|a`, t, power: 0.85 * p, dir: 0, spread: Math.PI * 1.3, life: 1.05, colors: [colA.light, colA.fill, '#fff6dc'] });
      fx.emit('spark', { tag, x: st.cx, y: st.feet.y, z: s * 0.5, n: Math.round(16 * p), seed: `${sd}|b`, t, power: 0.85 * p, dir: Math.PI, spread: Math.PI * 1.3, life: 1.05, colors: [colB.light, colB.fill, '#fff6dc'] });
      fx.emit('spark', { tag, x: st.cx, y: st.feet.y, z: s * 0.5, n: Math.round(8 * p), seed: `${sd}|w`, t: t + 0.02, power: 1.5 * p, size: 0.6, life: 0.55, up: 0.5, colors: ['#fff6dc', '#ffe2a0'] });
      // dust at both lines, each in its own nation's colour: a skirt thrown back along the ground and a little hanging over the line
      for (const [side, dir, colors] of [[st.left, Math.PI, dustA], [st.right, 0, dustB]]) {
        fx.emit('dust', { tag, x: side.x, y: side.y + s * 0.16, n: Math.round(8 * p), seed: `${sd}|d${dir ? 1 : 0}`, t, radius: s * 0.4, power: 0.9 * p * (s / 46), up: 0.35, dir, spread: Math.PI * 1.1, size: s / 40, alpha: 0.85, colors });
        fx.emit('dust', { tag, x: side.x, y: side.y + s * 0.1, n: Math.round(2 * p), seed: `${sd}|h${dir ? 1 : 0}`, t: t + 0.04, radius: s * 0.45, power: 0.3 * p, up: 1.1, size: s / 36, alpha: 0.5, life: 1.2, stagger: 0.12, colors });
      }
      if (last) {
        fx.emit('shard', { tag, x: st.cx, y: st.feet.y, n: 9, seed: sd, t, radius: s * 0.2, power: 0.9, up: 0.8, size: 0.7 });
        fx.emit('ember', { tag, x: st.cx, y: st.feet.y, z: s * 0.4, n: 12, seed: sd, t: t + 0.03, radius: s * 0.3, power: 1.3, stagger: 0.2 });
      }
      // (WYL-16 roster, Q-W16R-2 a) each nation's line throws a little of its doctrine's material (fx/doctrine.mjs)
      for (const [side, line, dir] of [[T.sides[0], st.left, Math.PI], [T.sides[1], st.right, 0]]) {
        if (!(side.faction >= 0 && side.faction < 6)) continue;
        for (const b of doctrineBursts(side.faction, { x: line.x, y: line.y, z: s * 0.45, s, dir, t: t + 0.01, seed: `${sd}|${dir ? 'b' : 'a'}`, tag }, { power: p })) fx.emit(b.kind, b.opts);
      }
      // (WYL-16 roster, Q-W16R-5 a: the six leaders are the heroes) on the deciding blow the hero of the side that lands it
      // — its leader, behind its line (people/battle.mjs characterSpot) — throws a burst of its material and a ring of dust
      const heroSide = last && T.wins[j] ? T.sides[T.wins[j] < 0 ? 0 : 1] : null;
      const hero = heroSide?.character && heroSide.faction >= 0 && heroSide.faction < 6 ? characterSpot(st, heroSide.sgn, layout?.half > 0 ? layout.half / Math.max(0.05, z) : 0) : null;
      if (hero) {
        for (const b of doctrineBursts(heroSide.faction, { x: hero.x, y: hero.y, z: s * 0.7, s, dir: heroSide.sgn < 0 ? 0 : Math.PI, t: t + 0.04, seed: `${sd}|hero`, tag }, { power: 1.4, scale: 4 })) fx.emit(b.kind, b.opts);
        fx.emit('dust', { tag, x: hero.x, y: hero.y, n: 8, seed: `${sd}|hero|ring`, t: t + 0.04, radius: s * 0.5, ring: true, power: 0.8 * (s / 46), up: 0.25, size: s / 56, alpha: 0.45, colors: dustColors(sideColors(heroSide.faction)) });
      }
      // (the short playback: the exchanges come 0.27 s apart, so they only nudge (2 px, the engine's least) and the
      //  deciding blow is the one big shake — Nijman 2013: shake the impact that matters, not everything; Eiserloh 2016:
      //  amplitude falling with the square of what is left, on noise (fx/engine.mjs shakeAt). The full scene keeps its own)
      // (the hero's deciding blow is the strongest: the engine's cap, 8 px / 250 ms — still scaled by the player's setting.
      //  The short playback keeps its own tuned kill, wyl16-playback: one big shake of 6 px at 2.3 s)
      const shk = hero && !warp ? [8, 250] : warp ? [[2, 120], [2, 120], [2.5, 130], [6, 220]][j] : [[3, 150], [4, 160], [5, 180], [7.5, 240]][j];
      fx.shake(shk?.[0] ?? 4, shk?.[1] ?? 160, { seed: sd, delay: at(h), tag });
      fx.sound('clash', { delay: at(h), seed: sd, level: 0.7 + 0.3 * (p / 1.4), tag });
      if (last) fx.sound('drum', { delay: at(h) + 0.02, seed: sd, level: 0.8, tag });
    });
  }
  // 4. the verdict across the map, in the holder's colour
  if (title) {
    keep(fx.play('banner', { title: title.title, sub: title.sub, color: title.color, tone: title.tone, vy: titleY, room: takes ? 'stage' : null, within: frame?.clear ?? null, dur: Math.max(1.6, 2.5 / speed), delay: at(PHASE.fates + 0.3), seed: `${id}|title` }));
    if (title.won) fx.sound('shimmer', { delay: at(PHASE.fates + 0.3), seed: id, tag });
    // (p1-live-w4-audio: the viewer's own loss has its sound too — a second, lower drum after the deciding blow's, clear
    //  of the drum's own 600 ms gap at every playback speed)
    else if (title.won === false) fx.sound('drum', { delay: Math.max(at(PHASE.fates + 0.75), at(PHASE.fates) + 0.66), seed: `${id}|lost`, level: 0.6, tag });
    // 5. the aftermath: the tile and the land around it pulse in that colour
    if (title.verdict.winner !== null) {
      keep(fx.play('glow', { q: main.q, r: main.r, radius: 1, color: title.color, hold: 1.5 / speed + 0.3, delay: at(PHASE.fates + 0.75), seed: `${id}|after` }));
      keep(fx.play('ripple', { q: main.q, r: main.r, color: sideColors(title.verdict.winner).light, radius: 2.4, delay: at(PHASE.fates + 0.75), seed: `${id}|after` }));
    }
  }
  // 6. a destroyed camp burns down where it stood
  for (const T of fights) {
    const camp = T.sides[1].groups.find(g => g.kind === 'camp');
    if (!camp || !(camp.fate === 'Destroyed' || camp.after === 0)) continue;
    const st = battleStage(T, z, fit, layout);
    keep(fx.play('burn', { x: st.right.x + st.s * 0.45, y: st.cy + st.s * 0.1, size: st.s * 1.7, dur: 3.3 / speed + 0.4, delay: at(PHASE.fates + 0.12), seed: `${id}|burn|${T.idx}` }));
  }
  const h = { play, cancel() { off = true; handles.forEach(x => x.cancel?.()); fx.cut?.(tag); staged.delete(key); }, title, dur };
  // (wyl16-playback: the short playback can be skipped — a press of its Skip, Escape, or a press on the map —: what is
  //  still to come of it is taken off and the result stands at once, then leaves; the same record, the same numbers)
  if (warp && play.warp !== PLAYBACK.skipped) {
    h.skip = () => {
      if (off) return null;
      h.cancel();
      play.t0 = (globalThis.performance?.now?.() ?? Date.now()) / 1000;
      play.warp = PLAYBACK.skipped;
      busEmit('battle:skip', { play });
      return stageBattle(fx, play, { ...opts, fly: false });
    };
    keep(skipControl(fx, { dur: warpReal(warp, PHASE.fates + 1.5), skip: () => h.skip?.(), stage: takes }));
  }
  staged.set(key, h);
  return h;
}

/**
 * (fix-maplabels, Q-FLP67-3 (a)) Whether anything of the page but the map stands under a battle number's box (client px,
 * middle `a`, `w` × `h`): its corners, edges and middle. `stage`: the scene has the stage (the stepped-back pieces do not count).
 */
export function numberCovered(doc, a, w, h, stage = false) {
  if (!doc?.elementsFromPoint || !a) return false;
  const xs = [a.x - w / 2 + 2, a.x, a.x + w / 2 - 2], ys = [a.y - h / 2 + 2, a.y, a.y + h / 2 - 2];
  return xs.some(x => ys.some(y => pageCovers(doc, x, y, { stage })));
}

/** (wyl16-playback) Skip every short playback on stage now: its result at once. True when one was skipped. */
export function skipStaged() {
  let n = 0;
  for (const h of [...staged.values()]) if (typeof h.skip === 'function' && h.skip()) n++;
  return n > 0;
}
