// "Join the next round" (war-round scope item 4, r0ze 2026-12-07 00:36): ONE small line that points the players of the
// walletless demo at the group where the next war round is announced. It stands on the demo's result screen
// (permutation-gateway/demo/src/goalhud.mjs), on the title scene (intro/title.mjs) and on the nation picker
// (screens/join.mjs) — the last two only in the demo (`FS.sample.demo`).
//
// >>> PLACEHOLDER — EMPTY ON PURPOSE. r0ze has not made the Telegram group yet. Put its invite link here, e.g.
// >>> 'https://t.me/<group>' (https://t.me/ or https://telegram.me/ only). While it is empty — or anything else —
// >>> every one of the three lines is HIDDEN: no dead link, no "coming soon".
export const NEXT_ROUND_URL = '';

/** The link to show for `url` (default: the constant above), or null: hidden. Only an https Telegram address is shown. */
export function nextRoundHref(url = NEXT_ROUND_URL) {
  if (typeof url !== 'string' || !url) return null;
  let u;
  try { u = new URL(url); } catch { return null; }
  if (u.protocol !== 'https:' || !['t.me', 'telegram.me'].includes(u.hostname) || u.username || u.password || u.port) return null;
  if (u.pathname.length < 2) return null;
  return u.href;
}

/** Escaped for an HTML attribute (the line is written as markup by the demo's result screen too). */
const attr = s => String(s).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

/**
 * The line's markup — `<p class="next-round" data-next-round="where"><a …>words</a></p>` — or '' when hidden.
 * `words`: the link's text in the page's language (the caller's table); `where`: 'result' | 'title' | 'join'.
 * It opens in a new tab, so the demo's world (in this tab) goes on.
 */
export function nextRoundLine({ words, where, url = NEXT_ROUND_URL } = {}) {
  const href = nextRoundHref(url);
  if (!href || !words) return '';
  return `<p class="next-round" data-next-round="${attr(where ?? '')}"><a href="${attr(href)}" target="_blank" rel="noopener noreferrer">${attr(words)}</a></p>`;
}
