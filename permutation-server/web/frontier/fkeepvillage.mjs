// KEEPING A VILLAGE STARTED WITHOUT A KEY APP (launch-lane3 2026-12-25). Its key lives in this browser only and cannot be
// copied (fbrowserkey.mjs: by design). What this module does needs no key and changes nothing about it: it asks the browser
// not to throw the page's data away, knows the browsers that do so after a week, and knows the screens inside other apps,
// whose data an ordinary browser never sees.
// A leaf: no import, no key, no chain.

/**
 * Ask the browser to keep this page's data (StorageManager.persist). → 'kept' | 'not-kept' | 'unknown' (no such request here,
 * or it failed). Never throws, never blocks a start. Firefox asks the visitor, so there it is made only at the start
 * itself (`first`), not again at every return; other browsers decide in silence, and more readily for a page used often.
 */
export async function askToKeep({ storage = globalThis.navigator?.storage, ua = globalThis.navigator?.userAgent ?? '', first = false } = {}) {
  try {
    if (typeof storage?.persist !== 'function') return 'unknown';
    if (await storage.persisted?.()) return 'kept';
    if (!first && /\bFirefox\//.test(ua)) return 'not-kept';
    return (await storage.persist()) ? 'kept' : 'not-kept';
  } catch { return 'unknown'; }
}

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
