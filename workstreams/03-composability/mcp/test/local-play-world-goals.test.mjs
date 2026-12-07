// (civbench-impl P1/P2/P5, 2026-11-29; owner Q-CB-1 a, Q-CB-2 b+a, Q-CB-8 a) The world's goals on the READ-ONLY local-play
// MCP server, OFF by default: with WYLLS_MCP_WORLD_GOALS=1 (and the page origin) get_village_status carries the digest +
// warnings and get_world_goals answers it alone; WYLLS_MCP_NARRATE=1 adds ≤ 12 English lines made from the same JSON.
// Off: tools/list and get_village_status are exactly as before, and no goals read is made. Over fixture.mjs's test world.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { world, connect, client, RELAY, HERALD, fx } from './fixture.mjs';
import { seasonAddresses } from '../../../../permutation-server/web/frontier/faddr.mjs';
import { JsonStore } from '../src/store.mjs';
import { Sealer } from '../src/seal.mjs';
import { Auth } from '../src/auth.mjs';
import { createWyllsMcp } from '../src/server.mjs';
import { createHandler, listen } from '../src/http.mjs';
import { LocalPlayGame } from '../src/local-play-game.mjs';
import { TOOLS, WORLD_GOALS_TOOL, READ_ONLY_HIDDEN } from '../src/tools.mjs';
import { narrate, NARRATION_MAX_LINES } from '../src/narrate.mjs';
import { localPlaySettings } from '../bin/local-play-settings.mjs';

const PAGE = 'http://localhost:41720';
const judge = faction => ({ ok: true, v: 1, kind: 'world-goals', ruleset: 'flag-keeps-v2', bell: 5, effects: { money: 'none', chain: 'none' }, season: { seasonId: String(fx.SEASON_ID) }, goals: [],
  flagKeeps: { round: 1, postedBell: 0, need: 2, holdBells: 144,
    flags: [{ p: 9, q: 9, nation: (faction + 1) % 6, holder: faction, since: 1, captured: true, from: 1, longAt: 145, contender: (faction + 2) % 6, progress: 2, required: 6 },
      { p: -9, q: 9, nation: faction, holder: (faction + 3) % 6, since: 1, captured: true, from: 1, longAt: 140, contender: null, progress: 0, required: 0 }],
    progress: [{ nation: faction, held: 1, own: 0, captured: 1, capturedLong: 0, need: 2, reachAt: null }, { nation: (faction + 3) % 6, held: 1, own: 0, captured: 1, capturedLong: 0, need: 2, reachAt: null }] },
  achievements: [] });

async function server(w, { worldGoals = false, narrate: nar = false, pageOrigin = PAGE, faction = null } = {}) {
  const sent = [];
  const season = seasonAddresses(fx.PROGRAM, fx.SEASON_ID).season;
  const fetch = async (url, init = {}) => {
    const u = new URL(url);
    // (test-gaps-23: with the query string — the "no ?nation= query" check below could not fail on the path alone)
    sent.push(`${init.method ?? 'GET'} ${u.origin === PAGE ? 'PAGE' : ''}${u.pathname}${u.search}`);
    if (u.origin === RELAY && u.pathname === '/gw/f/local-play/info') return { status: 200, ok: true, json: async () => ({ localPlay: true, cluster: 'localnet', program: fx.PROGRAM, season, wallet: w.o }) };
    if (u.origin === PAGE && /^\/goals-world\/\d{5}\/goals\/state$/.test(u.pathname)) return { status: 200, ok: true, json: async () => judge(faction ?? 0) };
    if (u.origin === RELAY) return { status: 404, ok: false, json: async () => ({ error: 'not a local-play route' }) };
    return w.fetch(url, init);
  };
  const clock = { t: Date.now() };
  const store = new JsonStore(null);
  const game = new LocalPlayGame({ relay: `${RELAY}/gw`, herald: HERALD, fetch, contextTtlMs: 0, pageOrigin, worldGoals, narrate: nar, goalsUrl: `${PAGE}/goals-world/41704/goals/state` });
  let handler;
  const srv = await listen(async (req, res) => handler(req, res));
  const issuer = `http://127.0.0.1:${srv.address().port}`;
  const auth = new Auth({ issuer, resource: `${issuer}/mcp`, store, sealer: new Sealer(null), game, now: () => clock.t, redirectProfiles: ['loopback'], readOnly: true });
  const mcp = createWyllsMcp({ auth, game, store, now: () => clock.t, readOnly: true });
  handler = createHandler({ auth, mcp, rateLimit: { burst: 10_000, everySecs: 2 } });
  const s = { srv, issuer, auth, mcp, game, clock, sent, close: () => new Promise(r => srv.close(r)) };
  const tok = await connect(s, w, { scopes: ['wylls.read'], grant: null, agentId: w.o });
  s.c = client(s, tok.access_token);
  return s;
}
// (Q-MCP2-5 (b) / Q-MCP2-4 (b), 2026-12-02: no operation tools on the read-only server; get_relations is there)
const READ_NAMES = [...TOOLS.filter(t => t.annotations.readOnlyHint === true && t.name !== 'prepare_caravan' && !READ_ONLY_HIDDEN.includes(t.name)).map(t => t.name), 'get_relations'];
const strip = v => JSON.parse(JSON.stringify(v, (k, x) => (k === 'asOf' ? undefined : x)));

test('WG1 off (the default): tools/list and get_village_status are as before, and nothing is read from the goals judge', async () => {
  const w = await world();
  const off = await server(w), base = await server(w, { pageOrigin: null });
  try {
    for (const s of [off, base]) assert.deepEqual((await s.c.rpc('tools/list', {})).json.result.tools.map(t => t.name).filter(n => n !== 'get_territory_status'), READ_NAMES);
    const a = await off.c.tool('get_village_status'), b = await base.c.tool('get_village_status');
    assert.equal(a.isError, false);
    assert.deepEqual(strip(a.structuredContent), strip(b.structuredContent), 'byte-identical apart from the read time');
    assert.ok(!('worldGoals' in a.structuredContent) && !('warnings' in a.structuredContent) && !('narration' in a.structuredContent) && !('winPaths' in a.structuredContent));
    assert.ok(!off.sent.some(x => x.includes('goals-world')), off.sent.join('\n'));
    assert.equal((await off.c.rpc('tools/call', { name: 'get_world_goals', arguments: {} })).json.error?.code, -32602, 'not a tool when off');
  } finally { await off.close(); await base.close(); }
});

test('WG2 on: get_village_status carries worldGoals + warnings (pushed, unasked); get_world_goals answers the same digest; reads only', async () => {
  const w = await world();
  const probe = await server(w, { worldGoals: true });
  const faction = (await probe.c.tool('get_world_goals')).structuredContent.nation;
  await probe.close();
  assert.ok(Number.isInteger(faction), `the fixture owner is a citizen: ${JSON.stringify(faction)}`);
  const s = await server(w, { worldGoals: true, faction });
  try {
    const list = (await s.c.rpc('tools/list', {})).json.result.tools;
    assert.deepEqual(list.map(t => t.name).filter(n => n !== 'get_territory_status'), [...READ_NAMES, 'get_world_goals']);
    assert.equal(WORLD_GOALS_TOOL.annotations.readOnlyHint, true);
    const st = (await s.c.tool('get_village_status')).structuredContent;
    assert.equal(st.worldGoals.on, true, JSON.stringify(st.worldGoals));
    const own = st.worldGoals.flags.find(f => f.p === 9);
    assert.deepEqual([own.seen, own.holder, own.contender], ['live', faction, (faction + 2) % 6], 'its own nation\'s flag keep: live (LP13-11)');
    const other = st.worldGoals.flags.find(f => f.p === -9);
    assert.equal(other.seen === 'live', false, 'another nation\'s flag keep out of sight is not live');
    assert.deepEqual(st.warnings.map(x => x.kind), ['own-flag-contested', 'rival-near-need']);
    // (item ㉒) every win path beside it, each live or with why; territory's warnings tagged with their path
    assert.deepEqual(st.winPaths.paths.map(p => [p.id, p.live]), [['territory', true], ['science', false], ['economy', false], ['exploration', false], ['diplomacy', false]]);
    assert.ok(st.winPaths.paths.filter(p => !p.live).every(p => typeof p.why === 'string' && p.why));
    assert.deepEqual(st.winPaths.warnings.map(x => `${x.path}/${x.kind}`), ['territory/own-flag-contested', 'territory/rival-near-need']);
    assert.ok(!('territory' in st.winPaths), 'the territory digest is worldGoals, not repeated');
    assert.ok(!s.sent.some(x => x.includes('?nation=')), 'no nation query to a judge without research');
    const g = (await s.c.tool('get_world_goals')).structuredContent;
    assert.deepEqual(strip({ ...g, owner: undefined, winPaths: undefined }), strip(st.worldGoals));
    // (item3-mcp-local) the dedicated tool answers every win path too, not only the flag keeps: a resident that asks
    // get_world_goals (its description says it answers the world's goals) must not miss science / economy / …
    assert.deepEqual(strip(g.winPaths), strip(st.winPaths), 'get_world_goals carries the same winPaths as get_village_status');
    assert.ok(!('territory' in g.winPaths), 'the territory digest is the answer itself, not repeated');
    assert.match(WORLD_GOALS_TOOL.description, /winPaths/, 'the description names winPaths');
    assert.equal((await s.c.tool('get_world_goals', { wallet: w.stranger })).structuredContent.error.code, 'BadRequest');
    assert.ok(s.sent.every(x => x.startsWith('GET ')), s.sent.join('\n'));
    assert.ok(s.sent.some(x => x.startsWith('GET PAGE/goals-world/41704/goals/state')), s.sent.join('\n'));
    assert.ok(!('narration' in st), 'narration has its own switch');
  } finally { await s.close(); }
});

test('WG3 narration (WYLLS_MCP_NARRATE=1): ≤ 12 English lines, warnings first, only from the same JSON', async () => {
  const w = await world();
  const probe = await server(w, { worldGoals: true });
  const faction = (await probe.c.tool('get_world_goals')).structuredContent.nation;
  await probe.close();
  const s = await server(w, { worldGoals: true, narrate: true, faction });
  try {
    const st = (await s.c.tool('get_village_status')).structuredContent;
    assert.ok(Array.isArray(st.narration) && st.narration.length <= NARRATION_MAX_LINES && st.narration.length >= 4);
    assert.match(st.narration[0], /^WARNING: your flag keep 9,9 is besieged by nation \d \(2\/6\)\.$/);
    assert.deepEqual(st.narration, narrate({ status: st, goals: st.worldGoals }), 'made from the answer itself');
    assert.ok(st.narration.every(l => /^[\x20-\x7e]+$/.test(l)), 'English (ASCII) only');
  } finally { await s.close(); }
});

test('WG4 narrate(): golden lines; never more than 12; a fogged flag keep is never named with a holder', () => {
  const goals = { on: true, nation: 1, turn: 40, round: 2, need: 3, holdTurns: 144, own: { captured: 1, capturedLong: 0, turnsToNeed: null },
    flags: [{ p: 1, q: 0, seen: 'live', holder: 1, start: false, holdTurnsLeft: 100 }, { p: 2, q: 0, seen: 'never', holder: null, start: false, holdTurnsLeft: null }, { p: 3, q: 0, seen: 'memory', holder: 4, start: false, holdTurnsLeft: null }],
    nations: [{ nation: 1, captured: 1, capturedLong: 0 }, { nation: 4, captured: 2, capturedLong: 1 }], achievements: [{ round: 1, turn: 30, nations: [4] }],
    warnings: [{ kind: 'rival-near-need', nation: 4, captured: 2, need: 3 }, { kind: 'hold-ends-soon', p: 9, q: 9, holder: 4, turnsLeft: 3 }] };
  const status = { village: { stores: [{ resource: 'Food', have: 120.7, perHour: 40 }, { resource: 'Wood', have: 80, perHour: 30 }] }, caravansOnTheRoad: [] };
  assert.deepEqual(narrate({ status, goals }), [
    'WARNING: nation 4 holds 2 captured flag keeps; 3 held long wins the round.',
    'WARNING: flag keep 9,9 (nation 4) completes its hold in 3 turn(s).',
    'World goal (flag keeps, round 2): hold 3 captured flag keeps for 144 turns each; now turn 40.',
    'Your nation: 1 captured, 0 held long.',
    'Flag keeps you see: 1,0 held by your nation, 100 turns to hold; 3,0 last seen held by nation 4; 1 not seen yet.',
    'Other nations\' captured flag keeps: nation 4 2 (1 long).',
    'Last round won: round 1 at turn 30 by nation 4.',
    'Village stores: Food 120 (+40/h), Wood 80 (+30/h).',
  ]);
  const many = { ...goals, warnings: Array.from({ length: 20 }, (_, i) => ({ kind: 'hold-ends-soon', p: i, q: 0, holder: 4, turnsLeft: 1 })) };
  assert.equal(narrate({ status, goals: many }).length, NARRATION_MAX_LINES);
  assert.deepEqual(narrate({ status, goals: { on: false, why: 'x' } }), ['World goals: not available (x).', 'Village stores: Food 120 (+40/h), Wood 80 (+30/h).']);
});

test('WG5 settings: both switches are 1 or unset; world goals needs the page origin; off = no new settings', () => {
  const base = { WYLLS_MCP_TEST_AS: '1', WYLLS_MCP_HERALD: 'http://localhost:41704', WYLLS_MCP_RELAY: 'http://localhost:41704/gw' };
  const off = localPlaySettings({ ...base, WYLLS_MCP_PAGE_ORIGIN: PAGE });
  assert.ok(!('worldGoals' in off) && !('narrate' in off));
  assert.equal(localPlaySettings({ ...base, WYLLS_MCP_PAGE_ORIGIN: PAGE, WYLLS_MCP_WORLD_GOALS: '1' }).worldGoals, true);
  assert.match(localPlaySettings({ ...base, WYLLS_MCP_WORLD_GOALS: '1' }).error, /needs WYLLS_MCP_PAGE_ORIGIN/);
  assert.match(localPlaySettings({ ...base, WYLLS_MCP_WORLD_GOALS: 'yes' }).error, /WYLLS_MCP_WORLD_GOALS/);
  assert.match(localPlaySettings({ ...base, WYLLS_MCP_NARRATE: 'true' }).error, /WYLLS_MCP_NARRATE/);
  assert.equal(localPlaySettings({ ...base, WYLLS_MCP_NARRATE: '1' }).narrate, true);
  const on = { ...base, WYLLS_MCP_PAGE_ORIGIN: PAGE, WYLLS_MCP_WORLD_GOALS: '1' };
  assert.equal(localPlaySettings({ ...on, WYLLS_MCP_GOALS_URL: `${PAGE}/goals-world/41704/goals/state` }).goalsUrl, `${PAGE}/goals-world/41704/goals/state`);
  for (const bad of ['http://localhost:41999/goals-world/41704/goals/state', `${PAGE}/goals-world/41704/goals/state?x=1`, `${PAGE}/goals-world/417/goals/state`, `${PAGE}/other`]) assert.match(localPlaySettings({ ...on, WYLLS_MCP_GOALS_URL: bad }).error ?? '', /WYLLS_MCP_GOALS_URL/, bad);
  assert.match(localPlaySettings({ ...base, WYLLS_MCP_PAGE_ORIGIN: PAGE, WYLLS_MCP_GOALS_URL: `${PAGE}/goals-world/41704/goals/state` }).error, /goes with WYLLS_MCP_WORLD_GOALS=1/);
});
