#!/usr/bin/env node
// READ-ONLY MCP observation server for ONE local-play TEST world (⑤ option B: external AI residents observe over MCP,
// owner decision 2026-11-18). The same server, OAuth test authorization server and read tools as bin/wylls-mcp.mjs,
// built read-only: only `wylls.read` is granted, no write tool is listed or dispatched (no send_caravan, no
// prepare_caravan), no capability is ever asked of a relay, and nothing goes anywhere but reads of the world's public
// proxy (GETs; with WYLLS_MCP_PAGE_ORIGIN also the page's read-only account read, below). A link is the resident's own: its wallet signs the link statement, and agentId = owner.
//
//   WYLLS_MCP_TEST_AS=1 WYLLS_MCP_PORT=41440 \
//   WYLLS_MCP_HERALD=http://localhost:<world proxy port> WYLLS_MCP_RELAY=http://localhost:<world proxy port>/gw \
//   node bin/wylls-mcp-local-play.mjs
//
// WYLLS_MCP_PAGE_ORIGIN=http://localhost:<launcher port> (optional, ws13-territory): adds get_territory_status — the
// owner's own land as that player sees it. Its one extra read is the page's read-only account read on the world's relay
// (POST /gw/f/local-play/act/context, schema frontier-local-play-act-wide-read-v1: nothing signed, nothing sent).
// WYLLS_MCP_WORLD_GOALS=1 (optional, civbench-impl; needs WYLLS_MCP_PAGE_ORIGIN): get_village_status carries the world's
// goals as the owner's page shows them (worldGoals + warnings), and get_world_goals answers them alone. WYLLS_MCP_GOALS_URL
// (optional): the judge's URL under the WORLD's proxy port (the launcher does not mount it under an external's proxy port). WYLLS_MCP_NARRATE=1
// (optional): get_village_status also carries `narration`, ≤ 12 English lines made from the same JSON.
// WYLLS_MCP_COOP_PUBLIC_BOARD=1 + WYLLS_MCP_COOP_BOARD=http://localhost:<launcher port>/coop-world/<world proxy port> +
// WYLLS_MCP_COOP_CLUSTER=localnet (optional, Q-MCP2-9): adds get_cooperation_status — the world's co-op board (workstream
// 01) read for the connected owner: public GETs of the launcher's mount of that board, nothing written or sent.
// The tools: get_connection, get_village_status, check_resource_shortfall, get_relations, and the optional ones above
// (no operation tools: this server never sends — Q-MCP2-5).
// WYLLS_MCP_HERALD and WYLLS_MCP_RELAY must be loopback (a local TEST world). The settings of bin/wylls-mcp.mjs that
// would write (WYLLS_MCP_WS04_*, WYLLS_MCP_ALLOW_GLOBAL_ROTATE) are refused here. The store is in memory unless
// WYLLS_MCP_STORE (+ WYLLS_MCP_SEAL_KEY) is set.
import { JsonStore } from '../src/store.mjs';
import { Sealer } from '../src/seal.mjs';
import { Auth } from '../src/auth.mjs';
import { createWyllsMcp } from '../src/server.mjs';
import { createHandler, listen } from '../src/http.mjs';
import { LocalPlayGame } from '../src/local-play-game.mjs';
import { residentConnectLine } from './resident-connect-line.mjs';
import { localPlaySettings } from './local-play-settings.mjs';
import { createCoopReadAdapter } from '../src/coop-read-adapter.mjs';

const env = process.env;
const settings = localPlaySettings(env);
if (settings.error) { console.error(settings.error); process.exit(2); }
const { port, host, issuer, resource, allowedHosts } = settings;
const log = m => process.stderr.write(`[wylls-mcp local-play read-only] ${m}\n`);
const store = new JsonStore(env.WYLLS_MCP_STORE ?? null);
const game = new LocalPlayGame({ relay: settings.relay, herald: settings.herald, pageOrigin: settings.pageOrigin, worldGoals: settings.worldGoals === true, ...(settings.goalsUrl ? { goalsUrl: settings.goalsUrl } : {}), narrate: settings.narrate === true });
const auth = new Auth({ issuer, resource, store, sealer: new Sealer(env.WYLLS_MCP_SEAL_KEY ?? null), game, log, redirectProfiles: ['loopback'], readOnly: true });
// (Q-MCP2-9) the co-op board read, only when configured: public GETs of the launcher's mount of the world's board
let coopRead = null;
if (settings.coopRead) {
  try { coopRead = { adapter: createCoopReadAdapter({ publicViewConfirmed: true, baseUrl: settings.coopRead.baseUrl, fetch: (...a) => globalThis.fetch(...a) }), cluster: settings.coopRead.cluster }; }
  catch { console.error('WYLLS_MCP_COOP_BOARD: the cooperation board read could not be set up with this base'); process.exit(2); }
}
const mcp = createWyllsMcp({ auth, game, store, log, readOnly: true, coopRead });
await listen(createHandler({ auth, mcp, log, allowedHosts }), { port, host });
log(`listening on http://${host}:${port}/mcp (issuer ${issuer}); world ${settings.herald}; tools: ${mcp.tools.join(', ')}`);
log(residentConnectLine(resource));
