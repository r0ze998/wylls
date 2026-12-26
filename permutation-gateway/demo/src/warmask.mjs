// The WAR's MASKED RULERS (Pot PR 5, owner r0ze 2026-12-13 18:09 JST + Q-2 (a) 18:29; spec ch.3 「1×3設計」 ③ 仮面の信用履歴
// and the table's 「仮面の札」, ch.6 「12/13追加」 Pot PR 5). Until the Mask-Off at the end, every other seat is a MASKED RULER:
// its card shows ONLY its alliance fulfilment rate (e.g. 92%) and its matches played (e.g. 24 matches / 24戦); a seat with 0
// matches shows "0 matches" / 「0戦」 and NO rate. Its persona and whether it is a person or an AI stay hidden until the end
// (the war card's "Practice war: the other 5 nations are all AI" honesty line stays — it names no persona).
//
// PURE: words, the mask's drawing and the seat's numbers from the goal record (screens/demopersona.mjs maskedRep — the one
// rule: Pot PR 2's simulated past + this match's ended alliances; the record carries both, `pact.rep` and `pact.fulfil`).
// Only the lazy ?war=1 chunks import this file (warpact-hud.mjs during the match, warresult.mjs at the Mask-Off).
//
// THE MASK (Q-POT5-1 ★): the spec says to reuse the ruler card's ivory half-mask, but no such picture exists in the repo
// (the six character portraits wear no mask; Borealis's brass mask is its own face). Until r0ze's art comes, a small inline
// SVG — an ivory half-mask with a brass rim and two eye holes, in the page's own ivory (#f4efe0) and brass (#8a6a1c) — stands
// for it: attributes only (no style: the page's CSP), no file, no request.
import { maskedRep } from '../../screens/demopersona.mjs';

const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

/** The words (no persona name, no "person" / "AI" — the mask hides both; no crypto word). */
export const MASK_TEXT = {
  en: {
    title: 'Masked ruler',
    rate: r => `${r}%`,
    matches: k => `${k} match${k === 1 ? '' : 'es'}`,
    long: (r, k) => (Number.isInteger(r) ? `kept ${r}% of alliances · ${k} match${k === 1 ? '' : 'es'}` : `${k} match${k === 1 ? '' : 'es'}`),
    what: 'Alliance record: the share of alliances this seat kept, over the matches it has played. Who rules it is shown at the end.',
  },
  ja: {
    title: '仮面の支配者',
    rate: r => `${r}%`,
    matches: k => `${k}戦`,
    long: (r, k) => (Number.isInteger(r) ? `同盟履行率${r}%・${k}戦` : `${k}戦`),
    what: '同盟の履行の記録：この席がこれまでの試合で守った同盟の割合。誰が治めているかは最後に明かされます。',
  },
};
const T = l => MASK_TEXT[l === 'en' ? 'en' : 'ja'];

/** The ivory half-mask (inline SVG, `size` px wide; 32 × 20 view). */
export function maskSvg(size = 18) {
  const h = Math.round(size * 20 / 32);
  return `<svg class="wm-mask" viewBox="0 0 32 20" width="${size}" height="${h}" aria-hidden="true" focusable="false"><path d="M2 6.5C2 2.6 8 1.2 16 2.4 24 1.2 30 2.6 30 6.5 30 12.4 26 16.6 21 16.6 18.2 16.6 17.2 13.6 16 13.6 14.8 13.6 13.8 16.6 11 16.6 6 16.6 2 12.4 2 6.5Z" fill="#f4efe0" stroke="#8a6a1c" stroke-width="1.3" stroke-linejoin="round"/><path d="M5 4.6C9 3.4 12.5 3.6 16 4.4 19.5 3.6 23 3.4 27 4.6" fill="none" stroke="#c9a24a" stroke-width=".9"/><ellipse cx="10.3" cy="8.6" rx="3.5" ry="2.1" fill="#2a2214"/><ellipse cx="21.7" cy="8.6" rx="3.5" ry="2.1" fill="#2a2214"/></svg>`;
}

/**
 * Seat n's masked numbers in goal record `g` now (`{rate, matches, ended}`); null without the war's pact record or before the
 * world has dealt the seats their past (`pact.rep` comes with the personas, at the posting) — no card then, never a false "0 matches".
 */
export function seatRep(g, n) {
  const rec = g?.pact;
  if (!rec || !Number.isInteger(n) || !Array.isArray(rec.rep)) return null;
  return maskedRep(rec.rep?.[n] ?? null, rec.fulfil?.[n] ?? null, { over: !!g.result });
}

/** The seat's line (plain text): "kept 92% of alliances · 24 matches" / 「同盟履行率92%・24戦」; 0 matches: "0 matches" / 「0戦」. */
export function repLong(r, l = 'en') {
  const m = Number.isInteger(r?.matches) ? r.matches : 0;
  return T(l).long(m > 0 && Number.isInteger(r?.rate) ? r.rate : null, m);
}

/** The seat's attributes (the checks read these: the numbers only). */
const repAttrs = (n, r) => ` data-wm-seat="${n}" data-wm-matches="${Number.isInteger(r?.matches) ? r.matches : 0}"${Number.isInteger(r?.matches) && r.matches > 0 && Number.isInteger(r?.rate) ? ` data-wm-rate="${r.rate}"` : ''}`;

/** The strip's mini seat card under a flag: the rate (when any) over the matches. */
export function seatMiniHtml(n, r, l = 'en') {
  if (!r) return '';
  const t = T(l), m = Number.isInteger(r?.matches) ? r.matches : 0, rate = m > 0 && Number.isInteger(r?.rate) ? r.rate : null;
  return `<small class="wm-mini"${repAttrs(n, r)} title="${esc(t.what)}">${rate !== null ? `<b>${esc(t.rate(rate))}</b>` : ''}<span>${esc(t.matches(m))}</span></small>`;
}

/** The pact card's masked seat card: the mask, "Masked ruler", the rate and matches. */
export function seatCardHtml(n, r, l = 'en') {
  const t = T(l), m = Number.isInteger(r?.matches) ? r.matches : 0, rate = m > 0 && Number.isInteger(r?.rate) ? r.rate : null;
  return `<div class="wm-card"${repAttrs(n, r)}>${maskSvg(34)}<span class="wm-k"><b>${esc(t.title)}</b><small title="${esc(t.what)}">${rate !== null ? `<em class="wm-rate">${esc(t.rate(rate))}</em> ` : ''}<em class="wm-matches">${esc(t.matches(m))}</em></small></span></div>`;
}

/** The Relations row's tag: the small mask and the seat's line. */
export function seatTagHtml(n, r, l = 'en') {
  return `<span class="wm-tag"${repAttrs(n, r)}>${maskSvg(16)} ${esc(repLong(r, l))}</span>`;
}

/** The style (the lazy chunks add it once). */
export const MASK_CSS = `
.wm-mask{display:inline-block;vertical-align:middle;flex:none}
#demo-goal .wp-seat{display:flex;flex-direction:column;align-items:flex-start;min-width:0}
#demo-goal .wm-mini{display:flex;flex-direction:column;align-items:flex-start;font-size:10px;line-height:1;opacity:.92;padding:1px 0 0 1px;white-space:nowrap}
#demo-goal .wm-mini b{font-size:11px;font-variant-numeric:tabular-nums}
#demo-goal .wm-mini span{font-size:9px}
#demo-goal .wp-flag .wp-mask{position:absolute;left:-5px;bottom:-5px;line-height:0;font-style:normal}
#war-pact-card .wm-card{display:flex;align-items:center;gap:8px;margin:6px 10px 2px;padding:5px 8px;border:1.5px solid #8a6a1c;border-radius:9px;background:#fffaf0}
#war-pact-card .wm-k{display:flex;flex-direction:column;gap:1px;line-height:1.25}
#war-pact-card .wm-k small{font-size:13px}
#war-pact-card .wm-k em{font-style:normal}
#war-pact-card .wm-rate{font-weight:800;font-size:15px;font-variant-numeric:tabular-nums}
.wm-tag{display:inline-flex;align-items:center;gap:3px;margin-left:4px;font-size:12px;opacity:.9;white-space:nowrap}
`;
