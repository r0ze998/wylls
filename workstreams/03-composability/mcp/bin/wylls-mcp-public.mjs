#!/usr/bin/env node
// (2026-11-20, ③ public exposure) Starts the PUBLIC MCP server: `POST /public/mcp`, the public herald's world data
// (src/public-tools.mjs). No authorization server, no store, no capability, no key. Read-only unless the operator sets
// WYLLS_MCP_PUBLIC_PLAY (2026-12-23, src/public-play.mjs: player-signed transactions forwarded to the sponsored routes).
// Loopback only unless WYLLS_MCP_PUBLIC_ALLOW_REMOTE_BIND=1. Settings: bin/public-settings.mjs. Keys:
// bin/wylls-mcp-key.mjs. Policy: PUBLIC-EXPOSURE.md.
import { publicSettings } from './public-settings.mjs';
import { KeyRing, KeyFileError } from '../src/api-keys.mjs';
import { applyWorldRecord, checkWorldPin } from '../src/public-world.mjs';
import { PublicReader, PUBLIC_TOOLS, WORLD_TOOLS } from '../src/public-tools.mjs';
import { createPublicMcp, createPublicHandler } from '../src/public-mcp.mjs';
import { PlayGate, createPlay, createGatewayClient, haltFile } from '../src/public-play.mjs';
import { createAudit, PUBLIC_AUDIT_BUDGET } from '../src/audit.mjs';
import { limitedLog } from '../src/rate-limit.mjs';
import { listen } from '../src/listen.mjs';
import { createPublicServer } from '../src/public-timeouts.mjs';
import { sharedRanges } from '../src/shared-ranges.mjs';

const s = publicSettings(process.env);
if (s.error) { console.error(s.error); process.exit(2); }
const log = limitedLog(m => process.stderr.write(`[wylls-mcp-public] ${m}\n`));
let keys = null;
if (s.keys) {
  try { keys = new KeyRing({ file: s.keys, log }); } catch (e) { console.error(e instanceof KeyFileError ? `WYLLS_MCP_PUBLIC_KEYS: ${e.message}` : 'WYLLS_MCP_PUBLIC_KEYS: the key file could not be read'); process.exit(2); }
}
const reader = new PublicReader({ base: s.herald, expect: s.expect });
// (mcp-devnet) a pinned server starts only on its world (fail closed: herald down or another world → exit 2)
if (s.expect) {
  const c = await checkWorldPin({ reader });
  if (!c.ok) { console.error(c.error); process.exit(2); }
  log(`world pin: ${Object.keys(s.expect).join(', ')} match (cluster ${c.world.cluster}, world ${c.world.season})`);
}
// (Q-RECS-7, r0ze 2026-12-02 omakase) the world's record, read once at start: key labels required outside a local world,
// the audit salt fixed per world (src/public-world.mjs)
const { auditSalt, saltSaid } = await applyWorldRecord({ reader, keys, auditFile: s.audit, auditSalt: s.auditSalt, log });
let audit = null;
try { audit = createAudit({ file: s.audit, ip: s.auditIp, salt: auditSalt, server: 'public', retentionDays: s.auditRetentionDays, files: s.auditFiles, budget: PUBLIC_AUDIT_BUDGET, log }); } catch { console.error('WYLLS_MCP_PUBLIC_AUDIT: the audit log could not be set up'); process.exit(2); }
// (p1-mcp-world4-public) the play tools, only when the operator set WYLLS_MCP_PUBLIC_PLAY=dry-run|on: forwards of
// player-signed transactions to the gateway's sponsored routes behind PlayGate; this process still holds no key
let play = null;
if (s.play.mode !== 'off') {
  const gate = new PlayGate({ mode: s.play.mode, limits: s.play.limits, halted: haltFile(s.play.halt), anonymousWrites: s.play.anonymous });
  play = createPlay({ reader, gate, gateway: createGatewayClient({ base: s.play.gateway }), worldUrl: s.worldUrl });
  log(`play: ${s.play.mode}${s.play.mode === 'dry-run' ? ' (nothing is forwarded)' : ''}; world gateway ${s.play.gateway}; writes without a key: ${s.play.anonymous ? 'allowed' : 'refused'}; halt file: ${s.play.halt ?? 'none'}; per day ${s.play.limits.globalWritesPerDay} writes, ${s.play.limits.globalEntriesPerDay} entries, ${s.play.limits.globalMarchesPerDay || 'no'} marches`);
} else log('play: off (read-only)');
// (2026-12-25) addresses that many people share: a file that cannot be read stops the start, a wrong line in it does not
let shared;
if (s.sharedRanges) {
  try { shared = sharedRanges(s.sharedRanges, { log }); } catch (e) { console.error(`WYLLS_MCP_PUBLIC_SHARED_RANGES: ${e?.code ? 'the file could not be read' : e.message}`); process.exit(2); }
}
const mcp = createPublicMcp({ reader, tools: s.worldTools ? [...PUBLIC_TOOLS, ...WORLD_TOOLS] : PUBLIC_TOOLS, play, log });
const handler = createPublicHandler({ mcp, keys, anonymous: s.anonymous, allowedHosts: s.allowedHosts, origin: s.origin, origins: s.origins, limits: s.limits, audit, trustProxy: s.trustProxy, shared, log });
log(`keys: ${keys ? `${keys.size} loaded` : 'none'}; anonymous: ${s.anonymous ? 'on' : 'off'}; audit: ${audit ? `on (${s.auditRetentionDays ? `lines older than ${s.auditRetentionDays} days are dropped` : 'no retention limit'}; salt ${saltSaid})` : 'off'}; trust proxy: ${s.trustProxy ? 'on' : 'off'}`);
log(`tools: ${mcp.tools.join(', ')}`);
if (s.remoteBind) log(`warning: listening on ${s.host}, not loopback (WYLLS_MCP_PUBLIC_ALLOW_REMOTE_BIND=1)${s.origin.startsWith('http:') ? '; the public origin is a loopback http one, so a client reaching this host by another name sends its key in plaintext' : ''}`);
// (v1-herald-harden: header 10 s, whole request 15 s, checked every second — src/public-timeouts.mjs)
const srv = await listen(handler, { port: s.port, host: s.host, createServer: createPublicServer });
log(`listening on http://${s.host}:${s.port}/public/mcp (public endpoint ${s.endpoint})`);
const stop = () => srv.close(() => { audit?.flush(); process.exit(0); });
process.on('SIGTERM', stop);
process.on('SIGINT', stop);
