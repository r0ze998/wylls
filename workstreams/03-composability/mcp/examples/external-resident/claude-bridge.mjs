#!/usr/bin/env node
// A STDIO MCP bridge so a desktop MCP client (Claude Code, Claude Desktop) can READ a local-play TEST world through the
// read-only MCP server (bin/wylls-mcp-local-play.mjs) as an external resident — LOCAL TEST worlds only.
//
//   node claude-bridge.mjs --mcp http://127.0.0.1:<mcp port>/mcp --key /path/to/my-resident.json
//
// Why a bridge: the read-only server's link is signed by the resident's OWN wallet (the consent page asks a browser
// wallet's signMessage). A desktop client's built-in OAuth opens that page in a browser, where there is no wallet
// holding the resident's TEST key. This bridge runs on the same machine, in the resident's own process, and does the
// same OAuth as the reference resident (mcp-client.mjs: the official SDK client, DCR, PKCE S256, the resource
// indicator, the consent signed by its own key; read scope only). It then offers the server's tools unchanged over stdio.
// It lists exactly the tools the server lists and forwards each call as it is: no tool is added, renamed or dropped,
// and nothing is written (the server has no write tool; acting is the resident's own signature: act.mjs).
// stdout carries the MCP protocol only; notes go to stderr. Only the public address and signatures leave the process.
import { pathToFileURL } from 'node:url';
import { Server } from '@modelcontextprotocol/sdk/server/index.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { ListToolsRequestSchema, CallToolRequestSchema } from '@modelcontextprotocol/sdk/types.js';
import { loadKeyFile } from './key.mjs';
import { connectMcp } from './mcp-client.mjs';

const loopbackMcp = u => { try { const x = new URL(u); return x.protocol === 'http:' && ['localhost', '127.0.0.1'].includes(x.hostname) && x.pathname === '/mcp' && !x.search && !x.hash; } catch { return false; } };

export function parseArgs(argv) {
  const o = {};
  for (let i = 0; i < argv.length; i += 2) {
    const k = argv[i]?.startsWith('--') ? argv[i].slice(2) : null;
    if (!k || !['mcp', 'key'].includes(k) || o[k] !== undefined || argv[i + 1] === undefined) throw new Error(`bad argument ${argv[i]}`);
    o[k] = argv[i + 1];
  }
  if (!loopbackMcp(o.mcp ?? '')) throw new Error('--mcp: the read-only server on this machine (http://127.0.0.1:<port>/mcp)');
  if (!o.key) throw new Error('--key <TEST key file>');
  return o;
}

export async function main(argv = process.argv.slice(2)) {
  const note = m => process.stderr.write(`[wylls claude-bridge] ${m}\n`);
  let o; try { o = parseArgs(argv); } catch (e) { note(e.message); return 64; }
  let key; try { key = loadKeyFile(o.key); } catch (e) { note(e.message); return 2; }
  // (connect lazily and again after a failure: the world may start after the client, and a link may end)
  let up = null;
  // (one link at a time: requests that arrive together share the same connection attempt)
  const upstream = () => {
    if (!up) {
      up = connectMcp(o.mcp, key).then(c => { note(`linked as ${key.address} (read only): ${c.tools.map(t => t.name).join(', ')}`); return c; });
      up.catch(() => { up = null; });
    }
    return up;
  };
  const server = new Server({ name: 'wylls-local-resident', version: '0.1.0' }, { capabilities: { tools: {} },
    instructions: 'A local Wylls TEST world, read as your own external resident (read only). Act with act.mjs (your own key signs).' });
  server.setRequestHandler(ListToolsRequestSchema, async () => {
    try { return { tools: (await upstream()).tools }; } catch (e) { up = null; throw new Error(`the world's read-only MCP server did not answer: ${String(e?.message ?? e).slice(0, 160)}`); }
  });
  server.setRequestHandler(CallToolRequestSchema, async req => {
    let c; try { c = await upstream(); } catch (e) { up = null; return { isError: true, content: [{ type: 'text', text: `not linked: ${String(e?.message ?? e).slice(0, 160)}` }] }; }
    try { return await c.client.callTool({ name: req.params.name, arguments: req.params.arguments ?? {} }); }
    catch (e) { up = null; await c.close().catch(() => {}); return { isError: true, content: [{ type: 'text', text: `call failed (will relink next time): ${String(e?.message ?? e).slice(0, 160)}` }] }; }
  });
  await server.connect(new StdioServerTransport());
  return 0;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) { const c = await main(); if (c) process.exit(c); }
