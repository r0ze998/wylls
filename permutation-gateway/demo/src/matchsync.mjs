// One shared war, copied by doing the same things at the same moment.
// The viewer's nation is joined on every browser. Every other person is a held seat.
// Orders land on the turn step (the same door the built-in rulers use). No free text.

/** Join `viewer` and hold every other person in `humans`. Call it with the clock still at the start. */
export async function beginMatch(live, { viewer, humans = [] } = {}) {
  const joined = live.testPlay.join(viewer);
  if (!joined?.ok) return joined ?? { ok: false, code: 'Join' };
  for (const n of humans) {
    if (n === viewer) continue;
    const r = await live.relay('POST', '/gw/f/sample/pact', { op: 'hold', nation: n, kind: 'human' });
    const body = r?.body ?? r;
    if (!body?.ok) return body ?? { ok: false, code: 'Hold' };
  }
  return { ok: true };
}

/** One order, already checked by the host. `cmd` is a pact post (`play`, `seat`, `hold`, `release`, `resume`). */
export async function applyOrder(live, cmd) {
  const r = await live.relay('POST', '/gw/f/sample/pact', cmd);
  return r?.body ?? r;
}

/** What two browsers must share. No ruler, no persona, no person. */
export function snapshot(goal) {
  const g = goal ?? {};
  return {
    turn: Number.isInteger(g.war?.T) ? g.war.T : null,
    castles: (g.castles ?? []).map(c => [c.nation, c.holder ?? null]),
    result: g.result ? { nations: [...(g.result.nations ?? [])].sort((a, b) => a - b), timeout: !!g.result.timeout } : null,
  };
}

export const sameWorld = (a, b) => JSON.stringify(snapshot(a)) === JSON.stringify(snapshot(b));

/**
 * The goal card reads `player` as "you". On a guest's page that nation is theirs, not the viewer's.
 * The world's own record is not written. Before the end, `rulers` is absent either way.
 */
export function presentGoal(g, seat) {
  if (!g || !Number.isInteger(seat) || seat === g.player) return g;
  if (!g.result) return { ...g, player: seat };
  const won = Array.isArray(g.result.nations) && g.result.nations.includes(seat);
  const rank = g.result.ranks?.find(r => r.nation === seat)?.rank ?? g.result.rank;
  return { ...g, player: seat, result: { ...g.result, state: won ? 'won' : 'lost', rank } };
}

/** A pact click from the page, turned into a turn-step order for `nation` (the viewer's is `play`). */
export function asOrder(body, nation, viewer) {
  if (!body || typeof body !== 'object') return null;
  if (body.op === 'play' || body.op === 'seat' || body.op === 'hold' || body.op === 'release' || body.op === 'resume') return body;
  const known = ['offer', 'accept', 'decline', 'extend', 'betray', 'gift', 'say', 'vote', 'joint', 'truce'];
  if (!known.includes(body.op)) return null;
  const rest = { ...body, do: body.op === 'truce' ? 'offer' : body.op };
  if (body.op === 'truce') { rest.kind = 'truce'; }
  delete rest.op;
  return nation === viewer ? { op: 'play', ...rest } : { op: 'seat', nation, ...rest };
}

/**
 * An order a peer is allowed to ask for. A person orders only their own nation.
 * A brought-in ruler (`hold` / `seat` without kind human) may take an empty seat. Nobody else may.
 */
export function orderAllowed(cmd, { nation, viewer, humans }) {
  if (!cmd || typeof cmd.op !== 'string' || cmd.kind === 'human' || cmd.op === 'resume') return false;
  const n = Number(cmd.nation);
  const taken = n === viewer || (humans ?? []).includes(n);
  if (cmd.op === 'play') return nation === viewer;
  if (cmd.op === 'seat' && n === nation && nation !== viewer) return true;
  if ((cmd.op === 'hold' || cmd.op === 'release' || cmd.op === 'seat') && !taken) return true;
  return false;
}
