// test-gaps-23 (#405 item3-mcp-local: get_world_goals answers every win path). #405's only MCP test,
// workstreams/03-composability/mcp/test/local-play-world-goals.test.mjs, is in scripts/ci/node-key-tests.txt (its world
// fixture makes keypairs), and no PR-CI job runs ③'s suites: the tool's new `winPaths` had no PR-CI test at all. Its
// "no ?nation= query" check could not fail either (that fake records only the URL's path).
// KEY-FREE here: the REAL read-only MCP server (createWyllsMcp → get_world_goals) over the REAL LocalPlayGame goals read
// (goalsAndPaths → createGoalsEyes → goalsDigest / winPathsDigest, readGoals' and readNationGoals' URL rules). Faked:
// only the chain reads the game would make (context, season, the herald's decoded /h/me) and the launcher's judge —
// fixed public values, no key, nothing signed. Every request is recorded with its query string.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createWyllsMcp } from '../../workstreams/03-composability/mcp/src/server.mjs';
import { LocalPlayGame } from '../../workstreams/03-composability/mcp/src/local-play-game.mjs';
import { JsonStore } from '../../workstreams/03-composability/mcp/src/store.mjs';
import { WORLD_GOALS_TOOL } from '../../workstreams/03-composability/mcp/src/tools.mjs';

const PAGE = 'http://localhost:41660', HERALD = 'http://127.0.0.1:41662', RELAY = 'http://127.0.0.1:41663/gw';
const GOALS = `${PAGE}/goals-world/41662/goals/state`;
const OWNER = '11111111111111111111111111111112'; // a fixed public address, held by no one
const FACTION = 3;
// PR #375's research view; `mine` only in the asking nation's `?nation=` answer
const TECHS = [
  { id: 0, key: 'agriculture', era: 1, open: true, firstBell: 80, firstNations: [1], knownBy: [1] },
  { id: 1, key: 'masonry', era: 1, open: true, firstBell: null, firstNations: [], knownBy: [] },
  { id: 2, key: 'bronze', era: 1, open: true, firstBell: 90, firstNations: [3], knownBy: [3] },
];
const MINE = { 3: [{ known: false, pledged: 40, cost: 240, left: 200, learnedBell: null, refusal: null }, { known: false, pledged: 250, cost: 300, left: 50, learnedBell: null, refusal: null }, { known: true, pledged: 300, cost: 300, left: 0, learnedBell: 90, refusal: null }],
  // another nation's private totals: must never reach nation 3's resident
  4: [{ known: true, pledged: 999, cost: 240, left: 0, learnedBell: 70, refusal: null }, { known: false, pledged: 299, cost: 300, left: 1, learnedBell: null, refusal: null }, { known: false, pledged: 0, cost: 300, left: 300, learnedBell: null, refusal: null }] };
function judge({ research = true, nation = null } = {}) {
  return { ok: true, v: 1, kind: 'world-goals', ruleset: 'flag-keeps-v2', bell: 100, effects: { money: 'none', chain: 'none' },
    goals: [{ id: 'flag-keeps', kind: 'hegemony', live: true }, { id: 'world-first-tech', kind: 'science', live: research }],
    flagKeeps: { round: 1, postedBell: 10, need: 2, holdBells: 144,
      flags: [{ p: 9, q: 9, nation: 4, holder: FACTION, since: 40, captured: true, from: 40, longAt: 184, contender: 5, progress: 2, required: 6 },
        { p: -9, q: 9, nation: FACTION, holder: 4, since: 30, captured: true, from: 30, longAt: 174, contender: null, progress: 0, required: 0 }],
      progress: [{ nation: FACTION, held: 1, own: 0, captured: 1, capturedLong: 0, need: 2, reachAt: null }, { nation: 4, held: 1, own: 0, captured: 1, capturedLong: 0, need: 2, reachAt: null }] },
    achievements: [],
    ...(research ? { research: { viewer: nation, history: [], view: { era: 1, techs: TECHS.map((t, i) => (nation !== null && MINE[nation] ? { ...t, mine: MINE[nation][i] } : t)) } } } : {}) };
}

/** The server over a world where the owner has a village (joined) or not (pre-join), the judge with or without research. */
function server({ joined = true, research = true, withPaths = true } = {}) {
  const sent = [];
  const fetch = async (url, init = {}) => {
    const u = new URL(url);
    sent.push(`${init.method ?? 'GET'} ${u.origin}${u.pathname}${u.search}`);
    if (`${u.origin}${u.pathname}` === GOALS) {
      const n = u.searchParams.get('nation');
      return { ok: true, status: 200, json: async () => judge({ research, nation: n === null ? null : Number(n) }) };
    }
    return { ok: false, status: 404, json: async () => ({ error: 'not in this test' }) };
  };
  const game = new LocalPlayGame({ relay: RELAY, herald: HERALD, fetch, contextTtlMs: 0, pageOrigin: PAGE, worldGoals: true, goalsUrl: GOALS });
  // the chain reads (MOCK, public values): the season clock, and the herald's decoded record of the owner
  game.context = async () => ({ programId: OWNER, seasonId: 1n, key: 'test' });
  game.season = async () => ({ season: { genesisTs: 1_000_000 }, now: 1_000_000 + 100 * 600 });
  game.herald = { me: async w => (w !== OWNER ? { ok: false, code: 'NotOwner' } : joined
    ? { ok: true, citizen: { faction: FACTION }, holdings: [{ p: 3, q: 1, tile: 30, tier: 1 }] }
    : { ok: true, citizen: null, holdings: [] }) };
  if (!withPaths) game.goalsAndPaths = undefined; // a game without #405's read: the old answer
  const mcp = createWyllsMcp({ auth: null, game, store: new JsonStore(null), readOnly: true });
  const principal = { owner: OWNER, agentId: OWNER };
  let id = 0;
  const call = async (name, args = {}) => (await mcp.handle({ jsonrpc: '2.0', id: ++id, method: 'tools/call', params: { name, arguments: args } }, principal)).result;
  return { mcp, call, sent, game };
}
const PREV_KEYS = ['owner', 'schema', 'on', 'turn', 'round', 'need', 'holdTurns', 'nation', 'hasVillage', 'own', 'flags', 'nations', 'achievements', 'warnings', 'fog'];
const asOfFree = v => JSON.parse(JSON.stringify(v, (k, x) => (k === 'asOf' || k === 'at' || k === 'ms' ? undefined : x)));

test('get_world_goals (joined, judge with research): the old digest unchanged + winPaths — five paths in order, territory not repeated, = get_village_status\'s read', async () => {
  const s = server();
  assert.ok(s.mcp.tools.includes('get_world_goals'));
  const r = await s.call('get_world_goals');
  assert.equal(r.isError, false, JSON.stringify(r));
  const g = r.structuredContent;
  assert.deepEqual(Object.keys(g).filter(k => k !== 'winPaths'), PREV_KEYS.filter(k => k in g), 'the old top-level keys, in their order');
  for (const k of ['owner', 'on', 'nation', 'hasVillage', 'flags', 'warnings']) assert.ok(k in g, k);
  assert.equal(g.owner, OWNER); assert.equal(g.nation, FACTION); assert.equal(g.hasVillage, true);
  assert.deepEqual(g.winPaths.paths.map(p => [p.id, p.live]), [['territory', true], ['science', true], ['economy', false], ['exploration', false], ['diplomacy', false]]);
  assert.ok(!('territory' in g.winPaths), 'the territory digest is the answer itself, not repeated under winPaths');
  for (const p of g.winPaths.paths.filter(x => !x.live)) assert.ok(typeof p.why === 'string' && p.why.length > 10, `${p.id} says why`);
  assert.match(g.winPaths.paths[2].why, /not judged in this world/); assert.match(g.winPaths.paths[3].why, /not judged in this world/);
  // the same read as the whole-game tool's (its winPaths deep-equal: one ctx, two answers)
  const without = { ...g }; delete without.winPaths;
  const old = (await server({ withPaths: false }).call('get_world_goals')).structuredContent;
  assert.deepEqual(asOfFree(without), asOfFree(old), 'with #405 or without, the top-level digest is the same bytes');
  assert.ok(!('winPaths' in old), 'a game without goalsAndPaths answers as before #405');
  // the description explains the field (not only names it: verify-pr405 B3 — any leftover "winPaths" passed /winPaths/)
  assert.match(WORLD_GOALS_TOOL.description, /winPaths: every win path of the game \(territory = these flag keeps, science, economy, exploration, diplomacy\), each live with its summary and the owner's own progress, or not live with why/);
});

test('get_world_goals science (fog): own = the asking nation\'s `?nation=3` view only — no other nation is asked, no other nation\'s totals leak', async () => {
  const s = server();
  const g = (await s.call('get_world_goals')).structuredContent;
  const sci = g.winPaths.paths.find(p => p.id === 'science');
  assert.equal(sci.live, true);
  // (recs-res2-mcp2, Q-RES2-2 a: `id` — the technology's number, what the resident's own ResearchPledge names)
  assert.deepEqual(sci.own, { known: 1, worldFirsts: 1, knownMask: 4, nearest: { tech: 'masonry', id: 1, left: 50, cost: 300, firstTaken: false } });   // (finish-428 Q-RECS-5: knownMask = the asking nation's own known techs, tech 2)
  assert.deepEqual(sci.summary.openTechs, ['masonry']);
  assert.deepEqual(g.winPaths.warnings.filter(x => x.path === 'science').map(x => [x.kind, x.tech]), [['tech-first-taken', 'agriculture']]);
  const nationReads = s.sent.filter(x => x.includes('?nation='));
  assert.deepEqual([...new Set(nationReads)], [`GET ${GOALS}?nation=3`], s.sent.join('\n'));
  assert.ok(s.sent.every(x => x.startsWith('GET ')), 'reads only');
  assert.doesNotMatch(JSON.stringify(g), /"pledged":(999|299)|"left":1\b/, 'nation 4\'s private research totals');
});

test('get_world_goals before a first village (fog): nothing of its own, flag keeps unseen, science public only — and no `?nation=` read at all', async () => {
  const s = server({ joined: false });
  const g = (await s.call('get_world_goals')).structuredContent;
  assert.equal(g.hasVillage, false); assert.equal(g.nation, null); assert.equal(g.own, null);
  assert.ok(g.flags.every(f => f.seen !== 'live' && (f.holder === null || f.holder === undefined)), JSON.stringify(g.flags));
  for (const p of g.winPaths.paths) if (p.live) assert.equal(p.own, null, `${p.id} own before a village`);
  const sci = g.winPaths.paths.find(p => p.id === 'science');
  assert.equal(sci.live, true); assert.deepEqual(sci.summary.openTechs, ['masonry']);
  assert.ok(!g.winPaths.warnings.some(x => x.path === 'science'));
  assert.ok(!s.sent.some(x => x.includes('?nation=')), s.sent.join('\n'));
});

test('get_world_goals with main\'s judge (no research): science says why, never asks `?nation=`; arguments are refused, errors stay structured', async () => {
  const s = server({ research: false });
  const g = (await s.call('get_world_goals')).structuredContent;
  const sci = g.winPaths.paths.find(p => p.id === 'science');
  assert.equal(sci.live, false); assert.match(sci.why, /never started/);
  assert.ok(!s.sent.some(x => x.includes('?nation=')), 'no nation query to a judge without research');
  assert.equal((await s.call('get_world_goals', { wallet: OWNER })).structuredContent.error.code, 'BadRequest');
  // the herald unreachable: a structured, retryable game error — not a crash, not a half answer
  const down = server();
  down.game.herald = { me: async () => ({ ok: false, code: 'Unavailable' }) };
  const e = (await down.call('get_world_goals')).structuredContent;
  assert.equal(e.error.code, 'HeraldUnavailable'); assert.ok(!('winPaths' in e));
});
