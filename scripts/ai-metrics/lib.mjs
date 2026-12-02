// CivBench-style AI-player metrics over an AI resident's own decision log (civbench-mcp-plan, 2026-11-29). PURE and
// KEY-FREE: it reads JSON lines it is handed and returns numbers. Nothing is started, signed, sent or fetched.
//
// What it measures, and where the idea comes from (github.com/lmwilki/civ6-mcp, read at dd20190):
//   monitoring   civ6-mcp scripts/analyze.py `cmd_sensorium`: per domain, how often the agent looked (calls per 100
//                turns), the longest gap between two looks, and "blind %" (turns with no look near them). Here a "look"
//                is a line of the resident's log that read a domain's state (a configurable set of `step` names and
//                MCP tool names). ONE CHANGE from civ6-mcp: civ6-mcp counts a turn as covered when a look happened
//                within ±5 turns (a look AFTER the turn covers it); here a turn is covered only by a look in the
//                `window` turns AT OR BEFORE it — a look you have not made yet does not tell you anything now.
//   follow-through  civ6-mcp `cmd_reflection_gap` / `score_coherence` (keyword in the free-text "planning" reflection,
//                a matching tool call within ±3/±5 turns; the paper reports it as RAG@10). Wylls' ⑬ resident does not
//                write free-text plans: with --plan its plans are explicit step lists in workstream ④'s plan store
//                (13-citizens/resident/local/runner.mjs logs `plan made` with its steps and `plan settled` per step).
//                So a COMMITMENT here is one step of a made plan, made at the plan's turn; it is EXECUTED within N
//                when its step landed at most N turns after the plan was made. Only steps the world allows within N
//                turns are counted (index < N: one action per turn, owner Q16-2), so a 12-step plan is not punished
//                for its 12th step at N = 10. Also counted: steps never landed because the plan was stopped/replaced.
//
// Log shapes read (code wins; seen in evidence/*/decisions.jsonl from 2026-11-21 to 11-26):
//   {"step":"decide"|"act"|"plan"|"quiet"|…, "bell":n?, …}   most lines carry the turn as `bell`; some do not
//   {"step":"plan","what":"made","plan":id,"steps":[…]}      no bell: its turn is the next line's bell
//   {"step":"plan","what":"settled","plan":id,"planStep":k,"outcome":"landed"|"refused"|…}
//   {"step":k (a NUMBER),"what":"settled","plan":id,"outcome":…}   the older executor line (ws04-in-resident, 11-21):
//                                                                 `step` holds the plan step, not the line kind
//   {"step":"plan","what":"stopped","plan":id,"why":…}
//   {"step":"mcp","tool":name,"round":r,"isError":b}          no bell: the last bell seen before it. ⑬'s client makes
//                                                               these reads every 10 rounds FOR ITS RECORD only; what it
//                                                               decides from is in the decide line's `seen` (own domain)
// A line without a bell takes the turn of the last line before it that had one (the made line: the next one's).

export const SCHEMA = 'wylls-ai-metrics/1';

/**
 * Domains a look can belong to: `steps` are log `step` names, `tools` MCP tool names. `win` is the victory-relevant
 * state (CivBench's get_victory_progress): the world goals' flag keeps, hold timers, rivals' progress. Today no Wylls
 * AI resident logs such a read (plan §2 P1 would add one: `goals` lines and the proposed `get_world_goals` tool).
 */
export const DOMAINS = Object.freeze({
  win: Object.freeze({ steps: ['goals', 'paths'], tools: ['get_world_goals', 'get_sieges', 'get_standings', 'get_season_final'] }),
  own: Object.freeze({ steps: ['decide', 'observe', 'village'], tools: ['get_village_status', 'check_resource_shortfall'] }),
  land: Object.freeze({ steps: ['territory', 'wide'], tools: ['get_territory_status'] }),
});

const isTurn = v => Number.isSafeInteger(v) && v >= 0;

/** Parse JSON lines; a line that is not a JSON object is counted, never guessed at. → {lines, bad} */
export function parseLines(text) {
  const lines = [];
  let bad = 0;
  for (const raw of String(text).split('\n')) {
    const s = raw.trim();
    if (!s) continue;
    try { const j = JSON.parse(s); if (j && typeof j === 'object' && !Array.isArray(j)) lines.push(j); else bad++; } catch { bad++; }
  }
  return { lines, bad };
}

/**
 * Each line with its turn: its own `bell`, else the last earlier one; a `plan made` line takes the NEXT bell (the
 * plan is made just before its first step is weighed in that turn). Lines before any bell have turn null.
 */
export function withTurns(lines) {
  const out = [];
  let last = null;
  for (const l of lines) { if (isTurn(l.bell)) last = l.bell; out.push({ line: l, turn: isTurn(l.bell) ? l.bell : last }); }
  let next = null;
  for (let i = out.length - 1; i >= 0; i--) {
    const l = out[i].line;
    if (isTurn(l.bell)) next = l.bell;
    if (l.step === 'plan' && l.what === 'made') out[i].turn = next ?? out[i].turn;
  }
  return out;
}

/** Which domain a line is a look at, or null. */
export function domainOf(line, domains = DOMAINS) {
  for (const [name, d] of Object.entries(domains)) {
    if (line.step === 'mcp' && typeof line.tool === 'string' && line.isError !== true && d.tools.includes(line.tool)) return name;
    if (typeof line.step === 'string' && line.step !== 'mcp' && d.steps.includes(line.step)) return name;
  }
  return null;
}

/**
 * Monitoring per domain over the turns the log spans. `window`: a turn is covered by a look at most `window` turns
 * before it (0 = the same turn). → {first, last, turns, domains: {name: {looks, lookTurns, per100, firstLook, maxGap, blindTurns, blindPct}}}
 */
export function monitoring(tagged, { domains = DOMAINS, window = 10 } = {}) {
  const turns = tagged.map(t => t.turn).filter(isTurn);
  if (!turns.length) return { first: null, last: null, turns: 0, domains: {} };
  const first = Math.min(...turns), last = Math.max(...turns), span = last - first + 1;
  const res = {};
  for (const name of Object.keys(domains)) {
    const at = [...new Set(tagged.filter(t => isTurn(t.turn) && domainOf(t.line, domains) === name).map(t => t.turn))].sort((a, b) => a - b);
    const looks = tagged.filter(t => domainOf(t.line, domains) === name).length;
    // the longest stretch without a look, from the log's first turn to its last (a domain never looked at: the whole span)
    const marks = [first - 1, ...at, last + 1];
    let maxGap = 0;
    for (let i = 1; i < marks.length; i++) maxGap = Math.max(maxGap, marks[i] - marks[i - 1] - 1);
    let blind = 0;
    for (let t = first, j = -1; t <= last; t++) {
      while (j + 1 < at.length && at[j + 1] <= t) j++;
      if (j < 0 || t - at[j] > window) blind++;
    }
    res[name] = { looks, lookTurns: at.length, per100: round1(100 * at.length / span), firstLook: at[0] ?? null, maxGap, blindTurns: blind, blindPct: round1(100 * blind / span) };
  }
  return { first, last, turns: span, window, domains: res };
}

/**
 * Plan follow-through. → {plans, stopped, commitments, censored, executedAtN, ragAtN, n, ever, refused, abandoned,
 *   firstSteps, firstStepAtN, lag: {p50, max}}
 *   commitments  steps with index < n of every made plan (doable within n turns at one action a turn), except
 *   censored     those not landed whose n turns run past the log's last turn (the log cannot say: not counted)
 *   ragAtN       executedAtN / commitments (null with none)
 *   ever         of those, landed at any time; refused: the chain/relay refused that step at least once;
 *   abandoned    not landed and its plan was stopped or replaced
 *   firstStepAtN plans (not censored) whose first step landed within n turns, of `firstSteps` such plans. A plan that
 *                is stopped and made again counts its steps again (as civbench counts a plan repeated in two
 *                reflections twice): firstStepAtN is the per-plan view that this does not inflate.
 * A step landed in a restart's reconcile takes the reconcile's turn (it may have landed earlier: a lag is an upper bound).
 */
export function followThrough(tagged, { n = 10 } = {}) {
  const known = tagged.map(t => t.turn).filter(isTurn);
  const lastTurn = known.length ? Math.max(...known) : null;
  const plans = new Map();
  for (const { line: l, turn } of tagged) {
    if (typeof l.plan !== 'string') continue;
    const kind = l.step === 'plan' ? l.what : (Number.isInteger(l.step) && l.what === 'settled' ? 'settled' : null);
    if (kind === 'made' && Array.isArray(l.steps)) { plans.set(l.plan, { made: turn, steps: l.steps.length, landed: new Map(), refused: new Set(), stopped: false }); continue; }
    const p = plans.get(l.plan);
    if (!p) continue;
    if (kind === 'stopped') p.stopped = true;
    if (kind === 'settled' || kind === 'reconciled') {
      const k = l.step === 'plan' ? l.planStep : l.step;
      if (!Number.isInteger(k)) continue;
      if (l.outcome === 'landed' && !p.landed.has(k)) p.landed.set(k, turn);
      else if (l.outcome === 'refused' || l.outcome === 'failed') p.refused.add(k);
    }
  }
  // a plan made later that names an earlier one as replaced: the earlier one is stopped too
  for (const { line: l } of tagged) if (l.step === 'plan' && l.what === 'made' && typeof l.replaces === 'string' && plans.has(l.replaces)) plans.get(l.replaces).stopped = true;
  let commitments = 0, censored = 0, executedAtN = 0, ever = 0, refused = 0, abandoned = 0, stopped = 0, firstSteps = 0, firstStepAtN = 0;
  const lags = [];
  const open = (p, at) => at === undefined && !p.stopped && (!isTurn(p.made) || lastTurn === null || p.made + n > lastTurn);
  for (const p of plans.values()) {
    if (p.stopped) stopped++;
    if (p.steps > 0 && !open(p, p.landed.get(0))) { firstSteps++; const a = p.landed.get(0); if (isTurn(a) && isTurn(p.made) && a - p.made <= n) firstStepAtN++; }
    for (let k = 0; k < Math.min(p.steps, n); k++) {
      const at = p.landed.get(k);
      if (open(p, at)) { censored++; continue; }
      commitments++;
      if (p.refused.has(k)) refused++;
      if (at === undefined) { if (p.stopped) abandoned++; continue; }
      ever++;
      if (isTurn(at) && isTurn(p.made)) { const lag = at - p.made; lags.push(lag); if (lag <= n) executedAtN++; }
    }
  }
  lags.sort((a, b) => a - b);
  return { n, plans: plans.size, stopped, commitments, censored, executedAtN, ragAtN: commitments ? round3(executedAtN / commitments) : null, ever, refused, abandoned,
    firstSteps, firstStepAtN, firstStepRate: firstSteps ? round3(firstStepAtN / firstSteps) : null,
    lag: { p50: lags.length ? lags[Math.floor((lags.length - 1) / 2)] : null, max: lags.length ? lags[lags.length - 1] : null } };
}

/**
 * (civbench-impl, 2026-11-29) A model resident's COMMITMENT LOG (⑬ `--commit-log`, resident/local/commit.mjs): the
 * `{"step":"commit","what":"made"|"kept"|"missed"|"dropped"|"refused", …}` lines. Executed within N = kept with
 * `lag` ≤ n, of the commitments CLOSED in the log (kept, missed, dropped); those still open at the log's end are not
 * counted (censored, as followThrough's). → {made, kept, keptWithinN, missed, dropped, refused, open, rate, lag: {p50, max}}
 * or null when the log has no commit line (a resident without the log).
 */
export function commitLog(tagged, { n = 10 } = {}) {
  const c = tagged.map(t => t.line).filter(l => l.step === 'commit');
  if (!c.length) return null;
  const by = w => c.filter(l => l.what === w);
  const kept = by('kept'), lags = kept.map(l => l.lag).filter(isTurn).sort((a, b) => a - b);
  const keptWithinN = lags.filter(x => x <= n).length, closed = kept.length + by('missed').length + by('dropped').length;
  // (Q-RES2-4 a: under `--plan` the plan's steps are the commitments — followThrough's RAG@N; the log says so once per world)
  return { n, ...(by('plan-steps').length ? { byPlan: true } : {}), made: by('made').length, kept: kept.length, keptWithinN, missed: by('missed').length, dropped: by('dropped').length, refused: by('refused').length,
    open: Math.max(0, by('made').length - closed), rate: closed ? round3(keptWithinN / closed) : null,
    lag: { p50: lags.length ? lags[Math.floor((lags.length - 1) / 2)] : null, max: lags.length ? lags[lags.length - 1] : null } };
}

/**
 * (item ㉒) A model resident's spend: ⑬'s `model` lines (one per call: inputTokens, outputTokens, cacheReadTokens,
 * cacheWriteTokens; `estimated` on a dry run), and the calls whose answer was not usable (`bad`). Priced here when
 * `prices` ($ per million tokens: {input, output, cacheRead, cacheWrite}) is given; null without model lines.
 */
export function modelUsage(tagged, { prices = null } = {}) {
  const m = tagged.map(t => t.line).filter(l => l.step === 'model' && Number.isSafeInteger(l.call));
  if (!m.length) return null;
  const sum = k => m.reduce((a, l) => a + (Number.isSafeInteger(l[k]) ? l[k] : 0), 0);
  const u = { calls: m.length, estimated: m.some(l => l.estimated === true), bad: m.filter(l => l.bad === true).length,
    inputTokens: sum('inputTokens'), outputTokens: sum('outputTokens'), cacheReadTokens: sum('cacheReadTokens'), cacheWriteTokens: sum('cacheWriteTokens') };
  if (prices) u.dollars = Math.round(1e4 * ((u.inputTokens * prices.input + u.outputTokens * prices.output + u.cacheReadTokens * (prices.cacheRead ?? prices.input) + u.cacheWriteTokens * (prices.cacheWrite ?? prices.input)) / 1e6)) / 1e4;
  return u;
}

/** (item ㉒) Plan steps left out as unaffordable (⑬ plan.mjs makePlan `left`), and plans not made for want of resources. */
export function leftOut(tagged) {
  // (D-item13-residents-local-6: a plan not made because its first step would stop it at once has no `left`: counted too)
  const p = tagged.map(t => t.line).filter(l => l.step === 'plan' && (Array.isArray(l.left) || l.what === 'not-made')).map(l => (Array.isArray(l.left) ? l : { ...l, left: [] }));
  if (!p.length) return null;
  const by = {};
  for (const l of p) for (const x of l.left) for (const r of Object.keys(x.missing ?? {})) by[r] = (by[r] ?? 0) + 1;
  return { plans: p.filter(l => l.what === 'made').length, notMade: p.filter(l => l.what === 'not-made').length, steps: p.reduce((a, l) => a + l.left.length, 0), missingBy: by };
}

/** Both (and the commitment log, the model's spend and the left-out steps when there are), for one log's text. */
export function analyse(text, { window = 10, n = 10, domains = DOMAINS, prices = null } = {}) {
  const { lines, bad } = parseLines(text);
  const tagged = withTurns(lines);
  const cl = commitLog(tagged, { n }), mu = modelUsage(tagged, { prices }), lo = leftOut(tagged);
  return { schema: SCHEMA, lines: lines.length, badLines: bad, monitoring: monitoring(tagged, { window, domains }), followThrough: followThrough(tagged, { n }), ...(cl ? { commitLog: cl } : {}), ...(mu ? { model: mu } : {}), ...(lo ? { leftOut: lo } : {}) };
}

/** Totals over several logs' analyses (sums; rates recomputed from the sums). */
export function total(results) {
  const f = results.map(r => r.followThrough);
  const sum = k => f.reduce((a, x) => a + x[k], 0);
  const commitments = sum('commitments'), executedAtN = sum('executedAtN');
  const turns = results.reduce((a, r) => a + r.monitoring.turns, 0);
  const dom = {};
  for (const r of results) for (const [name, d] of Object.entries(r.monitoring.domains)) {
    const t = (dom[name] ??= { lookTurns: 0, blindTurns: 0, maxGap: 0 });
    // blind turns: the exact per-log count, not rebuilt from the per-log percent rounded to 0.1 (Q-TG15-1)
    t.lookTurns += d.lookTurns; t.blindTurns += d.blindTurns; t.maxGap = Math.max(t.maxGap, d.maxGap);
  }
  for (const d of Object.values(dom)) { d.per100 = turns ? round1(100 * d.lookTurns / turns) : null; d.blindPct = turns ? round1(100 * d.blindTurns / turns) : null; delete d.blindTurns; }
  const firstSteps = sum('firstSteps'), firstStepAtN = sum('firstStepAtN');
  return { logs: results.length, turns, domains: dom, plans: sum('plans'), stopped: sum('stopped'), commitments, censored: sum('censored'), executedAtN, ragAtN: commitments ? round3(executedAtN / commitments) : null,
    ever: sum('ever'), refused: sum('refused'), abandoned: sum('abandoned'), firstSteps, firstStepAtN, firstStepRate: firstSteps ? round3(firstStepAtN / firstSteps) : null };
}

const round1 = x => Math.round(x * 10) / 10;
const round3 = x => Math.round(x * 1000) / 1000;
