// The UNEXPLORED MARKER on the map of a local world started with the launcher's TEST flag `--unexplored-marker`
// (recs1m3-display; owner r0ze 2026-12-04 15:00, Q-RECS1M-3 (a)). hud/worldgoals.mjs mapMarker hands it here from the
// judge's answer (permutation-gateway src/frontier/local-play-marker.mjs markerAnswerOf); without the flag it is null and
// nothing is painted.
//
// The walletless demo's own mark, redrawn on the map's canvas: permutation-gateway/demo/src/goalhud.mjs markerSvg (a
// cairn with a pennant — grey while nobody holds it, its holder's colour while one does; the same SVG path data, through
// Path2D) and placeFlags (under it a dark tag: "?" while nobody holds it, else "held/hold" — the demo's "64/65"). Shown
// through the fog, as the demo shows it: the marker's place is posted, and who stands on it is the judge's public answer.
// Screen sized: the same mark near and far.
import { L } from '../../lang.mjs';
import { FACTION_COLORS } from '../fi18n.mjs';

/** goalhud.mjs markerSvg, viewBox 24 × 26: the cairn's three stones, the pole, the pennant. */
const CAIRN = 'M4 24h16l-2-5H6zM7 19h10l-1.5-4h-7zM9 15h6l-1-3h-4z';
const POLE = 'M12 12V1.5';
const PENNANT = 'M12.7 2h8l-2.2 2.6 2.2 2.6h-8z';
const VIEW_W = 24, VIEW_H = 26;
const nation = f => Number.isInteger(f) && f >= 0 && f < 6;
let paths = null;
const pathsOf = () => (paths ??= typeof Path2D === 'function' ? { cairn: new Path2D(CAIRN), pole: new Path2D(POLE), pennant: new Path2D(PENNANT) } : null);

/** The tag under the mark: "?" while nobody holds it, else "held/hold" (goalhud.mjs placeFlags). */
export const markerTag = m => (nation(m?.holder) ? `${m.held}/${m.hold}` : '?');
/** The mark's name (its title in the demo: goalhud.mjs TEXT markerLabel). */
export const markerName = () => L`未踏の印`;

/**
 * Paint the marker with its foot at world point (x, y) on a context in world px at `zoom` (`size` screen px tall).
 * → the painted box in world px `{x0, y0, x1, y1}`, or null when nothing could be painted.
 */
export function paintGoalMarker(g, x, y, m, { zoom = 1, size = 30 } = {}) {
  const P = pathsOf();
  if (!g?.save || !P || !(zoom > 0)) return null;
  const s = size / VIEW_H / zoom, w = VIEW_W * s, h = VIEW_H * s;
  const held = nation(m?.holder), fill = held ? FACTION_COLORS[m.holder] ?? '#d8d2c0' : '#d8d2c0';
  g.save();
  g.translate(x - w / 2, y - h);
  g.scale(s, s);
  g.lineJoin = 'round'; g.lineCap = 'round';
  g.shadowColor = 'rgba(0,0,0,.6)'; g.shadowBlur = 2; g.shadowOffsetY = 1;
  g.fillStyle = '#b9ae93'; g.fill(P.cairn); g.strokeStyle = '#4a4232'; g.lineWidth = 1.1; g.stroke(P.cairn);
  g.shadowColor = 'transparent';
  g.strokeStyle = '#3a2a10'; g.lineWidth = 1.4; g.stroke(P.pole);
  g.fillStyle = fill; g.fill(P.pennant); g.strokeStyle = held ? '#141c19' : '#5a5446'; g.lineWidth = 1.1; g.stroke(P.pennant);
  g.restore();
  // the tag: a dark rounded box with gold figures (goalhud.mjs `.demo-castle span`)
  const text = markerTag(m), fs = 11 / zoom, pad = 4 / zoom;
  g.save();
  g.font = `700 ${11}px system-ui, sans-serif`;
  const tw = (g.measureText?.(text)?.width ?? text.length * 6.5) / zoom;
  const bx = x - tw / 2 - pad, by = y + 1 / zoom, bw = tw + pad * 2, bh = fs + 3 / zoom;
  g.font = `700 ${fs}px system-ui, sans-serif`;
  g.fillStyle = 'rgba(18,38,34,.88)';
  g.beginPath();
  if (typeof g.roundRect === 'function') g.roundRect(bx, by, bw, bh, 4 / zoom); else g.rect(bx, by, bw, bh);
  g.fill();
  g.fillStyle = '#ffd24d'; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillText(text, x, by + bh / 2 + 0.5 / zoom);
  g.restore();
  return { x0: Math.min(x - w / 2, bx), y0: y - h, x1: Math.max(x + w / 2, bx + bw), y1: by + bh };
}
