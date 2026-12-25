// WHAT THE START SCREEN SAYS OF KEEPING A VILLAGE (launch-lane3 2026-12-25): fkeepvillage.mjs loads this file (loadKeepNotes) as a
// real world's page starts, with its own English (lang/en-frontier-keep.mjs); the walletless demo never fetches it. It reads what
// this browser says of itself, and nothing else: no key, no chain.
import { L, addEnglish } from '../lang.mjs';
import { html } from '../util.mjs';
import { keepNotes } from './fkeepvillage.mjs';
import keepEn from '../lang/en-frontier-keep.mjs';

addEnglish({ 'frontier-keep': keepEn });

/**
 * Whether this browser throws a page's data away after a week without a touch. WebKit does: Safari, and by default every app
 * built on its web view, so an iPhone's other browsers too. What a page wrote goes after seven days of the browser's use
 * without a tap or a key on that page (webkit.org/tracking-prevention, webkit.org/blog/10882), and `askToKeep` does not
 * change it: WebKit says yes only to a page it spares anyway. A page that runs as an app of its own (the home screen, a
 * Mac's Dock) is spared; but an iPhone before iOS 26 opens this page's icon in the browser again, because the page does not
 * declare itself an app (webkit.org/blog/17333) — so the player is told what holds everywhere: touch it once a week.
 */
export function forgetsInAWeek({ vendor = globalThis.navigator?.vendor ?? '', standalone = alone() } = {}) {
  return /^Apple\b/.test(vendor) && !standalone;
}

/**
 * Whether the page runs as such an app of its own on an Apple device. What it saves is kept apart from Safari's
 * (webkit.org/tracking-prevention), and since iOS 26 every icon on the home screen opens this way: a player who began in
 * Safari and then made an icon meets a start screen without the village, and must not take it for lost.
 */
export function fromAnIcon({ vendor = globalThis.navigator?.vendor ?? '', standalone = alone() } = {}) {
  return /^Apple\b/.test(vendor) && standalone;
}
const alone = () => globalThis.navigator?.standalone === true || globalThis.matchMedia?.('(display-mode: standalone)')?.matches === true;

/**
 * Whether the page is open inside another app (X, LINE, Instagram, Facebook, an Android web view, an iPhone app's own web
 * view): its data is that app's. A page kept on the home screen (`standalone`) is not one. Not every such screen can be told
 * (an iPhone app that opens Safari's own sheet looks like Safari), so this only words a hint and closes nothing.
 */
export function insideAnApp({ ua = globalThis.navigator?.userAgent ?? '', standalone = globalThis.navigator?.standalone === true } = {}) {
  if (/\bFBA[NV]\/|\bInstagram\b|\bLine\/\d|\bTwitter\b|\bMicroMessenger\/|; wv\)/.test(ua)) return true;
  return !standalone && /\b(iPhone|iPad|iPod)\b/.test(ua) && /AppleWebKit\//.test(ua) && !/\bSafari\//.test(ua);
}

/** The lines under "Start as …": who keeps the key, and what loses the village. `g`: realworld.mjs guestEntry. */
export function keepHtml(g) {
  const onIcon = fromAnIcon();   // (opened from its icon, the page saves apart from the browser)
  return html`
    ${g.open ? html`<p class="nc-early nc-guest-key">${onIcon ? L`あなたの鍵は、この画面が作って覚えておきます。次も同じアイコンから開けば、続きから遊べます。` : L`あなたの鍵は、このブラウザが作って覚えておきます。同じブラウザで開けば、続きから遊べます。`}</p>` : ''}
    ${onIcon ? html`<p class="nc-early nc-guest-safari" role="status">${L`Safari で始めた村は、ここには出ません。Safari で開いてください。`}</p>` : ''}
    ${g.open ? html`<p class="nc-early nc-guest-keep">${onIcon ? L`この村を開けるのは、アイコンから開いた、この画面だけです。データを消すと、村には戻れません。`
      : forgetsInAWeek() && !insideAnApp() ? L`この村を開けるのは、このブラウザだけです。閲覧データを消すと、村には戻れません。このブラウザは、7 日間さわらないページのデータを自動で消すことがあります。7 日に一度は開いて、どこかを押してください。`
      : L`この村を開けるのは、このブラウザだけです。閲覧データを消すと、村には戻れません。長く開かないと、データを自動で消すブラウザもあります。`}</p>` : ''}
    ${g.open && insideAnApp() ? html`<p class="nc-early nc-guest-app" role="status"><strong>${L`ほかのアプリの中の画面で開いているようです。ここで始めた村は、ふだんのブラウザでは開けません。先に Safari や Chrome で開き直してから始めてください。`}</strong></p>` : ''}`;
}
keepNotes.html = keepHtml;
