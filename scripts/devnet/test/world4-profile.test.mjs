// world4-build: the committed world-4 profile (scripts/devnet/devnet-world4-profile.json) is world 3's profile
// (devnet-new-world-profile.json) with exactly world 4's fields changed: a NEW program id (a placeholder until r0ze makes
// the keypair; Q-W4B-1 a), season id 4, preset S1_DEVNET_TERRITORY_FAST (#279), the world-4 .so pins and its own
// 412xx service ports (Q-W4B-5 a: world 3 keeps running on 411xx). Reads committed files; no network, no key, no signing.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { checkProfile, servicePorts, keeperRolesFor, TERRITORY_KEEPER_ROLES, RESEARCH_KEEPER_ROLES } from '../preflight-checks.mjs';
import { addressProblems } from '../plan.mjs';

const DIR = join(dirname(fileURLToPath(import.meta.url)), '..');
const read = f => JSON.parse(readFileSync(join(DIR, f), 'utf8'));
const W3 = 'devnet-new-world-profile.json';
const W4 = 'devnet-world4-profile.json';

test('world-4 profile: season 4, S1_DEVNET_TERRITORY_FAST, a new program id (placeholder), world 3 untouched', () => {
  const p = read(W4);
  const w3 = read(W3);
  assert.equal(p.operator.seasonId, 4);
  assert.equal(p.season.preset, 'S1_DEVNET_TERRITORY_FAST');
  assert.equal(p.wide.keepHolder, 'NeutralTerritoryV1');
  assert.notEqual(p.programId, w3.programId, 'Q-W4B-1 (a): never world 3\'s program');
  assert.deepEqual(addressProblems(p), ['programId is still a placeholder (r0ze fills it in)']);
  assert.equal(p.operator.seasonAddress, undefined, 'filled in after the deploy');
  assert.equal(w3.programId, 'GGFRJr9dwzq5g4Dj4w1gN9DdSwhVz1McfUGtekiECMrr');
  assert.equal(w3.operator.seasonId, 3);
  assert.doesNotMatch(JSON.stringify(p), /\[\s*\d+\s*(,\s*\d+\s*){31,}\]/, 'no key-file byte array in the profile');
});

test('world-4 profile: pins the world-4 devnet-playable build (F fix, era V2, pacing), not world 3\'s', () => {
  const p = read(W4);
  const w3 = read(W3);
  assert.equal(p.program.expectedSha256, '316a560d4efab1070883ef0d23600cfaba425b49db0431a51a759a551161b1ce');
  assert.equal(p.program.expectedProgramHash, '9a56020dff3bc9dea183ca58fc09cdcfe43d1a383880f82a779f81ecb72814ae');
  assert.equal(p.program.expectedSoLen, 3610880);
  assert.notEqual(p.program.expectedSha256, w3.program.expectedSha256);
  assert.deepEqual(p.program.requiredMarkers, ['PSF_DEVNET_PLAYABLE_BUILD']);
  assert.equal(p.program.programVersion, '0x4804');
});

test('world-4 profile: its own service ports, none shared with world 3', () => {
  const a = servicePorts(read(W4));
  const b = servicePorts(read(W3));
  assert.deepEqual(a.problems, []);
  assert.deepEqual(a.ports, { herald: 41240, gateway: 41230, gatewayPublic: 41233, keeper: 41250 });
  for (const v of Object.values(a.ports)) assert.ok(!Object.values(b.ports).includes(v), `port ${v} is world 3's`);
});

test('world-4 profile: only the documented fields differ from world 3\'s (drift guard)', () => {
  const strip = x => {
    const y = structuredClone(x);
    delete y.note; delete y.programId;
    delete y.season.preset; delete y.season.world4Note;
    delete y.operator.seasonId; delete y.operator.note; delete y.operator.seasonAddress;
    for (const k of Object.keys(y.program)) if (k.startsWith('expected')) delete y.program[k];
    delete y.services.portsNote; delete y.services.herald.listen; delete y.services.relay.port; delete y.services.relay.publicPort;
    delete y.services.keeperA.api; delete y.services.keeperB.api;
    // (world4-research-driver: world 4 plays research from the start — the operator's research block, keeper A's role)
    delete y.research; delete y.services.keeperA.researchWhy;
    y.services.keeperA.roles = y.services.keeperA.roles.filter(r => r !== 'research');
    return y;
  };
  assert.deepEqual(strip(read(W4)), strip(read(W3)));
});

test('world-4 profile: the preflight accepts its shape; only the placeholder program id fails the keys check', () => {
  const p = read(W4);
  assert.deepEqual(keeperRolesFor(p), RESEARCH_KEEPER_ROLES, 'territory world with research: keeper A runs `territory` and `research`');
  assert.deepEqual(keeperRolesFor(read(W3)), TERRITORY_KEEPER_ROLES, 'world 3: no `research`');
  const rs = checkProfile(p, { profilePath: `scripts/devnet/${W4}` });
  assert.deepEqual(rs.map(r => [r.id, r.status]), [['profile.shape', 'PASS'], ['profile.keys', 'FAIL']], JSON.stringify(rs));
  assert.match(rs[1].detail, /programId is still a placeholder/);
  const filled = structuredClone(p);
  filled.programId = '7zXeMVaDVCKxKd9Gax2FyXmcTByGnnX3HydPTLijR6kE'; // a hash-derived address with no key (test only)
  const rf = checkProfile(filled, { profilePath: `scripts/devnet/${W4}` });
  assert.deepEqual(rf.map(r => [r.id, r.status]), [['profile.shape', 'PASS'], ['profile.keys', 'PASS']], JSON.stringify(rf));
});

test('world-4 profile: research from the start (Q-W4BLD-1 b) — the operator\'s start + V2 switch and keeper A\'s role; world 3 has neither', () => {
  const p = read(W4), w3 = read(W3);
  assert.deepEqual({ start: p.research.start, rule: p.research.rule }, { start: 'V1', rule: 'V2' });
  assert.ok(p.services.keeperA.roles.includes('research'));
  assert.equal(w3.research, undefined);
  assert.ok(!w3.services.keeperA.roles.includes('research'));
  // (a world-4 profile whose keeper A lacks the role is refused by the preflight's shape check)
  const noRole = structuredClone(p);
  noRole.services.keeperA.roles = noRole.services.keeperA.roles.filter(r => r !== 'research');
  const rs = checkProfile(noRole, { profilePath: `scripts/devnet/${W4}` });
  assert.equal(rs[0].status, 'FAIL');
  assert.match(rs[0].detail, /missing research/);
});
