// The entry page of the demo (…/wylls/): it only opens the game page. LPT-10: the address's own ?… and #… go with it
// (…/wylls/?tiles=off, ?lang=ja), which a plain meta refresh dropped. `forward` is written into the page as it stands
// here (build.mjs: `(${forward})(location)`), so it may name nothing but its argument.
export const GAME_PAGE = 'frontier/index.html';
/** Open the game page in place of the entry page (no history entry: Back does not land on the entry page again). */
export const forward = loc => loc.replace('frontier/index.html' + loc.search + loc.hash);
/** The entry page's inline script. */
export const forwardScript = () => `<script>(${forward})(location);</script>`;
