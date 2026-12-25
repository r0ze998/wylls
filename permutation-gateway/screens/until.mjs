// Waits in a page for a condition that has to await something itself (the page's store is a module: `await import(…)`).
// `page.waitForFunction` cannot do that: it takes the promise an async function returns for "true" and comes back at once,
// whatever the promise says. The checks that used it so looked too early on a slow machine.
/** Resolves once `fn(arg)`, run in the page, gives a true value (`!!element`, not an element); throws after `timeout` ms. */
export async function until(page, fn, arg = null, { timeout = 60_000 } = {}) {
  for (const end = Date.now() + timeout; !await page.evaluate(fn, arg);) {
    if (Date.now() > end) throw new Error(`not so after ${timeout} ms: ${String(fn).replace(/\s+/g, ' ').slice(0, 200)}`);
    await page.waitForTimeout(100);
  }
}
