// The five WIN PATHS' VICTORY MOMENTS (victory-moments, Week 4 item 1; spec canvas ch.2 「勝利の瞬間」, deferred there by
// ch.6 「相殺」 to Week 4): ~3 s between the win and the war's result screen, one look per path, in the winner's colour and
// crest, so a player tells WHICH path won — and whose — without reading:
//
//   economy      the great work's stepped monument rises tier by tier and is crowned with the crest; then the crest spreads
//                over the whole screen (「記念碑が完成し、地図全体にその国の紋章が映る」)
//   science      a pillar of light in the nation's colour stands in a night sky and the row of research buildings shines,
//                window by window (「その国の空に光の柱が立ち、研究の建物が一斉に輝く」)
//   territory    three flag castles: their flags turn to the nation's colour one by one, then its crest rises over them
//                with gold rays (「旗が一斉にその国の色に変わり、その国の紋章が上がる」)
//   exploration  the marker in the fog: its lamp fills with the nation's colour, a beam rises to the sky, the fog clears in
//                rings (「マーカーの光がその国の色で満ち、空へ伸びる」)
//   diplomacy    the council's half-circle of six banners: the winner's crest stands on the dais, the laurel closes round
//                it and a gold crown is set on it (「評議会の場にその国の紋章が立ち、冠が置かれる」)
//
// (judge-lines-d, owner Q-JL-9 a) …and a sixth, the TIME-UP RANKING moment — a war that reaches its last turn with no path
// complete is won by the ranking's first place (README; screens/demowar.mjs timeoutResult), and that win gets its moment too:
//   ranking      an hourglass runs out; a three-step podium rises, the 2nd and 3rd places' crests on the side steps, then the
//                first place's crest rises onto the tall middle step with gold rays (the steps carry 1 / 2 / 3 gold pips, no
//                numerals); its only words are the result screen's own "Final standings" / 「最終順位」 (goalhud TEXT standings)
//
// The only words are the path's own name, as the result screen's path line says it (goalhud.mjs TEXT pathName). No sound,
// no currency, nothing sent. Prefers-reduced-motion (fx/motion.mjs 'reduced'): the END frame only, held, no movement.
//
// Two parts:
//   PURE (no DOM, no clock): momentPlan(result, player) — which moments a result plays; momentTiming(); and the painter
//   drawVictoryFrame(ctx, path, nation, size, {t, lang, label}) — one frame of a moment on any 2D context (t = 1: the final
//   frame; the timelapse (item B) ends on it). Every shape is drawn with plain context calls (no Path2D, no images), so
//   it paints the same in a page, an OffscreenCanvas, or a recording context in a test.
//   PAGE: playMoment(doc, plan, {still, onEnd}) — the overlay over the result screen (skippable by a tap, a click or any
//   key, but not in its first 0.3 s; a ~0.9 veil and the page blurred under it), started by warresult-hud.mjs, which fetches this file only when a war is won (a lazy chunk of its own).
//
// Prior art (the 09:45 rule; links in reports/victory-moments.md): Unciv's VictoryScreenIllustrations (a picture per
// victory type, won / lost variants, a 1.2 s fade) and VictoryScreen ("You have won a [type] Victory!" / "[civ] has won
// a [type] Victory!": the type and the winner, nothing else); OpenFront's WinModal (a full-screen ceremony fetched lazily,
// played once — a seen flag — then back to the settled result popup); freeciv's common/victory.c (each victory condition
// its own ending: the space race ends at the ship's arrival). Taken: one picture per path, the winner's colour, the path's
// name as the only words, played once per result, then the result screen as it was.
// The ranking moment (judge-lines-d; links in the PR and reports/judge-lines-d.md): Unciv's Victory.kt milestone
// ScoreAfterTimeOut ("Have highest score after max turns" — the time victory is a victory type of its own, with the same
// victory screen as the others), freeciv's server/srv_main.c ("Game ended as the turn limit was exceeded." then
// rank_users(): the end turn ranks everyone), Unciv's VictoryScreenCivRankings (the end screen's rankings tab). Taken: the
// time-up first place is shown as a WIN, the same way as a path's, and the picture is the ranking itself (a podium), not a
// path's — the ranking's own word on the plate, the winner's crest on top.
import { NATION_FILL, NATION_DARK, NATION_ON, NATION_LIGHT } from '../../../permutation-server/web/frontier/palette.mjs';

/** The win paths that have a moment (the goal record's `result.paths[].path`). */
export const VM_PATHS = Object.freeze(['territory', 'science', 'economy', 'exploration', 'diplomacy']);
/** The paths' names — the result screen's own (goalhud.mjs TEXT.en / TEXT.ja `pathName`; a test holds them equal). */
export const VM_NAMES = Object.freeze({
  en: Object.freeze({ territory: 'Flag castles', science: 'Science', economy: 'Economy', exploration: 'Exploration', diplomacy: 'Diplomacy' }),
  ja: Object.freeze({ territory: '旗の城', science: '科学', economy: '経済', exploration: '探検', diplomacy: '外交' }),
});
/** (judge-lines-d) The time-up ranking's moment: not a win path (VM_PATHS stays the five), a segment `path` of its own. */
export const VM_RANKING = 'ranking';
/** Its plate: the result screen's own "Final standings" heading (goalhud.mjs TEXT.en / TEXT.ja `standings`; a test holds them equal). */
export const VM_RANK_NAMES = Object.freeze({ en: 'Final standings', ja: '最終順位' });
/** The pace: one path's moment, a second path's (a result won by two paths plays both), the hold at the end, the fade. */
export const VM_PACE = Object.freeze({ one: 3000, each: 2000, hold: 450, fade: 260, still: 2200, stillEach: 1500, loadWait: 1500, skipAfter: 300, eatClick: 700 });
/** (vm-veil-skip, owner Q-V751-1 a) The veil's dark base layer at full strength: ~0.9, so the page's words (council banner,
 *  goal card, toasts) do not read through the picture; the path's tint lies over it. */
export const VM_VEIL = 0.9;
/** (vm-veil-skip) …and the page under the overlay blurred (px, CSS backdrop-filter): at ~0.97 cover a bright word on a dark
 *  panel still shows as a faint trace (~2–3 %); blurred, it no longer reads as a word. Not part of drawVictoryFrame. */
export const VM_BLUR = 8;

const NATIONS = 6;
const isNation = n => Number.isInteger(n) && n >= 0 && n < NATIONS;
const clamp = x => (x < 0 ? 0 : x > 1 ? 1 : x);
/** The share of [a, b] that `t` has passed (0..1). */
const seg = (t, a, b) => clamp((t - a) / (b - a));
const easeOut = k => 1 - (1 - k) ** 3;
const easeInOut = k => (k < 0.5 ? 4 * k * k * k : 1 - (-2 * k + 2) ** 3 / 2);

/**
 * Which moments result `result` plays for the player of nation `player`: null for no result or no known path; a TIME-UP
 * (`result.timeout`) plays the ranking's moment alone (rankPlan) — never a path's, though its `paths` name the first
 * places' best paths; else `{key, segs: [{path, nations}], mine, nation}` — a path the player won first, then the others in the
 * record's order; `nation`: the first segment's first nation (whose colour leads); `key`: the result's own (the save
 * remembers it, so a reload does not play it again).
 */
export function momentPlan(result, player = null) {
  if (result?.timeout) return rankPlan(result, player);
  if (!result || !Array.isArray(result.paths)) return null;
  const segs = result.paths.filter(p => VM_PATHS.includes(p?.path) && Array.isArray(p.nations) && p.nations.some(isNation))
    .map(p => ({ path: p.path, nations: p.nations.filter(isNation) }));
  if (!segs.length) return null;
  segs.sort((a, b) => b.nations.includes(player) - a.nations.includes(player));
  const lead = segs[0].nations.includes(player) ? player : segs[0].nations[0];
  segs[0].nations.sort((a, b) => (b === lead) - (a === lead));
  return { key: `${result.bell ?? ''}:${result.state ?? ''}:${segs.map(s => `${s.path}=${s.nations.join('+')}`).join(',')}`, segs, mine: segs.some(s => s.nations.includes(player)), nation: lead };
}

/**
 * (judge-lines-d) The time-up ranking's plan: null without a first place in `result.ranks` (timeoutResult's rows); else one
 * segment `{path: 'ranking', nations: first places (the player's crest first), places: [2nd, 3rd]}` — the next two ranks'
 * nations (competition ranking: after a shared first the next rank is 3rd, which stands on the 2nd step), ≤ 3 crests a step.
 */
export function rankPlan(result, player = null) {
  const rows = (Array.isArray(result?.ranks) ? result.ranks : []).filter(r => isNation(r?.nation) && Number.isInteger(r?.rank) && r.rank >= 1);
  const first = rows.filter(r => r.rank === 1).map(r => r.nation).sort((a, b) => (b === player) - (a === player) || a - b);
  if (!first.length) return null;
  const below = [...new Set(rows.filter(r => r.rank > 1).map(r => r.rank))].sort((a, b) => a - b).slice(0, 2);
  const places = below.map(k => rows.filter(r => r.rank === k).map(r => r.nation).sort((a, b) => a - b).slice(0, 3));
  return { key: `${result.bell ?? ''}:${result.state ?? ''}:${VM_RANKING}=${first.join('+')}`, segs: [{ path: VM_RANKING, nations: first, places }], mine: first.includes(player), nation: first[0] };
}

/** How long each segment lasts (ms) and the whole moment, for `k` segments; `still`: reduced motion (end frames only). */
export function momentTiming(k, still = false) {
  const each = still ? (k > 1 ? VM_PACE.stillEach : VM_PACE.still) : (k > 1 ? VM_PACE.each : VM_PACE.one);
  return { each, total: k * each + (still ? 0 : VM_PACE.hold) };
}

// ------------------------------------------------------------------ the painter (pure: context calls only)
/** A #rrggbb colour with alpha `a`. */
function rgba(hex, a) {
  const n = parseInt(String(hex).slice(1), 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${Math.max(0, Math.min(1, a)).toFixed(3)})`;
}
const GOLD = '#e8c25a', GOLD_HI = '#fff1b8', INK = '#1d2a26', STONE = '#d8c7a0', STONE_DK = '#8c7a56';

function poly(ctx, pts) { ctx.beginPath(); pts.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y))); ctx.closePath(); }
function circle(ctx, x, y, r) { ctx.beginPath(); ctx.arc(x, y, Math.max(0.01, r), 0, Math.PI * 2); }
/** A soft glow: colour `c` at alpha `a` in the middle, nothing at radius `r`. */
function glow(ctx, x, y, r, c, a) {
  if (a <= 0 || r <= 0) return;
  const g = ctx.createRadialGradient?.(x, y, 0, x, y, r);
  if (g) { g.addColorStop(0, rgba(c, a)); g.addColorStop(0.45, rgba(c, a * 0.55)); g.addColorStop(1, rgba(c, 0)); ctx.fillStyle = g; } else ctx.fillStyle = rgba(c, a * 0.5);
  circle(ctx, x, y, r); ctx.fill();
}

/** Nation `n`'s sigil (people/avatar.mjs sigilPath's six shapes: circle, triangle, square, diamond, cross, hexagon) at (x, y), radius r. */
function sigil(ctx, n, x, y, r) {
  ctx.beginPath();
  switch (n) {
    case 0: ctx.arc(x, y, r, 0, Math.PI * 2); break;
    case 1: ctx.moveTo(x, y - 1.05 * r); ctx.lineTo(x + r, y + 0.8 * r); ctx.lineTo(x - r, y + 0.8 * r); ctx.closePath(); break;
    case 2: ctx.rect(x - 0.85 * r, y - 0.85 * r, 1.7 * r, 1.7 * r); break;
    case 3: ctx.moveTo(x, y - 1.1 * r); ctx.lineTo(x + r, y); ctx.lineTo(x, y + 1.1 * r); ctx.lineTo(x - r, y); ctx.closePath(); break;
    case 4: { const a = 0.33 * r; ctx.moveTo(x - a, y - r); ctx.lineTo(x + a, y - r); ctx.lineTo(x + a, y - a); ctx.lineTo(x + r, y - a); ctx.lineTo(x + r, y + a); ctx.lineTo(x + a, y + a); ctx.lineTo(x + a, y + r); ctx.lineTo(x - a, y + r); ctx.lineTo(x - a, y + a); ctx.lineTo(x - r, y + a); ctx.lineTo(x - r, y - a); ctx.lineTo(x - a, y - a); ctx.closePath(); break; }
    default: ctx.moveTo(x - 0.5 * r, y - 0.87 * r); ctx.lineTo(x + 0.5 * r, y - 0.87 * r); ctx.lineTo(x + r, y); ctx.lineTo(x + 0.5 * r, y + 0.87 * r); ctx.lineTo(x - 0.5 * r, y + 0.87 * r); ctx.lineTo(x - r, y); ctx.closePath();
  }
  ctx.fillStyle = NATION_ON[n] ?? '#fff'; ctx.fill();
  ctx.lineWidth = Math.max(0.6, r * 0.12); ctx.strokeStyle = NATION_DARK[n] ?? INK; ctx.stroke();
}

/** The nation's CREST: a heater shield in its colour, a gold rim, its sigil — centred on (x, y), `s` = the shield's half width. */
export function drawCrest(ctx, n, x, y, s, alpha = 1) {
  if (!isNation(n) || s <= 0 || alpha <= 0) return;
  ctx.save();
  ctx.globalAlpha *= alpha;
  const top = y - 1.05 * s, bot = y + 1.25 * s;
  ctx.beginPath();
  ctx.moveTo(x - s, top); ctx.lineTo(x + s, top); ctx.lineTo(x + s, y + 0.15 * s);
  ctx.quadraticCurveTo(x + s, y + 0.85 * s, x, bot); ctx.quadraticCurveTo(x - s, y + 0.85 * s, x - s, y + 0.15 * s); ctx.closePath();
  ctx.fillStyle = NATION_FILL[n]; ctx.fill();
  ctx.lineWidth = Math.max(1, s * 0.14); ctx.strokeStyle = GOLD; ctx.stroke();
  ctx.lineWidth = Math.max(0.6, s * 0.05); ctx.strokeStyle = NATION_DARK[n]; ctx.stroke();
  sigil(ctx, n, x, y + 0.02 * s, s * 0.5);
  ctx.restore();
}
/** Several nations' crests side by side (a shared win), the lead's first, centred on (x, y). */
function crests(ctx, ns, x, y, s, alpha = 1) {
  const k = ns.length, gap = s * 2.3;
  ns.forEach((n, i) => drawCrest(ctx, n, x + (i - (k - 1) / 2) * gap, y, i ? s * 0.82 : s, alpha));
}
/** Twelve rays round (x, y) (warvisuals-hud.mjs's victory ring, grown): gold, turning slowly with `t`. */
function rays(ctx, x, y, r0, r1, t, alpha, color = GOLD, upper = false) {
  if (alpha <= 0) return;
  ctx.save();
  ctx.globalAlpha *= alpha;
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2 + t * 0.6, w = 0.11;
    if (upper && Math.sin(a) > -0.2) continue;
    poly(ctx, [[x + Math.cos(a - w) * r0, y + Math.sin(a - w) * r0], [x + Math.cos(a) * r1, y + Math.sin(a) * r1], [x + Math.cos(a + w) * r0, y + Math.sin(a + w) * r0]]);
    ctx.fillStyle = rgba(color, 0.55); ctx.fill();
  }
  ctx.restore();
}
/** The veil over the page, tinted by the path. */
function veil(ctx, w, h, a, tint) {
  if (a <= 0) return;
  const g = ctx.createRadialGradient?.(w / 2, h * 0.45, Math.min(w, h) * 0.1, w / 2, h * 0.45, Math.max(w, h) * 0.75);
  // (over the live page: a ~0.9 dark base (VM_VEIL), so its words and panels do not read through — only the picture and
  // the plate do; was 0.6, see verify-pr751 Q-V751-1)
  ctx.fillStyle = rgba('#05090a', VM_VEIL * a); ctx.fillRect(0, 0, w, h);
  if (g) { g.addColorStop(0, rgba(tint, 0.72 * a)); g.addColorStop(1, rgba('#05090a', 0.8 * a)); ctx.fillStyle = g; } else ctx.fillStyle = rgba(tint, 0.75 * a);
  ctx.fillRect(0, 0, w, h);
}
/** The path's name on a plate (the moment's only words). */
function plate(ctx, text, w, h, u, a) {
  if (!text || a <= 0) return;
  ctx.save();
  ctx.globalAlpha *= a;
  const fs = Math.round(Math.max(15, Math.min(34, u * 0.05)));
  ctx.font = `700 ${fs}px ui-serif, Georgia, "Hiragino Mincho ProN", "Yu Mincho", serif`;
  const tw = ctx.measureText?.(text)?.width ?? text.length * fs * 0.6, pw = tw + fs * 2.2, ph = fs * 1.9, x = w / 2, y = h * 0.9;
  ctx.beginPath(); ctx.rect(x - pw / 2, y - ph / 2, pw, ph);
  ctx.fillStyle = 'rgba(18,28,25,.88)'; ctx.fill();
  ctx.lineWidth = 2; ctx.strokeStyle = GOLD; ctx.stroke();
  ctx.fillStyle = GOLD_HI; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText(text, x, y + fs * 0.04);
  ctx.restore();
}

/** The PATHS' tints (the veil's centre): gold earth, night blue, battle red-brown, fog grey-green, council purple. */
export const VM_TINT = Object.freeze({ economy: '#4a3a12', science: '#0d1d40', territory: '#3a1712', exploration: '#2b3a36', diplomacy: '#2c1838', ranking: '#2e2a1c' });

// ---- economy: the stepped monument, the crest spreading over everything
function economy(ctx, ns, w, h, u, t) {
  const n = ns[0], cx = w / 2, gy = h * (GYK - 0.02), tiers = 4, tw = u * 0.56, th = u * 0.075;
  // the crest spreads (behind the monument): a hex lattice of small crests, lit as a wave from the apex passes them
  const apexY = gy - tiers * th - u * 0.09, wave = easeInOut(seg(t, 0.55, 0.95)) * Math.hypot(w, h);
  if (wave > 0) {
    const s = u * 0.028, dx = s * 4.2, dy = s * 3.7;
    for (let row = -1, y = dy * 0.5; y < h + dy; row++, y += dy) for (let x = (row & 1 ? dx / 2 : 0); x < w + dx; x += dx) {
      const d = Math.hypot(x - cx, y - apexY);
      if (d > wave) continue;
      drawCrest(ctx, n, x, y, s, 0.38 * clamp((wave - d) / (u * 0.25)));
    }
  }
  // the ground and the monument's tiers, one by one
  ctx.fillStyle = rgba(STONE_DK, 0.55); ctx.fillRect(cx - tw * 0.75, gy, tw * 1.5, u * 0.02);
  for (let i = 0; i < tiers; i++) {
    const k = easeOut(seg(t, 0.06 + i * 0.1, 0.18 + i * 0.1));
    if (k <= 0) continue;
    const ww = tw * (1 - i * 0.2), y = gy - (i + 1) * th + (1 - k) * th * 0.6;
    ctx.save(); ctx.globalAlpha *= k;
    ctx.beginPath(); ctx.rect(cx - ww / 2, y, ww, th);
    ctx.fillStyle = STONE; ctx.fill(); ctx.lineWidth = Math.max(1, u * 0.004); ctx.strokeStyle = STONE_DK; ctx.stroke();
    ctx.fillStyle = NATION_FILL[n]; ctx.fillRect(cx - ww / 2, y + th * 0.62, ww, th * 0.2);
    for (let j = 1; j < 5; j++) { ctx.fillStyle = rgba(INK, 0.35); ctx.fillRect(cx - ww / 2 + (ww * j) / 5 - u * 0.004, y + th * 0.15, u * 0.008, th * 0.38); }
    ctx.restore();
  }
  // completion: the gold flash and the crest on the apex
  const done = seg(t, 0.47, 0.6);
  if (done > 0) {
    const fl = Math.sin(Math.PI * seg(t, 0.47, 0.72));
    if (fl > 0) glow(ctx, cx, apexY, u * 0.34, GOLD_HI, 0.75 * fl);
    rays(ctx, cx, apexY, u * 0.1, u * 0.24, t, done);
    crests(ctx, ns, cx, apexY - (1 - easeOut(done)) * u * 0.05, u * 0.065, done);
  }
}

// ---- science: the pillar of light, the research buildings shining
function science(ctx, ns, w, h, u, t) {
  const n = ns[0], cx = w / 2, gy = h * GYK;
  // the night sky's stars
  for (let i = 0; i < 40; i++) { const x = ((i * 137.5) % 100) / 100 * w, y = ((i * 71.3) % 100) / 100 * gy * 0.9; circle(ctx, x, y, u * (i % 3 ? 0.002 : 0.0035)); ctx.fillStyle = rgba('#dfe8ff', 0.5 + 0.3 * Math.sin(i + t * 6)); ctx.fill(); }
  // the pillar: from the ground up to the top of the sky, the nation's colour round a white core
  const up = easeOut(seg(t, 0.06, 0.42)), pw = u * 0.15, top = gy - up * gy;
  if (up > 0) {
    const g = ctx.createLinearGradient?.(cx - pw, 0, cx + pw, 0);
    if (g) { g.addColorStop(0, rgba(NATION_FILL[n], 0)); g.addColorStop(0.3, rgba(NATION_FILL[n], 0.75)); g.addColorStop(0.5, rgba('#ffffff', 0.95)); g.addColorStop(0.7, rgba(NATION_FILL[n], 0.75)); g.addColorStop(1, rgba(NATION_FILL[n], 0)); ctx.fillStyle = g; } else ctx.fillStyle = rgba(NATION_FILL[n], 0.8);
    ctx.fillRect(cx - pw, top, pw * 2, gy - top);
    glow(ctx, cx, gy - u * 0.04, pw * 1.8, NATION_LIGHT[n], 0.45 * up);
  }
  // the research buildings: a library, a domed observatory, a tower, each window lit in turn (the centre one under the pillar)
  const B = [[-0.36, 'tower'], [-0.2, 'library'], [0, 'dome'], [0.2, 'library'], [0.36, 'tower']];
  B.forEach(([dx, kind], i) => {
    const x = cx + dx * Math.min(w, u * 1.5), lit = seg(t, 0.38 + Math.abs(dx) * 0.6, 0.5 + Math.abs(dx) * 0.6), bw = u * (kind === 'dome' ? 0.16 : 0.11), bh = u * (kind === 'tower' ? 0.2 : 0.12);
    if (lit > 0) glow(ctx, x, gy - bh * 0.55, bw * 1.3, GOLD, 0.5 * lit);
    ctx.fillStyle = '#1b2440'; ctx.strokeStyle = '#4a5b8a'; ctx.lineWidth = Math.max(1, u * 0.003);
    ctx.beginPath(); ctx.rect(x - bw / 2, gy - bh, bw, bh); ctx.fill(); ctx.stroke();
    if (kind === 'dome') { ctx.beginPath(); ctx.arc(x, gy - bh, bw / 2, Math.PI, 0); ctx.closePath(); ctx.fill(); ctx.stroke(); }
    else if (kind === 'library') { poly(ctx, [[x - bw * 0.6, gy - bh], [x, gy - bh - bw * 0.35], [x + bw * 0.6, gy - bh]]); ctx.fill(); ctx.stroke(); }
    else { poly(ctx, [[x - bw * 0.5, gy - bh], [x, gy - bh - bw * 0.7], [x + bw * 0.5, gy - bh]]); ctx.fill(); ctx.stroke(); }
    const cols = kind === 'dome' ? 3 : 2, rows = kind === 'tower' ? 3 : 2;
    for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
      const on = lit >= (r * cols + c + 1) / (rows * cols + 1);
      ctx.fillStyle = on ? GOLD_HI : '#2c3a63';
      ctx.fillRect(x - bw / 2 + (bw * (c + 0.5)) / cols - u * 0.008, gy - bh + (bh * (r + 0.35)) / rows, u * 0.016, u * 0.022);
    }
    void i;
  });
  ctx.fillStyle = 'rgba(10,16,32,.9)'; ctx.fillRect(0, gy, w, h - gy);
  // the crest in the pillar
  const c = seg(t, 0.5, 0.72);
  if (c > 0) crests(ctx, ns, cx, h * 0.3 + (1 - easeOut(c)) * u * 0.08, u * 0.07, c);
}

// ---- territory: three castles, their flags turning, the crest rising
function castle(ctx, x, gy, s) {
  ctx.fillStyle = '#5b5346'; ctx.strokeStyle = '#2a2420'; ctx.lineWidth = Math.max(1, s * 0.04);
  ctx.beginPath(); ctx.rect(x - s * 0.7, gy - s * 0.9, s * 1.4, s * 0.9); ctx.fill(); ctx.stroke();
  ctx.beginPath(); ctx.rect(x - s * 0.32, gy - s * 1.55, s * 0.64, s * 0.7); ctx.fill(); ctx.stroke();
  for (let i = 0; i < 4; i++) { ctx.beginPath(); ctx.rect(x - s * 0.7 + i * s * 0.4, gy - s * 1.05, s * 0.22, s * 0.16); ctx.fill(); ctx.stroke(); }
  for (let i = 0; i < 3; i++) { ctx.beginPath(); ctx.rect(x - s * 0.32 + i * s * 0.24, gy - s * 1.7, s * 0.16, s * 0.15); ctx.fill(); ctx.stroke(); }
  ctx.fillStyle = '#1a1512'; ctx.beginPath(); ctx.arc(x, gy - s * 0.25, s * 0.2, Math.PI, 0); ctx.lineTo(x + s * 0.2, gy); ctx.lineTo(x - s * 0.2, gy); ctx.closePath(); ctx.fill();
}
function flag(ctx, n, color, x, y, s, wave, on) {
  ctx.strokeStyle = '#d9d2bf'; ctx.lineWidth = Math.max(1, s * 0.05);
  ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x, y - s * 1.1); ctx.stroke();
  const fy = y - s * 1.1, fw = s * 0.95, fh = s * 0.6, k = Math.sin(wave) * s * 0.07;
  ctx.beginPath(); ctx.moveTo(x, fy); ctx.quadraticCurveTo(x + fw * 0.5, fy - k, x + fw, fy + k); ctx.lineTo(x + fw, fy + fh + k); ctx.quadraticCurveTo(x + fw * 0.5, fy + fh - k, x, fy + fh); ctx.closePath();
  ctx.fillStyle = color; ctx.fill(); ctx.lineWidth = Math.max(0.8, s * 0.03); ctx.strokeStyle = on ? GOLD : 'rgba(0,0,0,.45)'; ctx.stroke();
  if (on) sigil(ctx, n, x + fw * 0.5, fy + fh * 0.5, fh * 0.28);
}
function territory(ctx, ns, w, h, u, t) {
  const n = ns[0], gy = h * GYK, cx = w / 2, span = Math.min(w * 0.33, u * 0.42);
  ctx.fillStyle = 'rgba(30,22,16,.75)'; ctx.fillRect(0, gy, w, h - gy);
  // the crest rises behind the middle castle, with the rays
  const rise = easeOut(seg(t, 0.52, 0.85)), cy = gy - u * 0.24 - rise * u * 0.2;
  rays(ctx, cx, cy, u * 0.09, u * (0.17 + 0.11 * rise), t, rise);
  // the three castles, the flags each turned to the winner's colour in turn (the others' colours before: grey-brown)
  const was = ['#8b8170', '#6f7d86', '#857266'];
  [-1, 0, 1].forEach((d, i) => {
    const x = cx + d * span, s = u * (d ? 0.1 : 0.13), turned = seg(t, 0.1 + i * 0.13, 0.2 + i * 0.13);
    castle(ctx, x, gy, s);
    flag(ctx, n, turned >= 1 ? NATION_FILL[n] : was[i], x, gy - s * 1.7, s, t * 18 + i, turned >= 1);
    if (turned > 0) glow(ctx, x + s * 0.45, gy - s * 2.5, s * (0.6 + 0.8 * Math.min(1, turned)), NATION_LIGHT[n], 0.6 * (turned < 1 ? 1 : 0.35));
  });
  if (rise > 0) crests(ctx, ns, cx, cy, u * 0.08, Math.min(1, rise * 1.5));
}

// ---- exploration: the marker in the fog, its lamp filling, the beam to the sky, the fog clearing
function exploration(ctx, ns, w, h, u, t) {
  const n = ns[0], cx = w / 2, gy = h * (GYK - 0.02), lampY = gy - u * 0.3, lr = u * 0.045;
  // the beam to the top, the rings
  const beam = easeOut(seg(t, 0.4, 0.68));
  if (beam > 0) {
    const bw = u * 0.05, top = lampY - beam * lampY;
    glow(ctx, cx, lampY, u * 0.2 * beam, NATION_FILL[n], 0.5 * beam);
    const g = ctx.createLinearGradient?.(0, lampY, 0, top);
    if (g) { g.addColorStop(0, rgba('#ffffff', 0.95)); g.addColorStop(0.25, rgba(NATION_FILL[n], 0.85)); g.addColorStop(1, rgba(NATION_FILL[n], 0.15)); ctx.fillStyle = g; } else ctx.fillStyle = rgba(NATION_FILL[n], 0.8);
    poly(ctx, [[cx - bw * 0.6, lampY], [cx + bw * 0.6, lampY], [cx + bw, top], [cx - bw, top]]); ctx.fill();
  }
  const ring = seg(t, 0.45, 1);
  for (let i = 0; i < 3; i++) { const k = (ring * 1.6 - i * 0.3); if (k <= 0 || k >= 1.3) continue; circle(ctx, cx, lampY, u * 0.08 + k * u * 0.45); ctx.lineWidth = Math.max(1, u * 0.006); ctx.strokeStyle = rgba(NATION_FILL[n], 0.55 * clamp(1.3 - k)); ctx.stroke(); }
  // the cairn and the standard
  poly(ctx, [[cx - u * 0.17, gy], [cx - u * 0.06, gy - u * 0.08], [cx + u * 0.07, gy - u * 0.07], [cx + u * 0.17, gy]]); ctx.fillStyle = '#6b6a5a'; ctx.fill();
  ctx.strokeStyle = '#d9d2bf'; ctx.lineWidth = Math.max(1.5, u * 0.008); ctx.beginPath(); ctx.moveTo(cx, gy - u * 0.07); ctx.lineTo(cx, lampY + lr); ctx.stroke();
  // the lamp: a glass ball filling from below with the nation's colour
  const fill = easeInOut(seg(t, 0.08, 0.4));
  circle(ctx, cx, lampY, lr); ctx.fillStyle = 'rgba(220,230,225,.25)'; ctx.fill();
  if (fill > 0) {
    ctx.save(); circle(ctx, cx, lampY, lr); ctx.clip();
    ctx.fillStyle = NATION_FILL[n]; ctx.fillRect(cx - lr, lampY + lr - fill * 2 * lr, lr * 2, fill * 2 * lr);
    ctx.restore();
    glow(ctx, cx, lampY, lr * (2 + 2.5 * fill), NATION_LIGHT[n], 0.55 * fill);
  }
  circle(ctx, cx, lampY, lr); ctx.lineWidth = Math.max(1, u * 0.005); ctx.strokeStyle = GOLD; ctx.stroke();
  // the pennant with the sigil
  const py = lampY + lr * 1.6, pw = u * 0.09;
  poly(ctx, [[cx, py], [cx + pw, py + u * 0.025], [cx, py + u * 0.05]]); ctx.fillStyle = NATION_FILL[n]; ctx.fill(); ctx.strokeStyle = NATION_DARK[n]; ctx.lineWidth = 1; ctx.stroke();
  // the fog: drifting banks that clear outwards from the marker
  const clear = u * 0.12 + easeOut(seg(t, 0.42, 0.95)) * Math.max(w, h) * 0.42;
  for (let i = 0; i < 70; i++) {
    const x = ((i * 97.3 + 13) % 100) / 100 * w + Math.sin(t * 3 + i) * u * 0.012, y = ((i * 61.7 + 29) % 100) / 100 * h, r = u * (0.1 + (i % 5) * 0.03);
    const d = Math.hypot(x - cx, y - lampY);
    if (d < u * 0.12) continue;
    const a = 0.42 * clamp((d - clear) / (u * 0.25));
    if (a > 0.01) glow(ctx, x, y, r, '#d4dcd6', a);
  }
  const c = seg(t, 0.62, 0.85);
  if (c > 0) crests(ctx, ns, cx, lampY - u * 0.2 - (1 - easeOut(c)) * u * 0.05, u * 0.06, c);
}

// ---- diplomacy: the council's half circle, the crest standing, the laurel, the crown
function crown(ctx, x, y, s) {
  poly(ctx, [[x - s, y], [x - s, y - s * 0.7], [x - s * 0.5, y - s * 0.25], [x, y - s * 0.95], [x + s * 0.5, y - s * 0.25], [x + s, y - s * 0.7], [x + s, y]]);
  ctx.fillStyle = GOLD; ctx.fill(); ctx.lineWidth = Math.max(1, s * 0.08); ctx.strokeStyle = '#8a6d00'; ctx.stroke();
  for (const dx of [-1, 0, 1]) { circle(ctx, x + dx * s * (dx ? 1 : 0), y - s * (dx ? 0.7 : 0.95), s * 0.13); ctx.fillStyle = GOLD_HI; ctx.fill(); }
  ctx.fillStyle = '#b0302d'; circle(ctx, x, y - s * 0.25, s * 0.12); ctx.fill();
}
function laurel(ctx, x, y, r, k) {
  const leaves = Math.round(9 * k);
  for (const side of [-1, 1]) for (let i = 0; i < leaves; i++) {
    const a = Math.PI / 2 + side * (0.5 + i * 0.27), lx = x + Math.cos(a) * r, ly = y + Math.sin(a) * r;
    ctx.save(); ctx.translate?.(lx, ly); ctx.rotate?.(a + side * 0.9);
    ctx.beginPath(); ctx.ellipse ? ctx.ellipse(0, 0, r * 0.16, r * 0.065, 0, 0, Math.PI * 2) : ctx.arc(0, 0, r * 0.1, 0, Math.PI * 2);
    ctx.fillStyle = '#6f8f3a'; ctx.fill(); ctx.lineWidth = 1; ctx.strokeStyle = '#3d5220'; ctx.stroke();
    ctx.restore();
  }
}
function diplomacy(ctx, ns, w, h, u, t) {
  const n = ns[0], cx = w / 2, gy = h * GYK, R = Math.min(w * 0.42, u * 0.5);
  // the council floor: a half-ring, the six seats' banners round it (the others dimmed once the winner stands)
  ctx.beginPath(); ctx.ellipse ? ctx.ellipse(cx, gy, R * 1.05, R * 0.3, 0, 0, Math.PI * 2) : ctx.arc(cx, gy, R, 0, Math.PI * 2); ctx.fillStyle = 'rgba(60,40,70,.55)'; ctx.fill(); ctx.lineWidth = 2; ctx.strokeStyle = rgba(GOLD, 0.5); ctx.stroke();
  const stand = easeOut(seg(t, 0.1, 0.45)), others = [0, 1, 2, 3, 4, 5].filter(k => !ns.includes(k)), seats = [...others.slice(0, 3), ...others.slice(3)];
  seats.forEach((k, i) => {
    const nl = Math.ceil(seats.length / 2), nr = seats.length - nl, a = i < nl ? Math.PI * (1.08 + (0.3 * (i + 0.5)) / nl) : Math.PI * (1.62 + (0.3 * (i - nl + 0.5)) / Math.max(1, nr)), x = cx + Math.cos(a) * R, y = gy + Math.sin(a) * R * 0.3, s = u * 0.07;
    ctx.save(); ctx.globalAlpha *= 1 - 0.45 * stand;
    ctx.strokeStyle = '#d9d2bf'; ctx.lineWidth = Math.max(1, u * 0.004); ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x, y - s * 2.4); ctx.stroke();
    poly(ctx, [[x - s * 0.45, y - s * 2.3], [x + s * 0.45, y - s * 2.3], [x + s * 0.45, y - s * 1.1], [x, y - s * 1.35], [x - s * 0.45, y - s * 1.1]]); ctx.fillStyle = NATION_FILL[k]; ctx.fill(); ctx.strokeStyle = NATION_DARK[k]; ctx.lineWidth = 1; ctx.stroke();
    sigil(ctx, k, x, y - s * 1.8, s * 0.22);
    ctx.restore();
  });
  // the dais and the winner's crest standing on it
  ctx.fillStyle = '#4a3a55'; ctx.beginPath(); ctx.rect(cx - u * 0.12, gy - u * 0.05, u * 0.24, u * 0.05); ctx.fill(); ctx.strokeStyle = GOLD; ctx.lineWidth = Math.max(1, u * 0.004); ctx.stroke();
  const cy = gy - u * 0.05 - u * 0.13 * stand - u * 0.02;
  if (stand > 0) crests(ctx, ns, cx, cy, u * 0.085 * (0.7 + 0.3 * stand), stand);
  const lk = seg(t, 0.38, 0.6);
  if (lk > 0) laurel(ctx, cx, cy + u * 0.015, u * 0.13, lk);
  // the crown, lowered onto the crest
  const ck = easeOut(seg(t, 0.55, 0.85));
  if (ck > 0) {
    const y = cy - u * 0.09 - (1 - ck) * u * 0.3;
    ctx.save(); ctx.globalAlpha *= Math.min(1, ck * 2); crown(ctx, cx, y, u * 0.06); ctx.restore();
    if (ck >= 1) rays(ctx, cx, y - u * 0.03, u * 0.07, u * 0.13, t, seg(t, 0.85, 1), GOLD_HI, true);
  }
}

// ---- ranking (judge-lines-d): the hourglass runs out, the podium rises, the first place's crest goes up on top
function hourglass(ctx, x, y, s, k) {
  // two glass bulbs (a frame top and bottom), the sand moving from the upper into the lower one as `k` goes 0 → 1
  ctx.fillStyle = STONE_DK; ctx.fillRect(x - s * 0.75, y - s * 1.12, s * 1.5, s * 0.14); ctx.fillRect(x - s * 0.75, y + s * 0.98, s * 1.5, s * 0.14);
  poly(ctx, [[x - s * 0.6, y - s * 0.98], [x + s * 0.6, y - s * 0.98], [x + s * 0.08, y], [x + s * 0.6, y + s * 0.98], [x - s * 0.6, y + s * 0.98], [x - s * 0.08, y]]);
  ctx.fillStyle = 'rgba(220,230,225,.16)'; ctx.fill(); ctx.lineWidth = Math.max(1, s * 0.06); ctx.strokeStyle = rgba(GOLD, 0.8); ctx.stroke();
  const up = 1 - k, lo = k;
  if (up > 0.01) { const yy = y - s * 0.98 * up; poly(ctx, [[x - s * 0.6 * up - s * 0.08 * (1 - up), yy], [x + s * 0.6 * up + s * 0.08 * (1 - up), yy], [x + s * 0.08, y - s * 0.02], [x - s * 0.08, y - s * 0.02]]); ctx.fillStyle = GOLD; ctx.fill(); }
  // (the lower bulb narrows to the neck: its sand, filling to ~0.8 of it, is a mound whose top is as wide as the glass there)
  if (lo > 0.01) { const f = 0.8 * lo, yy = y + s * 0.98 * (1 - f), hw = s * (0.08 + 0.52 * (1 - f)); poly(ctx, [[x - s * 0.6, y + s * 0.98], [x + s * 0.6, y + s * 0.98], [x + hw, yy + s * 0.06], [x, yy - s * 0.04], [x - hw, yy + s * 0.06]]); ctx.fillStyle = GOLD; ctx.fill(); }
  if (k > 0 && k < 1) { ctx.fillStyle = GOLD_HI; ctx.fillRect(x - s * 0.025, y, s * 0.05, s * 0.98 * (1 - lo * 0.9)); }
}
function ranking(ctx, ns, w, h, u, t, places = []) {
  const n = ns[0], cx = w / 2, gy = h * GYK, sw = u * 0.2, gap = u * 0.012;
  ctx.fillStyle = 'rgba(26,22,14,.75)'; ctx.fillRect(0, gy, w, h - gy);
  // the hourglass, up and to the side: the sand runs out first (time is up), then it fades a little
  hourglass(ctx, cx + Math.min(w * 0.36, u * 0.52), gy - u * 0.52, u * 0.06, easeInOut(seg(t, 0.03, 0.3)));
  // the three steps (2nd left, 1st middle, 3rd right), each rising from the ground in turn; gold pips 1 / 2 / 3 on its face
  const steps = [[0, 0.3, 1], [-1, 0.2, 2], [1, 0.14, 3]];
  const tops = steps.map(([d, hk, pips], i) => {
    const k = easeOut(seg(t, 0.2 + i * 0.06, 0.42 + i * 0.06)), x = cx + d * (sw + gap), sh = u * hk * k, top = gy - sh;
    if (k > 0) {
      ctx.beginPath(); ctx.rect(x - sw / 2, top, sw, sh);
      ctx.fillStyle = d ? STONE_DK : STONE; ctx.fill(); ctx.lineWidth = Math.max(1, u * 0.004); ctx.strokeStyle = rgba(INK, 0.6); ctx.stroke();
      ctx.fillStyle = rgba(GOLD, 0.9); ctx.fillRect(x - sw / 2, top, sw, Math.min(sh, u * 0.008));
      if (sh > u * 0.06) for (let p = 0; p < pips; p++) { circle(ctx, x + (p - (pips - 1) / 2) * u * 0.028, top + u * 0.045, u * 0.009); ctx.fillStyle = GOLD_HI; ctx.fill(); }
    }
    return { x, top, k };
  });
  // the 2nd and 3rd places' crests on the side steps (smaller), as their steps stand
  [1, 2].forEach(i => {
    const at = tops[i], who = (places[i - 1] ?? []).filter(isNation), c = seg(t, 0.44 + i * 0.05, 0.6 + i * 0.05);
    if (who.length && c > 0) crests(ctx, who, at.x, at.top - u * 0.07, u * (who.length > 1 ? 0.032 : 0.045), c * 0.9);
  });
  // the first place: a gold glow, the rays, its crest rising onto the middle step
  const rise = easeOut(seg(t, 0.58, 0.86)), top = tops[0].top, cy = top - u * 0.1 - (1 - rise) * u * 0.06;
  if (rise > 0) {
    glow(ctx, cx, cy, u * 0.26, NATION_LIGHT[n], 0.45 * rise);
    rays(ctx, cx, cy, u * 0.09, u * (0.16 + 0.08 * rise), t, rise);
    crests(ctx, ns, cx, cy, u * (ns.length > 1 ? 0.05 : 0.075), rise);
  }
}

/** The ground line's height share: lower in a wide frame, higher in a tall (phone) one so the picture sits mid-screen. */
let GYK = 0.72;
const SCENES = { economy, science, territory, exploration, diplomacy, ranking };

/**
 * ONE FRAME of path `path`'s moment for nation `nation` (a nation 0–5, or several: a shared win, the lead first) on 2D
 * context `ctx`, over `size` (`{w, h}` px, or one number for a square). `t` 0..1 (default 1 = the FINAL FRAME); `lang`
 * 'en' | 'ja' for the name plate, `label: false` without it, `veil: false` for a transparent background. Draws nothing and
 * returns false for an unknown path or no nation. (The timelapse — item B — ends on drawVictoryFrame(ctx, path, n, size).)
 * `path` 'ranking' (judge-lines-d): the time-up ranking's podium — `nation` the first places, `places` [2nd, 3rd] nations.
 */
export function drawVictoryFrame(ctx, path, nation, size, { t = 1, lang = 'en', label = true, veil: withVeil = true, places = [] } = {}) {
  const ns = (Array.isArray(nation) ? nation : [nation]).filter(isNation);
  const scene = SCENES[path];
  if (!ctx || !scene || !ns.length) return false;
  const w = typeof size === 'number' ? size : size?.w, h = typeof size === 'number' ? size : size?.h;
  if (!(w > 0 && h > 0)) return false;
  const u = Math.min(w, h * 1.1), k = clamp(t);
  GYK = h > w * 1.25 ? 0.6 : 0.72;
  ctx.save();
  if (withVeil) veil(ctx, w, h, easeOut(seg(k, 0, 0.12)), VM_TINT[path]);
  scene(ctx, ns, w, h, u, k, Array.isArray(places) ? places : []);
  const ln = lang === 'ja' ? 'ja' : 'en';
  if (label) plate(ctx, path === VM_RANKING ? VM_RANK_NAMES[ln] : VM_NAMES[ln][path], w, h, u, seg(k, 0.15, 0.3));
  ctx.restore();
  return true;
}

// ------------------------------------------------------------------ the page: the overlay
const CSS = `
#victory-moment{position:fixed;inset:0;z-index:250;cursor:pointer;touch-action:manipulation;opacity:1;transition:opacity ${VM_PACE.fade}ms ease;-webkit-backdrop-filter:blur(${VM_BLUR}px);backdrop-filter:blur(${VM_BLUR}px)}
#victory-moment canvas{position:absolute;inset:0;width:100%;height:100%;display:block}
#victory-moment.vm-out{opacity:0}
#victory-moment[data-vm-still="1"]{transition:none}
@media (prefers-reduced-motion:reduce){#victory-moment{transition:none}}
`;

/**
 * Play `plan` (momentPlan) over the page: a full-screen overlay (`#victory-moment`, aria-hidden: the result dialog under it
 * says the same in words), each segment's frames on a canvas, then gone; `onEnd()` once. `still`: reduced motion — each
 * segment's END frame, held (no movement, no fade). A tap, a click or any key (`skip()`) ends it — but not in its first
 * VM_PACE.skipAfter ms (0.3 s: a tap already on its way when the win lands; owner Q-V751-2 a); `stop()` ends it at once.
 * The press that ends it does nothing else: its own click (a tap's comes after the moment is gone) is taken by the emptied,
 * unseen overlay (`#victory-moment-catch`), which goes with it.
 * `lang`: the name plate's. `now` / `raf` can be given (tests). → `{stop, skip, el}`; `skip(how, at)` → true when it ended it.
 */
export function playMoment(doc, plan, { still = false, lang = 'en', onEnd = null, now = () => globalThis.performance?.now?.() ?? Date.now(), raf = null } = {}) {
  const win = doc?.defaultView ?? globalThis;
  let ended = false, frame = null, timer = null, el = null, cv = null, uncatch = null, caughtAt = 0;
  // (verify-pr766) `caught`: ended by a PRESS — that press's own click is still to come (a tap's: after the finger lifts),
  // and with the overlay gone it landed on the screen under it: measured on a phone, on the result screen's own "Skip",
  // whose whole reveal the same tap then skipped. So the overlay is not removed but emptied: no picture, no veil, no blur,
  // not `#victory-moment` any more — an unseen sheet that takes that one click and goes with it (or with the next press,
  // or after VM_PACE.eatClick ms when no click comes: a drag, a long press). `at`: when that press happened — on a page
  // that lags, the clicks of EARLIER taps can still be waiting; they are swallowed too and the sheet stays for its own.
  const end = (caught = false, at = 0) => {
    if (ended) return;
    ended = true;
    if (frame !== null) (win.cancelAnimationFrame ?? clearTimeout)(frame);
    clearTimeout(timer);
    win.removeEventListener?.('resize', size);
    if (caught === true && el) {
      const sheet = el; caughtAt = at;
      // (the canvas stays in it, emptied to 0 x 0: a mouse click is only fired when what was pressed is still on the page)
      if (cv) cv.width = cv.height = 0;
      sheet.id = 'victory-moment-catch';
      sheet.style.cssText = 'position:fixed;inset:0;z-index:250;opacity:0;overflow:hidden;touch-action:manipulation';
      const tm = setTimeout(() => uncatch?.(), VM_PACE.eatClick);
      uncatch = () => { uncatch = null; clearTimeout(tm); sheet.remove?.(); };
    } else el?.remove?.();
    const f = onEnd; onEnd = null; f?.();
  };
  const stop = () => { end(); uncatch?.(); };
  if (!doc?.createElement || !plan?.segs?.length) { end(); return { stop, skip: () => (end(), true), el: null }; }
  const t0 = now();
  // (a skip in the first 0.3 s is ignored — swallowed, not passed on: the screen under the overlay must not take it either;
  // `how` 'press' | 'click': the click of a press that began in those 0.3 s is ignored too, however late it comes.
  // `at`: when the input HAPPENED (the event's timeStamp, the same clock as performance.now) — a page busy painting the
  // first frames runs a tap's handler 0.2–0.3 s late, and the tap, not its handler, is what was too early; a press from
  // before the overlay (a tap already on its way at the win) counts as early too. No usable `at`: the handler's time.)
  let early = false;
  const skip = (how, at) => {
    if (ended) return true;
    const t = now(), when = Number.isFinite(at) && at <= t && at > t0 - 5_000 ? at : t;
    if (how === 'click' && early) { early = false; return false; }
    if (when - t0 < VM_PACE.skipAfter) { if (how === 'press') early = true; return false; }
    end(how === 'press', when); return true;
  };
  if (!doc.getElementById('victory-moment-style')) { const st = doc.createElement('style'); st.id = 'victory-moment-style'; st.textContent = CSS; doc.head?.appendChild(st); }
  el = doc.createElement('div');
  el.id = 'victory-moment';
  el.setAttribute('aria-hidden', 'true');
  el.dataset.vmPath = plan.segs[0].path; el.dataset.vmNation = String(plan.nation); el.dataset.vmMine = plan.mine ? '1' : '0';
  el.dataset.vmPaths = plan.segs.map(s => s.path).join('+'); el.dataset.vmStill = still ? '1' : '0'; el.dataset.vmPhase = '0';
  cv = doc.createElement('canvas');
  el.appendChild(cv);
  doc.body.appendChild(el);
  const ctx = cv.getContext?.('2d') ?? null;
  let W = 0, H = 0;
  function size() {
    const dpr = Math.min(2, win.devicePixelRatio || 1);
    W = win.innerWidth || 800; H = win.innerHeight || 600;
    cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr);
    ctx?.setTransform?.(dpr, 0, 0, dpr, 0, 0);
  }
  size();
  win.addEventListener?.('resize', size);
  // (after a press ended it the element is the unseen sheet: the press's own click — or the next press — goes with it)
  el.addEventListener('pointerdown', e => { e.preventDefault(); e.stopPropagation(); if (ended) uncatch?.(); else skip('press', e.timeStamp); });
  el.addEventListener('click', e => { e.preventDefault(); e.stopPropagation(); if (!ended) skip('click', e.timeStamp); else if (!(e.timeStamp + 1 < caughtAt)) uncatch?.(); });
  const { each, total } = momentTiming(plan.segs.length, still);
  const paint = (i, t) => {
    if (!ctx) return;
    ctx.clearRect(0, 0, W, H);
    const s = plan.segs[i];
    drawVictoryFrame(ctx, s.path, s.nations, { w: W, h: H }, { t, lang, places: s.places });
    // (the segment's own lead nation: the first crest it draws — nits-1216, D-verify-pr751-5)
    el.dataset.vmPhase = String(i); el.dataset.vmPath = s.path; el.dataset.vmNation = String(s.nations[0]);
  };
  const next = raf ?? (f => (win.requestAnimationFrame ?? (g => setTimeout(g, 16)))(f));
  if (still) {
    // (reduced motion: each segment's end frame, held; no frame loop, no fade)
    const show = i => { if (ended) return; if (i >= plan.segs.length) return end(); paint(i, 1); timer = setTimeout(() => show(i + 1), each); };
    show(0);
    return { stop, skip, el };
  }
  const tick = () => {
    frame = null;
    if (ended) return;
    const dt = now() - t0, i = Math.min(plan.segs.length - 1, Math.floor(dt / each));
    paint(i, Math.min(1, (dt - i * each) / (each * 0.92)));
    if (dt >= total) {
      el.classList.add('vm-out');
      timer = setTimeout(end, VM_PACE.fade);
      return;
    }
    frame = next(tick);
  };
  tick();
  return { stop, skip, el };
}
