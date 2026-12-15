// One shared war, copied by doing the same things at the same moment.
// Each browser's "you" is that person's own nation. The villages do not depend on who is looking.
// Orders land on the turn step (the same door the built-in rulers use). No free text.

/** A village for every person. `view` is the nation this page calls "you". The villages do not depend on it. */
export async function beginMatch(live, { view, humans = [] } = {}) {
  const opened = live.testPlay.openMatch?.({ nations: humans, view });
  return opened ?? { ok: false, code: 'Join' };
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

/** A pact click from the page, turned into a turn-step order for this person's nation. */
export function asOrder(body, nation) {
  if (!body || typeof body !== 'object') return null;
  if (body.op === 'live' || body.op === 'for' || body.op === 'play' || body.op === 'seat' || body.op === 'hold' || body.op === 'release' || body.op === 'resume') return body;
  const known = ['offer', 'accept', 'decline', 'extend', 'betray', 'gift', 'say', 'vote', 'joint', 'truce'];
  if (!known.includes(body.op)) return null;
  const rest = { ...body, do: body.op === 'truce' ? 'offer' : body.op };
  if (body.op === 'truce') rest.kind = 'truce';
  delete rest.op;
  return { op: 'for', nation, ...rest };
}

/**
 * An order a peer is allowed to ask for. A person orders only their own nation.
 * A brought-in ruler (`hold` / `seat` without kind human) may take an empty seat. Nobody else may.
 */
export function orderAllowed(cmd, { nation, humans }) {
  if (!cmd || typeof cmd.op !== 'string' || cmd.kind === 'human' || cmd.op === 'resume') return false;
  const n = Number(cmd.nation);
  const people = humans ?? [];
  if ((cmd.op === 'live' || cmd.op === 'for') && n === nation && people.includes(n)) return true;
  if (cmd.op === 'seat' && n === nation && people.includes(n)) return true;
  if ((cmd.op === 'hold' || cmd.op === 'release') && !people.includes(n)) return true;
  return false;
}
