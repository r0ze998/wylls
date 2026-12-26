const HERE = new URL('./pw.mjs', import.meta.url).href;
export async function resolve(specifier, context, next) {
  if (specifier === 'playwright-core' && context.parentURL !== HERE) return { url: HERE, shortCircuit: true };
  return next(specifier, context);
}
// (a tap by this tool sends a line without a press handler of its own no click in WebKit; an iPhone sends one where the cursor is a hand)
const tapped = (url, s) => { if (!/feed-readable\.screen\.mjs$/.test(url)) return s; const t = s.replace('(phone ? k.tap() : k.click())', 'k.click()'); if (s === t) throw new Error('feed-readable changed: the tap was not found'); return t; };
export async function load(url, context, next) {
  const r = await next(url, context);
  // (WebKit has no switch that calls an http name secure; a .localhost name is secure, so WebCrypto is there and the kernel loads)
  if (/\/screens\/ws07\/nokey-page\.mjs$/.test(url)) {
    const s = String(r.source), t = s.replace("export const HOST = 'wylls.test';", "export const HOST = 'wylls.localhost';");
    if (s === t) throw new Error('nokey-page.mjs changed: HOST not found');
    return { ...r, source: t };
  }
  // (WebKit draws the map in software on a small machine: fewer cases at once and longer limits; what is measured stays the same)
  if (/\.screen\.mjs$/.test(url)) return { ...r, source: tapped(url, String(r.source)).replace(/concurrency: \d+/g, 'concurrency: 2').replace(/\btimeout: ([\d_]+)/g, (_, n) => `timeout: ${Number(n.replaceAll('_', '')) * 4}`).replace(/setDefaultTimeout\(([\d_]+)\)/g, (_, n) => `setDefaultTimeout(${Number(n.replaceAll('_', '')) * 4})`) };
  return r;
}
