// fix-464: a preload (`NODE_OPTIONS=--import=…/mcp-sdk-absent.mjs`) for key-free tests that import workstream 13's
// resident/local/client.mjs for a pure export (goalsUrlProblem) only. client.mjs imports ③'s
// examples/external-resident/mcp-client.mjs, which imports `@modelcontextprotocol/sdk`; that package is a devDependency
// of workstreams/03-composability/mcp, which no PR-CI job installs (the mcp03 job's tests never import it). Under this
// preload every `@modelcontextprotocol/sdk/...` specifier resolves to a stand-in whose classes THROW when constructed or
// called: the import succeeds, the SDK is never loaded, and a test that reached the MCP client would fail loudly
// instead of talking to anything. Applied whether or not the package is installed, so a local run equals CI.
// Test-only; no product file reads it.
import { register } from 'node:module';

const stub = `const no = n => class { constructor() { throw new Error('@modelcontextprotocol/sdk stand-in (scripts/ci/mcp-sdk-absent.mjs): ' + n + ' is not available in this key-free test'); } };
export const Client = no('Client');
export const StreamableHTTPClientTransport = no('StreamableHTTPClientTransport');
export class UnauthorizedError extends Error {}
`;
const hooks = `export async function resolve(specifier, context, next) {
  if (specifier === '@modelcontextprotocol/sdk' || specifier.startsWith('@modelcontextprotocol/sdk/')) {
    return { url: 'data:text/javascript,' + encodeURIComponent(${JSON.stringify(stub)}), shortCircuit: true };
  }
  return next(specifier, context);
}
`;
register(`data:text/javascript,${encodeURIComponent(hooks)}`);
