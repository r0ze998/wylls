// AI General arena, Phase 1: fair-play caps of an admitted General (owner directive 2026-12-11 (b)).
//
// What a General gets is what a person gets, plus two arena caps:
//   1. SAME INFORMATION — it reads the world through its own public world proxy (the page's routes: the herald's
//      `/h/*`, the relay's public pins; fog and own-records as on a page) and, if it wants MCP, through the READ-ONLY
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

/**
 * The action clock and daily counter of one General (pure; time injected). `before(path)` is asked by its world
 * proxy before a write is passed on: → null (pass on) or `{status, error, detail}` (answered, not passed on).
 * `onEvent({type, …})` hears every opened context, action, timeout and cap (the arena's event log).
 */
// `daily` (owner Q-V703-2 (c)): `{spend(day) → boolean}` — the cross-world ledger (act-ledger.mjs); default: this gate's own count.
export function createFairPlayGate({ generalId, limits = ARENA_FAIRPLAY, now = () => Date.now(), onEvent = () => {}, daily = null } = {}) {
  if (typeof generalId !== 'string' || !generalId) throw new Error('fair-play gate: generalId');
  const opened = new Map();   // family → ms of its last context
  const counts = { acts: 0, timeouts: 0, noContext: 0, capped: 0 };
  let dayOf = null, today = 0;
  const event = e => { try { onEvent({ general: generalId, at: now(), ...e }); } catch { /* a log never refuses */ } };
  return Object.freeze({
    before(path) {
      const r = routeStep(path);
      if (!r) return null;
      const t = now();
      if (OPENS.has(r.step)) { opened.set(r.family, t); event({ type: 'context', family: r.family }); return null; }
      if (r.step !== 'submit') return null;   // status reads, previews: passed on
      const at = opened.get(r.family);
      if (at === undefined) { counts.noContext++; event({ type: 'no-context', family: r.family }); return { status: 409, error: 'ArenaNoContext', detail: 'ask the context of this action first' }; }
      if (t - at > limits.actionTimeoutMs) {
        counts.timeouts++; opened.delete(r.family); event({ type: 'timeout', family: r.family, heldMs: t - at });
        return { status: 408, error: 'ArenaActionTimeout', detail: `an action is submitted within ${limits.actionTimeoutMs} ms of its context` };
      }
      const d = Math.floor(t / 86_400_000);
      if (d !== dayOf) { dayOf = d; today = 0; }
      if (daily ? !daily.spend(d) : today >= limits.actsPerDay) { counts.capped++; event({ type: 'cap', family: r.family }); return { status: 429, error: 'ArenaDailyCap', detail: `${limits.actsPerDay} actions a day (UTC), the same as a person`, retryAt: (d + 1) * 86_400_000 }; }
      today++; counts.acts++; opened.delete(r.family);
      event({ type: 'act', family: r.family, heldMs: t - at });
      return null;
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
