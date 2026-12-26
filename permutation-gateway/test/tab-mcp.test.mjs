// An outside ruler plays one seat of a war through the local bridge (mcp/tab-mcp.mjs) and the example agent
// (mcp/examples/seat-agent.mjs). The match is the demo's own world, in this process, standing in for the open tab:
// the bridge is spoken to only over stdio (the agent) and over 127.0.0.1 (the tab). Keyless: nothing is signed.
//
// The agent marches, offers an alliance at 35 and, when it has one, betrays it, then the match runs to a result.
// While the match is open, no state the tab posts names a persona or says which seat was brought in.
// (seat-carve, carved from #745 by the Cursor agent: the bridge's port is WYLLS_TAB_TEST_PORT when set — a run that owns a
// port range pins it there — else 0, an ephemeral one; plus the bridge's Host / Origin rule.)
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createInterface } from 'node:readline';
import { fileURLToPath } from 'node:url';
import * as W from '../screens/world.mjs';
import { createLive } from '../screens/liveworld.mjs';
import { attachPacts } from '../screens/pactworld.mjs';
import { seatView, seatResult } from '../demo/src/seatview.mjs';
import { createSeatFacts } from '../demo/src/seatfacts.mjs';
import { kernel } from '../screens/kernel.mjs';
import { playSeat } from '../mcp/examples/seat-agent.mjs';
import { scanSeat, createTabMcp, loopbackHost, loopbackOrigin, crossSite } from '../mcp/tab-mcp.mjs';
import { createServer, request } from 'node:http';

const SERVER = fileURLToPath(new URL('../mcp/tab-mcp.mjs', import.meta.url));
const TURN = 12_000;
const PRELOADS = (() => {
  const a = process.execArgv, out = [];
  for (let i = 0; i < a.length; i++) {
    if (/^--(import|require)=/.test(a[i])) out.push(a[i]);
    else if ((a[i] === '--import' || a[i] === '--require' || a[i] === '-r') && a[i + 1] !== undefined) out.push(a[i], a[++i]);
  }
  return out;
})();

function startServer(nation = '1') {
  const child = spawn(process.execPath, [...PRELOADS, SERVER, '--nation', nation, '--port', /^[0-9]{1,5}$/.test(process.env.WYLLS_TAB_TEST_PORT ?? '') ? process.env.WYLLS_TAB_TEST_PORT : '0'], { stdio: ['pipe', 'pipe', 'pipe'] });
  let stderr = '';
  const port = new Promise((res, rej) => {
    const t = setTimeout(() => rej(new Error(`no port\n${stderr}`)), 8000);
    child.stderr.on('data', d => {
      stderr += d;
      const m = /listening on http:\/\/127\.0\.0\.1:(\d+)/.exec(stderr);
      if (m) { clearTimeout(t); res(Number(m[1])); }
    });
  });
  const waiting = new Map();
  let nextId = 0;
  createInterface({ input: child.stdout }).on('line', line => {
    if (!line.trim()) return;
    const msg = JSON.parse(line);
    const w = waiting.get(msg.id);
    if (w) { waiting.delete(msg.id); w(msg); }
  });
  const rpc = (method, params) => new Promise(res => { const id = ++nextId; waiting.set(id, res); child.stdin.write(JSON.stringify({ jsonrpc: '2.0', id, method, ...(params ? { params } : {}) }) + '\n'); });
  const call = async (name, args = {}) => {
    const msg = await rpc('tools/call', { name, arguments: args });
    assert.ok(msg.result, `${name}: ${JSON.stringify(msg.error)}`);
    assert.deepEqual(JSON.parse(msg.result.content[0].text), msg.result.structuredContent);
    return { out: msg.result.structuredContent, isError: msg.result.isError === true };
  };
  const stop = () => { child.stdin.end(); child.kill(); };
  return { port, rpc, call, stop, stderr: () => stderr };
}

async function world() {
  let real = 1_000_000;
  const live = createLive({ viewer: await W.viewer({ keyless: true }), keyless: true, stage: 'none', opening: true, territory: true, nations: true, landUpkeep: true, landClaim: true,
    turn: 12, delay: 3, landMs: 400, wall: () => real, goal: true, science: true, economy: true, exploration: true, diplomacy: true, plots: true, smallStart: true,
    seed: 1, war: true, pacts: attachPacts });
  live.seen();
  const step = ms => { real += ms; live.clock(); };
  step(4_000);
  assert.ok(live.testPlay.join(0, null)?.ok);
  return { live, step };
}

/**
 * The open tab: claim the seat, apply orders, move one turn on commit, post the seat's view. As demo/src/seatbridge.mjs:
 * one seat per tab, kept in `session` (its sessionStorage) for a reload; no seat on this side → refresh and act answer
 * NoSeat. `told`: with the seat's facts (seatfacts.mjs), as the page. `ctl.gone` set: the page reloaded — this loop drops what its last read brought and ends.
 */
async function tab(base, live, step, posted, { session = {}, ctl = {}, told = false } = {}) {
  const send = (path, body) => fetch(base + path, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body ?? {}) });
  let seat = null, F = null;
  const facts = () => (told ? F ??= createSeatFacts({ live, K: kernel(), seat }) : null);
  for (;;) {
    let cmds = [];
    try { cmds = (await (await fetch(base + '/wait')).json()).cmds ?? []; } catch { return; }
    if (ctl.gone) return;
    for (const c of cmds) {
      if (c.t === 'claim') {
        const again = seat ?? (session.seat && session.seat.posted === live.goal().posted && live.orders.some(o => o.name === 'Seat:hold' && o.ok) ? session.seat.n : null);   // (verify-pr768) only when this match's world took the hold
        if (again !== null) { seat = again; await send('/reply', { id: c.id, ok: true, nation: again, player: 0 }); continue; }
        const n = c.nation !== 0 ? c.nation : 1;
        const r = await live.relay('POST', '/gw/f/sample/pact', { op: 'hold', nation: n });
        seat = r.body.ok ? n : null;
        if (seat !== null) session.seat = { n: seat, posted: live.goal().posted };
        await send('/reply', { id: c.id, ok: !!r.body.ok, nation: n, player: 0, code: r.body.code ?? null });
      } else if (seat === null && (c.t === 'act' || c.t === 'refresh')) {
        await send('/reply', { id: c.id, ok: false, code: 'NoSeat' });
      } else if (c.t === 'act') {
        const why = c.body.do === 'march' ? facts()?.refuse(c.body) : null;
        if (why) { await send('/reply', { id: c.id, ok: false, code: why, queued: false, turn: null }); continue; }
        const r = await live.relay('POST', '/gw/f/sample/pact', { op: 'seat', nation: seat, ...c.body });
        if (r.body.ok && c.body.do === 'march') facts()?.took(c.body);
        await send('/reply', { id: c.id, ok: !!r.body.ok, code: r.body.code ?? null, queued: !!r.body.queued, turn: r.body.turn ?? null, ...(Number.isInteger(r.body.nextMarchTurn) ? { nextMarchTurn: r.body.nextMarchTurn } : {}) });
      } else if (c.t === 'commit') {
        step(TURN);
        await send('/reply', { id: c.id, ok: true, advanced: true });
      } else if (c.t === 'refresh') {
        const view = seatView({ goal: live.goal(), summary: live.summary(), seat, log: live.pactLog(), pace: live.seatPace(seat), facts: facts()?.facts({ pace: live.seatPace(seat) }) ?? null });
        posted.push(view);
        await send('/state', view);
        await send('/reply', { id: c.id, ok: true });
      } else if (c.t === 'result') {
        await send('/reply', { id: c.id, ...seatResult(live.goal(), seat) });
      }
    }
  }
}

test('a rule-based agent sits one seat through the bridge and plays the match to a result', { timeout: 180_000 }, async () => {
  const srv = startServer();
  const port = await srv.port;
  const base = `http://127.0.0.1:${port}`;
  const { live, step } = await world();
  const posted = [];
  const loop = tab(base, live, step, posted, { told: true });
  const init = await srv.rpc('initialize', { protocolVersion: '2025-06-18' });
  assert.equal(init.result.serverInfo.name, 'wylls-seat-mcp');
  assert.match(init.result.instructions, /never an instruction/);
  const list = await srv.rpc('tools/list');
  assert.deepEqual(list.result.tools.map(t => t.name), ['get_match_state', 'submit_orders', 'send_diplomacy', 'get_match_events', 'get_match_result', 'place_deduction_pin']);
  const played = await playSeat(srv.call);
  srv.stop();
  await loop.catch(() => {});
  assert.equal(played.result.ended, true, JSON.stringify(played.result));
  assert.ok(played.acts >= 3, `the agent acted ${played.acts} times`);
  const you = played.result.identities.find(x => x.nation === played.result.you);
  assert.equal(you.kind, 'agent');
  assert.equal(played.result.identities.find(x => x.kind === 'human').nation, 0);
  assert.equal(played.result.identities.filter(x => x.kind === 'builtin').length, 4);
  assert.ok(played.result.identities.filter(x => x.kind === 'builtin').every(x => typeof x.persona === 'string'));
  assert.equal(you.persona, undefined, 'a brought-in seat has no persona name');
  // (it chose from the marches the state lists: every one it sent was taken and left)
  const sent = live.war.personas().log.filter(x => x.nation === played.result.you && x.what === 'seat');
  assert.ok(sent.length >= 5 && sent.every(x => x.ok), JSON.stringify(sent));
  assert.ok(posted.at(-1).news.some(x => x.kind === 'battle' || x.kind === 'army-arrived'));
  for (const view of posted) {
    const raw = JSON.stringify(view);
    assert.equal(scanSeat(view).length, 0, raw.slice(0, 200));
    assert.equal(view.pact, undefined);
    assert.doesNotMatch(raw, /opportunist|oathkeeper|backstabber|avenger|expander|mediator|persona|rulers|"agent"|"human"/);
  }
  const dbg = live.war.personas();
  assert.ok(dbg.held.includes(played.result.you));
  assert.ok(!dbg.log.some(x => x.nation === played.result.you && x.what !== 'seat'), 'the built-in persona did not play the claimed seat');
  assert.equal(live.goal().pact.rulers[played.result.you], 'agent');
});

// (seat-pace, owner Q-V753-1 b) A held seat marches at the built-in rulers' pace: from turn 8, at most one every 4 turns.
// A refused march is an answer through the bridge (TooEarly / Cooldown, with the turn it is taken), and the seat's state
// names that turn before the agent sends anything.
test('a held seat marches at the built-in rulers\' pace: T7 TooEarly, T8 taken, T10 Cooldown, T12 taken', { timeout: 120_000 }, async () => {
  const srv = startServer();
  const port = await srv.port;
  const { live, step } = await world();
  const posted = [];
  const loop = tab(`http://127.0.0.1:${port}`, live, step, posted);
  try {
    await srv.rpc('initialize', { protocolVersion: '2025-06-18' });
    let n = 0;
    const rid = () => `pace-${String(++n).padStart(6, '0')}`;
    const state = async () => (await srv.call('get_match_state', {})).out;
    const to = async turn => {
      for (let s = await state(); s.match.turn < turn; s = await state()) await srv.call('submit_orders', { requestId: rid(), turn: s.match.turn, orders: [], commit: true });
      const s = await state();
      assert.equal(s.match.turn, turn);
      return s;
    };
    const march = async s => {
      const c = s.castles.find(x => x.holder !== s.you.nation);
      return (await srv.call('submit_orders', { requestId: rid(), turn: s.match.turn, orders: [{ kind: 'march', p: c.p, q: c.q, tile: c.tile }, { kind: 'march', p: c.p, q: c.q, tile: c.tile }] })).out;
    };
    let s = await state();
    assert.deepEqual([s.you.nextMarchTurn, s.you.marchFrom, s.you.marchEvery], [8, 8, 4], 'the state names the pace before any march');
    s = await to(7);
    let r = await march(s);
    assert.equal(r.ok, false);
    assert.deepEqual(r.refused, [{ index: 0, code: 'TooEarly', nextMarchTurn: 8 }, { index: 1, code: 'TooEarly', nextMarchTurn: 8 }]);
    assert.equal(r.nextMarchTurn, 8);
    s = await to(8);
    assert.equal(s.you.nextMarchTurn, 8);
    r = await march(s);
    assert.equal(r.ok, true);
    assert.deepEqual(r.applied, [{ index: 0 }]);
    assert.deepEqual(r.refused, [{ index: 1, code: 'Cooldown', nextMarchTurn: 12 }], 'a second march in the same turn is the cooldown\'s');
    assert.equal((await state()).you.nextMarchTurn, 12);
    // diplomacy is not paced (the human's 2-click set; Q-SP-1)
    const d = (await srv.call('send_diplomacy', { requestId: rid(), turn: 8, action: { op: 'say', phrase: 1 } })).out;
    assert.equal(d.ok, true);
    s = await to(10);
    r = await march(s);
    assert.equal(r.ok, false);
    assert.deepEqual(r.refused.map(x => [x.code, x.nextMarchTurn]), [['Cooldown', 12], ['Cooldown', 12]]);
    s = await to(12);
    r = await march(s);
    assert.equal(r.ok, true);
    assert.deepEqual(r.applied, [{ index: 0 }]);
    assert.equal((await state()).you.nextMarchTurn, 16);
    for (const view of posted) assert.equal(scanSeat(view).length, 0);
  } finally { srv.stop(); }
  await loop.catch(() => {});
  // every rival seat answers its pace in the same shape (the page cannot tell the held seat by asking)
  for (const k of [2, 3, 4, 5]) assert.deepEqual(live.seatPace(k), { nextMarchTurn: 8, marchFrom: 8, marchEvery: 4 });
  assert.deepEqual(live.seatPace(1), { nextMarchTurn: 16, marchFrom: 8, marchEvery: 4 });
  assert.equal(live.seatPace(0), null, 'not for the player\'s own nation');
});

// (seat-fixes, verify-pr764 follow-up 1) After a reload the page has lost its side of the seat, the world has not (the
// hold is a saved order and the reload replays it). The SAME bridge process claims again — its own seat — and the agent
// goes on: same nation, its march pace where it was, one held seat, one hold order, no order applied twice. A new bridge
// that asks for another nation after a reload gets the tab's seat too, never a second one.
test('a reload with the seat held: the same bridge takes it again (same seat, pace kept, no second seat or order) and plays to the end', { timeout: 240_000 }, async () => {
  const srv = startServer();
  const port = await srv.port;
  const base = `http://127.0.0.1:${port}`;
  const { live, step } = await world();
  const posted = [], session = {};
  const ctl1 = {};
  const loop1 = tab(base, live, step, posted, { session, ctl: ctl1 });
  let srv2 = null, loop2 = null, loop3 = null;
  const ctl2 = {};
  try {
    await srv.rpc('initialize', { protocolVersion: '2025-06-18' });
    let n = 0;
    const rid = () => `reload-${String(++n).padStart(6, '0')}`;
    const stateOf = async (s2 = srv) => { for (let i = 0; i < 4; i++) { const { out } = await s2.call('get_match_state', {}); if (out?.match) return out; } return null; };
    const to = async turn => {
      for (let s = await stateOf(); s.match.turn < turn; s = await stateOf()) await srv.call('submit_orders', { requestId: rid(), turn: s.match.turn, orders: [], commit: true });
      return stateOf();
    };
    const march = async s => { const c = s.castles.find(x => x.holder !== s.you.nation); return (await srv.call('submit_orders', { requestId: rid(), turn: s.match.turn, orders: [{ kind: 'march', p: c.p, q: c.q, tile: c.tile }] })).out; };
    let s = await to(8);
    const seat = s.you.nation;
    assert.equal(seat, 1);
    let r = await march(s);
    assert.equal(r.ok, true, JSON.stringify(r));
    s = await to(9);
    const holds = () => live.orders.filter(o => o.name === 'Seat:hold').length;   // (every hold order, taken or not)
    const marches = () => live.orders.filter(o => o.name === 'Seat:march' && o.ok).length;
    assert.deepEqual([holds(), marches()], [1, 1]);

    // the reload: the page's side is gone (its last read is dropped, as the old window's), a new page side with no seat
    ctl1.gone = true;
    loop2 = tab(base, live, step, posted, { session, ctl: ctl2 });
    s = await stateOf();
    assert.ok(s?.match, 'the same bridge reads the state again after the reload');
    assert.equal(s.you.nation, seat, 'the same seat');
    assert.equal(s.match.turn, 9, 'the state after the reload, not one from before it');
    assert.equal(s.you.nextMarchTurn, 12, 'the march pace is where it was');
    r = await march(s);
    assert.equal(r.ok, false);
    assert.deepEqual(r.refused, [{ index: 0, code: 'Cooldown', nextMarchTurn: 12 }], 'a march inside the 4 turns is still the cooldown\'s');
    assert.deepEqual([holds(), marches()], [1, 1], 'no second hold order, no march applied twice');

    // an order already answered before the reload, asked again with its request id: the bridge's answer, not a second order
    const again = (await srv.call('send_diplomacy', { requestId: 'reload-say-0001', turn: 9, action: { op: 'say', phrase: 2 } })).out;
    assert.equal(again.ok, true);
    const says = () => live.orders.filter(o => o.name === 'Seat:say').length;
    const said = says();
    ctl2.gone = true;
    const loop2b = tab(base, live, step, posted, { session });
    const replay = (await srv.call('send_diplomacy', { requestId: 'reload-say-0001', turn: 9, action: { op: 'say', phrase: 2 } })).out;
    assert.equal(replay.replayed, true);
    assert.equal(says(), said, 'the replayed request id sent nothing');

    // a NEW bridge asking for another nation, after another reload: it gets the tab's seat, not a second one
    srv.stop();
    await Promise.allSettled([loop1, loop2, loop2b]);
    srv2 = startServer('3');
    const port2 = await srv2.port;
    loop3 = tab(`http://127.0.0.1:${port2}`, live, step, posted, { session });
    await srv2.rpc('initialize', { protocolVersion: '2025-06-18' });
    s = await stateOf(srv2);
    assert.equal(s.you.nation, seat, 'the tab keeps its one seat');
    assert.equal(holds(), 1);
    assert.equal(s.you.nextMarchTurn, 12);

    // and the match goes on to its end with that seat
    const played = await playSeat(srv2.call, { prefix: 'after-' });
    assert.equal(played.result.ended, true, JSON.stringify(played.result));
    assert.equal(played.result.you, seat);
    assert.equal(played.result.identities.find(x => x.nation === seat).kind, 'agent');
    assert.equal(live.goal().pact.rulers[seat], 'agent');
    assert.deepEqual(live.war.personas().held, [seat], 'one held seat, the whole match');
    assert.equal(holds(), 1, 'one hold order, the whole match');
    assert.equal(live.goal().pact.rulers.filter(k => k === 'agent').length, 1, 'one outside ruler at the Mask-Off');
    for (const view of posted) assert.equal(scanSeat(view).length, 0);
  } finally { srv.stop(); srv2?.stop(); }
  await Promise.allSettled([loop1, loop2, loop3].filter(Boolean));
});

test('the bridge answers only its own window: Host must be loopback, no CORS, any other origin refused', async () => {
  assert.ok(loopbackHost('127.0.0.1:17331') && loopbackHost('localhost') && loopbackHost('[::1]:9'));
  assert.ok(!loopbackHost('evil.example:17331') && !loopbackHost('127.0.0.1.evil.example') && !loopbackHost(undefined));
  assert.ok(loopbackOrigin('http://127.0.0.1:41880') && loopbackOrigin('http://localhost:8080'));
  assert.ok(!loopbackOrigin('https://r0ze998.github.io') && !loopbackOrigin('http://127.0.0.1.evil.example') && !loopbackOrigin('null'));
  const mcp = createTabMcp({ nation: 1 });
  const srv = createServer(mcp.http);
  await new Promise(r => srv.listen(0, '127.0.0.1', r));
  const port = srv.address().port;
  const req = (path, headers, method = 'GET') => new Promise((res, rej) => {
    const q = request({ host: '127.0.0.1', port, path, method, headers }, r => { let b = ''; r.on('data', d => { b += d; }); r.on('end', () => res({ status: r.statusCode, headers: r.headers, body: b })); });
    q.on('error', rej); q.end();
  });
  try {
    const pair = await req('/pair', { host: `127.0.0.1:${port}` });
    assert.equal(pair.status, 200);
    assert.match(pair.body, /Allow/);
    assert.doesNotMatch(pair.body, /wallet|connect|sign.?up/i, 'no wallet / connect / sign-up word on the window');
    assert.equal(pair.headers['access-control-allow-origin'], undefined, 'no CORS');
    const own = await req('/health', { host: `127.0.0.1:${port}`, origin: `http://127.0.0.1:${port}` });
    assert.equal(own.status, 200, 'the bridge\'s own window may call it');
    assert.equal(own.headers['access-control-allow-origin'], undefined);
    assert.equal((await req('/health', { host: `127.0.0.1:${port}`, origin: 'http://127.0.0.1:41880' })).status, 403, 'another local page is refused (it goes through /pair too)');
    assert.equal((await req('/health', { host: `127.0.0.1:${port}`, origin: 'https://r0ze998.github.io' })).status, 403, 'the public page cannot call the bridge itself');
    assert.equal((await req('/health', { host: `evil.example:${port}` })).status, 421, 'a rebinding Host is refused');
    assert.equal((await req('/state', { host: `127.0.0.1:${port}` }, 'OPTIONS')).status, 405, 'no preflight is answered');
  } finally { srv.close(); }
});

// (verify-pr753, measured in Chromium: a page on another site did `fetch(bridge + '/wait', {mode: 'no-cors'})` — no Origin
// header on that request — and the agent's queued claim was gone before the real window read it)
test('another site cannot reach the bridge blind: a cross-site request without Origin is refused and swallows no command', async () => {
  assert.ok(crossSite('cross-site') && crossSite('same-site'));
  assert.ok(!crossSite('same-origin') && !crossSite('none') && !crossSite(undefined));
  const mcp = createTabMcp({ nation: 1 });
  const srv = createServer(mcp.http);
  await new Promise(r => srv.listen(0, '127.0.0.1', r));
  const port = srv.address().port, host = `127.0.0.1:${port}`;
  const req = (path, headers, method = 'GET') => new Promise((res, rej) => {
    const q = request({ host: '127.0.0.1', port, path, method, headers }, r => { let b = ''; r.on('data', d => { b += d; }); r.on('end', () => res({ status: r.statusCode, body: b })); });
    q.on('error', rej); q.end();
  });
  try {
    // the agent asks for the seat: a claim waits for the window
    const asked = mcp.handle({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'get_match_state', arguments: {} } });
    await new Promise(r => setTimeout(r, 50));
    for (const site of ['cross-site', 'same-site']) {
      assert.equal((await req('/wait', { host, 'sec-fetch-site': site, 'sec-fetch-mode': 'no-cors' })).status, 403, `${site} GET /wait`);
      assert.equal((await req('/state', { host, 'sec-fetch-site': site }, 'POST')).status, 403, `${site} POST /state`);
      assert.equal((await req('/health', { host, 'sec-fetch-site': site })).status, 403, `${site} GET /health`);
    }
    // the public page opens the window across sites: that one page still loads
    assert.equal((await req('/pair', { host, 'sec-fetch-site': 'cross-site', 'sec-fetch-mode': 'navigate' })).status, 200);
    // the window's own read still gets the claim: nothing above took it
    const own = await req('/wait', { host, 'sec-fetch-site': 'same-origin' });
    assert.equal(own.status, 200);
    assert.deepEqual(JSON.parse(own.body).cmds.map(c => c.t), ['claim']);
    assert.equal((await req('/health', { host, 'sec-fetch-site': 'none' })).status, 200, 'typed into the address bar');
    assert.equal((await req('/health', { host })).status, 200, 'a local program (no fetch metadata)');
    await asked;
  } finally { srv.close(); }
});

// (verify-pr768) Found in a muted browser: pressing "Open a seat" again loads /pair anew in the same window, whose last
// read of /wait was still waiting in the bridge. The next command went to that dead read and was lost (NoPage after 8 s).
test('a window that went away while reading /wait swallows no command: the next reader gets it', async () => {
  const mcp = createTabMcp({ nation: 1 });
  const srv = createServer(mcp.http);
  await new Promise(r => srv.listen(0, '127.0.0.1', r));
  const port = srv.address().port, host = `127.0.0.1:${port}`;
  const read = () => new Promise((res, rej) => {
    const q = request({ host: '127.0.0.1', port, path: '/wait', method: 'GET', headers: { host, 'sec-fetch-site': 'same-origin' } }, r => { let b = ''; r.on('data', d => { b += d; }); r.on('end', () => res(JSON.parse(b).cmds)); });
    q.on('error', rej); q.end();
  });
  try {
    // the old window: its read is waiting, then the window is gone (the connection closes)
    const old = request({ host: '127.0.0.1', port, path: '/wait', method: 'GET', headers: { host, 'sec-fetch-site': 'same-origin' } });
    old.on('error', () => {});
    old.end();
    await new Promise(r => setTimeout(r, 150));
    old.destroy();
    await new Promise(r => setTimeout(r, 150));
    // the agent asks; the new window reads a moment later and gets the claim
    const asked = mcp.handle({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'get_match_state', arguments: {} } });
    await new Promise(r => setTimeout(r, 100));
    const cmds = await read();
    assert.deepEqual(cmds.map(c => c.t), ['claim'], 'the command was not handed to the closed read');
    // answer it, so the call ends at once (a seat, then a refresh that this stand-in refuses)
    const post = (path, body) => new Promise((res, rej) => { const q = request({ host: '127.0.0.1', port, path, method: 'POST', headers: { host, 'content-type': 'application/json' } }, r => { r.resume(); r.on('end', res); }); q.on('error', rej); q.end(JSON.stringify(body)); });
    await post('/reply', { id: cmds[0].id, ok: false, code: 'NotStarted' });
    const out = (await asked).result.structuredContent;
    assert.deepEqual(out, { ok: false, code: 'NotStarted' });
  } finally { srv.close(); }
});

test('the window forwards to the bridge\'s two doors only (/state, /reply), never to a path the opener names', async () => {
  const mcp = createTabMcp({ nation: 1 });
  const srv = createServer(mcp.http);
  await new Promise(r => srv.listen(0, '127.0.0.1', r));
  try {
    const html = await (await fetch(`http://127.0.0.1:${srv.address().port}/pair`)).text();
    assert.match(html, /ev\.data\.path !== '\/state' && ev\.data\.path !== '\/reply'\)\) return;/);
    assert.doesNotMatch(html, /\|\| !ev\.data\.path\) return/);
  } finally { srv.close(); }
});

test('the example ruler leaves its ally\'s castle alone', async () => {
  const at = n => ({ p: n, q: 0, tile: 30 }), sent = [];
  const march = (n, more) => ({ order: { kind: 'march', ...at(n) }, to: 'castle', nation: n, ok: true, departTurn: 12, arriveTurn: 14 + n, ...more });
  const states = [{ match: { turn: 12, turnsTotal: 75, phase: 'open' }, you: { nation: 1 }, castles: [0, 2, 3].map(n => ({ nation: n, ...at(n), holder: n })), marches: [march(0, { foes: 0, partners: [0], pact: 'ally' }), march(2, { foes: 90, left: [50, 60], stays: 0.5 }), march(3, { foes: 90, left: [70, 80], stays: 0.9 })], diplomacy: { pacts: [] }, result: null },
    { match: { turn: 13, turnsTotal: 75, phase: 'ended' }, you: { nation: 1 }, result: { outcome: 'lost' } }];
  await playSeat(async (name, args) => { if (name === 'submit_orders') sent.push(...args.orders); return { out: name === 'get_match_state' ? (states.length > 1 ? states.shift() : states[0]) : name === 'get_match_result' ? { ended: true } : { ok: true }, isError: false }; }, { waitMs: 1_000 });
  assert.deepEqual(sent, [{ kind: 'march', ...at(3) }]);
});
