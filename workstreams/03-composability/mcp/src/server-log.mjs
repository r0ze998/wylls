// (2026-12-26, launch) The server's own log: one line a message on standard error, which the start script points at `mcp.log`, on
// the same disk as the audit log. When that disk is full the line cannot be written, and node ends a process whose standard error
// fails while nobody listens for it: "lines could not be written; requests are still answered" would itself stop the server. Here a
// line that cannot be written is lost, and nothing else happens; with room on the disk the next one is written again. KEY-FREE.
import { limitedLog } from './rate-limit.mjs';

/** `log(message)`; how many lines there can be is limited (`limitedLog`; `limits` is for the tests). */
export function serverLog({ stream = process.stderr, output = process.stdout, limits } = {}) {
  for (const s of [stream, output]) s.on('error', () => {});
  // (a node older than 20.4 does not tell the listener: it throws here)
  return limitedLog(m => { try { stream.write(`[wylls-mcp-public] ${m}\n`); } catch { /* lost, like the others */ } }, limits);
}
