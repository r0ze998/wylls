#!/usr/bin/env node
// The external-agent onboarding loop, end to end, on this machine only (p2-mcp-starter-bot-e2e-1223):
//
//   the starter bot (examples/external-ai-starter-bot/bot.mjs)
//     ─▶ the REAL World 4 public MCP server (workstreams/03-composability/mcp/src/public-mcp.mjs + the play tools)
//       ─▶ a loopback fixture that answers as the world's herald and gateway (127.0.0.1, an ephemeral port)
//
//   node scripts/devnet/mcp-starter-bot-e2e-smoke.mjs [--ticks <3-20>] [--quiet]
//
// What it shows: (1) the bot reads the world with no key; (2) it enters, places its first village and plays one order
// per turn through the server's sponsored play tools; (3) the server's session cap refuses the last order with a code
// and the bot carries on; (4) everything closes and the process ends by itself. Exit 0 when every check holds, 1 if not.
//
// No key, no account, no devnet, no model call, no npm package: Node >= 20 built-ins only. It talks to nothing but the
// two servers it starts itself (checked: every outgoing connection is counted). The tests of the same loop:
//   node --test examples/external-ai-starter-bot/test/mcp-starter-bot-e2e.test.mjs
import { startStack } from '../../examples/external-ai-starter-bot/test/e2e-harness.mjs';
import { main, render } from '../../examples/external-ai-starter-bot/bot.mjs';

const argv = process.argv.slice(2);
const quiet = argv.includes('--quiet');
const at = argv.indexOf('--ticks');
const ticks = at < 0 ? 6 : Number(argv[at + 1]);
const unknown = argv.filter((a, i) => a !== '--quiet' && a !== '--ticks' && i !== at + 1);
if (unknown.length || !(Number.isInteger(ticks) && ticks >= 3 && ticks <= 20)) {
  console.error('usage: node scripts/devnet/mcp-starter-bot-e2e-smoke.mjs [--ticks <3-20>] [--quiet]');
  process.exitCode = 2;
} else {
  const say = line => { if (!quiet) console.log(line); };
  const checks = [];
  const check = (what, ok) => { checks.push({ what, ok: !!ok }); say(`${ok ? '  ok  ' : '  FAIL'}  ${what}`); };
  /** One run of the bot's own CLI entry (`main`), its JSON lines parsed and shown as the bot's text. */
  const bot = async (stack, args, fetch) => {
    const out = [], err = [];
    const code = await main([...args, '--json'], { out: l => out.push(l), err: l => err.push(l), env: {}, fetch, sleep: stack.sleep });
    const reports = out.map(l => JSON.parse(l));
    for (const r of reports) for (const l of render(r)) say(`      | ${l}`);
    for (const l of err) say(`      ! ${l}`);
    return { code, reports };
  };

  // (the session may write `ticks - 1` times: the last order of the run meets the cap)
  const stack = await startStack({ limits: { sessionWrites: ticks - 1 } });
  try {
    say(`fixture world at ${stack.world.origin} (herald + gateway), public MCP at ${stack.mcp.url}`);
    say('1. read, no key');
    const read = await bot(stack, ['--url', stack.mcp.origin, '--once'], stack.fetch);
    check('the bot read the world without a key', read.code === 0 && read.reports[0]?.ok === true && read.reports[0].ranking.length === 6);
    check('no request carried an Authorization header', stack.mcp.requests.every(r => !r.authorization));

    say(`2. sponsored play, ${ticks} turns`);
    const play = await bot(stack, ['--url', stack.mcp.origin, '--mode', 'play', '--max-ticks', String(ticks)], stack.shim);
    const sent = play.reports.map(r => r.play?.sent === true);
    check('the bot ran every turn and ended by itself', play.code === 0 && play.reports.length === ticks);
    check('entry, first village, then one order per turn', play.reports[0].play?.choice === 'join' && String(play.reports[1].play?.choice).startsWith('home:') && sent.slice(0, ticks - 1).every(Boolean));
    check('the gateway saw exactly those orders', stack.world.posts().length === ticks - 1 && stack.world.state.acts.length === ticks - 3);

    say('3. the session cap');
    const last = play.reports.at(-1).play ?? {};
    check('the order over the cap was refused with a code and nothing was sent', last.sent === false && /^SessionCap: /.test(last.result ?? '') && stack.mcp.gate.metrics.refusedHere.SessionCap === 1);
    check('the bot kept reading after the refusal', play.reports.at(-1).ok === true);
  } finally {
    say('4. shutdown');
    await stack.close();
  }
  check('both servers are closed', !stack.mcp.srv.listening && !stack.world.srv.listening);
  check(`nothing left this machine (${stack.net.seen.length} connections, all to 127.0.0.1)`, stack.net.seen.length > 0 && stack.net.external().length === 0);
  const failed = checks.filter(c => !c.ok);
  console.log(failed.length ? `FAIL: ${failed.length} of ${checks.length} checks (${failed.map(c => c.what).join('; ')})` : `PASS: ${checks.length} checks`);
  process.exitCode = failed.length ? 1 : 0;
}
