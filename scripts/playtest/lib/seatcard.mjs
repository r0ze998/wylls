// What a newer page's cards say and an older page's do not, for the Claude player's seat (scripts/playtest/seat.mjs): who
// marches on a castle of the player's nation, what "held long enough" is still open to, the turn from which a castle can no
// longer be held long enough, when the next caravan can leave, the last council, how an alliance is extended, what exile
// does. The facts are the page's own card model (demo/src/goalhud.mjs cardModel), the words its late words
// (demo/src/goalwords-late.mjs) and its pact card's (demo/src/warpact-hud.mjs). On a tree whose page has none of them every
// list here is empty, and the seat reads as it did. PURE: the tree's modules are handed in.
import { NATION_NAMES as N } from './record.mjs';

/**
 * `(g, f)` → what `f()` gives while the page counts its turns as match `g` does. The page's words name a turn by one
 * function of the tree (`MATCH`: web/frontier/matchturn.mjs), which its goal card tells the match before it writes them.
 */
export const inMatchOf = MATCH => (g, f) => {
  MATCH.setMatch({ posted: g.posted, of: g.war?.rules?.matchBells });
  try { return f(); } finally { MATCH.setMatch(null); }
};

/** `M` → the readers of goal record `g`: each a list of lines (or null), empty where this tree's page says nothing more. */
export function createCard(M) {
  const t = M.TEXT, words = M.PACTS?.TEXT?.en ?? {};
  /** The card's model `m` read by `f`, in the war's own turns; `none` where the page has no late words. */
  const read = (g, none, f) => (M.notWon ? M.inMatch(g, () => f(M.cardModel(g))) : none);

  /** Under the castles: who is on the way to one the nation holds, a win that is not won yet, a hold that would end too late. */
  const castles = g => read(g, [], m => [
    ...(m.inbound ?? []).map(x => `! ${N[x.castle.nation]} castle: ${t.inboundRow(N[x.nation], x.troops, x.arrive)}`),
    ...(m.unjudged?.path === 'territory' ? [`! ${M.notWon(m.unjudged)}`] : []),
    ...(m.rivals ?? []).filter(r => r.open !== undefined).map(r => `! ${t.rivalConfirming(N[r.nation], m.need, r.confirmIn ?? null)} ${t.notWon.rival(r.open)}`),
    ...(m.lateCastles ? [t.lateCastles(m.hold)] : [])]);
  /** The marker held as long as it takes, and not won yet. */
  const marker = g => read(g, [], m => { const x = m.exploration, u = x?.unjudged; return u ? [`! ${t.expConfirming(x.hold, u.left)} ${M.notWon(u)}`] : []; });
  /** When the next caravan can leave, while every one is on the road, as the end of the line that counts them: of the player's own (`path` 'economy'), of its aid ('diplomacy'). */
  const nextRoad = (g, path) => read(g, '', m => { const w = Number.isInteger(m[path]?.freeIn) ? t.roadFree(m[path].freeIn) : ''; return w && `; ${w.charAt(0).toLowerCase()}${w.slice(1).replace(/\.$/, '')}`; });
  /** The council's calendar against the war's end: `{none, closed}` — the words when no council meets again, and the whole card when the last one is counted too. */
  const council = g => read(g, { none: '', closed: null }, m => {
    const d = m.diplomacy, s = d?.streak;
    if (!d || d.closed === undefined || d.next !== null) return { none: '', closed: null };
    return { none: t.dipNoMore, closed: d.closed ? [...(s ? [t.dipLast(s.nation === g.player ? null : N[s.nation], s.count, d.streakNeed)] : []), t.dipClosed] : null };
  });
  /** What a pact about to end says after its own line, or null where the page says no more than main's; `other`: the nation it is with, `left`: its turns. */
  function pactEnd(g, p, other, left) {
    if (!words.extendNeed) return null;
    const rec = g.pact, me = g.player;
    if (p.extend.includes(me)) return words.extendWait(N[other], left);
    if (Number.isInteger(rec.posted) && p.end - rec.posted >= rec.lastBell) return `every pact ends at turn ${rec.lastBell}`;
    return `extend it now or it ends. ${words.extendNeed(N[other], p.extend.includes(other))}`;
  }
  /** What exile does, said while the vote is open. */
  const exile = g => (words.vote?.what ? ` ${words.vote.what(g.pact.rules?.exileBells ?? 10, (g.pact.rules?.exileDefBps ?? 8_000) / 10_000)}` : '');
  return { castles, marker, nextRoad, council, pactEnd, exile };
}
