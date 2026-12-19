// (lazy-budget) The one pure helper of the battle aftermath that app.mjs needs at every turn's results, apart from
// fx/aftermath.mjs (its painters and book), which the page loads when the first aftermath is laid (fx/aftermath-load.mjs).
// fx/aftermath.mjs re-exports it.

/**
 * The clashes of this turn's results (hud/feed.mjs items with `battle: {p, q, bell}`) whose marks the page lays from
 * the clash record itself (app.mjs layAftermath), because no scene of them will be staged: all of them when clash
 * scenes are not played by themselves (`speed` 0: Settings "Clash scenes: only on request"). With a speed, each is
 * staged in the turn's order and lays its marks when it plays (app.mjs playBattle). verify-pr576b F2, owner
 * Q-VPR576-1 (a): the marks follow the record, not the scene setting. Pure; one entry per clash.
 */
export function recordMarks(fresh, speed) {
  if (speed > 0) return [];
  const seen = new Set(), out = [];
  for (const x of fresh ?? []) {
    const b = x?.battle;
    if (!b || ![b.p, b.q, b.bell].every(Number.isInteger)) continue;
    const k = `${b.p},${b.q},${b.bell}`;
    if (seen.has(k)) continue;
    seen.add(k); out.push({ p: b.p, q: b.q, bell: b.bell });
  }
  return out;
}
