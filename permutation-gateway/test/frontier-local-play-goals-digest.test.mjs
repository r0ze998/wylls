// civbench-impl P1/P2: the win-state digest an AI resident is pushed each turn — the page card's fog (flagSight over
// fogKeeps, the #198 pre-join rule, LP13-11), the four code-computed warnings, and the eyes' loopback-only judge read.
// No process, no port, no network, no key.
import test from 'node:test';
import assert from 'node:assert/strict';
import { goalsDigest, warningsOf, digestLine, goalsUrlFor, createGoalsEyes, SOON_TURNS, DIGEST_SCHEMA } from '../src/frontier/local-play-goals-digest.mjs';

// a judge answer (local-play-world-goals.mjs answerOf's shape): 3 flag keeps, need 2
function answer({ flags, progress, bell = 100, achievements = [] } = {}) {
  return { ok: true, v: 1, kind: 'world-goals', ruleset: 'flag-keeps-v2', bell, effects: { money: 'none', chain: 'none' }, season: { seasonId: '7' }, goals: [],
    flagKeeps: { round: 1, postedBell: 10, need: 2, holdBells: 144,
      flags: flags ?? [
        { p: 1, q: 0, nation: 0, holder: 2, since: 40, captured: true, from: 40, longAt: 108, contender: 4, progress: 3, required: 6 },   // captured by 2, sieged by 4
        { p: 0, q: 1, nation: 1, holder: 3, since: 50, captured: true, from: 50, longAt: 194, contender: 5, progress: 1, required: 6 },   // captured by 3 (the resident's nation)
        { p: -1, q: 0, nation: 2, holder: 2, since: 0, captured: false, from: null, longAt: null, contender: null, progress: 0, required: 0 },  // 2's own start flag
      ],
      progress: progress ?? [{ nation: 2, held: 2, own: 1, captured: 1, capturedLong: 0, need: 2, reachAt: null }, { nation: 3, held: 1, own: 0, captured: 1, capturedLong: 0, need: 2, reachAt: null }] },
    achievements };
}
const keep = (p, q, holder, extra = {}) => ({ p, q, tile: 30, holder, troops: 100, contender: 7, progress: 0, ...extra });

test('GD1 before a first village (#198 pre-join rule): the public posting only — no holder, siege or timer of any flag keep', () => {
  const seen = new Map([['1,0', keep(1, 0, 2, { contender: 4, progress: 3 })]]);   // even a keeps map that would show it
  for (const d of [goalsDigest({ answer: answer(), faction: 3, hasVillage: false, seenKeeps: seen, bell: 100 }), goalsDigest({ answer: answer(), faction: null, hasVillage: false, bell: 100 })]) {
    assert.equal(d.on, true);
    assert.ok(d.flags.every(f => f.seen === 'never' && f.holder === null && f.contender === null && f.siege === null && f.holdTurnsLeft === null), JSON.stringify(d.flags));
    assert.ok(!d.warnings.some(w => ['own-flag-contested', 'own-keep-sieged', 'hold-ends-soon'].includes(w.kind)), 'no warning that needs sight');
    assert.deepEqual(d.nations.map(n => [n.nation, n.captured]), [[2, 1], [3, 1]], 'the nations line is public on the card');
    assert.ok(!JSON.stringify(d).includes('reachAt'), 'never a reachAt');
  }
});

test('GD2 with a village: a flag keep in sight is live (holder, siege, hold timer); unseen = place only; own nation\'s by the judge (LP13-11)', () => {
  const seen = new Map([['1,0', keep(1, 0, 2, { contender: 4, progress: 3 })], ['-1,0', { ...keep(-1, 0, 2), fog: 'memory' }]]);
  const d = goalsDigest({ answer: answer(), faction: 3, hasVillage: true, seenKeeps: seen, bell: 100 });
  const by = Object.fromEntries(d.flags.map(f => [`${f.p},${f.q}`, f]));
  assert.deepEqual([by['1,0'].seen, by['1,0'].holder, by['1,0'].contender, by['1,0'].siege, by['1,0'].holdTurnsLeft], ['live', 2, 4, { progress: 3, required: 6 }, 8]);
  assert.deepEqual([by['-1,0'].seen, by['-1,0'].holder, by['-1,0'].contender, by['-1,0'].holdTurnsLeft, by['-1,0'].start], ['memory', 2, null, null, true], 'memory: last holder, no timer');
  // (0,1) is not in the keeps map but the judge says the resident's own nation holds it
  assert.deepEqual([by['0,1'].seen, by['0,1'].holder, by['0,1'].contender, by['0,1'].holdTurnsLeft], ['live', 3, 5, 94]);
  assert.deepEqual(d.own, { nation: 3, held: 1, captured: 1, capturedLong: 0, turnsToNeed: null });
  assert.equal(d.schema, DIGEST_SCHEMA);
});

test('GD3 a flag keep never seen by a resident with a village stays "never" (smaller sight, never larger than the page)', () => {
  const d = goalsDigest({ answer: answer(), faction: 1, hasVillage: true, seenKeeps: new Map(), bell: 100 });
  const f = d.flags.find(x => x.p === 1 && x.q === 0);
  assert.deepEqual([f.seen, f.holder, f.contender, f.holdTurnsLeft], ['never', null, null, null]);
});

test('GD4 warnings: own flag contested, own (non-flag) keep sieged, rival near need, hold ends soon — code-computed only', () => {
  const seen = new Map([['1,0', keep(1, 0, 2, { contender: 4, progress: 3 })], ['5,5', keep(5, 5, 3, { contender: 1, progress: 2, requiredBells: 6 })], ['6,6', { ...keep(6, 6, 3, { contender: 1 }), fog: 'memory' }]]);
  const d = goalsDigest({ answer: answer(), faction: 3, hasVillage: true, seenKeeps: seen, bell: 100 });
  assert.deepEqual(d.warnings.map(w => w.kind), ['own-flag-contested', 'own-keep-sieged', 'rival-near-need', 'hold-ends-soon']);
  assert.deepEqual({ ...d.warnings[0] }, { kind: 'own-flag-contested', p: 0, q: 1, by: 5, progress: 1, required: 6 });
  assert.deepEqual([d.warnings[1].p, d.warnings[1].by, d.warnings[1].required], [5, 1, 6], 'a remembered keep (memory) is no warning');
  assert.deepEqual([d.warnings[2].nation, d.warnings[2].captured], [2, 1], 'nation 2 holds need-1 captured; nation 3 is the resident itself');
  assert.deepEqual([d.warnings[3].p, d.warnings[3].turnsLeft, d.warnings[3].mine], [1, 8, false]);
  // the boundary of SOON_TURNS
  const far = goalsDigest({ answer: answer(), faction: 3, hasVillage: true, seenKeeps: seen, bell: 108 - SOON_TURNS - 1 });
  assert.ok(!far.warnings.some(w => w.kind === 'hold-ends-soon' && w.p === 1));
  assert.deepEqual(warningsOf({ flags: [], nations: [], need: 2, faction: null, seenKeeps: null, flagKeys: new Set() }), []);
});

test('GD5 no judge / no posting / a bad answer → on:false; digestLine says the shape', () => {
  assert.equal(goalsDigest({ answer: null }).on, false);
  assert.equal(goalsDigest({ answer: { ...answer(), flagKeeps: null } }).on, false);
  assert.equal(goalsDigest({ answer: { ...answer(), kind: 'other' } }).on, false);
  const d = goalsDigest({ answer: answer(), faction: 3, hasVillage: true, seenKeeps: new Map([['1,0', keep(1, 0, 2, { contender: 4, progress: 3 })]]), bell: 100 });
  assert.deepEqual(digestLine(d).flags, ['1,0:live:2!4@8', '0,1:live:3!5@94', '-1,0:never:-']);
  assert.deepEqual(digestLine({ on: false, why: 'x' }), { on: false, why: 'x' });
});

test('GD6 goalsUrlFor: loopback launcher + loopback world proxy only; the eyes read nothing but that URL before a village', async () => {
  assert.equal(goalsUrlFor('http://localhost:41700', 'http://localhost:41704'), 'http://localhost:41700/goals-world/41704/goals/state');
  assert.equal(goalsUrlFor('http://example.com:41700', 'http://localhost:41704'), null);
  assert.equal(goalsUrlFor('http://localhost:41700', 'https://localhost:41704'), null);
  const asked = [];
  const f = async url => { asked.push(String(url)); return { ok: true, json: async () => answer() }; };
  const eyes = createGoalsEyes({ herald: 'http://localhost:41704', goalsUrl: 'http://localhost:41700/goals-world/41704/goals/state', fetch: f });
  const d = await eyes.look({ wallet: 'W', faction: 3, villages: [], bell: 100 });
  assert.equal(d.on, true);
  assert.ok(d.flags.every(f => f.seen === 'never'));
  assert.deepEqual(asked, ['http://localhost:41700/goals-world/41704/goals/state'], 'no herald read before a village');
  const bad = createGoalsEyes({ herald: 'http://localhost:41704', goalsUrl: 'http://example.com/goals-world/41704/goals/state', fetch: async () => assert.fail('never fetched') });
  assert.equal((await bad.look({ wallet: 'W', faction: 3, villages: [], bell: 1 })).on, false);
});

test('GD7 (verify-pr341) a CAPTURED flag keep seen before (memory) tells its last-known holder only: no hold timer, no hold-ends-soon, no siege — even when the judge\'s timer is about to end', () => {
  // (1,0) was captured by 2 (drawn for 0) and its hold ends at 108; the resident (nation 3) only remembers it
  const seen = new Map([['1,0', { ...keep(1, 0, 2, { contender: 4, progress: 3 }), fog: 'memory' }]]);
  const d = goalsDigest({ answer: answer(), faction: 3, hasVillage: true, seenKeeps: seen, bell: 100 });
  const f = d.flags.find(x => x.p === 1 && x.q === 0);
  assert.deepEqual([f.seen, f.holder, f.start, f.contender, f.siege, f.holdTurnsLeft], ['memory', 2, false, null, null, null]);
  assert.ok(!d.warnings.some(w => w.kind === 'hold-ends-soon' && w.p === 1 && w.q === 0), JSON.stringify(d.warnings));
});
