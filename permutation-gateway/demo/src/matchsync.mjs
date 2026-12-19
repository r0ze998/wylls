// (online-match, rebuilt from #761 by the Cursor agent) One shared war, copied by doing the same things at the same moment.
// Every browser runs the same world (the same seed) on a clock pinned to the room creator's; the creator puts every
// order in one numbered list, and every browser applies order k at the creator's clock reading for k, before it lets its
// own clock pass that reading. Each browser's "you" is that person's own nation; the villages do not depend on who is
// looking. Orders land on the turn step (the same door the built-in rulers and a held seat use). No free text.
// Pure helpers: no DOM, no network.

/** The ops a peer may put in the list, and the `do` each carries. `release` is the creator's own (a person who left). */
const LIVE_DO = new Set(['build', 'train', 'harvest', 'muster', 'plot']);
const FOR_DO = new Set(['march', 'offer', 'accept', 'decline', 'extend', 'betray', 'say', 'joint', 'gift', 'vote']);
const SEAT_DO = new Set(['march', 'offer', 'accept', 'decline', 'extend', 'betray', 'say', 'joint', 'gift']);
const NUM_KEYS = ['to', 'share_pct', 'offer', 'pact', 'phrase', 'castle', 'arrive', 'troops', 'goods', 'p', 'q', 'tile', 'item', 'unit', 'n'];
const KINDS = new Set(['ally', 'truce']);

/** A village for every person. `view` is the nation this page calls "you". The villages do not depend on it. */
export async function beginMatch(live, { view, humans = [], session = null } = {}) {
  const opened = live.testPlay.openMatch?.({ nations: humans, view, session });
  return opened ?? { ok: false, code: 'Join' };
}

/**
 * One order from the list (already cleaned). `cmd` is a pact post (`live`, `for`, `seat`, `hold`, `release`).
 * (room-polish, verify-pr780 N-1) `onQueued()`: called the moment the world has queued (or refused) the order — the
 * world's pact door writes its queue before its first wait (liveworld relay → PACT.post) — so an order of this page is
 * taken off its in-flight list in the same step it joins the queue: never in both, not even for a microtask.
 */
export async function applyOrder(live, cmd, { onQueued = null } = {}) {
  const p = live.relay('POST', '/gw/f/sample/pact', cmd);
  try { onQueued?.(); } catch { /* the order is applied either way */ }
  const r = await p;
  return r?.body ?? r;
}

/** (room-inflight) A person's own order (`live` / `for`): the ones the pre-check and the clock's check judge. */
const ownOrder = cmd => cmd?.op === 'live' || cmd?.op === 'for';
/**
 * (room-inflight, D-verify-pr776-2) A page's own orders sent to the room's clock and not yet answered, oldest first.
 * `add(cmd)` → `answered()`: call it the moment the answer is on this browser's world (the clock: when its world queued the
 * order or refused it; a guest: when the clock's commit is queued here — applyOrder `onQueued` —, or the nack / NoReply
 * came). Never counted twice: an order is in the queue of this world or in here, not both. (After a NoReply it is in
 * neither until its late answer comes — matchplay keeps that answer and tells it; the clock's own check still judges it.)
 */
export function inflightOrders() {
  const set = new Set();
  return {
    list: () => [...set].map(x => x.cmd),
    size: () => set.size,
    add(cmd) {
      if (!ownOrder(cmd)) return () => {};
      const x = { cmd };
      set.add(x);
      return () => { set.delete(x); };
    },
  };
}
/**
 * (room-order-checks, owner Q-OF-2 a; room-inflight) A person's own order checked on THIS browser's world before anything
 * is sent, read-only, as the solo door judges the same click — after this turn's queued orders (room-queue-sum) and this
 * page's own orders still in flight (`inflight.list()`, read at the moment of the check): the solo refusal, or null.
 */
export function precheckOrder(live, cmd, inflight = null) {
  if (!ownOrder(cmd)) return null;
  return live?.orderCheck?.(cmd, inflight ? inflight.list() : []) ?? null;
}
/**
 * (room-inflight) This person's order through the room: the pre-check with the orders in flight, then — only if it passes,
 * and in the same turn of the event loop — it joins `inflight` and `send(cmd, answered)` takes it to the clock. Orders
 * pressed at once are judged as one click after another (8 Trains with stores for 1: 1 sent, 7 refused here, nothing sent
 * for them). `world()`: this browser's world (async); `onError(e)`: a check that threw (the order then goes as before).
 */
export async function askOrder(cmd, { world, inflight, send, onError = () => {} }) {
  let no = null;
  try { no = precheckOrder(await world(), cmd, inflight); } catch (e) { onError(e); no = null; }
  if (no) return no;
  const answered = inflight.add(cmd);
  try { return await send(cmd, answered); } finally { answered(); }
}
/**
 * (room-polish, D-verify-pr780-2) A guest's asks to the room's clock, by id. `open(id, answered)` → a promise of the answer:
 * the clock's (`answer(id, r)`), or `{ok: false, code: 'NoReply'}` after `wait` ms. An ask that timed out is kept (the newest
 * `keep`): on a slow link the order may still reach the clock and land, or be refused, after NoReply. Its late answer —
 * `answer(id, r)`: the clock's commit applied on this world, or its nack — goes to `onLate(id, r)` (the page says it then),
 * never dropped and never said twice. `queued(id)`: the order joined this world's queue (drain → applyOrder onQueued), so it
 * leaves the in-flight count at once. `answered` is called exactly once per ask, at the first of queued / answer / NoReply.
 */
export function roomAsks({ wait = 6_000, keep = 64, onLate = () => {}, setTimer = setTimeout, clearTimer = clearTimeout } = {}) {
  const open = new Map(), late = new Set();
  return {
    open(id, answered = () => {}) {
      let once = false;
      const done = () => { if (!once) { once = true; answered(); } };
      return new Promise(res => {
        const timer = setTimer(() => {
          if (!open.has(id)) return;
          open.delete(id); done();
          late.add(id);
          if (late.size > keep) late.delete(late.values().next().value);
          res({ ok: false, code: 'NoReply' });
        }, wait);
        open.set(id, { queued: done, settle: r => { clearTimer(timer); open.delete(id); done(); res(r); } });
      });
    },
    /** Whether `id` is this page's ask, still waiting or timed out. */
    mine: id => open.has(id) || late.has(id),
    queued(id) { open.get(id)?.queued(); },
    /** The clock's answer to `id`: 'open' (the ask's promise has it), 'late' (onLate has it), or null (not this page's). */
    answer(id, r) {
      const x = open.get(id);
      if (x) { x.settle(r); return 'open'; }
      if (!late.has(id)) return null;
      late.delete(id);
      try { onLate(id, r); } catch { /* the page's words */ }
      return 'late';
    },
    size: () => ({ open: open.size, late: late.size }),
  };
}
/**
 * (room-inflight, D-verify-pr776-2; owner Q-OM-6 a / Q-VOM-1 a: the clock decides) The room clock's own check of a person's
 * order before it lists it: the same read-only check (pactworld check — the queue's checks, then the solo judge on what
 * this turn's LISTED orders of that nation already spend) at the clock's reading. A refusal → the order is not listed and
 * the asker hears it (the nack's code, matchsync refusalOf → the page's words), never a silent refusal at the turn step.
 * Only the clock runs it; the list every browser applies is unchanged (a refused order was never in it).
 */
export function clockCheck(live, cmd) {
  if (!ownOrder(cmd)) return null;
  return live?.orderCheck?.(cmd, []) ?? null;
}
/**
 * (room-polish, verify-pr780 N-1) The clock putting order `c` on its own world: its check (clockCheck), then the world's
 * queue, with `answered` (the clock's own in-flight entry, or a no-op) called at the moment the queue took it — not after
 * the answer travelled back through the relay's promise. → the world's answer, or the check's refusal.
 */
export async function clockApply(live, c, answered = () => {}) {
  const no = clockCheck(live, c);
  if (no) { answered(); return no; }
  return applyOrder(live, c, { onQueued: answered });
}

/**
 * An order rebuilt from whitelisted fields only (numbers, a closed `do` / `kind`, `best` true): anything else in a peer's
 * message is dropped. → the clean order or null. The world cleans it again (personaworld seatOrder).
 */
export function cleanOrder(cmd) {
  if (!cmd || typeof cmd !== 'object' || Array.isArray(cmd)) return null;
  const op = cmd.op, nation = cmd.nation;
  if (!Number.isInteger(nation) || nation < 0 || nation > 5) return null;
  if (op === 'hold' || op === 'release') return { op, nation };
  const allowed = op === 'live' ? LIVE_DO : op === 'for' ? FOR_DO : op === 'seat' ? SEAT_DO : null;
  if (!allowed || !allowed.has(cmd.do)) return null;
  const out = { op, nation, do: cmd.do };
  for (const k of NUM_KEYS) if (cmd[k] !== undefined) { if (!Number.isSafeInteger(cmd[k])) return null; out[k] = cmd[k]; }
  if (cmd.kind !== undefined) { if (!KINDS.has(cmd.kind)) return null; out.kind = cmd.kind; }
  if (cmd.best === true) out.best = true;
  return out;
}

/**
 * (online-followups, D-verify-online-match-15) The answer to a guest's order the world refused, as the clock sends it back
 * and as the guest reads it: the world's code and — for a held seat's march — the turn its next march is taken
 * (seat-pace TooEarly / Cooldown), so the guest hears what a solo page hears instead of NoReply after the 6-second wait.
 * Nothing else crosses (no free text): a code that is not a plain word is BadData. → `{ok: false, code, nextMarchTurn?, cap?}`.
 */
export function refusalOf(r) {
  const code = typeof r?.code === 'string' && /^[A-Za-z]{1,32}$/.test(r.code) ? r.code : 'BadData';
  return { ok: false, code, ...(Number.isSafeInteger(r?.nextMarchTurn) && r.nextMarchTurn >= 0 ? { nextMarchTurn: r.nextMarchTurn } : {}),
    // (room-order-checks) OrderCap's cap (a small number); the asker's page puts the words to it (pactworld explain)
    ...(code === 'OrderCap' && Number.isSafeInteger(r?.cap) && r.cap >= 1 && r.cap <= 1000 ? { cap: r.cap } : {}) };
}

/**
 * Whether the room creator puts a peer's order in the list. `peer`: who asked; `nationOf(peer)`: that peer's own
 * nation (null if none); `humans`: every person's nation; `heldBy`: Map nation → the peer that brought a ruler into it.
 * A person orders only their own nation (`live` / `for`); a brought-in ruler orders only the seat that peer holds (`seat`);
 * a peer may hold ONE empty seat (not a person's, not one already held); `release` is never a peer's to ask.
 */
export function orderAllowed(cmd, { peer, nationOf, humans = [], heldBy = new Map() }) {
  const c = cleanOrder(cmd);
  if (!c) return null;
  const mine = nationOf(peer);
  if ((c.op === 'live' || c.op === 'for') && mine !== null && c.nation === mine && humans.includes(mine)) return c;
  if (c.op === 'seat' && heldBy.get(c.nation) === peer) return c;
  // (a peer may hold one empty seat; the same peer holding its own seat again — #768's re-take after a reload — is allowed)
  const mineHeld = [...heldBy].filter(([, by]) => by === peer).map(([n]) => n);
  if (c.op === 'hold' && !humans.includes(c.nation) && (heldBy.get(c.nation) ?? peer) === peer && mineHeld.every(n => n === c.nation)) return c;
  return null;
}

/**
 * A POST the page makes during a match, turned into this person's order — or null (the page's own door is refused: it
 * would change this browser's world alone). Pact clicks become `for`; the bridge's `hold` / `seat` pass as they are.
 */
export function asOrder(body, nation) {
  if (!body || typeof body !== 'object') return null;
  if (body.op === 'hold' || body.op === 'seat') return cleanOrder({ ...body });
  const known = ['offer', 'accept', 'decline', 'extend', 'betray', 'gift', 'say', 'vote', 'joint', 'truce'];
  if (!known.includes(body.op)) return null;
  const rest = { ...body, do: body.op === 'truce' ? 'offer' : body.op };
  if (body.op === 'truce') rest.kind = 'truce';
  delete rest.op;
  return cleanOrder({ ...rest, op: 'for', nation });
}

/** What every browser must share (the world's own facts — no ruler, persona or viewer). */
export function snapshot(goal) {
  const g = goal ?? {};
  return {
    turn: Number.isInteger(g.war?.T) ? g.war.T : null,
    castles: (g.castles ?? []).map(c => [c.nation, c.holder ?? null]),
    result: g.result ? { nations: [...(g.result.nations ?? [])].sort((a, b) => a - b), timeout: !!g.result.timeout } : null,
    // (the prize from Wylls: who received what — the same numbers on every browser; nobody pays in)
    prize: g.prize ? { state: g.prize.state, winners: [...g.prize.winners], paid: [...g.prize.paid] } : null,
    pacts: (g.pact?.pacts ?? []).map(p => [p.id, p.kind, p.a, p.b, p.share ?? null, p.end ?? null]),
  };
}
export const sameWorld = (a, b) => JSON.stringify(snapshot(a)) === JSON.stringify(snapshot(b));
/** A short digest of a snapshot (FNV-1a), for the creator's clock messages: a browser that stepped differently sees it. */
export function worldDigest(goal, seats = null) {
  const text = JSON.stringify([snapshot(goal), seats]);
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) { h ^= text.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; }
  return h.toString(16).padStart(8, '0');
}

/**
 * (room-outofstep, owner Q-RGD-1 a) A guest after one of the clock's readings: `same` = this page's world digest equals the
 * clock's. Three readings out of step in a row: the page asks the room for the whole match once (a reload: `rejoin`). Out
 * of step three times again after that one reload (`rejoined`): `outofstep` — the page stops applying the room's orders,
 * leaves the room and says so (matchplay outOfStep). A page that cannot remember its reload counts as rejoined: it never
 * reloads in a loop.
 */
export function stepCheck(desync, same, { rejoined = false } = {}) {
  const d = same ? 0 : (Number.isInteger(desync) && desync >= 0 ? desync : 0) + 1;
  return { desync: d, act: d < 3 ? null : rejoined ? 'outofstep' : 'rejoin' };
}

/**
 * The goal card reads `player` as "you". On a person's page that nation is theirs. The world's own record is not written.
 * Before the end, `rulers` is absent either way.
 */
export function presentGoal(g, seat) {
  if (!g || !Number.isInteger(seat) || seat === g.player) return g;
  if (!g.result) return { ...g, player: seat };
  const won = Array.isArray(g.result.nations) && g.result.nations.includes(seat);
  const rank = g.result.ranks?.find(r => r.nation === seat)?.rank ?? g.result.rank;
  return { ...g, player: seat, result: { ...g.result, state: won ? 'won' : 'lost', rank } };
}
