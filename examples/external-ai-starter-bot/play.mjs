#!/usr/bin/env node
// The starter bot, playing: starts the player's own LOCAL bridge (wylls-mcp-play.mjs of this repository) and runs the bot
// over it. The bridge makes and holds the player's TEST keys and signs on this machine; the bot only picks one of the
// orders it offers. Nothing here sees a key.
//
//   node play.mjs --url <MCP_URL> --once --dry-run     what it would order now (the bridge makes its test keys, sends nothing)
//   node play.mjs --url <MCP_URL> --nation 2           one order a turn, until Ctrl-C
//   node play.mjs --url <MCP_URL> … -- --dir <dir> --max-sends-day 20     options after `--` are the bridge's own
//                                                    (among them `--max-marches-day 0`: no marches)
//
// Outside the repository add --bridge <REPO>/workstreams/03-composability/mcp/bin/wylls-mcp-play.mjs.
// It needs no npm package: a checkout and Node 20 or later are enough.
import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { main } from './bot.mjs';
import { stdioFetch, playArgs } from './stdio-fetch.mjs';

const near = fileURLToPath(new URL('../../workstreams/03-composability/mcp/bin/wylls-mcp-play.mjs', import.meta.url));
const a = playArgs(process.argv.slice(2), { defaultBridge: existsSync(near) ? near : null });
if (a.help || a.error) {
  console.error(`${a.error ? `${a.error}\n\n` : ''}usage: node play.mjs --url <MCP_URL> [--bridge <wylls-mcp-play.mjs>] [bot.mjs options, without --mode] [-- the bridge's own options]`);
  process.exitCode = a.error ? 2 : 0;
} else {
  // (an API key in WYLLS_MCP_KEY is for bot.mjs's own connection; the bridge takes one from a file: `-- --token-file <file>`)
  const { WYLLS_MCP_KEY: _unused, ...env } = process.env;
  // (its own process group: Ctrl-C stops the bot, and the bridge finishes an order under way. It ends when its stdin closes,
  //  also when this process is killed)
  const child = spawn(process.execPath, [a.bridge, ...a.bridgeArgs], { stdio: ['pipe', 'pipe', 'inherit'], env, detached: true });
  const closed = new Promise(r => { child.once('exit', r); child.once('error', r); });
  const stop = new AbortController();
  let done = false, died = false;
  // (without its bridge the bot has no player: say so and end, rather than fail every turn)
  closed.then(() => { if (!done) { died = true; stop.abort(); } });
  for (const s of ['SIGINT', 'SIGTERM']) process.once(s, () => stop.abort());
  const code = await main(a.bot, { fetch: stdioFetch(child), env: {}, signal: stop.signal });
  done = true;
  if (died) console.error('the local bridge has ended: stopping (its own message is above)');
  process.exitCode = died ? 1 : code;
  child.stdin.end();   // (the bridge finishes what it is doing, then ends by itself)
  await closed;
}
