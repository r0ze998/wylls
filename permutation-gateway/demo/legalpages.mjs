// The draft terms and privacy pages (permutation-server/web/frontier/terms.html, privacy.html) in the walletless demo: the two links
// that build.mjs puts under the More sheet, and the look at their blanks that check.mjs takes before anything is published.
// Text in, text out: nothing is read, written or started here (test/web-frontier-legal-pages.test.mjs imports it).

// The same links as the live page's notice has (devnetnotice.mjs), as static markup: both languages stand in the page, the one of
// <html lang> shows. Each opens a tab of its own, and a screen reader says so after the words on the link.
const links = (l, tab, pages) => `<span lang="${l}">${pages.map(([page, words]) => `<a href="${page}.html#${l}" target="_blank" rel="noopener" aria-label="${words}${tab}">${words}</a>`).join(' ')}</span>`;
export const LEGAL_LINKS = `    <p class="demo-legal">${links('ja', '、新しいタブで開きます', [['terms', '利用規約（下書き）'], ['privacy', 'プライバシー（下書き）']])}${links('en', ', opens in a new tab', [['terms', 'Terms (draft)'], ['privacy', 'Privacy (draft)']])}</p>\n`;
export const LEGAL_CSS = `<style>.demo-legal{display:none;flex:none;margin:0;padding:0 14px;font-size:var(--t1)}#panel[data-kind="more"][data-drawer="open"]>.demo-legal{display:block}html[lang="ja"] .demo-legal [lang="en"],html[lang="en"] .demo-legal [lang="ja"]{display:none}.demo-legal a{display:inline-flex;align-items:center;min-height:44px;margin-right:14px;color:var(--hud-ink)}@media (min-width:760px){.demo-legal{margin:0 5px;border-radius:0 0 6px 6px;background:var(--paper-sheet)}.demo-legal a{color:var(--ink)}}</style>\n`;

/**
 * What the operator still has to fill in on a page: the names of its <mark data-blank="…">, in their order. Such a text that has lost
 * its mark is no answer either ("[to fill in: …]"; the draft note's own "[to fill in] parts" is a word, not a blank). Comments do not
 * count: nobody reads them on the page.
 */
export function emptyBlanks(html) {
  const shown = html.replace(/<!--[\s\S]*?-->/g, '');
  const names = [...new Set([...shown.matchAll(/data-blank(?:="([^"]*)")?/g)].map(m => m[1] || 'one without a name'))];
  return names.length > 0 ? names : [...shown.matchAll(/［未記入：[^］]*］|\[to fill in: [^\]]*\]/g)].map(m => m[0]);
}
