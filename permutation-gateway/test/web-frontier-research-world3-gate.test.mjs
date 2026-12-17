// item ㉑ (owner r0ze 2026-11-30 09:27: "#232 — merge only after confirming it does not run on world 3"): the off-chain half
// of the world-3 gate for world goal ② research. The on-chain half is permutation-frontier wide_land_runtime_tests
// `research_without_a_start_refuses_every_op_and_leaves_villages_untouched` (no WideStartResearch → every op refuses
// NotImplemented, the village mask stays 0) and permutation-rules research `effects` (mask 0 → march time and food rate
// exactly the pre-research numbers). Here: a world-3 village (RSV_1258 zero, as every holding the deployed program
// created — main never writes those bytes) has no tech in effect; the devnet page cannot send a research act; the devnet
// goals judge and the devnet page never ask for research; the keeper's research plan runs only in the local runner.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { villageMaskOf, holdingTechs, withRoads, foodRateWith, effectiveTechs, HOLDING_RESEARCH_OFFSET, RESEARCH_ACTS } from '../../permutation-server/web/frontier/flocalplay-research.mjs';
import { DEVNET_ACT_NAMES } from '../../permutation-server/web/frontier/flocalplay-act.mjs';
import { renderResearch } from '../../permutation-server/web/frontier/hud/research.mjs';

const root = new URL('../../', import.meta.url).pathname;
const src = f => readFileSync(join(root, f), 'utf8');

test('a world-3 village: zero reserved bytes are no tech in effect for any nation; march and food stay as they were', () => {
  const bytes = new Uint8Array(HOLDING_RESEARCH_OFFSET + 64);
  const m = villageMaskOf(bytes);
  assert.deepEqual(m, { techs: 0, nation: null, rebased: false });
  for (let f = 0; f < 6; f++) {
    assert.equal(effectiveTechs(m, f), 0);
    assert.equal(holdingTechs({ researchMask: m, faction: f }), 0);
  }
  assert.equal(holdingTechs({ faction: 2 }), 0, 'a holding decoded without the mask (an older herald) has none either');
  const route = { secs: 6_001, steps: [] };
  assert.equal(withRoads(route, 0), route, 'no roads: the very same route object');
  assert.equal(foodRateWith(0, 40_000), 40_000);
  // tech bits without a nation (never written by the program, but say it): still nothing in effect
  bytes[HOLDING_RESEARCH_OFFSET] = 0xff; bytes[HOLDING_RESEARCH_OFFSET + 1] = 0x0f;
  assert.equal(effectiveTechs(villageMaskOf(bytes), 0), 0);
});

test('the devnet page cannot send a research act, and the devnet goals card never asks for research', () => {
  for (const a of RESEARCH_ACTS) assert.equal(DEVNET_ACT_NAMES.includes(a), false, `${a} is not a devnet act`);
  const app = src('permutation-server/web/frontier/app.mjs');
  const devnetLine = app.split('\n').find(l => l.includes('const goalsDevnet = '));
  const installLine = app.split('\n').find(l => l.includes('if (goalsDevnet && !goalsBase)'));
  assert.ok(devnetLine && installLine, 'the devnet goals lines are where this test reads them');
  assert.doesNotMatch(installLine, /research/i, 'the devnet goals card is installed without the research query');
  assert.match(devnetLine, /!cfg\.localPlay/);
  // the card renders nothing without a research block (what the devnet judge answers)
  assert.equal(renderResearch({ citizen: { faction: 0 } }, { bell: 10, keeps: [] }), '');
  assert.equal(renderResearch({ citizen: { faction: 0 } }, null), '');
});

test('the devnet goals judge and its route know nothing of research; only the local-play judge does', () => {
  for (const f of ['permutation-gateway/src/frontier/devnet-world-goals.mjs', 'permutation-gateway/src/frontier/routes/world-goals.mjs']) {
    assert.doesNotMatch(src(f), /research/i, `${f} judges no research`);
  }
  assert.match(src('permutation-gateway/src/frontier/local-play-world-goals.mjs'), /world-research\.mjs/);
});

test('the keeper\'s research plan is called only by the local runner (itest), never by a devnet keeper role', () => {
  const crates = join(root, 'frontier-node/crates');
  const hits = [];
  const walk = d => {
    for (const e of readdirSync(d)) {
      if (e === 'target' || e.startsWith('.')) continue;
      const p = join(d, e), s = statSync(p);
      if (s.isDirectory()) walk(p);
      else if (p.endsWith('.rs') && /widelane::research|research::plan\(/.test(readFileSync(p, 'utf8'))) hits.push(p.slice(crates.length + 1));
    }
  };
  walk(crates);
  // (verify-pr797: stack/tests/operator_playable.rs PW4 sends the authority's research start / V2 switch on a
  //  loopback chain with the plan's instruction builders — a test, not a keeper binary or devnet role)
  const outside = hits.filter(p => !p.startsWith('itest/') && p !== 'keeper/src/widelane.rs' && p !== 'stack/tests/operator_playable.rs');
  assert.deepEqual(outside, [], 'no keeper binary or devnet role plans research');
  assert.ok(hits.some(p => p.startsWith('itest/')), 'the local runner does');
});
