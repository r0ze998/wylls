// The MCP stdio transport shared by the gateway's MCP servers (mcp/agent-mcp.mjs, mcp/wylls-mcp.mjs): newline-delimited
// JSON-RPC 2.0 on stdin/stdout, one message per line in, one per line out; logs belong on stderr. `server.handle(msg)`
// answers one message (null for a notification). Split out of agent-mcp.mjs unchanged (MCP PR 7B); agent-mcp.mjs
// re-exports it, so its callers and tests import it from there as before.
import { createInterface } from 'node:readline';

/** The stdio transport: one JSON-RPC message per line in, one per line out. */
export function serveStdio(server, { input = process.stdin, output = process.stdout } = {}) {
  const rl = createInterface({ input, crlfDelay: Infinity });
  rl.on('line', async line => {
    if (!line.trim()) return;
    let msg;
    try { msg = JSON.parse(line); } catch { output.write(JSON.stringify({ jsonrpc: '2.0', id: null, error: { code: -32700, message: 'parse error' } }) + '\n'); return; }
    let res;
    try { res = await server.handle(msg); } catch { res = { jsonrpc: '2.0', id: null, error: { code: -32603, message: 'internal error' } }; }
    if (res) output.write(JSON.stringify(res) + '\n');
  });
  return rl;
}
