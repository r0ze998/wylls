// The read-only local-play server's start-up hint (bin/wylls-mcp-local-play.mjs; scripts/play-local.sh prints the same
// command). Pure: no I/O, no key API. Q-MCL-2 = (a), r0ze 2026-12-05 15:32: a resident's Claude Code links through the
// resident's own stdio bridge (examples/external-resident/claude-bridge.mjs, the resident's TEST key signs the link),
// registered in the PROJECT (`-s project` writes ./.mcp.json; without it Claude Code writes the user-wide ~/.claude.json).
// Not `claude mcp add --transport http <url>`: Claude Code's own OAuth opens the consent page in a browser, which asks a
// browser wallet to sign, and no browser wallet holds the resident's TEST key — Claude Code stays needs-auth, 0 tools.
// The owner server (bin/wylls-mcp.mjs, a Phantom owner signs in the browser) keeps connectLine of bin/mcp-settings.mjs.
// docs/frontier/PLAY-LOCAL.md §11 quotes the same command (test/resident-connect-line.test.mjs keeps them equal).

export const BRIDGE_PATH = 'workstreams/03-composability/mcp/examples/external-resident/claude-bridge.mjs';

/** The Claude Code command for a resident, from the repository root (`<key file>` is the resident's TEST key file). */
export function residentClaudeCommand(resource, keyFile = '<key file>') {
  return `claude mcp add -s project wylls -- node ${BRIDGE_PATH} --mcp ${resource} --key ${keyFile}`;
}

const isLoopbackHttp = r => {
  try { const u = new URL(r); return u.protocol === 'http:' && ['127.0.0.1', 'localhost', '[::1]'].includes(u.hostname); } catch { return false; }
};

/** The start-up line: the resource, and on a loopback http resource the resident's Claude Code command. */
export function residentConnectLine(resource) {
  if (!isLoopbackHttp(resource)) return `connect a client to ${resource}`;
  return `connect a resident to ${resource} through its own bridge (Claude Code, from the repository root: ${residentClaudeCommand(resource)}; `
    + 'not --transport http: its sign-in page needs a browser wallet holding the resident\'s TEST key; docs/frontier/PLAY-LOCAL.md §11)';
}
