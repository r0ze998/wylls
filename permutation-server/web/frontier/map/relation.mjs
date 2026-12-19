// RELATIONS AT A GLANCE (item ㉔ slice ㉔-3 関係, owner 2026-11-30 09:33/09:45 JST; display only, no rule).
//
// How another nation's village or host stands to the viewer, told by a MARK of its own shape and a word, never by
// colour alone (the six nation colours include close reds and oranges, NATION_FILL in palette.mjs):
//
//   own      yours                                    no extra mark: your plate is already ruled twice in gold and
//                                                     drawn larger (plates.mjs), your pills have the gold rim (units.mjs)
//   ally     your nation, or a nation with a pact     two linked rings
//   hostile  a nation with no pact (they fight)       crossed swords
//   neutral  no nation: a bandit camp, a traveler,    an open ring with a bar (the card only: on the map a camp has
//            land no one holds                        its tent and a traveler its own marker)
//
// The rule it reads is the program's (clash.rs RELATIONS): bit a*8+b of a Province's `relations` set = nations a and
// b are not hostile there (peace, NAP or alliance); the same nation is never hostile to itself (map/actions.mjs calm,
// hud/inspect.mjs friendly). Nothing here decides who fights: it only names what that bit already says.
//
// Sources compared (reports/ux24-3-relations.md has the links): Civilization VI's diplomacy ribbon (war = crossed
// swords, alliance its own icon, neutral no icon); Unciv's city banner (own / at war / other drawn apart on the map,
// a text "At war with …" / "Allied with …" list in the overview); Freeciv's players dialog ("Dipl.State" as text) and
// tile text ("Territory of X (Hostile)"); WCAG 2.2 SC 1.4.1 and the Game Accessibility Guidelines (colour only as a
// back-up to a symbol or a word), Okabe & Ito (shapes, line types, direct labels). Every relation therefore has its
// own SHAPE, not one shape in several colours, and the card says the word beside it.
import { L } from '../../lang.mjs';
import { GLYPHS, paintGlyph } from './glyphs.mjs';

/** The four relations, in the card's order. */
export const RELATION_IDS = Object.freeze(['own', 'ally', 'hostile', 'neutral']);

/** Whether nations a and b are not hostile under a Province's `relations` (bit a*8+b; the same nation always). */
export function calmPair(relations, a, b) {
  if (a === b) return true;
  if (relations === undefined || relations === null) return false;
  try { return ((BigInt(relations) >> BigInt((a % 8) * 8 + (b % 8))) & 1n) === 1n; } catch { return false; }
}

/**
 * How `faction`'s village or host stands to `viewer`: 'own' (`mine`: the viewer's own), 'ally', 'hostile' or 'neutral'
 * (no nation: faction outside 0..5). `viewer` null (not joined, spectating): null — no relation is drawn for nobody.
 */
export function relationOf(viewer, faction, relations, { mine = false } = {}) {
  if (mine) return 'own';
  if (!Number.isInteger(faction) || faction < 0 || faction > 5) return 'neutral';
  if (!Number.isInteger(viewer) || viewer < 0 || viewer > 5) return null;
  return calmPair(relations, viewer, faction) ? 'ally' : 'hostile';
}

/** Why a nation is an ally: 'nation' (the viewer's own nation) or 'pact' (a nation whose relation bit is set). */
export const allyWhy = (viewer, faction) => (viewer === faction ? 'nation' : 'pact');

/** The relation's word (the card, the legend, the tile card). */
export const RELATION_TEXT = Object.freeze({
  own: () => L`あなた`,
  ally: () => L`味方`,
  hostile: () => L`敵対`,
  neutral: () => L`中立`,
});

/** One line on what each relation means (the card's key). */
export const RELATION_HELP = Object.freeze({
  own: () => L`あなたの村と軍勢。金の二重線で囲みます。`,
  ally: () => L`あなたの国の村と軍勢、または協定のある国。つながった輪の印です。戦いません。`,
  hostile: () => L`協定のない国。交差した剣の印です。出会えば戦います。`,
  neutral: () => L`どの国にも属さないもの（蛮族の野営地、旅人、まだ誰のものでもない土地）。棒の入った輪の印です。`,
});

/** The marks' vector data on the 24-px grid of glyphs.mjs: paths [d, fill tone] and circles [cx, cy, r]. */
export const RELATION_MARKS = Object.freeze({
  own: null,
  ally: Object.freeze({ paths: [], circles: [[9, 12, 5.2], [15, 12, 5.2]] }),
  hostile: Object.freeze({ glyph: 'swords' }),
  neutral: Object.freeze({ paths: [['M7.5 12h9', 0]], circles: [[12, 12, 7]] }),
});

/** The badge's disc: dark metal, an ivory mark, a rim that also differs by relation (solid for an ally, doubled for a foe). */
export const BADGE = Object.freeze({ fill: 'rgba(15,32,29,.96)', mark: '#f4efe0', rim: { ally: '#9fd3c7', hostile: '#ff9a7a', neutral: '#c9c3b0' } });

/**
 * The relation's badge on a canvas: a disc of `size` (diameter, context units) centred at (x, y), its mark inside.
 * 'own' and null draw nothing (the plate / pill already says it). Returns whether it drew.
 */
export function paintRelationBadge(g, rel, x, y, size, { k = 1, alpha = 1 } = {}) {
  const M = RELATION_MARKS[rel];
  if (!M || !g?.save) return false;
  const r = size / 2;
  g.save();
  g.globalAlpha = alpha;
  g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.fillStyle = BADGE.fill; g.fill();
  g.strokeStyle = BADGE.rim[rel]; g.lineWidth = 1.2 * k; g.stroke();
  // (a foe's disc is ruled twice: in grayscale the rim's colour is gone, the second ring is not)
  if (rel === 'hostile') { g.beginPath(); g.arc(x, y, r - 2.2 * k, 0, Math.PI * 2); g.lineWidth = 0.8 * k; g.stroke(); }
  g.restore();
  const inner = size * 0.74;
  if (M.glyph) { paintGlyph(g, M.glyph, x, y, inner, { colour: BADGE.mark, weight: 2.2, alpha }); return true; }
  g.save();
  g.globalAlpha = alpha;
  g.translate(x - inner / 2, y - inner / 2); g.scale(inner / 24, inner / 24);
  g.strokeStyle = BADGE.mark; g.lineWidth = 2.2; g.lineCap = 'round';
  for (const [cx, cy, rr] of M.circles ?? []) { g.beginPath(); g.arc(cx, cy, rr, 0, Math.PI * 2); g.stroke(); }
  for (const [d] of M.paths ?? []) { if (typeof Path2D !== 'undefined') g.stroke(new Path2D(d)); }
  g.restore();
  return true;
}

/** The same badge as inline SVG (the card, the legend): the map's and the card's marks are one drawing. */
export function relationSvg(rel, size = 18) {
  if (rel === 'own') {
    // (the card's own row: the gold double rule the map draws round your plate)
    return `<svg class="rel-mark rel-own" width="${size}" height="${size}" viewBox="0 0 24 24" aria-hidden="true"><rect x="2" y="5" width="20" height="14" rx="4" fill="${BADGE.fill}" stroke="#ffd24d" stroke-width="2"/><rect x="5" y="8" width="14" height="8" rx="2" fill="none" stroke="#fffcf0" stroke-width="1.2"/></svg>`;
  }
  const M = RELATION_MARKS[rel];
  if (!M) return '';
  const inner = M.glyph
    ? GLYPHS[M.glyph].paths.map(([d]) => `<path d="${d}"/>`).join('')
    : [...(M.circles ?? []).map(([cx, cy, r]) => `<circle cx="${cx}" cy="${cy}" r="${r}"/>`), ...(M.paths ?? []).map(([d]) => `<path d="${d}"/>`)].join('');
  const second = rel === 'hostile' ? `<circle cx="12" cy="12" r="9.2" fill="none" stroke="${BADGE.rim.hostile}" stroke-width="0.9"/>` : '';
  return `<svg class="rel-mark rel-${rel}" width="${size}" height="${size}" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="11.3" fill="${BADGE.fill}" stroke="${BADGE.rim[rel]}" stroke-width="1.3"/>${second}<g transform="translate(3.1 3.1) scale(.74)" fill="none" stroke="${BADGE.mark}" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">${inner}</g></svg>`;
}

// ------------------------------------------------------------------ the war's status marks (solo-war-p4)
// (wylls-solo-mvp-handoff.md PR 4: "裏切り者の印 — その国の村の名札・城・兵に赤い短剣のバッジ（形で区別。色だけにしない）。残り
//  ターンの小さな数字" / "追放 — 名札に鎖のバッジ") Two STATUS marks beside the relations — RELATION_IDS unchanged: a status is
// a nation's, whoever looks at it. Each its own shape: the traitor's DAGGER (a blade, its guard and pommel), the exile's
// CHAIN (two linked rings, side by side), on a disc whose rim is drawn twice for the dagger and dashed for the chain, so a
// greyscale screen still tells them apart; the turns left in a small number on the disc's lower right. The walletless
// demo's war (?war=1, warvisuals-hud.mjs) sets them from the goal record's pact field; every other page never does, and
// with none set nothing here draws (plates.mjs / units.mjs ask `statusOf` and get []).
export const STATUS_IDS = Object.freeze(['traitor', 'exiled']);
export const STATUS_MARKS = Object.freeze({
  traitor: Object.freeze({ fill: 'M12 2.5 14.2 13.5 12 15.6 9.8 13.5Z', paths: ['M6.5 15.2h11', 'M12 16.4v3.6'], circles: [[12, 21.4, 1.3]] }),
  exiled: Object.freeze({ paths: ['M4 9.2h6.2a2.8 2.8 0 0 1 0 5.6H4a2.8 2.8 0 0 1 0-5.6Z', 'M13.8 9.2H20a2.8 2.8 0 0 1 0 5.6h-6.2a2.8 2.8 0 0 1 0-5.6Z'], circles: [] }),
});
export const STATUS_BADGE = Object.freeze({ fill: { traitor: 'rgba(92,14,18,.96)', exiled: 'rgba(38,34,30,.96)' }, mark: '#fff2ec', rim: { traitor: '#ff6b5a', exiled: '#c9c3b0' } });
let statusNow = new Map();
/** The marks now (the war page's): `{traitor: {nation: turnsLeft}, exiled: {nation: turnsLeft}}`; null clears. → whether they changed. */
export function setStatusMarks(marks) {
  const next = new Map();
  for (const id of STATUS_IDS) for (const [n, left] of Object.entries(marks?.[id] ?? {})) {
    const f = Number(n);
    if (!Number.isInteger(f) || f < 0 || f > 5 || !(left > 0)) continue;
    next.set(f, [...(next.get(f) ?? []), { id, left: Math.floor(left) }]);
  }
  const sig = m => JSON.stringify([...m].sort((a, b) => a[0] - b[0]));
  if (sig(next) === sig(statusNow)) return false;
  statusNow = next;
  return true;
}
/** A nation's status marks now: `[{id, left}]`, [] for none. */
export const statusOf = faction => statusNow.get(faction) ?? [];
/** A status badge on a canvas, as paintRelationBadge: a disc of `size` centred at (x, y), its mark, its turns left. */
export function paintStatusBadge(g, id, x, y, size, { k = 1, alpha = 1, left = null } = {}) {
  const M = STATUS_MARKS[id];
  if (!M || !g?.save) return false;
  const r = size / 2;
  g.save();
  g.globalAlpha = alpha;
  g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.fillStyle = STATUS_BADGE.fill[id]; g.fill();
  g.strokeStyle = STATUS_BADGE.rim[id]; g.lineWidth = 1.4 * k;
  if (id === 'exiled') g.setLineDash?.([2.2 * k, 1.6 * k]);
  g.stroke(); g.setLineDash?.([]);
  if (id === 'traitor') { g.beginPath(); g.arc(x, y, r - 2.3 * k, 0, Math.PI * 2); g.lineWidth = 0.9 * k; g.stroke(); }
  const inner = size * 0.74;
  g.translate(x - inner / 2, y - inner / 2); g.scale(inner / 24, inner / 24);
  g.strokeStyle = STATUS_BADGE.mark; g.fillStyle = STATUS_BADGE.mark; g.lineWidth = 2.1; g.lineCap = 'round'; g.lineJoin = 'round';
  if (typeof Path2D !== 'undefined') {
    if (M.fill) g.fill(new Path2D(M.fill));
    for (const d of M.paths) g.stroke(new Path2D(d));
  }
  for (const [cx, cy, rr] of M.circles) { g.beginPath(); g.arc(cx, cy, rr, 0, Math.PI * 2); g.fill(); }
  g.restore();
  if (Number.isInteger(left) && left > 0) {
    const nr = Math.max(5.5 * k, size * 0.3), nx = x + r * 0.72, ny = y + r * 0.72;
    g.save(); g.globalAlpha = alpha;
    g.beginPath(); g.arc(nx, ny, nr, 0, Math.PI * 2); g.fillStyle = '#fff2ec'; g.fill(); g.strokeStyle = STATUS_BADGE.fill[id]; g.lineWidth = 1 * k; g.stroke();
    g.fillStyle = '#2a0b0d'; g.font = `800 ${Math.round(nr * 1.45)}px system-ui, sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText(String(left), nx, ny + 0.5 * k);
    g.restore();
  }
  return true;
}
/** The same badge as inline SVG (the war strip, the pact card): one drawing on the map and in the HUD. */
export function statusSvg(id, size = 18, left = null) {
  const M = STATUS_MARKS[id];
  if (!M) return '';
  const rim = id === 'traitor' ? `<circle cx="12" cy="12" r="9.4" fill="none" stroke="${STATUS_BADGE.rim.traitor}" stroke-width="0.9"/>` : '';
  const dash = id === 'exiled' ? ' stroke-dasharray="2.2 1.6"' : '';
  const inner = `${M.fill ? `<path d="${M.fill}" fill="${STATUS_BADGE.mark}" stroke="none"/>` : ''}${M.paths.map(d => `<path d="${d}"/>`).join('')}${M.circles.map(([cx, cy, r]) => `<circle cx="${cx}" cy="${cy}" r="${r}" fill="${STATUS_BADGE.mark}"/>`).join('')}`;
  const num = Number.isInteger(left) && left > 0 ? `<circle cx="19.5" cy="19.5" r="4.5" fill="#fff2ec" stroke="${STATUS_BADGE.fill[id]}"/><text x="19.5" y="21.3" text-anchor="middle" font-size="6.5" font-weight="800" fill="#2a0b0d" font-family="system-ui,sans-serif">${left}</text>` : '';
  return `<svg class="status-mark status-${id}" width="${size}" height="${size}" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="11.3" fill="${STATUS_BADGE.fill[id]}" stroke="${STATUS_BADGE.rim[id]}" stroke-width="1.3"${dash}/>${rim}<g transform="translate(3.1 3.1) scale(.74)" fill="none" stroke="${STATUS_BADGE.mark}" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round">${inner}</g>${num}</svg>`;
}
