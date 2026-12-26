// item ㉒ (r0ze 2026-11-30 09:27): EVERY win path for an AI resident each turn — territory (#341's digest, unchanged),
// science once the judge has research (PR #375's answer shape), economy/exploration/diplomacy said "not built" — and the
// eyes' rule: the asking nation's research view (`?nation=`) is read only from a judge that already answers research.
// No process, no port, no network, no key.
import test from 'node:test';
import assert from 'node:assert/strict';
import { winPathsDigest, pathsLine, WIN_PATHS, WIN_PATHS_SCHEMA, createWinPathsEyes } from '../src/frontier/local-play-win-paths.mjs';
import { goalsDigest, createGoalsEyes, readNationGoals } from '../src/frontier/local-play-goals-digest.mjs';

const URL0 = 'http://127.0.0.1:41700/goals-world/41704/goals/state';
function answer({ research = null, goals = [{ id: 'flag-keeps', kind: 'hegemony', live: true }, { id: 'world-first-tech', kind: 'science', live: !!research }] } = {}) {
  return { ok: true, v: 1, kind: 'world-goals', bell: 100, goals,
    flagKeeps: { round: 1, postedBell: 10, need: 2, holdBells: 144,
      flags: [{ p: 1, q: 0, nation: 0, holder: 2, since: 40, captured: true, from: 40, longAt: 108, contender: 4, progress: 3, required: 6 }],
      progress: [{ nation: 2, held: 2, own: 1, captured: 1, capturedLong: 0, need: 2, reachAt: null }, { nation: 3, held: 1, own: 0, captured: 0, capturedLong: 0, need: 2, reachAt: null }] },
    achievements: [], ...(research ? { research } : {}) };
}
// PR #375 world-research.mjs viewOf with `mine` (the asking nation 3)
const research = { viewer: 3, history: [], view: { era: 1, techs: [
  { id: 0, key: 'agriculture', era: 1, open: true, firstBell: 80, firstNations: [1], knownBy: [1], mine: { known: false, pledged: 40, cost: 240, left: 200, learnedBell: null, refusal: null } },
  { id: 1, key: 'masonry', era: 1, open: true, firstBell: null, firstNations: [], knownBy: [], mine: { known: false, pledged: 250, cost: 300, left: 50, learnedBell: null, refusal: null } },
  { id: 2, key: 'bronze', era: 1, open: true, firstBell: 90, firstNations: [3], knownBy: [3], mine: { known: true, pledged: 300, cost: 300, left: 0, learnedBell: 90, refusal: null } },
] } };

test('WP1 main\'s judge (territory only): five paths in a fixed order, territory live from #341\'s digest, the others say why they are not live', () => {
  const ctx = { answer: answer(), faction: 3, hasVillage: false, seenKeeps: null, bell: 100 };
  const w = winPathsDigest(ctx);
  assert.equal(w.schema, WIN_PATHS_SCHEMA);
  assert.deepEqual(w.paths.map(p => [p.id, p.live]), [['territory', true], ['science', false], ['economy', false], ['exploration', false], ['diplomacy', false]]);
  assert.deepEqual(w.territory, goalsDigest(ctx), 'the territory digest is exactly #341\'s');
  assert.match(w.paths[1].why, /never started/);
  assert.match(w.paths[4].why, /walletless demo only \(#392\)/);   // (items-21-24: the council is built — #392 — demo only; no longer "waits for the owner")
  // (item3-mcp-local) economy and exploration ARE built — the walletless demo judges both since item ㉑ — but no local
  // world's judge does: the why must say so, not "not built yet in this game" (an AI resident would take it as never)
  for (const p of [w.paths[2], w.paths[3]]) {
    assert.doesNotMatch(p.why, /not built yet in this game/, p.id);
    assert.match(p.why, /not judged in this world/, p.id);
    assert.match(p.why, /demo/, p.id);
  }
  assert.deepEqual(w.paths[0].own, { captured: 0, capturedLong: 0, need: 2, turnsToNeed: null });
  assert.deepEqual(w.paths[0].summary.leader, { nation: 2, captured: 1, capturedLong: 0 });
  assert.deepEqual(pathsLine(w), { on: true, paths: ['territory:live', 'science:off', 'economy:off', 'exploration:off', 'diplomacy:off'], warnings: w.warnings.map(x => `${x.path}/${x.kind}`) });
  assert.ok(w.warnings.every(x => x.path === 'territory'));
});

test('WP2 a judge with research (#375): science live — own known/world firsts/nearest, the leader, a warning when a rival took a first I paid toward', () => {
  const w = winPathsDigest({ answer: answer({ research }), faction: 3, hasVillage: true, seenKeeps: new Map(), bell: 100 });
  const s = w.paths.find(p => p.id === 'science');
  assert.equal(s.live, true);
  assert.deepEqual(s.own, { known: 1, worldFirsts: 1, knownMask: 4, nearest: { tech: 'masonry', id: 1, left: 50, cost: 300, firstTaken: false } });   // (recs-res2-mcp2: + id, the tech's number; finish-428 Q-RECS-5: + knownMask, the known techs by number — tech 2 here)
  assert.deepEqual(s.summary.openTechs, ['masonry']);
  assert.deepEqual(w.warnings.filter(x => x.path === 'science'), [{ path: 'science', kind: 'tech-first-taken', tech: 'agriculture', by: [1] }]);
  // a viewer-less view (no `mine`): public facts only, no own, no warning
  const pub = { ...research, view: { ...research.view, techs: research.view.techs.map(({ mine, ...t }) => t) } };
  const w2 = winPathsDigest({ answer: answer({ research: pub }), faction: 3, hasVillage: true, seenKeeps: new Map(), bell: 100 });
  assert.equal(w2.paths[1].live, true);
  assert.equal(w2.paths[1].own.nearest, null);
  assert.equal(w2.warnings.filter(x => x.path === 'science').length, 0);
});

test('WP3 a path plugs in by one entry; a failing adapter is said, never thrown; an unread answer: every path off, territory says why', () => {
  const extra = [...WIN_PATHS, { id: 'wonder-test', kind: 'construction', adapter: () => ({ live: true, summary: { goal: 'finish the great work' }, own: { left: 3 }, warnings: [{ kind: 'rival-close' }] }) },
    { id: 'broken', kind: 'x', adapter: () => { throw new Error('boom'); } }];
  const w = winPathsDigest({ answer: answer(), faction: 3, bell: 100 }, { paths: extra });
  assert.deepEqual(w.paths.at(-2), { id: 'wonder-test', kind: 'construction', live: true, summary: { goal: 'finish the great work' }, own: { left: 3 } });
  assert.deepEqual(w.warnings.at(-1), { path: 'wonder-test', kind: 'rival-close' });
  assert.deepEqual(w.paths.at(-1), { id: 'broken', kind: 'x', live: false, why: 'could not be read: boom' });
  const off = winPathsDigest({ answer: null, faction: 3, bell: 100 });
  assert.equal(off.on, false);
  assert.ok(off.paths.every(p => !p.live && p.why));
  assert.equal(off.territory.on, false);
});

test('WP4 the eyes: no `?nation=` query to a judge without research (main 404s it); with research the nation\'s own view is read', async () => {
  const calls = [];
  const mk = body => async url => { calls.push(String(url)); return { ok: true, json: async () => (String(url).includes('?nation=') ? answer({ research }) : body) }; };
  let t = 0;
  const eyesMain = createWinPathsEyes({ herald: 'http://127.0.0.1:41704', goalsUrl: URL0, fetch: mk(answer()), nowMs: () => (t += 5000) });
  const w = await eyesMain.look({ wallet: 'W', faction: 3, villages: [], bell: 100 });
  assert.deepEqual(calls, [URL0]);
  assert.equal(w.paths[1].live, false);
  calls.length = 0;
  const pubResearch = { ...research, view: { ...research.view, techs: research.view.techs.map(({ mine, ...x }) => x) } };
  const eyes375 = createWinPathsEyes({ herald: 'http://127.0.0.1:41704', goalsUrl: URL0, fetch: mk(answer({ research: pubResearch })), nowMs: () => (t += 5000) });
  const w2 = await eyes375.look({ wallet: 'W', faction: 3, villages: [], bell: 100 });
  assert.deepEqual(calls, [URL0, `${URL0}?nation=3`]);
  assert.equal(w2.paths[1].own.nearest.tech, 'masonry', 'the nation\'s own totals');
  // the #341 eyes are unchanged: never a query
  calls.length = 0;
  await createGoalsEyes({ herald: 'http://127.0.0.1:41704', goalsUrl: URL0, fetch: mk(answer({ research: pubResearch })), nowMs: () => (t += 5000) }).look({ wallet: 'W', faction: 3, villages: [], bell: 100 });
  assert.deepEqual(calls, [URL0]);
  // readNationGoals: loopback judge URL and a nation 0-5 only
  assert.equal(await readNationGoals('http://example.com/goals-world/41704/goals/state', 3, { fetch: mk(answer()) }), null);
  assert.equal(await readNationGoals(URL0, 6, { fetch: mk(answer()) }), null);
});

// items-21-24 (㉒, r0ze 2026-11-30 09:27 "push all win paths to AI each turn"): a path that is not judged in a local
// world tells the resident WHERE it exists, never a stale "its design waits" — the world council is built (#392, design
// answered Q-DIP2-1..9), in the walletless demo only, like the great work (#382) and the unexplored marker (#386).
test('not-live paths say "demo only" with their PR; none says its design still waits', () => {
  const want = { economy: '#382', exploration: '#386', diplomacy: '#392' };
  for (const [id, pr] of Object.entries(want)) {
    const p = WIN_PATHS.find(x => x.id === id);
    const r = p.adapter({ answer: null, faction: 1 });
    assert.equal(r.live, false, id);
    assert.match(r.why, /walletless demo only/, id);
    assert.ok(r.why.includes(pr), `${id} names ${pr}`);
    assert.doesNotMatch(r.why, /wait|Q-DIP|owner|\bAI\b|season/i, id);
  }
});
