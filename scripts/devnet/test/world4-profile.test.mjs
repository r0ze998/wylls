// world4-build: the committed world-4 profile (scripts/devnet/devnet-world4-profile.json) is world 3's profile
// (devnet-new-world-profile.json) with exactly world 4's fields changed: a NEW program id (a placeholder until r0ze makes
// the keypair; Q-W4B-1 a), season id 4, preset S1_DEVNET_WORLD4 (#279 pacing + no centre, world4-centre), the world-4 .so pins and its own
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

test('world-4 profile: season 4, S1_DEVNET_WORLD4, its own program id and upgrade authority, world 3 untouched', () => {
  const p = read(W4);
  const w3 = read(W3);
  assert.equal(p.operator.seasonId, 4);
  assert.equal(p.season.preset, 'S1_DEVNET_WORLD4');
  assert.equal(w3.season.preset, 'S1_DEVNET_TERRITORY', 'world 3 keeps its preset (and its centre)');
  assert.equal(p.wide.keepHolder, 'NeutralTerritoryV1');
  assert.notEqual(p.programId, w3.programId, 'Q-W4B-1 (a): never world 3\'s program');
  // (world4-centre: the world-4 keys r0ze approved, Q-W4BLD-6 (a) — addresses only; never world 3's program or authority)
  assert.equal(p.programId, 'Eei9CDjPgNPd7wiKv5egHt48XsUHS5ajGbbzM27KmXes', 'program-world4.json');
  assert.equal(p.upgradeAuthority, '8e987ysUMuaq8d72C3Sxm7VNRDjcQEqiuGJAjPM8JAje', 'authority-world4.json');
  assert.notEqual(p.upgradeAuthority, w3.upgradeAuthority, 'Q-W4BLD-6 (a): a separate upgrade key');
  assert.equal(w3.upgradeAuthority, '7sVNs9v5E3Euv5A2aeZEwmzABwc6zhDHskzqo8jz9CbA');
  assert.deepEqual(addressProblems(p), []);
  assert.equal(p.operator.seasonAddress, undefined, 'filled in after the deploy');
  assert.equal(w3.programId, 'GGFRJr9dwzq5g4Dj4w1gN9DdSwhVz1McfUGtekiECMrr');
  assert.equal(w3.operator.seasonId, 3);
  assert.doesNotMatch(JSON.stringify(p), /\[\s*\d+\s*(,\s*\d+\s*){31,}\]/, 'no key-file byte array in the profile');
});

test('world-4 profile: pins the world-4 devnet-playable build (F fix, era V2, pacing), not world 3\'s', () => {
  const p = read(W4);
  const w3 = read(W3);
  assert.equal(p.program.expectedSha256, 'bead59da53135d7cc8eace3b732004239ad6549eeda4f61bf8db23a46e890ecc');
  assert.equal(p.program.expectedProgramHash, '2b80f03fda255a7d87ade96442d4b0b8e3fdf6ab5f69b4f4976d0e5551ba10d6');
  assert.equal(p.program.expectedSoLen, 2797704);
  assert.equal(p.program.expectedEFlags, 3);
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
    delete y.note; delete y.programId; delete y.upgradeAuthority;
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

test('world-4 profile: the preflight accepts its shape and its keys; a placeholder program id would fail the keys check', () => {
  const p = read(W4);
  assert.deepEqual(keeperRolesFor(p), RESEARCH_KEEPER_ROLES, 'territory world with research: keeper A runs `territory` and `research`');
  assert.deepEqual(keeperRolesFor(read(W3)), TERRITORY_KEEPER_ROLES, 'world 3: no `research`');
  const rs = checkProfile(p, { profilePath: `scripts/devnet/${W4}` });
  assert.deepEqual(rs.map(r => [r.id, r.status]), [['profile.shape', 'PASS'], ['profile.keys', 'PASS']], JSON.stringify(rs));
  const blank = structuredClone(p);
  blank.programId = '<SET-BY-R0ZE: world-4 program>';
  const rb = checkProfile(blank, { profilePath: `scripts/devnet/${W4}` });
  assert.deepEqual(rb.map(r => [r.id, r.status]), [['profile.shape', 'PASS'], ['profile.keys', 'FAIL']], JSON.stringify(rb));
  assert.match(rb[1].detail, /programId is still a placeholder/);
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
