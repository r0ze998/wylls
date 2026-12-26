// Q-RECS-1 (3) (owner r0ze 2026-12-04 09:02, as recommended): an external resident only WATCHES and WARNS about the
// local unexplored marker (launcher TEST flag --unexplored-marker). Its prompt names the marker and the warnings; its
// orders are exactly the same with or without them (no new order, no new weight). KEY-FREE: no key, no network.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { localCandidates, localRule, settled, storesAt } from '../resident/local/brain.mjs';
import { freshState } from '../resident/local/journal.mjs';
import { localStep } from '../resident/local/runner.mjs';
import { buildPrompt } from '../resident/local/model.mjs';
import { winPathsDigest } from '../../../permutation-gateway/src/frontier/local-play-win-paths.mjs';
import { RESOURCE_ORDER } from '../../../permutation-server/web/frontier/resources.mjs';

const NOW = 1_800_000_000;
const PROD = [40, 30, 20, 15, 0, 15, 5, 0];
function village({ stores = [3000, 3000, 3000, 3000, 0, 3000, 0, 0], reserve = 200 } = {}) {
  return { p: 2, q: 0, site: 3, tile: 7, tier: 0, flags: 0, walls: 0, hostSeq: 0, lastOwnerAction: NOW,
    stores: stores.map((v, i) => ({ value: BigInt(Math.round(v * 1000)), rate: BigInt(PROD[i] * 1000), cap: 9_000_000n, t0: BigInt(NOW), frac: 0n })),
    production: PROD.map(x => BigInt(x * 1000)), upkeep: Array(8).fill(0n), queue: [], reserve: [reserve, 0, 0, 0, 0, 0, 0, 0], transit: [] };
}
const obsOf = raw => ({ bell: 10, nowSecs: NOW, genesisTs: NOW - 6000, seasonId: '11', programVersion: 1, joined: true, faction: 3, holding: { p: 2, q: 0, site: 3, tile: 7 },
  province: { resolvedNext: 9 }, settled: settled(raw, NOW), stores: storesAt(raw, NOW, RESOURCE_ORDER).map(s => ({ resource: s.resource, value: s.value, perHour: s.perHour, cap: s.cap })) });
const mem = (o = {}) => ({ ...freshState({ wallet: 'W', goal: 'flag-aware', nation: 3 }), ...o });
const memStore = st => ({ state: st, saves: [], save() { this.saves.push(JSON.parse(JSON.stringify(this.state))); } });
const fakeSig = n => `SIG${n}`.padEnd(88, '1');

const answer = marker => ({ ok: true, v: 1, kind: 'world-goals', bell: 10, goals: [{ id: 'flag-keeps', kind: 'hegemony', live: true }, { id: 'unexplored-mark', kind: 'exploration', live: !!marker }],
  flagKeeps: { round: 1, postedBell: 1, need: 2, holdBells: 144, flags: [], progress: [] }, achievements: [], ...(marker ? { marker } : {}) });
const posted = { ruleset: 'unexplored-marker-local-v1', postedBell: 2, holdBells: 144, minTroops: 100, p: -2, q: 1, tile: 29, hex: { q: -14, r: 13 }, ring: 2, spread: 0, distances: { 1: 8, 3: 8 }, rank: 'cd' };
const rivalHolds = { rules: { holdBells: 144, minTroops: 100 }, ruleset: 'unexplored-marker-local-v1', posted, judgedBell: 140, holder: 1, since: 5, held: 135, left: 9, founded: null, nations: [], recent: [] };

test('RR1 the prompt: the exploration path LIVE with the marker\'s place and the rival\'s hold, and its warnings by kind', () => {
  const obs = { ...obsOf(village()), winPaths: winPathsDigest({ answer: answer(rivalHolds), faction: 3, bell: 140 }) };
  const { candidates } = localCandidates(obs, mem({ joined: true }), {});
  const p = buildPrompt({ candidates, obs });
  assert.match(p.user, /^- exploration \(exploration\): LIVE — hold a host of at least 100 troops alone on the unexplored marker for 144 turns · leader: nation 1 \(holds it 135 turns\) · mine: not holding it · marker at province -2,1 tile 29 \(ring 2\)$/m);
  assert.match(p.user, /^- \[exploration\] marker-rival-holds by=1 held=135 turnsLeft=9 at=\{"p":-2,"q":1,"tile":29\}$/m);
  assert.match(p.user, /^- \[exploration\] marker-founds-soon by=1 turnsLeft=9 at=/m);
  // (founded by a rival: said in the path and as a warning)
  const done = buildPrompt({ candidates, obs: { ...obs, winPaths: winPathsDigest({ answer: answer({ ...rivalHolds, founded: { bell: 149, nations: [1] }, left: null }), faction: 3, bell: 150 }) } });
  assert.match(done.user, /marker at province -2,1 tile 29 \(ring 2\) · founded by nation 1 at turn 149$/m);
  assert.match(done.user, /^- \[exploration\] marker-founded-rival by=\[1\] bell=149/m);
  // (without the flag: main's words)
  const off = buildPrompt({ candidates, obs: { ...obs, winPaths: winPathsDigest({ answer: answer(null), faction: 3, bell: 140 }) } });
  assert.match(off.user, /^- exploration \(exploration\): not live — not judged in this world yet, not in local worlds: the unexplored marker .* walletless demo only \(#386\)$/m);
});

test('RR2 watch and warn ONLY: the same candidates, scores and order with the marker warnings as without (flag-aware too); the warnings are logged', async () => {
  const raw = village();
  const run = async winPaths => {
    const lines = [], seen = [];
    const provider = { name: 'spy', charges: false, decide: x => { seen.push(x.candidates.map(c => [c.id, c.score, c.why])); return localRule(x); } };
    const send = async (order, { onSigned }) => { onSigned(fakeSig(10)); return { outcome: 'landed', signature: fakeSig(10) }; };
    await localStep({ store: memStore(mem()), observe: async () => obsOf(raw), send, follow: async () => 'landed', bellNow: async () => 10, log: (s, f) => lines.push([s, f]), goals: { look: async () => winPaths }, provider });
    return { lines, seen };
  };
  const withMarker = await run(winPathsDigest({ answer: answer(rivalHolds), faction: 3, bell: 10 }));
  const without = await run(winPathsDigest({ answer: answer(null), faction: 3, bell: 10 }));
  assert.ok(withMarker.seen[0].length > 0);
  assert.deepEqual(withMarker.seen, without.seen, 'no new order, no new weight');
  const act = l => l.lines.find(([s]) => s === 'act')?.[1]?.order ?? null;
  assert.equal(act(withMarker), act(without));
  assert.deepEqual(withMarker.lines.find(([s]) => s === 'paths')[1].warnings, ['exploration/marker-rival-holds', 'exploration/marker-founds-soon']);
  assert.deepEqual(without.lines.find(([s]) => s === 'paths')[1].paths, ['territory:live', 'science:off', 'economy:off', 'exploration:off', 'diplomacy:off']);
  // (no candidate names the marker: there is no order for it)
  assert.ok(!withMarker.seen[0].some(([id]) => /marker|explor/i.test(id)));
});
