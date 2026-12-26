// One scripted match → one record.
import { base, resultPart } from './record.mjs';
import { oneMatch } from './styles.mjs';
import { createWatch } from './watch.mjs';

/** `X`: lib/tree.mjs openTree; `tree`: describeTree. `watch: false` plays the same match unwatched (verify.mjs). */
export async function playScripted(X, tree, { style, seat, seed, war = true, watch = true }) {
  const t0 = Date.now(), w = watch ? createWatch(X) : null;
  const { r, player, errors } = await oneMatch(X, { style, nation: seat, seed, war, before: w?.look ?? null });
  const res = resultPart(r), ps = r?.personaStats;
  return { ...base({ kind: 'scripted', tree, style, seat, seed }), ...res, ...(w ? w.done(res.winners[0] ?? null, res.T ?? 0) : {}),
    social: { pacts: ps?.pacts ?? 0, says: ps?.says ?? 0, betrayals: (ps?.betrayals ?? []).map(b => ({ by: b.a, on: b.b, T: b.T })), exiled: ps?.exile?.exiled ?? null, personas: ps?.personas ?? null },
    frozen: player.frozen, errors, ms: Date.now() - t0 };
}
