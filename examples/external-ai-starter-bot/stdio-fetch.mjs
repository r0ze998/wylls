// MCP over a child process's stdin and stdout, in the shape of `fetch`: one JSON-RPC message per line out, one per line
// back. It lets mcp-client.mjs (and so the whole bot) talk to a LOCAL MCP server that is a command, not an address:
// here, the player's own play bridge (see play.mjs). No key, no network, no process is started here.
import { createInterface } from 'node:readline';

const gone = why => Object.assign(new TypeError('fetch failed'), { cause: { code: why } });

/**
 * `child`: anything with `stdin` (writable) and `stdout` (readable). → a `fetch(url, init)`; the url is not used.
 * A request is answered by the line with its id, a notification with 202 at once. When the other side ends, every open
 * and later request fails as a lost connection does (an order in flight is then "not known", never sent again).
 */
export function stdioFetch(child) {
  const open = new Map();
  let ended = false;
  const end = () => { ended = true; for (const { fail } of open.values()) fail(gone('BridgeClosed')); open.clear(); };
  child.stdin.on('error', end);
  createInterface({ input: child.stdout, crlfDelay: Infinity }).on('line', line => {
    let msg; try { msg = JSON.parse(line); } catch { return; /* not a message: a local server's stray print */ }
    const wait = msg && typeof msg === 'object' && msg.method === undefined ? open.get(msg.id) : undefined;
    if (!wait) return;
    open.delete(msg.id);
    wait.done(new Response(line, { status: 200, headers: { 'content-type': 'application/json' } }));
  }).on('close', end);

  return (_url, { body, signal } = {}) => new Promise((resolve, reject) => {
    const msg = JSON.parse(body);
    if (signal?.aborted) { reject(signal.reason); return; }
    if (ended) { reject(gone('BridgeClosed')); return; }
    if (msg.id === undefined) { child.stdin.write(`${body}\n`); resolve(new Response(null, { status: 202 })); return; }
    const stop = () => { open.delete(msg.id); reject(signal.reason); };
    const over = fn => v => { signal?.removeEventListener('abort', stop); fn(v); };
    open.set(msg.id, { done: over(resolve), fail: over(reject) });
    signal?.addEventListener('abort', stop, { once: true });
    child.stdin.write(`${body}\n`);
  });
}

/**
 * The command line of play.mjs → `{bridge, server, bot: [...], bridgeArgs: [...]}` | `{help: true}` | `{error}`.
 * Everything after `--` goes to the bridge as it is; the bot always runs in play mode.
 */
export function playArgs(argv, { defaultBridge = null } = {}) {
  const cut = argv.indexOf('--'), mine = cut < 0 ? argv : argv.slice(0, cut), bridgeArgs = cut < 0 ? [] : argv.slice(cut + 1);
  let bridge = defaultBridge, server = null, nation = null, timeout = false;
  const bot = ['--mode', 'play'];
  for (let i = 0; i < mine.length; i++) {
    const a = mine[i];
    if (a === '--help' || a === '-h') return { help: true };
    if (a === '--mode') return { error: 'play.mjs always plays: for the other modes run bot.mjs' };
    if (a === '--bridge') { bridge = mine[++i]; if (!bridge) return { error: '--bridge needs the path of wylls-mcp-play.mjs' }; continue; }
    if (a === '--url') { server = mine[i + 1] ?? null; }
    if (a === '--nation') { nation = mine[i + 1] ?? null; }
    if (a === '--timeout-ms') timeout = true;
    bot.push(a);
  }
  if (!server) return { error: '--url <MCP_URL> is required' };
  if (!bridge) return { error: '--bridge <path of workstreams/03-composability/mcp/bin/wylls-mcp-play.mjs> is required outside the repository' };
  if (bridgeArgs.includes('--server')) return { error: 'the server is --url, before the --' };
  // (an order is followed until the chain has it or it cannot land any more: the bridge may answer after minutes)
  if (!timeout) bot.push('--timeout-ms', '300000');
  let u; try { u = new URL(server); } catch { return { error: '--url is not an address' }; }
  if (u.pathname === '/') u.pathname = '/public/mcp';
  return { bridge, server: u.href, bot, bridgeArgs: ['--server', u.href, ...(nation !== null && !bridgeArgs.includes('--nation') ? ['--nation', nation] : []), ...bridgeArgs] };
}
