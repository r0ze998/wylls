// Small tools of the screen checks: `until` and, below it, `noLines`, `still`, `steady` and `faint`.
// `until` waits in a page for a condition that has to await something itself (the page's store is a module: `await import(…)`).
// `page.waitForFunction` cannot do that: it takes the promise an async function returns for "true" and comes back at once,
// whatever the promise says. The checks that used it so looked too early on a slow machine.
/** Resolves once `fn(arg)`, run in the page, gives a true value (`!!element`, not an element); throws after `timeout` ms. */
export async function until(page, fn, arg = null, { timeout = 60_000 } = {}) {
  for (const end = Date.now() + timeout; !await page.evaluate(fn, arg);) {
    if (Date.now() > end) throw new Error(`not so after ${timeout} ms: ${String(fn).replace(/\s+/g, ' ').slice(0, 200)}`);
    await page.waitForTimeout(100);
  }
}

/**
 * The page's own lines are not drawn from here on: the red "Could not connect." (a read that has waited for 12 s), "the view is
 * behind" (a minute without a new reading: the fixture's chain stands still) and a milestone's banner, which comes when it comes.
 * On a slow machine they lay over what a check was looking at. Where they stand is the matter of banners-room.screen.mjs and
 * livehud-readable.screen.mjs. Out of sight is not enough: frontier.css keeps their room free as long as they are not `hidden`
 * (`:has(.banner:not([hidden])) .feed`), so a notice stood 48 px lower for each of them, its last line under a phone's sheet.
 */
export const noLines = page => page.evaluate(() => {
  const ids = ['mile-banner', 'stale-banner', 'error-line'], x = new CSSStyleSheet();
  x.replaceSync(`${ids.map(i => `#${i}`).join(', ')} { display: none !important; }`); document.adoptedStyleSheets = [...document.adoptedStyleSheets, x];
  for (const e of ids.map(i => document.getElementById(i)).filter(Boolean)) {
    const off = () => { if (!e.hidden) e.hidden = true; };
    off(); new MutationObserver(off).observe(e, { attributes: true, attributeFilter: ['hidden'] });
  }
});

/** From here on the page's own reads wait: they would draw the world's records over a state that a check has put in the store. (The page says so: `noLines`.) */
export async function still(page) {
  await page.route(u => /^\/(h|gw)\//.test(u.pathname), () => {});
  await noLines(page); await page.waitForTimeout(300);
}

/**
 * Words and the picture they stand in. `read()` gives the words in sight with their places (`{ boxes }` or a list; null: none),
 * `shoot()` takes the picture. On a slow machine the page drew or scrolled once more between the two, and a contrast was measured
 * beside the letters: both are done again until every word of `sel` stands where it was read. → [what `read` gave, the picture]
 */
export async function steady(page, sel, read, shoot) {
  for (let i = 0; ; i++) {
    const words = await read(), png = await shoot(), places = (words?.boxes ?? words ?? []).map(b => `${Math.round(b.x)},${Math.round(b.y)}`);
    const stand = await page.evaluate(([q, places]) => {
      const now = new Set(), g = document.createRange();
      for (const e of document.querySelectorAll(q)) for (let n, w = document.createTreeWalker(e, NodeFilter.SHOW_TEXT); (n = w.nextNode());) { g.selectNodeContents(n); for (const r of g.getClientRects()) now.add(`${Math.round(r.x)},${Math.round(r.y)}`); }
      return places.every(p => now.has(p));
    }, [sel, places]);
    if (stand || i > 9) return [words, png];
  }
}

/**
 * The words that are too faint wherever they were read. A card longer than the sheet is read in several pictures, and the sheet is
 * shaded along its edges: a word that stood clear in one picture has scrolled into the shade in the next. So a word (its text, and
 * `at`: its height in the card) is judged by its best reading.
 */
export const faint = (readings, least = 4.5) => readings.filter(c => c.ratio < least && !readings.some(o => o.t === c.t && Math.abs(o.at - c.at) <= 1 && o.ratio >= least));
