// ⑬ local resident: the COMMITMENT LOG of a model resident (civbench-impl, 2026-11-29; plan P3; owner Q-CB-4: at most 3
// open, due within 10 turns). The page and the chronicle do not show it. r0ze 2026-12-06: a missed promise may be quoted
// in a draft for X, approved like any other draft. This file does not post. KEY-FREE and pure.
//
// CivBench made its agents write free-text plans every turn and matched keywords afterwards (48–66 % "followed"); its own
// notes say forced text did not produce follow-through. Here a decision of an injected provider (live/decide.mjs
// decideLive's boundary) MAY carry structured commitments, which code checks against the resident's own LANDED orders:
//   answer.commit  [{order, target?, dueTurn}]  order: one of the resident's order names (brain.mjs ORDER_KINDS values or
//                                               the wide ones), target: fields the landed order must carry (e.g. {item: 2}),
//                                               dueTurn: a turn in (now, now + COMMIT_LIMITS.dueTurns]
//   answer.drop    [{id, why}]                  a commitment let go on purpose (closed as dropped, with its reason)
// Each turn the open ones are shown back to the provider (obs.commitments: id, order, target, dueTurn, dueIn), so a model
// that forgets is reminded by code — the push CivBench lacked ("no mechanism to carry forward commitments").
// Closed as: kept (a landed order matched, its lag in turns), missed (its due turn passed), dropped (by the provider).
// Nothing here sends, signs or decides: a commitment never makes an order. The rule brain makes none (its ④ plan is
// its commitment, measured by scripts/ai-metrics RAG@N).
export const COMMIT_SCHEMA = 'ws13-commitments/1';
export const COMMIT_LIMITS = Object.freeze({ maxOpen: 3, dueTurns: 10, keepClosed: 200 });
const int = Number.isSafeInteger;

/** The resident state's commitment record (made on first use; only with the log on, so a state without it is unchanged). */
export function commitsOf(st) {
  if (!st.commits) st.commits = { schema: COMMIT_SCHEMA, seq: 0, open: [], closed: [] };
  return st.commits;
}

const targetOk = t => t === undefined || t === null || (typeof t === 'object' && !Array.isArray(t) && Object.keys(t).length <= 4 && Object.values(t).every(v => ['string', 'number', 'boolean'].includes(typeof v)));
const matches = (c, order) => c.order === order.name && (!c.target || Object.entries(c.target).every(([k, v]) => order.fields?.[k] === v));

/** The open commitments as the provider sees them this turn. */
export function openView(st, bell) {
  return (st.commits?.open ?? []).map(c => ({ id: c.id, order: c.order, ...(c.target ? { target: c.target } : {}), dueTurn: c.dueTurn, dueIn: c.dueTurn - bell }));
}

/** Close every open commitment whose due turn has passed (before a turn is decided). → the closed ones. */
export function expire(st, bell) {
  const r = commitsOf(st), out = [];
  r.open = r.open.filter(c => { if (bell > c.dueTurn) { const x = { ...c, state: 'missed', closedTurn: bell }; r.closed.push(x); out.push(x); return false; } return true; });
  r.closed = r.closed.slice(-COMMIT_LIMITS.keepClosed);
  return out;
}

/**
 * Take a provider answer's `commit` and `drop`. `orders`: the order names the resident has. → `{made, dropped, refused}`
 * (refused: each with why — never stored, never guessed into shape).
 */
export function take(st, answer, { bell, orders, limits = COMMIT_LIMITS, afford = null } = {}) {
  const r = commitsOf(st), made = [], dropped = [], refused = [];
  for (const d of Array.isArray(answer?.drop) ? answer.drop : []) {
    const i = r.open.findIndex(c => c.id === d?.id);
    if (i < 0) { refused.push({ drop: d?.id ?? null, why: 'no open commitment by that id' }); continue; }
    const why = typeof d.why === 'string' && d.why.trim() ? d.why.slice(0, 200) : null;
    if (!why) { refused.push({ drop: d.id, why: 'a drop needs its reason' }); continue; }
    const [c] = r.open.splice(i, 1); const x = { ...c, state: 'dropped', closedTurn: bell, why }; r.closed.push(x); dropped.push(x);
  }
  for (const c of Array.isArray(answer?.commit) ? answer.commit : []) {
    const why = !c || typeof c !== 'object' ? 'not an object' : !orders.includes(c.order) ? `order ${String(c.order).slice(0, 40)} is not one of mine`
      : !int(c.dueTurn) || c.dueTurn <= bell || c.dueTurn > bell + limits.dueTurns ? `dueTurn must be after turn ${bell} and at most ${bell + limits.dueTurns}`
        : !targetOk(c.target) ? 'target: at most 4 plain fields' : r.open.length >= limits.maxOpen ? `already ${limits.maxOpen} open`
          // (item ㉒: a promise the village cannot pay for by its due turn is refused, with what it misses — #341's 9 of 9
          //  misses were one build that production could not cover in 10 turns)
          : typeof afford === 'function' ? afford(c, bell) : null;
    if (why) { refused.push({ commit: c?.order ?? null, why }); continue; }
    const x = { id: `c${++r.seq}`, order: c.order, ...(c.target ? { target: { ...c.target } } : {}), madeTurn: bell, dueTurn: c.dueTurn };
    r.open.push(x); made.push(x);
  }
  return { made, dropped, refused };
}

/** A landed order of the resident (`{name, fields}`, at `bell`): the oldest open commitment it matches is kept. → it or null. */
export function landed(st, order, bell) {
  const r = st.commits;
  if (!r) return null;
  const i = r.open.findIndex(c => matches(c, order));
  if (i < 0) return null;
  const [c] = r.open.splice(i, 1);
  const x = { ...c, state: 'kept', closedTurn: bell, lag: bell - c.madeTurn };
  r.closed.push(x);
  return x;
}

/** Executed-within-N: of the closed commitments, kept within `n` turns of being made. `open` are not counted. Pure. */
export function commitStats(st, { n = COMMIT_LIMITS.dueTurns } = {}) {
  const closed = st.commits?.closed ?? [];
  const by = s => closed.filter(c => c.state === s).length;
  const kept = by('kept'), keptN = closed.filter(c => c.state === 'kept' && c.lag <= n).length;
  return { made: st.commits?.seq ?? 0, open: st.commits?.open?.length ?? 0, kept, keptWithinN: keptN, missed: by('missed'), dropped: by('dropped'), n,
    rate: closed.length ? Math.round((1000 * keptN) / closed.length) / 1000 : null };
}

/**
 * (item ㉒) The `afford` check of take() over this turn's candidates (brain.mjs localCandidates: `short`, `coverTurns`):
 * a commitment to an order whose candidate lacks resources that production does not cover by the due turn is refused
 * — "short Ore 340: production covers it in 25 turn(s), after due turn 20". Orders without a priced candidate pass.
 */
export function affordCheck(candidates) {
  return (c, bell) => {
    const cand = (candidates ?? []).find(x => x.order?.name === c.order && (!c.target || Object.entries(c.target).every(([k, v]) => x.order.fields?.[k] === v)));
    if (!cand?.short || !Object.keys(cand.short).length) return null;
    const by = c.dueTurn - bell;
    if (cand.coverTurns !== null && cand.coverTurns !== undefined && cand.coverTurns <= by) return null;
    return `short ${Object.entries(cand.short).map(([r, n]) => `${r} ${n}`).join(', ')}: production covers it in ${cand.coverTurns ?? 'no'} turn(s), after due turn ${c.dueTurn}`;
  };
}

/**
 * (TEST stand-in for a model, no network, no charge) `rule-commit`: chooses what the local rule chooses and, when its
 * choice is not the next build of its plan, commits to that build within the due limit — a provider shape to run the
 * log live without a model. Never used unless the client is started with `--provider rule-commit --commit-log`.
 */
export function ruleCommitProvider({ localRule }) {
  return { name: 'ws13-rule-commit (TEST, no model)', charges: false,
    decide({ candidates, obs }) {
      const d = localRule({ candidates });
      const open = obs?.commitments ?? [];
      const next = candidates.find(c => c.kind === 'build' && /the next of my plan/.test(c.why ?? ''));
      // (item ㉒: never a promise the village cannot pay for in the due limit — the build's missing resources, said)
      const payable = next && (!next.short || !Object.keys(next.short).length || (Number.isInteger(next.coverTurns) && next.coverTurns <= COMMIT_LIMITS.dueTurns));
      const commit = payable && d.choice !== next.id && !open.some(c => c.order === 'Build' && c.target?.item === next.order.fields.item) && Number.isInteger(obs?.bell)
        ? [{ order: 'Build', target: { item: next.order.fields.item }, dueTurn: obs.bell + COMMIT_LIMITS.dueTurns }] : [];
      return { choice: d.choice, why: d.why, commit };
    } };
}
