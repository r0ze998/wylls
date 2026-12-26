// (phone-goalcard-village, owner r0ze 2026-12-14 22:05, Q-VBOT-2 (a)) On a phone (the page's phone layout, ≤ 759 px) the war's
// folded goal card is its one header row — flag, title, Show —; the pot, the race strip and the five seats are one Show away
// (goalhud.mjs dg-is-war). A browser check that reads or presses them on a phone presses Show first, as the player does.
// Nothing happens on a wider window, on an open card or in the classic demo. Returns whether it pressed Show.
export async function showWarCard(page, { timeout = 30_000 } = {}) {
  await page.locator('#demo-goal.dg-is-war [data-dg="fold"]').first().waitFor({ state: 'visible', timeout }).catch(() => {});
  return page.evaluate(() => {
    const c = document.getElementById('demo-goal');
    if (!c || !c.classList.contains('dg-is-war') || !c.classList.contains('folded') || !globalThis.matchMedia('(max-width: 759px)').matches) return false;
    c.querySelector('[data-dg="fold"]')?.click();
    return true;
  });
}
