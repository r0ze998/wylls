// The war's 1-second visuals on the walletless demo page (solo MVP PR 4, owner r0ze 2026-12-12 18:03 JST,
// wylls-solo-mvp-handoff.md §0-1 / §0-3 / §3 "PR 4"), only with ?war=1 (started by warpact-hud.mjs, the war's own lazy
// chunk — the first-load budget is not touched). VISUAL ONLY: reads the goal record (warvisuals.mjs, pure) and draws; it
// never writes the world, a save or a request. With Effects off / reduced motion nothing moves, scatters or shakes
// (fx/motion.mjs, the engine itself refuses); the still marks and the banners' words stay (they are information).
//
//   map (still, fx.onPaint('over'): over the land, its art and the chart's fog, under the hosts and the name plates)
//     alliance     a thick line between the two capitals, half in each nation's colour on a dark bed, a handshake sigil
//                  (two linked rings, map/relation.mjs's ally mark) at its middle; its last 3 turns: the turns left on a
//                  small disc beside the sigil (and a blink in full motion)
//     truce        the olive dashed arc (as diplomacyfx.mjs's council truce), a "‖" on its middle
//     offer        a thin dotted brass line and a "?" disc
//     betrayal     for 3 turns: the line broken at its middle, a jagged crack, the handshake split in two halves
//     joint attack a pin over the target castle with the turns to its arrival; came: a gold ring; missed: a grey ×
//     traitor/exile the dagger / chain badge (with turns left) over the nation's castle — and on its name plates and hosts
//                  (map/relation.mjs STATUS_MARKS, drawn by plates.mjs / units.mjs)
//     threat       per nation × path at its object (castles held / library seat / great work / marker / council seat):
//                  rising = one thin ring; near = a double ring with 4 ticks + the progress; check = a toothed thick ring
//                  + the turns left in a big number (or "!"), a light column for science and the marker; victory = a ring
//                  of rays. Shapes, not colour only (a greyscale still tells them apart).
//   moments (fx engine, motion-aware): the betrayal (the link splits from its middle, a red flash on the betrayed land,
//     a shake, the crossed swords where the two nations' hosts meet), a new alliance (two rings), the exile (a chain
//     drops), the last bell, a joint attack judged, a path reaching near / check (a ring) — and a living-world stage
//     reached (a ripple at its object).
//   banner (3 s, top of the map): one a look — check > betrayal > exile > last bell > other (#war-news, dressed as the
//     council banner #demo-council).
//   tiles: setPathLayer('war-living', …) — the existing variation art a stage still lacks (warvisuals.mjs livingTiles);
//     ?pathtiles=off: none.
//   chronicle: pactchron.mjs lines into FS.demoCastles; vision: FS.allySight (app.mjs adds the ally's sight to the fog).
import { shareWeight, warSightAll, pactLinks, statusMarks, allyNations, livingStages, livingChanges, livingTiles, threatsNow, threatRows, warEvents, pickBanner, bannerWords, anchorsOf, seatPoints, stageRank, WAR_TEXT } from './warvisuals.mjs';
import { pactEvents } from './pactchron.mjs';
import { outOfReach } from '../../screens/demowar.mjs';
// (Pot PR 4: the pot box's hook — who is on course to take the pot — lives in this lazy chunk too; it reads this file's record)
import { startPotBox } from './potbox-hud.mjs';
import { setPathLayer, pathTileState, pathTilesNow } from '../../../permutation-server/web/frontier/map/pathtiles.mjs';
import { setStatusMarks, paintRelationBadge, paintStatusBadge } from '../../../permutation-server/web/frontier/map/relation.mjs';
import { paintGlyph } from '../../../permutation-server/web/frontier/map/glyphs.mjs';
import { NATION_FILL, NATION_DARK } from '../../../permutation-server/web/frontier/palette.mjs';
import { tileHex } from '../../../permutation-server/web/frontier/fgeo.mjs';
import { project, RADIUS as R, FLATTEN } from '../../../permutation-server/web/map.mjs';

const TAU = Math.PI * 2;
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
/** The palette: brass (pacts), olive (truce), ember (betrayal, check), amber (rising), gold (victory), ink. */
export const WAR_TONE = Object.freeze({ brass: '#c9a24a', brassHi: '#f0d48a', brassLo: '#7d6428', olive: '#8fa35a', oliveHi: '#c9d98e', oliveLo: '#4f5d2a', ember: '#e2553d', emberLo: '#7a1d14', amber: '#f0a830', gold: '#ffd24d', grey: '#9a968c', ink: '#0c1614', ivory: '#f4efe0' });
/** How often the record is read (ms). */
export const LOOK_MS = 700;
/** The banner stands this long (ms; handoff: 3 s). */
export const BANNER_MS = 3000;
/** The betrayal's shake (px, ms) — the engine clamps it and drops it under reduced motion or "Screen shake: off". */
export const BETRAY_SHAKE = Object.freeze([6, 230]);
/** The betrayal's composition (s): the link splitting, then the flash on the betrayed land. */
export const BETRAY_SECS = 1.6;
/** The pause between two pulses (ms): a breath every few seconds, not a map repainting without rest (wyl16-perf). */
export const PULSE_GAP_MS = 2400;
/** Never smaller than this many screen px (far views). */
const MIN_PX = { sigil: 13, ring: 26, text: 15, big: 24 };

// ------------------------------------------------------------------ drawing helpers (canvas, world units; `px` = 1 screen px)
function line(ctx, ax, ay, bx, by) { ctx.beginPath(); ctx.moveTo(ax, ay); ctx.lineTo(bx, by); ctx.stroke(); }
function disc(ctx, x, y, r, fill, stroke = null, w = 1) { ctx.beginPath(); ctx.arc(x, y, r, 0, TAU); ctx.fillStyle = fill; ctx.fill(); if (stroke) { ctx.strokeStyle = stroke; ctx.lineWidth = w; ctx.stroke(); } }
function text(ctx, s, x, y, size, { fill = WAR_TONE.ivory, stroke = WAR_TONE.ink, weight = 800 } = {}) {
  ctx.font = `${weight} ${size}px system-ui, -apple-system, sans-serif`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.lineJoin = 'round'; ctx.strokeStyle = stroke; ctx.lineWidth = size * 0.22; ctx.strokeText(s, x, y); ctx.fillStyle = fill; ctx.fillText(s, x, y);
}
const ground = (ctx, x, y, r) => { ctx.beginPath(); ctx.ellipse?.(x, y, r, r * FLATTEN, 0, 0, TAU); };
/** A jagged crack across (x, y), perpendicular to the direction (dx, dy), `h` long. */
function crack(ctx, x, y, dx, dy, h) {
  const L = Math.hypot(dx, dy) || 1, nx = -dy / L, ny = dx / L, ux = dx / L, uy = dy / L;
  ctx.beginPath();
  for (let i = 0; i <= 6; i++) { const k = i / 6 - 0.5, side = i % 2 ? 0.22 : -0.22; const px = x + nx * k * h + ux * side * h * 0.35, py = y + ny * k * h + uy * side * h * 0.35; if (i) ctx.lineTo(px, py); else ctx.moveTo(px, py); }
  ctx.stroke();
}
/** The handshake sigil: map/relation.mjs's ally badge (two linked rings) on a brass rim; `split` > 0 draws it broken in two halves apart. */
function handshake(ctx, x, y, size, px, { split = 0, alpha = 1 } = {}) {
  if (!split) { disc(ctx, x, y, size * 0.62, WAR_TONE.brassLo); paintRelationBadge(ctx, 'ally', x, y, size, { k: px, alpha }); return; }
  for (const side of [-1, 1]) {
    ctx.save(); ctx.globalAlpha = alpha;
    ctx.beginPath(); ctx.rect(side < 0 ? x - size - split : x + split, y - size, size, size * 2); ctx.clip();
    ctx.translate(side * split, side * split * 0.4);
    paintRelationBadge(ctx, 'ally', x, y, size, { k: px, alpha });
    ctx.restore();
  }
  ctx.strokeStyle = WAR_TONE.ember; ctx.lineWidth = 2.4 * px; crack(ctx, x, y, 1, 0, size * 1.1);
}

/** (Pot PR 2) An alliance's share as a small number ("35%") on a dark tab at (x, y); `void`: struck out (a betrayal voided it). */
function shareTag(ctx, x, y, share, px, { void: gone = false } = {}) {
  const size = Math.max(R * 0.32, MIN_PX.text * px), w = size * 2.3, h = size * 1.25;
  ctx.save();
  ctx.fillStyle = WAR_TONE.ink; ctx.strokeStyle = gone ? WAR_TONE.ember : WAR_TONE.brassHi; ctx.lineWidth = 1.4 * px;
  ctx.beginPath(); ctx.rect(x - w / 2, y - h / 2, w, h); ctx.fill(); ctx.stroke();
  text(ctx, `${share}%`, x, y + 0.5 * px, size, { fill: gone ? WAR_TONE.ember : WAR_TONE.brassHi });
  if (gone) { ctx.strokeStyle = WAR_TONE.ember; ctx.lineWidth = 2.4 * px; line(ctx, x - w * 0.42, y + h * 0.3, x + w * 0.42, y - h * 0.3); }
  ctx.restore();
}

/** The still pact marks (pactLinks) and the castles' status badges. → things drawn. */
export function paintPacts(ctx, m, s, { seats = [], status = null } = {}) {
  const px = s?.px ?? 1;
  let n = 0;
  for (const o of m.offers) {
    ctx.globalAlpha = o.own ? 0.95 : 0.6; ctx.strokeStyle = WAR_TONE.brassHi; ctx.lineWidth = 2.2 * px; ctx.setLineDash?.([2 * px, 6 * px]); ctx.lineCap = 'round';
    line(ctx, o.ax, o.ay, o.bx, o.by); ctx.setLineDash?.([]); ctx.lineCap = 'butt';
    const mx = (o.ax + o.bx) / 2, my = (o.ay + o.by) / 2, r = Math.max(R * 0.22, MIN_PX.sigil * px) * 0.7;
    ctx.globalAlpha = 1; disc(ctx, mx, my, r, WAR_TONE.ink, WAR_TONE.brassHi, 1.6 * px); text(ctx, '?', mx, my + 0.5 * px, r * 1.5, { fill: WAR_TONE.brassHi });
    n++;
  }
  for (const l of m.links) {
    const mx = (l.ax + l.bx) / 2, my = (l.ay + l.by) / 2;
    if (l.kind === 'truce') {
      const len = Math.hypot(l.bx - l.ax, l.by - l.ay), cx = mx, cy = my - len * 0.12;
      ctx.globalAlpha = l.own ? 0.6 : 0.4; ctx.strokeStyle = WAR_TONE.oliveLo; ctx.lineWidth = 6 * px;
      ctx.beginPath(); ctx.moveTo(l.ax, l.ay); ctx.quadraticCurveTo?.(cx, cy, l.bx, l.by); ctx.stroke();
      ctx.globalAlpha = 1; ctx.strokeStyle = WAR_TONE.oliveHi; ctx.lineWidth = 3 * px; ctx.setLineDash?.([9 * px, 6 * px]); ctx.stroke(); ctx.setLineDash?.([]);
      const r = Math.max(R * 0.2, MIN_PX.sigil * px) * 0.7, sy = my - len * 0.06;
      disc(ctx, mx, sy, r, WAR_TONE.oliveLo, WAR_TONE.oliveHi, 1.5 * px); ctx.strokeStyle = WAR_TONE.ivory; ctx.lineWidth = 2 * px; line(ctx, mx - r * 0.28, sy - r * 0.5, mx - r * 0.28, sy + r * 0.5); line(ctx, mx + r * 0.28, sy - r * 0.5, mx + r * 0.28, sy + r * 0.5);
      if (l.blink) leftDisc(ctx, mx + r * 1.6, sy, l.left, px, WAR_TONE.olive);
    } else {
      // a dark bed, then each half in its nation's colour, then a thin ivory core: thick and two-coloured (handoff PR 4)
      // (Pot PR 4, spec ch.6 「取り分の線」: the line's weight tells the share — 20 % thin, 35 % as before, 50 % thick)
      const w = (l.own ? 13 : 10) * px * shareWeight(l.share);
      ctx.globalAlpha = 0.85; ctx.strokeStyle = WAR_TONE.ink; ctx.lineWidth = w + 4 * px; ctx.lineCap = 'round'; line(ctx, l.ax, l.ay, l.bx, l.by);
      ctx.globalAlpha = 1; ctx.lineWidth = w;
      ctx.strokeStyle = NATION_FILL[l.a] ?? WAR_TONE.brass; line(ctx, l.ax, l.ay, mx, my);
      ctx.strokeStyle = NATION_FILL[l.b] ?? WAR_TONE.brass; line(ctx, mx, my, l.bx, l.by);
      ctx.strokeStyle = 'rgba(255,250,235,.85)'; ctx.lineWidth = 1.4 * px; line(ctx, l.ax, l.ay, l.bx, l.by); ctx.lineCap = 'butt';
      const size = Math.max(R * 0.7, 34 * px);
      handshake(ctx, mx, my, size, px);
      if (l.blink) leftDisc(ctx, mx + size * 0.85, my - size * 0.45, l.left, px, WAR_TONE.brass);
      // (Pot PR 2, spec ch.3 「地図の見え方」: the alliance's share, a small number beside the handshake)
      if (l.share) shareTag(ctx, mx, my + size * 0.95, l.share, px);
    }
    n++;
  }
  for (const b of m.broken) {
    const mx = (b.ax + b.bx) / 2, my = (b.ay + b.by) / 2, dx = b.bx - b.ax, dy = b.by - b.ay, L = Math.hypot(dx, dy) || 1;
    const gap = Math.min(L * 0.28, R * 2.2), ux = dx / L, uy = dy / L, fade = Math.max(0.45, 1 - b.age * 0.15);
    ctx.globalAlpha = 0.8 * fade; ctx.strokeStyle = WAR_TONE.ink; ctx.lineWidth = 14 * px; ctx.lineCap = 'round';
    line(ctx, b.ax, b.ay, mx - ux * gap, my - uy * gap); line(ctx, mx + ux * gap, my + uy * gap, b.bx, b.by);
    ctx.globalAlpha = fade; ctx.strokeStyle = WAR_TONE.ember; ctx.lineWidth = 9 * px; ctx.setLineDash?.([16 * px, 6 * px]);
    line(ctx, b.ax, b.ay, mx - ux * gap, my - uy * gap); line(ctx, mx + ux * gap, my + uy * gap, b.bx, b.by); ctx.setLineDash?.([]); ctx.lineCap = 'butt';
    // the crack across the gap, then the handshake split in two halves pulled apart
    ctx.globalAlpha = fade; ctx.strokeStyle = WAR_TONE.ink; ctx.lineWidth = 8 * px; crack(ctx, mx, my, dx, dy, Math.max(R * 1.6, 56 * px));
    ctx.strokeStyle = WAR_TONE.ember; ctx.lineWidth = 4.5 * px; crack(ctx, mx, my, dx, dy, Math.max(R * 1.6, 56 * px));
    handshake(ctx, mx, my, Math.max(R * 0.7, 34 * px), px, { split: Math.max(R * 0.45, 16 * px), alpha: fade });
    // (Pot PR 2: the betrayal voids the share — its number struck out in ember)
    if (b.share) { ctx.globalAlpha = fade; shareTag(ctx, mx, my + Math.max(R * 0.7, 34 * px) * 0.95, b.share, px, { void: true }); }
    ctx.globalAlpha = 1;
    n++;
  }
  for (const j of m.joints) {
    const r = Math.max(R * 0.95, MIN_PX.ring * px);
    if (j.state === 'came') { ctx.strokeStyle = WAR_TONE.gold; ctx.lineWidth = 5 * px; ground(ctx, j.x, j.y, r); ctx.stroke(); ctx.strokeStyle = WAR_TONE.brassLo; ctx.lineWidth = 1.5 * px; ground(ctx, j.x, j.y, r + 4 * px); ctx.stroke(); }
    else if (j.state === 'missed') { const k = r * 0.55; ctx.strokeStyle = WAR_TONE.ink; ctx.lineWidth = 9 * px; ctx.lineCap = 'round'; line(ctx, j.x - k, j.y - k * 0.6, j.x + k, j.y + k * 0.6); line(ctx, j.x + k, j.y - k * 0.6, j.x - k, j.y + k * 0.6); ctx.strokeStyle = WAR_TONE.grey; ctx.lineWidth = 5 * px; line(ctx, j.x - k, j.y - k * 0.6, j.x + k, j.y + k * 0.6); line(ctx, j.x + k, j.y - k * 0.6, j.x - k, j.y + k * 0.6); ctx.lineCap = 'butt'; }
    else {
      // the pin: a teardrop over the castle with crossed swords, and the arrival in turns under it
      const h = Math.max(R * 1.1, 30 * px), pr = h * 0.36, top = j.y - h;
      ctx.fillStyle = WAR_TONE.ink; ctx.beginPath(); ctx.moveTo(j.x, j.y - h * 0.18); ctx.arc(j.x, top, pr + 2 * px, Math.PI * 0.18, Math.PI * 0.82, true); ctx.closePath(); ctx.fill();
      ctx.fillStyle = j.own ? WAR_TONE.brassHi : WAR_TONE.brass; ctx.beginPath(); ctx.moveTo(j.x, j.y - h * 0.24); ctx.arc(j.x, top, pr, Math.PI * 0.2, Math.PI * 0.8, true); ctx.closePath(); ctx.fill();
      paintGlyph(ctx, 'swords', j.x, top, pr * 1.3, { colour: WAR_TONE.ink, weight: 2.4 });
      text(ctx, j.inT > 0 ? `${j.inT}` : '!', j.x + pr * 1.35, top + pr * 0.2, Math.max(13 * px, pr * 0.95), { fill: WAR_TONE.brassHi });
    }
    n++;
  }
  // the traitor's dagger / the exile's chain over each castle of a marked nation (with its turns left)
  if (status) for (const id of ['traitor', 'exiled']) for (const [f, left] of Object.entries(status[id] ?? {})) {
    const at = seats[Number(f)];
    if (!at) continue;
    const size = Math.max(R * 0.75, 30 * px), dx = id === 'traitor' ? -R * 0.6 : R * 0.6;
    paintStatusBadge(ctx, id, at.x + dx, at.y - R * 1.15, size, { k: px, left });
    n++;
  }
  ctx.globalAlpha = 1;
  return n;
}
/** A small disc with the turns left (an alliance's or a truce's last turns). */
function leftDisc(ctx, x, y, left, px, rim) {
  const r = Math.max(R * 0.18, 9 * px);
  disc(ctx, x, y, r, WAR_TONE.ivory, rim, 2 * px); text(ctx, String(left), x, y + 0.5 * px, r * 1.25, { fill: WAR_TONE.ink, stroke: WAR_TONE.ivory });
}

/**
 * The threat marks at the path objects: `objs` = [{x, y, level, left, late, prog, path, nation, stage}] (warvisuals threat ×
 * anchors). rising: one thin amber ring; near: a double ring with four ticks + the progress words; check: a toothed thick
 * ring + the turns left (or "!") big, a light column for science / the marker; victory: a ring of twelve rays.
 * (leader-countdown-words, Q-V775-1 (a)) A check that cannot be finished in this war (`late`): the toothed ring stays (the strip still
 * says ‼), the turns-left disc is not drawn — a number longer than the war would contradict the card, and "!" means "one
 * step from a win".
 */
export function paintThreats(ctx, objs, s) {
  const px = s?.px ?? 1;
  let n = 0;
  for (const o of objs) {
    const r = Math.max(R * 1.05, MIN_PX.ring * px);
    if (o.stage === 'victory') {
      ctx.strokeStyle = WAR_TONE.gold; ctx.lineWidth = 3.5 * px;
      for (let i = 0; i < 12; i++) { const a = (i / 12) * TAU; line(ctx, o.x + Math.cos(a) * r * 0.9, o.y + Math.sin(a) * r * 0.9 * FLATTEN, o.x + Math.cos(a) * r * 1.35, o.y + Math.sin(a) * r * 1.35 * FLATTEN); }
      ground(ctx, o.x, o.y, r * 0.9); ctx.lineWidth = 3 * px; ctx.stroke();
    } else if (o.level === 'check') {
      if (o.path === 'science' || o.path === 'exploration') {
        // the light column (science's pillar, the marker's smoke): a tall pale band over the object
        const w = R * 0.32, h = R * 3.2;
        ctx.globalAlpha = 0.28; ctx.fillStyle = o.path === 'science' ? '#fff3c4' : '#d9d4c8'; ctx.fillRect(o.x - w, o.y - h, w * 2, h);
        ctx.globalAlpha = 0.5; ctx.fillRect(o.x - w * 0.35, o.y - h, w * 0.7, h); ctx.globalAlpha = 1;
      }
      ctx.strokeStyle = WAR_TONE.ink; ctx.lineWidth = 9 * px; ground(ctx, o.x, o.y, r); ctx.stroke();
      ctx.strokeStyle = WAR_TONE.ember; ctx.lineWidth = 5.5 * px; ground(ctx, o.x, o.y, r); ctx.stroke();
      // the teeth: eight outward notches (a saw ring — a shape of its own in greyscale)
      ctx.fillStyle = WAR_TONE.ember;
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * TAU + Math.PI / 8, c = Math.cos(a), sn = Math.sin(a) * FLATTEN, t = Math.max(R * 0.22, 7 * px);
        ctx.beginPath(); ctx.moveTo(o.x + c * (r - 1 * px) - sn * t * 0.5, o.y + sn * (r - 1 * px) + c * t * 0.5 * FLATTEN); ctx.lineTo(o.x + c * (r + t), o.y + sn * (r + t)); ctx.lineTo(o.x + c * (r - 1 * px) + sn * t * 0.5, o.y + sn * (r - 1 * px) - c * t * 0.5 * FLATTEN); ctx.closePath(); ctx.fill();
      }
      if (!o.late) {
        const size = Math.max(R * 0.85, MIN_PX.big * px), y = o.y - r * FLATTEN - size * 0.85;
        disc(ctx, o.x, y, size * 0.72, WAR_TONE.emberLo, WAR_TONE.ivory, 2 * px);
        text(ctx, Number.isInteger(o.left) ? String(o.left) : '!', o.x, y + 1 * px, size, { fill: '#fff' });
      }
    } else if (o.level === 'near') {
      ctx.strokeStyle = WAR_TONE.ink; ctx.lineWidth = 6 * px; ground(ctx, o.x, o.y, r); ctx.stroke();
      ctx.strokeStyle = WAR_TONE.amber; ctx.lineWidth = 3 * px; ground(ctx, o.x, o.y, r); ctx.stroke();
      ctx.lineWidth = 2 * px; ground(ctx, o.x, o.y, r * 0.82); ctx.stroke();
      for (let i = 0; i < 4; i++) { const a = (i / 4) * TAU + Math.PI / 4; line(ctx, o.x + Math.cos(a) * r, o.y + Math.sin(a) * r * FLATTEN, o.x + Math.cos(a) * r * 1.22, o.y + Math.sin(a) * r * 1.22 * FLATTEN); }
      if (o.prog) text(ctx, o.prog, o.x, o.y - r * FLATTEN - Math.max(R * 0.3, 12 * px), Math.max(R * 0.42, MIN_PX.text * px), { fill: WAR_TONE.gold });
    } else if (o.level === 'rising') {
      ctx.strokeStyle = WAR_TONE.amber; ctx.lineWidth = 2 * px; ctx.globalAlpha = 0.85; ground(ctx, o.x, o.y, r * 0.92); ctx.stroke(); ctx.globalAlpha = 1;
    } else continue;
    n++;
  }
  return n;
}

// ------------------------------------------------------------------ where each threat stands on the map
/** The library of nation n, if the path art put one on a tile (pathTilesNow): its world point, else null. */
function libraryOf(n) {
  for (const [k, ids] of pathTilesNow().byTile) if (ids.includes(`library_${n}`)) { const [p, q, tile] = k.split(',').map(Number); const h = tileHex(p, q, tile); return project(h.q, h.r); }
  return null;
}
/** Where nation n's science stands: its library, else its flag castle (`seat`); once it has announced (r0ze 2026-12-29) that castle, which it must hold. */
const sciPoint = (g, n, seat) => ((g.science?.announced ?? []).some(a => a.nation === n) ? null : libraryOf(n)) ?? seat ?? null;
/** The threat marks' objects for record `g`, stages `st` and threats `th` (warvisuals). */
export function threatObjects(g, st, th, l = 'en') {
  const out = [];
  if (!g || !st) return out;
  const t = WAR_TEXT[l] ?? WAR_TEXT.en, seats = seatPoints(g);
  const pt = a => { const h = tileHex(a.p, a.q, a.tile); return project(h.q, h.r); };
  for (const axis of st.axes) for (let n = 0; n < 6; n++) {
    const level = st.level[axis][n], stage = st.stage[axis][n];
    if (stage !== 'victory' && !level) continue;
    const prog = level === 'near' ? t.prog(progressWords(g, n, axis)) : '';
    let at = [];
    if (axis === 'science') { const lib = sciPoint(g, n, seats[n]); if (lib) at = [lib]; }
    else if (axis === 'diplomacy') { if (seats[n]) at = [seats[n]]; }
    else at = anchorsOf(g, n, axis, stage).map(pt);
    for (const p of at) out.push({ x: p.x, y: p.y, level, stage, left: st.left[axis][n], late: st.late?.[axis]?.[n] === true, prog, path: axis, nation: n });
  }
  return out;
}
const progressWords = (g, n, axis) => {
  const x = (axis === 'territory') ? (g.progress ?? []).find(y => y.nation === n) : null;
  if (axis === 'territory') return x ? { k: Math.min(x.captured, g.need ?? 3), need: g.need ?? 3 } : null;
  if (axis === 'science') { const a = (g.science?.announced ?? []).find(y => y.nation === n); return a ? { held: a.held, hold: a.hold } : { k: g.science?.known?.[n] ?? 0, need: g.science?.rules?.need ?? 3 }; }
  if (axis === 'economy') { const s = (g.economy?.sites ?? []).find(z => z.nation === n); return s ? { pct: Math.floor((s.share ?? 0) * 100) } : null; }
  if (axis === 'exploration') return g.exploration?.holder === n ? { held: g.exploration.held ?? 0, hold: g.exploration.rules?.holdBells ?? 0 } : null;
  if (axis === 'diplomacy') return g.diplomacy?.streak?.nation === n ? { k: g.diplomacy.streak.count, need: g.diplomacy.rules?.needStreak ?? 2 } : null;
  return null;
};

// ------------------------------------------------------------------ the banner (#war-news, the council banner's dress)
// (lane6: on a phone it stands beside the map's two buttons, search and layers, and under the world council's own notice (goalhud.mjs, 190): that one
//  comes with it, says the same council in full and stays twice as long)
export const CSS = `
#war-news{position:fixed;left:50%;top:74px;transform:translateX(-50%);z-index:195;display:flex;flex-direction:column;align-items:center;gap:2px;max-width:min(600px,92vw);padding:9px 22px 11px;background:#f6efdc;color:#1d2a26;border:2px solid #c9a24a;border-radius:12px;box-shadow:0 8px 30px rgba(0,0,0,.45);font:15px/1.35 system-ui,sans-serif;text-align:center;cursor:pointer;animation:wn-in .3s ease-out;pointer-events:auto}
#war-news[hidden]{display:none}
#war-news .wn-head{display:flex;align-items:center;gap:8px}
#war-news .wn-title{font-size:18px;font-weight:800;text-wrap:balance}
#war-news .wn-sub{font-size:13.5px}
#war-news .wn-flag{width:16px;height:16px;border-radius:3px;border:1px solid rgba(0,0,0,.4);flex:none}
#war-news .wn-mark{width:24px;height:24px;flex:none}
#war-news[data-tone="check"]{border-color:#81242c;border-width:3px;background:#fbe9e4;box-shadow:0 0 0 3px rgba(226,85,61,.45),0 8px 30px rgba(0,0,0,.45)}
#war-news[data-tone="betray"]{border-color:#81242c;border-style:double;border-width:5px;background:#fff1ec}
#war-news[data-tone="exiled"]{border-style:dashed;border-color:#4a4640}
#war-news[data-tone="bell"]{border-color:#7d6428;border-width:3px}
#war-news[data-tone="near"]{border-color:#c07a12}
@keyframes wn-in{from{opacity:0;transform:translate(-50%,-10px)}to{opacity:1;transform:translate(-50%,0)}}
@media (prefers-reduced-motion:reduce){#war-news{animation:none}}
@media (max-width:700px){#war-news{top:58px;left:58px;right:8px;z-index:189;transform:none;max-width:none;padding:5px 12px 6px;animation-name:wn-in-phone}#war-news .wn-title{font-size:14.5px}#war-news .wn-sub{font-size:12px}}
@keyframes wn-in-phone{from{opacity:0;transform:translateY(-10px)}to{opacity:1;transform:none}}
#demo-goal ol.dg-war li[data-wf-level]{position:relative;flex-wrap:wrap;row-gap:1px}
#demo-goal ol.dg-war li[data-wf-level] .dg-war-v{white-space:nowrap}
#demo-goal .dg-war .wf-lv{display:inline-flex;align-items:center;gap:3px;margin-left:auto;max-width:100%;box-sizing:border-box;font-size:11.5px;font-weight:800;border-radius:9px;padding:0 6px;line-height:18px;text-wrap:balance}
#demo-goal .dg-war .wf-lv[data-wf="rising"]{background:#fff3d6;color:#7a4b00;border:1px solid #c07a12}
#demo-goal .dg-war .wf-lv[data-wf="near"]{background:#ffe2a8;color:#5a3500;border:2px double #c07a12}
#demo-goal .dg-war .wf-lv[data-wf="check"]{background:#81242c;color:#fff;border:2px solid #2a0b0d}
#demo-goal .dg-war .wf-lv[data-wf-late="1"]{background:#5b5550;border-color:#2b2824;color:#fff}
#demo-goal .dg-war li[data-wf-level="rising"]{box-shadow:inset 3px 0 0 #f0a830}
#demo-goal .dg-war li[data-wf-level="near"]{box-shadow:inset 5px 0 0 #f0a830;background:rgba(240,168,48,.12)}
#demo-goal .dg-war li[data-wf-level="check"]{box-shadow:inset 6px 0 0 #e2553d;background:rgba(226,85,61,.16)}
`;
/** The banner's inner HTML for words `w` (bannerWords) — a mark of its own shape for each tone, then the words. Pure. */
export function newsHtml(w, { fill = NATION_FILL, mark = () => '' } = {}) {
  if (!w) return '';
  const flag = Number.isInteger(w.nation) ? `<span class="wn-flag" style="background:${fill[w.nation] ?? '#888'}"></span>` : '';
  return `<span class="wn-head">${mark(w.tone)}${flag}<strong class="wn-title">${esc(w.title)}</strong></span>${w.sub ? `<span class="wn-sub">${esc(w.sub)}</span>` : ''}`;
}
/** The banner's mark by tone (inline SVG): check = a toothed ring, betray = a broken handshake, exiled = the chain, bell = a bell, others none. */
export function toneMark(tone, statusSvg) {
  if (tone === 'exiled') return statusSvg?.('exiled', 24) ?? '';
  if (tone === 'betray') return '<svg class="wn-mark" viewBox="0 0 24 24" aria-hidden="true"><circle cx="7.5" cy="12" r="5" fill="none" stroke="#81242c" stroke-width="2.2"/><circle cx="16.5" cy="12" r="5" fill="none" stroke="#81242c" stroke-width="2.2"/><path d="M12 2l-2 5 3 3-3 4 2 3-1 5" fill="none" stroke="#e2553d" stroke-width="2.4" stroke-linejoin="round"/></svg>';
  if (tone === 'check') return '<svg class="wn-mark" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="6.5" fill="#81242c" stroke="#2a0b0d" stroke-width="1.5"/><path d="M12 1.5l1.6 3.6h-3.2zM12 22.5l-1.6-3.6h3.2zM1.5 12l3.6-1.6v3.2zM22.5 12l-3.6 1.6v-3.2z" fill="#e2553d"/><path d="M12 8.2v4.6" stroke="#fff" stroke-width="2.2" stroke-linecap="round"/><circle cx="12" cy="15.6" r="1.3" fill="#fff"/></svg>';
  if (tone === 'bell') return '<svg class="wn-mark" viewBox="0 0 24 24" aria-hidden="true"><path d="M6 17c1.5-1.6 1.5-4 1.5-6.5a4.5 4.5 0 0 1 9 0c0 2.5 0 4.9 1.5 6.5z" fill="#c9a24a" stroke="#7d6428" stroke-width="1.6" stroke-linejoin="round"/><circle cx="12" cy="19.4" r="1.8" fill="#7d6428"/></svg>';
  return '';
}

/**
 * The strip's badge (pure): a shape for the level (▲ rising, ◆ near, ‼ check), the nation, the turns left.
 * (leader-countdown-words, owner r0ze 2026-12-16 18:31 Q-V775-1 (a)) A check whose turns left are longer than the war's
 * (`r.late`, warvisuals.mjs lateToWin) says its progress and words, not "about to win · N turns left". (r0ze 2026-12-27) When it
 * cannot be first on time by it either (`r.out`): "‼ Dunmar 3/3 · cannot win this way" / 「‼ ダンマール 3/3 · この道では勝てません」
 * (a dimmed badge); else "‼ Dunmar 3/3 · may win in the final ranking" / 「… · 最後の順位で勝つかも」, not dimmed. (lane6) One castle
 * short, when no hold can end before the war any more, it says the progress alone, dimmed: not "near a win", and no more than that.
 */
export function stripBadge(r, { name = n => String(n), l = 'en' } = {}) {
  const t = WAR_TEXT[l] ?? WAR_TEXT.en;
  const shape = r.level === 'check' ? '‼' : r.level === 'near' ? '◆' : '▲';
  const who = r.you ? t.you : name(r.nation);
  const late = r.late === true;
  const what = late ? t.prog(r.prog) : t.level[r.level];
  // (lane6: a hold that is complete, or a council that meets this turn, awaits its result — "0 turns left" read as won)
  const tail = r.level !== 'check' ? '' : late ? ` · ${r.out ? t.late : t.rank}` : Number.isInteger(r.left) ? ` · ${r.left === 0 ? t.pending : t.left(r.left)}` : '';
  // ("You about to win", "You near a win": the player's own reads "You: about to win")
  const words = `${who}${what ? `${r.you && !late && l === 'en' ? ':' : ''} ${what}` : ''}${tail}`;
  return `<span class="wf-lv" data-wf="${r.level}"${late && (r.out || r.level !== 'check') ? ' data-wf-late="1"' : ''} title="${esc(late ? words : `${who}: ${t.level[r.level]}${tail}`)}"><b aria-hidden="true">${shape}</b>${esc(words)}</span>`;
}

// ------------------------------------------------------------------ the start
/**
 * Start the war's visuals (once): `deps` = `{fx, FS, invalidate, lang, factionName, fill, world?, statusSvg?}` (the page's
 * own, handed down by warpact-hud.mjs). Returns a handle (tests and the browser check read it through __wyllsWarFx).
 */
export function startWarVisuals(doc = globalThis.document, deps = {}) {
  if (!doc || doc.getElementById('war-fx-style')) return null;
  const fx = deps.fx ?? null, FS = deps.FS ?? null;
  const world = deps.world ?? (() => globalThis.__wyllsDemo?.world?.());
  const L = () => (deps.lang?.() === 'en' ? 'en' : 'ja');
  const name = n => deps.factionName?.(n) ?? String(n);
  // (?war-sight=all — the stills' and the checks' switch only, as ?bigbldcheck=1: every nation's land is in sight through the
  //  ally's-sight path, so a still shows the living world's art in colour, not under the chart's ink; nothing else changes)
  const sightAll = warSightAll(globalThis.location?.search ?? '');   // (Q-VSW4-2 (a): only with ?war-seed=N)
  const tilesOff = (() => { try { return new URLSearchParams(globalThis.location?.search ?? '').get('pathtiles') === 'off'; } catch { return false; } })();
  const style = doc.createElement('style');
  style.id = 'war-fx-style'; style.textContent = CSS; doc.head.appendChild(style);
  const news = doc.createElement('div');
  news.id = 'war-news'; news.hidden = true; news.setAttribute('role', 'status'); news.setAttribute('aria-live', 'polite');
  news.addEventListener('click', () => { news.hidden = true; });
  doc.body.appendChild(news);
  let liveRef = null, prev = null, stages = null, prevStages = null, g = null, th = null, links = pactLinks(null), objs = [], status = null, seats = [], busy = false, newsTimer = null, newsRank = 99, livingList = [], removePainter = null, pulse = null, drawn = '';
  const told = new Set(), chron = new Set(), chronLines = [], played = [];
  const invalidate = () => { try { deps.invalidate?.('map'); } catch { /* */ } try { fx?.map?.invalidate?.(); } catch { /* no map yet */ } };
  const ensurePainter = () => {
    if (removePainter || typeof fx?.onPaint !== 'function') return;
    // ('over': after the props and the chart's ink and cloud, under the hosts and the name plates — a pact between two
    //  capitals reads across land the viewer does not see, as the castles' flags do; the council's marks stay 'ground')
    removePainter = fx.onPaint('over', (ctx, s) => paintThreats(ctx, objs, s) + paintPacts(ctx, links, s, { seats, status }));
  };
  // (the other layers' art on a tile: pathTileState less this layer's own — livingTiles adds only what is missing)
  const present = (p, q, tile) => { const mine = livingList.filter(e => e.p === p && e.q === q && e.tile === tile).map(e => e.id); return pathTileState(p, q, tile).filter(id => !mine.includes(id)); };
  const buildable = t => { const x = FS?.terrainOf?.(t.p, t.q), nm = x?.names?.[x.terrain?.[t.tile]]; return !nm || !/^(water|mountain)/i.test(String(nm)); };
  // (the banner stands at the top of the map, under the pact card when it is open — the card's header and Close stay free)
  function placeNews() {
    const card = doc.getElementById('war-pact-card'), r = card && !card.hidden ? card.getBoundingClientRect() : null;
    news.style.top = r && r.height && r.top < 160 ? `${Math.round(r.bottom + 8)}px` : '';
  }
  function showNews(e) {
    const rank = ['check', 'betray', 'exiled', 'last-bell'].indexOf(e.kind === 'check' && e.late ? 'near' : e.kind), r = rank < 0 ? 9 : rank;   // (a late check ranks as a near: warvisuals.mjs bannerRank)
    if (!news.hidden && r > newsRank) return false;
    const w = bannerWords(e, { name: n => (n === g?.player ? (WAR_TEXT[L()].you) : name(n)), l: L(), matchT: Number.isInteger(g?.war?.T) ? g.war.T : null });
    if (!w) return false;
    news.innerHTML = newsHtml(w, { fill: deps.fill ?? NATION_FILL, mark: tone => toneMark(tone, deps.statusSvg) });
    news.dataset.tone = w.tone; news.dataset.kind = e.kind; news.hidden = false; newsRank = r; placeNews();
    clearTimeout(newsTimer); newsTimer = setTimeout(() => { news.hidden = true; newsRank = 99; }, BANNER_MS);
    return true;
  }
  // ---------------------------------------------------------------- the moments
  function playBetray(e) {
    if (!fx?.add) return;
    const a = seats[e.a], b = seats[e.b];
    if (!a || !b) return;
    const mode = fx.motionLevel?.() ?? 'full', full = mode === 'full';
    const mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2, dx = b.x - a.x, dy = b.y - a.y, len = Math.hypot(dx, dy) || 1, ux = dx / len, uy = dy / len;
    // the link splits from its middle: a white flash along it, then the two halves pull back to their capitals and the
    // handshake breaks in two (reduced motion: the broken mark shows at once with a short fade — no travel)
    fx.add({ name: 'war-betray', layer: 'top', dur: BETRAY_SECS, seed: e.key, info: true, draw(ctx, s) {
      const t = s.t, px = s.px;
      const k = full ? Math.min(1, Math.max(0, (t - 0.25) / 0.9)) : 1, ease = 1 - (1 - k) ** 3;
      const flash = full ? Math.max(0, 1 - t / 0.3) : 0;
      const o = t > BETRAY_SECS - 0.4 ? Math.max(0, (BETRAY_SECS - t) / 0.4) : full ? 1 : Math.min(1, t / 0.2);
      if (flash > 0) { ctx.globalAlpha = flash; ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 14 * px; ctx.lineCap = 'round'; line(ctx, a.x, a.y, b.x, b.y); }
      const gap = len * 0.5 * ease * 0.85 + R * 0.3;
      ctx.globalAlpha = o; ctx.lineCap = 'round';
      ctx.strokeStyle = WAR_TONE.ink; ctx.lineWidth = 13 * px; line(ctx, a.x, a.y, mx - ux * gap, my - uy * gap); line(ctx, mx + ux * gap, my + uy * gap, b.x, b.y);
      ctx.lineWidth = 9 * px; ctx.strokeStyle = NATION_FILL[e.a] ?? WAR_TONE.ember; line(ctx, a.x, a.y, mx - ux * gap, my - uy * gap);
      ctx.strokeStyle = NATION_FILL[e.b] ?? WAR_TONE.ember; line(ctx, mx + ux * gap, my + uy * gap, b.x, b.y); ctx.lineCap = 'butt';
      ctx.strokeStyle = WAR_TONE.ember; ctx.lineWidth = 5 * px; crack(ctx, mx, my, dx, dy, Math.max(R * 1.6, 60 * px) * (0.6 + 0.4 * ease));
      handshake(ctx, mx, my - (full ? R * 0.4 * ease : 0), Math.max(R * 0.8, 30 * px), px, { split: Math.max(R * 0.2, 8 * px) + (full ? R * 0.7 * ease : R * 0.4), alpha: o });
      // (Pot PR 4: the alliance's share snaps with it — its tag turns ember, is struck out and drops away from the break;
      //  reduced motion: struck out in place)
      if (e.share) { ctx.globalAlpha = o; shareTag(ctx, mx, my + Math.max(R * 0.8, 30 * px) * 0.95 + (full ? R * 1.1 * ease : 0), e.share, px, { void: ease > 0.15 || !full }); }
      ctx.globalAlpha = 1;
    } });
    // the red flash on the betrayed land (its castle and its land round it), a ring of ember
    const h = tileHex(b.p, b.q, b.tile);
    fx.play?.('glow', { q: h.q, r: h.r, radius: 3, color: WAR_TONE.ember, hold: 1.4, delay: full ? 0.45 : 0, seed: `${e.key}|land` });
    fx.play?.('flash', { x: b.x, y: b.y, color: WAR_TONE.ember, delay: full ? 0.4 : 0, seed: `${e.key}|flash` });
    fx.play?.('ripple', { x: b.x, y: b.y, color: WAR_TONE.ember, radius: 3.4, delay: full ? 0.4 : 0, seed: `${e.key}|ring` });
    fx.later?.(full ? 0.4 : 0)?.shake?.(BETRAY_SHAKE[0], BETRAY_SHAKE[1], { seed: `${e.key}|shake` });
    // the crossed swords where the two nations' hosts stand together (the battle the next resolve fights) — or, with no
    // host of the betrayer on the betrayed side, nothing (no battle to point at)
    const fight = battleSpot(e.a, e.b);
    if (fight) fx.add({ name: 'war-swords', layer: 'top', dur: 3.2, delay: full ? 0.7 : 0, seed: `${e.key}|swords`, info: true, draw(ctx, s) {
      const px = s.px, o = s.t > 2.6 ? Math.max(0, (3.2 - s.t) / 0.6) : full ? Math.min(1, s.t / 0.15) : 1, sc = full ? 1 + 0.35 * Math.max(0, 1 - s.t / 0.25) : 1, r = Math.max(R * 0.5, 20 * px) * sc;
      ctx.globalAlpha = o; disc(ctx, fight.x, fight.y - R * 0.9, r, WAR_TONE.emberLo, WAR_TONE.ivory, 2 * px);
      paintGlyph(ctx, 'swords', fight.x, fight.y - R * 0.9, r * 1.4, { colour: '#fff', weight: 2.6, alpha: o }); ctx.globalAlpha = 1;
    } });
    fx.sound?.('clash', { seed: e.key, level: 0.6 });
  }
  /** Where the betrayer's and the betrayed's hosts stand in one province (the page's province records), or null. */
  function battleSpot(a, b) {
    try {
      for (const r of FS?.provinces?.values?.() ?? []) {
        const pv = r?.province ?? r, es = pv?.entries ?? [];
        const ha = es.find(x => x && x.faction === a && Number.isInteger(x.tile)), hb = es.find(x => x && x.faction === b && Number.isInteger(x.tile));
        if (ha && hb) { const h = tileHex(pv.p ?? r.p, pv.q ?? r.q, ha.tile); return project(h.q, h.r); }
      }
    } catch { /* no province records */ }
    return null;
  }
  function playMoment(e) {
    if (!fx?.play) return;
    const at = n => seats[n];
    switch (e.kind) {
      case 'betray': playBetray(e); break;
      case 'pact': for (const n of [e.a, e.b]) if (at(n)) fx.play('ripple', { ...at(n), color: WAR_TONE.brassHi, radius: 2, seed: `${e.key}|${n}` }); break;
      case 'exiled': if (at(e.nation)) { fx.play('ripple', { ...at(e.nation), color: '#8a857a', radius: 2.4, seed: e.key }); fx.play('burst', { ...at(e.nation), kind: 'shard', n: 8, height: 0.6, colors: ['#8a857a', '#4a4640'], seed: e.key }); } break;
      case 'last-bell': fx.play('toll', { seed: e.key }); break;
      case 'joint-came': case 'joint-missed': { const c = (g?.castles ?? []).find(x => x.nation === e.castle); if (c) { const h = tileHex(c.p, c.q, c.tile); fx.play('ripple', { ...project(h.q, h.r), color: e.kind === 'joint-came' ? WAR_TONE.gold : WAR_TONE.grey, radius: 1.8, seed: e.key }); } break; }
      case 'near': case 'check': for (const o of objs.filter(x => x.nation === e.nation && x.path === e.path)) fx.play('ripple', { x: o.x, y: o.y, color: e.kind === 'check' ? WAR_TONE.ember : WAR_TONE.amber, radius: e.kind === 'check' ? 2.6 : 1.8, seed: `${e.key}|${Math.round(o.x)}` }); break;
      default: break;
    }
    played.push(e.kind);
  }
  // the living world's stage moments: a ripple at the object (motion-aware: the engine draws it as a fade when reduced)
  function playStages(changes) {
    if (!fx?.play || !g) return;
    for (const c of changes) {
      if (stageRank(c.to) <= stageRank(c.from ?? 'early') || c.to === 'near' || c.to === 'check') continue;   // (near / check: playMoment)
      for (const a of anchorsOf(g, c.nation, c.axis, c.to)) { const h = tileHex(a.p, a.q, a.tile); fx.play('ripple', { ...project(h.q, h.r), color: c.to === 'victory' ? WAR_TONE.gold : WAR_TONE.brassHi, radius: c.to === 'victory' ? 3 : 1.4, seed: `living|${c.axis}|${c.nation}|${c.to}` }); }
      played.push(`living:${c.axis}:${c.to}`);
    }
  }
  // the pulse: in full motion, a breathing ring on every near / check object and a blink on a pact in its last turns
  function ensurePulse() {
    if (pulse || !fx?.add || (fx.motionLevel?.() ?? 'full') !== 'full') return;
    const busyNow = objs.some(o => o.level === 'near' || o.level === 'check') || links.links.some(l => l.blink);
    if (!busyNow) return;
    pulse = fx.add({ name: 'war-pulse', layer: 'ground', dur: 1.6, seed: 'war-pulse', onEnd: () => { setTimeout(() => { pulse = null; ensurePulse(); }, PULSE_GAP_MS); }, draw(ctx, s) {
      const k = s.t / 1.6, px = s.px, wave = Math.sin(k * Math.PI);
      for (const o of objs) {
        if (o.level !== 'near' && o.level !== 'check') continue;
        const r = Math.max(R * 1.05, MIN_PX.ring * px) * (1 + 0.45 * k);
        ctx.globalAlpha = 0.65 * (1 - k); ctx.strokeStyle = o.level === 'check' ? WAR_TONE.ember : WAR_TONE.amber; ctx.lineWidth = (o.level === 'check' ? 5 : 3) * px; ground(ctx, o.x, o.y, r); ctx.stroke();
      }
      for (const l of links.links) if (l.blink) { ctx.globalAlpha = 0.55 * wave; ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 5 * px; ctx.lineCap = 'round'; line(ctx, l.ax, l.ay, l.bx, l.by); ctx.lineCap = 'butt'; }
      ctx.globalAlpha = 1;
    } });
  }
  // ---------------------------------------------------------------- the look
  async function look() {
    if (busy) return;
    busy = true;
    try {
      const live = await world();
      const rec = live?.goal ? live.goal() : null;
      if (!rec?.war) return;
      if (live !== liveRef) { liveRef = live; prev = null; stages = null; prevStages = null; told.clear(); chron.clear(); chronLines.length = 0; played.length = 0; }
      g = rec;
      th = threatsNow(g);
      prevStages = stages;
      stages = livingStages(g, stages, th);
      seats = seatPoints(g);
      links = pactLinks(g);
      status = statusMarks(g);
      objs = threatObjects(g, stages, th, L());
      ensurePainter();
      // the marks on plates and hosts (relation.mjs): a change asks the map for a frame
      const marksChanged = setStatusMarks(status);
      // the ally's sight (app.mjs fogSurveyExtras): a new list only when it changed (a new survey)
      const allies = sightAll ? [0, 1, 2, 3, 4, 5].filter(n => n !== g.player) : allyNations(g);
      const sightChanged = FS && JSON.stringify(FS.allySight ?? []) !== JSON.stringify(allies);
      if (sightChanged) FS.allySight = allies;
      // the living world's tile art (not with ?pathtiles=off)
      if (!tilesOff) { const next = livingTiles(g, stages, { present, buildable }); if (setPathLayer('war-living', next)) livingList = next; }
      // the moments, the banner, the chronicle
      const evs = warEvents(prev, g, prevStages, stages).filter(e => !told.has(e.tell ?? e.key));
      for (const e of evs) { told.add(e.tell ?? e.key); playMoment(e); }
      if (prev) playStages(livingChanges(prevStages, stages));
      const top = pickBanner(evs);
      if (top && !doc.getElementById('demo-result')) showNews(top);
      if (FS) {
        const lines = pactEvents(prev, g, evs).filter(e => !chron.has(e.key));
        for (const e of lines) { chron.add(e.key); chronLines.push({ ...e, seq: `wp-${e.key}` }); }
        // (verify-solo-war-p4: the goal card's own feed empties FS.demoCastles when it first meets the world — goalhud.mjs warn —
        //  and after a reload that can come after this look: the war's lines it took away are put back, each once by its seq)
        const have = new Set((FS.demoCastles ?? []).map(x => x.seq)), lost = chronLines.filter(e => !have.has(e.seq));
        if (lost.length) FS.demoCastles = [...(FS.demoCastles ?? []), ...lost].sort((x, y) => x.bell - y.bell);
      }
      // (a near / check that fell back may be told again later)
      if (stages) for (const axis of stages.axes) for (let n = 0; n < 6; n++) for (const lv of ['near', 'check']) if (stages.level[axis][n] !== lv && !(lv === 'near' && stages.level[axis][n] === 'check')) told.delete(`${lv}:${axis}:${n}`);
      prev = g;
      ensurePulse();
      if (!news.hidden) placeNews();
      const key = JSON.stringify([links.key, objs.map(o => [Math.round(o.x), Math.round(o.y), o.level, o.stage, o.left, o.late, o.prog]), status]);
      if (marksChanged || sightChanged || key !== drawn) { drawn = key; invalidate(); }
    } catch (err) { globalThis.console?.debug?.('war fx:', err); } finally { busy = false; }
  }
  startPotBox(doc, { goal: () => g, name, lang: L });
  const timer = setInterval(look, LOOK_MS);
  look();
  const handle = {
    look, goal: () => g, rows: () => (g ? threatRows(g, th ?? threatsNow(g)) : []),
    /** (r0ze 2026-12-27) Whether nation n cannot win by a path any more, not even on time: goalhud.mjs asks before it says "cannot win this way". */
    out: outOfReach,
    /** The war strip's badge for `path` (goalhud.mjs warStripHtml asks): `{level, html}` or null — who is rising / near / in check. */
    badge: path => { const r = g ? threatRows(g, th ?? threatsNow(g)).find(x => x.path === path) : null; return r?.level ? { level: r.level, html: stripBadge(r, { name, l: L() }) } : null; }, stages: () => stages, links: () => links, objects: () => objs, status: () => status, played: () => [...played],
    news: () => (news.hidden ? null : { kind: news.dataset.kind, tone: news.dataset.tone, text: news.innerText }),
    living: () => livingList,
    /** (checks and stills) Where nation n's object of `axis` stands now — its castles held, its library or castle, its great
     *  work, the marker, its council seat — as world points [{x, y}]. */
    where: (axis, n) => {
      if (!g) return [];
      if (axis === 'science') { const lib = sciPoint(g, n, seatPoints(g)[n]); return lib ? [lib] : []; }
      if (axis === 'diplomacy') { const s = seatPoints(g)[n]; return s ? [s] : []; }
      const st = stages?.stage?.[axis]?.[n] ?? 'early';
      const at = anchorsOf(g, n, axis, st === 'early' ? 'mid' : st);
      const list = at.length ? at : axis === 'territory' ? [((g.castles ?? []).find(c => c.nation === n))].filter(Boolean) : axis === 'exploration' && g.exploration?.marker ? [g.exploration.marker] : [];
      return list.map(a => { const h = tileHex(a.p, a.q, a.tile); return project(h.q, h.r); });
    },
    /**
     * (browser checks and clips only, as diplomacyfx.mjs preview: the page never calls it) Play `events` (warEvents'
     * shapes) on the current seats — the betrayal's composition, a banner. Nothing is written to the world.
     */
    preview(events = []) { for (const e of events) { playMoment(e); } const top = pickBanner(events); if (top) showNews(top); return played.length; },
    stop() { clearInterval(timer); removePainter?.(); style.remove(); news.remove(); setPathLayer('war-living', []); setStatusMarks(null); if (FS) FS.allySight = []; },
  };
  globalThis.__wyllsWarFx = handle;
  return handle;
}
