// (v1-herald-harden, 2026-12-19) The PUBLIC MCP listener's timeouts. Before, bin/wylls-mcp-public.mjs used Node's
// defaults: a half-sent header was still open after 75 s (headersTimeout 60 s, checked only every 30 s; requestTimeout
// 300 s; reports/v1-load-test.md D-v1-load-test-3). Now: the head within 10 s, the whole request (head + body, at most
// 16 KiB) within 15 s, checked every second (Node checks both only every `connectionsCheckingInterval`, default 30 s,
// so a 15 s limit took 15–45 s; D-v1-load-test-2). As the gateway's public listener (15 s) and the herald (10 s for a
// remote peer). An answer may take longer: these bound the REQUEST only. Pure Node: node:http only, binds nothing.
import http from 'node:http';

export const PUBLIC_TIMEOUTS = Object.freeze({ headersTimeout: 10_000, requestTimeout: 15_000, connectionsCheckingInterval: 1_000 });

/** `http.createServer` with PUBLIC_TIMEOUTS (`over`: a test's shorter ones); the `createServer` of src/listen.mjs. */
export function createPublicServer(handler, over = {}) {
  return http.createServer({ ...PUBLIC_TIMEOUTS, ...over }, handler);
}
