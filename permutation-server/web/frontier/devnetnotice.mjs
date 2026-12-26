// The live devnet page's short test-network notice (v1-devnet-notice; owner Q-OPS-1 (a) 2026-12-19, from stage (a)): three
// facts only — the world runs on a test network (Solana devnet); nothing in it has money value and there are no prizes;
// it may stop or start over without notice (wording: reports/v1-ops-prep.md §6.1). Age / region / contact / operator lines
// are deferred by the owner — none of them in these sentences.
// (launch lane 9, 2026-12-25) Under them, two links to the DRAFT terms and privacy pages (terms.html, privacy.html), which
// say themselves that no lawyer has read them and that the owner has not approved them (stage (c) is still to come).
//
// Where (2–4 OSS references, reports/v1-devnet-notice.md): the dapps keep a testnet's "no real value" sentence inline where
// value comes up and a small mark elsewhere, not a full-width banner (Aave's faucet text + "Test Mode" chip, Uniswap's
// testnet row in its account drawer and settings, Solana Explorer's cluster name in the navbar); GOV.UK's phase banner is
// one line. Here:
//   1. the join card (screens/join.mjs, the nation choice): on a wide screen one note in the confirm card
//      (`.nation-confirm`) under the card's own line, which already says the fees are devnet SOL of no value — the notice
//      extends it. On a phone (and a phone held sideways) that card is held to the sheet's foot and its long line is hidden
//      (frontier.css .nc-note): four more lines there would push its foot under the dock, so the same note stands at the
//      head of the nation sheet instead, above the banners (devnetnotice.css shows one of the two copies per layout).
//   2. the foot of the More sheet (`#panel[data-kind="more"]`, reached from the dock on every screen, phones included):
//      the page's "About" spot, as a site footer — the map fills the screen, so a fixed strip at the foot would lie over
//      the corner HUD (#800/#810) and the dock.
// A guest who came from the walletless demo (realworld.mjs guestEntry; item 25-2, r0ze 2026-12-07: no crypto words in a
// guest's lines) reads the same facts without "Solana devnet" / "SOL".
//
// Only on the devnet page: the pinned world's cluster is devnet (fchainio.mjs setPin from the herald's record — the same
// test that turns devnet play on, controller.mjs) and the page is not local play. Local play (cluster localnet, launcher
// worlds) and the walletless demo (its build drops this module's tag: demo/build.mjs, held by demo/check.mjs) show nothing,
// and nothing of it is fetched there: the sheet (devnetnotice.css) and the words come with this module only.
// The game page (frontier/index.html) loads it with its own module tag after app.mjs, like hud/livehud.mjs. Text only:
// nothing is saved, nothing is sent.
import { FS } from './fstate.mjs';
import { L, addEnglish, onLangChange, lang } from '../lang.mjs';
import { html } from '../util.mjs';
import { guestEntry } from './realworld.mjs';
import { keyAppCount } from './realworld.mjs';
import liveEn from '../lang/en-frontier-live.mjs';

// the module's own words, merged as it loads (idempotent: a key the table already has keeps its English)
addEnglish({ 'frontier-live': liveEn });

/** Is the short notice shown on this page? The pinned world is on devnet, and this is not local play or the demo. Pure. */
export const noticeOn = (fs = FS, g = globalThis) => !g.__wyllsDemo && fs?.pin?.cluster === 'devnet' && !fs?.localPlay;

/** Does a guest from the walletless demo read it (no crypto words)? */
// (the same reading as screens/join.mjs guestOf: the nation screen shows the guest's confirm exactly then)
const isGuest = (fs = FS) => { try { return !!guestEntry({ arrival: fs.arrival ?? null, mode: fs.mode, sample: fs.sample ?? null, localPlay: fs.localPlay ?? null, wallet: fs.wallet ?? null, joined: !!fs.citizen || !!fs.resident, sponsor: fs.sponsor ?? null, walletShown: !!fs.guestWallet, sponsored: fs.devnetPlay?.sponsoredVillage === true, wallets: keyAppCount(fs.walletList) }).show; } catch { return false; } };

/** The notice's sentence (the language now). `guest`: the same three facts without "Solana devnet" / "SOL". */
export function noticeText({ guest = false } = {}) {
  return guest
    ? L`この世界は、テスト用の試験運用版です。ゲームの中の物や記録にお金としての価値はなく、換金も賞金もありません。世界は予告なく止まったり、最初からやり直しになったりすることがあります。`
    : L`この世界は、テスト用ネットワーク（Solana devnet）で動いている試験運用版です。ゲームの中の物・記録・テスト用 SOL にお金としての価値はなく、換金も賞金もありません。世界は予告なく止まったり、最初からやり直しになったりすることがあります。`;
}

/** The two draft pages (markup): in the language now, in a tab of their own — the game page keeps its place. A screen reader says so. */
const link = (page, words, spoken) => html`<a href="${page}.html#${lang()}" target="_blank" rel="noopener" aria-label="${spoken}">${words}</a>`;
export const linksHtml = () => html`<span class="dn-links">${link('terms', L`利用規約（下書き）`, L`利用規約（下書き）、新しいタブで開きます`)} ${link('privacy', L`プライバシー（下書き）`, L`プライバシー（下書き）、新しいタブで開きます`)}</span>`;

/** The join card's note (markup): `at` 'card' (in the confirm card, wide screens) or 'head' (the sheet's head, phones). */
export const joinNoteHtml = ({ guest = false, at = 'card' } = {}) => html`<p class="dn-notice" role="note" data-devnet-notice="join" data-at="${at}">${noticeText({ guest })} ${linksHtml()}</p>`;
/** The More sheet's foot (markup). */
export const footHtml = ({ guest = false } = {}) => html`<footer class="dn-foot" data-devnet-notice="foot"><h3>${L`テスト用の世界について`}</h3><p>${noticeText({ guest })}</p><p>${linksHtml()}</p></footer>`;

const fragment = (doc, markup) => { const t = doc.createElement('template'); t.innerHTML = String(markup); return t.content.firstElementChild; };
/**
 * Keep one copy of `markup` (its stamp `v`: the language and the guest's or not) under `parent`: an outdated copy is
 * replaced, a current one left alone — so the page's own observer (and this module's) sees no change and asks no pass.
 */
function keep(doc, parent, sel, markup, v, place) {
  const old = parent.querySelector(`:scope > ${sel}`);
  if (old && old.dataset.v === v) return;
  const el = fragment(doc, markup);
  el.dataset.v = v;
  if (old) old.replaceWith(el); else place(el);
}

/** One pass: the notices where they belong now, none where they do not. */
export function placeNotices(doc = globalThis.document, fs = FS) {
  if (!doc?.getElementById) return;
  const on = noticeOn(fs);
  const guest = on && isGuest(fs), v = `${lang()}|${guest ? 'guest' : 'player'}`;
  for (const card of doc.querySelectorAll('.nation-confirm')) {
    if (!on) { card.querySelector(':scope > .dn-notice')?.remove(); continue; }
    // under the card's own line (the devnet cost line, .nc-note), else at the card's end
    keep(doc, card, '.dn-notice', joinNoteHtml({ guest }), v, el => { const note = card.querySelector(':scope > .nc-note:not(.nc-deadline)'); if (note) note.after(el); else card.append(el); });
  }
  for (const sec of doc.querySelectorAll('.nations')) {
    if (!on) { sec.querySelector(':scope > .dn-notice')?.remove(); continue; }
    // the phone's copy: under the sheet's head, above the banners
    keep(doc, sec, '.dn-notice', joinNoteHtml({ guest, at: 'head' }), v, el => { const head = sec.querySelector(':scope > .nations-head'); if (head) head.after(el); else sec.prepend(el); });
  }
  const body = doc.getElementById('panel-body'), panel = doc.getElementById('panel');
  if (!body) return;
  if (on && panel?.dataset.kind === 'more') keep(doc, body, '.dn-foot', footHtml({ guest }), v, el => body.append(el));
  else body.querySelector(':scope > .dn-foot')?.remove();
}

let started = null, sheet = null;
/** The notice's own sheet, once, on the devnet page only (resolves when it has loaded, or failed: the text shows either way). */
function loadSheet(doc) {
  if (sheet) return sheet;
  const link = doc.createElement('link');
  link.rel = 'stylesheet'; link.href = new URL('devnetnotice.css', import.meta.url).href; link.dataset.devnetNotice = 'css';
  sheet = new Promise(res => { link.onload = link.onerror = () => res(); });
  doc.head.append(link);
  return sheet;
}

/** Once per page (the live page's own tag). */
export function startDevnetNotice(doc = globalThis.document) {
  if (!doc?.body || started === doc) return;
  started = doc;
  const win = doc.defaultView ?? globalThis;
  let queued = false, ready = false;
  const pass = () => { queued = false; if (!noticeOn(FS)) { placeNotices(doc); return; } if (ready) { placeNotices(doc); return; } loadSheet(doc).then(() => { ready = true; placeNotices(doc); }); };
  const ask = () => { if (queued) return; queued = true; (win.queueMicrotask ?? (f => Promise.resolve().then(f)))(pass); };
  if (globalThis.MutationObserver) {
    const mo = new MutationObserver(ask);
    const panel = doc.getElementById('panel');
    if (panel) mo.observe(panel, { childList: true, subtree: true, attributes: true, attributeFilter: ['data-kind'] });
  }
  onLangChange(ask);
  // (a slow pass too: the pin comes with the first read of the herald, which no element above announces)
  setInterval(ask, 1000);
  ask();
}

// (the live page's own tag; never in the demo — and a page the demo's world script made, __wyllsDemo, is left alone anyway)
if (globalThis.document && !globalThis.__wyllsDemo) startDevnetNotice();
