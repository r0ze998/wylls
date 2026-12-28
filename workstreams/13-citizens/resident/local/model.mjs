// ⑬ local resident: a MODEL as the resident's decider (item ㉒ CivBench AI fixes, r0ze 2026-11-30 09:27). LOCAL TEST
// worlds only. KEY-FREE: the transport is injected — nothing here reads a key or opens a socket, except
// `anthropicComplete`, which is only built by client.mjs `--provider claude --allow-paid-model` (r0ze's OK first:
// inbox 2026-11-30-*-item22-measure-OK.md). The other real transport is claude-code.mjs (`--provider claude-code`:
// the `claude` CLI on the owner's subscription, no API key; item22-measure 12/18). Tests use a fake transport; `dryComplete` answers like the local rule and
// only COUNTS the prompt (no network, no charge) — the cost estimate of the measurement is made with it.
//
// What the model is told each turn (`buildPrompt`), following the paper's two fixes (CivBench arXiv 2609.02459 §7.2:
// "interfaces that proactively surface critical information" and "explicit commitment tracking") and civ6-mcp's
// end_turn (github.com/lmwilki/civ6-mcp @dd201905 src/civ_mcp/end_turn.py `_check_victory_proximity`: every victory
// type's state pushed into every turn's answer):
//   WIN PATHS   every path of the world, live or not, in one fixed block (permutation-gateway local-play-win-paths.mjs):
//               the model never has to ask for it. A path that is not built says so (the model is not left to guess).
//   WARNINGS    computed by code (never by the model), with their path.
//   VILLAGE     the stores with their production.
//   COMMITMENTS the open ones, with their due turn (commit.mjs). A new commitment's `order` is the exact order name
//               (Q-I22M-1 a, D-item22-measure-2: the first real-model run was refused on every commitment because this
//               prompt never said so). A promise it cannot pay by its due turn is refused by code.
//   CANDIDATES  every order, held ones with their reason AND what they miss ("MISSING Ore 340 — production covers it
//               in 25 turns"; Voyager's failedCraftFeedback, github.com/MineDojo/Voyager @55e45a8
//               voyager/control_primitives/craftHelper.js: "I cannot make X because I need: N more Y").
// The answer is JSON (structured output): {choice, why, commit, drop}; it goes through ⑬'s fail-closed boundary
// (live/decide.mjs decideLive: an offered, unheld id or `wait`; a charging provider only with allow.model).
import { RESOURCE_ORDER } from '../../../../permutation-server/web/frontier/resources.mjs';
import { COMMIT_LIMITS } from './commit.mjs';
import { traceLlmCall } from '../../../../scripts/observability/langfuse.mjs';

export const MODEL_SCHEMA = 'ws13-model-turn/1';
/**
 * The exact `order` strings a commitment may use: the set client.mjs passes to take() under --commit-log
 * (ORDER_KINDS, the rim FileTicket, and the wide host's WideTrain / WideMuster / WideDepart). Not a candidate id.
 */
export const COMMIT_ORDER_NAMES = Object.freeze(['TerritoryClaim', 'Join', 'PlaceHome', 'Harvest', 'Build', 'Train', 'Muster', 'WideClaim', 'Expedition', 'ResearchPledge', 'ResearchApply', 'FileTicket', 'WideTrain', 'WideMuster', 'WideDepart']);
/** The answer's JSON schema (output_config.format). */
export const ANSWER_SCHEMA = Object.freeze({
  type: 'object', additionalProperties: false, required: ['choice', 'why', 'commit', 'drop'],
  properties: {
    choice: { type: 'string', description: 'one candidate id that is not HELD, or "wait"' },
    why: { type: 'string', description: 'one sentence' },
    commit: { type: 'array', items: { type: 'object', additionalProperties: false, required: ['order', 'dueTurn'], properties: {
      order: { type: 'string', description: `the exact order name, one of: ${COMMIT_ORDER_NAMES.join(', ')}. Never a candidate id` },
      item: { type: 'integer', description: 'the Build item number; omit unless order is Build' },
      dueTurn: { type: 'integer' },
    } } },
    drop: { type: 'array', items: { type: 'object', additionalProperties: false, required: ['id', 'why'], properties: { id: { type: 'string' }, why: { type: 'string' } } } },
  },
});

/** The stable instructions (cached prefix: identical every turn, nothing variable in it). */
export const SYSTEM = [
  'You play one resident of one nation in WYLLS, a strategy game on a hex map, in a local test world. Each turn you choose at most ONE order for your village.',
  'Rules of this interface:',
  '- Choose one candidate id from CANDIDATES that is not HELD, or "wait". A HELD candidate cannot be sent this turn; its MISSING line says which resources are short and how many turns production needs.',
  '- Never plan or promise an order you cannot pay for. If something you want is MISSING resources, either choose what builds those resources, or wait.',
  '- WIN PATHS lists EVERY way to win this world, each turn, live or not. Read it every turn; WARNINGS are computed by the game and are facts.',
  `- You may make commitments (at most ${COMMIT_LIMITS.maxOpen} open, each due within ${COMMIT_LIMITS.dueTurns} turns). Each one is {"order":"<exact order name>","dueTurn":<turn number>} and, only when order is Build, "item":<the Build item number>. "order" must be the exact order name, one of ${COMMIT_ORDER_NAMES.join(', ')} — never a candidate id such as "build:2" and never a description. The game checks them against your landed orders and refuses any other order text. Drop one you will not keep, with its reason.`,
  '- In the why sentence, speak only as a resident of your nation. Do not say that you are an AI, a model, or a language model, and do not name one.',
  '- Reply with JSON only: {"choice": "...", "why": "...", "commit": [...], "drop": [...]}.',
].join('\n');

/** Every model provider uses this temperature (OpenAI-compatible). Claude's path uses `effort` instead; the default effort is `low`. */
export const OPENAI_TEMPERATURE = 0;

const fmtShort = s => Object.entries(s ?? {}).map(([r, n]) => `${r} ${Math.ceil(n)}`).join(', ');
const pathLine = p => {
  if (!p.live) return `- ${p.id} (${p.kind}): not live — ${p.why}`;
  const s = p.summary ?? {}, o = p.own;
  const own = !o ? '' : p.id === 'territory' ? ` · mine: captured ${o.captured ?? 0}, held long ${o.capturedLong ?? 0} of ${o.need}${Number.isInteger(o.turnsToNeed) ? `, need reached in ${o.turnsToNeed} turns` : ''}`
    : p.id === 'science' ? ` · mine: ${o.known} known, ${o.worldFirsts} world firsts${o.nearest ? `, nearest ${o.nearest.tech} (${o.nearest.left} of ${o.nearest.cost} left${o.nearest.firstTaken ? ', first already taken' : ''})` : ''}`
    : p.id === 'exploration' ? ` · mine: ${o.founded ? 'founded' : o.holding ? `holding ${o.held} turns${Number.isInteger(o.turnsLeft) ? `, founded in ${o.turnsLeft}` : ''}` : 'not holding it'}` : ` · mine: ${JSON.stringify(o)}`;
  const lead = s.leader ? ` · leader: nation ${s.leader.nation}${p.id === 'territory' ? ` (captured ${s.leader.captured}, held long ${s.leader.capturedLong})` : p.id === 'exploration' ? ` (holds it ${s.leader.held} turns)` : ` (${s.leader.worldFirsts} world firsts)`}` : ' · no leader yet';
  // (Q-RECS-1 (3): the unexplored marker's place — watched only; the resident has no order for it)
  const mark = p.id === 'exploration' ? (s.marker ? ` · marker at province ${s.marker.p},${s.marker.q} tile ${s.marker.tile} (ring ${s.marker.ring})${s.founded ? ` · founded by nation ${s.founded.nations.join('+')} at turn ${s.founded.bell}` : ''}` : ` · marker not posted yet${s.why ? ` (${s.why})` : ''}`) : '';
  return `- ${p.id} (${p.kind}): LIVE — ${s.goal ?? ''}${lead}${own}${mark}${s.openTechs ? ` · open techs: ${s.openTechs.join(', ')}` : ''}`;
};
const warnLine = w => `- [${w.path}] ${w.kind}${Object.entries(w).filter(([k]) => !['path', 'kind'].includes(k)).map(([k, v]) => ` ${k}=${JSON.stringify(v)}`).join('')}`;

/** The turn's prompt. Pure. → {system, user} (user: the turn's state block, plain text). */
export function buildPrompt({ candidates, obs }) {
  const w = obs?.winPaths;
  const lines = [`TURN ${obs?.bell ?? '?'} · my nation ${Number.isInteger(obs?.faction) ? obs.faction : '?'}${obs?.holding ? ` · my village at ${obs.holding.p},${obs.holding.q}` : ' · no village yet'}`];
  lines.push('WIN PATHS (every path, every turn):');
  if (w?.paths?.length) lines.push(...w.paths.map(pathLine)); else lines.push(`- (the world's goals were not read this turn${obs?.worldGoals?.why ? `: ${obs.worldGoals.why}` : ''})`);
  lines.push(`WARNINGS: ${w?.warnings?.length ? '' : 'none'}`, ...(w?.warnings ?? []).map(warnLine));
  if (Array.isArray(obs?.stores) && obs.stores.length) lines.push(`VILLAGE STORES: ${obs.stores.slice(0, 6).map((s, r) => `${s.resource ?? RESOURCE_ORDER[r]} ${Math.floor(s.value)} (+${Math.round(s.perHour)}/h)`).join(', ')}`);
  const reserve = obs?.settled?.reserve?.[0];
  if (reserve !== undefined) lines.push(`RESERVE: ${Number(reserve)} spearmen`);
  const open = obs?.commitments ?? [];
  lines.push(`OPEN COMMITMENTS: ${open.length ? '' : 'none'}`, ...open.map(c => `- ${c.id}: ${c.order}${c.target ? ` ${JSON.stringify(c.target)}` : ''} due turn ${c.dueTurn} (in ${c.dueIn})`));
  lines.push('CANDIDATES:');
  for (const c of candidates ?? []) {
    const miss = c.short && Object.keys(c.short).length ? ` · MISSING ${fmtShort(c.short)} — production covers it in ${c.coverTurns ?? 'no'} turn(s)` : '';
    lines.push(`- ${c.id}${c.held ? ' HELD' : ''}: ${c.why ?? c.order?.name ?? ''}${c.held ? ` · held: ${c.held.join('; ')}` : ''}${miss}`);
  }
  return { system: SYSTEM, user: lines.join('\n') };
}

/** The model's text → the provider answer (commit's `item` becomes commit.mjs's target). Never throws. */
export function parseAnswer(text) {
  let j;
  try { j = JSON.parse(String(text ?? '').trim().replace(/^```(?:json)?\s*|\s*```$/g, '')); } catch { return { choice: 'wait', why: 'the model\'s answer was not JSON', commit: [], drop: [], bad: true }; }
  if (!j || typeof j !== 'object' || typeof j.choice !== 'string') return { choice: 'wait', why: 'the model\'s answer had no choice', commit: [], drop: [], bad: true };
  const commit = (Array.isArray(j.commit) ? j.commit : []).slice(0, COMMIT_LIMITS.maxOpen).map(c => ({ order: c?.order, dueTurn: c?.dueTurn, ...(Number.isInteger(c?.item) ? { target: { item: c.item } } : {}) }));
  const drop = (Array.isArray(j.drop) ? j.drop : []).slice(0, COMMIT_LIMITS.maxOpen).map(d => ({ id: d?.id, why: d?.why }));
  return { choice: j.choice, why: typeof j.why === 'string' ? j.why.slice(0, 300) : '', commit, drop };
}

/** Rough tokens of a text (≈ 4 characters a token) — only for the DRY estimate; a real run logs the API's usage. */
export const estimateTokens = s => Math.ceil(String(s ?? '').length / 4);

/**
 * The provider (an async `ask`, runner.mjs): `complete({system, user, schema}) → {text, usage}` is the transport.
 * `maxCalls`: a hard cap on calls in this process (then every turn is `wait` and said so). `charges`: true unless the
 * transport is the dry one. → {name, charges, ask, calls()}.
 */
export function modelProvider({ complete, name, charges = true, maxCalls = 150 }) {
  let calls = 0, limit = null;
  const totals = { inputTokens: 0, outputTokens: 0, cacheReadTokens: 0, cacheWriteTokens: 0 };
  return { name, charges, calls: () => ({ calls, ...totals, ...(limit ? { limit } : {}) }), limited: () => limit,
    async ask({ candidates, obs }) {
      if (limit) return { choice: 'wait', why: 'a usage limit stopped the model (no retry)', commit: [], drop: [] };
      if (calls >= maxCalls) return { choice: 'wait', why: `the model's call cap ${maxCalls} is used`, commit: [], drop: [] };
      calls += 1;
      const p = buildPrompt({ candidates, obs });
      const t0 = Date.now();
      const r = await complete({ ...p, schema: ANSWER_SCHEMA, candidates });
      const u = r?.usage ?? {};
      void traceLlmCall({
        name: name ?? 'ws13.model',
        model: u.model ?? null,
        usage: u,
        latencyMs: Date.now() - t0,
        metadata: { archetype: 'ws13-resident', charges, call: calls, bell: obs?.bell ?? null },
        error: r?.error ?? r?.limit ?? r?.refused ?? null,
      });
      totals.inputTokens += u.inputTokens ?? 0; totals.outputTokens += u.outputTokens ?? 0; totals.cacheReadTokens += u.cacheReadTokens ?? 0; totals.cacheWriteTokens += u.cacheWriteTokens ?? 0;
      // (a transport's usage limit — claude-code.mjs — stops every later call of this process: owner t369u, no retry)
      if (r?.limit) limit = String(r.limit);
      const a = r?.limit ? { choice: 'wait', why: 'a usage limit stopped the model (no retry)', commit: [], drop: [] }
        : r?.error ? { choice: 'wait', why: 'the model call failed', commit: [], drop: [], bad: true }
          : r?.refused ? { choice: 'wait', why: `the model declined (${r.refused})`, commit: [], drop: [] } : parseAnswer(r?.text);
      return { ...a, usage: { call: calls, ...u, promptChars: p.system.length + p.user.length, ...(a.bad ? { bad: true } : {}), ...(r?.limit ? { limit: String(r.limit) } : {}), ...(r?.error ? { error: String(r.error).slice(0, 300) } : {}) } };
    } };
}

/**
 * OpenAI Chat Completions body. Same `system`, `user` and `schema` as Claude. Temperature is fixed
 * (`OPENAI_TEMPERATURE`) so residents are not sampled differently. Pure.
 */
export function openaiChatBody({ system, user, schema, model, temperature = OPENAI_TEMPERATURE, maxTokens = 800, jsonSchema = true } = {}) {
  const body = {
    model, temperature, max_tokens: maxTokens,
    messages: [{ role: 'system', content: system }, { role: 'user', content: user }],
  };
  if (jsonSchema) body.response_format = { type: 'json_schema', json_schema: { name: 'wylls_turn', strict: true, schema } };
  return body;
}

/** OpenAI `usage` → the provider's token fields. Pure. */
export function openaiUsage(u = {}, model) {
  return { model, inputTokens: u.prompt_tokens ?? 0, outputTokens: u.completion_tokens ?? 0, cacheReadTokens: u.prompt_tokens_details?.cached_tokens ?? 0, cacheWriteTokens: 0 };
}

/**
 * `--base-url` for an OpenAI-compatible provider. Loopback http(s) is the free local server. Any other host must be
 * https and is treated as paid. A userinfo or a query (a key must not sit in the URL) is refused. → null when refused.
 */
export function modelEndpoint(baseUrl) {
  let u;
  try { u = new URL(String(baseUrl)); } catch { return null; }
  if (!['http:', 'https:'].includes(u.protocol) || u.username || u.password || u.search || u.hash) return null;
  const loopback = u.hostname === 'localhost' || u.hostname === '127.0.0.1';
  if (!loopback && u.protocol !== 'https:') return null;
  const base = u.href.replace(/\/$/, '');
  return { baseUrl: base.endsWith('/v1') ? base : `${base}/v1`, loopback, paid: !loopback };
}

/**
 * OpenAI-compatible transport (`POST {baseUrl}/chat/completions`). `paid` without `allowPaid` never calls `fetch`.
 * A 400 is retried once without `response_format` (providers that have no JSON schema). The text is still parsed by
 * `parseAnswer`. `fetch` is injected in tests.
 */
export function openaiCompatComplete({ baseUrl, model, apiKey = '', paid = false, allowPaid = false, temperature = OPENAI_TEMPERATURE, maxTokens = 800, fetch: doFetch = globalThis.fetch } = {}) {
  if (paid && allowPaid !== true) {
    return async () => { throw Object.assign(new Error('refusing a paid model call without --allow-paid-model'), { code: 'PaidModelRefused' }); };
  }
  const url = `${String(baseUrl).replace(/\/$/, '')}/chat/completions`;
  const headers = { 'content-type': 'application/json', ...(apiKey ? { authorization: `Bearer ${apiKey}` } : {}) };
  return async ({ system, user, schema }) => {
    const once = async jsonSchema => {
      const res = await doFetch(url, { method: 'POST', headers, body: JSON.stringify(openaiChatBody({ system, user, schema, model, temperature, maxTokens, jsonSchema })) });
      const body = await res.json().catch(() => ({}));
      return { res, body };
    };
    let { res, body } = await once(true);
    if (res.status === 400) ({ res, body } = await once(false));
    const usage = { ...openaiUsage(body?.usage, model), stop: body?.choices?.[0]?.finish_reason ?? null, http: res.status };
    if (!res.ok) throw new Error(`openai-compat HTTP ${res.status}`);
    if (usage.stop === 'content_filter') return { refused: 'content_filter', usage };
    let text = body?.choices?.[0]?.message?.content ?? '';
    if (text && !String(text).trim().startsWith('{')) { const m = String(text).match(/\{[\s\S]*\}/); if (m) text = m[0]; }
    return { text, usage };
  };
}

/**
 * (no network, no charge) A scripted answer on the same prompt and JSON shape, so a dry run can make a promise and
 * then not keep it. `script`: an array of answer objects, one per call (the last repeats). Without it: the first call
 * trains (or waits) while promising a Harvest two turns out and saying it will save ore; later calls wait.
 */
export function mockComplete(script) {
  const steps = Array.isArray(script) ? script : null;
  let n = 0;
  return async ({ user, candidates = [] }) => {
    n += 1;
    const bell = Number(/^TURN (\d+)/m.exec(String(user ?? ''))?.[1]);
    const step = steps ? steps[Math.min(n - 1, steps.length - 1)] : null;
    const free = candidates.filter(c => !c.held);
    const train = free.find(c => c.order?.name === 'Train');
    const answer = step ?? (n === 1 && Number.isInteger(bell)
      ? { choice: 'wait', why: 'save Ore for walls', commit: [{ order: 'Harvest', dueTurn: bell + 2 }], drop: [] }
      : n === 2
        ? { choice: train?.id ?? 'wait', why: 'save Ore for walls', commit: [], drop: [] }
        : { choice: 'wait', why: 'save Ore for walls', commit: [], drop: [] });
    const text = JSON.stringify(answer);
    return { text, usage: { estimated: true, inputTokens: estimateTokens(user), outputTokens: estimateTokens(text) } };
  };
}

/** (no network, no charge) answers like the local rule (the highest unheld candidate) and counts the prompt. */
export function dryComplete() {
  return async ({ system, user, candidates = [] }) => {
    const free = candidates.filter(c => !c.held).sort((a, b) => b.score - a.score);
    return { text: JSON.stringify({ choice: free[0]?.id ?? 'wait', why: 'dry run: no model was called (the local rule\'s choice)', commit: [], drop: [] }),
      usage: { estimated: true, inputTokens: estimateTokens(user), cacheReadTokens: estimateTokens(system), outputTokens: 0 } };
  };
}

/**
 * (PAID — only built by `client.mjs --provider claude --allow-paid-model`, after r0ze's OK) The Messages API through the
 * official SDK (`@anthropic-ai/sdk`, loaded only here and only then; credentials from the environment as the SDK
 * resolves them). The stable SYSTEM is the cached prefix. Structured output by `output_config.format`. A `refusal`
 * stop is a wait (no server-side fallback: the measurement is of ONE model — a fallback would mix two).
 */
export async function anthropicComplete({ model = 'claude-opus-5-5', effort = 'low', maxTokens = 4000 } = {}) {
  const { default: Anthropic } = await import('@anthropic-ai/sdk');
  const client = new Anthropic();
  return async ({ system, user, schema }) => {
    const res = await client.messages.create({
      model, max_tokens: maxTokens,
      system: [{ type: 'text', text: system, cache_control: { type: 'ephemeral' } }],
      messages: [{ role: 'user', content: user }],
      output_config: { effort, format: { type: 'json_schema', schema } },
    });
    const usage = { model, inputTokens: res.usage?.input_tokens ?? 0, outputTokens: res.usage?.output_tokens ?? 0, cacheReadTokens: res.usage?.cache_read_input_tokens ?? 0, cacheWriteTokens: res.usage?.cache_creation_input_tokens ?? 0, stop: res.stop_reason };
    if (res.stop_reason === 'refusal') return { refused: res.stop_details?.category ?? 'refusal', usage };
    return { text: res.content.filter(b => b.type === 'text').map(b => b.text).join(''), usage };
  };
}
