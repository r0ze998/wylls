#!/usr/bin/env node
// (2026-12-23, p1-mcp-world4-public) ONE command that lets a desktop MCP client play a Wylls devnet world (World 4) as
// its own resident: a STDIO MCP server on the player's own machine.
//
//   node workstreams/03-composability/mcp/bin/wylls-mcp-play.mjs --server https://<mcp host>/public/mcp
//        [--herald https://<the world's host>]   the world's public address (default: the one the server names)
//        [--dir <absolute dir>]                  this player's files (default ~/.wylls-mcp-play/<server host>)
//        [--nation 0-5]                          the nation to enter (default: from the player's address)
//        [--token-file <file>]                   a public API key, when the server asks for one (never on argv)
//        [--max-sends-day 48] [--min-gap-ms 20000]   the player's OWN limits, inside the server's and the operator's
//        [--max-marches-day 4]                   … and of its marches, where the operator pays them (0-10; 0: none)
//
// What it holds: two TEST-only key files it makes itself on first run (mode 0600, in --dir): the player's key (signs the
// entry and the first village; holds no SOL and is never funded) and its session key (signs every act and march). Only public
// addresses and signatures ever leave this process; no tool shows a key. TEST network only: never put a real key here.
// What it sends: transactions it signed, to the public MCP server's play tools, which forward them to the operator's
// sponsored relay inside daily caps (src/public-play.mjs). It reads its own records from the world's public herald.
// stdout carries the MCP protocol only; notes go to stderr. `touch <dir>/HALT` stops every send.
// It needs no npm package: a checkout and Node 20 or later are enough.
import { startedAs } from '../src/started-as.mjs';
import { createInterface } from 'node:readline';
import { existsSync, mkdirSync } from 'node:fs';
import path from 'node:path';
import { createKeyFile, loadKeyFile } from '../examples/external-resident/key.mjs';
import { createRemote, createBridge, createStdioHandler, parseArgs, readToken } from '../src/play-bridge.mjs';

export { parseArgs, readToken };

export async function main(argv = process.argv.slice(2)) {
  const note = m => process.stderr.write(`[wylls-mcp-play] ${m}\n`);
  let o; try { o = parseArgs(argv); } catch (e) { note(e.message); return 64; }
  let keys, token = null;
  try {
    mkdirSync(o.dir, { recursive: true, mode: 0o700 });
    const file = n => path.join(o.dir, n);
    const keyOf = f => (existsSync(f) ? loadKeyFile(f) : createKeyFile(f));
    keys = { wallet: keyOf(file('player.key.json')), session: keyOf(file('session.key.json')) };
    if (o.tokenFile) token = readToken(o.tokenFile);
  } catch (e) { note(e.message); return 2; }
  note(`player ${keys.wallet.address} (session ${keys.session.address}); files in ${o.dir} (its two TEST keys too, unencrypted); server ${o.server}`);
  const remote = createRemote({ url: o.server, token });
  const bridge = createBridge({ remote, keys, dir: o.dir, herald: o.herald, nation: o.nation, limits: { maxSendsDay: o.maxSendsDay, maxMarchesDay: o.maxMarchesDay, minGapMs: o.minGapMs } });
  const handle = createStdioHandler(bridge);
  const rl = createInterface({ input: process.stdin, crlfDelay: Infinity });
  let pending = Promise.resolve();
  rl.on('line', line => {
    if (!line.trim()) return;
    // answers are written in arrival order; a slow tool call does not reorder the lines after it
    const p = handle(line).catch(e => JSON.stringify({ jsonrpc: '2.0', id: null, error: { code: -32603, message: String(e?.message ?? e).slice(0, 200) } }));
    pending = pending.then(() => p).then(a => { if (a) process.stdout.write(`${a}\n`); });
  });
  await new Promise(r => rl.once('close', r));
  await pending;
  bridge.close();
  return 0;
}

if (startedAs(import.meta.url)) process.exitCode = await main();
