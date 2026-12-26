// WHAT THE START SCREEN SAYS OF KEEPING A VILLAGE (launch-lane3 2026-12-25): fkeepvillage.mjs loads this file (loadKeepNotes) as a
// real world's page starts, with its own English (lang/en-frontier-keep.mjs); the walletless demo never fetches it. It reads what
// this browser says of itself, and nothing else: no key, no chain. What it uses of the page is handed to it (`arrive`; flate.mjs says why).
import { L } from '../lang.mjs';

let keepNotes, html, icon;

/**
 * Whether this browser throws away the data of a page that was not touched for a while. WebKit does: Safari, and by default every
 * app built on its web view, so an iPhone's other browsers too. After how long, no player is told: its documents say seven days
 * of the browser's use without a tap or a key on that page (webkit.org/tracking-prevention, webkit.org/blog/10882), its source
 * says thirty, and seven after a link that carried a tracker's mark (ResourceLoadStatisticsStore.cpp shouldRemoveAllButCookiesFor,
 * read 2026-12-26), and what a given iPhone runs cannot be asked. "Once a week" is what is safe under all of them.
 * `askToKeep` does not change it: WebKit says yes only to a page it spares anyway, so nobody is told that it protects them. A
 * page that runs as an app of its own (the home screen, a Mac's Dock) is spared; but an iPhone before iOS 26 opens this page's
 * icon in the browser again, because the page does not declare itself an app (webkit.org/blog/17333).
 */
export function forgetsUnused({ vendor = globalThis.navigator?.vendor ?? '', standalone = alone() } = {}) {
  return /^Apple\b/.test(vendor) && !standalone;
}

/**
 * Whether the page runs as such an app of its own on an Apple device. What it saves is kept apart from Safari's
 * (webkit.org/tracking-prevention), and since iOS 26 every icon on the home screen opens this way: a player who began in
 * Safari, or another browser, and then made an icon meets a start screen without the village, and must not take it for lost.
 */
export function fromAnIcon({ vendor = globalThis.navigator?.vendor ?? '', standalone = alone() } = {}) {
  return /^Apple\b/.test(vendor) && standalone;
}
const alone = () => globalThis.navigator?.standalone === true || globalThis.matchMedia?.('(display-mode: standalone)')?.matches === true;

/**
 * Whether the page is open inside another app (X, LINE, Instagram, Facebook, Telegram, an Android web view, an iPhone app's own
 * web view): its data is that app's. A page kept on the home screen (`standalone`) is not one. Not every such screen can be told
 * (an iPhone app that opens Safari's own sheet looks like Safari), so this only warns and closes nothing.
 */
export function insideAnApp({ ua = globalThis.navigator?.userAgent ?? '', standalone = globalThis.navigator?.standalone === true } = {}) {
  if (/\bFBA[NV]\/|\bInstagram\b|\bLine\/\d|\bTwitter\b|\bMicroMessenger\/|\bTelegram-Android\/|; wv\)/.test(ua)) return true;
  return !standalone && /\b(iPhone|iPad|iPod)\b/.test(ua) && /AppleWebKit\//.test(ua) && !/\bSafari\//.test(ua);
}

/** The lines under "Start as …": who keeps the key, and what loses the village. `g`: realworld.mjs guestEntry. */
export function keepHtml(g) {
  const onIcon = fromAnIcon();   // (opened from its icon, the page saves apart from the browser)
  return html`
    ${g.open ? html`<p class="nc-early nc-guest-key">${onIcon ? L`あなたの鍵は、この画面が作って覚えておきます。次も同じアイコンから開けば、続きから遊べます。` : L`あなたの鍵は、このブラウザが作って覚えておきます。同じブラウザで開けば、続きから遊べます。`}</p>` : ''}
    ${onIcon ? html`<p class="nc-early nc-guest-safari" role="status">${L`ブラウザで始めた村は、ここには出ません。始めたブラウザ（Safari など）で開いてください。`}</p>` : ''}
    ${g.open && keepNotes.file?.() === true ? html`<p class="nc-early nc-guest-keep" data-keep="file">${L`村ができたら、別のブラウザや端末からも戻れるように、復元ファイルを保存できます。ファイルがないままデータを消すと、村には戻れません。`}${forgetsUnused() && !insideAnApp() ? L`このブラウザは、しばらくさわらないページのデータを自動で消すことがあります。週に一度は開いて、どこかを押してください。` : ''}</p>`
      : g.open ? html`<p class="nc-early nc-guest-keep">${onIcon ? L`この村を開けるのは、アイコンから開いた、この画面だけです。データを消すと、村には戻れません。`
      : forgetsUnused() && !insideAnApp() ? L`この村を開けるのは、このブラウザだけです。閲覧データを消すと、村には戻れません。このブラウザは、しばらくさわらないページのデータを自動で消すことがあります。週に一度は開いて、どこかを押してください。`
      : L`この村を開けるのは、このブラウザだけです。閲覧データを消すと、村には戻れません。長く開かないと、データを自動で消すブラウザもあります。`}</p>` : ''}`;
}

// ------------------------------------------------------------------ inside another app: said before anything else
// (launch-lane3 2026-12-26, found by the lane's checker) Most visitors come from a link on X. The warning was the last line under
// the start button, behind the dock on every phone, and the button works all the same: the village was begun where the
// visitor's own browser never finds it. It stands above the nations now (screens/join.mjs renderNations), with the one
// thing to do about it as a button. The start stays open: some people do live in such an app.

/** What the last press of the button came to: null before the first one, then whether the address was copied. */
let copied = null;
/** This page's address for another browser: without the marks an app hangs on its links (they name the visitor's way here to trackers, and WebKit keeps the data of a page opened by such a link for a shorter time). */
export function addressToCopy(href = globalThis.location?.href ?? '') {
  try {
    const u = new URL(href), marks = [...u.searchParams.keys()].filter(k => /^utm_|clid$|^igsh/i.test(k));
    for (const k of marks) u.searchParams.delete(k);
    return marks.length ? u.href : href;
  } catch { return href; }
}
/** Copy `text` → whether it is on the clipboard. Many apps' screens refuse the new way (a permission nobody is asked for): then the old one, a selected field. */
export async function copyText(text, { nav = globalThis.navigator, doc = globalThis.document } = {}) {
  try { if (typeof nav?.clipboard?.writeText === 'function') { await nav.clipboard.writeText(text); return true; } } catch { /* refused */ }
  let field = null;
  try {
    field = doc.createElement('textarea'); field.value = text; field.readOnly = true; field.setAttribute('class', 'nc-app-field');
    doc.body.append(field); field.select(); field.setSelectionRange(0, text.length);
    return doc.execCommand('copy') === true;
  } catch { return false; } finally { field?.remove(); }
}
/** The button's press: copy, then what to do next stands where the warning stood. */
export async function pressCopy() { copied = await copyText(addressToCopy()); keepNotes.draw?.(); }

/** The warning above the nations; '' in a usual browser, and where no start is open. (While that is still asked it stands already: the nations must not jump away under a finger.) */
export function appHtml(g) {
  if (!(g.show && (g.open || g.asking) && insideAnApp())) return '';
  return html`<div class="nc-app"><p role="status">${copied === true ? L`アドレスをコピーしました。Safari や Chrome を開いて、アドレスの欄に貼り付けてください。`
    : copied === false ? L`コピーできませんでした。下のアドレスを長く押してコピーし、Safari や Chrome を開いて貼り付けてください。`
    : L`ほかのアプリの中の画面で開いているようです。ここで始めた村は、ふだんのブラウザでは開けません。始める前に、アドレスをコピーし、Safari や Chrome を開いて貼り付けてください。`}</p>
    ${copied === false ? html`<p class="nc-app-url">${addressToCopy()}</p>` : ''}
    <button type="button" class="btn" data-keep-copy="1">${icon('scroll')}${L`アドレスをコピー`}</button></div>`;
}
/** Called once this file and its English are here (fkeepvillage.mjs loadKeepNotes), with what it uses of the page. */
export function arrive(notes, ...page) {
  [html, icon] = page; keepNotes = notes;
  Object.assign(keepNotes, { html: keepHtml, above: appHtml, forgetsUnused, fromAnIcon, insideAnApp });   // (the three: what the recovery file asks of this browser, frecovery-ui.mjs)
  if (!globalThis.document?.head || !insideAnApp()) return;
  // (the live page's CSP takes no style element: its own sheet, as devnetnotice.mjs)
  const link = document.createElement('link'); link.rel = 'stylesheet'; link.href = new URL('fkeepvillage.css', import.meta.url).href; document.head.append(link);
  document.addEventListener('click', e => { if (e.target?.closest?.('[data-keep-copy]')) pressCopy(); });
}
