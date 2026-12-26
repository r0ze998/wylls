// The public news of a match for the Claude player's seat (scripts/playtest/seat.mjs): pacts, betrayals, the exile vote,
// castles. What a banner of the page explains under its title (demo/src/warvisuals.mjs) is told with it, in the page's
// own words. PURE: the tree's modules are handed in.
import { NATION_NAMES as N } from './record.mjs';

/** A nation as the player reads it. */
export const who = (n, me) => (n === me ? 'you' : N[n] ?? 'nobody');
/** One event of the Match Port in the player's words, or null where the page's own notice says it (lib/pagenews.mjs). `M`: the tree's modules; `held`: castle → its holder at the last look; `log`: the record's own list of what happened between nations. */
export function newsOf(e, me, M, held, log = []) {
  const a = who(e.a, me), b = who(e.b, me), cap = t => String(t).charAt(0).toUpperCase() + String(t).slice(1), both = `${cap(a)} and ${b}`;
  switch (e.kind) {
    case 'pact-formed': return `${both} are now ${e.what === 'ally' ? `allies (${e.sharePct}% share)` : 'at truce'}${e.what === 'ally' && (e.a === me || e.b === me) ? `. ${M.BANNER.pactSub}` : ''}`;
    case 'pact-extended': return `${both} extended their alliance`;
    case 'pact-expired': {
      // (why an alliance of the player's ended, on a page that says it: only one side wanted to go on)
      const x = e.a === me || e.b === me ? log.find(y => y.kind === 'expire' && String(y.pact) === e.pact) : null, w = (x && M.PACTS?.endWord?.(log, x, me)) ?? 'expire';
      return w === 'expire' ? `The ${e.what === 'ally' ? 'alliance' : 'truce'} of ${a} and ${b} ran out` : M.PACTS.TEXT.en.log[w](N[e.a === me ? e.b : e.a], {});
    }
    case 'offer-received': return `${cap(a)} made you an offer (#${e.offer})`;
    case 'offer-declined': return `${cap(a)} turned down your offer`;
    case 'betrayal': return `${cap(a)} BETRAYED ${b}`;
    case 'traitor-marked': return `${cap(a)} ${e.a === me ? 'carry' : 'carries'} the traitor's mark until turn ${e.until}`;
    case 'exile-vote': return e.b === undefined ? 'Exile vote: nobody is exiled (no lone top with 3 votes)' : null;
    case 'exiled': return `Exile vote: ${a} ${e.a === me ? 'are' : 'is'} exiled until turn ${e.until}. ${M.BANNER.exiledSub}`;
    case 'last-bell': return 'The last bell rang: every pact is over';
    case 'joint-came': case 'joint-missed': return `${who(e.a === me ? e.b : e.a, me)} ${e.kind === 'joint-came' ? 'came to' : 'missed'} the joint attack on ${N[e.castle.nation]} castle`;
    case 'gift-received': return `${cap(a)} sent you a gift: ${[e.troops ? `${e.troops} troops` : '', e.goods ? `${e.goods} food` : ''].filter(Boolean).join(' and ')}`;
    case 'phrase-received': return `${cap(a)} says: ${e.phrase !== undefined ? `"${M.PE.PHRASES.en[e.phrase - 1]}"` : `(${e.emoji})`}`;
    // (what concerns the player, the council and a rival near a win: the page's own notices, lib/pagenews.mjs)
    // (the page has no notice for a castle that nobody holds any more, nor for the player's own going from nobody to a rival)
    case 'castle-changed': {
      const was = held.get(e.a) ?? null, to = e.b === undefined || e.b > 5 ? null : e.b;
      if (to === me || (to !== null && (was === me || (e.a === me && was !== null)))) return null;
      return `${e.a === me ? 'Your own' : N[e.a]} castle ${to !== null ? `was taken by ${b}` : was === me ? 'is no longer yours: nobody holds it' : 'is held by nobody now'} (turn ${e.turn})`;
    }
    default: return null;
  }
}
