// The read-only local-play MCP server's settings (bin/wylls-mcp-local-play.mjs), checked before anything is opened. Pure.
import { mcpSettings } from './mcp-settings.mjs';
import { coopReadSettings } from './coop-read-settings.mjs';

/** The read-only settings, or `{error}`: bin/wylls-mcp.mjs's own checks, then the local-play rules. Pure. */
export function localPlaySettings(env = {}) {
  if (env.WYLLS_MCP_TEST_AS !== '1') return { error: 'set WYLLS_MCP_TEST_AS=1: only the local test authorization server is implemented' };
  for (const k of ['WYLLS_MCP_WS04_ACTS', 'WYLLS_MCP_WS04_RUNEXEC', 'WYLLS_MCP_WS04_DB', 'WYLLS_MCP_ALLOW_GLOBAL_ROTATE', 'WYLLS_MCP_ALLOW_REMOTE_BIND']) if (env[k] !== undefined && env[k] !== '') return { error: `${k}: not taken by the read-only local-play server` };
  if (env.WYLLS_MCP_STORE && !env.WYLLS_MCP_SEAL_KEY) return { error: 'WYLLS_MCP_SEAL_KEY is required with a store file' };
  if (!env.WYLLS_MCP_HERALD || !env.WYLLS_MCP_RELAY) return { error: 'WYLLS_MCP_HERALD and WYLLS_MCP_RELAY: the local-play world proxy, and its /gw' };
  const s = mcpSettings(env);
  if (s.error) return s;
  const loop = u => { try { const x = new URL(u); return x.protocol === 'http:' && ['localhost', '127.0.0.1', '[::1]'].includes(x.hostname); } catch { return false; } };
  if (!loop(s.herald) || !loop(s.relay)) return { error: 'WYLLS_MCP_HERALD / WYLLS_MCP_RELAY: loopback http only (a local TEST world)' };
  if (!/\/gw$/.test(s.relay)) return { error: 'WYLLS_MCP_RELAY: the world proxy\'s /gw (e.g. http://localhost:41412/gw)' };
  // (ws13-territory) WYLLS_MCP_PAGE_ORIGIN: the launcher page's origin. With it get_territory_status is offered: its one
  // extra read is the page's own read-only account read on the world's relay, which the world proxy takes only from that origin.
  let pageOrigin = null;
  if (env.WYLLS_MCP_PAGE_ORIGIN !== undefined && env.WYLLS_MCP_PAGE_ORIGIN !== '') {
    let u = null; try { u = new URL(env.WYLLS_MCP_PAGE_ORIGIN); } catch { u = null; }
    if (!u || !loop(env.WYLLS_MCP_PAGE_ORIGIN) || u.origin !== env.WYLLS_MCP_PAGE_ORIGIN) return { error: 'WYLLS_MCP_PAGE_ORIGIN: the launcher page\'s loopback origin, nothing after the port (e.g. http://localhost:41920)' };
    pageOrigin = u.origin;
  }
  // (civbench-impl, off by default) WYLLS_MCP_WORLD_GOALS=1: the win-state digest in get_village_status + get_world_goals
  // (the judge is served on the launcher's origin, so it needs WYLLS_MCP_PAGE_ORIGIN). WYLLS_MCP_NARRATE=1: a short
  // English narration made from the same JSON (P5, owner Q-CB-8 a). Any other value is refused, never guessed.
  const onOff = k => (env[k] === undefined || env[k] === '' ? false : env[k] === '1' ? true : null);
  const worldGoals = onOff('WYLLS_MCP_WORLD_GOALS'), narrate = onOff('WYLLS_MCP_NARRATE');
  if (worldGoals === null) return { error: 'WYLLS_MCP_WORLD_GOALS: 1 or unset' };
  if (narrate === null) return { error: 'WYLLS_MCP_NARRATE: 1 or unset' };
  if (worldGoals && pageOrigin === null) return { error: 'WYLLS_MCP_WORLD_GOALS=1 needs WYLLS_MCP_PAGE_ORIGIN (the world\'s goals judge is on the launcher page\'s origin)' };
  // (WYLLS_MCP_GOALS_URL: the judge of the world, on the page origin, under the WORLD's own proxy port — the launcher serves
  //  it only there, not under an external resident's proxy that WYLLS_MCP_HERALD names; without it: under WYLLS_MCP_HERALD's port)
  let goalsUrl = null;
  if (env.WYLLS_MCP_GOALS_URL !== undefined && env.WYLLS_MCP_GOALS_URL !== '') {
    if (!worldGoals) return { error: 'WYLLS_MCP_GOALS_URL goes with WYLLS_MCP_WORLD_GOALS=1' };
    let u = null; try { u = new URL(env.WYLLS_MCP_GOALS_URL); } catch { u = null; }
    if (!u || u.origin !== pageOrigin || !/^\/goals-world\/\d{5}\/goals\/state$/.test(u.pathname) || u.search || u.hash) return { error: 'WYLLS_MCP_GOALS_URL: <WYLLS_MCP_PAGE_ORIGIN>/goals-world/<world proxy port>/goals/state' };
    goalsUrl = u.href;
  }
  // (Q-MCP2-9 (b), owner 2026-12-02; off by default) the co-op board's read, get_cooperation_status: the same three
  // settings as the owner server's (coop-read-settings.mjs: WYLLS_MCP_COOP_PUBLIC_BOARD=1, WYLLS_MCP_COOP_BOARD,
  // WYLLS_MCP_COOP_CLUSTER), and here the board must be a loopback http one of a localnet world — the launcher's mount of
  // the world's board, http://localhost:<launcher port>/coop-world/<the world's proxy port>. Unset: the tool is not listed.
  const coop = coopReadSettings(env);
  if (coop.error) return { error: coop.error };
  if (coop.enabled && (!loop(coop.baseUrl) || coop.cluster !== 'localnet')) return { error: 'WYLLS_MCP_COOP_BOARD / WYLLS_MCP_COOP_CLUSTER: a loopback http board of a localnet world only (e.g. http://localhost:41920/coop-world/41926 and localnet)' };
  return { ...s, pageOrigin, ...(worldGoals ? { worldGoals } : {}), ...(goalsUrl ? { goalsUrl } : {}), ...(narrate ? { narrate } : {}), ...(coop.enabled ? { coopRead: { baseUrl: coop.baseUrl, origin: coop.origin, cluster: coop.cluster } } : {}) };
}

