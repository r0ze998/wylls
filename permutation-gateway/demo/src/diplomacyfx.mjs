// path-diplomacy (r0ze 2026-12-07 23:41, inbox 2026-12-07-2342 / 2345): the DIPLOMACY win path's presentation on the
// walletless demo — effects, feedback and the tiles of the world council, aid and peace. VISUAL ONLY: this file reads the
// sample world's diplomacy log and goal record (`__wyllsDemo.world()` → `live.diplomacyLog()`, `live.goal()`) and draws;
// it never writes a record, a store, a request or the page's state (tests/demo-diplomacyfx.test.mjs freezes the inputs).
//
// What plays, and on which record (fx/README.md "an effect is driven by a real record"):
//
//   log `aid`           goods leave the sender's village: a puff of the material's particles, an olive-brass ripple and,
//                       for the player's own, a tag "Aid on the road → Ember" (the card's own line stays the source)
//   log `delivered`     the goods land at the receiving village: a flash in the receiver's colour, coins, and for the
//                       player's own "+N favour" rising from it
//   log `truce`         two olive ripples, one on each nation's seat; then the peace mark (below) while it holds
//   log `truce-kept`    a laurel flash on the peace mark, "+N favour" when the player made it
//   log `truce-broken`  an ember crack on the peace mark (and a tag when it was the player's truce)
//   log `favour-back`   "−N favour" over the player's seat (aid taken back by an attack)
//   favour (record)     any change of the player's favour: "+N / −N favour" rises from the goal card's own favour line,
//                       which flashes (fx number + chip; the card is not edited)
//   pledge (own)        the player's ballot: a sigil in the player's colour flies from its seat to the nation it votes
//                       for and lands with a ring ("Your vote: Borealis"); +1 vote / 1 vote against fly a brass / ember
//                       sigil onto the player's seat / the rival's
//   log `session`       the council moment: every nation's ballot flies at once from its seat to the nation it named,
//                       the chosen seat takes a brass flash, a standard and a ring of coins (a small shake when it is the
//                       player's nation — shake ON by default, Q-W16R-8 a; never in reduced motion); then, when the
//                       page has no council banner of its own standing (fix-rwp #demo-council, Q-RWP-3 a: it is reused,
//                       not doubled), the engine's banner says who was chosen — also "nobody chosen", which fix-rwp's
//                       banner does not tell
//   log `elected`       gold coins over the elected seat (the result screen is the page's)
//
// The tiles (still: painted with the map through fx.onPaint('ground'), no frame loop of their own, shown in every motion
// mode because they are state, not motion):
//
//   council seat        the nation the council chose last (holding a streak) wears a laurel wreath round its castle's
//                       tile with its streak in brass pips (k of need). (⑭: no fixed centre — the seat follows the chosen
//                       nation, Q-PDIP-1 ★a; path-tiles' council-site art stands beside that castle: the two agree)
//   peace mark          a truce that holds: an olive dashed arc between the two nations' castles and a calm olive rim on
//                       both castle tiles (the player's truce brighter); its middle is path-tiles' peace banner tile
//                       (grok/path-tiles map/pathtiles.mjs `peace`, midway between the two castles: not drawn twice)
//   gift road           an aid caravan on the road: a thin dashed brass line from where it stands to the receiving
//                       nation's castle (the caravan's own dot is goalhud.mjs placeFlags')
//
// Research (reports/path-diplomacy.md has the links): Hicks et al. 2018 (juicy design: feedback proportional to the act,
// ambient + event feedback), Vlambeer "The art of screenshake" (small shake, short), Civ VI World Congress / Civ V UN
// (the vote is a moment with a result screen), Old World (event toasts on the map), Humankind (era-star moments),
// Unciv InfluenceTable.kt (MPL-2.0: influence drawn ON the city, not only in a list), freeciv text.c (GPL-2.0: the
// diplomatic state shown on every foreign tile). No code is copied from them.
import { lang } from '../../../permutation-server/web/lang.mjs';
import { CIV_NAMES } from '../../../permutation-server/web/i18n.mjs';
import { NATION_FILL, NATION_DARK } from '../../../permutation-server/web/frontier/palette.mjs';
import { tileHex } from '../../../permutation-server/web/frontier/fgeo.mjs';
import { project, RADIUS, FLATTEN } from '../../../permutation-server/web/map.mjs';
import { emit as busEmit } from '../../../permutation-server/web/frontier/fx/bus.mjs';

const KEYS = ['Aster', 'Borealis', 'Cinder', 'Dunmar', 'Ember', 'Fjordal'];
const NATIONS = 6;
const isNation = n => Number.isInteger(n) && n >= 0 && n < NATIONS;
export const nationName = n => (isNation(n) ? CIV_NAMES[KEYS[n]] : '—');
const TAU = Math.PI * 2;
const R = RADIUS;

/** The path's colours: olive (peace, aid), brass (the council), ember (a broken truce). Style A's own brass/ivory. */
export const DIP_TONE = Object.freeze({ olive: '#8fa35a', oliveHi: '#c9d98e', oliveLo: '#4f5d2a', brass: '#c9a24a', brassHi: '#f0d48a', brassLo: '#7d6428', ivory: '#f4efe0', ember: '#e2553d', ink: '#0c1614' });
/** How often the world's log is read (ms) and how often the goal record (caravan places, favour) at the least. */
export const LOG_MS = 700, RECORD_MS = 3000;
/** The ballot's flight (s), the stagger between the council's ballots (s), when the banner is asked for (s). */
export const BALLOT_SECS = 0.95, BALLOT_GAP = 0.09, BANNER_AT = 1.7;
/** The shake when the council chooses the player's nation (px, ms): small and short (Vlambeer; fx engine clamps 2–8 / 120–250). */
export const CHOSEN_SHAKE = Object.freeze([3, 160]);
/** The goal card's favour line (goalhud.mjs diplomacy part: data-dg-dip-favour). */
export const FAVOUR_LINE = '#demo-goal [data-dg-dip-favour]';
/** A ballot is never drawn smaller than this many screen px of radius (the map's far views). */
export const BALLOT_MIN_PX = 12;
/** The seat's wreath is never smaller than this many screen px of radius. */
export const WREATH_MIN_PX = 30;

const TEXT = {
  en: {
    aidSent: n => `Aid on the road → ${n}`,
    aidIn: n => `Aid reached ${n}`,
    favour: k => `${k > 0 ? '+' : '−'}${Math.abs(k)} favour`,
    truce: (a, b) => `Truce: ${a} – ${b}`,
    kept: (a, b) => `Truce held: ${a} – ${b}`,
    broken: (a, b) => `Truce broken: ${a} – ${b}`,
    vote: n => (n === null ? 'You abstain' : `Your vote: ${n}`),
    buy: '+1 vote for you',
    counter: n => `1 vote against ${n}`,
    council: 'World council',
    chosen: (n, k, need, mine) => (mine ? `your nation chosen (${k}/${need})` : `${n} chosen (${k}/${need})`),
    nobody: need => `nobody chosen (${need} nations needed)`,
    seat: (n, k, need) => `Council seat: ${n} (${k}/${need})`,
  },
  ja: {
    aidSent: n => `援助を送った → ${n}`,
    aidIn: n => `${n}に援助が届いた`,
    favour: k => `名声 ${k > 0 ? '+' : '−'}${Math.abs(k)}`,
    truce: (a, b) => `休戦：${a}と${b}`,
    kept: (a, b) => `休戦が守られた：${a}と${b}`,
    broken: (a, b) => `休戦が破られた：${a}と${b}`,
    vote: n => (n === null ? '棄権します' : `あなたの票：${n}`),
    buy: '自分に1票',
    counter: n => `${n}に反対1票`,
    council: '世界会議',
    chosen: (n, k, need, mine) => (mine ? `あなたの国が選ばれた（${k}/${need}）` : `${n}が選ばれた（${k}/${need}）`),
    nobody: need => `だれも選ばれず（${need}国の票が必要）`,
    seat: (n, k, need) => `会議の座：${n}（${k}/${need}）`,
  },
};
export const T = () => TEXT[lang() === 'en' ? 'en' : 'ja'];
/** Both tables have the same keys (tests read it). */
export const TEXT_KEYS = Object.freeze({ en: Object.keys(TEXT.en), ja: Object.keys(TEXT.ja) });

// ------------------------------------------------------------------ pure: where things are
/** A nation's seat: its own flag castle's tile (castles are posted: drawn through the fog by goalhud.mjs) or null. */
export function seatsOf(g) {
  const out = Array(NATIONS).fill(null);
  for (const c of g?.castles ?? []) if (isNation(c?.nation) && out[c.nation] === null && [c.p, c.q, c.tile].every(Number.isInteger)) out[c.nation] = { p: c.p, q: c.q, tile: c.tile };
  return out;
}
/** A tile {p, q, tile} as a world point {x, y}, or null. */
export function worldOf(at) {
  if (!at || ![at.p, at.q, at.tile].every(Number.isInteger)) return null;
  const h = tileHex(at.p, at.q, at.tile);
  return project(h.q, h.r);
}

// ------------------------------------------------------------------ pure: what happened (the effects to play)
/**
 * The effects for what changed between two looks. `entries`: the diplomacy log's entries added since the last look (as
 * the world wrote them); `prev` / `next`: the goal records (or null); `pledge`: {before, after} of the player's pledge
 * when it changed by the player's press (or null). → `[{kind, …}]`, in the order to play. Pure: reads only.
 */
export function diploFxEvents(entries, { prev = null, next = null, pledge = null } = {}) {
  const me = next?.player ?? prev?.player ?? null, out = [];
  const lastAt = new Map();
  for (const c of prev?.diplomacy?.caravans ?? []) lastAt.set(c.id, c.at);
  for (const c of next?.diplomacy?.caravans ?? []) if (!lastAt.has(c.id)) lastAt.set(c.id, c.at);
  for (const x of entries ?? []) {
    if (!x || typeof x !== 'object') continue;
    const own = x.from === me || x.by === me;
    switch (x.kind) {
      case 'aid': out.push({ kind: 'aid', id: `aid|${x.caravan}`, from: x.from, to: x.to, mat: x.mat, units: x.units, own: x.from === me, at: (next?.diplomacy?.caravans ?? []).find(c => c.id === x.caravan)?.at ?? null }); break;
      case 'delivered': out.push({ kind: 'delivered', id: `del|${x.caravan}`, from: x.from, to: x.to, mat: x.mat, units: x.units, favour: x.favour ?? 0, own: x.from === me, at: lastAt.get(x.caravan) ?? null }); break;
      case 'truce': out.push({ kind: 'truce', id: `truce|${x.a}:${x.b}|${x.bell}`, a: x.a, b: x.b, own: x.by === me }); break;
      case 'truce-kept': out.push({ kind: 'kept', id: `kept|${x.a}:${x.b}|${x.bell}`, a: x.a, b: x.b, favour: x.favour ?? 0, own }); break;
      case 'truce-broken': out.push({ kind: 'broken', id: `broken|${x.a}:${x.b}|${x.bell}`, a: x.a, b: x.b, own: x.by === me }); break;
      case 'favour-back': if (x.from === me && x.favour > 0) out.push({ kind: 'favour', id: `fb|${x.bell}|${x.to}`, delta: -x.favour, own: true }); break;
      case 'session': {
        const ballots = Object.entries(x.votes ?? {}).map(([v, c]) => ({ from: Number(v), to: c })).filter(b => isNation(b.from) && isNation(b.to) && b.from !== b.to);
        const spent = x.spend?.[me] ? (x.spend[me].buy ?? 0) + Object.values(x.spend[me].counter ?? {}).reduce((a, k) => a + k, 0) : 0;
        out.push({ kind: 'session', id: `session|${x.bell}`, bell: x.bell, chosen: isNation(x.chosen) ? x.chosen : null, streak: x.streak ?? 0, ballots, mine: isNation(me) && x.chosen === me, spent,
          need: next?.diplomacy?.rules?.needStreak ?? prev?.diplomacy?.rules?.needStreak ?? 2, needVotes: next?.diplomacy?.rules?.needVotes ?? prev?.diplomacy?.rules?.needVotes ?? 3 });
        break;
      }
      case 'elected': out.push({ kind: 'elected', id: `elected|${x.bell}`, nation: x.nation, mine: x.nation === me }); break;
      default: break;
    }
  }
  // the player's favour on the goal card: any change between two reads (aid credited, a truce kept, taken back, spent)
  const f0 = prev?.diplomacy?.favour?.[me], f1 = next?.diplomacy?.favour?.[me];
  if (isNation(me) && Number.isFinite(f0) && Number.isFinite(f1) && f0 !== f1) out.push({ kind: 'favourCard', id: `fc|${next?.turn ?? ''}|${f0}>${f1}`, delta: f1 - f0, favour: f1 });
  if (pledge && isNation(me)) {
    const a = pledge.before ?? { vote: null, buy: 0, counter: {} }, b = pledge.after ?? a;
    if ((a.vote ?? null) !== (b.vote ?? null)) out.push({ kind: 'vote', id: `vote|${b.vote ?? 'none'}|${pledge.seq ?? 0}`, from: me, to: isNation(b.vote) ? b.vote : null });
    if ((b.buy ?? 0) > (a.buy ?? 0)) out.push({ kind: 'buy', id: `buy|${b.buy}|${pledge.seq ?? 0}`, from: me, to: me });
    for (const [n, k] of Object.entries(b.counter ?? {})) if (k > (a.counter?.[n] ?? 0)) out.push({ kind: 'counter', id: `ctr|${n}|${k}|${pledge.seq ?? 0}`, from: me, to: Number(n) });
  }
  return out;
}

// ------------------------------------------------------------------ pure: the tiles (the still marks)
/**
 * The diplomacy tiles of a goal record: `{seat, peace, roads}` in world points, computed once per record change so the
 * painter allocates nothing. `seat`: the council's seat (the streak holder's castle) with its streak; `peace`: the
 * truces that hold; `roads`: the aid caravans on the road to the receiving castle. Pure.
 */
export function diploMarks(g) {
  const d = g?.diplomacy, empty = { seat: null, peace: [], roads: [], key: '' };
  if (!d) return empty;
  const seats = seatsOf(g), me = g.player;
  const pt = n => (isNation(n) ? worldOf(seats[n]) : null);
  let seat = null;
  const st = d.streak && isNation(d.streak.nation) && d.streak.count > 0 ? d.streak : null;
  if (st && pt(st.nation)) seat = { nation: st.nation, k: st.count, need: d.rules?.needStreak ?? 2, ...pt(st.nation), mine: st.nation === me };
  const peace = [];
  for (const t of d.truces ?? []) {
    const a = pt(t.a), b = pt(t.b);
    if (!a || !b) continue;
    const mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2, len = Math.hypot(b.x - a.x, b.y - a.y);
    peace.push({ a: t.a, b: t.b, ax: a.x, ay: a.y, bx: b.x, by: b.y, cx: mx, cy: my - len * 0.16, mx, my: my - len * 0.08, own: t.by === me, end: t.end });
  }
  const roads = [];
  for (const c of d.caravans ?? []) {
    const a = worldOf(c.at), b = pt(c.to);
    if (!a || !b) continue;
    roads.push({ id: c.id, from: c.from, to: c.to, ax: a.x, ay: a.y, bx: b.x, by: b.y, own: c.from === me });
  }
  const key = JSON.stringify([seat && [seat.nation, seat.k], peace.map(p => [p.a, p.b, p.own]), roads.map(r => [r.id, Math.round(r.ax), Math.round(r.ay)])]);
  return { seat, peace, roads, key };
}

// ------------------------------------------------------------------ drawing (canvas; tolerant of a proxy context)
const DASH = [0, 0], NO_DASH = [];
/** One laurel leaf: a pointed ellipse at (x, y) turned by `rot`. */
function leaf(ctx, x, y, len, rot, edge = false) {
  ctx.save?.(); ctx.translate?.(x, y); ctx.rotate?.(rot);
  ctx.beginPath(); ctx.ellipse?.(0, 0, len, len * 0.4, 0, 0, TAU); ctx.fill();
  if (edge) ctx.stroke();
  ctx.restore?.();
}
/** A wreath of two leafy arcs open at the top, round (x, y), radius r (world units), flattened as the ground is. */
export function wreath(ctx, x, y, r, { fill = DIP_TONE.olive, dark = DIP_TONE.oliveLo, leaves = 7, px = 1 } = {}) {
  const len = r * 0.3;
  for (const side of [-1, 1]) {
    ctx.strokeStyle = dark; ctx.lineWidth = 2.6 * px;
    ctx.beginPath();
    // left from the foot round to the upper left, right likewise: joined below, open at the top (a laurel crown)
    ctx.ellipse?.(x, y, r, r * FLATTEN, 0, side < 0 ? Math.PI * 0.52 : -Math.PI * 0.36, side < 0 ? Math.PI * 1.36 : Math.PI * 0.48);
    ctx.stroke();
    for (let i = 0; i < leaves; i++) {
      const a = side < 0 ? Math.PI * (0.6 + 0.74 * (i / (leaves - 1))) : Math.PI * (0.4 - 0.74 * (i / (leaves - 1)));
      const lx = x + Math.cos(a) * r, ly = y + Math.sin(a) * r * FLATTEN;
      // each leaf in its colour with a dark edge, so the wreath reads on parchment and on green land alike
      ctx.fillStyle = fill; ctx.strokeStyle = dark; ctx.lineWidth = 1.2 * px;
      leaf(ctx, lx, ly, len, a + side * Math.PI * 0.5 + side * 0.5, true);
    }
  }
}
/** A flat hex outline at (x, y) inset by `inset` (world units). */
function hexRim(ctx, x, y, inset = 0) {
  const r = R - inset;
  ctx.beginPath();
  for (let i = 0; i < 6; i++) { const a = Math.PI / 6 + (i * Math.PI) / 3, px = x + r * Math.cos(a), py = y + r * Math.sin(a) * FLATTEN; if (i) ctx.lineTo(px, py); else ctx.moveTo(px, py); }
  ctx.closePath();
}
/** A council ballot / sigil: a disc in the nation's colour with a brass rim and an ivory four-point star. */
export function sigil(ctx, x, y, r, fill, { alpha = 1, rim = DIP_TONE.brass, px = 1 } = {}) {
  if (alpha <= 0.01 || r <= 0) return;
  ctx.globalAlpha = alpha;
  ctx.fillStyle = 'rgba(12,22,20,0.35)'; ctx.beginPath(); ctx.ellipse?.(x, y + r * 0.95, r * 0.8, r * 0.28, 0, 0, TAU); ctx.fill();
  ctx.fillStyle = fill; ctx.beginPath(); ctx.arc(x, y, r, 0, TAU); ctx.fill();
  ctx.strokeStyle = rim; ctx.lineWidth = Math.max(1.2 * px, r * 0.18); ctx.stroke();
  ctx.fillStyle = DIP_TONE.ivory; ctx.beginPath();
  for (let i = 0; i < 8; i++) { const a = -Math.PI / 2 + (i * Math.PI) / 4, rr = i % 2 ? r * 0.2 : r * 0.62; const sx = x + Math.cos(a) * rr, sy = y + Math.sin(a) * rr; if (i) ctx.lineTo(sx, sy); else ctx.moveTo(sx, sy); }
  ctx.closePath(); ctx.fill();
  ctx.globalAlpha = 1;
}

/** Paint the still marks (`diploMarks`) into the map's ground pass; `s` = the painter's {px, zoom}. → things drawn. */
export function paintMarks(ctx, marks, s) {
  if (!marks) return 0;
  const px = s?.px ?? 1;
  let n = 0;
  // gift roads: thin dashed brass, the player's own brighter
  for (const r of marks.roads) {
    // a dark bed under a dashed brass line: it reads on the parchment and on the green land alike
    ctx.globalAlpha = r.own ? 0.55 : 0.3;
    ctx.strokeStyle = DIP_TONE.ink; ctx.lineWidth = (r.own ? 5 : 3.5) * px;
    ctx.beginPath(); ctx.moveTo(r.ax, r.ay); ctx.lineTo(r.bx, r.by); ctx.stroke();
    ctx.globalAlpha = r.own ? 1 : 0.6;
    ctx.strokeStyle = r.own ? DIP_TONE.brassHi : DIP_TONE.brass; ctx.lineWidth = (r.own ? 2.6 : 1.8) * px;
    DASH[0] = 6 * px; DASH[1] = 6 * px; ctx.setLineDash?.(DASH);
    ctx.stroke();
    ctx.setLineDash?.(NO_DASH);
    n++;
  }
  // peace marks: olive arc and calm rims on both seats
  for (const p of marks.peace) {
    ctx.globalAlpha = p.own ? 0.6 : 0.4;
    ctx.strokeStyle = DIP_TONE.oliveLo; ctx.lineWidth = (p.own ? 6.5 : 5) * px;
    ctx.beginPath(); ctx.moveTo(p.ax, p.ay); ctx.quadraticCurveTo?.(p.cx, p.cy, p.bx, p.by); ctx.stroke();
    ctx.globalAlpha = p.own ? 1 : 0.8;
    ctx.strokeStyle = DIP_TONE.oliveHi; ctx.lineWidth = (p.own ? 3.2 : 2.4) * px;
    DASH[0] = 9 * px; DASH[1] = 6 * px; ctx.setLineDash?.(DASH);
    ctx.stroke();
    ctx.setLineDash?.(NO_DASH);
    // the two seats: a calm olive rim (dark bed, light line) — the tiles of a nation at peace
    for (const [x, y] of [[p.ax, p.ay], [p.bx, p.by]]) {
      hexRim(ctx, x, y, R * 0.1);
      ctx.strokeStyle = DIP_TONE.oliveLo; ctx.lineWidth = 5 * px; ctx.stroke();
      ctx.strokeStyle = DIP_TONE.oliveHi; ctx.lineWidth = 2.4 * px; ctx.stroke();
    }
    // (the middle of the arc is path-tiles' `peace` banner tile — map/pathtiles.mjs, same place: no second glyph here)
    n++;
  }
  // the council's seat: a brass laurel wreath round the castle's tile, the streak in pips under it
  const st = marks.seat;
  if (st) {
    const wr = Math.max(R * 1.1, WREATH_MIN_PX * px);
    // a flat brass glow under the seat (one fill, no gradient), then the wreath, then the streak pips
    ctx.globalAlpha = 0.22; ctx.fillStyle = DIP_TONE.brassHi;
    ctx.beginPath(); ctx.ellipse?.(st.x, st.y, wr * 0.92, wr * 0.92 * FLATTEN, 0, 0, TAU); ctx.fill();
    ctx.globalAlpha = 1;
    wreath(ctx, st.x, st.y + wr * 0.05, wr, { fill: st.mine ? DIP_TONE.brassHi : DIP_TONE.brass, dark: DIP_TONE.brassLo, leaves: 8, px });
    const pr = Math.max(R * 0.12, 4.5 * px), gap = pr * 3, x0 = st.x - ((st.need - 1) * gap) / 2, y0 = st.y + wr * FLATTEN * 1.12;
    for (let i = 0; i < st.need; i++) {
      ctx.beginPath(); ctx.arc(x0 + i * gap, y0, pr, 0, TAU);
      ctx.fillStyle = i < st.k ? DIP_TONE.brassHi : 'rgba(12,22,20,0.45)'; ctx.fill();
      ctx.strokeStyle = DIP_TONE.brassLo; ctx.lineWidth = 1.2 * px; ctx.stroke();
    }
    n++;
  }
  ctx.globalAlpha = 1;
  return n;
}

// ------------------------------------------------------------------ the compositions (one per event)
const MAT_KIND = ['leaf', 'dust', 'shard'];   // food, wood, stone (MATERIALS order)
const colourOf = n => (isNation(n) ? NATION_FILL[n] : DIP_TONE.brass);
const darkOf = n => (isNation(n) ? NATION_DARK[n] : DIP_TONE.brassLo);

/** A ballot flying from one world point to another (top layer); reduced motion: it simply stands at the end and fades. */
function ballot(fx, from, to, fill, { delay = 0, seed = 'ballot', size = 0.34, rim = DIP_TONE.brass, land = null } = {}) {
  if (!from || !to) return null;
  const mode = fx.motionLevel?.() ?? 'full';
  const lift = R * 0.55, dist = Math.hypot(to.x - from.x, to.y - from.y), arc = Math.min(R * 3, dist * 0.35 + R * 0.6);
  if (mode !== 'full') {
    return fx.add({ name: 'dip-ballot', layer: 'top', dur: 0.9, delay, seed, draw(ctx, s) { const o = s.t < 0.2 ? s.t / 0.2 : s.t > 0.7 ? Math.max(0, (0.9 - s.t) / 0.2) : 1; sigil(ctx, to.x, to.y - lift, Math.max(R * size, BALLOT_MIN_PX * s.px), fill, { alpha: o, rim, px: s.px }); } });
  }
  return fx.add({ name: 'dip-ballot', layer: 'top', dur: BALLOT_SECS + 0.25, delay, seed, onEnd: land, draw(ctx, s) {
    const k = Math.min(1, s.t / BALLOT_SECS), e = k < 0.5 ? 2 * k * k : 1 - ((-2 * k + 2) ** 2) / 2;
    const x = from.x + (to.x - from.x) * e, y = from.y + (to.y - from.y) * e - lift - Math.sin(Math.PI * k) * arc;
    // its trail: three fading dots on the arc behind it
    for (let i = 3; i >= 1; i--) {
      const kk = Math.max(0, k - i * 0.05), ee = kk < 0.5 ? 2 * kk * kk : 1 - ((-2 * kk + 2) ** 2) / 2;
      ctx.globalAlpha = 0.18 * (4 - i) * (k < 1 ? 1 : Math.max(0, 1 - (s.t - BALLOT_SECS) / 0.25));
      ctx.fillStyle = DIP_TONE.brassHi; ctx.beginPath();
      ctx.arc(from.x + (to.x - from.x) * ee, from.y + (to.y - from.y) * ee - lift - Math.sin(Math.PI * kk) * arc, R * size * 0.28, 0, TAU); ctx.fill();
    }
    const sc = k < 1 ? 0.75 + 0.25 * Math.sin(Math.PI * k) + 0.1 : 1 + 0.25 * Math.max(0, 1 - (s.t - BALLOT_SECS) / 0.12);
    const o = k < 1 ? 1 : Math.max(0, 1 - (s.t - BALLOT_SECS) / 0.25);
    sigil(ctx, x, y, Math.max(R * size, BALLOT_MIN_PX * s.px) * sc, fill, { alpha: o, rim, px: s.px });
  } });
}

/** Play one event of diploFxEvents. `w` = {seats (world points by nation), doc}. Returns how many effects were asked for. */
export function playDiploEvent(fx, ev, w, t = T()) {
  if (!fx?.play || !ev) return 0;
  const seat = n => (isNation(n) ? w.seats[n] : null);
  let k = 0;
  const play = (name, a) => { k += (fx.play(name, a) ?? []).length; };
  switch (ev.kind) {
    case 'aid': {
      const at = worldOf(ev.at) ?? seat(ev.from);
      if (!at) return 0;
      play('ripple', { ...at, color: DIP_TONE.oliveHi, radius: ev.own ? 1.6 : 1, seed: ev.id });
      play('burst', { ...at, kind: MAT_KIND[ev.mat] ?? 'leaf', n: ev.own ? 16 : 7, height: 0.25, power: 0.8, seed: ev.id });
      if (ev.own) play('tag', { ...at, text: t.aidSent(nationName(ev.to)), tone: 'brass', color: colourOf(ev.to), dur: 2.4, seed: `${ev.id}|tag` });
      break;
    }
    case 'delivered': {
      const at = seat(ev.to) ?? worldOf(ev.at);
      if (!at) return 0;
      play('flash', { ...at, color: colourOf(ev.to), seed: ev.id });
      play('burst', { ...at, kind: 'coin', n: ev.own ? 14 : 6, height: 0.3, seed: ev.id });
      if (ev.own) {
        play('tag', { ...at, text: t.aidIn(nationName(ev.to)), tone: 'gold', color: colourOf(ev.to), dur: 2.2, seed: `${ev.id}|tag` });
        if (ev.favour > 0) play('label', { ...at, text: t.favour(ev.favour), color: DIP_TONE.brassHi, size: 24, lift: 1.1, delay: 0.35, seed: `${ev.id}|fav`, info: true });
        fx.sound?.('shimmer', { seed: ev.id });
      }
      break;
    }
    case 'truce': {
      for (const n of [ev.a, ev.b]) { const at = seat(n); if (at) play('ripple', { ...at, color: DIP_TONE.olive, radius: 1.8, seed: `${ev.id}|${n}` }); }
      const a = seat(ev.a), b = seat(ev.b);
      if (a && b) {
        const mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 - Math.hypot(b.x - a.x, b.y - a.y) * 0.08 };
        play('burst', { ...mid, kind: 'leaf', n: ev.own ? 14 : 6, height: 0.4, power: 0.7, colors: [DIP_TONE.olive, DIP_TONE.oliveHi], seed: ev.id });
        if (ev.own) play('tag', { ...mid, text: t.truce(nationName(ev.a), nationName(ev.b)), tone: 'ivory', color: DIP_TONE.olive, dur: 2.4, seed: `${ev.id}|tag` });
      }
      if (ev.own) fx.sound?.('bell', { seed: ev.id, level: 0.5 });
      break;
    }
    case 'kept':
    case 'broken': {
      const a = seat(ev.a), b = seat(ev.b);
      if (!a || !b) return 0;
      const mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 - Math.hypot(b.x - a.x, b.y - a.y) * 0.08 };
      if (ev.kind === 'kept') {
        play('ripple', { ...mid, color: DIP_TONE.brassHi, radius: 1.4, seed: ev.id });
        play('burst', { ...mid, kind: 'leaf', n: 10, height: 0.5, colors: [DIP_TONE.oliveHi, DIP_TONE.brassHi], seed: ev.id });
        if (ev.own) {
          play('tag', { ...mid, text: t.kept(nationName(ev.a), nationName(ev.b)), tone: 'gold', dur: 2.2, seed: `${ev.id}|tag` });
          if (ev.favour > 0) play('label', { ...mid, text: t.favour(ev.favour), color: DIP_TONE.brassHi, size: 24, delay: 0.3, seed: `${ev.id}|fav`, info: true });
        }
      } else {
        play('ripple', { ...mid, color: DIP_TONE.ember, radius: 1.2, seed: ev.id });
        play('burst', { ...mid, kind: 'shard', n: 9, height: 0.4, colors: [DIP_TONE.oliveLo, DIP_TONE.ember], seed: ev.id });
        if (ev.own) play('tag', { ...mid, text: t.broken(nationName(ev.a), nationName(ev.b)), tone: 'ember', dur: 2.4, seed: `${ev.id}|tag` });
      }
      break;
    }
    case 'favour': {
      const at = seat(w.player);
      if (at) play('label', { ...at, text: t.favour(ev.delta), color: ev.delta > 0 ? DIP_TONE.brassHi : '#b9b4a6', size: 22, lift: 1.2, seed: ev.id, info: true });
      break;
    }
    case 'favourCard': {
      // a number rises from the card's own favour line and the line flashes (fx `number` / `chip`, placed on the element:
      // the card may be re-rendered meanwhile — the engine looks the element up again every frame); nothing when folded
      const el = w.doc?.querySelector?.(FAVOUR_LINE), r = el?.getBoundingClientRect?.();
      if (!r || !(r.width || r.height)) return 0;
      play('number', { el: FAVOUR_LINE, text: t.favour(ev.delta), color: ev.delta > 0 ? DIP_TONE.brassHi : '#b9b4a6', size: 18, dy: 26, seed: ev.id });
      play('chip', { el: FAVOUR_LINE, color: ev.delta > 0 ? DIP_TONE.brassHi : '#b9b4a6', fill: 0.35, seed: `${ev.id}|chip` });
      break;
    }
    case 'vote':
    case 'buy':
    case 'counter': {
      const from = seat(ev.from), to = ev.to === null ? from : seat(ev.to);
      if (!from || !to) return 0;
      const fill = ev.kind === 'buy' ? DIP_TONE.brassHi : ev.kind === 'counter' ? DIP_TONE.ember : colourOf(ev.from);
      if (ballot(fx, ev.kind === 'buy' ? { x: from.x, y: from.y - R * 2.2 } : from, to, fill, { seed: ev.id, size: 0.4 })) k++;
      const text = ev.kind === 'vote' ? t.vote(ev.to === null ? null : nationName(ev.to)) : ev.kind === 'buy' ? t.buy : t.counter(nationName(ev.to));
      play('ripple', { ...to, color: ev.kind === 'counter' ? DIP_TONE.ember : DIP_TONE.brassHi, radius: 1.1, delay: BALLOT_SECS * 0.9, seed: `${ev.id}|land` });
      play('tag', { ...to, text, tone: ev.kind === 'counter' ? 'ember' : 'brass', color: colourOf(ev.to ?? ev.from), dur: 2, delay: BALLOT_SECS * 0.85, seed: `${ev.id}|tag` });
      fx.sound?.('seal', { seed: ev.id, delay: BALLOT_SECS * 0.9, level: 0.5 });
      break;
    }
    case 'session': {
      ev.ballots.forEach((b, i) => { if (ballot(fx, seat(b.from), seat(b.to), colourOf(b.from), { delay: i * BALLOT_GAP, seed: `${ev.id}|${b.from}`, size: 0.36 })) k++; });
      const land = BALLOT_SECS + BALLOT_GAP * Math.max(0, ev.ballots.length - 1);
      const at = seat(ev.chosen);
      if (at) {
        play('flash', { ...at, color: DIP_TONE.brassHi, delay: land, seed: `${ev.id}|flash` });
        play('ripple', { ...at, color: colourOf(ev.chosen), radius: 2.4, delay: land, seed: `${ev.id}|ring` });
        play('burst', { ...at, kind: 'coin', n: ev.mine ? 22 : 12, height: 0.5, delay: land, seed: `${ev.id}|coin` });
        play('raise', { ...at, fill: colourOf(ev.chosen), dark: darkOf(ev.chosen), delay: land, seed: `${ev.id}|raise` });
        if (ev.mine) fx.later?.(land)?.shake?.(CHOSEN_SHAKE[0], CHOSEN_SHAKE[1], { seed: `${ev.id}|shake` });
        fx.sound?.('bell', { seed: ev.id, delay: land, level: ev.mine ? 0.8 : 0.5 });
      }
      if (ev.spent > 0 && seat(w.player)) play('label', { ...seat(w.player), text: t.favour(-ev.spent * (w.favourPerVote ?? 1)), color: '#b9b4a6', size: 20, lift: 1.25, delay: 0.2, seed: `${ev.id}|spent`, info: true });
      break;
    }
    case 'elected': {
      const at = seat(ev.nation);
      if (at) { play('burst', { ...at, kind: 'coin', n: 28, height: 0.8, power: 1.2, seed: ev.id }); play('ripple', { ...at, color: DIP_TONE.brassHi, radius: 3.2, seed: `${ev.id}|ring` }); }
      break;
    }
    default: break;
  }
  return k;
}

/** The engine banner for a council (when the page shows none of its own): `{title, sub, tone}`. Pure. */
export function councilBannerArgs(ev, t = T()) {
  return { title: t.council, sub: ev.chosen === null ? t.nobody(ev.needVotes) : t.chosen(nationName(ev.chosen), ev.streak, ev.need, ev.mine), tone: ev.chosen === null ? 'brass' : ev.mine ? 'win' : 'brass', dur: 3.2 };
}

// ------------------------------------------------------------------ the page's part
/** The CSS: fix-rwp's council banner (#demo-council, Q-RWP-3 a) dressed in laurel when it is on the page. */
export const CSS = `#demo-council::before,#demo-council::after{content:'';position:absolute;top:50%;width:22px;height:40px;margin-top:-20px;background:radial-gradient(ellipse 5px 9px at 50% 18%,#8fa35a 90%,transparent 100%),radial-gradient(ellipse 5px 9px at 50% 50%,#8fa35a 90%,transparent 100%),radial-gradient(ellipse 5px 9px at 50% 82%,#8fa35a 90%,transparent 100%);opacity:.9;pointer-events:none}
#demo-council{position:fixed}#demo-council::before{left:-8px;transform:rotate(-14deg)}#demo-council::after{right:-8px;transform:rotate(14deg)}
#demo-council.dcb-mine{box-shadow:0 0 0 3px rgba(240,212,138,.55),0 8px 30px rgba(0,0,0,.45)}`;

/**
 * Start the diplomacy presentation on the demo page: `startDiplomacyFx(doc, {fx, world})`. Reads the world every LOG_MS
 * (the log only; the goal record when the log moved, after the player pressed a council / aid / peace button, and every
 * RECORD_MS), plays diploFxEvents and keeps the still marks for the map's ground pass. Never writes to the world.
 */
export function startDiplomacyFx(doc = globalThis.document, { fx = null, world = () => globalThis.__wyllsDemo?.world?.() } = {}) {
  if (!doc || !fx || doc.getElementById('demo-dipfx-style')) return null;
  const style = doc.createElement('style');
  style.id = 'demo-dipfx-style'; style.textContent = CSS; doc.head.appendChild(style);
  let liveRef = null, seen = 0, prev = null, marks = diploMarks(null), lastRecord = 0, pledgeSeq = 0, want = 0, busy = false, removePainter = null, holdUntil = 0;
  const played = new Set();
  const state = { marks: () => marks, played: () => [...played] };
  const ensurePainter = () => {
    if (removePainter || typeof fx.onPaint !== 'function') return;
    removePainter = fx.onPaint('ground', (ctx, s) => paintMarks(ctx, marks, s));
  };
  const invalidate = () => { try { fx.map?.invalidate?.(); } catch { /* no map yet */ } };
  doc.addEventListener('click', e => { if (e.target?.closest?.('#demo-goal [data-dg]')) { want = Date.now() + 350; pledgeSeq++; } }, true);
  async function look() {
    if (busy) return;
    busy = true;
    try {
      const live = await world();
      if (!live || typeof live.diplomacyLog !== 'function' || typeof live.goal !== 'function') return;
      const log = live.diplomacyLog() ?? [];
      // a new world (Play again / Start over): nothing of the old one is compared or told
      if (live !== liveRef || log.length < seen) { liveRef = live; seen = log.length; prev = null; played.clear(); marks = diploMarks(null); invalidate(); }
      const fresh = log.length > seen ? log.slice(seen) : [];
      seen = log.length;
      const now = Date.now();
      if (!fresh.length && !(want && now >= want) && now - lastRecord < RECORD_MS && prev) return;
      const pressed = want && now >= want; if (pressed) want = 0;
      lastRecord = now;
      const g = live.goal();
      if (!g?.diplomacy) return;
      // (the pledge changes only by the player's own press — a session clears buy / counter, which plays nothing — so it is
      //  compared on every read: a log entry that brings the read forward must not swallow the press)
      const pledge = prev?.diplomacy?.pledge && g.diplomacy.pledge ? { before: prev.diplomacy.pledge, after: g.diplomacy.pledge, seq: pledgeSeq } : null;
      // the first record of a page shows the marks but tells nothing old (fx/README: "nothing for what a page finds when it opens")
      const evs = prev ? diploFxEvents(fresh, { prev, next: g, pledge }) : [];
      const seats = seatsOf(g).map(worldOf);
      const w = { seats, player: g.player, favourPerVote: g.diplomacy.rules?.favourPerVote ?? 1, doc };
      for (const ev of evs) {
        if (played.has(ev.id)) continue;
        played.add(ev.id);
        playDiploEvent(fx, ev, w);
        // (fix-lp74, Q-LP74-3 ★: the result screen waits for this banner — goalhud.mjs councilHold —; it is told on the
        //  effects bus when asked for, with how long it stands)
        if (ev.kind === 'session') setTimeout(() => { const el = doc.getElementById('demo-council'); if (!(el && !el.hidden) && !doc.getElementById('demo-result')) { const args = { ...councilBannerArgs(ev), path: true }; fx.play?.('banner', args); busEmit('council-banner', { ms: Math.max(0, args.dur - 0.3) * 1000, chosen: ev.chosen }); } }, BANNER_AT * 1000);
      }
      prev = g;
      const m = diploMarks(g);
      if (m.key !== marks.key && Date.now() >= holdUntil) { marks = m; ensurePainter(); invalidate(); }
    } catch { /* the world is not made yet (or is reloading): the next look */ } finally { busy = false; }
  }
  const timer = setInterval(look, LOG_MS);
  look();
  /**
   * (browser checks and clips only, like the engine's ?fx= demo switch; the page never calls it) Play `events` (the shapes
   * diploFxEvents returns) on the current seats, and show the still marks of `marks` — `{streak: {nation, count}, truces:
   * [{a, b, by}], caravans: [{id, from, to, at}]}` laid over the record's diplomacy — for `holdMs`. Nothing is written to
   * the world; the next real record after `holdMs` replaces the marks.
   */
  async function preview(events = [], spec = null, holdMs = 8000) {
    const live = await world(), g = live?.goal?.();
    if (!g?.diplomacy) return 0;
    const w = { seats: seatsOf(g).map(worldOf), player: g.player, favourPerVote: g.diplomacy.rules?.favourPerVote ?? 1, doc };
    let k = 0;
    for (const ev of events) { k += playDiploEvent(fx, ev, w); if (ev.kind === 'session') setTimeout(() => fx.play?.('banner', { ...councilBannerArgs(ev), path: true }), BANNER_AT * 1000); }
    if (spec) { marks = diploMarks({ ...g, diplomacy: { ...g.diplomacy, ...spec } }); holdUntil = Date.now() + holdMs; ensurePainter(); invalidate(); }
    return k;
  }
  const handle = { ...state, look, preview, playing: () => fx.playing?.() ?? [], stop() { clearInterval(timer); removePainter?.(); style.remove(); } };
  // (for the browser checks only — path-diplomacy-check.mjs reads what was played and the marks; nothing here writes)
  //  (its own global: __wyllsDemo is frozen by boot.mjs)
  globalThis.__wyllsPathDiplomacy = handle;
  return handle;
}
