// The agent wallet's MCP connection (docs/agent-wallet/DESIGN.md §11,
// docs/agent-wallet/MCP.md): an MCP server over stdio that lets an outside
// AI ask for actions for ONE agent, through the relay's POST /f/agent/action
// — the same AgentGateway checks as the browser and the operator's runner
// (mode, policy version, mode epoch, allowed actions, the one village, the
// budget, the chain's delegation, the relay's shape rules). There is no MCP
// balance, no MCP payment path and no MCP-only permission: this file holds
// nothing but the agent's capability token, which can only ask for actions
// inside the owner's policy. It cannot create, fund, re-scope, stop, drain or
// rotate the agent (those are owner commands signed by the owner's wallet),
// and it never sees a private key.
//
// Local test assets only. This file starts nothing by itself and connects to
// no outside service: an MCP client (an AI app) runs it as a subprocess with
//
//   WYLLS_AGENT_RELAY=http://127.0.0.1:41630   (the relay; /gw on the herald also works)
//   WYLLS_AGENT_ID=<agent id>
//   WYLLS_AGENT_CAPABILITY=<the token shown once on the owner's page>   (env, not argv: not in `ps`)
//   WYLLS_AGENT_HERALD=http://127.0.0.1:41640  (optional: the public world reads)
//   node permutation-gateway/mcp/agent-mcp.mjs
//
// Transport: newline-delimited JSON-RPC 2.0 on stdin/stdout (the MCP stdio
// transport); logs go to stderr only.
import { serveStdio } from './stdio.mjs';
import { pathToFileURL } from 'node:url';
import { traceMcpTurn } from '../../scripts/observability/langfuse.mjs';

export const PROTOCOL_VERSION = '2025-06-18';
export const SERVER_INFO = Object.freeze({ name: 'wylls-agent-wallet', version: '1.0.0' });

/** Retry keys the caller chooses: a retry of one decision reuses it, a new decision takes a new one. */
const REQUEST_ID = /^[A-Za-z0-9._:-]{8,100}$/;

/** The tools, as tools/list answers them. Owner commands are deliberately absent. */
export const TOOLS = Object.freeze([
  {
    name: 'agent_view',
    description: 'The agent\'s public view: mode (manual = stopped by the owner), policyVersion and modeEpoch to decide under, allowed actions, budget, balances (available / reserved / spent by category), the village, recent history and who drives it now. Read this before deciding.',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
  },
  {
    name: 'agent_terms',
    description: 'The relay\'s terms: the per-call inference price, the game price table (empty: game actions stay free or resource-paid), who pays network fees. Test assets only.',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
  },
  {
    name: 'agent_whoami',
    description: 'Read only: whether this server\'s capability is the agent\'s current one, for which agent and owner, and what the policy allows now. Records nothing.',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
  },
  {
    name: 'agent_act',
    description: 'Ask for one game action for the agent\'s own village. The relay checks it like any other caller (mode, policy version, mode epoch, allowed action, village, budget, on-chain delegation, game rules). Pass the policyVersion and modeEpoch you read with agent_view: a stop or a policy change since then refuses the request. requestId is your retry key: reuse it to retry the same decision (it is never sent twice), use a new one for a new decision.',
    inputSchema: {
      type: 'object', additionalProperties: false, required: ['requestId', 'policyVersion', 'modeEpoch', 'action'],
      properties: {
        requestId: { type: 'string', pattern: REQUEST_ID.source },
        policyVersion: { type: 'integer', minimum: 1 },
        modeEpoch: { type: 'integer', minimum: 0 },
        reason: { type: 'string', maxLength: 200 },
        action: {
          type: 'object', additionalProperties: false, required: ['name'],
          properties: { name: { type: 'string', maxLength: 32 }, fields: { type: 'object' } },
        },
      },
    },
  },
  {
    name: 'world_read',
    description: 'A public world record from the herald (what every player can read): "season", or "province" with p and q.',
    inputSchema: {
      type: 'object', additionalProperties: false, required: ['what'],
      properties: { what: { type: 'string', enum: ['season', 'province'] }, p: { type: 'integer' }, q: { type: 'integer' } },
    },
  },
]);

const text = obj => [{ type: 'text', text: JSON.stringify(obj) }];
const ok = obj => ({ content: text(obj), structuredContent: obj, isError: false });
const fail = (code, message, extra = {}) => { const e = { ok: false, error: { code, message, ...extra } }; return { content: text(e), structuredContent: e, isError: true }; };

/**
 * The server's logic, transport-free (tests drive it directly).
 * @param {object} o
 * @param {string} o.relay       the relay's base URL
 * @param {string} o.agentId     the one agent this server acts for (a caller cannot name another)
 * @param {string} o.capability  the agent's capability token (kept here; never returned, never logged)
 * @param {string} [o.herald]    the herald's base URL for world_read
 * @param {Function} [o.fetch]
 * @param {object} [o.fairPlay]  (ai-marketplace-p1, optional; off by default) the arena's caps for an agent that plays as an
 *   AI General: `{actionTimeoutMs, actsPerDay, now?}` — agent_act must come within actionTimeoutMs of the last agent_view
 *   (the observation the decision was made on: Halite-style per-action timeout), and at most actsPerDay agent_act
 *   requests reach the relay per UTC day (a person's allowance). Refused here before the relay is asked; nothing sent.
 * @param {number} [o.timeoutMs]  the longest one request may take, its whole body included (30 s, as the public play client)
 */
export function createAgentMcp({ relay, agentId, capability, herald = null, fetch: f = globalThis.fetch, log = () => {}, source = 'mcp', fairPlay = null, timeoutMs = 30_000 }) {
  if (!relay || !agentId || !capability) throw new Error('relay, agentId and capability are required');
  if (!(Number.isInteger(timeoutMs) && timeoutMs > 0)) throw new Error('timeoutMs must be a number of milliseconds');
  // Who acts through this server, as the relay records it: 'mcp' (a person's MCP client, the default) or 'ai' (an
  // operator-run autopilot). Two clients on one agent stay apart in its history and their idempotency keys never meet.
  if (source !== 'mcp' && source !== 'ai') throw new Error('source must be mcp or ai');
  if (fairPlay !== null && !(Number.isInteger(fairPlay?.actionTimeoutMs) && fairPlay.actionTimeoutMs > 0 && Number.isInteger(fairPlay.actsPerDay) && fairPlay.actsPerDay >= 0)) throw new Error('fairPlay: actionTimeoutMs and actsPerDay');
  const clock = fairPlay?.now ?? Date.now;
  let viewedAt = null, actDay = null, actsToday = 0;
  const base = String(relay).replace(/\/+$/, '');
  const scrub = s => String(s ?? '').split(capability).join('[capability]');

  async function http(method, url, body) {
    // One deadline for the answer and its whole body: a server that takes the connection and says no more (or stops in the
    // middle) held the tool, and the AI that waits for it, for good.
    const ac = new AbortController();
    let clock = null, late = false;
    const over = new Promise((_, no) => { clock = setTimeout(() => { late = true; no(new Error(`no whole answer within ${timeoutMs} ms`)); ac.abort(); }, timeoutMs); });
    try {
      const res = await Promise.race([f(url, { method, headers: body ? { 'content-type': 'application/json' } : {}, body: body ? JSON.stringify(body) : undefined, signal: ac.signal }), over]);
      let json = null;
      try { json = await Promise.race([res.json(), over]); } catch (e) { if (late) throw e; json = null; }
      return { status: res.status, json };
    } catch (e) {
      // The relay was not reached, or did not answer in time: a retry with the same requestId is safe.
      return { transport: true, error: { code: 'RelayUnreachable', message: scrub(e?.message ?? e), retrySameRequestId: true } };
    } finally { clearTimeout(clock); }
  }
  // A 200 whose body is no JSON object (a proxy's HTML page, an empty body, `null`) tells nothing: an error for every tool.
  // Passed on as it was, the caller's AI read a successful "null" as the agent's view or the world's record.
  const unread = r => r.json === null || typeof r.json !== 'object' || Array.isArray(r.json);
  const notJson = (code, who, extra) => fail(code, `the ${who} answered HTTP 200 without a JSON object`, extra);

  async function view() {
    const r = await http('GET', `${base}/f/agent?id=${encodeURIComponent(agentId)}`);
    if (r.transport) return fail(r.error.code, r.error.message, { retrySameRequestId: true });
    if (r.status !== 200) return fail(r.json?.code ?? 'RelayError', scrub(r.json?.error ?? `HTTP ${r.status}`));
    if (unread(r)) return notJson('RelayError', 'relay');
    viewedAt = clock();
    return ok(r.json);
  }

  async function act(args) {
    if (!args || typeof args !== 'object') return fail('BadRequest', 'arguments are required');
    if (typeof args.requestId !== 'string' || !REQUEST_ID.test(args.requestId)) return fail('BadRequest', 'requestId: 8–100 characters of A–Z a–z 0–9 . _ : -');
    if (!Number.isInteger(args.policyVersion) || args.policyVersion < 1) return fail('BadRequest', 'policyVersion (from agent_view) is required');
    if (!Number.isInteger(args.modeEpoch) || args.modeEpoch < 0) return fail('BadRequest', 'modeEpoch (from agent_view) is required');
    if (!args.action || typeof args.action.name !== 'string') return fail('BadRequest', 'action.name is required');
    if (fairPlay) {
      const t = clock(), d = Math.floor(t / 86_400_000);
      if (viewedAt === null) return fail('ArenaViewFirst', 'read agent_view first: an action is decided on a fresh view');
      if (t - viewedAt > fairPlay.actionTimeoutMs) { viewedAt = null; return fail('ArenaActionTimeout', `an action is asked within ${fairPlay.actionTimeoutMs} ms of agent_view; read it again`); }
      if (d !== actDay) { actDay = d; actsToday = 0; }
      if (actsToday >= fairPlay.actsPerDay) return fail('ArenaDailyCap', `${fairPlay.actsPerDay} actions a day (UTC), the same as a person`, { retryAt: (d + 1) * 86_400_000 });
      actsToday++; viewedAt = null;
    }
    // The village is the agent's (the gateway refuses any other); read it rather than trust the caller with it.
    const v = await http('GET', `${base}/f/agent?id=${encodeURIComponent(agentId)}`);
    if (v.transport) return fail(v.error.code, v.error.message, { retrySameRequestId: true });
    if (v.status !== 200) return fail(v.json?.code ?? 'RelayError', scrub(v.json?.error ?? `HTTP ${v.status}`));
    if (unread(v)) return notJson('RelayError', 'relay', { retrySameRequestId: true });   // (nothing was sent)
    const request = {
      agentId, source,
      // Deterministic: the same requestId is the same idempotency key across retries and restarts of this server.
      idempotencyKey: `${source}:${args.requestId}`,
      policyVersion: args.policyVersion, modeEpoch: args.modeEpoch,
      ...(typeof args.reason === 'string' ? { reason: args.reason.slice(0, 200) } : {}),
      action: { name: args.action.name, holding: v.json.village, fields: args.action.fields ?? {} },
    };
    const r = await http('POST', `${base}/f/agent/action`, { capability, request });
    // From here on the action may have been taken: only the same requestId asks for its answer again without asking for a second
    // action. (A 4xx is the relay's own "no", said before anything is sent.)
    const again = { retrySameRequestId: true, hint: 'the action may have reached the relay: ask again with the same requestId' };
    if (r.transport) return fail(r.error.code, r.error.message, again);
    if (r.status !== 200) return fail(r.json?.code ?? 'RelayError', scrub(r.json?.error ?? `HTTP ${r.status}`), r.json?.code === 'IdempotencyConflict' ? { hint: 'this requestId was used for a different action: use a new requestId' } : r.status >= 400 && r.status < 500 ? {} : again);
    if (unread(r)) return notJson('RelayError', 'relay', again);
    const res = r.json;
    log(`agent_act ${args.action.name} → ${res.status}${res.error ? ` (${res.error.code})` : ''}`);
    // A refusal is a normal answer (status refused, nothing sent, nothing charged), reported as an error to the model.
    return res.ok ? ok(res) : { content: text(res), structuredContent: res, isError: true };
  }

  async function world(args) {
    if (!herald) return fail('NotConfigured', 'no herald URL was given to this server (WYLLS_AGENT_HERALD)');
    const h = String(herald).replace(/\/+$/, '');
    let path;
    if (args?.what === 'season') path = '/h/season';
    else if (args?.what === 'province' && Number.isInteger(args.p) && Number.isInteger(args.q)) path = `/h/province/${args.p},${args.q}/latest`;
    else return fail('BadRequest', 'what: "season", or "province" with integer p and q');
    const r = await http('GET', `${h}${path}`);
    if (r.transport) return fail(r.error.code, r.error.message);
    if (r.status !== 200) return fail('HeraldError', `HTTP ${r.status}`);
    if (unread(r)) return notJson('HeraldError', 'herald');
    return ok(r.json);
  }

  async function terms() {
    const r = await http('GET', `${base}/f/agent/terms`);
    if (r.transport) return fail(r.error.code, r.error.message);
    if (r.status !== 200) return fail(r.json?.code ?? 'RelayError', scrub(r.json?.error ?? `HTTP ${r.status}`));
    if (unread(r)) return notJson('RelayError', 'relay');
    return ok(r.json);
  }

  async function whoami() {
    const r = await http('POST', `${base}/f/agent/whoami`, { agentId, capability });
    if (r.transport) return fail(r.error.code, r.error.message);
    if (r.status !== 200) return fail(r.json?.code ?? 'RelayError', scrub(r.json?.error ?? `HTTP ${r.status}`));
    if (unread(r)) return notJson('RelayError', 'relay');
    return ok(r.json);
  }

  const tools = { agent_view: view, agent_terms: terms, agent_whoami: whoami, agent_act: act, world_read: world };

  /** One JSON-RPC message → the response object (or null for a notification). */
  async function handle(msg) {
    const reply = result => ({ jsonrpc: '2.0', id: msg.id, result });
    const error = (code, message) => ({ jsonrpc: '2.0', id: msg?.id ?? null, error: { code, message } });
    if (!msg || msg.jsonrpc !== '2.0' || typeof msg.method !== 'string') return error(-32600, 'invalid request');
    const notification = msg.id === undefined;
    switch (msg.method) {
      case 'initialize':
        return reply({ protocolVersion: typeof msg.params?.protocolVersion === 'string' ? msg.params.protocolVersion : PROTOCOL_VERSION, capabilities: { tools: { listChanged: false } }, serverInfo: SERVER_INFO,
          instructions: 'Acts for one Wylls agent within its owner\'s policy and prepaid test-USDC budget. Read agent_view first; pass its policyVersion and modeEpoch to agent_act; reuse a requestId only to retry the same decision.' });
      case 'notifications/initialized': case 'notifications/cancelled': return null;
      case 'ping': return reply({});
      case 'tools/list': return reply({ tools: TOOLS });
      case 'tools/call': {
        // (security-audit: own tool names only — `constructor`, `__proto__`, `toString` or a non-string are unknown tools,
        //  as dispatch.mjs already does for the ③ servers; a non-string name is never stringified)
        const name = msg.params?.name;
        const fn = typeof name === 'string' && Object.hasOwn(tools, name) ? tools[name] : null;
        if (!fn) return error(-32602, `unknown tool ${typeof name === 'string' ? name.slice(0, 40) : `(${typeof name})`}`);
        const t0 = Date.now();
        try {
          const result = await fn(msg.params?.arguments ?? {});
          void traceMcpTurn({ server: 'wylls-agent-wallet', tool: name, latencyMs: Date.now() - t0, metadata: { agentId }, ok: result?.isError !== true });
          return reply(result);
        } catch (e) {
          void traceMcpTurn({ server: 'wylls-agent-wallet', tool: name, latencyMs: Date.now() - t0, metadata: { agentId }, ok: false, error: 'InternalError' });
          return reply(fail('InternalError', scrub(e?.message ?? e)));
        }
      }
      default: return notification ? null : error(-32601, `method not found: ${msg.method.slice(0, 40)}`);
    }
  }

  return { handle, tools: Object.keys(tools), toJSON: () => ({ relay: base, agentId, herald, capability: '[held]' }) };
}

/** The stdio transport (mcp/stdio.mjs; re-exported here for this server's callers). */
export { serveStdio };

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const env = process.env;
  const server = createAgentMcp({ relay: env.WYLLS_AGENT_RELAY, agentId: env.WYLLS_AGENT_ID, capability: env.WYLLS_AGENT_CAPABILITY, herald: env.WYLLS_AGENT_HERALD ?? null, log: m => process.stderr.write(`[wylls-agent-mcp] ${m}\n`) });
  serveStdio(server);
}
