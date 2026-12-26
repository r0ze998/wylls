// The demo's MINIMAL MEASUREMENT (solo MVP PR 6, owner r0ze 2026-12-12 18:03 JST, wylls-solo-mvp-handoff.md §3 "PR 6 計測"
// and §4's event table): `track(event, props)` with the eight events below and their attributes, nothing that names a
// person — the visitor is a random id in sessionStorage (gone with the tab).
//
// WHERE IT GOES: NOWHERE YET. The destination (a cookie-free counter such as GoatCounter or Plausible, or none) is r0ze's
// decision and not taken (Q-SW6-1). Until then this file makes NO request of any kind: an event is kept in the page's own
// list (the last MAX_KEPT, for a check) and, only with `?debug=track` in the address, written to the console. A sender is
// one function to add here once a destination is chosen.
//
// Pure apart from the `env` it is handed (sessionStorage, the address, the console): tests hand their own.

/** The events and the attributes each one carries (§4). */
export const EVENTS = Object.freeze({
  visit: Object.freeze(['ref', 'lang', 'phone']),
  war_start: Object.freeze(['seed', 'nation', 'challenge', 'nth']),
  war_end: Object.freeze(['result', 'path', 'rank', 'turns', 'secs', 'betrayals', 'player_betrayed', 'player_was_betrayed', 'pin_score']),
  war_abandon: Object.freeze(['turn']),
  betrayal: Object.freeze(['turn', 'by_player', 'on_player']),
  win_threat: Object.freeze(['path', 'level', 'turn', 'is_player']),
  rematch: Object.freeze(['same_seed']),
  share: Object.freeze(['kind']),
});
/** The session keys: the visitor id, whether `visit` was sent, how many wars started in this visit. */
export const KEYS = Object.freeze({ visitor: 'wylls-track-visitor', visited: 'wylls-track-visit', wars: 'wylls-track-wars', rematch: 'wylls-track-rematch' });
/** How many events the page keeps in its own list. */
export const MAX_KEPT = 200;

/** The referrer's host only (no path, no query): '' for none or this site's own. */
export function refOf(referrer, here) {
  try {
    if (!referrer) return '';
    const r = new URL(referrer), h = here ? new URL(here) : null;
    return h && r.host === h.host ? '' : r.hostname;
  } catch { return ''; }
}

/**
 * A tracker. `env`: `{session, search, console, rand}` — sessionStorage (or null: a per-page id), the address's query,
 * the console, and a u32 source for the id (crypto.getRandomValues; never Math.random).
 * → `{track, visitor, events, debug, nth, startWar}`.
 */
export function createTracker(env = {}) {
  const S = env.session ?? null;
  const get = k => { try { return S?.getItem(k) ?? null; } catch { return null; } };
  const set = (k, v) => { try { S?.setItem(k, v); } catch { /* the id lives as long as the page */ } };
  const rand = env.rand ?? (() => globalThis.crypto.getRandomValues(new Uint32Array(1))[0]);
  let visitor = get(KEYS.visitor);
  if (!/^[0-9a-f]{16}$/.test(visitor ?? '')) {
    visitor = [rand(), rand()].map(x => (Number(x) >>> 0).toString(16).padStart(8, '0')).join('');
    set(KEYS.visitor, visitor);
  }
  const q = typeof env.search === 'string' ? new URLSearchParams(env.search) : env.search ?? new URLSearchParams('');
  const debug = q.getAll('debug').some(x => x.split(',').includes('track'));
  const out = env.console ?? globalThis.console;
  const events = [];
  /** Keep (and with ?debug=track log) one event: its own attributes only, in the table's order; an unknown event is refused. */
  function track(event, props = {}) {
    const names = EVENTS[event];
    if (!names) return null;
    const p = {};
    for (const k of names) p[k] = props?.[k] ?? null;
    const e = { event, visitor, props: p };
    events.push(e);
    if (events.length > MAX_KEPT) events.shift();
    if (debug) try { out?.log?.('[track]', event, JSON.stringify(p)); } catch { /* no console */ }
    return e;
  }
  return {
    track, visitor, events, debug,
    /** `visit` once per visitor id (this tab's session). */
    visit(props) { if (get(KEYS.visited) === visitor) return null; set(KEYS.visited, visitor); return track('visit', props); },
    /** The next war's number in this visit (1, 2, …), counted. */
    startWar() { const n = (Number(get(KEYS.wars)) || 0) + 1; set(KEYS.wars, String(n)); return n; },
    /** A rematch was asked for: the next war_start is no challenge (its seed came from the page, not a shared link). */
    markRematch() { set(KEYS.rematch, '1'); },
    takeRematch() { const r = get(KEYS.rematch) === '1'; if (r) { try { S?.removeItem(KEYS.rematch); } catch { /* fine */ } } return r; },
  };
}
