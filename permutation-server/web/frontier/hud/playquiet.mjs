// (fix-wyl16-stack, owner Q-W16L-1 (a), inbox 2026-12-08-0620) While a battle playback the camera flies to plays, the
// HUD steps back so the battle is seen whole: `html[data-playback]` fades the goal card, the chips and the notices
// (frontier.css), and a phone's sheet folds to its handle — at 667 × 375 the More sheet covered the whole stage and the
// replay played unseen. `quiet(false)` restores: the sheet goes back to the height it had, only if it is still folded
// (a press on the handle meanwhile is the player's). A second `quiet(true)` keeps the first height.
/**
 * @param {{ root: () => ({ dataset: object } | null), phone: () => boolean, sheet: () => ({ state(): string, set(s: string): void } | null) }} env
 * @returns {(on: boolean) => void}
 */
export function createPlaybackQuiet({ root, phone, sheet }) {
  let before = null;
  return function quiet(on) {
    const r = root?.();
    if (!r) return;
    const s = sheet?.() ?? null;
    if (on) {
      r.dataset.playback = 'on';
      if (phone?.() && s && s.state() !== 'peek') { before ??= s.state(); s.set('peek'); }
      return;
    }
    if (r.dataset.playback === undefined) return;
    delete r.dataset.playback;
    if (before && s && s.state() === 'peek') s.set(before);
    before = null;
  };
}
