// A small rule-based ruler for one seat of an open Wylls tab. No model and no free text: it reads get_match_state
// and sends marches and the fixed diplomacy. The test permutation-gateway/test/tab-mcp.test.mjs runs this function
// through the bridge for a whole match. Pointing a real MCP client at mcp/tab-mcp.mjs is the same six tools.
//
//   node permutation-gateway/mcp/examples/seat-agent.mjs [--nation 1] [--port 17331]
// starts mcp/tab-mcp.mjs as its MCP server (stdio, the way a client would) and plays. The demo tab has to be open and
// its "Open a seat" button pressed (or the test's stand-in page connected). Prints the result as one JSON line.
// (seat-carve: #745 documented this command line but had no entry point; this adds it — no shell, a fixed server path.)
import { spawn } from 'node:child_process';
import { createInterface } from 'node:readline';
import { fileURLToPath, pathToFileURL } from 'node:url';

const RID = /^[A-Za-z0-9._:-]{8,100}$/;

/**
 * Play until the match ends. `call(name, args)` is tools/call and returns `{out, isError}`.
 * One march order at a castle the seat does not hold whenever the state lists one it can send: the first that arrives in
 * time and would hold the place most often. (A tab that sends no `marches`: the first castle, every turn, whatever comes
 * of it.) One alliance offer (share 35) from turn 10,
 * one betrayal from turn 40 if an alliance is standing, then commit. → `{result, acts}`.
 */
export async function playSeat(call, { maxTurns = 90, waitMs = 600_000, prefix = '' } = {}) {
  let n = 0, offered = false, betrayed = false, acts = 0, waited = 0;
  const rid = tag => { const id = `${prefix}${tag}-${String(++n).padStart(6, '0')}`; if (!RID.test(id)) throw new Error('request id'); return id; };
  for (let i = 0; i < maxTurns; i++) {
    const { out: s } = await call('get_match_state', {});
    // (seat-fixes) the tab is reloading (NoPage until Allow is pressed again; NoSeat while it is claimed again): wait, the seat comes back
    if (!s?.match && (s?.code === 'NoPage' || s?.code === 'NoSeat') && waited < waitMs) { waited += 1000; i--; await new Promise(r => setTimeout(r, 1000)); continue; }
    if (!s?.match) return { result: s, acts };
    if (s.match.phase === 'ended' || s.result) break;
    const me = s.you.nation, turn = s.match.turn;
    const castle = (s.castles ?? []).find(c => c.holder !== me);
    // (`foes` null: nobody the seat can see; `left` missing: it cannot be told this turn; `pact`: a partner holds it, and keeps it)
    const good = m => (m.foes ? m.stays ?? 0 : 1), rival = m => m.to === 'castle' && (s.castles ?? []).some(c => c.nation === m.nation && c.holder !== me);
    const order = s.marches ? s.marches.filter(m => m.ok && !m.pact && rival(m) && m.arriveTurn <= (s.ways?.territory?.arriveBy ?? s.match.turnsTotal)).sort((a, b) => good(b) - good(a) || a.arriveTurn - b.arriveTurn)[0]?.order
      : castle && { kind: 'march', p: castle.p, q: castle.q, tile: castle.tile };
    if (order) {
      acts++;
      await call('submit_orders', { requestId: rid('march'), turn, orders: [order] });
    }
    if (!offered && turn >= 10) {
      const to = [0, 1, 2, 3, 4, 5].find(x => x !== me);
      acts++;
      await call('send_diplomacy', { requestId: rid('offer'), turn, action: { op: 'offer', to, kind: 'ally', share_pct: 35 } });
      offered = true;
    }
    if (!betrayed && turn >= 40) {
      const p = (s.diplomacy?.pacts ?? []).find(x => x.kind === 'ally' && (x.a === me || x.b === me));
      if (p) {
        acts++;
        await call('send_diplomacy', { requestId: rid('betray'), turn, action: { op: 'betray', to: p.a === me ? p.b : p.a } });
        betrayed = true;
      }
    }
    if (turn >= 65 && i % 7 === 0) await call('place_deduction_pin', { requestId: rid('pin'), turn, nation: (me + 1) % 6 === me ? 0 : (me + 1) % 6, guess: 'opportunist' });
    await call('submit_orders', { requestId: rid('commit'), turn, orders: [], commit: true });
  }
  const { out: result } = await call('get_match_result', {});
  return { result, acts };
}

/** Spawn the bridge (fixed path, plain argv) and return `{call, stop}` over its stdio. */
export function startBridge({ nation = '1', port = '17331', log = () => {} } = {}) {
  const server = fileURLToPath(new URL('../tab-mcp.mjs', import.meta.url));
  const child = spawn(process.execPath, [server, '--nation', String(nation), '--port', String(port)], { stdio: ['pipe', 'pipe', 'pipe'] });
  child.stderr.on('data', d => log(String(d)));
  const waiting = new Map();
  let id = 0;
  createInterface({ input: child.stdout }).on('line', line => {
    if (!line.trim()) return;
    let msg; try { msg = JSON.parse(line); } catch { return; }
    const w = waiting.get(msg.id); if (w) { waiting.delete(msg.id); w(msg); }
  });
  const rpc = (method, params) => new Promise(res => { const k = ++id; waiting.set(k, res); child.stdin.write(JSON.stringify({ jsonrpc: '2.0', id: k, method, ...(params ? { params } : {}) }) + '\n'); });
  const call = async (name, args = {}) => { const m = await rpc('tools/call', { name, arguments: args }); return { out: m.result?.structuredContent ?? null, isError: m.result?.isError === true }; };
  return { rpc, call, stop: () => { child.stdin.end(); child.kill(); }, child };
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const a = process.argv.slice(2), opt = { nation: '1', port: '17331' };
  for (let i = 0; i < a.length; i += 2) {
    if (a[i] === '--nation' && /^[0-5]$/.test(a[i + 1] ?? '')) opt.nation = a[i + 1];
    else if (a[i] === '--port' && /^[0-9]{1,5}$/.test(a[i + 1] ?? '')) opt.port = a[i + 1];
    else { process.stderr.write('usage: seat-agent.mjs [--nation 0..5] [--port N]\n'); process.exit(2); }
  }
  const b = startBridge({ ...opt, log: m => process.stderr.write(m) });
  await b.rpc('initialize', { protocolVersion: '2025-06-18' });
  // wait for the tab: get_match_state answers NoPage until "Open a seat" is pressed
  for (let i = 0; i < 600; i++) { const { out } = await b.call('get_match_state', {}); if (out?.match) break; await new Promise(r => setTimeout(r, 1000)); }
  const played = await playSeat(b.call);
  process.stdout.write(JSON.stringify(played) + '\n');
  b.stop();
}
