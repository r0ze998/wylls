// The music's ear for fights (item ㉓), shared by the two pages that play a music pack: the walletless demo
// (permutation-gateway/demo/src/bgmhud.mjs, which re-exports these unchanged) and the live shared map (livemusic.mjs,
// v1-live-bgm). Pure: reads the page's own list of the viewer's clashes (FS.ownClashes, hud/feed.mjs ownClashesFrom).

/** 0 A.D. BattleDetection (template_player.xml): AlertnessMax 8, one step per RecordLength 12 × TimerInterval 200 ms. */
export const WAR_HOLD_MS = 8 * 12 * 200;

/**
 * How many turns after its bell a clash may first be listed and still be a fight now. The page lists a clash when the
 * snapshot shows its march resolved (hud/feed.mjs ownClashesFrom), measured ~2 turns after the bell (verify-bgm B1:
 * bell 124 listed at turn 126, 125 at 127, 126 at 128); two more for a slow snapshot. Older ones are the reload's
 * restored list (clashkeep.mjs puts every old clash back, maybe after the first look), not a fight now.
 */
export const LIST_LAG_TURNS = 4;

/**
 * The viewer's fights, as the music hears them: `step({ownClashes, castles, turn, now})` → null | 'war' | 'siege'.
 * A fight is a clash newly listed since the first look (the first look's list is the baseline: a reload's old ones),
 * whose bell is within LIST_LAG_TURNS of the turn; it starts (or keeps) the combat bed for `hold` ms from when it was
 * listed; on a flag castle's tile it is a siege.
 */
export function combatTracker({ hold = WAR_HOLD_MS, lag = LIST_LAG_TURNS } = {}) {
  let seen = null, lastAt = -Infinity, siege = false;
  const keyOf = c => `${c.p},${c.q},${c.bell},${c.tile ?? ''}`;
  return function step({ ownClashes = [], castles = [], turn = null, now = Date.now() } = {}) {
    const list = Array.isArray(ownClashes) ? ownClashes : [];
    if (seen === null) { seen = new Set(list.map(keyOf)); return null; }
    for (const c of list) {
      const k = keyOf(c);
      if (seen.has(k) || c.engagements === 0) continue;   // (lane6: 0, the host met nobody or was not let in; should another of the viewer's prove to have fought there, it is a fight then)
      seen.add(k);
      if (Number.isInteger(turn) && Number.isInteger(c.bell) && c.bell < turn - lag) continue;
      lastAt = now;
      siege = Number.isInteger(c.tile) && castles.some(x => x.p === c.p && x.q === c.q && x.tile === c.tile);
    }
    return now - lastAt < hold ? (siege ? 'siege' : 'war') : null;
  };
}
