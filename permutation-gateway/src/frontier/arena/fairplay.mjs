// AI General arena, Phase 1: fair-play caps of an admitted General (owner directive 2026-12-11 (b)).
//
// What a General gets is what a person gets, plus two arena caps:
//   1. NO MORE INFORMATION — it reads the world through its own public world proxy, which is DENY-BY-DEFAULT (F-D1,
//      fix-703-fd: arena/general-routes.mjs — only named reads, each fogged to its nation's sight, the operator AI's
//      view; a page reads more and masks on the device) and, if it wants MCP, through the READ-ONLY
//      local-play MCP server (workstreams/03-composability/mcp/bin/wylls-mcp-local-play.mjs: `wylls.read` only, no
//      write tool). ARENA_MCP_POLICY below is that rule, and checkArenaMcpTools() holds a tool list to it.
//   2. SAME RATE — its relay is the person's relay with `--resident-turns` (one action per bell for its Citizen,
//      local-play-act.mjs), and the daily action cap below is the contract's daily allowance of a person (quota.mjs
//      QUOTA.earlyPerDay: 40) — the number a person's sponsored relay gives on a public world.
//   3. PER-ACTION EXECUTION TIMEOUT (Halite-style) — an action must be submitted within `actionTimeoutMs` of the
//      context it was built on (`…/context`, `…/prepare`, `…/capability` of the same route family). Later: refused
//      before it reaches the relay (408 ArenaActionTimeout), nothing sent. The world never waits for anyone (bells run
//      on the clock), so this bounds how long a prepared action may be held — not thinking time.
//   4. DAILY SUBMISSION CAP (Lux-style) — new versions of a General per creator per day: generals.mjs
//      GENERAL_LIMITS.submissionsPerDay (enforced at registration, not here).
//
// Enforced at (owner Q-V703-1 (b), 2026-12-11): the General's own RELAY — `local-play-relay-server.mjs --arena-caps`
// (arena/relay-caps.mjs) — for 2–3, so a General that skips its proxy and calls the relay port directly meets the same
// caps; the daily count is summed per General across all worlds in the register's ledger (Q-V703-2 (c),
// act-ledger.mjs); the relay also holds one action per bell; the register holds 4; agent-mcp.mjs's optional `fairPlay`
// serves an MCP-acting agent (Phase 2's 派遣 path). NOT built: the zero-fee General key (see AI-GENERALS-MARKET.md §1.8).
// F-D2 (fix-703-fd): the relay asks the gate only AFTER it has read the body, and a submit counts only as the relay
// wallet's own signed order (order-owner.mjs); the day's count is settled by the route's answer (createFairPlayGate).
// The 20 s is a staleness limit (Q-V703-2 (a)): an order built on an old view is not held back and fired later — it is
// not a limit on thinking time (asking the context again opens a new window).
// (quota.mjs is not imported: it pulls the relay's routes and their chain client; the test holds the number equal
//  to quota.mjs's own QUOTA.earlyPerDay by reading its source)

export const ARENA_FAIRPLAY = Object.freeze({
  /** ★ Q-AIM-7: context → submit window of one action (Halite: 2 s/turn compute; here a held action, not compute). */
  actionTimeoutMs: 20_000,
  /** ★ Q-AIM-8: a person's daily allowance on a public relay (contract §8.3 D4, quota.mjs): the same for a General. */
  actsPerDay: 40,
  /** ★ Q-AIM-9: share of timed-out actions in a match above which its 戦績カード is marked (not rated). */
  timeoutShareFlag: 0.2,
});

/** The read-only MCP a General may use (owner decision 2: creator-hosted via MCP; the same reads as a page). */
export const ARENA_MCP_POLICY = Object.freeze({
  server: 'workstreams/03-composability/mcp/bin/wylls-mcp-local-play.mjs',
  scopes: Object.freeze(['wylls.read']),
  writeTools: Object.freeze([]),
  /** Tool names that write or prepare a write in the ③ servers: never in an arena General's MCP. */
  forbidden: Object.freeze(['send_caravan', 'prepare_caravan', 'agent_act', 'ws04_plan', 'ws04_act']),
});

/** Throws unless every tool in `names` is allowed for an arena General's MCP (read only). */
export function checkArenaMcpTools(names) {
  const bad = names.filter(n => ARENA_MCP_POLICY.forbidden.includes(n) || /^(send|prepare|submit|act|sign)_/.test(n));
  if (bad.length) throw new Error(`arena MCP: write tools are not a General's (${bad.join(', ')})`);
  return true;
}

/** `/gw/f/local-play/<family>/<step>` (and `/gw/f/expedition/preview`) → {family, step} or null. */
export function routeStep(path) {
  // (the proxy sees `/gw/f/…`, the relay itself `/f/…`: Q-V703-1 (b) puts the gate in the relay)
  const m = /^(?:\/gw)?\/f\/local-play\/([a-z-]+)\/([a-z]+)$/.exec(path);
  if (m) return { family: m[1], step: m[2] };
  if (path === '/gw/f/expedition/preview' || path === '/f/expedition/preview') return { family: 'expedition', step: 'preview' };
  return null;
}
const OPENS = new Set(['context', 'prepare', 'capability']);

/** ★ How many settled orders (by message digest) a gate remembers so a replay of one is never counted or flagged again. */
export const ORDER_MEMORY = 4096;

/**
 * The action clock and daily counter of one General (pure; time injected). Two steps (F-D2, verify-703-delta; r0ze
 * 2026-12-18 Q-R703-3 (a)): nothing is counted for a submit until it is known to be the General's OWN order, and the
 * day's allowance is kept only for an order the route accepted.
 *
 *   `before(path, order)` — asked by its relay before a route runs; `order` is order-owner.mjs orderOwnerOf(body,
 *     wallet) for a submit (`{ok, digest}`), ignored otherwise. → null (pass on, nothing to settle), a refusal
 *     `{status, error, detail, retryAt?}` (answered, not passed on), or `{ticket}` (pass on, then settle it).
 *       - a context (`context` / `prepare` / `capability`): its window opens; null;
 *       - a submit that is NOT the General's own signed order (`order.ok` false or absent): 403 ArenaOrderNotOwn —
 *         no count, no event, no change to the window: another process cannot spend, time out or flag this General;
 *       - an own order already ACTED here (its digest seen): null — the route answers a replay itself (MessageUsed);
 *         it is never counted or flagged twice (a landed transaction's bytes are public on the node);
 *       - an own order already TIMED OUT here: 408 ArenaActionTimeout again, no count, no event — it was never sent,
 *         so passing it on would land a stale order uncounted (verify-pr703b D-verify-pr703b-1: the same bytes
 *         re-submitted after their 408 skipped both the staleness window and the daily allowance);
 *       - an own order without a context: 409 ArenaNoContext (event); older than the window: 408 ArenaActionTimeout
 *         (event `timeout`, its window closed); the day's allowance spent: 429 ArenaDailyCap (event `cap`);
 *       - otherwise one count of the day is RESERVED (so two orders at once cannot both take the 40th) → `{ticket}`.
 *   `settle(ticket, accepted)` — after the route: `accepted` (it answered 2xx: authenticated by the route and
 *     forwarded) → event `act`, the window closes; not accepted → the reserved count is given back, nothing logged.
 * `onEvent({type, …})` hears every opened context, action, timeout and cap (the arena's event log).
 * `daily` (owner Q-V703-2 (c)): `{spend(day) → boolean, refund(day)}` — the cross-world ledger (act-ledger.mjs);
 * default: this gate's own count.
 */
export function createFairPlayGate({ generalId, limits = ARENA_FAIRPLAY, now = () => Date.now(), onEvent = () => {}, daily = null } = {}) {
  if (typeof generalId !== 'string' || !generalId) throw new Error('fair-play gate: generalId');
  const opened = new Map();   // family → ms of its last context
  const counts = { acts: 0, timeouts: 0, noContext: 0, capped: 0, notOwn: 0 };
  const settled = new Set();  // digests of own orders already acted on (bounded: ORDER_MEMORY)
  const staled = new Set();   // digests of own orders refused as stale: never sent, refused again (bounded: ORDER_MEMORY)
  const remember = (set, d) => { set.add(d); if (set.size > ORDER_MEMORY) set.delete(set.values().next().value); };
  const stale = () => ({ status: 408, error: 'ArenaActionTimeout', detail: `an action is submitted within ${limits.actionTimeoutMs} ms of its context` });
  const days = new Map();     // (no ledger) UTC day → count
  const spend = d => { if (daily) return daily.spend(d); const n = days.get(d) ?? 0; if (n >= limits.actsPerDay) return false; days.clear(); days.set(d, n + 1); return true; };
  const refund = d => { if (daily) return daily.refund?.(d); const n = days.get(d) ?? 0; if (n > 0) days.set(d, n - 1); };
  const event = e => { try { onEvent({ general: generalId, at: now(), ...e }); } catch { /* a log never refuses */ } };
  return Object.freeze({
    before(path, order = null) {
      const r = routeStep(path);
      if (!r) return null;
      const t = now();
      if (OPENS.has(r.step)) { opened.set(r.family, t); event({ type: 'context', family: r.family }); return null; }
      if (r.step !== 'submit') return null;   // status reads, previews: passed on
      if (order?.ok !== true || typeof order.digest !== 'string') {
        counts.notOwn++;
        return { status: 403, error: 'ArenaOrderNotOwn', detail: 'not an order signed by this relay\'s own wallet: not counted, nothing sent' };
      }
      if (settled.has(order.digest)) return null;
      if (staled.has(order.digest)) return stale();   // (D-verify-pr703b-1: refused again; not counted or flagged twice)
      const at = opened.get(r.family);
      if (at === undefined) { counts.noContext++; event({ type: 'no-context', family: r.family }); return { status: 409, error: 'ArenaNoContext', detail: 'ask the context of this action first' }; }
      if (t - at > limits.actionTimeoutMs) {
        counts.timeouts++; opened.delete(r.family); remember(staled, order.digest); event({ type: 'timeout', family: r.family, heldMs: t - at });
        return stale();
      }
      const d = Math.floor(t / 86_400_000);
      if (!spend(d)) { counts.capped++; event({ type: 'cap', family: r.family }); return { status: 429, error: 'ArenaDailyCap', detail: `${limits.actsPerDay} actions a day (UTC), the same as a person`, retryAt: (d + 1) * 86_400_000 }; }
      return { ticket: Object.freeze({ family: r.family, day: d, at, digest: order.digest }) };
    },
    settle(ticket, accepted) {
      if (!ticket) return;
      if (!accepted) { refund(ticket.day); return; }
      counts.acts++; remember(settled, ticket.digest);
      if (opened.get(ticket.family) === ticket.at) opened.delete(ticket.family);
      event({ type: 'act', family: ticket.family, heldMs: now() - ticket.at });
    },
    stats: () => ({ ...counts }),
  });
}

/** The same summary from per-type counts (event-log.mjs readCounts(...).byType — Q-V703-6: exact even when lines were capped). */
export function fairPlaySummaryFromCounts(byType, limits = ARENA_FAIRPLAY) {
  const n = t => byType?.[t] ?? 0, acts = n('act'), timeouts = n('timeout');
  const share = acts + timeouts ? timeouts / (acts + timeouts) : 0;
  return { acts, timeouts, noContext: n('no-context'), capped: n('cap'), timeoutShare: Math.round(share * 1000) / 1000, flagged: share > limits.timeoutShareFlag };
}

/** The fair-play summary of one General's events in one match (from the event log): what its 戦績カード carries. */
export function fairPlaySummary(events, limits = ARENA_FAIRPLAY) {
  const n = t => events.filter(e => e.type === t).length;
  const acts = n('act'), timeouts = n('timeout');
  const share = acts + timeouts ? timeouts / (acts + timeouts) : 0;
  return { acts, timeouts, noContext: n('no-context'), capped: n('cap'), timeoutShare: Math.round(share * 1000) / 1000, flagged: share > limits.timeoutShareFlag };
}
